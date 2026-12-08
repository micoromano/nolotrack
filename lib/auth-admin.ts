import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Accessi amministrativi rafforzati: un admin deve avere la sessione
 * verificata con il secondo fattore (aal2). Il controllo vale per le pagine
 * (proxy.ts + layout admin) e per le API admin, che il proxy non intercetta.
 * Le stesse regole stanno anche nel database (public.e_admin(),
 * public.sessione_mfa(), RLS).
 */

export type EsitoMfa =
  | { stato: "ok" }
  | { stato: "da_verificare" } // ha un fattore attivo ma la sessione è aal1
  | { stato: "da_attivare" };  // admin senza secondo fattore

/** Pura: decide in base al livello della sessione e al ruolo. */
export function valutaMfa(
  livello: { currentLevel: string | null; nextLevel: string | null },
  eAdmin: boolean,
): EsitoMfa {
  if (livello.currentLevel === "aal2") return { stato: "ok" };
  // Chi ha attivato il secondo fattore deve usarlo, admin o no
  if (livello.nextLevel === "aal2") return { stato: "da_verificare" };
  return eAdmin ? { stato: "da_attivare" } : { stato: "ok" };
}

export async function eAdmin(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("e_admin");
  if (!error) return data === true;
  // Funzione e_admin() assente (migrazione 20261203 non ancora eseguita):
  // stesso criterio letto direttamente da autisti/ruoli, così l'area admin
  // non sparisce nel frattempo. Qualunque altro errore nega l'accesso.
  if (error.code !== "PGRST202" && error.code !== "42883") return false;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data: autista } = await supabase
    .from("autisti")
    .select("ruolo, ruoli(nome)")
    .eq("id", user.id)
    .maybeSingle();
  if (!autista) return false;
  const ruoli = (autista as { ruoli?: unknown }).ruoli;
  const nome = Array.isArray(ruoli)
    ? (ruoli[0] as { nome?: string } | undefined)?.nome
    : (ruoli as { nome?: string } | null | undefined)?.nome;
  return (nome ?? (autista as { ruolo?: string | null }).ruolo) === "admin";
}

export async function statoMfa(supabase: SupabaseClient): Promise<EsitoMfa> {
  const { data: livello } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!livello) return { stato: "ok" };
  // La query sul ruolo serve solo se la sessione non è già aal2 e non ha fattori da verificare
  if (livello.currentLevel === "aal2" || livello.nextLevel === "aal2") return valutaMfa(livello, false);
  return valutaMfa(livello, await eAdmin(supabase));
}

/**
 * Per le API admin: utente autenticato, admin e sessione MFA.
 * Restituisce null se tutto ok, altrimenti lo status HTTP e il messaggio.
 */
export async function verificaAccessoAdmin(supabase: SupabaseClient): Promise<null | { status: number; error: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: 401, error: "Non autenticato" };
  if (!(await eAdmin(supabase))) return { status: 403, error: "Non autorizzato" };
  const { data: livello } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (livello?.currentLevel !== "aal2") {
    return { status: 403, error: "Verifica in due passaggi richiesta per le operazioni di amministrazione" };
  }
  return null;
}

/** Pagina a cui tornare dopo /mfa: solo percorsi della dashboard (niente open redirect). */
export function destinazioneSicura(next: string | string[] | undefined): string {
  const v = Array.isArray(next) ? next[0] : next;
  return v && /^\/dashboard(\/[\w\-/[\]]*)?$/.test(v) ? v : "/dashboard";
}
