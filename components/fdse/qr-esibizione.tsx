"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { QrCode, ShareNetwork, X, Copy } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { fetchFdse } from "@/lib/fdse-guasti";

/**
 * Genera il QR code da mostrare agli organi di controllo: apre in sola
 * lettura i fogli dall'ultima partenza dalla rimessa. Il link scade dopo
 * pochi minuti e ogni consultazione viene registrata.
 */
export default function QrEsibizione() {
  const [aperto, setAperto] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [scade, setScade] = useState<number | null>(null);
  const [adesso, setAdesso] = useState(() => Date.now());
  const [errore, setErrore] = useState("");
  const [caricamento, setCaricamento] = useState(false);

  useEffect(() => {
    if (!aperto) return;
    const t = setInterval(() => setAdesso(Date.now()), 1000);
    return () => clearInterval(t);
  }, [aperto]);

  async function genera() {
    setErrore("");
    setCaricamento(true);
    try {
      const res = await fetchFdse("/api/fdse/esibizione", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Errore");
      setUrl(body.url);
      setScade(new Date(body.scade_at).getTime());
      setQr(await QRCode.toDataURL(body.url, { errorCorrectionLevel: "M", margin: 2, width: 320 }));
      setAperto(true);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Errore");
    } finally {
      setCaricamento(false);
    }
  }

  async function condividi() {
    if (!url) return;
    if (navigator.share) {
      await navigator.share({ title: "Fogli di servizio NCC", url }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(url);
    }
  }

  const residui = scade ? Math.max(0, Math.round((scade - adesso) / 1000)) : 0;
  const scaduto = aperto && residui === 0;

  return (
    <>
      <button
        type="button"
        onClick={genera}
        disabled={caricamento}
        className={cn(buttonVariants({ size: "sm", variant: "outline" }), "gap-1.5 text-xs font-bold uppercase tracking-wide")}
      >
        <QrCode size={14} weight="bold" />
        {caricamento ? "Genero…" : "QR controllo"}
      </button>
      {errore && <p className="text-xs text-error mt-1">{errore}</p>}

      {aperto && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setAperto(false)}>
          <div className="glass-card rounded-2xl p-6 w-full max-w-sm text-center space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-primary">Controllo su strada</h2>
              <button type="button" onClick={() => setAperto(false)} className="text-on-surface-variant p-1" aria-label="Chiudi">
                <X size={18} weight="bold" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Fai inquadrare il codice all&apos;agente: vedrà in sola lettura i fogli dall&apos;ultima partenza dalla rimessa e potrà scaricarne una copia digitale.
            </p>
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="QR code esibizione fogli di servizio" className={cn("mx-auto rounded-lg bg-white", scaduto && "opacity-20")} width={280} height={280} />
            )}
            <p className={cn("font-mono text-sm", scaduto ? "text-error" : "text-foreground")}>
              {scaduto ? "Codice scaduto" : `Valido ancora ${Math.floor(residui / 60)}:${String(residui % 60).padStart(2, "0")}`}
            </p>
            <div className="flex gap-2 justify-center">
              {scaduto ? (
                <button type="button" onClick={genera} className={cn(buttonVariants({ size: "sm" }), "text-xs")}>Rigenera</button>
              ) : (
                <>
                  <button type="button" onClick={condividi} className={cn(buttonVariants({ size: "sm" }), "gap-1.5 text-xs")}>
                    <ShareNetwork size={14} weight="bold" /> Condividi link
                  </button>
                  <button type="button" onClick={() => url && navigator.clipboard.writeText(url)} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "gap-1.5 text-xs")}>
                    <Copy size={14} weight="bold" /> Copia link
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
