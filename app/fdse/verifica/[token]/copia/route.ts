import { NextResponse } from "next/server";
import { adminClient, caricaFogliCompleti, fogliDaEsibirePer, hashToken, rispostaJson, tokenFormatoValido } from "@/lib/fdse-server";
import { scaduto } from "@/lib/fdse";

/**
 * GET — copia digitale estratta dall'agente tramite QR code (art. 6 c.1
 * lett. b). Pubblica ma accessibile solo con token valido e non scaduto.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!tokenFormatoValido(token)) return NextResponse.json({ error: "Codice non valido" }, { status: 404 });

  const admin = adminClient();
  if (!admin) return NextResponse.json({ error: "Servizio non disponibile" }, { status: 503 });

  const { data: esibizione } = await admin
    .from("fdse_esibizioni")
    .select("id, autista_id, scade_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (!esibizione) return NextResponse.json({ error: "Codice non valido" }, { status: 404 });
  if (scaduto(esibizione.scade_at)) return NextResponse.json({ error: "Codice scaduto" }, { status: 410 });

  const fogli = await fogliDaEsibirePer(admin, esibizione.autista_id);
  const completi = await caricaFogliCompleti(admin, fogli);

  await admin.from("fdse_accessi").insert({
    autista_id: esibizione.autista_id, canale: "verifica_qr", esibizione_id: esibizione.id,
  });
  if (fogli.length) {
    await admin.from("fdse_eventi").insert(
      fogli.map(f => ({ foglio_id: f.id, tipo: "esibizione", dati: { canale: "qr_copia", esibizione_id: esibizione.id } })),
    );
  }

  const giorno = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  return rispostaJson(completi, `fogli-servizio-${giorno}`, { esibizione: "controllo su strada — copia estratta tramite QR code" });
}
