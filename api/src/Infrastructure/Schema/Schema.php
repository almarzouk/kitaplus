<?php

declare(strict_types=1);

namespace KitaPlus\Infrastructure\Schema;

use KitaPlus\Infrastructure\Database\Database;

/**
 * Renders Blueprints to DDL for the active driver.
 */
final class Schema
{
    public function __construct(private readonly Database $db) {}

    /** @param callable(Blueprint): void $define */
    public function create(string $table, callable $define): void
    {
        Database::assertIdentifier($table);
        $blueprint = new Blueprint($table);
        $define($blueprint);
        foreach ($this->toSql($blueprint) as $statement) {
            $this->db->execute($statement);
        }
    }

    public function drop(string $table): void
    {
        Database::assertIdentifier($table);
        $this->db->execute('DROP TABLE IF EXISTS ' . $table);
    }

    /** @return list<string> */
    public function toSql(Blueprint $blueprint): array
    {
        $mysql = $this->db->driver() === 'mysql';
        $lines = [];
        foreach ($blueprint->columns as $column) {
            Database::assertIdentifier($column['name']);
            $lines[] = '  ' . $column['name'] . ' ' . $this->columnType($column, $mysql);
        }
        foreach ($blueprint->foreignKeys as $fk) {
            $lines[] = sprintf(
                '  FOREIGN KEY (%s) REFERENCES %s (id) ON DELETE %s',
                $fk['column'],
                $fk['table'],
                $fk['onDelete'],
            );
        }

        $suffix = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        $statements = [sprintf("CREATE TABLE %s (\n%s\n)%s", $blueprint->table, implode(",\n", $lines), $suffix)];

        foreach ($blueprint->indexes as $i => $index) {
            $name = sprintf('%s_%s_%s', $blueprint->table, implode('_', $index['columns']), $index['unique'] ? 'uq' : 'idx');
            if (strlen($name) > 60) {
                $name = $blueprint->table . '_' . $i . '_' . ($index['unique'] ? 'uq' : 'idx');
            }
            $statements[] = sprintf(
                'CREATE %sINDEX %s ON %s (%s)',
                $index['unique'] ? 'UNIQUE ' : '',
                $name,
                $blueprint->table,
                implode(', ', $index['columns']),
            );
        }

        return $statements;
    }

    /** @param array{name: string, type: string, nullable: bool, default: mixed, length: int|null, auto: bool} $column */
    private function columnType(array $column, bool $mysql): string
    {
        if ($column['type'] === 'id') {
            return $mysql ? 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        }

        $type = match ($column['type']) {
            'string' => $mysql ? sprintf('VARCHAR(%d)', $column['length'] ?? 191) : 'TEXT',
            'text' => 'TEXT',
            'longtext' => $mysql ? 'LONGTEXT' : 'TEXT',
            'integer' => $mysql ? 'INT' : 'INTEGER',
            'bigint' => $mysql ? 'BIGINT' : 'INTEGER',
            'boolean' => $mysql ? 'TINYINT(1)' : 'INTEGER',
            'date' => $mysql ? 'DATE' : 'TEXT',
            'time' => $mysql ? 'TIME' : 'TEXT',
            'datetime' => $mysql ? 'DATETIME' : 'TEXT',
            'fk' => $mysql ? 'BIGINT UNSIGNED' : 'INTEGER',
            default => throw new \LogicException('Unknown column type ' . $column['type']),
        };

        $type .= $column['nullable'] ? ' NULL' : ' NOT NULL';
        if ($column['default'] !== null) {
            $default = $column['default'];
            $type .= ' DEFAULT ' . (is_bool($default) ? (int) $default : (is_int($default) ? $default : $this->db->pdo()->quote((string) $default)));
        }

        return $type;
    }
}
