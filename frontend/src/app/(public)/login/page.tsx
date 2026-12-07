"use client";

import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, request } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/demo";
import { homeFor, type Me } from "@/lib/session";

function LoginForm() {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function login(e: string, p: string) {
    setPending(true);
    setError(null);
    try {
      const res = await request<{ data: Me }>("/auth/login", { method: "POST", body: { email: e, password: p } });
      qc.clear();
      const next = sp.get("weiter");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(res.data));
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? t("Zu viele Versuche. Bitte warten Sie einige Minuten.", "Too many attempts. Please wait a few minutes.")
          : err instanceof ApiError && err.status === 423
            ? t("Konto vorübergehend gesperrt. Bitte später erneut versuchen.", "Account temporarily locked. Please try again later.")
            : t("E-Mail-Adresse oder Passwort ist falsch.", "Email address or password is incorrect."),
      );
      setPending(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_1.1fr] lg:py-16">
      <section className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
        <h1 className="text-2xl font-extrabold tracking-tight">{t("Anmelden", "Sign in")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("Für Träger, Kita-Teams und Eltern.", "For providers, Kita teams and parents.")}</p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            login(email, password);
          }}
        >
          <Field label={t("E-Mail-Adresse", "Email address")} htmlFor="email">
            <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label={t("Passwort", "Password")} htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
            {t("Anmelden", "Sign in")}
          </Button>
        </form>
      </section>
      <section aria-labelledby="demo-title" className="rounded-3xl border border-primary/15 bg-primary-soft/60 p-6 sm:p-8">
        <h2 id="demo-title" className="text-lg font-bold">
          {t("Demo ausprobieren", "Try the demo")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t(
            "Ein Klick meldet Sie mit einem schreibgeschützten Demo-Konto an. Alle Daten sind erfunden.",
            "One click signs you in with a read-only demo account. All data is fictitious.",
          )}
        </p>
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <button
                type="button"
                disabled={pending}
                onClick={() => login(a.email, DEMO_PASSWORD)}
                className="flex w-full items-start gap-3 rounded-2xl border bg-card p-3 text-left transition hover:border-primary/40 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${a.color}`}>
                  <a.icon className="size-4" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-bold">{t(a.de, a.en)}</span>
                  <span className="block text-xs text-muted-foreground">{t(a.hintDe, a.hintEn)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">
          {t("Demo-Passwort für alle Konten:", "Demo password for all accounts:")} <code className="rounded bg-card px-1.5 py-0.5 font-mono">{DEMO_PASSWORD}</code>
        </p>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
