import { PublicFooter, PublicHeader } from "@/components/app/public-chrome";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-var(--banner-h))] flex-col">
      <PublicHeader />
      <main id="inhalt" className="flex-1">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
