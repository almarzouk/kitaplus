<?php

declare(strict_types=1);

namespace KitaPlus\Modules\System;

use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class HealthController extends Controller
{
    public function __construct(private readonly Database $db) {}

    public function health(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        try {
            $this->db->value('SELECT 1');
            $db = 'ok';
        } catch (\Throwable) {
            $db = 'down';
        }

        return $this->json($response, ['status' => $db === 'ok' ? 'ok' : 'degraded', 'database' => $db], $db === 'ok' ? 200 : 503);
    }

    public function jobs(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        if (!$user->can('audit.read')) {
            throw \KitaPlus\Http\Support\ApiException::forbidden();
        }

        return $this->ok($response, $this->db->all('SELECT id, type, status, attempts, run_after, finished_at, last_error, created_at FROM jobs ORDER BY id DESC LIMIT 50'));
    }
}
