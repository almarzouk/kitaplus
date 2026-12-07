"use client";

import { FlaskConical } from "lucide-react";
import { useT } from "@/lib/i18n";

/** Hinweis auf der Demo-Instanz. Wird über NEXT_PUBLIC_DEMO_MODE beim Build eingeschaltet. */
export function DemoBanner() {
  const t = useT();
  if (process.env.NEXT_PUBLIC_DEMO_MODE !== "true") return null;
  return (
    <div role="note" data-demo-banner className="no-print sticky top-0 z-40 flex h-7 items-center justify-center gap-2 overflow-hidden bg-[#1c2240] px-4 text-center text-xs font-medium text-white">
      <FlaskConical className="size-3.5 shrink-0 text-[#f6c44f]" aria-hidden />
      <span>{t("Demo-Umgebung, keine echten Daten", "Demo environment, no real data")}</span>
      <span className="hidden text-white/70 sm:inline">
        · {t("Demo-Konten sind schreibgeschützt · nächtlicher Reset um 3:40 Uhr", "Demo accounts are read-only · nightly reset at 3:40 am")}
      </span>
    </div>
  );
}
