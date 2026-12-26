"use client";

import { useT } from "@/lib/i18n";
import type { ConsentForm } from "@/lib/types";
import { GROUP_COLOR } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function GroupDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block h-4 w-3 shrink-0 rounded-[6px_6px_2px_2px] bg-[var(--paper,var(--primary))]", GROUP_COLOR[color], className)} aria-hidden />;
}

export function GroupChip({ group }: { group: { name: string; color: string } | null }) {
  if (!group) return <span className="text-muted-foreground">–</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-[7px] bg-[color-mix(in_oklab,var(--paper,var(--primary))_18%,white)] py-0.5 pr-2 pl-1.5 text-[13px] leading-5 font-semibold text-ink", GROUP_COLOR[group.color])}>
      <GroupDot color={group.color} className="h-3.5 w-2.5" />
      {group.name}
    </span>
  );
}

export const KIND = { ausflug: ["Ausflug", "Trip"], foto: ["Fotos", "Photos"], sonstiges: ["Sonstiges", "Other"] } as const;

export function ConsentBar({ s }: { s: NonNullable<ConsentForm["stats"]> }) {
  const t = useT();
  const pct = (n: number) => `${(n / Math.max(1, s.total)) * 100}%`;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-[5px] bg-muted" role="img" aria-label={`${s.yes} ${t("ja", "yes")}, ${s.no} ${t("nein", "no")}, ${s.missing} ${t("offen", "open")}`}>
        <span className="bg-success" style={{ width: pct(s.yes) }} />
        <span className="bg-destructive" style={{ width: pct(s.no) }} />
      </div>
      <p className="mt-1.5 flex gap-3 text-xs text-muted-foreground">
        <span className="text-success">✓ {s.yes}</span>
        <span className="text-destructive">✕ {s.no}</span>
        <span>
          {s.missing} {t("ausstehend", "pending")}
        </span>
      </p>
    </div>
  );
}
