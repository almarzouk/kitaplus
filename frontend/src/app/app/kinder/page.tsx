"use client";

import { AlertCircle, CameraOff } from "lucide-react";
import { Suspense } from "react";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams } from "@/components/app/data-table";
import { GroupChip } from "@/components/app/kita";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { fmtAge, fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi, usePaged } from "@/lib/query";
import type { ChildRow, Group } from "@/lib/types";

function Children() {
  const t = useT();
  const lp = useListParams({ status: "active" });
  const groups = useApi<Group[]>("/groups");
  const list = usePaged<ChildRow>("/children", { page: lp.page, per_page: 25, q: lp.get("q"), group_id: lp.get("gruppe"), status: lp.get("status") });
  return (
    <>
      <PageHeader title={t("Kinder", "Children")} description={t("Alle Kinder, auf die Sie Zugriff haben.", "All children you have access to.")} />
      <Toolbar>
        <SearchBox value={lp.get("q")} onChange={(v) => lp.set({ q: v })} placeholder={t("Name suchen …", "Search name …")} />
        <FilterSelect
          label={t("Gruppe", "Group")}
          value={lp.get("gruppe")}
          onChange={(v) => lp.set({ gruppe: v })}
          options={(groups.data ?? []).map((g) => ({ value: String(g.id), label: `${g.name} (${g.facility})` }))}
        />
        <FilterSelect
          label="Status"
          value={lp.get("status") === "active" ? "active" : lp.get("status")}
          onChange={(v) => lp.set({ status: v || "all" })}
          emptyLabel={t("Alle Status", "All statuses")}
          options={[
            { value: "active", label: t("Aktiv", "Active") },
            { value: "archived", label: t("Archiviert", "Archived") },
          ]}
        />
      </Toolbar>
      <QueryView query={list} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Kinder gefunden", "No children found")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Kinder", "Children")}
              rows={p.data}
              rowKey={(c) => String(c.id)}
              href={(c) => `/app/kinder/${c.id}`}
              columns={[
                {
                  key: "name",
                  header: "Name",
                  primary: true,
                  cell: (c) => (
                    <span className="inline-flex items-center gap-1.5">
                      {c.last_name}, {c.first_name}
                      {c.has_allergies && <AlertCircle className="size-4 text-destructive" aria-label={t("Allergie", "Allergy")} />}
                      {!c.photo_consent && <CameraOff className="size-4 text-muted-foreground" aria-label={t("Keine Fotoerlaubnis", "No photo consent")} />}
                    </span>
                  ),
                },
                { key: "age", header: t("Alter", "Age"), cell: (c) => fmtAge(c.age) },
                { key: "birth", header: t("Geburtsdatum", "Date of birth"), cell: (c) => fmtDate(c.birth_date), hideOnMobile: true },
                { key: "group", header: t("Gruppe", "Group"), cell: (c) => <GroupChip group={c.group} /> },
                { key: "facility", header: t("Kita", "Kita"), cell: (c) => c.facility, hideOnMobile: true },
              ]}
            />
            <Pagination page={p.meta.page} totalPages={p.meta.pages} total={p.meta.total} onPage={(n) => lp.set({ page: n }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function ChildrenPage() {
  return (
    <Suspense>
      <Children />
    </Suspense>
  );
}
