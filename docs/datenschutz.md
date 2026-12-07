# Datenschutz in KitaPlus (technische Dokumentation)

Dieses Dokument beschreibt, wie KitaPlus personenbezogene Daten nach DSGVO und BDSG verarbeitet. Es ersetzt keine Datenschutzerklärung des Trägers und kein Verzeichnis von Verarbeitungstätigkeiten, liefert aber die technischen Angaben dafür.

## Verarbeitete Daten

| Kategorie | Beispiele | Zugriff |
| --- | --- | --- |
| Stammdaten Kind | Name, Geburtsdatum, Anschrift, Gruppe | Team der Einrichtung, Eltern des Kindes |
| Gesundheitsdaten (Art. 9 DSGVO) | Allergien, Hinweise, Nachweis Masernschutz | nur Leitung und Erzieher der Einrichtung (`health.read`), Details nur Leitung (`health.full`) |
| Kontakte | Sorgeberechtigte, Abholberechtigte, Notfallkontakte | Team der Einrichtung |
| Anwesenheit und Entwicklung | Ein- und Auschecken, Beobachtungen, Gesprächsprotokolle | Team der Einrichtung, Eltern nur eigene Kinder |
| Vertrags- und Zahlungsdaten | Betreuungsumfang, Beitragsstufe, IBAN, SEPA-Mandat | Leitung (Verträge), Verwaltung und Träger (Beiträge); Erzieher sehen keine Beiträge |
| Kommunikation | Nachrichten, Lesebestätigungen, Einverständnisse | Beteiligte |
| Konten | E-Mail, Rolle, Passwort-Hash (Argon2id) | Träger-Admin, Plattform-Admin |
| Protokoll | Aktion, Zeitpunkt, Benutzer, gekürzte IP-Adresse | Leitung, Träger, Plattform |

## Grundsätze im Code

- **Datenminimierung:** Rechte werden je Rolle vergeben (`api/src/Auth/Role.php`) und je Einrichtung bzw. Gruppe geprüft (`api/src/Auth/AccessPolicy.php`). Listen liefern nur die Felder, die die Ansicht braucht.
- **IP-Adressen:** werden nur gekürzt gespeichert (IPv4 ohne letztes Oktett, IPv6 auf /48), nie vollständig in Protokolldetails (`api/src/Support/Audit.php`, Test `testAuditLogNeverStoresTheFullIpAddress`).
- **Cookies:** ausschließlich technisch notwendige Cookies, daher kein Cookie-Banner:
  - `kp_at` Zugriffstoken, httpOnly, 15 Minuten
  - `kp_rt` Erneuerungstoken, httpOnly, 14 Tage, wird bei jeder Nutzung rotiert; Wiederverwendung sperrt die ganze Sitzung
  - `kp_csrf` CSRF-Schutz, 14 Tage
  - `kp_lang` gewählte Sprache, 1 Jahr
- **Keine Dritten:** keine Analyse- oder Tracking-Dienste, keine externen Schriften, Skripte oder CDNs (geprüft im Playwright-Test „keine externen Ressourcen“). E-Mails werden in der Demo nicht versendet.
- **Auskunft und Datenübertragbarkeit (Art. 15, 20):** Export aller Daten eines Kindes als JSON für Leitung und Sorgeberechtigte.
- **Löschung (Art. 17):** Löschen eines Kindes auf Anfrage; automatische Löschung nach Austritt plus `RETENTION_YEARS_AFTER_EXIT` Jahren durch `jobs:run`. Beitragspositionen bleiben wegen der Aufbewahrungspflicht (§ 147 AO) erhalten, verweisen aber nur noch auf das pseudonymisierte Kind; nicht mehr verknüpfte Sorgeberechtigte und ihre Konten werden anonymisiert und gesperrt.
- **Einwilligungen:** Foto- und Ausflugseinwilligungen werden je Kind mit Zeitpunkt gespeichert und sind widerrufbar.
- **Protokollierung:** sicherheitsrelevante Vorgänge (Anmeldung, Export, Löschung, Zahlungsläufe, Rechteänderungen) werden revisionssicher protokolliert.
- **Sicherheit der Verarbeitung (Art. 32):** Argon2id, Rate-Limits für Anmeldung und öffentliche Formulare, CSRF-Schutz, strikte Sicherheitsheader, HTTPS-only-Cookies in Produktion, Demo-Konten im Backend schreibgeschützt.

## Demo-Betrieb

Die öffentliche Demo enthält ausschließlich erfundene Daten. Sie wird jede Nacht um 3:40 Uhr (Europe/Berlin) vollständig gelöscht und neu erzeugt. Eingaben in der Online-Voranmeldung der Demo werden dabei ebenfalls gelöscht.
