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
  const { Browser } = await import("@capacitor/browser");
  await Browser.close().catch(() => {}); // su Android la Custom Tab può essersi già chiusa
  if (esito.tipo === "errore") return `/login?errore=${encodeURIComponent(esito.messaggio)}`;
  const { error } = await supabase.auth.exchangeCodeForSession(esito.codice);
  if (error) return `/login?errore=${encodeURIComponent("Accesso non completato, riprova")}`;
  return "/dashboard";
}
