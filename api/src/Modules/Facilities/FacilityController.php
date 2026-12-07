<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Facilities;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class FacilityController extends Controller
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
        $this->policy->require($user, 'facilities.read');
        // A new carrier legitimately has no facilities yet: empty list, not 403.
        $ids = $user->facilitiesFor('facilities.read');
        [$in, $params] = Database::in('f.id', $ids);
        $today = $this->clock->today();
        $rows = $this->db->all(
            "SELECT f.*,
                (SELECT COUNT(*) FROM children c WHERE c.facility_id = f.id AND c.status = 'active') AS children_count,
                (SELECT COUNT(*) FROM kita_groups g WHERE g.facility_id = f.id) AS group_count,
                (SELECT COUNT(*) FROM staff s WHERE s.facility_id = f.id) AS staff_count,
                (SELECT COUNT(*) FROM attendance_records a JOIN children c2 ON c2.id = a.child_id WHERE c2.facility_id = f.id AND a.day = ? AND a.status = 'present') AS present_today
             FROM facilities f WHERE {$in} ORDER BY f.id",
            array_merge([$today], $params),
        );

        return $this->ok($response, array_map([self::class, 'present'], $rows));
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $this->policy->requireFacility($this->user($request), 'facilities.read', $id);
        $row = $this->db->one('SELECT * FROM facilities WHERE id = ?', [$id]) ?? throw ApiException::notFound();

        return $this->ok($response, self::present($row));
    }

    /** Carrier admin creates a new facility. */
    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'facilities.write');
        if (!$user->hasRole(\KitaPlus\Auth\Role::TRAEGER)) {
            throw ApiException::forbidden();
        }
        $data = $this->validate($request, [
            'name' => 'required|string|max:191',
            'short_name' => 'required|string|max:40',
            'street' => 'required|string|max:191',
            'zip' => 'required|string|max:10',
            'city' => 'required|string|max:100',
            'phone' => 'required|string|max:40',
            'email' => 'required|email|max:191',
            'capacity' => 'required|int|min:1|max:500',
            'opens_at' => 'required|time',
            'closes_at' => 'required|time',
        ]);
        $id = $this->db->insert('facilities', $data + ['carrier_id' => $user->carrierId, 'created_at' => $this->clock->stamp()]);
        $this->audit->log('facility.created', 'facility', $id, $id);
        $row = $this->db->one('SELECT * FROM facilities WHERE id = ?', [$id]) ?? throw ApiException::notFound();

        return $this->created($response, self::present($row));
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $user = $this->user($request);
        $this->policy->requireFacility($user, 'facilities.write', $id);
        $data = $this->validate($request, [
            'name' => 'string|max:191',
            'phone' => 'string|max:40',
            'email' => 'email|max:191',
            'capacity' => 'int|min:1|max:500',
            'opens_at' => 'time',
            'closes_at' => 'time',
            'meal_order_cutoff' => 'time',
            'offer_deadline_days' => 'int|min:1|max:60',
        ]);
        if ($data !== []) {
            $this->db->update('facilities', $data + ['updated_at' => $this->clock->stamp()], ['id' => $id]);
            $this->audit->log('facility.updated', 'facility', $id, $id, ['fields' => array_keys($data)]);
        }

        return $this->show($request, $response, $args);
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function present(array $row): array
    {
        foreach (['id', 'carrier_id', 'capacity', 'offer_deadline_days', 'children_count', 'group_count', 'staff_count', 'present_today'] as $key) {
            if (isset($row[$key])) {
                $row[$key] = (int) $row[$key];
            }
        }
        foreach (['opens_at', 'closes_at', 'meal_order_cutoff'] as $key) {
            if (isset($row[$key])) {
                $row[$key] = substr((string) $row[$key], 0, 5);
            }
        }

        return $row;
    }
}
