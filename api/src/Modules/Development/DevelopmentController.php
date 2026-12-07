<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Development;

use KitaPlus\Http\Support\Controller;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class DevelopmentController extends Controller
{
    public function __construct(private readonly DevelopmentService $development) {}

    /** @param array<string, string> $args */
    public function observations(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->development->observations($this->user($request), $this->id($args)));
    }

    public function addObservation(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'child_id' => 'required|int',
            'area' => 'required|in:' . implode(',', DevelopmentService::AREAS),
            'text' => 'required|string|max:5000',
            'observed_on' => 'date',
        ]);

        return $this->created($response, $this->development->addObservation($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function portfolio(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->development->portfolio($this->user($request), $this->id($args)));
    }

    public function addPortfolio(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'child_id' => 'required|int',
            'title' => 'required|string|max:150',
            'text' => 'required|string|max:5000',
            'entry_date' => 'date',
            'shared_with_parents' => 'bool',
        ]);

        return $this->created($response, $this->development->addPortfolio($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function updatePortfolio(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['title' => 'string|max:150', 'text' => 'string|max:5000', 'shared_with_parents' => 'bool']);

        return $this->ok($response, $this->development->updatePortfolio($this->user($request), $this->id($args), $data));
    }

    public function meetings(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->development->meetings(
            $this->user($request),
            $this->facilityId($request),
            $this->queryInt($request, 'child_id'),
            $this->query($request, 'upcoming') === '1',
        ));
    }

    public function scheduleMeeting(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int', 'date' => 'required|date', 'time' => 'required|time', 'agenda' => 'string|max:2000']);

        return $this->created($response, $this->development->scheduleMeeting($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function updateMeeting(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'status' => 'in:planned,done,cancelled',
            'agenda' => 'nullable|string|max:2000',
            'protocol' => 'nullable|string|max:10000',
            'protocol_shared' => 'bool',
        ]);

        return $this->ok($response, $this->development->updateMeeting($this->user($request), $this->id($args), $data));
    }
}
