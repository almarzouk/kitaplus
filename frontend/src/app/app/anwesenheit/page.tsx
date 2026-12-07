"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LogIn, LogOut, MoreHorizontal, Search, UserX } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { GroupDot } from "@/components/app/kita";
import type { Group } from "@/lib/types";
import { SubmitButton, useAction } from "@/components/app/form";
import { PageHeader, StatusBadge } from "@/components/app/page";
import { EmptyState, LoadingState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtTime, initials } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ATTENDANCE_STATE } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { cn } from "@/lib/utils";

interface Pickup {
  type: "guardian" | "pickup_person";
  id: number;
  name: string;
  relation: string | null;
}

interface Row {
  id: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  state: string;
  check_in_at: string | null;
  check_out_at: string | null;
  absence: { reason: string; note: string | null } | null;
  allergies: string | null;
  instructions: string | null;
  authorized_pickups: Pickup[];
}

interface Today {
  group: { id: number; name: string; color: string };
  day: string;
  counts: { expected: number; present: number; picked_up: number; absent: number };
  children: Row[];
}

const avatarTone: Record<string, string> = {
  present: "bg-success-soft text-success ring-success/30",
  picked_up: "bg-info-soft text-info ring-info/30",
  expected: "bg-muted text-muted-foreground ring-border",
};

function Attendance() {
  const t = useT();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const groups = useApi<Group[]>("/groups");
  const groupId = Number(sp.get("gruppe")) || groups.data?.[0]?.id || null;
  const today = useApi<Today>(groupId ? "/attendance/today" : null, { group_id: groupId ?? undefined }, { refetchInterval: 30_000 });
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
      <PageHeader title={t("Anwesenheit", "Attendance")} description={t("Ein- und Auschecken für heute. Abholen dürfen nur berechtigte Personen.", "Check in and out for today. Only authorised people may pick up.")} />
      {groups.data && groups.data.length > 1 && (
        <nav aria-label={t("Gruppe wählen", "Choose group")} className="mb-5 flex gap-2 overflow-x-auto pb-1">
          {groups.data.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === groupId}
              onClick={() => router.replace(`${pathname}?gruppe=${g.id}`, { scroll: false })}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                g.id === groupId ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
              )}
            >
              <GroupDot color={g.color} /> {g.name}
              <span className="tabular opacity-75">
                {g.present_now}/{g.children_count}
              </span>
            </button>
          ))}
        </nav>
      )}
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
                      ["present", t("Anwesend", "Present"), "bg-success-soft text-success"],
                      ["expected", t("Erwartet", "Expected"), "bg-secondary text-muted-foreground"],
                      ["picked_up", t("Abgeholt", "Picked up"), "bg-info-soft text-info"],
                      ["absent", t("Abwesend", "Absent"), "bg-warning-soft text-warning"],
                    ] as const
                  ).map(([k, label, cls]) => (
                    <div key={k} className={cn("flex items-center gap-1.5 rounded-full px-3 py-1", cls)}>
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
                    <li key={c.id} className={cn("flex flex-col rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]", isAbsent && "opacity-80")}>
                      <div className="flex items-start gap-3">
                        <span className={cn("grid size-12 shrink-0 place-items-center rounded-full text-base font-bold ring-2", avatarTone[c.state] ?? "bg-warning-soft text-warning ring-warning/30")} aria-hidden>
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
                            variant="outline"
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
