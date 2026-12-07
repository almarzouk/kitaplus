<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Domain\RatioChecker;
use PHPUnit\Framework\TestCase;

final class RatioCheckerTest extends TestCase
{
    public function testRequiredStaffRoundsUp(): void
    {
        $checker = new RatioChecker(['u3' => 4, 'ue3' => 10]);
        self::assertSame(0, $checker->requiredStaff(0, 'u3'));
        self::assertSame(1, $checker->requiredStaff(4, 'u3'));
        self::assertSame(2, $checker->requiredStaff(5, 'u3'));
        self::assertSame(2, $checker->requiredStaff(20, 'ue3'));
        self::assertSame(3, $checker->requiredStaff(21, 'ue3'));
    }

    public function testUnknownBandWithoutMixedRuleFails(): void
    {
        $this->expectException(\DomainException::class);
        (new RatioChecker(['u3' => 4]))->requiredStaff(3, 'ue3');
    }

    public function testHourlySlotsDetectShortage(): void
    {
        $checker = new RatioChecker(['u3' => 4]);
        $shifts = [['start' => '07:00', 'end' => '14:00'], ['start' => '09:30', 'end' => '17:00']];
        $children = array_fill(0, 6, ['start' => '08:00', 'end' => '15:00']);
        $result = $checker->check($shifts, $children, 'u3', [7, 8, 9, 14, 15]);

        self::assertSame(['hour' => 7, 'children' => 0, 'staff' => 1, 'required' => 0, 'ok' => true], $result[0]);
        self::assertFalse($result[1]['ok'], '08–09: 6 children, only one educator');
        self::assertTrue($result[2]['ok'], '09–10: second educator starts 09:30');
        self::assertFalse($result[3]['ok'], '14–15: early shift has ended');
        self::assertSame(0, $result[4]['children']);
    }
}
