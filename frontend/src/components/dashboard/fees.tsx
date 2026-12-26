"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Panel, Sheet, Split, Trend, useUrlState } from "@/components/viz";
import { FeeWalls, type Wall } from "@/components/world/fee-walls";
import { SkyStage } from "@/components/world/sky";
import { api, page } from "@/lib/api";
import { money, number, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { FEE_RUN_STATUS, lbl } from "@/lib/labels";
import { useSession } from "@/lib/session";
import type { FeeReturn, FeeRun, FeeRunDetail, OccupancyRow } from "@/lib/types";
import { BoardHead, Facts, Freshness, PanelSkeleton, useBoard, useDates, useGreeting, type Fact, Ready } from "./shared";

interface ContractRow {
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
const PLACE_COLOR = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)", "var(--viz-5)", "var(--viz-6)"];
const CARE = "var(--viz-1)";
const MEALS = "var(--viz-2)";
const euro = (cents: number) => `${number(Math.round(cents / 100))} €`;
type T = (de: string, en: string) => string;
const BANDS = [0, 50, 100, 150, 200, 250, 300, 400];

/** Startseite der Verwaltung: Beiträge Monat für Monat und was daran noch offen ist. */
export function FeesBoard() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const dates = useDates();
  const greeting = useGreeting();
  const kitas = useMemo(() => ["alle", ...me.facilities.map((f) => f.short_name)], [me.facilities]);
  const [kita, setKita] = useUrlState("kita", "alle", kitas);
  const [kind, setKind] = useUrlState("art", "alle", ["alle", "care", "meals"] as const);
  const [monthParam, setMonth] = useUrlState<string>("monat", "");
  const [band, setBand] = useState<number | null>(null);
  const [startMonth, setStartMonth] = useState<string | null>(null);

  const runs = useBoard<FeeRun[]>("/fee-runs");
  const shown = useMemo(() => [...(runs.data ?? [])].sort((a, b) => a.period.localeCompare(b.period)).slice(-6), [runs.data]);
  const details = useQueries({
    queries: shown.map((r) => ({ queryKey: ["board", "/fee-runs", r.id], queryFn: () => api<FeeRunDetail>(`/fee-runs/${r.id}`, { allFacilities: true }), refetchInterval: 60_000 })),
  });
  const returns = useBoard<FeeReturn[]>("/payment-returns");
  const places = useBoard<OccupancyRow[]>("/reports/occupancy");
  const contracts = useQuery({
    queryKey: ["board", "/contracts", "all"],
    queryFn: async () => {
      const first = await page<ContractRow>("/contracts", { per_page: 100, page: 1 }, { allFacilities: true });
      const rest = await Promise.all(Array.from({ length: first.meta.pages - 1 }, (_, i) => page<ContractRow>("/contracts", { per_page: 100, page: i + 2 }, { allFacilities: true })));
      return [...first.data, ...rest.flatMap((p) => p.data)];
    },
    refetchInterval: 60_000,
  });

  const ready = runs.data !== undefined && details.every((d) => d.data);
  const fits = (i: { facility: string; kind: string }) => (kita === "alle" || i.facility === kita) && (kind === "alle" || i.kind === kind);
  const month = shown.some((r) => r.period === monthParam) ? monthParam : (shown[shown.length - 1]?.period ?? "");
  const index = shown.findIndex((r) => r.period === month);
  const run = details[index]?.data;
  const items = (run?.items ?? []).filter(fits);
  const sum = items.reduce((s, i) => s + i.amount_cents, 0);
  const allReturns = (returns.data ?? []).filter((r) => r.status !== "resolved" && !r.resolved_at);
  const itemKita = useMemo(() => new Map(details.flatMap((d) => (d.data?.items ?? []).map((i): [number, { facility: string; kind: string }] => [i.id, i]))), [details]);
  const openReturns = allReturns.filter((r) => (itemKita.has(r.fee_item_id) ? fits(itemKita.get(r.fee_item_id)!) : kita === "alle" && kind === "alle"));
  const returnsOf = (period: string) => openReturns.filter((r) => r.period === period);
  const status = (r: FeeRun) => (r.status === "exported" ? t("eingezogen", "collected") : lbl(FEE_RUN_STATUS, r.status, locale));

  const walls: Wall[] = shown.map((r, k) => {
    const list = details[k]?.data?.items ?? [];
    const by = (want: string) => list.filter((i) => i.kind === want && fits(i)).reduce((s, i) => s + i.amount_cents, 0);
    return {
      key: r.period,
      name: dates.month(r.period),
      amount: euro(by("care") + by("meals")),
      status: status(r),
      parts: [
        { key: "care", cents: by("care"), color: CARE },
        { key: "meals", cents: by("meals"), color: MEALS },
      ],
      total: r.total_cents,
      done: r.status !== "draft",
      returned: returnsOf(r.period).length,
    };
  });

  const care = items.filter((i) => i.kind === "care").reduce((s, i) => s + i.amount_cents, 0);
  const noMandate = items.filter((i) => !i.mandate_ref).length;
  const active = (contracts.data ?? []).filter((c) => c.status === "active" && (kita === "alle" || c.facility === kita));
  const ending = (contracts.data ?? []).filter((c) => (kita === "alle" || c.facility === kita) && c.end_date && c.end_date >= todayIso());
  const rooms = (places.data ?? []).filter((p) => kita === "alle" || p.facility === kita);
  const free = rooms.reduce((s, r) => s + r.free, 0);
  const capacity = rooms.reduce((s, r) => s + r.capacity, 0);
  const back = openReturns.reduce((s, r) => s + r.amount_cents + r.return_fee_cents, 0);
  const facts: Fact[] = [
    { label: t("Zurückgebucht", "Returned"), value: openReturns.length, hint: openReturns.length ? t(`noch offen, zusammen ${money(back)}`, `still open, ${money(back)} in total`) : t("Alles erledigt", "All settled"), shape: "steps", share: openReturns.length / 10, color: "var(--destructive)", href: "/app/beitraege?tab=ruecklastschriften", bad: openReturns.length > 0 },
    { label: t("Ohne Mandat", "Without a mandate"), value: noMandate, hint: month ? t(`Posten im ${dates.month(month)}, per Überweisung`, `items in ${dates.month(month)}, paid by transfer`) : "", shape: "gable", share: noMandate / Math.max(1, items.length), color: "var(--viz-2)", href: "/app/beitraege?tab=mandate" },
    { label: t("Laufende Verträge", "Active contracts"), value: active.length, hint: ending.length ? t(`${ending.length} enden bald`, `${ending.length} ending soon`) : t("Keiner ist gekündigt", "None cancelled"), shape: "gate", share: capacity ? active.length / capacity : 0, color: "var(--viz-1)", href: "/app/vertraege" },
    { label: t("Freie Plätze", "Free places"), value: free, hint: t(`von ${capacity} insgesamt`, `of ${capacity} in total`), shape: "dome", share: capacity ? 1 - free / capacity : 0, color: "var(--viz-3)", href: "/app/berichte" },
  ];

  return (
    <>
      <SkyStage>
        <BoardHead title={`${greeting}, ${me.first_name}`} note={dates.full(todayIso())} aside={<Freshness queries={[runs, returns, places]} />} />
        <div className="on-sky mb-2 flex flex-wrap items-center gap-3">
          {me.facilities.length > 1 && <Choice label={t("Einrichtung", "Facility")} value={kita} onChange={setKita} options={[{ value: "alle", label: t("Alle Kitas", "All Kitas") }, ...me.facilities.map((f) => ({ value: f.short_name, label: f.short_name }))]} />}
          <Choice label={t("Beitragsart", "Kind of fee")} value={kind} onChange={setKind} options={[{ value: "alle", label: t("Alles", "All") }, { value: "care", label: t("Betreuung", "Care") }, { value: "meals", label: t("Essen", "Meals") }]} />
        </div>
        {!ready ? (
          <Ready of={[runs, ...details]} stage={2}>
            {null}
          </Ready>
        ) : walls.length === 0 ? (
          <div className="sheet my-6 p-8">
            <h2 className="text-xl font-extrabold">{t("Noch kein Beitragslauf", "No fee run yet")}</h2>
            <p className="mt-1 text-muted-foreground">{t("Mit dem ersten Lauf wächst hier die erste Mauer.", "The first run builds the first wall here.")}</p>
            <Button asChild className="mt-4">
              <Link href="/app/beitraege">{t("Zu den Beiträgen", "Go to fees")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <FeeWalls walls={walls} picked={month} onPick={setMonth} label={t("Beiträge je Monat, ein Stein sind 500 Euro", "Fees per month, one brick is 500 euros")} />
            <ul className="day-legend mt-4">
              {[
                { c: CARE, l: t("Betreuung", "Care") },
                { c: MEALS, l: t("Essen", "Meals") },
              ].map((x) => (
                <li key={x.l}>
                  <i className="h-3 w-5 rounded-[3px]" style={{ background: x.c }} aria-hidden /> {x.l}
                </li>
              ))}
              <li>
                <svg width="22" height="14" aria-hidden>
                  <path d="M1 13L11 2L21 13Z" className="wall-roof wall-roof-open" />
                </svg>
                {t("Offenes Dach: noch Entwurf", "Open roof: still a draft")}
              </li>
              <li>
                <i className="h-3 w-5 -rotate-12 rounded-[3px] bg-glow shadow-[inset_0_0_0_1.5px_#b3261e]" aria-hidden /> {t("Zurückgebucht", "Returned")}
              </li>
              <li>{t("Ein Stein sind 500 €", "One brick is €500")}</li>
            </ul>
            {run && (
              <div className="sheet mt-5 grid gap-x-8 gap-y-5 p-5 md:grid-cols-[1fr_1.15fr_1.15fr] md:p-6">
                <div>
                  <h2 className="text-lg leading-tight font-bold">{dates.month(month)}</h2>
                  <p className="mt-1 text-[34px] leading-none font-extrabold tracking-[-0.03em] tabular" aria-live="polite">
                    {money(sum)}
                  </p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {run.status === "draft" ? t(`Entwurf mit ${items.length} Posten, Einzug am ${dates.long(run.collection_date)}`, `Draft with ${items.length} items, collection on ${dates.long(run.collection_date)}`) : run.status === "confirmed" ? t(`${items.length} Posten, bestätigt, Einzug am ${dates.long(run.collection_date)}`, `${items.length} items, confirmed, collection on ${dates.long(run.collection_date)}`) : t(`${items.length} Posten, eingezogen am ${dates.long(run.collection_date)}`, `${items.length} items, collected on ${dates.long(run.collection_date)}`)}
                  </p>
                  <Button asChild size="sm" className="mt-3">
                    <Link href={`/app/beitraege/${run.id}`}>
                      {run.status === "draft" ? t("Entwurf prüfen", "Check the draft") : t("Lauf öffnen", "Open the run")}
                    </Link>
                  </Button>
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-bold">{t("Woraus er besteht", "What it is made of")}</h3>
                  <Split
                    label={t("Betreuung und Essen", "Care and meals")}
                    format={money}
                    parts={[
                      { key: "care", label: t("Betreuung", "Care"), value: care, color: CARE },
                      { key: "meals", label: t("Essen", "Meals"), value: sum - care, color: MEALS },
                    ]}
                  />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-bold">{t("Aus diesem Monat zurück", "Returned from this month")}</h3>
                  {returnsOf(month).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("Kein Stein ist gefallen.", "No brick has fallen.")}</p>
                  ) : (
                    <ul className="grid gap-1">
                      {returnsOf(month).slice(0, 4).map((r) => (
                        <li key={r.id}>
                          <Link href="/app/beitraege?tab=ruecklastschriften" className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-1 hover:bg-muted">
                            <span className="min-w-0">
                              <span className="block truncate text-[15px] font-bold">{r.payer}</span>
                              <span className="block truncate text-[13px] text-muted-foreground">{r.reason}</span>
                            </span>
                            <b className="tabular">{money(r.amount_cents)}</b>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </SkyStage>
      <div className="space-y-4">
        <Ready of={[runs, ...details, returns, contracts, places]} className="!h-24">
          <Facts facts={facts} label={t("Kennzahlen", "Key figures")} />
        </Ready>
        <div className="grid gap-4 lg:grid-cols-2">
          <Ready of={[runs, ...details]}>
            <Spread run={run} kita={kita} month={month ? dates.month(month) : ""} onPick={setBand} />
          </Ready>
          <Ready of={[runs, ...details]}>{ready && <PerChild runs={shown} details={details.map((d) => d.data!)} onPick={setMonth} />}</Ready>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Ready of={[contracts]}>
            <Starts rows={contracts.data?.filter((c) => kita === "alle" || c.facility === kita)} onPick={setStartMonth} />
          </Ready>
          <Ready of={[places]}>
            <Hours rows={places.data} />
          </Ready>
        </div>
      </div>
      <Sheet
        open={band !== null}
        onClose={() => setBand(null)}
        close={t("Schließen", "Close")}
        title={band === null ? "" : bandLabel(band, t)}
        note={t("Betreuungsbeitrag je Kind", "Care fee per child")}
      >
        <ul className="divide-y">
          {careItems(run, kita)
            .filter((i) => band !== null && bandOf(i.amount_cents) === band)
            .sort((a, b) => b.amount_cents - a.amount_cents)
            .map((i) => (
              <li key={i.id}>
                <Link href={`/app/kinder/${i.child_id}`} className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-muted">
                  <span className="min-w-0">
                    <span className="block font-bold">{i.child}</span>
                    <span className="block text-[13px] text-muted-foreground">{i.description.replace(/^Elternbeitrag \d\d\/\d{4}, /, "")}</span>
                  </span>
                  <b className="tabular">{money(i.amount_cents)}</b>
                </Link>
              </li>
            ))}
        </ul>
      </Sheet>
      <Sheet open={startMonth !== null} onClose={() => setStartMonth(null)} close={t("Schließen", "Close")} title={startMonth ? dates.month(startMonth) : ""} note={t("Verträge, die in diesem Monat begonnen haben", "Contracts that started in this month")}>
        <ul className="divide-y">
          {(contracts.data ?? [])
            .filter((c) => c.start_date.slice(0, 7) === startMonth && (kita === "alle" || c.facility === kita))
            .map((c) => (
              <li key={c.id}>
                <Link href={`/app/kinder/${c.child_id}`} className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-muted">
                  <span>
                    <span className="block font-bold">
                      {c.first_name} {c.last_name}
                    </span>
                    <span className="block text-[13px] text-muted-foreground">
                      {c.contract_no}, {c.facility}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular">
                    {c.weekly_hours} {t("Std.", "h")}
                  </span>
                </Link>
              </li>
            ))}
        </ul>
      </Sheet>
    </>
  );
}

const careItems = (run: FeeRunDetail | undefined, kita: string) => (run?.items ?? []).filter((i) => i.kind === "care" && (kita === "alle" || i.facility === kita));
const bandOf = (cents: number) => BANDS.reduce((hit, from, i) => (cents >= from * 100 ? i : hit), 0);
const bandLabel = (i: number, t: T) => (i === BANDS.length - 1 ? t(`ab ${BANDS[i]} €`, `€${BANDS[i]} and more`) : t(`${BANDS[i]} bis ${BANDS[i + 1]} €`, `€${BANDS[i]} to €${BANDS[i + 1]}`));

function Spread({ run, kita, month, onPick }: { run?: FeeRunDetail; kita: string; month: string; onPick: (band: number) => void }) {
  const t = useT();
  const items = careItems(run, kita);
  const cut = (u3: boolean) => BANDS.map((_, i) => items.filter((x) => bandOf(x.amount_cents) === i && x.description.includes("U3") === u3).length);
  const small = cut(true);
  const big = cut(false);
  const mean = items.length ? items.reduce((s, i) => s + i.amount_cents, 0) / items.length : 0;
  return (
    <Panel
      title={t("So verteilen sich die Beiträge", "How the fees spread")}
      note={t(`${month}: im Schnitt ${money(mean)} je Kind. Klick öffnet die Liste.`, `${month}: ${money(mean)} per child on average. Click for the list.`)}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Beitrag im Monat", "Monthly fee"), t("unter 3", "under 3"), t("ab 3", "3 and older")], rows: BANDS.map((_, i) => [bandLabel(i, t), small[i]!, big[i]!]) }}
    >
      <Trend
        label={t("Kinder je Beitragshöhe", "Children per fee level")}
        x={BANDS.map((b, i) => (i === BANDS.length - 1 ? `${b}+` : `${b}`))}
        xLong={BANDS.map((_, i) => bandLabel(i, t))}
        series={[
          { key: "ue3", label: t("Ab 3 Jahren", "3 and older"), color: "var(--viz-1)", values: big },
          { key: "u3", label: t("Unter 3 Jahren", "Under 3"), color: "var(--viz-4)", values: small },
        ]}
        kind="stacked"
        height={230}
        format={(v) => `${v}`}
        ticks={countTicks}
        totalLabel={t("Kinder zusammen", "children in total")}
        onPick={onPick}
      />
      <p className="mt-1 text-[13px] text-muted-foreground">{t("Euro im Monat", "Euros per month")}</p>
    </Panel>
  );
}

function PerChild({ runs, details, onPick }: { runs: FeeRun[]; details: FeeRunDetail[]; onPick: (month: string) => void }) {
  const t = useT();
  const me = useSession();
  const dates = useDates();
  const [view, setView] = useUrlState("wert", "summe", ["summe", "kind"] as const);
  const series = me.facilities.map((f, i) => ({
    key: String(f.id),
    label: f.short_name,
    color: PLACE_COLOR[i % 6]!,
    values: details.map((d) => {
      const list = d.items.filter((x) => x.facility === f.short_name);
      const sum = list.reduce((s, x) => s + x.amount_cents, 0);
      return view === "summe" ? sum : sum / Math.max(1, new Set(list.map((x) => x.child_id)).size);
    }),
  }));
  return (
    <Panel
      title={t("Beiträge je Kita", "Fees per Kita")}
      note={view === "summe" ? t("Betreuung und Essen zusammen", "Care and meals together") : t("Durchschnitt je Kind im Monat", "Average per child and month")}
      aside={<Choice label={t("Kennzahl", "Metric")} value={view} onChange={setView} options={[{ value: "summe", label: t("Summe", "Total") }, { value: "kind", label: t("Je Kind", "Per child") }]} />}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Monat", "Month"), ...series.map((s) => s.label)], rows: runs.map((r, i) => [dates.month(r.period), ...series.map((s) => money(s.values[i]!))]) }}
    >
      <Trend label={t("Beiträge je Kita und Monat", "Fees per Kita and month")} x={runs.map((r) => dates.monthShort(r.period))} xLong={runs.map((r) => dates.month(r.period))} series={series} kind={view === "summe" ? "stacked" : "bar"} height={250} format={(v) => euro(v)} totalLabel={view === "summe" ? t("zusammen", "in total") : undefined} onPick={(i) => onPick(runs[i]!.period)} />
    </Panel>
  );
}

function Starts({ rows, onPick }: { rows?: ContractRow[]; onPick: (month: string) => void }) {
  const t = useT();
  const dates = useDates();
  if (!rows) return <PanelSkeleton />;
  const now = todayIso().slice(0, 7);
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(`${now}-15T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 11 + i);
    return d.toISOString().slice(0, 7);
  });
  const values = months.map((m) => rows.filter((c) => c.start_date.slice(0, 7) === m).length);
  const top = values.indexOf(Math.max(...values));
  return (
    <Panel
      title={t("Neue Verträge", "New contracts")}
      note={t(`${values.reduce((a, b) => a + b, 0)} in zwölf Monaten, die meisten im ${dates.month(months[top]!)}`, `${values.reduce((a, b) => a + b, 0)} in twelve months, most in ${dates.month(months[top]!)}`)}
      tableLabel={t("Tabelle", "Table")}
      chartLabel={t("Diagramm", "Chart")}
      table={{ head: [t("Monat", "Month"), t("Verträge", "Contracts")], rows: months.map((m, i) => [dates.month(m), values[i]!]) }}
    >
      <Trend label={t("Neue Verträge je Monat", "New contracts per month")} x={months.map((m) => dates.monthShort(m))} xLong={months.map((m) => dates.month(m))} series={[{ key: "n", label: t("Neue Verträge", "New contracts"), color: "var(--viz-3)", values }]} kind="bar" height={320} format={(v) => `${v}`} ticks={countTicks} onPick={(i) => onPick(months[i]!)} />
    </Panel>
  );
}

function Hours({ rows }: { rows?: OccupancyRow[] }) {
  const t = useT();
  if (!rows) return <PanelSkeleton />;
  const kitas = [...new Set(rows.map((r) => r.facility))].sort();
  const sum = (kita: string, k: "hours_25" | "hours_35" | "hours_45") => rows.filter((r) => r.facility === kita).reduce((s, r) => s + r[k], 0);
  const cols = [
    { k: "hours_45" as const, label: t("45 Stunden", "45 hours"), color: "var(--viz-1)" },
    { k: "hours_35" as const, label: t("35 Stunden", "35 hours"), color: "var(--viz-3)" },
    { k: "hours_25" as const, label: t("25 Stunden", "25 hours"), color: "var(--viz-2)" },
  ];
  return (
    <Panel title={t("Gebuchte Wochenstunden", "Weekly hours booked")} note={t("Kinder je Umfang und Kita", "Children per scope and Kita")} tableLabel={t("Tabelle", "Table")} chartLabel={t("Diagramm", "Chart")} table={{ head: ["Kita", ...cols.map((c) => c.label)], rows: kitas.map((k) => [k, ...cols.map((c) => sum(k, c.k))]) }}>
      <div className="grid gap-5">
        {kitas.map((k, i) => (
          <div key={k}>
            <h3 className="mb-1.5 text-[15px] font-bold">{k}</h3>
            <Split label={k} legend={i === kitas.length - 1} format={(v) => `${v}`} parts={cols.map((c) => ({ key: c.k, label: c.label, value: sum(k, c.k), color: c.color }))} />
          </div>
        ))}
      </div>
    </Panel>
  );
}
