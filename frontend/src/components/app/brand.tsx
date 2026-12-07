import { cn } from "@/lib/utils";

/** Wortbildmarke: ein Haus mit Sonne, in den Markenfarben */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("shrink-0", className)} aria-hidden>
      <rect width="40" height="40" rx="11" fill="#3653a3" />
      <circle cx="28.5" cy="12" r="4.5" fill="#f6c44f" />
      <path d="M9 21.5 19 13l10 8.5V30a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 9 30v-8.5Z" fill="#fff" />
      <path d="M16.5 31.5v-6a2.5 2.5 0 0 1 5 0v6" fill="#e7774f" />
    </svg>
  );
}

export function BrandName({ className, onDark }: { className?: string; onDark?: boolean }) {
  return (
    <span className={cn("font-extrabold tracking-tight", className)}>
      Kita<span className={onDark ? "text-[#f2a07f]" : "text-[#b9461d]"}>Plus</span>
    </span>
  );
}
