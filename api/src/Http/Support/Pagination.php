<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

use KitaPlus\Infrastructure\Database\Database;

/**
 * Shared list contract: ?page=1&per_page=25&sort=-created_at&q=search.
 * Sort columns are whitelisted by each query.
 */
final class Pagination
{
    private function __construct(
        public readonly int $page,
        public readonly int $perPage,
        public readonly ?string $sort,
        public readonly bool $desc,
        public readonly ?string $q,
    ) {}

    /** @param array<string, mixed> $query */
    public static function fromQuery(array $query): self
    {
        $page = max(1, (int) ($query['page'] ?? 1));
        $perPage = min(100, max(1, (int) ($query['per_page'] ?? 25)));
        $sort = isset($query['sort']) && is_string($query['sort']) && $query['sort'] !== '' ? $query['sort'] : null;
        $desc = $sort !== null && str_starts_with($sort, '-');
        $q = isset($query['q']) && is_string($query['q']) && trim($query['q']) !== '' ? mb_substr(trim($query['q']), 0, 100) : null;

        return new self($page, $perPage, $sort === null ? null : ltrim($sort, '-'), $desc, $q);
    }

    public function offset(): int
    {
        return ($this->page - 1) * $this->perPage;
    }

    /** @param array<string, string> $allowed api name => SQL expression */
    public function orderBy(array $allowed, string $default): string
    {
        if ($this->sort !== null && isset($allowed[$this->sort])) {
            return $allowed[$this->sort] . ($this->desc ? ' DESC' : ' ASC');
        }

        return $default;
    }

    /** Pattern for "col LIKE ? ESCAPE '!'". */
    public function like(): ?string
    {
        if ($this->q === null) {
            return null;
        }

        // Use "!" as escape character: works identically on MySQL and SQLite.
        return '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $this->q) . '%';
    }

    /**
     * Runs COUNT + paged SELECT for a FROM/WHERE fragment.
     *
     * @param list<int|string> $params
     * @return array{0: list<array<string, mixed>>, 1: int}
     */
    public function run(Database $db, string $select, string $fromWhere, array $params, string $orderBy): array
    {
        $total = (int) $db->value('SELECT COUNT(*) ' . $fromWhere, $params);
        $rows = $db->all(
            sprintf('SELECT %s %s ORDER BY %s LIMIT %d OFFSET %d', $select, $fromWhere, $orderBy, $this->perPage, $this->offset()),
            $params,
        );

        return [$rows, $total];
    }
}
