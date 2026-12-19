import React from "react";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getServerLocale } from "@/lib/locale";
import {
  ChartLineUp, CurrencyEur, CreditCard, Car, Clock, Plus,
  ArrowRight, ProhibitInset,
} from "@phosphor-icons/react/dist/ssr";
import { eurEquivalent, formatValuta } from "@/lib/valuta";

function formatEuro(n: number) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(n);
}

export default async function DashboardPage() {
  const locale = await getServerLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const oggi = new Date().toISOString().split("T")[0];
  const meseInizio = oggi.slice(0, 7) + "-01";
  const mesePrecedente = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)
    .toISOString().split("T")[0];
  const mesePrecedenteFine = new Date(new Date().getFullYear(), new Date().getMonth(), 0)
    .toISOString().split("T")[0];

  const [
    { data: turnoOggi },
    { data: corseOggi },
    { data: corseMese },
    { data: corseMesePrecedente },
  ] = await Promise.all([
    supabase.from("turni").select("*").eq("autista_id", user!.id).eq("data", oggi).maybeSingle(),
    supabase.from("corse").select("*").eq("autista_id", user!.id).eq("data", oggi),
    supabase.from("corse").select("importo, valuta, tasso_cambio").eq("autista_id", user!.id).gte("data", meseInizio).lte("data", oggi),
    supabase.from("corse").select("importo, valuta, tasso_cambio").eq("autista_id", user!.id).gte("data", mesePrecedente).lte("data", mesePrecedenteFine),
  ]);

  const totMese = corseMese?.reduce((s, c) => s + eurEquivalent(c), 0) ?? 0;
  const totMesePrecedente = corseMesePrecedente?.reduce((s, c) => s + eurEquivalent(c), 0) ?? 0;
  const deltaMese = totMesePrecedente > 0
    ? ((totMese - totMesePrecedente) / totMesePrecedente * 100).toFixed(1)
    : null;

  const dataOggi = new Date().toLocaleDateString(locale, {
    weekday: "long", day: "numeric", month: "long",
  });

  return (
    <div className="mx-auto max-w-[1440px] space-y-7 px-4 py-7 md:px-8 md:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Riepilogo</h1>
          <p className="mt-1 text-on-surface-variant first-letter:uppercase">{dataOggi}</p>
        </div>
        <Link href="/dashboard/corse/nuova" className={cn(buttonVariants(), "min-h-11 gap-2 px-4 font-semibold")}>
          <Plus aria-hidden size={16} weight="bold" />
          Nuova corsa
        </Link>
      </header>

      <section aria-label="Indicatori" className="grid gap-3 min-[1080px]:grid-cols-3">
        <Indicatore icona={<Car aria-hidden size={22} />} titolo="Corse di oggi" valore={corseOggi?.length ?? 0}>
          Completate
        </Indicatore>
        <Indicatore
          icona={<Clock aria-hidden size={22} />}
          titolo="Turno di oggi"
          valore={turnoOggi ? `${turnoOggi.ora_inizio.slice(0, 5)}–${turnoOggi.ora_fine.slice(0, 5)}` : "Nessun turno"}
        >
          {turnoOggi && `${Number(turnoOggi.ore_lavorate).toFixed(1)} ore lavorate`}
        </Indicatore>
        <Indicatore icona={<ChartLineUp aria-hidden size={22} />} titolo="Incassi mensili" valore={formatEuro(totMese)}>
          {deltaMese !== null && (
            <span className={Number(deltaMese) >= 0 ? "text-success-emerald" : "text-destructive"}>
              {Number(deltaMese) >= 0 ? "+" : ""}{deltaMese}% rispetto al mese scorso
            </span>
          )}
        </Indicatore>
      </section>

      <section aria-labelledby="corse-recenti" className="glass-card overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <h2 id="corse-recenti" className="text-lg font-semibold tracking-tight">Corse recenti</h2>
          <Link href="/dashboard/corse" className="flex shrink-0 items-center gap-1.5 rounded-sm text-sm font-medium text-primary hover:underline">
            Vedi tutte <ArrowRight aria-hidden size={14} />
          </Link>
        </div>
        {!corseOggi?.length ? (
          <p className="border-t border-border-subtle px-5 py-10 text-center text-sm text-on-surface-variant">
            Nessuna corsa registrata oggi.
          </p>
        ) : (
          <>
            <table className="hidden w-full text-left text-sm lg:table">
              <thead className="border-b border-border-subtle text-on-surface-variant">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Ora</th>
                  <th scope="col" className="px-3 py-3 font-medium">Tratta</th>
                  <th scope="col" className="px-3 py-3 font-medium">Pagamento</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Importo</th>
                  <th scope="col" className="px-5 py-3 font-medium">Stato</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {corseOggi.map((c) => (
                  <tr key={c.id} className="relative hover:bg-muted/60 focus-within:bg-muted/60">
                    <td className="px-5 py-4 font-semibold tabular-nums">{c.ora_partenza.slice(0, 5)}</td>
                    <td className="break-words px-3 py-4">
                      <Link href={`/dashboard/corse/${c.id}`} className="rounded-sm after:absolute after:inset-0">
                        {c.origine} → {c.destinazione}
                      </Link>
                    </td>
                    <td className="px-3 py-4"><PagamentoBadge tipo={c.tipo_pagamento} /></td>
                    <td className="px-3 py-4 text-right font-semibold tabular-nums">{formatImporto(c)}</td>
                    <td className="px-5 py-4"><span className="rounded-full bg-success-emerald/15 px-2 py-1 text-xs font-medium text-success-emerald">Completata</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-border-subtle border-t border-border-subtle lg:hidden">
              {corseOggi.map((c) => (
                <li key={c.id}>
                  <Link href={`/dashboard/corse/${c.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 hover:bg-muted/60">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold tabular-nums text-on-surface-variant">{c.ora_partenza.slice(0, 5)}</span>
                        <PagamentoBadge tipo={c.tipo_pagamento} />
                      </div>
                      <p className="break-words text-sm">{c.origine} → {c.destinazione}</p>
                    </div>
                    <span className="max-w-32 text-right text-sm font-semibold tabular-nums">{formatImporto(c)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function Indicatore({ icona, titolo, valore, children }: { icona: React.ReactNode; titolo: string; valore: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="glass-card rounded-xl p-4 sm:p-5">
      <h2 className="flex items-center gap-2.5 text-sm font-medium text-on-surface-variant">
        <span className="text-primary">{icona}</span> {titolo}
      </h2>
      <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{valore}</p>
      {children && <div className="mt-1 text-xs text-on-surface-variant">{children}</div>}
    </div>
  );
}

const pagamentoBadgeConfig: Record<string, { label: string; style: string; icon: React.ElementType }> = {
  cash:   { label: "Cash",   style: "bg-amber-400/10 text-amber-400 border border-amber-400/20",   icon: CurrencyEur },
  carta:  { label: "Carta",  style: "bg-blue-400/10 text-blue-400 border border-blue-400/20",     icon: CreditCard },
  uber:   { label: "Uber",   style: "bg-slate-400/10 text-slate-400 border border-slate-400/20",  icon: Car },
  noninc: { label: "No Inc", style: "bg-purple-400/10 text-purple-400 border border-purple-400/20", icon: ProhibitInset },
};

function formatImporto(c: { importo: number; valuta: string; tasso_cambio: number }) {
  return c.valuta === "EUR" ? formatEuro(c.importo) : `${formatValuta(c.importo, c.valuta)} (~${formatEuro(eurEquivalent(c))})`;
}

function PagamentoBadge({ tipo }: { tipo: string }) {
  const cfg = pagamentoBadgeConfig[tipo] ?? pagamentoBadgeConfig.uber;
  const IconComp = cfg.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold uppercase shrink-0 w-fit", cfg.style)}>
      <IconComp size={9} weight="bold" />
      {cfg.label}
    </span>
  );
}
