"use client";

import { useT } from "@/lib/i18n";
import type { ConsentForm } from "@/lib/types";
import { GROUP_COLOR } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function GroupDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full ring-2", GROUP_COLOR[color] ?? "bg-muted ring-border", className)} aria-hidden />;
}

export function GroupChip({ group }: { group: { name: string; color: string } | null }) {
  if (!group) return <span className="text-muted-foreground">–</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1", GROUP_COLOR[group.color] ?? "bg-muted ring-border")}>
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
      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${s.yes} ${t("ja", "yes")}, ${s.no} ${t("nein", "no")}, ${s.missing} ${t("offen", "open")}`}>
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
