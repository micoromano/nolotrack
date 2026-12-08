import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { certificazioneRif, conDatiInChiaro, formatDataOra, STATI_APERTI, statoLabel } from "@/lib/fdse";
import { StatoBadge } from "@/components/fdse/ui";
import QrEsibizione from "@/components/fdse/qr-esibizione";
import { Plus, ClipboardText, Buildings, Warning, Siren } from "@phosphor-icons/react/dist/ssr";
import type { DatiRiservatiFdse, FoglioServizio } from "@/types";

export const metadata = { title: "Fogli di servizio — NoloTrack" };

export default async function FdsePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [vettoreRes, fogliRes] = await Promise.allSettled([
    supabase.from("fdse_vettori").select("id, ragione_sociale").eq("owner_id", user!.id).maybeSingle(),
    supabase
      .from("fdse_fogli")
      .select("id, codice, stato, targa, conducente_nome, partenza_prevista_luogo, partenza_prevista_at, destinazione, partenza_at, utente_nominativo, partenza_tipo")
      .eq("autista_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const tabellaMancante =
    vettoreRes.status === "fulfilled" && ["42P01", "PGRST205"].includes(vettoreRes.value.error?.code ?? "");
  const vettore = vettoreRes.status === "fulfilled" ? vettoreRes.value.data : null;
  type RigaFoglio = Pick<
    FoglioServizio,
    "id" | "codice" | "stato" | "targa" | "conducente_nome" | "partenza_prevista_luogo" | "partenza_prevista_at" |
    "destinazione" | "partenza_at" | "utente_nominativo" | "partenza_tipo"
  >;
  const grezzi = (fogliRes.status === "fulfilled" ? fogliRes.value.data ?? [] : []) as RigaFoglio[];

  // Il titolare vede targa/conducente/utente in chiaro anche dopo la pseudonimizzazione
  const [riservatiRes] = await Promise.allSettled([
    grezzi.length
      ? supabase.from("fdse_dati_riservati").select("foglio_id, targa, conducente_nome, utente_nominativo").in("foglio_id", grezzi.map(f => f.id))
      : Promise.resolve({ data: [] }),
    vettore ? supabase.rpc("fdse_registra_accesso", { p_foglio: null, p_canale: "lista" }) : Promise.resolve(null),
  ]);
  const riservati = (riservatiRes.status === "fulfilled" ? riservatiRes.value.data ?? [] : []) as DatiRiservatiFdse[];
  const fogli = grezzi.map(f => conDatiInChiaro(f, riservati));

  const inCorso = fogli.find(f => STATI_APERTI.includes(f.stato));
  const senzaCertificazioni = !certificazioneRif();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center justify-between px-4 md:px-10 gap-2">
        <div className="min-w-0">
          <h1 className="font-heading text-lg font-bold text-primary">Fogli di servizio</h1>
          <p className="text-xs text-on-surface-variant truncate">Foglio di servizio elettronico NCC</p>
        </div>
        <div className="flex items-center gap-2">
          {vettore && (
            <Link href="/dashboard/fdse/controllo" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "gap-1.5 text-xs font-bold uppercase tracking-wide")}>
              <Siren size={14} weight="bold" /> Controllo
            </Link>
          )}
          {vettore && <QrEsibizione />}
          {vettore && (
            <Link href="/dashboard/fdse/nuovo" className={cn(buttonVariants({ size: "sm" }), "gap-1.5 text-xs font-bold uppercase tracking-wide shadow-lg shadow-primary/20")}>
              <Plus size={14} weight="bold" />
              Nuovo
            </Link>
          )}
        </div>
      </header>

      <div className="px-4 md:px-10 py-8 max-w-[1440px] mx-auto space-y-6">
        {tabellaMancante && (
          <div className="glass-card rounded-2xl p-5 text-sm text-on-surface-variant flex gap-3">
            <Warning size={20} weight="fill" className="text-amber-400 shrink-0" />
            Le tabelle del foglio di servizio non esistono ancora: esegui <code className="font-mono">supabase/migrations/20261202_fdse.sql</code> nel SQL Editor di Supabase.
          </div>
        )}

        {senzaCertificazioni && vettore && (
          <div className="glass-card rounded-2xl p-5 text-xs text-on-surface-variant flex gap-3 border-l-4 border-amber-400">
            <Warning size={20} weight="fill" className="text-amber-400 shrink-0" />
            <span>
              Estremi delle certificazioni ISO/IEC 27001 e ISO/IEC 25010 non configurati
              (<code className="font-mono">FDSE_CERT_ISO27001</code>, <code className="font-mono">FDSE_CERT_ISO25010</code>).
              Dalla fine del periodo transitorio i fogli senza certificazioni non dimostrano l&apos;adempimento (art. 5 c.3 del decreto 20/11/2026).
            </span>
          </div>
        )}

        {!tabellaMancante && !vettore && (
          <div className="glass-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
            <div className="flex gap-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-teal-400/15 text-teal-400 shrink-0">
                <Buildings size={18} weight="fill" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Configura il vettore NCC</p>
                <p className="text-xs text-on-surface-variant">Autorizzazione, comune, iscrizione RENT e indirizzo della rimessa compaiono su ogni foglio.</p>
              </div>
            </div>
            <Link href="/dashboard/fdse/vettore" className={cn(buttonVariants({ size: "sm" }), "text-xs font-bold uppercase")}>Configura</Link>
          </div>
        )}

        {vettore && (
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>Vettore: <span className="text-foreground font-semibold">{vettore.ragione_sociale}</span></span>
            <Link href="/dashboard/fdse/vettore" className="text-primary hover:underline">Dati vettore</Link>
          </div>
        )}

        {inCorso && (
          <Link href={`/dashboard/fdse/${inCorso.id}`} className="block glass-card rounded-2xl p-5 border-l-4 border-amber-400 hover:bg-surface-variant/30 transition-all">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1">Foglio aperto · {statoLabel[inCorso.stato]}</p>
            <p className="text-sm text-foreground">{inCorso.partenza_prevista_luogo} → {inCorso.destinazione}</p>
            <p className="text-xs text-on-surface-variant font-mono mt-1">{inCorso.codice} · partenza {formatDataOra(inCorso.partenza_at)}</p>
          </Link>
        )}

        {vettore && (
          <div className="glass-card rounded-2xl overflow-hidden">
            <div className="hidden sm:grid grid-cols-[180px_110px_1fr_1fr_140px] px-6 py-3 border-b border-border-subtle bg-surface-container-low/50">
              {["Codice", "Stato", "Partenza", "Destinazione", "Prevista"].map(h => (
                <span key={h} className="text-[11px] font-bold uppercase tracking-wider text-on-secondary-container">{h}</span>
              ))}
            </div>

            {!fogli.length && (
              <div className="px-6 py-16 text-center">
                <ClipboardText size={32} weight="light" className="text-on-surface-variant mx-auto mb-3" />
                <p className="text-sm text-on-surface-variant mb-4">Nessun foglio di servizio generato.</p>
                <Link href="/dashboard/fdse/nuovo" className={cn(buttonVariants({ size: "sm" }), "gap-1.5 text-xs font-bold uppercase")}>
                  <Plus size={13} weight="bold" /> Genera il primo foglio
                </Link>
              </div>
            )}

            <div className="divide-y divide-border-subtle">
              {fogli.map(f => (
                <Link key={f.id} href={`/dashboard/fdse/${f.id}`} className="block hover:bg-surface-variant/30 border-l-2 border-transparent hover:border-primary transition-all">
                  <div className="hidden sm:grid grid-cols-[180px_110px_1fr_1fr_140px] px-6 py-4 items-center gap-2">
                    <span className="font-mono text-xs text-foreground">{f.codice}</span>
                    <StatoBadge stato={f.stato} />
                    <span className="text-sm text-foreground truncate">{f.partenza_prevista_luogo}</span>
                    <span className="text-sm text-on-surface-variant truncate">{f.destinazione}</span>
                    <span className="font-mono text-xs text-on-surface-variant">{formatDataOra(f.partenza_prevista_at)}</span>
                  </div>
                  <div className="sm:hidden px-4 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-on-surface-variant">{f.codice}</span>
                      <StatoBadge stato={f.stato} />
                    </div>
                    <p className="text-sm text-foreground truncate">{f.partenza_prevista_luogo} → {f.destinazione}</p>
                    <p className="font-mono text-[11px] text-on-surface-variant">{formatDataOra(f.partenza_prevista_at)} · {f.targa}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
