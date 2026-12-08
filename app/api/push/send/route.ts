import { createClient } from "@/lib/supabase/server";
import webpush from "web-push";
import { NextResponse } from "next/server";
import { apnsConfigurato, fcmConfigurato, inviaAPNs, inviaFCM } from "@/lib/push-nativo";
import { inviaExpo } from "@/lib/push-expo";

type Supabase = Awaited<ReturnType<typeof createClient>>;
interface Messaggio { title: string; body: string; url?: string; tag?: string; corsaId?: string }
interface TokenNativo { token: string; piattaforma: "ios" | "android"; app: "capacitor" | "expo" }

/**
 * Invia la notifica su tutti i canali disponibili:
 * - web push (VAPID) → push_subscriptions
 * - guscio Capacitor → FCM (Android) / APNs (iOS), push_tokens_nativi app='capacitor'
 * - app autista Expo → servizio Expo Push, push_tokens_nativi app='expo'
 *   (non richiede credenziali sul server: basta che l'autista abbia un device registrato)
 * Risponde 503 solo se nessun canale è configurato.
 */
export async function POST(req: Request) {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  const webPushAttivo = !!(vapidPublicKey && vapidPrivateKey);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { title, body, url, tag, corsaId } = (await req.json().catch(() => ({}))) as Messaggio;
  const msg: Messaggio = { title, body, url, tag, corsaId };

  // Tabella assente (migrazione non eseguita) → nessun token nativo, nessun errore
  const { data: righe, error } = await supabase
    .from("push_tokens_nativi")
    .select("token, piattaforma, app")
    .eq("autista_id", user.id);
  const tokens = (error ? [] : righe ?? []) as TokenNativo[];
  const tokenExpo = tokens.filter((t) => t.app === "expo");
  const tokenCapacitor = tokens.filter((t) => t.app !== "expo");

  if (!webPushAttivo && !fcmConfigurato() && !apnsConfigurato() && !tokenExpo.length) {
    return NextResponse.json({ error: "Push notifications non configurate" }, { status: 503 });
  }

  const [web, nativi, expo] = await Promise.all([
    webPushAttivo ? inviaWebPush(supabase, user.id, msg, vapidPublicKey!, vapidPrivateKey!) : 0,
    inviaPushNativi(supabase, tokenCapacitor, msg),
    inviaPushExpo(supabase, tokenExpo, msg),
  ]);

  return NextResponse.json({ ok: true, sent: web + nativi + expo });
}

async function inviaWebPush(supabase: Supabase, autistaId: string, msg: Messaggio, pub: string, priv: string): Promise<number> {
  webpush.setVapidDetails("mailto:" + (process.env.GMAIL_USER ?? "admin@nolotrack.app"), pub, priv);

  const { data: subs } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("autista_id", autistaId);
  if (!subs?.length) return 0;

  const payload = JSON.stringify({ title: msg.title, body: msg.body, url: msg.url ?? "/dashboard", tag: msg.tag });
  const results = await Promise.allSettled(
    subs.map((s) => webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload))
  );

  const expiredEndpoints = subs.filter((_, i) => results[i].status === "rejected").map((s) => s.endpoint);
  // rimuovi subscription scadute
  if (expiredEndpoints.length) await supabase.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
  return results.length - expiredEndpoints.length;
}

// Push nativi (guscio Capacitor): FCM per Android, APNs per iOS. Ritorna quanti inviati.
async function inviaPushNativi(supabase: Supabase, tokens: TokenNativo[], msg: Messaggio): Promise<number> {
  if (!tokens.length || (!fcmConfigurato() && !apnsConfigurato())) return 0;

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

// App autista Expo: se il payload contiene corsaId il tap apre il servizio.
async function inviaPushExpo(supabase: Supabase, tokens: TokenNativo[], msg: Messaggio): Promise<number> {
  if (!tokens.length) return 0;
  const { inviati, scaduti } = await inviaExpo(tokens.map((t) => t.token), msg);
  if (scaduti.length) await supabase.from("push_tokens_nativi").delete().in("token", scaduti);
  return inviati;
}
