import { createBrowserClient } from "@supabase/ssr";
import { creaFetchConRiprova, type FallimentoSupabase } from "@/lib/salute-supabase";

// Una segnalazione per caricamento di pagina basta: il server fa il resto (throttle + mail)
let segnalato = false;

function segnalaGuasto(info: FallimentoSupabase) {
  if (segnalato || typeof window === "undefined") return;
  segnalato = true;
  fetch("/api/salute/segnala", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: info.status, percorso: window.location.pathname }),
    keepalive: true,
  }).catch(() => {});
}

const fetchSupabase = creaFetchConRiprova({ suEsaurito: segnalaGuasto });

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { fetch: fetchSupabase } }
  );
}
