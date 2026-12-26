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
import { bandsOf } from "@/components/dashboard/bands";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DayLegend, DayPicture, gapsOf } from "@/components/world/day-picture";
import { api } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { fmtDate, fmtWeekday, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { closedReason, isDay, openDay } from "@/lib/opening";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { EventItem, RatioCheck, RatioRule, Shift } from "@/lib/types";
import { cn } from "@/lib/utils";

const REASON: Record<string, [string, string]> = { krank: ["krank", "sick"], urlaub: ["Urlaub", "holiday"], fortbildung: ["Fortbildung", "training"] };

function Substitute({ shift, subs, onDone }: { shift: RatioCheck["groups"][number]["absent_staff"][number]; subs: RatioCheck["available_substitutes"]; onDone: () => void }) {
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
            {t("Für", "For")} {shift.name}, {shift.starts_at} {t("bis", "to")} {shift.ends_at}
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

function Ratio() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const { facility } = useFacility();
  const asked = useSearchParams().get("tag");
  const events = useApi<EventItem[]>(can(me, "events.read") ? "/events" : null);
  const next = openDay(todayIso(), 1, events.data, facility?.id);
  const [picked, setDay] = useState(isDay(asked) ? asked : "");
  const [hour, setHour] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const day = picked || next;
  const closed = closedReason(day, events.data, facility?.id);
  const q = useApi<RatioCheck>("/ratio-check", { date: day });
  const rules = useApi<RatioRule[]>("/ratio-rules");
  const shifts = useApi<Shift[]>("/shifts", { from: day, to: day });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label htmlFor="r-day" className="text-sm font-bold">
          {t("Tag", "Day")}
        </label>
        <Input
          id="r-day"
          type="date"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setHour(null);
          }}
          className="w-44"
        />
        {closed && <ToneBadge tone="neutral">{t(`Geschlossen: ${closed.de}`, `Closed: ${closed.en}`)}</ToneBadge>}
        {q.data &&
          !closed &&
          (q.data.alerts > 0 ? (
            <ToneBadge tone="danger">
              <AlertTriangle className="size-3.5" aria-hidden /> {q.data.alerts === 1 ? t("1 Gruppe hat zu wenig Personal", "1 group is short of staff") : t(`${q.data.alerts} Gruppen haben zu wenig Personal`, `${q.data.alerts} groups are short of staff`)}
            </ToneBadge>
          ) : (
            <ToneBadge tone="success">
              <CheckCircle2 className="size-3.5" aria-hidden /> {t("Jede Stunde ist besetzt", "Every hour is covered")}
            </ToneBadge>
          ))}
      </div>
      <QueryView query={q} isEmpty={(r) => r.groups.length === 0} empty={<EmptyState title={t("Keine Gruppen", "No groups")} />}>
        {(r) => {
          const bands = bandsOf(r, { rules: rules.data ?? [], shifts: shifts.data ?? [], locale });
          const first = bands.flatMap(gapsOf).sort((a, b) => b.missing - a.missing)[0];
          const away = r.groups.flatMap((g) => g.absent_staff.map((a) => ({ ...a, group: g.group, color: g.color })));
          return (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <div className="rounded-[22px] bg-sky p-4 sm:p-6">
                <DayPicture label={t("Kinder und Fachkräfte je Stunde", "Children and educators per hour")} bands={bands} hour={hour ?? (first ? first.from + 0.5 : 10)} onHour={setHour} picked={open} onPick={(k) => setOpen(open === k ? null : k)} />
                <div className="mt-4">
                  <DayLegend />
                </div>
              </div>
              <Panel title={t("Wer an diesem Tag fehlt", "Who is away on this day")} description={t("Tippen Sie im Bild auf eine Gruppe, um alle Schichten zu sehen.", "Tap a group in the picture to see all shifts.")}>
                {away.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("Niemand aus dem Dienstplan ist abwesend.", "Nobody on the rota is away.")}</p>
                ) : (
                  <ul className="grid gap-2 md:grid-cols-2">
                    {away.map((a) => (
                      <li key={a.shift_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-glow px-4 py-3">
                        <span>
                          <b>{a.name}</b> <span className="text-glow-ink">{t(...(REASON[a.reason] ?? [a.reason, a.reason]))}</span>
                          <span className="flex items-center gap-1.5 text-sm">
                            <GroupDot color={a.color} /> {a.group}, {a.starts_at} {t("bis", "to")} {a.ends_at}
                          </span>
                        </span>
                        {can(me, "staff.write") && <Substitute shift={a} subs={r.available_substitutes} onDone={() => void q.refetch()} />}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          );
        }}
      </QueryView>
    </>
  );
}

function Week() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const asked = sp.get("woche");
  const week = mondayOf(isDay(asked) ? asked : openDay(todayIso(), 1));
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
                <section key={d} className="rounded-2xl bg-card p-3 shadow-[var(--shadow-card)]" aria-labelledby={`sd-${d}`}>
                  <h2 id={`sd-${d}`} className="px-1 font-bold">
                    {fmtWeekday(d)} <span className="font-medium text-muted-foreground">{fmtDate(d).slice(0, 6)}</span>
                  </h2>
                  <ul className="mt-2 space-y-1.5">
                    {list.length === 0 && <li className="px-1 text-sm text-muted-foreground">–</li>}
                    {list.map((s) => (
                      <li key={s.id} className={cn("rounded-lg bg-muted px-2.5 py-2 text-[13px]", s.staff_absent && "bg-glow", s.is_substitute && "bg-sun")}>
                        <p className={cn("flex items-center gap-1.5 font-bold", s.staff_absent && "line-through")}>
                          <GroupDot color={s.color} /> {s.staff}
                        </p>
                        <p className={cn("mt-0.5 tabular", s.staff_absent ? "text-glow-ink" : s.is_substitute ? "text-ink" : "text-muted-foreground")}>
                          {s.starts_at} {t("bis", "to")} {s.ends_at}, {s.group}
                          {s.staff_absent && `, ${t("abwesend", "absent")}`}
                          {s.is_substitute && `, ${t("Vertretung", "substitute")}`}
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
      {tab === "schluessel" ? <Ratio /> : <Week />}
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
