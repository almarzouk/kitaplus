"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, SubmitButton, errorMessage, selectClass } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api";
import { useT } from "@/lib/i18n";

interface PublicFacility {
  id: number;
  name: string;
  street: string;
  zip: string;
  city: string;
}

const FLAGS = [
  ["sibling_in_facility", "Ein Geschwisterkind besucht bereits die Kita", "A sibling already attends the Kita"],
  ["both_parents_working", "Beide Elternteile sind berufstätig", "Both parents work"],
  ["single_parent", "Alleinerziehend", "Single parent"],
  ["lives_in_municipality", "Wohnsitz in der Gemeinde", "Lives in the municipality"],
] as const;

export default function Voranmeldung() {
  const t = useT();
  const facilities = useQuery({ queryKey: ["public-facilities"], queryFn: () => api<PublicFacility[]>("/public/facilities") });
  const [flags, setFlags] = useState<Record<string, boolean>>({ lives_in_municipality: true });
  const [privacy, setPrivacy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ reference: string; token: string } | null>(null);

  const err = (k: string) => errors[k]?.join(" ");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { ...flags, privacy_accepted: privacy };
    for (const [k, v] of f.entries()) if (typeof v === "string" && v !== "") body[k] = v;
    body.facility_id = Number(body.facility_id);
    body.website = String(f.get("website") ?? "");
    setPending(true);
    setErrors({});
    try {
      setDone(await api<{ reference: string; token: string }>("/public/pre-registrations", { method: "POST", body }));
      window.scrollTo({ top: 0 });
    } catch (x) {
      if (x instanceof ApiError && Object.keys(x.errors).length) setErrors(x.errors);
      toast.error(errorMessage(x));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-4 pb-14">
        <div className="rounded-[22px] bg-card p-8 text-center shadow-[var(--shadow-card)]" role="status">
          <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden />
          <h1 className="mt-4 text-2xl font-extrabold">{t("Voranmeldung eingegangen", "Pre-registration received")}</h1>
          <p className="mt-2 text-muted-foreground">
            {t(
              "Bitte notieren Sie Vorgangsnummer und Zugangscode. Damit können Sie den Stand abfragen und ein Platzangebot annehmen. Der Code wird nur dieses eine Mal angezeigt.",
              "Please note the reference and access code. You need them to check the status and accept an offer. The code is shown only once.",
            )}
          </p>
          <dl className="mt-6 grid gap-3 text-left">
            {[
              [t("Vorgangsnummer", "Reference"), done.reference],
              [t("Zugangscode", "Access code"), done.token],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="font-mono text-sm font-semibold break-all">{v}</dd>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t(`${k} kopieren`, `Copy ${k}`)}
                  onClick={() => navigator.clipboard?.writeText(v!).then(() => toast.success(t("Kopiert", "Copied")))}
                >
                  <Copy />
                </Button>
              </div>
            ))}
          </dl>
          <Button asChild className="mt-6">
            <Link href={`/voranmeldung/status?ref=${encodeURIComponent(done.reference)}`}>{t("Zum Status", "Check status")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-4 pb-14">
      <div className="page-head">
      <h1 className="text-[34px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[46px]">{t("Kita-Platz voranmelden", "Pre-register for a Kita place")}</h1>
      <p className="mt-2 text-lg font-medium text-sky-ink">
        {t("Die Vergabe erfolgt nach transparenten Kriterien. Sie erhalten eine Vorgangsnummer für Rückfragen.", "Places are allocated by transparent criteria. You receive a reference for follow-up.")}{" "}
        <Link className="font-bold text-ink underline underline-offset-4" href="/voranmeldung/status">
          {t("Stand abfragen", "Check status")}
        </Link>
      </p>
      <p className="mt-4 inline-block rounded-xl bg-sun px-4 py-2 text-[15px] font-bold">
        {t("Demo: Bitte keine echten Daten eingeben.", "Demo: please do not enter real data.")}
      </p>
      </div>

      <form onSubmit={submit} className="space-y-5" noValidate>
        {/* Honeypot für Bots: für Menschen unsichtbar */}
        <div className="absolute -left-[9999px]" aria-hidden>
          <label htmlFor="website">Website</label>
          <input id="website" name="website" tabIndex={-1} autoComplete="off" />
        </div>

        <fieldset className="space-y-4 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7 [&>legend+*]:clear-both">
          <legend className="float-left mb-4 w-full text-xl font-extrabold tracking-tight">{t("Einrichtung und Betreuung", "Facility and care")}</legend>
          <Field label={t("Wunsch-Kita", "Preferred Kita")} htmlFor="facility_id" error={err("facility_id")} required>
            <select id="facility_id" name="facility_id" className={selectClass} required defaultValue="">
              <option value="" disabled>
                {facilities.isPending ? t("Wird geladen …", "Loading …") : t("Bitte wählen", "Please choose")}
              </option>
              {facilities.data?.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}, {f.zip} {f.city}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Gewünschter Beginn", "Desired start")} htmlFor="desired_start" error={err("desired_start")} required>
              <Input id="desired_start" name="desired_start" type="date" required />
            </Field>
            <Field label={t("Wochenstunden", "Weekly hours")} htmlFor="desired_hours" error={err("desired_hours")} required>
              <select id="desired_hours" name="desired_hours" className={selectClass} defaultValue="35">
                <option value="25">25 h</option>
                <option value="35">35 h</option>
                <option value="45">45 h</option>
              </select>
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7 [&>legend+*]:clear-both">
          <legend className="float-left mb-4 w-full text-xl font-extrabold tracking-tight">{t("Kind", "Child")}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("Vorname", "First name")} htmlFor="child_first_name" error={err("child_first_name")} required>
              <Input id="child_first_name" name="child_first_name" required autoComplete="off" />
            </Field>
            <Field label={t("Nachname", "Last name")} htmlFor="child_last_name" error={err("child_last_name")} required>
              <Input id="child_last_name" name="child_last_name" required autoComplete="off" />
            </Field>
            <Field label={t("Geburtsdatum", "Date of birth")} htmlFor="child_birth_date" error={err("child_birth_date")} required>
              <Input id="child_birth_date" name="child_birth_date" type="date" required />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7 [&>legend+*]:clear-both">
          <legend className="float-left mb-4 w-full text-xl font-extrabold tracking-tight">{t("Sorgeberechtigte Person", "Parent or guardian")}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Vorname", "First name")} htmlFor="guardian_first_name" error={err("guardian_first_name")} required>
              <Input id="guardian_first_name" name="guardian_first_name" required autoComplete="given-name" />
            </Field>
            <Field label={t("Nachname", "Last name")} htmlFor="guardian_last_name" error={err("guardian_last_name")} required>
              <Input id="guardian_last_name" name="guardian_last_name" required autoComplete="family-name" />
            </Field>
            <Field label={t("E-Mail", "Email")} htmlFor="guardian_email" error={err("guardian_email")} required>
              <Input id="guardian_email" name="guardian_email" type="email" required autoComplete="email" />
            </Field>
            <Field label={t("Telefon", "Phone")} htmlFor="guardian_phone" error={err("guardian_phone")}>
              <Input id="guardian_phone" name="guardian_phone" type="tel" autoComplete="tel" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr_2fr]">
            <Field label={t("Straße und Hausnummer", "Street and number")} htmlFor="street" error={err("street")} required>
              <Input id="street" name="street" required autoComplete="street-address" />
            </Field>
            <Field label={t("PLZ", "Postcode")} htmlFor="zip" error={err("zip")} required>
              <Input id="zip" name="zip" required inputMode="numeric" autoComplete="postal-code" />
            </Field>
            <Field label={t("Ort", "City")} htmlFor="city" error={err("city")} required>
              <Input id="city" name="city" required autoComplete="address-level2" />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7 [&>legend+*]:clear-both">
          <legend className="float-left mb-4 w-full text-xl font-extrabold tracking-tight">{t("Vergabekriterien", "Allocation criteria")}</legend>
          {FLAGS.map(([key, de, en]) => (
            <label key={key} className="flex items-center gap-3 text-sm">
              <Checkbox checked={!!flags[key]} onCheckedChange={(v) => setFlags((s) => ({ ...s, [key]: v === true }))} />
              {t(de, en)}
            </label>
          ))}
          <Field label={t("Anmerkungen", "Notes")} htmlFor="note" error={err("note")} className="pt-2">
            <Textarea id="note" name="note" rows={3} maxLength={1000} />
          </Field>
        </fieldset>

        <div className="space-y-2">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox className="mt-0.5" checked={privacy} onCheckedChange={(v) => setPrivacy(v === true)} aria-describedby="privacy-error" />
            <span>
              {t("Ich habe die ", "I have read the ")}
              <Link href="/datenschutz" className="font-semibold text-primary underline underline-offset-4" target="_blank">
                {t("Datenschutzerklärung", "privacy policy")}
              </Link>
              {t(" gelesen und stimme der Verarbeitung meiner Angaben zur Platzvergabe zu.", " and agree to my data being processed for place allocation.")}
            </span>
          </label>
          {err("privacy_accepted") && (
            <p id="privacy-error" className="text-sm text-destructive" role="alert">
              {err("privacy_accepted")}
            </p>
          )}
        </div>

        <SubmitButton pending={pending} size="lg">
          {t("Voranmeldung absenden", "Submit pre-registration")}
        </SubmitButton>
      </form>
    </div>
  );
}
