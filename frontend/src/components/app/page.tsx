"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/labels";
import { money } from "@/lib/format";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  back,
  meta,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  meta?: React.ReactNode;
}) {
  return (
    <div className="page-head flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-ink hover:underline"
          >
            <ChevronLeft className="size-4" aria-hidden /> {back.label}
          </Link>
        )}
        <h1 className="text-[28px] leading-tight font-extrabold tracking-tight text-balance text-ink sm:text-[34px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-[15px] font-medium text-sky-ink">
            {description}
          </p>
        )}
        {meta && (
          <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl bg-card shadow-[var(--shadow-card)]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-col gap-3 px-5 pt-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && <h2 className="text-lg leading-snug font-bold tracking-tight">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </header>
      )}
      <div
        className={cn("p-5", bodyClassName)}
        tabIndex={bodyClassName?.includes("overflow") ? 0 : undefined}
      >
        {children}
      </div>
    </section>
  );
}

const toneClass: Record<Tone, string> = {
  neutral: "bg-secondary text-muted-foreground",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-destructive-soft text-destructive",
  primary: "bg-primary-soft text-primary",
  promo: "bg-promo-soft text-promo",
};

export function StatusBadge({
  map,
  value,
  className,
}: {
  map: Record<string, { de: string; en: string; tone: Tone }>;
  value: string;
  className?: string;
}) {
  const { locale } = useLocale();
  const s = map[value] ?? { de: value, en: value, tone: "neutral" as Tone };
  return (
    <Badge className={cn(toneClass[s.tone], className)}>
      <span className="h-2.5 w-2 rounded-[4px_4px_1px_1px] bg-current" aria-hidden />
      {s[locale]}
    </Badge>
  );
}

export function ToneBadge({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return <Badge className={cn(toneClass[tone], className)}>{children}</Badge>;
}

export function Money({
  cents,
  className,
  strong,
}: {
  cents: number | null | undefined;
  className?: string;
  strong?: boolean;
}) {
  return (
    <span
      className={cn(
        "tabular whitespace-nowrap",
        strong && "font-semibold",
        className,
      )}
    >
      {money(cents)}
    </span>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
  icon: Icon,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: Tone;
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const body = (
    <div className="flex h-full flex-col rounded-2xl bg-card p-5 shadow-[var(--shadow-card)] transition-colors">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{label}</span>
        {Icon && (
          <span
            className={cn(
              "grid size-9 place-items-center rounded-[18px_18px_7px_7px]",
              tone ? toneClass[tone] : "bg-muted",
            )}
          >
            <Icon className="size-4" aria-hidden />
          </span>
        )}
      </div>
      <div className="mt-1 text-3xl font-extrabold tracking-tight tabular">
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded-2xl transition-transform hover:-translate-y-0.5">
      {body}
    </Link>
  ) : (
    body
  );
}

export function KeyValues({
  items,
  className,
}: {
  items: [React.ReactNode, React.ReactNode][];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2",
        className,
      )}
    >
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 font-medium break-words">{v ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AddressBlock({
  a,
}: {
  a?: {
    recipient?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    label?: string;
  } | null;
}) {
  if (!a) return <span className="text-muted-foreground">–</span>;
  return (
    <address className="text-sm not-italic leading-relaxed">
      <span className="font-medium">{a.recipient}</span>
      <br />
      {a.street}
      <br />
      {a.postalCode} {a.city}
    </address>
  );
}

export function ProgressBar({
  value,
  tone = "primary",
  label,
}: {
  value: number;
  tone?: "primary" | "warning" | "danger";
  label: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const color =
    tone === "danger"
      ? "bg-destructive"
      : tone === "warning"
        ? "bg-warning"
        : "bg-primary";
  return (
    <div
      className="h-2.5 w-full overflow-hidden rounded-[5px] bg-muted"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div
        className={cn("h-full rounded-[5px] transition-all", color)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
