/**
 * FDSE — Foglio di Servizio Elettronico NCC (art. 11 c. 4 L. 21/1992, DM 229/2026).
 *
 * Logica pura condivisa tra client, API e pagina pubblica di verifica.
 * Le regole "forti" (immutabilità, orari server, pseudonimizzazione, catena
 * di hash) stanno nel database: vedi supabase/migrations/20261202_fdse.sql.
 */
import { z } from "zod";
import type { FoglioServizio, StatoFdse, TipoEventoFdse } from "@/types";

/** Validità del link/QR per i controlli su strada. */
export const ESIBIZIONE_DURATA_MINUTI = 15;

/** Finestra usata se non c'è nessuna partenza dalla rimessa registrata. */
export const ESIBIZIONE_FALLBACK_ORE = 24;

export const statoLabel: Record<StatoFdse, string> = {
  bozza: "Bozza",
  in_corso: "In corso",
  chiuso: "Chiuso",
  annullato: "Annullato",
};

export const statoBadgeStyle: Record<StatoFdse, string> = {
  bozza: "bg-slate-400/10 text-slate-300 border border-slate-400/20",
  in_corso: "bg-amber-400/10 text-amber-400 border border-amber-400/20",
  chiuso: "bg-emerald-400/10 text-emerald-400 border border-emerald-400/20",
  annullato: "bg-rose-400/10 text-rose-400 border border-rose-400/20",
};

export const eventoLabel: Record<TipoEventoFdse, string> = {
  creazione: "Foglio generato",
  modifica: "Modifica prima della partenza",
  partenza: "Inizio servizio",
  arrivo: "Fine servizio",
  annullamento: "Annullato",
  pseudonimizzazione: "Dati utente pseudonimizzati",
  esibizione: "Esibito agli organi di controllo",
};

/** Etichette leggibili per i campi che compaiono nel registro modifiche. */
export const campoLabel: Record<string, string> = {
  targa: "Targa",
  conducente_nome: "Conducente",
  partenza_prevista_luogo: "Luogo di partenza",
  partenza_prevista_at: "Partenza prevista",
  destinazione: "Destinazione",
  partenza_da_rimessa: "Partenza dalla rimessa",
  committente: "Committente",
  utente_nominativo: "Utente",
  n_pax: "Passeggeri",
  note: "Note",
  corsa_id: "Corsa collegata",
};

// ─────────────────────────────────────────────────────
// Validazione input
// ─────────────────────────────────────────────────────

const testo = (max: number) => z.string().trim().min(1, "Campo obbligatorio").max(max);
const testoOpz = (max: number) =>
  z.string().trim().max(max).optional().nullable().transform(v => (v ? v : null));

export const targaSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform(v => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^[A-Z0-9]{5,10}$/, "Targa non valida"));

export const vettoreSchema = z.object({
  ragione_sociale: testo(200),
  partita_iva: testoOpz(20),
  n_autorizzazione: testo(60),
  comune_autorizzazione: testo(120),
  n_iscrizione_rent: testoOpz(60),
  indirizzo_rimessa: testo(300),
});

export const foglioSchema = z.object({
  corsa_id: z.string().uuid().optional().nullable().transform(v => v ?? null),
  targa: targaSchema,
  conducente_nome: testo(120),
  partenza_prevista_luogo: testo(300),
  partenza_prevista_at: z.string().datetime({ offset: true }),
  destinazione: testo(300),
  partenza_da_rimessa: z.boolean().default(false),
  committente: testoOpz(200),
  utente_nominativo: testoOpz(200),
  n_pax: z.coerce.number().int().min(1).max(60).default(1),
  note: testoOpz(1000),
});
export type FoglioInput = z.infer<typeof foglioSchema>;

const posizione = {
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuratezza: z.number().min(0).max(100000).nullable().optional(),
  km: z.number().min(0).max(9_999_999),
};

export const azioneSchema = z.discriminatedUnion("azione", [
  z.object({ azione: z.literal("avvia"), ...posizione }),
  z.object({ azione: z.literal("chiudi"), ...posizione }),
  z.object({ azione: z.literal("annulla"), motivo: z.string().trim().max(300).optional() }),
]);
export type AzioneInput = z.infer<typeof azioneSchema>;

// ─────────────────────────────────────────────────────
// Regole di stato (specchio dei controlli SQL, per la UI)
// ─────────────────────────────────────────────────────

export function azioniDisponibili(stato: StatoFdse): Array<"modifica" | "avvia" | "chiudi" | "annulla"> {
  switch (stato) {
    case "bozza": return ["modifica", "avvia", "annulla"];
    case "in_corso": return ["chiudi"];
    default: return [];
  }
}

/** Km percorsi, se partenza e arrivo sono noti. */
export function kmPercorsi(f: Pick<FoglioServizio, "partenza_km" | "arrivo_km">): number | null {
  if (f.partenza_km == null || f.arrivo_km == null) return null;
  return Number(f.arrivo_km) - Number(f.partenza_km);
}

/** Durata del servizio in minuti. */
export function durataMinuti(f: Pick<FoglioServizio, "partenza_at" | "arrivo_at">): number | null {
  if (!f.partenza_at || !f.arrivo_at) return null;
  return Math.round((new Date(f.arrivo_at).getTime() - new Date(f.partenza_at).getTime()) / 60000);
}

/**
 * Fogli da esibire in un controllo su strada: quelli dei servizi svolti
 * dall'ultima partenza dalla rimessa (inclusa), più i fogli ancora aperti
 * (bozza o in corso). Se non risulta nessuna partenza dalla rimessa, si
 * usano le ultime ESIBIZIONE_FALLBACK_ORE ore.
 * Restituisce i fogli in ordine cronologico inverso.
 */
export function fogliDaEsibire<T extends Pick<FoglioServizio, "stato" | "partenza_at" | "created_at" | "partenza_da_rimessa">>(
  fogli: T[],
  adesso: Date = new Date(),
): T[] {
  const riferimento = (f: T) => new Date(f.partenza_at ?? f.created_at).getTime();

  const partenzeRimessa = fogli
    .filter(f => f.partenza_da_rimessa && f.partenza_at)
    .map(f => new Date(f.partenza_at!).getTime());

  const da = partenzeRimessa.length
    ? Math.max(...partenzeRimessa)
    : adesso.getTime() - ESIBIZIONE_FALLBACK_ORE * 3600_000;

  return fogli
    .filter(f => f.stato === "bozza" || f.stato === "in_corso" || riferimento(f) >= da)
    .sort((a, b) => riferimento(b) - riferimento(a));
}

/** Link Google Maps per una coppia di coordinate. */
export function linkMappa(lat: number | null, lng: number | null): string | null {
  if (lat == null || lng == null) return null;
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function formatCoordinate(lat: number | null, lng: number | null): string {
  if (lat == null || lng == null) return "—";
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatDataOra(iso: string | null, locale = "it-IT"): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(locale, {
    timeZone: "Europe/Rome",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

// ─────────────────────────────────────────────────────
// Fuso orario: l'app lavora in ora di Roma, indipendentemente dal fuso
// del server (Vercel = UTC) o del browser.
// ─────────────────────────────────────────────────────

const FUSO = "Europe/Rome";

function partiRoma(d: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/** Scostamento di Roma da UTC, in minuti, per un certo istante (60 o 120). */
export function offsetRomaMinuti(d: Date): number {
  const p = partiRoma(d);
  return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Math.floor(d.getTime() / 60000) * 60000) / 60000);
}

/** Converte data "YYYY-MM-DD" + ora "HH:MM" (ora di Roma) in ISO UTC. */
export function isoDaOraRoma(data: string, ora: string): string {
  const [y, m, d] = data.split("-").map(Number);
  const [hh, mm] = ora.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let ts = guess - offsetRomaMinuti(new Date(guess)) * 60000;
  // ricalcolo vicino al cambio ora legale/solare
  ts = guess - offsetRomaMinuti(new Date(ts)) * 60000;
  return new Date(ts).toISOString();
}

/** Valore per <input type="datetime-local"> espresso in ora di Roma. */
export function datetimeLocalRoma(iso: string): string {
  const p = partiRoma(new Date(iso));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${z(p.m)}-${z(p.d)}T${z(p.h)}:${z(p.min)}`;
}

/** Inverso di datetimeLocalRoma. */
export function isoDaDatetimeLocalRoma(valore: string): string {
  const [data, ora] = valore.split("T");
  return isoDaOraRoma(data, ora.slice(0, 5));
}

/** Partenza proposta per un nuovo foglio: tra 15 minuti. */
export function partenzaPredefinita(): string {
  return new Date(Date.now() + 15 * 60_000).toISOString();
}

export function scaduto(iso: string): boolean {
  return new Date(iso).getTime() < Date.now();
}

export function isoGiorniFa(giorni: number): string {
  return new Date(Date.now() - giorni * 24 * 3600_000).toISOString();
}

/** Riferimento alla certificazione dell'applicativo, da riportare su ogni foglio. */
export function certificazioneRif(): string | null {
  return process.env.FDSE_CERTIFICAZIONE_RIF?.trim() || null;
}
