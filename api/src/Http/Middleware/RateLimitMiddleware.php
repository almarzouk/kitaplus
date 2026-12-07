<?php

declare(strict_types=1);

namespace KitaPlus\Http\Middleware;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Support\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

final class RateLimitMiddleware implements MiddlewareInterface
{
    public function __construct(
        private readonly RateLimiter $limiter,
        private readonly string $name,
        private readonly int $maxHits,
        private readonly int $windowSeconds,
    ) {}

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $ip = AuthMiddleware::clientIp($request) ?? 'unknown';
        $retry = $this->limiter->hit($this->name . ':' . $ip, $this->maxHits, $this->windowSeconds);
        if ($retry > 0) {
            throw ApiException::tooManyRequests($retry);
        }

        return $handler->handle($request);
    }
}
