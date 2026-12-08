export type TipoPagamento = "cash" | "carta" | "uber" | "noninc";

export type Valuta = "EUR" | "USD" | "GBP" | "CHF";

export type StatoServizio = "da_iniziare" | "in_corso" | "attesa_pagamento" | "pagato" | "completato";

export interface Corsa {
  id: string;
  autista_id: string;
  data: string;
  ora_partenza: string;
  origine: string;
  destinazione: string;
  tipo_pagamento: TipoPagamento;
  importo: number;
  mancia: number;
  note?: string | null;
  created_at: string;
  // Casse in valute diverse
  valuta: Valuta;
  tasso_cambio: number;
  includi_in_cassa: boolean;
  // Campi ordine servizio (SP1)
  n_ordine?: number | null;
  anno_ordine?: number | null;
  rif_agenzia?: string | null;
  agenzia?: string | null;
  cliente_nome?: string | null;
  cliente_tel?: string | null;
  n_pax?: number;
  ora_fine?: string | null;
  tipo_servizio?: string | null;
  // Flusso WhatsApp (SP7)
  stato_servizio?: StatoServizio;
}

export interface Turno {
  id: string;
  autista_id: string;
  data: string;
  ora_inizio: string;
  ora_fine: string;
  ore_lavorate: number;
  note?: string;
  created_at: string;
}

export interface ConfigurazioneSalario {
  id: string;
  tariffa_oraria: number;
  percentuale_cash: number;
  percentuale_carta: number;
  percentuale_uber: number;
  aggiornato_il: string;
}

export interface Spesa {
  id: string;
  autista_id: string;
  data: string;
  descrizione: string;
  importo: number;
  created_at: string;
}

export interface ReportGiornaliero {
  data: string;
  ore_lavorate: number;
  corse: Corsa[];
  totale_cash: number;
  totale_carta: number;
  totale_uber: number;
  totale_generale: number;
}

export interface ReportMensile {
  anno: number;
  mese: number;
  giorni: ReportGiornaliero[];
  totale_ore: number;
  totale_cash: number;
  totale_carta: number;
  totale_uber: number;
  totale_generale: number;
  stipendio_base: number;
  stipendio_percentuali: number;
  stipendio_totale: number;
}

// ─────────────────────────────────────────────────────
// WhatsApp (SP7 — Meta Cloud API)
// ─────────────────────────────────────────────────────
export type CategoriaTemplateWA = "autista" | "cliente" | "libero";
export type DestinatarioTipoWA = "autista" | "cliente";
export type DirezioneWA = "in" | "out";
export type TipoMessaggioWA = "testo" | "template" | "interactive_bottoni" | "interactive_lista" | "bottone_click";
export type StatoMessaggioWA = "inviato" | "consegnato" | "letto" | "errore" | "ricevuto";

export interface WhatsappTemplate {
  id: string;
  autista_id: string;
  nome: string;
  categoria: CategoriaTemplateWA;
  corpo: string;
  created_at: string;
}

export interface WhatsappLog {
  id: string;
  autista_id: string | null;
  corsa_id: string | null;
  destinatario_tipo: DestinatarioTipoWA | null;
  telefono: string;
  direzione: DirezioneWA;
  tipo: TipoMessaggioWA;
  contenuto: string | null;
  wa_message_id: string | null;
  stato: StatoMessaggioWA;
  errore_msg?: string | null;
  created_at: string;
}

// ─────────────────────────────────────────────────────
// FDSE — Foglio di Servizio Elettronico NCC (Decreto MIT–Interno 20/11/2026, GU 281/2026)
// ─────────────────────────────────────────────────────
export type StatoFdse = "bozza" | "partito" | "in_servizio" | "rientro" | "chiuso" | "annullato";
export type TipoServizioFdse = "viaggio" | "tempo";
export type PartenzaTipoFdse = "rimessa" | "area" | "servizio_precedente";
export type TipoEventoFdse =
  | "creazione" | "modifica" | "partenza" | "inizio_servizio" | "fine_servizio" | "arrivo"
  | "chiusura" | "annullamento" | "pseudonimizzazione" | "esibizione";

export interface VettoreNcc {
  id: string;
  owner_id: string;
  ragione_sociale: string;
  partita_iva: string | null;
  n_autorizzazione: string;
  comune_autorizzazione: string;
  n_iscrizione_rent: string | null;
  indirizzo_rimessa: string;
  created_at: string;
  updated_at: string;
}

/**
 * Foglio di servizio. Dopo la pseudonimizzazione (fine servizio o
 * annullamento) targa, conducente_nome e utente_nominativo contengono gli
 * pseudonimi; i valori in chiaro stanno in DatiRiservatiFdse.
 */
export interface FoglioServizio {
  id: string;
  codice: string;
  autista_id: string;
  vettore_id: string;
  corsa_id: string | null;
  stato: StatoFdse;
  tipo_servizio: TipoServizioFdse;
  vettore_snapshot: Partial<Pick<VettoreNcc,
    "ragione_sociale" | "partita_iva" | "n_autorizzazione" | "comune_autorizzazione" | "n_iscrizione_rent" | "indirizzo_rimessa">>;
  conducente_nome: string;
  targa: string;
  data_prenotazione: string;
  partenza_tipo: PartenzaTipoFdse;
  partenza_prevista_luogo: string;
  partenza_prevista_at: string;
  destinazione: string;
  committente: string | null;
  utente_nominativo: string | null;
  n_pax: number;
  note: string | null;
  partenza_at: string | null;
  partenza_lat: number | null;
  partenza_lng: number | null;
  partenza_accuratezza_m: number | null;
  partenza_indirizzo: string | null;
  partenza_km: number | null;
  inizio_at: string | null;
  inizio_lat: number | null;
  inizio_lng: number | null;
  inizio_accuratezza_m: number | null;
  inizio_indirizzo: string | null;
  fine_at: string | null;
  fine_lat: number | null;
  fine_lng: number | null;
  fine_accuratezza_m: number | null;
  fine_indirizzo: string | null;
  fine_km: number | null;
  arrivo_at: string | null;
  arrivo_lat: number | null;
  arrivo_lng: number | null;
  arrivo_accuratezza_m: number | null;
  arrivo_indirizzo: string | null;
  arrivo_km: number | null;
  km_fonte: "dichiarato" | "telematica" | null;
  chiuso_at: string | null;
  chiusura_motivo: string | null;
  annullato_at: string | null;
  annullamento_motivo: string | null;
  pseudonimizzato_at: string | null;
  hash_chiusura: string | null;
  certificazione_rif: string | null;
  creato_da: string;
  created_at: string;
  updated_at: string;
}

export interface DatiRiservatiFdse {
  foglio_id: string;
  targa: string | null;
  conducente_nome: string | null;
  utente_nominativo: string | null;
  purgato_at: string | null;
}

export interface EventoFdse {
  id: number;
  foglio_id: string;
  tipo: TipoEventoFdse;
  dati: Record<string, unknown>;
  autore_id: string | null;
  created_at: string;
  hash_prec: string | null;
  hash: string;
}

// ── Allegati su Cloudflare R2 (supabase/migrations/20261208_allegati.sql) ──
export type EntitaAllegato = "corsa" | "spesa" | "carburante" | "fdse";

export interface Allegato {
  id: string;
  entita: EntitaAllegato;
  entita_id: string;
  nome_file: string;
  content_type: string;
  dimensione: number;
  created_at: string;
  /** URL firmato a scadenza breve (null se R2 non è configurato) */
  url: string | null;
}
