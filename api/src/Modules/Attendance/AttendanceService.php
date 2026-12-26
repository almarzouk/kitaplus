<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Attendance;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

final class AttendanceService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /**
     * Tablet view: every child of the group with today's state and who may
     * pick them up.
     *
     * @return array<string, mixed>
     */
    public function today(CurrentUser $user, int $groupId, ?string $day = null): array
    {
        $group = $this->policy->group($user, $groupId, 'attendance.read');
        $day ??= $this->clock->today();
        $children = $this->db->all(
            "SELECT c.id, c.first_name, c.last_name, c.birth_date, c.photo_consent, h.allergies, h.instructions,
                a.id AS attendance_id, a.status, a.check_in_at, a.check_out_at
             FROM group_assignments ga
             JOIN children c ON c.id = ga.child_id
             LEFT JOIN health_notes h ON h.child_id = c.id
             LEFT JOIN attendance_records a ON a.child_id = c.id AND a.day = ?
             WHERE ga.group_id = ? AND c.status = 'active' AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?)
             ORDER BY c.first_name, c.last_name",
            [$day, $groupId, $day, $day],
        );
        $ids = array_map(static fn(array $c): int => (int) $c['id'], $children);
        $notices = [];
        $pickup = [];
        if ($ids !== []) {
            [$in, $params] = Database::in('child_id', $ids);
            foreach ($this->db->all("SELECT child_id, reason, note FROM absence_notices WHERE {$in} AND date_from <= ? AND date_to >= ?", array_merge($params, [$day, $day])) as $n) {
                $notices[(int) $n['child_id']] = ['reason' => $n['reason'], 'note' => $n['note']];
            }
            foreach ($this->db->all("SELECT id, child_id, name, relation FROM pickup_persons WHERE {$in} AND (valid_until IS NULL OR valid_until >= ?)", array_merge($params, [$day])) as $p) {
                $pickup[(int) $p['child_id']][] = ['type' => 'pickup_person', 'id' => (int) $p['id'], 'name' => $p['name'], 'relation' => $p['relation']];
            }
            [$inCg, $paramsCg] = Database::in('cg.child_id', $ids);
            foreach ($this->db->all("SELECT cg.child_id, g.id, g.first_name, g.last_name, cg.relation FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE {$inCg}", $paramsCg) as $g) {
                $pickup[(int) $g['child_id']] ??= [];
                array_unshift($pickup[(int) $g['child_id']], ['type' => 'guardian', 'id' => (int) $g['id'], 'name' => $g['first_name'] . ' ' . $g['last_name'], 'relation' => $g['relation']]);
            }
        }
        $showHealth = $user->can('health.read');
        $result = [];
        $counts = ['expected' => 0, 'present' => 0, 'picked_up' => 0, 'absent' => 0];
        foreach ($children as $c) {
            $id = (int) $c['id'];
            $state = match (true) {
                $c['attendance_id'] !== null && $c['check_out_at'] !== null => 'picked_up',
                $c['attendance_id'] !== null && $c['status'] === 'present' => 'present',
                $c['attendance_id'] !== null => 'absent',
                isset($notices[$id]) => 'absent',
                default => 'expected',
            };
            $counts[$state]++;
            $result[] = [
                'id' => $id,
                'first_name' => $c['first_name'],
                'last_name' => $c['last_name'],
                'birth_date' => $c['birth_date'],
                'state' => $state,
                'check_in_at' => $c['check_in_at'],
                'check_out_at' => $c['check_out_at'],
                'absence' => $notices[$id] ?? null,
                'allergies' => $showHealth ? $c['allergies'] : null,
                'instructions' => $showHealth ? $c['instructions'] : null,
                'authorized_pickups' => $pickup[$id] ?? [],
            ];
        }

        return [
            'group' => ['id' => (int) $group['id'], 'name' => $group['name'], 'color' => $group['color'], 'facility_id' => (int) $group['facility_id']],
            'day' => $day,
            'counts' => $counts,
            'children' => $result,
        ];
    }

    /** @return array<string, mixed> */
    public function checkIn(CurrentUser $user, int $childId): array
    {
        $child = $this->policy->child($user, $childId, 'attendance.write');
        $day = $this->clock->today();
        $group = $this->currentGroup($childId, $day) ?? throw ApiException::businessRule('Das Kind ist keiner Gruppe zugeordnet.');
        $contract = $this->db->value(
            "SELECT 1 FROM care_contracts WHERE child_id = ? AND status IN ('active', 'terminated') AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)",
            [$childId, $day, $day],
        );
        if ($contract === null) {
            throw ApiException::businessRule('Für heute besteht kein gültiger Betreuungsvertrag.');
        }
        $existing = $this->db->one('SELECT * FROM attendance_records WHERE child_id = ? AND day = ?', [$childId, $day]);
        if ($existing !== null && $existing['status'] === 'present') {
            throw ApiException::conflict('Das Kind ist heute bereits angemeldet.');
        }
        $values = [
            'group_id' => $group,
            'status' => 'present',
            'check_in_at' => $this->clock->stamp(),
            'checked_in_by' => $user->id,
            'check_out_at' => null,
        ];
        if ($existing === null) {
            $id = $this->db->insert('attendance_records', $values + ['child_id' => $childId, 'day' => $day]);
        } else {
            $id = (int) $existing['id'];
            $this->db->update('attendance_records', $values, ['id' => $id]);
        }
        $this->audit->log('attendance.check_in', 'child', $childId, (int) $child['facility_id']);

        return $this->record($id);
    }

    /**
     * Hands the child over. Only a guardian of the child or a currently
     * valid authorised pickup person is accepted.
     *
     * @return array<string, mixed>
     */
    public function checkOut(CurrentUser $user, int $childId, ?int $guardianId, ?int $pickupPersonId): array
    {
        $child = $this->policy->child($user, $childId, 'attendance.write');
        $day = $this->clock->today();
        $record = $this->db->one("SELECT * FROM attendance_records WHERE child_id = ? AND day = ? AND status = 'present'", [$childId, $day]);
        if ($record === null) {
            throw ApiException::businessRule('Das Kind ist heute nicht angemeldet.');
        }
        if ($record['check_out_at'] !== null) {
            throw ApiException::conflict('Das Kind wurde bereits abgeholt.');
        }
        $name = $this->authorizedPickupName($childId, $guardianId, $pickupPersonId, $day);

        $this->db->transaction(function () use ($record, $user, $guardianId, $pickupPersonId, $name): void {
            $this->db->update('attendance_records', ['check_out_at' => $this->clock->stamp(), 'checked_out_by' => $user->id], ['id' => $record['id']]);
            $this->db->insert('pickup_logs', [
                'attendance_id' => $record['id'],
                'guardian_id' => $guardianId,
                'pickup_person_id' => $pickupPersonId,
                'picked_up_by_name' => $name,
                'recorded_by' => $user->id,
                'created_at' => $this->clock->stamp(),
            ]);
        });
        $this->audit->log('attendance.check_out', 'child', $childId, (int) $child['facility_id'], ['picked_up_by' => $guardianId !== null ? 'guardian' : 'pickup_person']);

        return $this->record((int) $record['id']);
    }

    /**
     * Marks a child absent for today (e.g. phone call in the morning).
     * @return array<string, mixed>
     */
    public function markAbsent(CurrentUser $user, int $childId, string $status): array
    {
        $child = $this->policy->child($user, $childId, 'attendance.write');
        $day = $this->clock->today();
        $group = $this->currentGroup($childId, $day) ?? throw ApiException::businessRule('Das Kind ist keiner Gruppe zugeordnet.');
        $existing = $this->db->one('SELECT * FROM attendance_records WHERE child_id = ? AND day = ?', [$childId, $day]);
        if ($existing !== null && $existing['status'] === 'present') {
            throw ApiException::conflict('Das Kind ist bereits anwesend.');
        }
        if ($existing === null) {
            $id = $this->db->insert('attendance_records', ['child_id' => $childId, 'group_id' => $group, 'day' => $day, 'status' => $status, 'checked_in_by' => $user->id]);
        } else {
            $id = (int) $existing['id'];
            $this->db->update('attendance_records', ['status' => $status], ['id' => $id]);
        }
        $this->audit->log('attendance.absent', 'child', $childId, (int) $child['facility_id'], ['status' => $status]);

        return $this->record($id);
    }

    /** @return list<array<string, mixed>> */
    public function history(CurrentUser $user, int $childId, string $from, string $to): array
    {
        $this->policy->child($user, $childId, 'attendance.read');

        return $this->historyRows($childId, $from, $to);
    }

    /** @return list<array<string, mixed>> */
    public function historyRows(int $childId, string $from, string $to): array
    {
        return array_map(static fn(array $r): array => [
            'day' => $r['day'],
            'status' => $r['status'],
            'check_in_at' => $r['check_in_at'],
            'check_out_at' => $r['check_out_at'],
            'picked_up_by' => $r['picked_up_by_name'],
        ], $this->db->all(
            'SELECT a.day, a.status, a.check_in_at, a.check_out_at, pl.picked_up_by_name FROM attendance_records a LEFT JOIN pickup_logs pl ON pl.attendance_id = a.id
             WHERE a.child_id = ? AND a.day BETWEEN ? AND ? ORDER BY a.day DESC',
            [$childId, $from, $to],
        ));
    }

    /**
     * Attendance statistics per group for a month.
     *
     * @return list<array<string, mixed>>
     */
    public function stats(CurrentUser $user, ?int $facilityId, string $month): array
    {
        $facilities = $this->policy->facilities($user, 'attendance.read', $facilityId);
        [$in, $params] = Database::in('g.facility_id', $facilities);
        $from = $month . '-01';
        $to = (new \DateTimeImmutable($from))->modify('last day of this month')->format('Y-m-d');
        $rows = $this->db->all(
            "SELECT g.id, g.name, g.color, f.short_name AS facility,
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present_days,
                SUM(CASE WHEN a.status = 'absent_sick' THEN 1 ELSE 0 END) AS sick_days,
                SUM(CASE WHEN a.status IN ('absent_excused', 'absent_unexcused') THEN 1 ELSE 0 END) AS other_absence_days,
                COUNT(a.id) AS records
             FROM kita_groups g JOIN facilities f ON f.id = g.facility_id
             LEFT JOIN attendance_records a ON a.group_id = g.id AND a.day BETWEEN ? AND ?
             WHERE {$in} GROUP BY g.id, g.name, g.color, f.short_name ORDER BY f.short_name, g.name",
            array_merge([$from, $to], $params),
        );
        $rows = array_values(array_filter(
            $rows,
            fn(array $g): bool => !$user->isGroupScopedIn((int) ($this->db->value('SELECT facility_id FROM kita_groups WHERE id = ?', [$g['id']]) ?? 0)) || in_array((int) $g['id'], $user->groupIds, true),
        ));

        return array_map(static function (array $r): array {
            $records = (int) $r['records'];

            return [
                'group_id' => (int) $r['id'],
                'group' => $r['name'],
                'color' => $r['color'],
                'facility' => $r['facility'],
                'present_days' => (int) $r['present_days'],
                'sick_days' => (int) $r['sick_days'],
                'other_absence_days' => (int) $r['other_absence_days'],
                'attendance_rate' => $records > 0 ? round((int) $r['present_days'] / $records * 100, 1) : null,
            ];
        }, $rows);
    }

    /**
     * Attendance per day and group for charts. Counts only, no names; days without records are left out.
     *
     * @return list<array<string, mixed>>
     */
    public function daily(CurrentUser $user, ?int $facilityId, string $from, string $to, ?int $groupId): array
    {
        [$scope, $params] = $this->policy->childScope($user, 'attendance.read', $facilityId);
        $sql = "SELECT a.day, g.id, g.name, g.color, g.facility_id,
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN a.status = 'absent_sick' THEN 1 ELSE 0 END) AS sick,
                SUM(CASE WHEN a.status = 'absent_excused' THEN 1 ELSE 0 END) AS excused,
                SUM(CASE WHEN a.status = 'absent_unexcused' THEN 1 ELSE 0 END) AS unexcused,
                COUNT(a.id) AS total
             FROM attendance_records a JOIN children c ON c.id = a.child_id JOIN kita_groups g ON g.id = a.group_id
             WHERE {$scope} AND a.day BETWEEN ? AND ?";
        $params = array_merge($params, [$from, $to]);
        if ($groupId !== null) {
            $sql .= ' AND a.group_id = ?';
            $params[] = $groupId;
        }

        return array_map(static fn(array $r): array => [
            'day' => $r['day'],
            'group_id' => (int) $r['id'],
            'group' => $r['name'],
            'color' => $r['color'],
            'facility_id' => (int) $r['facility_id'],
            'present' => (int) $r['present'],
            'sick' => (int) $r['sick'],
            'excused' => (int) $r['excused'],
            'unexcused' => (int) $r['unexcused'],
            'total' => (int) $r['total'],
        ], $this->db->all($sql . ' GROUP BY a.day, g.id, g.name, g.color, g.facility_id ORDER BY a.day, g.id', $params));
    }

    /**
     * Daily attendance for a facility and date range (report + CSV export).
     *
     * @return list<array<string, mixed>>
     */
    public function report(CurrentUser $user, ?int $facilityId, string $from, string $to, ?int $groupId): array
    {
        [$scope, $params] = $this->policy->childScope($user, 'attendance.read', $facilityId);
        $sql = "SELECT a.day, c.id AS child_id, c.first_name, c.last_name, g.name AS group_name, a.status, a.check_in_at, a.check_out_at, pl.picked_up_by_name
                FROM attendance_records a JOIN children c ON c.id = a.child_id JOIN kita_groups g ON g.id = a.group_id
                LEFT JOIN pickup_logs pl ON pl.attendance_id = a.id
                WHERE {$scope} AND a.day BETWEEN ? AND ?";
        $params = array_merge($params, [$from, $to]);
        if ($groupId !== null) {
            $sql .= ' AND a.group_id = ?';
            $params[] = $groupId;
        }

        return $this->db->all($sql . ' ORDER BY a.day DESC, g.name, c.last_name LIMIT 5000', $params);
    }

    // ---- absence notices ----------------------------------------------

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function reportAbsence(CurrentUser $user, array $data): array
    {
        $childId = (int) $data['child_id'];
        $isGuardian = $user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId);
        if (!$isGuardian) {
            $this->policy->child($user, $childId, 'attendance.write');
        }
        if ((string) $data['date_to'] < (string) $data['date_from']) {
            throw ApiException::validation(['date_to' => ['Das Ende liegt vor dem Beginn.']]);
        }
        if ($isGuardian && (string) $data['date_to'] < $this->clock->today()) {
            throw ApiException::validation(['date_to' => ['Abwesenheiten können nicht rückwirkend gemeldet werden.']]);
        }
        $id = $this->db->insert('absence_notices', [
            'child_id' => $childId,
            'reported_by' => $user->id,
            'date_from' => $data['date_from'],
            'date_to' => $data['date_to'],
            'reason' => $data['reason'],
            'note' => $data['note'] ?? null,
            'created_at' => $this->clock->stamp(),
        ]);
        // Meals for absent days are cancelled automatically when still allowed.
        $this->db->execute(
            "UPDATE meal_orders SET status = 'cancelled', changed_by = ?, changed_at = ? WHERE child_id = ? AND day BETWEEN ? AND ? AND day > ? AND status = 'ordered'",
            [$user->id, $this->clock->stamp(), $childId, $data['date_from'], $data['date_to'], $this->clock->today()],
        );
        $child = $this->db->one('SELECT first_name, facility_id FROM children WHERE id = ?', [$childId]) ?? [];
        if ($isGuardian) {
            $this->notifier->toGroupStaff($childId, 'absence', sprintf('Abwesenheit gemeldet: %s', $child['first_name'] ?? ''), sprintf('%s bis %s (%s)', $data['date_from'], $data['date_to'], $data['reason']), '/anwesenheit');
        }
        $this->audit->log('absence.reported', 'child', $childId, isset($child['facility_id']) ? (int) $child['facility_id'] : null);

        return $this->notice($id);
    }

    /** @return list<array<string, mixed>> */
    public function notices(CurrentUser $user, ?int $facilityId, string $from, string $to): array
    {
        if ($user->can('parent.portal') && !$user->isStaff()) {
            $ids = $this->policy->ownChildIds($user);
            [$scope, $params] = Database::in('c.id', $ids);
        } else {
            [$scope, $params] = $this->policy->childScope($user, 'attendance.read', $facilityId);
        }

        return array_map([$this, 'castNotice'], $this->db->all(
            "SELECT n.*, c.first_name, c.last_name FROM absence_notices n JOIN children c ON c.id = n.child_id
             WHERE {$scope} AND n.date_to >= ? AND n.date_from <= ? ORDER BY n.date_from DESC LIMIT 500",
            array_merge($params, [$from, $to]),
        ));
    }

    public function withdrawNotice(CurrentUser $user, int $id): void
    {
        $notice = $this->db->one('SELECT * FROM absence_notices WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        $isGuardian = $user->can('parent.portal') && $this->policy->isGuardianOf($user, (int) $notice['child_id']);
        if (!$isGuardian) {
            $this->policy->child($user, (int) $notice['child_id'], 'attendance.write');
        } elseif ((string) $notice['date_from'] < $this->clock->today()) {
            throw ApiException::businessRule('Bereits begonnene Abwesenheiten können nicht zurückgezogen werden.');
        }
        $this->db->delete('absence_notices', ['id' => $id]);
        $this->audit->log('absence.withdrawn', 'child', (int) $notice['child_id']);
    }

    /** @return list<array<string, mixed>> */
    public function pickupLogs(CurrentUser $user, ?int $facilityId, string $day): array
    {
        [$scope, $params] = $this->policy->childScope($user, 'attendance.read', $facilityId);

        return $this->db->all(
            "SELECT pl.id, pl.picked_up_by_name, pl.created_at, c.id AS child_id, c.first_name, c.last_name, g.name AS group_name,
                u.first_name AS recorded_by_first, u.last_name AS recorded_by_last
             FROM pickup_logs pl JOIN attendance_records a ON a.id = pl.attendance_id JOIN children c ON c.id = a.child_id
             JOIN kita_groups g ON g.id = a.group_id LEFT JOIN users u ON u.id = pl.recorded_by
             WHERE {$scope} AND a.day = ? ORDER BY pl.created_at DESC",
            array_merge($params, [$day]),
        );
    }

    private function authorizedPickupName(int $childId, ?int $guardianId, ?int $pickupPersonId, string $day): string
    {
        if (($guardianId === null) === ($pickupPersonId === null)) {
            throw ApiException::validation(['picked_up_by' => ['Bitte genau eine abholende Person auswählen.']]);
        }
        if ($guardianId !== null) {
            $g = $this->db->one('SELECT g.first_name, g.last_name FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE cg.child_id = ? AND cg.guardian_id = ? AND cg.has_custody = 1', [$childId, $guardianId]);
            if ($g === null) {
                throw ApiException::businessRule('Diese Person ist nicht abholberechtigt.', 'pickup-not-authorized');
            }

            return $g['first_name'] . ' ' . $g['last_name'];
        }
        $p = $this->db->one('SELECT name FROM pickup_persons WHERE id = ? AND child_id = ? AND (valid_until IS NULL OR valid_until >= ?)', [$pickupPersonId, $childId, $day]);
        if ($p === null) {
            throw ApiException::businessRule('Diese Person ist nicht abholberechtigt.', 'pickup-not-authorized');
        }

        return (string) $p['name'];
    }

    private function currentGroup(int $childId, string $day): ?int
    {
        $id = $this->db->value('SELECT group_id FROM group_assignments WHERE child_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?) LIMIT 1', [$childId, $day, $day]);

        return $id === null ? null : (int) $id;
    }

    /** @return array<string, mixed> */
    private function record(int $id): array
    {
        $r = $this->db->one('SELECT a.*, pl.picked_up_by_name FROM attendance_records a LEFT JOIN pickup_logs pl ON pl.attendance_id = a.id WHERE a.id = ?', [$id]) ?? [];

        return [
            'id' => (int) $r['id'],
            'child_id' => (int) $r['child_id'],
            'group_id' => (int) $r['group_id'],
            'day' => $r['day'],
            'status' => $r['status'],
            'check_in_at' => $r['check_in_at'],
            'check_out_at' => $r['check_out_at'],
            'picked_up_by' => $r['picked_up_by_name'],
        ];
    }

    /** @return array<string, mixed> */
    private function notice(int $id): array
    {
        return $this->castNotice($this->db->one('SELECT n.*, c.first_name, c.last_name FROM absence_notices n JOIN children c ON c.id = n.child_id WHERE n.id = ?', [$id]) ?? []);
    }

    /**
     * @param array<string, mixed> $n
     * @return array<string, mixed>
     */
    private function castNotice(array $n): array
    {
        return [
            'id' => (int) $n['id'],
            'child_id' => (int) $n['child_id'],
            'child_name' => $n['first_name'] . ' ' . $n['last_name'],
            'date_from' => $n['date_from'],
            'date_to' => $n['date_to'],
            'reason' => $n['reason'],
            'note' => $n['note'],
            'created_at' => $n['created_at'],
        ];
    }
}
