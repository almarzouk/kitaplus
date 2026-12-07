<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use DateTimeImmutable;
use DateTimeZone;

/**
 * Business time source. Stored timestamps are UTC; calendar decisions
 * (today, meal cut-off, month) use Europe/Berlin.
 */
class Clock
{
    public const TZ = 'Europe/Berlin';

    private ?DateTimeImmutable $frozen = null;

    public function now(): DateTimeImmutable
    {
        return $this->frozen ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
    }

    public function local(): DateTimeImmutable
    {
        return $this->now()->setTimezone(new DateTimeZone(self::TZ));
    }

    public function today(): string
    {
        return $this->local()->format('Y-m-d');
    }

    /** UTC timestamp for DB storage. */
    public function stamp(): string
    {
        return $this->now()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }

    /** Test helper: freeze time at a Berlin-local moment. */
    public function freeze(string $berlinLocal): void
    {
        $this->frozen = (new DateTimeImmutable($berlinLocal, new DateTimeZone(self::TZ)))->setTimezone(new DateTimeZone('UTC'));
    }

    public function unfreeze(): void
    {
        $this->frozen = null;
    }

    public static function berlinToUtc(string $local): string
    {
        return (new DateTimeImmutable($local, new DateTimeZone(self::TZ)))
            ->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
}
