"use client";

import { CalendarDays, Home, MessagesSquare, MoreHorizontal, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BrandMark, BrandName } from "@/components/app/brand";
import { LanguageSwitch, NotificationBell, UserMenu } from "@/components/app/user-menu";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { ThreadSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Mobile-first Rahmen der Eltern-App: Kopfzeile oben, Reiter unten (am Desktop oben). */
export function ParentShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const threads = useQuery({ queryKey: ["messages", "inbox"], queryFn: () => api<ThreadSummary[]>("/messages", { query: { box: "inbox" } }), refetchInterval: 60_000 });
  const unread = (threads.data ?? []).reduce((s, m) => s + (m.unread > 0 ? 1 : 0), 0);
  const tabs = [
    { href: "/eltern", label: t("Start", "Home"), icon: Home, exact: true },
    { href: "/eltern/nachrichten", label: t("Nachrichten", "Messages"), icon: MessagesSquare, badge: unread },
    { href: "/eltern/termine", label: t("Termine", "Events"), icon: CalendarDays },
    { href: "/eltern/essen", label: t("Essen", "Meals"), icon: UtensilsCrossed },
    { href: "/eltern/mehr", label: t("Mehr", "More"), icon: MoreHorizontal },
  ];
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(href + "/"));
  const moreActive = ["/eltern/mehr", "/eltern/mitteilungen", "/eltern/einverstaendnisse", "/eltern/rechnungen", "/eltern/abwesenheit", "/eltern/profil", "/eltern/kind"].some((p) => pathname.startsWith(p));
  return (
    <div className="min-h-[calc(100dvh-var(--banner-h))] pb-20 md:pb-0">
      <header className="sticky top-[var(--banner-h)] z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          <Link href="/eltern" className="flex items-center gap-2">
            <BrandMark className="size-8" />
            <BrandName className="text-base" />
          </Link>
          <nav aria-label={t("Hauptnavigation", "Main navigation")} className="ml-6 hidden gap-1 md:flex">
            {tabs.map((tab) => {
              const active = tab.href === "/eltern/mehr" ? moreActive : isActive(tab.href, tab.exact);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", active ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitch />
            <NotificationBell />
            <UserMenu profileHref="/eltern/profil" />
          </div>
        </div>
      </header>
      <main id="inhalt" className="mx-auto w-full max-w-3xl px-4 py-5">
        {children}
      </main>
      <nav aria-label={t("Hauptnavigation mobil", "Main navigation mobile")} className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="grid grid-cols-5">
          {tabs.map((tab) => {
            const active = tab.href === "/eltern/mehr" ? moreActive : isActive(tab.href, tab.exact);
            return (
              <li key={tab.href}>
                <Link href={tab.href} aria-current={active ? "page" : undefined} className={cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold", active ? "text-primary" : "text-muted-foreground")}>
                  <tab.icon className="size-5" aria-hidden />
                  {tab.label}
                  {!!tab.badge && (
                    <span className="absolute top-1 left-1/2 ml-2 grid min-w-4 place-items-center rounded-full bg-promo px-1 text-[10px] text-white">
                      <span className="sr-only">{t("ungelesen", "unread")}: </span>
                      {tab.badge}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
