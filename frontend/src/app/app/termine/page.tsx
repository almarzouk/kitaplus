"use client";

import { CalendarDays, CalendarPlus, Download } from "lucide-react";
import { useState } from "react";
import { Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { PageHeader } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, fileUrl } from "@/lib/api";
import { useFacility } from "@/lib/facility";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { EventItem, Group } from "@/lib/types";
import { EventList } from "@/components/app/event-list";

function Create() {
  const t = useT();
  const { facility } = useFacility();
  const groups = useApi<Group[]>("/groups");
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const create = useAction((b: Record<string, unknown>) => api("/events", { method: "POST", body: b }), {
    success: t("Termin angelegt", "Event created"),
    invalidate: [["/events"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlus /> {t("Neuer Termin", "New event")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Termin anlegen", "Create event")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const body: Record<string, unknown> = { facility_id: facility?.id, title: f.title, date: f.date, closed_day: closed };
            for (const k of ["description", "location", "start_time", "end_time"]) if (f[k] && !(closed && k.endsWith("time"))) body[k] = f[k];
            if (f.group_id) body.group_id = Number(f.group_id);
            create.mutate(body);
          }}
        >
          <Field label={t("Titel", "Title")} htmlFor="ev-title" required>
            <Input id="ev-title" name="title" required maxLength={150} />
          </Field>
          <Field label={t("Für", "For")} htmlFor="ev-group">
            <select id="ev-group" name="group_id" className={selectClass}>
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
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={closed} onCheckedChange={(v) => setClosed(v === true)} /> {t("Schließtag (Kita geschlossen)", "Closed day")}
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("Datum", "Date")} htmlFor="ev-date" required>
              <Input id="ev-date" name="date" type="date" required />
            </Field>
            {!closed && (
              <>
                <Field label={t("Beginn", "Start")} htmlFor="ev-start">
                  <Input id="ev-start" name="start_time" type="time" />
                </Field>
                <Field label={t("Ende", "End")} htmlFor="ev-end">
                  <Input id="ev-end" name="end_time" type="time" />
                </Field>
              </>
            )}
          </div>
          <Field label={t("Ort", "Location")} htmlFor="ev-loc">
            <Input id="ev-loc" name="location" />
          </Field>
          <DialogFooter>
            <SubmitButton pending={create.isPending}>{t("Speichern", "Save")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Events() {
  const t = useT();
  const me = useSession();
  const q = useApi<EventItem[]>("/events");
  const del = useAction((id: number) => api(`/events/${id}`, { method: "DELETE" }), { success: t("Termin gelöscht", "Event deleted"), invalidate: [["/events"]] });
  return (
    <>
      <PageHeader
        title={t("Termine", "Events")}
        description={t("Feste, Elternabende und Schließtage. Eltern sehen sie in ihrer App und können sie abonnieren.", "Celebrations, parent evenings and closed days. Parents see them in their app and can subscribe.")}
        actions={
          <>
            <Button asChild variant="outline">
              <a href={fileUrl("/events.ics")}>
                <Download /> iCal
              </a>
            </Button>
            {can(me, "events.write") && <Create />}
          </>
        }
      />
      <QueryView query={q} empty={<EmptyState icon={CalendarDays} title={t("Keine Termine", "No events")} />}>
        {(list) => <EventList events={list} onDelete={can(me, "events.write") ? (id) => del.mutateAsync(id) : undefined} />}
      </QueryView>
    </>
  );
}
