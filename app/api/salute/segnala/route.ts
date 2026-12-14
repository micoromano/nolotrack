import { NextResponse } from "next/server";
import { percorsoSicuro } from "@/lib/salute-supabase";
import { inviaAlert, registraAvvisoClient, testoAlert, verificaSupabase } from "@/lib/salute-supabase-server";

/**
 * POST /api/salute/segnala — un client (browser o pagina /non-disponibile) segnala che
 * Supabase non risponde anche dopo i tentativi automatici.
 *
 * Pubblica per forza (con Supabase giù non c'è modo di verificare la sessione), quindi:
 * - la mail parte solo se il server stesso conferma il guasto (nessuno può farla partire a vuoto);
 * - al massimo una mail ogni 30 minuti per istanza;
 * - dal client si accettano solo uno stato numerico e un percorso interno.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  let status = 0;
  let percorso = "-";
  try {
    const body = (await req.json()) as { status?: unknown; percorso?: unknown };
    if (typeof body.status === "number" && Number.isInteger(body.status)) status = body.status;
    if (typeof body.percorso === "string") percorso = percorsoSicuro(body.percorso, "-");
  } catch {
    // body facoltativo
  }

  const esito = await verificaSupabase();
  if (esito.ok) return NextResponse.json({ ricevuto: true, supabase: "ok" }, { status: 202 });
  if (!registraAvvisoClient()) return NextResponse.json({ ricevuto: true, supabase: "ko" }, { status: 202 });

  const { oggetto, testo } = testoAlert(
    esito,
    "segnalazione dall'app",
    `Errore visto dal client: ${status === 0 ? "rete" : `HTTP ${status}`} su ${percorso}`,
  );
  await inviaAlert(oggetto, testo);
  return NextResponse.json({ ricevuto: true, supabase: "ko" }, { status: 202 });
}
