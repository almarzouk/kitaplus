<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

use Psr\Http\Message\ResponseInterface;

final class Json
{
    public static function write(ResponseInterface $response, mixed $data, int $status = 200): ResponseInterface
    {
        $response->getBody()->write(json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return $response->withStatus($status)->withHeader('Content-Type', 'application/json; charset=utf-8');
    }

    /**
     * Standard list envelope used by every collection endpoint.
     *
     * @param list<array<string, mixed>> $items
     */
    public static function page(ResponseInterface $response, array $items, int $total, int $page, int $perPage): ResponseInterface
    {
        return self::write($response, [
            'data' => $items,
            'meta' => [
                'total' => $total,
                'page' => $page,
                'per_page' => $perPage,
                'pages' => $perPage > 0 ? (int) ceil($total / $perPage) : 1,
            ],
        ]);
    }

    public static function problem(ResponseInterface $response, ApiException $e, string $instance, string $requestId): ResponseInterface
    {
        $body = [
            'type' => 'https://kitaplus.example/problems/' . $e->type,
            'title' => $e->title,
            'status' => $e->status,
            'detail' => $e->getMessage(),
            'instance' => $instance,
            'request_id' => $requestId,
        ];
        if ($e->errors !== []) {
            $body['errors'] = $e->errors;
        }
        $response->getBody()->write(json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return $response->withStatus($e->status)->withHeader('Content-Type', 'application/problem+json; charset=utf-8');
    }

    public static function file(ResponseInterface $response, string $content, string $mime, string $fileName): ResponseInterface
    {
        $response->getBody()->write($content);
        $safe = preg_replace('/[^A-Za-z0-9._-]/', '_', $fileName) ?? 'download';

        return $response
            ->withHeader('Content-Type', $mime)
            ->withHeader('Content-Disposition', 'attachment; filename="' . $safe . '"')
            ->withHeader('Cache-Control', 'no-store');
    }
}
