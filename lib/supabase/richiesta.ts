import type { SupabaseClient, User } from "@supabase/supabase-js";
import { clientDaBearer } from "@/lib/supabase/bearer";
import { createClient } from "@/lib/supabase/server";

/**
 * Utente di una route API usata sia dal web (cookie di sessione) sia
 * dall'app Expo (`Authorization: Bearer <jwt>`). In entrambi i casi il
 * client Supabase agisce come l'utente, quindi la RLS si applica.
 */
export async function utenteDaRichiesta(req: Request): Promise<{ supabase: SupabaseClient; user: User } | null> {
  if (/^Bearer\s+/i.test(req.headers.get("authorization") ?? "")) return clientDaBearer(req);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase: supabase as unknown as SupabaseClient, user } : null;
}
