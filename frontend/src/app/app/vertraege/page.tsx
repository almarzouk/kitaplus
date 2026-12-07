"use client";

import { Suspense } from "react";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams } from "@/components/app/data-table";
import { PageHeader, StatusBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { CONTRACT_STATUS } from "@/lib/labels";
import { usePaged } from "@/lib/query";

interface Contract {
  id: number;
  contract_no: string;
  start_date: string;
  end_date: string | null;
  status: string;
  child_id: number;
  first_name: string;
  last_name: string;
  facility: string;
  weekly_hours: number;
}

function Contracts() {
  const t = useT();
  const lp = useListParams();
  const q = usePaged<Contract>("/contracts", { page: lp.page, q: lp.get("q"), status: lp.get("status") });
  return (
    <>
      <PageHeader title={t("Betreuungsverträge", "Care contracts")} description={t("Verträge mit Buchungszeiten, Eingewöhnung und Kündigung.", "Contracts with booked hours, settling-in and termination.")} />
      <Toolbar>
        <SearchBox value={lp.get("q")} onChange={(v) => lp.set({ q: v })} />
        <FilterSelect
          label="Status"
          value={lp.get("status")}
          onChange={(v) => lp.set({ status: v })}
          options={Object.entries(CONTRACT_STATUS).map(([k, v]) => ({ value: k, label: t(v.de, v.en) }))}
        />
      </Toolbar>
      <QueryView query={q} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Verträge", "No contracts")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Verträge", "Contracts")}
              rows={p.data}
              rowKey={(c) => String(c.id)}
              href={(c) => `/app/vertraege/${c.id}`}
              columns={[
                { key: "no", header: t("Vertrag", "Contract"), primary: true, cell: (c) => <span className="font-mono text-sm">{c.contract_no}</span> },
                { key: "child", header: t("Kind", "Child"), cell: (c) => `${c.last_name}, ${c.first_name}` },
                { key: "hours", header: t("Std./Woche", "h/week"), cell: (c) => c.weekly_hours, align: "right" },
                { key: "start", header: t("Beginn", "Start"), cell: (c) => fmtDate(c.start_date), hideOnMobile: true },
                { key: "facility", header: "Kita", cell: (c) => c.facility, hideOnMobile: true },
                { key: "status", header: "Status", cell: (c) => <StatusBadge map={CONTRACT_STATUS} value={c.status} /> },
              ]}
            />
            <Pagination page={p.meta.page} totalPages={p.meta.pages} total={p.meta.total} onPage={(n) => lp.set({ page: n }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function ContractsPage() {
  return (
    <Suspense>
      <Contracts />
    </Suspense>
  );
}
