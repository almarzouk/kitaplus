"use client";

import { Clock, Download, FileX } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, StatusBadge } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, fileUrl } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { CONTRACT_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";

interface Contract {
  id: number;
  child_id: number;
  contract_no: string;
  start_date: string;
  end_date: string | null;
  status: string;
  meals_included: boolean;
  notes: string | null;
  schedules: { id: number; weekly_hours: number; daily_start: string | null; daily_end: string | null; valid_from: string; valid_to: string | null }[];
  settling_period: { start_date: string; end_date: string; model: string; notes: string | null } | null;
  child: { id: number; first_name: string; last_name: string; birth_date: string };
}

function ChangeHours({ id, onDone }: { id: number; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const change = useAction((b: Record<string, unknown>) => api(`/contracts/${id}/change-hours`, { method: "POST", body: b }), {
    success: t("Buchungszeit geändert", "Booked hours changed"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Clock /> {t("Stunden ändern", "Change hours")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Buchungszeit ändern", "Change booked hours")}</DialogTitle>
          <DialogDescription>{t("Die Änderung gilt ab dem gewählten Monat und wird im nächsten Beitragslauf berücksichtigt.", "The change applies from the chosen date and is used in the next fee run.")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            change.mutate({ weekly_hours: Number(f.weekly_hours), valid_from: f.valid_from });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Wochenstunden", "Weekly hours")} htmlFor="ch-hours">
              <select id="ch-hours" name="weekly_hours" className={selectClass}>
                {[25, 35, 45].map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Gültig ab", "Valid from")} htmlFor="ch-from" required>
              <Input id="ch-from" name="valid_from" type="date" required />
            </Field>
          </div>
          <DialogFooter>
            <SubmitButton pending={change.isPending}>{t("Speichern", "Save")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Terminate({ id, onDone }: { id: number; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const end = useAction((b: Record<string, unknown>) => api(`/contracts/${id}/terminate`, { method: "POST", body: b }), {
    success: t("Kündigung erfasst", "Termination recorded"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileX /> {t("Kündigen", "Terminate")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Vertrag kündigen", "Terminate contract")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            end.mutate(f.reason ? f : { end_date: f.end_date });
          }}
        >
          <Field label={t("Vertragsende", "End date")} htmlFor="te-end" required>
            <Input id="te-end" name="end_date" type="date" required />
          </Field>
          <Field label={t("Grund", "Reason")} htmlFor="te-reason">
            <Textarea id="te-reason" name="reason" rows={2} placeholder={t("z. B. Schulbeginn, Umzug", "e.g. school start, moving")} />
          </Field>
          <DialogFooter>
            <SubmitButton pending={end.isPending} variant="destructive">
              {t("Kündigung erfassen", "Record termination")}
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function ContractPage() {
  const t = useT();
  const me = useSession();
  const { id } = useParams<{ id: string }>();
  const q = useApi<Contract>(`/contracts/${id}`);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const write = can(me, "contracts.write") && c.status === "active";
  const refetch = () => void q.refetch();
  return (
    <>
      <PageHeader
        back={{ href: "/app/vertraege", label: t("Verträge", "Contracts") }}
        title={c.contract_no}
        meta={
          <>
            <StatusBadge map={CONTRACT_STATUS} value={c.status} />
            <Link href={`/app/kinder/${c.child.id}`} className="text-sm font-semibold text-primary">
              {c.child.first_name} {c.child.last_name}
            </Link>
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <a href={fileUrl(`/contracts/${c.id}/pdf`)}>
                <Download /> PDF
              </a>
            </Button>
            {write && <ChangeHours id={c.id} onDone={refetch} />}
            {write && <Terminate id={c.id} onDone={refetch} />}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t("Vertrag", "Contract")}>
          <KeyValues
            items={[
              [t("Beginn", "Start"), fmtDate(c.start_date)],
              [t("Ende", "End"), c.end_date ? fmtDate(c.end_date) : t("unbefristet", "open-ended")],
              [t("Mittagessen", "Lunch"), c.meals_included ? t("Ja", "Yes") : t("Nein", "No")],
              [t("Notizen", "Notes"), c.notes ?? "–"],
            ]}
          />
        </Panel>
        <Panel title={t("Eingewöhnung", "Settling-in")}>
          {c.settling_period ? (
            <KeyValues
              items={[
                [t("Zeitraum", "Period"), `${fmtDate(c.settling_period.start_date)} – ${fmtDate(c.settling_period.end_date)}`],
                [t("Modell", "Model"), c.settling_period.model === "berliner" ? t("Berliner Modell", "Berlin model") : c.settling_period.model === "muenchener" ? t("Münchener Modell", "Munich model") : c.settling_period.model],
              ]}
            />
          ) : (
            <p className="text-sm text-muted-foreground">–</p>
          )}
        </Panel>
        <Panel title={t("Buchungszeiten", "Booked hours")} className="lg:col-span-2">
          <ul className="divide-y text-sm">
            {c.schedules.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-semibold">
                  {s.weekly_hours} {t("Std./Woche", "h/week")}
                  {s.daily_start && ` · ${s.daily_start}–${s.daily_end}`}
                </span>
                <span className="text-muted-foreground">
                  {t("ab", "from")} {fmtDate(s.valid_from)}
                  {s.valid_to && ` ${t("bis", "to")} ${fmtDate(s.valid_to)}`}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
