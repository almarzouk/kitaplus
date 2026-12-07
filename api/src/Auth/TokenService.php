<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

/**
 * Short-lived signed access tokens (HMAC-SHA256) and CSRF tokens bound to
 * the refresh-token family of the session.
 */
final class TokenService
{
    public const ACCESS_TTL = 900; // 15 minutes
    public const REFRESH_TTL = 1_209_600; // 14 days

    public function __construct(private readonly string $secret) {}

    public function issueAccess(int $userId, string $family, int $now): string
    {
        $payload = self::b64(json_encode(['sub' => $userId, 'fam' => $family, 'iat' => $now, 'exp' => $now + self::ACCESS_TTL], JSON_THROW_ON_ERROR));

        return $payload . '.' . $this->sign('access|' . $payload);
    }

    /** @return array{sub: int, fam: string, exp: int}|null */
    public function verifyAccess(string $token, int $now): ?array
    {
        $parts = explode('.', $token);
        if (count($parts) !== 2) {
            return null;
        }
        [$payload, $signature] = $parts;
        if (!hash_equals($this->sign('access|' . $payload), $signature)) {
            return null;
        }
        $data = json_decode(self::unb64($payload), true);
        if (!is_array($data) || !isset($data['sub'], $data['fam'], $data['exp']) || (int) $data['exp'] < $now) {
            return null;
        }

        return ['sub' => (int) $data['sub'], 'fam' => (string) $data['fam'], 'exp' => (int) $data['exp']];
    }

    public function csrfFor(string $family): string
    {
        return $this->sign('csrf|' . $family);
    }

    public function newOpaqueToken(): string
    {
        return self::b64(random_bytes(32));
    }

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    private function sign(string $data): string
    {
        return self::b64(hash_hmac('sha256', $data, $this->secret, true));
    }

    private static function b64(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private static function unb64(string $data): string
    {
        return (string) base64_decode(strtr($data, '-_', '+/'), true);
    }
}
