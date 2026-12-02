"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, FlagCheckered, Prohibit, PencilSimple, MapPin } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { azioniDisponibili } from "@/lib/fdse";
import { inputClass } from "@/components/fdse/ui";
import type { StatoFdse } from "@/types";

type Modalita = null | "avvia" | "chiudi" | "annulla";

function leggiPosizione(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Geolocalizzazione non disponibile su questo dispositivo"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, err => {
      const msg =
        err.code === err.PERMISSION_DENIED ? "Permesso di posizione negato: abilitalo nelle impostazioni del browser"
        : err.code === err.TIMEOUT ? "Posizione non rilevata in tempo, riprova all'aperto"
        : "Posizione non disponibile";
      reject(new Error(msg));
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

export default function AzioniFoglio({
  foglioId,
  stato,
  kmPartenza,
}: {
  foglioId: string;
  stato: StatoFdse;
  kmPartenza: number | null;
}) {
  const router = useRouter();
  const [modalita, setModalita] = useState<Modalita>(null);
  const [km, setKm] = useState(kmPartenza != null ? String(kmPartenza) : "");
  const [motivo, setMotivo] = useState("");
  const [fase, setFase] = useState<"" | "posizione" | "invio">("");
  const [errore, setErrore] = useState("");

  const azioni = azioniDisponibili(stato);
  if (!azioni.length) return null;

  async function conferma() {
    setErrore("");
    try {
      let body: Record<string, unknown>;
      if (modalita === "annulla") {
        body = { azione: "annulla", motivo };
      } else {
        const kmNum = Number(km.replace(",", "."));
        if (!km || Number.isNaN(kmNum) || kmNum < 0) throw new Error("Inserisci i km del contachilometri");
        setFase("posizione");
        const pos = await leggiPosizione();
        body = {
          azione: modalita,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuratezza: pos.coords.accuracy ?? null,
          km: kmNum,
        };
      }
      setFase("invio");
      const res = await fetch(`/api/fdse/${foglioId}/azione`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error ?? "Errore");
      setModalita(null);
      router.refresh();
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore");
    } finally {
      setFase("");
    }
  }

  const titolo =
    modalita === "avvia" ? "Inizio servizio"
    : modalita === "chiudi" ? "Fine servizio"
    : "Annulla foglio";

  return (
    <section className="glass-card rounded-2xl p-5 space-y-4">
      {!modalita && (
        <div className="flex flex-wrap gap-2">
          {azioni.includes("avvia") && (
            <button type="button" onClick={() => setModalita("avvia")} className="flex-1 min-w-[140px] flex items-center justify-center gap-2 bg-primary text-primary-foreground font-bold text-sm uppercase tracking-wide py-3 rounded-xl shadow-lg shadow-primary/20">
              <Play size={18} weight="fill" /> Inizio servizio
            </button>
          )}
          {azioni.includes("chiudi") && (
            <button type="button" onClick={() => setModalita("chiudi")} className="flex-1 min-w-[140px] flex items-center justify-center gap-2 bg-emerald-500 text-white font-bold text-sm uppercase tracking-wide py-3 rounded-xl shadow-lg shadow-emerald-500/20">
              <FlagCheckered size={18} weight="fill" /> Fine servizio
            </button>
          )}
          {azioni.includes("modifica") && (
            <Link href={`/dashboard/fdse/${foglioId}/modifica`} className={cn(buttonVariants({ variant: "outline" }), "gap-1.5 text-xs h-auto py-3 px-4")}>
              <PencilSimple size={14} weight="bold" /> Modifica
            </Link>
          )}
          {azioni.includes("annulla") && (
            <button type="button" onClick={() => setModalita("annulla")} className={cn(buttonVariants({ variant: "destructive" }), "gap-1.5 text-xs h-auto py-3 px-4")}>
              <Prohibit size={14} weight="bold" /> Annulla
            </button>
          )}
        </div>
      )}

      {modalita && (
        <div className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">{titolo}</h2>

          {modalita !== "annulla" ? (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Km contachilometri {modalita === "avvia" ? "alla partenza" : "all'arrivo"}
                </label>
                <input
                  inputMode="decimal"
                  value={km}
                  onChange={e => setKm(e.target.value)}
                  placeholder="es. 125430"
                  className={cn(inputClass, "font-mono text-lg")}
                  autoFocus
                />
              </div>
              <p className="text-xs text-on-surface-variant flex gap-2">
                <MapPin size={16} weight="fill" className="text-primary shrink-0" />
                Alla conferma vengono registrati orario del server e posizione GPS di questo momento.
                {modalita === "avvia" ? " Dopo l'avvio il foglio non è più modificabile." : " I dati dell'utente verranno pseudonimizzati."}
              </p>
            </>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Motivo (facoltativo)</label>
              <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="es. disdetta del cliente" className={inputClass} />
              <p className="text-xs text-on-surface-variant">Il foglio resta registrato come annullato, non viene cancellato.</p>
            </div>
          )}

          {errore && <p className="text-xs text-error bg-error-container/10 border border-error/30 rounded-lg px-3 py-2">{errore}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={conferma}
              disabled={fase !== ""}
              className="flex-1 bg-primary text-primary-foreground font-bold text-sm uppercase tracking-wide py-3 rounded-xl disabled:opacity-60"
            >
              {fase === "posizione" ? "Rilevo posizione…" : fase === "invio" ? "Registro…" : "Conferma"}
            </button>
            <button type="button" onClick={() => { setModalita(null); setErrore(""); }} disabled={fase !== ""} className={cn(buttonVariants({ variant: "outline" }), "h-auto px-4")}>
              Indietro
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
