import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";

/**
 * Client Supabase per le route /api/mobile/* chiamate dall'app nativa (Expo):
 * l'app non ha cookie di sessione, manda l'access token come
 * `Authorization: Bearer <jwt>`. Il client usa quel token, quindi la RLS
 * si applica esattamente come per l'utente loggato sul web.
 */
export async function clientDaBearer(
  req: Request
): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return null;
  const token = match[1].trim();

  const supabase = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }
  );

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return { supabase, user: data.user };
}
