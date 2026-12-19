import Link from "next/link";
import {
  ArrowDownRight, ArrowRight, CalendarBlank, Car, CaretRight, Clock, Crosshair,
  MapPin, NavigationArrow, Plus, Queue,
} from "@phosphor-icons/react/dist/ssr";
import { buttonVariants } from "@/components/ui/button";
import { getServerLocale } from "@/lib/locale";
import { ORDINE_STATI } from "@/lib/servizio";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { eurEquivalent, formatValuta } from "@/lib/valuta";
import type { Corsa, StatoServizio, TipoPagamento } from "@/types";

type Filtri = { periodo?: string; stato?: string; servizio?: string };
type Periodo = "oggi" | "recenti";

const stati = {
  da_iniziare: { label: "Da iniziare", stile: "bg-sky-500/12 text-sky-800 dark:text-sky-300" },
  in_corso: { label: "In corso", stile: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300" },
  attesa_pagamento: { label: "Attesa pagamento", stile: "bg-amber-500/14 text-amber-900 dark:text-amber-300" },
  pagato: { label: "Pagato", stile: "bg-violet-500/12 text-violet-800 dark:text-violet-300" },
  completato: { label: "Completato", stile: "bg-muted text-on-surface-variant" },
} satisfies Record<StatoServizio, { label: string; stile: string }>;

const pagamenti: Record<TipoPagamento, string> = { cash: "Contanti", carta: "Carta", uber: "Uber", noninc: "Non incassato" };
const percorso = "/dashboard/corse";
const azione = cn(buttonVariants(), "min-h-11 gap-2 px-4 font-semibold");

function dataBreve(data: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${data}T12:00:00Z`));
}

function pagina(periodo: Periodo, stato?: StatoServizio, servizio?: string) {
  const query = new URLSearchParams({ periodo });
  if (stato) query.set("stato", stato);
  if (servizio) query.set("servizio", servizio);
  return `${percorso}?${query}`;
}

function BadgeStato({ stato }: { stato: Corsa["stato_servizio"] }) {
  const info = stato ? stati[stato] : undefined;
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", info?.stile ?? "bg-muted text-on-surface-variant")}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />
      {info?.label ?? "Registrato"}
    </span>
  );
}

function Importo({ corsa }: { corsa: Corsa }) {
  const valuta = corsa.valuta ?? "EUR";
  return (
    <div className="space-y-0.5 tabular-nums">
      <p className="font-semibold">{formatValuta(corsa.importo, valuta)}</p>
      {valuta !== "EUR" && (
        <p className="text-xs text-on-surface-variant">≈ {formatValuta(eurEquivalent(corsa), "EUR")}</p>
      )}
      {corsa.mancia > 0 && (
        <p className="text-xs text-success-emerald">+ {formatValuta(corsa.mancia, "EUR")} mancia</p>
      )}
    </div>
  );
}

export default async function CorsePage({ searchParams }: { searchParams: Promise<Filtri> }) {
  const [filtri, lingua] = await Promise.all([searchParams, getServerLocale()]);
  const locale = lingua ?? "it-IT";
  const oggi = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", dateStyle: "short" }).format(new Date());
  const periodo: Periodo = filtri.periodo === "recenti" ? "recenti" : "oggi";
  const stato = ORDINE_STATI.find((valore) => valore === filtri.stato);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const query = supabase.from("corse").select("*").eq("autista_id", user!.id);
  const { data, error } = periodo === "oggi"
    ? await query.eq("data", oggi).order("ora_partenza", { ascending: true })
    : await query.order("data", { ascending: false }).order("ora_partenza", { ascending: false }).limit(50);
  const corse: Corsa[] = data ?? [];
  const visibili = stato ? corse.filter((corsa) => corsa.stato_servizio === stato) : corse;
  const inCorso = corse.filter((corsa) => corsa.stato_servizio === "in_corso").length;
  const concluse = corse.filter((corsa) => corsa.stato_servizio === "completato").length;
  const prioritaria = periodo === "oggi" ? (
    visibili.find((corsa) => corsa.stato_servizio === "in_corso")
    ?? visibili.find((corsa) => corsa.stato_servizio === "attesa_pagamento" || corsa.stato_servizio === "pagato")
    ?? visibili.find((corsa) => corsa.stato_servizio === "da_iniziare")
  ) : undefined;
  const selezionata = visibili.find((corsa) => corsa.id === filtri.servizio) ?? prioritaria ?? visibili[0];

  return (
    <div className="servizi-workspace mx-auto min-h-screen max-w-[1480px] px-4 py-6 md:px-8 md:py-9">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Gestione servizi</h1>
          <p className="mt-1.5 text-sm text-on-surface-variant first-letter:uppercase">
            {periodo === "oggi"
              ? new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${oggi}T12:00:00Z`))
              : "Ultime 50 corse registrate"}
          </p>
        </div>
        <Link href="/dashboard/corse/nuova" className={cn(azione, "max-sm:min-h-9 max-sm:border-border max-sm:bg-transparent max-sm:text-foreground max-sm:hover:bg-muted")}>
          <Plus aria-hidden weight="bold" /> Nuova corsa
        </Link>
      </header>

      {periodo === "oggi" && !error && (
        <dl aria-label="Riepilogo di oggi" className="mt-6 hidden grid-cols-3 gap-3 sm:grid">
          {[
            { titolo: "Servizi", valore: corse.length, Icon: Queue, accento: "text-primary" },
            { titolo: "In corso", valore: inCorso, Icon: Clock, accento: "text-success-emerald" },
            { titolo: "Completati", valore: concluse, Icon: Crosshair, accento: "text-on-surface-variant" },
          ].map(({ titolo, valore, Icon, accento }) => (
            <div key={titolo} className="glass-card rounded-xl p-3 sm:flex sm:items-center sm:gap-3 sm:p-4">
              <Icon size={20} aria-hidden className={cn("hidden shrink-0 sm:block", accento)} />
              <div className="min-w-0">
                <dt className="text-xs text-on-surface-variant sm:text-sm">{titolo}</dt>
                <dd className="mt-1 text-2xl leading-none font-semibold tracking-tight tabular-nums">{valore}</dd>
              </div>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
        {selezionata && (
          <aside aria-labelledby="titolo-servizio" className="servizi-dettaglio glass-card row-start-1 rounded-xl p-4 sm:p-5 xl:col-start-2 xl:row-start-1 xl:sticky xl:top-6">
            <DettaglioServizio corsa={selezionata} oggi={oggi} locale={locale} />
          </aside>
        )}

        <section aria-labelledby="titolo-elenco" className="glass-card min-w-0 overflow-hidden rounded-xl xl:col-start-1 xl:row-start-1">
          <div className="space-y-4 border-b border-border-subtle px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="titolo-elenco" className="font-semibold">Elenco servizi</h2>
              {!error && <span className="text-xs text-on-surface-variant">{visibili.length} {visibili.length === 1 ? "risultato" : "risultati"}</span>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <nav aria-label="Periodo servizi" className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-background p-1">
                {(["oggi", "recenti"] as const).map((voce) => (
                  <Link key={voce} href={pagina(voce, stato)} scroll={false} aria-current={voce === periodo ? "page" : undefined}
                    className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-xs font-semibold", voce === periodo ? "bg-primary/15 text-primary" : "text-on-surface-variant hover:bg-muted")}>
                    {voce === "oggi" && <CalendarBlank size={14} aria-hidden />}
                    {voce === "oggi" ? "Oggi" : "Ultime 50"}
                  </Link>
                ))}
              </nav>
              <form key={`${periodo}-${stato ?? "tutti"}`} action={percorso} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="periodo" value={periodo} />
                <label htmlFor="filtro-stato" className="sr-only">Stato del servizio</label>
                <select id="filtro-stato" name="stato" defaultValue={stato ?? ""} className="min-h-10 max-w-full rounded-lg border border-border-subtle bg-background px-2.5 text-xs">
                  <option value="">Tutti gli stati</option>
                  {ORDINE_STATI.map((voce) => <option key={voce} value={voce}>{stati[voce].label}</option>)}
                </select>
                <button className={cn(buttonVariants({ variant: "outline" }), "min-h-10 text-xs")} type="submit">Filtra</button>
              </form>
            </div>
          </div>

          {error ? (
            <p role="alert" className="p-6 text-sm text-destructive">Impossibile caricare i servizi. Riprova aggiornando la pagina.</p>
          ) : !visibili.length ? (
            <div className="space-y-3 px-5 py-10 text-center">
              <Car size={27} aria-hidden className="mx-auto text-on-surface-variant" />
              <p className="font-medium">{stato ? "Nessun servizio con questo stato." : periodo === "oggi" ? "Nessun servizio per oggi." : "Nessuna corsa registrata."}</p>
              {stato && <Link href={pagina(periodo)} className="text-sm font-semibold text-primary hover:underline">Rimuovi filtro</Link>}
            </div>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {visibili.map((corsa) => {
                const attiva = selezionata?.id === corsa.id;
                return (
                  <li key={corsa.id}>
                    <Link href={pagina(periodo, stato, corsa.id)} scroll={false} prefetch={false}
                      aria-current={attiva ? "true" : undefined}
                      className={cn("hidden grid-cols-[4.35rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-l-2 px-4 py-4 xl:grid", attiva ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/70")}>
                      <RigaServizio corsa={corsa} locale={locale} />
                    </Link>
                    <Link href={`${percorso}/${corsa.id}`} prefetch={false}
                      className="grid grid-cols-[3.55rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-3 py-4 hover:bg-muted/70 sm:px-4 xl:hidden">
                      <RigaServizio corsa={corsa} locale={locale} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function RigaServizio({ corsa, locale }: { corsa: Corsa; locale: string }) {
  return (
    <>
      <div>
        <p className="text-base leading-tight font-bold tabular-nums">{corsa.ora_partenza.slice(0, 5)}</p>
        <p className="mt-1 text-xs text-on-surface-variant">{dataBreve(corsa.data, locale)}</p>
      </div>
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm leading-snug font-semibold wrap-anywhere">{corsa.origine} <span className="text-primary">→</span> {corsa.destinazione}</p>
        <div className="flex flex-wrap items-center gap-2">
          <BadgeStato stato={corsa.stato_servizio} />
          <span className="text-xs text-on-surface-variant wrap-anywhere">
            {[pagamenti[corsa.tipo_pagamento] ?? corsa.tipo_pagamento, corsa.cliente_nome].filter(Boolean).join(" · ")}
          </span>
        </div>
      </div>
      <div className="flex max-w-24 items-center justify-end gap-2 text-right text-xs sm:max-w-32">
        <Importo corsa={corsa} />
        <CaretRight size={14} aria-hidden className="hidden shrink-0 text-on-surface-variant sm:block" />
      </div>
    </>
  );
}

function DettaglioServizio({ corsa, oggi, locale }: { corsa: Corsa; oggi: string; locale: string }) {
  const inCorso = corsa.stato_servizio === "in_corso";
  const previsto = corsa.stato_servizio === "da_iniziare";
  const naviga = corsa.data === oggi && (inCorso || previsto);
  const dettagli = `${percorso}/${corsa.id}`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titolo-servizio" className="text-sm font-semibold text-on-surface-variant">
          {corsa.data === oggi && inCorso ? "Servizio in corso" : corsa.data === oggi && previsto ? "Servizio da iniziare" : "Dettaglio servizio"}
        </h2>
        <BadgeStato stato={corsa.stato_servizio} />
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-5xl leading-none font-bold tracking-tight tabular-nums">{corsa.ora_partenza.slice(0, 5)}</p>
        <span className="text-sm text-on-surface-variant">{dataBreve(corsa.data, locale)}</span>
      </div>

      <dl className="relative my-5 space-y-3 before:absolute before:top-5 before:bottom-5 before:left-[9px] before:border-l before:border-dashed before:border-primary/40">
        <Tappa titolo="Ritiro" indirizzo={corsa.origine} />
        <Tappa titolo="Destinazione" indirizzo={corsa.destinazione} finale />
      </dl>
      <div className="flex flex-wrap justify-between gap-3 border-t border-border-subtle pt-4 text-sm">
        <p className="text-on-surface-variant">{pagamenti[corsa.tipo_pagamento] ?? corsa.tipo_pagamento}{corsa.n_pax ? ` · ${corsa.n_pax} pax` : ""}</p>
        <Importo corsa={corsa} />
      </div>
      <div className="mt-4 grid gap-2">
        {naviga ? (
          <>
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(inCorso ? corsa.destinazione : corsa.origine)}&travelmode=driving`} target="_blank" rel="noopener noreferrer" className={azione}>
              <NavigationArrow aria-hidden /> {inCorso ? "Naviga alla destinazione" : "Naviga al ritiro"}
            </a>
            <Link href={dettagli} className={cn(buttonVariants({ variant: "outline" }), "min-h-10")}>Apri servizio <ArrowRight aria-hidden /></Link>
          </>
        ) : (
          <Link href={dettagli} className={azione}>Apri servizio <ArrowRight aria-hidden /></Link>
        )}
      </div>
    </>
  );
}

function Tappa({ titolo, indirizzo, finale = false }: { titolo: string; indirizzo: string; finale?: boolean }) {
  const Icon = finale ? MapPin : ArrowDownRight;
  return (
    <div className="relative flex items-start gap-3">
      <Icon aria-hidden size={19} className="shrink-0 rounded-full bg-card text-primary" />
      <div className="min-w-0">
        <dt className="text-xs text-on-surface-variant">{titolo}</dt>
        <dd className="text-sm font-semibold wrap-anywhere">{indirizzo}</dd>
      </div>
    </div>
  );
}
