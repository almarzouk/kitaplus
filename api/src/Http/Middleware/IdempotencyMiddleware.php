<?php

declare(strict_types=1);

namespace KitaPlus\Http\Middleware;

use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseFactoryInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Requires an Idempotency-Key on money-moving or one-shot operations and
 * replays the stored response when the same key is sent again.
 */
final class IdempotencyMiddleware implements MiddlewareInterface
{
    public function __construct(
        private readonly Database $db,
        private readonly Clock $clock,
        private readonly ResponseFactoryInterface $responses,
    ) {}

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $key = $request->getHeaderLine('Idempotency-Key');
        if (preg_match('/^[A-Za-z0-9_-]{8,100}$/', $key) !== 1) {
            throw new ApiException(400, 'idempotency-key-required', 'Idempotency-Key fehlt', 'Diese Aktion erfordert die Kopfzeile Idempotency-Key.');
        }
        $user = $request->getAttribute('user');
        if (!$user instanceof CurrentUser) {
            throw ApiException::unauthorized();
        }
        $route = $request->getMethod() . ' ' . $request->getUri()->getPath();
        $existing = $this->db->one('SELECT * FROM idempotency_keys WHERE user_id = ? AND idem_key = ?', [$user->id, $key]);
        if ($existing !== null) {
            if ($existing['route'] !== $route) {
                throw ApiException::conflict('Dieser Idempotency-Key wurde für eine andere Aktion verwendet.');
            }
            $response = $this->responses->createResponse((int) $existing['status'])->withHeader('Content-Type', 'application/json; charset=utf-8')->withHeader('Idempotent-Replayed', 'true');
            $response->getBody()->write((string) $existing['response']);

            return $response;
        }

        $response = $handler->handle($request);
        if ($response->getStatusCode() < 500) {
            $body = (string) $response->getBody();
            $this->db->insert('idempotency_keys', [
                'user_id' => $user->id,
                'idem_key' => $key,
                'route' => mb_substr($route, 0, 191),
                'status' => $response->getStatusCode(),
                'response' => $body,
                'created_at' => $this->clock->stamp(),
            ]);
        }

        return $response;
    }
}
