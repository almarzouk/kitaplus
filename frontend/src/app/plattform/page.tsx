"use client";

import { useQuery } from "@tanstack/react-query";
import { Building, HandHeart, KeyRound, LockKeyhole, School, Users } from "lucide-react";
import { KeyValues, PageHeader, Panel, Stat } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { api } from "@/lib/api";
import { fmtDateTime, number } from "@/lib/format";
import { useT } from "@/lib/i18n";

interface Overview {
  carriers: number;
  carriers_active: number;
  facilities: number;
  children: number;
  users: number;
  logins_7d: number;
  locked_accounts: number;
  jobs: { name: string; last_run_at: string | null; last_status: string | null }[];
  database: string;
  php: string;
}

export default function PlatformHome() {
  const t = useT();
  const q = useQuery({ queryKey: ["platform-overview"], queryFn: () => api<Overview>("/platform/overview") });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  return (
    <>
      <PageHeader title={t("Plattform", "Platform")} description={t("Betrieb aller Träger. Kinderdaten sind hier bewusst nicht einsehbar.", "Operation of all providers. Child data is deliberately not visible here.")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label={t("Träger", "Providers")} value={number(o.carriers)} hint={`${o.carriers_active} ${t("aktiv", "active")}`} icon={Building} tone="primary" href="/plattform/traeger" />
        <Stat label={t("Einrichtungen", "Facilities")} value={number(o.facilities)} icon={School} tone="info" />
        <Stat label={t("Kinder (Anzahl)", "Children (count)")} value={number(o.children)} icon={HandHeart} tone="promo" />
        <Stat label={t("Benutzer", "Users")} value={number(o.users)} icon={Users} href="/plattform/benutzer" />
        <Stat label={t("Anmeldungen (7 Tage)", "Sign-ins (7 days)")} value={number(o.logins_7d)} icon={KeyRound} tone="success" />
        <Stat label={t("Gesperrte Konten", "Locked accounts")} value={number(o.locked_accounts)} icon={LockKeyhole} tone={o.locked_accounts > 0 ? "danger" : "neutral"} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title={t("Hintergrundaufgaben", "Background jobs")}>
          {o.jobs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("Noch keine Läufe protokolliert.", "No runs logged yet.")}</p>
          ) : (
            <ul className="divide-y text-sm">
              {o.jobs.map((j) => (
                <li key={j.name} className="flex justify-between py-2">
                  <span className="font-mono text-xs">{j.name}</span>
                  <span className="text-muted-foreground">{j.last_run_at ? fmtDateTime(j.last_run_at) : "–"} {j.last_status ?? ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("System", "System")}>
          <KeyValues items={[[t("Datenbank", "Database"), o.database], ["PHP", o.php]]} />
        </Panel>
      </div>
    </>
  );
}
