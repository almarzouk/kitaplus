<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

/**
 * The authenticated principal for one request.
 */
final class CurrentUser
{
    /**
     * @param list<array{role: string, facility_id: int|null}> $roles
     * @param list<int> $carrierFacilityIds all facilities of the user's carrier
     * @param list<int> $groupIds home groups when the user is an educator
     * @param list<int> $guardianIds guardian records linked to this login
     */
    public function __construct(
        public readonly int $id,
        public readonly int $carrierId,
        public readonly string $email,
        public readonly string $firstName,
        public readonly string $lastName,
        public readonly string $locale,
        public readonly bool $isDemo,
        public readonly array $roles,
        public readonly array $carrierFacilityIds,
        public readonly array $groupIds,
        public readonly array $guardianIds,
        public readonly string $sessionFamily = '',
    ) {}

    public function hasRole(string $role): bool
    {
        foreach ($this->roles as $r) {
            if ($r['role'] === $role) {
                return true;
            }
        }

        return false;
    }

    /** Roles that are not "eltern" mean internal staff access. */
    public function isStaff(): bool
    {
        foreach ($this->roles as $r) {
            if ($r['role'] !== Role::ELTERN) {
                return true;
            }
        }

        return false;
    }

    public function can(string $permission): bool
    {
        foreach ($this->roles as $r) {
            if (Role::grants($r['role'], $permission)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Facilities in which the permission applies.
     *
     * @return list<int>
     */
    public function facilitiesFor(string $permission): array
    {
        $ids = [];
        foreach ($this->roles as $r) {
            if (!Role::grants($r['role'], $permission)) {
                continue;
            }
            if ($r['facility_id'] === null) {
                $ids = array_merge($ids, $this->carrierFacilityIds);
            } else {
                $ids[] = $r['facility_id'];
            }
        }
        $ids = array_values(array_unique($ids));
        sort($ids);

        return $ids;
    }

    /**
     * True when the user's only access to children in the facility is as
     * an educator, which limits it to the educator's own groups.
     */
    public function isGroupScopedIn(int $facilityId): bool
    {
        $roles = [];
        foreach ($this->roles as $r) {
            if ($r['facility_id'] === $facilityId || $r['facility_id'] === null) {
                $roles[] = $r['role'];
            }
        }

        return $roles !== [] && array_diff($roles, [Role::ERZIEHER, Role::ELTERN]) === [] && in_array(Role::ERZIEHER, $roles, true);
    }

    public function fullName(): string
    {
        return $this->firstName . ' ' . $this->lastName;
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        $permissions = [];
        foreach ($this->roles as $r) {
            $permissions = array_merge($permissions, Role::permissions($r['role']));
        }
        $permissions = array_values(array_unique($permissions));
        sort($permissions);

        return [
            'id' => $this->id,
            'email' => $this->email,
            'first_name' => $this->firstName,
            'last_name' => $this->lastName,
            'locale' => $this->locale,
            'is_demo' => $this->isDemo,
            'roles' => $this->roles,
            'permissions' => $permissions,
            'group_ids' => $this->groupIds,
        ];
    }
}
