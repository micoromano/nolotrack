import type { StatoServizio, TipoPagamento } from "@/types";

// Macchina a stati del servizio NCC, condivisa tra flusso WhatsApp e app mobile:
// da_iniziare → in_corso → attesa_pagamento → pagato → completato
// (la stessa tabella è replicata in mobile/src/lib/servizio.ts per l'uso offline)

export type AzioneServizio = "inizio" | "fine_corsa" | "pagamento" | "fine_servizio";

export const ORDINE_STATI: StatoServizio[] = ["da_iniziare", "in_corso", "attesa_pagamento", "pagato", "completato"];

export const TRANSIZIONI: Record<AzioneServizio, { da: StatoServizio; a: StatoServizio }> = {
  inizio: { da: "da_iniziare", a: "in_corso" },
  fine_corsa: { da: "in_corso", a: "attesa_pagamento" },
  pagamento: { da: "attesa_pagamento", a: "pagato" },
  fine_servizio: { da: "pagato", a: "completato" },
};

export const TIPI_PAGAMENTO: TipoPagamento[] = ["cash", "carta", "uber", "noninc"];

export type EsitoTransizione =
  | { tipo: "applica"; nuovoStato: StatoServizio }
  | { tipo: "gia_fatto" } // azione già applicata (retry dalla coda offline): idempotente
  | { tipo: "non_valida"; motivo: string };

export function isAzione(v: unknown): v is AzioneServizio {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(TRANSIZIONI, v);
}

/**
 * Valuta un'azione rispetto allo stato attuale della corsa.
 * Se lo stato è già uguale o successivo a quello di arrivo, l'azione è
 * considerata già fatta (così i retry della coda offline non falliscono).
 */
export function valutaTransizione(statoAttuale: StatoServizio | null | undefined, azione: AzioneServizio): EsitoTransizione {
  const attuale = statoAttuale ?? "da_iniziare";
  const { da, a } = TRANSIZIONI[azione];
  if (ORDINE_STATI.indexOf(attuale) >= ORDINE_STATI.indexOf(a)) return { tipo: "gia_fatto" };
  if (attuale !== da) {
    return { tipo: "non_valida", motivo: `Il servizio è "${attuale}": l'azione "${azione}" richiede "${da}"` };
  }
  return { tipo: "applica", nuovoStato: a };
}

export function testoClienteInizio(clienteNome: string | null | undefined, origine: string, destinazione: string): string {
  return `Buongiorno${clienteNome ? " " + clienteNome : ""}, il Suo autista NCC è in arrivo per il servizio ${origine} → ${destinazione}.`;
}

export function testoClienteFine(clienteNome: string | null | undefined): string {
  return `Il servizio è terminato. Grazie per aver viaggiato con noi${clienteNome ? ", " + clienteNome : ""}!`;
}
