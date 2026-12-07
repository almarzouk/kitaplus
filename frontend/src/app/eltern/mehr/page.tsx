"use client";

import { BookOpenCheck, ChevronRight, LogOut, Megaphone, Receipt, Thermometer, UserRound } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/app/page";
import { useT } from "@/lib/i18n";
import { useLogout } from "@/lib/session";

export default function More() {
  const t = useT();
  const logout = useLogout();
  const links = [
    { href: "/eltern/mitteilungen", icon: Megaphone, label: t("Mitteilungen", "Announcements") },
    { href: "/eltern/einverstaendnisse", icon: BookOpenCheck, label: t("Einverständnisse", "Consents") },
    { href: "/eltern/abwesenheit", icon: Thermometer, label: t("Krank- oder abmelden", "Report absence") },
    { href: "/eltern/rechnungen", icon: Receipt, label: t("Beiträge und Bescheinigungen", "Fees and certificates") },
    { href: "/eltern/profil", icon: UserRound, label: t("Mein Profil", "My profile") },
  ];
  return (
    <>
      <PageHeader title={t("Mehr", "More")} />
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex items-center gap-3 px-4 py-4 font-semibold hover:bg-accent">
              <l.icon className="size-5 text-primary" aria-hidden /> <span className="flex-1">{l.label}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
        <li>
          <button type="button" onClick={logout} className="flex w-full items-center gap-3 px-4 py-4 text-left font-semibold text-destructive hover:bg-destructive-soft">
            <LogOut className="size-5" aria-hidden /> {t("Abmelden", "Sign out")}
          </button>
        </li>
      </ul>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        <Link href="/impressum">Impressum</Link> · <Link href="/datenschutz">{t("Datenschutz", "Privacy")}</Link>
      </p>
    </>
  );
}
