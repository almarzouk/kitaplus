<?php

declare(strict_types=1);

namespace KitaPlus\Infrastructure\Schema;

/**
 * Engine-neutral table definition. Migrations describe tables once and the
 * Schema class renders DDL for MySQL 8 (production) or SQLite (fast local
 * tests). Only the column types the project needs are supported.
 */
final class Blueprint
{
    /** @var list<array{name: string, type: string, nullable: bool, default: mixed, length: int|null, auto: bool}> */
    public array $columns = [];

    /** @var list<array{column: string, table: string, onDelete: string}> */
    public array $foreignKeys = [];

    /** @var list<array{columns: list<string>, unique: bool}> */
    public array $indexes = [];

    public function __construct(public readonly string $table) {}

    public function id(): self
    {
        return $this->add('id', 'id');
    }

    public function string(string $name, int $length = 191): self
    {
        return $this->add($name, 'string', $length);
    }

    public function text(string $name): self
    {
        return $this->add($name, 'text');
    }

    public function integer(string $name): self
    {
        return $this->add($name, 'integer');
    }

    /** Money in cents. */
    public function bigInteger(string $name): self
    {
        return $this->add($name, 'bigint');
    }

    public function boolean(string $name): self
    {
        return $this->add($name, 'boolean');
    }

    public function date(string $name): self
    {
        return $this->add($name, 'date');
    }

    public function time(string $name): self
    {
        return $this->add($name, 'time');
    }

    public function dateTime(string $name): self
    {
        return $this->add($name, 'datetime');
    }

    public function longText(string $name): self
    {
        return $this->add($name, 'longtext');
    }

    public function foreign(string $column, string $table, string $onDelete = 'CASCADE'): self
    {
        $this->add($column, 'fk');
        $this->foreignKeys[] = ['column' => $column, 'table' => $table, 'onDelete' => $onDelete];

        return $this;
    }

    public function timestamps(): self
    {
        $this->dateTime('created_at');
        $this->dateTime('updated_at')->nullable();

        return $this;
    }

    public function nullable(): self
    {
        $last = array_key_last($this->columns);
        $this->columns[$last]['nullable'] = true;

        return $this;
    }

    public function default(mixed $value): self
    {
        $last = array_key_last($this->columns);
        $this->columns[$last]['default'] = $value;

        return $this;
    }

    /** @param list<string> $columns */
    public function index(array $columns): self
    {
        $this->indexes[] = ['columns' => $columns, 'unique' => false];

        return $this;
    }

    /** @param list<string> $columns */
    public function unique(array $columns): self
    {
        $this->indexes[] = ['columns' => $columns, 'unique' => true];

        return $this;
    }

    private function add(string $name, string $type, ?int $length = null): self
    {
        $this->columns[] = [
            'name' => $name,
            'type' => $type,
            'nullable' => false,
            'default' => null,
            'length' => $length,
            'auto' => $type === 'id',
        ];

        return $this;
    }
}
