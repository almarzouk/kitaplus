"use client";

import { useQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { DataTable, Pagination, useListParams } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { page } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";

interface Entry {
  id: number;
  action: string;
  entity_type: string;
  created_at: string;
  actor: string | null;
}

function Log() {
  const t = useT();
  const lp = useListParams();
  const q = useQuery({ queryKey: ["platform-audit", lp.page], queryFn: () => page<Entry>("/platform/audit", { page: lp.page }), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title={t("Sicherheitsprotokoll", "Security log")} description={t("Anmeldungen und Plattform-Aktionen. Fachliche Zugriffe sehen nur die Träger selbst.", "Sign-ins and platform actions. Business access is visible to providers only.")} />
      <QueryView query={q} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Einträge", "No entries")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Sicherheitsprotokoll", "Security log")}
              dense
              rows={p.data}
              rowKey={(e) => String(e.id)}
              columns={[
                { key: "time", header: t("Zeitpunkt", "Time"), primary: true, cell: (e) => fmtDateTime(e.created_at) },
                { key: "actor", header: t("Konto", "Account"), cell: (e) => e.actor ?? t("System", "System") },
                { key: "action", header: t("Aktion", "Action"), cell: (e) => <span className="font-mono text-xs">{e.action}</span> },
              ]}
            />
            <Pagination page={p.meta.page} totalPages={p.meta.pages} total={p.meta.total} onPage={(n) => lp.set({ page: n }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function PlatformAudit() {
  return (
    <Suspense>
      <Log />
    </Suspense>
  );
}
