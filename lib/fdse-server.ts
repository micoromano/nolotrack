import { createHash, randomBytes } from "node:crypto";
import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import { conDatiInChiaro, documentoExport, fogliDaEsibire, foglioPerExport } from "@/lib/fdse";
import type { DatiRiservatiFdse, EventoFdse, FoglioServizio } from "@/types";

/** Token casuale per il link di esibizione (256 bit, base64url). */
export function generaTokenEsibizione(): string {
  return randomBytes(32).toString("base64url");
}

/** Nel database si salva solo l'hash del token, mai il token in chiaro. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** I token generati hanno sempre 43 caratteri base64url. */
export function tokenFormatoValido(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** Client con service role: solo per la pagina pubblica di verifica. */
export function adminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createAdminClient(url, key, { auth: { persistSession: false } });
}

export function originePubblica(fallback: string): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? fallback).replace(/\/$/, "");
}

// ─────────────────────────────────────────────────────
// Caricamento fogli completi (dati in chiaro + registro) per esibizione
// ed esportazione. Funziona sia con il client dell'utente (RLS) sia con il
// client service role della pagina di verifica.
// ─────────────────────────────────────────────────────

export interface FoglioCompleto {
  foglio: FoglioServizio;
  eventi: EventoFdse[];
}

/** Fogli con i dati personali riportati in chiaro e il registro eventi. */
export async function caricaFogliCompleti(client: SupabaseClient, fogli: FoglioServizio[]): Promise<FoglioCompleto[]> {
  if (!fogli.length) return [];
  const ids = fogli.map(f => f.id);
  const [riservatiRes, eventiRes] = await Promise.all([
    client.from("fdse_dati_riservati").select("foglio_id, targa, conducente_nome, utente_nominativo").in("foglio_id", ids),
    client.from("fdse_eventi").select("*").in("foglio_id", ids).order("id"),
  ]);
  const riservati = (riservatiRes.data ?? []) as Pick<DatiRiservatiFdse, "foglio_id" | "targa" | "conducente_nome" | "utente_nominativo">[];
  const eventi = (eventiRes.data ?? []) as EventoFdse[];
  return fogli.map(f => ({
    foglio: conDatiInChiaro(f, riservati),
    eventi: eventi.filter(e => e.foglio_id === f.id),
  }));
}

/** Fogli da esibire al controllo (dall'ultima partenza dalla rimessa) per un conducente. */
export async function fogliDaEsibirePer(client: SupabaseClient, autistaId: string): Promise<FoglioServizio[]> {
  const { data } = await client
    .from("fdse_fogli")
    .select("*")
    .eq("autista_id", autistaId)
    .gte("created_at", new Date(Date.now() - 7 * 24 * 3600_000).toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  return fogliDaEsibire((data ?? []) as FoglioServizio[]);
}

/** Documento JSON scaricabile (formato aperto) con i fogli indicati. */
export function rispostaJson(fogli: FoglioCompleto[], nomeFile: string, contesto: Record<string, unknown> = {}): Response {
  const doc = documentoExport(fogli.map(x => foglioPerExport(x.foglio, x.eventi)), contesto);
  return new Response(JSON.stringify(doc, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nomeFile}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
