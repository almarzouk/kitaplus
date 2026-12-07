"use client";

import { AlertTriangle, CheckCircle2, Download, FileCode2, Undo2 } from "lucide-react";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable, SearchBox } from "@/components/app/data-table";
import { ActionDialog, Field, SubmitButton, selectClass, toastError, useAction } from "@/components/app/form";
import { Money, PageHeader, Panel, Stat, StatusBadge } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, downloadPost, fileUrl, newIdempotencyKey } from "@/lib/api";
import { fmtDate, fmtDateTime, fmtMonth, money, number, parseEuro, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { FEE_ITEM_STATUS, FEE_RUN_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";

interface Item {
  id: number;
  child_id: number;
  child: string;
  facility: string;
  payer: string;
  kind: string;
  description: string;
  amount_cents: number;
  status: string;
  mandate_ref: string | null;
}
interface RunDetail {
  id: number;
  period: string;
  status: string;
  collection_date: string;
  total_cents: number;
  item_count: number;
  confirmed_at: string | null;
  pre_notified_at: string | null;
  items: Item[];
  by_kind: Record<string, number>;
  without_mandate: number;
  sepa_files: { id: number; message_id: string; transaction_count: number; control_sum_cents: number; created_at: string }[];
}

function ReturnDialog({ item, onDone }: { item: Item; onDone: () => void }) {
  const t = useT();
  const reasons = useApi<{ code: string; label: string }[]>("/payment-returns/reasons", undefined, { staleTime: Infinity });
  const [open, setOpen] = useState(false);
  const record = useAction((b: Record<string, unknown>) => api("/payment-returns", { method: "POST", body: b, idempotencyKey: newIdempotencyKey() }), {
    success: t("Rücklastschrift erfasst", "Returned debit recorded"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={t(`Rücklastschrift für ${item.payer} erfassen`, `Record returned debit for ${item.payer}`)}>
          <Undo2 />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Rücklastschrift erfassen", "Record returned debit")}</DialogTitle>
          <DialogDescription>
            {item.payer} · {item.description} · {money(item.amount_cents)}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            record.mutate({ fee_item_id: item.id, reason_code: f.get("reason_code"), returned_on: f.get("returned_on"), return_fee_cents: parseEuro(String(f.get("fee"))) ?? 0 });
          }}
        >
          <Field label={t("Grund (SEPA-Code)", "Reason (SEPA code)")} htmlFor="rt-reason">
            <select id="rt-reason" name="reason_code" className={selectClass}>
              {(reasons.data ?? []).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} {r.label}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Datum", "Date")} htmlFor="rt-date" required>
              <Input id="rt-date" name="returned_on" type="date" defaultValue={todayIso()} required />
            </Field>
            <Field label={t("Bankgebühr (€)", "Bank fee (€)")} htmlFor="rt-fee">
              <Input id="rt-fee" name="fee" inputMode="decimal" defaultValue="3,50" />
            </Field>
          </div>
          <DialogFooter>
            <SubmitButton pending={record.isPending}>{t("Erfassen", "Record")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function RunPage() {
  const t = useT();
  const me = useSession();
  const { id } = useParams<{ id: string }>();
  const q = useApi<RunDetail>(`/fee-runs/${id}`);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const refetch = () => void q.refetch();
  const confirm = useAction(() => api(`/fee-runs/${id}/confirm`, { method: "POST", idempotencyKey: newIdempotencyKey() }), {
    success: t("Bestätigt, Vorabankündigungen verschickt", "Confirmed, pre-notifications sent"),
    onSuccess: refetch,
    invalidate: [["/fee-runs"]],
  });
  const [sepaPending, setSepaPending] = useState(false);
  const items = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.items ?? []).filter((i) => (!kind || i.kind === kind) && (!s || `${i.child} ${i.payer} ${i.mandate_ref ?? ""}`.toLowerCase().includes(s)));
  }, [q.data, search, kind]);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  const write = can(me, "fees.write");
  return (
    <>
      <PageHeader
        back={{ href: "/app/beitraege", label: t("Beiträge", "Fees") }}
        title={`${t("Beitragslauf", "Fee run")} ${fmtMonth(r.period)}`}
        meta={<StatusBadge map={FEE_RUN_STATUS} value={r.status} />}
        actions={
          write && (
            <>
              {r.status === "draft" && (
                <ActionDialog
                  title={t("Beitragslauf bestätigen?", "Confirm fee run?")}
                  description={t(
                    `Alle Familien erhalten eine Vorabankündigung über den Einzug am ${fmtDate(r.collection_date)}. Danach sind die Beträge fest.`,
                    `All families receive a pre-notification of the collection on ${fmtDate(r.collection_date)}. Amounts are then fixed.`,
                  )}
                  confirmLabel={t("Bestätigen", "Confirm")}
                  pending={confirm.isPending}
                  onConfirm={() => confirm.mutateAsync()}
                  trigger={
                    <Button>
                      <CheckCircle2 /> {t("Bestätigen", "Confirm")}
                    </Button>
                  }
                />
              )}
              {r.status !== "draft" && (
                <Button
                  disabled={sepaPending}
                  onClick={async () => {
                    setSepaPending(true);
                    try {
                      await downloadPost(`/fee-runs/${r.id}/sepa-file`, `lastschrift-${r.period}.xml`);
                      refetch();
                    } catch (e) {
                      toastError(e);
                    } finally {
                      setSepaPending(false);
                    }
                  }}
                >
                  <FileCode2 /> {t("SEPA-Datei (pain.008)", "SEPA file (pain.008)")}
                </Button>
              )}
            </>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t("Summe", "Total")} value={money(r.total_cents)} hint={`${number(r.item_count)} ${t("Posten", "items")}`} />
        <Stat label={t("Elternbeiträge", "Parent fees")} value={money(r.by_kind.care ?? 0)} />
        <Stat label={t("Essensgeld", "Meal costs")} value={money(r.by_kind.meals ?? 0)} />
        <Stat label={t("Einzug am", "Collection")} value={fmtDate(r.collection_date)} hint={r.confirmed_at ? `${t("bestätigt", "confirmed")} ${fmtDateTime(r.confirmed_at)}` : t("noch nicht bestätigt", "not yet confirmed")} />
      </div>
      {r.without_mandate > 0 && (
        <p className="mb-6 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t(`${r.without_mandate} Posten ohne SEPA-Mandat. Diese Familien zahlen per Überweisung und sind nicht in der Lastschriftdatei.`, `${r.without_mandate} items without SEPA mandate. These families pay by transfer and are not in the debit file.`)}
        </p>
      )}
      {r.sepa_files.length > 0 && (
        <Panel title={t("Erzeugte Lastschriftdateien", "Generated debit files")} className="mb-6">
          <ul className="divide-y text-sm">
            {r.sepa_files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-mono text-xs">{f.message_id}</span> · {f.transaction_count} {t("Lastschriften", "debits")} · {money(f.control_sum_cents)} · {fmtDateTime(f.created_at)}
                </span>
                <Button asChild size="sm" variant="outline">
                  <a href={fileUrl(`/fee-runs/${r.id}/sepa-files/${f.id}`)}>
                    <Download /> XML
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <SearchBox value={search} onChange={setSearch} placeholder={t("Kind, Zahler/in oder Mandat …", "Child, payer or mandate …")} />
        <select aria-label={t("Art", "Kind")} value={kind} onChange={(e) => setKind(e.target.value)} className={`${selectClass} sm:w-48`}>
          <option value="">{t("Alle Posten", "All items")}</option>
          <option value="care">{t("Elternbeitrag", "Parent fee")}</option>
          <option value="meals">{t("Essensgeld", "Meal costs")}</option>
        </select>
      </div>
      <DataTable
        caption={t("Posten", "Items")}
        dense
        rows={items.slice(0, 200)}
        rowKey={(i) => String(i.id)}
        columns={[
          { key: "payer", header: t("Zahler/in", "Payer"), primary: true, cell: (i) => i.payer },
          { key: "child", header: t("Kind", "Child"), cell: (i) => `${i.child} (${i.facility})` },
          { key: "desc", header: t("Beschreibung", "Description"), cell: (i) => <span className="text-muted-foreground">{i.description}</span>, hideOnMobile: true },
          { key: "amount", header: t("Betrag", "Amount"), cell: (i) => <Money cents={i.amount_cents} />, align: "right" },
          { key: "status", header: "Status", cell: (i) => <StatusBadge map={FEE_ITEM_STATUS} value={i.status} /> },
          ...(write ? [{ key: "act", header: <span className="sr-only">{t("Aktionen", "Actions")}</span>, cell: (i: Item) => (i.status === "collected" ? <ReturnDialog item={i} onDone={refetch} /> : null) }] : []),
        ]}
      />
      {items.length > 200 && <p className="mt-3 text-sm text-muted-foreground">{t(`Erste 200 von ${items.length} Posten. Bitte Suche verwenden.`, `First 200 of ${items.length} items. Please use the search.`)}</p>}
    </>
  );
}
