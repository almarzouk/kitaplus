"use client";

import { Download, Euro, FileText, Plus } from "lucide-react";
import { Suspense, useState } from "react";
import { DataTable, SearchBox } from "@/components/app/data-table";
import { ActionDialog, Field, SubmitButton, useAction } from "@/components/app/form";
import { Money, PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, fileUrl, newIdempotencyKey } from "@/lib/api";
import { fmtDate, fmtDateTime, fmtMonth, money, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { FEE_RUN_STATUS, RETURN_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import { useRouter } from "next/navigation";

interface Run {
  id: number;
  period: string;
  status: string;
  collection_date: string;
  total_cents: number;
  item_count: number;
  confirmed_at: string | null;
  created_at: string;
}
interface Mandate {
  id: number;
  guardian: string;
  mandate_ref: string;
  account_holder: string;
  iban_masked: string;
  signed_on: string;
  sequence: string;
  status: string;
  revoked_at: string | null;
}
interface Return {
  id: number;
  period: string;
  child: string;
  payer: string;
  description: string;
  amount_cents: number;
  return_fee_cents: number;
  reason_code: string;
  reason: string;
  returned_on: string;
  status: string;
  reminded_at: string | null;
  resolved_at: string | null;
}
interface Certificate {
  child_id: number;
  child: string;
  facility: string;
  care_cents: number;
  meal_cents: number;
  issued_at: string | null;
}
interface FeeTable {
  id: number;
  name: string;
  valid_from: string;
  valid_to: string | null;
  sibling_discount_percent: number;
  meal_price_cents: number;
  is_current: boolean;
}
interface Bracket {
  id: number;
  bracket: string;
  label: string;
  income_up_to_cents: number | null;
  weekly_hours: number;
  age_band: string;
  amount_cents: number;
}

function NewRun() {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const next = new Date();
  next.setMonth(next.getMonth() + 1);
  const period = next.toISOString().slice(0, 7);
  const create = useAction((b: { period: string; collection_date: string }) => api<{ id: number }>("/fee-runs", { method: "POST", body: b, idempotencyKey: newIdempotencyKey() }), {
    success: t("Beitragslauf berechnet", "Fee run calculated"),
    invalidate: [["/fee-runs"]],
    onSuccess: (r) => {
      setOpen(false);
      if (r?.id) router.push(`/app/beitraege/${r.id}`);
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t("Neuer Beitragslauf", "New fee run")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Beitragslauf berechnen", "Calculate fee run")}</DialogTitle>
          <DialogDescription>{t("Berechnet Elternbeiträge und Essensgeld aller Kinder als Entwurf. Nichts wird eingezogen, bevor Sie bestätigen.", "Calculates fees and meal costs for all children as a draft. Nothing is collected before you confirm.")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            create.mutate({ period: String(f.get("period")), collection_date: String(f.get("collection_date")) });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Monat", "Month")} htmlFor="run-period" required>
              <Input id="run-period" name="period" type="month" defaultValue={period} required />
            </Field>
            <Field label={t("Einzug am", "Collection date")} htmlFor="run-date" required>
              <Input id="run-date" name="collection_date" type="date" defaultValue={`${period}-15`} required />
            </Field>
          </div>
          <DialogFooter>
            <SubmitButton pending={create.isPending}>{t("Berechnen", "Calculate")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Runs() {
  const t = useT();
  const q = useApi<Run[]>("/fee-runs");
  return (
    <QueryView query={q} empty={<EmptyState icon={Euro} title={t("Noch keine Beitragsläufe", "No fee runs yet")} />}>
      {(rows) => (
        <DataTable
          caption={t("Beitragsläufe", "Fee runs")}
          rows={rows}
          rowKey={(r) => String(r.id)}
          href={(r) => `/app/beitraege/${r.id}`}
          columns={[
            { key: "period", header: t("Monat", "Month"), primary: true, cell: (r) => fmtMonth(r.period) },
            { key: "status", header: "Status", cell: (r) => <StatusBadge map={FEE_RUN_STATUS} value={r.status} /> },
            { key: "date", header: t("Einzug", "Collection"), cell: (r) => fmtDate(r.collection_date) },
            { key: "items", header: t("Posten", "Items"), cell: (r) => r.item_count, align: "right", hideOnMobile: true },
            { key: "total", header: t("Summe", "Total"), cell: (r) => <Money cents={r.total_cents} strong />, align: "right" },
          ]}
        />
      )}
    </QueryView>
  );
}

function Mandates() {
  const t = useT();
  const [q, setQ] = useState("");
  const list = useApi<Mandate[]>("/mandates", { q });
  return (
    <>
      <div className="mb-4">
        <SearchBox value={q} onChange={setQ} placeholder={t("Name oder Mandatsreferenz …", "Name or mandate reference …")} />
      </div>
      <QueryView query={list} empty={<EmptyState title={t("Keine Mandate", "No mandates")} />}>
        {(rows) => (
          <DataTable
            caption={t("SEPA-Mandate", "SEPA mandates")}
            rows={rows}
            rowKey={(r) => String(r.id)}
            columns={[
              { key: "holder", header: t("Kontoinhaber/in", "Account holder"), primary: true, cell: (r) => r.account_holder },
              { key: "ref", header: t("Mandatsreferenz", "Mandate reference"), cell: (r) => <span className="font-mono text-xs">{r.mandate_ref}</span> },
              { key: "iban", header: "IBAN", cell: (r) => <span className="font-mono text-xs">{r.iban_masked}</span> },
              { key: "signed", header: t("Unterschrieben", "Signed"), cell: (r) => fmtDate(r.signed_on), hideOnMobile: true },
              {
                key: "status",
                header: "Status",
                cell: (r) => (r.status === "active" ? <ToneBadge tone="success">{t("Aktiv", "Active")}</ToneBadge> : <ToneBadge tone="neutral">{t("Widerrufen", "Revoked")}</ToneBadge>),
              },
            ]}
          />
        )}
      </QueryView>
    </>
  );
}

function Returns() {
  const t = useT();
  const me = useSession();
  const q = useApi<Return[]>("/payment-returns");
  const remind = useAction((id: number) => api(`/payment-returns/${id}/remind`, { method: "POST" }), { success: t("Zahlungserinnerung verschickt", "Payment reminder sent"), invalidate: [["/payment-returns"]] });
  const resolve = useAction((v: { id: number; note: string }) => api(`/payment-returns/${v.id}/resolve`, { method: "POST", body: v.note ? { note: v.note } : {} }), {
    success: t("Als erledigt markiert", "Marked as resolved"),
    invalidate: [["/payment-returns"]],
  });
  return (
    <QueryView query={q} empty={<EmptyState title={t("Keine Rücklastschriften", "No returned debits")} />}>
      {(rows) => (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">
                    {r.payer} <span className="font-medium text-muted-foreground">· {r.child}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">{r.description}</p>
                </div>
                <StatusBadge map={RETURN_STATUS} value={r.status} />
              </div>
              <p className="mt-2 text-sm">
                <Money cents={r.amount_cents} strong /> + {money(r.return_fee_cents)} {t("Bankgebühr", "bank fee")} · {r.reason_code} {r.reason} · {fmtDate(r.returned_on)}
              </p>
              {r.reminded_at && (
                <p className="text-xs text-muted-foreground">
                  {t("Erinnert am", "Reminded on")} {fmtDateTime(r.reminded_at)}
                </p>
              )}
              {can(me, "fees.write") && r.status !== "resolved" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === "open" && (
                    <Button size="sm" variant="outline" onClick={() => remind.mutate(r.id)} disabled={remind.isPending}>
                      {t("Zahlungserinnerung senden", "Send payment reminder")}
                    </Button>
                  )}
                  <ActionDialog
                    title={t("Rücklastschrift erledigt?", "Resolve returned debit?")}
                    description={t("Zum Beispiel nach Überweisung durch die Familie.", "For example after the family paid by transfer.")}
                    confirmLabel={t("Erledigt", "Resolved")}
                    reason={{ label: t("Notiz (optional)", "Note (optional)") }}
                    pending={resolve.isPending}
                    onConfirm={(note) => resolve.mutateAsync({ id: r.id, note })}
                    trigger={<Button size="sm">{t("Als erledigt markieren", "Mark as resolved")}</Button>}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </QueryView>
  );
}

function Certificates() {
  const t = useT();
  const [year, setYear] = useState(Number(todayIso().slice(0, 4)));
  const q = useApi<Certificate[]>("/fee-certificates", { year });
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <label htmlFor="cert-year" className="text-sm font-medium">
          {t("Jahr", "Year")}
        </label>
        <Input id="cert-year" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28" min={2020} max={2100} />
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("Bescheinigung über Betreuungskosten für die Steuererklärung (§ 10 Abs. 1 Nr. 5 EStG). Essensgeld ist nicht absetzbar und wird getrennt ausgewiesen.", "Certificate of childcare costs for the tax return. Meal costs are not deductible and shown separately.")}
      </p>
      <QueryView query={q} empty={<EmptyState icon={FileText} title={t("Für dieses Jahr liegen keine Beiträge vor", "No fees for this year")} />}>
        {(rows) => (
          <DataTable
            caption={t("Bescheinigungen", "Certificates")}
            rows={rows}
            rowKey={(r) => String(r.child_id)}
            columns={[
              { key: "child", header: t("Kind", "Child"), primary: true, cell: (r) => r.child },
              { key: "facility", header: "Kita", cell: (r) => r.facility, hideOnMobile: true },
              { key: "care", header: t("Betreuung", "Care"), cell: (r) => <Money cents={r.care_cents} />, align: "right" },
              { key: "meal", header: t("Essen", "Meals"), cell: (r) => <Money cents={r.meal_cents} />, align: "right", hideOnMobile: true },
              {
                key: "pdf",
                header: "PDF",
                cell: (r) => (
                  <Button asChild size="sm" variant="outline">
                    <a href={fileUrl(`/fee-certificates/${r.child_id}/${year}/pdf`)} aria-label={t(`Bescheinigung ${r.child} herunterladen`, `Download certificate ${r.child}`)}>
                      <Download />
                    </a>
                  </Button>
                ),
              },
            ]}
          />
        )}
      </QueryView>
    </>
  );
}

function Tables() {
  const t = useT();
  const tables = useApi<FeeTable[]>("/fee-tables");
  const current = tables.data?.find((x) => x.is_current) ?? tables.data?.[0];
  const detail = useApi<FeeTable & { brackets: Bracket[] }>(current ? `/fee-tables/${current.id}` : null);
  return (
    <QueryView query={detail} empty={<EmptyState title={t("Keine Beitragssatzung", "No fee schedule")} />}>
      {(d) => {
        const letters = [...new Set(d.brackets.map((b) => b.bracket))];
        const cols = [25, 35, 45].flatMap((h) => ["u3", "ue3"].map((a) => [h, a] as const));
        return (
          <Panel title={d.name} description={`${t("Gültig ab", "Valid from")} ${fmtDate(d.valid_from)} · ${t("Geschwisterermäßigung", "Sibling discount")} ${d.sibling_discount_percent} % · ${t("Essen", "Meal")} ${money(d.meal_price_cents)}`} bodyClassName="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">{t("Monatsbeiträge nach Einkommen, Stunden und Alter", "Monthly fees by income, hours and age")}</caption>
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left font-medium">
                    {t("Einkommensstufe", "Income bracket")}
                  </th>
                  {cols.map(([h, a]) => (
                    <th key={`${h}${a}`} scope="col" className="px-3 py-2 text-right font-medium">
                      {h} h {a === "u3" ? "U3" : "Ü3"}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {letters.map((l) => {
                  const row = d.brackets.filter((b) => b.bracket === l);
                  return (
                    <tr key={l}>
                      <th scope="row" className="px-4 py-2 text-left font-medium">
                        {row[0]?.label}
                      </th>
                      {cols.map(([h, a]) => (
                        <td key={`${h}${a}`} className="px-3 py-2 text-right tabular">
                          {money(row.find((b) => b.weekly_hours === h && b.age_band === a)?.amount_cents)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        );
      }}
    </QueryView>
  );
}

function Fees() {
  const t = useT();
  const me = useSession();
  const tabs = [
    { value: "laeufe", label: t("Beitragsläufe", "Fee runs") },
    { value: "mandate", label: t("SEPA-Mandate", "SEPA mandates") },
    { value: "ruecklastschriften", label: t("Rücklastschriften", "Returned debits") },
    { value: "bescheinigungen", label: t("Bescheinigungen", "Certificates") },
    { value: "satzung", label: t("Beitragssatzung", "Fee schedule") },
  ];
  const tab = useTab(tabs.map((x) => x.value));
  return (
    <>
      <PageHeader title={t("Beiträge", "Fees")} description={t("Elternbeiträge, Essensgeld und SEPA-Lastschrift.", "Parent fees, meal costs and SEPA direct debit.")} actions={can(me, "fees.write") && tab === "laeufe" && <NewRun />} />
      <UrlTabs tabs={tabs} current={tab} />
      {tab === "laeufe" && <Runs />}
      {tab === "mandate" && <Mandates />}
      {tab === "ruecklastschriften" && <Returns />}
      {tab === "bescheinigungen" && <Certificates />}
      {tab === "satzung" && <Tables />}
    </>
  );
}

export default function FeesPage() {
  return (
    <Suspense>
      <Fees />
    </Suspense>
  );
}
