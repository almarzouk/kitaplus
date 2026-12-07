"use client";

import { FileSignature, Send } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ActionDialog, Field, SubmitButton, selectClass, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, StatusBadge, ToneBadge } from "@/components/app/page";
import { ErrorState, LoadingState } from "@/components/app/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, newIdempotencyKey } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { WAITLIST_STATUS } from "@/lib/labels";
import { useApi } from "@/lib/query";
import { can, useSession } from "@/lib/session";
import type { Group } from "@/lib/types";

interface Detail {
  id: number;
  facility_id: number;
  facility: string;
  reference: string;
  child_first_name: string;
  child_last_name: string;
  child_birth_date: string;
  desired_start: string;
  desired_hours: number;
  guardian_name: string;
  guardian_email: string;
  guardian_phone: string | null;
  city: string;
  flags: { sibling: boolean; working: boolean; single_parent: boolean; local: boolean };
  note: string | null;
  status: string;
  score: number;
  breakdown: Record<string, number>;
  offer_expires_at: string | null;
  child_id: number | null;
  created_at: string;
  offers: { id: number; start_date: string; weekly_hours: number; expires_at: string; status: string; group_name?: string | null }[];
}

const CRITERIA: Record<string, [string, string]> = {
  sibling: ["Geschwisterkind", "Sibling"],
  working: ["Berufstätigkeit", "Working parents"],
  single_parent: ["Alleinerziehend", "Single parent"],
  local: ["Wohnort", "Local residence"],
  age: ["Alter passend", "Matching age"],
  waiting_time: ["Wartezeit", "Waiting time"],
};

function OfferDialog({ reg, onDone }: { reg: Detail; onDone: () => void }) {
  const t = useT();
  const groups = useApi<Group[]>("/groups");
  const [open, setOpen] = useState(false);
  const offer = useAction((b: Record<string, unknown>) => api("/place-offers", { method: "POST", body: b }), {
    success: t("Angebot verschickt", "Offer sent"),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Send /> {t("Platz anbieten", "Offer place")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("Platzangebot", "Place offer")}</DialogTitle>
          <DialogDescription>{t("Die Familie wird benachrichtigt und kann über ihren Zugangscode annehmen oder ablehnen.", "The family is notified and can accept or decline with their access code.")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
            const body: Record<string, unknown> = { pre_registration_id: reg.id, start_date: f.start_date, weekly_hours: f.weekly_hours };
            if (f.group_id) body.group_id = Number(f.group_id);
            offer.mutate(body);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("Beginn", "Start")} htmlFor="of-start" required>
              <Input id="of-start" name="start_date" type="date" defaultValue={reg.desired_start} required />
            </Field>
            <Field label={t("Wochenstunden", "Weekly hours")} htmlFor="of-hours">
              <select id="of-hours" name="weekly_hours" className={selectClass} defaultValue={String(reg.desired_hours)}>
                {[25, 35, 45].map((h) => (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Gruppe", "Group")} htmlFor="of-group">
            <select id="of-group" name="group_id" className={selectClass}>
              <option value="">{t("Später festlegen", "Decide later")}</option>
              {(groups.data ?? [])
                .filter((g) => g.facility_id === reg.facility_id)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.children_count}/{g.capacity})
                  </option>
                ))}
            </select>
          </Field>
          <DialogFooter>
            <SubmitButton pending={offer.isPending}>{t("Angebot verschicken", "Send offer")}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PreRegPage() {
  const t = useT();
  const me = useSession();
  const { id } = useParams<{ id: string }>();
  const q = useApi<Detail>(`/pre-registrations/${id}`);
  const refetch = () => void q.refetch();
  const withdraw = useAction((offerId: number) => api(`/place-offers/${offerId}/withdraw`, { method: "POST" }), { success: t("Angebot zurückgezogen", "Offer withdrawn"), onSuccess: refetch });
  const convert = useAction(() => api<{ child_id: number; contract_id: number }>(`/pre-registrations/${id}/convert`, { method: "POST", idempotencyKey: newIdempotencyKey() }), {
    success: t("Kind und Betreuungsvertrag angelegt", "Child and care contract created"),
    onSuccess: refetch,
  });
  const setStatus = useAction((status: string) => api(`/pre-registrations/${id}`, { method: "PATCH", body: { status } }), { onSuccess: refetch });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  const write = can(me, "waitlist.write");
  const openOffer = r.offers.find((o) => o.status === "open");
  return (
    <>
      <PageHeader
        back={{ href: "/app/warteliste", label: t("Warteliste", "Waiting list") }}
        title={`${r.child_first_name} ${r.child_last_name}`}
        meta={
          <>
            <StatusBadge map={WAITLIST_STATUS} value={r.status} />
            <span className="font-mono text-xs text-muted-foreground">{r.reference}</span>
          </>
        }
        actions={
          write && (
            <>
              {r.status === "waiting" && <OfferDialog reg={r} onDone={refetch} />}
              {r.status === "accepted" && (
                <ActionDialog
                  title={t("Kind und Vertrag anlegen?", "Create child and contract?")}
                  description={t("Aus der Voranmeldung werden Kind, Sorgeberechtigte/r und ein Betreuungsvertrag erzeugt.", "The pre-registration becomes a child record, guardian and care contract.")}
                  confirmLabel={t("Anlegen", "Create")}
                  pending={convert.isPending}
                  onConfirm={() => convert.mutateAsync()}
                  trigger={
                    <Button>
                      <FileSignature /> {t("Vertrag erstellen", "Create contract")}
                    </Button>
                  }
                />
              )}
              {r.child_id && (
                <Button asChild variant="outline">
                  <Link href={`/app/kinder/${r.child_id}`}>{t("Zum Kind", "Open child")}</Link>
                </Button>
              )}
              {r.status === "waiting" && (
                <Button variant="ghost" onClick={() => setStatus.mutate("withdrawn")}>
                  {t("Als zurückgezogen markieren", "Mark as withdrawn")}
                </Button>
              )}
            </>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          <Panel title={t("Angaben", "Details")}>
            <KeyValues
              items={[
                [t("Geburtsdatum", "Date of birth"), fmtDate(r.child_birth_date)],
                [t("Wunsch-Kita", "Preferred Kita"), r.facility],
                [t("Wunschbeginn", "Desired start"), `${fmtDate(r.desired_start)} · ${r.desired_hours} ${t("Std./Woche", "h/week")}`],
                [t("Eingegangen", "Received"), fmtDateTime(r.created_at)],
                [t("Sorgeberechtigte/r", "Guardian"), r.guardian_name],
                [t("Kontakt", "Contact"), `${r.guardian_email}${r.guardian_phone ? ` · ${r.guardian_phone}` : ""}`],
                [t("Wohnort", "City"), r.city],
                [t("Anmerkung", "Note"), r.note ?? "–"],
              ]}
            />
          </Panel>
          <Panel title={t("Platzangebote", "Place offers")}>
            {r.offers.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Noch kein Angebot.", "No offer yet.")}</p>
            ) : (
              <ul className="divide-y text-sm">
                {r.offers.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span>
                      {fmtDate(o.start_date)} · {o.weekly_hours} h · {t("Frist", "Deadline")} {fmtDateTime(o.expires_at)}
                    </span>
                    <span className="flex items-center gap-2">
                      <ToneBadge tone={o.status === "accepted" ? "success" : o.status === "open" ? "info" : "neutral"}>{o.status}</ToneBadge>
                      {write && o === openOffer && (
                        <Button size="sm" variant="ghost" onClick={() => withdraw.mutate(o.id)}>
                          {t("Zurückziehen", "Withdraw")}
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title={t("Punkte", "Points")} description={t("Nach den Kriterien der Einrichtung", "By the facility's criteria")}>
          <p className="text-4xl font-extrabold text-primary tabular">{r.score}</p>
          <ul className="mt-4 space-y-1.5 text-sm">
            {Object.entries(r.breakdown).map(([k, v]) => (
              <li key={k} className="flex justify-between">
                <span>{t(...(CRITERIA[k] ?? [k, k]))}</span>
                <span className="font-semibold tabular">+{v}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
