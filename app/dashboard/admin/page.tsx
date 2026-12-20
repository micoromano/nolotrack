import Link from "next/link";
import { Users, Shield, Trash, ArrowRight } from "@phosphor-icons/react/dist/ssr";

export default function AdminPage() {
  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center px-4 md:px-10">
        <div>
          <h1 className="font-heading text-lg font-bold text-primary">Amministrazione</h1>
          <p className="text-xs text-on-surface-variant">Gestione utenti e permessi</p>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1480px] gap-3 px-4 py-6 lg:grid-cols-2 xl:grid-cols-3 md:px-8">
        <Link
          href="/dashboard/admin/utenti"
          className="glass-card group flex min-h-28 items-center gap-3 rounded-xl p-4 transition-colors hover:border-primary/55 hover:bg-surface-container sm:p-5"
        >
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/14 text-primary">
            <Users size={20} weight="fill" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Autisti</p>
            <p className="text-xs text-on-surface-variant">Invita e gestisci gli autisti</p>
          </div>
          <ArrowRight size={17} aria-hidden className="ml-auto shrink-0 text-primary" />
        </Link>
        <Link
          href="/dashboard/admin/ruoli"
          className="glass-card group flex min-h-28 items-center gap-3 rounded-xl p-4 transition-colors hover:border-primary/55 hover:bg-surface-container sm:p-5"
        >
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/14 text-primary">
            <Shield size={20} weight="fill" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Ruoli e permessi</p>
            <p className="text-xs text-on-surface-variant">Configura accessi per sezione</p>
          </div>
          <ArrowRight size={17} aria-hidden className="ml-auto shrink-0 text-primary" />
        </Link>
        <Link
          href="/dashboard/admin/cancellazioni"
          className="glass-card group flex min-h-28 items-center gap-3 rounded-xl p-4 transition-colors hover:border-primary/55 hover:bg-surface-container sm:p-5"
        >
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-error/12 text-error">
            <Trash size={20} weight="fill" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Cancellazioni account</p>
            <p className="text-xs text-on-surface-variant">Richieste da eseguire entro 30 giorni</p>
          </div>
          <ArrowRight size={17} aria-hidden className="ml-auto shrink-0 text-primary" />
        </Link>
      </div>
    </div>
  );
}
