"use client";

import { Building2, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Field, SubmitButton, useAction } from "@/components/app/form";
import { PageHeader, ProgressBar } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useApi } from "@/lib/query";
import { useQueryClient } from "@tanstack/react-query";
import { meKey } from "@/lib/session";

interface FacilityRow {
  id: number;
  name: string;
  short_name: string;
  street: string;
  zip: string;
  city: string;
  phone: string;
  email: string;
  capacity: number;
  opens_at: string;
  closes_at: string;
  meal_order_cutoff: string;
  offer_deadline_days: number;
  children_count: number;
  group_count: number;
  staff_count: number;
  present_today: number;
}

function FacilityForm({ facility }: { facility?: FacilityRow }) {
  const t = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const save = useAction(
    (b: Record<string, unknown>) => (facility ? api(`/facilities/${facility.id}`, { method: "PATCH", body: b }) : api("/facilities", { method: "POST", body: b })),
    {
      success: facility ? t("Gespeichert", "Saved") : t("Einrichtung angelegt", "Facility created"),
      invalidate: [["/facilities"], meKey],
      onSuccess: () => {
        setOpen(false);
        void qc.invalidateQueries({ queryKey: ["dashboard-all"] });
      },
    },
  );
  const f = facility;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {f ? (
          <Button size="sm" variant="outline">
            <Pencil /> {t("Bearbeiten", "Edit")}
          </Button>
        ) : (
          <Button>
            <Plus /> {t("Neue Einrichtung", "New facility")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{f ? f.name : t("Einrichtung anlegen", "Create facility")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const body: Record<string, unknown> = { ...d, capacity: Number(d.capacity) };
            if (d.offer_deadline_days) body.offer_deadline_days = Number(d.offer_deadline_days);
            if (f) for (const k of ["short_name", "street", "zip", "city"]) delete body[k];
            save.mutate(body);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="fa-name" required>
              <Input id="fa-name" name="name" defaultValue={f?.name} required />
            </Field>
            {!f && (
              <>
                <Field label={t("Kurzname", "Short name")} htmlFor="fa-short" required>
                  <Input id="fa-short" name="short_name" required />
                </Field>
                <Field label={t("Straße", "Street")} htmlFor="fa-street" required>
                  <Input id="fa-street" name="street" required />
                </Field>
                <div className="grid grid-cols-[1fr_2fr] gap-2">
                  <Field label={t("PLZ", "Postcode")} htmlFor="fa-zip" required>
                    <Input id="fa-zip" name="zip" required />
                  </Field>
                  <Field label={t("Ort", "City")} htmlFor="fa-city" required>
                    <Input id="fa-city" name="city" required />
                  </Field>
                </div>
              </>
            )}
            <Field label={t("Telefon", "Phone")} htmlFor="fa-phone" required>
              <Input id="fa-phone" name="phone" defaultValue={f?.phone} required />
            </Field>
            <Field label={t("E-Mail", "Email")} htmlFor="fa-email" required>
              <Input id="fa-email" name="email" type="email" defaultValue={f?.email} required />
            </Field>
            <Field label={t("Plätze", "Places")} htmlFor="fa-cap" required>
              <Input id="fa-cap" name="capacity" type="number" min={1} max={500} defaultValue={f?.capacity ?? 50} required />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("Öffnet", "Opens")} htmlFor="fa-open" required>
                <Input id="fa-open" name="opens_at" type="time" defaultValue={f?.opens_at ?? "07:00"} required />
              </Field>
              <Field label={t("Schließt", "Closes")} htmlFor="fa-close" required>
                <Input id="fa-close" name="closes_at" type="time" defaultValue={f?.closes_at ?? "17:00"} required />
              </Field>
            </div>
            {f && (
              <>
                <Field label={t("Essensbestellung bis", "Meal order cut-off")} htmlFor="fa-cut">
                  <Input id="fa-cut" name="meal_order_cutoff" type="time" defaultValue={f.meal_order_cutoff} />
                </Field>
                <Field label={t("Frist für Platzangebote (Tage)", "Offer deadline (days)")} htmlFor="fa-dl">
                  <Input id="fa-dl" name="offer_deadline_days" type="number" min={1} max={60} defaultValue={f.offer_deadline_days} />
                </Field>
              </>
            )}
          </div>
          <DialogFooter>
            <SubmitButton pending={save.isPending}>{t("Speichern", "Save")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Facilities() {
  const t = useT();
  const q = useApi<FacilityRow[]>("/facilities");
  return (
    <>
      <PageHeader title={t("Einrichtungen", "Facilities")} description={t("Alle Kitas Ihres Trägers.", "All Kitas of your provider.")} actions={<FacilityForm />} />
      <QueryView query={q} empty={<EmptyState icon={Building2} title={t("Noch keine Einrichtung", "No facility yet")} hint={t("Legen Sie Ihre erste Kita an.", "Create your first Kita.")} />}>
        {(rows) => (
          <ul className="grid gap-4 md:grid-cols-2">
            {rows.map((f) => (
              <li key={f.id} className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{f.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {f.street}, {f.zip} {f.city}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {f.opens_at}–{f.closes_at} · {f.phone}
                    </p>
                  </div>
                  <FacilityForm facility={f} />
                </div>
                <div className="mt-4 flex items-baseline justify-between text-sm">
                  <span>{t("Belegung", "Occupancy")}</span>
                  <span className="font-semibold tabular">
                    {f.children_count}/{f.capacity}
                  </span>
                </div>
                <ProgressBar value={f.children_count / f.capacity} label={`${t("Belegung", "Occupancy")} ${f.name}`} />
                <p className="mt-3 text-xs text-muted-foreground">
                  {f.group_count} {t("Gruppen", "groups")} · {f.staff_count} {t("Fachkräfte", "staff")} · {f.present_today} {t("heute anwesend", "present today")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}
