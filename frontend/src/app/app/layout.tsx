"use client";

import {
  BookOpenCheck,
  Building2,
  CalendarDays,
  ClipboardList,
  Euro,
  FileSignature,
  FileText,
  HandHeart,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  MessagesSquare,
  NotebookPen,
  ScrollText,
  UserCog,
  Users,
  UsersRound,
  UtensilsCrossed,
  CalendarClock,
  ChartColumn,
} from "lucide-react";
import { LoadingState } from "@/components/app/states";
import { StaffShell, type NavItem } from "@/components/app/staff-shell";
import { FacilityProvider } from "@/lib/facility";
import { useT } from "@/lib/i18n";
import { can, SessionGate, useSession } from "@/lib/session";

function Shell({ children }: { children: React.ReactNode }) {
  const me = useSession();
  const t = useT();
  const day = t("Tagesgeschäft", "Daily work");
  const team = t("Team", "Team");
  const admin = t("Verwaltung", "Administration");
  const carrier = t("Träger", "Provider");
  const all: (NavItem & { show: boolean })[] = [
    { href: "/app", label: t("Übersicht", "Overview"), icon: LayoutDashboard, exact: true, show: true },
    { href: "/app/anwesenheit", label: t("Anwesenheit", "Attendance"), icon: ListChecks, group: day, show: can(me, "attendance.write") },
    { href: "/app/kinder", label: t("Kinder", "Children"), icon: HandHeart, group: day, show: can(me, "children.read") },
    { href: "/app/gruppen", label: t("Gruppen", "Groups"), icon: UsersRound, group: day, show: can(me, "groups.read") },
    { href: "/app/nachrichten", label: t("Nachrichten", "Messages"), icon: MessagesSquare, group: day, show: can(me, "messages.use") },
    { href: "/app/mitteilungen", label: t("Mitteilungen", "Announcements"), icon: Megaphone, group: day, show: can(me, "announcements.read") },
    { href: "/app/einverstaendnisse", label: t("Einverständnisse", "Consents"), icon: BookOpenCheck, group: day, show: can(me, "consents.read") },
    { href: "/app/termine", label: t("Termine", "Events"), icon: CalendarDays, group: day, show: can(me, "events.read") },
    { href: "/app/speiseplan", label: t("Speiseplan", "Meal plan"), icon: UtensilsCrossed, group: day, show: can(me, "meals.read") },
    { href: "/app/gespraeche", label: t("Entwicklungsgespräche", "Parent meetings"), icon: NotebookPen, group: day, show: can(me, "development.read") },
    { href: "/app/dienstplan", label: t("Dienstplan", "Rota"), icon: CalendarClock, group: team, show: can(me, "staff.read") || can(me, "shifts.own") },
    { href: "/app/personal", label: t("Personal", "Staff"), icon: Users, group: team, show: can(me, "staff.read") },
    { href: "/app/warteliste", label: t("Warteliste", "Waiting list"), icon: ClipboardList, group: admin, show: can(me, "waitlist.read") },
    { href: "/app/vertraege", label: t("Verträge", "Contracts"), icon: FileSignature, group: admin, show: can(me, "contracts.read") },
    { href: "/app/beitraege", label: t("Beiträge", "Fees"), icon: Euro, group: admin, show: can(me, "fees.read") },
    { href: "/app/berichte", label: t("Berichte", "Reports"), icon: ChartColumn, group: admin, show: can(me, "reports.read") },
    { href: "/app/protokoll", label: t("Protokoll", "Audit log"), icon: ScrollText, group: admin, show: can(me, "audit.read") },
    { href: "/app/einrichtungen", label: t("Einrichtungen", "Facilities"), icon: Building2, group: carrier, show: can(me, "facilities.write") },
    { href: "/app/benutzer", label: t("Benutzer", "Users"), icon: UserCog, group: carrier, show: can(me, "users.manage") },
    { href: "/app/profil", label: t("Mein Profil", "My profile"), icon: FileText, group: t("Konto", "Account"), show: true },
  ];
  return (
    <StaffShell title={t("Kita-Verwaltung", "Kita management")} home="/app" items={all.filter((i) => i.show)} profileHref="/app/profil" notificationPrefix="/app">
      {children}
    </StaffShell>
  );
}

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate area="staff" fallback={<LoadingState className="mx-auto max-w-3xl p-8" />}>
      <FacilityProvider>
        <Shell>{children}</Shell>
      </FacilityProvider>
    </SessionGate>
  );
}
