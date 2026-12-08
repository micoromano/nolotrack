import { AwsClient } from "aws4fetch";

/**
 * Cloudflare R2 (API compatibile S3) — URL presigned SigV4 e operazioni
 * server-side (HEAD/DELETE). Solo lato server: le credenziali non arrivano mai al client.
 *
 * Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET,
 *      R2_JURISDICTION (opzionale: "eu" per un bucket con giurisdizione UE → endpoint *.eu.r2…)
 * Il bucket deve restare privato: i file si leggono solo con URL firmati a scadenza breve.
 */

export interface ConfigR2 {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Giurisdizione del bucket ("eu" = dati garantiti nell'UE). Vuoto = default. */
  giurisdizione?: "eu" | "fedramp";
}

export function configR2(env: Record<string, string | undefined> = process.env): ConfigR2 | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  const g = env.R2_JURISDICTION?.trim().toLowerCase();
  const giurisdizione = g === "eu" || g === "fedramp" ? g : undefined;
  return { accountId, accessKeyId, secretAccessKey, bucket, ...(giurisdizione ? { giurisdizione } : {}) };
}

export function r2Configurato(): boolean {
  return configR2() !== null;
}

/** Ogni segmento della chiave codificato a parte: gli "/" restano separatori. */
export function urlOggetto(cfg: ConfigR2, chiave: string): string {
  const percorso = chiave.split("/").map(encodeURIComponent).join("/");
  const host = cfg.giurisdizione
    ? `${cfg.accountId}.${cfg.giurisdizione}.r2.cloudflarestorage.com`
    : `${cfg.accountId}.r2.cloudflarestorage.com`;
  return `https://${host}/${encodeURIComponent(cfg.bucket)}/${percorso}`;
}

function client(cfg: ConfigR2): AwsClient {
  return new AwsClient({
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: "s3",
    region: "auto",
  });
}

/**
 * URL presigned (firma in query string, payload UNSIGNED). Per il PUT il
 * client deve inviare il Content-Type indicato: è firmato e R2 rifiuta un
 * valore diverso. Per il GET si possono forzare tipo e nome del download.
 */
export async function urlFirmato(
  cfg: ConfigR2,
  metodo: "PUT" | "GET",
  chiave: string,
  scadenzaSec: number,
  opzioni: { contentType?: string; nomeDownload?: string; inline?: boolean } = {},
): Promise<string> {
  const url = new URL(urlOggetto(cfg, chiave));
  url.searchParams.set("X-Amz-Expires", String(Math.max(1, Math.min(scadenzaSec, 7 * 24 * 3600))));
  if (metodo === "GET") {
    if (opzioni.contentType) url.searchParams.set("response-content-type", opzioni.contentType);
    if (opzioni.nomeDownload) {
      const tipo = opzioni.inline ? "inline" : "attachment";
      url.searchParams.set("response-content-disposition", `${tipo}; filename*=UTF-8''${encodeURIComponent(opzioni.nomeDownload)}`);
    }
  }
  const headers: Record<string, string> = {};
  if (metodo === "PUT" && opzioni.contentType) headers["content-type"] = opzioni.contentType;

  const firmata = await client(cfg).sign(new Request(url.toString(), { method: metodo, headers }), {
    aws: { signQuery: true, allHeaders: metodo === "PUT" },
  });
  return firmata.url;
}

/** Metadati dell'oggetto caricato (null se non esiste). */
export async function infoOggetto(cfg: ConfigR2, chiave: string): Promise<{ dimensione: number; contentType: string | null } | null> {
  const res = await client(cfg).fetch(urlOggetto(cfg, chiave), { method: "HEAD" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HEAD ${res.status}`);
  return {
    dimensione: Number(res.headers.get("content-length") ?? 0),
    contentType: res.headers.get("content-type"),
  };
}

export async function eliminaOggetto(cfg: ConfigR2, chiave: string): Promise<void> {
  const res = await client(cfg).fetch(urlOggetto(cfg, chiave), { method: "DELETE" });
  // 204 anche se l'oggetto non esiste già più
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}`);
}

export interface OggettoR2 {
  chiave: string;
  dimensione: number;
  modificato: Date;
}

function decodificaXml(s: string): string {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

/** Interpreta la risposta XML di ListObjectsV2 (esportata per i test). */
export function interpretaLista(xml: string): { oggetti: OggettoR2[]; prossimo: string | null } {
  const oggetti: OggettoR2[] = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const blocco = m[1];
    const chiave = /<Key>([\s\S]*?)<\/Key>/.exec(blocco)?.[1];
    const data = /<LastModified>([\s\S]*?)<\/LastModified>/.exec(blocco)?.[1];
    const size = /<Size>(\d+)<\/Size>/.exec(blocco)?.[1];
    if (!chiave || !data) continue;
    oggetti.push({ chiave: decodificaXml(chiave), modificato: new Date(data), dimensione: Number(size ?? 0) });
  }
  const troncato = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const token = /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1];
  return { oggetti, prossimo: troncato && token ? decodificaXml(token) : null };
}

/** Elenca gli oggetti del bucket (opzionalmente sotto un prefisso), fino a `massimo`. */
export async function elencaOggetti(cfg: ConfigR2, prefisso = "", massimo = 5000): Promise<OggettoR2[]> {
  const base = urlOggetto(cfg, "").replace(/\/$/, "");
  const risultato: OggettoR2[] = [];
  let token: string | null = null;
  do {
    const url = new URL(base);
    url.searchParams.set("list-type", "2");
    url.searchParams.set("max-keys", "1000");
    if (prefisso) url.searchParams.set("prefix", prefisso);
    if (token) url.searchParams.set("continuation-token", token);
    const res = await client(cfg).fetch(url.toString(), { method: "GET" });
    if (!res.ok) throw new Error(`R2 LIST ${res.status}`);
    const pagina = interpretaLista(await res.text());
    risultato.push(...pagina.oggetti);
    token = pagina.prossimo;
  } while (token && risultato.length < massimo);
  return risultato.slice(0, massimo);
}
