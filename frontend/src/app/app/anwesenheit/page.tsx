"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LogIn, LogOut, MoreHorizontal, Search, UserX } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import type { EventItem, Group, GroupToday } from "@/lib/types";
import { SubmitButton, useAction } from "@/components/app/form";
import { StatusBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { dayChildren, GroupTabs, WhoIsWhere } from "@/components/dashboard/group";
import { Freshness, useBerlinHour, useBoard, useDates } from "@/components/dashboard/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { GroupDay } from "@/components/world/group-day";
import { DAY_FROM, DAY_TO } from "@/components/world/shapes";
import { SkyStage } from "@/components/world/sky";
import { api } from "@/lib/api";
import { fmtTime, initials, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ATTENDANCE_STATE } from "@/lib/labels";
import { closedReason, openDay, shiftDay } from "@/lib/opening";
import { useApi } from "@/lib/query";
import { cn } from "@/lib/utils";

type Row = GroupToday["children"][number];

const avatarTone: Record<string, string> = {
  present: "bg-sun text-ink",
  picked_up: "bg-secondary text-ink",
  expected: "bg-white text-ink shadow-[inset_0_0_0_1.5px_var(--input)]",
};

function Attendance() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const groups = useApi<Group[]>("/groups");
  const groupId = Number(sp.get("gruppe")) || groups.data?.[0]?.id || null;
  const today = useApi<GroupToday>(groupId ? "/attendance/today" : null, { group_id: groupId ?? undefined }, { refetchInterval: 30_000 });
  const { locale } = useLocale();
  const dates = useDates();
  const nowHour = useBerlinHour();
  const [hourPick, setHour] = useState<number | null>(null);
  const group = groups.data?.find((g) => g.id === groupId);
  const events = useBoard<EventItem[]>("/events");
  const date = todayIso();
  const closed = closedReason(date, events.data, group?.facility_id);
  // An Schließtagen und vor dem Öffnen zeigt das Bild den letzten Öffnungstag, die Karten bleiben beim heutigen Tag.
  const early = !closed && nowHour !== null && nowHour < DAY_FROM;
  const back = closed !== null || early;
  const last = openDay(early ? shiftDay(date, -1) : date, -1, events.data, group?.facility_id);
  const past = useBoard<GroupToday>(back && groupId ? "/attendance/today" : null, { group_id: groupId ?? undefined, day: last }, { every: false });
  const shown = back ? past.data : today.data;
  const running = !back && nowHour !== null && nowHour >= DAY_FROM && nowHour <= DAY_TO;
  const hour = hourPick ?? (running ? nowHour : 10);
  const pictured = shown ? dayChildren(shown, locale, back ? null : nowHour) : [];
  const [q, setQ] = useState("");
  const [checkout, setCheckout] = useState<Row | null>(null);
  const [pickup, setPickup] = useState<string>("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["/attendance/today"] });
  const checkIn = useAction((childId: number) => api("/attendance/check-in", { method: "POST", body: { child_id: childId } }), { onSuccess: refresh });
  const absent = useAction((v: { child_id: number; status: string }) => api("/attendance/absent", { method: "POST", body: v }), { onSuccess: refresh });
  const checkOut = useAction(
    (v: { child_id: number; guardian_id?: number; pickup_person_id?: number }) => api("/attendance/check-out", { method: "POST", body: v }),
    {
      onSuccess: () => {
        setCheckout(null);
        void refresh();
      },
    },
  );

  const rows = useMemo(() => {
    const list = today.data?.children ?? [];
    const s = q.trim().toLowerCase();
    return s ? list.filter((c) => `${c.first_name} ${c.last_name}`.toLowerCase().includes(s)) : list;
  }, [today.data, q]);

  if (groups.isPending) return <LoadingState />;

  return (
    <>
      <SkyStage>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[44px]">{t("Anwesenheit", "Attendance")}</h1>
            <p className="mt-1.5 text-base font-medium text-sky-ink">
              {closed
                ? t(`Heute ist geschlossen (${closed.de}). Das Bild zeigt ${dates.long(last)}, weiter geht es am ${dates.long(openDay(shiftDay(date, 1), 1, events.data, group?.facility_id))}.`, `Closed today (${closed.en}). The picture shows ${dates.long(last)}, back on ${dates.long(openDay(shiftDay(date, 1), 1, events.data, group?.facility_id))}.`)
                : early
                  ? t(`Der Tag hat noch nicht begonnen. Das Bild zeigt ${dates.long(last)}.`, `The day has not started yet. The picture shows ${dates.long(last)}.`)
                  : t(`${dates.long(date)}. Abholen dürfen nur berechtigte Personen.`, `${dates.long(date)}. Only authorised people may pick up.`)}
            </p>
          </div>
          <Freshness queries={[today]} />
        </div>
        {groups.data && groups.data.length > 1 && <GroupTabs groups={groups.data} value={groupId} onChange={(id) => router.replace(`${pathname}?gruppe=${id}`, { scroll: false })} />}
        {group && shown && (
          <>
            <GroupDay label={t(`Der Tag der Gruppe ${group.name}`, `The day of the group ${group.name}`)} name={group.name} color={group.color} note={group.room ?? undefined} rows={pictured} hour={hour} onHour={setHour} now={back ? null : nowHour} />
            <WhoIsWhere rows={pictured} hour={hour} />
          </>
        )}
      </SkyStage>
      {back && groupId && <h2 className="mb-3 text-xl font-extrabold tracking-tight">{t(`Liste für heute, ${dates.long(date)}`, `List for today, ${dates.long(date)}`)}</h2>}
      {!groupId ? (
        <EmptyState title={t("Keine Gruppe zugeordnet", "No group assigned")} hint={t("Bitte wenden Sie sich an die Kita-Leitung.", "Please contact the Kita manager.")} />
      ) : (
        <QueryView query={today} isEmpty={(d) => d.children.length === 0} empty={<EmptyState title={t("Keine Kinder in dieser Gruppe", "No children in this group")} />}>
          {(d) => (
            <>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <dl className="flex flex-wrap gap-2 text-sm" aria-live="polite">
                  {(
                    [
                      ["present", t("Anwesend", "Present"), "bg-sun text-ink"],
                      ["expected", t("Erwartet", "Expected"), "bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--input)]"],
                      ["picked_up", t("Abgeholt", "Picked up"), "bg-secondary text-ink"],
                      ["absent", t("Abwesend", "Absent"), "bg-glow text-glow-ink"],
                    ] as const
                  ).map(([k, label, cls]) => (
                    <div key={k} className={cn("flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold", cls)}>
                      <dt>{label}</dt>
                      <dd className="font-bold tabular">{d.counts[k]}</dd>
                    </div>
                  ))}
                </dl>
                <div className="relative sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Kind suchen …", "Find child …")} aria-label={t("Kind suchen", "Find child")} className="pl-9" />
                </div>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((c) => {
                  const isAbsent = c.state.startsWith("absent");
                  return (
                    <li key={c.id} className={cn("flex flex-col rounded-2xl bg-card p-4 shadow-[var(--shadow-card)]", isAbsent && "bg-secondary shadow-none")}>
                      <div className="flex items-start gap-3">
                        <span className={cn("grid h-13 w-12 shrink-0 place-items-center rounded-[24px_24px_9px_9px] text-base font-extrabold", avatarTone[c.state] ?? "bg-glow text-glow-ink")} aria-hidden>
                          {initials(`${c.first_name} ${c.last_name}`)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-lg leading-tight font-bold">
                            {c.first_name} <span className="font-medium text-muted-foreground">{c.last_name}</span>
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <StatusBadge map={ATTENDANCE_STATE} value={c.state} />
                            {c.check_in_at && (
                              <span>
                                {t("seit", "since")} {fmtTime(c.check_in_at)}
                              </span>
                            )}
                            {c.check_out_at && (
                              <span>
                                {t("bis", "until")} {fmtTime(c.check_out_at)}
                              </span>
                            )}
                          </div>
                        </div>
                        {c.state === "expected" && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label={t(`Weitere Aktionen für ${c.first_name}`, `More actions for ${c.first_name}`)}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => absent.mutate({ child_id: c.id, status: "absent_sick" })}>{t("Krank", "Sick")}</DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => absent.mutate({ child_id: c.id, status: "absent_excused" })}>{t("Entschuldigt", "Excused")}</DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => absent.mutate({ child_id: c.id, status: "absent_unexcused" })}>{t("Unentschuldigt", "Unexcused")}</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                      {(c.allergies || c.absence) && (
                        <div className="mt-3 space-y-1 text-sm">
                          {c.allergies && (
                            <p className="flex items-start gap-1.5 rounded-lg bg-destructive-soft px-2.5 py-1.5 text-destructive">
                              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {c.allergies}
                            </p>
                          )}
                          {c.absence && (
                            <p className="rounded-lg bg-warning-soft px-2.5 py-1.5 text-warning">
                              {t("Gemeldet", "Reported")}: {c.absence.note ?? c.absence.reason}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="mt-auto pt-4">
                        {c.state === "expected" && (
                          <Button className="h-12 w-full text-base" onClick={() => checkIn.mutate(c.id)} disabled={checkIn.isPending}>
                            <LogIn /> {t("Einchecken", "Check in")}
                          </Button>
                        )}
                        {c.state === "present" && (
                          <Button
                            variant="secondary"
                            className="h-12 w-full text-base"
                            onClick={() => {
                              setPickup("");
                              setCheckout(c);
                            }}
                          >
                            <LogOut /> {t("Abholen", "Pick up")}
                          </Button>
                        )}
                        {isAbsent && (
                          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <UserX className="size-4" aria-hidden /> {t("Heute nicht da", "Not here today")}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </QueryView>
      )}

      <Dialog open={checkout !== null} onOpenChange={(o) => !o && setCheckout(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {checkout?.first_name} {t("abholen", "pick up")}
            </DialogTitle>
            <DialogDescription>{t("Wer holt das Kind ab? Nur berechtigte Personen stehen zur Auswahl.", "Who is picking up? Only authorised people are listed.")}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!checkout || !pickup) return;
              const [type, id] = pickup.split(":");
              checkOut.mutate({ child_id: checkout.id, ...(type === "guardian" ? { guardian_id: Number(id) } : { pickup_person_id: Number(id) }) });
            }}
          >
            <fieldset className="space-y-2">
              <legend className="sr-only">{t("Abholende Person", "Person picking up")}</legend>
              {checkout?.authorized_pickups.map((p) => (
                <label key={`${p.type}:${p.id}`} className="flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                  <input type="radio" name="pickup" value={`${p.type}:${p.id}`} checked={pickup === `${p.type}:${p.id}`} onChange={(e) => setPickup(e.target.value)} className="size-4 accent-[var(--primary)]" />
                  <span>
                    <span className="block font-semibold">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.relation}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <p className="mt-3 text-xs text-muted-foreground">
              {t("Ist die Person nicht aufgeführt, darf das Kind nicht mitgegeben werden. Bitte die Leitung informieren.", "If the person is not listed, the child must not be handed over. Please inform the manager.")}
            </p>
            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setCheckout(null)}>
                {t("Abbrechen", "Cancel")}
              </Button>
              <SubmitButton pending={checkOut.isPending} disabled={!pickup}>
                {t("Abholung bestätigen", "Confirm pickup")}
              </SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function AttendancePage() {
  return (
    <Suspense>
      <Attendance />
    </Suspense>
  );
}
