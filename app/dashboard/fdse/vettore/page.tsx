"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { vettoreSchema } from "@/lib/fdse";
import { Field, SectionTitle, inputClass } from "@/components/fdse/ui";
import PlaceAutocomplete from "@/components/place-autocomplete";
import { ArrowLeft, Buildings, CheckCircle } from "@phosphor-icons/react";

const vuoto = {
  ragione_sociale: "",
  partita_iva: "",
  n_autorizzazione: "",
  comune_autorizzazione: "",
  n_iscrizione_rent: "",
  indirizzo_rimessa: "",
};

export default function VettorePage() {
  const router = useRouter();
  const supabase = createClient();
  const [v, setV] = useState(vuoto);
  const [id, setId] = useState<string | null>(null);
  const [caricamento, setCaricamento] = useState(true);
  const [salvataggio, setSalvataggio] = useState(false);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data } = await supabase.from("fdse_vettori").select("*").eq("owner_id", user!.id).maybeSingle();
      if (data) {
        setId(data.id);
        setV({
          ragione_sociale: data.ragione_sociale ?? "",
          partita_iva: data.partita_iva ?? "",
          n_autorizzazione: data.n_autorizzazione ?? "",
          comune_autorizzazione: data.comune_autorizzazione ?? "",
          n_iscrizione_rent: data.n_iscrizione_rent ?? "",
          indirizzo_rimessa: data.indirizzo_rimessa ?? "",
        });
      }
      setCaricamento(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k: keyof typeof vuoto, val: string) => setV(prev => ({ ...prev, [k]: val }));

  async function salva(e: React.FormEvent) {
    e.preventDefault();
    setErrore("");
    const parsed = vettoreSchema.safeParse(v);
    if (!parsed.success) {
      setErrore("Compila i campi obbligatori");
      return;
    }
    setSalvataggio(true);
    const { data: { user } } = await supabase.auth.getUser();
    const payload = { ...parsed.data, updated_at: new Date().toISOString() };
    const { error } = id
      ? await supabase.from("fdse_vettori").update(payload).eq("id", id)
      : await supabase.from("fdse_vettori").insert({ ...payload, owner_id: user!.id });
    if (error) {
      setErrore("Errore: " + error.message);
      setSalvataggio(false);
      return;
    }
    router.push("/dashboard/fdse");
    router.refresh();
  }

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center gap-3 px-4 md:px-10">
        <Link href="/dashboard/fdse" className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground transition-colors">
          <ArrowLeft size={16} weight="bold" />
        </Link>
        <span className="text-on-surface-variant text-xs">/</span>
        <h1 className="font-heading text-lg font-bold text-primary">Dati vettore NCC</h1>
      </header>

      <div className="px-4 md:px-10 py-8 max-w-3xl">
        {caricamento ? (
          <p className="text-sm text-on-surface-variant">Caricamento…</p>
        ) : (
          <form onSubmit={salva} className="glass-card p-6 rounded-2xl space-y-4">
            <SectionTitle icon={Buildings}>Titolare dell&apos;autorizzazione</SectionTitle>
            <p className="text-xs text-on-surface-variant">
              Questi dati vengono copiati su ogni nuovo foglio di servizio. Le modifiche non toccano i fogli già generati.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Ragione sociale *">
                <input value={v.ragione_sociale} onChange={e => set("ragione_sociale", e.target.value)} required className={inputClass} />
              </Field>
              <Field label="Partita IVA">
                <input value={v.partita_iva} onChange={e => set("partita_iva", e.target.value)} className={`${inputClass} font-mono`} />
              </Field>
              <Field label="N. autorizzazione NCC *">
                <input value={v.n_autorizzazione} onChange={e => set("n_autorizzazione", e.target.value)} required className={`${inputClass} font-mono`} />
              </Field>
              <Field label="Comune che ha rilasciato l'autorizzazione *">
                <input value={v.comune_autorizzazione} onChange={e => set("comune_autorizzazione", e.target.value)} required className={inputClass} />
              </Field>
              <Field label="Iscrizione RENT" hint="Registro informatico nazionale taxi e NCC">
                <input value={v.n_iscrizione_rent} onChange={e => set("n_iscrizione_rent", e.target.value)} className={`${inputClass} font-mono`} />
              </Field>
            </div>
            <Field label="Indirizzo della rimessa *">
              <PlaceAutocomplete value={v.indirizzo_rimessa} onChange={val => set("indirizzo_rimessa", val)} required className={inputClass} placeholder="Via…" />
            </Field>
            {errore && <p className="text-xs text-error">{errore}</p>}
            <button
              type="submit"
              disabled={salvataggio}
              className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground font-bold text-sm uppercase tracking-wide py-3 rounded-xl shadow-lg shadow-primary/20 disabled:opacity-60"
            >
              <CheckCircle size={18} weight="fill" />
              {salvataggio ? "Salvataggio…" : "Salva"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
