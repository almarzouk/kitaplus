"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, SubmitButton, errorMessage } from "@/components/app/form";
import { KeyValues, PageHeader, Panel, ToneBadge } from "@/components/app/page";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n";
import { ROLE, lbl } from "@/lib/labels";
import { fullName, useSession } from "@/lib/session";
import { LanguageSwitch } from "@/components/app/user-menu";

export function ProfilePage() {
  const t = useT();
  const { locale } = useLocale();
  const me = useSession();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, setPending] = useState(false);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("Mein Profil", "My profile")} />
      <div className="space-y-6">
        <Panel title={t("Konto", "Account")}>
          <KeyValues
            items={[
              ["Name", fullName(me)],
              [t("E-Mail", "Email"), me.email],
              [t("Rollen", "Roles"), [...new Set(me.roles.map((r) => lbl(ROLE, r.role, locale)))].join(", ")],
              [t("Einrichtungen", "Facilities"), me.facilities.map((f) => f.name).join(", ") || "–"],
            ]}
          />
          {me.is_demo && (
            <ToneBadge tone="warning" className="mt-4">
              {t("Demo-Konto: nur Lesezugriff", "Demo account: read-only")}
            </ToneBadge>
          )}
        </Panel>
        <Panel title={t("Sprache", "Language")} description={t("Wird in Ihrem Konto gespeichert.", "Saved in your account.")}>
          <LanguageSwitch className="border" />
        </Panel>
        <Panel title={t("Passwort ändern", "Change password")} description={t("Mindestens 12 Zeichen. Andere Sitzungen werden danach abgemeldet.", "At least 12 characters. Other sessions are signed out afterwards.")}>
          <form
            className="max-w-sm space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              if (f.get("new_password") !== f.get("repeat")) {
                setErrors({ repeat: [t("Die Passwörter stimmen nicht überein.", "Passwords do not match.")] });
                return;
              }
              setPending(true);
              setErrors({});
              try {
                await api("/auth/password", { method: "POST", body: { current_password: f.get("current_password"), new_password: f.get("new_password") } });
                toast.success(t("Passwort geändert", "Password changed"));
                form.reset();
              } catch (x) {
                if (x instanceof ApiError) setErrors(x.errors);
                toast.error(errorMessage(x));
              } finally {
                setPending(false);
              }
            }}
          >
            <Field label={t("Aktuelles Passwort", "Current password")} htmlFor="pw-cur" error={errors.current_password?.join(" ")} required>
              <Input id="pw-cur" name="current_password" type="password" autoComplete="current-password" required />
            </Field>
            <Field label={t("Neues Passwort", "New password")} htmlFor="pw-new" error={errors.new_password?.join(" ")} required>
              <Input id="pw-new" name="new_password" type="password" autoComplete="new-password" minLength={12} required />
            </Field>
            <Field label={t("Neues Passwort wiederholen", "Repeat new password")} htmlFor="pw-rep" error={errors.repeat?.join(" ")} required>
              <Input id="pw-rep" name="repeat" type="password" autoComplete="new-password" minLength={12} required />
            </Field>
            <SubmitButton pending={pending}>
              <KeyRound /> {t("Passwort ändern", "Change password")}
            </SubmitButton>
          </form>
        </Panel>
      </div>
    </div>
  );
}
