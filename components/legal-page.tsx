import Link from "next/link";
import type { ReactNode } from "react";
import { Car } from "@phosphor-icons/react/dist/ssr";

type VoceIndice = { id: string; titolo: string };

export function LegalPage({
  titolo,
  indice,
  aggiornato,
  avviso,
  children,
}: {
  titolo: string;
  indice: VoceIndice[];
  aggiornato?: string;
  avviso?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="public-shell mx-auto w-full max-w-6xl px-5 py-8 sm:px-6 sm:py-12">
      <Link href="/" className="inline-flex items-center gap-2.5 rounded-lg text-sm font-semibold text-primary hover:underline">
        <span className="brand-mark"><Car size={17} weight="fill" aria-hidden /></span>
        Torna al sito
      </Link>
      <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-5xl">{titolo}</h1>
      {aggiornato && <p className="mt-2 text-sm text-on-surface-variant">Ultimo aggiornamento: {aggiornato}</p>}
      {avviso}
      <div className="mt-8 grid items-start gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="In questa pagina" className="glass-card rounded-xl p-4 md:sticky md:top-6">
          <h2 className="text-sm font-semibold">In questa pagina</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {indice.map(({ id, titolo }) => (
              <li key={id}><a href={`#${id}`} className="rounded-sm text-primary hover:underline">{titolo}</a></li>
            ))}
          </ul>
        </nav>
        <div className="glass-card space-y-6 rounded-xl p-5 text-sm leading-relaxed sm:p-8 [&>section]:scroll-mt-6 [&>section+section]:border-t [&>section+section]:border-border-subtle [&>section+section]:pt-6">
          {children}
        </div>
      </div>
    </main>
  );
}
