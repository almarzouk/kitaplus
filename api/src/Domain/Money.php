<?php

declare(strict_types=1);

namespace KitaPlus\Domain;

use InvalidArgumentException;

/**
 * Amount in euro cents. Integer arithmetic only, no floats.
 */
final class Money
{
    private function __construct(public readonly int $cents) {}

    public static function cents(int $cents): self
    {
        return new self($cents);
    }

    public static function zero(): self
    {
        return new self(0);
    }

    public function add(self $other): self
    {
        return new self($this->cents + $other->cents);
    }

    public function subtract(self $other): self
    {
        return new self($this->cents - $other->cents);
    }

    public function multiply(int $factor): self
    {
        return new self($this->cents * $factor);
    }

    /** Applies a percentage discount with commercial rounding (half up). */
    public function discountPercent(int $percent): self
    {
        if ($percent < 0 || $percent > 100) {
            throw new InvalidArgumentException('Discount must be between 0 and 100 percent');
        }
        $discount = intdiv($this->cents * $percent * 2 + 100, 200);

        return new self($this->cents - $discount);
    }

    public function isZero(): bool
    {
        return $this->cents === 0;
    }

    public function equals(self $other): bool
    {
        return $this->cents === $other->cents;
    }

    /** "1234.50" as required by SEPA XML. */
    public function toDecimalString(): string
    {
        $sign = $this->cents < 0 ? '-' : '';
        $abs = abs($this->cents);

        return sprintf('%s%d.%02d', $sign, intdiv($abs, 100), $abs % 100);
    }

    /** "1.234,50 €" (de-DE). */
    public function format(): string
    {
        $sign = $this->cents < 0 ? '-' : '';
        $abs = abs($this->cents);

        return $sign . number_format(intdiv($abs, 100), 0, ',', '.') . ',' . sprintf('%02d', $abs % 100) . ' €';
    }
}
