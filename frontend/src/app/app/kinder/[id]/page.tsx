"use client";

import { AlertCircle, Download, Phone, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { GroupChip } from "@/components/app/kita";
import { ActionDialog, Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { EmptyState, ErrorState, LoadingState, QueryView } from "@/components/app/states";
import { UrlTabs, useTab } from "@/components/app/url-tabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, fileUrl } from "@/lib/api";
import { fmtAge, fmtDate, fmtTime, fmtWeekday, todayIso } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { AREA, ATTENDANCE_STATE, CONTRACT_STATUS, RELATION, VACCINATION, lbl } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { Age } from "@/lib/types";

interface Child {
  id: number;
  facility_id: number;
  first_name: string;
  last_name: string;
  birth_date: string;
  age: Age;
  gender: string;
  street: string;
  zip: string;
  city: string;
  status: string;
  photo_consent: boolean;
  archived_at: string | null;
  group: { id: number; name: string; color: string } | null;
  guardians: { id: number; first_name: string; last_name: string; email: string | null; phone: string | null; relation: string; has_custody: boolean; is_payer: boolean; has_account: boolean }[];
  pickup_persons: { id: number; name: string; relation: string; phone: string | null; valid_until: string | null }[];
  emergency_contacts: { id: number; name: string; relation: string; phone: string; priority: number }[];
  health?: { allergies: string | null; instructions: string | null; medical_details?: string | null; doctor_name?: string | null; doctor_phone?: string | null } | null;
  vaccination?: { status: string; proof_date: string | null } | null;
  contracts?: { id: number; contract_no: string; start_date: string; end_date: string | null; status: string; weekly_hours: number }[];
}

interface Observation {
  id: number;
  area: string;
  text: string;
  observed_on: string;
  author: string;
}
interface Portfolio {
  id: number;
  title: string;
  text: string;
  entry_date: string;
  shared_with_parents: boolean;
  author: string;
}
interface AttendanceDay {
  day: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  picked_up_by: string | null;
}

function Overview({ c }: { c: Child }) {
  const t = useT();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title={t("Stammdaten", "Master data")}>
        <KeyValues
          items={[
            [t("Geburtsdatum", "Date of birth"), `${fmtDate(c.birth_date)} (${fmtAge(c.age)})`],
            [t("Geschlecht", "Gender"), { w: t("weiblich", "female"), m: t("männlich", "male"), d: t("divers", "diverse") }[c.gender] ?? c.gender],
            [t("Anschrift", "Address"), `${c.street}, ${c.zip} ${c.city}`],
            [t("Gruppe", "Group"), <GroupChip key="g" group={c.group} />],
            [t("Fotoerlaubnis", "Photo consent"), c.photo_consent ? t("Ja", "Yes") : <ToneBadge key="p" tone="warning">{t("Nein, nicht fotografieren", "No, do not photograph")}</ToneBadge>],
            ["Status", c.status === "active" ? t("Aktiv", "Active") : `${t("Archiviert", "Archived")} ${fmtDate(c.archived_at)}`],
          ]}
        />
      </Panel>
      {c.contracts && (
        <Panel title={t("Betreuungsverträge", "Care contracts")}>
          {c.contracts.length === 0 ? (
            <EmptyState title={t("Kein Vertrag", "No contract")} />
          ) : (
            <ul className="divide-y text-sm">
              {c.contracts.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">{k.contract_no}</p>
                    <p className="text-muted-foreground">
                      {t("ab", "from")} {fmtDate(k.start_date)}
                      {k.end_date && ` ${t("bis", "to")} ${fmtDate(k.end_date)}`} · {k.weekly_hours} {t("Std./Woche", "h/week")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge map={CONTRACT_STATUS} value={k.status} />
                    <Button asChild size="sm" variant="outline">
                      <a href={fileUrl(`/contracts/${k.id}/pdf`)}>PDF</a>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {c.health !== undefined && (
        <Panel title={t("Gesundheit", "Health")} className="lg:col-span-2">
          <div className="space-y-4">
            {c.health?.allergies && (
              <p className="flex items-start gap-2 rounded-xl bg-destructive-soft p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <strong>{t("Allergien", "Allergies")}:</strong> {c.health.allergies}
                </span>
              </p>
            )}
            <KeyValues
              items={[
                [t("Hinweise für den Alltag", "Daily instructions"), c.health?.instructions ?? "–"],
                [
                  t("Masernschutz (§ 20 IfSG)", "Measles protection"),
                  c.vaccination ? (
                    <span key="v" className="inline-flex items-center gap-2">
                      <StatusBadge map={VACCINATION} value={c.vaccination.status} />
                      {c.vaccination.proof_date && fmtDate(c.vaccination.proof_date)}
                    </span>
                  ) : (
                    "–"
                  ),
                ],
                ...(c.health?.medical_details !== undefined
                  ? ([
                      [t("Medizinische Details (nur Leitung)", "Medical details (manager only)"), c.health?.medical_details ?? "–"],
                      [t("Kinderarzt", "Paediatrician"), c.health?.doctor_name ? `${c.health.doctor_name}, ${c.health.doctor_phone ?? ""}` : "–"],
                    ] as [string, string][])
                  : []),
              ]}
            />
          </div>
        </Panel>
      )}
    </div>
  );
}

function PickupDialog({ childId, onDone }: { childId: number; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const add = useAction((b: Record<string, string>) => api(`/children/${childId}/pickup-persons`, { method: "POST", body: b }), {
    success: t("Abholberechtigung gespeichert", "Pickup authorisation saved"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus /> {t("Hinzufügen", "Add")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Abholberechtigte Person", "Authorised pickup person")}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            if (!f.valid_until) delete f.valid_until;
            add.mutate(f);
          }}
        >
          <Field label="Name" htmlFor="pp-name" required>
            <Input id="pp-name" name="name" required />
          </Field>
          <Field label={t("Beziehung", "Relation")} htmlFor="pp-rel" required>
            <Input id="pp-rel" name="relation" required placeholder={t("z. B. Großmutter", "e.g. grandmother")} />
          </Field>
          <Field label={t("Telefon", "Phone")} htmlFor="pp-phone">
            <Input id="pp-phone" name="phone" type="tel" />
          </Field>
          <Field label={t("Gültig bis", "Valid until")} htmlFor="pp-until">
            <Input id="pp-until" name="valid_until" type="date" />
          </Field>
          <DialogFooter>
            <SubmitButton pending={add.isPending}>{t("Speichern", "Save")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Contacts({ c, refetch }: { c: Child; refetch: () => void }) {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const canWrite = can(me, "children.write");
  const today = todayIso();
  const remove = useAction((id: number) => api(`/pickup-persons/${id}`, { method: "DELETE" }), { success: t("Entfernt", "Removed"), onSuccess: refetch });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title={t("Sorgeberechtigte", "Parents and guardians")} className="lg:col-span-2">
        <ul className="grid gap-3 sm:grid-cols-2">
          {c.guardians.map((g) => (
            <li key={g.id} className="rounded-xl border p-4 text-sm">
              <p className="font-semibold">
                {g.first_name} {g.last_name}
              </p>
              <p className="text-muted-foreground">{lbl(RELATION, g.relation, locale)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {g.has_custody && <ToneBadge tone="success">{t("Sorgerecht", "Custody")}</ToneBadge>}
                {!g.has_custody && <ToneBadge tone="warning">{t("Kein Sorgerecht", "No custody")}</ToneBadge>}
                {g.is_payer && <ToneBadge tone="info">{t("Zahlungspflichtig", "Payer")}</ToneBadge>}
                {g.has_account && <ToneBadge tone="primary">{t("Eltern-App", "Parent app")}</ToneBadge>}
              </div>
              {g.phone && (
                <a href={`tel:${g.phone.replace(/\s/g, "")}`} className="mt-2 inline-flex items-center gap-1.5 font-medium text-primary">
                  <Phone className="size-4" aria-hidden /> {g.phone}
                </a>
              )}
              {g.email && <p className="text-muted-foreground">{g.email}</p>}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={t("Abholberechtigte", "Authorised pickup")} actions={canWrite && <PickupDialog childId={c.id} onDone={refetch} />}>
        {c.pickup_persons.length === 0 ? (
          <EmptyState title={t("Nur Sorgeberechtigte", "Guardians only")} />
        ) : (
          <ul className="divide-y text-sm">
            {c.pickup_persons.map((p) => {
              const expired = p.valid_until !== null && p.valid_until < today;
              return (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-semibold">{p.name}</p>
                    <p className="text-muted-foreground">
                      {p.relation}
                      {p.phone && ` · ${p.phone}`}
                    </p>
                    {p.valid_until && (
                      <p className={expired ? "text-destructive" : "text-muted-foreground"}>
                        {expired ? t("Abgelaufen am", "Expired on") : t("Gültig bis", "Valid until")} {fmtDate(p.valid_until)}
                      </p>
                    )}
                  </div>
                  {canWrite && (
                    <Button variant="ghost" size="icon" aria-label={t(`${p.name} entfernen`, `Remove ${p.name}`)} onClick={() => remove.mutate(p.id)}>
                      <Trash2 />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title={t("Notfallkontakte", "Emergency contacts")}>
        {c.emergency_contacts.length === 0 ? (
          <EmptyState title={t("Keine Notfallkontakte", "No emergency contacts")} />
        ) : (
          <ol className="divide-y text-sm">
            {c.emergency_contacts.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold">
                    {e.priority}. {e.name}
                  </p>
                  <p className="text-muted-foreground">{e.relation}</p>
                </div>
                <a href={`tel:${e.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 font-medium text-primary">
                  <Phone className="size-4" aria-hidden /> {e.phone}
                </a>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}

function AttendanceTab({ id }: { id: number }) {
  const t = useT();
  const q = useApi<AttendanceDay[]>(`/children/${id}/attendance`);
  return (
    <Panel title={t("Anwesenheit der letzten Wochen", "Attendance in recent weeks")} bodyClassName="p-0">
      <QueryView query={q} empty={<EmptyState className="m-5" title={t("Noch keine Einträge", "No entries yet")} />}>
        {(days) => (
          <ul className="divide-y text-sm">
            {days.map((d) => (
              <li key={d.day} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                <span className="w-32 font-medium">
                  {fmtWeekday(d.day)} {fmtDate(d.day)}
                </span>
                <StatusBadge map={ATTENDANCE_STATE} value={d.status} />
                <span className="text-muted-foreground tabular">
                  {d.check_in_at ? `${fmtTime(d.check_in_at)} – ${d.check_out_at ? fmtTime(d.check_out_at) : "…"}` : "–"}
                </span>
                <span className="min-w-36 text-right text-muted-foreground">{d.picked_up_by ?? ""}</span>
              </li>
            ))}
          </ul>
        )}
      </QueryView>
    </Panel>
  );
}

function Development({ id }: { id: number }) {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const obs = useApi<Observation[]>(`/children/${id}/observations`);
  const port = useApi<Portfolio[]>(`/children/${id}/portfolio`);
  const [area, setArea] = useState("sprache");
  const add = useAction((b: { text: string }) => api("/observations", { method: "POST", body: { child_id: id, area, text: b.text } }), {
    success: t("Beobachtung gespeichert", "Observation saved"),
    onSuccess: () => obs.refetch(),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title={t("Beobachtungen", "Observations")}>
        {can(me, "development.write") && (
          <form
            className="mb-5 space-y-3 rounded-xl bg-muted/60 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const text = String(new FormData(form).get("text") ?? "").trim();
              if (text) add.mutate({ text }, { onSuccess: () => form.reset() });
            }}
          >
            <Field label={t("Bereich", "Area")} htmlFor="obs-area">
              <select id="obs-area" className={selectClass} value={area} onChange={(e) => setArea(e.target.value)}>
                {Object.entries(AREA).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v[locale]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Beobachtung", "Observation")} htmlFor="obs-text">
              <Textarea id="obs-text" name="text" rows={3} required />
            </Field>
            <SubmitButton pending={add.isPending} size="sm">
              {t("Speichern", "Save")}
            </SubmitButton>
          </form>
        )}
        <QueryView query={obs} empty={<EmptyState title={t("Noch keine Beobachtungen", "No observations yet")} />}>
          {(list) => (
            <ol className="space-y-4">
              {list.map((o) => (
                <li key={o.id} className="border-l-4 border-primary/30 pl-3 text-sm">
                  <p className="text-xs font-semibold text-primary">
                    {lbl(AREA, o.area, locale)} · {fmtDate(o.observed_on)} · {o.author}
                  </p>
                  <p className="mt-0.5">{o.text}</p>
                </li>
              ))}
            </ol>
          )}
        </QueryView>
      </Panel>
      <Panel title={t("Portfolio", "Portfolio")}>
        <QueryView query={port} empty={<EmptyState title={t("Noch keine Einträge", "No entries yet")} />}>
          {(list) => (
            <ul className="space-y-3">
              {list.map((p) => (
                <li key={p.id} className="rounded-xl border p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{p.title}</p>
                    {p.shared_with_parents && <ToneBadge tone="success">{t("Für Eltern sichtbar", "Visible to parents")}</ToneBadge>}
                  </div>
                  <p className="mt-1 text-muted-foreground">{p.text}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {fmtDate(p.entry_date)} · {p.author}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </Panel>
    </div>
  );
}

function Privacy({ c }: { c: Child }) {
  const t = useT();
  const router = useRouter();
  const erase = useAction(() => api(`/children/${c.id}/erase`, { method: "POST" }), {
    success: t("Daten gelöscht bzw. pseudonymisiert", "Data erased or pseudonymised"),
    onSuccess: () => router.replace("/app/kinder"),
  });
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title={t("Datenauskunft (Art. 15 DSGVO)", "Data access request (Art. 15 GDPR)")}>
        <p className="text-sm text-muted-foreground">
          {t("Alle zu diesem Kind gespeicherten Daten als JSON-Datei, zur Weitergabe an die Sorgeberechtigten.", "All data stored about this child as a JSON file for the guardians.")}
        </p>
        <Button asChild className="mt-4" variant="outline">
          <a href={fileUrl(`/children/${c.id}/export`)}>
            <Download /> {t("Export herunterladen", "Download export")}
          </a>
        </Button>
      </Panel>
      <Panel title={t("Löschen (Art. 17 DSGVO)", "Erasure (Art. 17 GDPR)")}>
        <p className="text-sm text-muted-foreground">
          {t(
            "Personenbezogene Daten werden gelöscht. Buchhaltungsbelege bleiben wegen der Aufbewahrungspflicht nach § 147 AO erhalten und verweisen dann auf ein pseudonymisiertes Kind.",
            "Personal data is erased. Accounting records are kept for the statutory retention period and then refer to a pseudonymised child.",
          )}
        </p>
        <ActionDialog
          title={t(`Daten von ${c.first_name} ${c.last_name} löschen?`, `Erase data of ${c.first_name} ${c.last_name}?`)}
          description={t("Dieser Schritt kann nicht rückgängig gemacht werden.", "This cannot be undone.")}
          confirmLabel={t("Endgültig löschen", "Erase permanently")}
          destructive
          pending={erase.isPending}
          onConfirm={() => erase.mutateAsync()}
          trigger={
            <Button className="mt-4" variant="destructive">
              <ShieldAlert /> {t("Löschen", "Erase")}
            </Button>
          }
        />
      </Panel>
    </div>
  );
}

function ChildDetail() {
  const t = useT();
  const me = useSession();
  const { id } = useParams<{ id: string }>();
  const cid = Number(id);
  const q = useApi<Child>(`/children/${cid}`);
  const tabs = [
    { value: "ueberblick", label: t("Überblick", "Overview") },
    { value: "kontakte", label: t("Kontakte & Abholung", "Contacts & pickup") },
    ...(can(me, "attendance.read") ? [{ value: "anwesenheit", label: t("Anwesenheit", "Attendance") }] : []),
    ...(can(me, "development.read") ? [{ value: "entwicklung", label: t("Entwicklung", "Development") }] : []),
    ...(can(me, "dsgvo.manage") ? [{ value: "datenschutz", label: t("Datenschutz", "Privacy") }] : []),
  ];
  const tab = useTab(tabs.map((x) => x.value));
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;
  return (
    <>
      <PageHeader
        back={{ href: "/app/kinder", label: t("Kinder", "Children") }}
        title={`${c.first_name} ${c.last_name}`}
        meta={
          <>
            <GroupChip group={c.group} />
            <span className="text-sm text-muted-foreground">{fmtAge(c.age)}</span>
            {c.health?.allergies && <ToneBadge tone="danger">{t("Allergie", "Allergy")}</ToneBadge>}
          </>
        }
      />
      <UrlTabs tabs={tabs} current={tab} />
      {tab === "ueberblick" && <Overview c={c} />}
      {tab === "kontakte" && <Contacts c={c} refetch={() => q.refetch()} />}
      {tab === "anwesenheit" && <AttendanceTab id={cid} />}
      {tab === "entwicklung" && <Development id={cid} />}
      {tab === "datenschutz" && <Privacy c={c} />}
    </>
  );
}

export default function ChildPage() {
  return (
    <Suspense>
      <ChildDetail />
    </Suspense>
  );
}
