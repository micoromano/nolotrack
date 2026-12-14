import { NextResponse } from "next/server";
import { cronAutorizzato } from "@/lib/pulizia-r2";
import { inviaAlert, testoAlert, verificaSupabase } from "@/lib/salute-supabase-server";

/**
 * GET /api/cron/salute-supabase — Vercel Cron (vercel.json), ogni giorno.
 * 1. Keep-alive: una query al giorno impedisce l'ibernazione per inattività.
 * 2. Health check: se Supabase non risponde nemmeno dopo l'attesa di risveglio,
 *    manda una mail ad ALERT_EMAIL (o GMAIL_USER). Protetto da CRON_SECRET.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ATTESA_RISVEGLIO_MS = 20_000;

export async function GET(req: Request) {
  if (!cronAutorizzato(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  }

  let esito = await verificaSupabase();
  if (!esito.ok) {
    // Un progetto ibernato si risveglia alla prima richiesta: si concede un secondo tentativo
    await new Promise(r => setTimeout(r, ATTESA_RISVEGLIO_MS));
    esito = await verificaSupabase();
  }
  if (esito.ok) return NextResponse.json({ ok: true, status: esito.status, durataMs: esito.durataMs });

  const { oggetto, testo } = testoAlert(esito, "controllo giornaliero (Vercel Cron)");
  const avvisato = await inviaAlert(oggetto, testo);
  return NextResponse.json({ ...esito, avvisato }, { status: 503 });
}
