import type { SupabaseClient } from "@supabase/supabase-js";
import { prefissoR2Utente, type EsitoCancellazione } from "@/lib/cancellazione";
import { configR2, elencaOggetti, eliminaOggetto } from "@/lib/r2";

/**
 * Esegue una richiesta di cancellazione (solo server, client service role).
 * La decisione "eliminare o anonimizzare" è già stata presa con pianoCancellazione().
 */
export async function haDatiFdse(admin: SupabaseClient, autistaId: string): Promise<boolean> {
  const tabelle: Array<[string, string]> = [
    ["fdse_fogli", "autista_id"],
    ["fdse_vettori", "owner_id"],
    ["fdse_malfunzionamenti", "autista_id"],
    ["fdse_esibizioni", "autista_id"],
  ];
  for (const [tabella, colonna] of tabelle) {
    const { count, error } = await admin.from(tabella).select("*", { count: "exact", head: true }).eq(colonna, autistaId);
    // Tabella assente (modulo FDSE non installato) = nessun vincolo
    if (error && !/does not exist|PGRST205|42P01/i.test(`${error.code} ${error.message}`)) throw new Error(error.message);
    if ((count ?? 0) > 0) return true;
  }
  return false;
}

/** Elimina tutti i file R2 dell'utente. Ritorna quanti ne ha eliminati. */
export async function eliminaFileR2Utente(autistaId: string): Promise<number> {
  const cfg = configR2();
  if (!cfg) return 0;
  const oggetti = await elencaOggetti(cfg, prefissoR2Utente(autistaId), 100_000);
  for (const o of oggetti) await eliminaOggetto(cfg, o.chiave);
  return oggetti.length;
}

export async function eseguiCancellazione(
  admin: SupabaseClient,
  autistaId: string,
  esito: EsitoCancellazione,
): Promise<{ fileEliminati: number }> {
  const fileEliminati = await eliminaFileR2Utente(autistaId);

  if (esito === "eliminato") {
    // ON DELETE CASCADE: autisti → corse, turni, spese, carburante, targhe, allegati, push, whatsapp…
    const { error } = await admin.auth.admin.deleteUser(autistaId);
    if (error) throw new Error(`Eliminazione utente: ${error.message}`);
    return { fileEliminati };
  }

  // Anonimizzazione: i fogli FDSE restano (obbligo di conservazione), il resto
  // dei dati personali e dei canali di contatto viene rimosso.
  await admin.from("allegati").delete().eq("autista_id", autistaId);
  await admin.from("push_tokens_nativi").delete().eq("autista_id", autistaId);
  await admin.from("push_subscriptions").delete().eq("autista_id", autistaId);
  await admin.from("whatsapp_templates").delete().eq("autista_id", autistaId);
  await admin.from("bot_sessioni").delete().eq("autista_id", autistaId);
  await admin.from("bot_link_codes").delete().eq("autista_id", autistaId);

  const emailAnonima = `eliminato-${autistaId}@invalid.nolotrack`;
  const { error: errProfilo } = await admin
    .from("autisti")
    // email è NOT NULL: si sostituisce con un indirizzo non recapitabile
    .update({ nome: "Account eliminato", email: emailAnonima, telefono: null, telegram_chat_id: null, telegram_username: null })
    .eq("id", autistaId);
  if (errProfilo) throw new Error(`Anonimizzazione profilo: ${errProfilo.message}`);

  // Disattiva l'accesso e sostituisce l'email di login con un indirizzo non recapitabile
  const { error: errAuth } = await admin.auth.admin.updateUserById(autistaId, {
    email: emailAnonima,
    ban_duration: "876000h",
    user_metadata: {},
  });
  if (errAuth) throw new Error(`Disattivazione accesso: ${errAuth.message}`);

  return { fileEliminati };
}
