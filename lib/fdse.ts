/**
 * FDSE — Foglio di Servizio Elettronico NCC (art. 11 c. 4 L. 21/1992,
 * Decreto MIT–Interno 20 novembre 2026, GU n. 281 del 2/12/2026).
 *
 * Logica pura condivisa tra client, API e pagina pubblica di verifica.
 * Le regole "forti" (immutabilità, orari server, pseudonimizzazione, catena
 * di hash) stanno nel database: vedi supabase/migrations/20261202_fdse.sql.
 */
import { z } from "zod";
import type {
  DatiRiservatiFdse, EventoFdse, FoglioServizio, PartenzaTipoFdse, StatoFdse,
  TipoEventoFdse, TipoServizioFdse,
} from "@/types";

/** Validità del link/QR per i controlli su strada. */
export const ESIBIZIONE_DURATA_MINUTI = 15;

/** Finestra usata se non c'è nessuna partenza dalla rimessa registrata. */
export const ESIBIZIONE_FALLBACK_ORE = 24;

export const STATI_APERTI: StatoFdse[] = ["partito", "in_servizio", "rientro"];

export const statoLabel: Record<StatoFdse, string> = {
  bozza: "Bozza",
  partito: "Partito",
  in_servizio: "In servizio",
  rientro: "Rientro",
  chiuso: "Chiuso",
  annullato: "Annullato",
};

export const statoBadgeStyle: Record<StatoFdse, string> = {
  bozza: "bg-slate-400/10 text-slate-300 border border-slate-400/20",
  partito: "bg-sky-400/10 text-sky-400 border border-sky-400/20",
  in_servizio: "bg-amber-400/10 text-amber-400 border border-amber-400/20",
  rientro: "bg-violet-400/10 text-violet-400 border border-violet-400/20",
  chiuso: "bg-emerald-400/10 text-emerald-400 border border-emerald-400/20",
  annullato: "bg-rose-400/10 text-rose-400 border border-rose-400/20",
};

export const tipoServizioLabel: Record<TipoServizioFdse, string> = {
  viaggio: "A viaggio",
  tempo: "A tempo",
};

export const partenzaTipoLabel: Record<PartenzaTipoFdse, string> = {
  rimessa: "Dalla rimessa",
  area: "Da area di stazionamento autorizzata",
  servizio_precedente: "Dalla fine del servizio precedente",
};

export const eventoLabel: Record<TipoEventoFdse, string> = {
  creazione: "Foglio generato",
  modifica: "Modifica prima della partenza",
  partenza: "Partenza",
  inizio_servizio: "Inizio servizio",
  fine_servizio: "Fine servizio",
  arrivo: "Arrivo",
  chiusura: "Foglio registrato",
  annullamento: "Annullato",
  pseudonimizzazione: "Dati personali pseudonimizzati",
  esibizione: "Esibito agli organi di controllo",
};

export const chiusuraLabel: Record<string, string> = {
  fine_servizio: "a fine servizio",
  arrivo: "all'arrivo",
  nuova_partenza_senza_rientro: "alla partenza del servizio successivo",
};

/** Etichette leggibili per i campi che compaiono nel registro modifiche. */
export const campoLabel: Record<string, string> = {
  targa: "Targa",
  conducente_nome: "Conducente",
  tipo_servizio: "Tipo servizio",
  partenza_tipo: "Tipo partenza",
  partenza_prevista_luogo: "Luogo di partenza",
  partenza_prevista_at: "Partenza prevista",
  destinazione: "Destinazione",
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
  tipo_servizio: z.enum(["viaggio", "tempo"]).default("viaggio"),
  partenza_tipo: z.enum(["rimessa", "area", "servizio_precedente"]).default("rimessa"),
  partenza_prevista_luogo: testo(300),
  partenza_prevista_at: z.string().datetime({ offset: true }),
  destinazione: testo(300),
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
};
const km = z.number().min(0).max(9_999_999);

export const azioneSchema = z.discriminatedUnion("azione", [
  z.object({ azione: z.literal("partenza"), ...posizione, km }),
  z.object({ azione: z.literal("inizio"), ...posizione }),
  z.object({ azione: z.literal("fine"), ...posizione, km: km.nullable().optional(), rientro: z.boolean() }),
  z.object({ azione: z.literal("arrivo"), ...posizione, km }),
  z.object({ azione: z.literal("annulla"), motivo: z.string().trim().max(300).optional() }),
]);
export type AzioneInput = z.infer<typeof azioneSchema>;
export type AzioneFdse = AzioneInput["azione"] | "modifica";

/** Malfunzionamento documentato dall'app (art. 5 c.1 lett. o). */
export const malfunzionamentoSchema = z.object({
  inizio_at: z.string().datetime({ offset: true }),
  fine_at: z.string().datetime({ offset: true }),
  errore: z.string().trim().max(500).optional().nullable(),
}).refine(m => new Date(m.fine_at) >= new Date(m.inizio_at), "fine prima dell'inizio");

// ─────────────────────────────────────────────────────
// Regole di stato (specchio dei controlli SQL, per la UI)
// ─────────────────────────────────────────────────────

export function azioniDisponibili(stato: StatoFdse): AzioneFdse[] {
  switch (stato) {
    case "bozza": return ["modifica", "partenza", "annulla"];
    case "partito": return ["inizio"];
    case "in_servizio": return ["fine"];
    case "rientro": return ["arrivo"];
    default: return [];
  }
}

/** Km percorsi dalla partenza all'ultimo rilevamento disponibile. */
export function kmPercorsi(f: Pick<FoglioServizio, "partenza_km" | "fine_km" | "arrivo_km">): number | null {
  const ultimo = f.arrivo_km ?? f.fine_km;
  if (f.partenza_km == null || ultimo == null) return null;
  return Number(ultimo) - Number(f.partenza_km);
}

/** Durata del servizio (dal prelievo all'arrivo a destinazione) in minuti. */
export function durataMinuti(f: Pick<FoglioServizio, "inizio_at" | "fine_at">): number | null {
  if (!f.inizio_at || !f.fine_at) return null;
  return Math.round((new Date(f.fine_at).getTime() - new Date(f.inizio_at).getTime()) / 60000);
}

/**
 * Fogli da esibire in un controllo su strada (art. 5 c.1 lett. n): quelli
 * dei servizi svolti dall'ultima partenza dalla rimessa (o area autorizzata),
 * inclusa, più i fogli ancora aperti o in bozza. Se non risulta nessuna
 * partenza dalla rimessa si usano le ultime ESIBIZIONE_FALLBACK_ORE ore.
 * Restituisce i fogli in ordine cronologico inverso.
 */
export function fogliDaEsibire<T extends Pick<FoglioServizio, "stato" | "partenza_at" | "created_at" | "partenza_tipo">>(
  fogli: T[],
  adesso: Date = new Date(),
): T[] {
  const riferimento = (f: T) => new Date(f.partenza_at ?? f.created_at).getTime();

  const partenzeRimessa = fogli
    .filter(f => (f.partenza_tipo === "rimessa" || f.partenza_tipo === "area") && f.partenza_at)
    .map(f => new Date(f.partenza_at!).getTime());

  const da = partenzeRimessa.length
    ? Math.max(...partenzeRimessa)
    : adesso.getTime() - ESIBIZIONE_FALLBACK_ORE * 3600_000;

  return fogli
    .filter(f => f.stato === "bozza" || STATI_APERTI.includes(f.stato) || riferimento(f) >= da)
    .sort((a, b) => riferimento(b) - riferimento(a));
}

/**
 * Riporta in chiaro i dati pseudonimizzati (art. 3 c.2): solo per il
 * titolare e per gli organi di vigilanza e controllo.
 */
export function conDatiInChiaro<T extends Pick<FoglioServizio, "id" | "targa" | "conducente_nome" | "utente_nominativo">>(
  f: T,
  riservati: Pick<DatiRiservatiFdse, "foglio_id" | "targa" | "conducente_nome" | "utente_nominativo">[] | null | undefined,
): T {
  const r = riservati?.find(x => x.foglio_id === f.id);
  if (!r) return f;
  return {
    ...f,
    targa: r.targa ?? f.targa,
    conducente_nome: r.conducente_nome ?? f.conducente_nome,
    utente_nominativo: r.utente_nominativo ?? f.utente_nominativo,
  };
}

// ─────────────────────────────────────────────────────
// Esportazione in formati aperti (art. 5 c.1 lett. l)
// ─────────────────────────────────────────────────────

export const EXPORT_VERSIONE = "fdse-export/1";

/** Campi esportati, nell'ordine usato anche per il CSV. */
export const CAMPI_EXPORT = [
  "codice", "stato", "tipo_servizio", "targa", "conducente_nome", "utente_nominativo", "committente", "n_pax",
  "partenza_tipo", "partenza_prevista_luogo", "partenza_prevista_at", "destinazione",
  "partenza_at", "partenza_lat", "partenza_lng", "partenza_indirizzo", "partenza_km",
  "inizio_at", "inizio_lat", "inizio_lng", "inizio_indirizzo",
  "fine_at", "fine_lat", "fine_lng", "fine_indirizzo", "fine_km",
  "arrivo_at", "arrivo_lat", "arrivo_lng", "arrivo_indirizzo", "arrivo_km",
  "km_fonte", "data_prenotazione", "chiuso_at", "chiusura_motivo", "annullato_at", "annullamento_motivo",
  "pseudonimizzato_at", "hash_chiusura", "certificazione_rif",
] as const satisfies readonly (keyof FoglioServizio)[];

export function foglioPerExport(
  f: FoglioServizio,
  eventi: Pick<EventoFdse, "id" | "tipo" | "dati" | "autore_id" | "created_at" | "hash_prec" | "hash">[] = [],
) {
  const campi = Object.fromEntries(CAMPI_EXPORT.map(k => [k, f[k] ?? null]));
  return {
    ...campi,
    vettore: f.vettore_snapshot,
    registro_eventi: eventi.map(e => ({
      id: e.id, tipo: e.tipo, dati: e.dati, autore_id: e.autore_id, created_at: e.created_at,
      hash_prec: e.hash_prec, hash: e.hash,
    })),
  };
}

export function documentoExport(fogli: ReturnType<typeof foglioPerExport>[], contesto: Record<string, unknown> = {}) {
  return {
    formato: EXPORT_VERSIONE,
    generato_il: new Date().toISOString(),
    normativa: "Art. 11 c. 4 L. 21/1992; Decreto MIT–Interno 20/11/2026 (GU n. 281 del 2/12/2026)",
    ...contesto,
    fogli,
  };
}

function cellaCsv(v: unknown): string {
  if (v == null) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV (separatore ";", UTF-8) con una riga per foglio. */
export function fogliCsv(fogli: FoglioServizio[]): string {
  const intestazione = [...CAMPI_EXPORT, "vettore_ragione_sociale", "vettore_autorizzazione", "vettore_comune"];
  const righe = fogli.map(f => [
    ...CAMPI_EXPORT.map(k => cellaCsv(f[k])),
    cellaCsv(f.vettore_snapshot?.ragione_sociale),
    cellaCsv(f.vettore_snapshot?.n_autorizzazione),
    cellaCsv(f.vettore_snapshot?.comune_autorizzazione),
  ].join(";"));
  return [intestazione.join(";"), ...righe].join("\r\n") + "\r\n";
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

// ─────────────────────────────────────────────────────
// Certificazioni dell'applicativo (art. 1 lett. a, art. 5 c.2-3):
// qualità del software ISO/IEC 25010 e SGSI certificato ISO/IEC 27001,
// o standard equivalenti. Gli estremi vanno riportati su ogni foglio.
// ─────────────────────────────────────────────────────

export interface CertificazioniFdse {
  iso27001: string | null;
  iso25010: string | null;
}

export function certificazioni(env: Record<string, string | undefined> = process.env): CertificazioniFdse {
  return {
    iso27001: env.FDSE_CERT_ISO27001?.trim() || null,
    iso25010: env.FDSE_CERT_ISO25010?.trim() || null,
  };
}

/** Testo stampato su ogni foglio; null se manca anche una sola certificazione. */
export function certificazioneRif(env: Record<string, string | undefined> = process.env): string | null {
  const c = certificazioni(env);
  if (!c.iso27001 || !c.iso25010) return null;
  return `ISO/IEC 27001: ${c.iso27001} · ISO/IEC 25010: ${c.iso25010}`;
}
