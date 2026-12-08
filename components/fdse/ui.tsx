import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { statoBadgeStyle, statoLabel } from "@/lib/fdse";
import type { StatoFdse } from "@/types";

export const inputClass =
  "w-full bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/60 px-3 py-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all disabled:opacity-60";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">{label}</label>
      {children}
      {hint && <p className="text-[11px] text-on-surface-variant/80">{hint}</p>}
    </div>
  );
}

export function SectionTitle({ icon: Icon, children }: { icon: ElementType; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-teal-400/15 text-teal-400">
        <Icon size={16} weight="fill" />
      </div>
      <h2 className="text-sm font-bold text-foreground uppercase tracking-wide">{children}</h2>
    </div>
  );
}

export function StatoBadge({ stato, className }: { stato: StatoFdse; className?: string }) {
  return (
    <span className={cn("inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-bold uppercase w-fit", statoBadgeStyle[stato], className)}>
      {statoLabel[stato]}
    </span>
  );
}

export function Riga({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 border-b border-border-subtle last:border-0">
      <span className="text-xs text-on-surface-variant uppercase tracking-wide shrink-0">{label}</span>
      <span className={cn("text-sm text-foreground text-right break-words min-w-0", mono && "font-mono")}>{children}</span>
    </div>
  );
}
