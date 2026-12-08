import type { OggettoR2 } from "@/lib/r2";

/** Un caricamento non confermato entro questo tempo è considerato abbandonato. */
export const ETA_MINIMA_ORFANO_MS = 24 * 3600 * 1000;

/**
 * Oggetti R2 da eliminare: più vecchi di `etaMinimaMs` e senza riga in `allegati`.
 * I file recenti si lasciano stare: potrebbero essere upload in corso
 * (l'URL firmato dura 5 minuti, la conferma arriva subito dopo).
 */
export function selezionaOrfani(
  oggetti: OggettoR2[],
  chiaviRegistrate: ReadonlySet<string>,
  ora: Date,
  etaMinimaMs = ETA_MINIMA_ORFANO_MS,
): OggettoR2[] {
  const limite = ora.getTime() - etaMinimaMs;
  return oggetti.filter(o => o.modificato.getTime() < limite && !chiaviRegistrate.has(o.chiave));
}

/** Autorizzazione del job: Vercel Cron invia `Authorization: Bearer <CRON_SECRET>`. */
export function cronAutorizzato(header: string | null, segreto: string | undefined): boolean {
  if (!segreto || segreto.length < 16) return false;
  return header === `Bearer ${segreto}`;
}
