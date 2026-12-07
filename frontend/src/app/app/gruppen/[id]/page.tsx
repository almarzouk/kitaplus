"use client";

import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { GroupDot } from "@/components/app/kita";
import { PageHeader, Panel } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { AGE_BAND, lbl } from "@/lib/labels";
import { useApi } from "@/lib/query";

interface GroupDetail {
  id: number;
  name: string;
  color: string;
  age_band: string;
  capacity: number;
  room: string | null;
  children: { id: number; first_name: string; last_name: string; birth_date: string; has_allergies: boolean }[];
  staff: { id: number; first_name: string; last_name: string; position: string }[];
}

export default function GroupPage() {
  const t = useT();
  const { locale } = useLocale();
  const { id } = useParams<{ id: string }>();
  const q = useApi<GroupDetail>(`/groups/${id}`);
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const g = q.data;
  return (
    <>
      <PageHeader
        back={{ href: "/app/gruppen", label: t("Gruppen", "Groups") }}
        title={
          <span className="flex items-center gap-2">
            <GroupDot color={g.color} className="size-3.5" /> {g.name}
          </span>
        }
        description={`${lbl(AGE_BAND, g.age_band, locale)} · ${g.children.length}/${g.capacity} ${t("Plätze", "places")}${g.room ? ` · ${g.room}` : ""}`}
        actions={
          <Button asChild>
            <Link href={`/app/anwesenheit?gruppe=${g.id}`}>{t("Anwesenheit öffnen", "Open attendance")}</Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Panel title={t("Kinder", "Children")} bodyClassName="p-0">
          <ul className="divide-y">
            {g.children.map((c) => (
              <li key={c.id}>
                <Link href={`/app/kinder/${c.id}`} className="flex items-center justify-between gap-2 px-5 py-3 hover:bg-accent/50">
                  <span className="flex items-center gap-1.5 font-medium">
                    {c.first_name} {c.last_name}
                    {c.has_allergies && <AlertCircle className="size-4 text-destructive" aria-label={t("Allergie", "Allergy")} />}
                  </span>
                  <span className="text-sm text-muted-foreground">{fmtDate(c.birth_date)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t("Fachkräfte", "Staff")}>
          <ul className="space-y-2 text-sm">
            {g.staff.map((s) => (
              <li key={s.id}>
                <p className="font-semibold">
                  {s.first_name} {s.last_name}
                </p>
                <p className="text-muted-foreground">{s.position}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
