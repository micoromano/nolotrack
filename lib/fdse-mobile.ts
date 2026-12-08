/**
 * Lettura e validazione dei campi FDSE inviati dall'app autista (posizione GPS, km, targa, istante del gesto).
 * L'istante del gesto arriva come `ritardoMs` (da quanto tempo è in coda): così non conta
 * l'orologio del telefono, che può essere sfasato. `registratoIl` assoluto resta come ripiego.
 */
export function leggiDatiFdse(body: Record<string, unknown> | null | undefined, adesso: number = Date.now()): {
  posizione: { lat: number; lng: number; accuratezza: number | null } | null;
  km: number | null;
  targa: string | null;
  registratoIl: number | null;
} {
  const p = body?.posizione as { lat?: unknown; lng?: unknown; accuratezza?: unknown } | null | undefined;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const lat = num(p?.lat);
  const lng = num(p?.lng);
  const accuratezza = num(p?.accuratezza);
  const posizione =
    lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng, accuratezza: accuratezza != null && accuratezza >= 0 && accuratezza <= 100000 ? accuratezza : null }
      : null;
  const kmGrezzo = num(body?.km);
  const km = kmGrezzo != null && kmGrezzo >= 0 && kmGrezzo <= 9_999_999 ? kmGrezzo : null;
  const targa = typeof body?.targa === "string" && body.targa.trim() ? body.targa.trim().slice(0, 15) : null;
  const ritardoMs = num(body?.ritardoMs);
  const registratoIl = ritardoMs != null && ritardoMs >= 0 ? adesso - ritardoMs : num(body?.registratoIl);
  return { posizione, km, targa, registratoIl };
}
