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
