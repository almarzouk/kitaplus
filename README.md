# KitaPlus

Verwaltungssoftware für Kindertagesstätten in Deutschland: Anwesenheit, Gruppen, Elternkommunikation, Einverständnisse, Speiseplan, Dienstplan mit Betreuungsschlüssel, Warteliste, Betreuungsverträge, Elternbeiträge mit SEPA-Lastschrift und eine Eltern-App. Oberfläche auf Deutsch, Englisch als zweite Sprache.

> **Demo-Umgebung, keine echten Daten.** Alle Personen, Kinder, Adressen und Bankdaten sind frei erfunden. Der Träger „Kinderwelt Rheinland gGmbH“ ist fiktiv.

| Leitung (Desktop) | Eltern-App (Mobil) |
| --- | --- |
| ![Übersicht der Kita-Leitung](docs/screenshots/leitung-uebersicht-desktop.png) | ![Startseite der Eltern-App](docs/screenshots/eltern-start-mobile.png) |

Weitere Ansichten: [Anwesenheit (Tablet-Ansicht für Erzieher)](docs/screenshots/erzieher-anwesenheit-desktop.png) · [Berichte des Trägers](docs/screenshots/traeger-berichte-desktop.png) · [Beiträge und SEPA](docs/screenshots/verwaltung-beitraege-desktop.png) · [Speiseplan der Eltern](docs/screenshots/eltern-essen-mobile.png) · [Plattform-Übersicht](docs/screenshots/plattform-desktop.png) · [Startseite](docs/screenshots/start-mobile.png)

## Funktionen

| Bereich | Inhalt |
| --- | --- |
| Startseiten | Jede Rolle startet mit einem Bild aus den laufenden Daten: Kinder und Fachkräfte je Stunde für Leitung und Träger, der Gruppentag für Erzieher, Beiträge je Monat für die Verwaltung, der Tag der eigenen Kinder für Eltern. Filter stehen in der Adresse, jedes Diagramm gibt es auch als Tabelle |
| Tagesgeschäft | Ein- und Auschecken mit Abholberechtigung, Krankmeldungen der Eltern, Gruppen, Kinderakten mit Kontakten, Gesundheit (Masernschutz, Allergien) und Entwicklungsdokumentation |
| Kommunikation | Nachrichten zwischen Eltern und Team, Mitteilungen mit Lesebestätigung, Termine mit iCal-Export, Einverständnisse (Fotos, Ausflüge) mit Erinnerungen |
| Verpflegung | Wochenspeiseplan mit Allergenkennzeichnung, Essensbestellung durch Eltern mit Bestellschluss, Küchenliste, Essensgeld je Kind |
| Personal | Dienstplan, Abwesenheiten, Prüfung des Betreuungsschlüssels je Gruppe mit Vorschlägen für Springerkräfte |
| Verwaltung | Online-Voranmeldung, Warteliste mit gewichteten Kriterien, Platzangebot und Umwandlung in Vertrag, Verträge mit Stundenänderung und Kündigung (PDF), Beitragsläufe nach Einkommensstufen mit Geschwisterermäßigung, SEPA-XML (pain.008), Rücklastschriften, Jahresbescheinigungen |
| Träger und Plattform | Mehrere Einrichtungen, Benutzerverwaltung, Berichte zu Belegung und Anwesenheit, Audit-Protokoll, Plattform-Administration über mehrere Träger |
| DSGVO | Datenexport (Art. 15/20) und Löschung (Art. 17) je Kind, automatische Löschfristen nach Austritt, IP-Adressen nur gekürzt im Protokoll, keine externen Dienste |

## Rollen und Demo-Konten

Alle Demo-Konten verwenden das Passwort **`KitaPlus-Demo!`** und sind **schreibgeschützt**: Das Backend lehnt jede Änderung mit `403 demo-read-only` ab. Die Demo-Daten werden jede Nacht um **3:40 Uhr** (Europe/Berlin) neu aufgebaut.

| Rolle | E-Mail | Sieht |
| --- | --- | --- |
| Träger-Admin | `demo-traeger@kitaplus.example` | alle Einrichtungen des Trägers, Benutzer, Beiträge, Berichte |
| Kita-Leitung | `demo-leitung@kitaplus.example` | die eigene Einrichtung inkl. Warteliste, Verträge, Dienstplan |
| Erzieherin | `demo-erzieher@kitaplus.example` | Anwesenheit und Kinder der eigenen Gruppen, keine Beiträge |
| Verwaltung | `demo-verwaltung@kitaplus.example` | Verträge, Beiträge, SEPA, keine Gesundheitsdaten |
| Eltern | `demo-eltern@kitaplus.example` | nur die eigenen Kinder (Eltern-App) |
| Plattform-Admin | `demo-superadmin@kitaplus.example` | Träger und Benutzer der gesamten Plattform |

Die Berechtigungen sind im Backend als Rechte je Rolle hinterlegt (`api/src/Auth/Role.php`) und werden zusätzlich auf Einrichtungs- und Gruppenebene geprüft. Die Oberfläche blendet nur aus, was das Backend ohnehin verweigert.

## Technik

| Teil | Technik |
| --- | --- |
| API | PHP 8.4, Slim 4, PHP-DI, PDO (SQLite oder MySQL 8.4), eigene Migrationen, OpenAPI 3.1 ([`docs/openapi.json`](docs/openapi.json)) |
| Web | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, TanStack Query, selbst gehostete Schrift (Figtree) |
| Sicherheit | httpOnly-Cookies (Access- und Refresh-Token mit Rotation), CSRF-Token, Argon2id, Rate-Limits, Idempotency-Keys für Zahlungsläufe, Fehler nach RFC 9457 |
| Qualität | PHPUnit (Unit- und Integrationstests auf SQLite und MySQL), PHPStan, PHP-CS-Fixer, ESLint, Playwright mit axe-core (WCAG 2.1 AA), Gitleaks |
| Betrieb | Docker (FrankenPHP, Next.js standalone), Scheduler-Container für Hintergrundaufgaben und den nächtlichen Demo-Reset, SQLite-Backup per `VACUUM INTO` |

```
kitaplus/
├── api/            Slim-4-API: src/Modules/* (je Fachbereich Controller + Service), Migrationen, Seeder, Tests
├── frontend/       Next.js: src/app/(public), /app (Team), /eltern (Eltern-App), /plattform; e2e/ (Playwright)
├── deploy/         Compose-Override für den Server, Caddy-Beispiel, Backup-Skript
└── docs/           OpenAPI, Datenschutz-Dokumentation, Screenshots
```

## Lokal starten

Voraussetzungen: PHP 8.4 mit `pdo_sqlite`, Composer, Node.js 22.

```bash
cd api
composer install
cp .env.example .env        # alle CHANGE_ME ersetzen, lokal COOKIE_SECURE=false und APP_ENV=local
php bin/console migrate
php bin/console seed
php -S 127.0.0.1:8640 -t public public/router.php
```

```bash
cd frontend
npm ci
npm run dev                 # http://localhost:3640
```

Mit Docker: `api/.env` anlegen und `docker compose up -d --build` ausführen. Die Web-Oberfläche läuft dann auf `http://localhost:3640`.

Konsolenbefehle der API: `migrate`, `migrate:fresh`, `seed`, `demo:reset`, `jobs:run`, `schedule`, `openapi [datei]`.

## Tests

```bash
cd api
vendor/bin/phpunit          # Unit + Integration auf SQLite
composer stan               # PHPStan
composer cs                 # Code-Stil
```

Für MySQL: `TEST_DB_DRIVER=mysql` sowie `TEST_DB_HOST`, `TEST_DB_PORT`, `TEST_DB_NAME`, `TEST_DB_USER`, `TEST_DB_PASSWORD` setzen.

```bash
cd frontend
npm run typecheck && npm run lint
npx playwright test --project=desktop
```

Die Playwright-Tests prüfen jede Rolle (Menü, alle erreichbaren Seiten, axe ohne Verstöße), verweigerte Zugriffe (Erzieherin auf Beiträge, Eltern auf fremde Kinder, Schreibzugriff mit Demo-Konto, Zugriff ohne Anmeldung) und den Kernablauf (Abmeldung durch Eltern, Übergabe an eine abholberechtigte Person). Der Kernablauf braucht `E2E_PRIVATE_PASSWORD` (das `ADMIN_SEED_PASSWORD` der lokalen Instanz). Screenshots: `npx playwright test --project=screenshots`.

Die GitHub-Actions-Pipeline führt alle Prüfungen aus, baut beide Docker-Images und scannt das Repository mit Gitleaks.

## Betrieb

- `docker compose -f docker-compose.yml -f deploy/docker-compose.server.yml up -d --build` startet API, Scheduler und Web hinter einem Reverse Proxy (Beispiel: [`deploy/kitaplus.caddy.example`](deploy/kitaplus.caddy.example)).
- Hinter einem Proxy `TRUSTED_PROXIES=private` setzen, damit Rate-Limits und das Protokoll die echte (gekürzte) Client-IP verwenden.
- `NEXT_PUBLIC_DEMO_MODE=true` beim Build zeigt den Demo-Hinweis und die Demo-Konten auf der Anmeldeseite.
- Tägliche Sicherung: `deploy/backup.sh <verzeichnis>` (hält 14 Tage vor).

## Datenschutz und Barrierefreiheit

Siehe [`docs/datenschutz.md`](docs/datenschutz.md). Kurz: keine Tracker, keine externen Schriften oder CDNs, Cookies nur technisch notwendig, Gesundheitsdaten nur für berechtigte Rollen, Löschfristen und Auskunft eingebaut. Die Oberfläche ist mit Tastatur bedienbar, hat sichtbaren Fokus, ausreichende Kontraste und wird automatisch mit axe-core gegen WCAG 2.1 AA geprüft.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
