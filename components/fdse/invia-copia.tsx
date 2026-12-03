"use client";

import { useState } from "react";
import { PaperPlaneTilt } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { fetchFdse } from "@/lib/fdse-guasti";

/**
 * Invia all'agente una copia digitale dei fogli da esibire (art. 6 c.1
 * lett. a). Usa la condivisione nativa del telefono (Bluetooth, email,
 * messaggi…) se supporta i file, altrimenti scarica il file JSON.
 */
export default function InviaCopia() {
  const [stato, setStato] = useState<"" | "carico" | "fatto">("");
  const [errore, setErrore] = useState("");

  async function invia() {
    setErrore("");
    setStato("carico");
    try {
      const res = await fetchFdse("/api/fdse/esibizione/copia");
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Errore");
      const blob = await res.blob();
      const nome = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "fogli-servizio.json";
      const file = new File([blob], nome, { type: "application/json" });

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Fogli di servizio NCC" }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = nome;
        a.click();
        URL.revokeObjectURL(url);
      }
      setStato("fatto");
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore");
      setStato("");
    }
  }

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={invia}
        disabled={stato === "carico"}
        className={cn(buttonVariants({ size: "sm" }), "gap-1.5 text-xs font-bold uppercase tracking-wide")}
      >
        <PaperPlaneTilt size={14} weight="bold" />
        {stato === "carico" ? "Preparo…" : stato === "fatto" ? "Inviata" : "Invia copia"}
      </button>
      {errore && <p className="text-[11px] text-error mt-1 max-w-[220px] text-right">{errore}</p>}
    </div>
  );
}
