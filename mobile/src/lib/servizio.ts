import type { StatoServizio, TipoPagamento } from "@/types";

// Stessa macchina a stati del flusso WhatsApp (app/api/whatsapp/webhook) e di
// lib/servizio.ts lato server:
// da_iniziare → in_corso → attesa_pagamento → pagato → completato

export type AzioneServizio = "inizio" | "fine_corsa" | "pagamento" | "fine_servizio";

export const ORDINE_STATI: StatoServizio[] = ["da_iniziare", "in_corso", "attesa_pagamento", "pagato", "completato"];

export const TRANSIZIONI: Record<AzioneServizio, { da: StatoServizio; a: StatoServizio }> = {
  inizio: { da: "da_iniziare", a: "in_corso" },
  fine_corsa: { da: "in_corso", a: "attesa_pagamento" },
  pagamento: { da: "attesa_pagamento", a: "pagato" },
  fine_servizio: { da: "pagato", a: "completato" },
};

export function statoCorrente(s: StatoServizio | null | undefined): StatoServizio {
  return s ?? "da_iniziare";
}

/** Prossima azione disponibile per uno stato (null se il servizio è completato). */
export function prossimaAzione(s: StatoServizio | null | undefined): AzioneServizio | null {
  switch (statoCorrente(s)) {
    case "da_iniziare":
      return "inizio";
    case "in_corso":
      return "fine_corsa";
    case "attesa_pagamento":
      return "pagamento";
    case "pagato":
      return "fine_servizio";
    default:
      return null;
  }
}

export const LABEL_STATO: Record<StatoServizio, string> = {
  da_iniziare: "Da iniziare",
  in_corso: "In corso",
  attesa_pagamento: "Attesa pagamento",
  pagato: "Pagato",
  completato: "Completato",
};

export const LABEL_AZIONE: Record<AzioneServizio, string> = {
  inizio: "Inizio corsa",
  fine_corsa: "Fine corsa",
  pagamento: "Registra pagamento",
  fine_servizio: "Fine servizio",
};

export const LABEL_PAGAMENTO: Record<TipoPagamento, string> = {
  cash: "Cash",
  carta: "Carta",
  uber: "Uber",
  noninc: "Non incassato",
};
