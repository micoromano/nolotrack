// Mai usare toISOString() per le date locali: in Italia la mezzanotte diventa il giorno prima.
// Stessa regola di isoDataLocale() in lib/utils.ts della web app.
export function isoDataLocale(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const g = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${g}`;
}

export function spostaGiorni(iso: string, delta: number): string {
  const [y, m, g] = iso.split("-").map(Number);
  return isoDataLocale(new Date(y, m - 1, g + delta));
}

export function oraLocale(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function etichettaGiorno(iso: string): string {
  const oggi = isoDataLocale();
  if (iso === oggi) return "Oggi";
  if (iso === spostaGiorni(oggi, 1)) return "Domani";
  if (iso === spostaGiorni(oggi, -1)) return "Ieri";
  const [y, m, g] = iso.split("-").map(Number);
  return new Date(y, m - 1, g).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" });
}

/** "08:30:00" → "08:30" */
export function hhmm(ora: string | null | undefined): string {
  return ora ? ora.slice(0, 5) : "--:--";
}

export function euro(n: number | null | undefined): string {
  return `€ ${(n ?? 0).toFixed(2).replace(".", ",")}`;
}
