<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Contracts;

use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class ContractController extends Controller
{
    public function __construct(private readonly ContractService $contracts) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $p = $this->pagination($request);

        return $this->page($response, $this->contracts->list($this->user($request), $this->facilityId($request), $p, $this->query($request, 'status')), $p);
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->contracts->show($this->user($request), $this->id($args)));
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'child_id' => 'required|int',
            'start_date' => 'required|date',
            'end_date' => 'date',
            'weekly_hours' => 'required|int',
            'daily_start' => 'time',
            'daily_end' => 'time',
            'meals_included' => 'bool',
            'settling_weeks' => 'int|min:0|max:8',
            'notes' => 'string|max:2000',
        ]);

        return $this->created($response, $this->contracts->create($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function changeHours(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'weekly_hours' => 'required|int',
            'valid_from' => 'required|date',
            'daily_start' => 'time',
            'daily_end' => 'time',
        ]);

        return $this->ok($response, $this->contracts->changeHours(
            $this->user($request),
            $this->id($args),
            (int) $data['weekly_hours'],
            (string) $data['valid_from'],
            $data['daily_start'] ?? null,
            $data['daily_end'] ?? null,
        ));
    }

    /** @param array<string, string> $args */
    public function terminate(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['end_date' => 'required|date', 'reason' => 'string|max:500']);

        return $this->ok($response, $this->contracts->terminate($this->user($request), $this->id($args), (string) $data['end_date'], $data['reason'] ?? null));
    }

    /** @param array<string, string> $args */
    public function settling(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'start_date' => 'required|date',
            'end_date' => 'required|date',
            'model' => 'in:berliner,muenchener,individuell',
            'notes' => 'nullable|string|max:2000',
        ]);

        return $this->ok($response, $this->contracts->saveSettling($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function pdf(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);

        return Json::file($response, $this->contracts->pdf($this->user($request), $id), 'application/pdf', 'Betreuungsvertrag-' . $id . '.pdf');
    }
}
