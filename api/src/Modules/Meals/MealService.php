<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Meals;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\ParentScope;

/**
 * Weekly meal plans with EU allergen labels, meal orders with a same-day
 * cut-off and the monthly meal count used for billing.
 */
final class MealService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly ParentScope $parentScope,
    ) {}

    /** @return list<array<string, mixed>> */
    public function allergens(): array
    {
        return array_map(static fn(array $a): array => ['id' => (int) $a['id']] + $a, $this->db->all('SELECT id, code, name_de, name_en FROM allergens ORDER BY code'));
    }

    /** @return array<string, mixed>|null */
    public function plan(CurrentUser $user, int $facilityId, string $weekStart): ?array
    {
        $weekStart = self::monday($weekStart);
        $publishedOnly = false;
        if ($user->isStaff()) {
            $this->policy->requireFacility($user, 'meals.read', $facilityId);
        } else {
            $this->policy->require($user, 'parent.portal');
            if (!in_array($facilityId, $this->parentScope->of($user)['facilities'], true)) {
                throw ApiException::forbidden();
            }
            $publishedOnly = true;
        }
        $plan = $this->db->one('SELECT * FROM meal_plans WHERE facility_id = ? AND week_start = ?', [$facilityId, $weekStart]);
        if ($plan === null || ($publishedOnly && (int) $plan['published'] !== 1)) {
            return null;
        }

        return $this->presentPlan($plan);
    }

    /** @return array<string, mixed> */
    public function createPlan(CurrentUser $user, int $facilityId, string $weekStart): array
    {
        $this->policy->requireFacility($user, 'meals.write', $facilityId);
        $weekStart = self::monday($weekStart);
        if ($this->db->value('SELECT 1 FROM meal_plans WHERE facility_id = ? AND week_start = ?', [$facilityId, $weekStart]) !== null) {
            throw ApiException::conflict('Für diese Woche gibt es bereits einen Speiseplan.');
        }
        $id = $this->db->insert('meal_plans', ['facility_id' => $facilityId, 'week_start' => $weekStart, 'created_at' => $this->clock->stamp()]);
        $this->audit->log('meal_plan.created', 'meal_plan', $id, $facilityId);

        return $this->presentPlan($this->db->one('SELECT * FROM meal_plans WHERE id = ?', [$id]) ?? []);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function addItem(CurrentUser $user, int $planId, array $data): array
    {
        $plan = $this->loadPlan($user, $planId, 'meals.write');
        $day = (string) $data['day'];
        $end = (new \DateTimeImmutable((string) $plan['week_start']))->modify('+4 days')->format('Y-m-d');
        if ($day < (string) $plan['week_start'] || $day > $end) {
            throw ApiException::validation(['day' => ['Der Tag liegt nicht in der Woche des Speiseplans.']]);
        }
        $this->db->transaction(function () use ($planId, $data): void {
            $itemId = $this->db->insert('meal_items', [
                'meal_plan_id' => $planId,
                'day' => $data['day'],
                'course' => $data['course'],
                'title' => $data['title'],
                'vegetarian' => (bool) ($data['vegetarian'] ?? false),
            ]);
            $codes = array_values(array_filter((array) ($data['allergen_codes'] ?? []), 'is_string'));
            if ($codes !== []) {
                [$in, $params] = Database::in('code', $codes);
                $ids = array_column($this->db->all("SELECT id FROM allergens WHERE {$in}", $params), 'id');
                $this->db->insertMany('meal_item_allergens', array_map(static fn(mixed $id): array => ['meal_item_id' => $itemId, 'allergen_id' => (int) $id], $ids));
            }
        });

        return $this->presentPlan($plan);
    }

    public function deleteItem(CurrentUser $user, int $itemId): void
    {
        $item = $this->db->one('SELECT * FROM meal_items WHERE id = ?', [$itemId]) ?? throw ApiException::forbidden();
        $this->loadPlan($user, (int) $item['meal_plan_id'], 'meals.write');
        $this->db->delete('meal_item_allergens', ['meal_item_id' => $itemId]);
        $this->db->delete('meal_items', ['id' => $itemId]);
    }

    /** @return array<string, mixed> */
    public function publish(CurrentUser $user, int $planId): array
    {
        $plan = $this->loadPlan($user, $planId, 'meals.write');
        $this->db->update('meal_plans', ['published' => true, 'updated_at' => $this->clock->stamp()], ['id' => $planId]);
        $this->audit->log('meal_plan.published', 'meal_plan', $planId, (int) $plan['facility_id']);

        return $this->presentPlan($this->db->one('SELECT * FROM meal_plans WHERE id = ?', [$planId]) ?? []);
    }

    /**
     * Orders for a child and date range; weekdays without a row count as
     * "not ordered".
     *
     * @return array<string, mixed>
     */
    public function orders(CurrentUser $user, int $childId, string $from, string $to): array
    {
        $child = $this->childForOrders($user, $childId, false);
        $cutoff = (string) $this->db->value('SELECT meal_order_cutoff FROM facilities WHERE id = ?', [$child['facility_id']]);
        $rows = [];
        foreach ($this->db->all('SELECT day, status FROM meal_orders WHERE child_id = ? AND day BETWEEN ? AND ?', [$childId, $from, $to]) as $r) {
            $rows[(string) $r['day']] = (string) $r['status'];
        }
        $days = [];
        $cursor = new \DateTimeImmutable($from);
        $end = new \DateTimeImmutable($to);
        while ($cursor <= $end) {
            if ((int) $cursor->format('N') <= 5) {
                $d = $cursor->format('Y-m-d');
                $days[] = ['day' => $d, 'status' => $rows[$d] ?? 'none', 'changeable' => $this->isChangeable($d, $cutoff)];
            }
            $cursor = $cursor->modify('+1 day');
        }

        return ['child_id' => $childId, 'cutoff' => substr($cutoff, 0, 5), 'days' => $days];
    }

    /**
     * Orders or cancels a meal. Changes after the cut-off (default 09:00 on
     * the day itself) are rejected, so a late cancellation is still billed.
     *
     * @return array<string, mixed>
     */
    public function setOrder(CurrentUser $user, int $childId, string $day, string $status): array
    {
        $child = $this->childForOrders($user, $childId, true);
        if ((int) (new \DateTimeImmutable($day))->format('N') > 5) {
            throw ApiException::validation(['day' => ['An Wochenenden gibt es kein Mittagessen.']]);
        }
        $cutoff = (string) $this->db->value('SELECT meal_order_cutoff FROM facilities WHERE id = ?', [$child['facility_id']]);
        if (!$this->isChangeable($day, $cutoff)) {
            throw ApiException::businessRule(sprintf('Änderungen sind nur bis %s Uhr am selben Tag möglich.', substr($cutoff, 0, 5)), 'meal-cutoff-passed');
        }
        $existing = $this->db->one('SELECT id FROM meal_orders WHERE child_id = ? AND day = ?', [$childId, $day]);
        $values = ['status' => $status, 'changed_by' => $user->id, 'changed_at' => $this->clock->stamp()];
        if ($existing === null) {
            $this->db->insert('meal_orders', $values + ['child_id' => $childId, 'day' => $day]);
        } else {
            $this->db->update('meal_orders', $values, ['id' => $existing['id']]);
        }
        $this->audit->log('meal_order.' . $status, 'child', $childId, (int) $child['facility_id'], ['day' => $day]);

        return ['child_id' => $childId, 'day' => $day, 'status' => $status];
    }

    /**
     * Kitchen view: number of meals per day and group, with allergy notes.
     *
     * @return array<string, mixed>
     */
    public function kitchen(CurrentUser $user, int $facilityId, string $day): array
    {
        $this->policy->requireFacility($user, 'meals.write', $facilityId);
        $rows = $this->db->all(
            "SELECT g.name AS group_name, c.first_name, c.last_name, h.allergies FROM meal_orders mo JOIN children c ON c.id = mo.child_id
             LEFT JOIN group_assignments ga ON ga.child_id = c.id AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?)
             LEFT JOIN kita_groups g ON g.id = ga.group_id LEFT JOIN health_notes h ON h.child_id = c.id
             WHERE c.facility_id = ? AND mo.day = ? AND mo.status = 'ordered' ORDER BY g.name, c.last_name",
            [$day, $day, $facilityId, $day],
        );
        $groups = [];
        $allergies = [];
        foreach ($rows as $r) {
            $groups[(string) $r['group_name']] = ($groups[(string) $r['group_name']] ?? 0) + 1;
            if ($r['allergies'] !== null && $r['allergies'] !== '') {
                $allergies[] = ['child' => $r['first_name'] . ' ' . mb_substr((string) $r['last_name'], 0, 1) . '.', 'group' => $r['group_name'], 'allergies' => $r['allergies']];
            }
        }

        return [
            'day' => $day,
            'total' => count($rows),
            'by_group' => array_map(static fn(string $g, int $n): array => ['group' => $g, 'count' => $n], array_keys($groups), $groups),
            'allergies' => $allergies,
        ];
    }

    /** @return list<array<string, mixed>> */
    public function billing(CurrentUser $user, ?int $facilityId, string $month): array
    {
        $facilities = $this->policy->facilities($user, 'fees.read', $facilityId);
        [$in, $params] = Database::in('c.facility_id', $facilities);
        $from = $month . '-01';
        $to = (new \DateTimeImmutable($from))->modify('last day of this month')->format('Y-m-d');
        $price = (int) ($this->db->value('SELECT meal_price_cents FROM fee_tables WHERE carrier_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?) ORDER BY valid_from DESC LIMIT 1', [$user->carrierId, $from, $from]) ?? 0);

        return array_map(static fn(array $r): array => [
            'child_id' => (int) $r['id'],
            'child' => $r['first_name'] . ' ' . $r['last_name'],
            'facility' => $r['facility'],
            'ordered' => (int) $r['ordered'],
            'cancelled' => (int) $r['cancelled'],
            'amount_cents' => (int) $r['ordered'] * $price,
        ], $this->db->all(
            "SELECT c.id, c.first_name, c.last_name, f.short_name AS facility,
                SUM(CASE WHEN mo.status = 'ordered' THEN 1 ELSE 0 END) AS ordered,
                SUM(CASE WHEN mo.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
             FROM meal_orders mo JOIN children c ON c.id = mo.child_id JOIN facilities f ON f.id = c.facility_id
             WHERE {$in} AND mo.day BETWEEN ? AND ? GROUP BY c.id, c.first_name, c.last_name, f.short_name ORDER BY c.last_name",
            array_merge($params, [$from, $to]),
        ));
    }

    public function isChangeable(string $day, string $cutoff): bool
    {
        $deadline = new \DateTimeImmutable($day . ' ' . substr($cutoff, 0, 5), new \DateTimeZone(Clock::TZ));

        return $this->clock->now() < $deadline;
    }

    public static function monday(string $date): string
    {
        $d = new \DateTimeImmutable($date);

        return $d->modify('-' . ((int) $d->format('N') - 1) . ' days')->format('Y-m-d');
    }

    /** @return array<string, mixed> */
    private function childForOrders(CurrentUser $user, int $childId, bool $write): array
    {
        if ($user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId)) {
            return $this->db->one('SELECT * FROM children WHERE id = ?', [$childId]) ?? throw ApiException::forbidden();
        }

        return $this->policy->child($user, $childId, $write ? 'meals.write' : 'meals.read');
    }

    /** @return array<string, mixed> */
    private function loadPlan(CurrentUser $user, int $planId, string $permission): array
    {
        $plan = $this->db->one('SELECT * FROM meal_plans WHERE id = ?', [$planId]) ?? throw ApiException::forbidden();
        $this->policy->requireFacility($user, $permission, (int) $plan['facility_id']);

        return $plan;
    }

    /**
     * @param array<string, mixed> $plan
     * @return array<string, mixed>
     */
    private function presentPlan(array $plan): array
    {
        $items = $this->db->all('SELECT * FROM meal_items WHERE meal_plan_id = ? ORDER BY day, id', [$plan['id']]);
        $allergens = [];
        if ($items !== []) {
            [$in, $params] = Database::in('mia.meal_item_id', array_map(static fn(array $i): int => (int) $i['id'], $items));
            foreach ($this->db->all("SELECT mia.meal_item_id, a.code, a.name_de, a.name_en FROM meal_item_allergens mia JOIN allergens a ON a.id = mia.allergen_id WHERE {$in} ORDER BY a.code", $params) as $a) {
                $allergens[(int) $a['meal_item_id']][] = ['code' => $a['code'], 'name_de' => $a['name_de'], 'name_en' => $a['name_en']];
            }
        }

        return [
            'id' => (int) $plan['id'],
            'facility_id' => (int) $plan['facility_id'],
            'week_start' => $plan['week_start'],
            'published' => (int) $plan['published'] === 1,
            'items' => array_map(static fn(array $i): array => [
                'id' => (int) $i['id'],
                'day' => $i['day'],
                'course' => $i['course'],
                'title' => $i['title'],
                'vegetarian' => (int) $i['vegetarian'] === 1,
                'allergens' => $allergens[(int) $i['id']] ?? [],
            ], $items),
        ];
    }
}
