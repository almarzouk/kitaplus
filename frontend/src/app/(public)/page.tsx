"use client";

import Link from "next/link";
import { DemoBlocks, useSignIn } from "@/components/landing/demo-blocks";
import { PlayDay } from "@/components/landing/play-day";
import { FeeSteps, PickupGate, WaitingPoints } from "@/components/landing/samples";
import { Button } from "@/components/ui/button";
import { SkyStage } from "@/components/world/sky";
import { useT } from "@/lib/i18n";

function Entry() {
  const t = useT();
  const { signIn, error, pending } = useSignIn();
  return (
    <>
      <DemoBlocks onPick={signIn} pending={pending} />
      {error && (
        <p role="alert" className="mt-3 inline-block rounded-xl bg-white px-4 py-2 font-semibold text-destructive">
          {error}
        </p>
      )}
      <p className="mt-3 text-[15px] font-medium text-sky-ink">{t("Ein Klick öffnet die Demo mit erfundenen Daten. Demo-Konten können nichts verändern.", "One click opens the demo with made-up data. Demo accounts cannot change anything.")}</p>
    </>
  );
}

export default function Landing() {
  const t = useT();
  const more = [
    [t("Eltern-App", "Parent app"), t("Krankmeldung, Nachrichten mit Lesebestätigung, Einverständnisse und Rechnungen.", "Sick notes, messages with read receipts, consents and invoices.")],
    [t("Lastschrift", "Direct debit"), t("Beitragslauf mit Vorabankündigung, SEPA-Datei und Rücklastschriften.", "Fee run with advance notice, SEPA file and returned debits.")],
    [t("Speiseplan", "Meals"), t("Wochenplan mit Allergenen, Bestellung bis zur Stichzeit, Liste für die Küche.", "Weekly menu with allergens, orders until the cut-off, list for the kitchen.")],
    [t("Entwicklung", "Development"), t("Beobachtungen und Gespräche, sichtbar nur für die, die das Kind betreuen.", "Observations and meetings, visible only to those who look after the child.")],
    [t("Datenschutz", "Data protection"), t("Rechte bis zur einzelnen Gruppe, Löschfristen und ein Protokoll jeder Änderung.", "Rights down to a single group, deletion periods and a log of every change.")],
    [t("Zwei Sprachen", "Two languages"), t("Jede Seite auf Deutsch und Englisch, bedienbar auch nur mit der Tastatur.", "Every page in German and English, usable with the keyboard alone.")],
  ];
  return (
    <>
      <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6">
        <SkyStage>
          <div className="grid items-end gap-x-12 gap-y-4 pt-4 lg:grid-cols-[1.45fr_1fr] lg:pt-3">
            <h1 className="text-[46px] leading-[0.95] font-extrabold tracking-[-0.045em] text-balance sm:text-[68px] lg:text-[88px]">{t("Genug Hände zu jeder Stunde", "Enough hands at every hour")}</h1>
            <p className="max-w-md text-lg font-medium text-balance text-sky-ink lg:pb-2 lg:text-xl">{t("KitaPlus zeigt der Leitung, wann im Haus jemand fehlt, und dem Team, wer da ist und wer abholen darf.", "KitaPlus shows managers when someone is missing, and the team who is in and who may pick up.")}</p>
          </div>
          <div className="mt-6 lg:mt-7">
            <Entry />
          </div>
          <div className="mt-12 lg:mt-10">
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-2">
              <h2 className="max-w-2xl text-3xl leading-tight font-extrabold tracking-[-0.03em] sm:text-[42px]">{t("Paula ist heute krank", "Paula is ill today")}</h2>
              <p className="max-w-md font-medium text-balance text-sky-ink">{t("Holen Sie Ersatz, tippen Sie auf andere Namen und ziehen Sie die Sonne durch den Tag. Haus und Namen sind ein Beispiel.", "Find cover, tap other names and drag the sun through the day. The house and names are an example.")}</p>
            </div>
            <PlayDay />
          </div>
        </SkyStage>

        <section className="sheet mt-6 p-6 sm:p-10">
          <PickupGate />
        </section>
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-[22px] bg-sun p-6 sm:p-8">
            <WaitingPoints />
          </section>
          <section className="sheet p-6 sm:p-8">
            <FeeSteps />
          </section>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t("Punkte, Stufen und Namen sind Beispielwerte aus der Demo. Jeder Träger stellt sie selbst ein.", "Points, levels and names are sample values from the demo. Every provider sets their own.")}</p>

        <section className="py-16 lg:py-24" aria-labelledby="mehr">
          <h2 id="mehr" className="text-3xl font-extrabold tracking-[-0.03em] sm:text-[42px]">
            {t("Was noch im Haus ist", "What else is in the house")}
          </h2>
          <dl className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {more.map(([k, v]) => (
              <div key={k}>
                <dt className="text-xl font-bold">{k}</dt>
                <dd className="mt-1.5 text-[17px] text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-12 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/login">{t("Zur Demo", "Open the demo")}</Link>
            </Button>
            <Button asChild size="lg" variant="sun">
              <Link href="/voranmeldung">{t("Kita-Platz anfragen", "Request a Kita place")}</Link>
            </Button>
          </div>
        </section>
      </div>
      <div className="footer-hill" aria-hidden />
    </>
  );
}
