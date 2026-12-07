<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Children;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Pagination;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;

final class ChildService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    /** @return array{0: list<array<string, mixed>>, 1: int} */
    public function list(CurrentUser $user, ?int $facilityId, Pagination $p, ?int $groupId, string $status): array
    {
        $this->policy->require($user, 'children.read');
        [$scope, $params] = $this->policy->childScope($user, 'children.read', $facilityId);
        $today = $this->clock->today();
        $from = "FROM children c
            LEFT JOIN group_assignments ga ON ga.child_id = c.id AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?)
            LEFT JOIN kita_groups g ON g.id = ga.group_id
            LEFT JOIN health_notes h ON h.child_id = c.id
            LEFT JOIN facilities f ON f.id = c.facility_id
            WHERE {$scope}";
        $params = array_merge([$today, $today], $params);
        if (in_array($status, ['active', 'archived'], true)) {
            $from .= ' AND c.status = ?';
            $params[] = $status;
        }
        if ($groupId !== null) {
            $from .= ' AND g.id = ?';
            $params[] = $groupId;
        }
        if (($like = $p->like()) !== null) {
            $from .= " AND (c.first_name LIKE ? ESCAPE '!' OR c.last_name LIKE ? ESCAPE '!')";
            array_push($params, $like, $like);
        }
        $showHealth = $user->can('health.read');
        [$rows, $total] = $p->run(
            $this->db,
            'c.id, c.facility_id, f.short_name AS facility, c.first_name, c.last_name, c.birth_date, c.gender, c.status, c.photo_consent, g.id AS group_id, g.name AS group_name, g.color AS group_color, h.allergies',
            $from,
            $params,
            $p->orderBy(['name' => 'c.last_name', 'birth_date' => 'c.birth_date', 'group' => 'g.name'], 'c.last_name ASC, c.first_name ASC'),
        );

        return [array_map(fn(array $r): array => $this->presentListRow($r, $showHealth), $rows), $total];
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $childId): array
    {
        $child = $this->policy->child($user, $childId);
        $result = $this->base($child);
        $result['guardians'] = $this->guardians($childId, $user->can('contracts.read') || $user->can('health.full'));
        $result['pickup_persons'] = $this->pickupPersons($childId);
        $result['emergency_contacts'] = $this->emergencyContacts($childId);
        $result['health'] = $this->health($user, $childId);
        $result['vaccination'] = $this->vaccination($childId);
        if ($user->can('contracts.read')) {
            $result['contracts'] = $this->db->all(
                'SELECT cc.id, cc.contract_no, cc.start_date, cc.end_date, cc.status,
                    (SELECT bs.weekly_hours FROM booking_schedules bs WHERE bs.contract_id = cc.id AND bs.valid_to IS NULL ORDER BY bs.valid_from DESC LIMIT 1) AS weekly_hours
                 FROM care_contracts cc WHERE cc.child_id = ? ORDER BY cc.start_date DESC',
                [$childId],
            );
        }
        if ($user->can('fees.read')) {
            $result['fee_bracket'] = $child['fee_bracket'];
        }
        $this->audit->log('child.viewed', 'child', $childId, (int) $child['facility_id']);

        return $result;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function create(CurrentUser $user, array $data): array
    {
        $facilityId = (int) $data['facility_id'];
        $this->policy->requireFacility($user, 'children.write', $facilityId);

        return $this->db->transaction(function () use ($user, $data, $facilityId): array {
            $id = $this->db->insert('children', [
                'facility_id' => $facilityId,
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'birth_date' => $data['birth_date'],
                'gender' => $data['gender'],
                'street' => $data['street'],
                'zip' => $data['zip'],
                'city' => $data['city'],
                'photo_consent' => (bool) ($data['photo_consent'] ?? false),
                'created_at' => $this->clock->stamp(),
            ]);
            if (isset($data['group_id'])) {
                $this->assignGroup($user, $id, (int) $data['group_id'], (string) ($data['group_from'] ?? $this->clock->today()));
            }
            $this->db->insert('vaccination_proofs', ['child_id' => $id, 'status' => 'ausstehend', 'created_at' => $this->clock->stamp()]);
            $this->audit->log('child.created', 'child', $id, $facilityId);

            return $this->show($user, $id);
        });
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function update(CurrentUser $user, int $childId, array $data): array
    {
        $this->policy->child($user, $childId, 'children.write');
        $fields = array_intersect_key($data, array_flip(['first_name', 'last_name', 'birth_date', 'gender', 'street', 'zip', 'city', 'photo_consent']));
        if ($fields !== []) {
            $this->db->update('children', $fields + ['updated_at' => $this->clock->stamp()], ['id' => $childId]);
            $this->audit->log('child.updated', 'child', $childId, null, ['fields' => array_keys($fields)]);
        }

        return $this->show($user, $childId);
    }

    /**
     * Archive after the contract ended; data is erased after the retention period.
     * @return array<string, mixed>
     */
    public function archive(CurrentUser $user, int $childId, int $retentionYears): array
    {
        $child = $this->policy->child($user, $childId, 'children.write');
        $today = $this->clock->today();
        $this->db->transaction(function () use ($childId, $today, $retentionYears, $child): void {
            $this->db->update('children', [
                'status' => 'archived',
                'archived_at' => $today,
                'erase_after' => (new \DateTimeImmutable($today))->modify('+' . $retentionYears . ' years')->format('Y-m-d'),
                'updated_at' => $this->clock->stamp(),
            ], ['id' => $childId]);
            $this->db->execute('UPDATE group_assignments SET valid_to = ? WHERE child_id = ? AND valid_to IS NULL', [$today, $childId]);
            $this->db->execute("UPDATE care_contracts SET status = 'ended', end_date = COALESCE(end_date, ?) WHERE child_id = ? AND status = 'active'", [$today, $childId]);
            $this->audit->log('child.archived', 'child', $childId, (int) $child['facility_id']);
        });

        return $this->show($user, $childId);
    }

    public function assignGroup(CurrentUser $user, int $childId, int $groupId, string $from): void
    {
        $child = $this->policy->child($user, $childId, 'groups.write');
        $group = $this->policy->group($user, $groupId, 'groups.write');
        if ((int) $group['facility_id'] !== (int) $child['facility_id']) {
            throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
        }
        $this->db->transaction(function () use ($childId, $groupId, $from): void {
            $dayBefore = (new \DateTimeImmutable($from))->modify('-1 day')->format('Y-m-d');
            $this->db->execute('UPDATE group_assignments SET valid_to = ? WHERE child_id = ? AND valid_to IS NULL', [$dayBefore, $childId]);
            $this->db->insert('group_assignments', ['child_id' => $childId, 'group_id' => $groupId, 'valid_from' => $from]);
        });
        $this->audit->log('child.group_assigned', 'child', $childId, (int) $group['facility_id'], ['group_id' => $groupId, 'from' => $from]);
    }

    // ---- Guardians -------------------------------------------------------

    /** @return list<array<string, mixed>> */
    public function guardians(int $childId, bool $withAddress = true): array
    {
        $rows = $this->db->all(
            'SELECT g.id, g.first_name, g.last_name, g.email, g.phone, g.street, g.zip, g.city, g.user_id, cg.relation, cg.has_custody, cg.is_payer
             FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE cg.child_id = ? ORDER BY cg.id',
            [$childId],
        );

        return array_map(static function (array $r) use ($withAddress): array {
            $r['id'] = (int) $r['id'];
            $r['has_custody'] = (int) $r['has_custody'] === 1;
            $r['is_payer'] = (int) $r['is_payer'] === 1;
            $r['has_account'] = $r['user_id'] !== null;
            unset($r['user_id']);
            if (!$withAddress) {
                unset($r['street'], $r['zip'], $r['city']);
            }

            return $r;
        }, $rows);
    }

    /**
     * @param array<string, mixed> $data
     * @return list<array<string, mixed>>
     */
    public function addGuardian(CurrentUser $user, int $childId, array $data): array
    {
        $child = $this->policy->child($user, $childId, 'children.write');
        $this->db->transaction(function () use ($childId, $data, $child): void {
            $guardianId = isset($data['guardian_id']) ? (int) $data['guardian_id'] : null;
            if ($guardianId !== null) {
                // Only guardians already linked to a child of the same facility can be reused.
                $known = $this->db->value(
                    'SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE cg.guardian_id = ? AND c.facility_id = ? LIMIT 1',
                    [$guardianId, $child['facility_id']],
                );
                if ($known === null) {
                    throw ApiException::forbidden();
                }
            } else {
                foreach (['first_name', 'last_name', 'street', 'zip', 'city'] as $f) {
                    if (!isset($data[$f])) {
                        throw ApiException::validation([$f => ['Dieses Feld ist erforderlich.']]);
                    }
                }
                $guardianId = $this->db->insert('guardians', [
                    'first_name' => $data['first_name'],
                    'last_name' => $data['last_name'],
                    'email' => $data['email'] ?? null,
                    'phone' => $data['phone'] ?? null,
                    'street' => $data['street'],
                    'zip' => $data['zip'],
                    'city' => $data['city'],
                    'created_at' => $this->clock->stamp(),
                ]);
            }
            if ($this->db->value('SELECT 1 FROM child_guardians WHERE child_id = ? AND guardian_id = ?', [$childId, $guardianId]) !== null) {
                throw ApiException::conflict('Diese Person ist bereits eingetragen.');
            }
            $this->db->insert('child_guardians', [
                'child_id' => $childId,
                'guardian_id' => $guardianId,
                'relation' => $data['relation'],
                'has_custody' => (bool) ($data['has_custody'] ?? true),
                'is_payer' => (bool) ($data['is_payer'] ?? false),
            ]);
            $this->audit->log('child.guardian_added', 'child', $childId, (int) $child['facility_id'], ['guardian_id' => $guardianId]);
        });

        return $this->guardians($childId);
    }

    public function removeGuardian(CurrentUser $user, int $childId, int $guardianId): void
    {
        $child = $this->policy->child($user, $childId, 'children.write');
        $count = (int) $this->db->value('SELECT COUNT(*) FROM child_guardians WHERE child_id = ?', [$childId]);
        if ($count <= 1) {
            throw ApiException::businessRule('Ein Kind braucht mindestens eine sorgeberechtigte Person.');
        }
        $deleted = $this->db->delete('child_guardians', ['child_id' => $childId, 'guardian_id' => $guardianId]);
        if ($deleted === 0) {
            throw ApiException::notFound();
        }
        $this->audit->log('child.guardian_removed', 'child', $childId, (int) $child['facility_id'], ['guardian_id' => $guardianId]);
    }

    // ---- Pickup & emergency ---------------------------------------------

    /** @return list<array<string, mixed>> */
    public function pickupPersons(int $childId): array
    {
        return array_map(static function (array $r): array {
            $r['id'] = (int) $r['id'];

            return $r;
        }, $this->db->all('SELECT id, name, relation, phone, valid_until FROM pickup_persons WHERE child_id = ? ORDER BY name', [$childId]));
    }

    /**
     * Guardians (parent portal) and Leitung may add pickup persons.
     *
     * @param array<string, mixed> $data
     * @return list<array<string, mixed>>
     */
    public function addPickupPerson(CurrentUser $user, int $childId, array $data): array
    {
        $this->assertChildEditableByStaffOrGuardian($user, $childId);
        $this->db->insert('pickup_persons', [
            'child_id' => $childId,
            'name' => $data['name'],
            'relation' => $data['relation'],
            'phone' => $data['phone'] ?? null,
            'valid_until' => $data['valid_until'] ?? null,
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('child.pickup_person_added', 'child', $childId);

        return $this->pickupPersons($childId);
    }

    public function removePickupPerson(CurrentUser $user, int $pickupId): void
    {
        $row = $this->db->one('SELECT * FROM pickup_persons WHERE id = ?', [$pickupId]) ?? throw ApiException::forbidden();
        $this->assertChildEditableByStaffOrGuardian($user, (int) $row['child_id']);
        $this->db->delete('pickup_persons', ['id' => $pickupId]);
        $this->audit->log('child.pickup_person_removed', 'child', (int) $row['child_id']);
    }

    /** @return list<array<string, mixed>> */
    public function emergencyContacts(int $childId): array
    {
        return array_map(static function (array $r): array {
            $r['id'] = (int) $r['id'];
            $r['priority'] = (int) $r['priority'];

            return $r;
        }, $this->db->all('SELECT id, name, relation, phone, priority FROM emergency_contacts WHERE child_id = ? ORDER BY priority, name', [$childId]));
    }

    /**
     * @param array<string, mixed> $data
     * @return list<array<string, mixed>>
     */
    public function addEmergencyContact(CurrentUser $user, int $childId, array $data): array
    {
        $this->assertChildEditableByStaffOrGuardian($user, $childId);
        $this->db->insert('emergency_contacts', [
            'child_id' => $childId,
            'name' => $data['name'],
            'relation' => $data['relation'],
            'phone' => $data['phone'],
            'priority' => $data['priority'] ?? 1,
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('child.emergency_contact_added', 'child', $childId);

        return $this->emergencyContacts($childId);
    }

    public function removeEmergencyContact(CurrentUser $user, int $contactId): void
    {
        $row = $this->db->one('SELECT * FROM emergency_contacts WHERE id = ?', [$contactId]) ?? throw ApiException::forbidden();
        $this->assertChildEditableByStaffOrGuardian($user, (int) $row['child_id']);
        $this->db->delete('emergency_contacts', ['id' => $contactId]);
    }

    // ---- Health ------------------------------------------------------------

    /**
     * Educators see only what they need (allergies, instructions); Leitung
     * and the child's own guardians see the full record. Others see nothing.
     *
     * @return array<string, mixed>|null
     */
    public function health(CurrentUser $user, int $childId, bool $asGuardian = false): ?array
    {
        $row = $this->db->one('SELECT * FROM health_notes WHERE child_id = ?', [$childId]);
        $full = $asGuardian || $user->can('health.full');
        if (!$full && !$user->can('health.read')) {
            return null;
        }
        if ($row === null) {
            return ['allergies' => null, 'instructions' => null] + ($full ? ['medical_details' => null, 'doctor_name' => null, 'doctor_phone' => null] : []);
        }
        $result = ['allergies' => $row['allergies'], 'instructions' => $row['instructions']];
        if ($full) {
            $result += ['medical_details' => $row['medical_details'], 'doctor_name' => $row['doctor_name'], 'doctor_phone' => $row['doctor_phone']];
        }

        return $result;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>|null
     */
    public function saveHealth(CurrentUser $user, int $childId, array $data): ?array
    {
        $child = $this->policy->child($user, $childId, 'children.write');
        $this->policy->require($user, 'health.full');
        $fields = array_intersect_key($data, array_flip(['allergies', 'instructions', 'medical_details', 'doctor_name', 'doctor_phone']));
        if ($this->db->value('SELECT 1 FROM health_notes WHERE child_id = ?', [$childId]) === null) {
            $this->db->insert('health_notes', $fields + ['child_id' => $childId, 'created_at' => $this->clock->stamp()]);
        } else {
            $this->db->update('health_notes', $fields + ['updated_at' => $this->clock->stamp()], ['child_id' => $childId]);
        }
        $this->audit->log('child.health_updated', 'child', $childId, (int) $child['facility_id']);

        return $this->health($user, $childId);
    }

    /** @return array<string, mixed>|null */
    public function vaccination(int $childId): ?array
    {
        return $this->db->one('SELECT status, proof_date FROM vaccination_proofs WHERE child_id = ?', [$childId]);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>|null
     */
    public function saveVaccination(CurrentUser $user, int $childId, array $data): ?array
    {
        $child = $this->policy->child($user, $childId, 'children.write');
        if ($data['status'] !== 'ausstehend' && empty($data['proof_date'])) {
            throw ApiException::validation(['proof_date' => ['Bitte das Datum des Nachweises angeben.']]);
        }
        $values = ['status' => $data['status'], 'proof_date' => $data['proof_date'] ?? null, 'checked_by' => $user->id];
        if ($this->db->value('SELECT 1 FROM vaccination_proofs WHERE child_id = ?', [$childId]) === null) {
            $this->db->insert('vaccination_proofs', $values + ['child_id' => $childId, 'created_at' => $this->clock->stamp()]);
        } else {
            $this->db->update('vaccination_proofs', $values + ['updated_at' => $this->clock->stamp()], ['child_id' => $childId]);
        }
        $this->audit->log('child.vaccination_updated', 'child', $childId, (int) $child['facility_id'], ['status' => $data['status']]);

        return $this->vaccination($childId);
    }

    public function setFeeBracket(CurrentUser $user, int $childId, string $bracket): void
    {
        $child = $this->policy->child($user, $childId, 'fees.write');
        $this->db->update('children', ['fee_bracket' => $bracket, 'updated_at' => $this->clock->stamp()], ['id' => $childId]);
        $this->audit->log('child.fee_bracket_set', 'child', $childId, (int) $child['facility_id'], ['bracket' => $bracket]);
    }

    /**
     * @param array<string, mixed> $child
     * @return array<string, mixed>
     */
    public function base(array $child): array
    {
        $today = $this->clock->today();
        $group = $this->db->one(
            'SELECT g.id, g.name, g.color FROM group_assignments ga JOIN kita_groups g ON g.id = ga.group_id WHERE ga.child_id = ? AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) LIMIT 1',
            [$child['id'], $today, $today],
        );

        return [
            'id' => (int) $child['id'],
            'facility_id' => (int) $child['facility_id'],
            'first_name' => $child['first_name'],
            'last_name' => $child['last_name'],
            'birth_date' => $child['birth_date'],
            'age' => self::ageLabel((string) $child['birth_date'], $today),
            'gender' => $child['gender'],
            'street' => $child['street'],
            'zip' => $child['zip'],
            'city' => $child['city'],
            'status' => $child['status'],
            'photo_consent' => (int) $child['photo_consent'] === 1,
            'archived_at' => $child['archived_at'],
            'group' => $group === null ? null : ['id' => (int) $group['id'], 'name' => $group['name'], 'color' => $group['color']],
        ];
    }

    private function assertChildEditableByStaffOrGuardian(CurrentUser $user, int $childId): void
    {
        if ($user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId)) {
            return;
        }
        $this->policy->child($user, $childId, 'children.write');
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    private function presentListRow(array $r, bool $showHealth): array
    {
        return [
            'id' => (int) $r['id'],
            'facility_id' => (int) $r['facility_id'],
            'facility' => $r['facility'],
            'first_name' => $r['first_name'],
            'last_name' => $r['last_name'],
            'birth_date' => $r['birth_date'],
            'age' => self::ageLabel((string) $r['birth_date'], $this->clock->today()),
            'gender' => $r['gender'],
            'status' => $r['status'],
            'photo_consent' => (int) $r['photo_consent'] === 1,
            'group' => $r['group_id'] === null ? null : ['id' => (int) $r['group_id'], 'name' => $r['group_name'], 'color' => $r['group_color']],
            'has_allergies' => $showHealth ? ($r['allergies'] !== null && $r['allergies'] !== '') : null,
        ];
    }

    /**
     * "3 J. 4 M." style age used across the UI; months for under-threes.
     * @return array<string, mixed>
     */
    public static function ageLabel(string $birthDate, string $today): array
    {
        $diff = (new \DateTimeImmutable($birthDate))->diff(new \DateTimeImmutable($today));

        return ['years' => $diff->y, 'months' => $diff->m, 'total_months' => $diff->y * 12 + $diff->m];
    }
}
