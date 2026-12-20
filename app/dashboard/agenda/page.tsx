import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { AgendaNav, IcalButton, GoogleCalendarButton } from "./client";
import { cn, isoDataLocale } from "@/lib/utils";
import { getServerLocale } from "@/lib/locale";
import { CalendarCheck } from "@phosphor-icons/react/dist/ssr";

const pagamentoBadgeStyle: Record<string, string> = {
  cash: "bg-amber-400/10 text-amber-400 border border-amber-400/20",
  carta: "bg-blue-400/10 text-blue-400 border border-blue-400/20",
  uber: "bg-slate-400/10 text-slate-400 border border-slate-400/20",
  noninc: "bg-purple-400/10 text-purple-400 border border-purple-400/20",
};

const pagamentoLabel: Record<string, string> = {
  cash: "Cash", carta: "Carta", uber: "Uber", noninc: "No Inc",
};

function euro(n: number) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(n);
}

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ anno?: string; mese?: string; giorno?: string }>;
}) {
  const { anno: annoStr, mese: meseStr, giorno: giornoStr } = await searchParams;
  const locale = await getServerLocale();
  const oggi = new Date();
  const annoParam = Number(annoStr);
  const meseParam = Number(meseStr);
  const anno = Number.isInteger(annoParam) && annoParam >= 1000 && annoParam <= 9999 ? annoParam : oggi.getFullYear();
  const mese = Number.isInteger(meseParam) && meseParam >= 1 && meseParam <= 12 ? meseParam : oggi.getMonth() + 1;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const inizioMese = `${anno}-${String(mese).padStart(2, "0")}-01`;
  const fineGiorno = new Date(anno, mese, 0).getDate();
  const fineMese = `${anno}-${String(mese).padStart(2, "0")}-${fineGiorno}`;

  const [corsRes, integrazioneRes] = await Promise.allSettled([
    supabase
      .from("corse")
      .select("id, data, ora_partenza, ora_fine, origine, destinazione, tipo_pagamento, importo, cliente_nome, n_pax, tipo_servizio")
      .eq("autista_id", user!.id)
      .gte("data", inizioMese)
      .lte("data", fineMese)
      .order("ora_partenza"),
    supabase
      .from("integrazioni")
      .select("id")
      .eq("autista_id", user!.id)
      .eq("provider", "google_calendar")
      .maybeSingle(),
  ]);

  const corse = corsRes.status === "fulfilled" ? corsRes.value.data ?? [] : [];
  const integrazioneConnessa =
    integrazioneRes.status === "fulfilled" && integrazioneRes.value.data != null;

  // Raggruppa per giorno
  const corsePerGiorno = new Map<string, typeof corse>();
  for (const c of corse) {
    if (!corsePerGiorno.has(c.data)) corsePerGiorno.set(c.data, []);
    corsePerGiorno.get(c.data)!.push(c);
  }

  const giorni = Array.from({ length: fineGiorno }, (_, n) => new Date(anno, mese - 1, n + 1));
  const oggiStr = isoDataLocale(oggi);
  const giornoParam = Number(giornoStr);
  const giorno = Number.isInteger(giornoParam) && giornoParam >= 1 && giornoParam <= fineGiorno
    ? giornoParam
    : null;
  const selezionato = giorno === null
    ? giorni.find((g) => isoDataLocale(g) === oggiStr) ?? giorni.find((g) => corsePerGiorno.has(isoDataLocale(g))) ?? giorni[0]
    : giorni[giorno - 1];
  const corseSelezionate = corsePerGiorno.get(isoDataLocale(selezionato)) ?? [];
  const offset = (giorni[0].getDay() + 6) % 7;
  const etichettaData = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });
  const etichettaSettimana = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const etichettaMese = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(giorni[0]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-7 md:px-8 md:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Agenda</h1>
        <div className="flex flex-wrap items-center gap-2">
          <IcalButton anno={anno} mese={mese} />
          {!integrazioneConnessa && <GoogleCalendarButton />}
          {integrazioneConnessa && (
            <span className="flex items-center gap-1.5 rounded-lg border border-success-emerald/30 bg-success-emerald/10 px-3 py-1.5 text-xs font-semibold text-success-emerald">
              <CalendarCheck size={14} aria-hidden />
              Google Calendar connesso
            </span>
          )}
          <Link href="/dashboard/corse/nuova" className={cn(buttonVariants(), "min-h-10 px-3")}>Nuova corsa</Link>
        </div>
      </header>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)]">
        <section aria-label="Calendario mensile" className="glass-card rounded-xl p-3 sm:p-5">
          <AgendaNav anno={anno} mese={mese} label={etichettaMese} />
          <div className="mt-4 grid grid-cols-7 gap-1 text-center">
            {Array.from({ length: 7 }, (_, n) => (
              <span key={n} className="pb-2 text-xs font-medium capitalize text-on-surface-variant">
                {etichettaSettimana.format(new Date(2026, 5, n + 1))}
              </span>
            ))}
            {Array.from({ length: offset }, (_, n) => <span key={`vuoto-${n}`} aria-hidden />)}
            {giorni.map((data) => {
              const iso = isoDataLocale(data);
              const attivo = data === selezionato;
              const numeroCorse = corsePerGiorno.get(iso)?.length ?? 0;
              return (
                <Link
                  key={iso}
                  href={`/dashboard/agenda?anno=${anno}&mese=${mese}&giorno=${data.getDate()}`}
                  scroll={false}
                  aria-current={attivo ? "date" : undefined}
                  aria-label={`${etichettaData.format(data)}, ${numeroCorse} ${numeroCorse === 1 ? "servizio" : "servizi"}`}
                  className={cn(
                    "relative flex aspect-square min-h-9 items-center justify-center rounded-lg border border-transparent text-sm font-medium tabular-nums",
                    attivo ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                    iso === oggiStr && !attivo && "border-primary/45 text-primary",
                  )}
                >
                  {data.getDate()}
                  {numeroCorse > 0 && <span className="absolute bottom-1 size-1 rounded-full bg-current" aria-hidden />}
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="agenda-giorno" className="glass-card overflow-hidden rounded-xl">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-4 sm:px-5">
            <h2 id="agenda-giorno" className="font-semibold capitalize">{etichettaData.format(selezionato)}</h2>
            <span className="text-xs text-on-surface-variant">{corseSelezionate.length} {corseSelezionate.length === 1 ? "servizio" : "servizi"}</span>
          </header>
          {corseSelezionate.length === 0 ? (
            <p className="px-5 py-8 text-sm text-on-surface-variant">Nessun servizio previsto per questa data.</p>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {corseSelezionate.map((c) => (
                <li key={c.id}>
                  <Link href={`/dashboard/corse/${c.id}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-4 py-4 hover:bg-muted/60 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-5">
                    <div className="text-sm font-semibold tabular-nums">
                      {c.ora_partenza.slice(0, 5)}
                      {c.ora_fine && <span className="block text-xs font-normal text-on-surface-variant">→ {c.ora_fine.slice(0, 5)}</span>}
                    </div>
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{c.origine} → {c.destinazione}</p>
                      <p className="mt-1 break-words text-xs text-on-surface-variant">
                        {[c.cliente_nome, c.n_pax && c.n_pax > 1 ? `${c.n_pax} pax` : null, c.tipo_servizio].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-auto">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs", pagamentoBadgeStyle[c.tipo_pagamento])}>{pagamentoLabel[c.tipo_pagamento]}</span>
                      <span className="text-sm font-medium tabular-nums">{euro(c.importo)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
