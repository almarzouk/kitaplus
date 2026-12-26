import "@fontsource-variable/figtree";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { DemoBanner } from "@/components/app/demo-banner";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: { default: "KitaPlus · Kita-Verwaltung", template: "%s · KitaPlus" },
  description: "Kita-Verwaltung für Träger, Leitungen, pädagogische Fachkräfte und Eltern.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#9ab6ff",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-dvh">
        <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:shadow">
          Zum Inhalt springen
        </a>
        <Providers>
          <DemoBanner />
          {children}
        </Providers>
      </body>
    </html>
  );
}
