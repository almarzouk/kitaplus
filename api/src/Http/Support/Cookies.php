<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

use Psr\Http\Message\ResponseInterface;

/**
 * Session cookies: httpOnly + Secure + SameSite=Lax, never readable by JS
 * except the CSRF token which the frontend echoes in a header.
 */
final class Cookies
{
    public function __construct(private readonly bool $secure) {}

    public function withSession(ResponseInterface $response, string $access, string $refresh, string $csrf, int $accessTtl, int $refreshTtl): ResponseInterface
    {
        return $response
            ->withAddedHeader('Set-Cookie', $this->build('kp_at', $access, '/api', $accessTtl, true))
            ->withAddedHeader('Set-Cookie', $this->build('kp_rt', $refresh, '/api/v1/auth', $refreshTtl, true))
            ->withAddedHeader('Set-Cookie', $this->build('kp_csrf', $csrf, '/', $refreshTtl, false));
    }

    public function cleared(ResponseInterface $response): ResponseInterface
    {
        return $response
            ->withAddedHeader('Set-Cookie', $this->build('kp_at', '', '/api', -1, true))
            ->withAddedHeader('Set-Cookie', $this->build('kp_rt', '', '/api/v1/auth', -1, true))
            ->withAddedHeader('Set-Cookie', $this->build('kp_csrf', '', '/', -1, false));
    }

    private function build(string $name, string $value, string $path, int $ttl, bool $httpOnly): string
    {
        $parts = [
            $name . '=' . rawurlencode($value),
            'Path=' . $path,
            'Max-Age=' . max(0, $ttl),
            'SameSite=Lax',
        ];
        if ($ttl < 0) {
            $parts[] = 'Expires=Thu, 01 Jan 1970 00:00:00 GMT';
        }
        if ($this->secure) {
            $parts[] = 'Secure';
        }
        if ($httpOnly) {
            $parts[] = 'HttpOnly';
        }

        return implode('; ', $parts);
    }
}
