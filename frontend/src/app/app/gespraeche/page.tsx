"use client";

import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, SubmitButton, useAction } from "@/components/app/form";
import { PageHeader, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { fmtDateTime, todayIso } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { MEETING_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";

interface Meeting {
  id: number;
  child_id: number;
  child: string;
  staff: string;
  scheduled_at: string;
  status: string;
  agenda: string | null;
  protocol: string | null;
  protocol_shared: boolean;
}

function Protocol({ m }: { m: Meeting }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [shared, setShared] = useState(m.protocol_shared);
  const save = useAction((b: Record<string, unknown>) => api(`/meetings/${m.id}`, { method: "PATCH", body: b }), {
    success: t("Protokoll gespeichert", "Notes saved"),
    invalidate: [["/meetings"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <NotebookPen /> {t("Protokoll", "Notes")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t("Gespräch mit Eltern von", "Meeting about")} {m.child}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            save.mutate({ protocol: f.get("protocol"), protocol_shared: shared, status: "done" });
          }}
        >
          <Field label={t("Protokoll", "Notes")} htmlFor="mt-prot">
            <Textarea id="mt-prot" name="protocol" rows={6} defaultValue={m.protocol ?? ""} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={shared} onCheckedChange={(v) => setShared(v === true)} /> {t("Für Eltern in der App freigeben", "Share with parents in the app")}
          </label>
          <DialogFooter>
            <SubmitButton pending={save.isPending}>{t("Speichern und abschließen", "Save and complete")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Meetings() {
  const t = useT();
  const me = useSession();
  const q = useApi<Meeting[]>("/meetings");
  const today = todayIso();
  return (
    <>
      <PageHeader title={t("Entwicklungsgespräche", "Parent meetings")} description={t("Geplante und durchgeführte Gespräche mit Protokoll.", "Planned and completed meetings with notes.")} />
      <QueryView query={q} empty={<EmptyState icon={NotebookPen} title={t("Keine Gespräche", "No meetings")} />}>
        {(list) => {
          const upcoming = list.filter((m) => m.status === "planned").sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
          const past = list.filter((m) => m.status !== "planned");
          return (
            <div className="space-y-8">
              {[
                [t("Anstehend", "Upcoming"), upcoming],
                [t("Abgeschlossen", "Completed"), past],
              ].map(([title, items]) => (
                <section key={title as string}>
                  <h2 className="mb-3 text-sm font-bold tracking-wide text-muted-foreground uppercase">{title as string}</h2>
                  {(items as Meeting[]).length === 0 ? (
                    <p className="text-sm text-muted-foreground">–</p>
                  ) : (
                    <ul className="space-y-2">
                      {(items as Meeting[]).map((m) => (
                        <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
                          <div className="min-w-0 flex-1">
                            <p className="font-bold">
                              <Link href={`/app/kinder/${m.child_id}?tab=entwicklung`} className="hover:text-primary">
                                {m.child}
                              </Link>
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {fmtDateTime(m.scheduled_at)} · {m.staff}
                            </p>
                            {m.agenda && <p className="mt-1 text-sm">{m.agenda}</p>}
                          </div>
                          <StatusBadge map={MEETING_STATUS} value={m.status} />
                          {m.protocol_shared && <ToneBadge tone="success">{t("Für Eltern freigegeben", "Shared with parents")}</ToneBadge>}
                          {can(me, "development.write") && m.status !== "cancelled" && m.scheduled_at.slice(0, 10) <= today && <Protocol m={m} />}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          );
        }}
      </QueryView>
    </>
  );
}
