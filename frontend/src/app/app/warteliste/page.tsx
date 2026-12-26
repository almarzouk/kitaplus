"use client";

import { ClipboardList, Star } from "lucide-react";
import { Suspense } from "react";
import { DataTable } from "@/components/app/data-table";
import { PageHeader, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { WAITLIST_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";

interface PreReg {
  id: number;
  facility: string;
  reference: string;
  child_first_name: string;
  child_last_name: string;
  child_birth_date: string;
  desired_start: string;
  desired_hours: number;
  guardian_name: string;
  status: string;
  score: number;
  rank?: number;
  offer_expires_at: string | null;
  created_at: string;
}

interface Offer {
  id: number;
  start_date: string;
  weekly_hours: number;
  expires_at: string;
  status: string;
  pre_registration_id: number;
  reference: string;
  child_first_name: string;
  child_last_name: string;
  group_name: string | null;
}

const OFFER_STATUS = {
  open: { de: "Offen", en: "Open", tone: "info" as const },
  accepted: { de: "Angenommen", en: "Accepted", tone: "success" as const },
  declined: { de: "Abgelehnt", en: "Declined", tone: "warning" as const },
  expired: { de: "Abgelaufen", en: "Expired", tone: "danger" as const },
  withdrawn: { de: "Zurückgezogen", en: "Withdrawn", tone: "neutral" as const },
};

function List({ status }: { status: string }) {
  const t = useT();
  const q = useApi<PreReg[]>("/pre-registrations", { status });
  return (
    <QueryView query={q} empty={<EmptyState icon={ClipboardList} title={t("Keine Einträge", "No entries")} />}>
      {(rows) => (
        <DataTable
          caption={t("Warteliste", "Waiting list")}
          rows={rows}
          rowKey={(r) => String(r.id)}
          href={(r) => `/app/warteliste/${r.id}`}
          columns={[
            {
              key: "child",
              header: t("Kind", "Child"),
              primary: true,
              cell: (r) => (
                <span>
                  {r.rank && <span className="mr-2 inline-grid h-7 w-6 place-items-center rounded-[12px_12px_4px_4px] bg-sun text-xs font-extrabold text-ink">{r.rank}</span>}
                  {r.child_first_name} {r.child_last_name}
                </span>
              ),
            },
            {
              key: "score",
              header: t("Punkte", "Points"),
              cell: (r) => (
                <span className="inline-flex items-center gap-1 font-semibold tabular">
                  <Star className="size-3.5 text-promo" aria-hidden /> {r.score}
                </span>
              ),
            },
            { key: "birth", header: t("Geboren", "Born"), cell: (r) => fmtDate(r.child_birth_date), hideOnMobile: true },
            { key: "start", header: t("Wunschbeginn", "Desired start"), cell: (r) => `${fmtDate(r.desired_start)} · ${r.desired_hours} h` },
            { key: "facility", header: "Kita", cell: (r) => r.facility, hideOnMobile: true },
            { key: "status", header: "Status", cell: (r) => <StatusBadge map={WAITLIST_STATUS} value={r.status} /> },
          ]}
        />
      )}
    </QueryView>
  );
}

function Offers() {
  const t = useT();
  const q = useApi<Offer[]>("/place-offers");
  return (
    <QueryView query={q} empty={<EmptyState title={t("Keine Angebote", "No offers")} />}>
      {(rows) => (
        <DataTable
          caption={t("Platzangebote", "Place offers")}
          rows={rows}
          rowKey={(r) => String(r.id)}
          href={(r) => `/app/warteliste/${r.pre_registration_id}`}
          columns={[
            { key: "child", header: t("Kind", "Child"), primary: true, cell: (r) => `${r.child_first_name} ${r.child_last_name}` },
            { key: "ref", header: t("Vorgang", "Reference"), cell: (r) => <span className="font-mono text-xs">{r.reference}</span>, hideOnMobile: true },
            { key: "start", header: t("Beginn", "Start"), cell: (r) => `${fmtDate(r.start_date)} · ${r.weekly_hours} h` },
            { key: "group", header: t("Gruppe", "Group"), cell: (r) => r.group_name ?? "–", hideOnMobile: true },
            { key: "exp", header: t("Frist", "Deadline"), cell: (r) => fmtDateTime(r.expires_at) },
            { key: "status", header: "Status", cell: (r) => <StatusBadge map={OFFER_STATUS} value={r.status} /> },
          ]}
        />
      )}
    </QueryView>
  );
}

function Waitlist() {
  const t = useT();
  const tab = useTab(["waiting", "offered", "accepted", "contracted", "angebote"]);
  return (
    <>
      <PageHeader
        title={t("Warteliste", "Waiting list")}
        description={t("Voranmeldungen werden nach transparenten Kriterien gereiht. Angebote haben eine Annahmefrist.", "Pre-registrations are ranked by transparent criteria. Offers have an acceptance deadline.")}
        meta={<ToneBadge tone="info">{t("Öffentliches Formular unter /voranmeldung", "Public form at /voranmeldung")}</ToneBadge>}
      />
      <UrlTabs
        current={tab}
        tabs={[
          { value: "waiting", label: t("Wartend", "Waiting") },
          { value: "offered", label: t("Angebot offen", "Offer open") },
          { value: "accepted", label: t("Angenommen", "Accepted") },
          { value: "contracted", label: t("Vertrag erstellt", "Contracted") },
          { value: "angebote", label: t("Alle Angebote", "All offers") },
        ]}
      />
      {tab === "angebote" ? <Offers /> : <List status={tab} />}
    </>
  );
}

export default function WaitlistPage() {
  return (
    <Suspense>
      <Waitlist />
    </Suspense>
  );
}
