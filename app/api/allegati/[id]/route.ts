import { NextResponse } from "next/server";
import { utenteDaRichiesta } from "@/lib/supabase/richiesta";
import { configR2, eliminaOggetto, urlFirmato } from "@/lib/r2";
import { isUuid, SCADENZA_DOWNLOAD_SEC } from "@/lib/allegati";

type Ctx = { params: Promise<{ id: string }> };

async function carica(req: Request, id: string) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return { risposta: NextResponse.json({ error: "Non autenticato" }, { status: 401 }) };
  if (!isUuid(id)) return { risposta: NextResponse.json({ error: "Id non valido" }, { status: 400 }) };
  const cfg = configR2();
  if (!cfg) return { risposta: NextResponse.json({ error: "Archivio allegati (Cloudflare R2) non configurato" }, { status: 503 }) };
  const { data } = await auth.supabase
    .from("allegati")
    .select("id, chiave_r2, nome_file, content_type")
    .eq("id", id)
    .eq("autista_id", auth.user.id)
    .maybeSingle();
  if (!data) return { risposta: NextResponse.json({ error: "Allegato non trovato" }, { status: 404 }) };
  return { auth, cfg, allegato: data };
}

/** GET — URL di download firmato (scadenza breve). ?download=1 forza il salvataggio. */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const r = await carica(req, id);
  if (r.risposta) return r.risposta;
  const download = new URL(req.url).searchParams.get("download") === "1";
  const url = await urlFirmato(r.cfg, "GET", r.allegato.chiave_r2, SCADENZA_DOWNLOAD_SEC, {
    contentType: r.allegato.content_type,
    nomeDownload: r.allegato.nome_file,
    inline: !download,
  });
  return NextResponse.json({ url, scadenzaSec: SCADENZA_DOWNLOAD_SEC });
}

/** DELETE — elimina l'oggetto su R2 e poi i metadati. */
export async function DELETE(req: Request, { params }: Ctx) {
  const { id } = await params;
  const r = await carica(req, id);
  if (r.risposta) return r.risposta;
  try {
    await eliminaOggetto(r.cfg, r.allegato.chiave_r2);
  } catch {
    return NextResponse.json({ error: "Archivio allegati non raggiungibile, riprova" }, { status: 502 });
  }
  const { error } = await r.auth.supabase.from("allegati").delete().eq("id", id).eq("autista_id", r.auth.user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
