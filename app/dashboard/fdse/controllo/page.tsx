import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { caricaFogliCompleti, fogliDaEsibirePer } from "@/lib/fdse-server";
import { formatDataOra } from "@/lib/fdse";
import SchedaFoglio from "@/components/fdse/scheda-foglio";
import QrEsibizione from "@/components/fdse/qr-esibizione";
import InviaCopia from "@/components/fdse/invia-copia";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";

export const metadata = { title: "Controllo su strada — NoloTrack" };
export const dynamic = "force-dynamic";

/**
 * Controllo su strada (art. 6 c.1): il conducente mostra sul proprio
 * dispositivo i fogli dall'ultima partenza dalla rimessa, con i dati in
 * chiaro, e invia contestualmente una copia (lett. a) oppure fa
 * inquadrare il QR code (lett. b).
 */
export default async function ControlloPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const fogli = await caricaFogliCompleti(supabase, await fogliDaEsibirePer(supabase, user!.id));
  await supabase.rpc("fdse_registra_accesso", { p_foglio: null, p_canale: "controllo_dispositivo" });

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center justify-between gap-3 px-4 md:px-10">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/dashboard/fdse" className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground transition-colors">
            <ArrowLeft size={14} weight="bold" /> Fogli
          </Link>
          <h1 className="font-heading text-lg font-bold text-primary truncate">Controllo su strada</h1>
        </div>
        <div className="flex items-center gap-2">
          <InviaCopia />
          <QrEsibizione />
        </div>
      </header>

      <div className="px-4 md:px-10 py-8 max-w-2xl mx-auto space-y-6">
        <p className="text-xs text-on-surface-variant">
          Fogli dei servizi svolti dall&apos;ultima partenza dalla rimessa · {formatDataOra(new Date().toISOString())}.
          Mostra questa pagina all&apos;agente e usa <strong>Invia copia</strong> per trasmettergli il file,
          oppure fagli inquadrare il QR code.
        </p>
        {!fogli.length && (
          <div className="glass-card rounded-2xl p-6 text-sm text-on-surface-variant">Nessun foglio di servizio nel periodo.</div>
        )}
        {fogli.map(({ foglio }) => <SchedaFoglio key={foglio.id} f={foglio} />)}
      </div>
    </div>
  );
}
