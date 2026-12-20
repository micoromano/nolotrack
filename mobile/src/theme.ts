export const colori = {
  sfondo: "#0e1524",
  card: "#151f31",
  cardAlta: "#202e48",
  evidenza: "#192641",
  bordoEvidenza: "#415b83",
  barra: "#101a2b",
  campo: "#101a2b",
  bordo: "#3a4b67",
  testo: "#edf3ff",
  testoSecondario: "#bdcbe1",
  primario: "#91b9ff",
  primarioChiaro: "#b0caff",
  testoSuPrimario: "#102143",
  verde: "#34d399",
  ambra: "#fbbf24",
  rosso: "#f87171",
  viola: "#a78bfa",
  azzurro: "#38bdf8",
} as const;

export const spazi = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const raggio = { s: 8, m: 14, l: 20 } as const;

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
