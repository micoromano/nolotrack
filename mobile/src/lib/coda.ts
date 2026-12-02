import { randomUUID } from "expo-crypto";
import type { Corsa, NuovaCorsa, TipoPagamento } from "@/types";
import { chiamaApi, ErroreApi } from "./api";
import { leggi, scrivi } from "./archivio";
import { TRANSIZIONI, type AzioneServizio } from "./servizio";
import { supabase } from "./supabase";

/**
 * Coda offline-first: ogni modifica viene prima applicata alla cache locale
 * (l'autista vede subito il risultato) e messa in coda; la coda viene inviata
 * al server appena c'è rete, in ordine.
 *
 * - azioni del servizio → POST /api/mobile/servizio (idempotente lato server)
 * - nuove corse         → insert Supabase con id generato sul device (idempotente)
 */

export type ElementoCoda =
  | {
      id: string;
      tipo: "servizio";
      corsaId: string;
      data: string;
      azione: AzioneServizio;
      tipoPagamento?: TipoPagamento;
      creato: number;
    }
  | { id: string; tipo: "nuova_corsa"; corsa: NuovaCorsa; creato: number };

export interface ErroreSync {
  id: string;
  descrizione: string;
  messaggio: string;
  quando: number;
}

const CHIAVE_CODA = "nolotrack.coda";
const CHIAVE_ERRORI = "nolotrack.coda.errori";
const chiaveCache = (data: string) => `nolotrack.corse.${data}`;

type Ascoltatore = () => void;
const ascoltatori = new Set<Ascoltatore>();
export function ascoltaCoda(fn: Ascoltatore): () => void {
  ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}
const notifica = () => ascoltatori.forEach((f) => f());

// ── Cache corse per giorno ──────────────────────────────────────

export function corseInCache(data: string): Corsa[] {
  return leggi<Corsa[]>(chiaveCache(data), []);
}

export function salvaCorseInCache(data: string, corse: Corsa[]): void {
  scrivi(chiaveCache(data), corse);
}

/** Riapplica alla lista scaricata dal server le modifiche ancora in coda. */
export function applicaPendenti(data: string, corse: Corsa[]): Corsa[] {
  let risultato = [...corse];
  for (const el of leggiCoda()) {
    if (el.tipo === "nuova_corsa" && el.corsa.data === data && !risultato.some((c) => c.id === el.corsa.id)) {
      risultato.push({ ...el.corsa, autista_id: "", stato_servizio: "da_iniziare" });
    }
    if (el.tipo === "servizio" && el.data === data) {
      risultato = risultato.map((c) =>
        c.id === el.corsaId
          ? {
              ...c,
              stato_servizio: TRANSIZIONI[el.azione].a,
              ...(el.tipoPagamento ? { tipo_pagamento: el.tipoPagamento } : {}),
            }
          : c
      );
    }
  }
  return risultato.sort((a, b) => (a.ora_partenza ?? "").localeCompare(b.ora_partenza ?? ""));
}

// ── Coda ────────────────────────────────────────────────────────

export function leggiCoda(): ElementoCoda[] {
  return leggi<ElementoCoda[]>(CHIAVE_CODA, []);
}

export function leggiErrori(): ErroreSync[] {
  return leggi<ErroreSync[]>(CHIAVE_ERRORI, []);
}

export function pulisciErrori(): void {
  scrivi(CHIAVE_ERRORI, []);
  notifica();
}

function salvaCoda(coda: ElementoCoda[]) {
  scrivi(CHIAVE_CODA, coda);
  notifica();
}

export function accodaAzioneServizio(corsa: Corsa, azione: AzioneServizio, tipoPagamento?: TipoPagamento): void {
  const el: ElementoCoda = {
    id: randomUUID(),
    tipo: "servizio",
    corsaId: corsa.id,
    data: corsa.data,
    azione,
    tipoPagamento,
    creato: Date.now(),
  };
  // La corsa potrebbe non essere in cache (es. aperta da una notifica): aggiungila
  const cache = corseInCache(corsa.data);
  if (!cache.some((c) => c.id === corsa.id)) salvaCorseInCache(corsa.data, [...cache, corsa]);
  salvaCoda([...leggiCoda(), el]);
  salvaCorseInCache(corsa.data, applicaPendenti(corsa.data, corseInCache(corsa.data)));
}

export function accodaNuovaCorsa(dati: Omit<NuovaCorsa, "id">): NuovaCorsa {
  const corsa: NuovaCorsa = { ...dati, id: randomUUID() };
  salvaCoda([...leggiCoda(), { id: randomUUID(), tipo: "nuova_corsa", corsa, creato: Date.now() }]);
  salvaCorseInCache(corsa.data, applicaPendenti(corsa.data, corseInCache(corsa.data)));
  return corsa;
}

function descrivi(el: ElementoCoda): string {
  return el.tipo === "servizio"
    ? `Azione "${el.azione}" sulla corsa del ${el.data}`
    : `Nuova corsa ${el.corsa.origine} → ${el.corsa.destinazione}`;
}

async function invia(el: ElementoCoda): Promise<void> {
  if (el.tipo === "servizio") {
    await chiamaApi("/api/mobile/servizio", {
      corsaId: el.corsaId,
      azione: el.azione,
      tipoPagamento: el.tipoPagamento,
    });
    return;
  }

  const { data: utente } = await supabase.auth.getUser();
  if (!utente.user) throw new ErroreApi("Sessione scaduta", 401, false);
  const { error } = await supabase.from("corse").insert({ ...el.corsa, autista_id: utente.user.id });
  // 23505 = chiave duplicata: la corsa era già stata inviata (retry dopo timeout)
  if (error && error.code !== "23505") {
    const permanente = !!error.code && !error.code.startsWith("08") && error.code !== "PGRST301";
    throw new ErroreApi(error.message, 400, permanente);
  }
}

let inCorso: Promise<number> | null = null;

/**
 * Invia la coda in ordine. Si ferma al primo errore di rete (riproverà dopo);
 * gli errori permanenti (es. stato non più valido) vengono scartati e registrati.
 * Ritorna quanti elementi sono stati sincronizzati.
 */
export function sincronizza(): Promise<number> {
  if (inCorso) return inCorso;
  inCorso = (async () => {
    let inviati = 0;
    try {
      for (;;) {
        const [primo] = leggiCoda();
        if (!primo) break;
        try {
          await invia(primo);
          inviati++;
        } catch (e) {
          if (e instanceof ErroreApi && e.permanente) {
            scrivi(CHIAVE_ERRORI, [
              ...leggiErrori(),
              { id: primo.id, descrizione: descrivi(primo), messaggio: e.message, quando: Date.now() },
            ]);
          } else {
            break; // rete assente o errore temporaneo: riprova più tardi
          }
        }
        salvaCoda(leggiCoda().filter((x) => x.id !== primo.id));
      }
    } finally {
      inCorso = null;
    }
    return inviati;
  })();
  return inCorso;
}
