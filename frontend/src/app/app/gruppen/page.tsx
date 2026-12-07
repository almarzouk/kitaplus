"use client";

import Link from "next/link";
import { GroupDot } from "@/components/app/kita";
import { PageHeader, ProgressBar } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { useLocale, useT } from "@/lib/i18n";
import { AGE_BAND, lbl } from "@/lib/labels";
import { useApi } from "@/lib/query";
import type { Group } from "@/lib/types";

export default function Groups() {
  const t = useT();
  const { locale } = useLocale();
  const q = useApi<Group[]>("/groups");
  return (
    <>
      <PageHeader title={t("Gruppen", "Groups")} description={t("Belegung und Besetzung je Gruppe.", "Occupancy and staffing per group.")} />
      <QueryView query={q} empty={<EmptyState title={t("Keine Gruppen", "No groups")} />}>
        {(gs) => (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {gs.map((g) => (
              <li key={g.id}>
                <Link href={`/app/gruppen/${g.id}`} className="block h-full rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-primary/40">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-lg font-bold">
                      <GroupDot color={g.color} /> {g.name}
                    </p>
                    <span className="text-xs text-muted-foreground">{g.facility}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {lbl(AGE_BAND, g.age_band, locale)}
                    {g.room && ` · ${g.room}`}
                  </p>
                  <div className="mt-4 flex items-baseline justify-between text-sm">
                    <span>{t("Belegung", "Occupancy")}</span>
                    <span className="font-semibold tabular">
                      {g.children_count}/{g.capacity}
                    </span>
                  </div>
                  <ProgressBar value={g.children_count / g.capacity} tone={g.children_count > g.capacity ? "danger" : "primary"} label={`${t("Belegung", "Occupancy")} ${g.name}`} />
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl bg-success-soft p-2.5 text-success">
                      <dt className="text-xs">{t("Jetzt anwesend", "Present now")}</dt>
                      <dd className="text-xl font-bold tabular">{g.present_now}</dd>
                    </div>
                    <div className="rounded-xl bg-muted p-2.5">
                      <dt className="text-xs text-muted-foreground">{t("Fachkräfte", "Staff")}</dt>
                      <dd className="text-xl font-bold tabular">{g.staff_count}</dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
