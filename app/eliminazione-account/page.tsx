import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/lib/site-config";

// Pagina pubblica richiesta da Google Play ("Account deletion" — URL web per
// chiedere la cancellazione) e utile per l'App Store. Statica, senza form.
export const metadata: Metadata = {
  title: `Eliminazione account — ${siteConfig.nome}`,
  description: "Come chiedere la cancellazione dell'account NoloTrack e dei dati collegati.",
  alternates: { canonical: "/eliminazione-account" },
};

export default async function EliminazioneAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ richiesta?: string }>;
}) {
  const { richiesta } = await searchParams;
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="max-w-3xl mx-auto px-6 py-16">
        <Link href="/" className="text-sm text-primary hover:underline">&larr; Torna al sito</Link>
        <h1 className="font-heading text-2xl font-bold mt-6 text-foreground">Eliminazione dell&apos;account</h1>

        {richiesta === "1" && (
          <div className="mt-6 rounded-2xl border border-emerald-400/40 bg-emerald-400/10 p-4 text-sm">
            Abbiamo ricevuto la tua richiesta: l&apos;account verrà cancellato entro 30 giorni. Puoi annullarla
            accedendo di nuovo e aprendo la pagina <strong>Il tuo account</strong>.
          </div>
        )}

        <div className="mt-8 glass-card rounded-2xl p-6 sm:p-8 space-y-6 text-sm leading-relaxed text-foreground/90">
          <section>
            <h2 className="text-base font-medium mb-2">Come chiedere la cancellazione</h2>
            <ol className="list-decimal pl-5 space-y-1">
              <li>Accedi a {siteConfig.nome} dal sito o dall&apos;app NoloTrack Autista.</li>
              <li>
                Apri <strong>Il tuo account</strong> (sul sito: l&apos;icona utente in alto o la tua email nel menu;
                nell&apos;app: <strong>Impostazioni</strong>).
              </li>
              <li>Premi <strong>Elimina account</strong> e conferma.</li>
            </ol>
            <p className="mt-2">
              Se non riesci ad accedere, scrivi a{" "}
              <a href={`mailto:${siteConfig.email}?subject=Cancellazione%20account%20NoloTrack`} className="text-primary hover:underline">
                {siteConfig.email}
              </a>{" "}
              dall&apos;indirizzo email del tuo account.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium mb-2">Cosa viene eliminato</h2>
            <p>
              Entro 30 giorni dalla richiesta eliminiamo il tuo accesso e tutti i dati collegati: corse, turni, spese,
              rifornimenti, foto e documenti allegati, dispositivi registrati per le notifiche e collegamenti a
              WhatsApp e Telegram.
            </p>
          </section>

          <section>
            <h2 className="text-base font-medium mb-2">Cosa conserviamo e per quanto</h2>
            <p>
              I fogli di servizio elettronici del servizio NCC devono essere conservati per obbligo di legge
              (Decreto MIT del 20 novembre 2026). Restano nel sistema con targa, nome del conducente e del cliente
              sostituiti da pseudonimi; il tuo profilo viene anonimizzato e l&apos;accesso disattivato. I dati in chiaro
              riservati agli organi di controllo vengono cancellati alla scadenza del periodo di conservazione
              stabilito dal titolare.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
