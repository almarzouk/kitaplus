"use client";

import { useQueries } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GroupDot } from "@/components/app/kita";
import { ErrorState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Panel, Sheet, Trend, useUrlState, type Series } from "@/components/viz";
import { DayLegend, DayPicture, gapsOf, missingIn, type DayBand } from "@/components/world/day-picture";
import { clock, DAY_FROM, DAY_TO, paper, Peg } from "@/components/world/shapes";
import { SkyStage } from "@/components/world/sky";
import { api } from "@/lib/api";
import { fmtTime, number, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ABSENCE_REASON, ATTENDANCE_STATE, lbl } from "@/lib/labels";
import { berlinDay, closedReason, isDay, openDay, shiftDay } from "@/lib/opening";
import { can, useSession } from "@/lib/session";
import type { AbsenceNotice, AttendanceDay, AttendanceRow, CarrierDashboard, EventItem, OccupancyRow, PreRegistration, RatioCheck, RatioRule, RatioWeek, Shift } from "@/lib/types";
import { cn } from "@/lib/utils";
import { bandsOf, STAFF_REASON, type Help } from "./bands";
import { BoardHead, Facts, Freshness, PanelSkeleton, Ready, StageSkeleton, Stepper, useBerlinHour, useBoard, useDates, useGreeting, type Fact } from "./shared";

const PLACE_COLOR = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)", "var(--viz-5)", "var(--viz-6)"];

/** Startseite für Leitung und Träger: der Tag im Haus und was daraus folgt. */
export function HouseBoard() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const dates = useDates();
  const greeting = useGreeting();
  const today = todayIso();
  const nowHour = useBerlinHour();

  const many = me.facilities.length > 1;
  const ids = useMemo(() => ["alle", ...me.facilities.map((f) => String(f.id))], [me.facilities]);
  const [kita, setKita] = useUrlState("kita", "alle", ids);
  const [dayParam, setDay] = useUrlState<string>("tag", "");
  const [weeks, setWeeks] = useUrlState("zeitraum", "8", ["4", "8", "12"] as const);
  const [metric, setMetric] = useUrlState("wert", "present", ["present", "sick", "excused"] as const);
  const [hourPick, setHour] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [help, setHelp] = useState<Help[]>([]);
  const [table, setTable] = useState(false);
  const [sheetDay, setSheetDay] = useState<string | null>(null);

  const scope = useMemo(() => (kita === "alle" ? me.facilities : me.facilities.filter((f) => String(f.id) === kita)), [kita, me.facilities]);
  const facilityId = kita === "alle" ? (many ? undefined : me.facilities[0]?.id) : Number(kita);

  const events = useBoard<EventItem[]>(can(me, "events.read") ? "/events" : null, { facility_id: facilityId });
  const closedToday = closedReason(today, events.data, many ? null : facilityId);
  // Der Tag, den die Seite ohne Auswahl zeigt: heute oder der nächste Öffnungstag.
  const start = closedToday ? openDay(today, 1, events.data, many ? null : facilityId) : today;
  const day = isDay(dayParam) ? dayParam : start;
  const live = day === today;

  const rules = useBoard<RatioRule[]>("/ratio-rules", {}, { every: false });
  const checks = useQueries({
    queries: scope.map((f) => ({
      queryKey: ["board", "/ratio-check", f.id, day],
      queryFn: () => api<RatioCheck>("/ratio-check", { query: { facility_id: f.id, date: day }, allFacilities: true }),
      refetchInterval: 60_000,
      enabled: events.isFetched || !can(me, "events.read"),
    })),
  });
  const shifts = useBoard<Shift[]>("/shifts", { from: day, to: day, facility_id: facilityId });
  const dash = useBoard<CarrierDashboard>("/reports/dashboard", { facility_id: facilityId });
  const daily = useBoard<AttendanceDay[]>("/attendance/daily", { from: shiftDay(today, -7 * Number(weeks)), to: today, facility_id: facilityId });
  const week = useBoard<RatioWeek>("/ratio-week", { week: day, facility_id: facilityId });
  const places = useBoard<OccupancyRow[]>("/reports/occupancy", { facility_id: facilityId });
  const waiting = useBoard<PreRegistration[]>("/pre-registrations", { status: "waiting", facility_id: facilityId });
  const notices = useBoard<AbsenceNotice[]>("/absence-notices", { facility_id: facilityId });

  const ready = checks.every((c) => c.data) && Boolean(rules.data);
  const failed = checks.find((c) => c.isError && !c.data) ?? (rules.isError ? rules : null);

  const bands: DayBand[] = checks.flatMap((c, i) => (c.data ? bandsOf(c.data, { rules: rules.data ?? [], shifts: shifts.data ?? [], help, locale, place: scope.length > 1 ? `${scope[i]!.name}, ${scope[i]!.city}` : undefined }) : []));

  const gaps = bands.flatMap(gapsOf);
  const running = live && nowHour !== null && nowHour >= DAY_FROM && nowHour <= DAY_TO;
  // Ohne laufenden Betrieb steht die Sonne auf der engsten Stunde des Tages.
  const load = (h: number) => bands.reduce((s, b) => s + missingIn(b.slots.find((k) => k.hour === h)), 0);
  const tightest = Array.from({ length: DAY_TO - DAY_FROM }, (_, i) => DAY_FROM + i).reduce((a, h) => (load(h) > load(a) ? h : a), DAY_FROM);
  const hour = hourPick ?? (running ? nowHour : gaps[0] ? tightest + 0.5 : 10);
  const slot = Math.min(DAY_TO - 1, Math.floor(hour));
  const shortNow = bands.map((b) => ({ b, m: missingIn(b.slots.find((s) => s.hour === slot)) })).filter((x) => x.m > 0);
  const missingNow = shortNow.reduce((s, x) => s + x.m, 0);
  const facilityOf = (band: string) => checks.find((c) => c.data?.groups.some((g) => String(g.group_id) === band))?.data;

  const subs = (() => {
    const target = shortNow[0]?.b.key ?? gaps[0]?.band.key;
    const f = target ? facilityOf(target) : checks[0]?.data;
    return (f?.available_substitutes ?? []).map((s) => ({ ...s, target }));
  })();
  const away = checks.flatMap((c) => (c.data?.groups ?? []).flatMap((g) => g.absent_staff.map((a) => ({ ...a, group: g.group }))));

  const toggleHelp = (s: { id: number; name: string; target?: string }) => {
    if (help.some((h) => h.staff === s.id)) return setHelp(help.filter((h) => h.staff !== s.id));
    const gap = gaps.find((g) => g.from <= slot && g.to > slot && shortNow.some((x) => x.b.key === g.band.key)) ?? gaps.find((g) => g.band.key === s.target);
    if (!gap) return;
    if (slot < gap.from || slot >= gap.to) setHour(gap.from + 0.5);
    setHelp([...help, { staff: s.id, name: s.name, band: gap.band.key, from: gap.from, to: gap.to }]);
  };
  const go = (d: string) => {
    setDay(d === start ? "" : d);
    setHelp([]);
    setHour(null);
  };
  // Beim Wechsel der Einrichtung gelten Vorschau und aufgeklappte Gruppe nicht mehr.
  useEffect(() => {
    setHelp([]);
    setOpen(null);
  }, [kita]);

  const figures = dash.data;
  const expected = checks.reduce((s, c) => s + (c.data?.groups ?? []).reduce((x, g) => x + g.children_expected, 0), 0);
  const closedOn = (d: string) => closedReason(d, events.data, many && !facilityId ? null : facilityId);
  const weekHours = (week.data?.gaps ?? []).filter((g) => !closedOn(g.day)).reduce((s, g) => s + g.missing, 0);
  // Die Kennzahl der API zählt Kinder mit laufendem Angebot mit, die Liste darunter nicht.
  const queue = waiting.data?.length ?? figures?.totals.waiting ?? 0;
  const offers = (figures?.totals.waiting ?? 0) - queue;
  const facts: Fact[] = figures
    ? [
        live && (nowHour === null || nowHour >= DAY_FROM)
          ? { label: t("Heute im Haus", "In the house today"), value: figures.totals.present, hint: t(`von ${figures.totals.children} Kindern`, `of ${figures.totals.children} children`), shape: "gate", share: figures.totals.present / Math.max(1, figures.totals.children), color: "var(--viz-1)", href: can(me, "attendance.write") ? "/app/anwesenheit" : "/app/kinder" }
          : { label: t("Kinder erwartet", "Children expected"), value: expected, hint: t(`von ${figures.totals.children}, am ${dates.short(day)}`, `of ${figures.totals.children}, on ${dates.short(day)}`), shape: "gate", share: expected / Math.max(1, figures.totals.children), color: "var(--viz-1)", href: "/app/kinder" },
        { label: t("Team abwesend", "Staff away"), value: away.length, hint: away.length ? away.slice(0, 2).map((a) => a.name).join(", ") : t("Alle eingeplanten sind da", "Everyone on the rota is in"), shape: "arch", share: away.length / Math.max(1, (shifts.data ?? []).length), color: "var(--g-orange)", href: "/app/personal" },
        { label: t("Lücken", "Gaps"), value: weekHours, format: (v) => `${v} ${t("Std.", "h")}`, hint: t("fehlen diese Woche", "missing this week"), shape: "steps", share: Math.min(1, weekHours / Math.max(1, scope.length * 60)), color: "var(--destructive)", href: `/app/dienstplan?tab=schluessel&tag=${day}`, bad: weekHours > 0 },
        { label: t("Plätze belegt", "Places taken"), value: Math.round(figures.totals.occupancy_percent ?? 0), format: (v) => `${v} %`, hint: t(`${figures.totals.capacity - figures.totals.children} von ${figures.totals.capacity} frei`, `${figures.totals.capacity - figures.totals.children} of ${figures.totals.capacity} free`), shape: "dome", share: (figures.totals.occupancy_percent ?? 0) / 100, color: "var(--viz-3)", href: "/app/gruppen" },
        { label: t("Warteliste", "Waiting list"), value: queue, hint: offers > 0 ? t(`dazu ${offers} mit Angebot`, `plus ${offers} with an offer`) : t("Kinder ohne Platz", "Children without a place"), shape: "gable", share: figures.totals.waiting / Math.max(figures.totals.waiting, figures.totals.capacity - figures.totals.children, 1), color: "var(--viz-2)", href: "/app/warteliste" },
      ]
    : [];

  return (
    <>
      <SkyStage>
        <BoardHead
          title={`${greeting}, ${me.first_name}`}
          note={dates.full(today)}
          aside={<Freshness queries={[dash, daily, shifts, week]} />}
        />
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Stepper label={t("Tag wählen", "Choose a day")} back={t("Voriger Öffnungstag", "Previous opening day")} next={t("Nächster Öffnungstag", "Next opening day")} onBack={() => go(openDay(shiftDay(day, -1), -1, events.data, facilityId))} onNext={() => go(openDay(shiftDay(day, 1), 1, events.data, facilityId))}>
            {live ? t("Heute", "Today") : `${dates.weekday(day)}, ${dates.short(day)}`}
          </Stepper>
          {many && (
            <div className="on-sky">
              <Choice label={t("Einrichtung", "Facility")} value={kita} onChange={setKita} options={[{ value: "alle", label: t("Alle Kitas", "All Kitas") }, ...me.facilities.map((f) => ({ value: String(f.id), label: f.short_name }))]} />
            </div>
          )}
          <button type="button" className="ml-auto rounded-xl px-3 py-2 text-sm font-semibold hover:bg-[#b4c9ff]" aria-pressed={table} onClick={() => setTable(!table)}>
            {table ? t("Als Bild", "As picture") : t("Als Tabelle", "As table")}
          </button>
        </div>
        {!live && (
          <p className="mb-1 text-[15px] font-medium text-sky-ink">
            {closedToday && day === start
              ? t(`Heute ist geschlossen (${closedToday.de}). Das Bild zeigt ${dates.long(day)}.`, `Closed today (${closedToday.en}). The picture shows ${dates.long(day)}.`)
              : t(`Das Bild zeigt ${dates.long(day)}.`, `The picture shows ${dates.long(day)}.`)}{" "}
            {day !== start && (
              <button type="button" className="font-bold text-ink underline underline-offset-4" onClick={() => go(start)}>
                {closedToday ? t("Zum nächsten Öffnungstag", "To the next opening day") : t("Zurück zu heute", "Back to today")}
              </button>
            )}
          </p>
        )}

        {failed ? (
          <ErrorState error={failed.error} onRetry={() => checks.forEach((c) => void c.refetch())} />
        ) : !ready ? (
          <StageSkeleton rows={scope.length > 1 ? 6 : 3} />
        ) : table ? (
          <DayTable bands={bands} />
        ) : (
          <DayPicture
            label={t(`Kinder und Fachkräfte je Stunde, ${dates.long(day)}`, `Children and educators per hour, ${dates.long(day)}`)}
            bands={bands}
            hour={hour}
            onHour={setHour}
            now={live ? nowHour : null}
            picked={open}
            onPick={(k) => setOpen(open === k ? null : k)}
            dense={scope.length > 1}
          />
        )}
        {ready && !table && (
          <div className="mt-4 md:ml-[148px]">
            <DayLegend />
          </div>
        )}

        {ready && (
          <div className="sheet mt-5 grid gap-x-8 gap-y-5 p-5 md:grid-cols-[1.05fr_1.3fr_1.15fr] md:p-6">
            <div>
              <h2 className="text-xl leading-tight font-extrabold tracking-tight" aria-live="polite">
                {missingNow === 0
                  ? t(`Um ${clock(hour)} Uhr sind genug Leute da`, `Enough people at ${clock(hour)}`)
                  : t(`Um ${clock(hour)} Uhr ${missingNow === 1 ? "fehlt 1 Fachkraft" : `fehlen ${missingNow} Fachkräfte`}`, `${missingNow} ${missingNow === 1 ? "educator" : "educators"} short at ${clock(hour)}`)}
              </h2>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {missingNow === 0
                  ? t("Ziehen Sie die Sonne durch den Tag oder wählen Sie eine Lücke.", "Drag the sun through the day or pick a gap.")
                  : shortNow.map((x) => `${x.b.name}: ${x.m}`).join(", ")}
              </p>
              {away.length > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {t("Abwesend", "Away")}: {away.slice(0, 4).map((a) => `${a.name} (${lbl(STAFF_REASON, a.reason, locale)})`).join(", ")}
                </p>
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold">{t("Lücken an diesem Tag", "Gaps on this day")}</h3>
              {gaps.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">{t("Keine. Jede Stunde ist besetzt.", "None. Every hour is covered.")}</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {gaps.slice(0, 12).map((g) => {
                    const on = slot >= g.from && slot < g.to;
                    return (
                      <li key={`${g.band.key}-${g.from}`}>
                        <button type="button" aria-pressed={on} onClick={() => setHour(g.from + 0.5)} className={cn("flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[13px] font-semibold transition-colors", on ? "bg-glow text-glow-ink" : "bg-muted hover:bg-secondary")}>
                          <GroupDot color={g.band.color} /> {g.band.name} <span className="tabular">{t(`${g.from} bis ${g.to} Uhr`, `${g.from} to ${g.to}`)}</span>
                        </button>
                      </li>
                    );
                  })}
                  {gaps.length > 12 && <li className="self-center text-[13px] text-muted-foreground">+{gaps.length - 12}</li>}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold">{t("Kann einspringen", "Can step in")}</h3>
              {subs.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">{t("An diesem Tag hat niemand frei.", "Nobody is free on this day.")}</p>
              ) : (
                <>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {subs.map((s) => {
                      const on = help.some((h) => h.staff === s.id);
                      return (
                        <li key={s.id}>
                          <button type="button" aria-pressed={on} disabled={gaps.length === 0 && !on} onClick={() => toggleHelp(s)} className={cn("flex items-center gap-2 rounded-xl py-1.5 pr-3 pl-2 text-[13px] font-bold transition-colors", on ? "bg-sun" : "bg-muted hover:bg-[#fff1c9] disabled:hover:bg-muted")}>
                            <svg width="13" height="21" viewBox="-7 -26 14 27" aria-hidden className="overflow-visible">
                              <Peg x={0} base={0} size={26} state={on ? "here" : "helper"} />
                            </svg>
                            {s.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {help.length > 0
                      ? help.map((h) => t(`Vorschau: ${h.name} von ${h.from} bis ${h.to} Uhr bei ${bands.find((b) => b.key === h.band)?.name ?? ""}.`, `Preview: ${h.name} from ${h.from} to ${h.to} with ${bands.find((b) => b.key === h.band)?.name ?? ""}.`)).join(" ")
                      : t("Antippen zeigt im Bild, was sich ändert.", "Tap to see the difference in the picture.")}
                  </p>
                </>
              )}
              <Button asChild size="sm" variant="secondary" className="mt-3">
                <Link href={`/app/dienstplan?tab=schluessel&tag=${day}`}>
                  <CalendarClock aria-hidden /> {t("Zum Dienstplan", "Open the rota")}
                </Link>
              </Button>
            </div>
          </div>
        )}
      </SkyStage>

      <div className="space-y-4">
        <Ready of={[dash, waiting, week, ...checks]} className="!h-24">
          <Facts facts={facts} label={t("Kennzahlen", "Key figures")} />
        </Ready>
        <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
          <Ready of={[daily]}>
            <Attendance
              rows={daily.data}
              busy={daily.isPlaceholderData}
              byPlace={scope.length > 1}
              weeks={weeks}
              setWeeks={setWeeks}
              metric={metric}
              setMetric={setMetric}
              onDay={setSheetDay}
            />
          </Ready>
          <Ready of={[week]}>
            <GapWeek
              week={week.data}
              closedOn={closedOn}
              day={day}
              hour={slot}
              onPick={(d, h) => {
                go(d);
                setHour(h + 0.5);
                document.getElementById("inhalt")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            />
          </Ready>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[1.65fr_1fr]">
          <div className="grid gap-4">
            <Ready of={[places]}>
              <Places rows={places.data} byPlace={scope.length > 1} />
            </Ready>
            {scope.length === 1 ? (
              <Ready of={[notices]} className="!h-56">
                <Notices rows={notices.data} />
              </Ready>
            ) : (
              <Ready of={[events]} className="!h-56">
                <NextEvents events={events.data} many />
              </Ready>
            )}
          </div>
          <div className="grid gap-4">
            <Ready of={[waiting]} className="!h-56">
              <Waiting rows={waiting.data} many={scope.length > 1} />
            </Ready>
            {scope.length > 1 && (
              <Ready of={[notices]} className="!h-56">
                <Notices rows={notices.data} />
              </Ready>
            )}
          </div>
        </div>
        {scope.length === 1 && (
          <Ready of={[events]} className="!h-56">
            <NextEvents events={events.data} many={false} wide />
          </Ready>
        )}
      </div>
      <DaySheet day={sheetDay} facilityId={facilityId} onClose={() => setSheetDay(null)} onShow={(d) => { setSheetDay(null); go(d); }} />
    </>
  );
}

function DayTable({ bands }: { bands: DayBand[] }) {
  const t = useT();
  return (
    <div className="sheet overflow-x-auto p-4" tabIndex={0} role="region" aria-label={t("Kinder und Fachkräfte je Stunde", "Children and educators per hour")}>
      <table className="w-full min-w-[720px] text-sm tabular">
        <thead>
          <tr className="text-left text-sky-ink">
            <th className="py-2 pr-3 font-semibold">{t("Gruppe", "Group")}</th>
            {bands[0]?.slots.map((s) => (
              <th key={s.hour} className="px-2 py-2 text-right font-semibold">
                {s.hour} {t("Uhr", "h")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bands.map((b) => (
            <tr key={b.key} className="border-t">
              <th scope="row" className="py-2 pr-3 text-left font-semibold">
                <GroupDot color={b.color} className="mr-2 align-[-2px]" />
                {b.name}
              </th>
              {b.slots.map((s) => (
                <td key={s.hour} className={cn("px-2 py-2 text-right", missingIn(s) > 0 && "bg-glow font-bold text-glow-ink")}>
                  {s.children} / {s.staff + (s.helpers ?? 0)} / {s.required}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[13px] text-muted-foreground">{t("Kinder / Fachkräfte im Dienst / nötig", "Children / educators on duty / needed")}</p>
    </div>
  );
}

type Metric = "present" | "sick" | "excused";

function Attendance({ rows, busy, byPlace, weeks, setWeeks, metric, setMetric, onDay }: { rows?: AttendanceDay[]; busy: boolean; byPlace: boolean; weeks: "4" | "8" | "12"; setWeeks: (v: "4" | "8" | "12") => void; metric: Metric; setMetric: (v: Metric) => void; onDay: (day: string) => void }) {
  const t = useT();
  const me = useSession();
  const dates = useDates();
  const nowHour = useBerlinHour();
  if (!rows) return <PanelSkeleton />;
  const today = todayIso();
  // Der heutige Tag zählt erst mit, wenn das Haus geöffnet hat.
  const opened = nowHour !== null && nowHour >= DAY_FROM;
  const days = [...new Set(rows.map((r) => r.day))].filter((d) => d < today || (opened && rows.some((r) => r.day === d && r.present > 0)));
  const value = (r: AttendanceDay) => (metric === "excused" ? r.excused + r.unexcused : r[metric]);
  const keys = byPlace ? me.facilities.map((f, i) => ({ key: f.id, label: f.short_name, color: PLACE_COLOR[i % 6]! })) : [...new Map(rows.map((r) => [r.group_id, { key: r.group_id, label: r.group, color: paper(r.color) }])).values()];
  const series: Series[] = keys.map((k) => ({
    key: String(k.key),
    label: k.label,
    color: k.color,
    values: days.map((d) => rows.filter((r) => r.day === d && (byPlace ? r.facility_id : r.group_id) === k.key).reduce((s, r) => s + value(r), 0)),
  }));
  const totals = days.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const mean = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;
  const peak = totals.length ? totals.indexOf(Math.max(...totals)) : -1;
  const names: Record<Metric, string> = { present: t("Kinder da", "Present"), sick: t("Krank", "Sick"), excused: t("Andere Gründe", "Other reasons") };
  return (
    <Panel
      title={t("Wer kam, wer fehlte", "Who came, who was missing")}
      note={t("Ein Klick auf einen Tag zeigt, wer gefehlt hat.", "Click a day to see who was missing.")}
      aside={<Choice label={t("Zeitraum", "Range")} value={weeks} onChange={setWeeks} options={(["4", "8", "12"] as const).map((w) => ({ value: w, label: `${w} ${t("Wochen", "weeks")}` }))} />}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Tag", "Day"), ...series.map((s) => s.label), t("Summe", "Total")], rows: days.map((d, i) => [`${dates.weekday(d)} ${dates.short(d)}`, ...series.map((s) => s.values[i] ?? 0), totals[i]!]) }}
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <p>
          <b className="text-3xl leading-none font-extrabold tracking-tight tabular">{mean.toLocaleString("de-DE", { maximumFractionDigits: 1 })}</b>{" "}
          <span className="text-sm text-muted-foreground">
            {metric === "present" ? t("Kinder im Schnitt pro Tag", "children per day on average") : t("fehlen im Schnitt pro Tag", "missing per day on average")}
            {peak >= 0 && t(`, am meisten am ${dates.short(days[peak]!)} (${totals[peak]})`, `, peak on ${dates.short(days[peak]!)} (${totals[peak]})`)}
          </span>
        </p>
        <Choice label={t("Kennzahl", "Metric")} value={metric} onChange={setMetric} options={(["present", "sick", "excused"] as const).map((m) => ({ value: m, label: names[m] }))} />
      </div>
      <Trend
        label={`${names[metric]}, ${weeks} ${t("Wochen", "weeks")}`}
        x={days.map((d) => dates.short(d))}
        xLong={days.map((d) => dates.long(d))}
        series={series}
        kind="stacked"
        height={290}
        format={(v) => number(v)}
        ticks={countTicks}
        totalLabel={t("zusammen", "in total")}
        onPick={(i) => onDay(days[i]!)}
        busy={busy}
      />
    </Panel>
  );
}

function GapWeek({ week, closedOn, day, hour, onPick }: { week?: RatioWeek; closedOn: (day: string) => { de: string; en: string } | null; day: string; hour: number; onPick: (day: string, hour: number) => void }) {
  const t = useT();
  const dates = useDates();
  const { locale } = useLocale();
  if (!week) return <PanelSkeleton />;
  const hours = Array.from({ length: DAY_TO - DAY_FROM }, (_, i) => DAY_FROM + i);
  const cell = (d: string, h: number) => (closedOn(d) ? [] : week.gaps.filter((g) => g.day === d && g.hour === h));
  const max = Math.max(1, ...week.days.flatMap((d) => hours.map((h) => cell(d, h).reduce((s, g) => s + g.missing, 0))));
  const worst = week.days.map((d) => ({ d, n: (closedOn(d) ? [] : week.gaps).filter((g) => g.day === d).reduce((s, g) => s + g.missing, 0) })).sort((a, b) => b.n - a.n)[0];
  return (
    <Panel
      title={t("Wo es diese Woche eng wird", "Where it gets tight this week")}
      note={worst && worst.n > 0 ? t(`Am engsten ist ${dates.long(worst.d)}. Klick holt die Stunde ins Bild.`, `Tightest: ${dates.long(worst.d)}. Click to see the hour above.`) : t("In dieser Woche fehlt niemand.", "Nobody is missing this week.")}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Tag", "Day"), ...hours.map(String)], rows: week.days.map((d) => [`${dates.weekday(d)} ${dates.short(d)}`, ...hours.map((h) => cell(d, h).reduce((s, g) => s + g.missing, 0))]) }}
    >
      <table className="gap-week">
        <thead>
          <tr>
            <td />
            {hours.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {week.days.map((d) => (
            <tr key={d}>
              <th scope="row">
                {dates.weekday(d)} <span>{dates.short(d)}</span>
              </th>
              {closedOn(d) && (
                <td colSpan={hours.length}>
                  <span className="gap-closed">{closedOn(d)![locale]}</span>
                </td>
              )}
              {!closedOn(d) && hours.map((h) => {
                const g = cell(d, h);
                const n = g.reduce((s, x) => s + x.missing, 0);
                const who = g.map((x) => `${x.group} ${x.missing}`).join(", ");
                const text = n === 0 ? t(`${dates.long(d)}, ${h} Uhr: besetzt`, `${dates.long(d)}, ${h}:00: covered`) : t(`${dates.long(d)}, ${h} Uhr: ${n} ${n === 1 ? "fehlt" : "fehlen"} (${who})`, `${dates.long(d)}, ${h}:00: ${n} short (${who})`);
                return (
                  <td key={h}>
                    <button type="button" title={text} aria-label={text} aria-current={d === day && h === hour ? "true" : undefined} onClick={() => onPick(d, h)} style={{ "--heat": `${n === 0 ? 0 : 22 + (n / max) * 78}%` } as React.CSSProperties} data-n={n || undefined}>
                      <span aria-hidden>{n > 0 && n}</span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-auto pt-4 text-[13px] text-muted-foreground">{t("Zahl der fehlenden Fachkräfte je Stunde ab 7 Uhr", "Number of educators short per hour from 7:00")}</p>
    </Panel>
  );
}

function Places({ rows, byPlace }: { rows?: OccupancyRow[]; byPlace: boolean }) {
  const t = useT();
  const [view, setView] = useUrlState("plaetze", "alter", ["alter", "stunden"] as const);
  if (!rows) return <PanelSkeleton />;
  const free = rows.reduce((s, r) => s + r.free, 0);
  return (
    <Panel
      title={t("Plätze, Stein für Stein", "Places, block by block")}
      note={t(`${free} Plätze sind frei. Ein Klick öffnet die Gruppe.`, `${free} places are free. Click to open the group.`)}
      aside={<Choice label={t("Färben nach", "Colour by")} value={view} onChange={setView} options={[{ value: "alter", label: t("Alter", "Age") }, { value: "stunden", label: t("Wochenstunden", "Weekly hours") }]} />}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Gruppe", "Group"), t("Plätze", "Places"), t("Kinder", "Children"), "U3", "25", "35", "45", t("Frei", "Free")], rows: rows.map((r) => [byPlace ? `${r.group} (${r.facility})` : r.group, r.capacity, r.children, r.u3, r.hours_25, r.hours_35, r.hours_45, r.free]) }}
    >
      <ul className="grid gap-1">
        {rows.map((r) => {
          const parts = view === "alter" ? [r.u3, r.children - r.u3] : [r.hours_45, r.hours_35, Math.max(0, r.children - r.hours_45 - r.hours_35)];
          const shade = (i: number) => {
            let sum = 0;
            for (let k = 0; k < parts.length; k++) {
              sum += parts[k]!;
              if (i < sum) return k;
            }
            return -1;
          };
          return (
            <li key={r.group_id}>
              <Link href={`/app/gruppen/${r.group_id}`} className="place-row">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-bold">
                    <GroupDot color={r.color} /> <span className="truncate">{r.group}</span>
                  </span>
                  {byPlace && <span className="block text-[13px] text-muted-foreground">{r.facility}</span>}
                </span>
                <span className="place-blocks" aria-hidden style={{ "--paper": paper(r.color) } as React.CSSProperties}>
                  {Array.from({ length: Math.max(r.capacity, r.children) }, (_, i) => (
                    <i key={i} data-shade={shade(i)} />
                  ))}
                </span>
                <span className="text-right text-sm whitespace-nowrap tabular">
                  <b>
                    {r.children} / {r.capacity}
                  </b>
                  <span className={cn("block text-[13px]", r.free > 0 ? "font-semibold text-success" : "text-muted-foreground")}>{r.free > 0 ? t(`${r.free} frei`, `${r.free} free`) : t("voll", "full")}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <ul className="place-key">
        {(view === "alter" ? [t("unter 3 Jahren", "under 3"), t("ab 3 Jahren", "3 and older")] : [t("45 Stunden", "45 hours"), t("35 Stunden", "35 hours"), t("25 Stunden", "25 hours")]).map((x, i) => (
          <li key={x}>
            <i data-shade={i} aria-hidden /> {x}
          </li>
        ))}
        <li>
          <i data-shade={-1} aria-hidden /> {t("freier Platz", "free place")}
        </li>
      </ul>
    </Panel>
  );
}

const POINTS: Record<string, { de: string; en: string; color: string }> = {
  sibling: { de: "Geschwister", en: "Sibling", color: "var(--viz-1)" },
  single_parent: { de: "Alleinerziehend", en: "Single parent", color: "var(--viz-4)" },
  working: { de: "Beruf", en: "Working", color: "var(--viz-2)" },
  local: { de: "Wohnort", en: "Local", color: "var(--viz-3)" },
  age: { de: "Rechtsanspruch", en: "Legal claim", color: "var(--viz-5)" },
  waiting_time: { de: "Wartezeit", en: "Waiting time", color: "var(--viz-6)" },
};

function Waiting({ rows, many }: { rows?: PreRegistration[]; many: boolean }) {
  const t = useT();
  const { locale } = useLocale();
  const dates = useDates();
  if (!rows) return <PanelSkeleton />;
  const top = [...rows].sort((a, b) => b.score - a.score).slice(0, many ? 5 : 6);
  const max = Math.max(1, ...top.map((r) => r.score));
  const used = Object.keys(POINTS).filter((k) => top.some((r) => (r.breakdown[k] ?? 0) > 0));
  return (
    <Panel title={t("Zuerst an der Reihe", "First in line")} note={t(`${rows.length} Kinder warten. Die Punkte entscheiden.`, `${rows.length} children waiting. The points decide.`)} aside={<Link href="/app/warteliste" className="rounded-lg px-2 py-1 text-sm font-bold text-primary hover:underline">{t("Alle", "All")}</Link>}>
      {top.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("Die Warteliste ist leer.", "The waiting list is empty.")}</p>
      ) : (
        <>
          <ol className="grid gap-1">
            {top.map((r) => (
              <li key={r.id}>
                <Link href={`/app/warteliste/${r.id}`} className="-mx-2 block rounded-xl px-2 py-2 hover:bg-muted">
                  <span className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="min-w-0 truncate font-bold">
                      {r.child_first_name} {r.child_last_name}
                    </span>
                    <b className="tabular">{r.score}</b>
                  </span>
                  <span className="mt-1 flex h-3 gap-[2px]" aria-hidden>
                    {Object.entries(r.breakdown).map(([k, v]) => (
                      <i key={k} className="block rounded-[3px]" style={{ width: `${(v / max) * 100}%`, background: POINTS[k]?.color ?? "var(--viz-quiet)" }} />
                    ))}
                  </span>
                  <span className="mt-1 block text-[13px] text-muted-foreground">
                    {t("ab", "from")} {dates.month(r.desired_start)}, {r.desired_hours} {t("Std.", "h")}
                    {many && `, ${r.facility}`}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            {used.map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <i className="size-2.5 rounded-[3px]" style={{ background: POINTS[k]!.color }} aria-hidden /> {POINTS[k]![locale]}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function NextEvents({ events, many, href = "/app/termine", wide = false }: { events?: EventItem[]; many: boolean; href?: string; wide?: boolean }) {
  const t = useT();
  const dates = useDates();
  if (!events) return <PanelSkeleton className="!h-56" />;
  const today = todayIso();
  const next = events.filter((e) => berlinDay(e.starts_at) >= today).slice(0, 4);
  return (
    <Panel className={wide ? "events-wide" : undefined} title={t("Das kommt als Nächstes", "Coming up")} aside={<Link href={href} className="rounded-lg px-2 py-1 text-sm font-bold text-primary hover:underline">{t("Alle Termine", "All events")}</Link>}>
      {next.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("Keine anstehenden Termine", "No upcoming events")}</p>
      ) : (
        <ul className={cn("grid gap-x-6 gap-y-3", wide && "sm:grid-cols-2 xl:grid-cols-4")}>
          {next.map((e) => {
            const d = berlinDay(e.starts_at);
            return (
              <li key={e.id} className="flex items-center gap-4">
                <span className={cn("grid h-14 w-12 shrink-0 place-items-center content-center rounded-[24px_24px_8px_8px] pt-1", e.closed_day ? "bg-glow text-glow-ink" : "bg-sun text-ink")}>
                  <span className="text-lg leading-none font-extrabold tabular">{Number(d.slice(8))}</span>
                  <span className="text-[11px] leading-tight font-semibold">{dates.monthShort(d)}</span>
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-2 font-bold">{e.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {dates.weekday(d)}, {e.closed_day ? t("Kita geschlossen", "Kita closed") : fmtTime(e.starts_at)}
                    {many ? `, ${e.facility}` : e.group ? `, ${e.group}` : e.location ? `, ${e.location}` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function Notices({ rows }: { rows?: AbsenceNotice[] }) {
  const t = useT();
  const { locale } = useLocale();
  const dates = useDates();
  if (!rows) return <PanelSkeleton className="!h-56" />;
  const from = todayIso();
  const span = 21;
  const days = Array.from({ length: span }, (_, i) => shiftDay(from, i));
  const pos = (d: string) => Math.min(span, Math.max(0, days.indexOf(d) === -1 ? (d < from ? 0 : span) : days.indexOf(d)));
  const list = [...rows].sort((a, b) => a.date_from.localeCompare(b.date_from)).slice(0, 7);
  return (
    <Panel title={t("Von den Eltern abgemeldet", "Reported absent by parents")} note={t("Die nächsten drei Wochen", "The next three weeks")}>
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("Keine Meldungen", "No reports")}</p>
      ) : (
        <div>
          <div className="absent-row text-xs font-semibold text-muted-foreground" aria-hidden>
            <span />
            <span className="relative block h-5">
              {days.map((d, i) => (new Date(`${d}T12:00:00Z`).getUTCDay() === 1 ? <span key={d} className="absolute -translate-x-1/2 tabular" style={{ left: `${(i / span) * 100}%` }}>{dates.short(d)}</span> : null))}
            </span>
          </div>
          <ul className="grid gap-0.5">
            {list.map((n) => {
              const a = pos(n.date_from);
              const b = Math.max(a + 1, pos(n.date_to) + 1);
              return (
                <li key={n.id}>
                  <Link href={`/app/kinder/${n.child_id}`} className="absent-row -mx-2 rounded-lg px-2 py-1.5 hover:bg-muted">
                    <span className="truncate text-sm font-bold">{n.child_name}</span>
                    <span className="relative block h-6 rounded-md bg-muted">
                      <span className="absolute inset-y-0 rounded-md" style={{ left: `${(a / span) * 100}%`, width: `${((Math.min(span, b) - a) / span) * 100}%`, background: n.reason === "krank" ? "var(--viz-2)" : n.reason === "urlaub" ? "var(--viz-3)" : "var(--viz-5)" }} />
                    </span>
                    <span className="sr-only">
                      {lbl(ABSENCE_REASON, n.reason, locale)}, {dates.short(n.date_from)} {t("bis", "to")} {dates.short(n.date_to)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            {(
              [
                ["krank", "var(--viz-2)"],
                ["urlaub", "var(--viz-3)"],
                ["sonstiges", "var(--viz-5)"],
              ] as const
            )
              .filter(([k]) => list.some((n) => n.reason === k))
              .map(([k, c]) => (
                <li key={k} className="flex items-center gap-1.5">
                  <i className="size-2.5 rounded-[3px]" style={{ background: c }} aria-hidden /> {lbl(ABSENCE_REASON, k, locale)}
                </li>
              ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function DaySheet({ day, facilityId, onClose, onShow }: { day: string | null; facilityId?: number; onClose: () => void; onShow: (day: string) => void }) {
  const t = useT();
  const { locale } = useLocale();
  const dates = useDates();
  const q = useBoard<AttendanceRow[]>(day ? "/attendance" : null, { from: day, to: day, facility_id: facilityId }, { every: false });
  const rows = (q.data ?? []).filter((r) => r.day === day);
  const missing = rows.filter((r) => r.status !== "present");
  return (
    <Sheet
      open={day !== null}
      onClose={onClose}
      close={t("Schließen", "Close")}
      title={day ? dates.long(day) : ""}
      note={rows.length > 0 ? t(`${rows.length - missing.length} Kinder da, ${missing.length} ${missing.length === 1 ? "fehlte" : "fehlten"}`, `${rows.length - missing.length} children present, ${missing.length} missing`) : undefined}
      footer={
        <Button className="w-full" onClick={() => day && onShow(day)}>
          {t("Diesen Tag im Bild zeigen", "Show this day in the picture")}
        </Button>
      }
    >
      {q.isError && rows.length === 0 ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">{q.isFetching ? t("Wird geladen …", "Loading …") : t("Für diesen Tag gibt es keine Einträge.", "There are no entries for this day.")}</p>
      ) : missing.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">{t("An diesem Tag waren alle da.", "Everyone was there on this day.")}</p>
      ) : (
        <ul className="divide-y">
          {missing.map((r) => (
            <li key={r.child_id}>
              <Link href={`/app/kinder/${r.child_id}`} className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-3 hover:bg-muted">
                <span>
                  <span className="block font-bold">
                    {r.first_name} {r.last_name}
                  </span>
                  <span className="text-sm text-muted-foreground">{r.group_name}</span>
                </span>
                <span className="rounded-[7px] bg-warning-soft px-2 py-0.5 text-[13px] font-semibold text-warning">{lbl(ATTENDANCE_STATE, r.status, locale)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
