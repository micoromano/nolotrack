// Palette allineata al tema "Azure portal dark" della web app (vedi CLAUDE.md)
export const colori = {
  sfondo: "#1f1f1f",
  card: "#262626",
  cardAlta: "#2e2e2e",
  bordo: "#3a3a3a",
  testo: "#f2f2f2",
  testoSecondario: "#a3a3a3",
  primario: "#0078d4",
  primarioChiaro: "#2b88d8",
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
