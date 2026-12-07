<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

final class Iban
{
    public static function normalize(string $iban): string
    {
        return strtoupper(preg_replace('/\s+/', '', $iban) ?? '');
    }

    public static function isValid(string $iban): bool
    {
        $iban = self::normalize($iban);
        if (preg_match('/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/', $iban) !== 1) {
            return false;
        }
        if (str_starts_with($iban, 'DE') && strlen($iban) !== 22) {
            return false;
        }

        return self::mod97(substr($iban, 4) . substr($iban, 0, 4)) === 1;
    }

    /** Builds a valid German test IBAN from bank code and account number. */
    public static function german(string $bankCode, string $account): string
    {
        $bban = str_pad($bankCode, 8, '0', STR_PAD_LEFT) . str_pad($account, 10, '0', STR_PAD_LEFT);
        $check = 98 - self::mod97($bban . '131400');

        return 'DE' . str_pad((string) $check, 2, '0', STR_PAD_LEFT) . $bban;
    }

    public static function mask(string $iban): string
    {
        $iban = self::normalize($iban);

        return substr($iban, 0, 4) . ' **** **** ' . substr($iban, -4);
    }

    private static function mod97(string $input): int
    {
        $numeric = '';
        foreach (str_split($input) as $char) {
            $numeric .= ctype_alpha($char) ? (string) (ord($char) - 55) : $char;
        }
        $remainder = 0;
        foreach (str_split($numeric, 7) as $part) {
            $remainder = (int) ($remainder . $part) % 97;
        }

        return $remainder;
    }
}
