<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Domain\Money;
use PHPUnit\Framework\TestCase;

final class MoneyTest extends TestCase
{
    public function testArithmeticStaysInCents(): void
    {
        $sum = Money::cents(1999)->add(Money::cents(1))->subtract(Money::cents(500))->multiply(3);
        self::assertSame(4500, $sum->cents);
    }

    public function testDiscountRoundsHalfUp(): void
    {
        self::assertSame(5050, Money::cents(10100)->discountPercent(50)->cents);
        // The discount (66.5 ct) is rounded up in favour of the parents.
        self::assertSame(66, Money::cents(133)->discountPercent(50)->cents);
        self::assertSame(0, Money::cents(12345)->discountPercent(100)->cents);
        self::assertSame(12345, Money::cents(12345)->discountPercent(0)->cents);
    }

    public function testGermanFormatting(): void
    {
        self::assertSame('1.234,50 €', Money::cents(123450)->format());
        self::assertSame('0,05 €', Money::cents(5)->format());
        self::assertSame('1234.50', Money::cents(123450)->toDecimalString());
    }
}
