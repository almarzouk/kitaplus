<?php

declare(strict_types=1);

namespace KitaPlus\Http\Middleware;

use KitaPlus\Support\ClientIp;
use KitaPlus\Support\Logger;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Request id, access log line and security headers.
 */
final class RequestContextMiddleware implements MiddlewareInterface
{
    public function __construct(private readonly Logger $logger, private readonly ClientIp $clientIp = new ClientIp()) {}

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $incoming = $request->getHeaderLine('X-Request-Id');
        $requestId = preg_match('/^[A-Za-z0-9-]{8,64}$/', $incoming) === 1 ? $incoming : bin2hex(random_bytes(8));
        $start = hrtime(true);

        $response = $handler->handle(
            $request->withAttribute('request_id', $requestId)->withAttribute('client_ip', $this->clientIp->resolve($request)),
        );

        $this->logger->info('request', [
            'request_id' => $requestId,
            'method' => $request->getMethod(),
            'path' => $request->getUri()->getPath(),
            'status' => $response->getStatusCode(),
            'ms' => round((hrtime(true) - $start) / 1e6, 1),
        ]);

        return $response
            ->withHeader('X-Request-Id', $requestId)
            ->withHeader('X-Content-Type-Options', 'nosniff')
            ->withHeader('X-Frame-Options', 'DENY')
            ->withHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->withHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
            ->withHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
            ->withHeader('Cross-Origin-Resource-Policy', 'same-origin')
            ->withHeader('Cache-Control', $response->hasHeader('Cache-Control') ? $response->getHeaderLine('Cache-Control') : 'no-store');
    }
}
