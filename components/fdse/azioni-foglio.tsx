"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, UserCirclePlus, FlagCheckered, House, Prohibit, PencilSimple, MapPin, Warning } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { azioniDisponibili } from "@/lib/fdse";
import { ceGuasto, fetchFdse, sottoscriviGuasto } from "@/lib/fdse-guasti";
import { inputClass } from "@/components/fdse/ui";
import type { StatoFdse, TipoServizioFdse } from "@/types";

type Modalita = null | "partenza" | "inizio" | "fine" | "arrivo" | "annulla";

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

const TITOLI: Record<Exclude<Modalita, null>, string> = {
  partenza: "Partenza",
  inizio: "Inizio servizio",
  fine: "Fine servizio",
  arrivo: "Arrivo in rimessa",
  annulla: "Annulla foglio",
};

const NOTE: Record<"partenza" | "inizio" | "fine" | "arrivo", string> = {
  partenza: "Dopo la partenza il foglio non è più modificabile.",
  inizio: "Registra il prelievo dell'utente.",
  fine: "Targa, conducente e utente vengono pseudonimizzati subito dopo.",
  arrivo: "Il foglio viene registrato e sigillato.",
};

export default function AzioniFoglio({
  foglioId,
  stato,
  tipoServizio,
  kmUltimi,
}: {
  foglioId: string;
  stato: StatoFdse;
  tipoServizio: TipoServizioFdse;
  /** Ultimi km registrati sul foglio, per precompilare il campo. */
  kmUltimi: number | null;
}) {
  const router = useRouter();
  const [modalita, setModalita] = useState<Modalita>(null);
  const [km, setKm] = useState(kmUltimi != null ? String(kmUltimi) : "");
  const [rientro, setRientro] = useState(true);
  const [motivo, setMotivo] = useState("");
  const [fase, setFase] = useState<"" | "posizione" | "invio">("");
  const [errore, setErrore] = useState("");
  const guasto = useSyncExternalStore(sottoscriviGuasto, ceGuasto, () => false);

  const azioni = azioniDisponibili(stato);
  if (!azioni.length) return null;

  const chiedeKm = modalita === "partenza" || modalita === "arrivo" || modalita === "fine";
  const kmObbligatori = modalita === "partenza" || modalita === "arrivo";

  async function conferma() {
    setErrore("");
    try {
      let body: Record<string, unknown>;
      if (modalita === "annulla") {
        body = { azione: "annulla", motivo };
      } else {
        let kmNum: number | null = null;
        if (chiedeKm && km.trim()) {
          kmNum = Number(km.replace(",", "."));
          if (Number.isNaN(kmNum) || kmNum < 0) throw new Error("Km non validi");
        }
        if (kmObbligatori && kmNum == null) throw new Error("Inserisci i km del contachilometri");
        setFase("posizione");
        const pos = await leggiPosizione();
        body = {
          azione: modalita,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuratezza: pos.coords.accuracy ?? null,
          ...(chiedeKm ? { km: kmNum } : {}),
          ...(modalita === "fine" ? { rientro } : {}),
        };
      }
      setFase("invio");
      const res = await fetchFdse(`/api/fdse/${foglioId}/azione`, {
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

  const bottone = "flex-1 min-w-[140px] flex items-center justify-center gap-2 font-bold text-sm uppercase tracking-wide py-3 rounded-xl shadow-lg";

  return (
    <section className="glass-card rounded-2xl p-5 space-y-4">
      {guasto && (
        <p className="text-xs text-amber-300 bg-amber-400/10 border border-amber-400/30 rounded-lg px-3 py-2 flex gap-2">
          <Warning size={16} weight="fill" className="shrink-0" />
          Malfunzionamento in corso, documentato dall&apos;app: compila il foglio cartaceo fino al ripristino.
        </p>
      )}

      {!modalita && (
        <div className="flex flex-wrap gap-2">
          {azioni.includes("partenza") && (
            <button type="button" onClick={() => setModalita("partenza")} className={cn(bottone, "bg-primary text-primary-foreground shadow-primary/20")}>
              <Play size={18} weight="fill" /> Partenza
            </button>
          )}
          {azioni.includes("inizio") && (
            <button type="button" onClick={() => setModalita("inizio")} className={cn(bottone, "bg-amber-500 text-white shadow-amber-500/20")}>
              <UserCirclePlus size={18} weight="fill" /> Inizio servizio
            </button>
          )}
          {azioni.includes("fine") && (
            <button type="button" onClick={() => setModalita("fine")} className={cn(bottone, "bg-emerald-500 text-white shadow-emerald-500/20")}>
              <FlagCheckered size={18} weight="fill" /> Fine servizio
            </button>
          )}
          {azioni.includes("arrivo") && (
            <button type="button" onClick={() => setModalita("arrivo")} className={cn(bottone, "bg-violet-500 text-white shadow-violet-500/20")}>
              <House size={18} weight="fill" /> Arrivo in rimessa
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
          {stato === "rientro" && (
            <p className="w-full text-[11px] text-on-surface-variant">
              Se non rientri, genera e fai partire il foglio del servizio successivo: questo verrà registrato senza arrivo.
            </p>
          )}
        </div>
      )}

      {modalita && (
        <div className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
            {modalita === "fine" && tipoServizio === "tempo" ? "Fine servizio (ultimo spostamento)" : TITOLI[modalita]}
          </h2>

          {modalita !== "annulla" ? (
            <>
              {chiedeKm && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                    Km contachilometri{!kmObbligatori && " (facoltativo)"}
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
              )}
              {modalita === "fine" && (
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input type="radio" name="rientro" checked={rientro} onChange={() => setRientro(true)} className="accent-primary" />
                    Dopo rientro in rimessa (registrerò l&apos;arrivo su questo foglio)
                  </label>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input type="radio" name="rientro" checked={!rientro} onChange={() => setRientro(false)} className="accent-primary" />
                    Proseguo con un altro servizio (chiudi ora il foglio)
                  </label>
                </div>
              )}
              <p className="text-xs text-on-surface-variant flex gap-2">
                <MapPin size={16} weight="fill" className="text-primary shrink-0" />
                Alla conferma vengono registrati orario del server e posizione GPS di questo momento. {NOTE[modalita]}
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
              {fase === "posizione" ? "Rilevo la posizione…" : fase === "invio" ? "Registro…" : "Conferma"}
            </button>
            <button
              type="button"
              onClick={() => { setModalita(null); setErrore(""); }}
              disabled={fase !== ""}
              className={cn(buttonVariants({ variant: "outline" }), "h-auto py-3 px-4 text-xs")}
            >
              Indietro
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
