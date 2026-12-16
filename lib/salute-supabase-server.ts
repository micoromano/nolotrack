import { INTERVALLO_ALERT_MS, puoAvvisare } from "@/lib/salute-supabase";

export interface EsitoSalute {
  ok: boolean;
  /** Stato HTTP, 0 se errore di rete o timeout. */
  status: number;
  durataMs: number;
  dettaglio?: string;
}

/**
 * Interroga il database con una query minima via PostgREST.
 * Serve sia da controllo sia da keep-alive (un progetto con traffico non viene ibernato).
 */
export async function verificaSupabase(fetchImpl: typeof fetch = fetch, timeoutMs = 10_000): Promise<EsitoSalute> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chiave = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chiave) return { ok: false, status: 0, durataMs: 0, dettaglio: "Variabili Supabase non configurate" };

  const inizio = Date.now();
  try {
    const res = await fetchImpl(`${url.replace(/\/$/, "")}/rest/v1/autisti?select=id&limit=1`, {
      headers: { apikey: chiave, Authorization: `Bearer ${chiave}` },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const durataMs = Date.now() - inizio;
    if (res.ok) {
      await res.body?.cancel().catch(() => {});
      return { ok: true, status: res.status, durataMs };
    }
    const testo = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
    const titolo = /<title>([^<]*)<\/title>/i.exec(testo)?.[1]?.trim();
    return { ok: false, status: res.status, durataMs, dettaglio: titolo ?? testo };
  } catch (err) {
    return { ok: false, status: 0, durataMs: Date.now() - inizio, dettaglio: (err as Error).message };
  }
}

/** Destinatario degli avvisi: ALERT_EMAIL, altrimenti la casella Gmail mittente. */
export function destinatarioAlert(): string | null {
  return process.env.ALERT_EMAIL || process.env.GMAIL_USER || null;
}

/** Invia una mail di avviso via Gmail SMTP. Non lancia mai: ritorna false se non riesce. */
export async function inviaAlert(oggetto: string, testo: string): Promise<boolean> {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const to = destinatarioAlert();
  if (!user || !pass || !to) return false;
  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({ from: `"NoloTrack monitor" <${user}>`, to, subject: oggetto, text: testo });
    return true;
  } catch (err) {
    console.error("[salute-supabase] invio alert fallito:", (err as Error).message);
    return false;
  }
}

/** Ref del progetto dall'URL (https://<ref>.supabase.co); "_" apre la scelta del progetto. */
function refProgetto(): string {
  try {
    const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
    return host.endsWith(".supabase.co") ? host.split(".")[0] : "_";
  } catch {
    return "_";
  }
}

export function testoAlert(esito: EsitoSalute, origine: string, extra?: string): { oggetto: string; testo: string } {
  const quando = new Date().toLocaleString("it-IT", { timeZone: "Europe/Rome" });
  const stato = esito.status === 0 ? "errore di rete / timeout" : `HTTP ${esito.status}`;
  const oggetto = `⚠️ NoloTrack: Supabase non risponde (${stato})`;
  const righe = [
    `Il database Supabase di NoloTrack non risponde.`,
    ``,
    `Quando: ${quando}`,
    `Rilevato da: ${origine}`,
    `Esito: ${stato} in ${esito.durataMs} ms`,
    esito.dettaglio ? `Dettaglio: ${esito.dettaglio}` : "",
    extra ?? "",
    ``,
    `Cosa controllare:`,
    `- Stato del progetto: https://supabase.com/dashboard/project/${refProgetto()} (se "Paused", premi Restore)`,
    `- Stato del servizio: https://status.supabase.com`,
    ``,
    `Un 526 dal pool "hibernation-pool" vuol dire che il progetto era ibernato per inattività:`,
    `di solito si riattiva da solo entro un minuto.`,
  ];
  return { oggetto, testo: righe.filter((r, i, a) => r !== "" || a[i - 1] !== "").join("\n") };
}

// Throttle per istanza: evita raffiche di mail quando molti client segnalano insieme
let ultimoAvvisoClient = 0;

export function registraAvvisoClient(ora = Date.now()): boolean {
  if (!puoAvvisare(ora, ultimoAvvisoClient, INTERVALLO_ALERT_MS)) return false;
  ultimoAvvisoClient = ora;
  return true;
}
