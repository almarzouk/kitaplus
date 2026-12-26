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

    public function testRatioWeekListsTheGapsOfEveryDayAndRespectsTheFacility(): void
    {
        $this->login('leitung');
        $week = $this->json($this->get('/ratio-week?week=2026-12-09'))['data'];
        self::assertSame(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'], $week['days']);
        self::assertNotEmpty($week['gaps']);
        self::assertSame([1], array_values(array_unique(array_column($week['gaps'], 'facility_id'))), 'a manager sees the own facility only');
        // The same hours as the check for a single day.
        $check = $this->json($this->get('/ratio-check?facility_id=1&date=2026-12-07'))['data'];
        $expected = array_sum(array_map(static fn(array $g): int => count($g['short_hours']), $check['groups']));
        self::assertCount($expected, array_filter($week['gaps'], static fn(array $g): bool => $g['day'] === '2026-12-07'));
        $this->assertStatus(403, $this->get('/ratio-week?facility_id=2'));

        $this->login('traeger');
        $all = $this->json($this->get('/ratio-week?week=2026-12-09'))['data'];
        self::assertEqualsCanonicalizing([1, 2, 3], array_values(array_unique(array_column($all['gaps'], 'facility_id'))));

        $this->login('erzieher');
        $this->assertStatus(403, $this->get('/ratio-week'));
    }

    public function testDailyAttendanceCountsPerGroupWithinTheOwnScope(): void
    {
        $this->login('leitung');
        $rows = $this->json($this->get('/attendance/daily?from=2026-11-30&to=2026-12-04'))['data'];
        self::assertCount(15, $rows, 'five days, three groups');
        self::assertSame([1], array_values(array_unique(array_column($rows, 'facility_id'))));
        foreach ($rows as $r) {
            self::assertSame($r['total'], $r['present'] + $r['sick'] + $r['excused'] + $r['unexcused']);
        }
        self::assertSame(
            (int) $this->db->value("SELECT COUNT(*) FROM attendance_records a JOIN children c ON c.id = a.child_id WHERE c.facility_id = 1 AND a.day = '2026-12-02' AND a.status = 'present'"),
            array_sum(array_column(array_filter($rows, static fn(array $r): bool => $r['day'] === '2026-12-02'), 'present')),
        );
        $this->assertStatus(403, $this->get('/attendance/daily?facility_id=2'));
        $this->assertProblem(422, 'validation', $this->get('/attendance/daily?from=2026-12-04&to=2026-12-01'));

        $this->login('erzieher');
        $own = $this->json($this->get('/attendance/daily?from=2026-11-30&to=2026-12-04'))['data'];
        self::assertEqualsCanonicalizing($this->groupsOf('erzieher'), array_values(array_unique(array_column($own, 'group_id'))));

        foreach (['verwaltung', 'eltern'] as $account) {
            $this->login($account);
            $this->assertStatus(403, $this->get('/attendance/daily'));
        }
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
