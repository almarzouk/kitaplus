"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Field, SubmitButton, errorMessage } from "@/components/app/form";
import { StatusBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { WAITLIST_STATUS } from "@/lib/labels";

interface Status {
  reference: string;
  facility: string | null;
  child_first_name: string;
  status: string;
  desired_start: string;
  offer: { start_date: string; weekly_hours: number; expires_at: string; status: string } | null;
}

function StatusForm() {
  const t = useT();
  const params = useSearchParams();
  const [reference, setReference] = useState(params.get("ref") ?? "");
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  async function run(path: string) {
    setPending(true);
    try {
      if (path !== "/public/pre-registrations/status") await api(path, { method: "POST", body: { reference, token } });
      setStatus(await api<Status>("/public/pre-registrations/status", { method: "POST", body: { reference, token } }));
      if (path !== "/public/pre-registrations/status") toast.success(t("Ihre Antwort wurde gespeichert.", "Your answer has been saved."));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 pt-4 pb-14">
      <div className="page-head">
        <h1 className="text-[34px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[46px]">{t("Stand der Voranmeldung", "Pre-registration status")}</h1>
      </div>
      <form
        className="space-y-4 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7"
        onSubmit={(e) => {
          e.preventDefault();
          void run("/public/pre-registrations/status");
        }}
      >
        <Field label={t("Vorgangsnummer", "Reference")} htmlFor="reference" required>
          <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} required autoComplete="off" />
        </Field>
        <Field label={t("Zugangscode", "Access code")} htmlFor="token" required>
          <Input id="token" value={token} onChange={(e) => setToken(e.target.value)} required autoComplete="off" className="font-mono" />
        </Field>
        <SubmitButton pending={pending}>{t("Stand abfragen", "Check status")}</SubmitButton>
      </form>

      {status && (
        <section className="mt-5 rounded-[22px] bg-card p-5 shadow-[var(--shadow-card)] sm:p-7" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">
              {status.child_first_name} · {status.facility}
            </h2>
            <StatusBadge map={WAITLIST_STATUS} value={status.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Wunschbeginn", "Desired start")}: {fmtDate(status.desired_start)}
          </p>
          {status.offer && (
            <div className="mt-4 rounded-xl bg-primary-soft p-4">
              <p className="font-semibold">{t("Platzangebot", "Place offer")}</p>
              <p className="mt-1 text-sm">
                {t("Beginn", "Start")} {fmtDate(status.offer.start_date)} · {status.offer.weekly_hours} h/{t("Woche", "week")} · {t("Antwort bis", "Reply by")}{" "}
                {fmtDateTime(status.offer.expires_at)}
              </p>
              {status.offer.status === "open" && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={pending} onClick={() => run("/public/place-offers/accept")}>
                    {t("Platz annehmen", "Accept place")}
                  </Button>
                  <Button disabled={pending} variant="outline" onClick={() => run("/public/place-offers/decline")}>
                    {t("Ablehnen", "Decline")}
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function StatusPage() {
  return (
    <Suspense>
      <StatusForm />
    </Suspense>
  );
}
