"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Reiter, deren Auswahl in der URL steht (?tab=…), damit Links und „Zurück“ funktionieren */
export function useTab(tabs: readonly string[], key = "tab") {
  const sp = useSearchParams();
  const t = sp.get(key);
  return t && tabs.includes(t) ? t : tabs[0]!;
}

export function UrlTabs({ tabs, current, param = "tab", className }: { tabs: { value: string; label: string; count?: number }[]; current: string; param?: string; className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Tabs" className={cn("mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-2xl bg-card p-1.5 shadow-[var(--shadow-card)]", className)}>
      {tabs.map((t, i) => (
        <Link
          key={t.value}
          href={i === 0 ? pathname : `${pathname}?${param}=${t.value}`}
          aria-current={t.value === current ? "page" : undefined}
          scroll={false}
          className={cn(
            "rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors",
            t.value === current ? "bg-ink text-white" : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {t.label}
          {t.count != null && <span className="ml-1.5 text-xs tabular">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
