<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Consents;

use KitaPlus\Http\Support\Controller;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class ConsentController extends Controller
{
    public function __construct(private readonly ConsentService $consents) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->consents->list($this->user($request), $this->facilityId($request)));
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->consents->show($this->user($request), $this->id($args)));
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'group_id' => 'int',
            'kind' => 'required|in:ausflug,foto,sonstiges',
            'title' => 'required|string|max:150',
            'description' => 'required|string|max:5000',
            'event_date' => 'date',
            'due_date' => 'required|date',
        ]);

        return $this->created($response, $this->consents->create($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function respond(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int', 'answer' => 'required|in:yes,no', 'comment' => 'string|max:500']);

        return $this->ok($response, $this->consents->respond($this->user($request), $this->id($args), (int) $data['child_id'], (string) $data['answer'], $data['comment'] ?? null));
    }

    /** @param array<string, string> $args */
    public function missing(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->consents->missing($this->user($request), $this->id($args)));
    }
}
