"use client";

import { CalendarX } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { GroupChip } from "@/components/app/kita";
import { KeyValues, PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { EmptyState, ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtDate, fmtWeekday, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";

interface StaffDetail {
  id: number;
  first_name: string;
  last_name: string;
  facility: string;
  position: string;
  weekly_hours: number;
  counts_for_ratio: boolean;
  employed_since: string;
  group: { id: number; name: string; color: string } | null;
  has_login: boolean;
  qualifications: { id: number; title: string; obtained_on: string; valid_until: string | null }[];
  absences: { id: number; date_from: string; date_to: string; reason: string }[];
  upcoming_shifts: { id: number; day: string; starts_at: string; ends_at: string; group_name: string }[];
}

const REASONS: [string, string, string][] = [
  ["krank", "Krankheit", "Illness"],
  ["urlaub", "Urlaub", "Holiday"],
  ["fortbildung", "Fortbildung", "Training"],
];

function Absence({ staffId, onDone }: { staffId: number; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const add = useAction((b: Record<string, unknown>) => api("/staff-absences", { method: "POST", body: b }), {
    success: t("Abwesenheit eingetragen", "Absence recorded"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CalendarX /> {t("Abwesenheit", "Absence")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Abwesenheit eintragen", "Record absence")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            add.mutate({ ...f, staff_id: staffId });
          }}
        >
          <Field label={t("Grund", "Reason")} htmlFor="ab-reason">
            <select id="ab-reason" name="reason" className={selectClass}>
              {REASONS.map(([k, de, en]) => (
                <option key={k} value={k}>
                  {t(de, en)}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Von", "From")} htmlFor="ab-from" required>
              <Input id="ab-from" name="date_from" type="date" defaultValue={todayIso()} required />
            </Field>
            <Field label={t("Bis", "To")} htmlFor="ab-to" required>
              <Input id="ab-to" name="date_to" type="date" defaultValue={todayIso()} required />
            </Field>
          </div>
          <DialogFooter>
            <SubmitButton pending={add.isPending}>{t("Speichern", "Save")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function StaffPage() {
  const t = useT();
  const me = useSession();
  const { id } = useParams<{ id: string }>();
  const q = useApi<StaffDetail>(`/staff/${id}`);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  const today = todayIso();
  return (
    <>
      <PageHeader
        back={{ href: "/app/personal", label: t("Personal", "Staff") }}
        title={`${s.first_name} ${s.last_name}`}
        meta={
          <>
            <span className="text-sm text-muted-foreground">{s.position}</span>
            {s.group && <GroupChip group={s.group} />}
          </>
        }
        actions={can(me, "staff.write") && <Absence staffId={s.id} onDone={() => void q.refetch()} />}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("Beschäftigung", "Employment")}>
          <KeyValues
            items={[
              [t("Einrichtung", "Facility"), s.facility],
              [t("Wochenstunden", "Weekly hours"), s.weekly_hours],
              [t("Beschäftigt seit", "Employed since"), fmtDate(s.employed_since)],
              [t("Personalschlüssel", "Staffing ratio"), s.counts_for_ratio ? t("zählt mit", "counts") : t("zählt nicht", "does not count")],
              [t("Zugang zur App", "App access"), s.has_login ? t("Ja", "Yes") : t("Nein", "No")],
            ]}
          />
        </Panel>
        <Panel title={t("Qualifikationen", "Qualifications")}>
          <ul className="divide-y text-sm">
            {s.qualifications.map((q) => {
              const expired = q.valid_until !== null && q.valid_until < today;
              return (
                <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-medium">{q.title}</span>
                  <span className="text-muted-foreground">
                    {fmtDate(q.obtained_on)}
                    {q.valid_until && (
                      <ToneBadge tone={expired ? "danger" : "neutral"} className="ml-2">
                        {t("gültig bis", "valid until")} {fmtDate(q.valid_until)}
                      </ToneBadge>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title={t("Nächste Dienste", "Upcoming shifts")}>
          {s.upcoming_shifts.length === 0 ? (
            <EmptyState title={t("Keine Dienste geplant", "No shifts planned")} />
          ) : (
            <ul className="divide-y text-sm">
              {s.upcoming_shifts.slice(0, 10).map((sh) => (
                <li key={sh.id} className="flex justify-between py-2">
                  <span>
                    {fmtWeekday(sh.day)} {fmtDate(sh.day)}
                  </span>
                  <span className="text-muted-foreground tabular">
                    {sh.starts_at}–{sh.ends_at} · {sh.group_name}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("Abwesenheiten", "Absences")}>
          {s.absences.length === 0 ? (
            <EmptyState title={t("Keine Abwesenheiten", "No absences")} />
          ) : (
            <ul className="divide-y text-sm">
              {s.absences.map((a) => (
                <li key={a.id} className="flex justify-between py-2">
                  <span>{t(...((REASONS.find((r) => r[0] === a.reason)?.slice(1) as [string, string]) ?? [a.reason, a.reason]))}</span>
                  <span className="text-muted-foreground">
                    {fmtDate(a.date_from)} – {fmtDate(a.date_to)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
