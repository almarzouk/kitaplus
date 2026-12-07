<?php

declare(strict_types=1);

namespace KitaPlus\Http\Middleware;

use KitaPlus\Auth\AuthService;
use KitaPlus\Auth\TokenService;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Support\Audit;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Authenticates the request from the httpOnly access cookie (browser) or a
 * Bearer header (API clients), enforces CSRF for cookie sessions and the
 * read-only rule for demo accounts.
 */
final class AuthMiddleware implements MiddlewareInterface
{
    private const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

    public function __construct(
        private readonly AuthService $auth,
        private readonly TokenService $tokens,
        private readonly Audit $audit,
    ) {}

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $cookies = $request->getCookieParams();
        $header = $request->getHeaderLine('Authorization');
        $viaCookie = false;
        if (str_starts_with($header, 'Bearer ')) {
            $token = substr($header, 7);
        } else {
            $token = (string) ($cookies['kp_at'] ?? '');
            $viaCookie = true;
        }
        if ($token === '') {
            throw ApiException::unauthorized();
        }
        $user = $this->auth->authenticateAccessToken($token);
        if ($user === null) {
            throw ApiException::unauthorized('Sitzung abgelaufen. Bitte erneut anmelden.');
        }

        $unsafe = !in_array($request->getMethod(), self::SAFE_METHODS, true);
        if ($unsafe && $viaCookie) {
            $sent = $request->getHeaderLine('X-CSRF-Token');
            if ($sent === '' || !hash_equals($this->tokens->csrfFor($user->sessionFamily), $sent)) {
                throw new ApiException(403, 'csrf', 'CSRF-Prüfung fehlgeschlagen', 'Bitte laden Sie die Seite neu.');
            }
        }
        if ($unsafe && $user->isDemo && !$this->isDemoAllowed($request)) {
            throw ApiException::demoReadOnly();
        }

        $this->audit->setContext($user->id, self::clientIp($request));

        return $handler->handle($request->withAttribute('user', $user));
    }

    /** Demo visitors may still sign out and change their UI language. */
    private function isDemoAllowed(ServerRequestInterface $request): bool
    {
        $path = $request->getUri()->getPath();

        return in_array($path, ['/api/v1/auth/logout', '/api/v1/auth/locale'], true);
    }

    public static function clientIp(ServerRequestInterface $request): ?string
    {
        // Resolved once (proxy-aware) by RequestContextMiddleware.
        $ip = $request->getAttribute('client_ip', $request->getServerParams()['REMOTE_ADDR'] ?? null);

        return is_string($ip) ? $ip : null;
    }
}
