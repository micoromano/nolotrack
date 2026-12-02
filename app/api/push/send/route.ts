import { createClient } from "@/lib/supabase/server";
import webpush from "web-push";
import { NextResponse } from "next/server";
import { inviaExpo } from "@/lib/push-expo";

export async function POST(req: Request) {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublicKey || !vapidPrivateKey) {
    // Senza VAPID niente web push, ma l'app autista Expo può comunque ricevere
    return inviaSoloExpo(req);
  }
  webpush.setVapidDetails(
    "mailto:" + (process.env.GMAIL_USER ?? "admin@nolotrack.app"),
    vapidPublicKey,
    vapidPrivateKey
  );

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { title, body, url, tag, corsaId } = await req.json();
  const expo = await inviaPushExpo(supabase, user.id, { title, body, url, corsaId });

  const { data: subs } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("autista_id", user.id);

  if (!subs?.length) return NextResponse.json({ ok: true, sent: expo });

  const payload = JSON.stringify({ title, body, url: url ?? "/dashboard", tag });

  const results = await Promise.allSettled(
    subs.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload
      )
    )
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length) {
    // rimuovi subscription scadute
    const expiredEndpoints = subs
      .filter((_, i) => results[i].status === "rejected")
      .map((s) => s.endpoint);
    await supabase.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
  }

  return NextResponse.json({ ok: true, sent: results.length - failed.length + expo });
}

// ── App autista Expo (tabella push_tokens_nativi, app = 'expo') ──

async function inviaPushExpo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  autistaId: string,
  msg: { title: string; body: string; url?: string; corsaId?: string }
): Promise<number> {
  const { data: righe, error } = await supabase
    .from("push_tokens_nativi")
    .select("token")
    .eq("autista_id", autistaId)
    .eq("app", "expo");
  if (error || !righe?.length) return 0; // tabella non ancora creata o nessun device
  const { inviati, scaduti } = await inviaExpo(righe.map((r) => r.token), msg);
  if (scaduti.length) await supabase.from("push_tokens_nativi").delete().in("token", scaduti);
  return inviati;
}

async function inviaSoloExpo(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const { title, body, url, corsaId } = await req.json();
  const sent = await inviaPushExpo(supabase, user.id, { title, body, url, corsaId });
  if (!sent) return NextResponse.json({ error: "Push notifications non configurate" }, { status: 503 });
  return NextResponse.json({ ok: true, sent });
}
