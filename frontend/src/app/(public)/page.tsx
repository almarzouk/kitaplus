"use client";

import { ArrowRight, CalendarCheck, ClipboardCheck, Euro, HeartHandshake, ShieldCheck, Tablet, UtensilsCrossed, UsersRound } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export default function Landing() {
  const t = useT();
  const features = [
    { icon: Tablet, de: "Tablet-Anwesenheit", en: "Tablet attendance", dDe: "Ein- und Auschecken in Sekunden, Abholung nur durch berechtigte Personen.", dEn: "Check in and out in seconds, pickup only by authorised people." },
    { icon: HeartHandshake, de: "Eltern-App", en: "Parent app", dDe: "Nachrichten mit Lesebestätigung, Krankmeldung, Einverständnisse, Termine und Rechnungen.", dEn: "Messages with read receipts, sick notes, consents, events and invoices." },
    { icon: Euro, de: "Beiträge & SEPA", en: "Fees & SEPA", dDe: "Staffeln nach Stunden, Einkommen und Geschwistern, Lastschrift als pain.008.", dEn: "Brackets by hours, income and siblings, direct debit as pain.008." },
    { icon: UsersRound, de: "Personalschlüssel", en: "Staffing ratio", dDe: "Stündliche Prüfung pro Gruppe mit Vorschlägen für Vertretungen.", dEn: "Hourly check per group with suggested substitutes." },
    { icon: UtensilsCrossed, de: "Speiseplan", en: "Meal plan", dDe: "Allergene nach LMIV, Bestellungen mit Stichzeit, Küchenliste.", dEn: "Allergens per EU rules, orders with cut-off, kitchen list." },
    { icon: ClipboardCheck, de: "Warteliste", en: "Waiting list", dDe: "Punkte nach Kriterien, Angebote mit Frist und automatischer Nachrückung.", dEn: "Points by criteria, offers with deadline and automatic follow-up." },
    { icon: CalendarCheck, de: "Entwicklung", en: "Development", dDe: "Beobachtungen, Portfolio und Entwicklungsgespräche.", dEn: "Observations, portfolio and parent meetings." },
    { icon: ShieldCheck, de: "DSGVO", en: "GDPR", dDe: "Rollen bis auf Kind- und Gruppenebene, Export, Löschfristen, Protokoll.", dEn: "Roles down to child and group level, export, retention, audit log." },
  ];
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-[#f6c44f]/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 -left-24 size-96 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <p className="inline-flex rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">{t("Für Träger, Kita-Teams und Eltern", "For providers, Kita teams and parents")}</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">
            {t("Mehr Zeit für die Kinder. Weniger Zettelwirtschaft.", "More time for the children. Less paperwork.")}
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
            {t(
              "KitaPlus verbindet Anwesenheit, Elternkommunikation, Beiträge, Speiseplan und Warteliste in einer Anwendung, datenschutzfreundlich und barrierearm.",
              "KitaPlus brings attendance, parent communication, fees, meals and the waiting list together in one privacy-friendly, accessible application.",
            )}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/login">
                {t("Demo ansehen", "View the demo")} <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/voranmeldung">{t("Kita-Platz anfragen", "Request a Kita place")}</Link>
            </Button>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-20" aria-labelledby="features">
        <h2 id="features" className="sr-only">
          {t("Funktionen", "Features")}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <li key={f.de} className="rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)]">
              <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                <f.icon className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 font-bold">{t(f.de, f.en)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(f.dDe, f.dEn)}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
