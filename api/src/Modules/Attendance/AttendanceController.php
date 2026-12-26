<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Attendance;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Csv;
use KitaPlus\Http\Support\Json;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class AttendanceController extends Controller
{
    public function __construct(private readonly AttendanceService $attendance, private readonly Clock $clock) {}

    public function today(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $groupId = $this->queryInt($request, 'group_id') ?? throw ApiException::validation(['group_id' => ['Bitte eine Gruppe wählen.']]);

        return $this->ok($response, $this->attendance->today($this->user($request), $groupId, $this->queryDate($request, 'day')));
    }

    public function checkIn(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int']);

        return $this->created($response, $this->attendance->checkIn($this->user($request), (int) $data['child_id']));
    }

    public function checkOut(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int', 'guardian_id' => 'int', 'pickup_person_id' => 'int']);

        return $this->ok($response, $this->attendance->checkOut(
            $this->user($request),
            (int) $data['child_id'],
            isset($data['guardian_id']) ? (int) $data['guardian_id'] : null,
            isset($data['pickup_person_id']) ? (int) $data['pickup_person_id'] : null,
        ));
    }

    public function markAbsent(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['child_id' => 'required|int', 'status' => 'required|in:absent_sick,absent_excused,absent_unexcused']);

        return $this->ok($response, $this->attendance->markAbsent($this->user($request), (int) $data['child_id'], (string) $data['status']));
    }

    public function report(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        [$from, $to] = $this->range($request, 7);
        $rows = $this->attendance->report($this->user($request), $this->facilityId($request), $from, $to, $this->queryInt($request, 'group_id'));

        return $this->ok($response, $rows);
    }

    public function export(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        [$from, $to] = $this->range($request, 31);
        $rows = $this->attendance->report($this->user($request), $this->facilityId($request), $from, $to, $this->queryInt($request, 'group_id'));
        $csv = Csv::build(
            ['Datum', 'Kind', 'Gruppe', 'Status', 'Gebracht (UTC)', 'Abgeholt (UTC)', 'Abgeholt von'],
            array_map(static fn(array $r): array => [$r['day'], $r['first_name'] . ' ' . $r['last_name'], $r['group_name'], $r['status'], $r['check_in_at'], $r['check_out_at'], $r['picked_up_by_name']], $rows),
        );

        return Json::file($response, $csv, 'text/csv; charset=utf-8', sprintf('anwesenheit_%s_%s.csv', $from, $to));
    }

    public function stats(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $month = $this->query($request, 'month', substr($this->clock->today(), 0, 7)) ?? '';
        if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) !== 1) {
            throw ApiException::validation(['month' => ['Monat im Format JJJJ-MM erwartet.']]);
        }

        return $this->ok($response, $this->attendance->stats($this->user($request), $this->facilityId($request), $month));
    }

    /** Children per day, group and state; the range defaults to the last eight weeks. */
    public function daily(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        [$from, $to] = $this->range($request, 56);

        return $this->ok($response, $this->attendance->daily($this->user($request), $this->facilityId($request), $from, $to, $this->queryInt($request, 'group_id')));
    }

    /** @param array<string, string> $args */
    public function childHistory(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        [$from, $to] = $this->range($request, 60);

        return $this->ok($response, $this->attendance->history($this->user($request), $this->id($args), $from, $to));
    }

    public function notices(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $today = $this->clock->today();
        $from = $this->queryDate($request, 'from', $today) ?? $today;
        $to = $this->queryDate($request, 'to', (new \DateTimeImmutable($today))->modify('+30 days')->format('Y-m-d')) ?? $today;

        return $this->ok($response, $this->attendance->notices($this->user($request), $this->facilityId($request), $from, $to));
    }

    public function reportAbsence(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'child_id' => 'required|int',
            'date_from' => 'required|date',
            'date_to' => 'required|date',
            'reason' => 'required|in:krank,urlaub,sonstiges',
            'note' => 'string|max:500',
        ]);

        return $this->created($response, $this->attendance->reportAbsence($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function withdrawNotice(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->attendance->withdrawNotice($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    public function pickupLogs(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $day = $this->queryDate($request, 'day', $this->clock->today()) ?? $this->clock->today();

        return $this->ok($response, $this->attendance->pickupLogs($this->user($request), $this->facilityId($request), $day));
    }

    /** @return array{0: string, 1: string} */
    private function range(ServerRequestInterface $request, int $defaultDays): array
    {
        $today = $this->clock->today();
        $to = $this->queryDate($request, 'to', $today) ?? $today;
        $from = $this->queryDate($request, 'from', (new \DateTimeImmutable($to))->modify('-' . $defaultDays . ' days')->format('Y-m-d')) ?? $today;
        if ($from > $to) {
            throw ApiException::validation(['from' => ['Der Beginn liegt nach dem Ende.']]);
        }
        if ((new \DateTimeImmutable($from))->diff(new \DateTimeImmutable($to))->days > 366) {
            throw ApiException::validation(['from' => ['Der Zeitraum darf höchstens ein Jahr umfassen.']]);
        }

        return [$from, $to];
    }
}
