"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  House, Clock, Car, Wallet, Receipt, FileText, SignOut, List,
  GasPump, Money, PaperPlaneTilt, CalendarBlank, Users, WhatsappLogo, ClipboardText, UserCircle,
  type Icon,
} from "@phosphor-icons/react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import PushSubscribe from "@/components/push-subscribe";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Permessi } from "@/lib/permessi";

type Voce = { href: string; label: string; icon: Icon; sezione: string };

const gruppi: { titolo: string; voci: Voce[] }[] = [
  {
    titolo: "Operatività",
    voci: [
      { href: "/dashboard", label: "Home", icon: House, sezione: "home" },
      { href: "/dashboard/agenda", label: "Agenda", icon: CalendarBlank, sezione: "agenda" },
      { href: "/dashboard/corse", label: "Servizi", icon: Car, sezione: "corse" },
      { href: "/dashboard/turni", label: "Turni", icon: Clock, sezione: "turni" },
      { href: "/dashboard/fdse", label: "FDSE", icon: ClipboardText, sezione: "fdse" },
    ],
  },
  {
    titolo: "Contabilità",
    voci: [
      { href: "/dashboard/cassa", label: "Cassa", icon: Wallet, sezione: "cassa" },
      { href: "/dashboard/spese", label: "Spese", icon: Receipt, sezione: "spese" },
      { href: "/dashboard/carburante", label: "Carburante", icon: GasPump, sezione: "carburante" },
      { href: "/dashboard/stipendio", label: "Stipendio", icon: Money, sezione: "stipendio" },
      { href: "/dashboard/report", label: "Report", icon: FileText, sezione: "report" },
    ],
  },
  {
    titolo: "Gestione",
    voci: [
      { href: "/dashboard/invia", label: "Invia documenti", icon: PaperPlaneTilt, sezione: "invia" },
      { href: "/dashboard/whatsapp", label: "WhatsApp", icon: WhatsappLogo, sezione: "whatsapp" },
      { href: "/dashboard/admin", label: "Amministrazione", icon: Users, sezione: "admin" },
    ],
  },
];

const rapide = new Set(["home", "agenda", "corse"]);

export default function NavBar({ userEmail, permessi }: { userEmail: string; permessi: Permessi }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [menuAperto, setMenuAperto] = useState(false);

  async function esci() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
  const gruppiVisibili = gruppi
    .map(({ titolo, voci }) => ({ titolo, voci: voci.filter((voce) => permessi[voce.sezione]?.can_view !== false) }))
    .filter(({ voci }) => voci.length > 0);
  const vociRapide = gruppiVisibili.flatMap(({ voci }) => voci.filter(({ sezione }) => rapide.has(sezione)));
  const menuAttivo = !vociRapide.some(({ href }) => isActive(href));

  const linkGruppi = (onNavigate?: () => void) => gruppiVisibili.map(({ titolo, voci }) => (
    <div key={titolo} className="space-y-1">
      <p className="px-2 pt-1 text-[11px] font-semibold tracking-wide text-on-surface-variant">{titolo}</p>
      {voci.map(({ href, label, icon: Icona }) => {
        const attiva = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={attiva ? "page" : undefined}
            className={cn(
              "flex min-h-9 items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition-colors",
              attiva ? "border-primary/22 bg-primary/14 text-primary" : "border-transparent text-on-surface-variant hover:bg-muted hover:text-foreground",
            )}
          >
            <Icona size={17} aria-hidden className="shrink-0" />
            {label}
          </Link>
        );
      })}
    </div>
  ));

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-52 flex-col border-r border-sidebar-border bg-sidebar md:flex xl:w-60">
        <Link href="/dashboard" className="mx-3 flex h-[4.5rem] shrink-0 items-center gap-2.5 rounded-lg px-2 text-xl font-extrabold tracking-tight text-sidebar-foreground">
          <span className="brand-mark"><Car size={18} weight="fill" aria-hidden /></span>
          NoloTrack
        </Link>

        <nav aria-label="Navigazione principale" className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
          {linkGruppi()}
        </nav>

        <div className="shrink-0 space-y-1.5 border-t border-sidebar-border p-3">
          <Tema valore={theme} cambia={setTheme} className="w-full rounded-lg border border-border-subtle bg-surface-container px-2 py-1.5 text-xs" />
          <Link
            href="/dashboard/account"
            className="flex min-h-8 items-center gap-2 rounded-lg px-2 text-xs text-on-surface-variant hover:bg-muted"
            title="Il tuo account"
            aria-current={isActive("/dashboard/account") ? "page" : undefined}
          >
            <UserCircle size={17} className="shrink-0" aria-hidden />
            <span className="truncate">{userEmail}</span>
          </Link>
          <PushSubscribe />
          <button type="button" onClick={esci} className="flex min-h-8 w-full items-center gap-2 rounded-lg px-2 text-xs text-on-surface-variant hover:bg-error-container/15 hover:text-error">
            <SignOut size={15} aria-hidden /> Disconnetti
          </button>
        </div>
      </aside>

      <header className="mobile-topbar fixed inset-x-0 top-0 z-40 border-b border-sidebar-border bg-sidebar/95 backdrop-blur-md md:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 rounded-lg text-lg font-extrabold tracking-tight">
            <span className="brand-mark"><Car size={17} weight="fill" aria-hidden /></span>
            NoloTrack
          </Link>
          <div className="flex items-center gap-1">
            <Tema valore={theme} cambia={setTheme} className="min-h-10 max-w-20 rounded-lg border border-border-subtle bg-surface-container px-1.5 text-xs" />
            <Link href="/dashboard/account" className="grid size-10 place-items-center rounded-lg text-on-surface-variant hover:bg-muted" aria-label="Il tuo account">
              <UserCircle size={22} weight={isActive("/dashboard/account") ? "fill" : "regular"} aria-hidden />
            </Link>
            <button type="button" onClick={esci} aria-label="Disconnetti" className="grid size-10 place-items-center rounded-lg text-on-surface-variant hover:bg-muted">
              <SignOut size={19} aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <nav aria-label="Navigazione principale" className="mobile-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-sidebar-border bg-sidebar/98 backdrop-blur-md md:hidden">
        <div className="flex h-16 items-stretch px-2 py-1">
          {vociRapide.map(({ href, label, icon: Icona }) => (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={tabClasse(isActive(href))}>
              <Icona size={21} weight={isActive(href) ? "fill" : "regular"} aria-hidden />
              {label}
            </Link>
          ))}
          <Dialog open={menuAperto} onOpenChange={setMenuAperto}>
            <DialogTrigger className={tabClasse(menuAttivo)}>
              <List size={21} aria-hidden /> Menu
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-t-2xl rounded-b-none p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
              <div className="flex items-center justify-between gap-3">
                <DialogTitle className="text-xl font-bold tracking-tight">Menu</DialogTitle>
                <button type="button" onClick={() => setMenuAperto(false)} className="min-h-10 rounded-lg border border-border-subtle px-3 font-medium">Chiudi</button>
              </div>
              <nav aria-label="Tutte le sezioni" className="space-y-3">
                {linkGruppi(() => setMenuAperto(false))}
              </nav>
            </DialogContent>
          </Dialog>
        </div>
      </nav>
    </>
  );
}

function tabClasse(attiva: boolean) {
  return cn(
    "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-semibold",
    attiva ? "bg-primary/14 text-primary" : "text-on-surface-variant hover:bg-muted",
  );
}

function Tema({ valore, cambia, className }: { valore?: string; cambia: (tema: string) => void; className: string }) {
  return (
    <select aria-label="Tema" className={className} value={valore ?? "dark"} onChange={(e) => cambia(e.target.value)}>
      <option value="dark">Scuro</option>
      <option value="light">Chiaro</option>
      <option value="system">Sistema</option>
    </select>
  );
}
