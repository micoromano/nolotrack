import type { SupabaseClient } from "@supabase/supabase-js";
import { TABELLA_ENTITA, type EntitaAllegato } from "@/lib/allegati";

/** Codici PostgREST/Postgres di tabella assente (migrazione non ancora eseguita). */
export function tabellaMancante(error: { code?: string } | null | undefined): boolean {
  return !!error && ["42P01", "PGRST205", "PGRST204"].includes(error.code ?? "");
}

/** L'entità esiste ed è dell'utente (RLS + filtro esplicito su autista_id). */
export async function entitaDellUtente(
  supabase: SupabaseClient,
  userId: string,
  entita: EntitaAllegato,
  entitaId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from(TABELLA_ENTITA[entita])
    .select("id")
    .eq("id", entitaId)
    .eq("autista_id", userId)
    .maybeSingle();
  return !error && !!data;
}
