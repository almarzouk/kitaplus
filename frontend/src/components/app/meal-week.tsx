"use client";

import { ChevronLeft, ChevronRight, Leaf, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtWeekday } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { holiday } from "@/lib/opening";
import type { MealItem, MealPlan } from "@/lib/types";

export const COURSES = [
  ["fruehstueck", "Frühstück", "Breakfast"],
  ["mittag", "Mittagessen", "Lunch"],
  ["snack", "Nachmittagssnack", "Afternoon snack"],
] as const;

export function mondayOf(iso: string) {
  const d = new Date(iso + "T12:00:00Z");
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function WeekNav({ week, onChange }: { week: string; onChange: (w: string) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon" onClick={() => onChange(addDays(week, -7))} aria-label={t("Vorige Woche", "Previous week")}>
        <ChevronLeft />
      </Button>
      <span className="min-w-44 text-center text-sm font-semibold tabular">
        {fmtDate(week)} – {fmtDate(addDays(week, 4))}
      </span>
      <Button variant="outline" size="icon" onClick={() => onChange(addDays(week, 7))} aria-label={t("Nächste Woche", "Next week")}>
        <ChevronRight />
      </Button>
    </div>
  );
}

export function MealWeek({ plan, week, onDelete }: { plan: MealPlan; week: string; onDelete?: (item: MealItem) => void }) {
  const t = useT();
  const { locale } = useLocale();
  const days = [0, 1, 2, 3, 4].map((i) => addDays(week, i));
  return (
    <div className="grid gap-3 md:grid-cols-5">
      {days.map((d) => {
        const closed = holiday(d);
        return (
          <section key={d} className="rounded-2xl bg-card p-4 shadow-[var(--shadow-card)]" aria-labelledby={`day-${d}`}>
            <h2 id={`day-${d}`} className="font-bold">
              {fmtWeekday(d)} <span className="font-medium text-muted-foreground">{fmtDate(d).slice(0, 6)}</span>
            </h2>
            <div className="mt-3 space-y-3">
              {COURSES.map(([course, de, en]) => {
                const items = plan.items.filter((i) => i.day === d && i.course === course);
                if (items.length === 0) return null;
                return (
                  <div key={course}>
                    <p className="text-[13px] font-bold text-sky-ink">{t(de, en)}</p>
                    {items.map((i) => (
                      <div key={i.id} className="group mt-1 text-sm">
                        <p className="flex items-start gap-1">
                          <span className="flex-1">{i.title}</span>
                          {i.vegetarian && <Leaf className="mt-0.5 size-3.5 shrink-0 text-success" aria-label={t("vegetarisch", "vegetarian")} />}
                          {onDelete && (
                            <button type="button" className="rounded p-0.5 text-muted-foreground hover:bg-destructive-soft hover:text-destructive" onClick={() => onDelete(i)} aria-label={t(`${i.title} entfernen`, `Remove ${i.title}`)}>
                              <X className="size-3.5" />
                            </button>
                          )}
                        </p>
                        {i.allergens.length > 0 && (
                          <p className="mt-0.5 flex flex-wrap gap-1">
                            {i.allergens.map((a) => (
                              <abbr key={a.code} title={locale === "en" ? a.name_en : a.name_de} className="rounded bg-muted px-1 text-[10px] font-bold no-underline">
                                {a.code}
                              </abbr>
                            ))}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
              {plan.items.every((i) => i.day !== d) && <p className="text-sm text-muted-foreground">{closed ? t(`Geschlossen: ${closed.de}`, `Closed: ${closed.en}`) : t("Kein Eintrag", "No entry")}</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
