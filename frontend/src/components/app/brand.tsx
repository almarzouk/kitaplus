import { cn } from "@/lib/utils";

/** Wortbildmarke: ein Plus aus fünf Bauklötzen (Sonne, zwei Viertelkreise, Würfel, Tor) */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("shrink-0", className)} aria-hidden>
      <path d="M14 13V7a6 6 0 0 1 12 0v6z" fill="var(--sun)" />
      <path d="M13 14v12H1A12 12 0 0 1 13 14z" fill="var(--g-orange)" />
      <path d="M14 14h12v12H14z" fill="var(--ink)" />
      <path d="M27 14a12 12 0 0 1 12 12H27z" fill="var(--g-emerald)" />
      <path d="M14 27h12v12h-3v-5a3 3 0 0 0-6 0v5h-3z" fill="var(--primary)" />
    </svg>
  );
}

export function BrandName({ className }: { className?: string }) {
  return <span className={cn("font-extrabold tracking-tight text-ink", className)}>KitaPlus</span>;
}
