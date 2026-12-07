<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Events;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\ParentScope;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Event calendar (festivals, closing days, parent evenings) with an iCal feed.
 */
final class EventController extends Controller
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly ParentScope $parentScope,
    ) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $today = $this->clock->today();
        $from = $this->queryDate($request, 'from', (new \DateTimeImmutable($today))->modify('-7 days')->format('Y-m-d')) ?? $today;
        $to = $this->queryDate($request, 'to', (new \DateTimeImmutable($today))->modify('+120 days')->format('Y-m-d')) ?? $today;

        return $this->ok($response, $this->events($user, $this->facilityId($request), $from, $to));
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'group_id' => 'int',
            'title' => 'required|string|max:150',
            'description' => 'string|max:2000',
            'date' => 'required|date',
            'start_time' => 'time',
            'end_time' => 'time',
            'location' => 'string|max:150',
            'closed_day' => 'bool',
        ]);
        $this->policy->requireFacility($user, 'events.write', (int) $data['facility_id']);
        if (isset($data['group_id'])) {
            $group = $this->policy->group($user, (int) $data['group_id']);
            if ((int) $group['facility_id'] !== (int) $data['facility_id']) {
                throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
            }
        }
        $start = $data['start_time'] ?? '00:00';
        $end = $data['end_time'] ?? '23:59';
        if ($end <= $start) {
            throw ApiException::validation(['end_time' => ['Das Ende muss nach dem Beginn liegen.']]);
        }
        $id = $this->db->insert('events', [
            'facility_id' => $data['facility_id'],
            'group_id' => $data['group_id'] ?? null,
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'starts_at' => Clock::berlinToUtc($data['date'] . ' ' . $start),
            'ends_at' => Clock::berlinToUtc($data['date'] . ' ' . $end),
            'location' => $data['location'] ?? null,
            'closed_day' => (bool) ($data['closed_day'] ?? false),
            'created_by' => $user->id,
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('event.created', 'event', $id, (int) $data['facility_id']);

        return $this->created($response, ['id' => $id]);
    }

    /** @param array<string, string> $args */
    public function destroy(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $event = $this->db->one('SELECT * FROM events WHERE id = ?', [$this->id($args)]) ?? throw ApiException::forbidden();
        $this->policy->requireFacility($user, 'events.write', (int) $event['facility_id']);
        $this->db->delete('events', ['id' => $event['id']]);
        $this->audit->log('event.deleted', 'event', (int) $event['id'], (int) $event['facility_id']);

        return $this->noContent($response);
    }

    public function ical(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $today = $this->clock->today();
        $events = $this->events($user, null, (new \DateTimeImmutable($today))->modify('-30 days')->format('Y-m-d'), (new \DateTimeImmutable($today))->modify('+365 days')->format('Y-m-d'));
        $lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//KitaPlus//Kalender//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:KitaPlus'];
        foreach ($events as $e) {
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = 'UID:event-' . $e['id'] . '@kitaplus';
            $lines[] = 'DTSTAMP:' . gmdate('Ymd\THis\Z');
            $lines[] = 'DTSTART:' . gmdate('Ymd\THis\Z', (int) strtotime($e['starts_at'] . ' UTC'));
            $lines[] = 'DTEND:' . gmdate('Ymd\THis\Z', (int) strtotime($e['ends_at'] . ' UTC'));
            $lines[] = 'SUMMARY:' . self::icsEscape(($e['closed_day'] ? 'Schließtag: ' : '') . $e['title']);
            if ($e['location'] !== null) {
                $lines[] = 'LOCATION:' . self::icsEscape((string) $e['location']);
            }
            if ($e['description'] !== null) {
                $lines[] = 'DESCRIPTION:' . self::icsEscape((string) $e['description']);
            }
            $lines[] = 'END:VEVENT';
        }
        $lines[] = 'END:VCALENDAR';
        $response->getBody()->write(implode("\r\n", $lines) . "\r\n");

        return $response->withHeader('Content-Type', 'text/calendar; charset=utf-8')->withHeader('Content-Disposition', 'attachment; filename="kitaplus.ics"');
    }

    /** @return list<array<string, mixed>> */
    private function events(CurrentUser $user, ?int $facilityId, string $from, string $to): array
    {
        if ($user->isStaff()) {
            $facilities = $this->policy->facilities($user, 'events.read', $facilityId);
            [$where, $params] = Database::in('e.facility_id', $facilities);
        } else {
            [$where, $params] = $this->parentScope->condition($user, 'e');
        }
        $rows = $this->db->all(
            "SELECT e.*, g.name AS group_name, f.short_name AS facility FROM events e JOIN facilities f ON f.id = e.facility_id LEFT JOIN kita_groups g ON g.id = e.group_id
             WHERE {$where} AND e.starts_at >= ? AND e.starts_at <= ? ORDER BY e.starts_at",
            array_merge($params, [Clock::berlinToUtc($from . ' 00:00'), Clock::berlinToUtc($to . ' 23:59')]),
        );

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'facility_id' => (int) $r['facility_id'],
            'facility' => $r['facility'],
            'group_id' => $r['group_id'] === null ? null : (int) $r['group_id'],
            'group' => $r['group_name'],
            'title' => $r['title'],
            'description' => $r['description'],
            'starts_at' => $r['starts_at'],
            'ends_at' => $r['ends_at'],
            'location' => $r['location'],
            'closed_day' => (int) $r['closed_day'] === 1,
        ], $rows);
    }

    private static function icsEscape(string $value): string
    {
        return str_replace(['\\', ';', ',', "\r\n", "\n"], ['\\\\', '\;', '\\,', '\\n', '\\n'], $value);
    }
}
