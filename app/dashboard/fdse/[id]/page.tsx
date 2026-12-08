import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { campoLabel, conDatiInChiaro, eventoLabel, formatDataOra } from "@/lib/fdse";
import SchedaFoglio from "@/components/fdse/scheda-foglio";
import AzioniFoglio from "@/components/fdse/azioni-foglio";
import Allegati from "@/components/allegati";
import { ArrowLeft, ShieldCheck, ShieldWarning, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import type { DatiRiservatiFdse, EventoFdse, FoglioServizio } from "@/types";

export const metadata = { title: "Foglio di servizio — NoloTrack" };

type Storico = Record<string, { da?: unknown; a?: unknown }>;

/**
 * I campi personali modificati in bozza compaiono nel registro solo come
 * riferimento allo storico riservato: qui il titolare li vede in chiaro.
 */
function descriviModifica(dati: Record<string, unknown>, storico: Map<number, Storico | null>): string {
  return Object.entries(dati)
    .map(([k, val]) => {
      const nome = campoLabel[k] ?? k;
      const d = val as { da?: unknown; a?: unknown; modificato?: boolean; storico_id?: number };
      if (d?.modificato) {
        const s = d.storico_id != null ? storico.get(d.storico_id)?.[k] : undefined;
        return s ? `${nome}: ${String(s.da ?? "—")} → ${String(s.a ?? "—")}` : `${nome} modificato (dato riservato cancellato)`;
      }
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

  const [eventiRes, riservatiRes, storicoRes, catenaRes] = await Promise.allSettled([
    supabase.from("fdse_eventi").select("*").eq("foglio_id", id).order("id"),
    supabase.from("fdse_dati_riservati").select("foglio_id, targa, conducente_nome, utente_nominativo, purgato_at").eq("foglio_id", id),
    supabase.from("fdse_storico_riservato").select("id, dati").eq("foglio_id", id),
    supabase.rpc("fdse_verifica_catena", { p_foglio: id }),
    supabase.rpc("fdse_registra_accesso", { p_foglio: id, p_canale: "dettaglio" }),
  ]);
  const eventi = (eventiRes.status === "fulfilled" ? eventiRes.value.data ?? [] : []) as EventoFdse[];
  const riservati = (riservatiRes.status === "fulfilled" ? riservatiRes.value.data ?? [] : []) as DatiRiservatiFdse[];
  const storico = new Map<number, Storico | null>(
    (storicoRes.status === "fulfilled" ? storicoRes.value.data ?? [] : []).map(r => [r.id as number, r.dati as Storico | null]),
  );
  const catenaOk = catenaRes.status === "fulfilled" ? catenaRes.value.data === true : null;
  const inChiaro = conDatiInChiaro(f, riservati);
  const kmUltimi = f.arrivo_km ?? f.fine_km ?? f.partenza_km;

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
          <AzioniFoglio foglioId={f.id} stato={f.stato} tipoServizio={f.tipo_servizio} kmUltimi={kmUltimi} />
          <SchedaFoglio f={inChiaro} />
          {f.pseudonimizzato_at && (
            <p className="text-[11px] text-on-surface-variant px-1">
              Vedi targa, conducente e utente in chiaro perché sei il titolare.
              {riservati[0]?.purgato_at && ` Dati in chiaro cancellati il ${formatDataOra(riservati[0].purgato_at)} (fine conservazione): restano gli pseudonimi.`}
            </p>
          )}
          <Allegati entita="fdse" entitaId={f.id} titolo="Foto check-in/out e documenti" />
        </div>

        <aside className="lg:col-span-5 space-y-4">
          <section className="glass-card rounded-2xl p-5 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Esporta (formati aperti)</h3>
            <div className="flex gap-2">
              <a href={`/api/fdse/${f.id}/export?formato=json`} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                <DownloadSimple size={14} weight="bold" /> JSON con registro
              </a>
              <a href={`/api/fdse/${f.id}/export?formato=csv`} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                <DownloadSimple size={14} weight="bold" /> CSV
              </a>
            </div>
          </section>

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
                    <p className="text-xs text-on-surface-variant mt-0.5 break-words">{descriviModifica(e.dati, storico)}</p>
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
