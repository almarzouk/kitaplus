"use client";

import { Building, LayoutDashboard, ScrollText, UserRound, Users } from "lucide-react";
import { StaffShell } from "@/components/app/staff-shell";
import { LoadingState } from "@/components/app/states";
import { useT } from "@/lib/i18n";
import { SessionGate } from "@/lib/session";

function Shell({ children }: { children: React.ReactNode }) {
  const t = useT();
  return (
    <StaffShell
      title={t("Plattform-Verwaltung", "Platform administration")}
      home="/plattform"
      profileHref="/plattform/profil"
      facilitySwitch={false}
      items={[
        { href: "/plattform", label: t("Übersicht", "Overview"), icon: LayoutDashboard, exact: true },
        { href: "/plattform/traeger", label: t("Träger", "Providers"), icon: Building },
        { href: "/plattform/benutzer", label: t("Benutzer", "Users"), icon: Users },
        { href: "/plattform/protokoll", label: t("Sicherheitsprotokoll", "Security log"), icon: ScrollText },
        { href: "/plattform/profil", label: t("Mein Profil", "My profile"), icon: UserRound },
      ]}
    >
      {children}
    </StaffShell>
  );
}

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate area="platform" fallback={<LoadingState className="mx-auto max-w-3xl p-8" />}>
      <Shell>{children}</Shell>
    </SessionGate>
  );
}
