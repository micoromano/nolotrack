/**
 * Collegamento tra il flusso del servizio (bottoni WhatsApp / app autista)
 * e il foglio di servizio elettronico (FDSE). Logica pura, testata in
 * tests/unit/fdse-servizio.test.ts; l'esecuzione sta in lib/fdse-servizio-server.ts.
 *
 *   flusso servizio                  momento FDSE (decreto 20/11/2026)
 *   ─────────────────────────────    ─────────────────────────────────
 *   (app/web: "Partenza", km)    →   partenza  (rimessa / servizio precedente)
 *   ▶️ Inizio corsa              →   inizio servizio (prelievo dell'utente)
 *   🏁 Fine corsa                →   fine servizio (pseudonimizzazione), foglio "in rientro"
 *   (app/web: "Arrivo", km)      →   arrivo, solo sull'ultimo foglio prima del rientro
 *
 * Orari: sempre quelli del server (RPC SQL). Luoghi: GPS del telefono o
 * posizione condivisa su WhatsApp. I km si leggono dal contachilometri.
 */
import { foglioSchema, isoDaOraRoma, type FoglioInput } from "@/lib/fdse";
import type { AzioneServizio } from "@/lib/servizio";
import type { StatoFdse } from "@/types";

export type MomentoFdse = "partenza" | "inizio" | "fine" | "arrivo";
export type PassoFdse = "crea" | MomentoFdse;

/** Oltre questo ritardo tra il gesto dell'autista e l'arrivo al server, l'orario del server non è più attendibile. */
export const RITARDO_MAX_MS = 3 * 60_000;

export function momentoPerAzione(azione: AzioneServizio): MomentoFdse | null {
  if (azione === "inizio") return "inizio";
  if (azione === "fine_corsa") return "fine";
  return null;
}

export type PianoFdse =
  | { tipo: "esegui"; passi: PassoFdse[] }
  /** Manca la partenza (km dal contachilometri): si può solo preparare la bozza. */
  | { tipo: "serve_partenza"; passi: PassoFdse[] }
  | { tipo: "gia_registrato" }
  | { tipo: "non_applicabile"; motivo: string };

/**
 * Cosa fare sul foglio della corsa per registrare un momento.
 * Idempotente: se il momento è già registrato non si rifà nulla (retry della
 * coda offline, doppio tap, WhatsApp + app sullo stesso servizio).
 */
export function pianoFdse(
  statoFoglio: StatoFdse | null,
  momento: MomentoFdse,
  opzioni: { km?: number | null } = {},
): PianoFdse {
  const stato = statoFoglio === "annullato" ? null : statoFoglio;
  const haKm = opzioni.km != null && Number.isFinite(opzioni.km) && opzioni.km >= 0;
  const ordine: (StatoFdse | null)[] = [null, "bozza", "partito", "in_servizio", "rientro", "chiuso"];
  const pos = ordine.indexOf(stato);

  switch (momento) {
    case "partenza":
      if (pos >= ordine.indexOf("partito")) return { tipo: "gia_registrato" };
      if (!haKm) return { tipo: "non_applicabile", motivo: "Indica i km del contachilometri alla partenza" };
      return { tipo: "esegui", passi: stato === null ? ["crea", "partenza"] : ["partenza"] };

    case "inizio":
      if (pos >= ordine.indexOf("in_servizio")) return { tipo: "gia_registrato" };
      if (stato === "partito") return { tipo: "esegui", passi: ["inizio"] };
      if (haKm) return { tipo: "esegui", passi: stato === null ? ["crea", "partenza", "inizio"] : ["partenza", "inizio"] };
      return { tipo: "serve_partenza", passi: stato === null ? ["crea"] : [] };

    case "fine":
      if (pos >= ordine.indexOf("rientro")) return { tipo: "gia_registrato" };
      if (stato === "in_servizio") return { tipo: "esegui", passi: ["fine"] };
      return { tipo: "non_applicabile", motivo: "Inizio servizio non registrato sul foglio" };

    case "arrivo":
      if (stato === "chiuso") return { tipo: "gia_registrato" };
      if (stato !== "rientro") return { tipo: "non_applicabile", motivo: "Il foglio non è in rientro" };
      if (!haKm) return { tipo: "non_applicabile", motivo: "Indica i km del contachilometri all'arrivo" };
      return { tipo: "esegui", passi: ["arrivo"] };
  }
}

/** Il gesto è arrivato troppo tardi (coda offline, posizione inviata dopo minuti)? */
export function inRitardo(registratoIl: number | null | undefined, adesso: number = Date.now(), maxMs = RITARDO_MAX_MS): boolean {
  if (registratoIl == null || !Number.isFinite(registratoIl)) return false;
  return adesso - registratoIl > maxMs;
}

export interface CorsaPerFoglio {
  id: string;
  data: string;
  ora_partenza: string;
  origine: string;
  destinazione: string;
  cliente_nome?: string | null;
  agenzia?: string | null;
  n_pax?: number | null;
}

/**
 * Dati del nuovo foglio presi dalla corsa (stessi criteri di /dashboard/fdse/nuovo),
 * validati con lo schema FDSE esistente.
 */
export function datiFoglioDaCorsa(
  corsa: CorsaPerFoglio,
  extra: { targa: string; conducente: string; partenzaTipo: "rimessa" | "servizio_precedente" },
): { ok: true; dati: FoglioInput } | { ok: false; errore: string } {
  const parsed = foglioSchema.safeParse({
    corsa_id: corsa.id,
    targa: extra.targa,
    conducente_nome: extra.conducente,
    tipo_servizio: "viaggio",
    partenza_tipo: extra.partenzaTipo,
    partenza_prevista_luogo: corsa.origine,
    partenza_prevista_at: isoDaOraRoma(corsa.data, (corsa.ora_partenza ?? "00:00").slice(0, 5)),
    destinazione: corsa.destinazione,
    committente: corsa.agenzia ?? null,
    utente_nominativo: corsa.cliente_nome ?? null,
    n_pax: corsa.n_pax ?? 1,
    note: null,
  });
  if (!parsed.success) {
    const campi = Object.keys(parsed.error.flatten().fieldErrors).join(", ");
    return { ok: false, errore: `Dati del foglio non validi (${campi})` };
  }
  return { ok: true, dati: parsed.data };
}

export interface FoglioBreve {
  id: string;
  codice: string;
  stato: StatoFdse;
  partenza_at: string | null;
  inizio_at: string | null;
  fine_at: string | null;
  arrivo_at: string | null;
  partenza_km: number | null;
}

export type EsitoFdse =
  | { stato: "registrato"; momento: MomentoFdse; foglio: FoglioBreve }
  | { stato: "gia_registrato"; foglio: FoglioBreve | null }
  | { stato: "serve_partenza"; foglio: FoglioBreve | null; messaggio: string }
  | { stato: "posizione_mancante"; foglio: FoglioBreve | null; momento: MomentoFdse }
  | { stato: "vettore_mancante" }
  | { stato: "dati_mancanti"; messaggio: string }
  | { stato: "ritardo"; messaggio: string }
  | { stato: "non_applicabile"; foglio: FoglioBreve | null; messaggio: string }
  | { stato: "non_disponibile" }
  | { stato: "errore"; messaggio: string };

/** Testo breve per l'autista (WhatsApp / app). */
export function messaggioEsito(e: EsitoFdse): string | null {
  switch (e.stato) {
    case "registrato":
      return `📋 Foglio ${e.foglio.codice}: ${etichettaMomento[e.momento].toLowerCase()} registrato.`;
    case "serve_partenza":
    case "non_applicabile":
    case "dati_mancanti":
    case "ritardo":
      return `📋 FDSE: ${e.messaggio}`;
    case "vettore_mancante":
      return "📋 FDSE: configura i dati del vettore NCC nella web app per generare i fogli.";
    case "errore":
      return `📋 FDSE non aggiornato: ${e.messaggio}. Se il problema continua usa il foglio cartaceo.`;
    default:
      return null;
  }
}

export const etichettaMomento: Record<MomentoFdse, string> = {
  partenza: "Partenza",
  inizio: "Inizio servizio",
  fine: "Fine servizio",
  arrivo: "Arrivo",
};
