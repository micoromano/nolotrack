import { createHash, randomBytes } from "node:crypto";
import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";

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
