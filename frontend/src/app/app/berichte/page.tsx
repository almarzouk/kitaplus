"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { GroupDot } from "@/components/app/kita";
import { Money, PageHeader, Panel } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { paper } from "@/components/world/shapes";
import { Input } from "@/components/ui/input";
import { fileUrl } from "@/lib/api";
import { money, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { AGE_BAND, lbl } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";

interface Occupancy {
  group_id: number;
  group: string;
  color: string;
  facility: string;
  age_band: string;
  capacity: number;
  children: number;
  u3: number;
  hours_25: number;
  hours_35: number;
  hours_45: number;
  free: number;
}
interface AttStat {
  group_id: number;
  group: string;
  color: string;
  facility: string;
  present_days: number;
  sick_days: number;
  other_absence_days: number;
  attendance_rate: number;
}
interface Billing {
  child_id: number;
  child: string;
  facility: string;
  ordered: number;
  cancelled: number;
  amount_cents: number;
}

function MealBilling() {
  const t = useT();
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const q = useApi<Billing[]>("/meal-billing", { month });
  const total = (q.data ?? []).reduce((s, r) => s + r.amount_cents, 0);
  return (
    <Panel
      title={t("Essensgeld", "Meal costs")}
      description={t(
        "Bestellte Mahlzeiten je Kind im Monat",
        "Meals ordered per child per month",
      )}
      actions={
        <Input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          aria-label={t("Monat", "Month")}
          className="w-40"
        />
      }
      bodyClassName="p-0"
    >
      <QueryView
        query={q}
        empty={
          <EmptyState
            className="m-5"
            title={t("Keine Bestellungen", "No orders")}
          />
        }
      >
        {(rows) => (
          <div className="max-h-96 overflow-y-auto" tabIndex={0}>
            <table className="w-full text-sm">
              <caption className="sr-only">
                {t("Essensgeld je Kind", "Meal costs per child")}
              </caption>
              <thead className="sticky top-0 bg-muted text-[13px] text-sky-ink">
                <tr>
                  <th scope="col" className="px-5 py-2 text-left font-bold">
                    {t("Kind", "Child")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">
                    {t("Bestellt", "Ordered")}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">
                    {t("Abbestellt", "Cancelled")}
                  </th>
                  <th scope="col" className="px-5 py-2 text-right font-bold">
                    {t("Betrag", "Amount")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.child_id}>
                    <td className="px-5 py-2">
                      {r.child}{" "}
                      <span className="text-muted-foreground">
                        · {r.facility}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular">
                      {r.ordered}
                    </td>
                    <td className="px-3 py-2 text-right tabular">
                      {r.cancelled}
                    </td>
                    <td className="px-5 py-2 text-right">
                      <Money cents={r.amount_cents} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t font-semibold">
                <tr>
                  <td className="px-5 py-2" colSpan={3}>
                    {t("Summe", "Total")}
                  </td>
                  <td className="px-5 py-2 text-right tabular">
                    {money(total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </QueryView>
    </Panel>
  );
}

export default function Reports() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const occ = useApi<Occupancy[]>("/reports/occupancy");
  const att = useApi<AttStat[]>(
    can(me, "attendance.read") ? "/attendance/stats" : null,
  );
  return (
    <>
      <PageHeader
        title={t("Berichte", "Reports")}
        description={t(
          "Belegung nach Gruppen und Buchungszeiten, Anwesenheitsquoten und Essensgeld.",
          "Occupancy by group and booked hours, attendance rates and meal costs.",
        )}
        actions={
          <Button asChild variant="outline">
            <a href={fileUrl("/reports/occupancy.csv")}>
              <Download /> {t("Belegung als CSV", "Occupancy as CSV")}
            </a>
          </Button>
        }
      />
      <div className="space-y-6">
        <Panel
          title={t("Belegung", "Occupancy")}
          bodyClassName="overflow-x-auto p-0"
        >
          <QueryView query={occ} empty={<EmptyState className="m-5" />}>
            {(rows) => (
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">
                  {t("Belegung je Gruppe", "Occupancy per group")}
                </caption>
                <thead className="bg-muted text-[13px] text-sky-ink">
                  <tr>
                    {[
                      t("Gruppe", "Group"),
                      t("Alter", "Age"),
                      t("Belegung", "Occupancy"),
                      "U3",
                      "25 h",
                      "35 h",
                      "45 h",
                      t("Frei", "Free"),
                    ].map((h, i) => (
                      <th
                        key={h}
                        scope="col"
                        className={`px-4 py-2.5 font-bold ${i > 2 ? "text-right" : "text-left"}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.group_id}>
                      <th
                        scope="row"
                        className="px-4 py-2.5 text-left font-semibold"
                      >
                        <span className="flex items-center gap-2">
                          <GroupDot color={r.color} /> {r.group}{" "}
                          <span className="font-normal text-muted-foreground">
                            {r.facility}
                          </span>
                        </span>
                      </th>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {lbl(AGE_BAND, r.age_band, locale)}
                      </td>
                      <td className="w-[38%] min-w-60 px-4 py-2.5">
                        <span className="flex items-center gap-3">
                          <span
                            className="place-blocks flex-1"
                            aria-hidden
                            style={{ "--paper": paper(r.color) } as React.CSSProperties}
                          >
                            {Array.from({ length: Math.max(r.capacity, r.children) }, (_, i) => (
                              <i key={i} data-shade={i < r.children ? 0 : -1} />
                            ))}
                          </span>
                          <span className="font-bold tabular">
                            {r.children} / {r.capacity}
                          </span>
                        </span>
                      </td>
                      {[r.u3, r.hours_25, r.hours_35, r.hours_45].map(
                        (v, i) => (
                          <td
                            key={i}
                            className="px-4 py-2.5 text-right tabular"
                          >
                            {v}
                          </td>
                        ),
                      )}
                      <td
                        className={`px-4 py-2.5 text-right font-semibold tabular ${r.free > 0 ? "text-success" : "text-muted-foreground"}`}
                      >
                        {r.free}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </QueryView>
        </Panel>
        {can(me, "attendance.read") && (
          <Panel
            title={t("Anwesenheit im laufenden Monat", "Attendance this month")}
          >
            <QueryView query={att} empty={<EmptyState />}>
              {(rows) => (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {rows.map((r) => (
                    <li key={r.group_id} className="rounded-2xl bg-muted p-4">
                      <p className="flex items-center gap-2 font-semibold">
                        <GroupDot color={r.color} /> {r.group}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          {r.facility}
                        </span>
                      </p>
                      <p className="mt-2 text-3xl font-extrabold tabular">
                        {r.attendance_rate.toLocaleString(
                          locale === "en" ? "en-GB" : "de-DE",
                        )}{" "}
                        %
                      </p>
                      <span
                        className="mt-2 flex h-4 gap-0.5 overflow-hidden rounded-[6px]"
                        aria-hidden
                      >
                        {[
                          [r.present_days, paper(r.color)],
                          [r.sick_days, "var(--ink)"],
                          [r.other_absence_days, "#9aa5cc"],
                        ].map(([n, color]) => (
                          <span
                            key={color}
                            style={{ flexGrow: Number(n), background: String(color) }}
                          />
                        ))}
                      </span>
                      <p className="mt-2 text-[13px] text-muted-foreground">
                        {r.present_days} {t("Tage da", "days present")},{" "}
                        {r.sick_days} {t("krank", "sick")},{" "}
                        {r.other_absence_days} {t("aus anderem Grund gefehlt", "missed for other reasons")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </QueryView>
          </Panel>
        )}
        {can(me, "fees.read") && <MealBilling />}
      </div>
    </>
  );
}
