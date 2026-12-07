<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Domain\WaitlistScorer;
use PHPUnit\Framework\TestCase;

final class WaitlistScorerTest extends TestCase
{
    private const POINTS = ['sibling' => 30, 'working' => 20, 'single_parent' => 25, 'local' => 15, 'age' => 10, 'waiting_time' => 2];

    /** @return array{sibling_in_facility: bool, both_parents_working: bool, single_parent: bool, lives_in_municipality: bool, child_birth_date: string, desired_start: string, created_at: string} */
    private function application(array $overrides = []): array
    {
        return $overrides + [
            'sibling_in_facility' => false,
            'both_parents_working' => false,
            'single_parent' => false,
            'lives_in_municipality' => false,
            'child_birth_date' => '2026-01-15',
            'desired_start' => '2026-08-01',
            'created_at' => '2026-12-01 10:00:00',
        ];
    }

    public function testNoCriteriaNoPoints(): void
    {
        self::assertSame(['score' => 0, 'breakdown' => []], (new WaitlistScorer(self::POINTS))->score($this->application(), '2026-12-07'));
    }

    public function testAllCriteriaAddUp(): void
    {
        $result = (new WaitlistScorer(self::POINTS))->score($this->application([
            'sibling_in_facility' => true,
            'both_parents_working' => true,
            'single_parent' => true,
            'lives_in_municipality' => true,
            'desired_start' => '2027-02-01',
            'created_at' => '2026-03-20 08:00:00',
        ]), '2026-12-07');
        // 8 full months waiting × 2 = 16
        self::assertSame(['sibling' => 30, 'working' => 20, 'single_parent' => 25, 'local' => 15, 'age' => 10, 'waiting_time' => 16], $result['breakdown']);
        self::assertSame(116, $result['score']);
    }

    public function testWaitingTimeIsCappedAtTwelveMonths(): void
    {
        $result = (new WaitlistScorer(['waiting_time' => 2]))->score($this->application(['created_at' => '2023-01-01 00:00:00']), '2026-12-07');
        self::assertSame(24, $result['score']);
    }

    public function testInactiveCriteriaAreIgnored(): void
    {
        $result = (new WaitlistScorer(['local' => 15]))->score($this->application(['sibling_in_facility' => true, 'lives_in_municipality' => true]), '2026-12-07');
        self::assertSame(['local' => 15], $result['breakdown']);
    }
}
