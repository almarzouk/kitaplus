"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/app/data-table";
import { ActionDialog, Field, SubmitButton, useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useT } from "@/lib/i18n";

interface Carrier {
  id: number;
  name: string;
  legal_form: string;
  city: string;
  is_active: boolean;
  facilities: number;
  children: number;
  users: number;
  created_at: string;
}

function Create() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const create = useAction((b: Record<string, unknown>) => api("/platform/carriers", { method: "POST", body: b }), {
    success: t("Träger und erster Admin angelegt", "Provider and first admin created"),
    invalidate: [["platform-carriers"], ["platform-overview"]],
    onSuccess: () => setOpen(false),
  });
  const fields: [string, string, string, string?][] = [
    ["name", "Name", "Name"],
    ["legal_form", "Rechtsform", "Legal form"],
    ["street", "Straße", "Street"],
    ["zip", "PLZ", "Postcode"],
    ["city", "Ort", "City"],
    ["creditor_id", "Gläubiger-ID", "Creditor ID"],
    ["iban", "IBAN", "IBAN"],
    ["bic", "BIC", "BIC"],
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><Plus /> {t("Neuer Träger", "New provider")}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("Träger anlegen", "Create provider")}</DialogTitle>
          <DialogDescription>{t("Mit dem ersten Träger-Admin, der danach Kitas und Benutzer selbst anlegt.", "With the first provider admin, who then creates Kitas and users.")}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(Object.fromEntries(new FormData(e.currentTarget))); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map(([k, de, en]) => (
              <Field key={k} label={t(de, en)} htmlFor={`ca-${k}`} required>
                <Input id={`ca-${k}`} name={k} required />
              </Field>
            ))}
          </div>
          <p className="pt-2 text-sm font-semibold">{t("Erster Admin", "First admin")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Vorname", "First name")} htmlFor="ca-af" required><Input id="ca-af" name="admin_first_name" required /></Field>
            <Field label={t("Nachname", "Last name")} htmlFor="ca-al" required><Input id="ca-al" name="admin_last_name" required /></Field>
            <Field label={t("E-Mail", "Email")} htmlFor="ca-ae" required><Input id="ca-ae" name="admin_email" type="email" required /></Field>
            <Field label={t("Startpasswort", "Initial password")} htmlFor="ca-ap" required><Input id="ca-ap" name="admin_password" type="password" minLength={12} required autoComplete="new-password" /></Field>
          </div>
          <DialogFooter><SubmitButton pending={create.isPending}>{t("Anlegen", "Create")}</SubmitButton></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Carriers() {
  const t = useT();
  const q = useQuery({ queryKey: ["platform-carriers"], queryFn: () => api<Carrier[]>("/platform/carriers") });
  const toggle = useAction((c: Carrier) => api(`/platform/carriers/${c.id}/active`, { method: "POST", body: { is_active: !c.is_active } }), { success: t("Gespeichert", "Saved"), invalidate: [["platform-carriers"]] });
  return (
    <>
      <PageHeader title={t("Träger", "Providers")} description={t("Ein gesperrter Träger kann sich nicht mehr anmelden; laufende Sitzungen enden sofort.", "A suspended provider can no longer sign in; running sessions end immediately.")} actions={<Create />} />
      <QueryView query={q} empty={<EmptyState title={t("Noch keine Träger", "No providers yet")} />}>
        {(rows) => (
          <DataTable
            caption={t("Träger", "Providers")}
            rows={rows}
            rowKey={(c) => String(c.id)}
            columns={[
              { key: "name", header: "Name", primary: true, cell: (c) => <span className="font-semibold">{c.name}</span> },
              { key: "city", header: t("Ort", "City"), cell: (c) => c.city },
              { key: "fac", header: t("Kitas", "Kitas"), cell: (c) => c.facilities, align: "right" },
              { key: "children", header: t("Kinder", "Children"), cell: (c) => c.children, align: "right" },
              { key: "users", header: t("Benutzer", "Users"), cell: (c) => c.users, align: "right", hideOnMobile: true },
              { key: "since", header: t("Seit", "Since"), cell: (c) => fmtDate(c.created_at), hideOnMobile: true },
              { key: "status", header: "Status", cell: (c) => (c.is_active ? <ToneBadge tone="success">{t("Aktiv", "Active")}</ToneBadge> : <ToneBadge tone="danger">{t("Gesperrt", "Suspended")}</ToneBadge>) },
              {
                key: "act",
                header: <span className="sr-only">{t("Aktionen", "Actions")}</span>,
                cell: (c) => (
                  <ActionDialog
                    title={c.is_active ? t(`${c.name} sperren?`, `Suspend ${c.name}?`) : t(`${c.name} wieder freischalten?`, `Reactivate ${c.name}?`)}
                    confirmLabel={c.is_active ? t("Sperren", "Suspend") : t("Freischalten", "Reactivate")}
                    destructive={c.is_active}
                    onConfirm={() => toggle.mutateAsync(c)}
                    trigger={<Button size="sm" variant="ghost">{c.is_active ? t("Sperren", "Suspend") : t("Freischalten", "Reactivate")}</Button>}
                  />
                ),
              },
            ]}
          />
        )}
      </QueryView>
    </>
  );
}
