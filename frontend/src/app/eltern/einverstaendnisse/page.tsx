"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck } from "lucide-react";
import { useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { ConsentForm } from "@/lib/types";

export default function ParentConsents() {
  const t = useT();
  const q = useQuery({ queryKey: ["consents"], queryFn: () => api<ConsentForm[]>("/consent-forms") });
  const answer = useAction((v: { form: number; child_id: number; answer: "yes" | "no" }) => api(`/consent-forms/${v.form}/responses`, { method: "POST", body: { child_id: v.child_id, answer: v.answer } }), {
    success: t("Antwort gespeichert", "Answer saved"),
    invalidate: [["consents"]],
  });
  return (
    <>
      <PageHeader title={t("Einverständnisse", "Consents")} description={t("Sie können Ihre Antwort bis zur Frist ändern.", "You can change your answer until the deadline.")} />
      <QueryView query={q} empty={<EmptyState icon={BookOpenCheck} title={t("Keine Abfragen", "No requests")} />}>
        {(list) => (
          <ul className="space-y-4">
            {list.map((c) => (
              <li key={c.id} className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-bold">{c.title}</h2>
                  <ToneBadge tone={c.is_open ? "info" : "neutral"}>{c.is_open ? `${t("bis", "by")} ${fmtDate(c.due_date)}` : t("Abgeschlossen", "Closed")}</ToneBadge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>
                {c.event_date && <p className="mt-1 text-sm">{t("Termin", "Date")}: {fmtDate(c.event_date)}</p>}
                <ul className="mt-3 space-y-2">
                  {(c.my_children ?? []).map((k) => (
                    <li key={k.child_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm">
                      <span>
                        <b>{k.name.split(" ")[0]}</b>
                        {k.answered_at && <span className="block text-xs text-muted-foreground">{t("beantwortet", "answered")} {fmtDateTime(k.answered_at)}</span>}
                      </span>
                      {c.is_open ? (
                        <span className="flex gap-2" role="group" aria-label={t(`Antwort für ${k.name}`, `Answer for ${k.name}`)}>
                          <Button size="sm" variant={k.answer === "yes" ? "default" : "outline"} aria-pressed={k.answer === "yes"} onClick={() => answer.mutate({ form: c.id, child_id: k.child_id, answer: "yes" })}>{t("Ja", "Yes")}</Button>
                          <Button size="sm" variant={k.answer === "no" ? "destructive" : "outline"} aria-pressed={k.answer === "no"} onClick={() => answer.mutate({ form: c.id, child_id: k.child_id, answer: "no" })}>{t("Nein", "No")}</Button>
                        </span>
                      ) : (
                        <ToneBadge tone={k.answer === "yes" ? "success" : k.answer === "no" ? "danger" : "neutral"}>{k.answer === "yes" ? t("Ja", "Yes") : k.answer === "no" ? t("Nein", "No") : "–"}</ToneBadge>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
