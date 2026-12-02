import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

// Registra / rimuove il token push nativo (FCM/APNs) del device dell'autista.
// Chiamata dal guscio Capacitor (lib/native/push.ts) con la sessione cookie del WebView.

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { token, piattaforma } = (await req.json().catch(() => ({}))) as { token?: string; piattaforma?: string };
  if (!token || typeof token !== "string" || token.length > 4096) {
    return NextResponse.json({ error: "Token non valido" }, { status: 400 });
  }
  if (piattaforma !== "ios" && piattaforma !== "android") {
    return NextResponse.json({ error: "Piattaforma non valida" }, { status: 400 });
  }

  // Nota: se lo stesso device era loggato con un altro autista, l'upsert viene
  // bloccato dalla RLS (token di un altro utente) e torna errore: al logout
  // il client dovrebbe chiamare DELETE per liberare il token.
  const { error } = await supabase.from("push_tokens_nativi").upsert(
    { autista_id: user.id, token, piattaforma, app: "capacitor", aggiornato_il: new Date().toISOString() },
    { onConflict: "token" }
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  if (!token) return NextResponse.json({ error: "Token mancante" }, { status: 400 });
  await supabase.from("push_tokens_nativi").delete().eq("token", token).eq("autista_id", user.id);
  return NextResponse.json({ ok: true });
}
