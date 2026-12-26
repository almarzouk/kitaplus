<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Staff;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Domain\RatioChecker;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

final class StaffService
{
    public const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(CurrentUser $user, ?int $facilityId): array
    {
        $facilities = $this->policy->facilities($user, 'staff.read', $facilityId);
        [$in, $params] = Database::in('s.facility_id', $facilities);
        $today = $this->clock->today();

        return array_map(fn(array $r): array => $this->present($r), $this->db->all(
            "SELECT s.*, g.name AS group_name, g.color AS group_color, f.short_name AS facility,
                (SELECT a.reason FROM staff_absences a WHERE a.staff_id = s.id AND a.date_from <= ? AND a.date_to >= ? LIMIT 1) AS absent_today
             FROM staff s JOIN facilities f ON f.id = s.facility_id LEFT JOIN kita_groups g ON g.id = s.group_id
             WHERE {$in} ORDER BY f.short_name, s.last_name, s.first_name",
            array_merge([$today, $today], $params),
        ));
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $id): array
    {
        $row = $this->load($user, $id, 'staff.read');
        $result = $this->present($row);
        $result['qualifications'] = $this->db->all('SELECT id, title, obtained_on, valid_until FROM staff_qualifications WHERE staff_id = ? ORDER BY obtained_on DESC', [$id]);
        $result['absences'] = $this->db->all('SELECT id, date_from, date_to, reason FROM staff_absences WHERE staff_id = ? ORDER BY date_from DESC LIMIT 20', [$id]);
        $today = $this->clock->today();
        $result['upcoming_shifts'] = $this->db->all(
            'SELECT sh.id, sh.day, sh.starts_at, sh.ends_at, g.name AS group_name FROM shifts sh JOIN kita_groups g ON g.id = sh.group_id WHERE sh.staff_id = ? AND sh.day >= ? ORDER BY sh.day, sh.starts_at LIMIT 15',
            [$id, $today],
        );

        return $result;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function create(CurrentUser $user, array $data): array
    {
        $facilityId = (int) $data['facility_id'];
        $this->policy->requireFacility($user, 'staff.write', $facilityId);
        $this->assertGroupInFacility($data['group_id'] ?? null, $facilityId);
        $id = $this->db->insert('staff', [
            'facility_id' => $facilityId,
            'group_id' => $data['group_id'] ?? null,
            'first_name' => $data['first_name'],
            'last_name' => $data['last_name'],
            'position' => $data['position'],
            'weekly_hours' => $data['weekly_hours'],
            'counts_for_ratio' => (bool) ($data['counts_for_ratio'] ?? true),
            'employed_since' => $data['employed_since'],
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('staff.created', 'staff', $id, $facilityId);

        return $this->show($user, $id);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function update(CurrentUser $user, int $id, array $data): array
    {
        $row = $this->load($user, $id, 'staff.write');
        if (array_key_exists('group_id', $data)) {
            $this->assertGroupInFacility($data['group_id'], (int) $row['facility_id']);
        }
        $fields = array_intersect_key($data, array_flip(['first_name', 'last_name', 'position', 'weekly_hours', 'counts_for_ratio', 'group_id']));
        if ($fields !== []) {
            $this->db->update('staff', $fields + ['updated_at' => $this->clock->stamp()], ['id' => $id]);
            $this->audit->log('staff.updated', 'staff', $id, (int) $row['facility_id'], ['fields' => array_keys($fields)]);
        }

        return $this->show($user, $id);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function addQualification(CurrentUser $user, int $id, array $data): array
    {
        $this->load($user, $id, 'staff.write');
        $this->db->insert('staff_qualifications', ['staff_id' => $id, 'title' => $data['title'], 'obtained_on' => $data['obtained_on'], 'valid_until' => $data['valid_until'] ?? null]);

        return $this->show($user, $id);
    }

    /** @return list<array<string, mixed>> */
    public function shifts(CurrentUser $user, ?int $facilityId, string $from, string $to, ?int $groupId): array
    {
        if ($user->can('staff.read')) {
            $facilities = $this->policy->facilities($user, 'staff.read', $facilityId);
            [$where, $params] = Database::in('g.facility_id', $facilities);
        } else {
            $this->policy->require($user, 'shifts.own');
            $where = 's.user_id = ?';
            $params = [$user->id];
        }
        if ($groupId !== null) {
            $where .= ' AND sh.group_id = ?';
            $params[] = $groupId;
        }

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'staff_id' => (int) $r['staff_id'],
            'staff' => $r['first_name'] . ' ' . $r['last_name'],
            'group_id' => (int) $r['group_id'],
            'group' => $r['group_name'],
            'color' => $r['color'],
            'day' => $r['day'],
            'starts_at' => substr((string) $r['starts_at'], 0, 5),
            'ends_at' => substr((string) $r['ends_at'], 0, 5),
            'is_substitute' => $r['substitute_for_id'] !== null,
            'staff_absent' => $r['absent'] !== null,
        ], $this->db->all(
            "SELECT sh.*, s.first_name, s.last_name, g.name AS group_name, g.color,
                (SELECT a.id FROM staff_absences a WHERE a.staff_id = sh.staff_id AND a.date_from <= sh.day AND a.date_to >= sh.day LIMIT 1) AS absent
             FROM shifts sh JOIN staff s ON s.id = sh.staff_id JOIN kita_groups g ON g.id = sh.group_id
             WHERE {$where} AND sh.day BETWEEN ? AND ? ORDER BY sh.day, g.name, sh.starts_at",
            array_merge($params, [$from, $to]),
        ));
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function createShift(CurrentUser $user, array $data): array
    {
        $staff = $this->load($user, (int) $data['staff_id'], 'staff.write');
        $group = $this->policy->group($user, (int) $data['group_id'], 'staff.write');
        if ((int) $group['facility_id'] !== (int) $staff['facility_id']) {
            throw ApiException::businessRule('Mitarbeitende/r und Gruppe gehören zu verschiedenen Einrichtungen.');
        }
        if ((string) $data['ends_at'] <= (string) $data['starts_at']) {
            throw ApiException::validation(['ends_at' => ['Das Schichtende muss nach dem Beginn liegen.']]);
        }
        $overlap = $this->db->value(
            'SELECT 1 FROM shifts WHERE staff_id = ? AND day = ? AND starts_at < ? AND ends_at > ? LIMIT 1',
            [$staff['id'], $data['day'], $data['ends_at'], $data['starts_at']],
        );
        if ($overlap !== null) {
            throw ApiException::conflict('Die Schicht überschneidet sich mit einer bestehenden Schicht.');
        }
        $id = $this->db->insert('shifts', [
            'staff_id' => $staff['id'],
            'group_id' => $group['id'],
            'day' => $data['day'],
            'starts_at' => $data['starts_at'],
            'ends_at' => $data['ends_at'],
            'substitute_for_id' => $data['substitute_for_id'] ?? null,
        ]);
        $this->audit->log('shift.created', 'shift', $id, (int) $group['facility_id']);

        return ['id' => $id];
    }

    public function deleteShift(CurrentUser $user, int $id): void
    {
        $shift = $this->db->one('SELECT sh.*, g.facility_id FROM shifts sh JOIN kita_groups g ON g.id = sh.group_id WHERE sh.id = ?', [$id]) ?? throw ApiException::forbidden();
        $this->policy->requireFacility($user, 'staff.write', (int) $shift['facility_id']);
        $this->db->delete('shifts', ['id' => $id]);
        $this->audit->log('shift.deleted', 'shift', $id, (int) $shift['facility_id']);
    }

    /**
     * Assigns a substitute for the shift of an absent colleague.
     * @return array<string, mixed>
     */
    public function substitute(CurrentUser $user, int $shiftId, int $staffId): array
    {
        $shift = $this->db->one('SELECT * FROM shifts WHERE id = ?', [$shiftId]) ?? throw ApiException::forbidden();
        if ($this->isAbsent($staffId, (string) $shift['day'])) {
            throw ApiException::businessRule('Die Vertretung ist an diesem Tag selbst abwesend.');
        }
        $result = $this->createShift($user, [
            'staff_id' => $staffId,
            'group_id' => (int) $shift['group_id'],
            'day' => $shift['day'],
            'starts_at' => substr((string) $shift['starts_at'], 0, 5),
            'ends_at' => substr((string) $shift['ends_at'], 0, 5),
            'substitute_for_id' => $shiftId,
        ]);
        $sub = $this->db->one('SELECT user_id FROM staff WHERE id = ?', [$staffId]);
        if ($sub !== null && $sub['user_id'] !== null) {
            $this->notifier->toUser((int) $sub['user_id'], 'substitution', 'Vertretung eingeplant', sprintf('%s, %s – %s Uhr', $shift['day'], substr((string) $shift['starts_at'], 0, 5), substr((string) $shift['ends_at'], 0, 5)), '/dienstplan');
        }

        return $result;
    }

    /** @return list<array<string, mixed>> */
    public function absences(CurrentUser $user, ?int $facilityId, string $from, string $to): array
    {
        $facilities = $this->policy->facilities($user, 'staff.read', $facilityId);
        [$in, $params] = Database::in('s.facility_id', $facilities);

        return $this->db->all(
            "SELECT a.id, a.staff_id, a.date_from, a.date_to, a.reason, s.first_name, s.last_name FROM staff_absences a JOIN staff s ON s.id = a.staff_id
             WHERE {$in} AND a.date_to >= ? AND a.date_from <= ? ORDER BY a.date_from",
            array_merge($params, [$from, $to]),
        );
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function reportAbsence(CurrentUser $user, array $data): array
    {
        $staff = $this->load($user, (int) $data['staff_id'], 'staff.write');
        if ((string) $data['date_to'] < (string) $data['date_from']) {
            throw ApiException::validation(['date_to' => ['Das Ende liegt vor dem Beginn.']]);
        }
        $id = $this->db->insert('staff_absences', [
            'staff_id' => $staff['id'],
            'date_from' => $data['date_from'],
            'date_to' => $data['date_to'],
            'reason' => $data['reason'],
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('staff.absence_reported', 'staff', (int) $staff['id'], (int) $staff['facility_id'], ['reason' => $data['reason']]);
        $ratio = $this->ratioCheck($user, (int) $staff['facility_id'], (string) $data['date_from']);

        return ['id' => $id, 'ratio' => $ratio];
    }

    /** @return list<array<string, mixed>> */
    public function ratioRules(CurrentUser $user): array
    {
        $this->policy->require($user, 'ratio.read');

        return array_map(static fn(array $r): array => ['id' => (int) $r['id'], 'age_band' => $r['age_band'], 'children_per_staff' => (int) $r['children_per_staff'], 'label' => $r['label']], $this->db->all('SELECT * FROM ratio_rules WHERE carrier_id = ? ORDER BY id', [$user->carrierId]));
    }

    /** @return list<array<string, mixed>> */
    public function updateRatioRule(CurrentUser $user, int $id, int $childrenPerStaff, string $label): array
    {
        $this->policy->require($user, 'settings.write');
        $rule = $this->db->one('SELECT * FROM ratio_rules WHERE id = ? AND carrier_id = ?', [$id, $user->carrierId]) ?? throw ApiException::notFound();
        $this->db->update('ratio_rules', ['children_per_staff' => $childrenPerStaff, 'label' => $label], ['id' => $rule['id']]);
        $this->audit->log('ratio_rule.updated', 'ratio_rule', $id, null, ['children_per_staff' => $childrenPerStaff]);

        return $this->ratioRules($user);
    }

    /**
     * Staffing ratio per group and hour for a day. Absent staff do not
     * count; children with an absence notice or recorded absence neither.
     *
     * @return array<string, mixed>
     */
    public function ratioCheck(CurrentUser $user, int $facilityId, string $day): array
    {
        $this->policy->requireFacility($user, 'ratio.read', $facilityId);
        $rules = [];
        foreach ($this->db->all('SELECT age_band, children_per_staff FROM ratio_rules WHERE carrier_id = (SELECT carrier_id FROM facilities WHERE id = ?)', [$facilityId]) as $r) {
            $rules[(string) $r['age_band']] = (int) $r['children_per_staff'];
        }
        $checker = new RatioChecker($rules);
        $weekday = (int) (new \DateTimeImmutable($day))->format('N');
        $groups = $this->db->all('SELECT * FROM kita_groups WHERE facility_id = ? ORDER BY name', [$facilityId]);
        $result = [];
        $alerts = 0;
        foreach ($groups as $g) {
            $shifts = $this->db->all(
                'SELECT sh.id, sh.starts_at, sh.ends_at, s.id AS staff_id, s.first_name, s.last_name,
                    (SELECT a.reason FROM staff_absences a WHERE a.staff_id = s.id AND a.date_from <= ? AND a.date_to >= ? LIMIT 1) AS absent
                 FROM shifts sh JOIN staff s ON s.id = sh.staff_id WHERE sh.group_id = ? AND sh.day = ? AND s.counts_for_ratio = 1',
                [$day, $day, $g['id'], $day],
            );
            $present = array_values(array_filter($shifts, static fn(array $s): bool => $s['absent'] === null));
            $children = $weekday >= 6 ? [] : $this->db->all(
                "SELECT bs.daily_start, bs.daily_end FROM group_assignments ga
                 JOIN children c ON c.id = ga.child_id
                 JOIN care_contracts cc ON cc.child_id = c.id AND cc.start_date <= ? AND (cc.end_date IS NULL OR cc.end_date >= ?)
                 JOIN booking_schedules bs ON bs.contract_id = cc.id AND bs.valid_from <= ? AND (bs.valid_to IS NULL OR bs.valid_to >= ?)
                 WHERE ga.group_id = ? AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) AND c.status = 'active'
                   AND NOT EXISTS (SELECT 1 FROM absence_notices n WHERE n.child_id = c.id AND n.date_from <= ? AND n.date_to >= ?)
                   AND NOT EXISTS (SELECT 1 FROM attendance_records a WHERE a.child_id = c.id AND a.day = ? AND a.status <> 'present')",
                [$day, $day, $day, $day, $g['id'], $day, $day, $day, $day, $day],
            );
            $slots = $checker->check(
                array_map(static fn(array $s): array => ['start' => substr((string) $s['starts_at'], 0, 5), 'end' => substr((string) $s['ends_at'], 0, 5)], $present),
                array_map(static fn(array $c): array => ['start' => substr((string) $c['daily_start'], 0, 5), 'end' => substr((string) $c['daily_end'], 0, 5)], $children),
                (string) $g['age_band'],
                self::HOURS,
            );
            $short = array_values(array_filter($slots, static fn(array $s): bool => !$s['ok']));
            if ($short !== []) {
                $alerts++;
            }
            $result[] = [
                'group_id' => (int) $g['id'],
                'group' => $g['name'],
                'color' => $g['color'],
                'age_band' => $g['age_band'],
                'children_expected' => count($children),
                'ok' => $short === [],
                'short_hours' => array_map(static fn(array $s): int => $s['hour'], $short),
                'slots' => $slots,
                'absent_staff' => array_values(array_map(static fn(array $s): array => ['shift_id' => (int) $s['id'], 'staff_id' => (int) $s['staff_id'], 'name' => $s['first_name'] . ' ' . $s['last_name'], 'reason' => $s['absent'], 'starts_at' => substr((string) $s['starts_at'], 0, 5), 'ends_at' => substr((string) $s['ends_at'], 0, 5)], array_filter($shifts, static fn(array $s): bool => $s['absent'] !== null))),
            ];
        }

        return [
            'facility_id' => $facilityId,
            'day' => $day,
            'alerts' => $alerts,
            'groups' => $result,
            'available_substitutes' => $this->availableSubstitutes($facilityId, $day),
        ];
    }

    /**
     * The ratio check for Monday to Friday of one week, reduced to the gaps.
     *
     * @return array{week_start: string, days: list<string>, gaps: list<array<string, mixed>>}
     */
    public function ratioWeek(CurrentUser $user, ?int $facilityId, string $day): array
    {
        $facilities = $this->policy->facilities($user, 'ratio.read', $facilityId);
        $date = new \DateTimeImmutable($day);
        $monday = $date->modify('-' . ((int) $date->format('N') - 1) . ' days');
        $days = array_map(static fn(int $i): string => $monday->modify('+' . $i . ' days')->format('Y-m-d'), range(0, 4));
        $gaps = [];
        foreach ($facilities as $fid) {
            foreach ($days as $d) {
                foreach ($this->ratioCheck($user, $fid, $d)['groups'] as $g) {
                    foreach ($g['slots'] as $slot) {
                        if (!$slot['ok']) {
                            $gaps[] = ['day' => $d, 'hour' => $slot['hour'], 'facility_id' => $fid, 'group_id' => $g['group_id'], 'group' => $g['group'], 'color' => $g['color'], 'missing' => $slot['required'] - $slot['staff']];
                        }
                    }
                }
            }
        }

        return ['week_start' => $days[0], 'days' => $days, 'gaps' => $gaps];
    }

    /** @return list<array<string, mixed>> */
    private function availableSubstitutes(int $facilityId, string $day): array
    {
        return array_map(static fn(array $s): array => ['id' => (int) $s['id'], 'name' => $s['first_name'] . ' ' . $s['last_name'], 'position' => $s['position']], $this->db->all(
            'SELECT s.id, s.first_name, s.last_name, s.position FROM staff s WHERE s.facility_id = ? AND s.counts_for_ratio = 1
               AND NOT EXISTS (SELECT 1 FROM shifts sh WHERE sh.staff_id = s.id AND sh.day = ?)
               AND NOT EXISTS (SELECT 1 FROM staff_absences a WHERE a.staff_id = s.id AND a.date_from <= ? AND a.date_to >= ?)
             ORDER BY s.last_name',
            [$facilityId, $day, $day, $day],
        ));
    }

    private function isAbsent(int $staffId, string $day): bool
    {
        return $this->db->value('SELECT 1 FROM staff_absences WHERE staff_id = ? AND date_from <= ? AND date_to >= ?', [$staffId, $day, $day]) !== null;
    }

    private function assertGroupInFacility(mixed $groupId, int $facilityId): void
    {
        if ($groupId === null) {
            return;
        }
        if ($this->db->value('SELECT 1 FROM kita_groups WHERE id = ? AND facility_id = ?', [(int) $groupId, $facilityId]) === null) {
            throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
        }
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id, string $permission): array
    {
        $row = $this->db->one('SELECT s.*, g.name AS group_name, g.color AS group_color, f.short_name AS facility FROM staff s JOIN facilities f ON f.id = s.facility_id LEFT JOIN kita_groups g ON g.id = s.group_id WHERE s.id = ?', [$id]);
        if ($row === null) {
            throw ApiException::forbidden();
        }
        $this->policy->requireFacility($user, $permission, (int) $row['facility_id']);

        return $row;
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private function present(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'facility_id' => (int) $r['facility_id'],
            'facility' => $r['facility'] ?? null,
            'first_name' => $r['first_name'],
            'last_name' => $r['last_name'],
            'position' => $r['position'],
            'weekly_hours' => (int) $r['weekly_hours'],
            'counts_for_ratio' => (int) $r['counts_for_ratio'] === 1,
            'employed_since' => $r['employed_since'],
            'group' => $r['group_id'] === null ? null : ['id' => (int) $r['group_id'], 'name' => $r['group_name'], 'color' => $r['group_color']],
            'has_login' => $r['user_id'] !== null,
            'absent_today' => $r['absent_today'] ?? null,
        ];
    }
}
