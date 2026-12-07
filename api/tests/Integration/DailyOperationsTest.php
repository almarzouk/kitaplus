<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

/**
 * Tablet check-in/out with pickup authorisation, absences and meal orders.
 */
final class DailyOperationsTest extends IntegrationTestCase
{
    private function checkedInChildOfEducator(): int
    {
        $groups = $this->groupsOf('erzieher');

        return (int) $this->db->value(
            "SELECT child_id FROM attendance_records WHERE day = '2026-12-07' AND group_id = ? AND check_in_at IS NOT NULL AND check_out_at IS NULL ORDER BY child_id LIMIT 1",
            [$groups[0]],
        );
    }

    public function testTabletDayViewListsGroupWithPickupPersons(): void
    {
        $this->login('erzieher');
        $group = $this->groupsOf('erzieher')[0];
        $today = $this->json($this->get('/attendance/today?group_id=' . $group))['data'];
        self::assertNotEmpty($today['children']);
        $present = array_filter($today['children'], static fn(array $c): bool => $c['state'] === 'present');
        self::assertNotEmpty($present);
        foreach ($today['children'] as $child) {
            self::assertNotEmpty($child['authorized_pickups'], 'every child lists who may pick it up');
        }
    }

    public function testCheckOutOnlyToAuthorisedPersons(): void
    {
        $childId = $this->checkedInChildOfEducator();
        self::assertGreaterThan(0, $childId);
        $foreignGuardian = (int) $this->db->value('SELECT guardian_id FROM child_guardians WHERE child_id <> ? ORDER BY guardian_id DESC LIMIT 1', [$childId]);
        $this->login('erzieher');

        $this->assertProblem(422, 'pickup-not-authorized', $this->post('/attendance/check-out', ['child_id' => $childId, 'guardian_id' => $foreignGuardian]));

        // An expired pickup authorisation is refused as well.
        $expired = $this->db->insert('pickup_persons', ['child_id' => $childId, 'name' => 'Abgelaufene Person', 'relation' => 'Nachbarin', 'phone' => '0170 0000000', 'valid_until' => '2026-12-01', 'created_at' => '2026-01-01 00:00:00']);
        $this->assertProblem(422, 'pickup-not-authorized', $this->post('/attendance/check-out', ['child_id' => $childId, 'pickup_person_id' => $expired]));

        // A guardian without custody may not pick up.
        $guardian = (int) $this->db->value('SELECT guardian_id FROM child_guardians WHERE child_id = ? ORDER BY guardian_id LIMIT 1', [$childId]);
        $this->db->update('child_guardians', ['has_custody' => 0], ['child_id' => $childId, 'guardian_id' => $guardian]);
        $this->assertProblem(422, 'pickup-not-authorized', $this->post('/attendance/check-out', ['child_id' => $childId, 'guardian_id' => $guardian]));
        $this->db->update('child_guardians', ['has_custody' => 1], ['child_id' => $childId, 'guardian_id' => $guardian]);

        $ok = $this->post('/attendance/check-out', ['child_id' => $childId, 'guardian_id' => $guardian]);
        $this->assertStatus(200, $ok);
        self::assertNotNull($this->db->value("SELECT check_out_at FROM attendance_records WHERE child_id = ? AND day = '2026-12-07'", [$childId]));
        self::assertSame(1, (int) $this->db->value("SELECT COUNT(*) FROM pickup_logs pl JOIN attendance_records a ON a.id = pl.attendance_id WHERE a.child_id = ? AND a.day = '2026-12-07'", [$childId]));
        $this->assertProblem(409, 'conflict', $this->post('/attendance/check-out', ['child_id' => $childId, 'guardian_id' => $guardian]));
    }

    public function testEducatorCannotCheckInChildOfAnotherGroup(): void
    {
        $this->login('erzieher');
        $other = $this->childInFacility(1, $this->groupsOf('erzieher')[0]);
        $this->assertProblem(403, 'forbidden', $this->post('/attendance/check-in', ['child_id' => $other]));
    }

    public function testParentAbsenceCancelsMealsAndNotifiesGroup(): void
    {
        $this->login('eltern');
        $childId = $this->childrenOf('eltern')[0];
        $response = $this->post('/absence-notices', ['child_id' => $childId, 'date_from' => '2026-12-08', 'date_to' => '2026-12-09', 'reason' => 'krank', 'note' => 'Fieber']);
        $this->assertStatus(201, $response);
        self::assertSame('cancelled', $this->db->value("SELECT status FROM meal_orders WHERE child_id = ? AND day = '2026-12-08'", [$childId]));
        self::assertGreaterThan(0, (int) $this->db->value("SELECT COUNT(*) FROM notifications WHERE type = 'absence' AND created_at >= '2026-12-07 09:00:00'"));
    }

    public function testMealOrdersRespectTheCutoff(): void
    {
        $this->login('eltern');
        $childId = $this->childrenOf('eltern')[0];
        // Today 10:30 is after the 09:00 cut-off.
        $this->assertProblem(422, 'meal-cutoff-passed', $this->request('PUT', '/meal-orders', ['child_id' => $childId, 'day' => '2026-12-07', 'status' => 'cancelled']));
        $this->assertStatus(200, $this->request('PUT', '/meal-orders', ['child_id' => $childId, 'day' => '2026-12-08', 'status' => 'cancelled']));
        $this->assertProblem(422, 'validation', $this->request('PUT', '/meal-orders', ['child_id' => $childId, 'day' => '2026-12-12', 'status' => 'ordered']));

        $this->clock->freeze('2026-12-08 08:59:00');
        $this->login('eltern');
        $this->assertStatus(200, $this->request('PUT', '/meal-orders', ['child_id' => $childId, 'day' => '2026-12-08', 'status' => 'ordered']));
    }

    public function testRatioCheckFlagsShortage(): void
    {
        $this->login('leitung');
        $check = $this->json($this->get('/ratio-check?facility_id=1&day=2026-12-07'))['data'];
        self::assertNotEmpty($check['groups']);
        $slots = array_merge(...array_map(static fn(array $g): array => $g['slots'], $check['groups']));
        self::assertNotEmpty(array_filter($slots, static fn(array $s): bool => $s['ok'] === false), 'two absent educators cause at least one shortage');
    }

    public function testCsvExportIsFormulaSafe(): void
    {
        $childId = $this->childInFacility(1);
        $this->db->update('children', ['first_name' => '=HYPERLINK("http://evil")'], ['id' => $childId]);
        $this->login('leitung');
        $csv = (string) $this->get('/attendance/export?facility_id=1&from=2026-12-01&to=2026-12-07')->getBody();
        self::assertStringContainsString("'=HYPERLINK", $csv);
        self::assertStringNotContainsString(';=HYPERLINK', $csv);
    }
}
