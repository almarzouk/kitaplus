<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Staff;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class StaffController extends Controller
{
    public function __construct(private readonly StaffService $staff, private readonly Clock $clock) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->staff->list($this->user($request), $this->facilityId($request)));
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->staff->show($this->user($request), $this->id($args)));
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'group_id' => 'int',
            'first_name' => 'required|string|max:100',
            'last_name' => 'required|string|max:100',
            'position' => 'required|string|max:60',
            'weekly_hours' => 'required|int|min:1|max:40',
            'counts_for_ratio' => 'bool',
            'employed_since' => 'required|date',
        ]);

        return $this->created($response, $this->staff->create($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'group_id' => 'nullable|int',
            'first_name' => 'string|max:100',
            'last_name' => 'string|max:100',
            'position' => 'string|max:60',
            'weekly_hours' => 'int|min:1|max:40',
            'counts_for_ratio' => 'bool',
        ]);

        return $this->ok($response, $this->staff->update($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function addQualification(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['title' => 'required|string|max:150', 'obtained_on' => 'required|date', 'valid_until' => 'date']);

        return $this->created($response, $this->staff->addQualification($this->user($request), $this->id($args), $data));
    }

    public function shifts(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $today = $this->clock->today();
        $from = $this->queryDate($request, 'from', $today) ?? $today;
        $to = $this->queryDate($request, 'to', (new \DateTimeImmutable($from))->modify('+6 days')->format('Y-m-d')) ?? $today;
        if ((new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days > 62) {
            throw ApiException::validation(['to' => ['Höchstens zwei Monate auf einmal.']]);
        }

        return $this->ok($response, $this->staff->shifts($this->user($request), $this->facilityId($request), $from, $to, $this->queryInt($request, 'group_id')));
    }

    public function createShift(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'staff_id' => 'required|int',
            'group_id' => 'required|int',
            'day' => 'required|date',
            'starts_at' => 'required|time',
            'ends_at' => 'required|time',
        ]);

        return $this->created($response, $this->staff->createShift($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function deleteShift(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->staff->deleteShift($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function substitute(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['staff_id' => 'required|int']);

        return $this->created($response, $this->staff->substitute($this->user($request), $this->id($args), (int) $data['staff_id']));
    }

    public function absences(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $today = $this->clock->today();
        $from = $this->queryDate($request, 'from', $today) ?? $today;
        $to = $this->queryDate($request, 'to', (new \DateTimeImmutable($from))->modify('+30 days')->format('Y-m-d')) ?? $today;

        return $this->ok($response, $this->staff->absences($this->user($request), $this->facilityId($request), $from, $to));
    }

    public function reportAbsence(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'staff_id' => 'required|int',
            'date_from' => 'required|date',
            'date_to' => 'required|date',
            'reason' => 'required|in:krank,urlaub,fortbildung',
        ]);

        return $this->created($response, $this->staff->reportAbsence($this->user($request), $data));
    }

    public function ratioCheck(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $facility = $this->facilityId($request) ?? throw ApiException::validation(['facility_id' => ['Bitte eine Einrichtung wählen.']]);
        $day = $this->queryDate($request, 'date', $this->clock->today()) ?? $this->clock->today();

        return $this->ok($response, $this->staff->ratioCheck($this->user($request), $facility, $day));
    }

    /** Missing educators per hour for the five working days of a week. */
    public function ratioWeek(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $day = $this->queryDate($request, 'week', $this->clock->today()) ?? $this->clock->today();

        return $this->ok($response, $this->staff->ratioWeek($this->user($request), $this->facilityId($request), $day));
    }

    public function ratioRules(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->staff->ratioRules($this->user($request)));
    }

    /** @param array<string, string> $args */
    public function updateRatioRule(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['children_per_staff' => 'required|int|min:1|max:30', 'label' => 'required|string|max:150']);

        return $this->ok($response, $this->staff->updateRatioRule($this->user($request), $this->id($args), (int) $data['children_per_staff'], (string) $data['label']));
    }
}
