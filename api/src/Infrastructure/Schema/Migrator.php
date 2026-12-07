<?php

declare(strict_types=1);

namespace KitaPlus\Infrastructure\Schema;

use KitaPlus\Infrastructure\Database\Database;

/**
 * Applies migration files from database/migrations in filename order.
 * Each file returns a callable(Schema): void.
 */
final class Migrator
{
    public function __construct(
        private readonly Database $db,
        private readonly string $directory,
    ) {}

    /** @return list<string> names of applied migrations */
    public function migrate(): array
    {
        $this->ensureTable();
        $done = array_column($this->db->all('SELECT name FROM schema_migrations'), 'name');
        $applied = [];
        foreach ($this->files() as $name => $path) {
            if (in_array($name, $done, true)) {
                continue;
            }
            /** @var callable(Schema): void $migration */
            $migration = require $path;
            // DDL auto-commits on MySQL, so migrations are not wrapped in a transaction.
            $migration(new Schema($this->db));
            $this->db->insert('schema_migrations', ['name' => $name, 'applied_at' => gmdate('Y-m-d H:i:s')]);
            $applied[] = $name;
        }

        return $applied;
    }

    /**
     * Drops every table and re-applies all migrations (dev, tests and demo reset only).
     * @return list<string>
     */
    public function fresh(): array
    {
        $this->dropAll();

        return $this->migrate();
    }

    public function dropAll(): void
    {
        if ($this->db->driver() === 'mysql') {
            $this->db->execute('SET FOREIGN_KEY_CHECKS = 0');
            foreach ($this->db->all('SHOW TABLES') as $row) {
                $table = (string) array_values($row)[0];
                Database::assertIdentifier($table);
                $this->db->execute('DROP TABLE IF EXISTS ' . $table);
            }
            $this->db->execute('SET FOREIGN_KEY_CHECKS = 1');

            return;
        }
        $this->db->execute('PRAGMA foreign_keys = OFF');
        foreach ($this->db->all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'") as $row) {
            Database::assertIdentifier((string) $row['name']);
            $this->db->execute('DROP TABLE IF EXISTS ' . $row['name']);
        }
        $this->db->execute('PRAGMA foreign_keys = ON');
    }

    private function ensureTable(): void
    {
        $exists = $this->db->driver() === 'mysql'
            ? $this->db->value("SHOW TABLES LIKE 'schema_migrations'")
            : $this->db->value("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'");
        if ($exists === null) {
            (new Schema($this->db))->create('schema_migrations', static function (Blueprint $t): void {
                $t->id();
                $t->string('name');
                $t->dateTime('applied_at');
                $t->unique(['name']);
            });
        }
    }

    /** @return array<string, string> */
    private function files(): array
    {
        $files = glob($this->directory . '/*.php') ?: [];
        sort($files);
        $result = [];
        foreach ($files as $file) {
            $result[basename($file, '.php')] = $file;
        }

        return $result;
    }
}
