<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Privacy;

use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class PrivacyController extends Controller
{
    public function __construct(private readonly PrivacyService $privacy) {}

    /** @param array<string, string> $args */
    public function exportChild(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $id = $this->id($args);
        $data = $this->privacy->exportChild($user, $id, !$user->isStaff());

        return Json::file($response, (string) json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 'application/json; charset=utf-8', sprintf('datenauskunft-kind-%d.json', $id));
    }

    /** @param array<string, string> $args */
    public function eraseChild(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->privacy->eraseChild($this->user($request), $this->id($args));

        return $this->noContent($response);
    }
}
