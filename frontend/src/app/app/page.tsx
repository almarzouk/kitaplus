"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Baby, CalendarDays, ClipboardList, HandHeart, ListChecks, Megaphone, UsersRound } from "lucide-react";
import Link from "next/link";
import { BarChart } from "@/components/app/bar-chart";
import { PageHeader, Panel, ProgressBar, Stat } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { api } from "@/lib/api";
import { fmtDate, fmtTime, todayIso, fmtWeekday, number, percent } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ABSENCE_REASON, lbl } from "@/lib/labels";
import { useApi } from "@/lib/query";
import type { EventItem, Group } from "@/lib/types";
import { GroupDot } from "@/components/app/kita";
import { can, useSession } from "@/lib/session";
import { useLocale } from "@/lib/i18n";

interface Dashboard {
  facilities: {
    id: number;
    name: string;
    short_name: string;
    city: string;
    capacity: number;
    children: number;
    u3: number;
    occupancy_percent: number;
    present_today: number;
    staff: number;
    staff_absent_today: number;
    waiting: number;
  }[];
  totals: { capacity: number; children: number; present: number; staff: number; waiting: number; occupancy_percent: number };
  attendance_trend: { day: string; present: number; total: number }[];
}

interface Notice {
  id: number;
  child_id: number;
  child_name: string;
  date_from: string;
  date_to: string;
  reason: string;
  note: string | null;
}

function Reports() {
  const t = useT();
  const me = useSession();
  const d = useQuery({ queryKey: ["dashboard-all"], queryFn: () => api<Dashboard>("/reports/dashboard", { allFacilities: true }) });
  return (
    <QueryView query={d} isEmpty={(x) => x.facilities.length === 0} empty={<EmptyState title={t("Noch keine Einrichtungen", "No facilities yet")} />}>
      {(x) => (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t("Kinder", "Children")} value={number(x.totals.children)} hint={`${t("Plätze", "Places")}: ${number(x.totals.capacity)}`} icon={HandHeart} tone="primary" />
            <Stat label={t("Heute anwesend", "Present today")} value={number(x.totals.present)} hint={percent(x.totals.present / Math.max(1, x.totals.children))} icon={ListChecks} tone="success" />
            <Stat label={t("Auslastung", "Occupancy")} value={`${x.totals.occupancy_percent.toLocaleString("de-DE")} %`} icon={Baby} tone="info" />
            <Stat label={t("Warteliste", "Waiting list")} value={number(x.totals.waiting)} icon={ClipboardList} tone="promo" href={can(me, "waitlist.read") ? "/app/warteliste" : undefined} />
          </div>
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Panel title={t("Anwesenheit der letzten Wochen", "Attendance in recent weeks")} description={t("Anwesende Kinder je Öffnungstag", "Children present per opening day")}>
              <BarChart
                title={t("Anwesenheit", "Attendance")}
                valueLabel={t("Anwesend", "Present")}
                format={(v) => number(v)}
                data={x.attendance_trend.map((p) => ({ label: `${fmtWeekday(p.day)} ${fmtDate(p.day)}`, short: p.day.slice(8, 10), value: p.present, detail: `${p.present} / ${p.total}` }))}
              />
            </Panel>
            <Panel title={t("Einrichtungen", "Facilities")}>
              <ul className="space-y-4">
                {x.facilities.map((f) => (
                  <li key={f.id}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-semibold">{f.name}</span>
                      <span className="text-muted-foreground tabular">
                        {f.children}/{f.capacity}
                      </span>
                    </div>
                    <ProgressBar value={f.occupancy_percent / 100} tone={f.occupancy_percent > 100 ? "danger" : "primary"} label={`${t("Auslastung", "Occupancy")} ${f.name}`} />
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("Heute", "Today")} {f.present_today} {t("anwesend", "present")} · U3: {f.u3} · {t("Personal", "Staff")} {f.staff}
                      {f.staff_absent_today > 0 && (
                        <span className="text-warning">
                          {" "}
                          ({f.staff_absent_today} {t("abwesend", "absent")})
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </QueryView>
  );
}

function Groups() {
  const t = useT();
  const canCheckIn = can(useSession(), "attendance.write");
  const groups = useApi<Group[]>("/groups");
  return (
    <Panel title={t("Meine Gruppen heute", "My groups today")}>
      <QueryView query={groups} empty={<EmptyState title={t("Keine Gruppe zugeordnet", "No group assigned")} />}>
        {(gs) => (
          <ul className="grid gap-3 sm:grid-cols-2">
            {gs.map((g) => (
              <li key={g.id}>
                <Link
                  href={canCheckIn ? `/app/anwesenheit?gruppe=${g.id}` : `/app/gruppen/${g.id}`}
                  className="block rounded-xl border p-4 transition-colors hover:border-primary/40 hover:bg-accent/40"
                >
                  <p className="flex items-center gap-2 font-semibold">
                    <GroupDot color={g.color} /> {g.name}
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular">
                    {g.present_now}
                    <span className="text-base font-medium text-muted-foreground">/{g.children_count}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{t("Kinder anwesend", "children present")}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Panel>
  );
}

export default function Home() {
  const me = useSession();
  const t = useT();
  const { locale } = useLocale();
  const events = useApi<EventItem[]>(can(me, "events.read") ? "/events" : null);
  const notices = useApi<Notice[]>(can(me, "attendance.read") ? "/absence-notices" : null);
  const now = todayIso();
  const upcoming = (events.data ?? []).filter((e) => e.starts_at.slice(0, 10) >= now).slice(0, 5);
  const hour = Number(new Intl.DateTimeFormat("de-DE", { hour: "numeric", timeZone: "Europe/Berlin" }).format(new Date()));
  const greet = hour < 11 ? t("Guten Morgen", "Good morning") : hour < 18 ? t("Guten Tag", "Good afternoon") : t("Guten Abend", "Good evening");
  return (
    <>
      <PageHeader title={`${greet}, ${me.first_name}`} description={new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", { dateStyle: "full", timeZone: "Europe/Berlin" }).format(new Date())} />
      <div className="space-y-6">
        {can(me, "reports.read") ? <Reports /> : <Groups />}
        <div className="grid gap-6 lg:grid-cols-2">
          {can(me, "events.read") && (
            <Panel title={t("Nächste Termine", "Upcoming events")} actions={<Link className="text-sm font-semibold text-primary" href="/app/termine">{t("Alle", "All")}</Link>}>
              <QueryView query={events} isEmpty={() => upcoming.length === 0} empty={<EmptyState icon={CalendarDays} title={t("Keine anstehenden Termine", "No upcoming events")} />}>
                {() => (
                  <ul className="divide-y">
                    {upcoming.map((e) => (
                      <li key={e.id} className="flex items-center gap-3 py-2.5">
                        <div className="grid w-12 shrink-0 place-items-center rounded-lg bg-primary-soft py-1 text-primary">
                          <span className="text-[10px] font-bold uppercase">{fmtWeekday(e.starts_at)}</span>
                          <span className="text-lg leading-none font-extrabold">{e.starts_at.slice(8, 10)}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{e.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {e.closed_day ? t("Schließtag", "Closed") : `${fmtTime(e.starts_at)}${e.location ? ` · ${e.location}` : ""}`}
                            {e.group && ` · ${e.group}`}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </QueryView>
            </Panel>
          )}
          {can(me, "attendance.read") && (
            <Panel title={t("Gemeldete Abwesenheiten", "Reported absences")} description={t("Von Eltern über die App gemeldet", "Reported by parents in the app")}>
              <QueryView query={notices} empty={<EmptyState icon={AlertTriangle} title={t("Keine Meldungen", "No reports")} />}>
                {(ns) => (
                  <ul className="divide-y">
                    {ns.slice(0, 6).map((n) => (
                      <li key={n.id} className="py-2.5 text-sm">
                        <Link href={`/app/kinder/${n.child_id}`} className="font-semibold hover:text-primary">
                          {n.child_name}
                        </Link>
                        <span className="text-muted-foreground">
                          {" "}
                          · {lbl(ABSENCE_REASON, n.reason, locale)} · {fmtDate(n.date_from)}
                          {n.date_to !== n.date_from && ` – ${fmtDate(n.date_to)}`}
                        </span>
                        {n.note && <p className="text-xs text-muted-foreground">{n.note}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </QueryView>
            </Panel>
          )}
        </div>
        {!can(me, "reports.read") && can(me, "announcements.read") && (
          <p className="text-sm text-muted-foreground">
            <Megaphone className="mr-1 inline size-4" aria-hidden />
            <Link href="/app/mitteilungen" className="font-semibold text-primary">
              {t("Mitteilungen ansehen", "View announcements")}
            </Link>
            {" · "}
            <UsersRound className="mr-1 inline size-4" aria-hidden />
            <Link href="/app/kinder" className="font-semibold text-primary">
              {t("Kinderliste", "Children list")}
            </Link>
          </p>
        )}
      </div>
    </>
  );
}
