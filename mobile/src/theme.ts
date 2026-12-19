export const colori = {
  sfondo: "#101318",
  card: "#181d25",
  cardAlta: "#222936",
  bordo: "#3b465c",
  testo: "#f0f3fa",
  testoSecondario: "#bec9dc",
  primario: "#a9baff",
  primarioChiaro: "#c5d0ff",
  testoSuPrimario: "#152344",
  verde: "#34d399",
  ambra: "#fbbf24",
  rosso: "#f87171",
  viola: "#a78bfa",
  azzurro: "#38bdf8",
} as const;

export const spazi = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const raggio = { s: 8, m: 12, l: 16 } as const;

export const font = {
  mono: "Menlo",
} as const;

export const COLORE_STATO = {
  da_iniziare: colori.azzurro,
  in_corso: colori.ambra,
  attesa_pagamento: colori.viola,
  pagato: colori.verde,
  completato: colori.testoSecondario,
} as const;
