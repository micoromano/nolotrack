// Cancellazione dell'account: regole pure (testabili senza database).
//
// Cosa succede all'esecuzione (lato admin, lib/cancellazione-server.ts):
// - i file su R2 dell'utente vengono sempre eliminati;
// - se l'utente NON ha fogli di servizio FDSE, l'utente Auth viene eliminato e
//   tutti i suoi dati (corse, turni, spese, ecc.) spariscono a cascata;
// - se HA fogli FDSE (da conservare per legge, art. 6 decreto 20/11/2026),
//   l'account viene disattivato e i dati identificativi del profilo vengono
//   anonimizzati; i fogli restano, già pseudonimizzati a fine servizio.

export const TESTO_CONFERMA = "ELIMINA";
export const GIORNI_MASSIMI_ESECUZIONE = 30;

export type EsitoCancellazione = "eliminato" | "anonimizzato";

export interface StatoUtentePerCancellazione {
  /** Fogli FDSE, malfunzionamenti, esibizioni o vettore: vincolati ON DELETE RESTRICT */
  haDatiFdse: boolean;
  eAdminCorrente: boolean;
  eStessoUtente: boolean;
}

export type PianoCancellazione =
  | { tipo: "esegui"; esito: EsitoCancellazione }
  | { tipo: "rifiuta"; motivo: string };

export function pianoCancellazione(s: StatoUtentePerCancellazione): PianoCancellazione {
  if (!s.eAdminCorrente) return { tipo: "rifiuta", motivo: "Solo un amministratore può eseguire la cancellazione" };
  if (s.eStessoUtente) {
    return { tipo: "rifiuta", motivo: "Un amministratore non può eseguire la cancellazione del proprio account" };
  }
  return { tipo: "esegui", esito: s.haDatiFdse ? "anonimizzato" : "eliminato" };
}

export function confermaValida(testo: unknown): boolean {
  return typeof testo === "string" && testo.trim().toUpperCase() === TESTO_CONFERMA;
}

export function normalizzaMotivo(motivo: unknown): string | null {
  if (typeof motivo !== "string") return null;
  const m = motivo.trim().slice(0, 1000);
  return m || null;
}

/** Scadenza entro cui l'admin deve eseguire la richiesta. */
export function scadenzaRichiesta(richiestaAt: string | Date): Date {
  const d = new Date(richiestaAt);
  return new Date(d.getTime() + GIORNI_MASSIMI_ESECUZIONE * 24 * 3600 * 1000);
}

/** Prefisso delle chiavi R2 di un utente (vedi lib/allegati.ts). */
export function prefissoR2Utente(autistaId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(autistaId)) throw new Error("autista_id non valido");
  return `${autistaId}/`;
}
