"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarBlank, Car, Path, UserCircle, CheckCircle, Warning } from "@phosphor-icons/react";
import PlaceAutocomplete from "@/components/place-autocomplete";
import { cn } from "@/lib/utils";
import { datetimeLocalRoma, isoDaDatetimeLocalRoma, partenzaTipoLabel, tipoServizioLabel } from "@/lib/fdse";
import type { PartenzaTipoFdse, TipoServizioFdse } from "@/types";
import { Field, SectionTitle, inputClass } from "@/components/fdse/ui";
import { fetchFdse } from "@/lib/fdse-guasti";

export interface ValoriFoglio {
  corsa_id: string | null;
  targa: string;
  conducente_nome: string;
  partenza_prevista_luogo: string;
  partenza_prevista_at: string; // ISO
  destinazione: string;
  tipo_servizio: TipoServizioFdse;
  partenza_tipo: PartenzaTipoFdse;
  committente: string;
  utente_nominativo: string;
  n_pax: number;
  note: string;
}

export default function FoglioForm({
  iniziali,
  targhe,
  indirizzoRimessa,
  foglioId,
}: {
  iniziali: ValoriFoglio;
  targhe: string[];
  indirizzoRimessa: string | null;
  /** Se presente, il form modifica un foglio in bozza invece di crearne uno. */
  foglioId?: string;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    ...iniziali,
    partenza_prevista_at: datetimeLocalRoma(iniziali.partenza_prevista_at),
  });
  const [errore, setErrore] = useState("");
  const [salvataggio, setSalvataggio] = useState(false);

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV(prev => ({ ...prev, [k]: val }));

  function cambiaPartenza(tipo: PartenzaTipoFdse) {
    setV(prev => ({
      ...prev,
      partenza_tipo: tipo,
      partenza_prevista_luogo: tipo === "rimessa" && indirizzoRimessa && !prev.partenza_prevista_luogo ? indirizzoRimessa : prev.partenza_prevista_luogo,
    }));
  }

  async function salva(e: React.FormEvent) {
    e.preventDefault();
    setErrore("");
    setSalvataggio(true);
    const payload = {
      ...v,
      partenza_prevista_at: isoDaDatetimeLocalRoma(v.partenza_prevista_at),
      committente: v.committente || null,
      utente_nominativo: v.utente_nominativo || null,
      note: v.note || null,
    };
    let res: Response;
    try {
      res = await fetchFdse(foglioId ? `/api/fdse/${foglioId}` : "/api/fdse", {
        method: foglioId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore");
      setSalvataggio(false);
      return;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const dettagli = body.dettagli ? " — " + Object.entries(body.dettagli).map(([k, m]) => `${k}: ${(m as string[]).join(", ")}`).join("; ") : "";
      setErrore((body.error ?? "Errore") + dettagli);
      setSalvataggio(false);
      return;
    }
    const id = foglioId ?? body.foglio.id;
    router.push(`/dashboard/fdse/${id}`);
    router.refresh();
  }

  return (
    <form onSubmit={salva} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 flex flex-col gap-6">
        <section className="glass-card p-6 rounded-2xl">
          <SectionTitle icon={Car}>Veicolo &amp; conducente</SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Targa">
              <input
                list="fdse-targhe"
                value={v.targa}
                onChange={e => set("targa", e.target.value.toUpperCase())}
                required
                placeholder="AB123CD"
                className={cn(inputClass, "font-mono uppercase")}
              />
              <datalist id="fdse-targhe">
                {targhe.map(t => <option key={t} value={t} />)}
              </datalist>
            </Field>
            <Field label="Conducente">
              <input value={v.conducente_nome} onChange={e => set("conducente_nome", e.target.value)} required className={inputClass} />
            </Field>
          </div>
        </section>

        <section className="glass-card p-6 rounded-2xl">
          <SectionTitle icon={Path}>Servizio previsto</SectionTitle>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Tipo di servizio" hint="A tempo: il foglio copre tutti gli spostamenti per lo stesso cliente.">
                <select value={v.tipo_servizio} onChange={e => set("tipo_servizio", e.target.value as TipoServizioFdse)} className={inputClass}>
                  {(Object.keys(tipoServizioLabel) as TipoServizioFdse[]).map(k => (
                    <option key={k} value={k}>{tipoServizioLabel[k]}</option>
                  ))}
                </select>
              </Field>
              <Field label="Partenza">
                <select value={v.partenza_tipo} onChange={e => cambiaPartenza(e.target.value as PartenzaTipoFdse)} className={inputClass}>
                  {(Object.keys(partenzaTipoLabel) as PartenzaTipoFdse[]).map(k => (
                    <option key={k} value={k}>{partenzaTipoLabel[k]}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Luogo di partenza">
              <PlaceAutocomplete
                value={v.partenza_prevista_luogo}
                onChange={val => set("partenza_prevista_luogo", val)}
                required
                placeholder="Indirizzo di partenza"
                className={inputClass}
              />
            </Field>
            <Field label="Destinazione">
              <PlaceAutocomplete
                value={v.destinazione}
                onChange={val => set("destinazione", val)}
                required
                placeholder="Indirizzo di destinazione"
                className={inputClass}
              />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Data e ora partenza prevista" hint="Ora italiana">
                <input
                  type="datetime-local"
                  value={v.partenza_prevista_at}
                  onChange={e => set("partenza_prevista_at", e.target.value)}
                  required
                  className={cn(inputClass, "font-mono")}
                />
              </Field>
              <Field label="Passeggeri">
                <input type="number" min={1} max={60} value={v.n_pax} onChange={e => set("n_pax", parseInt(e.target.value) || 1)} className={cn(inputClass, "font-mono")} />
              </Field>
            </div>
          </div>
        </section>
      </div>

      <div className="lg:col-span-5 flex flex-col gap-6">
        <section className="glass-card p-6 rounded-2xl">
          <SectionTitle icon={UserCircle}>Utente &amp; committente</SectionTitle>
          <div className="space-y-4">
            <Field label="Utente del servizio" hint="Chi viaggia, non chi prenota per conto di altri. A fine servizio viene pseudonimizzato.">
              <input value={v.utente_nominativo} onChange={e => set("utente_nominativo", e.target.value)} placeholder="Nome e cognome" className={inputClass} />
            </Field>
            <Field label="Committente" hint="Agenzia o azienda che ha prenotato, se diversa dall'utente.">
              <input value={v.committente} onChange={e => set("committente", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Note">
              <textarea value={v.note} onChange={e => set("note", e.target.value)} rows={3} className={inputClass} />
            </Field>
          </div>
        </section>

        <section className="glass-card p-6 rounded-2xl space-y-4">
          <SectionTitle icon={CalendarBlank}>Riepilogo</SectionTitle>
          <p className="text-xs text-on-surface-variant flex gap-2">
            <Warning size={16} weight="fill" className="text-amber-400 shrink-0" />
            Il foglio va generato prima della partenza e copre un solo servizio. Dopo la partenza non sarà più
            modificabile: orari e luoghi di partenza, inizio servizio, fine servizio e arrivo vengono registrati
            con i comandi dell&apos;app.
          </p>
          {errore && <p className="text-xs text-error bg-error-container/10 border border-error/30 rounded-lg px-3 py-2">{errore}</p>}
          <button
            type="submit"
            disabled={salvataggio}
            className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground font-bold text-sm uppercase tracking-wide py-3 rounded-xl shadow-lg shadow-primary/20 hover:bg-primary/90 disabled:opacity-60 transition-all"
          >
            <CheckCircle size={18} weight="fill" />
            {salvataggio ? "Salvataggio…" : foglioId ? "Salva modifiche" : "Genera foglio"}
          </button>
        </section>
      </div>
    </form>
  );
}
