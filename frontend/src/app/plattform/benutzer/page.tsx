"use client";

import { useQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { DataTable, FilterSelect, Pagination, SearchBox, Toolbar, useListParams } from "@/components/app/data-table";
import { useAction } from "@/components/app/form";
import { PageHeader, ToneBadge } from "@/components/app/page";
import { EmptyState, QueryView } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { api, page } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ROLE, lbl } from "@/lib/labels";
import { useSession } from "@/lib/session";

interface PUser {
  id: number;
  email: string;
  name: string;
  carrier: string | null;
  roles: string[];
  is_active: boolean;
  is_demo: boolean;
  locked: boolean;
  last_login_at: string | null;
}

function Users() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const lp = useListParams();
  const query = { page: lp.page, q: lp.get("q"), role: lp.get("rolle") };
  const q = useQuery({ queryKey: ["platform-users", query], queryFn: () => page<PUser>("/platform/users", query), placeholderData: (p) => p });
  const toggle = useAction((u: PUser) => api(`/platform/users/${u.id}/active`, { method: "POST", body: { is_active: !(u.is_active && !u.locked) } }), { success: t("Gespeichert", "Saved"), invalidate: [["platform-users"]] });
  return (
    <>
      <PageHeader title={t("Benutzer", "Users")} description={t("Konten aller Träger. Entsperren hebt auch eine Sperre nach Fehlversuchen auf.", "Accounts of all providers. Unlocking also clears a lockout after failed attempts.")} />
      <Toolbar>
        <SearchBox value={lp.get("q")} onChange={(v) => lp.set({ q: v })} placeholder={t("Name oder E-Mail …", "Name or email …")} />
        <FilterSelect label={t("Rolle", "Role")} value={lp.get("rolle")} onChange={(v) => lp.set({ rolle: v })} options={Object.entries(ROLE).map(([k, v]) => ({ value: k, label: v[locale] }))} />
      </Toolbar>
      <QueryView query={q} isEmpty={(p) => p.data.length === 0} empty={<EmptyState title={t("Keine Benutzer gefunden", "No users found")} />}>
        {(p) => (
          <>
            <DataTable
              caption={t("Benutzer", "Users")}
              rows={p.data}
              rowKey={(u) => String(u.id)}
              columns={[
                { key: "name", header: "Name", primary: true, cell: (u) => <span>{u.name}<span className="block text-xs text-muted-foreground">{u.email}</span></span> },
                { key: "carrier", header: t("Träger", "Provider"), cell: (u) => u.carrier ?? "–", hideOnMobile: true },
                { key: "roles", header: t("Rollen", "Roles"), cell: (u) => u.roles.map((r) => lbl(ROLE, r, locale)).join(", ") },
                { key: "login", header: t("Letzte Anmeldung", "Last sign-in"), cell: (u) => (u.last_login_at ? fmtDateTime(u.last_login_at) : "–"), hideOnMobile: true },
                {
                  key: "status",
                  header: "Status",
                  cell: (u) => (
                    <span className="flex flex-wrap gap-1">
                      {!u.is_active ? <ToneBadge tone="neutral">{t("Deaktiviert", "Disabled")}</ToneBadge> : u.locked ? <ToneBadge tone="danger">{t("Gesperrt", "Locked")}</ToneBadge> : <ToneBadge tone="success">{t("Aktiv", "Active")}</ToneBadge>}
                      {u.is_demo && <ToneBadge tone="warning">Demo</ToneBadge>}
                    </span>
                  ),
                },
                {
                  key: "act",
                  header: <span className="sr-only">{t("Aktionen", "Actions")}</span>,
                  cell: (u) =>
                    u.id === me.id ? null : (
                      <Button size="sm" variant="ghost" onClick={() => toggle.mutate(u)} disabled={toggle.isPending}>
                        {u.is_active && !u.locked ? t("Deaktivieren", "Disable") : t("Aktivieren", "Enable")}
                      </Button>
                    ),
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

export default function PlatformUsers() {
  return (
    <Suspense>
      <Users />
    </Suspense>
  );
}
