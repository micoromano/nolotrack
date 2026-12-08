import type { SupabaseClient } from "@supabase/supabase-js";
import { certificazioneRif } from "@/lib/fdse";
import {
  datiFoglioDaCorsa, inRitardo, pianoFdse, RITARDO_MAX_MS, etichettaMomento,
  type CorsaPerFoglio, type EsitoFdse, type FoglioBreve, type MomentoFdse, type PassoFdse,
} from "@/lib/fdse-servizio";

/**
 * Registra sul foglio FDSE della corsa un momento del servizio, riusando le
 * RPC SQL di 20261202_fdse.sql (orario del server, controlli di stato,
 * pseudonimizzazione, sigillo). Non lancia mai: il flusso del servizio non
 * deve rompersi se le tabelle FDSE non esistono o il foglio non è pronto.
 *
 * - modalita "utente": client con il JWT dell'autista (app Expo, web) → RPC dirette
 * - modalita "service": client service role (webhook WhatsApp) → fdse_azione_per_autista()
 */
export interface ContestoFdse {
  supabase: SupabaseClient;
  modalita: "utente" | "service";
  autistaId: string;
  corsa: CorsaPerFoglio;
  momento: MomentoFdse;
  posizione?: { lat: number; lng: number; accuratezza?: number | null; indirizzo?: string | null } | null;
  km?: number | null;
  targa?: string | null;
  /** Istante (ms) del gesto dell'autista; se troppo vecchio il momento non si registra. */
  registratoIl?: number | null;
  /** Se in ritardo, documenta un malfunzionamento (art. 5 c.1 o): vero per la coda offline dell'app. */
  documentaRitardo?: boolean;
}

const CAMPI_BREVI = "id, codice, stato, partenza_at, inizio_at, fine_at, arrivo_at, partenza_km";

export function tabellaFdseMancante(error: { code?: string } | null | undefined): boolean {
  return !!error && ["42P01", "PGRST205"].includes(error.code ?? "");
}

/** Ultimo foglio non annullato collegato alla corsa (null se nessuno). */
export async function foglioDellaCorsa(
  supabase: SupabaseClient,
  autistaId: string,
  corsaId: string,
): Promise<{ foglio: FoglioBreve | null; disponibile: boolean; errore?: string }> {
  const { data, error } = await supabase
    .from("fdse_fogli")
    .select(CAMPI_BREVI)
    .eq("corsa_id", corsaId)
    .eq("autista_id", autistaId)
    .neq("stato", "annullato")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return tabellaFdseMancante(error) ? { foglio: null, disponibile: false } : { foglio: null, disponibile: true, errore: error.message };
  return { foglio: (data as FoglioBreve | null) ?? null, disponibile: true };
}

/** Targa proposta: quella dell'ultimo foglio (in chiaro) o del registro targhe. */
export async function targaSuggerita(supabase: SupabaseClient, autistaId: string): Promise<string | null> {
  const [ultimoRes, targheRes] = await Promise.allSettled([
    supabase.from("fdse_fogli").select("id, targa, pseudonimizzato_at").eq("autista_id", autistaId)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("targhe").select("targa").eq("autista_id", autistaId).order("created_at", { ascending: false }).limit(1),
  ]);
  const ultimo = ultimoRes.status === "fulfilled" ? ultimoRes.value.data as { id: string; targa: string; pseudonimizzato_at: string | null } | null : null;
  if (ultimo && !ultimo.pseudonimizzato_at) return ultimo.targa;
  if (ultimo) {
    const { data } = await supabase.from("fdse_dati_riservati").select("targa").eq("foglio_id", ultimo.id).maybeSingle();
    if (data?.targa) return data.targa as string;
  }
  const targhe = targheRes.status === "fulfilled" ? targheRes.value.data ?? [] : [];
  return (targhe[0]?.targa as string | undefined) ?? null;
}

function messaggioErrore(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "c'è già un altro foglio aperto: chiudilo prima di partire";
  if (error.code === "PGRST202") return "migrazione 20261208_fdse_servizio.sql da eseguire";
  return error.message;
}

async function eseguiPasso(ctx: ContestoFdse, passo: Exclude<PassoFdse, "crea">, foglioId: string) {
  const p = ctx.posizione!;
  const base = { p_id: foglioId, p_lat: p.lat, p_lng: p.lng, p_accuratezza: p.accuratezza ?? null, p_indirizzo: p.indirizzo ?? null };
  if (ctx.modalita === "service") {
    return ctx.supabase.rpc("fdse_azione_per_autista", {
      p_autista: ctx.autistaId,
      p_azione: passo,
      ...base,
      p_km: ctx.km ?? null,
      p_rientro: true,
    });
  }
  switch (passo) {
    case "partenza": return ctx.supabase.rpc("fdse_partenza", { ...base, p_km: ctx.km, p_km_fonte: "dichiarato" });
    case "inizio": return ctx.supabase.rpc("fdse_inizio_servizio", base);
    // Il foglio resta "in rientro": l'arrivo si registra solo sull'ultimo
    // servizio prima del rientro, altrimenti si chiude alla partenza successiva.
    case "fine": return ctx.supabase.rpc("fdse_fine_servizio", { ...base, p_km: ctx.km ?? null, p_rientro: true });
    case "arrivo": return ctx.supabase.rpc("fdse_arrivo", { ...base, p_km: ctx.km });
  }
}

async function creaFoglio(ctx: ContestoFdse): Promise<{ id: string } | EsitoFdse> {
  const { supabase, autistaId } = ctx;
  const [vettoreRes, autistaRes, rientroRes] = await Promise.all([
    supabase.from("fdse_vettori").select("id").eq("owner_id", autistaId).maybeSingle(),
    supabase.from("autisti").select("nome, email").eq("id", autistaId).maybeSingle(),
    supabase.from("fdse_fogli").select("id").eq("autista_id", autistaId).eq("stato", "rientro").limit(1),
  ]);
  if (tabellaFdseMancante(vettoreRes.error)) return { stato: "non_disponibile" };
  if (!vettoreRes.data) return { stato: "vettore_mancante" };

  const targa = ctx.targa?.trim() || (await targaSuggerita(supabase, autistaId));
  if (!targa) return { stato: "dati_mancanti", messaggio: "targa del veicolo non indicata" };
  const autista = autistaRes.data as { nome: string | null; email: string | null } | null;
  const conducente = autista?.nome?.trim() || autista?.email || "";

  const dati = datiFoglioDaCorsa(ctx.corsa, {
    targa,
    conducente,
    // Se c'è un foglio in rientro si riparte dalla fine del servizio precedente
    partenzaTipo: (rientroRes.data ?? []).length ? "servizio_precedente" : "rimessa",
  });
  if (!dati.ok) return { stato: "dati_mancanti", messaggio: dati.errore };

  const { data, error } = await supabase
    .from("fdse_fogli")
    .insert({ ...dati.dati, autista_id: autistaId, vettore_id: (vettoreRes.data as { id: string }).id, certificazione_rif: certificazioneRif() })
    .select("id")
    .single();
  if (error) return { stato: "errore", messaggio: messaggioErrore(error) };
  return { id: (data as { id: string }).id };
}

export async function registraMomentoFdse(ctx: ContestoFdse): Promise<EsitoFdse> {
  try {
    const iniziale = await foglioDellaCorsa(ctx.supabase, ctx.autistaId, ctx.corsa.id);
    if (!iniziale.disponibile) return { stato: "non_disponibile" };
    if (iniziale.errore) return { stato: "errore", messaggio: iniziale.errore };
    let foglio = iniziale.foglio;

    const piano = pianoFdse(foglio?.stato ?? null, ctx.momento, { km: ctx.km });
    if (piano.tipo === "gia_registrato") return { stato: "gia_registrato", foglio };
    if (piano.tipo === "non_applicabile") return { stato: "non_applicabile", foglio, messaggio: piano.motivo };

    const passiRpc = piano.passi.filter((p): p is Exclude<PassoFdse, "crea"> => p !== "crea");
    if (passiRpc.length && !ctx.posizione) return { stato: "posizione_mancante", foglio, momento: ctx.momento };

    if (passiRpc.length && inRitardo(ctx.registratoIl)) {
      const messaggio = `${etichettaMomento[ctx.momento]} arrivato al server oltre ${RITARDO_MAX_MS / 60000} minuti dopo (rete assente): non riportato sul foglio, registralo sul cartaceo`;
      if (ctx.documentaRitardo) {
        await ctx.supabase.from("fdse_malfunzionamenti").insert({
          autista_id: ctx.autistaId,
          inizio_at: new Date(ctx.registratoIl!).toISOString(),
          fine_at: new Date().toISOString(),
          origine: ctx.modalita === "service" ? "server" : "client",
          errore: `App autista offline: ${etichettaMomento[ctx.momento].toLowerCase()} non registrato in tempo reale`,
        });
      }
      return { stato: "ritardo", messaggio };
    }

    for (const passo of piano.passi) {
      if (passo === "crea") {
        const creato = await creaFoglio(ctx);
        if ("stato" in creato) return creato;
        foglio = (await foglioDellaCorsa(ctx.supabase, ctx.autistaId, ctx.corsa.id)).foglio ?? { ...vuoto, id: creato.id };
        continue;
      }
      const { error } = await eseguiPasso(ctx, passo, foglio!.id);
      if (error) return { stato: "errore", messaggio: messaggioErrore(error) };
    }

    const finale = (await foglioDellaCorsa(ctx.supabase, ctx.autistaId, ctx.corsa.id)).foglio ?? foglio;
    if (piano.tipo === "serve_partenza") {
      return {
        stato: "serve_partenza",
        foglio: finale,
        messaggio: "registra la partenza con i km del contachilometri (app o web), poi l'inizio servizio",
      };
    }
    return { stato: "registrato", momento: ctx.momento, foglio: finale! };
  } catch (e) {
    return { stato: "errore", messaggio: e instanceof Error ? e.message : "errore imprevisto" };
  }
}

const vuoto: FoglioBreve = {
  id: "", codice: "", stato: "bozza", partenza_at: null, inizio_at: null, fine_at: null, arrivo_at: null, partenza_km: null,
};
