"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { useAction } from "@/components/app/form";
import { MealWeek, WeekNav, mondayOf } from "@/components/app/meal-week";
import { PageHeader, Panel } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { api } from "@/lib/api";
import { fmtDate, fmtWeekday, todayIso } from "@/lib/format";
import { openDay } from "@/lib/opening";
import { useT } from "@/lib/i18n";
import type { MealPlan } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Kid {
  id: number;
  facility_id: number;
  first_name: string;
}
interface Orders {
  child_id: number;
  cutoff: string;
  days: { day: string; status: string; changeable: boolean }[];
}

function OrderList({ kid }: { kid: Kid }) {
  const t = useT();
  const q = useQuery({ queryKey: ["meal-orders", kid.id], queryFn: () => api<Orders>("/meal-orders", { query: { child_id: kid.id } }) });
  const set = useAction((v: { day: string; status: string }) => api("/meal-orders", { method: "PUT", body: { child_id: kid.id, ...v } }), { invalidate: [["meal-orders", kid.id]] });
  return (
    <Panel title={`${t("Mittagessen für", "Lunch for")} ${kid.first_name}`} description={q.data && t(`Änderungen bis ${q.data.cutoff} Uhr am selben Tag`, `Changes until ${q.data.cutoff} on the same day`)}>
      <QueryView query={q} isEmpty={(o) => o.days.length === 0} empty={<EmptyState title={t("Kein Mittagessen gebucht", "No lunch booked")} />}>
        {(o) => (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {o.days.map((d) => {
              const on = d.status === "ordered";
              return (
                <li key={d.day}>
                  <button
                    type="button"
                    disabled={!d.changeable || set.isPending}
                    aria-pressed={on}
                    onClick={() => set.mutate({ day: d.day, status: on ? "cancelled" : "ordered" })}
                    className={cn("flex w-full flex-col items-center rounded-xl border p-2.5 text-sm transition-colors disabled:cursor-not-allowed", on ? "border-success/40 bg-success-soft text-success" : "bg-card text-muted-foreground", d.changeable && "hover:border-primary")}
                  >
                    <span className="font-bold">{fmtWeekday(d.day)} {fmtDate(d.day).slice(0, 6)}</span>
                    <span className="flex items-center gap-1 text-xs">
                      {!d.changeable && <Lock className="size-3" aria-hidden />}
                      {on ? t("bestellt", "ordered") : t("abbestellt", "cancelled")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </QueryView>
    </Panel>
  );
}

export default function ParentMeals() {
  const t = useT();
  const kids = useQuery({ queryKey: ["parent-overview"], queryFn: () => api<{ children: Kid[] }>("/parent/overview") });
  const [week, setWeek] = useState(mondayOf(openDay(todayIso(), 1)));
  const facility = kids.data?.children[0]?.facility_id;
  const plan = useQuery({ queryKey: ["meal-plan", facility, week], queryFn: () => api<MealPlan | null>("/meal-plans", { query: { facility_id: facility, week } }), enabled: !!facility });
  if (kids.isPending) return <LoadingState />;
  return (
    <>
      <PageHeader title={t("Essen", "Meals")} description={t("Speiseplan mit Allergenen. Bei Krankmeldung wird das Essen automatisch abbestellt.", "Meal plan with allergens. Lunch is cancelled automatically when you report sickness.")} />
      <div className="space-y-6">
        {(kids.data?.children ?? []).map((k) => <OrderList key={k.id} kid={k} />)}
        <section aria-labelledby="h-plan">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="h-plan" className="font-bold">{t("Speiseplan", "Meal plan")}</h2>
            <WeekNav week={week} onChange={setWeek} />
          </div>
          <QueryView query={plan} isEmpty={(p) => p === null} empty={<EmptyState icon={UtensilsCrossed} title={t("Der Speiseplan für diese Woche ist noch nicht veröffentlicht", "The meal plan for this week is not published yet")} />}>
            {(p) => <MealWeek plan={p!} week={week} />}
          </QueryView>
        </section>
      </div>
    </>
  );
}
