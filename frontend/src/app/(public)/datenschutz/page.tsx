import type { Metadata } from "next";
import { Prose } from "@/components/app/prose";

export const metadata: Metadata = { title: "Datenschutz" };

export default function Datenschutz() {
  return (
    <Prose title="Datenschutzerklärung" updated="07.12.2026">
      <p className="rounded-xl bg-info-soft p-4 text-sm text-info">
        Diese Demo enthält ausschließlich erfundene Daten. Bitte geben Sie im Voranmeldeformular keine echten Daten ein.
      </p>
      <h2>1. Verantwortlicher</h2>
      <p>Verantwortlich im Sinne der DSGVO ist der Träger der Einrichtung (siehe Impressum). In dieser Demo ist das die fiktive Kinderwelt Rheinland gGmbH.</p>
      <h2>2. Welche Daten verarbeitet werden</h2>
      <ul>
        <li>Stammdaten von Kindern und Sorgeberechtigten, Betreuungsverträge und Buchungszeiten (Art. 6 Abs. 1 lit. b DSGVO).</li>
        <li>Anwesenheit, Abholberechtigungen und Notfallkontakte zur Erfüllung der Aufsichtspflicht (Art. 6 Abs. 1 lit. c und e DSGVO).</li>
        <li>
          Gesundheitsangaben wie Allergien nur, soweit für die Betreuung nötig (Art. 9 Abs. 2 lit. b und h DSGVO). Zum Masernschutz nach § 20 IfSG wird nur der Status mit Datum
          gespeichert, kein Dokument.
        </li>
        <li>Beitragsdaten und SEPA-Mandate zur Abrechnung (Art. 6 Abs. 1 lit. b und c DSGVO, § 147 AO).</li>
        <li>Fotos und Ausflüge nur mit Einwilligung, die jederzeit widerrufen werden kann (Art. 6 Abs. 1 lit. a DSGVO).</li>
      </ul>
      <h2>3. Zugriff nach dem Need-to-know-Prinzip</h2>
      <p>
        Eltern sehen nur ihre eigenen Kinder, pädagogische Fachkräfte nur die Kinder ihrer Gruppe, Leitungen nur ihre Einrichtung. Medizinische Details sind der Leitung vorbehalten.
        Jeder Zugriff auf sensible Daten wird protokolliert; IP-Adressen werden dabei gekürzt.
      </p>
      <h2>4. Speicherdauer</h2>
      <p>
        Nach Vertragsende werden Kinder archiviert und nach Ablauf der Aufbewahrungsfrist automatisch gelöscht bzw. pseudonymisiert. Buchhaltungsbelege bleiben wegen
        gesetzlicher Aufbewahrungspflichten erhalten, verweisen dann aber nur noch auf ein pseudonymisiertes Kind.
      </p>
      <h2>5. Cookies und Tracking</h2>
      <p>
        Es werden nur technisch notwendige Cookies gesetzt: die Anmeldung (httpOnly), ein Schutz gegen Cross-Site-Request-Forgery sowie Ihre Sprach- und Einrichtungswahl. Es gibt
        kein Tracking, keine Analyse-Dienste und keine externen Schriftarten oder Skripte.
      </p>
      <h2>6. Ihre Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch sowie das Recht auf Beschwerde bei einer
        Aufsichtsbehörde, in Nordrhein-Westfalen bei der Landesbeauftragten für Datenschutz und Informationsfreiheit NRW. Die Kita-Leitung kann Ihnen einen Datenexport aller zu
        Ihrem Kind gespeicherten Daten aushändigen.
      </p>
    </Prose>
  );
}
