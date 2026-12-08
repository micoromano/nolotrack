import { NextResponse } from "next/server";
import { adminClient } from "@/lib/fdse-server";
import { configR2, elencaOggetti, eliminaOggetto } from "@/lib/r2";
import { cronAutorizzato, selezionaOrfani } from "@/lib/pulizia-r2";

/**
 * GET /api/cron/pulizia-r2 — eseguito ogni notte da Vercel Cron (vercel.json).
 * Elimina dal bucket R2 i file caricati ma mai confermati (nessuna riga in
 * `allegati`) da più di 24 ore. Protetto da CRON_SECRET.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!cronAutorizzato(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }
  const cfg = configR2();
  const admin = adminClient();
  if (!cfg || !admin) {
    return NextResponse.json({ ok: true, saltato: "R2 o service role non configurati" });
  }

  const oggetti = await elencaOggetti(cfg);
  if (!oggetti.length) return NextResponse.json({ ok: true, esaminati: 0, eliminati: 0 });

  // Chiavi registrate, a blocchi (limite lunghezza URL PostgREST)
  const registrate = new Set<string>();
  for (let i = 0; i < oggetti.length; i += 200) {
    const blocco = oggetti.slice(i, i + 200).map(o => o.chiave);
    const { data, error } = await admin.from("allegati").select("chiave_r2").in("chiave_r2", blocco);
    if (error) {
      // Tabella mancante o errore: non si cancella nulla alla cieca
      return NextResponse.json({ error: `Lettura allegati fallita: ${error.message}` }, { status: 500 });
    }
    for (const r of data ?? []) registrate.add(r.chiave_r2 as string);
  }

  const orfani = selezionaOrfani(oggetti, registrate, new Date());
  let eliminati = 0;
  const errori: string[] = [];
  for (const o of orfani) {
    try {
      await eliminaOggetto(cfg, o.chiave);
      eliminati++;
    } catch (e) {
      errori.push(`${o.chiave}: ${(e as Error).message}`);
    }
  }

  return NextResponse.json({ ok: errori.length === 0, esaminati: oggetti.length, eliminati, errori: errori.slice(0, 20) });
}
