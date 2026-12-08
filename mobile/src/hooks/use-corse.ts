import { useCallback, useEffect, useState } from "react";
import { applicaPendenti, ascoltaCoda, corseInCache, salvaCorseInCache, sincronizza } from "@/lib/coda";
import { supabase } from "@/lib/supabase";
import type { Corsa } from "@/types";

const COLONNE =
  "id, autista_id, data, ora_partenza, ora_fine, origine, destinazione, tipo_pagamento, importo, mancia, note, agenzia, rif_agenzia, cliente_nome, cliente_tel, n_pax, tipo_servizio, stato_servizio";

/**
 * Corse di un giorno: mostra subito la cache locale, poi aggiorna dal server
 * (dopo aver svuotato la coda) e riapplica le modifiche ancora pendenti.
 */
export function useCorse(data: string) {
  // La lista è legata al giorno: cambiando giorno si riparte dalla cache di quel giorno
  const [stato, setStato] = useState<{ data: string; corse: Corsa[] }>(() => ({ data, corse: corseInCache(data) }));
  if (stato.data !== data) setStato({ data, corse: corseInCache(data) });
  const corse = stato.data === data ? stato.corse : corseInCache(data);
  const setCorse = useCallback(
    (lista: Corsa[]) => setStato((s) => (s.data === data ? { data, corse: lista } : s)),
    [data]
  );
  const [aggiornamento, setAggiornamento] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const ricarica = useCallback(async () => {
    setAggiornamento(true);
    const esito = await caricaDalServer(data);
    setCorse(esito.lista);
    setErrore(esito.errore);
    setAggiornamento(false);
  }, [data, setCorse]);

  useEffect(() => {
    let attivo = true;
    caricaDalServer(data).then((esito) => {
      if (!attivo) return;
      setCorse(esito.lista);
      setErrore(esito.errore);
    });
    const stop = ascoltaCoda(() => setCorse(applicaPendenti(data, corseInCache(data))));
    return () => {
      attivo = false;
      stop();
    };
  }, [data, setCorse]);

  return { corse, aggiornamento, errore, ricarica };
}

async function caricaDalServer(data: string): Promise<{ lista: Corsa[]; errore: string | null }> {
  try {
    await sincronizza().catch(() => 0);
    const { data: righe, error } = await supabase
      .from("corse")
      .select(COLONNE)
      .eq("data", data)
      .order("ora_partenza", { ascending: true });
    if (error) throw error;
    const lista = applicaPendenti(data, (righe ?? []) as Corsa[]);
    salvaCorseInCache(data, lista);
    return { lista, errore: null };
  } catch {
    return {
      lista: applicaPendenti(data, corseInCache(data)),
      errore: "Impossibile aggiornare: mostro i dati salvati sul telefono",
    };
  }
}

/** Singola corsa dalla cache (aggiornata dalle azioni in coda). */
export function trovaCorsa(id: string, data?: string): Corsa | undefined {
  if (data) return applicaPendenti(data, corseInCache(data)).find((c) => c.id === id);
  return undefined;
}

export async function scaricaCorsa(id: string): Promise<Corsa | null> {
  const { data, error } = await supabase.from("corse").select(COLONNE).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data as Corsa;
}
