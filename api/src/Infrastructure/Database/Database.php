<?php

declare(strict_types=1);

namespace KitaPlus\Infrastructure\Database;

use PDO;
use PDOStatement;
use Throwable;

/**
 * Thin PDO wrapper. Every query goes through prepared statements; table and
 * column names passed to the helper methods are checked against a strict
 * identifier pattern so they can never carry user input into SQL.
 */
final class Database
{
    private int $transactionDepth = 0;

    public function __construct(private readonly PDO $pdo)
    {
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
        if ($this->driver() === 'sqlite') {
            $this->pdo->exec('PRAGMA foreign_keys = ON');
        }
    }

    /** @param array<string, mixed> $options */
    public static function connect(string $driver, array $options): self
    {
        if ($driver === 'sqlite') {
            $pdo = new PDO('sqlite:' . $options['path']);
            $pdo->exec('PRAGMA journal_mode = WAL');
            $pdo->exec('PRAGMA busy_timeout = 5000');

            return new self($pdo);
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $options['host'],
            (int) ($options['port'] ?? 3306),
            $options['name'],
        );
        $pdo = new PDO($dsn, $options['user'], $options['password'], [
            \Pdo\Mysql::ATTR_INIT_COMMAND => "SET time_zone = '+00:00', sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO'",
        ]);

        return new self($pdo);
    }

    public function driver(): string
    {
        return (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * @param array<string|int, mixed> $params
     * @return list<array<string, mixed>>
     */
    public function all(string $sql, array $params = []): array
    {
        /** @var list<array<string, mixed>> $rows */
        $rows = $this->run($sql, $params)->fetchAll();

        return $rows;
    }

    /**
     * @param array<string|int, mixed> $params
     * @return array<string, mixed>|null
     */
    public function one(string $sql, array $params = []): ?array
    {
        $row = $this->run($sql, $params)->fetch();

        return $row === false ? null : $row;
    }

    /** @param array<string|int, mixed> $params */
    public function value(string $sql, array $params = []): mixed
    {
        $value = $this->run($sql, $params)->fetchColumn();

        return $value === false ? null : $value;
    }

    /** @param array<string|int, mixed> $params */
    public function execute(string $sql, array $params = []): int
    {
        return $this->run($sql, $params)->rowCount();
    }

    /** @param array<string, mixed> $data */
    public function insert(string $table, array $data): int
    {
        self::assertIdentifier($table);
        $columns = array_keys($data);
        array_walk($columns, [self::class, 'assertIdentifier']);
        $sql = sprintf(
            'INSERT INTO %s (%s) VALUES (%s)',
            $table,
            implode(', ', $columns),
            implode(', ', array_fill(0, count($columns), '?')),
        );
        $this->run($sql, array_values(array_map([self::class, 'normalize'], $data)));

        return (int) $this->pdo->lastInsertId();
    }

    /**
     * Multi-row insert used by the seeder; chunks rows to stay below
     * placeholder limits of both engines.
     *
     * @param list<array<string, mixed>> $rows
     */
    public function insertMany(string $table, array $rows, int $chunk = 200): void
    {
        if ($rows === []) {
            return;
        }
        self::assertIdentifier($table);
        $columns = array_keys($rows[0]);
        array_walk($columns, [self::class, 'assertIdentifier']);
        $placeholder = '(' . implode(', ', array_fill(0, count($columns), '?')) . ')';
        foreach (array_chunk($rows, $chunk) as $part) {
            $sql = sprintf(
                'INSERT INTO %s (%s) VALUES %s',
                $table,
                implode(', ', $columns),
                implode(', ', array_fill(0, count($part), $placeholder)),
            );
            $params = [];
            foreach ($part as $row) {
                foreach ($columns as $column) {
                    $params[] = self::normalize($row[$column] ?? null);
                }
            }
            $this->run($sql, $params);
        }
    }

    /**
     * @param array<string, mixed> $data
     * @param array<string, mixed> $where
     */
    public function update(string $table, array $data, array $where): int
    {
        self::assertIdentifier($table);
        if ($data === [] || $where === []) {
            return 0;
        }
        $set = [];
        $params = [];
        foreach ($data as $column => $value) {
            self::assertIdentifier($column);
            $set[] = $column . ' = ?';
            $params[] = self::normalize($value);
        }
        $conditions = [];
        foreach ($where as $column => $value) {
            self::assertIdentifier($column);
            $conditions[] = $column . ' = ?';
            $params[] = self::normalize($value);
        }

        return $this->execute(
            sprintf('UPDATE %s SET %s WHERE %s', $table, implode(', ', $set), implode(' AND ', $conditions)),
            $params,
        );
    }

    /** @param array<string, mixed> $where */
    public function delete(string $table, array $where): int
    {
        self::assertIdentifier($table);
        $conditions = [];
        $params = [];
        foreach ($where as $column => $value) {
            self::assertIdentifier($column);
            $conditions[] = $column . ' = ?';
            $params[] = $value;
        }

        return $this->execute(sprintf('DELETE FROM %s WHERE %s', $table, implode(' AND ', $conditions)), $params);
    }

    /**
     * Runs the callback inside a transaction. Nested calls join the outer
     * transaction so services can compose without caring who opened it.
     *
     * @template T
     * @param callable(): T $callback
     * @return T
     */
    public function transaction(callable $callback): mixed
    {
        if ($this->transactionDepth > 0) {
            $this->transactionDepth++;
            try {
                return $callback();
            } finally {
                $this->transactionDepth--;
            }
        }

        $this->pdo->beginTransaction();
        $this->transactionDepth = 1;
        try {
            $result = $callback();
            $this->pdo->commit();

            return $result;
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        } finally {
            $this->transactionDepth = 0;
        }
    }

    /**
     * Builds "IN (?, ?, ?)" for a list of values. An empty list yields a
     * condition that never matches instead of invalid SQL.
     *
     * @param list<int|string> $values
     * @return array{0: string, 1: list<int|string>}
     */
    public static function in(string $column, array $values): array
    {
        self::assertIdentifier(str_replace('.', '_', $column));
        if ($values === []) {
            return ['1 = 0', []];
        }

        return [$column . ' IN (' . implode(', ', array_fill(0, count($values), '?')) . ')', array_values($values)];
    }

    /** @param array<string|int, mixed> $params */
    private function run(string $sql, array $params): PDOStatement
    {
        $statement = $this->pdo->prepare($sql);
        foreach ($params as $key => $value) {
            $type = match (true) {
                is_int($value) => PDO::PARAM_INT,
                is_bool($value) => PDO::PARAM_INT,
                $value === null => PDO::PARAM_NULL,
                default => PDO::PARAM_STR,
            };
            $statement->bindValue(is_int($key) ? $key + 1 : $key, is_bool($value) ? (int) $value : $value, $type);
        }
        $statement->execute();

        return $statement;
    }

    private static function normalize(mixed $value): mixed
    {
        if (is_bool($value)) {
            return (int) $value;
        }
        if (is_array($value)) {
            return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        }
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d H:i:s');
        }

        return $value;
    }

    public static function assertIdentifier(string $name): void
    {
        if (preg_match('/^[a-z_][a-z0-9_]*$/', $name) !== 1) {
            throw new \InvalidArgumentException('Invalid SQL identifier: ' . $name);
        }
    }
}
