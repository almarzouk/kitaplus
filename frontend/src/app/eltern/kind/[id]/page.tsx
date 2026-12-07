"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Phone } from "lucide-react";
import { useParams } from "next/navigation";
import { GroupChip } from "@/components/app/kita";
import { KeyValues, PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { api } from "@/lib/api";
import { fmtAge, fmtDate, fmtTime, fmtWeekday } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ATTENDANCE_STATE, RELATION, VACCINATION, lbl } from "@/lib/labels";
import type { Age } from "@/lib/types";

interface Child {
  id: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  age: Age;
  photo_consent: boolean;
  group: { id: number; name: string; color: string } | null;
  guardians: { id: number; first_name: string; last_name: string; relation: string; phone: string | null; has_custody: boolean }[];
  pickup_persons: { id: number; name: string; relation: string; phone: string | null; valid_until: string | null }[];
  emergency_contacts: { id: number; name: string; relation: string; phone: string; priority: number }[];
  health: { allergies: string | null; instructions: string | null; doctor_name: string | null; doctor_phone: string | null } | null;
  vaccination: { status: string; proof_date: string | null } | null;
  contract: { contract_no: string; start_date: string; weekly_hours: number; daily_start: string | null; daily_end: string | null } | null;
  attendance: { day: string; status: string; check_in_at: string | null; check_out_at: string | null; picked_up_by: string | null }[];
}

export default function ParentChildPage() {
  const t = useT();
  const { locale } = useLocale();
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ["parent-child", id], queryFn: () => api<Child>(`/parent/children/${id}`) });
  const portfolio = useQuery({ queryKey: ["portfolio", id], queryFn: () => api<{ id: number; title: string; text: string; entry_date: string; author: string }[]>(`/children/${id}/portfolio`) });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  return (
    <>
      <PageHeader back={{ href: "/eltern", label: t("Übersicht", "Overview") }} title={`${c.first_name} ${c.last_name}`} meta={<><GroupChip group={c.group} /><span className="text-sm text-muted-foreground">{fmtAge(c.age)}</span></>} />
      <div className="space-y-5">
        {c.health?.allergies && (
          <p className="flex items-start gap-2 rounded-xl bg-destructive-soft p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden /> {c.health.allergies}
          </p>
        )}
        <Panel title={t("Diese Woche", "This week")} bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {c.attendance.slice(0, 5).map((d) => (
              <li key={d.day} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                <span className="font-medium">
                  {fmtWeekday(d.day)} {fmtDate(d.day).slice(0, 6)}
                </span>
                <StatusBadge map={ATTENDANCE_STATE} value={d.status} />
                <span className="text-muted-foreground tabular">{d.check_in_at ? `${fmtTime(d.check_in_at)} – ${d.check_out_at ? fmtTime(d.check_out_at) : "…"}` : "–"}</span>
              </li>
            ))}
          </ul>
        </Panel>
        {(portfolio.data ?? []).length > 0 && (
          <Panel title={t("Aus dem Kita-Alltag", "From Kita life")}>
            <ul className="space-y-3">
              {portfolio.data!.map((p) => (
                <li key={p.id} className="rounded-xl bg-muted/60 p-4 text-sm">
                  <p className="font-semibold">{p.title}</p>
                  <p className="mt-1">{p.text}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {fmtDate(p.entry_date)} · {p.author}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel title={t("Wer darf abholen?", "Who may pick up?")}>
          <ul className="space-y-2 text-sm">
            {c.guardians.filter((g) => g.has_custody).map((g) => (
              <li key={`g${g.id}`}>
                <b>{g.first_name} {g.last_name}</b> <span className="text-muted-foreground">· {lbl(RELATION, g.relation, locale)}</span>
              </li>
            ))}
            {c.pickup_persons.map((p) => (
              <li key={`p${p.id}`}>
                <b>{p.name}</b> <span className="text-muted-foreground">· {p.relation}{p.valid_until && ` · ${t("bis", "until")} ${fmtDate(p.valid_until)}`}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">{t("Änderungen bitte schriftlich bei der Kita-Leitung.", "Please send changes in writing to the Kita manager.")}</p>
        </Panel>
        <Panel title={t("Notfallkontakte", "Emergency contacts")}>
          <ul className="space-y-2 text-sm">
            {c.emergency_contacts.map((e) => (
              <li key={e.id} className="flex justify-between gap-2">
                <span>{e.priority}. {e.name} <span className="text-muted-foreground">· {e.relation}</span></span>
                <a href={`tel:${e.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 font-medium text-primary"><Phone className="size-4" aria-hidden /> {e.phone}</a>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t("Vertrag und Gesundheit", "Contract and health")}>
          <KeyValues
            items={[
              [t("Betreuungszeit", "Care hours"), c.contract ? `${c.contract.weekly_hours} ${t("Std./Woche", "h/week")}${c.contract.daily_start ? ` · ${c.contract.daily_start}–${c.contract.daily_end}` : ""}` : "–"],
              [t("Vertrag seit", "Contract since"), fmtDate(c.contract?.start_date)],
              [t("Masernschutz", "Measles protection"), c.vaccination ? <StatusBadge key="v" map={VACCINATION} value={c.vaccination.status} /> : "–"],
              [t("Kinderarzt", "Paediatrician"), c.health?.doctor_name ?? "–"],
              [t("Fotoerlaubnis", "Photo consent"), c.photo_consent ? t("Ja", "Yes") : <ToneBadge key="p" tone="neutral">{t("Nein", "No")}</ToneBadge>],
            ]}
          />
        </Panel>
      </div>
    </>
  );
}
