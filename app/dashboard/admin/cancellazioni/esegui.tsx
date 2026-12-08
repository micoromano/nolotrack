"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function EseguiCancellazione({ id }: { id: string }) {
  const router = useRouter();
  const [attivo, setAttivo] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function esegui() {
    if (!window.confirm("Eseguire la cancellazione? I dati eliminati non si possono recuperare.")) return;
    setAttivo(true);
    setMsg(null);
    const res = await fetch(`/api/admin/cancellazioni/${id}`, { method: "POST" });
    const json = await res.json().catch(() => ({}));
    setAttivo(false);
    if (!res.ok) return setMsg(json.error ?? "Errore");
    router.refresh();
  }

  return (
    <div className="flex flex-col items-start sm:items-end gap-1">
      <Button variant="destructive" size="sm" onClick={esegui} disabled={attivo}>
        {attivo ? "Esecuzione…" : "Esegui cancellazione"}
      </Button>
      {msg && <p className="text-xs text-rose-400 max-w-xs">{msg}</p>}
    </div>
  );
}
