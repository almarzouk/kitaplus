import { PublicFooter, PublicHeader } from "@/components/app/public-chrome";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-sky flex min-h-[calc(100dvh-var(--banner-h))] flex-col overflow-x-clip">
      <PublicHeader />
      <main id="inhalt" className="flex-1">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
