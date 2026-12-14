import type { Metadata } from "next";
import { percorsoSicuro } from "@/lib/salute-supabase";
import Riprova from "./riprova";

// Pagina di cortesia quando Supabase non risponde (es. 526 durante il risveglio
// dall'ibernazione). Pubblica: con il database giù non si può verificare la sessione.
export const metadata: Metadata = {
  title: "Servizio momentaneamente non disponibile — NoloTrack",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function NonDisponibilePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
      <div className="max-w-md w-full bg-card border border-border rounded-lg p-6 sm:p-8 space-y-4">
        <h1 className="font-heading text-2xl font-bold">Un attimo di pazienza</h1>
        <p className="text-sm text-foreground/80 leading-relaxed">
          Il database di NoloTrack non risponde in questo momento. Di solito si riattiva da solo entro un
          minuto: riproviamo in automatico. L&apos;amministratore è già stato avvisato.
        </p>
        <Riprova destinazione={percorsoSicuro(next)} />
      </div>
    </div>
  );
}
