"use client";

import { CheckCircle2, Plus, UtensilsCrossed } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { COURSES, MealWeek, WeekNav, addDays, mondayOf } from "@/components/app/meal-week";
import { PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { fmtDate, fmtWeekday, todayIso } from "@/lib/format";
import { isDay, openDay } from "@/lib/opening";
import { useLocale, useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { MealPlan } from "@/lib/types";

function AddItem({ plan, week, onDone }: { plan: MealPlan; week: string; onDone: () => void }) {
  const t = useT();
  const { locale } = useLocale();
  const allergens = useApi<{ code: string; name_de: string; name_en: string }[]>("/allergens", undefined, { staleTime: Infinity });
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [veg, setVeg] = useState(false);
  const add = useAction((b: Record<string, unknown>) => api(`/meal-plans/${plan.id}/items`, { method: "POST", body: b }), {
    success: t("Gericht hinzugefügt", "Dish added"),
    onSuccess: () => {
      setOpen(false);
      setCodes([]);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus /> {t("Gericht", "Dish")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Gericht hinzufügen", "Add dish")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            add.mutate({ day: f.get("day"), course: f.get("course"), title: f.get("title"), vegetarian: veg, allergen_codes: codes });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Tag", "Day")} htmlFor="mi-day">
              <select id="mi-day" name="day" className={selectClass}>
                {[0, 1, 2, 3, 4].map((i) => {
                  const d = addDays(week, i);
                  return (
                    <option key={d} value={d}>
                      {fmtWeekday(d)} {fmtDate(d)}
                    </option>
                  );
                })}
              </select>
            </Field>
            <Field label={t("Mahlzeit", "Meal")} htmlFor="mi-course">
              <select id="mi-course" name="course" className={selectClass} defaultValue="mittag">
                {COURSES.map(([k, de, en]) => (
                  <option key={k} value={k}>
                    {t(de, en)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Gericht", "Dish")} htmlFor="mi-title" required>
            <Input id="mi-title" name="title" required maxLength={150} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={veg} onCheckedChange={(v) => setVeg(v === true)} /> {t("Vegetarisch", "Vegetarian")}
          </label>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("Allergene (LMIV)", "Allergens (EU 1169/2011)")}</legend>
            <div className="grid grid-cols-2 gap-1.5 text-sm">
              {(allergens.data ?? []).map((a) => (
                <label key={a.code} className="flex items-center gap-2">
                  <Checkbox checked={codes.includes(a.code)} onCheckedChange={(v) => setCodes((c) => (v === true ? [...c, a.code] : c.filter((x) => x !== a.code)))} />
                  <span>
                    <b>{a.code}</b> {locale === "en" ? a.name_en : a.name_de}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <DialogFooter>
            <SubmitButton pending={add.isPending}>{t("Hinzufügen", "Add")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Plan() {
  const t = useT();
  const me = useSession();
  const { facility } = useFacility();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = sp.get("woche");
  const week = mondayOf(isDay(asked) ? asked : openDay(todayIso(), 1));
  const setWeek = (w: string) => router.replace(`${pathname}?woche=${w}`, { scroll: false });
  const editable = can(me, "meals.write");
  const q = useApi<MealPlan | null>("/meal-plans", { week, facility_id: facility?.id });
  const refetch = () => void q.refetch();
  const createPlan = useAction(() => api("/meal-plans", { method: "POST", body: { facility_id: facility?.id, week_start: week } }), { onSuccess: refetch });
  const publish = useAction((id: number) => api(`/meal-plans/${id}/publish`, { method: "POST" }), { success: t("Für Eltern veröffentlicht", "Published to parents"), onSuccess: refetch });
  const del = useAction((id: number) => api(`/meal-items/${id}`, { method: "DELETE" }), { onSuccess: refetch });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <WeekNav week={week} onChange={setWeek} />
        {editable && q.data && (
          <div className="flex items-center gap-2">
            <AddItem plan={q.data} week={week} onDone={refetch} />
            {q.data.published ? (
              <ToneBadge tone="success">
                <CheckCircle2 className="size-3.5" aria-hidden /> {t("Veröffentlicht", "Published")}
              </ToneBadge>
            ) : (
              <Button onClick={() => publish.mutate(q.data!.id)} disabled={publish.isPending}>
                {t("Veröffentlichen", "Publish")}
              </Button>
            )}
          </div>
        )}
      </div>
      <QueryView
        query={q}
        isEmpty={(p) => p === null}
        empty={
          <EmptyState
            icon={UtensilsCrossed}
            title={t("Für diese Woche gibt es noch keinen Speiseplan", "No meal plan for this week yet")}
            action={
              editable && (
                <Button onClick={() => createPlan.mutate()} disabled={createPlan.isPending}>
                  <Plus /> {t("Speiseplan anlegen", "Create meal plan")}
                </Button>
              )
            }
          />
        }
      >
        {(p) => <MealWeek plan={p!} week={week} onDelete={editable ? (i) => del.mutate(i.id) : undefined} />}
      </QueryView>
    </>
  );
}

interface Kitchen {
  day: string;
  total: number;
  by_group: { group: string; count: number }[];
  allergies: { child: string; group: string; allergies: string }[];
}

function KitchenList() {
  const t = useT();
  const [day, setDay] = useState(todayIso());
  const q = useApi<Kitchen>("/meal-kitchen", { day });
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <label htmlFor="k-day" className="text-sm font-medium">
          {t("Tag", "Day")}
        </label>
        <Input id="k-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
      </div>
      <QueryView query={q}>
        {(k) => (
          <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
            <Panel title={t("Mittagessen bestellt", "Lunches ordered")}>
              <p className="text-4xl font-extrabold tabular">{k.total}</p>
              <ul className="mt-4 divide-y text-sm">
                {k.by_group.map((g) => (
                  <li key={g.group} className="flex justify-between py-2">
                    <span>{g.group}</span>
                    <span className="font-semibold tabular">{g.count}</span>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title={t("Allergien und Unverträglichkeiten", "Allergies and intolerances")} description={t("Nur Kinder mit Bestellung an diesem Tag. Namen gekürzt.", "Only children with an order on this day. Names shortened.")}>
              {k.allergies.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("Keine", "None")}</p>
              ) : (
                <ul className="divide-y text-sm">
                  {k.allergies.map((a, i) => (
                    <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="font-semibold">
                        {a.child} <span className="font-normal text-muted-foreground">· {a.group}</span>
                      </span>
                      <span className="text-destructive">{a.allergies}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}
      </QueryView>
    </>
  );
}

function Meals() {
  const t = useT();
  const me = useSession();
  const tabs = [{ value: "plan", label: t("Wochenplan", "Weekly plan") }, ...(can(me, "meals.write") ? [{ value: "kueche", label: t("Küchenliste", "Kitchen list") }] : [])];
  const tab = useTab(tabs.map((x) => x.value));
  return (
    <>
      <PageHeader title={t("Speiseplan", "Meal plan")} description={t("Gerichte mit Kennzeichnung der 14 Hauptallergene.", "Dishes labelled with the 14 major allergens.")} />
      {tabs.length > 1 && <UrlTabs tabs={tabs} current={tab} />}
      {tab === "plan" ? <Plan /> : <KitchenList />}
    </>
  );
}

export default function MealsPage() {
  return (
    <Suspense>
      <Meals />
    </Suspense>
  );
}
