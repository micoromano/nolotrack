"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, FilePdf, Paperclip, Trash, Warning, UploadSimple } from "@phosphor-icons/react";
import { ACCEPT_ALLEGATI, eImmagine, formatDimensione, validaFile } from "@/lib/allegati";
import { isNativo } from "@/lib/native/platform";
import { scattaFoto } from "@/lib/native/camera";
import { cn } from "@/lib/utils";
import type { Allegato, EntitaAllegato } from "@/types";

interface Stato {
  configurato: boolean;
  disponibile: boolean;
  allegati: Allegato[];
}

/**
 * Upload e anteprima allegati (foto, scontrini, PDF) su Cloudflare R2.
 * Flusso: POST /api/allegati/upload → PUT sull'URL firmato → POST /api/allegati.
 * Nel guscio Capacitor usa la fotocamera nativa (scattaFoto); nel browser un
 * normale input file (sul telefono propone fotocamera, galleria o file).
 * Se R2 o la tabella non sono ancora pronti lo segnala e basta.
 */
export default function Allegati({
  entita,
  entitaId,
  titolo = "Allegati",
  className,
}: {
  entita: EntitaAllegato;
  entitaId: string;
  titolo?: string;
  className?: string;
}) {
  const [stato, setStato] = useState<Stato | null>(null);
  const [caricando, setCaricando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [nativo, setNativo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const ricarica = useCallback(async () => {
    try {
      const res = await fetch(`/api/allegati?entita=${entita}&entitaId=${entitaId}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      setStato((await res.json()) as Stato);
    } catch {
      setStato({ configurato: false, disponibile: false, allegati: [] });
    }
  }, [entita, entitaId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- caricamento iniziale dei dati
    ricarica();
    setNativo(isNativo());
  }, [ricarica]);

  async function carica(file: Blob, nomeFile: string) {
    setErrore(null);
    const contentType = file.type.toLowerCase();
    const valido = validaFile(contentType, file.size);
    if (!valido.ok) return setErrore(valido.errore);

    setCaricando(true);
    try {
      const rich = await fetch("/api/allegati/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entita, entitaId, nomeFile, contentType, dimensione: file.size }),
      });
      const r = await rich.json();
      if (!rich.ok) throw new Error(r.error ?? "Upload non disponibile");

      const put = await fetch(r.uploadUrl, { method: "PUT", headers: r.headers, body: file });
      if (!put.ok) throw new Error(`Caricamento non riuscito (${put.status})`);

      const conf = await fetch("/api/allegati", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chiave: r.chiave, entita, entitaId, nomeFile, contentType }),
      });
      const c = await conf.json();
      if (!conf.ok) throw new Error(c.error ?? "Registrazione non riuscita");
      await ricarica();
    } catch (e) {
      setErrore(e instanceof TypeError ? "Rete assente o archivio non raggiungibile" : (e as Error).message);
    } finally {
      setCaricando(false);
    }
  }

  async function daInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await carica(file, file.name);
  }

  async function daFotocamera() {
    const foto = await scattaFoto("chiedi");
    if (!foto) return;
    const blob = await (await fetch(foto.dataUrl)).blob();
    const ext = foto.formato === "png" ? "png" : "jpg";
    await carica(blob, `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`);
  }

  async function elimina(a: Allegato) {
    if (!confirm(`Eliminare "${a.nome_file}"?`)) return;
    setErrore(null);
    const res = await fetch(`/api/allegati/${a.id}`, { method: "DELETE" });
    if (!res.ok) setErrore((await res.json().catch(() => ({}))).error ?? "Eliminazione non riuscita");
    await ricarica();
  }

  const pronto = stato?.configurato && stato.disponibile;

  return (
    <section className={cn("glass-card rounded-2xl p-5 space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Paperclip size={15} weight="bold" className="text-on-surface-variant" />
          {titolo}
          {stato && stato.allegati.length > 0 && (
            <span className="text-xs font-mono text-on-surface-variant">({stato.allegati.length})</span>
          )}
        </h2>
        {pronto && (
          <div className="flex items-center gap-2">
            {nativo && (
              <button
                type="button"
                onClick={daFotocamera}
                disabled={caricando}
                className="flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-lg disabled:opacity-50"
              >
                <Camera size={14} weight="bold" /> Foto
              </button>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={caricando}
              className="flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-lg disabled:opacity-50"
            >
              <UploadSimple size={14} weight="bold" /> {caricando ? "Caricamento…" : "Aggiungi"}
            </button>
            <input ref={inputRef} type="file" accept={ACCEPT_ALLEGATI} className="hidden" onChange={daInput} />
          </div>
        )}
      </div>

      {stato === null && <p className="text-xs text-on-surface-variant">Caricamento…</p>}

      {stato && !stato.configurato && (
        <p className="flex items-center gap-2 text-xs text-amber-400">
          <Warning size={14} weight="fill" /> Allegati non disponibili: archivio Cloudflare R2 non ancora configurato.
        </p>
      )}
      {stato && stato.configurato && !stato.disponibile && (
        <p className="flex items-center gap-2 text-xs text-amber-400">
          <Warning size={14} weight="fill" /> Allegati non disponibili: migrazione del database da eseguire.
        </p>
      )}

      {stato && stato.allegati.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stato.allegati.map(a => (
            <li key={a.id} className="group relative rounded-xl border border-border-subtle overflow-hidden bg-surface-container-low/50">
              <a href={a.url ?? undefined} target="_blank" rel="noopener noreferrer" className="block aspect-square">
                {eImmagine(a.content_type) && a.url && a.content_type !== "image/heic" && a.content_type !== "image/heif" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmato esterno a scadenza breve
                  <img src={a.url} alt={a.nome_file} className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <span className="w-full h-full flex flex-col items-center justify-center gap-1 text-on-surface-variant">
                    <FilePdf size={28} weight="light" />
                    <span className="text-[10px] uppercase">{a.content_type.split("/")[1]}</span>
                  </span>
                )}
              </a>
              <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                <span className="min-w-0">
                  <span className="block text-[11px] text-foreground truncate">{a.nome_file}</span>
                  <span className="block text-[10px] text-on-surface-variant font-mono">{formatDimensione(a.dimensione)}</span>
                </span>
                <button
                  type="button"
                  onClick={() => elimina(a)}
                  aria-label={`Elimina ${a.nome_file}`}
                  className="text-on-surface-variant hover:text-rose-400 p-1 shrink-0"
                >
                  <Trash size={13} weight="bold" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pronto && stato.allegati.length === 0 && (
        <p className="text-xs text-on-surface-variant">Nessun allegato. Foto o PDF, max 10 MB.</p>
      )}
      {errore && <p className="text-xs text-rose-400">{errore}</p>}
    </section>
  );
}
