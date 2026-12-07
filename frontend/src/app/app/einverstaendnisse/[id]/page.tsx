"use client";

import { useParams } from "next/navigation";
import { KeyValues, PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import type { ConsentForm } from "@/lib/types";

type Answer = { child_id: number; name: string; group: string; answer: "yes" | "no" | null; comment: string | null; answered_at: string | null };

export default function ConsentPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const q = useApi<ConsentForm & { children: Answer[] }>(`/consent-forms/${id}`);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  const missing = c.children.filter((a) => a.answer === null);
  const yes = c.children.filter((a) => a.answer === "yes").length;
  const no = c.children.filter((a) => a.answer === "no").length;
  return (
    <>
      <PageHeader back={{ href: "/app/einverstaendnisse", label: t("Einverständnisse", "Consents") }} title={c.title} description={c.description} />
      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <div className="space-y-6">
          <Panel>
            <KeyValues
              className="sm:grid-cols-1"
              items={[
                [t("Für", "For"), c.group ?? c.facility],
                [t("Termin", "Date"), fmtDate(c.event_date)],
                [t("Antwort bis", "Reply by"), fmtDate(c.due_date)],
                [t("Stand", "Status"), `${yes} ${t("ja", "yes")} · ${no} ${t("nein", "no")} · ${missing.length} ${t("ausstehend", "pending")}`],
              ]}
            />
          </Panel>
          <Panel title={`${t("Fehlende Antworten", "Missing replies")} (${missing.length})`}>
            {missing.length === 0 ? (
              <p className="text-sm text-success">{t("Alle Eltern haben geantwortet.", "All parents have replied.")}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {missing.map((a) => (
                  <li key={a.child_id}>
                    {a.name} <span className="text-muted-foreground">· {a.group}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title={t("Antworten", "Replies")} bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {c.children
              .filter((a) => a.answer !== null)
              .map((a) => (
                <li key={a.child_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                  <span>
                    <span className="font-medium">{a.name}</span> <span className="text-muted-foreground">· {a.group}</span>
                    {a.comment && <span className="block text-muted-foreground">„{a.comment}“</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{fmtDateTime(a.answered_at)}</span>
                    <ToneBadge tone={a.answer === "yes" ? "success" : "danger"}>{a.answer === "yes" ? t("Ja", "Yes") : t("Nein", "No")}</ToneBadge>
                  </span>
                </li>
              ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
