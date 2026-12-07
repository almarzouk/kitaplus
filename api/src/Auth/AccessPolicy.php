<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Clock;

/**
 * Record-level access rules. Every service that loads a child, group or
 * facility record calls into here; a role alone never grants access.
 *
 * - Eltern: only children linked to their guardian record.
 * - Erzieher: only children currently assigned to their home group(s).
 * - Leitung / Verwaltung: only their facility.
 * - Träger: every facility of their carrier.
 */
final class AccessPolicy
{
    public function __construct(private readonly Database $db, private readonly Clock $clock) {}

    public function require(CurrentUser $user, string $permission): void
    {
        if (!$user->can($permission)) {
            throw ApiException::forbidden();
        }
    }

    /**
     * Facilities for the permission, optionally narrowed to one facility
     * the client selected. Selecting a foreign facility is a 403.
     *
     * @return list<int>
     */
    public function facilities(CurrentUser $user, string $permission, ?int $selected = null): array
    {
        $ids = $user->facilitiesFor($permission);
        if ($ids === []) {
            throw ApiException::forbidden();
        }
        if ($selected !== null) {
            if (!in_array($selected, $ids, true)) {
                throw ApiException::forbidden('Kein Zugriff auf diese Einrichtung.');
            }

            return [$selected];
        }

        return $ids;
    }

    public function requireFacility(CurrentUser $user, string $permission, int $facilityId): void
    {
        if (!in_array($facilityId, $user->facilitiesFor($permission), true)) {
            throw ApiException::forbidden('Kein Zugriff auf diese Einrichtung.');
        }
    }

    /**
     * Loads a child row after checking the user may see it.
     *
     * @return array<string, mixed>
     */
    public function child(CurrentUser $user, int $childId, string $permission = 'children.read'): array
    {
        $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$childId]);
        // Same answer for "missing" and "foreign" so IDs cannot be probed.
        if ($child === null) {
            throw ApiException::forbidden();
        }
        if (!$this->canAccessChild($user, $child, $permission)) {
            throw ApiException::forbidden();
        }

        return $child;
    }

    /** @param array<string, mixed> $child */
    public function canAccessChild(CurrentUser $user, array $child, string $permission): bool
    {
        $facilityId = (int) $child['facility_id'];
        if ($permission === 'parent.portal') {
            return $user->can('parent.portal') && $this->isGuardianOf($user, (int) $child['id']);
        }
        if (!in_array($facilityId, $user->facilitiesFor($permission), true)) {
            return false;
        }
        if ($user->isGroupScopedIn($facilityId)) {
            return in_array((int) $child['id'], $this->childIdsInGroups($user->groupIds), true);
        }

        return true;
    }

    public function isGuardianOf(CurrentUser $user, int $childId): bool
    {
        if ($user->guardianIds === []) {
            return false;
        }
        [$in, $params] = Database::in('guardian_id', $user->guardianIds);

        return $this->db->value(
            'SELECT 1 FROM child_guardians WHERE child_id = ? AND ' . $in . ' LIMIT 1',
            array_merge([$childId], $params),
        ) !== null;
    }

    /** @return list<int> */
    public function ownChildIds(CurrentUser $user): array
    {
        if ($user->guardianIds === []) {
            return [];
        }
        [$in, $params] = Database::in('cg.guardian_id', $user->guardianIds);

        return array_map('intval', array_column($this->db->all(
            "SELECT DISTINCT cg.child_id FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE c.status = 'active' AND " . $in,
            $params,
        ), 'child_id'));
    }

    /**
     * Adds the row filter for a child list: facility scope plus group scope
     * for educators.
     *
     * @return array{0: string, 1: list<int|string>}
     */
    public function childScope(CurrentUser $user, string $permission, ?int $facilityId, string $alias = 'c'): array
    {
        $facilities = $this->facilities($user, $permission, $facilityId);
        [$sql, $params] = Database::in($alias . '.facility_id', $facilities);
        $groupScoped = array_values(array_filter($facilities, fn(int $f): bool => $user->isGroupScopedIn($f)));
        if ($groupScoped !== []) {
            $childIds = $this->childIdsInGroups($user->groupIds);
            [$inChildren, $childParams] = Database::in($alias . '.id', $childIds);
            $sql = '(' . $sql . ' AND ' . $inChildren . ')';
            $params = array_merge($params, $childParams);
        }

        return [$sql, $params];
    }

    /** @return array<string, mixed> */
    public function group(CurrentUser $user, int $groupId, string $permission = 'groups.read'): array
    {
        $group = $this->db->one('SELECT * FROM kita_groups WHERE id = ?', [$groupId]);
        if ($group === null || !in_array((int) $group['facility_id'], $user->facilitiesFor($permission), true)) {
            throw ApiException::forbidden();
        }
        if ($user->isGroupScopedIn((int) $group['facility_id']) && !in_array($groupId, $user->groupIds, true)) {
            throw ApiException::forbidden('Nur die eigene Gruppe ist freigegeben.');
        }

        return $group;
    }

    /**
     * @param list<int> $groupIds
     * @return list<int>
     */
    public function childIdsInGroups(array $groupIds): array
    {
        if ($groupIds === []) {
            return [];
        }
        $today = $this->clock->today();
        [$in, $params] = Database::in('group_id', $groupIds);

        return array_map('intval', array_column($this->db->all(
            'SELECT child_id FROM group_assignments WHERE ' . $in . ' AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)',
            array_merge($params, [$today, $today]),
        ), 'child_id'));
    }
}
