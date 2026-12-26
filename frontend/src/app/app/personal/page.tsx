"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/app/data-table";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { GroupChip } from "@/components/app/kita";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { fmtDate } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { lbl, STAFF_ABSENCE } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { Group } from "@/lib/types";

interface StaffRow {
  id: number;
  facility_id: number;
  facility: string;
  first_name: string;
  last_name: string;
  position: string;
  weekly_hours: number;
  counts_for_ratio: boolean;
  employed_since: string;
  group: { id: number; name: string; color: string } | null;
  has_login: boolean;
  absent_today: string | null;
}

function Create() {
  const t = useT();
  const { facility } = useFacility();
  const groups = useApi<Group[]>("/groups");
  const [open, setOpen] = useState(false);
  const [ratio, setRatio] = useState(true);
  const create = useAction((b: Record<string, unknown>) => api("/staff", { method: "POST", body: b }), {
    success: t("Mitarbeiter/in angelegt", "Staff member created"),
    invalidate: [["/staff"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t("Neue Fachkraft", "New staff member")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Fachkraft anlegen", "Create staff member")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const body: Record<string, unknown> = { ...f, facility_id: facility?.id, weekly_hours: Number(f.weekly_hours), counts_for_ratio: ratio };
            if (f.group_id) body.group_id = Number(f.group_id);
            else delete body.group_id;
            create.mutate(body);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Vorname", "First name")} htmlFor="st-first" required>
              <Input id="st-first" name="first_name" required />
            </Field>
            <Field label={t("Nachname", "Last name")} htmlFor="st-last" required>
              <Input id="st-last" name="last_name" required />
            </Field>
            <Field label={t("Funktion", "Position")} htmlFor="st-pos" required>
              <Input id="st-pos" name="position" required defaultValue="Erzieher/in" />
            </Field>
            <Field label={t("Wochenstunden", "Weekly hours")} htmlFor="st-hours" required>
              <Input id="st-hours" name="weekly_hours" type="number" min={1} max={40} defaultValue={39} required />
            </Field>
            <Field label={t("Gruppe", "Group")} htmlFor="st-group">
              <select id="st-group" name="group_id" className={selectClass}>
                <option value="">{t("Keine (Springerkraft)", "None (floater)")}</option>
                {(groups.data ?? [])
                  .filter((g) => g.facility_id === facility?.id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label={t("Beschäftigt seit", "Employed since")} htmlFor="st-since" required>
              <Input id="st-since" name="employed_since" type="date" required />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={ratio} onCheckedChange={(v) => setRatio(v === true)} /> {t("Zählt für den Personalschlüssel", "Counts towards the staffing ratio")}
          </label>
          <DialogFooter>
            <SubmitButton pending={create.isPending}>{t("Anlegen", "Create")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Staff() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const q = useApi<StaffRow[]>("/staff");
  return (
    <>
      <PageHeader title={t("Personal", "Staff")} description={t("Fachkräfte, Qualifikationen und Abwesenheiten.", "Staff, qualifications and absences.")} actions={can(me, "staff.write") && <Create />} />
      <QueryView query={q} empty={<EmptyState title={t("Noch kein Personal", "No staff yet")} />}>
        {(rows) => (
          <DataTable
            caption={t("Personal", "Staff")}
            rows={rows}
            rowKey={(s) => String(s.id)}
            href={(s) => `/app/personal/${s.id}`}
            columns={[
              { key: "name", header: "Name", primary: true, cell: (s) => `${s.last_name}, ${s.first_name}` },
              { key: "pos", header: t("Funktion", "Position"), cell: (s) => s.position },
              { key: "group", header: t("Gruppe", "Group"), cell: (s) => <GroupChip group={s.group} /> },
              { key: "hours", header: t("Std./Woche", "h/week"), cell: (s) => s.weekly_hours, align: "right", hideOnMobile: true },
              { key: "since", header: t("Seit", "Since"), cell: (s) => fmtDate(s.employed_since), hideOnMobile: true },
              {
                key: "today",
                header: t("Heute", "Today"),
                cell: (s) => (s.absent_today ? <ToneBadge tone="warning">{lbl(STAFF_ABSENCE, s.absent_today, locale)}</ToneBadge> : <span className="text-muted-foreground">{t("im Dienst", "on duty")}</span>),
              },
            ]}
          />
        )}
      </QueryView>
    </>
  );
}
