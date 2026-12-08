import { NextResponse } from "next/server";
import { confermaValida, normalizzaMotivo, scadenzaRichiesta, TESTO_CONFERMA } from "@/lib/cancellazione";
import { utenteDaRichiesta } from "@/lib/supabase/richiesta";

/**
 * Cancellazione dell'account avviata dall'utente (web, guscio Capacitor, app Expo).
 * GET    → stato della richiesta aperta (se c'è)
 * POST   → { conferma: "ELIMINA", motivo? } crea la richiesta
 * DELETE → annulla la richiesta aperta
 * L'esecuzione la fa un admin da /dashboard/admin/cancellazioni entro 30 giorni.
 */

export async function GET(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const { data, error } = await auth.supabase
    .from("richieste_cancellazione")
    .select("id, stato, richiesta_at")
    .eq("autista_id", auth.user.id)
    .eq("stato", "richiesta")
    .maybeSingle();
  if (error) return NextResponse.json({ disponibile: false, richiesta: null });
  return NextResponse.json({
    disponibile: true,
    richiesta: data ? { ...data, scadenza: scadenzaRichiesta(data.richiesta_at).toISOString() } : null,
  });
}

export async function POST(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { conferma?: unknown; motivo?: unknown };
  if (!confermaValida(body.conferma)) {
    return NextResponse.json({ error: `Per confermare scrivi ${TESTO_CONFERMA}` }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("richieste_cancellazione")
    .insert({ autista_id: auth.user.id, email: auth.user.email ?? null, motivo: normalizzaMotivo(body.motivo) })
    .select("id, stato, richiesta_at")
    .single();

  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "Hai già una richiesta di cancellazione aperta" }, { status: 409 });
    return NextResponse.json({ error: "Cancellazione non disponibile al momento, scrivici via email" }, { status: 503 });
  }

  await avvisaAdmin(auth.user.email ?? auth.user.id).catch(() => {});
  return NextResponse.json({ ok: true, richiesta: { ...data, scadenza: scadenzaRichiesta(data.richiesta_at).toISOString() } });
}

export async function DELETE(req: Request) {
  const auth = await utenteDaRichiesta(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const { data, error } = await auth.supabase
    .from("richieste_cancellazione")
    .update({ stato: "annullata", chiusa_at: new Date().toISOString() })
    .eq("autista_id", auth.user.id)
    .eq("stato", "richiesta")
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Nessuna richiesta aperta" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

/** Email all'amministratore (best effort, solo se Gmail è configurato). */
async function avvisaAdmin(chi: string) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) return;
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  await transport.sendMail({
    from: user,
    to: user,
    subject: "NoloTrack — richiesta di cancellazione account",
    text: `L'utente ${chi} ha chiesto la cancellazione dell'account.\n\nVa eseguita entro 30 giorni da ${app}/dashboard/admin/cancellazioni`,
  });
}
