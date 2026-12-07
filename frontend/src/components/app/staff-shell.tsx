"use client";

import { Building2, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BrandMark, BrandName } from "@/components/app/brand";
import { LanguageSwitch, NotificationBell, UserMenu } from "@/components/app/user-menu";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useFacility } from "@/lib/facility";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
  group?: string;
}

function SideNav({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useT();
  let lastGroup: string | undefined;
  return (
    <nav aria-label={t("Hauptnavigation", "Main navigation")} className="flex flex-col gap-0.5">
      {items.map((i) => {
        const active = i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(i.href + "/");
        const heading = i.group && i.group !== lastGroup ? i.group : null;
        lastGroup = i.group;
        return (
          <div key={i.href}>
            {heading && <p className="mt-4 mb-1 px-3 text-[11px] font-bold tracking-wider text-sidebar-muted uppercase">{heading}</p>}
            <Link
              href={i.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                active ? "bg-sidebar-active font-semibold text-white" : "text-sidebar-foreground hover:bg-sidebar-active/60 hover:text-white",
              )}
            >
              <i.icon className="size-4 shrink-0 opacity-80" aria-hidden />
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
    <Link href={home} className="flex items-center gap-2.5 px-2">
      <BrandMark className="size-9" />
      <span className="leading-tight">
        <BrandName className="block text-base text-white" onDark />
        <span className="block text-xs text-sidebar-muted">{title}</span>
      </span>
    </Link>
  );
}

export function FacilitySwitch() {
  const { facility, facilities, setFacilityId } = useFacility();
  const t = useT();
  if (facilities.length <= 1) {
    return facility ? (
      <span className="hidden items-center gap-1.5 text-sm text-muted-foreground sm:flex">
        <Building2 className="size-4" aria-hidden /> {facility.name}
      </span>
    ) : null;
  }
  return (
    <label className="flex items-center gap-1.5 text-sm">
      <Building2 className="size-4 text-muted-foreground" aria-hidden />
      <span className="sr-only">{t("Einrichtung", "Facility")}</span>
      <select
        value={facility?.id ?? ""}
        onChange={(e) => setFacilityId(Number(e.target.value))}
        className="h-9 max-w-48 rounded-lg border border-input bg-card px-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring"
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

/** Rahmen für Mitarbeitende und Plattform: dunkle Seitenleiste, mobil als Menü */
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
    <div className="min-h-[calc(100dvh-var(--banner-h))] lg:grid lg:grid-cols-[252px_1fr]">
      <aside className="sticky top-[var(--banner-h)] hidden h-[calc(100dvh-var(--banner-h))] flex-col overflow-y-auto bg-sidebar px-3 py-5 scrollbar-thin lg:flex">
        <SideBrand title={title} home={home} />
        <div className="mt-6 flex-1">
          <SideNav items={items} />
        </div>
        <p className="px-3 pt-4 text-[11px] text-sidebar-muted">
          <Link href="/impressum" className="hover:text-white">
            Impressum
          </Link>{" "}
          ·{" "}
          <Link href="/datenschutz" className="hover:text-white">
            {t("Datenschutz", "Privacy")}
          </Link>
        </p>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-[var(--banner-h)] z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("Menü öffnen", "Open menu")}>
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 border-none bg-sidebar p-4 text-sidebar-foreground">
              <SheetHeader className="p-0">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SideBrand title={title} home={home} />
              </SheetHeader>
              <div className="mt-4 overflow-y-auto">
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
        <main id="inhalt" className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
