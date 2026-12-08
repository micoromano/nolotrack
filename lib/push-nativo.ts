import { createSign, createPrivateKey, sign as cryptoSign } from "crypto";
import http2 from "http2";

/**
 * Invio push NATIVI per il guscio Capacitor:
 * - Android → Firebase Cloud Messaging HTTP v1 (service account)
 * - iOS     → APNs diretto con chiave .p8 (token-based auth)
 *
 * Nessuna dipendenza extra: i JWT sono firmati con `crypto` di Node.
 * Se le env var di una piattaforma mancano, quella piattaforma viene saltata.
 *
 * Env:
 *   FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY   (dal JSON del service account Firebase)
 *   APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY, APNS_BUNDLE_ID (default com.nolotrack.app),
 *   APNS_PRODUCTION ("true" per App Store/TestFlight, altrimenti sandbox)
 */

export interface MessaggioPush {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export type EsitoInvio = { ok: true } | { ok: false; tokenScaduto: boolean; errore: string };

const b64url = (input: Buffer | string) =>
  Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const pem = (v: string) => v.replace(/\\n/g, "\n");

// ── FCM (Android) ───────────────────────────────────────────────

let fcmToken: { valore: string; scade: number } | null = null;

export function fcmConfigurato(): boolean {
  return !!(process.env.FCM_PROJECT_ID && process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY);
}

async function accessTokenFCM(): Promise<string> {
  const ora = Math.floor(Date.now() / 1000);
  if (fcmToken && fcmToken.scade - 60 > ora) return fcmToken.valore;

  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: process.env.FCM_CLIENT_EMAIL,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: ora,
      exp: ora + 3600,
    })
  );
  const firma = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(pem(process.env.FCM_PRIVATE_KEY!));
  const assertion = `${header}.${claims}.${b64url(firma)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`OAuth FCM fallito: ${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  fcmToken = { valore: json.access_token, scade: ora + json.expires_in };
  return json.access_token;
}

export async function inviaFCM(token: string, msg: MessaggioPush): Promise<EsitoInvio> {
  try {
    const accessToken = await accessTokenFCM();
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${process.env.FCM_PROJECT_ID}/messages:send`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: msg.title, body: msg.body },
            data: { url: msg.url ?? "/dashboard", ...(msg.tag ? { tag: msg.tag } : {}) },
            android: { priority: "high", notification: msg.tag ? { tag: msg.tag } : undefined },
          },
        }),
      }
    );
    if (res.ok) return { ok: true };
    const testo = await res.text();
    const tokenScaduto = res.status === 404 || testo.includes("UNREGISTERED");
    return { ok: false, tokenScaduto, errore: `FCM ${res.status}: ${testo.slice(0, 200)}` };
  } catch (e) {
    return { ok: false, tokenScaduto: false, errore: (e as Error).message };
  }
}

// ── APNs (iOS) ──────────────────────────────────────────────────

let apnsJwt: { valore: string; creato: number } | null = null;

export function apnsConfigurato(): boolean {
  return !!(process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID && process.env.APNS_PRIVATE_KEY);
}

function jwtAPNs(): string {
  const ora = Math.floor(Date.now() / 1000);
  // Apple accetta lo stesso token per max 60 minuti e rifiuta rigenerazioni troppo frequenti
  if (apnsJwt && ora - apnsJwt.creato < 50 * 60) return apnsJwt.valore;

  const header = b64url(JSON.stringify({ alg: "ES256", kid: process.env.APNS_KEY_ID }));
  const claims = b64url(JSON.stringify({ iss: process.env.APNS_TEAM_ID, iat: ora }));
  const chiave = createPrivateKey(pem(process.env.APNS_PRIVATE_KEY!));
  const firma = cryptoSign("sha256", Buffer.from(`${header}.${claims}`), { key: chiave, dsaEncoding: "ieee-p1363" });
  const valore = `${header}.${claims}.${b64url(firma)}`;
  apnsJwt = { valore, creato: ora };
  return valore;
}

export function inviaAPNs(token: string, msg: MessaggioPush): Promise<EsitoInvio> {
  const host =
    process.env.APNS_PRODUCTION === "true" ? "https://api.push.apple.com" : "https://api.sandbox.push.apple.com";

  return new Promise((resolve) => {
    let client: http2.ClientHttp2Session;
    try {
      client = http2.connect(host);
    } catch (e) {
      resolve({ ok: false, tokenScaduto: false, errore: (e as Error).message });
      return;
    }
    client.on("error", (e) => resolve({ ok: false, tokenScaduto: false, errore: e.message }));

    const payload = JSON.stringify({
      aps: { alert: { title: msg.title, body: msg.body }, sound: "default", ...(msg.tag ? { "thread-id": msg.tag } : {}) },
      url: msg.url ?? "/dashboard",
    });

    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${jwtAPNs()}`,
      "apns-topic": process.env.APNS_BUNDLE_ID ?? "com.nolotrack.app",
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });

    let status = 0;
    let risposta = "";
    req.setEncoding("utf8");
    req.on("response", (h) => (status = Number(h[":status"])));
    req.on("data", (c) => (risposta += c));
    req.on("end", () => {
      client.close();
      if (status === 200) return resolve({ ok: true });
      const tokenScaduto = status === 410 || risposta.includes("BadDeviceToken") || risposta.includes("Unregistered");
      resolve({ ok: false, tokenScaduto, errore: `APNs ${status}: ${risposta.slice(0, 200)}` });
    });
    req.on("error", (e) => {
      client.close();
      resolve({ ok: false, tokenScaduto: false, errore: e.message });
    });
    req.end(payload);
  });
}
