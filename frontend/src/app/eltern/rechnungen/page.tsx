"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Receipt } from "lucide-react";
import { Money, PageHeader, Panel, StatusBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api, fileUrl } from "@/lib/api";
import { fmtDate, fmtMonthLong, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { FEE_ITEM_STATUS } from "@/lib/labels";

interface Invoice {
  period: string;
  collection_date: string;
  total_cents: number;
  items: { id: number; child: string; kind: string; description: string; amount_cents: number; status: string }[];
}

export default function ParentInvoices() {
  const t = useT();
  const q = useQuery({ queryKey: ["invoices"], queryFn: () => api<Invoice[]>("/parent/invoices") });
  const kids = useQuery({ queryKey: ["parent-overview"], queryFn: () => api<{ children: { id: number; first_name: string }[] }>("/parent/overview") });
  const year = Number(todayIso().slice(0, 4));
  return (
    <>
      <PageHeader title={t("Beiträge", "Fees")} description={t("Monatliche Abbuchungen per SEPA-Lastschrift.", "Monthly SEPA direct debits.")} />
      <Panel title={t("Bescheinigung für die Steuer", "Certificate for your tax return")} className="mb-6">
        <p className="text-sm text-muted-foreground">{t("Betreuungskosten sind als Sonderausgaben absetzbar (§ 10 Abs. 1 Nr. 5 EStG).", "Childcare costs are tax-deductible in Germany.")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(kids.data?.children ?? []).map((k) => (
            <Button key={k.id} asChild variant="outline" size="sm">
              <a href={fileUrl(`/fee-certificates/${k.id}/${year}/pdf`)}><Download /> {k.first_name} {year}</a>
            </Button>
          ))}
        </div>
      </Panel>
      <QueryView query={q} empty={<EmptyState icon={Receipt} title={t("Noch keine Abbuchungen", "No debits yet")} />}>
        {(list) => (
          <ul className="space-y-3">
            {list.map((inv) => (
              <li key={inv.period} className="rounded-2xl bg-card p-4 shadow-[var(--shadow-card)]">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-bold">{fmtMonthLong(inv.period)}</h2>
                  <Money cents={inv.total_cents} strong className="text-lg" />
                </div>
                <p className="text-xs text-muted-foreground">{t("Einzug am", "Collected on")} {fmtDate(inv.collection_date)}</p>
                <ul className="mt-3 divide-y text-sm">
                  {inv.items.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <b>{i.child}</b> <span className="text-muted-foreground">· {i.description}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <StatusBadge map={FEE_ITEM_STATUS} value={i.status} />
                        <Money cents={i.amount_cents} />
                      </span>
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
