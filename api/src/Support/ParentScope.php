<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Infrastructure\Database\Database;

/**
 * Facilities and groups of a parent's own children, used to scope
 * facility- or group-wide content (events, consents, meal plans).
 */
final class ParentScope
{
    public function __construct(private readonly Database $db, private readonly AccessPolicy $policy, private readonly Clock $clock) {}

    /** @return array{children: list<int>, facilities: list<int>, groups: list<int>} */
    public function of(CurrentUser $user): array
    {
        $children = $this->policy->ownChildIds($user);
        if ($children === []) {
            return ['children' => [], 'facilities' => [], 'groups' => []];
        }
        $today = $this->clock->today();
        [$inC, $pC] = Database::in('id', $children);
        [$inG, $pG] = Database::in('child_id', $children);

        return [
            'children' => $children,
            'facilities' => array_map('intval', array_column($this->db->all("SELECT DISTINCT facility_id FROM children WHERE {$inC}", $pC), 'facility_id')),
            'groups' => array_map('intval', array_column($this->db->all("SELECT DISTINCT group_id FROM group_assignments WHERE {$inG} AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)", array_merge($pG, [$today, $today])), 'group_id')),
        ];
    }

    /**
     * SQL condition "facility in own facilities and (no group or own group)".
     *
     * @return array{0: string, 1: list<int|string>}
     */
    public function condition(CurrentUser $user, string $alias): array
    {
        $scope = $this->of($user);
        [$inF, $pF] = Database::in($alias . '.facility_id', $scope['facilities']);
        [$inG, $pG] = Database::in($alias . '.group_id', $scope['groups']);

        return ["({$inF} AND ({$alias}.group_id IS NULL OR {$inG}))", array_merge($pF, $pG)];
    }
}
