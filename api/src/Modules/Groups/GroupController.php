<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Groups;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class GroupController extends Controller
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $facilities = $this->policy->facilities($user, 'groups.read', $this->facilityId($request));
        [$in, $params] = Database::in('g.facility_id', $facilities);
        $today = $this->clock->today();
        $rows = $this->db->all(
            "SELECT g.*, f.short_name AS facility,
                (SELECT COUNT(*) FROM group_assignments ga JOIN children c ON c.id = ga.child_id WHERE ga.group_id = g.id AND c.status = 'active' AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?)) AS children_count,
                (SELECT COUNT(*) FROM attendance_records a WHERE a.group_id = g.id AND a.day = ? AND a.status = 'present' AND a.check_out_at IS NULL) AS present_now,
                (SELECT COUNT(*) FROM staff s WHERE s.group_id = g.id) AS staff_count
             FROM kita_groups g JOIN facilities f ON f.id = g.facility_id WHERE {$in} ORDER BY g.facility_id, g.name",
            array_merge([$today, $today, $today], $params),
        );
        $rows = array_values(array_filter($rows, fn(array $g): bool => !$user->isGroupScopedIn((int) $g['facility_id']) || in_array((int) $g['id'], $user->groupIds, true)));

        return $this->ok($response, array_map([self::class, 'present'], $rows));
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $group = $this->policy->group($user, $this->id($args));
        $today = $this->clock->today();
        $children = $this->db->all(
            "SELECT c.id, c.first_name, c.last_name, c.birth_date, h.allergies FROM group_assignments ga JOIN children c ON c.id = ga.child_id LEFT JOIN health_notes h ON h.child_id = c.id
             WHERE ga.group_id = ? AND c.status = 'active' AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) ORDER BY c.first_name",
            [$group['id'], $today, $today],
        );
        $staff = $this->db->all('SELECT id, first_name, last_name, position FROM staff WHERE group_id = ? ORDER BY last_name', [$group['id']]);
        $showHealth = $user->can('health.read');
        $result = self::present($group);
        $result['children'] = array_map(static fn(array $c): array => [
            'id' => (int) $c['id'],
            'first_name' => $c['first_name'],
            'last_name' => $c['last_name'],
            'birth_date' => $c['birth_date'],
            'has_allergies' => $showHealth ? ($c['allergies'] !== null && $c['allergies'] !== '') : null,
        ], $children);
        $result['staff'] = array_map(static fn(array $s): array => ['id' => (int) $s['id']] + $s, $staff);

        return $this->ok($response, $result);
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'name' => 'required|string|max:100',
            'color' => 'required|string|max:20',
            'age_band' => 'required|in:u3,ue3,mixed',
            'capacity' => 'required|int|min:1|max:40',
            'room' => 'string|max:60',
        ]);
        $this->policy->requireFacility($user, 'groups.write', (int) $data['facility_id']);
        $id = $this->db->insert('kita_groups', $data + ['created_at' => $this->clock->stamp()]);
        $this->audit->log('group.created', 'group', $id, (int) $data['facility_id']);

        return $this->created($response, self::present($this->db->one('SELECT * FROM kita_groups WHERE id = ?', [$id]) ?? []));
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $group = $this->policy->group($user, $this->id($args), 'groups.write');
        $data = $this->validate($request, [
            'name' => 'string|max:100',
            'color' => 'string|max:20',
            'age_band' => 'in:u3,ue3,mixed',
            'capacity' => 'int|min:1|max:40',
            'room' => 'nullable|string|max:60',
        ]);
        if ($data !== []) {
            $this->db->update('kita_groups', $data + ['updated_at' => $this->clock->stamp()], ['id' => $group['id']]);
            $this->audit->log('group.updated', 'group', (int) $group['id'], (int) $group['facility_id'], ['fields' => array_keys($data)]);
        }

        return $this->show($request, $response, $args);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function present(array $row): array
    {
        foreach (['id', 'facility_id', 'capacity', 'children_count', 'present_now', 'staff_count'] as $k) {
            if (isset($row[$k])) {
                $row[$k] = (int) $row[$k];
            }
        }
        unset($row['created_at'], $row['updated_at']);

        return $row;
    }

}
