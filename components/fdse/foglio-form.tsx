"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarBlank, Car, Path, UserCircle, CheckCircle, Warning } from "@phosphor-icons/react";
import PlaceAutocomplete from "@/components/place-autocomplete";
import { cn } from "@/lib/utils";
import { datetimeLocalRoma, isoDaDatetimeLocalRoma } from "@/lib/fdse";
import { Field, SectionTitle, inputClass } from "@/components/fdse/ui";

export interface ValoriFoglio {
  corsa_id: string | null;
  targa: string;
  conducente_nome: string;
  partenza_prevista_luogo: string;
  partenza_prevista_at: string; // ISO
  destinazione: string;
  partenza_da_rimessa: boolean;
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

  function toggleRimessa(checked: boolean) {
    setV(prev => ({
      ...prev,
      partenza_da_rimessa: checked,
      partenza_prevista_luogo: checked && indirizzoRimessa && !prev.partenza_prevista_luogo ? indirizzoRimessa : prev.partenza_prevista_luogo,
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
    const res = await fetch(foglioId ? `/api/fdse/${foglioId}` : "/api/fdse", {
      method: foglioId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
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
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={v.partenza_da_rimessa} onChange={e => toggleRimessa(e.target.checked)} className="accent-primary w-4 h-4" />
              Partenza dalla rimessa
            </label>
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
            <Field label="Utente del servizio" hint="Chi viaggia, non chi prenota per conto di altri. Alla chiusura viene pseudonimizzato.">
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
            Il foglio va generato prima della partenza. Dopo l&apos;avvio del servizio non sarà più modificabile:
            orari, posizione e km vengono registrati al momento dell&apos;avvio e della chiusura.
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
