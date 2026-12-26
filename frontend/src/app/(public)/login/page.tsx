"use client";

import { KeyRound, Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field } from "@/components/app/form";
import { DemoBlocks, useSignIn } from "@/components/landing/demo-blocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SkyStage } from "@/components/world/sky";
import { DEMO_PASSWORD } from "@/lib/demo";
import { useT } from "@/lib/i18n";

export default function LoginPage() {
  const t = useT();
  const { signIn, error, pending } = useSignIn();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <div className="mx-auto w-full max-w-[1240px] flex-1 px-4 sm:px-6">
      <SkyStage className="login-stage">
        <div className="grid gap-x-14 gap-y-12 pt-6 lg:grid-cols-[400px_1fr] lg:grid-rows-[auto_auto] lg:gap-y-7 lg:pt-12">
          <section className="lg:row-span-2 lg:grid lg:grid-rows-subgrid">
            <div>
              <h1 className="text-[40px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[42px]">{t("Anmelden", "Sign in")}</h1>
              <p className="mt-2 text-lg font-medium text-sky-ink">{t("Für Träger, Kita-Teams und Eltern.", "For providers, Kita teams and parents.")}</p>
            </div>
            <form
              className="sheet mt-6 space-y-5 p-6 sm:p-8 lg:mt-0 lg:self-start"
              onSubmit={(e) => {
                e.preventDefault();
                void signIn(email, password);
              }}
            >
              <Field label={t("E-Mail-Adresse", "Email address")} htmlFor="email">
                <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label={t("Passwort", "Password")} htmlFor="password">
                <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              {error && (
                <p role="alert" className="rounded-xl bg-destructive-soft px-3 py-2 text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" size="lg" disabled={pending !== null}>
                {pending !== null && pending === email ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
                {t("Anmelden", "Sign in")}
              </Button>
              <p className="text-[15px] text-muted-foreground">
                {t("Ihren Zugang richtet die Kita ein. Noch keinen Platz?", "Your Kita sets up your account. No place yet?")}{" "}
                <Link href="/voranmeldung" className="font-bold whitespace-nowrap text-primary underline underline-offset-4">
                  {t("Kita-Platz anfragen", "Request a place")}
                </Link>
              </p>
            </form>
          </section>
          <section aria-labelledby="demo-title" className="lg:row-span-2 lg:grid lg:grid-rows-subgrid">
            <div>
              <h2 id="demo-title" className="text-3xl leading-tight font-extrabold tracking-[-0.03em] sm:text-[42px]">
                {t("Oder gleich hineingehen", "Or walk straight in")}
              </h2>
              <p className="mt-2 mb-7 max-w-lg text-lg font-medium text-balance text-sky-ink lg:mb-0">{t("Jeder Baustein ist ein Demo-Konto. Alle Daten sind erfunden, verändern lässt sich nichts.", "Every block is a demo account. All data is made up and nothing can be changed.")}</p>
            </div>
            <div>
              <DemoBlocks onPick={signIn} pending={pending} className="blocks-stacked" />
              <p className="mt-4 text-sm font-medium text-sky-ink">
                {t("Demo-Passwort für alle Konten:", "Demo password for all accounts:")} <code className="rounded-md bg-[#c4d4ff] px-1.5 py-0.5 font-mono text-ink">{DEMO_PASSWORD}</code>
              </p>
            </div>
          </section>
        </div>
      </SkyStage>
    </div>
  );
}
