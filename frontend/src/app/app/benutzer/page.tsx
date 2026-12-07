"use client";

import { UserPlus } from "lucide-react";
import { Suspense, useState } from "react";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams } from "@/components/app/data-table";
import { ActionDialog, Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ROLE, lbl } from "@/lib/labels";
import { useApi, usePaged } from "@/lib/query";
import { useSession } from "@/lib/session";

interface UserRow {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  is_demo: boolean;
  last_login_at: string | null;
  roles: { role: string; facility_id: number | null; facility: string | null }[];
}

function Create() {
  const t = useT();
  const me = useSession();
  const roles = useApi<{ slug: string; name_de: string; name_en: string }[]>("/roles");
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("erzieher");
  const create = useAction((b: Record<string, unknown>) => api("/users", { method: "POST", body: b }), {
    success: t("Benutzer/in angelegt", "User created"),
    invalidate: [["/users"]],
    onSuccess: () => setOpen(false),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> {t("Neue/r Benutzer/in", "New user")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Zugang anlegen", "Create access")}</DialogTitle>
          <DialogDescription>{t("Das Startpasswort bitte persönlich übergeben. Es muss mindestens 12 Zeichen haben.", "Hand over the initial password in person. It needs at least 12 characters.")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            create.mutate({ ...f, facility_id: f.facility_id ? Number(f.facility_id) : null });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Vorname", "First name")} htmlFor="us-first" required>
              <Input id="us-first" name="first_name" required />
            </Field>
            <Field label={t("Nachname", "Last name")} htmlFor="us-last" required>
              <Input id="us-last" name="last_name" required />
            </Field>
          </div>
          <Field label={t("E-Mail", "Email")} htmlFor="us-email" required>
            <Input id="us-email" name="email" type="email" required autoComplete="off" />
          </Field>
          <Field label={t("Startpasswort", "Initial password")} htmlFor="us-pw" required>
            <Input id="us-pw" name="password" type="password" minLength={12} required autoComplete="new-password" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Rolle", "Role")} htmlFor="us-role">
              <select id="us-role" name="role" className={selectClass} value={role} onChange={(e) => setRole(e.target.value)}>
                {(roles.data ?? []).filter((r) => r.slug !== "eltern").map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {locale === "en" ? r.name_en : r.name_de}
                  </option>
                ))}
              </select>
            </Field>
            {role !== "traeger" && (
              <Field label={t("Einrichtung", "Facility")} htmlFor="us-fac">
                <select id="us-fac" name="facility_id" className={selectClass}>
                  {me.facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <DialogFooter>
            <SubmitButton pending={create.isPending}>{t("Anlegen", "Create")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Users() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const lp = useListParams();
  const q = usePaged<UserRow>("/users", { page: lp.page, q: lp.get("q"), role: lp.get("rolle") });
  const deactivate = useAction((id: number) => api(`/users/${id}/deactivate`, { method: "POST" }), { success: t("Zugang gesperrt", "Access disabled"), invalidate: [["/users"]] });
  return (
    <>
      <PageHeader title={t("Benutzer", "Users")} description={t("Zugänge für Leitungen, Fachkräfte, Verwaltung und Eltern Ihres Trägers.", "Access for managers, staff, administration and parents of your provider.")} actions={<Create />} />
      <Toolbar>
        <SearchBox value={lp.get("q")} onChange={(v) => lp.set({ q: v })} placeholder={t("Name oder E-Mail …", "Name or email …")} />
        <FilterSelect
          label={t("Rolle", "Role")}
          value={lp.get("rolle")}
          onChange={(v) => lp.set({ rolle: v })}
          options={Object.entries(ROLE)
            .filter(([k]) => k !== "plattform")
            .map(([k, v]) => ({ value: k, label: v[locale] }))}
        />
      </Toolbar>
      <QueryView query={q} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Benutzer gefunden", "No users found")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Benutzer", "Users")}
              rows={p.data}
              rowKey={(u) => String(u.id)}
              columns={[
                {
                  key: "name",
                  header: "Name",
                  primary: true,
                  cell: (u) => (
                    <span>
                      {u.last_name}, {u.first_name}
                      <span className="block text-xs text-muted-foreground">{u.email}</span>
                    </span>
                  ),
                },
                { key: "roles", header: t("Rollen", "Roles"), cell: (u) => u.roles.map((r) => `${lbl(ROLE, r.role, locale)}${r.facility ? ` (${r.facility})` : ""}`).join(", ") },
                { key: "login", header: t("Letzte Anmeldung", "Last sign-in"), cell: (u) => (u.last_login_at ? fmtDateTime(u.last_login_at) : "–"), hideOnMobile: true },
                {
                  key: "status",
                  header: "Status",
                  cell: (u) => (
                    <span className="flex flex-wrap gap-1">
                      {u.is_active ? <ToneBadge tone="success">{t("Aktiv", "Active")}</ToneBadge> : <ToneBadge tone="neutral">{t("Gesperrt", "Disabled")}</ToneBadge>}
                      {u.is_demo && <ToneBadge tone="warning">Demo</ToneBadge>}
                    </span>
                  ),
                },
                {
                  key: "act",
                  header: <span className="sr-only">{t("Aktionen", "Actions")}</span>,
                  cell: (u) =>
                    u.is_active && u.id !== me.id ? (
                      <ActionDialog
                        title={t(`Zugang von ${u.first_name} ${u.last_name} sperren?`, `Disable access of ${u.first_name} ${u.last_name}?`)}
                        description={t("Alle Sitzungen werden sofort beendet.", "All sessions end immediately.")}
                        confirmLabel={t("Sperren", "Disable")}
                        destructive
                        onConfirm={() => deactivate.mutateAsync(u.id)}
                        trigger={
                          <Button size="sm" variant="ghost">
                            {t("Sperren", "Disable")}
                          </Button>
                        }
                      />
                    ) : null,
                },
              ]}
            />
            <Pagination page={p.meta.page} totalPages={p.meta.pages} total={p.meta.total} onPage={(n) => lp.set({ page: n }, false)} />
          </>
        )}
      </QueryView>
    </>
  );
}

export default function UsersPage() {
  return (
    <Suspense>
      <Users />
    </Suspense>
  );
}
