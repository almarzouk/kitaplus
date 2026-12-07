"use client";

import { Trash2 } from "lucide-react";
import { ActionDialog } from "@/components/app/form";
import { ToneBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { fmtMonth, fmtTime, fmtWeekday, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { EventItem } from "@/lib/types";

export function EventList({ events, onDelete }: { events: EventItem[]; onDelete?: (id: number) => Promise<unknown> }) {
  const t = useT();
  const today = todayIso();
  const byMonth = new Map<string, EventItem[]>();
  for (const e of events) {
    const k = e.starts_at.slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
  }
  return (
    <div className="space-y-8">
      {[...byMonth.entries()].map(([month, list]) => (
        <section key={month} aria-labelledby={`m-${month}`}>
          <h2 id={`m-${month}`} className="mb-3 text-sm font-bold tracking-wide text-muted-foreground uppercase">
            {fmtMonth(month)}
          </h2>
          <ul className="space-y-2">
            {list.map((e) => {
              const past = e.starts_at.slice(0, 10) < today;
              return (
                <li key={e.id} className={`flex items-center gap-4 rounded-2xl border p-4 shadow-[var(--shadow-card)] ${past ? "bg-muted/50" : "bg-card"}`}>
                  <div className={`grid w-14 shrink-0 place-items-center rounded-xl py-1.5 ${e.closed_day ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary"}`}>
                    <span className="text-[11px] font-bold uppercase">{fmtWeekday(e.starts_at)}</span>
                    <span className="text-2xl leading-none font-extrabold">{e.starts_at.slice(8, 10)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{e.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {e.closed_day ? t("Kita geschlossen", "Kita closed") : `${fmtTime(e.starts_at)}${e.ends_at ? ` – ${fmtTime(e.ends_at)}` : ""}`}
                      {e.location && ` · ${e.location}`}
                    </p>
                  </div>
                  <ToneBadge tone={e.group ? "promo" : "neutral"}>{e.group ?? e.facility}</ToneBadge>
                  {onDelete && !past && (
                    <ActionDialog
                      title={t(`„${e.title}“ löschen?`, `Delete "${e.title}"?`)}
                      confirmLabel={t("Löschen", "Delete")}
                      destructive
                      onConfirm={() => onDelete(e.id)}
                      trigger={
                        <Button variant="ghost" size="icon" aria-label={t(`${e.title} löschen`, `Delete ${e.title}`)}>
                          <Trash2 />
                        </Button>
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

