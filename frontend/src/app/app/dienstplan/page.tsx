"use client";

import { AlertTriangle, CheckCircle2, UserPlus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { GroupDot } from "@/components/app/kita";
import { SubmitButton, selectClass, useAction } from "@/components/app/form";
import { WeekNav, addDays, mondayOf } from "@/components/app/meal-week";
import { PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtDate, fmtWeekday, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

interface Slot {
  hour: number;
  children: number;
  staff: number;
  required: number;
  ok: boolean;
}
interface Ratio {
  day: string;
  alerts: number;
  groups: {
    group_id: number;
    group: string;
    color: string;
    children_expected: number;
    ok: boolean;
    short_hours: number[];
    slots: Slot[];
    absent_staff: { shift_id: number; staff_id: number; name: string; reason: string; starts_at: string; ends_at: string }[];
  }[];
  available_substitutes: { id: number; name: string; position: string }[];
}
interface Shift {
  id: number;
  staff_id: number;
  staff: string;
  group_id: number;
  group: string;
  color: string;
  day: string;
  starts_at: string;
  ends_at: string;
  is_substitute: boolean;
  staff_absent: boolean;
}

const REASON: Record<string, [string, string]> = { krank: ["krank", "sick"], urlaub: ["Urlaub", "holiday"], fortbildung: ["Fortbildung", "training"] };

function Substitute({ shift, subs, onDone }: { shift: Ratio["groups"][number]["absent_staff"][number]; subs: Ratio["available_substitutes"]; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [staffId, setStaffId] = useState("");
  const assign = useAction(() => api(`/shifts/${shift.shift_id}/substitute`, { method: "POST", body: { staff_id: Number(staffId) } }), {
    success: t("Vertretung eingeplant", "Substitute scheduled"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus /> {t("Vertretung", "Substitute")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Vertretung einplanen", "Schedule substitute")}</DialogTitle>
          <DialogDescription>
            {t("Für", "For")} {shift.name}, {shift.starts_at}–{shift.ends_at}
          </DialogDescription>
        </DialogHeader>
        {subs.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Heute ist keine freie Fachkraft verfügbar.", "No free staff member is available today.")}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (staffId) assign.mutate();
            }}
          >
            <label htmlFor="sub" className="text-sm font-medium">
              {t("Freie Fachkraft", "Available staff")}
            </label>
            <select id="sub" className={cn(selectClass, "mt-1.5")} value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
              <option value="">{t("Bitte wählen", "Please choose")}</option>
              {subs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.position})
                </option>
              ))}
            </select>
            <DialogFooter className="mt-4">
              <SubmitButton pending={assign.isPending} disabled={!staffId}>
                {t("Einplanen", "Schedule")}
              </SubmitButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RatioCheck() {
  const t = useT();
  const me = useSession();
  const [day, setDay] = useState(todayIso());
  const q = useApi<Ratio>("/ratio-check", { date: day });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label htmlFor="r-day" className="text-sm font-medium">
          {t("Tag", "Day")}
        </label>
        <Input id="r-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-44" />
        {q.data &&
          (q.data.alerts > 0 ? (
            <ToneBadge tone="danger">
              <AlertTriangle className="size-3.5" aria-hidden /> {q.data.alerts} {t("Gruppen unterbesetzt", "groups understaffed")}
            </ToneBadge>
          ) : (
            <ToneBadge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden /> {t("Personalschlüssel eingehalten", "Ratio met")}
            </ToneBadge>
          ))}
      </div>
      <QueryView query={q} isEmpty={(r) => r.groups.length === 0} empty={<EmptyState title={t("Keine Gruppen", "No groups")} />}>
        {(r) => (
          <div className="grid gap-4 xl:grid-cols-2">
            {r.groups.map((g) => (
              <Panel
                key={g.group_id}
                title={
                  <span className="flex items-center gap-2">
                    <GroupDot color={g.color} /> {g.group}
                  </span>
                }
                description={`${g.children_expected} ${t("Kinder erwartet", "children expected")}`}
                actions={g.ok ? <ToneBadge tone="success">OK</ToneBadge> : <ToneBadge tone="danger">{t("Unterbesetzt", "Understaffed")}</ToneBadge>}
              >
                <ul className="flex items-end gap-1" aria-label={t(`Besetzung je Stunde, ${g.group}`, `Staffing per hour, ${g.group}`)}>
                  {g.slots.map((s) => (
                    <li key={s.hour} className="flex flex-1 flex-col items-center gap-1">
                      <span className="sr-only">
                        {s.hour}:00: {s.staff} {t("von", "of")} {s.required} {t("Fachkräften", "staff")}, {s.children} {t("Kinder", "children")}
                      </span>
                      <div
                        aria-hidden
                        className={cn("grid h-10 w-full place-items-center rounded-md text-xs font-bold tabular", s.children === 0 ? "bg-muted text-muted-foreground" : s.ok ? "bg-success-soft text-success" : "bg-destructive text-white")}
                        title={`${s.hour}:00 · ${s.children} ${t("Kinder", "children")} · ${s.staff}/${s.required} ${t("Fachkräfte", "staff")}`}
                      >
                        {s.staff}/{s.required}
                      </div>
                      <span aria-hidden className="text-[10px] text-muted-foreground tabular">
                        {s.hour}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">{t("Fachkräfte anwesend / benötigt je Stunde", "Staff present / required per hour")}</p>
                {g.absent_staff.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {g.absent_staff.map((a) => (
                      <li key={a.shift_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm">
                        <span>
                          <b>{a.name}</b> {t(...(REASON[a.reason] ?? [a.reason, a.reason]))} · {a.starts_at}–{a.ends_at}
                        </span>
                        {can(me, "staff.write") && <Substitute shift={a} subs={r.available_substitutes} onDone={() => void q.refetch()} />}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ))}
          </div>
        )}
      </QueryView>
    </>
  );
}

function Week() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const week = mondayOf(sp.get("woche") ?? todayIso());
  const q = useApi<Shift[]>("/shifts", { from: week, to: addDays(week, 4) });
  const days = [0, 1, 2, 3, 4].map((i) => addDays(week, i));
  return (
    <>
      <div className="mb-4">
        <WeekNav week={week} onChange={(w) => router.replace(`${pathname}?tab=woche&woche=${w}`, { scroll: false })} />
      </div>
      <QueryView query={q} empty={<EmptyState title={t("Keine Dienste in dieser Woche", "No shifts this week")} />}>
        {(shifts) => (
          <div className="grid gap-3 md:grid-cols-5">
            {days.map((d) => {
              const list = shifts.filter((s) => s.day === d).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
              return (
                <section key={d} className="rounded-2xl border bg-card p-3 shadow-[var(--shadow-card)]" aria-labelledby={`sd-${d}`}>
                  <h2 id={`sd-${d}`} className="px-1 font-bold">
                    {fmtWeekday(d)} <span className="font-medium text-muted-foreground">{fmtDate(d).slice(0, 6)}</span>
                  </h2>
                  <ul className="mt-2 space-y-1.5">
                    {list.length === 0 && <li className="px-1 text-sm text-muted-foreground">–</li>}
                    {list.map((s) => (
                      <li key={s.id} className={cn("rounded-lg border px-2 py-1.5 text-xs", s.staff_absent && "border-dashed bg-muted text-muted-foreground line-through", s.is_substitute && "border-primary bg-primary-soft")}>
                        <p className="flex items-center gap-1.5 font-semibold">
                          <GroupDot color={s.color} className="size-2" /> {s.staff}
                        </p>
                        <p className="text-muted-foreground tabular">
                          {s.starts_at}–{s.ends_at} · {s.group}
                          {s.staff_absent && ` · ${t("abwesend", "absent")}`}
                          {s.is_substitute && ` · ${t("Vertretung", "substitute")}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </QueryView>
    </>
  );
}

function Rota() {
  const t = useT();
  const me = useSession();
  const tabs = [...(can(me, "ratio.read") ? [{ value: "schluessel", label: t("Personalschlüssel", "Staffing ratio") }] : []), { value: "woche", label: t("Wochenplan", "Weekly rota") }];
  const tab = useTab(tabs.map((x) => x.value));
  return (
    <>
      <PageHeader title={t("Dienstplan", "Rota")} description={t("Dienste, Abwesenheiten und stündliche Prüfung des Personalschlüssels.", "Shifts, absences and an hourly staffing ratio check.")} />
      {tabs.length > 1 && <UrlTabs tabs={tabs} current={tab} />}
      {tab === "schluessel" ? <RatioCheck /> : <Week />}
    </>
  );
}

export default function RotaPage() {
  return (
    <Suspense>
      <Rota />
    </Suspense>
  );
}
