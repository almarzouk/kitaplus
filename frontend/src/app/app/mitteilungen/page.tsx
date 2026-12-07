"use client";

import { useQuery } from "@tanstack/react-query";
import { Megaphone, Plus } from "lucide-react";
import { useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { PageHeader, ProgressBar, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { Announcement, Group } from "@/lib/types";

function Receipts({ a }: { a: Announcement }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["receipts", a.id],
    queryFn: () => api<{ read: { id: number; name: string; read_at: string }[]; unread: { id: number; name: string }[] }>(`/announcements/${a.id}/receipts`),
    enabled: open,
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="link" className="h-auto p-0">
          {a.read_count} {t("gelesen", "read")} · {t("Details", "Details")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Lesebestätigungen", "Read receipts")}</DialogTitle>
        </DialogHeader>
        <QueryView query={q}>
          {(r) => (
            <div className="space-y-4 text-sm">
              <ProgressBar value={r.read.length / Math.max(1, r.read.length + r.unread.length)} label={t("Anteil gelesen", "Share read")} />
              <div>
                <p className="font-semibold text-warning">
                  {t("Noch nicht gelesen", "Not read yet")} ({r.unread.length})
                </p>
                <p className="text-muted-foreground">{r.unread.map((u) => u.name).join(", ") || "–"}</p>
              </div>
              <div>
                <p className="font-semibold text-success">
                  {t("Gelesen", "Read")} ({r.read.length})
                </p>
                <ul className="mt-1 max-h-48 overflow-y-auto text-muted-foreground" tabIndex={0}>
                  {r.read.map((u) => (
                    <li key={u.id}>
                      {u.name} · {fmtDateTime(u.read_at)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </QueryView>
      </DialogContent>
    </Dialog>
  );
}

function Publish() {
  const t = useT();
  const { facility } = useFacility();
  const groups = useApi<Group[]>("/groups");
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState(true);
  const publish = useAction((b: Record<string, unknown>) => api("/announcements", { method: "POST", body: b }), {
    success: t("Mitteilung veröffentlicht", "Announcement published"),
    invalidate: [["/announcements"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t("Neue Mitteilung", "New announcement")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Mitteilung an Eltern", "Announcement to parents")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const g = Number(f.get("group_id"));
            publish.mutate({ facility_id: facility?.id, title: f.get("title"), body: f.get("body"), requires_read_receipt: receipt, ...(g ? { group_id: g } : {}) });
          }}
        >
          <Field label={t("Empfänger", "Recipients")} htmlFor="an-group">
            <select id="an-group" name="group_id" className={selectClass}>
              <option value="">
                {t("Ganze Einrichtung", "Whole facility")} ({facility?.name})
              </option>
              {(groups.data ?? [])
                .filter((g) => g.facility_id === facility?.id)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {t("Gruppe", "Group")} {g.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("Titel", "Title")} htmlFor="an-title" required>
            <Input id="an-title" name="title" required maxLength={150} />
          </Field>
          <Field label={t("Text", "Text")} htmlFor="an-body" required>
            <Textarea id="an-body" name="body" rows={5} required />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={receipt} onCheckedChange={(v) => setReceipt(v === true)} /> {t("Lesebestätigung anfordern", "Request read receipt")}
          </label>
          <DialogFooter>
            <SubmitButton pending={publish.isPending}>{t("Veröffentlichen", "Publish")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Announcements() {
  const t = useT();
  const me = useSession();
  const q = useApi<Announcement[]>("/announcements");
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t("Mitteilungen", "Announcements")} description={t("Aushänge für alle Eltern einer Kita oder Gruppe, mit Lesebestätigung.", "Notices for all parents of a Kita or group, with read receipts.")} actions={can(me, "announcements.write") && <Publish />} />
      <QueryView query={q} empty={<EmptyState icon={Megaphone} title={t("Noch keine Mitteilungen", "No announcements yet")} />}>
        {(list) => (
          <ul className="space-y-4">
            {list.map((a) => (
              <li key={a.id} className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="text-lg font-bold">{a.title}</h2>
                  <ToneBadge tone={a.group ? "promo" : "primary"}>{a.group ? `${t("Gruppe", "Group")} ${a.group}` : a.facility}</ToneBadge>
                </div>
                <p className="mt-2 whitespace-pre-line text-foreground/90">{a.body}</p>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {a.author} · {fmtDateTime(a.published_at)}
                  </span>
                  {a.requires_read_receipt && a.read_count !== null && <Receipts a={a} />}
                </p>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </div>
  );
}
