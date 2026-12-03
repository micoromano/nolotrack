import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient, caricaFogliCompleti, fogliDaEsibirePer, rispostaJson } from "@/lib/fdse-server";

/**
 * GET — copia digitale dei fogli dall'ultima partenza dalla rimessa, da
 * inviare all'agente durante il controllo su strada (art. 6 c.1 lett. a:
 * consultazione sul dispositivo del conducente con invio contestuale di una
 * copia tramite l'applicativo). Formato JSON aperto, dati in chiaro.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const fogli = await fogliDaEsibirePer(supabase, user.id);
  const completi = await caricaFogliCompleti(supabase, fogli);

  await supabase.rpc("fdse_registra_accesso", { p_foglio: null, p_canale: "copia" });
  // Evento di esibizione nel registro di ciascun foglio (scrive solo il service role)
  const admin = adminClient();
  if (admin && fogli.length) {
    await admin.from("fdse_eventi").insert(fogli.map(f => ({ foglio_id: f.id, tipo: "esibizione", dati: { canale: "copia" } })));
  }

  const giorno = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  return rispostaJson(completi, `fogli-servizio-${giorno}`, { esibizione: "controllo su strada — copia inviata dal conducente" });
}
