"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Languages, LogOut, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { api, request } from "@/lib/api";
import { initials, relative } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { ROLE } from "@/lib/labels";
import {
  fullName,
  meKey,
  roleSlugs,
  useLogout,
  useSession,
} from "@/lib/session";
import { cn } from "@/lib/utils";

export function LanguageSwitch({
  className,
  dark,
}: {
  className?: string;
  dark?: boolean;
}) {
  const { locale, setLocale } = useLocale();
  const qc = useQueryClient();
  const next = locale === "de" ? "en" : "de";
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        "gap-1.5 text-sm font-semibold hover:bg-[#b4c9ff]",
        dark && "text-white hover:bg-white/15",
        className,
      )}
      onClick={async () => {
        setLocale(next);
        // Für angemeldete Nutzer auch serverseitig merken (Demo-Konten dürfen das).
        await request("/auth/locale", {
          method: "POST",
          body: { locale: next },
        }).catch(() => undefined);
        qc.invalidateQueries({ queryKey: meKey });
      }}
      title={locale === "de" ? "Switch to English" : "Auf Deutsch umschalten"}
      lang={next}
    >
      <Languages className="size-4" aria-hidden />
      {next.toUpperCase()}
      <span className="sr-only">
        {locale === "de" ? " – Switch to English" : " – Auf Deutsch umschalten"}
      </span>
    </Button>
  );
}

export function UserMenu({ profileHref }: { profileHref: string }) {
  const me = useSession();
  const logout = useLogout();
  const t = useT();
  const { locale } = useLocale();
  const roles = roleSlugs(me)
    .map((r) => ROLE[r]?.[locale] ?? r)
    .join(", ");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-xl px-1.5 py-1 text-left hover:bg-[#b4c9ff]"
        >
          <span className="sr-only">{t("Benutzermenü", "User menu")}: </span>
          <span
            className="grid size-9 place-items-center rounded-[18px_18px_7px_7px] bg-ink text-xs font-bold text-white"
            aria-hidden
          >
            {initials(fullName(me))}
          </span>
          <span className="sr-only lg:hidden">{fullName(me)}</span>
          <span className="hidden leading-tight lg:block">
            <span className="block max-w-44 truncate text-sm font-semibold">
              {fullName(me)}
            </span>
            <span className="block max-w-44 truncate text-xs font-medium text-sky-ink">
              {roles}
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <span className="block truncate">{fullName(me)}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {me.email}
          </span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {roles}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={profileHref}>
            <UserRound /> {t("Mein Profil", "My profile")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout()}>
          <LogOut /> {t("Abmelden", "Sign out")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface Notification {
  id: number;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export function NotificationBell({ linkPrefix = "" }: { linkPrefix?: string }) {
  const me = useSession();
  const t = useT();
  const qc = useQueryClient();
  const router = useRouter();
  const n = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<Notification[]>("/notifications"),
    refetchInterval: 60_000,
  });
  const items = n.data ?? [];
  const unread = items.filter((i) => !i.read_at).length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative hover:bg-[#b4c9ff]"
          aria-label={`${t("Benachrichtigungen", "Notifications")}, ${unread} ${t("ungelesen", "unread")}`}
        >
          <Bell />
          {unread > 0 && (
            <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-md bg-destructive px-1 text-[10px] font-bold text-white tabular">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">
            {t("Benachrichtigungen", "Notifications")}
          </p>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                await request("/notifications/read-all", {
                  method: "POST",
                }).catch(() => undefined);
                qc.invalidateQueries({ queryKey: ["notifications"] });
              }}
            >
              <CheckCheck /> {t("Alle gelesen", "Mark all read")}
            </Button>
          )}
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              {t("Keine Benachrichtigungen", "No notifications")}
            </li>
          )}
          {items.slice(0, 10).map((i) => (
            <li key={i.id}>
              <button
                type="button"
                className={cn(
                  "block w-full border-b px-4 py-3 text-left text-sm last:border-0 hover:bg-accent",
                  !i.read_at && "bg-primary-soft/40",
                )}
                onClick={async () => {
                  if (!i.read_at && !me.is_demo)
                    await request(`/notifications/${i.id}/read`, {
                      method: "POST",
                    }).catch(() => undefined);
                  qc.invalidateQueries({ queryKey: ["notifications"] });
                  if (i.link) router.push(linkPrefix + i.link);
                }}
              >
                <span className="block font-medium">{i.title}</span>
                {i.body && (
                  <span className="block text-muted-foreground">{i.body}</span>
                )}
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {relative(i.created_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
