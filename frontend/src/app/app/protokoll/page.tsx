"use client";

import { Suspense } from "react";
import { DataTable, FilterSelect, Pagination, Toolbar, useListParams } from "@/components/app/data-table";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { usePaged } from "@/lib/query";

interface AuditEvent {
  id: number;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  user: string | null;
  created_at: string;
}

const ACTIONS: Record<string, [string, string]> = {
  "child.viewed": ["Kinderakte geöffnet", "Child record viewed"],
  "child.health_updated": ["Gesundheitsdaten geändert", "Health data changed"],
  "child.pickup_person_added": ["Abholberechtigung erteilt", "Pickup authorised"],
  "dsgvo.export": ["Datenauskunft erstellt", "Data export created"],
  "dsgvo.erase": ["Daten gelöscht", "Data erased"],
  "dsgvo.retention_erase": ["Löschfrist abgelaufen", "Retention period erased"],
  "auth.login": ["Anmeldung", "Sign-in"],
  "auth.login_failed": ["Fehlgeschlagene Anmeldung", "Failed sign-in"],
  "auth.refresh_reuse": ["Token-Wiederverwendung erkannt", "Token reuse detected"],
  "attendance.check_in": ["Eingecheckt", "Checked in"],
  "attendance.check_out": ["Abgeholt", "Picked up"],
  "fee_run.confirmed": ["Beitragslauf bestätigt", "Fee run confirmed"],
  "fee_run.sepa_exported": ["SEPA-Datei erzeugt", "SEPA file generated"],
  "contract.created": ["Vertrag erstellt", "Contract created"],
  "consent.answered": ["Einverständnis beantwortet", "Consent answered"],
  "message.sent": ["Nachricht gesendet", "Message sent"],
};

const FILTERS: [string, string, string][] = [
  ["child.", "Kinderakten", "Child records"],
  ["dsgvo.", "Datenschutz", "Data protection"],
  ["auth.", "Anmeldungen", "Sign-ins"],
  ["attendance.", "Anwesenheit", "Attendance"],
  ["fee_run.", "Beiträge", "Fees"],
  ["contract.", "Verträge", "Contracts"],
];

function Audit() {
  const t = useT();
  const lp = useListParams();
  const q = usePaged<AuditEvent>("/audit-events", { page: lp.page, action: lp.get("aktion") });
  return (
    <>
      <PageHeader title={t("Protokoll", "Audit log")} description={t("Wer hat wann auf sensible Daten zugegriffen? IP-Adressen werden gekürzt gespeichert.", "Who accessed sensitive data and when? IP addresses are stored truncated.")} />
      <Toolbar>
        <FilterSelect label={t("Bereich", "Area")} value={lp.get("aktion")} onChange={(v) => lp.set({ aktion: v })} options={FILTERS.map(([k, de, en]) => ({ value: k, label: t(de, en) }))} />
      </Toolbar>
      <QueryView query={q} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Einträge", "No entries")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Protokoll", "Audit log")}
              dense
              rows={p.data}
              rowKey={(e) => String(e.id)}
              columns={[
                { key: "time", header: t("Zeitpunkt", "Time"), primary: true, cell: (e) => fmtDateTime(e.created_at) },
                { key: "user", header: t("Benutzer/in", "User"), cell: (e) => e.user ?? t("System", "System") },
                { key: "action", header: t("Aktion", "Action"), cell: (e) => (ACTIONS[e.action] ? t(...ACTIONS[e.action]!) : <span className="font-mono text-xs">{e.action}</span>) },
                { key: "entity", header: t("Objekt", "Object"), cell: (e) => <span className="font-mono text-xs">{e.entity_type}{e.entity_id ? ` #${e.entity_id}` : ""}</span>, hideOnMobile: true },
                { key: "ip", header: "IP", cell: (e) => <span className="font-mono text-xs text-muted-foreground">{e.ip ?? "–"}</span>, hideOnMobile: true },
              ]}
            />
            <Pagination page={p.meta.page} totalPages={p.meta.pages} total={p.meta.total} onPage={(n) => lp.set({ page: n }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function AuditPage() {
  return (
    <Suspense>
      <Audit />
    </Suspense>
  );
}
