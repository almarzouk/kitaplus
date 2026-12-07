<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Carrier;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Clock;

/**
 * Carrier dashboard and reports across facilities.
 */
final class ReportService
{
    public function __construct(private readonly Database $db, private readonly AccessPolicy $policy, private readonly Clock $clock) {}

    /** @return array<string, mixed> */
    public function dashboard(CurrentUser $user, ?int $facilityId): array
    {
        $facilities = $this->policy->facilities($user, 'reports.read', $facilityId);
        $today = $this->clock->today();
        $rows = [];
        $totals = ['capacity' => 0, 'children' => 0, 'present' => 0, 'staff' => 0, 'waiting' => 0];
        foreach ($facilities as $fid) {
            $f = $this->db->one('SELECT id, name, short_name, city, capacity FROM facilities WHERE id = ?', [$fid]) ?? [];
            $children = (int) $this->db->value("SELECT COUNT(*) FROM children WHERE facility_id = ? AND status = 'active'", [$fid]);
            $u3 = (int) $this->db->value("SELECT COUNT(*) FROM children WHERE facility_id = ? AND status = 'active' AND birth_date > ?", [$fid, (new \DateTimeImmutable($today))->modify('-3 years')->format('Y-m-d')]);
            $present = (int) $this->db->value("SELECT COUNT(*) FROM attendance_records a JOIN children c ON c.id = a.child_id WHERE c.facility_id = ? AND a.day = ? AND a.status = 'present'", [$fid, $today]);
            $staff = (int) $this->db->value('SELECT COUNT(*) FROM staff WHERE facility_id = ?', [$fid]);
            $absentStaff = (int) $this->db->value('SELECT COUNT(*) FROM staff_absences a JOIN staff s ON s.id = a.staff_id WHERE s.facility_id = ? AND a.date_from <= ? AND a.date_to >= ?', [$fid, $today, $today]);
            $waiting = (int) $this->db->value("SELECT COUNT(*) FROM pre_registrations WHERE facility_id = ? AND status IN ('waiting', 'offered')", [$fid]);
            $capacity = (int) ($f['capacity'] ?? 0);
            $rows[] = [
                'id' => $fid,
                'name' => $f['name'] ?? '',
                'short_name' => $f['short_name'] ?? '',
                'city' => $f['city'] ?? '',
                'capacity' => $capacity,
                'children' => $children,
                'u3' => $u3,
                'occupancy_percent' => $capacity > 0 ? round($children / $capacity * 100, 1) : null,
                'present_today' => $present,
                'staff' => $staff,
                'staff_absent_today' => $absentStaff,
                'waiting' => $waiting,
            ];
            $totals['capacity'] += $capacity;
            $totals['children'] += $children;
            $totals['present'] += $present;
            $totals['staff'] += $staff;
            $totals['waiting'] += $waiting;
        }
        $totals['occupancy_percent'] = $totals['capacity'] > 0 ? round($totals['children'] / $totals['capacity'] * 100, 1) : null;
        $result = ['facilities' => $rows, 'totals' => $totals, 'attendance_trend' => $this->attendanceTrend($facilities, 30)];
        if ($user->can('fees.read')) {
            $result['finance'] = [
                'last_runs' => array_map(static fn(array $r): array => ['period' => $r['period'], 'status' => $r['status'], 'total_cents' => (int) $r['total_cents']], $this->db->all('SELECT period, status, total_cents FROM fee_runs WHERE carrier_id = ? ORDER BY period DESC LIMIT 6', [$user->carrierId])),
                'open_returns' => (int) $this->db->value("SELECT COUNT(*) FROM payment_returns pr JOIN fee_items fi ON fi.id = pr.fee_item_id JOIN fee_runs fr ON fr.id = fi.fee_run_id WHERE fr.carrier_id = ? AND pr.status <> 'resolved'", [$user->carrierId]),
            ];
        }

        return $result;
    }

    /**
     * @param list<int> $facilities
     * @return list<array<string, mixed>>
     */
    private function attendanceTrend(array $facilities, int $days): array
    {
        [$in, $params] = Database::in('c.facility_id', $facilities);
        $from = (new \DateTimeImmutable($this->clock->today()))->modify('-' . $days . ' days')->format('Y-m-d');
        $rows = $this->db->all(
            "SELECT a.day, SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present, COUNT(*) AS total
             FROM attendance_records a JOIN children c ON c.id = a.child_id WHERE {$in} AND a.day >= ? GROUP BY a.day ORDER BY a.day",
            array_merge($params, [$from]),
        );

        return array_map(static fn(array $r): array => ['day' => $r['day'], 'present' => (int) $r['present'], 'total' => (int) $r['total']], $rows);
    }

    /** @return list<array<string, mixed>> */
    public function occupancy(CurrentUser $user, ?int $facilityId): array
    {
        $facilities = $this->policy->facilities($user, 'reports.read', $facilityId);
        [$in, $params] = Database::in('g.facility_id', $facilities);
        $today = $this->clock->today();
        $u3Cut = (new \DateTimeImmutable($today))->modify('-3 years')->format('Y-m-d');

        return array_map(static fn(array $r): array => [
            'group_id' => (int) $r['id'],
            'group' => $r['name'],
            'color' => $r['color'],
            'facility' => $r['facility'],
            'age_band' => $r['age_band'],
            'capacity' => (int) $r['capacity'],
            'children' => (int) $r['children'],
            'u3' => (int) $r['u3'],
            'hours_25' => (int) $r['h25'],
            'hours_35' => (int) $r['h35'],
            'hours_45' => (int) $r['h45'],
            'free' => max(0, (int) $r['capacity'] - (int) $r['children']),
        ], $this->db->all(
            "SELECT g.id, g.name, g.color, g.age_band, g.capacity, f.short_name AS facility,
                COUNT(DISTINCT c.id) AS children,
                COUNT(DISTINCT CASE WHEN c.birth_date > ? THEN c.id END) AS u3,
                COUNT(DISTINCT CASE WHEN bs.weekly_hours = 25 THEN c.id END) AS h25,
                COUNT(DISTINCT CASE WHEN bs.weekly_hours = 35 THEN c.id END) AS h35,
                COUNT(DISTINCT CASE WHEN bs.weekly_hours = 45 THEN c.id END) AS h45
             FROM kita_groups g JOIN facilities f ON f.id = g.facility_id
             LEFT JOIN group_assignments ga ON ga.group_id = g.id AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?)
             LEFT JOIN children c ON c.id = ga.child_id AND c.status = 'active'
             LEFT JOIN care_contracts cc ON cc.child_id = c.id AND cc.status = 'active'
             LEFT JOIN booking_schedules bs ON bs.contract_id = cc.id AND bs.valid_to IS NULL
             WHERE {$in} GROUP BY g.id, g.name, g.color, g.age_band, g.capacity, f.short_name ORDER BY f.short_name, g.name",
            array_merge([$u3Cut, $today, $today], $params),
        ));
    }

    /** @return array{0: list<array<string, mixed>>, 1: int} */
    public function audit(CurrentUser $user, ?int $facilityId, \KitaPlus\Http\Support\Pagination $p, ?string $action): array
    {
        $this->policy->require($user, 'audit.read');
        $facilities = $this->policy->facilities($user, 'audit.read', $facilityId);
        [$in, $params] = Database::in('a.facility_id', $facilities);
        // Carrier-wide events (no facility) are visible to the Träger only.
        $where = $user->facilitiesFor('users.manage') !== [] && $facilityId === null ? "({$in} OR a.facility_id IS NULL)" : $in;
        $from = "FROM audit_events a LEFT JOIN users u ON u.id = a.user_id WHERE {$where}";
        if ($user->facilitiesFor('users.manage') !== []) {
            $from .= ' AND (u.id IS NULL OR u.carrier_id = ?)';
            $params[] = $user->carrierId;
        }
        if ($action !== null) {
            $from .= " AND a.action LIKE ? ESCAPE '!'";
            $params[] = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $action) . '%';
        }
        [$rows, $total] = $p->run($this->db, 'a.id, a.action, a.entity_type, a.entity_id, a.facility_id, a.details, a.ip, a.created_at, u.first_name, u.last_name', $from, $params, 'a.created_at DESC, a.id DESC');

        return [array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'action' => $r['action'],
            'entity_type' => $r['entity_type'],
            'entity_id' => $r['entity_id'] === null ? null : (int) $r['entity_id'],
            'facility_id' => $r['facility_id'] === null ? null : (int) $r['facility_id'],
            'details' => $r['details'] === null ? null : json_decode((string) $r['details'], true),
            'ip' => $r['ip'],
            'user' => $r['first_name'] === null ? null : $r['first_name'] . ' ' . $r['last_name'],
            'created_at' => $r['created_at'],
        ], $rows), $total];
    }
}
