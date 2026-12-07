import { Baby, Building2, Calculator, Crown, HeartHandshake, UsersRound } from "lucide-react";

export const DEMO_PASSWORD = "KitaPlus-Demo!";

export const DEMO_ACCOUNTS = [
  { email: "demo-leitung@kitaplus.example", de: "Kita-Leitung", en: "Kita manager", hintDe: "Kita Sonnenblume, Köln", hintEn: "Kita Sonnenblume, Cologne", icon: Building2, color: "bg-primary-soft text-primary" },
  { email: "demo-erzieher@kitaplus.example", de: "Erzieherin", en: "Educator", hintDe: "Gruppe Mäuse, Tablet-Ansicht", hintEn: "Mice group, tablet view", icon: Baby, color: "bg-amber-100 text-amber-900" },
  { email: "demo-eltern@kitaplus.example", de: "Eltern", en: "Parents", hintDe: "Eltern-App mit zwei Kindern", hintEn: "Parent app with two children", icon: HeartHandshake, color: "bg-rose-100 text-rose-900" },
  { email: "demo-verwaltung@kitaplus.example", de: "Verwaltung", en: "Administration", hintDe: "Beiträge, SEPA, Verträge", hintEn: "Fees, SEPA, contracts", icon: Calculator, color: "bg-emerald-100 text-emerald-900" },
  { email: "demo-traeger@kitaplus.example", de: "Träger-Admin", en: "Provider admin", hintDe: "Drei Kitas, Berichte, Benutzer", hintEn: "Three Kitas, reports, users", icon: UsersRound, color: "bg-sky-100 text-sky-900" },
  { email: "demo-superadmin@kitaplus.example", de: "Plattform-Admin", en: "Platform admin", hintDe: "Träger und Konten der Plattform", hintEn: "Providers and accounts", icon: Crown, color: "bg-violet-100 text-violet-900" },
] as const;
