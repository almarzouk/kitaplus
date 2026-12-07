<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Waitlist;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Auth\Role;
use KitaPlus\Auth\TokenService;
use KitaPlus\Domain\WaitlistScorer;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Modules\Children\ChildService;
use KitaPlus\Modules\Contracts\ContractService;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

/**
 * Online pre-registration, scored waiting list and place offers with a
 * response deadline. A lapsed offer moves on to the next family.
 */
final class WaitlistService
{
    public const CRITERIA = [
        'sibling' => 'Geschwisterkind in der Einrichtung',
        'working' => 'Beide Elternteile berufstätig / in Ausbildung',
        'single_parent' => 'Alleinerziehend',
        'local' => 'Wohnsitz in der Gemeinde',
        'age' => 'Rechtsanspruch zum Wunschtermin (ab 1 Jahr)',
        'waiting_time' => 'Wartezeit (pro Monat, max. 12)',
    ];

    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
        private readonly ChildService $children,
        private readonly ContractService $contracts,
    ) {}

    /** @return list<array<string, mixed>> */
    public function publicFacilities(): array
    {
        return array_map(static fn(array $f): array => ['id' => (int) $f['id'], 'name' => $f['name'], 'city' => $f['city'], 'zip' => $f['zip'], 'street' => $f['street']], $this->db->all('SELECT id, name, street, zip, city FROM facilities ORDER BY name'));
    }

    /**
     * Public form. Returns the reference and a secret token once; only the
     * token hash is stored.
     *
     * @param array<string, mixed> $data
     * @return array{reference: string, token: string}
     */
    public function register(array $data): array
    {
        if ($this->db->value('SELECT 1 FROM facilities WHERE id = ?', [$data['facility_id']]) === null) {
            throw ApiException::validation(['facility_id' => ['Unbekannte Einrichtung.']]);
        }
        if ((string) $data['child_birth_date'] > $this->clock->today()) {
            // Registration before birth is common; allow up to 9 months ahead.
            $limit = (new \DateTimeImmutable($this->clock->today()))->modify('+9 months')->format('Y-m-d');
            if ((string) $data['child_birth_date'] > $limit) {
                throw ApiException::validation(['child_birth_date' => ['Das Geburtsdatum liegt zu weit in der Zukunft.']]);
            }
        }
        if ((string) $data['desired_start'] < $this->clock->today()) {
            throw ApiException::validation(['desired_start' => ['Der Wunschtermin liegt in der Vergangenheit.']]);
        }
        $token = bin2hex(random_bytes(16));
        $reference = $this->newReference();
        $id = $this->db->insert('pre_registrations', [
            'facility_id' => $data['facility_id'],
            'reference' => $reference,
            'access_token_hash' => TokenService::hash($token),
            'child_first_name' => $data['child_first_name'],
            'child_last_name' => $data['child_last_name'],
            'child_birth_date' => $data['child_birth_date'],
            'desired_start' => $data['desired_start'],
            'desired_hours' => $data['desired_hours'],
            'guardian_first_name' => $data['guardian_first_name'],
            'guardian_last_name' => $data['guardian_last_name'],
            'guardian_email' => mb_strtolower((string) $data['guardian_email']),
            'guardian_phone' => $data['guardian_phone'] ?? null,
            'street' => $data['street'],
            'zip' => $data['zip'],
            'city' => $data['city'],
            'sibling_in_facility' => (bool) ($data['sibling_in_facility'] ?? false),
            'both_parents_working' => (bool) ($data['both_parents_working'] ?? false),
            'single_parent' => (bool) ($data['single_parent'] ?? false),
            'lives_in_municipality' => (bool) ($data['lives_in_municipality'] ?? true),
            'note' => $data['note'] ?? null,
            'privacy_accepted_at' => $this->clock->stamp(),
            'created_at' => $this->clock->stamp(),
        ]);
        $this->score($id);
        $this->notifier->toUsers($this->leitungUserIds((int) $data['facility_id']), 'pre_registration', 'Neue Voranmeldung ' . $reference, null, '/warteliste');
        $this->audit->log('pre_registration.created', 'pre_registration', $id, (int) $data['facility_id']);

        return ['reference' => $reference, 'token' => $token];
    }

    /** @return array<string, mixed> */
    public function publicStatus(string $reference, string $token): array
    {
        $reg = $this->byToken($reference, $token);
        $offer = $this->db->one('SELECT * FROM place_offers WHERE pre_registration_id = ? ORDER BY id DESC LIMIT 1', [$reg['id']]);
        $facility = $this->db->one('SELECT name FROM facilities WHERE id = ?', [$reg['facility_id']]);

        return [
            'reference' => $reg['reference'],
            'facility' => $facility['name'] ?? null,
            'child_first_name' => $reg['child_first_name'],
            'status' => $reg['status'],
            'desired_start' => $reg['desired_start'],
            'offer' => $offer === null ? null : [
                'start_date' => $offer['start_date'],
                'weekly_hours' => (int) $offer['weekly_hours'],
                'expires_at' => $offer['expires_at'],
                'status' => $offer['status'],
            ],
        ];
    }

    /** @return array<string, mixed> */
    public function respondPublic(string $reference, string $token, bool $accept): array
    {
        $reg = $this->byToken($reference, $token);
        $offer = $this->db->one("SELECT * FROM place_offers WHERE pre_registration_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", [$reg['id']]);
        if ($offer === null) {
            throw ApiException::businessRule('Es liegt kein offenes Platzangebot vor.');
        }
        if ((string) $offer['expires_at'] < $this->clock->stamp()) {
            throw ApiException::businessRule('Die Frist für dieses Angebot ist abgelaufen.', 'offer-expired');
        }
        $this->db->transaction(function () use ($offer, $reg, $accept): void {
            $this->db->update('place_offers', ['status' => $accept ? 'accepted' : 'declined', 'responded_at' => $this->clock->stamp()], ['id' => $offer['id']]);
            $this->db->update('pre_registrations', ['status' => $accept ? 'accepted' : 'declined', 'updated_at' => $this->clock->stamp()], ['id' => $reg['id']]);
        });
        $this->notifier->toUsers($this->leitungUserIds((int) $reg['facility_id']), 'offer_response', sprintf('Platzangebot %s: %s', $reg['reference'], $accept ? 'angenommen' : 'abgelehnt'), null, '/warteliste');
        $this->audit->log($accept ? 'place_offer.accepted' : 'place_offer.declined', 'place_offer', (int) $offer['id'], (int) $reg['facility_id']);

        return $this->publicStatus($reference, $token);
    }

    /** @return list<array<string, mixed>> */
    public function list(CurrentUser $user, ?int $facilityId, ?string $status): array
    {
        $facilities = $this->policy->facilities($user, 'waitlist.read', $facilityId);
        [$in, $params] = Database::in('p.facility_id', $facilities);
        $filter = '';
        if ($status !== null && $status !== 'all') {
            $filter = ' AND p.status = ?';
            $params[] = $status;
        }
        $rows = $this->db->all(
            "SELECT p.*, f.short_name AS facility, s.score, s.breakdown,
                (SELECT o.expires_at FROM place_offers o WHERE o.pre_registration_id = p.id AND o.status = 'open' ORDER BY o.id DESC LIMIT 1) AS offer_expires_at
             FROM pre_registrations p JOIN facilities f ON f.id = p.facility_id LEFT JOIN waitlist_scores s ON s.pre_registration_id = p.id
             WHERE {$in}{$filter} ORDER BY CASE WHEN p.status = 'waiting' THEN 0 ELSE 1 END, s.score DESC, p.created_at ASC",
            $params,
        );
        $rank = 0;

        return array_map(function (array $r) use (&$rank): array {
            $item = $this->present($r);
            $item['rank'] = $r['status'] === 'waiting' ? ++$rank : null;

            return $item;
        }, $rows);
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $id): array
    {
        $reg = $this->load($user, $id, 'waitlist.read');
        $result = $this->present($reg);
        $result['offers'] = $this->db->all('SELECT o.id, o.start_date, o.weekly_hours, o.expires_at, o.status, o.responded_at, g.name AS group_name FROM place_offers o LEFT JOIN kita_groups g ON g.id = o.group_id WHERE o.pre_registration_id = ? ORDER BY o.id DESC', [$id]);

        return $result;
    }

    /** @return array<string, mixed> */
    public function setStatus(CurrentUser $user, int $id, string $status): array
    {
        $reg = $this->load($user, $id, 'waitlist.write');
        if (!in_array($reg['status'], ['waiting', 'declined', 'expired'], true)) {
            throw ApiException::businessRule('Der Status kann in diesem Zustand nicht geändert werden.');
        }
        $this->db->update('pre_registrations', ['status' => $status, 'updated_at' => $this->clock->stamp()], ['id' => $id]);
        $this->audit->log('pre_registration.status', 'pre_registration', $id, (int) $reg['facility_id'], ['status' => $status]);

        return $this->show($user, $id);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function offer(CurrentUser $user, array $data): array
    {
        $reg = $this->load($user, (int) $data['pre_registration_id'], 'waitlist.write');
        if ($reg['status'] !== 'waiting') {
            throw ApiException::businessRule('Ein Angebot ist nur für wartende Anmeldungen möglich.');
        }
        if (isset($data['group_id'])) {
            $group = $this->policy->group($user, (int) $data['group_id'], 'waitlist.write');
            if ((int) $group['facility_id'] !== (int) $reg['facility_id']) {
                throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
            }
        }
        $id = $this->createOffer($reg, $data['group_id'] ?? null, (string) $data['start_date'], (int) $data['weekly_hours'], $user->id);

        return $this->show($user, (int) $reg['id']) + ['offer_id' => $id];
    }

    /** @return list<array<string, mixed>> */
    public function offers(CurrentUser $user, ?int $facilityId): array
    {
        $facilities = $this->policy->facilities($user, 'waitlist.read', $facilityId);
        [$in, $params] = Database::in('p.facility_id', $facilities);

        return $this->db->all(
            "SELECT o.id, o.start_date, o.weekly_hours, o.expires_at, o.status, o.responded_at, p.id AS pre_registration_id, p.reference, p.child_first_name, p.child_last_name, g.name AS group_name
             FROM place_offers o JOIN pre_registrations p ON p.id = o.pre_registration_id LEFT JOIN kita_groups g ON g.id = o.group_id
             WHERE {$in} ORDER BY o.id DESC LIMIT 200",
            $params,
        );
    }

    public function withdrawOffer(CurrentUser $user, int $offerId): void
    {
        $offer = $this->db->one('SELECT o.*, p.facility_id FROM place_offers o JOIN pre_registrations p ON p.id = o.pre_registration_id WHERE o.id = ?', [$offerId]) ?? throw ApiException::forbidden();
        $this->policy->requireFacility($user, 'waitlist.write', (int) $offer['facility_id']);
        if ($offer['status'] !== 'open') {
            throw ApiException::businessRule('Nur offene Angebote können zurückgezogen werden.');
        }
        $this->db->update('place_offers', ['status' => 'declined', 'responded_at' => $this->clock->stamp()], ['id' => $offerId]);
        $this->db->update('pre_registrations', ['status' => 'waiting'], ['id' => $offer['pre_registration_id']]);
        $this->audit->log('place_offer.withdrawn', 'place_offer', $offerId, (int) $offer['facility_id']);
    }

    /**
     * Turns an accepted registration into child, guardian, parent login,
     * group assignment and care contract in one transaction.
     *
     * @return array<string, mixed>
     */
    public function convert(CurrentUser $user, int $id): array
    {
        $reg = $this->load($user, $id, 'waitlist.write');
        $this->policy->requireFacility($user, 'contracts.write', (int) $reg['facility_id']);
        if ($reg['status'] !== 'accepted') {
            throw ApiException::businessRule('Nur angenommene Angebote können in einen Vertrag umgewandelt werden.');
        }
        $offer = $this->db->one("SELECT * FROM place_offers WHERE pre_registration_id = ? AND status = 'accepted' ORDER BY id DESC LIMIT 1", [$id]) ?? throw ApiException::businessRule('Kein angenommenes Angebot gefunden.');

        return $this->db->transaction(function () use ($user, $reg, $offer, $id): array {
            $childData = [
                'facility_id' => (int) $reg['facility_id'],
                'first_name' => $reg['child_first_name'],
                'last_name' => $reg['child_last_name'],
                'birth_date' => $reg['child_birth_date'],
                'gender' => 'd',
                'street' => $reg['street'],
                'zip' => $reg['zip'],
                'city' => $reg['city'],
            ];
            if ($offer['group_id'] !== null) {
                $childData['group_id'] = (int) $offer['group_id'];
                $childData['group_from'] = $offer['start_date'];
            }
            $child = $this->children->create($user, $childData);
            $childId = (int) $child['id'];

            $temporaryPassword = null;
            $existingUser = $this->db->one('SELECT id, carrier_id FROM users WHERE email = ?', [$reg['guardian_email']]);
            if ($existingUser !== null && (int) $existingUser['carrier_id'] !== $user->carrierId) {
                throw ApiException::conflict('Diese E-Mail-Adresse gehört zu einem anderen Träger.');
            }
            $guardian = $existingUser === null ? null : $this->db->one('SELECT id FROM guardians WHERE user_id = ?', [$existingUser['id']]);
            if ($guardian === null) {
                $userId = $existingUser === null ? null : (int) $existingUser['id'];
                if ($userId === null) {
                    $temporaryPassword = self::temporaryPassword();
                    $userId = $this->db->insert('users', [
                        'carrier_id' => $user->carrierId,
                        'email' => $reg['guardian_email'],
                        'password_hash' => \KitaPlus\Auth\Passwords::hash($temporaryPassword),
                        'first_name' => $reg['guardian_first_name'],
                        'last_name' => $reg['guardian_last_name'],
                        'created_at' => $this->clock->stamp(),
                    ]);
                    $this->db->insert('user_facility_roles', ['user_id' => $userId, 'facility_id' => $reg['facility_id'], 'role_id' => (int) $this->db->value('SELECT id FROM roles WHERE slug = ?', [Role::ELTERN])]);
                }
                $guardianId = $this->db->insert('guardians', [
                    'user_id' => $userId,
                    'first_name' => $reg['guardian_first_name'],
                    'last_name' => $reg['guardian_last_name'],
                    'email' => $reg['guardian_email'],
                    'phone' => $reg['guardian_phone'],
                    'street' => $reg['street'],
                    'zip' => $reg['zip'],
                    'city' => $reg['city'],
                    'created_at' => $this->clock->stamp(),
                ]);
            } else {
                $guardianId = (int) $guardian['id'];
            }
            $this->db->insert('child_guardians', ['child_id' => $childId, 'guardian_id' => $guardianId, 'relation' => 'sorgeberechtigt', 'has_custody' => true, 'is_payer' => true]);
            $contract = $this->contracts->create($user, [
                'child_id' => $childId,
                'start_date' => $offer['start_date'],
                'weekly_hours' => (int) $offer['weekly_hours'],
            ]);
            $this->db->update('pre_registrations', ['status' => 'contracted', 'child_id' => $childId, 'updated_at' => $this->clock->stamp()], ['id' => $id]);
            $this->audit->log('pre_registration.converted', 'pre_registration', $id, (int) $reg['facility_id'], ['child_id' => $childId]);

            return [
                'child_id' => $childId,
                'contract_id' => $contract['id'],
                'parent_login' => $reg['guardian_email'],
                // Shown once so the Kita can hand it over; must be changed at first login.
                'temporary_password' => $temporaryPassword,
            ];
        });
    }

    /** @return list<array<string, mixed>> */
    public function criteria(CurrentUser $user, int $facilityId): array
    {
        $this->policy->requireFacility($user, 'waitlist.read', $facilityId);
        $stored = [];
        foreach ($this->db->all('SELECT * FROM waitlist_criteria WHERE facility_id = ?', [$facilityId]) as $c) {
            $stored[(string) $c['criterion']] = $c;
        }
        $result = [];
        foreach (self::CRITERIA as $key => $label) {
            $result[] = [
                'criterion' => $key,
                'label' => $stored[$key]['label'] ?? $label,
                'points' => isset($stored[$key]) ? (int) $stored[$key]['points'] : 0,
                'active' => isset($stored[$key]) && (int) $stored[$key]['active'] === 1,
            ];
        }

        return $result;
    }

    /**
     * @param list<array<string, mixed>> $criteria
     * @return list<array<string, mixed>>
     */
    public function saveCriteria(CurrentUser $user, int $facilityId, array $criteria): array
    {
        $this->policy->requireFacility($user, 'waitlist.write', $facilityId);
        $this->db->transaction(function () use ($facilityId, $criteria): void {
            foreach ($criteria as $c) {
                $key = (string) ($c['criterion'] ?? '');
                if (!isset(self::CRITERIA[$key])) {
                    throw ApiException::validation(['criteria' => ['Unbekanntes Kriterium: ' . $key]]);
                }
                $points = (int) ($c['points'] ?? 0);
                if ($points < 0 || $points > 100) {
                    throw ApiException::validation(['criteria' => ['Punkte müssen zwischen 0 und 100 liegen.']]);
                }
                $values = ['points' => $points, 'active' => (bool) ($c['active'] ?? true), 'label' => self::CRITERIA[$key]];
                if ($this->db->value('SELECT 1 FROM waitlist_criteria WHERE facility_id = ? AND criterion = ?', [$facilityId, $key]) === null) {
                    $this->db->insert('waitlist_criteria', $values + ['facility_id' => $facilityId, 'criterion' => $key]);
                } else {
                    $this->db->update('waitlist_criteria', $values, ['facility_id' => $facilityId, 'criterion' => $key]);
                }
            }
        });
        $this->recalculate($facilityId);
        $this->audit->log('waitlist.criteria_saved', 'facility', $facilityId, $facilityId);

        return $this->criteria($user, $facilityId);
    }

    public function recalculate(int $facilityId): int
    {
        $ids = array_map('intval', array_column($this->db->all("SELECT id FROM pre_registrations WHERE facility_id = ? AND status = 'waiting'", [$facilityId]), 'id'));
        foreach ($ids as $id) {
            $this->score($id);
        }

        return count($ids);
    }

    /**
     * Job: expire lapsed offers and offer the place to the next family.
     *
     * @return int number of expired offers
     */
    public function expireOffers(): int
    {
        $expired = $this->db->all("SELECT o.*, p.facility_id, p.reference FROM place_offers o JOIN pre_registrations p ON p.id = o.pre_registration_id WHERE o.status = 'open' AND o.expires_at < ?", [$this->clock->stamp()]);
        foreach ($expired as $offer) {
            $this->db->transaction(function () use ($offer): void {
                $this->db->update('place_offers', ['status' => 'expired'], ['id' => $offer['id']]);
                $this->db->update('pre_registrations', ['status' => 'expired', 'updated_at' => $this->clock->stamp()], ['id' => $offer['pre_registration_id']]);
                $this->recalculate((int) $offer['facility_id']);
                $next = $this->db->one(
                    "SELECT p.* FROM pre_registrations p JOIN waitlist_scores s ON s.pre_registration_id = p.id WHERE p.facility_id = ? AND p.status = 'waiting' ORDER BY s.score DESC, p.created_at ASC LIMIT 1",
                    [$offer['facility_id']],
                );
                $text = sprintf('Angebot %s ist abgelaufen.', $offer['reference']);
                if ($next !== null) {
                    $this->createOffer($next, $offer['group_id'] === null ? null : (int) $offer['group_id'], (string) $offer['start_date'], (int) $offer['weekly_hours'], null);
                    $text .= sprintf(' Der Platz wurde automatisch %s angeboten.', $next['reference']);
                }
                $this->notifier->toUsers($this->leitungUserIds((int) $offer['facility_id']), 'offer_expired', $text, null, '/warteliste');
                $this->audit->log('place_offer.expired', 'place_offer', (int) $offer['id'], (int) $offer['facility_id']);
            });
        }

        return count($expired);
    }

    /** @param array<string, mixed> $reg */
    private function createOffer(array $reg, ?int $groupId, string $startDate, int $hours, ?int $offeredBy): int
    {
        $days = (int) ($this->db->value('SELECT offer_deadline_days FROM facilities WHERE id = ?', [$reg['facility_id']]) ?? 14);
        $id = $this->db->insert('place_offers', [
            'pre_registration_id' => $reg['id'],
            'group_id' => $groupId,
            'start_date' => $startDate,
            'weekly_hours' => $hours,
            'expires_at' => $this->clock->now()->modify('+' . $days . ' days')->format('Y-m-d H:i:s'),
            'offered_by' => $offeredBy,
            'created_at' => $this->clock->stamp(),
        ]);
        $this->db->update('pre_registrations', ['status' => 'offered', 'updated_at' => $this->clock->stamp()], ['id' => $reg['id']]);
        $this->db->insert('jobs', [
            'type' => 'send_offer_email',
            'payload' => json_encode(['offer_id' => $id]),
            'run_after' => $this->clock->stamp(),
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('place_offer.created', 'place_offer', $id, (int) $reg['facility_id'], ['pre_registration_id' => $reg['id']]);

        return $id;
    }

    private function score(int $id): void
    {
        $reg = $this->db->one('SELECT * FROM pre_registrations WHERE id = ?', [$id]) ?? throw ApiException::notFound();
        $points = [];
        foreach ($this->db->all('SELECT criterion, points FROM waitlist_criteria WHERE facility_id = ? AND active = 1', [$reg['facility_id']]) as $c) {
            $points[(string) $c['criterion']] = (int) $c['points'];
        }
        $result = (new WaitlistScorer($points))->score([
            'sibling_in_facility' => (int) $reg['sibling_in_facility'] === 1,
            'both_parents_working' => (int) $reg['both_parents_working'] === 1,
            'single_parent' => (int) $reg['single_parent'] === 1,
            'lives_in_municipality' => (int) $reg['lives_in_municipality'] === 1,
            'child_birth_date' => (string) $reg['child_birth_date'],
            'desired_start' => (string) $reg['desired_start'],
            'created_at' => (string) $reg['created_at'],
        ], $this->clock->today());
        $values = ['score' => $result['score'], 'breakdown' => json_encode($result['breakdown']), 'computed_at' => $this->clock->stamp()];
        if ($this->db->value('SELECT 1 FROM waitlist_scores WHERE pre_registration_id = ?', [$id]) === null) {
            $this->db->insert('waitlist_scores', $values + ['pre_registration_id' => $id]);
        } else {
            $this->db->update('waitlist_scores', $values, ['pre_registration_id' => $id]);
        }
    }

    /** @return array<string, mixed> */
    private function byToken(string $reference, string $token): array
    {
        $reg = $this->db->one('SELECT * FROM pre_registrations WHERE reference = ?', [strtoupper($reference)]);
        if ($reg === null || !hash_equals((string) $reg['access_token_hash'], TokenService::hash($token))) {
            throw ApiException::notFound('Anmeldung nicht gefunden. Bitte Kennung und Zugangscode prüfen.');
        }

        return $reg;
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id, string $permission): array
    {
        $reg = $this->db->one('SELECT p.*, f.short_name AS facility, s.score, s.breakdown FROM pre_registrations p JOIN facilities f ON f.id = p.facility_id LEFT JOIN waitlist_scores s ON s.pre_registration_id = p.id WHERE p.id = ?', [$id]);
        if ($reg === null) {
            throw ApiException::forbidden();
        }
        $this->policy->requireFacility($user, $permission, (int) $reg['facility_id']);

        return $reg;
    }

    /** @return list<int> */
    private function leitungUserIds(int $facilityId): array
    {
        return array_map('intval', array_column($this->db->all(
            'SELECT ufr.user_id FROM user_facility_roles ufr JOIN roles r ON r.id = ufr.role_id WHERE r.slug = ? AND ufr.facility_id = ?',
            [Role::LEITUNG, $facilityId],
        ), 'user_id'));
    }

    private function newReference(): string
    {
        do {
            $ref = 'VA-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));
        } while ($this->db->value('SELECT 1 FROM pre_registrations WHERE reference = ?', [$ref]) !== null);

        return $ref;
    }

    public static function temporaryPassword(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
        $password = '';
        for ($i = 0; $i < 16; $i++) {
            $password .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }

        return $password;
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
            'reference' => $r['reference'],
            'child_first_name' => $r['child_first_name'],
            'child_last_name' => $r['child_last_name'],
            'child_birth_date' => $r['child_birth_date'],
            'desired_start' => $r['desired_start'],
            'desired_hours' => (int) $r['desired_hours'],
            'guardian_name' => $r['guardian_first_name'] . ' ' . $r['guardian_last_name'],
            'guardian_email' => $r['guardian_email'],
            'guardian_phone' => $r['guardian_phone'],
            'city' => $r['city'],
            'flags' => [
                'sibling' => (int) $r['sibling_in_facility'] === 1,
                'working' => (int) $r['both_parents_working'] === 1,
                'single_parent' => (int) $r['single_parent'] === 1,
                'local' => (int) $r['lives_in_municipality'] === 1,
            ],
            'note' => $r['note'],
            'status' => $r['status'],
            'score' => $r['score'] === null ? 0 : (int) $r['score'],
            'breakdown' => $r['breakdown'] === null ? [] : json_decode((string) $r['breakdown'], true),
            'offer_expires_at' => $r['offer_expires_at'] ?? null,
            'child_id' => $r['child_id'] === null ? null : (int) $r['child_id'],
            'created_at' => $r['created_at'],
        ];
    }
}
