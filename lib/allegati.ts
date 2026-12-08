/**
 * Allegati (foto e PDF) su Cloudflare R2 — logica pura condivisa tra API,
 * componenti web e test. I file stanno su R2 (bucket privato), su Supabase
 * solo i metadati nella tabella `allegati` (RLS autista_id = auth.uid()).
 *
 * Chiave oggetto: `<autista_id>/<entita>/<entita_id>/<uuid>.<ext>`
 * — il prefisso con l'autista permette di verificare lato server che una
 * chiave appartenga davvero a chi la registra o la elimina.
 */
import { z } from "zod";

export const ENTITA_ALLEGATI = ["corsa", "spesa", "carburante", "fdse"] as const;
export type EntitaAllegato = (typeof ENTITA_ALLEGATI)[number];

/** Tabella Supabase di ogni entità: serve a verificare che appartenga all'utente (RLS). */
export const TABELLA_ENTITA: Record<EntitaAllegato, string> = {
  corsa: "corse",
  spesa: "spese",
  carburante: "carburante",
  fdse: "fdse_fogli",
};

export const DIMENSIONE_MAX = 10 * 1024 * 1024; // 10 MB
/** Validità degli URL firmati: upload e download brevi. */
export const SCADENZA_UPLOAD_SEC = 5 * 60;
export const SCADENZA_DOWNLOAD_SEC = 10 * 60;

/** Tipi ammessi → estensione usata nella chiave. */
export const TIPI_AMMESSI: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

export const ACCEPT_ALLEGATI = Object.keys(TIPI_AMMESSI).join(",");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export function eImmagine(contentType: string): boolean {
  return contentType.startsWith("image/");
}

/** Nome file ripulito: niente percorsi, caratteri di controllo o virgolette (finisce in Content-Disposition). */
export function nomeFileSicuro(nome: string): string {
  const base = nome.split(/[\\/]/).pop() ?? "";
  const pulito = base.replace(/[\u0000-\u001f\u007f"<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  return pulito || "allegato";
}

export const richiestaUploadSchema = z.object({
  entita: z.enum(ENTITA_ALLEGATI),
  entitaId: z.string().regex(UUID, "entitaId non valido"),
  nomeFile: z.string().trim().min(1).max(255),
  contentType: z.string().trim().toLowerCase(),
  dimensione: z.number().int().positive(),
});
export type RichiestaUpload = z.infer<typeof richiestaUploadSchema>;

export const confermaUploadSchema = z.object({
  chiave: z.string().min(1).max(300),
  entita: z.enum(ENTITA_ALLEGATI),
  entitaId: z.string().regex(UUID, "entitaId non valido"),
  nomeFile: z.string().trim().min(1).max(255),
  contentType: z.string().trim().toLowerCase(),
});

export type EsitoValidazione = { ok: true } | { ok: false; errore: string };

/** Tipo e dimensione dichiarati dal client (poi ricontrollati sull'oggetto caricato). */
export function validaFile(contentType: string, dimensione: number): EsitoValidazione {
  if (!TIPI_AMMESSI[contentType]) {
    return { ok: false, errore: "Formato non ammesso: solo immagini (JPEG, PNG, WebP, HEIC) o PDF" };
  }
  if (!Number.isFinite(dimensione) || dimensione <= 0) return { ok: false, errore: "File vuoto" };
  if (dimensione > DIMENSIONE_MAX) {
    return { ok: false, errore: `File troppo grande (max ${DIMENSIONE_MAX / 1024 / 1024} MB)` };
  }
  return { ok: true };
}

export function costruisciChiave(
  autistaId: string,
  entita: EntitaAllegato,
  entitaId: string,
  contentType: string,
  id: string = crypto.randomUUID(),
): string {
  const ext = TIPI_AMMESSI[contentType];
  if (!ext) throw new Error("Formato non ammesso");
  if (!isUuid(autistaId) || !isUuid(entitaId) || !isUuid(id)) throw new Error("Identificativo non valido");
  return `${autistaId.toLowerCase()}/${entita}/${entitaId.toLowerCase()}/${id.toLowerCase()}.${ext}`;
}

/** Scompone una chiave e verifica che sia di questo autista/entità e coerente col tipo. */
export function analizzaChiave(chiave: string): { autistaId: string; entita: EntitaAllegato; entitaId: string; ext: string } | null {
  const m = /^([0-9a-f-]{36})\/([a-z]+)\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.([a-z]+)$/.exec(chiave);
  if (!m) return null;
  const [, autistaId, entita, entitaId, id, ext] = m;
  if (!isUuid(autistaId) || !isUuid(entitaId) || !isUuid(id)) return null;
  if (!(ENTITA_ALLEGATI as readonly string[]).includes(entita)) return null;
  if (!Object.values(TIPI_AMMESSI).includes(ext)) return null;
  return { autistaId, entita: entita as EntitaAllegato, entitaId, ext };
}

export function chiaveAppartiene(
  chiave: string,
  autistaId: string,
  entita: EntitaAllegato,
  entitaId: string,
  contentType: string,
): boolean {
  const p = analizzaChiave(chiave);
  return (
    !!p &&
    p.autistaId === autistaId.toLowerCase() &&
    p.entita === entita &&
    p.entitaId === entitaId.toLowerCase() &&
    p.ext === TIPI_AMMESSI[contentType]
  );
}

export function formatDimensione(byte: number): string {
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${(byte / 1024).toFixed(0)} KB`;
  return `${(byte / 1024 / 1024).toFixed(1)} MB`;
}
