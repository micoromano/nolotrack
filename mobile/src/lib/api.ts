import { supabase } from "./supabase";

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

/** Errore HTTP dal server: `permanente` = inutile ritentare (4xx). */
export class ErroreApi extends Error {
  constructor(
    messaggio: string,
    public readonly status: number,
    public readonly permanente: boolean
  ) {
    super(messaggio);
  }
}

/**
 * Chiama le route /api/mobile/* della web app con il token Supabase come Bearer.
 * Lancia ErroreApi per risposte non-2xx e TypeError (fetch) per errori di rete.
 */
export async function chiamaApi<T>(percorso: string, body: unknown, metodo: "POST" | "DELETE" | "GET" = "POST"): Promise<T> {
  if (!API_URL) throw new ErroreApi("EXPO_PUBLIC_API_URL non configurato", 0, true);
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ErroreApi("Sessione scaduta: effettua di nuovo l'accesso", 401, false);

  const res = await fetch(`${API_URL}${percorso}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    ...(metodo === "GET" ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    // 401: sessione da rinnovare → si riprova dopo il login, non si scarta
    const permanente = res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status);
    throw new ErroreApi(json.error ?? `Errore ${res.status}`, res.status, permanente);
  }
  return json;
}

/** GET su una route della web app con il token Supabase come Bearer. */
export function leggiApi<T>(percorso: string): Promise<T> {
  return chiamaApi<T>(percorso, undefined, "GET");
}
