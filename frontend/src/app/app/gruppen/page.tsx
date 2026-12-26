"use client";

import Link from "next/link";
import { GroupDot } from "@/components/app/kita";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { useLocale, useT } from "@/lib/i18n";
import { AGE_BAND, lbl } from "@/lib/labels";
import { paper } from "@/components/world/shapes";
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
                <Link href={`/app/gruppen/${g.id}`} className="block h-full rounded-2xl bg-card p-5 shadow-[var(--shadow-card)] transition-transform hover:-translate-y-0.5">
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
                  <span className="place-blocks mt-2" aria-hidden style={{ "--paper": paper(g.color) } as React.CSSProperties}>
                    {Array.from({ length: Math.max(g.capacity, g.children_count) }, (_, i) => (
                      <i key={i} data-shade={i < g.children_count ? 0 : -1} />
                    ))}
                  </span>
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-xl bg-sun p-3">
                      <dt className="text-[13px] font-semibold">{t("Jetzt anwesend", "Present now")}</dt>
                      <dd className="text-2xl font-extrabold tabular">{g.present_now}</dd>
                    </div>
                    <div className="rounded-xl bg-muted p-3">
                      <dt className="text-[13px] font-semibold text-muted-foreground">{t("Fachkräfte", "Staff")}</dt>
                      <dd className="text-2xl font-extrabold tabular">{g.staff_count}</dd>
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
