import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import transferRoma from "./images/transfer-roma.webp";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { siteConfig, telHref, waHref } from "@/lib/site-config";
import {
  Car, MapPin, Phone, EnvelopeSimple, WhatsappLogo, Airplane, Briefcase, Clock,
} from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = {
  title: `${siteConfig.nome} — NCC a Roma con Marco Camelin`,
  description: `Servizio di Noleggio Con Conducente (NCC) a ${siteConfig.citta}. Transfer aeroportuali, eventi e spostamenti business su prenotazione diretta.`,
  metadataBase: new URL(siteConfig.url),
  alternates: { canonical: "/" },
  openGraph: {
    title: `${siteConfig.nome} — NCC a Roma`,
    description: `Servizio di Noleggio Con Conducente a ${siteConfig.citta}.`,
    url: siteConfig.url,
    siteName: siteConfig.nome,
    locale: "it_IT",
    type: "website",
  },
};

const servizi = [
  { icon: Airplane, titolo: "Transfer aeroportuali", desc: "Fiumicino (FCO) e Ciampino (CIA), puntualità garantita." },
  { icon: Briefcase, titolo: "Spostamenti business", desc: "Trasferimenti per lavoro, meeting ed eventi." },
  { icon: Clock, titolo: "Servizio su prenotazione", desc: "Corse organizzate in anticipo, nessuna corsa a chiamata estemporanea." },
];

export default function HomePage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: siteConfig.nome,
    description: "Servizio di Noleggio Con Conducente (NCC)",
    areaServed: siteConfig.citta,
    url: siteConfig.url,
    ...(siteConfig.telefono ? { telephone: siteConfig.telefono } : {}),
    ...(siteConfig.email ? { email: siteConfig.email } : {}),
    address: { "@type": "PostalAddress", addressLocality: siteConfig.citta, addressCountry: "IT" },
  };

  return (
    <div className="public-shell flex min-h-dvh flex-col bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="border-b border-border-subtle bg-sidebar/80">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
          <span className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
            <span className="brand-mark"><Car size={18} weight="fill" aria-hidden /></span>
            {siteConfig.nome}
          </span>
          <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10 px-4")}>
            Area riservata
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-7xl items-center gap-8 px-6 py-10 lg:grid-cols-[5fr_6fr] lg:gap-10 lg:py-14">
          <div className="space-y-5 lg:space-y-7">
            <h1 className="font-display text-[clamp(2.5rem,5.2vw,5rem)] leading-[0.98] tracking-tight">
              Noleggio con conducente
              <span className="mt-2 block text-[0.68em]">a {siteConfig.citta}</span>
            </h1>
            <p className="max-w-md text-base leading-relaxed text-on-surface-variant sm:text-lg">
              Transfer aeroportuali, spostamenti business ed eventi. Corse organizzate su richiesta.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <a href={`mailto:${siteConfig.email}`} className={cn(buttonVariants(), "min-h-12 gap-2 px-5 font-semibold")}>
                <EnvelopeSimple aria-hidden size={18} />
                Scrivici per prenotare
              </a>
              <a href="#servizi" className="rounded-sm text-sm font-semibold text-primary underline underline-offset-4">
                Scopri i servizi
              </a>
            </div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-border-subtle bg-surface-container ring-4 ring-primary/8">
            <Image
              src={transferRoma}
              alt="Berlina scura in una strada dell’EUR, a Roma"
              fill
              sizes="(min-width: 1280px) 650px, (min-width: 1024px) 55vw, 100vw"
              className="object-cover"
              fetchPriority="high"
            />
          </div>
        </section>

        <section id="servizi" aria-label="Servizi" className="mx-auto max-w-7xl scroll-mt-6 px-6 pb-10 lg:pb-14">
          <div className="grid gap-3 sm:grid-cols-3">
            {servizi.map(({ icon: Icon, titolo, desc }) => (
              <div key={titolo} className="glass-card flex items-start gap-4 rounded-xl p-5">
                <Icon size={29} className="shrink-0 text-primary" aria-hidden />
                <div>
                  <h2 className="font-semibold">{titolo}</h2>
                  <p className="mt-1 text-sm leading-relaxed text-on-surface-variant">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 pb-16">
          <div className="glass-card rounded-2xl p-6 sm:p-8">
            <h2 className="font-heading text-lg font-bold text-foreground">Come prenotare</h2>
            <p className="text-sm text-on-surface-variant mt-1 max-w-2xl">
              Le corse si organizzano solo su richiesta diretta: nessuna registrazione o
              prenotazione automatica online. Contattaci telefonicamente, via email o su
              WhatsApp e concorderemo insieme data, orario e tratta.
            </p>

            <div className="mt-5 flex flex-wrap gap-3">
              {siteConfig.telefono && (
                <a href={telHref(siteConfig.telefono)} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  <Phone size={16} weight="fill" className="mr-1.5" />
                  {siteConfig.telefono}
                </a>
              )}
              {siteConfig.whatsapp && (
                <a
                  href={waHref(siteConfig.whatsapp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  <WhatsappLogo size={16} weight="fill" className="mr-1.5" />
                  WhatsApp
                </a>
              )}
              <a href={`mailto:${siteConfig.email}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                <EnvelopeSimple size={16} weight="fill" className="mr-1.5" />
                {siteConfig.email}
              </a>
            </div>

            <div className="mt-5 flex items-center gap-2 text-xs text-on-surface-variant">
              <MapPin size={14} />
              <span>Zona di servizio: {siteConfig.citta}</span>
            </div>
            {siteConfig.licenzaNcc && (
              <p className="mt-1 text-xs text-on-surface-variant">
                Licenza NCC n. {siteConfig.licenzaNcc}
              </p>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-border-subtle bg-sidebar/70">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
          <span>© {new Date().getFullYear()} {siteConfig.nome} — {siteConfig.titolare}</span>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/termini" className="hover:text-foreground">Termini</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
