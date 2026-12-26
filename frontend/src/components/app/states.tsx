"use client";

import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, Inbox, Lock, RotateCw } from "lucide-react";
import { BrandMark } from "./brand";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LoadingState({ rows = 5, className }: { rows?: number; className?: string }) {
  const t = useT();
  return (
    <div className={cn("space-y-3", className)} role="status" aria-live="polite">
      <span className="sr-only">{t("Wird geladen …", "Loading …")}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-xl" style={{ opacity: 1 - i * 0.12 }} />
      ))}
    </div>
  );
}

/** Ganze Seite, solange die Sitzung geprüft wird: schon im Himmel, damit nichts umspringt. */
export function CurtainState() {
  const t = useT();
  return (
    <div className="page-sky grid min-h-[calc(100dvh-var(--banner-h))] place-items-center bg-sky" role="status" aria-live="polite">
      <span className="sr-only">{t("Wird geladen …", "Loading …")}</span>
      <BrandMark className="size-16" />
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  icon: Icon = Inbox,
  action,
  className,
}: {
  title?: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
}) {
  const t = useT();
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl bg-card px-6 py-10 text-center", className)}>
      <div className="mb-4 grid h-16 w-14 place-items-center rounded-[28px_28px_9px_9px] bg-primary-soft">
        <Icon className="size-6 text-primary" aria-hidden />
      </div>
      <p className="font-medium">{title ?? t("Noch keine Einträge", "No entries yet")}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ForbiddenState({ hint }: { hint?: string }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center rounded-2xl bg-card px-6 py-12 text-center shadow-[var(--shadow-card)]" role="alert">
      <div className="mb-4 grid h-16 w-14 place-items-center rounded-[28px_28px_9px_9px] bg-sun">
        <Lock className="size-6 text-ink" aria-hidden />
      </div>
      <p className="font-medium">{t("Kein Zugriff", "No access")}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        {hint ?? t("Für diesen Bereich fehlt Ihrer Rolle die Berechtigung. Wenden Sie sich bei Bedarf an Ihre Administration.", "Your role is not allowed to see this area. Contact your administrator if you need access.")}
      </p>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT();
  const e = error instanceof ApiError ? error : null;
  if (e?.forbidden) return <ForbiddenState hint={e.message} />;
  if (e?.status === 404)
    return <EmptyState title={t("Nicht gefunden", "Not found")} hint={t("Der Eintrag existiert nicht oder gehört nicht zu Ihrem Konto.", "The entry does not exist or does not belong to your account.")} />;
  return (
    <div role="alert" className="flex flex-col items-center rounded-2xl bg-destructive-soft px-6 py-10 text-center">
      <AlertTriangle className="mb-3 size-6 text-destructive" aria-hidden />
      <p className="font-medium">{e?.message ?? t("Die Daten konnten nicht geladen werden.", "The data could not be loaded.")}</p>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("Bitte versuchen Sie es erneut. Besteht das Problem weiter, melden Sie sich beim Support.", "Please try again. If the problem persists, contact support.")}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RotateCw /> {t("Erneut versuchen", "Try again")}
        </Button>
      )}
    </div>
  );
}

/** Rendert die vier Zustände (laden, Fehler/403, leer, Daten) einer Abfrage einheitlich. */
export function QueryView<T>({
  query,
  children,
  empty,
  isEmpty,
  loading,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => React.ReactNode;
  empty?: React.ReactNode;
  isEmpty?: (data: T) => boolean;
  loading?: React.ReactNode;
}) {
  if (query.isPending) return <>{loading ?? <LoadingState />}</>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const data = query.data as T;
  const emptyCheck =
    isEmpty ??
    ((d: T) =>
      Array.isArray(d) ? d.length === 0 : d && typeof d === "object" && "items" in d ? (d as { items: unknown[] }).items.length === 0 : false);
  if (emptyCheck(data)) return <>{empty ?? <EmptyState />}</>;
  return <>{children(data)}</>;
}
