import type { FoglioBreve, StatoFdse, StatoFdseCorsa } from "@/types";
import { chiamaApi, leggiApi } from "./api";
import { leggi, scrivi } from "./archivio";
import type { Posizione } from "./posizione";

/** Foglio di servizio elettronico della corsa (GET/POST /api/mobile/fdse). */

const chiave = (corsaId: string) => `nolotrack.fdse.${corsaId}`;

export function fdseInCache(corsaId: string): StatoFdseCorsa | null {
  return leggi<StatoFdseCorsa | null>(chiave(corsaId), null);
}

export async function caricaFdse(corsaId: string): Promise<StatoFdseCorsa> {
  const stato = await leggiApi<StatoFdseCorsa>(`/api/mobile/fdse?corsaId=${corsaId}`);
  scrivi(chiave(corsaId), stato);
  return stato;
}

/** Partenza / arrivo: solo online, servono km e GPS (orario del server). */
export async function registraFdse(
  corsaId: string,
  azione: "partenza" | "arrivo",
  dati: { posizione: Posizione; km: number; targa?: string | null }
): Promise<FoglioBreve | null> {
  const r = await chiamaApi<{ fdse: { foglio?: FoglioBreve | null } }>("/api/mobile/fdse", { corsaId, azione, ...dati });
  return r.fdse.foglio ?? null;
}

export const LABEL_STATO_FDSE: Record<StatoFdse, string> = {
  bozza: "Bozza",
  partito: "Partito",
  in_servizio: "In servizio",
  rientro: "In rientro",
  chiuso: "Chiuso",
  annullato: "Annullato",
};

/** Km inseriti a mano: numero intero positivo o null. */
export function leggiKm(testo: string): number | null {
  const n = Number(testo.replace(/[^\d]/g, ""));
  return testo.trim() && Number.isFinite(n) && n >= 0 ? n : null;
}
