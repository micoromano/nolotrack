"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SECONDI_TRA_TENTATIVI = 15;

export default function Riprova({ destinazione }: { destinazione: string }) {
  const [secondi, setSecondi] = useState(SECONDI_TRA_TENTATIVI);

  // Segnala il guasto (il server verifica e, se confermato, manda la mail)
  useEffect(() => {
    fetch("/api/salute/segnala", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: 0, percorso: destinazione }),
    }).catch(() => {});
  }, [destinazione]);

  // Conto alla rovescia e nuovo tentativo automatico
  useEffect(() => {
    if (secondi <= 0) {
      window.location.assign(destinazione);
      return;
    }
    const t = setTimeout(() => setSecondi(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondi, destinazione]);

  return (
    <div className="flex items-center justify-between gap-4 pt-2">
      <span className="text-xs text-muted-foreground font-mono">Nuovo tentativo tra {secondi}s</span>
      <a href={destinazione} className={cn(buttonVariants({ size: "sm" }))}>
        Riprova ora
      </a>
    </div>
  );
}
