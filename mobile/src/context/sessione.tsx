import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";

interface StatoSessione {
  sessione: Session | null;
  caricamento: boolean;
}

const Contesto = createContext<StatoSessione>({ sessione: null, caricamento: true });

export function SessioneProvider({ children }: { children: ReactNode }) {
  const [stato, setStato] = useState<StatoSessione>({ sessione: null, caricamento: true });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setStato({ sessione: data.session, caricamento: false }));
    const { data } = supabase.auth.onAuthStateChange((_evento, sessione) =>
      setStato({ sessione, caricamento: false })
    );
    return () => data.subscription.unsubscribe();
  }, []);

  return <Contesto.Provider value={stato}>{children}</Contesto.Provider>;
}

export const useSessione = () => useContext(Contesto);
