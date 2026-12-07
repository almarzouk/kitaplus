"use client";

import { BookOpenCheck, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { ConsentForm, Group } from "@/lib/types";
import { ConsentBar, KIND } from "@/components/app/kita";


function Create() {
  const t = useT();
  const { facility } = useFacility();
  const groups = useApi<Group[]>("/groups");
  const [open, setOpen] = useState(false);
  const create = useAction((b: Record<string, unknown>) => api("/consent-forms", { method: "POST", body: b }), {
    success: t("Abfrage verschickt", "Request sent"),
    invalidate: [["/consent-forms"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t("Neue Abfrage", "New request")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Einverständnis einholen", "Request consent")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const body: Record<string, unknown> = { ...f, facility_id: facility?.id };
            if (f.group_id) body.group_id = Number(f.group_id);
            else delete body.group_id;
            if (!f.event_date) delete body.event_date;
            create.mutate(body);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Art", "Kind")} htmlFor="cf-kind" required>
              <select id="cf-kind" name="kind" className={selectClass}>
                {Object.entries(KIND).map(([k, [de, en]]) => (
                  <option key={k} value={k}>
                    {t(de, en)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Für", "For")} htmlFor="cf-group">
              <select id="cf-group" name="group_id" className={selectClass}>
                <option value="">{t("Ganze Einrichtung", "Whole facility")}</option>
                {(groups.data ?? [])
                  .filter((g) => g.facility_id === facility?.id)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          <Field label={t("Titel", "Title")} htmlFor="cf-title" required>
            <Input id="cf-title" name="title" required maxLength={150} />
          </Field>
          <Field label={t("Beschreibung", "Description")} htmlFor="cf-desc" required>
            <Textarea id="cf-desc" name="description" rows={4} required />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Datum des Ausflugs", "Date of the trip")} htmlFor="cf-event">
              <Input id="cf-event" name="event_date" type="date" />
            </Field>
            <Field label={t("Antwort bis", "Reply by")} htmlFor="cf-due" required>
              <Input id="cf-due" name="due_date" type="date" required />
            </Field>
          </div>
          <DialogFooter>
            <SubmitButton pending={create.isPending}>{t("Verschicken", "Send")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}


export default function Consents() {
  const t = useT();
  const me = useSession();
  const q = useApi<ConsentForm[]>("/consent-forms");
  return (
    <>
      <PageHeader title={t("Einverständnisse", "Consents")} description={t("Digitale Abfragen für Ausflüge und Fotos, mit Übersicht über fehlende Antworten.", "Digital requests for trips and photos, with an overview of missing replies.")} actions={can(me, "consents.write") && <Create />} />
      <QueryView query={q} empty={<EmptyState icon={BookOpenCheck} title={t("Noch keine Abfragen", "No requests yet")} />}>
        {(list) => (
          <ul className="grid gap-4 md:grid-cols-2">
            {list.map((c) => (
              <li key={c.id}>
                <Link href={`/app/einverstaendnisse/${c.id}`} className="block h-full rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-primary/40">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold">{c.title}</h2>
                    <ToneBadge tone={c.is_open ? "info" : "neutral"}>{c.is_open ? t("Offen", "Open") : t("Abgeschlossen", "Closed")}</ToneBadge>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t(KIND[c.kind as keyof typeof KIND]?.[0] ?? c.kind, KIND[c.kind as keyof typeof KIND]?.[1] ?? c.kind)} · {c.group ?? c.facility} · {t("bis", "by")} {fmtDate(c.due_date)}
                  </p>
                  {c.stats && (
                    <div className="mt-4">
                      <ConsentBar s={c.stats} />
                    </div>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
