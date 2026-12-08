// Sottoinsieme dei tipi della web app (types/index.ts) usato dall'app autista.
export type TipoPagamento = "cash" | "carta" | "uber" | "noninc";

export type StatoServizio = "da_iniziare" | "in_corso" | "attesa_pagamento" | "pagato" | "completato";

export interface Corsa {
  id: string;
  autista_id: string;
  data: string;
  ora_partenza: string;
  ora_fine?: string | null;
  origine: string;
  destinazione: string;
  tipo_pagamento: TipoPagamento;
  importo: number;
  mancia: number;
  note?: string | null;
  agenzia?: string | null;
  rif_agenzia?: string | null;
  cliente_nome?: string | null;
  cliente_tel?: string | null;
  n_pax?: number | null;
  tipo_servizio?: string | null;
  stato_servizio?: StatoServizio | null;
}

export type NuovaCorsa = Pick<
  Corsa,
  | "id"
  | "data"
  | "ora_partenza"
  | "origine"
  | "destinazione"
  | "tipo_pagamento"
  | "importo"
  | "mancia"
  | "note"
  | "cliente_nome"
  | "cliente_tel"
  | "n_pax"
>;

// ── Foglio di servizio elettronico (FDSE) — vedi lib/fdse-servizio.ts della web app ──
export type StatoFdse = "bozza" | "partito" | "in_servizio" | "rientro" | "chiuso" | "annullato";

export interface FoglioBreve {
  id: string;
  codice: string;
  stato: StatoFdse;
  partenza_at: string | null;
  inizio_at: string | null;
  fine_at: string | null;
  arrivo_at: string | null;
  partenza_km: number | null;
}

export interface StatoFdseCorsa {
  disponibile: boolean;
  vettore: boolean;
  foglio: FoglioBreve | null;
  targaSuggerita: string | null;
}

export type EsitoFdse =
  | { stato: "registrato"; momento: string; foglio: FoglioBreve }
  | { stato: "gia_registrato" | "serve_partenza" | "posizione_mancante" | "non_applicabile"; foglio?: FoglioBreve | null; messaggio?: string }
  | { stato: "vettore_mancante" | "non_disponibile" }
  | { stato: "dati_mancanti" | "ritardo" | "errore"; messaggio: string };

// ── Allegati su Cloudflare R2 ──
export interface Allegato {
  id: string;
  nome_file: string;
  content_type: string;
  dimensione: number;
  created_at: string;
  url: string | null;
}
