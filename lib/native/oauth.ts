import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Login OAuth (Google) nel guscio Capacitor.
 *
 * Google rifiuta l'OAuth dentro le WebView ("disallowed_useragent"), quindi:
 * 1. chiediamo a Supabase l'URL di autorizzazione SENZA navigarci
 *    (skipBrowserRedirect) e lo apriamo in una Custom Tab / SFSafariViewController;
 * 2. a login finito Supabase rimanda a `com.nolotrack.app://auth/callback?code=…`,
 *    che Android/iOS riconsegnano all'app (evento `appUrlOpen`);
 * 3. la WebView scambia il codice: il code verifier PKCE è nei suoi cookie,
 *    salvato al punto 1 dal client Supabase del browser.
 *
 * In Supabase → Authentication → URL Configuration, `REDIRECT_NATIVO` deve
 * essere tra le Redirect URLs, altrimenti si torna al Site URL nel browser.
 */
export const SCHEMA_APP = "com.nolotrack.app";
export const REDIRECT_NATIVO = `${SCHEMA_APP}://auth/callback`;

export type EsitoRitornoOAuth =
  | { tipo: "codice"; codice: string }
  | { tipo: "errore"; messaggio: string }
  | null;

/** Interpreta un URL ricevuto dall'app: null se non è il ritorno del login. */
export function leggiRitornoOAuth(url: string): EsitoRitornoOAuth {
  if (!url.startsWith(`${REDIRECT_NATIVO}`)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { tipo: "errore", messaggio: "Risposta di accesso non valida" };
  }
  // Supabase mette gli errori in query o, per alcuni flussi, nel fragment
  const frammento = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  const param = (k: string) => parsed.searchParams.get(k) ?? frammento.get(k);
  const errore = param("error_description") ?? param("error");
  if (errore) return { tipo: "errore", messaggio: errore };
  const codice = param("code");
  if (!codice) return { tipo: "errore", messaggio: "Codice di accesso mancante" };
  return { tipo: "codice", codice };
}

/**
 * Un ritorno OAuth va gestito una volta sola: il codice vale una volta, e
 * `getLaunchUrl()` restituisce lo stesso URL per tutta la vita dell'app (anche
 * dopo un reload della WebView). Teniamo in sessionStorage gli URL già gestiti.
 */
const CHIAVE_RITORNI_GESTITI = "nolotrack_oauth_ritorni_gestiti";

export function ritornoGiaGestito(chiave: string, storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    const usati: string[] = JSON.parse(storage?.getItem(CHIAVE_RITORNI_GESTITI) ?? "[]");
    return usati.includes(chiave);
  } catch {
    return false;
  }
}

export function segnaRitornoGestito(chiave: string, storage: Pick<Storage, "getItem" | "setItem"> | null): void {
  if (!storage) return;
  try {
    const usati: string[] = JSON.parse(storage.getItem(CHIAVE_RITORNI_GESTITI) ?? "[]");
    storage.setItem(CHIAVE_RITORNI_GESTITI, JSON.stringify([...usati, chiave].slice(-10)));
  } catch {
    /* storage non disponibile: al peggio un secondo scambio fallisce e mostra l'errore */
  }
}

function sessionStorageSicuro(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** Avvia il login Google nel browser di sistema. */
export async function accediConGoogleNativo(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: REDIRECT_NATIVO, skipBrowserRedirect: true },
  });
  if (error || !data?.url) return error?.message ?? "Impossibile avviare l'accesso con Google";
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url: data.url, presentationStyle: "popover" });
  return null;
}

/**
 * Completa il login dopo il ritorno nell'app. Restituisce la pagina su cui
 * andare, o null se l'URL non riguarda il login.
 */
export async function completaLoginNativo(supabase: SupabaseClient, url: string): Promise<string | null> {
  const esito = leggiRitornoOAuth(url);
  if (!esito) return null;
  const storage = sessionStorageSicuro();
  if (ritornoGiaGestito(url, storage)) return null; // già gestito (es. avvio a freddo + evento, reload)
  segnaRitornoGestito(url, storage);
  const { Browser } = await import("@capacitor/browser");
  await Browser.close().catch(() => {}); // su Android la Custom Tab può essersi già chiusa
  if (esito.tipo === "errore") return `/login?errore=${encodeURIComponent(esito.messaggio)}`;
  const { error } = await supabase.auth.exchangeCodeForSession(esito.codice);
  if (error) return `/login?errore=${encodeURIComponent("Accesso non completato, riprova")}`;
  return "/dashboard";
}
