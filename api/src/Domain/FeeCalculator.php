<?php

declare(strict_types=1);

namespace KitaPlus\Domain;

use DateTimeImmutable;

/**
 * Pure monthly fee calculation. No database access, fully unit tested.
 *
 * Rules (all amounts configurable in the fee table):
 * - Base amount from (income bracket, weekly hours, age band). The age band
 *   is "u3" when the child is younger than three on the first of the month.
 * - Sibling discount: the oldest child with a running contract pays the full
 *   amount, each further child gets percent × rank, capped at max percent.
 * - Partial months (start or end inside the month) are charged pro rata by
 *   calendar days.
 */
final class FeeCalculator
{
    /**
     * @param array<string, int> $brackets key "bracket|hours|band" => cents
     */
    public function __construct(
        private readonly array $brackets,
        private readonly int $siblingDiscountPercent,
        private readonly int $siblingDiscountMaxPercent,
    ) {}

    public static function key(string $bracket, int $hours, string $ageBand): string
    {
        return $bracket . '|' . $hours . '|' . $ageBand;
    }

    public static function ageBand(string $birthDate, string $monthStart): string
    {
        $age = (new DateTimeImmutable($birthDate))->diff(new DateTimeImmutable($monthStart))->y;

        return $age < 3 ? 'u3' : 'ue3';
    }

    public function baseAmount(string $bracket, int $weeklyHours, string $ageBand): Money
    {
        $key = self::key($bracket, $weeklyHours, $ageBand);
        if (!isset($this->brackets[$key])) {
            throw new \DomainException(sprintf('Keine Beitragsstufe für %s / %d Std. / %s hinterlegt.', $bracket, $weeklyHours, $ageBand));
        }

        return Money::cents($this->brackets[$key]);
    }

    public function siblingDiscount(int $siblingRank): int
    {
        if ($siblingRank <= 0) {
            return 0;
        }

        return min($this->siblingDiscountPercent * $siblingRank, $this->siblingDiscountMaxPercent);
    }

    /**
     * @param string $period YYYY-MM
     * @return array{amount: Money, base: Money, discount_percent: int, days: int, days_in_month: int, age_band: string}
     */
    public function monthly(
        string $period,
        string $bracket,
        int $weeklyHours,
        string $birthDate,
        int $siblingRank,
        string $contractStart,
        ?string $contractEnd,
    ): array {
        $monthStart = $period . '-01';
        $monthEnd = (new DateTimeImmutable($monthStart))->modify('last day of this month')->format('Y-m-d');
        $from = max($monthStart, $contractStart);
        $to = $contractEnd === null ? $monthEnd : min($monthEnd, $contractEnd);
        $daysInMonth = (int) substr($monthEnd, 8, 2);
        $ageBand = self::ageBand($birthDate, $monthStart);
        $base = $this->baseAmount($bracket, $weeklyHours, $ageBand);
        if ($to < $from) {
            return ['amount' => Money::zero(), 'base' => $base, 'discount_percent' => 0, 'days' => 0, 'days_in_month' => $daysInMonth, 'age_band' => $ageBand];
        }
        $days = (new DateTimeImmutable($from))->diff(new DateTimeImmutable($to))->days + 1;
        $discount = $this->siblingDiscount($siblingRank);
        $amount = $base->discountPercent($discount);
        if ($days < $daysInMonth) {
            // Pro rata, half-up rounding to the cent.
            $amount = Money::cents(intdiv($amount->cents * $days * 2 + $daysInMonth, $daysInMonth * 2));
        }

        return ['amount' => $amount, 'base' => $base, 'discount_percent' => $discount, 'days' => $days, 'days_in_month' => $daysInMonth, 'age_band' => $ageBand];
    }

    /**
     * Sibling rank by birth date (oldest = 0) within one family.
     *
     * @param array<int, string> $childBirthDates childId => birth date
     * @return array<int, int> childId => rank
     */
    public static function siblingRanks(array $childBirthDates): array
    {
        $sorted = $childBirthDates;
        uksort($sorted, static fn(int $a, int $b): int => [$childBirthDates[$a], $a] <=> [$childBirthDates[$b], $b]);
        $ranks = [];
        $rank = 0;
        foreach (array_keys($sorted) as $id) {
            $ranks[$id] = $rank++;
        }

        return $ranks;
    }
}
