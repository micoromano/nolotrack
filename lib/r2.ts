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
