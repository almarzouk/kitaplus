"use client";

import Link from "next/link";
import { BrandMark, BrandName } from "@/components/app/brand";
import { LanguageSwitch } from "@/components/app/user-menu";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function PublicHeader() {
  const t = useT();
  return (
    <header className="border-b bg-card/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex items-center gap-2.5" aria-label="KitaPlus Startseite">
          <BrandMark className="size-9" />
          <BrandName className="text-lg" />
        </Link>
        <nav className="flex items-center gap-1" aria-label={t("Seitennavigation", "Site navigation")}>
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/voranmeldung">{t("Kita-Platz anfragen", "Request a place")}</Link>
          </Button>
          <LanguageSwitch />
          <Button asChild size="sm">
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
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          © 2026 KitaPlus · {t("Demonstrationsprojekt, alle Personen und Einrichtungen sind frei erfunden", "Demonstration project, all people and facilities are fictitious")}
        </p>
        <nav className="flex gap-4 text-muted-foreground" aria-label={t("Rechtliches", "Legal")}>
          <Link href="/impressum" className="hover:text-foreground">
            Impressum
          </Link>
          <Link href="/datenschutz" className="hover:text-foreground">
            {t("Datenschutz", "Privacy policy")}
          </Link>
          <Link href="/voranmeldung/status" className="hover:text-foreground">
            {t("Status Voranmeldung", "Application status")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
