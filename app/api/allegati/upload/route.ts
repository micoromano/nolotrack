import { NextResponse } from "next/server";
import { utenteDaRichiesta } from "@/lib/supabase/richiesta";
import { configR2, urlFirmato } from "@/lib/r2";
import { costruisciChiave, richiestaUploadSchema, SCADENZA_UPLOAD_SEC, validaFile } from "@/lib/allegati";
import { entitaDellUtente } from "@/lib/allegati-server";

/**
 * POST /api/allegati/upload — chiede un URL presigned per caricare un file su R2.
 * Body: { entita, entitaId, nomeFile, contentType, dimensione }
 * Risposta: { uploadUrl, chiave, headers, scadenzaSec }. Dopo il PUT il client
 * conferma con POST /api/allegati (che ricontrolla l'oggetto caricato).
 */
export async function POST(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const cfg = configR2();
  if (!cfg) return NextResponse.json({ error: "Archivio allegati (Cloudflare R2) non configurato" }, { status: 503 });

  const parsed = richiestaUploadSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dati non validi" }, { status: 400 });
  const { entita, entitaId, contentType, dimensione } = parsed.data;

  const valido = validaFile(contentType, dimensione);
  if (!valido.ok) return NextResponse.json({ error: valido.errore }, { status: 400 });

  if (!(await entitaDellUtente(auth.supabase, auth.user.id, entita, entitaId))) {
    return NextResponse.json({ error: "Elemento non trovato" }, { status: 404 });
  }

  const chiave = costruisciChiave(auth.user.id, entita, entitaId, contentType);
  const uploadUrl = await urlFirmato(cfg, "PUT", chiave, SCADENZA_UPLOAD_SEC, { contentType });
  return NextResponse.json({
    uploadUrl,
    chiave,
    headers: { "Content-Type": contentType },
    scadenzaSec: SCADENZA_UPLOAD_SEC,
  });
}
