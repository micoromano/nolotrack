/**
 * Documentazione automatica dei malfunzionamenti (art. 5 c.1 lett. o del
 * decreto 20/11/2026): quando una chiamata all'applicativo fallisce per un
 * problema di rete o del server, il client annota l'inizio del guasto sul
 * dispositivo e lo trasmette appena il servizio torna raggiungibile. Durante
 * il guasto il foglio si compila su carta.
 *
 * Solo client (usa localStorage).
 */

const CHIAVE = "fdse:guasto";
const EVENTO = "fdse:guasto";

function notifica() {
  try { window.dispatchEvent(new Event(EVENTO)); } catch { /* ambiente senza window */ }
}

/** Sottoscrizione per useSyncExternalStore: aggiorna la UI quando il guasto si apre o si chiude. */
export function sottoscriviGuasto(callback: () => void): () => void {
  window.addEventListener(EVENTO, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENTO, callback);
    window.removeEventListener("storage", callback);
  };
}

/** Snapshot booleano (stabile) per useSyncExternalStore. */
export function ceGuasto(): boolean {
  try { return localStorage.getItem(CHIAVE) !== null; } catch { return false; }
}

interface GuastoAperto {
  inizio_at: string;
  errore: string;
}

function leggi(): GuastoAperto | null {
  try {
    const raw = localStorage.getItem(CHIAVE);
    return raw ? (JSON.parse(raw) as GuastoAperto) : null;
  } catch {
    return null;
  }
}

/** Un errore conta come malfunzionamento se è di rete o del server (5xx). */
export function eMalfunzionamento(errore: unknown, status?: number): boolean {
  if (status != null) return status >= 500;
  return errore instanceof TypeError; // fetch fallita: rete assente, DNS, CORS…
}

export function guastoInCorso(): GuastoAperto | null {
  return typeof window === "undefined" ? null : leggi();
}

/** Annota l'inizio del guasto (se non già aperto). */
export function annotaGuasto(errore: string): void {
  try {
    if (!leggi()) {
      localStorage.setItem(CHIAVE, JSON.stringify({ inizio_at: new Date().toISOString(), errore: errore.slice(0, 500) }));
      notifica();
    }
  } catch { /* storage non disponibile: nulla da fare */ }
}

/**
 * Chiude e trasmette il guasto aperto, se c'è. Da chiamare dopo una
 * risposta riuscita del server.
 */
export async function trasmettiGuastoChiuso(): Promise<void> {
  const g = leggi();
  if (!g) return;
  try {
    const res = await fetch("/api/fdse/malfunzionamenti", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inizio_at: g.inizio_at, fine_at: new Date().toISOString(), errore: g.errore }),
    });
    if (res.ok) {
      localStorage.removeItem(CHIAVE);
      notifica();
    }
  } catch { /* riprova alla prossima chiamata riuscita */ }
}

/**
 * fetch verso le API FDSE che documenta in automatico i malfunzionamenti.
 * Restituisce la Response; rilancia gli errori di rete dopo averli annotati.
 */
export async function fetchFdse(input: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (e) {
    if (eMalfunzionamento(e)) annotaGuasto(e instanceof Error ? e.message : "rete non raggiungibile");
    throw new Error("Applicativo non raggiungibile: il malfunzionamento è stato annotato. Compila il foglio cartaceo per la durata del guasto.");
  }
  if (eMalfunzionamento(null, res.status)) {
    annotaGuasto(`HTTP ${res.status}`);
  } else {
    void trasmettiGuastoChiuso();
  }
  return res;
}
