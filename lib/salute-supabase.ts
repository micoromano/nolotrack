/**
 * Gestione degli errori "infrastrutturali" di Supabase (Cloudflare 52x, 502-504).
 *
 * Caso tipico: il progetto è stato ibernato per inattività e Cloudflare risponde
 * 526 "Invalid SSL certificate" dal pool `hibernation-pool-*` finché il database
 * non si è riattivato. Sono errori transitori: si riprova con attese crescenti e,
 * se non passa, si avvisa (pagina di cortesia + mail all'amministratore).
 *
 * Modulo puro: usabile da browser, proxy e route server.
 */

/** Codici con cui la richiesta non è mai arrivata all'origine: si possono ripetere sempre. */
export const CODICI_MAI_ARRIVATI: readonly number[] = [521, 523, 525, 526];

/** Codici transitori (gateway/Cloudflare): ripetibili per richieste di sola lettura. */
export const CODICI_TRANSITORI: readonly number[] = [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530];

/** Attese tra un tentativo e l'altro: ~10 s in totale, il tempo di risveglio di un progetto. */
export const ATTESE_RIPROVA_MS: readonly number[] = [1000, 3000, 6000];

/** Minimo intervallo tra due mail di avviso partite dalla segnalazione di un client. */
export const INTERVALLO_ALERT_MS = 30 * 60 * 1000;

const METODI_SICURI = new Set(["GET", "HEAD", "OPTIONS"]);

export function errorePerStato(status: number): boolean {
  return CODICI_TRANSITORI.includes(status);
}

/** Una risposta con questo stato va ripetuta? Le scritture solo se l'origine non l'ha ricevuta. */
export function daRiprovare(status: number, metodo: string): boolean {
  if (CODICI_MAI_ARRIVATI.includes(status)) return true;
  return METODI_SICURI.has(metodo.toUpperCase()) && CODICI_TRANSITORI.includes(status);
}

export interface FallimentoSupabase {
  /** Stato HTTP dell'ultimo tentativo, 0 se errore di rete. */
  status: number;
  url: string;
  metodo: string;
  tentativi: number;
}

export interface OpzioniFetch {
  fetchBase?: typeof fetch;
  attese?: readonly number[];
  dorme?: (ms: number) => Promise<void>;
  /** Chiamata quando anche l'ultimo tentativo fallisce con un errore transitorio. */
  suEsaurito?: (info: FallimentoSupabase) => void;
}

const dormiDefault = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * `fetch` da passare a Supabase (`global.fetch`): ripete gli errori transitori.
 * Se il body non si può rileggere (stream o Request) non ripete nulla.
 */
export function creaFetchConRiprova(opzioni: OpzioniFetch = {}): typeof fetch {
  const attese = opzioni.attese ?? ATTESE_RIPROVA_MS;
  const dorme = opzioni.dorme ?? dormiDefault;

  const fetchRiprova = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const base = opzioni.fetchBase ?? fetch;
    const metodo = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const ripetibile = !(input instanceof Request) && !(init?.body instanceof ReadableStream);

    let tentativo = 0;
    for (;;) {
      tentativo++;
      const ultimo = !ripetibile || tentativo > attese.length;
      try {
        const res = await base(input, init);
        if (!daRiprovare(res.status, metodo)) return res;
        if (ultimo) {
          opzioni.suEsaurito?.({ status: res.status, url, metodo, tentativi: tentativo });
          return res;
        }
        // Svuota il body prima di riprovare (libera la connessione)
        await res.body?.cancel().catch(() => {});
      } catch (err) {
        // Errore di rete: la richiesta potrebbe essere arrivata, si ripetono solo le letture
        if ((err as Error)?.name === "AbortError") throw err;
        if (ultimo || !METODI_SICURI.has(metodo)) {
          opzioni.suEsaurito?.({ status: 0, url, metodo, tentativi: tentativo });
          throw err;
        }
      }
      await dorme(attese[tentativo - 1]);
    }
  };
  return fetchRiprova as typeof fetch;
}

/**
 * L'errore di `auth.getUser()` dice che Supabase non risponde (e non che manca la sessione)?
 * Il 526 arriva come pagina HTML: auth-js lo segnala come AuthUnknownError.
 */
export function erroreServizioAuth(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { name?: string; status?: number };
  if (e.name === "AuthRetryableFetchError" || e.name === "AuthUnknownError") return true;
  return typeof e.status === "number" && errorePerStato(e.status);
}

/** Throttle delle mail: un avviso al massimo ogni `intervallo`. */
export function puoAvvisare(ora: number, ultimoAvviso: number, intervallo = INTERVALLO_ALERT_MS): boolean {
  return ora - ultimoAvviso >= intervallo;
}

/** Percorso interno a cui tornare dopo la pagina di cortesia (niente redirect esterni). */
export function percorsoSicuro(valore: string | null | undefined, fallback = "/dashboard"): string {
  if (!valore || !valore.startsWith("/") || valore.startsWith("//") || valore.includes("\\")) return fallback;
  return valore.slice(0, 300);
}
