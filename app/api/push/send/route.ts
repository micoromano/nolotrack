import { createClient } from "@/lib/supabase/server";
import webpush from "web-push";
import { NextResponse } from "next/server";
import { apnsConfigurato, fcmConfigurato, inviaAPNs, inviaFCM } from "@/lib/push-nativo";

export async function POST(req: Request) {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const webPushAttivo = !!(vapidPublicKey && vapidPrivateKey);
  if (!webPushAttivo && !fcmConfigurato() && !apnsConfigurato()) {
    return NextResponse.json({ error: "Push notifications non configurate" }, { status: 503 });
  }
  if (webPushAttivo) {
    webpush.setVapidDetails(
      "mailto:" + (process.env.GMAIL_USER ?? "admin@nolotrack.app"),
      vapidPublicKey!,
      vapidPrivateKey!
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { title, body, url, tag } = await req.json();

  const nativi = await inviaPushNativi(supabase, user.id, { title, body, url, tag });

  const { data: subs } = webPushAttivo
    ? await supabase.from("push_subscriptions").select("endpoint, p256dh, auth").eq("autista_id", user.id)
    : { data: [] as { endpoint: string; p256dh: string; auth: string }[] };

  if (!subs?.length) return NextResponse.json({ ok: true, sent: nativi });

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

  return NextResponse.json({ ok: true, sent: results.length - failed.length + nativi });
}

// Push nativi (app Capacitor): FCM per Android, APNs per iOS. Ritorna quanti inviati.
async function inviaPushNativi(
  supabase: Awaited<ReturnType<typeof createClient>>,
  autistaId: string,
  msg: { title: string; body: string; url?: string; tag?: string }
): Promise<number> {
  if (!fcmConfigurato() && !apnsConfigurato()) return 0;
  const { data: tokens, error } = await supabase
    .from("push_tokens_nativi")
    .select("token, piattaforma")
    .eq("autista_id", autistaId);
  if (error || !tokens?.length) return 0;

  const esiti = await Promise.all(
    tokens.map(async (t) => {
      if (t.piattaforma === "android" && fcmConfigurato()) return { token: t.token, esito: await inviaFCM(t.token, msg) };
      if (t.piattaforma === "ios" && apnsConfigurato()) return { token: t.token, esito: await inviaAPNs(t.token, msg) };
      return null;
    })
  );

  const scaduti = esiti.filter((e) => e && !e.esito.ok && e.esito.tokenScaduto).map((e) => e!.token);
  if (scaduti.length) await supabase.from("push_tokens_nativi").delete().in("token", scaduti);
  return esiti.filter((e) => e?.esito.ok).length;
}
