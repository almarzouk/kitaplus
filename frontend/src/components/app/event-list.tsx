"use client";

import { Trash2 } from "lucide-react";
import { ActionDialog } from "@/components/app/form";
import { ToneBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { fmtMonthLong, fmtTime, fmtWeekday, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { berlinDay } from "@/lib/opening";
import type { EventItem } from "@/lib/types";

export function EventList({ events, onDelete }: { events: EventItem[]; onDelete?: (id: number) => Promise<unknown> }) {
  const t = useT();
  const today = todayIso();
  const byMonth = new Map<string, EventItem[]>();
  for (const e of events) {
    const k = berlinDay(e.starts_at).slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
  }
  return (
    <div className="space-y-8">
      {[...byMonth.entries()].map(([month, list]) => (
        <section key={month} aria-labelledby={`m-${month}`}>
          <h2 id={`m-${month}`} className="mb-3 text-xl font-extrabold tracking-tight">
            {fmtMonthLong(month)}
          </h2>
          <ul className="space-y-2">
            {list.map((e) => {
              const past = berlinDay(e.starts_at) < today;
              return (
                <li key={e.id} className={`flex items-center gap-4 rounded-2xl p-4 ${past ? "bg-secondary" : "bg-card shadow-[var(--shadow-card)]"}`}>
                  <div className={`grid h-16 w-14 shrink-0 place-items-center content-center rounded-[28px_28px_9px_9px] pt-1 ${e.closed_day ? "bg-glow text-glow-ink" : past ? "bg-white text-ink" : "bg-sun text-ink"}`}>
                    <span className="text-[12px] leading-tight font-semibold">{fmtWeekday(berlinDay(e.starts_at))}</span>
                    <span className="text-2xl leading-none font-extrabold">{Number(berlinDay(e.starts_at).slice(8))}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{e.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {e.closed_day ? t("Kita geschlossen", "Kita closed") : `${fmtTime(e.starts_at)}${e.ends_at ? ` ${t("bis", "to")} ${fmtTime(e.ends_at)}` : ""}`}
                      {e.location && `, ${e.location}`}
                      <span className="sm:hidden">, {e.group ?? e.facility}</span>
                    </p>
                  </div>
                  <span className="hidden sm:block">
                    <ToneBadge tone={e.group ? "promo" : "neutral"}>{e.group ?? e.facility}</ToneBadge>
                  </span>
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

