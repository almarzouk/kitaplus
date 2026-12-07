import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "Impressum" };

export default function Impressum() {
  return (
    <Prose title="Impressum">
      <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
        Dies ist ein Demonstrationsprojekt. Der Träger „Kinderwelt Rheinland gGmbH“, alle Kitas, Kinder, Familien und Mitarbeitenden sind frei erfunden.
        <br />
        This is a demonstration project. All organisations and people are fictitious.
      </p>
      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        Kinderwelt Rheinland gGmbH (fiktiv)
        <br />
        Aachener Straße 120
        <br />
        50674 Köln
      </p>
      <p>
        Vertreten durch die Geschäftsführung: Dr. Ulrike Brenner (fiktiv)
        <br />
        Registergericht: Amtsgericht Köln, HRB 000000 (fiktiv)
      </p>
      <h2>Kontakt</h2>
      <p>E-Mail: kontakt@kitaplus.example</p>
      <h2>Verantwortlich für das Portfolio-Projekt</h2>
      <p>Portfolio-Projekt zur Softwareentwicklung. Der Quellcode ist öffentlich auf GitHub einsehbar; Kontaktangaben stehen im dortigen Profil.</p>
      <h2>Haftung für Inhalte</h2>
      <p>Die Inhalte dieser Demo dienen ausschließlich der Vorführung. Es werden keine Betreuungsverträge geschlossen und keine Zahlungen eingezogen.</p>
    </Prose>
  );
}
