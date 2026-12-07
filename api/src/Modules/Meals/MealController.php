<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Meals;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class MealController extends Controller
{
    public function __construct(private readonly MealService $meals, private readonly Clock $clock) {}

    public function allergens(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->user($request);

        return $this->ok($response, $this->meals->allergens());
    }

    public function plan(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $facility = $this->facilityId($request) ?? throw ApiException::validation(['facility_id' => ['Bitte eine Einrichtung wählen.']]);
        $week = $this->queryDate($request, 'week', $this->clock->today()) ?? $this->clock->today();

        return $this->ok($response, $this->meals->plan($this->user($request), $facility, $week));
    }

    public function createPlan(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['facility_id' => 'required|int', 'week_start' => 'required|date']);

        return $this->created($response, $this->meals->createPlan($this->user($request), (int) $data['facility_id'], (string) $data['week_start']));
    }

    /** @param array<string, string> $args */
    public function addItem(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'day' => 'required|date',
            'course' => 'required|in:fruehstueck,mittag,snack',
            'title' => 'required|string|max:150',
            'vegetarian' => 'bool',
            'allergen_codes' => 'list|max:14',
        ]);

        return $this->created($response, $this->meals->addItem($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function deleteItem(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->meals->deleteItem($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function publish(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->meals->publish($this->user($request), $this->id($args)));
    }

    public function orders(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $childId = $this->queryInt($request, 'child_id') ?? throw ApiException::validation(['child_id' => ['Bitte ein Kind wählen.']]);
        $from = MealService::monday($this->queryDate($request, 'from', $this->clock->today()) ?? $this->clock->today());
        $to = $this->queryDate($request, 'to', (new \DateTimeImmutable($from))->modify('+13 days')->format('Y-m-d')) ?? $from;
        if ((new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days > 62) {
            throw ApiException::validation(['to' => ['Höchstens zwei Monate auf einmal.']]);
        }

        return $this->ok($response, $this->meals->orders($this->user($request), $childId, $from, $to));
    }

    public function setOrder(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int', 'day' => 'required|date', 'status' => 'required|in:ordered,cancelled']);

        return $this->ok($response, $this->meals->setOrder($this->user($request), (int) $data['child_id'], (string) $data['day'], (string) $data['status']));
    }

    public function kitchen(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $facility = $this->facilityId($request) ?? throw ApiException::validation(['facility_id' => ['Bitte eine Einrichtung wählen.']]);

        return $this->ok($response, $this->meals->kitchen($this->user($request), $facility, $this->queryDate($request, 'day', $this->clock->today()) ?? $this->clock->today()));
    }

    public function billing(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $month = $this->query($request, 'month', substr($this->clock->today(), 0, 7)) ?? '';
        if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) !== 1) {
            throw ApiException::validation(['month' => ['Monat im Format JJJJ-MM erwartet.']]);
        }

        return $this->ok($response, $this->meals->billing($this->user($request), $this->facilityId($request), $month));
    }
}
