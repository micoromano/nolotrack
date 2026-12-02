import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { campoLabel, eventoLabel, formatDataOra } from "@/lib/fdse";
import SchedaFoglio from "@/components/fdse/scheda-foglio";
import AzioniFoglio from "@/components/fdse/azioni-foglio";
import { ArrowLeft, ShieldCheck, ShieldWarning } from "@phosphor-icons/react/dist/ssr";
import type { EventoFdse, FoglioServizio } from "@/types";

export const metadata = { title: "Foglio di servizio — NoloTrack" };

function descriviModifica(dati: Record<string, unknown>): string {
  return Object.entries(dati)
    .map(([k, val]) => {
      const nome = campoLabel[k] ?? k;
      const d = val as { da?: unknown; a?: unknown; modificato?: boolean };
      if (d?.modificato) return `${nome} modificato`;
      return `${nome}: ${String(d?.da ?? "—")} → ${String(d?.a ?? "—")}`;
    })
    .join(" · ");
}

export default async function FoglioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: foglio } = await supabase.from("fdse_fogli").select("*").eq("id", id).maybeSingle();
  if (!foglio) notFound();
  const f = foglio as FoglioServizio;

  const [eventiRes, riservatoRes, catenaRes] = await Promise.allSettled([
    supabase.from("fdse_eventi").select("*").eq("foglio_id", id).order("id"),
    supabase.from("fdse_utenti_riservati").select("utente_nominativo").eq("foglio_id", id).maybeSingle(),
    supabase.rpc("fdse_verifica_catena", { p_foglio: id }),
  ]);
  const eventi = (eventiRes.status === "fulfilled" ? eventiRes.value.data ?? [] : []) as EventoFdse[];
  const riservato = riservatoRes.status === "fulfilled" ? riservatoRes.value.data?.utente_nominativo ?? null : null;
  const catenaOk = catenaRes.status === "fulfilled" ? catenaRes.value.data === true : null;

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center gap-3 px-4 md:px-10">
        <Link href="/dashboard/fdse" className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground transition-colors">
          <ArrowLeft size={14} weight="bold" /> Fogli
        </Link>
        <span className="text-on-surface-variant text-xs">/</span>
        <h1 className="font-heading text-lg font-bold text-primary truncate">{f.codice}</h1>
      </header>

      <div className="px-4 md:px-10 py-8 max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <AzioniFoglio foglioId={f.id} stato={f.stato} kmPartenza={f.partenza_km} />
          <SchedaFoglio f={f} utenteRiservato={riservato} />
        </div>

        <aside className="lg:col-span-5 space-y-4">
          <section className="glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Registro eventi</h3>
              {catenaOk === true && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400"><ShieldCheck size={14} weight="fill" /> Integro</span>
              )}
              {catenaOk === false && (
                <span className="inline-flex items-center gap-1 text-[11px] text-error"><ShieldWarning size={14} weight="fill" /> Catena non valida</span>
              )}
            </div>
            <ol className="space-y-3">
              {eventi.map(e => (
                <li key={e.id} className="border-l-2 border-border-subtle pl-3">
                  <p className="text-sm text-foreground font-medium">{eventoLabel[e.tipo]}</p>
                  <p className="font-mono text-[11px] text-on-surface-variant">{formatDataOra(e.created_at)}</p>
                  {e.tipo === "modifica" && (
                    <p className="text-xs text-on-surface-variant mt-0.5 break-words">{descriviModifica(e.dati)}</p>
                  )}
                  <p className="font-mono text-[10px] text-on-surface-variant/60 break-all mt-0.5">{e.hash.slice(0, 16)}…</p>
                </li>
              ))}
              {!eventi.length && <li className="text-xs text-on-surface-variant">Nessun evento.</li>}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
