"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash, Warning } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { TESTO_CONFERMA } from "@/lib/cancellazione";

interface Richiesta {
  id: string;
  richiesta_at: string;
  scadenza: string;
}

const data = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

export default function EliminaAccount() {
  const router = useRouter();
  const [stato, setStato] = useState<{ disponibile: boolean; richiesta: Richiesta | null } | null>(null);
  const [conferma, setConferma] = useState("");
  const [motivo, setMotivo] = useState("");
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/account/cancellazione")
      .then(r => r.json())
      .then(setStato)
      .catch(() => setStato({ disponibile: false, richiesta: null }));
  }, []);

  async function richiedi() {
    setInvio(true);
    setErrore(null);
    const res = await fetch("/api/account/cancellazione", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conferma, motivo }),
    });
    const json = await res.json().catch(() => ({}));
    setInvio(false);
    if (!res.ok) return setErrore(json.error ?? "Errore");
    // Richiesta registrata: si esce dall'account
    await createClient().auth.signOut();
    router.push("/eliminazione-account?richiesta=1");
    router.refresh();
  }

  async function annulla() {
    setInvio(true);
    const res = await fetch("/api/account/cancellazione", { method: "DELETE" });
    setInvio(false);
    if (res.ok) setStato(s => (s ? { ...s, richiesta: null } : s));
  }

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4 border border-error/30">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-rose-400/15 text-rose-400">
          <Trash size={18} weight="fill" />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">Elimina account</p>
          <p className="text-xs text-on-surface-variant">L&apos;operazione non si può annullare dopo l&apos;esecuzione</p>
        </div>
      </div>

      <div className="text-xs text-on-surface-variant space-y-2 leading-relaxed">
        <p>
          La cancellazione viene eseguita entro 30 giorni. Vengono eliminati il tuo accesso, le corse, i turni,
          le spese, i rifornimenti, gli allegati (foto e documenti) e i collegamenti a WhatsApp e Telegram.
        </p>
        <p>
          I fogli di servizio elettronici NCC già compilati vanno conservati per legge: restano, ma con targa,
          nome del conducente e del cliente già sostituiti da pseudonimi, e il tuo profilo viene anonimizzato.
        </p>
      </div>

      {stato === null && <p className="text-xs text-on-surface-variant">Caricamento…</p>}

      {stato && !stato.disponibile && (
        <p className="text-xs text-amber-400 flex items-center gap-1.5">
          <Warning size={14} weight="fill" /> Funzione non ancora attiva: scrivici via email per cancellare l&apos;account.
        </p>
      )}

      {stato?.disponibile && stato.richiesta && (
        <div className="space-y-3">
          <p className="text-sm text-foreground">
            Hai chiesto la cancellazione il {data(stato.richiesta.richiesta_at)}. Verrà eseguita entro il{" "}
            {data(stato.richiesta.scadenza)}.
          </p>
          <Button variant="outline" size="sm" onClick={annulla} disabled={invio}>
            Annulla la richiesta
          </Button>
        </div>
      )}

      {stato?.disponibile && !stato.richiesta && (
        <div className="space-y-3">
          <textarea
            value={motivo}
            onChange={e => setMotivo(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Motivo (facoltativo)"
            className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none"
          />
          <label className="block text-xs text-on-surface-variant">
            Per confermare scrivi <span className="font-mono font-bold text-foreground">{TESTO_CONFERMA}</span>
            <input
              value={conferma}
              onChange={e => setConferma(e.target.value)}
              autoComplete="off"
              className="mt-1 w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm font-mono focus:ring-2 focus:ring-primary/30 focus:border-primary outline-none"
            />
          </label>
          {errore && <p className="text-xs text-rose-400">{errore}</p>}
          <Button
            variant="destructive"
            onClick={richiedi}
            disabled={invio || conferma.trim().toUpperCase() !== TESTO_CONFERMA}
          >
            Chiedi la cancellazione dell&apos;account
          </Button>
        </div>
      )}
    </div>
  );
}
