"use client";

import { Cake, CalendarDays, ClipboardCheck, MessageSquareText, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GroupDot } from "@/components/app/kita";
import { EmptyState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Panel, Sheet, Trend, useUrlState } from "@/components/viz";
import { GroupDay, inHouse, type DayChild } from "@/components/world/group-day";
import { clock, DAY_FROM, DAY_TO, paper } from "@/components/world/shapes";
import { SkyStage } from "@/components/world/sky";
import { number, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ATTENDANCE_STATE, lbl } from "@/lib/labels";
import { berlinHour, closedReason, isDay, mondayOfDay, openDay, shiftDay } from "@/lib/opening";
import { can, useSession } from "@/lib/session";
import type { AbsenceNotice, AttendanceDay, AttendanceRow, EventItem, Group, GroupToday, MealPlan } from "@/lib/types";
import { cn } from "@/lib/utils";
import { NextEvents, Notices } from "./house";
import { BoardHead, Facts, Freshness, PanelSkeleton, Ready, Stepper, useBerlinHour, useBoard, useDates, useGreeting, type Fact } from "./shared";

/** Zeiten eines Tages für das Gruppenbild. Läuft der Tag noch, zählt nur, was vor `now` eingetragen ist. */
export const dayChildren = (d: GroupToday, locale: "de" | "en", now: number | null = null): DayChild[] =>
  d.children.map((c) => {
    const from = c.check_in_at ? berlinHour(c.check_in_at) : null;
    return {
      id: c.id,
      first: c.first_name,
      last: c.last_name,
      from: from !== null && now !== null && from > now ? null : from,
      to: c.check_out_at ? berlinHour(c.check_out_at) : null,
      away: c.state.startsWith("absent") ? lbl(ATTENDANCE_STATE, c.state, locale) : null,
    };
  });

/** Wer ist um diese Uhrzeit wo: vier Felder, die sich mit der Sonne füllen. */
export function WhoIsWhere({ rows, hour }: { rows: DayChild[]; hour: number }) {
  const t = useT();
  const fields = [
    { key: "here", label: t("Im Haus", "In the house"), list: rows.filter((c) => inHouse(c, hour)), cls: "bg-sun" },
    { key: "later", label: t("Noch nicht da", "Not here yet"), list: rows.filter((c) => !c.away && (c.from === null || c.from > hour)), cls: "bg-white shadow-[inset_0_0_0_1.5px_var(--input)]" },
    { key: "home", label: t("Schon abgeholt", "Already picked up"), list: rows.filter((c) => c.to !== null && c.to <= hour), cls: "bg-secondary" },
    { key: "away", label: t("Fehlt", "Missing"), list: rows.filter((c) => c.away), cls: "bg-glow text-glow-ink" },
  ].filter((f) => f.key === "here" || f.list.length > 0);
  return (
    <div className="sheet mt-4 grid gap-5 p-5 sm:grid-flow-col sm:auto-cols-fr">
      {fields.map((f) => (
        <div key={f.key}>
          <h3 className="text-sm font-bold">
            {f.label} <span className="font-semibold text-muted-foreground tabular">{f.list.length}</span>
          </h3>
          {f.list.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("Niemand", "Nobody")}</p>
          ) : (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {f.list.map((c) => (
                <Link key={c.id} href={`/app/kinder/${c.id}`} className={cn("rounded-[12px_12px_5px_5px] px-2.5 py-1 text-[13px] font-bold hover:underline", f.cls)}>
                  {c.first}
                </Link>
              ))}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/** Startseite für Erzieherinnen und Erzieher: der Tag der eigenen Gruppe. */
export function GroupBoard() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const dates = useDates();
  const greeting = useGreeting();
  const today = todayIso();
  const nowHour = useBerlinHour();
  const groups = useBoard<Group[]>("/groups", {}, { every: false });
  const mine = groups.data ?? [];
  const [groupParam, setGroup] = useUrlState<string>("gruppe", "");
  const [dayParam, setDay] = useUrlState<string>("tag", "");
  const [weeks, setWeeks] = useUrlState("zeitraum", "4", ["4", "8", "12"] as const);
  const [hourPick, setHour] = useState<number | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const group = mine.find((g) => String(g.id) === groupParam) ?? mine[0];

  const events = useBoard<EventItem[]>(can(me, "events.read") ? "/events" : null);
  const closed = closedReason(today, events.data, group?.facility_id);
  // Vor dem Öffnen gibt es noch keinen Tag zu zeigen, dann steht der letzte Öffnungstag im Bild.
  const early = !closed && nowHour !== null && nowHour < DAY_FROM;
  const last = openDay(early ? shiftDay(today, -1) : today, -1, events.data, group?.facility_id);
  const day = isDay(dayParam) && dayParam <= last ? dayParam : last;
  const live = day === today;
  const next = openDay(shiftDay(today, 1), 1, events.data, group?.facility_id);

  const list = useBoard<GroupToday>(group && events.isFetched ? "/attendance/today" : null, { group_id: group?.id, day }, { every: 30_000 });
  const daily = useBoard<AttendanceDay[]>(group ? "/attendance/daily" : null, { from: shiftDay(today, -7 * Number(weeks)), to: today, group_id: group?.id });
  const range = useBoard<AttendanceRow[]>(group ? "/attendance" : null, { from: shiftDay(today, -7 * Number(weeks)), to: today, group_id: group?.id });
  const notices = useBoard<AbsenceNotice[]>("/absence-notices");
  const menuDay = closed ? next : today;
  const meals = useBoard<MealPlan | null>(can(me, "meals.read") && group ? "/meal-plans" : null, { facility_id: group?.facility_id, week: mondayOfDay(menuDay) });

  const rows = useMemo(() => (list.data ? dayChildren(list.data, locale, live ? nowHour : null) : []), [list.data, locale, live, nowHour]);
  const running = live && nowHour !== null && nowHour >= DAY_FROM && nowHour <= DAY_TO;
  const hour = hourPick ?? (running ? nowHour : 10);

  if (groups.data && !group) return <EmptyState title={t("Keine Gruppe zugeordnet", "No group assigned")} hint={t("Bitte wenden Sie sich an die Kita-Leitung.", "Please contact the Kita manager.")} />;

  const present = rows.filter((c) => c.from !== null).length;
  const birthdays = (list.data?.children ?? [])
    .map((c) => {
      const md = c.birth_date.slice(5);
      const year = Number(today.slice(0, 4)) + (md < today.slice(5) ? 1 : 0);
      return { id: c.id, name: c.first_name, day: `${year}-${md}`, turns: year - Number(c.birth_date.slice(0, 4)) };
    })
    .sort((a, b) => a.day.localeCompare(b.day));
  const allergic = (list.data?.children ?? []).filter((c) => c.allergies);
  const reported = (notices.data ?? []).filter((n) => list.data?.children.some((c) => c.id === n.child_id));
  const nextAway = reported.filter((n) => n.date_from <= next && n.date_to >= next);
  const lunch = meals.data?.items.find((i) => i.day === menuDay && i.course === "mittag");
  const facts: Fact[] = [
    { label: live ? t("Heute da", "Here today") : t("Waren da", "Were here"), value: present, hint: t(`von ${rows.length} Kindern`, `of ${rows.length} children`), shape: "gate", share: present / Math.max(1, rows.length), color: "var(--viz-1)", href: `/app/anwesenheit?gruppe=${group?.id ?? ""}` },
    { label: t("Mit Allergie", "With an allergy"), value: allergic.length, hint: allergic.length ? allergic.map((c) => c.first_name).join(", ") : t("Niemand in der Gruppe", "Nobody in the group"), shape: "arch", share: allergic.length / Math.max(1, rows.length), color: "var(--g-orange)", href: "/app/kinder" },
    { label: t("Abgemeldet", "Reported absent"), value: reported.length, hint: reported[0] ? `${reported[0].child_name}, ${t("ab", "from")} ${dates.short(reported[0].date_from)}` : t("Keine Meldung der Eltern", "No report from parents"), shape: "gable", share: reported.length / Math.max(1, rows.length), color: "var(--viz-2)", href: `/app/anwesenheit?gruppe=${group?.id ?? ""}` },
    { label: t("Plätze belegt", "Places taken"), value: group?.children_count ?? 0, hint: t(`von ${group?.capacity ?? 0} in der Gruppe`, `of ${group?.capacity ?? 0} in the group`), shape: "dome", share: (group?.children_count ?? 0) / Math.max(1, group?.capacity ?? 1), color: "var(--viz-3)", href: group ? `/app/gruppen/${group.id}` : undefined },
  ];
  const go = (d: string) => {
    setDay(d === last ? "" : d);
    setHour(null);
  };

  return (
    <>
      <SkyStage>
        <BoardHead title={`${greeting}, ${me.first_name}`} note={dates.full(today)} aside={<Freshness queries={[list, daily]} />} />
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Stepper label={t("Tag wählen", "Choose a day")} back={t("Voriger Öffnungstag", "Previous opening day")} next={t("Nächster Öffnungstag", "Next opening day")} onBack={() => go(openDay(shiftDay(day, -1), -1, events.data, group?.facility_id))} onNext={() => day < last && go(openDay(shiftDay(day, 1), 1, events.data, group?.facility_id))}>
            {live ? t("Heute", "Today") : `${dates.weekday(day)}, ${dates.short(day)}`}
          </Stepper>
          {mine.length > 1 && (
            <div className="on-sky">
              <Choice label={t("Gruppe", "Group")} value={String(group?.id ?? "")} onChange={setGroup} options={mine.map((g) => ({ value: String(g.id), label: g.name }))} />
            </div>
          )}
          <Button asChild className="sm:ml-auto">
            <Link href={`/app/anwesenheit?gruppe=${group?.id ?? ""}`}>
              <ClipboardCheck aria-hidden /> {t("Kinder einchecken", "Check children in")}
            </Link>
          </Button>
        </div>
        {!live && (
          <p className="mb-1 text-[15px] font-medium text-sky-ink">
            {closed && day === last
              ? t(`Heute ist geschlossen (${closed.de}). Zuletzt geöffnet war am ${dates.long(day)}.`, `Closed today (${closed.en}). Last open on ${dates.long(day)}.`)
              : early && day === last
                ? t(`Der Tag hat noch nicht begonnen. Das Bild zeigt ${dates.long(day)}.`, `The day has not started yet. The picture shows ${dates.long(day)}.`)
                : t(`Das Bild zeigt ${dates.long(day)}.`, `The picture shows ${dates.long(day)}.`)}
          </p>
        )}
        {!list.data || !group ? (
          <Ready of={[groups, list]} stage={2}>
            {null}
          </Ready>
        ) : (
          <GroupDay label={t(`Der Tag der Gruppe ${group.name}, ${dates.long(day)}`, `The day of the group ${group.name}, ${dates.long(day)}`)} name={group.name} color={group.color} note={group.room ?? undefined} rows={rows} hour={hour} onHour={setHour} now={live ? nowHour : null} strips />
        )}
        {list.data && (
          <div className="sheet mt-5 grid gap-6 p-5 sm:grid-cols-3 md:p-6">
            <NextBlock icon={<CalendarDays aria-hidden />} title={closed ? t(`Weiter geht es am ${dates.long(next)}`, `Back on ${dates.long(next)}`) : t(`Dabei am ${dates.long(next)}`, `Coming on ${dates.long(next)}`)}>
              {t(`${rows.length - nextAway.length} von ${rows.length} Kindern kommen`, `${rows.length - nextAway.length} of ${rows.length} children coming`)}
              {nextAway.length > 0 && `, ${t("abgemeldet", "absent")}: ${nextAway.map((n) => n.child_name.split(" ")[0]).join(", ")}`}
            </NextBlock>
            <NextBlock icon={<UtensilsCrossed aria-hidden />} title={closed ? t(`Mittagessen am ${dates.short(menuDay)}`, `Lunch on ${dates.short(menuDay)}`) : t("Heute zum Mittag", "Lunch today")}>
              {lunch ? lunch.title : t("Noch kein Speiseplan", "No menu yet")}
              {lunch && allergic.length > 0 && <span className="mt-1 block font-semibold text-glow-ink">{allergic.map((c) => `${c.first_name}: ${c.allergies}`).join(", ")}</span>}
            </NextBlock>
            <NextBlock icon={<Cake aria-hidden />} title={t("Nächster Geburtstag", "Next birthday")}>
              {birthdays[0] ? t(`${birthdays[0].name} wird ${birthdays[0].turns}, am ${dates.long(birthdays[0].day)}`, `${birthdays[0].name} turns ${birthdays[0].turns} on ${dates.long(birthdays[0].day)}`) : t("Keine Angabe", "Not known")}
            </NextBlock>
          </div>
        )}
      </SkyStage>
      <div className="space-y-4">
        <Ready of={[list, notices]} className="!h-24">
          <Facts facts={facts} label={t("Kennzahlen", "Key figures")} />
        </Ready>
        <div className="grid gap-4 lg:grid-cols-2">
          <Ready of={[daily]}>
            <GroupTrend rows={daily.data} busy={daily.isPlaceholderData} weeks={weeks} setWeeks={setWeeks} onDay={go} />
          </Ready>
          <Ready of={[range]}>
            <Rush rows={range.data} color={paper(group?.color)} onPick={setSlot} />
          </Ready>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="grid content-start gap-4">
            <Ready of={[notices]} className="!h-56">
              <Notices rows={notices.data ? reported : undefined} />
            </Ready>
            {birthdays.length > 0 && (
              <Panel title={t("Bald wird gefeiert", "Birthdays ahead")}>
                <ul className="grid grid-cols-2 gap-x-6 gap-y-3">
                  {birthdays.slice(0, 4).map((b) => (
                    <li key={b.id}>
                      <Link href={`/app/kinder/${b.id}`} className="flex items-center gap-3 rounded-lg hover:underline">
                        <span className="grid h-11 w-9 shrink-0 place-items-center rounded-[18px_18px_6px_6px] bg-sun text-lg font-extrabold tabular">{b.turns}</span>
                        <span>
                          <b className="block leading-tight">{b.name}</b>
                          <span className="text-[13px] text-muted-foreground tabular">{dates.short(b.day)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
          <NextEvents events={events.data} many={false} />
        </div>
        <Button asChild variant="secondary">
          <Link href="/app/nachrichten">
            <MessageSquareText aria-hidden /> {t("Nachrichten der Eltern", "Messages from parents")}
          </Link>
        </Button>
      </div>
      <SlotSheet rows={range.data} slot={slot} onClose={() => setSlot(null)} />
    </>
  );
}

function NextBlock({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <span className="grid h-12 w-10 shrink-0 place-items-center rounded-[20px_20px_7px_7px] bg-sun [&_svg]:size-5">{icon}</span>
      <div>
        <h2 className="leading-tight font-bold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

function GroupTrend({ rows, busy, weeks, setWeeks, onDay }: { rows?: AttendanceDay[]; busy: boolean; weeks: "4" | "8" | "12"; setWeeks: (v: "4" | "8" | "12") => void; onDay: (d: string) => void }) {
  const t = useT();
  const dates = useDates();
  const nowHour = useBerlinHour();
  if (!rows) return <PanelSkeleton />;
  // Der heutige Tag zählt erst mit, wenn die Gruppe geöffnet hat.
  const opened = nowHour !== null && nowHour >= DAY_FROM;
  const days = rows.filter((r) => r.total > 0 && (opened || r.day < todayIso()));
  const series = [
    { key: "present", label: t("Da", "Present"), color: "var(--viz-1)", values: days.map((r) => r.present) },
    { key: "sick", label: t("Krank", "Sick"), color: "var(--viz-2)", values: days.map((r) => r.sick) },
    { key: "excused", label: t("Andere Gründe", "Other reasons"), color: "var(--viz-3)", values: days.map((r) => r.excused + r.unexcused) },
  ];
  const mean = days.length ? days.reduce((s, r) => s + r.present, 0) / days.length : 0;
  return (
    <Panel
      title={t("Tag für Tag", "Day by day")}
      note={t(`Im Schnitt ${mean.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Kinder. Klick holt den Tag ins Bild.`, `${mean.toFixed(1)} children on average. Click to see the day above.`)}
      aside={<Choice label={t("Zeitraum", "Range")} value={weeks} onChange={setWeeks} options={(["4", "8", "12"] as const).map((w) => ({ value: w, label: t(`${w} Wo.`, `${w} wk`) }))} />}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Tag", "Day"), ...series.map((s) => s.label)], rows: days.map((r, i) => [`${dates.weekday(r.day)} ${dates.short(r.day)}`, ...series.map((s) => s.values[i]!)]) }}
    >
      <Trend label={t("Anwesenheit der Gruppe je Tag", "Attendance of the group per day")} x={days.map((r) => dates.short(r.day))} xLong={days.map((r) => dates.long(r.day))} series={series} kind="stacked" height={230} format={(v) => number(v)} ticks={countTicks} onPick={(i) => onDay(days[i]!.day)} busy={busy} />
    </Panel>
  );
}

const SLOTS = Array.from({ length: (DAY_TO - DAY_FROM) * 2 }, (_, i) => DAY_FROM + i / 2);
const slotOf = (stamp: string) => Math.min(SLOTS.length - 1, Math.max(0, Math.floor((berlinHour(stamp) - DAY_FROM) * 2)));

/** Wann wird gebracht, wann wird abgeholt: Durchschnitt je halbe Stunde. */
function Rush({ rows, color, onPick }: { rows?: AttendanceRow[]; color: string; onPick: (slot: number) => void }) {
  const t = useT();
  if (!rows) return <PanelSkeleton />;
  const days = Math.max(1, new Set(rows.map((r) => r.day)).size);
  const count = (key: "check_in_at" | "check_out_at") => SLOTS.map((_, i) => rows.filter((r) => r[key] && slotOf(r[key]!) === i).length / days);
  const ins = count("check_in_at");
  const outs = count("check_out_at");
  const top = outs.indexOf(Math.max(...outs));
  const f = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  return (
    <Panel
      title={t("Wann an der Tür am meisten los ist", "When the door is busiest")}
      note={t(`Abgeholt wird meist zwischen ${clock(SLOTS[top]!)} und ${clock(SLOTS[top]! + 0.5)} Uhr.`, `Most pick-ups are between ${clock(SLOTS[top]!)} and ${clock(SLOTS[top]! + 0.5)}.`)}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Uhrzeit", "Time"), t("Gebracht", "Brought"), t("Abgeholt", "Picked up")], rows: SLOTS.map((s, i) => [clock(s), f(ins[i]!), f(outs[i]!)]) }}
    >
      <Trend
        label={t("Gebracht und abgeholt je halbe Stunde", "Brought and picked up per half hour")}
        x={SLOTS.map((s) => clock(s))}
        xLong={SLOTS.map((s) => `${clock(s)} ${t("bis", "to")} ${clock(s + 0.5)}`)}
        series={[
          { key: "in", label: t("Gebracht", "Brought"), color, values: ins },
          { key: "out", label: t("Abgeholt", "Picked up"), color: "var(--viz-1)", values: outs },
        ]}
        kind="stacked"
        height={230}
        format={f}
        onPick={onPick}
      />
    </Panel>
  );
}

function SlotSheet({ rows, slot, onClose }: { rows?: AttendanceRow[]; slot: number | null; onClose: () => void }) {
  const t = useT();
  const names = (key: "check_in_at" | "check_out_at") => {
    const m = new Map<number, { name: string; n: number }>();
    for (const r of rows ?? []) {
      if (slot === null || !r[key] || slotOf(r[key]!) !== slot) continue;
      const e = m.get(r.child_id) ?? { name: `${r.first_name} ${r.last_name}`, n: 0 };
      e.n++;
      m.set(r.child_id, e);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  };
  const lists = [
    { title: t("Wird hier gebracht", "Arrives now"), list: names("check_in_at") },
    { title: t("Wird hier abgeholt", "Leaves now"), list: names("check_out_at") },
  ].filter((l) => l.list.length > 0);
  return (
    <Sheet open={slot !== null} onClose={onClose} close={t("Schließen", "Close")} title={slot === null ? "" : `${clock(SLOTS[slot]!)} ${t("bis", "to")} ${clock(SLOTS[slot]! + 0.5)} ${t("Uhr", "")}`} note={t("Tage im gewählten Zeitraum", "Days in the chosen range")}>
      {lists.length === 0 && <p className="py-4 text-sm text-muted-foreground">{t("In dieser halben Stunde kommt und geht niemand.", "Nobody comes or goes in this half hour.")}</p>}
      {lists.map((l) => (
        <section key={l.title} className="mb-5">
          <h3 className="mb-1 font-bold">{l.title}</h3>
          <ul className="divide-y">
            {l.list.map(([id, e]) => (
              <li key={id}>
                <Link href={`/app/kinder/${id}`} className="-mx-2 flex justify-between gap-3 rounded-lg px-2 py-2.5 text-[15px] font-semibold hover:bg-muted">
                  {e.name}
                  <span className="text-muted-foreground tabular">{e.n}×</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}

/** Auswahl der Gruppe als Papierreiter. */
export function GroupTabs({ groups, value, onChange }: { groups: Group[]; value: number | null; onChange: (id: number) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {groups.map((g) => (
        <button key={g.id} type="button" aria-pressed={g.id === value} onClick={() => onChange(g.id)} className={cn("flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2 text-sm font-bold", g.id === value ? "bg-white shadow-[0_3px_0_var(--sky-deep)]" : "bg-[#b9ccff] hover:bg-[#c9d8ff]")}>
          <GroupDot color={g.color} /> {g.name}
          <span className="font-semibold tabular">
            {g.present_now}/{g.children_count}
          </span>
        </button>
      ))}
    </div>
  );
}
