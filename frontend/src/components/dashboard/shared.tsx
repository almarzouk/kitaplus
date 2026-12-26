"use client";

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ErrorState } from "@/components/app/states";
import { cx, Live, useCountUp, useNow } from "@/components/viz";
import { ShapeGauge, type BlockShape } from "@/components/world/shapes";
import { api, type Query } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n";
import { berlinHour } from "@/lib/opening";
import { cn } from "@/lib/utils";

const MINUTE = 60_000;

/** Abfrage für Startseiten: eigener Filter statt der Einrichtung aus der Kopfzeile, jede Minute frisch. */
export function useBoard<T>(path: string | null, query: Query = {}, opts: { every?: number | false } = {}) {
  return useQuery<T>({
    queryKey: ["board", path, query],
    queryFn: () => api<T>(path!, { query, allFacilities: true }),
    enabled: path !== null,
    refetchInterval: opts.every ?? MINUTE,
    placeholderData: (prev) => prev,
  });
}

/** Uhrzeit in Berlin als Dezimalstunde, null während des Server-Renderns. */
export function useBerlinHour() {
  const now = useNow(30_000);
  return now === null ? null : berlinHour(now);
}

export function useGreeting() {
  const t = useT();
  const h = useBerlinHour() ?? 12;
  return h < 11 ? t("Guten Morgen", "Good morning") : h < 18 ? t("Guten Tag", "Good afternoon") : t("Guten Abend", "Good evening");
}

export function useDates() {
  const { locale } = useLocale();
  const tag = locale === "en" ? "en-GB" : "de-DE";
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, { ...o, timeZone: "UTC" });
  const at = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return {
    long: (iso: string) => f({ weekday: "long", day: "numeric", month: "long" }).format(at(iso)),
    full: (iso: string) => f({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(at(iso)),
    short: (iso: string) => f({ day: "numeric", month: "numeric" }).format(at(iso)),
    weekday: (iso: string) => f({ weekday: "short" }).format(at(iso)).replace(".", ""),
    month: (iso: string) => f({ month: "long", year: "numeric" }).format(at(iso.length === 7 ? `${iso}-15` : iso)),
    monthShort: (iso: string) => f({ month: "short" }).format(at(iso.length === 7 ? `${iso}-15` : iso)).replace(".", ""),
  };
}

export function Freshness({ queries }: { queries: UseQueryResult<unknown>[] }) {
  const t = useT();
  const stamps = queries.map((q) => q.dataUpdatedAt).filter(Boolean);
  return (
    <Live
      updatedAt={stamps.length ? Math.min(...stamps) : 0}
      busy={queries.some((q) => q.isFetching)}
      onRefresh={() => queries.forEach((q) => void q.refetch())}
      ago={(s) => (s < 8 ? t("Gerade aktualisiert", "Updated just now") : s < 60 ? t(`Vor ${s} Sekunden aktualisiert`, `Updated ${s} seconds ago`) : t(`Vor ${Math.round(s / 60)} Min. aktualisiert`, `Updated ${Math.round(s / 60)} min ago`))}
      refresh={t("Jetzt neu laden", "Reload now")}
    />
  );
}

/** Kopf einer Startseite auf dem Himmel. */
export function BoardHead({ title, note, aside }: { title: string; note: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <h1 className="text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em] sm:text-[44px]">{title}</h1>
        <p className="mt-1.5 text-base font-medium text-sky-ink">{note}</p>
      </div>
      {aside}
    </div>
  );
}

export function Stepper({ label, onBack, onNext, children, back, next }: { label: string; onBack: () => void; onNext: () => void; children: ReactNode; back: string; next: string }) {
  return (
    <div className="flex items-center gap-1 rounded-2xl bg-white p-1 shadow-[0_3px_0_var(--sky-deep)]" role="group" aria-label={label}>
      <button type="button" onClick={onBack} aria-label={back} className="grid size-9 place-items-center rounded-xl hover:bg-accent">
        <ChevronLeft className="size-5" aria-hidden />
      </button>
      <span className="min-w-36 px-1 text-center text-sm font-bold" aria-live="polite">
        {children}
      </span>
      <button type="button" onClick={onNext} aria-label={next} className="grid size-9 place-items-center rounded-xl hover:bg-accent">
        <ChevronRight className="size-5" aria-hidden />
      </button>
    </div>
  );
}

export interface Fact {
  label: string;
  value: number;
  format?: (v: number) => string;
  hint: string;
  shape: BlockShape;
  share: number;
  color: string;
  href?: string;
  bad?: boolean;
}

function FactBody({ f }: { f: Fact }) {
  const shown = useCountUp(f.value);
  return (
    <>
      <ShapeGauge shape={f.shape} share={f.share} color={f.color} className="size-11 shrink-0 sm:size-14" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-muted-foreground">{f.label}</span>
        <span className={cn("block text-[28px] leading-none font-extrabold tracking-[-0.03em] tabular sm:text-[32px]", f.bad && "text-destructive")}>{(f.format ?? String)(shown)}</span>
        <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{f.hint}</span>
      </span>
    </>
  );
}

/** Kennzahlen als Bauklötze: die Form ist das Ganze, die Farbe der Anteil. Jede führt zur passenden Liste. */
export function Facts({ facts, label }: { facts: Fact[]; label: string }) {
  return (
    <section aria-label={label}>
      <ul className={cn("fact-list grid grid-cols-2 gap-3", facts.length > 4 ? "xl:grid-cols-5" : "xl:grid-cols-4")}>
        {facts.map((f) => (
          <li key={f.label}>
            {f.href ? (
              <Link href={f.href} className="sheet fact transition-transform hover:-translate-y-0.5">
                <FactBody f={f} />
              </Link>
            ) : (
              <div className="sheet fact">
                <FactBody f={f} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Großer Ladezustand in der Form des Bildes. */
export function StageSkeleton({ rows = 3 }: { rows?: number }) {
  const t = useT();
  return (
    <div role="status" className="space-y-3 pt-2">
      <span className="sr-only">{t("Wird geladen …", "Loading …")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-[60px_60px_12px_12px] bg-[#b4c9ff]" />
      ))}
    </div>
  );
}

export function PanelSkeleton({ className }: { className?: string }) {
  const t = useT();
  return (
    <div role="status" className={cx("sheet h-72 animate-pulse", className)}>
      <span className="sr-only">{t("Wird geladen …", "Loading …")}</span>
    </div>
  );
}

type Source = Pick<UseQueryResult, "data" | "error" | "isError" | "refetch">;

/** Zeigt den Inhalt erst, wenn alle Abfragen dahinter geantwortet haben; scheitert eine, steht dort der Fehler mit einem neuen Versuch. */
export function Ready({ of, stage, className, children }: { of: Source[]; stage?: number; className?: string; children: ReactNode }) {
  const failed = of.filter((q) => q.isError && q.data === undefined);
  if (failed[0]) return <ErrorState error={failed[0].error} onRetry={() => failed.forEach((q) => void q.refetch())} />;
  if (of.some((q) => q.data === undefined)) return stage ? <StageSkeleton rows={stage} /> : <PanelSkeleton className={className} />;
  return <>{children}</>;
}
