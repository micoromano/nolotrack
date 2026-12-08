import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.warn("EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY mancanti: vedi mobile/.env.example");
}

// Stesso progetto Supabase della web app: RLS per autista (autista_id = auth.uid()).
// La sessione è persistita in localStorage (fornito da expo-sqlite).
export const supabase = createClient(url ?? "https://placeholder.supabase.co", anonKey ?? "placeholder", {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

AppState.addEventListener("change", (stato) => {
  if (stato === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
