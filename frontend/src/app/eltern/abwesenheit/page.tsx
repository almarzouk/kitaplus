"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActionDialog, Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { PageHeader, Panel } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { fmtDate, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ABSENCE_REASON, lbl } from "@/lib/labels";

interface Notice {
  id: number;
  child_id: number;
  child_name: string;
  date_from: string;
  date_to: string;
  reason: string;
  note: string | null;
}

export default function Absence() {
  const t = useT();
  const { locale } = useLocale();
  const qc = useQueryClient();
  const kids = useQuery({ queryKey: ["parent-overview"], queryFn: () => api<{ children: { id: number; first_name: string }[] }>("/parent/overview") });
  const notices = useQuery({ queryKey: ["notices"], queryFn: () => api<Notice[]>("/absence-notices") });
  const [from, setFrom] = useState(todayIso());
  const report = useAction((b: Record<string, unknown>) => api("/absence-notices", { method: "POST", body: b }), {
    success: t("Abmeldung gesendet. Die Gruppe ist informiert.", "Absence sent. The group has been informed."),
    invalidate: [["notices"], ["parent-overview"]],
  });
  const withdraw = useAction((id: number) => api(`/absence-notices/${id}`, { method: "DELETE" }), { success: t("Zurückgenommen", "Withdrawn"), onSuccess: () => void qc.invalidateQueries({ queryKey: ["notices"] }) });
  return (
    <>
      <PageHeader title={t("Krank- oder abmelden", "Report absence")} description={t("Die Erzieherinnen und Erzieher sehen Ihre Meldung sofort in der Anwesenheitsliste.", "Educators see your report immediately in the attendance list.")} />
      <Panel>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
            const body: Record<string, unknown> = { ...f, child_id: Number(f.child_id) };
            if (!f.note) delete body.note;
            report.mutate(body, { onSuccess: () => form.reset() });
          }}
        >
          <Field label={t("Kind", "Child")} htmlFor="ab-child" required>
            <select id="ab-child" name="child_id" className={selectClass} required>
              {(kids.data?.children ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.first_name}</option>
              ))}
            </select>
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("Grund", "Reason")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(ABSENCE_REASON).map(([k, v], i) => (
                <label key={k} className="flex cursor-pointer items-center justify-center rounded-xl border p-3 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                  <input type="radio" name="reason" value={k} defaultChecked={i === 0} className="sr-only" />
                  {v[locale]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Von", "From")} htmlFor="ab-from" required>
              <Input id="ab-from" name="date_from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} min={todayIso()} required />
            </Field>
            <Field label={t("Bis", "To")} htmlFor="ab-to" required>
              <Input id="ab-to" name="date_to" type="date" defaultValue={todayIso()} min={from} required />
            </Field>
          </div>
          <Field label={t("Nachricht an die Gruppe (optional)", "Note to the group (optional)")} htmlFor="ab-note">
            <Textarea id="ab-note" name="note" rows={2} maxLength={500} />
          </Field>
          <SubmitButton pending={report.isPending} size="lg" className="w-full">{t("Abmeldung senden", "Send absence")}</SubmitButton>
        </form>
      </Panel>
      <h2 className="mt-8 mb-3 font-bold">{t("Ihre Meldungen", "Your reports")}</h2>
      <QueryView query={notices} empty={<EmptyState title={t("Keine offenen Meldungen", "No open reports")} />}>
        {(list) => (
          <ul className="space-y-2">
            {list.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-2 rounded-2xl border bg-card p-4 text-sm">
                <span>
                  <b>{n.child_name}</b> · {lbl(ABSENCE_REASON, n.reason, locale)}
                  <span className="block text-muted-foreground">{fmtDate(n.date_from)}{n.date_to !== n.date_from && ` – ${fmtDate(n.date_to)}`}</span>
                </span>
                {n.date_to >= todayIso() && (
                  <ActionDialog title={t("Meldung zurücknehmen?", "Withdraw report?")} confirmLabel={t("Zurücknehmen", "Withdraw")} onConfirm={() => withdraw.mutateAsync(n.id)} trigger={<Button size="sm" variant="ghost">{t("Zurücknehmen", "Withdraw")}</Button>} />
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
