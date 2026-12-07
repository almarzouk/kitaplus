<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Domain\FeeCalculator;
use PHPUnit\Framework\TestCase;

final class FeeCalculatorTest extends TestCase
{
    private FeeCalculator $calc;

    protected function setUp(): void
    {
        $this->calc = new FeeCalculator([
            FeeCalculator::key('C', 35, 'ue3') => 11900,
            FeeCalculator::key('C', 35, 'u3') => 17800,
            FeeCalculator::key('C', 45, 'ue3') => 15200,
            FeeCalculator::key('A', 35, 'ue3') => 0,
        ], 50, 100);
    }

    public function testAgeBandIsDecidedOnFirstOfMonth(): void
    {
        self::assertSame('u3', FeeCalculator::ageBand('2023-12-02', '2026-12-01'));
        self::assertSame('ue3', FeeCalculator::ageBand('2023-12-01', '2026-12-01'));
    }

    public function testFullMonthWithoutDiscount(): void
    {
        $fee = $this->calc->monthly('2026-11', 'C', 35, '2021-05-10', 0, '2024-08-01', null);
        self::assertSame(11900, $fee['amount']->cents);
        self::assertSame(0, $fee['discount_percent']);
        self::assertSame('ue3', $fee['age_band']);
    }

    public function testU3ChildPaysU3Amount(): void
    {
        $fee = $this->calc->monthly('2026-11', 'C', 35, '2025-01-10', 0, '2026-02-01', null);
        self::assertSame(17800, $fee['amount']->cents);
    }

    public function testSiblingDiscountIsCapped(): void
    {
        self::assertSame(0, $this->calc->siblingDiscount(0));
        self::assertSame(50, $this->calc->siblingDiscount(1));
        self::assertSame(100, $this->calc->siblingDiscount(2));
        self::assertSame(100, $this->calc->siblingDiscount(5));
        $fee = $this->calc->monthly('2026-11', 'C', 45, '2022-01-01', 1, '2024-08-01', null);
        self::assertSame(7600, $fee['amount']->cents);
    }

    public function testSiblingRanksOldestFirstWithStableTieBreak(): void
    {
        self::assertSame([7 => 0, 3 => 1, 9 => 2], FeeCalculator::siblingRanks([3 => '2022-04-01', 7 => '2020-01-01', 9 => '2024-06-30']));
        self::assertSame([2 => 0, 5 => 1], FeeCalculator::siblingRanks([5 => '2022-04-01', 2 => '2022-04-01']));
    }

    public function testProRataForStartInsideMonth(): void
    {
        // 16 of 30 days in November: 11900 * 16 / 30 = 6346.67 → 6347
        $fee = $this->calc->monthly('2026-11', 'C', 35, '2021-05-10', 0, '2026-11-15', null);
        self::assertSame(16, $fee['days']);
        self::assertSame(6347, $fee['amount']->cents);
    }

    public function testProRataForEndInsideMonth(): void
    {
        $fee = $this->calc->monthly('2026-11', 'C', 35, '2021-05-10', 0, '2024-08-01', '2026-11-10');
        self::assertSame(10, $fee['days']);
        self::assertSame(3967, $fee['amount']->cents);
    }

    public function testContractOutsideMonthCostsNothing(): void
    {
        $fee = $this->calc->monthly('2026-11', 'C', 35, '2021-05-10', 0, '2027-01-01', null);
        self::assertTrue($fee['amount']->isZero());
    }

    public function testLowestBracketIsFree(): void
    {
        self::assertTrue($this->calc->monthly('2026-11', 'A', 35, '2021-05-10', 0, '2024-08-01', null)['amount']->isZero());
    }

    public function testMissingBracketIsReported(): void
    {
        $this->expectException(\DomainException::class);
        $this->calc->monthly('2026-11', 'F', 25, '2021-05-10', 0, '2024-08-01', null);
    }
}
