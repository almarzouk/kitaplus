"use client";

import { useQueries } from "@tanstack/react-query";
import { BookOpenCheck, Thermometer } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ToneBadge } from "@/components/app/page";
import { EmptyState, ErrorState } from "@/components/app/states";
import { NextEvents } from "@/components/dashboard/house";
import { BoardHead, Facts, Freshness, PanelSkeleton, useBerlinHour, useBoard, useDates, useGreeting, type Fact, Ready } from "@/components/dashboard/shared";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Panel, RankBars, Trend, useUrlState } from "@/components/viz";
import { ChildDay, type ChildLine } from "@/components/world/child-day";
import { DAY_FROM, DAY_TO } from "@/components/world/shapes";
import { SkyStage } from "@/components/world/sky";
import { api } from "@/lib/api";
import { fmtAge, fmtDate, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ATTENDANCE_STATE, lbl } from "@/lib/labels";
import { berlinDay, berlinHour, closedReason, mondayOfDay, openDay } from "@/lib/opening";
import { useSession } from "@/lib/session";
import type { Age, Announcement, ConsentForm, EventItem, MealPlan } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ParentChild {
  id: number;
  facility_id: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  age: Age;
  group: { id: number; name: string; color: string } | null;
  today: { state: string; check_in_at: string | null; check_out_at: string | null; picked_up_by: string | null; absence: { reason: string; note: string | null } | null; meal: string | null };
}

interface ChildDetail {
  id: number;
  contract: { weekly_hours: number } | null;
  attendance: { day: string; status: string; check_in_at: string | null; check_out_at: string | null; picked_up_by: string | null }[];
}

/** Papierfarben der Kinder einer Familie; die Reihenfolge kommt aus der API und bleibt gleich. */
const KID = ["var(--g-orange)", "var(--g-teal)", "var(--g-violet)", "var(--g-rose)", "var(--g-emerald)"];

export default function ParentHome() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const dates = useDates();
  const greeting = useGreeting();
  const today = todayIso();
  const nowHour = useBerlinHour();
  const [dayParam, setDay] = useUrlState<string>("tag", "");
  const [hourPick, setHour] = useState<number | null>(null);
  const [who, setWho] = useUrlState<string>("kind", "alle");

  const overview = useBoard<{ children: ParentChild[]; unread_messages: number }>("/parent/overview");
  const kids = overview.data?.children ?? [];
  const details = useQueries({ queries: kids.map((c) => ({ queryKey: ["board", "/parent/children", c.id], queryFn: () => api<ChildDetail>(`/parent/children/${c.id}`), refetchInterval: 60_000 })) });
  const news = useBoard<Announcement[]>("/announcements");
  const consents = useBoard<ConsentForm[]>("/consent-forms");
  const events = useBoard<EventItem[]>("/events");
  const facilityId = kids[0]?.facility_id;

  const ready = overview.data !== undefined && details.every((d) => d.data) && events.data !== undefined;
  const closed = closedReason(today, events.data, facilityId);
  const history = [...new Set(details.flatMap((d) => (d.data?.attendance ?? []).map((a) => a.day)))].sort();
  const early = !closed && nowHour !== null && nowHour < DAY_FROM;
  const latest = [...new Set([...history.filter((d) => d < today).slice(-6), ...(closed || early ? [] : [today])])];
  // Ein älterer Tag aus dem Diagramm bekommt vorn einen eigenen Reiter.
  const recent = history.includes(dayParam) && !latest.includes(dayParam) ? [dayParam, ...latest] : latest;
  const day = recent.includes(dayParam) ? dayParam : (latest[latest.length - 1] ?? today);
  const live = day === today;
  const next = openDay(today, 1, events.data, facilityId);
  const menu = useBoard<MealPlan | null>(facilityId ? "/meal-plans" : null, { facility_id: facilityId, week: mondayOfDay(day) });
  const lunch = menu.data?.items.find((i) => i.day === day && i.course === "mittag")?.title ?? null;
  const running = live && nowHour !== null && nowHour >= DAY_FROM && nowHour <= DAY_TO;
  const hour = hourPick ?? (running ? nowHour : 12.25);

  const lines: ChildLine[] = kids.map((c, i) => {
    const seen = details[i]?.data?.attendance.find((a) => a.day === day);
    const state = seen ? { status: seen.status, in: seen.check_in_at, out: seen.check_out_at, by: seen.picked_up_by } : live ? { status: c.today.state, in: c.today.check_in_at, out: c.today.check_out_at, by: c.today.picked_up_by } : null;
    const from = state?.in ? berlinHour(state.in) : null;
    return {
      key: String(c.id),
      name: c.first_name,
      note: [c.group?.name, fmtAge(c.age)].filter(Boolean).join(", "),
      color: KID[i % KID.length]!,
      href: `/eltern/kind/${c.id}`,
      from: from !== null && live && nowHour !== null && from > nowHour ? null : from,
      to: state?.out ? berlinHour(state.out) : null,
      lunch,
      pickedUpBy: state?.by ?? null,
      away: state?.status.startsWith("absent") ? lbl(ATTENDANCE_STATE, state.status, locale) : null,
    };
  });

  const pickDay = (d: string) => {
    setDay(d === latest[latest.length - 1] ? "" : d);
    setHour(null);
  };

  // Auf dem Telefon steht der gewählte Tag am rechten Rand der Leiste.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el && strip.current) strip.current.scrollLeft = el.offsetLeft - strip.current.clientWidth / 2;
  }, [day, ready]);

  const openConsents = (consents.data ?? []).filter((c) => c.is_open && c.my_children?.some((x) => x.answer === null));
  const month = details.flatMap((d) => d.data?.attendance ?? []);
  const missed = month.filter((a) => a.status !== "present").length;
  const nextEvent = (events.data ?? []).find((e) => berlinDay(e.starts_at) >= today);
  const unread = overview.data?.unread_messages ?? 0;
  const open = openConsents.length;
  const facts: Fact[] = [
    { label: t("Neue Nachrichten", "New messages"), value: unread, hint: unread ? t("noch nicht gelesen", "not read yet") : t("Alles gelesen", "All read"), shape: "arch", share: Math.min(1, unread / 5), color: "var(--viz-1)", href: "/eltern/nachrichten" },
    { label: t("Offene Fragen", "Open questions"), value: open, hint: open ? t("Ihre Antwort fehlt", "Your answer is missing") : t("Alles beantwortet", "All answered"), shape: "gable", share: Math.min(1, open / 3), color: "var(--viz-2)", href: "/eltern/einverstaendnisse" },
    { label: t("Fehltage", "Days missed"), value: missed, hint: t("in den letzten 30 Tagen", "in the last 30 days"), shape: "dome", share: month.length ? missed / month.length : 0, color: "var(--g-orange)", href: kids[0] ? `/eltern/kind/${kids[0].id}` : undefined },
    { label: t("Tage bis Termin", "Days to go"), value: nextEvent ? Math.round((Date.parse(berlinDay(nextEvent.starts_at)) - Date.parse(today)) / 86_400_000) : 0, hint: nextEvent ? nextEvent.title : t("Kein Termin", "No event"), shape: "gate", share: 1, color: "var(--viz-3)", href: "/eltern/termine" },
  ];
  if (overview.isError && !overview.data) return <ErrorState error={overview.error} onRetry={() => overview.refetch()} />;

  return (
    <>
      <SkyStage>
        <BoardHead title={`${greeting}, ${me.first_name}`} note={dates.full(today)} aside={<Freshness queries={[overview, news]} />} />
        {!ready ? (
          <Ready of={[overview, ...details, events]} stage={2}>
            {null}
          </Ready>
        ) : kids.length === 0 ? (
          <EmptyState title={t("Noch kein Kind verknüpft", "No child linked yet")} hint={t("Die Kita verknüpft Ihr Konto mit Ihrem Kind.", "The Kita links your account to your child.")} />
        ) : (
          <>
            {closed && (
              <p className="mb-3 text-[15px] font-medium text-sky-ink">
                {t(`Heute ist geschlossen (${closed.de}). Am ${dates.long(next)} geht es weiter.`, `Closed today (${closed.en}). Back on ${dates.long(next)}.`)}
              </p>
            )}
            {early && latest.length > 0 && (
              <p className="mb-3 text-[15px] font-medium text-sky-ink">
                {t(`Heute hat noch nichts begonnen. Das Bild zeigt ${dates.long(day)}.`, `Today has not started yet. The picture shows ${dates.long(day)}.`)}
              </p>
            )}
            <div ref={strip} className="relative flex gap-1.5 overflow-x-auto pb-2 scrollbar-none" role="group" aria-label={t("Tag wählen", "Choose a day")}>
              {recent.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === day}
                  onClick={() => pickDay(d)}
                  className={cn("grid min-w-16 shrink-0 justify-items-center rounded-[20px_20px_8px_8px] px-3 pt-2.5 pb-1.5 leading-tight", d === day ? "bg-white shadow-[0_3px_0_var(--sky-deep)]" : "bg-[#b9ccff] hover:bg-[#c9d8ff]")}
                >
                  <span className="text-[13px] font-semibold">{d === today ? t("Heute", "Today") : dates.weekday(d)}</span>
                  <b className="text-base tabular">{dates.short(d)}</b>
                </button>
              ))}
            </div>
            <ChildDay label={t(`Der Tag Ihrer Kinder, ${dates.long(day)}`, `Your children's day, ${dates.long(day)}`)} lines={lines} hour={hour} onHour={setHour} now={live ? nowHour : null} />
            <div className="sheet mt-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-5">
              <div>
                <h2 className="font-bold">{t(`Mittagessen am ${dates.long(day)}`, `Lunch on ${dates.long(day)}`)}</h2>
                <p className="mt-0.5 text-[15px] text-muted-foreground">
                  {lunch ?? t("Kein Speiseplan hinterlegt", "No menu on file")}{" "}
                  <Link href="/eltern/essen" className="font-bold text-primary hover:underline">
                    {t("Speiseplan", "Menu")}
                  </Link>
                </p>
              </div>
              <Button asChild size="lg" variant="sun">
                <Link href="/eltern/abwesenheit">
                  <Thermometer aria-hidden /> {t("Kind krank- oder abmelden", "Report child sick or absent")}
                </Link>
              </Button>
            </div>
          </>
        )}
      </SkyStage>

      <div className="space-y-4">
        {openConsents.length > 0 && (
          <section aria-labelledby="h-consents" className="rounded-[22px] bg-sun p-5">
            <h2 id="h-consents" className="flex items-center gap-2 text-lg font-extrabold">
              <BookOpenCheck className="size-5" aria-hidden /> {t("Ihre Antwort fehlt noch", "Your answer is still missing")}
            </h2>
            <ul className="mt-1.5 grid gap-1">
              {openConsents.map((c) => (
                <li key={c.id}>
                  <Link href="/eltern/einverstaendnisse" className="font-semibold underline underline-offset-4">
                    {c.title}
                  </Link>
                  , {t("bis", "by")} {fmtDate(c.due_date)}
                </li>
              ))}
            </ul>
          </section>
        )}
        {ready && kids.length > 0 && (
          <Ready of={[consents]} className="!h-24">
            <Facts facts={facts} label={t("Kennzahlen", "Key figures")} />
          </Ready>
        )}
        {ready && kids.length > 0 && <Times kids={kids} details={details.map((d) => d.data!)} who={who} setWho={setWho} onDay={pickDay} />}
        <div className="grid gap-4 md:grid-cols-2">
          {ready && kids.length > 0 && <Pickups kids={kids} details={details.map((d) => d.data!)} who={who} />}
          <Ready of={[events]} className="!h-56">
            <NextEvents events={events.data} many={false} href="/eltern/termine" />
          </Ready>
        </div>
        <Ready of={[news]} className="!h-40">
          <News rows={news.data} />
        </Ready>
      </div>
    </>
  );
}

const hoursOf = (a: ChildDetail["attendance"][number]) => (a.check_in_at && a.check_out_at ? berlinHour(a.check_out_at) - berlinHour(a.check_in_at) : 0);

function Times({ kids, details, who, setWho, onDay }: { kids: ParentChild[]; details: ChildDetail[]; who: string; setWho: (v: string) => void; onDay: (day: string) => void }) {
  const t = useT();
  const dates = useDates();
  // Ein Tag, an dem noch ein Kind da ist, hat keine Stundenzahl und sähe sonst wie ein Fehltag aus.
  const running = new Set(details.flatMap((d) => d.attendance.filter((a) => a.check_in_at && !a.check_out_at).map((a) => a.day)));
  const days = [...new Set(details.flatMap((d) => d.attendance.map((a) => a.day)))].filter((d) => !running.has(d)).sort().slice(-20);
  const shown = kids.map((c, i) => ({ c, i })).filter(({ c }) => who === "alle" || String(c.id) === who);
  const series = shown.map(({ c, i }) => ({
    key: String(c.id),
    label: c.first_name,
    color: KID[i % KID.length]!,
    values: days.map((d) => {
      const a = details[i]!.attendance.find((x) => x.day === d);
      return a ? hoursOf(a) : null;
    }),
  }));
  const f = (v: number) => `${v.toLocaleString("de-DE", { maximumFractionDigits: 1 })} ${t("Std.", "h")}`;
  const booked = shown.length === 1 ? details[shown[0]!.i]!.contract?.weekly_hours : undefined;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null && v > 0));
  return (
    <Panel
      title={t("Stunden in der Kita", "Hours at the Kita")}
      note={all.length ? t(`Im Schnitt ${f(all.reduce((a, b) => a + b, 0) / all.length)} am Tag. Ein Tag ohne Balken war ein Fehltag.`, `${f(all.reduce((a, b) => a + b, 0) / all.length)} a day on average. A day without a bar was a day off.`) : undefined}
      aside={kids.length > 1 ? <Choice label={t("Kind", "Child")} value={who} onChange={setWho} options={[{ value: "alle", label: t("Alle", "All") }, ...kids.map((c) => ({ value: String(c.id), label: c.first_name }))]} /> : undefined}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Tag", "Day"), ...series.map((s) => s.label)], rows: days.map((d, i) => [`${dates.weekday(d)} ${dates.short(d)}`, ...series.map((s) => (s.values[i] ? f(s.values[i]!) : s.values[i] === 0 ? t("Fehltag", "Day off") : t("kein Eintrag", "no entry")))]) }}
    >
      <Trend label={t("Stunden je Tag", "Hours per day")} x={days.map((d) => dates.short(d))} xLong={days.map((d) => dates.long(d))} series={series} kind="bar" height={220} format={f} ticks={countTicks} reference={booked ? { value: booked / 5, label: t(`gebucht ${f(booked / 5)}`, `booked ${f(booked / 5)}`) } : undefined} onPick={(i) => onDay(days[i]!)} />
    </Panel>
  );
}

function Pickups({ kids, details, who }: { kids: ParentChild[]; details: ChildDetail[]; who: string }) {
  const t = useT();
  const count = new Map<string, number>();
  details.forEach((d, i) => {
    if (who !== "alle" && String(kids[i]!.id) !== who) return;
    for (const a of d.attendance) if (a.picked_up_by) count.set(a.picked_up_by, (count.get(a.picked_up_by) ?? 0) + 1);
  });
  const parts = [...count].sort((a, b) => b[1] - a[1]).map(([name, n], i) => ({ key: name, label: name, value: n, color: `var(--viz-${(i % 6) + 1})` }));
  return (
    <Panel title={t("Wer hat abgeholt", "Who picked up")} note={t("In den letzten 30 Tagen", "In the last 30 days")} aside={<Link href={`/eltern/kind/${kids[0]!.id}`} className="rounded-lg px-2 py-1 text-sm font-bold text-primary hover:underline">{t("Berechtigte Personen", "Authorised people")}</Link>}>
      {parts.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{t("Noch keine Abholung eingetragen", "No pick-ups yet")}</p> : <RankBars parts={parts} format={(v) => `${v}×`} />}
    </Panel>
  );
}

function News({ rows }: { rows?: Announcement[] }) {
  const t = useT();
  if (!rows) return <PanelSkeleton className="!h-40" />;
  return (
    <Panel title={t("Aus der Kita", "From the Kita")} aside={<Link href="/eltern/mitteilungen" className="rounded-lg px-2 py-1 text-sm font-bold text-primary hover:underline">{t("Alle Mitteilungen", "All announcements")}</Link>}>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("Noch keine Mitteilungen", "No announcements yet")}</p>
      ) : (
        <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {rows.slice(0, 4).map((a) => (
            <li key={a.id}>
              <Link href="/eltern/mitteilungen" className="-m-2 block rounded-xl p-2 hover:bg-muted">
                <span className="flex items-center gap-2 font-bold">
                  {a.title} {a.requires_read_receipt && !a.read_at && <ToneBadge tone="promo">{t("Neu", "New")}</ToneBadge>}
                </span>
                <span className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{a.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
