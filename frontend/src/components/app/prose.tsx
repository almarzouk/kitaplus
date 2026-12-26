export function Prose({ title, updated, children }: { title: string; updated?: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 pt-4 pb-14">
      <div className="page-head">
        <h1 className="text-[34px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[46px]">{title}</h1>
        {updated && <p className="mt-2 font-medium text-sky-ink">Stand: {updated}</p>}
      </div>
      <div className="space-y-6 rounded-[22px] bg-card p-6 text-base shadow-[var(--shadow-card)] sm:p-9 leading-relaxed [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc ">
        {children}
      </div>
    </article>
  );
}
