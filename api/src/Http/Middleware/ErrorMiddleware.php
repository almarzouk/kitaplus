<?php

declare(strict_types=1);

namespace KitaPlus\Http\Middleware;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Json;
use KitaPlus\Support\Logger;
use Psr\Http\Message\ResponseFactoryInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;
use Slim\Exception\HttpMethodNotAllowedException;
use Slim\Exception\HttpNotFoundException;
use Throwable;

/**
 * The one place where exceptions become RFC 9457 problem responses.
 */
final class ErrorMiddleware implements MiddlewareInterface
{
    public function __construct(
        private readonly ResponseFactoryInterface $responses,
        private readonly Logger $logger,
        private readonly bool $debug,
    ) {}

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        try {
            return $handler->handle($request);
        } catch (Throwable $e) {
            $requestId = (string) $request->getAttribute('request_id', '');
            $problem = match (true) {
                $e instanceof ApiException => $e,
                $e instanceof HttpNotFoundException => ApiException::notFound('Diese Route existiert nicht.'),
                $e instanceof HttpMethodNotAllowedException => new ApiException(405, 'method-not-allowed', 'Methode nicht erlaubt'),
                $e instanceof \JsonException => new ApiException(400, 'bad-request', 'Ungültiges JSON'),
                default => null,
            };
            if ($problem === null) {
                $this->logger->error('unhandled_exception', [
                    'request_id' => $requestId,
                    'exception' => $e::class,
                    'message' => $e->getMessage(),
                    'file' => $e->getFile() . ':' . $e->getLine(),
                ]);
                $problem = new ApiException(
                    500,
                    'internal',
                    'Interner Fehler',
                    $this->debug ? $e::class . ': ' . $e->getMessage() : 'Ein unerwarteter Fehler ist aufgetreten.',
                );
            }

            $response = Json::problem($this->responses->createResponse(), $problem, $request->getUri()->getPath(), $requestId);

            return $problem->retryAfter !== null ? $response->withHeader('Retry-After', (string) $problem->retryAfter) : $response;
        }
    }
}
