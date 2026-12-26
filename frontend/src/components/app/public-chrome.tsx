"use client";

import Link from "next/link";
import { BrandMark, BrandName } from "@/components/app/brand";
import { LanguageSwitch } from "@/components/app/user-menu";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function PublicHeader() {
  const t = useT();
  return (
    <header className="relative z-10 bg-sky">
      <div className="mx-auto flex h-[72px] max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="KitaPlus Startseite">
          <BrandMark className="size-10" />
          <BrandName className="text-xl" />
        </Link>
        <nav className="flex items-center gap-1" aria-label={t("Seitennavigation", "Site navigation")}>
          <Button asChild variant="ghost" size="sm" className="hidden text-sm hover:bg-[#b4c9ff] sm:inline-flex">
            <Link href="/voranmeldung">{t("Kita-Platz anfragen", "Request a place")}</Link>
          </Button>
          <LanguageSwitch />
          <Button asChild className="ml-1">
            <Link href="/login">{t("Anmelden", "Sign in")}</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  const t = useT();
  return (
    <footer className="bg-[#c4d4ff]">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-4 py-7 sm:px-6 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sky-ink">
          © 2026 KitaPlus · {t("Demonstrationsprojekt, alle Personen und Einrichtungen sind frei erfunden", "Demonstration project, all people and facilities are fictitious")}
        </p>
        <nav className="flex flex-wrap gap-x-5 gap-y-1 font-semibold text-ink" aria-label={t("Rechtliches", "Legal")}>
          <Link href="/impressum" className="hover:underline">
            Impressum
          </Link>
          <Link href="/datenschutz" className="hover:underline">
            {t("Datenschutz", "Privacy policy")}
          </Link>
          <Link href="/voranmeldung/status" className="hover:underline">
            {t("Status Voranmeldung", "Application status")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
