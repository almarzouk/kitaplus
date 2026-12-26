"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { BoardHead, Facts, Freshness, useBoard, useDates, type Fact, Ready } from "@/components/dashboard/shared";
import { Button } from "@/components/ui/button";
import { Choice, countTicks, Panel, RankBars, Sheet, Split, Trend, useUrlState } from "@/components/viz";
import { SkyStage } from "@/components/world/sky";
import { Village } from "@/components/world/village";
import { page } from "@/lib/api";
import { fmtDateTime, number, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ROLE, lbl } from "@/lib/labels";
import { berlinDay, shiftDay } from "@/lib/opening";

interface Overview {
  carriers: number;
  carriers_active: number;
  facilities: number;
  children: number;
  users: number;
  logins_7d: number;
  locked_accounts: number;
  /** Anzahl der Hintergrundaufgaben je Status; ohne Aufgaben liefert die API eine leere Liste. */
  jobs: Record<string, number> | [];
  database: string;
  php: string;
}
interface Carrier {
  id: number;
  name: string;
  legal_form: string | null;
  city: string | null;
  is_active: boolean;
  facilities: number;
  children: number;
  users: number;
  created_at: string;
}
interface Entry {
  id: number;
  action: string;
  created_at: string;
  actor: string | null;
}
interface Account {
  id: number;
  email: string;
  name: string;
  carrier: string | null;
  roles: string[];
  is_active: boolean;
  locked: boolean;
  last_login_at: string | null;
}

/** So viele Seiten des Protokolls liest die Startseite für das Diagramm. */
const LOG_PAGES = 5;

const JOB: Record<string, { de: string; en: string }> = {
  pending: { de: "wartet", en: "waiting" },
  running: { de: "läuft", en: "running" },
  done: { de: "erledigt", en: "done" },
  failed: { de: "fehlgeschlagen", en: "failed" },
};

/** Liest eine Liste Seite für Seite, höchstens so viele Seiten wie angegeben. */
async function every<T>(path: string, pages: number) {
  const first = await page<T>(path, { per_page: 100, page: 1 });
  const rest = await Promise.all(Array.from({ length: Math.min(pages, first.meta.pages) - 1 }, (_, i) => page<T>(path, { per_page: 100, page: i + 2 })));
  return [...first.data, ...rest.flatMap((p) => p.data)];
}

export default function PlatformHome() {
  const t = useT();
  const { locale } = useLocale();
  const dates = useDates();
  const today = todayIso();
  const overview = useBoard<Overview>("/platform/overview");
  const carriers = useBoard<Carrier[]>("/platform/carriers");
  const audit = useQuery({ queryKey: ["board", "/platform/audit"], queryFn: () => every<Entry>("/platform/audit", LOG_PAGES), refetchInterval: 60_000 });
  const users = useQuery({ queryKey: ["board", "/platform/users"], queryFn: () => every<Account>("/platform/users", 20), refetchInterval: 60_000 });
  const [carrierParam, setCarrier] = useUrlState<string>("traeger", "alle");
  const [span, setSpan] = useUrlState("zeitraum", "30", ["7", "30", "90"] as const);
  const [sheet, setSheet] = useState<string | null>(null);

  const list = carriers.data ?? [];
  const picked = list.find((c) => String(c.id) === carrierParam);
  const o = overview.data;
  const accounts = (users.data ?? []).filter((u) => !picked || u.carrier === picked.name);
  const belongs = new Set(accounts.map((u) => u.email));
  const days = Array.from({ length: Number(span) }, (_, i) => shiftDay(today, i + 1 - Number(span)));
  const entries = (audit.data ?? []).filter((e) => !picked || (e.actor && belongs.has(e.actor)));
  const cut = (audit.data?.length ?? 0) >= LOG_PAGES * 100;
  const isLogin = (e: Entry) => e.action === "auth.login";
  const perDay = (want: boolean) => days.map((d) => entries.filter((e) => berlinDay(e.created_at) === d && isLogin(e) === want).length);
  const logins = perDay(true);
  const other = perDay(false);
  const roles = new Map<string, number>();
  for (const u of accounts) for (const r of u.roles) roles.set(r, (roles.get(r) ?? 0) + 1);
  const roleParts = [...roles].sort((a, b) => b[1] - a[1]).map(([r, n], i) => ({ key: r, label: lbl(ROLE, r, locale), value: n, color: `var(--viz-${(i % 6) + 1})` }));
  const seen = accounts.filter((u) => u.last_login_at).length;
  const jobs = o ? Object.entries(o.jobs as Record<string, number>) : [];
  const dayEntries = sheet ? entries.filter((e) => berlinDay(e.created_at) === sheet) : [];

  const facts: Fact[] = o
    ? [
        { label: t("Träger", "Providers"), value: o.carriers, hint: `${o.carriers_active} ${t("aktiv", "active")}`, shape: "gate", share: o.carriers_active / Math.max(1, o.carriers), color: "var(--viz-1)", href: "/plattform/traeger" },
        { label: t("Benutzer", "Users"), value: o.users, hint: t(`${seen} waren schon angemeldet`, `${seen} have signed in`), shape: "gable", share: seen / Math.max(1, accounts.length), color: "var(--viz-2)", href: "/plattform/benutzer" },
        { label: t("Anmeldungen", "Sign-ins"), value: o.logins_7d, hint: t("in den letzten 7 Tagen", "in the last 7 days"), shape: "dome", share: Math.min(1, o.logins_7d / 50), color: "var(--viz-3)", href: "/plattform/protokoll" },
        { label: t("Gesperrte Konten", "Locked accounts"), value: o.locked_accounts, hint: o.locked_accounts ? t("Bitte prüfen", "Please check") : t("Kein Konto ist gesperrt", "No account is locked"), shape: "arch", share: o.locked_accounts / Math.max(1, o.users), color: "var(--destructive)", href: "/plattform/benutzer", bad: o.locked_accounts > 0 },
      ]
    : [];

  return (
    <>
      <SkyStage>
        <BoardHead title={t("Alle Träger auf einen Blick", "All providers at a glance")} note={`${dates.full(today)}. ${t("Kinderdaten sind hier bewusst nicht einsehbar.", "Child data is deliberately not visible here.")}`} aside={<Freshness queries={[overview, carriers, audit]} />} />
        {!carriers.data || !o ? (
          <Ready of={[carriers, overview]} stage={2}>
            {null}
          </Ready>
        ) : (
          <>
            <Village carriers={list} picked={picked ? picked.id : null} onPick={(id) => setCarrier(String(id) === carrierParam ? "alle" : String(id))} />
            <div className="sheet mt-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 p-5 md:p-6">
              {picked ? (
                <>
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight">{picked.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {[picked.city, picked.is_active ? t("aktiv", "active") : t("gesperrt", "blocked"), t(`angelegt am ${dates.long(berlinDay(picked.created_at))}`, `created on ${dates.long(berlinDay(picked.created_at))}`)].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <dl className="flex gap-8">
                    {(
                      [
                        [t("Kitas", "Kitas"), picked.facilities],
                        [t("Kinder", "Children"), picked.children],
                        [t("Konten", "Accounts"), picked.users],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-sm font-semibold text-muted-foreground">{k}</dt>
                        <dd className="text-3xl leading-none font-extrabold tracking-tight tabular">{number(v)}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button variant="secondary" onClick={() => setCarrier("alle")}>
                    {t("Alle zeigen", "Show all")}
                  </Button>
                </>
              ) : (
                <>
                  <div>
                    <h2 className="text-xl font-extrabold tracking-tight">{t("Ein Dorf je Träger", "One village per provider")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{t("Tippen Sie einen Träger an, dann gelten alle Zahlen darunter nur für ihn.", "Pick a provider and every figure below follows.")}</p>
                  </div>
                  <Button asChild>
                    <Link href="/plattform/traeger">{t("Träger verwalten", "Manage providers")}</Link>
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </SkyStage>
      <div className="space-y-4">
        <Ready of={[overview, users]} className="!h-24">
          <Facts facts={facts} label={t("Kennzahlen", "Key figures")} />
        </Ready>
        <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
          <Ready of={[audit, users]}>
            <Panel
              title={t("Anmeldungen und Sicherheit", "Sign-ins and security")}
              note={cut ? t(`Die letzten ${number(LOG_PAGES * 100)} Einträge. Klick auf einen Tag zeigt sie.`, `The latest ${number(LOG_PAGES * 100)} entries. Click a day to see them.`) : t("Klick auf einen Tag zeigt die Einträge.", "Click a day to see the entries.")}
              aside={<Choice label={t("Zeitraum", "Range")} value={span} onChange={setSpan} options={(["7", "30", "90"] as const).map((v) => ({ value: v, label: `${v} ${t("Tage", "days")}` }))} />}
              tableLabel={t("Tabelle", "Table")}
              chartLabel={t("Diagramm", "Chart")}
              table={{ head: [t("Tag", "Day"), t("Anmeldungen", "Sign-ins"), t("Weitere Einträge", "Other entries")], rows: days.map((d, i) => [dates.short(d), logins[i]!, other[i]!]) }}
            >
              <Trend
                label={t("Einträge im Sicherheitsprotokoll je Tag", "Security log entries per day")}
                x={days.map((d) => dates.short(d))}
                xLong={days.map((d) => dates.long(d))}
                series={[
                  { key: "login", label: t("Anmeldungen", "Sign-ins"), color: "var(--viz-1)", values: logins },
                  { key: "other", label: t("Weitere Einträge", "Other entries"), color: "var(--viz-2)", values: other },
                ]}
                kind="stacked"
                height={330}
                format={(v) => `${v}`}
                ticks={countTicks}
                onPick={(i) => setSheet(days[i]!)}
              />
            </Panel>
          </Ready>
          <Ready of={[users]}>
            <Panel title={t("Konten je Rolle", "Accounts per role")} note={picked ? picked.name : t("Alle Träger", "All providers")} tableLabel={t("Tabelle", "Table")} chartLabel={t("Diagramm", "Chart")} table={{ head: [t("Rolle", "Role"), t("Konten", "Accounts")], rows: roleParts.map((r) => [r.label, r.value]) }}>
              <RankBars parts={roleParts} format={(v) => `${v}`} />
            </Panel>
          </Ready>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Ready of={[users]}>
            <Panel title={t("Schon angemeldet", "Signed in before")} note={t("Konten mit mindestens einer Anmeldung", "Accounts with at least one sign-in")}>
              <Split
                label={t("Konten", "Accounts")}
                format={(v) => `${v}`}
                parts={[
                  { key: "ja", label: t("Schon angemeldet", "Signed in"), value: seen, color: "var(--viz-3)" },
                  { key: "nein", label: t("Noch nie", "Never"), value: accounts.length - seen, color: "var(--viz-quiet)" },
                ]}
              />
            </Panel>
          </Ready>
          <Ready of={[overview]}>
            <Panel title={t("Betrieb", "Operation")}>
              {o && (
                <dl className="grid gap-3 text-[15px]">
                  <Row label={t("Hintergrundaufgaben", "Background jobs")}>{jobs.length === 0 ? t("Keine offen", "None open") : jobs.map(([k, n]) => `${n} ${lbl(JOB, k, locale)}`).join(", ")}</Row>
                  <Row label={t("Datenbank", "Database")}>{o.database}</Row>
                  <Row label="PHP">{o.php}</Row>
                </dl>
              )}
            </Panel>
          </Ready>
        </div>
      </div>
      <Sheet open={sheet !== null} onClose={() => setSheet(null)} close={t("Schließen", "Close")} title={sheet ? dates.long(sheet) : ""} note={t(`${dayEntries.length} Einträge`, `${dayEntries.length} entries`)} footer={<Button asChild className="w-full"><Link href="/plattform/protokoll">{t("Zum Sicherheitsprotokoll", "Open the security log")}</Link></Button>}>
        <ul className="divide-y">
          {dayEntries.slice(0, 40).map((e) => (
            <li key={e.id} className="py-2.5">
              <span className="block font-bold break-all">{e.actor ?? t("System", "System")}</span>
              <span className="text-[13px] text-muted-foreground">
                {isLogin(e) ? t("Anmeldung", "Sign-in") : e.action}, {fmtDateTime(e.created_at)}
              </span>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-bold">{children}</dd>
    </div>
  );
}
