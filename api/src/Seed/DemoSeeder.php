<?php

declare(strict_types=1);

namespace KitaPlus\Seed;

use DateTimeImmutable;
use KitaPlus\Auth\Role;
use KitaPlus\Domain\Money;
use KitaPlus\Domain\SepaDirectDebit;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Clock;

/**
 * Builds the complete synthetic demo world relative to "today":
 * carrier "Kinderwelt Rheinland gGmbH", three Kitas, nine groups,
 * 140 children, ~110 families, 28 staff, three months of attendance,
 * meals and fee runs, a waiting list and everything around it.
 *
 * All names, addresses and bank details are fictitious. A fixed random
 * seed makes every reset produce the same data.
 */
final class DemoSeeder
{
    private const SEED = 20261207;
    private const DOMAIN = 'kitaplus.example';

    private string $today;
    private string $stamp;
    /** @var array<string, int> */
    private array $roleIds = [];
    /** @var list<array<string, mixed>> */
    private array $facilities = [];
    /** @var list<array<string, mixed>> */
    private array $groups = [];
    /** @var list<array<string, mixed>> */
    private array $children = [];
    /** @var array<int, list<int>> child id => guardian ids */
    private array $childGuardians = [];
    /** @var array<int, int|null> guardian id => user id */
    private array $guardianUsers = [];
    /** @var array<int, array<string, mixed>> */
    private array $guardians = [];
    /** @var array<string, int> */
    private array $users = [];
    /** @var list<array<string, mixed>> */
    private array $staff = [];
    private string $demoHash = '';
    private string $adminHash = '';
    private string $lockedHash = '';

    public function __construct(
        private readonly Database $db,
        private readonly Clock $clock,
        private readonly string $demoPassword,
        private readonly string $adminPassword,
    ) {}

    /** @return array<string, int> row counts per table */
    public function run(): array
    {
        mt_srand(self::SEED);
        $this->today = $this->clock->today();
        $this->stamp = $this->clock->stamp();
        // Hash each distinct password once: argon2id is deliberately slow.
        $this->demoHash = \KitaPlus\Auth\Passwords::hash($this->demoPassword);
        $this->adminHash = \KitaPlus\Auth\Passwords::hash($this->adminPassword);
        $this->lockedHash = \KitaPlus\Auth\Passwords::hash(bin2hex(random_bytes(24)));

        $this->db->transaction(function (): void {
            $this->reference();
            $carrierId = $this->carrier();
            $this->facilitiesAndGroups($carrierId);
            $this->staffAndUsers($carrierId);
            $this->families($carrierId);
            $this->contracts();
            $this->feeTables($carrierId);
            $this->mandates();
            $this->attendance();
            $this->shifts();
            $this->meals();
            $this->communication();
            $this->waitlist();
            $this->development();
            $this->feeRuns($carrierId);
            $this->notificationsAndAudit();
            $this->platform();
        });

        $counts = [];
        foreach (['users', 'facilities', 'kita_groups', 'children', 'guardians', 'staff', 'care_contracts', 'attendance_records', 'absence_notices', 'shifts', 'meal_orders', 'messages', 'announcements', 'consent_responses', 'events', 'fee_runs', 'fee_items', 'sepa_mandates', 'payment_returns', 'pre_registrations', 'observations', 'portfolio_entries', 'parent_meetings', 'audit_events'] as $table) {
            $counts[$table] = (int) $this->db->value('SELECT COUNT(*) FROM ' . $table);
        }

        return $counts;
    }

    // ------------------------------------------------------------------

    private function reference(): void
    {
        foreach (Role::ALL as $slug) {
            $this->roleIds[$slug] = $this->db->insert('roles', ['slug' => $slug, 'name_de' => Role::NAMES[$slug]['de'], 'name_en' => Role::NAMES[$slug]['en']]);
        }
        $allergens = [
            ['A', 'Glutenhaltiges Getreide', 'Cereals containing gluten'], ['B', 'Krebstiere', 'Crustaceans'], ['C', 'Eier', 'Eggs'],
            ['D', 'Fisch', 'Fish'], ['E', 'Erdnüsse', 'Peanuts'], ['F', 'Soja', 'Soy'], ['G', 'Milch/Laktose', 'Milk/lactose'],
            ['H', 'Schalenfrüchte', 'Tree nuts'], ['I', 'Sellerie', 'Celery'], ['J', 'Senf', 'Mustard'], ['K', 'Sesam', 'Sesame'],
            ['L', 'Schwefeldioxid/Sulfite', 'Sulphites'], ['M', 'Lupinen', 'Lupin'], ['N', 'Weichtiere', 'Molluscs'],
        ];
        $this->db->insertMany('allergens', array_map(static fn(array $a): array => ['code' => $a[0], 'name_de' => $a[1], 'name_en' => $a[2]], $allergens));
    }

    private function carrier(): int
    {
        return $this->db->insert('carriers', [
            'name' => 'Kinderwelt Rheinland gGmbH',
            'legal_form' => 'gGmbH',
            'street' => 'Aachener Straße 120',
            'zip' => '50674',
            'city' => 'Köln',
            'creditor_id' => 'DE98ZZZ09999999999',
            'iban' => Iban::german('37050198', '1234567890'),
            'bic' => 'COLSDE33XXX',
            'created_at' => $this->stamp,
        ]);
    }

    private function facilitiesAndGroups(int $carrierId): void
    {
        $defs = [
            ['Kita Sonnenblume', 'Sonnenblume', 'Lindenbornstraße 14', '50823', 'Köln', '0221 99887-10', 52],
            ['Kita Regenbogen', 'Regenbogen', 'Dorotheenstraße 41', '53111', 'Bonn', '0228 44556-20', 52],
            ['Kita Pusteblume', 'Pusteblume', 'Dhünnberg 7', '51373', 'Leverkusen', '0214 33221-30', 52],
        ];
        $groupDefs = [
            [['Mäuse', 'amber', 'u3', 12, 'Raum 1 (EG)'], ['Füchse', 'orange', 'ue3', 20, 'Raum 2 (EG)'], ['Eulen', 'violet', 'ue3', 20, 'Raum 3 (OG)']],
            [['Marienkäfer', 'rose', 'u3', 12, 'Nest'], ['Bären', 'sky', 'ue3', 20, 'Bärenhöhle'], ['Delfine', 'teal', 'ue3', 20, 'Wasserzimmer']],
            [['Igel', 'lime', 'u3', 12, 'Kleine Wiese'], ['Raupen', 'emerald', 'ue3', 20, 'Große Wiese'], ['Libellen', 'indigo', 'ue3', 20, 'Atelier']],
        ];
        foreach ($defs as $i => [$name, $short, $street, $zip, $city, $phone, $capacity]) {
            $id = $this->db->insert('facilities', [
                'carrier_id' => $carrierId,
                'name' => $name,
                'short_name' => $short,
                'street' => $street,
                'zip' => $zip,
                'city' => $city,
                'phone' => $phone,
                'email' => strtolower($short) . '@' . self::DOMAIN,
                'capacity' => $capacity,
                'opens_at' => '07:00',
                'closes_at' => '17:00',
                'meal_order_cutoff' => '09:00',
                'offer_deadline_days' => 14,
                'created_at' => $this->stamp,
            ]);
            $this->facilities[] = ['id' => $id, 'index' => $i, 'name' => $name, 'short' => $short, 'zip' => $zip, 'city' => $city];
            foreach ($groupDefs[$i] as [$gName, $color, $band, $cap, $room]) {
                $gid = $this->db->insert('kita_groups', ['facility_id' => $id, 'name' => $gName, 'color' => $color, 'age_band' => $band, 'capacity' => $cap, 'room' => $room, 'created_at' => $this->stamp]);
                $this->groups[] = ['id' => $gid, 'facility_id' => $id, 'facility_index' => $i, 'name' => $gName, 'age_band' => $band, 'capacity' => $cap];
            }
            $this->db->insertMany('waitlist_criteria', [
                ['facility_id' => $id, 'criterion' => 'sibling', 'label' => 'Geschwisterkind in der Einrichtung', 'points' => 30, 'active' => 1],
                ['facility_id' => $id, 'criterion' => 'working', 'label' => 'Beide Elternteile berufstätig / in Ausbildung', 'points' => 20, 'active' => 1],
                ['facility_id' => $id, 'criterion' => 'single_parent', 'label' => 'Alleinerziehend', 'points' => 25, 'active' => 1],
                ['facility_id' => $id, 'criterion' => 'local', 'label' => 'Wohnsitz in der Gemeinde', 'points' => 15, 'active' => 1],
                ['facility_id' => $id, 'criterion' => 'age', 'label' => 'Rechtsanspruch zum Wunschtermin (ab 1 Jahr)', 'points' => 10, 'active' => 1],
                ['facility_id' => $id, 'criterion' => 'waiting_time', 'label' => 'Wartezeit (pro Monat, max. 12)', 'points' => 2, 'active' => 1],
            ]);
        }
        $this->db->insertMany('ratio_rules', [
            ['carrier_id' => $carrierId, 'age_band' => 'u3', 'children_per_staff' => 4, 'label' => 'Unter drei Jahren: 1 Fachkraft je 4 Kinder'],
            ['carrier_id' => $carrierId, 'age_band' => 'ue3', 'children_per_staff' => 10, 'label' => 'Über drei Jahren: 1 Fachkraft je 10 Kinder'],
            ['carrier_id' => $carrierId, 'age_band' => 'mixed', 'children_per_staff' => 7, 'label' => 'Altersgemischt: 1 Fachkraft je 7 Kinder'],
        ]);
    }

    private function staffAndUsers(int $carrierId): void
    {
        // Carrier-wide and administration accounts.
        $this->user($carrierId, 'traeger', 'Dr. Ulrike', 'Brenner', Role::TRAEGER, null, false);
        $this->user($carrierId, 'demo-traeger', 'Ulrike', 'Brenner (Demo)', Role::TRAEGER, null, true);
        $this->user($carrierId, 'verwaltung', 'Holger', 'Engel', Role::VERWALTUNG, $this->facilities[0]['id'], false, extraFacilities: [$this->facilities[1]['id'], $this->facilities[2]['id']]);
        $this->user($carrierId, 'demo-verwaltung', 'Holger', 'Engel (Demo)', Role::VERWALTUNG, $this->facilities[0]['id'], true, extraFacilities: [$this->facilities[1]['id'], $this->facilities[2]['id']]);
        $this->user($carrierId, 'buchhaltung', 'Nadine', 'Pohl', Role::VERWALTUNG, $this->facilities[0]['id'], false, extraFacilities: [$this->facilities[1]['id'], $this->facilities[2]['id']]);

        $firstNames = Names::STAFF_FIRST;
        $n = 0;
        foreach ($this->facilities as $f) {
            $fid = (int) $f['id'];
            $groups = array_values(array_filter($this->groups, static fn(array $g): bool => $g['facility_id'] === $fid));
            // 1 Leitung + 8 educators per facility, plus the demo educator = 28 staff
            $count = 9;
            $leitungFirst = ['Sabine', 'Andrea', 'Claudia'][$f['index']];
            $leitungLast = ['Hollmann', 'Reuter', 'Kessler'][$f['index']];
            $slug = 'leitung' . ($f['index'] === 0 ? '' : '.' . strtolower($f['short']));
            $leitungUser = $this->user($carrierId, $slug, $leitungFirst, $leitungLast, Role::LEITUNG, $fid, false);
            $this->staff[] = $this->staffRow($fid, $leitungUser, null, $leitungFirst, $leitungLast, 'Kita-Leitung', 39, false, '2014-08-01');
            if ($f['index'] === 0) {
                $this->user($carrierId, 'demo-leitung', $leitungFirst, $leitungLast . ' (Demo)', Role::LEITUNG, $fid, true);
            }
            for ($i = 0; $i < $count - 1; $i++) {
                $group = $groups[$i % 3];
                $first = $firstNames[$n % count($firstNames)];
                $last = Names::LAST[($n * 7 + 3) % count(Names::LAST)];
                $n++;
                $position = $i % 4 === 3 ? 'Kinderpfleger/in' : 'Erzieher/in';
                $slug = $f['index'] === 0 && $i === 0 ? 'erzieher' : 'fachkraft' . $n;
                $userId = $this->user($carrierId, $slug, $first, $last, Role::ERZIEHER, $fid, false);
                $this->staff[] = $this->staffRow($fid, $userId, (int) $group['id'], $first, $last, $position, [39, 30, 35, 25][$i % 4], true, sprintf('%d-%02d-01', 2015 + ($i * 3 + $n) % 11, 1 + ($n % 12)));
                if ($f['index'] === 0 && $i === 0) {
                    $demoUser = $this->user($carrierId, 'demo-erzieher', $first, $last . ' (Demo)', Role::ERZIEHER, $fid, true);
                    $this->db->insert('staff', $this->staffRow($fid, $demoUser, (int) $group['id'], $first, $last . ' (Demo)', 'Erzieher/in', 0, false, '2019-08-01'));
                }
            }
            // A floater without a fixed group: shows up as available substitute in the ratio check.
            $floaterFirst = ['Jana', 'Miriam', 'Svenja', 'Katrin'][$f['index'] % 4];
            $floaterLast = ['Vogt', 'Brandt', 'Kühn', 'Arnold'][$f['index'] % 4];
            $this->staff[] = $this->staffRow($fid, null, null, $floaterFirst, $floaterLast, 'Springerkraft', 30, true, '2021-09-01');
        }
        foreach ($this->staff as $i => $row) {
            $this->staff[$i]['id'] = $this->db->insert('staff', $row);
            $quals = [['Staatlich anerkannte/r Erzieher/in', '2012-07-15', null], ['Erste-Hilfe-Kurs am Kind', (new DateTimeImmutable($this->today))->modify('-' . (100 + $i * 23) . ' days')->format('Y-m-d'), (new DateTimeImmutable($this->today))->modify('+' . (630 - $i * 23) . ' days')->format('Y-m-d')]];
            if ($i % 3 === 0) {
                $quals[] = ['Fortbildung Sprachförderung (Alltagsintegriert)', '2023-03-10', null];
            }
            if ($row['position'] === 'Kinderpfleger/in') {
                $quals[0] = ['Staatlich geprüfte/r Kinderpfleger/in', '2016-07-01', null];
            }
            foreach ($quals as [$title, $on, $until]) {
                $this->db->insert('staff_qualifications', ['staff_id' => $this->staff[$i]['id'], 'title' => $title, 'obtained_on' => $on, 'valid_until' => $until]);
            }
        }
    }

    private function families(int $carrierId): void
    {
        $childCount = 140;
        $u3Cut = (new DateTimeImmutable($this->today))->modify('-3 years');
        $created = 0;
        $familyIndex = 0;
        // Distribute children to groups by capacity; U3 groups get 10, Ü3 groups get 18/17.
        $targets = [];
        foreach ($this->groups as $g) {
            $targets[$g['id']] = $g['age_band'] === 'u3' ? 10 : 18;
        }
        // 3 × (10 + 18 + 18) = 138, plus two extra in the first Ü3 groups.
        $targets[$this->groups[1]['id']]++;
        $targets[$this->groups[4]['id']]++;

        $queue = [];
        foreach ($this->groups as $g) {
            for ($i = 0; $i < $targets[$g['id']]; $i++) {
                $queue[] = $g;
            }
        }
        // Interleave so siblings can land in other groups of the same facility.
        $placed = 0;
        while ($placed < $childCount && $queue !== []) {
            $group = array_shift($queue);
            $facility = $this->facilities[$group['facility_index']];
            $familyIndex++;
            $last = Names::LAST[($familyIndex * 13) % count(Names::LAST)];
            [$zip, $city, $streets] = Names::PLACES[$group['facility_index']];
            $street = $streets[$familyIndex % count($streets)] . ' ' . (1 + ($familyIndex * 7) % 140);
            $guardianIds = $this->createGuardians($carrierId, $familyIndex, $last, $street, $zip, $city, (int) $facility['id']);

            $siblings = 1;
            // About every fifth family has two children in the same facility.
            if ($familyIndex % 5 === 0 && $placed + 1 < $childCount) {
                $siblings = 2;
            }
            for ($s = 0; $s < $siblings; $s++) {
                $g = $s === 0 ? $group : $this->takeSiblingSlot($queue, (int) $facility['id']);
                if ($g === null) {
                    break;
                }
                $childId = $this->createChild($g, $last, $street, $zip, $city, $u3Cut, $created);
                $created++;
                $placed++;
                foreach ($guardianIds as $k => $gid) {
                    $this->db->insert('child_guardians', ['child_id' => $childId, 'guardian_id' => $gid, 'relation' => $this->guardians[$gid]['relation'], 'has_custody' => 1, 'is_payer' => $k === 0 ? 1 : 0]);
                    $this->childGuardians[$childId][] = $gid;
                }
            }
        }

        // The demo parent account is linked to the first two-child family.
        foreach ($this->guardians as $gid => $g) {
            $children = array_keys(array_filter($this->childGuardians, static fn(array $gs): bool => in_array($gid, $gs, true)));
            if (count($children) === 2 && $g['facility_index'] === 0) {
                $demo = $this->user($carrierId, 'demo-eltern', $g['first_name'], $g['last_name'] . ' (Demo)', Role::ELTERN, $g['facility_id'], true);
                // Second guardian record for the demo login on the same children.
                $demoGuardian = $this->db->insert('guardians', ['user_id' => $demo, 'first_name' => $g['first_name'], 'last_name' => $g['last_name'] . ' (Demo)', 'email' => 'demo-eltern@' . self::DOMAIN, 'phone' => $g['phone'], 'street' => $g['street'], 'zip' => $g['zip'], 'city' => $g['city'], 'created_at' => $this->stamp]);
                foreach ($children as $cid) {
                    $this->db->insert('child_guardians', ['child_id' => $cid, 'guardian_id' => $demoGuardian, 'relation' => 'sorgeberechtigt', 'has_custody' => 1, 'is_payer' => 0]);
                    $this->childGuardians[$cid][] = $demoGuardian;
                }
                $this->guardians[$demoGuardian] = ['id' => $demoGuardian, 'user_id' => $demo, 'relation' => 'sorgeberechtigt'] + $g;
                $this->guardianUsers[$demoGuardian] = $demo;
                break;
            }
        }
        // One write-enabled parent account for automated tests.
        foreach ($this->guardians as $gid => $g) {
            if ($g['facility_index'] === 0 && $g['user_id'] !== null && $g['relation'] === 'mutter') {
                $this->db->update('users', ['email' => 'eltern@' . self::DOMAIN, 'password_hash' => $this->adminHash], ['id' => $g['user_id']]);
                $this->users['eltern'] = (int) $g['user_id'];
                break;
            }
        }
    }

    /** @return list<int> guardian ids, payer first */
    private function createGuardians(int $carrierId, int $familyIndex, string $last, string $street, string $zip, string $city, int $facilityId): array
    {
        $ids = [];
        $single = $familyIndex % 7 === 0;
        $people = [['mutter', Names::MOTHERS[$familyIndex % count(Names::MOTHERS)]]];
        if (!$single) {
            $people[] = ['vater', Names::FATHERS[($familyIndex * 3) % count(Names::FATHERS)]];
        }
        if ($familyIndex % 9 === 0 && !$single) {
            $people = array_reverse($people);
        }
        foreach ($people as $k => [$relation, $first]) {
            $email = self::slug($first) . '.' . self::slug($last) . $familyIndex . '@eltern.example';
            $userId = null;
            // The payer of each family has a parent-app login.
            if ($k === 0) {
                $userId = $this->db->insert('users', [
                    'carrier_id' => $carrierId,
                    'email' => $email,
                    'password_hash' => $this->lockedHash,
                    'first_name' => $first,
                    'last_name' => $last,
                    'created_at' => $this->stamp,
                ]);
                $this->db->insert('user_facility_roles', ['user_id' => $userId, 'facility_id' => $facilityId, 'role_id' => $this->roleIds[Role::ELTERN]]);
            }
            $phone = sprintf('01%d%d %07d', 5 + $familyIndex % 3, $familyIndex % 10, (int) (1000000 + ($familyIndex * 7919) % 8999999));
            $gid = $this->db->insert('guardians', ['user_id' => $userId, 'first_name' => $first, 'last_name' => $last, 'email' => $email, 'phone' => $phone, 'street' => $street, 'zip' => $zip, 'city' => $city, 'created_at' => $this->stamp]);
            $this->guardians[$gid] = ['id' => $gid, 'user_id' => $userId, 'first_name' => $first, 'last_name' => $last, 'relation' => $relation, 'street' => $street, 'zip' => $zip, 'city' => $city, 'phone' => $phone, 'facility_id' => $facilityId, 'facility_index' => array_search($facilityId, array_column($this->facilities, 'id'), true), 'single' => $single];
            $this->guardianUsers[$gid] = $userId;
            $ids[] = $gid;
        }

        return $ids;
    }

    /**
     * @param list<array<string, mixed>> $queue
     * @return array<string, mixed>|null
     */
    private function takeSiblingSlot(array &$queue, int $facilityId): ?array
    {
        foreach ($queue as $i => $g) {
            if ($g['facility_id'] === $facilityId) {
                array_splice($queue, $i, 1);

                return $g;
            }
        }

        return null;
    }

    /** @param array<string, mixed> $group */
    private function createChild(array $group, string $last, string $street, string $zip, string $city, DateTimeImmutable $u3Cut, int $n): int
    {
        $girl = $n % 2 === 0;
        $names = $girl ? Names::GIRLS : Names::BOYS;
        $first = $names[(int) ($n / 2 + $n * 3) % count($names)];
        $today = new DateTimeImmutable($this->today);
        if ($group['age_band'] === 'u3') {
            $ageDays = mt_rand(14 * 30, 34 * 30); // 14 – 34 months
        } else {
            $ageDays = mt_rand(37 * 30, 76 * 30); // 3 – 6 years
        }
        $birth = $today->modify('-' . $ageDays . ' days')->format('Y-m-d');
        $id = $this->db->insert('children', [
            'facility_id' => $group['facility_id'],
            'first_name' => $first,
            'last_name' => $last,
            'birth_date' => $birth,
            'gender' => $girl ? 'w' : 'm',
            'street' => $street,
            'zip' => $zip,
            'city' => $city,
            'fee_bracket' => $n === 7 ? null : ['A', 'B', 'C', 'C', 'D', 'D', 'E', 'F'][mt_rand(0, 7)],
            'photo_consent' => mt_rand(1, 100) <= 82 ? 1 : 0,
            'created_at' => $this->stamp,
        ]);
        // Kita start: after first birthday, between 2021 and two months ago.
        $earliest = max((new DateTimeImmutable($birth))->modify('+12 months'), $today->modify('-5 years'));
        $latest = $today->modify('-14 days');
        $span = max(1, (int) $earliest->diff($latest)->days);
        $start = $earliest->modify('+' . mt_rand(0, $span) . ' days');
        $start = $start->modify('first day of this month');
        if ($start > $latest) {
            $start = $latest->modify('first day of this month');
        }
        // A few recent starts for settling-in data.
        if ($n % 23 === 5) {
            $start = $today->modify('first day of this month')->modify('-1 month');
        }
        $this->children[] = ['id' => $id, 'group_id' => $group['id'], 'facility_id' => $group['facility_id'], 'facility_index' => $group['facility_index'], 'first_name' => $first, 'last_name' => $last, 'birth_date' => $birth, 'start' => $start->format('Y-m-d'), 'age_band' => $group['age_band'], 'n' => $n];
        $this->db->insert('group_assignments', ['child_id' => $id, 'group_id' => $group['id'], 'valid_from' => $start->format('Y-m-d')]);

        // Health, vaccination, pickup persons, emergency contacts.
        $allergies = [null, null, null, null, null, null, 'Laktoseintoleranz', 'Erdnussallergie (Notfallset im Gruppenraum)', 'Glutenunverträglichkeit', 'Hühnerei-Allergie', 'Pollenallergie (Frühjahr)'];
        $allergy = $allergies[$n % count($allergies)];
        $instructions = $allergy === null ? ($n % 13 === 0 ? 'Mittagsschlaf bitte nicht länger als 60 Minuten.' : null) : 'Bitte beim Essen auf die Allergie achten. Notfallplan liegt im Gruppenordner.';
        if ($allergy !== null || $instructions !== null || $n % 4 === 0) {
            $this->db->insert('health_notes', [
                'child_id' => $id,
                'allergies' => $allergy,
                'instructions' => $instructions,
                'medical_details' => $n % 17 === 0 ? 'Leichtes Asthma, Inhalator bei Bedarf (siehe ärztliche Bescheinigung bei der Leitung).' : null,
                'doctor_name' => 'Dr. ' . Names::LAST[($n * 5) % count(Names::LAST)],
                'doctor_phone' => sprintf('0%d %d', 221 + ($n % 3) * 7, 400000 + $n * 37),
                'created_at' => $this->stamp,
            ]);
        }
        $status = $n % 29 === 3 ? 'ausstehend' : ($n % 11 === 0 ? 'immun' : 'nachgewiesen');
        $this->db->insert('vaccination_proofs', ['child_id' => $id, 'status' => $status, 'proof_date' => $status === 'ausstehend' ? null : $start->modify('-10 days')->format('Y-m-d'), 'created_at' => $this->stamp]);
        $pickup = [['Oma', 'Großmutter'], ['Opa', 'Großvater'], ['Tante', 'Tante'], ['Nachbarin', 'Nachbarin'], ['Babysitterin', 'Babysitterin']];
        $p = $pickup[$n % count($pickup)];
        $pickupName = ($p[0] === 'Oma' || $p[0] === 'Opa' ? Names::MOTHERS[($n * 11) % count(Names::MOTHERS)] . ' ' . $last : Names::MOTHERS[($n * 5 + 2) % count(Names::MOTHERS)] . ' ' . Names::LAST[($n * 17) % count(Names::LAST)]);
        $this->db->insert('pickup_persons', ['child_id' => $id, 'name' => $pickupName, 'relation' => $p[1], 'phone' => sprintf('0170 %07d', 2000000 + $n * 911), 'valid_until' => $n % 9 === 0 ? (new DateTimeImmutable($this->today))->modify('-20 days')->format('Y-m-d') : null, 'created_at' => $this->stamp]);
        $this->db->insert('emergency_contacts', ['child_id' => $id, 'name' => Names::FATHERS[($n * 7) % count(Names::FATHERS)] . ' ' . $last, 'relation' => $n % 2 === 0 ? 'Onkel' : 'Großvater', 'phone' => sprintf('0171 %07d', 3000000 + $n * 577), 'priority' => 1, 'created_at' => $this->stamp]);

        return $id;
    }

    private function contracts(): void
    {
        $today = new DateTimeImmutable($this->today);
        foreach ($this->children as $i => $c) {
            $hoursPool = $c['age_band'] === 'u3' ? [35, 45, 45] : [25, 35, 35, 45, 45];
            $hours = $hoursPool[$c['n'] % count($hoursPool)];
            $contractId = $this->db->insert('care_contracts', [
                'child_id' => $c['id'],
                'facility_id' => $c['facility_id'],
                'contract_no' => sprintf('BV-%s-%02d-%04d', substr($c['start'], 0, 4), $c['facility_id'], $i + 1),
                'start_date' => $c['start'],
                'end_date' => $c['n'] % 31 === 7 ? $today->modify('last day of next month')->format('Y-m-d') : null,
                'status' => $c['n'] % 31 === 7 ? 'terminated' : 'active',
                'meals_included' => $c['n'] % 12 === 11 ? 0 : 1,
                'created_at' => $this->stamp,
            ]);
            $this->children[$i]['contract_id'] = $contractId;
            $this->children[$i]['meals'] = $c['n'] % 12 !== 11;
            $start = ['25' => '08:00', '35' => '08:00', '45' => '07:30'][(string) $hours];
            $end = ['25' => '13:00', '35' => '15:00', '45' => '16:30'][(string) $hours];
            // Some contracts changed hours from 25 to 35 three months ago.
            if ($hours === 35 && $c['n'] % 6 === 1 && $c['start'] < $today->modify('-5 months')->format('Y-m-d')) {
                $change = $today->modify('first day of this month')->modify('-3 months')->format('Y-m-d');
                $this->db->insert('booking_schedules', ['contract_id' => $contractId, 'weekly_hours' => 25, 'daily_start' => '08:00', 'daily_end' => '13:00', 'valid_from' => $c['start'], 'valid_to' => (new DateTimeImmutable($change))->modify('-1 day')->format('Y-m-d'), 'created_at' => $this->stamp]);
                $this->db->insert('booking_schedules', ['contract_id' => $contractId, 'weekly_hours' => 35, 'daily_start' => $start, 'daily_end' => $end, 'valid_from' => $change, 'created_at' => $this->stamp]);
            } else {
                $this->db->insert('booking_schedules', ['contract_id' => $contractId, 'weekly_hours' => $hours, 'daily_start' => $start, 'daily_end' => $end, 'valid_from' => $c['start'], 'created_at' => $this->stamp]);
            }
            $this->children[$i]['hours'] = $hours;
            $this->children[$i]['daily_end'] = $end;
            $settleEnd = (new DateTimeImmutable($c['start']))->modify('+20 days')->format('Y-m-d');
            $this->db->insert('settling_periods', ['contract_id' => $contractId, 'start_date' => $c['start'], 'end_date' => $settleEnd, 'model' => $c['age_band'] === 'u3' ? 'berliner' : 'muenchener', 'notes' => $c['start'] >= $today->modify('-2 months')->format('Y-m-d') ? 'Eingewöhnung läuft gut, Bezugsperson ist die Gruppenleitung.' : null]);
        }
    }

    private function feeTables(int $carrierId): void
    {
        $today = new DateTimeImmutable($this->today);
        $year = (int) $today->format('Y');
        $currentFrom = sprintf('%d-08-01', (int) $today->format('m') >= 8 ? $year : $year - 1);
        $previousFrom = (new DateTimeImmutable($currentFrom))->modify('-1 year')->format('Y-m-d');
        $base = ['A' => 0, 'B' => 4500, 'C' => 9500, 'D' => 15000, 'E' => 21000, 'F' => 27500];
        $labels = ['A' => 'bis 25.000 €', 'B' => 'bis 37.000 €', 'C' => 'bis 50.000 €', 'D' => 'bis 62.000 €', 'E' => 'bis 75.000 €', 'F' => 'über 75.000 €'];
        $limits = ['A' => 2500000, 'B' => 3700000, 'C' => 5000000, 'D' => 6200000, 'E' => 7500000, 'F' => null];
        foreach ([[$previousFrom, (new DateTimeImmutable($currentFrom))->modify('-1 day')->format('Y-m-d'), 0.95, 'Beitragssatzung ' . substr($previousFrom, 0, 4) . '/' . ((int) substr($previousFrom, 0, 4) + 1)], [$currentFrom, null, 1.0, 'Beitragssatzung ' . substr($currentFrom, 0, 4) . '/' . ((int) substr($currentFrom, 0, 4) + 1)]] as [$from, $to, $factor, $name]) {
            $tableId = $this->db->insert('fee_tables', [
                'carrier_id' => $carrierId,
                'name' => $name,
                'valid_from' => $from,
                'valid_to' => $to,
                'sibling_discount_percent' => 50,
                'sibling_discount_max_percent' => 100,
                'meal_price_cents' => $factor < 1 ? 380 : 400,
                'created_at' => $this->stamp,
            ]);
            $rows = [];
            foreach ($base as $bracket => $amount) {
                foreach ([25 => 1.0, 35 => 1.25, 45 => 1.6] as $hours => $hf) {
                    foreach (['ue3' => 1.0, 'u3' => 1.5] as $band => $bf) {
                        $rows[] = [
                            'fee_table_id' => $tableId,
                            'bracket' => $bracket,
                            'label' => 'Stufe ' . $bracket . ' (' . $labels[$bracket] . ')',
                            'income_up_to_cents' => $limits[$bracket],
                            'weekly_hours' => $hours,
                            'age_band' => $band,
                            'amount_cents' => (int) (round($amount * $hf * $bf * $factor / 50) * 50),
                        ];
                    }
                }
            }
            $this->db->insertMany('fee_brackets', $rows);
        }
    }

    private function mandates(): void
    {
        $done = [];
        foreach ($this->childGuardians as $childId => $guardianIds) {
            $payer = $guardianIds[0];
            if (isset($done[$payer])) {
                continue;
            }
            $done[$payer] = true;
            // About 8 % pay by bank transfer instead of direct debit.
            if ($payer % 13 === 0) {
                continue;
            }
            $g = $this->guardians[$payer];
            $id = $this->db->insert('sepa_mandates', [
                'guardian_id' => $payer,
                'mandate_ref' => 'TMP' . $payer,
                'account_holder' => $g['first_name'] . ' ' . $g['last_name'],
                'iban' => Iban::german(['37050198', '37060590', '38070024', '37040044', '50010517'][$payer % 5], (string) (1000000000 + $payer * 7919)),
                'bic' => null,
                'signed_on' => (new DateTimeImmutable($this->today))->modify('-' . (60 + $payer * 3 % 900) . ' days')->format('Y-m-d'),
                'sequence' => 'RCUR',
                'created_at' => $this->stamp,
            ]);
            $this->db->update('sepa_mandates', ['mandate_ref' => sprintf('KP-M-%06d', $id)], ['id' => $id]);
        }
    }

    private function attendance(): void
    {
        $today = new DateTimeImmutable($this->today);
        $from = $today->modify('-3 months');
        $berlin = new \DateTimeZone(Clock::TZ);
        $nowLocal = $this->clock->local();
        $records = [];
        $notices = [];
        $pickupLogs = [];
        $educatorUsers = [];
        foreach ($this->staff as $s) {
            if ($s['group_id'] !== null && $s['user_id'] !== null) {
                $educatorUsers[(int) $s['group_id']][] = (int) $s['user_id'];
            }
        }
        $closedDays = $this->closedDays($from, $today);
        foreach ($this->children as $c) {
            $sickUntil = null;
            $day = max($from, new DateTimeImmutable($c['start']));
            while ($day <= $today) {
                $d = $day->format('Y-m-d');
                if ((int) $day->format('N') >= 6 || isset($closedDays[$d])) {
                    $day = $day->modify('+1 day');
                    continue;
                }
                $isToday = $d === $this->today;
                $r = mt_rand(1, 1000);
                $status = 'present';
                if ($sickUntil !== null && $d <= $sickUntil) {
                    $status = 'absent_sick';
                } elseif ($r <= 22) {
                    // Start of an illness of 1-4 days, reported by the parents.
                    $len = mt_rand(1, 4);
                    $sickUntil = $day->modify('+' . ($len - 1) . ' days')->format('Y-m-d');
                    $status = 'absent_sick';
                    $notices[] = ['child_id' => $c['id'], 'reported_by' => $this->guardianUsers[$this->childGuardians[$c['id']][0]] ?? null, 'date_from' => $d, 'date_to' => $sickUntil, 'reason' => 'krank', 'note' => ['Fieber', 'Magen-Darm', 'Erkältung', 'Bindehautentzündung'][mt_rand(0, 3)], 'created_at' => Clock::berlinToUtc($d . ' 07:1' . mt_rand(0, 9))];
                } elseif ($r <= 40) {
                    $status = 'absent_excused';
                }
                if ($isToday) {
                    // Today: morning state, about two thirds already checked in.
                    if ($status !== 'present') {
                        $records[] = ['child_id' => $c['id'], 'group_id' => $c['group_id'], 'day' => $d, 'check_in_at' => null, 'check_out_at' => null, 'checked_in_by' => null, 'checked_out_by' => null, 'status' => $status];
                    } elseif ((int) $nowLocal->format('H') >= 9 || mt_rand(1, 3) <= 2) {
                        $records[] = ['child_id' => $c['id'], 'group_id' => $c['group_id'], 'day' => $d, 'check_in_at' => Clock::berlinToUtc(sprintf('%s 0%d:%02d', $d, mt_rand(7, 8), mt_rand(0, 59))), 'check_out_at' => null, 'checked_in_by' => $educatorUsers[$c['group_id']][0] ?? null, 'checked_out_by' => null, 'status' => 'present'];
                    }
                    $day = $day->modify('+1 day');
                    continue;
                }
                $in = null;
                $out = null;
                if ($status === 'present') {
                    $in = Clock::berlinToUtc(sprintf('%s %02d:%02d', $d, mt_rand(7, 8), mt_rand(0, 59)));
                    [$h, $m] = array_map('intval', explode(':', (string) $c['daily_end']));
                    $leave = (new DateTimeImmutable($d . ' ' . $c['daily_end'], $berlin))->modify('-' . mt_rand(0, 75) . ' minutes');
                    $out = $leave->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                }
                $by = $educatorUsers[$c['group_id']][mt_rand(0, max(0, count($educatorUsers[$c['group_id']] ?? [1]) - 1))] ?? null;
                $records[] = ['child_id' => $c['id'], 'group_id' => $c['group_id'], 'day' => $d, 'check_in_at' => $in, 'check_out_at' => $out, 'checked_in_by' => $status === 'present' ? $by : null, 'checked_out_by' => $status === 'present' ? $by : null, 'status' => $status];
                $day = $day->modify('+1 day');
            }
        }
        $this->db->insertMany('attendance_records', $records, 300);
        $this->db->insertMany('absence_notices', $notices);
        // Future absence notices (holidays) from parents.
        foreach (array_slice($this->children, 0, 140, true) as $c) {
            if ($c['n'] % 9 === 2) {
                $start = $today->modify('+' . (3 + $c['n'] % 10) . ' days');
                $this->db->insert('absence_notices', ['child_id' => $c['id'], 'reported_by' => $this->guardianUsers[$this->childGuardians[$c['id']][0]] ?? null, 'date_from' => $start->format('Y-m-d'), 'date_to' => $start->modify('+4 days')->format('Y-m-d'), 'reason' => 'urlaub', 'note' => 'Familienurlaub', 'created_at' => $this->stamp]);
            }
        }
        // Pickup logs for every completed day.
        $rows = $this->db->all('SELECT a.id, a.child_id, a.check_out_at, a.checked_out_by FROM attendance_records a WHERE a.check_out_at IS NOT NULL');
        $pickupPersons = [];
        foreach ($this->db->all('SELECT id, child_id, name FROM pickup_persons WHERE valid_until IS NULL') as $p) {
            $pickupPersons[(int) $p['child_id']] = $p;
        }
        foreach ($rows as $r) {
            $cid = (int) $r['child_id'];
            $guardianIds = $this->childGuardians[$cid];
            if (mt_rand(1, 10) === 1 && isset($pickupPersons[$cid])) {
                $pickupLogs[] = ['attendance_id' => $r['id'], 'guardian_id' => null, 'pickup_person_id' => $pickupPersons[$cid]['id'], 'picked_up_by_name' => $pickupPersons[$cid]['name'], 'recorded_by' => $r['checked_out_by'], 'created_at' => $r['check_out_at']];
            } else {
                $gid = $guardianIds[mt_rand(0, count($guardianIds) - 1)];
                $g = $this->guardians[$gid];
                $pickupLogs[] = ['attendance_id' => $r['id'], 'guardian_id' => $gid, 'pickup_person_id' => null, 'picked_up_by_name' => $g['first_name'] . ' ' . str_replace(' (Demo)', '', (string) $g['last_name']), 'recorded_by' => $r['checked_out_by'], 'created_at' => $r['check_out_at']];
            }
        }
        $this->db->insertMany('pickup_logs', $pickupLogs, 300);
    }

    /** The team training closes the houses on 9 January, or on the Friday before a weekend. */
    private function trainingDay(int $year): string
    {
        $day = new DateTimeImmutable($year . '-01-09');

        return ((int) $day->format('N') >= 6 ? $day->modify('last friday') : $day)->format('Y-m-d');
    }

    /** Saturday and Sunday move to the following Monday. */
    private function nextWeekday(DateTimeImmutable $day): DateTimeImmutable
    {
        return (int) $day->format('N') >= 6 ? $day->modify('next monday') : $day;
    }

    /** @return array<string, true> */
    private function closedDays(DateTimeImmutable $from, DateTimeImmutable $to): array
    {
        $days = [];
        $year = (int) $from->format('Y');
        foreach ([$year, $year + 1] as $y) {
            foreach (['10-03', '11-01', '12-24', '12-25', '12-26', '12-31', '01-01'] as $md) {
                $days[$y . '-' . $md] = true;
            }
            $days[$this->trainingDay($y)] = true;
        }

        return $days;
    }

    private function shifts(): void
    {
        $today = new DateTimeImmutable($this->today);
        $monday = $today->modify('-' . ((int) $today->format('N') - 1) . ' days');
        $rows = [];
        $patterns = [['07:00', '14:00'], ['08:00', '15:30'], ['09:30', '17:00'], ['07:30', '13:30']];
        for ($w = -2; $w <= 2; $w++) {
            for ($d = 0; $d < 5; $d++) {
                $day = $monday->modify(sprintf('%+d days', $w * 7 + $d))->format('Y-m-d');
                foreach ($this->staff as $i => $s) {
                    if ($s['group_id'] === null) {
                        continue;
                    }
                    // Part-time staff (25h) work four days.
                    if ((int) $s['weekly_hours'] <= 25 && $d === ($i % 5)) {
                        continue;
                    }
                    [$start, $end] = $patterns[($i + $d + $w + 10) % count($patterns)];
                    $rows[] = ['staff_id' => $s['id'], 'group_id' => $s['group_id'], 'day' => $day, 'starts_at' => $start, 'ends_at' => $end, 'substitute_for_id' => null];
                }
            }
        }
        $this->db->insertMany('shifts', $rows, 300);
        // Absences: two educators of the first facility are sick today, one on holiday next week.
        $first = array_values(array_filter($this->staff, fn(array $s): bool => $s['facility_id'] === $this->facilities[0]['id'] && $s['group_id'] !== null));
        $this->db->insert('staff_absences', ['staff_id' => $first[1]['id'], 'date_from' => $this->today, 'date_to' => $today->modify('+2 days')->format('Y-m-d'), 'reason' => 'krank', 'created_at' => $this->stamp]);
        $this->db->insert('staff_absences', ['staff_id' => $first[4]['id'], 'date_from' => $this->today, 'date_to' => $this->today, 'reason' => 'fortbildung', 'created_at' => $this->stamp]);
        $this->db->insert('staff_absences', ['staff_id' => $first[2]['id'], 'date_from' => $monday->modify('+7 days')->format('Y-m-d'), 'date_to' => $monday->modify('+11 days')->format('Y-m-d'), 'reason' => 'urlaub', 'created_at' => $this->stamp]);
        $second = array_values(array_filter($this->staff, fn(array $s): bool => $s['facility_id'] === $this->facilities[1]['id'] && $s['group_id'] !== null));
        $this->db->insert('staff_absences', ['staff_id' => $second[3]['id'], 'date_from' => $today->modify('-10 days')->format('Y-m-d'), 'date_to' => $today->modify('-8 days')->format('Y-m-d'), 'reason' => 'krank', 'created_at' => $this->stamp]);
    }

    private function meals(): void
    {
        $menus = [
            ['Vollkornnudeln mit Tomaten-Gemüse-Soße', true, ['A', 'I']], ['Hähnchen-Reis-Pfanne mit Erbsen', false, []],
            ['Kartoffel-Möhren-Eintopf mit Würstchen', false, ['I']], ['Fischstäbchen mit Kartoffelpüree und Spinat', false, ['A', 'D', 'G']],
            ['Gemüselasagne', true, ['A', 'C', 'G']], ['Linsen-Dal mit Reis', true, ['I']], ['Pfannkuchen mit Apfelmus', true, ['A', 'C', 'G']],
            ['Rinderhackbällchen mit Kartoffeln und Brokkoli', false, ['A', 'C']], ['Milchreis mit Kirschen', true, ['G']],
            ['Ofengemüse mit Kräuterquark', true, ['G']], ['Spätzle mit Käse und Salat', true, ['A', 'C', 'G']], ['Putengeschnetzeltes mit Nudeln', false, ['A', 'G']],
        ];
        $breakfasts = [['Vollkornbrot mit Frischkäse und Gurke', true, ['A', 'G']], ['Müsli mit Joghurt und Obst', true, ['A', 'G', 'H']], ['Brötchen mit Butter und Ei', true, ['A', 'C', 'G']]];
        $allergenIds = [];
        foreach ($this->db->all('SELECT id, code FROM allergens') as $a) {
            $allergenIds[(string) $a['code']] = (int) $a['id'];
        }
        $today = new DateTimeImmutable($this->today);
        $monday = $today->modify('-' . ((int) $today->format('N') - 1) . ' days');
        $noKitchen = $this->closedDays($monday->modify('-2 weeks'), $monday->modify('+3 weeks'));
        foreach ($this->facilities as $fi => $f) {
            for ($w = -2; $w <= 2; $w++) {
                $week = $monday->modify(sprintf('%+d weeks', $w));
                $planId = $this->db->insert('meal_plans', ['facility_id' => $f['id'], 'week_start' => $week->format('Y-m-d'), 'published' => $w <= 1 ? 1 : 0, 'created_at' => $this->stamp]);
                for ($d = 0; $d < 5; $d++) {
                    $day = $week->modify('+' . $d . ' days')->format('Y-m-d');
                    if (isset($noKitchen[$day])) {
                        continue;
                    }
                    foreach ([['fruehstueck', $breakfasts[($d + $fi) % 3]], ['mittag', $menus[($d + $w * 5 + $fi * 3 + 60) % count($menus)]], ['snack', ['Obst- und Rohkostteller', true, []]]] as [$course, [$title, $veg, $codes]]) {
                        $itemId = $this->db->insert('meal_items', ['meal_plan_id' => $planId, 'day' => $day, 'course' => $course, 'title' => $title, 'vegetarian' => $veg ? 1 : 0]);
                        foreach ($codes as $code) {
                            $this->db->insert('meal_item_allergens', ['meal_item_id' => $itemId, 'allergen_id' => $allergenIds[$code]]);
                        }
                    }
                }
            }
        }
        // Orders: every weekday of attendance plus the next two weeks; sick days cancelled.
        $absent = [];
        foreach ($this->db->all("SELECT child_id, day FROM attendance_records WHERE status <> 'present'") as $a) {
            $absent[(int) $a['child_id']][(string) $a['day']] = true;
        }
        $rows = [];
        $from = $today->modify('-3 months');
        $to = $today->modify('+13 days');
        $closed = $this->closedDays($from, $to);
        foreach ($this->children as $c) {
            if (!$c['meals']) {
                continue;
            }
            $day = max($from, new DateTimeImmutable($c['start']));
            while ($day <= $to) {
                $d = $day->format('Y-m-d');
                if ((int) $day->format('N') <= 5 && !isset($closed[$d])) {
                    $cancelled = isset($absent[$c['id']][$d]) && mt_rand(1, 10) <= 7;
                    $rows[] = ['child_id' => $c['id'], 'day' => $d, 'status' => $cancelled ? 'cancelled' : 'ordered', 'changed_by' => null, 'changed_at' => Clock::berlinToUtc($d . ' 07:30')];
                }
                $day = $day->modify('+1 day');
            }
        }
        $this->db->insertMany('meal_orders', $rows, 300);
    }

    private function communication(): void
    {
        $today = new DateTimeImmutable($this->today);
        $leitung = [];
        foreach ($this->staff as $s) {
            if ($s['position'] === 'Kita-Leitung') {
                $leitung[(int) $s['facility_id']] = (int) $s['user_id'];
            }
        }
        $educators = [];
        foreach ($this->staff as $s) {
            if ($s['group_id'] !== null && $s['user_id'] !== null) {
                $educators[(int) $s['group_id']][] = (int) $s['user_id'];
            }
        }
        // Direct messages.
        $topics = [
            ['Wechselkleidung', 'Liebe Eltern, bitte denken Sie an frische Wechselkleidung, der Beutel ist leer. Danke!', 'Danke für den Hinweis, bringe ich morgen mit.'],
            ['Matschhose', 'Hallo, die Matschhose ist zu klein geworden. Könnten Sie eine größere mitgeben?', 'Ist notiert, kaufen wir am Wochenende.'],
            ['Abholung Freitag', 'Guten Morgen, am Freitag holt ausnahmsweise die Oma ab. Sie steht auf der Abholliste.', 'Alles klar, vielen Dank für die Info!'],
            ['Mittagsschlaf', 'Kurze Rückmeldung: Ihr Kind hat heute sehr gut geschlafen und gut gegessen.', null],
            ['Zahnarztbesuch', 'Wir haben morgen um 10 Uhr einen Zahnarzttermin und bringen das Kind danach.', 'Danke, dann sehen wir uns gegen 11 Uhr.'],
            ['Geburtstag', 'Am Donnerstag feiern wir in der Gruppe den Geburtstag. Möchten Sie etwas mitbringen?', 'Gerne, wir bringen Muffins ohne Nüsse mit.'],
            ['Eingewöhnung', 'Die Eingewöhnung verläuft sehr gut. Ab nächster Woche verlängern wir die Zeit auf vier Stunden.', 'Das freut uns sehr, danke!'],
        ];
        // Demo staff accounts mirror their real counterparts so their inboxes are not empty.
        $shadow = [$this->users['erzieher'] => $this->users['demo-erzieher'], $this->users['leitung'] => $this->users['demo-leitung']];
        $addRecipient = function (int $message, int $user, ?string $readAt) use ($shadow): void {
            $this->db->insert('message_recipients', ['message_id' => $message, 'user_id' => $user, 'read_at' => $readAt]);
            if (isset($shadow[$user])) {
                $this->db->insert('message_recipients', ['message_id' => $message, 'user_id' => $shadow[$user], 'read_at' => $readAt]);
            }
        };
        $messages = 0;
        foreach ($this->children as $i => $c) {
            if ($i % 2 !== 0) {
                continue;
            }
            $parentUser = null;
            foreach ($this->childGuardians[$c['id']] as $gid) {
                if ($this->guardianUsers[$gid] !== null) {
                    $parentUser = $this->guardianUsers[$gid];
                    break;
                }
            }
            $educator = $educators[$c['group_id']][0] ?? null;
            if ($parentUser === null || $educator === null) {
                continue;
            }
            $topic = $topics[$i % count($topics)];
            $created = $today->modify('-' . ($i % 25) . ' days')->setTime(9 + $i % 7, ($i * 7) % 60);
            $fromParent = $i % 3 === 0;
            $sender = $fromParent ? $parentUser : $educator;
            $recipients = $fromParent ? array_values(array_unique(array_merge($educators[$c['group_id']], [$leitung[$c['facility_id']]]))) : $this->guardianUsersOf((int) $c['id']);
            $root = $this->db->insert('messages', ['facility_id' => $c['facility_id'], 'sender_id' => $sender, 'child_id' => $c['id'], 'subject' => $topic[0], 'body' => $topic[1], 'created_at' => $created->format('Y-m-d H:i:s')]);
            foreach ($recipients as $r) {
                $addRecipient($root, $r, $i % 5 === 0 ? null : $created->modify('+2 hours')->format('Y-m-d H:i:s'));
            }
            $messages++;
            if ($topic[2] !== null) {
                $replySender = $fromParent ? $educator : $parentUser;
                $reply = $this->db->insert('messages', ['facility_id' => $c['facility_id'], 'sender_id' => $replySender, 'child_id' => $c['id'], 'parent_id' => $root, 'subject' => 'Re: ' . $topic[0], 'body' => $topic[2], 'created_at' => $created->modify('+3 hours')->format('Y-m-d H:i:s')]);
                $addRecipient($reply, $sender, $i % 4 === 0 ? null : $created->modify('+5 hours')->format('Y-m-d H:i:s'));
            }
        }

        // Announcements with read receipts.
        $weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
        $eveningDay = $weekdays[(int) $this->nextWeekday($today->modify('+2 days'))->format('N') - 1];
        $notes = [
            ['Laternenumzug am Martinstag', 'Am 11. November ziehen wir um 17 Uhr mit unseren Laternen durch das Viertel. Treffpunkt ist der Kita-Garten. Für Punsch und Weckmänner ist gesorgt.', null, -26],
            ['Nikolaus besucht uns', 'Am 6. Dezember kommt der Nikolaus in die Kita. Bitte stellen Sie einen Stiefel mit Namen in die Garderobe.', null, -4],
            ['Schließtage zum Jahreswechsel', 'Vom 24. bis 26. Dezember, an Silvester und an Neujahr bleibt die Kita geschlossen. An den anderen Tagen sind wir wie gewohnt für Sie da.', null, -12],
            ['Läuse in der Gruppe', 'In unserer Gruppe wurden Kopfläuse festgestellt. Bitte kontrollieren Sie die Haare Ihres Kindes und informieren Sie uns.', 'group', -2],
            ['Neue Matschecke im Garten', 'Unser Förderverein hat eine Matschecke finanziert. Bitte geben Sie wetterfeste Kleidung mit.', null, -18],
            ['Elternabend', sprintf('Herzliche Einladung zum Elternabend am %s um 19:30 Uhr. Themen: Jahresplanung, Wahl des Elternbeirats.', $eveningDay), null, -8],
        ];
        foreach ($this->facilities as $f) {
            $fGroups = array_values(array_filter($this->groups, static fn(array $g): bool => $g['facility_id'] === $f['id']));
            foreach ($notes as $k => [$title, $body, $scope, $daysAgo]) {
                $groupId = $scope === 'group' ? (int) $fGroups[1]['id'] : null;
                $author = $groupId !== null ? ($educators[$groupId][0] ?? $leitung[$f['id']]) : $leitung[$f['id']];
                $published = $today->modify($daysAgo . ' days')->setTime(8, 15);
                $aid = $this->db->insert('announcements', ['facility_id' => $f['id'], 'group_id' => $groupId, 'author_id' => $author, 'title' => $title, 'body' => $body, 'requires_read_receipt' => 1, 'published_at' => $published->format('Y-m-d H:i:s')]);
                $audience = [];
                foreach ($this->children as $c) {
                    if ($c['facility_id'] === $f['id'] && ($groupId === null || $c['group_id'] === $groupId)) {
                        $audience = array_merge($audience, $this->guardianUsersOf((int) $c['id']));
                    }
                }
                $reads = [];
                foreach (array_unique($audience) as $j => $u) {
                    if (($j + $k) % 4 !== 0) {
                        $reads[] = ['announcement_id' => $aid, 'user_id' => $u, 'read_at' => $published->modify('+' . (1 + $j % 30) . ' hours')->format('Y-m-d H:i:s')];
                    }
                }
                $this->db->insertMany('announcement_reads', $reads);
            }

            // Events.
            $events = [
                ['Sankt-Martins-Umzug', '17:00', '18:30', 'Kita-Garten', false, '11-11'],
                ['Nikolausfeier', '09:30', '11:00', 'Turnhalle', false, '12-06'],
                ['Weihnachtsfeier mit Eltern', '15:00', '17:00', 'Kita', false, '12-18'],
                ['Schließtag: Teamfortbildung', '00:00', '23:59', null, true, '01-09'],
                ['Elternabend', '19:30', '21:00', 'Mehrzweckraum', false, 'rel:2'],
                ['Fotograf in der Kita', '09:00', '12:00', 'Atelier', false, 'rel:10'],
                ['Waldtag', '08:30', '13:00', 'Stadtwald', false, 'rel:16'],
            ];
            foreach ($events as [$title, $start, $end, $location, $closed, $when]) {
                if (str_starts_with($when, 'rel:')) {
                    $date = $this->nextWeekday($today->modify('+' . substr($when, 4) . ' days'))->format('Y-m-d');
                } else {
                    $year = (int) $today->format('Y');
                    $training = $this->trainingDay($year);
                    $date = $when === '01-09' ? ($training < $this->today ? $this->trainingDay($year + 1) : $training) : $year . '-' . $when;
                }
                $this->db->insert('events', [
                    'facility_id' => $f['id'],
                    'group_id' => $title === 'Waldtag' ? (int) $fGroups[2]['id'] : null,
                    'title' => $title,
                    'description' => $closed ? 'Die Kita ist an diesem Tag geschlossen.' : null,
                    'starts_at' => Clock::berlinToUtc($date . ' ' . $start),
                    'ends_at' => Clock::berlinToUtc($date . ' ' . $end),
                    'location' => $location,
                    'closed_day' => $closed ? 1 : 0,
                    'created_by' => $leitung[$f['id']],
                    'created_at' => $this->stamp,
                ]);
            }

            // Consent forms: one open excursion, one photo consent, one closed.
            $forms = [
                ['ausflug', 'Ausflug in den Zoo', 'Wir fahren mit der Gruppe in den Zoo. Abfahrt 8:30 Uhr mit der Straßenbahn, Rückkehr gegen 14 Uhr. Bitte Rucksack mit Trinkflasche mitgeben.', 9, 6, (int) $fGroups[2]['id']],
                ['foto', 'Fotos für die Kita-Webseite', 'Dürfen Fotos, auf denen Ihr Kind zu sehen ist, ohne Namensnennung auf unserer Webseite gezeigt werden? Die Einwilligung kann jederzeit widerrufen werden.', null, 12, null],
                ['ausflug', 'Besuch der Feuerwache', 'Die Vorschulkinder besuchen die Feuerwache. Wir gehen zu Fuß und sind zum Mittagessen zurück.', -20, -25, (int) $fGroups[1]['id']],
            ];
            foreach ($forms as [$kind, $title, $desc, $eventIn, $dueIn, $groupId]) {
                $formId = $this->db->insert('consent_forms', [
                    'facility_id' => $f['id'],
                    'group_id' => $groupId,
                    'author_id' => $leitung[$f['id']],
                    'kind' => $kind,
                    'title' => $title,
                    'description' => $desc,
                    'event_date' => $eventIn === null ? null : $today->modify(sprintf('%+d days', $eventIn))->format('Y-m-d'),
                    'due_date' => $today->modify(sprintf('%+d days', $dueIn))->format('Y-m-d'),
                    'created_at' => $today->modify('-6 days')->format('Y-m-d') . ' 08:00:00',
                ]);
                foreach ($this->children as $j => $c) {
                    if ($c['facility_id'] !== $f['id'] || ($groupId !== null && $c['group_id'] !== $groupId)) {
                        continue;
                    }
                    $answered = $dueIn < 0 || $j % 3 !== 0;
                    $users = $this->guardianUsersOf((int) $c['id']);
                    if (!$answered || $users === []) {
                        continue;
                    }
                    $this->db->insert('consent_responses', ['consent_form_id' => $formId, 'child_id' => $c['id'], 'guardian_user_id' => $users[0], 'answer' => $j % 11 === 0 ? 'no' : 'yes', 'comment' => $j % 11 === 0 ? 'Bitte keine Fotos im Internet.' : null, 'answered_at' => $today->modify('-' . (1 + $j % 5) . ' days')->format('Y-m-d') . ' 19:00:00']);
                }
            }
        }
    }

    private function waitlist(): void
    {
        $today = new DateTimeImmutable($this->today);
        $statuses = ['waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'offered', 'accepted', 'declined'];
        $n = 0;
        foreach ($this->facilities as $fi => $f) {
            [$zip, $city, $streets] = Names::PLACES[$fi];
            for ($i = 0; $i < 9; $i++) {
                $n++;
                $status = $statuses[$i];
                $girl = $n % 2 === 0;
                $childFirst = ($girl ? Names::GIRLS : Names::BOYS)[($n * 7 + 5) % 40];
                $last = Names::LAST[($n * 19 + 4) % count(Names::LAST)];
                $created = $today->modify('-' . (10 + $n * 23 % 300) . ' days');
                $birth = $today->modify('-' . (120 + $n * 41 % 700) . ' days');
                $desired = $today->modify('first day of next month')->modify('+' . ($n % 8) . ' months');
                $guardianFirst = Names::MOTHERS[($n * 3 + 1) % count(Names::MOTHERS)];
                $id = $this->db->insert('pre_registrations', [
                    'facility_id' => $f['id'],
                    'reference' => sprintf('VA-%06X', 0xA10000 + $n * 977),
                    'access_token_hash' => hash('sha256', 'demo-token-' . $n),
                    'child_first_name' => $childFirst,
                    'child_last_name' => $last,
                    'child_birth_date' => $birth->format('Y-m-d'),
                    'desired_start' => $desired->format('Y-m-d'),
                    'desired_hours' => [35, 45, 25, 45][$n % 4],
                    'guardian_first_name' => $guardianFirst,
                    'guardian_last_name' => $last,
                    'guardian_email' => self::slug($guardianFirst) . '.' . self::slug($last) . '.va' . $n . '@eltern.example',
                    'guardian_phone' => sprintf('0176 %07d', 4000000 + $n * 313),
                    'street' => $streets[($n + 3) % count($streets)] . ' ' . (2 + $n),
                    'zip' => $zip,
                    'city' => $city,
                    'sibling_in_facility' => $n % 5 === 0 ? 1 : 0,
                    'both_parents_working' => $n % 3 !== 0 ? 1 : 0,
                    'single_parent' => $n % 7 === 0 ? 1 : 0,
                    'lives_in_municipality' => $n % 6 !== 0 ? 1 : 0,
                    'note' => $n % 4 === 0 ? 'Flexibler Starttermin möglich.' : null,
                    'status' => $status,
                    'privacy_accepted_at' => $created->format('Y-m-d') . ' 20:15:00',
                    'created_at' => $created->format('Y-m-d') . ' 20:15:00',
                ]);
                $points = [];
                foreach ($this->db->all('SELECT criterion, points FROM waitlist_criteria WHERE facility_id = ? AND active = 1', [$f['id']]) as $c) {
                    $points[(string) $c['criterion']] = (int) $c['points'];
                }
                $result = (new \KitaPlus\Domain\WaitlistScorer($points))->score([
                    'sibling_in_facility' => $n % 5 === 0,
                    'both_parents_working' => $n % 3 !== 0,
                    'single_parent' => $n % 7 === 0,
                    'lives_in_municipality' => $n % 6 !== 0,
                    'child_birth_date' => $birth->format('Y-m-d'),
                    'desired_start' => $desired->format('Y-m-d'),
                    'created_at' => $created->format('Y-m-d H:i:s'),
                ], $this->today);
                $this->db->insert('waitlist_scores', ['pre_registration_id' => $id, 'score' => $result['score'], 'breakdown' => json_encode($result['breakdown']), 'computed_at' => $this->stamp]);
                if (in_array($status, ['offered', 'accepted', 'declined'], true)) {
                    $group = array_values(array_filter($this->groups, static fn(array $g): bool => $g['facility_id'] === $f['id']))[0];
                    $this->db->insert('place_offers', [
                        'pre_registration_id' => $id,
                        'group_id' => $group['id'],
                        'start_date' => $today->modify('first day of next month')->format('Y-m-d'),
                        'weekly_hours' => 35,
                        'expires_at' => $status === 'offered' ? $today->modify('+9 days')->format('Y-m-d') . ' 22:59:00' : $today->modify('-3 days')->format('Y-m-d') . ' 22:59:00',
                        'status' => $status === 'offered' ? 'open' : $status,
                        'offered_by' => null,
                        'responded_at' => $status === 'offered' ? null : $today->modify('-6 days')->format('Y-m-d') . ' 18:00:00',
                        'created_at' => $today->modify('-10 days')->format('Y-m-d') . ' 10:00:00',
                    ]);
                }
            }
        }
    }

    private function development(): void
    {
        $today = new DateTimeImmutable($this->today);
        $areas = [
            'sprache' => ['erzählt im Morgenkreis zusammenhängend vom Wochenende', 'benennt Farben und Formen sicher', 'reimt spontan beim Spielen', 'hört bei Bilderbuchbetrachtungen lange zu'],
            'motorik' => ['klettert sicher am Klettergerüst', 'schneidet entlang einer Linie mit der Schere', 'fährt sicher Laufrad', 'fädelt Perlen konzentriert auf'],
            'sozial' => ['hilft jüngeren Kindern beim Anziehen', 'löst Konflikte zunehmend mit Worten', 'spielt ausdauernd im Rollenspiel mit anderen', 'tröstet ein weinendes Kind'],
            'kognitiv' => ['zählt sicher bis zehn', 'sortiert Gegenstände nach Größe', 'stellt viele Warum-Fragen zu Naturphänomenen', 'löst ein 24-Teile-Puzzle allein'],
            'kreativ' => ['malt detailreiche Bilder von der Familie', 'baut komplexe Bauwerke aus Holzklötzen', 'erfindet eigene Lieder', 'gestaltet mit Naturmaterialien'],
            'emotional' => ['verabschiedet sich morgens zunehmend leicht', 'kann Gefühle benennen', 'zeigt Stolz über eigene Erfolge', 'findet nach Frust schnell wieder ins Spiel'],
        ];
        $educators = [];
        foreach ($this->staff as $s) {
            if ($s['group_id'] !== null) {
                $educators[(int) $s['group_id']][] = (int) $s['user_id'];
            }
        }
        $leitung = [];
        foreach ($this->staff as $s) {
            if ($s['position'] === 'Kita-Leitung') {
                $leitung[(int) $s['facility_id']] = (int) $s['user_id'];
            }
        }
        $obs = [];
        $portfolio = [];
        foreach ($this->children as $i => $c) {
            $author = $educators[$c['group_id']][$i % count($educators[$c['group_id']])];
            $keys = array_keys($areas);
            for ($k = 0; $k < 3; $k++) {
                $area = $keys[($i + $k * 2) % count($keys)];
                $obs[] = ['child_id' => $c['id'], 'author_id' => $author, 'area' => $area, 'text' => $c['first_name'] . ' ' . $areas[$area][($i + $k) % 4] . '.', 'observed_on' => $today->modify('-' . (3 + $k * 19 + $i % 11) . ' days')->format('Y-m-d'), 'created_at' => $this->stamp];
            }
            $portfolio[] = ['child_id' => $c['id'], 'author_id' => $author, 'title' => ['Mein erstes Laternenbild', 'Ausflug in den Wald', 'Unser Hochbeet', 'Ich kann schon allein Schuhe anziehen'][$i % 4], 'text' => 'Heute hat ' . $c['first_name'] . ' mit großer Begeisterung mitgemacht und anschließend allen davon erzählt.', 'entry_date' => $today->modify('-' . (5 + $i % 40) . ' days')->format('Y-m-d'), 'shared_with_parents' => $i % 3 !== 2 ? 1 : 0, 'attachment_id' => null, 'created_at' => $this->stamp];
            if ($i % 4 === 0) {
                $past = $i % 8 === 0;
                $when = $past ? $today->modify('-' . (10 + $i % 30) . ' days') : $today->modify('+' . (2 + $i % 20) . ' days');
                if ((int) $when->format('N') >= 6) {
                    $when = $when->modify('next monday');
                }
                $this->db->insert('parent_meetings', [
                    'child_id' => $c['id'],
                    'staff_user_id' => $i % 3 === 0 ? $leitung[$c['facility_id']] : $author,
                    'scheduled_at' => Clock::berlinToUtc($when->format('Y-m-d') . ' ' . ['14:00', '15:30', '16:15'][$i % 3]),
                    'status' => $past ? 'done' : 'planned',
                    'agenda' => 'Entwicklungsgespräch: Sprache, Selbstständigkeit, Übergang ' . ($c['age_band'] === 'u3' ? 'in die Ü3-Gruppe' : 'in die Schule'),
                    'protocol' => $past ? $c['first_name'] . ' entwickelt sich altersgerecht. Vereinbart: Vorlesen zu Hause stärken, nächstes Gespräch in sechs Monaten.' : null,
                    'protocol_shared' => $past ? 1 : 0,
                    'created_at' => $this->stamp,
                ]);
            }
        }
        $this->db->insertMany('observations', $obs);
        $this->db->insertMany('portfolio_entries', $portfolio);
    }

    /**
     * Fee runs for the last three months (exported, with returned debits)
     * and the current month as draft. Uses the same calculator as the API.
     */
    private function feeRuns(int $carrierId): void
    {
        $today = new DateTimeImmutable($this->today);
        $verwaltung = $this->users['verwaltung'];
        $carrier = $this->db->one('SELECT * FROM carriers WHERE id = ?', [$carrierId]) ?? [];
        $returns = 0;
        for ($m = 3; $m >= 0; $m--) {
            $month = $today->modify('first day of this month')->modify('-' . $m . ' months');
            $period = $month->format('Y-m');
            $calc = $this->calculate($carrierId, $period);
            $collection = $month->modify('+14 days')->format('Y-m-d');
            $status = $m === 0 ? 'draft' : 'exported';
            $runId = $this->db->insert('fee_runs', [
                'carrier_id' => $carrierId,
                'period' => $period,
                'status' => $status,
                'collection_date' => $m === 0 ? $today->modify('+8 days')->format('Y-m-d') : $collection,
                'total_cents' => array_sum(array_column($calc, 'amount_cents')),
                'item_count' => count($calc),
                'created_by' => $verwaltung,
                'confirmed_by' => $m === 0 ? null : $verwaltung,
                'confirmed_at' => $m === 0 ? null : $month->modify('+3 days')->format('Y-m-d') . ' 09:00:00',
                'pre_notified_at' => $m === 0 ? null : $month->modify('+3 days')->format('Y-m-d') . ' 09:00:00',
                'created_at' => $month->modify('+2 days')->format('Y-m-d') . ' 09:00:00',
            ]);
            $sepa = new SepaDirectDebit(sprintf('KP-%s-%d-SEED', str_replace('-', '', $period), $runId), (string) $carrier['name'], (string) $carrier['iban'], (string) $carrier['bic'], (string) $carrier['creditor_id'], $collection, $month->modify('+5 days')->format('Y-m-d\T09:00:00'));
            $byMandate = [];
            foreach ($calc as $item) {
                $collected = $status === 'exported' && $item['mandate_id'] !== null;
                $id = $this->db->insert('fee_items', $item + ['fee_run_id' => $runId, 'status' => $collected ? 'collected' : ($status === 'exported' ? 'paid' : 'open'), 'end_to_end_id' => $collected ? sprintf('KP%s%06d', str_replace('-', '', $period), $item['mandate_id']) : null]);
                if ($collected) {
                    $byMandate[(int) $item['mandate_id']][] = $item + ['id' => $id];
                }
            }
            if ($status === 'exported' && $byMandate !== []) {
                $mandates = [];
                foreach ($this->db->all('SELECT * FROM sepa_mandates') as $mm) {
                    $mandates[(int) $mm['id']] = $mm;
                }
                foreach ($byMandate as $mid => $items) {
                    $sum = Money::zero();
                    foreach ($items as $it) {
                        $sum = $sum->add(Money::cents((int) $it['amount_cents']));
                    }
                    if ($sum->cents <= 0) {
                        continue;
                    }
                    $mm = $mandates[$mid];
                    $sepa->add(sprintf('KP%s%06d', str_replace('-', '', $period), $mid), $sum, (string) $mm['mandate_ref'], (string) $mm['signed_on'], 'RCUR', (string) $mm['account_holder'], (string) $mm['iban'], null, 'Elternbeitrag ' . $period);
                }
                $this->db->insert('sepa_files', ['fee_run_id' => $runId, 'message_id' => sprintf('KP-%s-%d-SEED', str_replace('-', '', $period), $runId), 'transaction_count' => $sepa->count(), 'control_sum_cents' => $sepa->controlSum()->cents, 'xml' => $sepa->toXml(), 'created_by' => $verwaltung, 'created_at' => $month->modify('+5 days')->format('Y-m-d') . ' 09:00:00']);
                // Two returned debits per month, older ones resolved.
                $candidates = array_values(array_filter($calc, static fn(array $i): bool => $i['mandate_id'] !== null && $i['kind'] === 'care' && $i['amount_cents'] > 0));
                foreach ([3 + $m * 5, 17 + $m * 3] as $pick) {
                    if (!isset($candidates[$pick])) {
                        continue;
                    }
                    $itemId = (int) $this->db->value('SELECT id FROM fee_items WHERE fee_run_id = ? AND child_id = ? AND kind = ?', [$runId, $candidates[$pick]['child_id'], 'care']);
                    $returnStatus = $m >= 3 ? 'resolved' : ($m === 2 ? 'reminded' : 'open');
                    $this->db->update('fee_items', ['status' => $returnStatus === 'resolved' ? 'paid' : 'returned'], ['id' => $itemId]);
                    $this->db->insert('payment_returns', [
                        'fee_item_id' => $itemId,
                        'reason_code' => ['AM04', 'MD06', 'AC04'][$returns % 3],
                        'return_fee_cents' => 350,
                        'returned_on' => (new DateTimeImmutable($collection))->modify('+4 days')->format('Y-m-d'),
                        'status' => $returnStatus,
                        'reminded_at' => $returnStatus !== 'open' ? (new DateTimeImmutable($collection))->modify('+7 days')->format('Y-m-d') . ' 10:00:00' : null,
                        'resolved_at' => $returnStatus === 'resolved' ? (new DateTimeImmutable($collection))->modify('+15 days')->format('Y-m-d') . ' 10:00:00' : null,
                        'note' => $returnStatus === 'resolved' ? 'Betrag inkl. Rücklastschriftgebühr überwiesen.' : null,
                        'created_at' => (new DateTimeImmutable($collection))->modify('+4 days')->format('Y-m-d') . ' 10:00:00',
                    ]);
                    $returns++;
                }
            }
        }
        // Annual certificates of the previous year for a few children.
        $year = (int) $today->format('Y') - 1;
        foreach (array_slice($this->children, 0, 12) as $c) {
            $this->db->insert('fee_certificates', ['child_id' => $c['id'], 'year' => $year, 'care_cents' => 180000 + $c['n'] * 1000, 'meal_cents' => 76000, 'issued_at' => sprintf('%d-01-20 10:00:00', $year + 1), 'issued_by' => $verwaltung]);
        }
    }

    /** @return list<array<string, mixed>> */
    private function calculate(int $carrierId, string $period): array
    {
        $service = new \KitaPlus\Modules\Fees\FeeRunService(
            $this->db,
            new \KitaPlus\Auth\AccessPolicy($this->db, $this->clock),
            $this->clock,
            new \KitaPlus\Support\Audit($this->db, $this->clock),
            new \KitaPlus\Support\Notifier($this->db, $this->clock),
        );

        return $service->calculate($carrierId, $period)['items'];
    }

    private function notificationsAndAudit(): void
    {
        $today = new DateTimeImmutable($this->today);
        foreach (['demo-leitung', 'leitung', 'demo-erzieher', 'erzieher', 'demo-verwaltung', 'verwaltung', 'demo-traeger', 'traeger', 'demo-eltern', 'eltern'] as $k => $slug) {
            if (!isset($this->users[$slug])) {
                continue;
            }
            $items = match (true) {
                str_contains($slug, 'leitung') => [['ratio', 'Personalschlüssel unterschritten', 'Gruppe Füchse: heute 9–10 Uhr zu wenig Fachkräfte.', '/dienstplan'], ['pre_registration', 'Neue Voranmeldung eingegangen', null, '/warteliste'], ['offer_response', 'Platzangebot angenommen', null, '/warteliste']],
                str_contains($slug, 'erzieher') => [['absence', 'Abwesenheit gemeldet', 'Krank bis Mittwoch', '/anwesenheit'], ['message', 'Neue Nachricht: Wechselkleidung', null, '/nachrichten']],
                str_contains($slug, 'verwaltung') => [['payment_return', 'Neue Rücklastschrift', 'Deckung unzureichend (AM04)', '/beitraege/ruecklastschriften']],
                str_contains($slug, 'traeger') => [['report', 'Monatsbericht verfügbar', 'Belegung und Anwesenheit des Vormonats', '/traeger']],
                default => [['announcement', 'Neue Mitteilung: Nikolaus besucht uns', null, '/eltern/mitteilungen'], ['consent', 'Einverständnis erbeten: Fotos für die Kita-Webseite', null, '/eltern/einverstaendnisse'], ['pre_notification', 'Vorabankündigung Lastschrift', 'Einzug am 15. des Monats', '/eltern/rechnungen']],
            };
            foreach ($items as $j => [$type, $title, $body, $link]) {
                $this->db->insert('notifications', ['user_id' => $this->users[$slug], 'type' => $type, 'title' => $title, 'body' => $body, 'link' => $link, 'read_at' => $j === 0 ? null : $this->stamp, 'created_at' => $today->modify('-' . ($j + $k % 3) . ' days')->format('Y-m-d') . ' 08:0' . $j . ':00']);
            }
        }
        $actions = [['child.viewed', 'child'], ['attendance.check_in', 'child'], ['contract.created', 'contract'], ['fee_run.confirmed', 'fee_run'], ['auth.login', 'user'], ['consent.answered', 'consent_form']];
        $rows = [];
        for ($i = 0; $i < 120; $i++) {
            [$action, $type] = $actions[$i % count($actions)];
            $c = $this->children[$i % count($this->children)];
            $rows[] = ['user_id' => $this->users[['leitung', 'erzieher', 'verwaltung'][$i % 3]], 'facility_id' => $c['facility_id'], 'action' => $action, 'entity_type' => $type, 'entity_id' => $c['id'], 'details' => null, 'ip' => '192.0.2.0', 'created_at' => $today->modify('-' . ($i % 20) . ' days')->format('Y-m-d') . sprintf(' %02d:%02d:00', 7 + $i % 10, $i % 60)];
        }
        $this->db->insertMany('audit_events', $rows);
    }

    /**
     * Platform level: the super admin (plus read-only demo counterpart) and a
     * second, small carrier so the tenant administration has something to show.
     */
    private function platform(): void
    {
        foreach ([['superadmin', false], ['demo-superadmin', true]] as [$slug, $demo]) {
            $id = $this->db->insert('users', [
                'carrier_id' => null,
                'email' => $slug . '@' . self::DOMAIN,
                'password_hash' => $demo ? $this->demoHash : $this->adminHash,
                'first_name' => 'Plattform',
                'last_name' => $demo ? 'Admin (Demo)' : 'Admin',
                'is_demo' => $demo ? 1 : 0,
                'created_at' => $this->stamp,
            ]);
            $this->db->insert('user_facility_roles', ['user_id' => $id, 'facility_id' => null, 'role_id' => $this->roleIds[Role::PLATTFORM]]);
            $this->users[$slug] = $id;
        }
        $carrierId = $this->db->insert('carriers', [
            'name' => 'Familienzentrum Bergisches Land e. V.',
            'legal_form' => 'e. V.',
            'street' => 'Am Mühlenteich 3',
            'zip' => '51429',
            'city' => 'Bergisch Gladbach',
            'creditor_id' => 'DE98ZZZ09999999998',
            'iban' => Iban::german('37060590', '2233445566'),
            'bic' => 'GENODED1SPK',
            'created_at' => $this->stamp,
        ]);
        $this->db->insert('facilities', [
            'carrier_id' => $carrierId, 'name' => 'Kita Waldwichtel', 'short_name' => 'Waldwichtel', 'street' => 'Am Mühlenteich 3', 'zip' => '51429',
            'city' => 'Bergisch Gladbach', 'phone' => '02202 55443-0', 'email' => 'waldwichtel@' . self::DOMAIN, 'capacity' => 40,
            'opens_at' => '07:30', 'closes_at' => '16:30', 'created_at' => $this->stamp,
        ]);
        $this->user($carrierId, 'admin.bergisch', 'Tobias', 'Lindner', Role::TRAEGER, null, false);
        $this->db->insert('audit_events', ['user_id' => $this->users['superadmin'], 'facility_id' => null, 'action' => 'platform.carrier_created', 'entity_type' => 'carrier', 'entity_id' => $carrierId, 'details' => null, 'ip' => '192.0.2.0', 'created_at' => (new DateTimeImmutable($this->today))->modify('-30 days')->format('Y-m-d') . ' 10:00:00']);
    }

    // ------------------------------------------------------------------

    /** @param list<int> $extraFacilities */
    private function user(int $carrierId, string $slug, string $first, string $last, string $role, ?int $facilityId, bool $demo, array $extraFacilities = []): int
    {
        $id = $this->db->insert('users', [
            'carrier_id' => $carrierId,
            'email' => $slug . '@' . self::DOMAIN,
            'password_hash' => $demo ? $this->demoHash : $this->adminHash,
            'first_name' => $first,
            'last_name' => $last,
            'is_demo' => $demo ? 1 : 0,
            'created_at' => $this->stamp,
        ]);
        foreach (array_merge([$facilityId], $extraFacilities) as $f) {
            $this->db->insert('user_facility_roles', ['user_id' => $id, 'facility_id' => $f, 'role_id' => $this->roleIds[$role]]);
        }
        $this->users[$slug] = $id;

        return $id;
    }

    /** @return array<string, mixed> */
    private function staffRow(int $facilityId, ?int $userId, ?int $groupId, string $first, string $last, string $position, int $hours, bool $ratio, string $since): array
    {
        return ['facility_id' => $facilityId, 'user_id' => $userId, 'group_id' => $groupId, 'first_name' => $first, 'last_name' => $last, 'position' => $position, 'weekly_hours' => $hours, 'counts_for_ratio' => $ratio ? 1 : 0, 'employed_since' => $since, 'created_at' => $this->stamp];
    }

    /** @return list<int> */
    private function guardianUsersOf(int $childId): array
    {
        $users = [];
        foreach ($this->childGuardians[$childId] ?? [] as $gid) {
            if ($this->guardianUsers[$gid] !== null) {
                $users[] = (int) $this->guardianUsers[$gid];
            }
        }

        return array_values(array_unique($users));
    }

    private static function slug(string $value): string
    {
        $value = strtr(mb_strtolower($value), ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss', 'ş' => 's', 'ı' => 'i', 'ć' => 'c']);

        return (string) preg_replace('/[^a-z]/', '', $value);
    }
}
