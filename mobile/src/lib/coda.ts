import { randomUUID } from "expo-crypto";
import { File, UploadType } from "expo-file-system";
import type { Corsa, EsitoFdse, NuovaCorsa, TipoPagamento } from "@/types";
import { chiamaApi, ErroreApi } from "./api";
import type { Posizione } from "./posizione";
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
 * - foto della corsa    → URL firmato R2 (/api/allegati/upload) + PUT + conferma (/api/allegati)
 *
 * Inizio/fine corsa portano GPS e istante del gesto per il foglio FDSE: se la
 * coda viene inviata troppo tardi il server non riporta il momento sul foglio
 * (l'orario non sarebbe quello reale) e documenta il malfunzionamento.
 */

export type ElementoCoda =
  | {
      id: string;
      tipo: "servizio";
      corsaId: string;
      data: string;
      azione: AzioneServizio;
      tipoPagamento?: TipoPagamento;
      /** Dati per il foglio FDSE (solo inizio / fine corsa) */
      posizione?: Posizione | null;
      km?: number | null;
      targa?: string | null;
      creato: number;
    }
  | { id: string; tipo: "nuova_corsa"; corsa: NuovaCorsa; creato: number }
  | {
      id: string;
      tipo: "allegato";
      corsaId: string;
      data: string;
      /** Copia locale nella cartella documenti: sopravvive al riavvio */
      uri: string;
      nomeFile: string;
      contentType: string;
      dimensione: number;
      /** Chiave R2 dopo un upload riuscito ma non ancora confermato */
      chiave?: string;
      creato: number;
    };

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

export function accodaAzioneServizio(
  corsa: Corsa,
  azione: AzioneServizio,
  tipoPagamento?: TipoPagamento,
  fdse: { posizione?: Posizione | null; km?: number | null; targa?: string | null } = {}
): void {
  const el: ElementoCoda = {
    id: randomUUID(),
    tipo: "servizio",
    corsaId: corsa.id,
    data: corsa.data,
    azione,
    tipoPagamento,
    ...fdse,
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

export function accodaAllegato(corsa: Pick<Corsa, "id" | "data">, foto: { uri: string; nomeFile: string; contentType: string; dimensione: number }): void {
  salvaCoda([...leggiCoda(), { id: randomUUID(), tipo: "allegato", corsaId: corsa.id, data: corsa.data, ...foto, creato: Date.now() }]);
}

/** Foto della corsa ancora da inviare (per mostrarle subito nel dettaglio). */
export function allegatiInCoda(corsaId: string) {
  return leggiCoda().filter((e): e is Extract<ElementoCoda, { tipo: "allegato" }> => e.tipo === "allegato" && e.corsaId === corsaId);
}

const chiaveEsitoFdse = (corsaId: string) => `nolotrack.fdse.esito.${corsaId}`;

/** Ultimo esito FDSE restituito dal server per la corsa (avvisi da mostrare all'autista). */
export function ultimoEsitoFdse(corsaId: string): EsitoFdse | null {
  return leggi<EsitoFdse | null>(chiaveEsitoFdse(corsaId), null);
}

function descrivi(el: ElementoCoda): string {
  if (el.tipo === "servizio") return `Azione "${el.azione}" sulla corsa del ${el.data}`;
  if (el.tipo === "allegato") return `Foto della corsa del ${el.data}`;
  return `Nuova corsa ${el.corsa.origine} → ${el.corsa.destinazione}`;
}

function aggiornaElemento(id: string, modifica: Partial<Extract<ElementoCoda, { tipo: "allegato" }>>) {
  scrivi(CHIAVE_CODA, leggiCoda().map((x) => (x.id === id && x.tipo === "allegato" ? { ...x, ...modifica } : x)));
}

async function inviaAllegato(el: Extract<ElementoCoda, { tipo: "allegato" }>): Promise<void> {
  const file = new File(el.uri);
  if (!file.exists) throw new ErroreApi("File della foto non più presente sul telefono", 410, true);

  let chiave = el.chiave;
  if (!chiave) {
    const r = await chiamaApi<{ uploadUrl: string; chiave: string; headers: Record<string, string> }>("/api/allegati/upload", {
      entita: "corsa",
      entitaId: el.corsaId,
      nomeFile: el.nomeFile,
      contentType: el.contentType,
      dimensione: el.dimensione,
    });
    const up = await file.upload(r.uploadUrl, { httpMethod: "PUT", uploadType: UploadType.BINARY_CONTENT, headers: r.headers });
    if (up.status < 200 || up.status >= 300) throw new ErroreApi(`Caricamento foto non riuscito (${up.status})`, up.status, false);
    chiave = r.chiave;
    aggiornaElemento(el.id, { chiave });
  }

  try {
    await chiamaApi("/api/allegati", {
      chiave,
      entita: "corsa",
      entitaId: el.corsaId,
      nomeFile: el.nomeFile,
      contentType: el.contentType,
    });
  } catch (e) {
    // Oggetto non trovato su R2: si ricarica da capo al prossimo giro
    if (e instanceof ErroreApi && e.status === 409) {
      aggiornaElemento(el.id, { chiave: undefined });
      throw new ErroreApi(e.message, 409, false);
    }
    throw e;
  }
  try {
    file.delete();
  } catch {
    // copia locale già rimossa
  }
}

async function invia(el: ElementoCoda): Promise<void> {
  if (el.tipo === "servizio") {
    const r = await chiamaApi<{ fdse?: EsitoFdse | null }>("/api/mobile/servizio", {
      corsaId: el.corsaId,
      azione: el.azione,
      tipoPagamento: el.tipoPagamento,
      posizione: el.posizione ?? undefined,
      km: el.km ?? undefined,
      targa: el.targa ?? undefined,
      // Da quanto tempo il gesto è in coda: il server non dipende dall'orologio del telefono
      ritardoMs: Math.max(0, Date.now() - el.creato),
    });
    if (r.fdse) scrivi(chiaveEsitoFdse(el.corsaId), r.fdse);
    return;
  }
  if (el.tipo === "allegato") return inviaAllegato(el);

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
    // Le foto in attesa (es. R2 non ancora configurato) non bloccano le azioni del servizio
    const saltati = new Set<string>();
    try {
      for (;;) {
        const primo = leggiCoda().find((x) => !saltati.has(x.id));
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
          } else if (primo.tipo === "allegato" && e instanceof ErroreApi) {
            saltati.add(primo.id); // errore temporaneo del server: riprova al prossimo giro
            continue;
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
