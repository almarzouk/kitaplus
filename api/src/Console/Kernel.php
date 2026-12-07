<?php

declare(strict_types=1);

namespace KitaPlus\Console;

use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Infrastructure\Schema\Migrator;
use KitaPlus\Modules\Consents\ConsentService;
use KitaPlus\Modules\Privacy\PrivacyService;
use KitaPlus\Modules\Waitlist\WaitlistService;
use KitaPlus\Seed\DemoSeeder;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Config;
use Psr\Container\ContainerInterface;

/**
 * Minimal CLI: migrations, seeding, the nightly demo reset and scheduled jobs.
 */
final class Kernel
{
    public function __construct(private readonly ContainerInterface $container) {}

    /** @param list<string> $args */
    public function run(array $args): int
    {
        $command = $args[0] ?? 'help';
        try {
            return match ($command) {
                'migrate' => $this->migrate(false),
                'migrate:fresh' => $this->migrate(true),
                'seed' => $this->seed(),
                'demo:reset' => $this->demoReset(),
                'jobs:run' => $this->jobs(),
                'openapi' => $this->openapi($args[1] ?? null),
                'schedule' => $this->schedule(),
                default => $this->help(),
            };
        } catch (\Throwable $e) {
            fwrite(STDERR, sprintf("Fehler: %s (%s:%d)\n", $e->getMessage(), $e->getFile(), $e->getLine()));

            return 1;
        }
    }

    private function migrate(bool $fresh): int
    {
        $config = $this->container->get(Config::class);
        if ($fresh && $config->isProduction() && !$config->bool('DEMO_MODE')) {
            fwrite(STDERR, "migrate:fresh ist in Produktion ohne DEMO_MODE gesperrt.\n");

            return 1;
        }
        $migrator = new Migrator($this->container->get(Database::class), dirname(__DIR__, 2) . '/database/migrations');
        $applied = $fresh ? $migrator->fresh() : $migrator->migrate();
        echo $applied === [] ? "Keine offenen Migrationen.\n" : 'Angewendet: ' . implode(', ', $applied) . "\n";

        return 0;
    }

    private function seed(): int
    {
        $config = $this->container->get(Config::class);
        $seeder = new DemoSeeder(
            $this->container->get(Database::class),
            $this->container->get(Clock::class),
            (string) $config->get('DEMO_PASSWORD', 'KitaPlus-Demo!'),
            (string) $config->get('ADMIN_SEED_PASSWORD', bin2hex(random_bytes(12))),
        );
        $stats = $seeder->run();
        foreach ($stats as $table => $count) {
            printf("%-24s %6d\n", $table, $count);
        }

        return 0;
    }

    /** Nightly: rebuild the demo database from scratch (only in demo mode). */
    private function demoReset(): int
    {
        $config = $this->container->get(Config::class);
        if (!$config->bool('DEMO_MODE')) {
            fwrite(STDERR, "demo:reset ist nur mit DEMO_MODE=true erlaubt.\n");

            return 1;
        }
        $this->migrate(true);

        return $this->seed();
    }

    private function jobs(): int
    {
        $db = $this->container->get(Database::class);
        $clock = $this->container->get(Clock::class);
        $expired = $this->container->get(WaitlistService::class)->expireOffers();
        $erased = $this->container->get(PrivacyService::class)->runRetention();
        $reminders = 0;
        // Consent reminders once a day from 07:00 Berlin time (guarded, so repeated runs send nothing twice).
        $startOfDay = $clock->local()->setTime(0, 0)->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $alreadySent = $db->one("SELECT id FROM notifications WHERE type = 'consent_reminder' AND created_at >= ?", [$startOfDay]) !== null;
        if ((int) $clock->local()->format('G') >= 7 && !$alreadySent) {
            $reminders = $this->container->get(ConsentService::class)->sendReminders();
        }
        // Queued e-mails: there is no SMTP in the demo, so they are marked as sent.
        $mails = $db->execute("UPDATE jobs SET status = 'done', attempts = attempts + 1, finished_at = ? WHERE status = 'pending' AND run_after <= ?", [$clock->stamp(), $clock->stamp()]);
        $db->execute('DELETE FROM refresh_tokens WHERE expires_at < ?', [$clock->stamp()]);
        $db->execute('DELETE FROM idempotency_keys WHERE created_at < ?', [$clock->now()->modify('-2 days')->format('Y-m-d H:i:s')]);
        $db->execute('DELETE FROM rate_limits WHERE window_start < ?', [$clock->now()->modify('-1 day')->format('Y-m-d H:i:s')]);
        printf("Angebote abgelaufen: %d, gelöscht (Aufbewahrung): %d, Erinnerungen: %d, E-Mails: %d\n", $expired, $erased, $reminders, $mails);

        return 0;
    }

    /**
     * Long-running scheduler for containers (no system cron needed):
     * jobs:run every 15 minutes, demo:reset daily at DEMO_RESET_AT (Berlin time, default 03:40).
     */
    private function schedule(): int
    {
        $config = $this->container->get(Config::class);
        $clock = $this->container->get(Clock::class);
        $resetAt = (string) $config->get('DEMO_RESET_AT', '03:40');
        echo "Scheduler gestartet (Demo-Reset {$resetAt} Europe/Berlin).\n";
        $lastReset = null;
        while (true) { // @phpstan-ignore while.alwaysTrue (daemon loop)
            $now = $clock->local();
            if ($config->bool('DEMO_MODE') && $now->format('H:i') === $resetAt && $lastReset !== $now->format('Y-m-d')) {
                $lastReset = $now->format('Y-m-d');
                echo $now->format('c') . " demo:reset\n";
                $this->demoReset();
            }
            if ((int) $now->format('i') % 15 === 0) {
                echo $now->format('c') . ' ';
                $this->jobs();
            }
            sleep(60 - (int) $clock->now()->format('s'));
        }
    }

    private function openapi(?string $target): int
    {
        $json = (new OpenApiGenerator(dirname(__DIR__, 2) . '/config/routes.php'))->generate();
        if ($target === null) {
            echo $json;
        } else {
            file_put_contents($target, $json);
            echo "OpenAPI geschrieben: {$target}\n";
        }

        return 0;
    }

    private function help(): int
    {
        echo <<<TXT
        KitaPlus Konsole

          migrate         Offene Migrationen anwenden
          migrate:fresh   Alle Tabellen löschen und neu anlegen (nur Entwicklung/Demo)
          seed            Demo-Daten erzeugen (fiktiv, feste Zufallssaat)
          demo:reset      migrate:fresh + seed (nächtlich per Cron, nur DEMO_MODE)
          jobs:run        Hintergrundaufgaben (Angebotsfristen, Löschfristen, Erinnerungen)
          openapi [file]  OpenAPI-Dokument aus der Routentabelle erzeugen
          schedule        Dauerprozess: jobs:run alle 15 Min., demo:reset täglich (DEMO_RESET_AT)

        TXT;

        return 0;
    }
}
