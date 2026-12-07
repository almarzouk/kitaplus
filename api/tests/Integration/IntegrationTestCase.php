<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Infrastructure\Schema\Migrator;
use KitaPlus\Seed\DemoSeeder;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Config;
use PHPUnit\Framework\TestCase;
use Psr\Http\Message\ResponseInterface;
use Slim\App;
use Slim\Psr7\Factory\ServerRequestFactory;
use Slim\Psr7\Factory\StreamFactory;

/**
 * Runs the real Slim application in-process against the seeded demo data.
 *
 * SQLite (default, local): the demo world is seeded once into a template
 * file and copied for every test, so each test starts from the same state.
 * MySQL (TEST_DB_DRIVER=mysql): the database is seeded once, copied into
 * snapshot tables on the server, and every table is restored from its
 * snapshot before each test.
 */
abstract class IntegrationTestCase extends TestCase
{
    public const NOW = '2026-12-07 10:30:00';
    public const DEMO_PASSWORD = 'KitaPlus-Demo!';
    public const PASSWORD = 'Test-Admin-Passwort-1';

    private static ?string $template = null;
    /** @var list<string>|null */
    private static ?array $mysqlTables = null;

    protected Database $db;
    protected Clock $clock;
    protected App $app;
    protected \Psr\Container\ContainerInterface $container;
    /** @var array<string, string> */
    protected array $cookies = [];
    protected ?string $csrf = null;
    /** @var array<string, string> */
    protected array $configOverrides = [];

    protected function setUp(): void
    {
        $this->clock = new Clock();
        $this->clock->freeze(self::NOW);
        $this->db = self::isMysql() ? $this->mysqlDatabase() : $this->sqliteDatabase();
        $this->boot();
    }

    protected function boot(): void
    {
        $config = Config::fromArray($this->configOverrides + [
            'APP_ENV' => 'testing',
            'APP_DEBUG' => 'false',
            'APP_SECRET' => 'test-secret-0123456789abcdef0123456789abcdef',
            'DB_DRIVER' => self::isMysql() ? 'mysql' : 'sqlite',
            'DB_HOST' => (string) getenv('TEST_DB_HOST') ?: '127.0.0.1',
            'DB_NAME' => 'kitaplus_test',
            'DB_USER' => 'x',
            'DB_PASSWORD' => 'unused-the-connection-is-injected',
            'COOKIE_SECURE' => 'true',
            'RATE_LIMIT_ENABLED' => 'false',
            'LOG_ENABLED' => 'false',
            'DEMO_MODE' => 'true',
        ]);
        $this->container = (require __DIR__ . '/../../bootstrap/container.php')($config, $this->db, $this->clock);
        $this->app = (require __DIR__ . '/../../bootstrap/app.php')($this->container);
        $this->cookies = [];
        $this->csrf = null;
    }

    protected static function isMysql(): bool
    {
        return getenv('TEST_DB_DRIVER') === 'mysql';
    }

    private function sqliteDatabase(): Database
    {
        if (self::$template === null) {
            $template = sys_get_temp_dir() . '/kitaplus-test-template-' . getmypid() . '.sqlite';
            @unlink($template);
            $db = Database::connect('sqlite', ['path' => $template]);
            self::seed($db, $this->clock);
            $db->pdo()->exec('PRAGMA wal_checkpoint(TRUNCATE)');
            $db->pdo()->exec('PRAGMA journal_mode = DELETE');
            unset($db);
            self::$template = $template;
            register_shutdown_function(static fn() => @unlink($template));
        }
        $copy = tempnam(sys_get_temp_dir(), 'kitaplus-test-');
        copy(self::$template, $copy);
        register_shutdown_function(static fn() => @unlink($copy));

        return Database::connect('sqlite', ['path' => $copy]);
    }

    private function mysqlDatabase(): Database
    {
        $db = Database::connect('mysql', [
            'host' => getenv('TEST_DB_HOST') ?: '127.0.0.1',
            'port' => (int) (getenv('TEST_DB_PORT') ?: 3306),
            'name' => getenv('TEST_DB_NAME') ?: 'kitaplus_test',
            'user' => getenv('TEST_DB_USER') ?: 'kitaplus',
            'password' => getenv('TEST_DB_PASSWORD') ?: '',
        ]);
        if (self::$mysqlTables === null) {
            self::seed($db, $this->clock);
            $tables = array_map(static fn(array $r): string => (string) array_values($r)[0], $db->all('SHOW TABLES'));
            foreach ($tables as $table) {
                Database::assertIdentifier($table);
                $db->execute("CREATE TABLE snap_{$table} LIKE {$table}");
                $db->execute("INSERT INTO snap_{$table} SELECT * FROM {$table}");
            }
            self::$mysqlTables = $tables;

            return $db;
        }
        $db->execute('SET FOREIGN_KEY_CHECKS = 0');
        foreach (self::$mysqlTables as $table) {
            $db->execute("TRUNCATE TABLE {$table}");
            $db->execute("INSERT INTO {$table} SELECT * FROM snap_{$table}");
        }
        $db->execute('SET FOREIGN_KEY_CHECKS = 1');

        return $db;
    }

    private static function seed(Database $db, Clock $clock): void
    {
        (new Migrator($db, __DIR__ . '/../../database/migrations'))->fresh();
        (new DemoSeeder($db, $clock, self::DEMO_PASSWORD, self::PASSWORD))->run();
    }

    // ---------------------------------------------------------------- HTTP

    /**
     * @param array<string, mixed>|null $body
     * @param array<string, string> $headers
     */
    protected function request(string $method, string $path, ?array $body = null, array $headers = []): ResponseInterface
    {
        $uri = str_starts_with($path, '/api') ? $path : '/api/v1' . $path;
        $request = (new ServerRequestFactory())->createServerRequest($method, 'https://kitaplus.test' . $uri, ['REMOTE_ADDR' => '203.0.113.10']);
        parse_str((string) parse_url($uri, PHP_URL_QUERY), $query);
        $request = $request->withQueryParams($query)->withCookieParams($this->cookies);
        if ($body !== null) {
            $request = $request->withHeader('Content-Type', 'application/json')
                ->withBody((new StreamFactory())->createStream(json_encode($body, JSON_THROW_ON_ERROR)));
        }
        if ($this->csrf !== null && !in_array($method, ['GET', 'HEAD'], true) && !array_key_exists('X-CSRF-Token', $headers)) {
            $request = $request->withHeader('X-CSRF-Token', $this->csrf);
        }
        foreach ($headers as $name => $value) {
            $request = $request->withHeader($name, $value);
        }
        $response = $this->app->handle($request);
        foreach ($response->getHeader('Set-Cookie') as $line) {
            [$pair] = explode(';', $line, 2);
            [$name, $value] = explode('=', $pair, 2);
            if ($value === '' || str_contains(strtolower($line), 'max-age=0')) {
                unset($this->cookies[$name]);
            } else {
                $this->cookies[$name] = urldecode($value);
            }
        }

        return $response;
    }

    /** @param array<string, mixed>|null $body */
    protected function get(string $path): ResponseInterface
    {
        return $this->request('GET', $path);
    }

    /** @param array<string, mixed>|null $body */
    protected function post(string $path, ?array $body = [], array $headers = []): ResponseInterface
    {
        return $this->request('POST', $path, $body, $headers);
    }

    protected function login(string $account, ?string $password = null): ResponseInterface
    {
        $this->cookies = [];
        $this->csrf = null;
        $password ??= str_starts_with($account, 'demo-') ? self::DEMO_PASSWORD : self::PASSWORD;
        $response = $this->post('/auth/login', ['email' => $account . '@kitaplus.example', 'password' => $password]);
        self::assertSame(200, $response->getStatusCode(), 'Login failed for ' . $account . ': ' . $response->getBody());
        $this->csrf = (string) $this->json($response)['csrf_token'];

        return $response;
    }

    /** @return array<string, mixed> */
    protected function json(ResponseInterface $response): array
    {
        $body = (string) $response->getBody();
        $data = json_decode($body, true);
        self::assertIsArray($data, 'Expected JSON, got: ' . substr($body, 0, 300));

        return $data;
    }

    protected function assertStatus(int $expected, ResponseInterface $response): void
    {
        self::assertSame($expected, $response->getStatusCode(), (string) $response->getBody());
    }

    protected function assertProblem(int $status, string $type, ResponseInterface $response): void
    {
        $this->assertStatus($status, $response);
        self::assertStringStartsWith('application/problem+json', $response->getHeaderLine('Content-Type'));
        self::assertStringEndsWith('/' . $type, (string) $this->json($response)['type']);
    }

    // ---------------------------------------------------------------- data

    protected function userId(string $account): int
    {
        return (int) $this->db->value('SELECT id FROM users WHERE email = ?', [$account . '@kitaplus.example']);
    }

    /** @return list<int> children of the given parent account */
    protected function childrenOf(string $account): array
    {
        return array_map('intval', array_column($this->db->all(
            'SELECT DISTINCT cg.child_id FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE g.user_id = ? ORDER BY cg.child_id',
            [$this->userId($account)],
        ), 'child_id'));
    }

    protected function childInFacility(int $facilityId, ?int $exceptGroup = null): int
    {
        return (int) $this->db->value(
            'SELECT c.id FROM children c JOIN group_assignments ga ON ga.child_id = c.id WHERE c.facility_id = ? AND ga.group_id <> ? ORDER BY c.id LIMIT 1',
            [$facilityId, $exceptGroup ?? 0],
        );
    }

    /** @return list<int> */
    protected function groupsOf(string $account): array
    {
        return array_map('intval', array_column($this->db->all('SELECT group_id FROM staff WHERE user_id = ? AND group_id IS NOT NULL', [$this->userId($account)]), 'group_id'));
    }
}
