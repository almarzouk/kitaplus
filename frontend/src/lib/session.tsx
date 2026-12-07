"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { api, ApiError, request } from "./api";
import { useLocale, type Locale } from "./i18n";

export type Role = "plattform" | "traeger" | "leitung" | "erzieher" | "verwaltung" | "eltern";

export interface Facility {
  id: number;
  name: string;
  short_name: string;
  city: string;
}

export interface Me {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  locale: Locale;
  is_demo: boolean;
  roles: { role: Role; facility_id: number | null }[];
  permissions: string[];
  group_ids: number[];
  facilities: Facility[];
}

export const meKey = ["auth", "me"];

export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: () => api<Me>("/auth/me"),
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2,
    staleTime: 60_000,
  });
}

const SessionCtx = createContext<Me | null>(null);

export function useSession() {
  const me = useContext(SessionCtx);
  if (!me) throw new Error("useSession außerhalb einer angemeldeten Ansicht");
  return me;
}

export const roleSlugs = (me: Me) => [...new Set(me.roles.map((r) => r.role))];
export const hasRole = (me: Me, ...roles: Role[]) => me.roles.some((r) => roles.includes(r.role));
export const can = (me: Me, permission: string) => me.permissions.includes(permission);
export const fullName = (me: Me) => `${me.first_name} ${me.last_name}`;

export type Area = "staff" | "parent" | "platform";

export function areaOf(me: Me): Area {
  if (hasRole(me, "plattform")) return "platform";
  if (hasRole(me, "eltern") && !hasRole(me, "traeger", "leitung", "erzieher", "verwaltung")) return "parent";
  return "staff";
}

export function homeFor(me: Me) {
  const area = areaOf(me);
  if (area === "platform") return "/plattform";
  if (area === "parent") return "/eltern";
  if (hasRole(me, "erzieher") && !hasRole(me, "leitung", "traeger", "verwaltung")) return "/app/anwesenheit";
  return "/app";
}

/** Schützt einen Bereich: ohne Anmeldung zum Login, falscher Bereich zur eigenen Startseite. */
export function SessionGate({ area, children, fallback }: { area: Area; children: React.ReactNode; fallback: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const { setLocale } = useLocale();
  const unauthorized = me.error instanceof ApiError && me.error.status === 401;
  const allowed = me.data && areaOf(me.data) === area;

  useEffect(() => {
    if (unauthorized) router.replace(`/login?weiter=${encodeURIComponent(pathname)}`);
    else if (me.data && !allowed) router.replace(homeFor(me.data));
  }, [unauthorized, me.data, allowed, router, pathname]);

  useEffect(() => {
    // Gespeicherte Sprache des Kontos nur übernehmen, wenn im Browser noch keine gewählt wurde.
    if (me.data && !document.cookie.includes("kp_lang=") && (me.data.locale === "de" || me.data.locale === "en")) setLocale(me.data.locale);
  }, [me.data, setLocale]);

  if (!me.data || !allowed) return <>{fallback}</>;
  return <SessionCtx.Provider value={me.data}>{children}</SessionCtx.Provider>;
}

export function useLogout() {
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await request("/auth/logout", { method: "POST" }).catch(() => undefined);
    qc.clear();
    router.replace("/login");
  };
}
