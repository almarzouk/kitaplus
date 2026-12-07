<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

use KitaPlus\Auth\CurrentUser;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Shared request helpers. Controllers only translate HTTP to service calls
 * and back; rules live in the services.
 */
abstract class Controller
{
    protected function user(ServerRequestInterface $request): CurrentUser
    {
        $user = $request->getAttribute('user');
        if (!$user instanceof CurrentUser) {
            throw ApiException::unauthorized();
        }

        return $user;
    }

    /** @return array<string, mixed> */
    protected function body(ServerRequestInterface $request): array
    {
        $body = $request->getParsedBody();

        return is_array($body) ? $body : [];
    }

    /**
     * @param array<string, string> $rules
     * @return array<string, mixed>
     */
    protected function validate(ServerRequestInterface $request, array $rules): array
    {
        return Validator::validate($this->body($request), $rules);
    }

    protected function query(ServerRequestInterface $request, string $key, ?string $default = null): ?string
    {
        $value = $request->getQueryParams()[$key] ?? null;
        if (!is_string($value) || $value === '') {
            return $default;
        }

        return $value;
    }

    protected function queryInt(ServerRequestInterface $request, string $key): ?int
    {
        $value = $this->query($request, $key);
        if ($value === null) {
            return null;
        }
        if (preg_match('/^\d+$/', $value) !== 1) {
            throw ApiException::validation([$key => ['Ganze Zahl erwartet.']]);
        }

        return (int) $value;
    }

    protected function queryDate(ServerRequestInterface $request, string $key, ?string $default = null): ?string
    {
        $value = $this->query($request, $key, $default);
        if ($value !== null && !Validator::isDate($value)) {
            throw ApiException::validation([$key => ['Datum im Format JJJJ-MM-TT erwartet.']]);
        }

        return $value;
    }

    /** Facility chosen in the UI facility switcher (header) or query. */
    protected function facilityId(ServerRequestInterface $request): ?int
    {
        $fromQuery = $this->queryInt($request, 'facility_id');
        if ($fromQuery !== null) {
            return $fromQuery;
        }
        $header = $request->getHeaderLine('X-Facility-Id');

        return preg_match('/^\d+$/', $header) === 1 ? (int) $header : null;
    }

    protected function pagination(ServerRequestInterface $request): Pagination
    {
        return Pagination::fromQuery($request->getQueryParams());
    }

    /** @param array<string, mixed> $args */
    protected function id(array $args, string $key = 'id'): int
    {
        $value = $args[$key] ?? '';
        if (!is_string($value) || preg_match('/^\d+$/', $value) !== 1) {
            throw ApiException::notFound();
        }

        return (int) $value;
    }

    protected function json(ResponseInterface $response, mixed $data, int $status = 200): ResponseInterface
    {
        return Json::write($response, $data, $status);
    }

    protected function created(ResponseInterface $response, mixed $data): ResponseInterface
    {
        return Json::write($response, ['data' => $data], 201);
    }

    protected function ok(ResponseInterface $response, mixed $data): ResponseInterface
    {
        return Json::write($response, ['data' => $data]);
    }

    protected function noContent(ResponseInterface $response): ResponseInterface
    {
        return $response->withStatus(204);
    }

    /** @param array{0: list<array<string, mixed>>, 1: int} $result */
    protected function page(ResponseInterface $response, array $result, Pagination $p): ResponseInterface
    {
        return Json::page($response, $result[0], $result[1], $p->page, $p->perPage);
    }
}
