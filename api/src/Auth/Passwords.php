<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

/**
 * Argon2id with the OWASP recommended minimum parameters
 * (19 MiB memory, 2 iterations, 1 thread).
 */
final class Passwords
{
    public const OPTIONS = ['memory_cost' => 19456, 'time_cost' => 2, 'threads' => 1];

    /** Pre-computed hash of a random value, verified for unknown users to keep timing constant. */
    public const DUMMY = '$argon2id$v=19$m=19456,t=2,p=1$CArQY/gkwnKRJ3nOJKeLhw$jwYefSaXBQ/tWKyEJAzWAu1v4gxSQ8Dw8j5A96ORojs';

    public static function hash(string $password): string
    {
        return password_hash($password, PASSWORD_ARGON2ID, self::OPTIONS);
    }

    public static function verify(string $password, string $hash): bool
    {
        return password_verify($password, $hash);
    }

    public static function needsRehash(string $hash): bool
    {
        return password_needs_rehash($hash, PASSWORD_ARGON2ID, self::OPTIONS);
    }
}
