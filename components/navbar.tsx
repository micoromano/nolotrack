"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  House, Clock, Car, Wallet, Receipt, FileText, SignOut,
  GasPump, Money, PaperPlaneTilt, CalendarBlank, Users, WhatsappLogo, ClipboardText, UserCircle,
} from "@phosphor-icons/react";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { Permessi } from "@/lib/permessi";
import PushSubscribe from "@/components/push-subscribe";
import { cn } from "@/lib/utils";
import { useTheme } from "next-themes";

interface VoceNav {
  href: string;
  label: string;
  icon: PhosphorIcon;
  sezione: string;
}

const vociDesktop: VoceNav[] = [
  { href: "/dashboard",            label: "Home",       icon: House,     sezione: "home" },
  { href: "/dashboard/agenda",     label: "Agenda",     icon: CalendarBlank,  sezione: "agenda" },
  { href: "/dashboard/corse",      label: "Corse",      icon: Car, sezione: "corse" },
  { href: "/dashboard/turni",      label: "Turni",      icon: Clock,     sezione: "turni" },
  { href: "/dashboard/fdse",       label: "FDSE",       icon: ClipboardText,    sezione: "fdse" },
  { href: "/dashboard/cassa",      label: "Cassa",      icon: Wallet,   sezione: "cassa" },
  { href: "/dashboard/spese",      label: "Spese",      icon: Receipt,    sezione: "spese" },
  { href: "/dashboard/carburante", label: "Carburante", icon: GasPump,  sezione: "carburante" },
  { href: "/dashboard/stipendio",  label: "Stipendio",  icon: Money,   sezione: "stipendio" },
  { href: "/dashboard/report",     label: "Report",     icon: FileText,  sezione: "report" },
  { href: "/dashboard/invia",      label: "Invia",      icon: PaperPlaneTilt,    sezione: "invia" },
  { href: "/dashboard/whatsapp",   label: "WhatsApp",   icon: WhatsappLogo, sezione: "whatsapp" },
  { href: "/dashboard/admin",      label: "Admin",      icon: Users,   sezione: "admin" },
];


export default function NavBar({ userEmail, permessi }: { userEmail: string; permessi: Permessi }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const { theme, setTheme } = useTheme();

  async function esci() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const isActive = (href: string) =>
    href === "/dashboard" ? pathname === href : pathname.startsWith(href);

  const vociVisibili = vociDesktop.filter(v => permessi[v.sezione]?.can_view !== false);

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden sm:flex fixed left-0 top-0 bottom-0 w-44 md:w-56 bg-sidebar border-r border-border-subtle flex-col z-40">
        <Link href="/dashboard" className="mx-3 flex h-16 shrink-0 items-center rounded-sm px-2 text-xl font-extrabold tracking-tight text-primary">
          NoloTrack
        </Link>

        <nav aria-label="Navigazione principale" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-1">
          {vociVisibili.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/15 text-primary"
                    : "text-on-surface-variant hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon size={18} aria-hidden className="shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle p-3 shrink-0 space-y-1">
          <div className="px-1 pb-2">
            <select
              aria-label="Tema"
              value={theme ?? "dark"}
              onChange={(e) => setTheme(e.target.value)}
              className="w-full bg-surface-container border border-border-subtle text-xs text-on-surface-variant px-2 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="dark">Scuro</option>
              <option value="light">Chiaro</option>
              <option value="system">Sistema</option>
            </select>
          </div>
          <Link
            href="/dashboard/account"
            className="flex items-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground px-1 truncate"
            title="Il tuo account"
          >
            <UserCircle size={14} weight={pathname.startsWith("/dashboard/account") ? "fill" : "regular"} className="shrink-0" />
            <span className="truncate">{userEmail}</span>
          </Link>
          <PushSubscribe />
          <button
            onClick={esci}
            className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-on-surface-variant hover:text-error hover:bg-error-container/10 transition-colors rounded-lg"
          >
            <SignOut size={13} weight="bold" />
            Disconnetti
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sm:hidden fixed top-0 left-0 right-0 z-40 h-12 bg-surface-container-lowest/80 backdrop-blur-xl border-b border-border-subtle flex items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-primary-container rounded flex items-center justify-center">
            <Car size={13} weight="fill" className="text-on-primary-container" />
          </div>
          <span className="font-heading font-black text-primary text-base">NoloTrack</span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={theme ?? "dark"}
            onChange={(e) => setTheme(e.target.value)}
            className="bg-transparent text-on-surface-variant text-xs border-none focus:outline-none"
          >
            <option value="dark">🌙</option>
            <option value="light">☀️</option>
            <option value="system">💻</option>
          </select>
          <Link href="/dashboard/account" className="text-on-surface-variant p-1" aria-label="Il tuo account">
            <UserCircle size={18} weight={pathname.startsWith("/dashboard/account") ? "fill" : "bold"} />
          </Link>
          <button onClick={esci} aria-label="Disconnetti" className="text-on-surface-variant p-1">
            <SignOut size={18} weight="bold" />
          </button>
        </div>
      </header>

      {/* Mobile bottom tabs */}
      <nav aria-label="Navigazione principale" className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container-lowest/90 backdrop-blur-xl border-t border-border-subtle safe-area-bottom">
        <div className="flex h-16 overflow-x-auto scrollbar-none">
          {vociVisibili.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 transition-all relative pt-1 shrink-0 w-16",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {active && (
                  <span className="absolute top-0 left-4 right-4 h-0.5 bg-primary rounded-b" />
                )}
                <span className={cn(
                  "flex items-center justify-center w-9 h-9 rounded-xl transition-all",
                  active && "bg-primary/15 text-primary"
                )}>
                  <Icon size={20} aria-hidden />
                </span>
                <span className={cn("text-[10px] font-semibold leading-none", active ? "text-primary" : "text-muted-foreground")}>
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
