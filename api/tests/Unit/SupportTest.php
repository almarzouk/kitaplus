<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Csv;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Http\Support\Validator;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Config;
use PHPUnit\Framework\TestCase;

final class SupportTest extends TestCase
{
    public function testIbanValidationAndMasking(): void
    {
        $iban = Iban::german('37040044', '532013000');
        self::assertSame('DE89370400440532013000', $iban);
        self::assertTrue(Iban::isValid('de89 3704 0044 0532 0130 00'));
        self::assertFalse(Iban::isValid('DE89370400440532013001'));
        self::assertFalse(Iban::isValid('not an iban'));
        self::assertStringEndsWith('3000', Iban::mask($iban));
        self::assertStringNotContainsString('37040044', Iban::mask($iban));
    }

    public function testValidatorWhitelistsAndCasts(): void
    {
        $clean = Validator::validate(
            ['name' => '  Mäuse ', 'capacity' => '12', 'active' => 'true', 'is_admin' => true],
            ['name' => 'required|string|max:80', 'capacity' => 'required|int|min:1', 'active' => 'bool'],
        );
        self::assertSame(['name' => 'Mäuse', 'capacity' => 12, 'active' => true], $clean);
    }

    public function testValidatorCollectsErrorsPerField(): void
    {
        try {
            Validator::validate(['email' => 'x', 'day' => '2026-02-30'], ['email' => 'required|email', 'day' => 'date', 'name' => 'required']);
            self::fail('expected validation error');
        } catch (ApiException $e) {
            self::assertSame(422, $e->status);
            self::assertSame(['email', 'day', 'name'], array_keys($e->errors));
        }
    }

    public function testCsvNeutralisesFormulas(): void
    {
        self::assertSame("'=HYPERLINK(\"x\")", Csv::cell('=HYPERLINK("x")'));
        self::assertSame("'@SUM(A1)", Csv::cell('@SUM(A1)'));
        self::assertSame('Müller', Csv::cell('Müller'));
        $csv = Csv::build(['Name', 'Wert'], [['Anna; B', 3]]);
        self::assertStringStartsWith("\u{FEFF}", $csv);
        self::assertStringContainsString('"Anna; B";3', $csv);
    }

    public function testIpAnonymisation(): void
    {
        self::assertSame('203.0.113.0', Audit::anonymizeIp('203.0.113.77'));
        self::assertSame('2001:db8:85a3::', Audit::anonymizeIp('2001:db8:85a3:8d3:1319:8a2e:370:7348'));
        self::assertNull(Audit::anonymizeIp('garbage'));
    }

    public function testConfigRejectsWeakSecretAndUnknownDriver(): void
    {
        try {
            Config::fromArray(['APP_ENV' => 'production', 'APP_SECRET' => 'short', 'DB_DRIVER' => 'sqlite']);
            self::fail('weak secret accepted');
        } catch (\RuntimeException) {
        }
        $this->expectException(\RuntimeException::class);
        Config::fromArray(['APP_SECRET' => str_repeat('a', 40), 'DB_DRIVER' => 'postgres']);
    }
}
