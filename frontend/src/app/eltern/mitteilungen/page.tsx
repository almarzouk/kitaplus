"use client";

import { useQuery } from "@tanstack/react-query";
import { Check, Megaphone } from "lucide-react";
import { useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Announcement } from "@/lib/types";

export default function ParentAnnouncements() {
  const t = useT();
  const q = useQuery({ queryKey: ["announcements"], queryFn: () => api<Announcement[]>("/announcements") });
  const read = useAction((id: number) => api(`/announcements/${id}/read`, { method: "POST" }), { invalidate: [["announcements"], ["notifications"]] });
  return (
    <>
      <PageHeader title={t("Mitteilungen", "Announcements")} />
      <QueryView query={q} empty={<EmptyState icon={Megaphone} title={t("Keine Mitteilungen", "No announcements")} />}>
        {(list) => (
          <ul className="space-y-3">
            {list.map((a) => (
              <li key={a.id} className="rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-bold">{a.title}</h2>
                  <ToneBadge tone={a.group ? "promo" : "neutral"}>{a.group ?? a.facility}</ToneBadge>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm">{a.body}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{a.author} · {fmtDateTime(a.published_at)}</span>
                  {a.requires_read_receipt &&
                    (a.read_at ? (
                      <span className="inline-flex items-center gap-1 text-success"><Check className="size-3.5" aria-hidden /> {t("Gelesen", "Read")}</span>
                    ) : (
                      <Button size="sm" onClick={() => read.mutate(a.id)} disabled={read.isPending}>{t("Gelesen bestätigen", "Confirm read")}</Button>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
