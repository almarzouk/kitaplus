"use client";

import { Building2, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandMark, BrandName } from "@/components/app/brand";
import { LanguageSwitch, NotificationBell, UserMenu } from "@/components/app/user-menu";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useNow } from "@/components/viz";
import { SunDisc } from "@/components/world/shapes";
import { useFacility } from "@/lib/facility";
import { useT } from "@/lib/i18n";
import { berlinHour } from "@/lib/opening";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  /** Kürzerer Name für die Leiste auf dem Telefon. */
  short?: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  group?: string;
}

function isActive(pathname: string, i: NavItem) {
  return i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/");
}

function SideNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useT();
  let lastGroup: string | undefined;
  return (
    <nav aria-label={t("Hauptnavigation", "Main navigation")} className="flex flex-col gap-0.5">
      {items.map((i) => {
        const active = isActive(pathname, i);
        const heading = i.group && i.group !== lastGroup ? i.group : null;
        lastGroup = i.group;
        return (
          <div key={i.href}>
            {heading && <p className="mt-4 mb-1 px-2.5 text-[13px] font-semibold text-sky-ink">{heading}</p>}
            <Link
              href={i.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 rounded-xl px-2 text-[15px] text-ink transition-colors",
                active ? "bg-white font-bold shadow-[0_3px_0_var(--sky-deep)]" : "font-medium hover:bg-[#b4c9ff]",
              )}
            >
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-[10px_10px_4px_4px]", active && "bg-sun")}>
                <i.icon className="size-4" aria-hidden />
              </span>
              {i.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

function SideBrand({ title, home }: { title: string; home: string }) {
  return (
    <Link href={home} className="flex items-center gap-3 rounded-xl px-2">
      <BrandMark className="size-10" />
      <span className="leading-tight">
        <BrandName className="block text-lg" />
        <span className="block text-[13px] font-medium text-sky-ink">{title}</span>
      </span>
    </Link>
  );
}

/** Kleine Landschaft am Fuß der Seitenleiste; die Sonne steht dort, wo der Tag gerade ist. */
function SideScene() {
  const now = useNow(60_000);
  const h = now === null ? 12 : berlinHour(now);
  const share = Math.min(1, Math.max(0, (h - 6) / 14));
  return (
    <svg viewBox="0 0 244 118" className="block w-full shrink-0" aria-hidden>
      <g className="sun-pos" style={{ transform: `translate(${34 + share * 176}px, ${88 - Math.sin(Math.PI * share) * 50}px)` }}>
        <SunDisc r={17} turn={h * 24} />
      </g>
      <path d="M0 76C40 50 84 52 122 74S200 96 244 66V118H0Z" fill="#7c9df5" />
      <path d="M0 98C50 78 96 84 140 98S210 108 244 92V118H0Z" fill="#5f84e8" />
    </svg>
  );
}

const PHONE_FIRST = ["/app", "/plattform", "/app/anwesenheit", "/app/beitraege", "/app/dienstplan", "/app/nachrichten", "/app/vertraege", "/app/kinder", "/app/warteliste"];

/** Auf dem Telefon: die vier wichtigsten Bereiche der Rolle, der Rest im Menü. */
function PhoneBar({ items, onMenu }: { items: NavItem[]; onMenu: () => void }) {
  const pathname = usePathname();
  const t = useT();
  const first = PHONE_FIRST.map((href) => items.find((i) => i.href === href)).filter((i): i is NavItem => Boolean(i));
  const shown = [...first, ...items.filter((i) => !first.includes(i))].slice(0, 4);
  return (
    <nav aria-label={t("Schnellzugriff", "Quick access")} className="fixed inset-x-0 bottom-0 z-30 rounded-t-3xl bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_0_var(--paper-edge)] lg:hidden">
      <ul className="grid grid-cols-5 px-1">
        {shown.map((i) => {
          const active = isActive(pathname, i);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px]", active ? "font-bold text-ink" : "font-semibold text-muted-foreground")}>
                <span className={cn("grid h-7 w-10 place-items-center rounded-[14px_14px_5px_5px]", active && "bg-sun")}>
                  <i.icon className="size-5" aria-hidden />
                </span>
                <span className="max-w-full truncate px-0.5">{i.short ?? i.label}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMenu} className="flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-semibold text-muted-foreground">
            <span className="grid h-7 w-10 place-items-center">
              <Menu className="size-5" aria-hidden />
            </span>
            {t("Menü", "Menu")}
          </button>
        </li>
      </ul>
    </nav>
  );
}

export function FacilitySwitch() {
  const { facility, facilities, setFacilityId } = useFacility();
  const pathname = usePathname();
  const t = useT();
  // Die Übersicht hat ihren eigenen Filter über alle Einrichtungen.
  if (pathname === "/app" && facilities.length > 1) return null;
  if (facilities.length <= 1) {
    return facility ? (
      <span className="hidden items-center gap-1.5 text-sm font-semibold text-ink sm:flex">
        <Building2 className="size-4" aria-hidden /> {facility.name}
      </span>
    ) : null;
  }
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <Building2 className="size-4 text-ink" aria-hidden />
      <span className="sr-only">{t("Einrichtung", "Facility")}</span>
      <select
        value={facility?.id ?? ""}
        onChange={(e) => setFacilityId(Number(e.target.value))}
        className="h-10 max-w-48 rounded-xl bg-card px-3 text-sm font-semibold shadow-[0_3px_0_var(--sky-deep)]"
      >
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Rahmen für Mitarbeitende und Plattform: der Himmel reicht von der Seitenleiste bis über den Seitentitel */
export function StaffShell({
  title,
  home,
  items,
  profileHref,
  children,
  facilitySwitch = true,
  notificationPrefix = "",
}: {
  title: string;
  home: string;
  items: NavItem[];
  profileHref: string;
  children: React.ReactNode;
  facilitySwitch?: boolean;
  notificationPrefix?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useT();
  return (
    <div className="staff-frame min-h-[calc(100dvh-var(--banner-h))] lg:grid lg:grid-cols-[244px_minmax(0,1fr)]">
      <aside className="sticky top-[var(--banner-h)] hidden h-[calc(100dvh-var(--banner-h))] flex-col overflow-x-hidden overflow-y-auto bg-sky pt-5 scrollbar-thin lg:flex">
        <div className="px-3">
          <SideBrand title={title} home={home} />
        </div>
        <div className="mt-6 flex-1 px-3">
          <SideNav items={items} />
        </div>
        <p className="px-5 pt-5 pb-1 text-[13px] font-medium text-sky-ink">
          <Link href="/impressum" className="hover:underline">
            Impressum
          </Link>{" "}
          ·{" "}
          <Link href="/datenschutz" className="hover:underline">
            {t("Datenschutz", "Privacy")}
          </Link>
        </p>
        <SideScene />
      </aside>
      <div className="page-sky min-w-0 overflow-x-clip bg-background pb-20 lg:pb-0">
        <header className="sticky top-[var(--banner-h)] z-30 flex h-16 items-center gap-2 bg-sky px-4 lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="hover:bg-[#b4c9ff] lg:hidden" aria-label={t("Menü öffnen", "Open menu")}>
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 bg-sky p-4">
              <SheetHeader className="p-0">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SideBrand title={title} home={home} />
              </SheetHeader>
              <div className="mt-2 overflow-y-auto pb-4">
                <SideNav items={items} onNavigate={() => setOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
          {facilitySwitch && <FacilitySwitch />}
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitch />
            <NotificationBell linkPrefix={notificationPrefix} />
            <UserMenu profileHref={profileHref} />
          </div>
        </header>
        <main id="inhalt" className="isolate mx-auto w-full max-w-[1320px] px-4 pt-[var(--main-pt)] pb-10 lg:px-8">
          {children}
        </main>
      </div>
      <PhoneBar items={items} onMenu={() => setOpen(true)} />
    </div>
  );
}
