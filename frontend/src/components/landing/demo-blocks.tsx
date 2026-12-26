"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ApiError, request } from "@/lib/api";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/demo";
import { useT } from "@/lib/i18n";
import { homeFor, type Me } from "@/lib/session";
import { cn } from "@/lib/utils";

/** Anmeldung für Formular und Demo-Bauklötze; `pending` nennt das Konto, das gerade öffnet. */
export function useSignIn() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  async function signIn(email: string, password: string) {
    setPending(email);
    setError(null);
    try {
      const res = await request<{ data: Me }>("/auth/login", { method: "POST", body: { email, password } });
      qc.clear();
      const next = new URLSearchParams(window.location.search).get("weiter");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(res.data));
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? t("Zu viele Versuche. Bitte warten Sie einige Minuten.", "Too many attempts. Please wait a few minutes.")
          : err instanceof ApiError && err.status === 423
            ? t("Konto vorübergehend gesperrt. Bitte später erneut versuchen.", "Account temporarily locked. Please try again later.")
            : err instanceof ApiError && err.status === 401
              ? t("E-Mail-Adresse oder Passwort ist falsch.", "Email address or password is incorrect.")
              : t("Die Anmeldung hat nicht geklappt. Bitte noch einmal versuchen.", "Signing in did not work. Please try again."),
      );
      setPending(null);
    }
  }
  return { signIn, error, pending };
}

/** Umrisse in einem Feld von 200 × 160; der Text steht unten in der vollen Fläche. */
const SHAPE: Record<(typeof DEMO_ACCOUNTS)[number]["shape"], string> = {
  gate: "M0 160V0H34V20H66V0H134V20H166V0H200V160Z",
  arch: "M0 160V100A100 100 0 0 1 200 100V160Z",
  twin: "M0 160V50A50 50 0 0 1 100 50A50 50 0 0 1 200 50V160Z",
  gable: "M0 160V70L100 0L200 70V160Z",
  quarter: "M0 160V0H40A160 160 0 0 1 200 160Z",
  steps: "M0 160V0H67V34H134V68H200V160Z",
};

export function DemoBlocks({ onPick, pending, className }: { onPick: (email: string, password: string) => void; pending: string | null; className?: string }) {
  const t = useT();
  return (
    <ul className={cn("blocks", className)}>
      {DEMO_ACCOUNTS.map((a) => (
        <li key={a.email}>
          <button type="button" className={cn("block-btn", `block-${a.shape}`, pending === a.email && "block-busy")} disabled={pending !== null} onClick={() => onPick(a.email, DEMO_PASSWORD)} style={{ color: a.ink }}>
            <svg viewBox="0 0 200 160" aria-hidden focusable="false">
              <path d={SHAPE[a.shape]} fill={a.fill} />
            </svg>
            <span>
              <b>{t(a.de, a.en)}</b>
              <small>{pending === a.email ? t("Wird geöffnet", "Opening") : t(a.hintDe, a.hintEn)}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
