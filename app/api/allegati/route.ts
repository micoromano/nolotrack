import { NextResponse } from "next/server";
import { utenteDaRichiesta } from "@/lib/supabase/richiesta";
import { configR2, eliminaOggetto, infoOggetto, urlFirmato } from "@/lib/r2";
import {
  chiaveAppartiene, confermaUploadSchema, DIMENSIONE_MAX, ENTITA_ALLEGATI, isUuid, nomeFileSicuro,
  SCADENZA_DOWNLOAD_SEC, type EntitaAllegato,
} from "@/lib/allegati";
import { entitaDellUtente, tabellaMancante } from "@/lib/allegati-server";
import type { Allegato } from "@/types";

/**
 * GET /api/allegati?entita=corsa&entitaId=<uuid> — elenco con URL di download firmati.
 * Risponde sempre 200 con { configurato, disponibile, allegati }: se R2 o la
 * tabella mancano l'interfaccia lo segnala senza rompersi.
 */
export async function GET(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const entita = searchParams.get("entita") as EntitaAllegato | null;
  const entitaId = searchParams.get("entitaId");
  if (!entita || !ENTITA_ALLEGATI.includes(entita) || !isUuid(entitaId)) {
    return NextResponse.json({ error: "Parametri non validi" }, { status: 400 });
  }

  const cfg = configR2();
  const { data, error } = await auth.supabase
    .from("allegati")
    .select("id, entita, entita_id, nome_file, content_type, dimensione, created_at, chiave_r2")
    .eq("autista_id", auth.user.id)
    .eq("entita", entita)
    .eq("entita_id", entitaId)
    .order("created_at");

  if (error) {
    return NextResponse.json({ configurato: !!cfg, disponibile: false, allegati: [], ...(tabellaMancante(error) ? {} : { error: error.message }) });
  }

  const allegati: Allegato[] = await Promise.all(
    (data ?? []).map(async ({ chiave_r2, ...a }) => ({
      ...a,
      url: cfg
        ? await urlFirmato(cfg, "GET", chiave_r2, SCADENZA_DOWNLOAD_SEC, {
            contentType: a.content_type,
            nomeDownload: a.nome_file,
            inline: true,
          })
        : null,
    }))
  );
  return NextResponse.json({ configurato: !!cfg, disponibile: true, allegati });
}

/**
 * POST /api/allegati — conferma un upload già eseguito sull'URL presigned e
 * registra i metadati. Controlla che la chiave sia dell'utente e dell'entità,
 * e che l'oggetto su R2 esista e non superi il limite (altrimenti lo elimina).
 */
export async function POST(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const cfg = configR2();
  if (!cfg) return NextResponse.json({ error: "Archivio allegati (Cloudflare R2) non configurato" }, { status: 503 });

  const parsed = confermaUploadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  const { chiave, entita, entitaId, nomeFile, contentType } = parsed.data;

  if (!chiaveAppartiene(chiave, auth.user.id, entita, entitaId, contentType)) {
    return NextResponse.json({ error: "Chiave non valida" }, { status: 403 });
  }
  if (!(await entitaDellUtente(auth.supabase, auth.user.id, entita, entitaId))) {
    return NextResponse.json({ error: "Elemento non trovato" }, { status: 404 });
  }

  // Idempotente: una conferma ripetuta (retry dalla coda offline) ritorna l'allegato esistente
  const { data: esistente } = await auth.supabase.from("allegati").select("id").eq("chiave_r2", chiave).maybeSingle();
  if (esistente) return NextResponse.json({ ok: true, id: esistente.id });

  const info = await infoOggetto(cfg, chiave).catch(() => undefined);
  if (info === undefined) return NextResponse.json({ error: "Archivio allegati non raggiungibile" }, { status: 502 });
  if (info === null) return NextResponse.json({ error: "File non trovato: caricamento non completato" }, { status: 409 });
  if (info.dimensione <= 0 || info.dimensione > DIMENSIONE_MAX || (info.contentType && info.contentType !== contentType)) {
    await eliminaOggetto(cfg, chiave).catch(() => {});
    return NextResponse.json({ error: "File non valido o troppo grande" }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("allegati")
    .insert({
      autista_id: auth.user.id,
      entita,
      entita_id: entitaId,
      chiave_r2: chiave,
      nome_file: nomeFileSicuro(nomeFile),
      content_type: contentType,
      dimensione: info.dimensione,
    })
    .select("id")
    .single();
  if (error) {
    if (tabellaMancante(error)) {
      await eliminaOggetto(cfg, chiave).catch(() => {});
      return NextResponse.json({ error: "Tabella allegati non ancora creata (migrazione da eseguire)" }, { status: 503 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id: data.id }, { status: 201 });
}
