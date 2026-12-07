<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

/**
 * Record-level access: families, groups, facilities and roles.
 */
final class AccessControlTest extends IntegrationTestCase
{
    public function testParentSeesOnlyOwnChildren(): void
    {
        $this->login('demo-eltern');
        $own = $this->childrenOf('demo-eltern');
        self::assertCount(2, $own);

        $overview = $this->json($this->get('/parent/overview'))['data'];
        self::assertEqualsCanonicalizing($own, array_column($overview['children'], 'id'));
        $this->assertStatus(200, $this->get('/parent/children/' . $own[0]));

        $foreign = (int) $this->db->value('SELECT MAX(id) FROM children');
        self::assertNotContains($foreign, $own);
        $this->assertProblem(403, 'forbidden', $this->get('/parent/children/' . $foreign));
        $this->assertProblem(403, 'forbidden', $this->get('/children/' . $foreign));
        $this->assertProblem(403, 'forbidden', $this->get('/children/' . $foreign . '/health'));
        // A non-existent id answers exactly like a foreign one (no id probing).
        $this->assertProblem(403, 'forbidden', $this->get('/children/999999'));
        $this->assertProblem(403, 'forbidden', $this->get('/children'));
        $this->assertProblem(403, 'forbidden', $this->get('/fee-runs'));
    }

    public function testParentCannotOrderMealsOrReportAbsenceForForeignChild(): void
    {
        $this->login('eltern');
        $foreign = (int) $this->db->value('SELECT MAX(id) FROM children');
        $this->assertProblem(403, 'forbidden', $this->request('PUT', '/meal-orders', ['child_id' => $foreign, 'day' => '2026-12-10', 'status' => 'cancelled']));
        $this->assertProblem(403, 'forbidden', $this->post('/absence-notices', ['child_id' => $foreign, 'date_from' => '2026-12-10', 'date_to' => '2026-12-10', 'reason' => 'krank']));
    }

    public function testEducatorIsLimitedToOwnGroupAndHasNoFees(): void
    {
        $this->login('erzieher');
        $groups = $this->groupsOf('erzieher');
        self::assertNotEmpty($groups);

        $list = $this->json($this->get('/children?per_page=100'))['data'];
        self::assertNotEmpty($list);
        foreach ($list as $child) {
            self::assertContains($child['group']['id'], $groups);
        }
        $otherGroupChild = $this->childInFacility(1, $groups[0]);
        $this->assertProblem(403, 'forbidden', $this->get('/children/' . $otherGroupChild));
        $this->assertProblem(403, 'forbidden', $this->get('/fee-runs'));
        $this->assertProblem(403, 'forbidden', $this->get('/mandates'));
        $this->assertProblem(403, 'forbidden', $this->get('/audit-events'));
    }

    public function testEducatorSeesAllergiesButNotMedicalDetails(): void
    {
        $groups = $this->groupsOf('erzieher');
        $childId = (int) $this->db->value(
            'SELECT h.child_id FROM health_notes h JOIN group_assignments ga ON ga.child_id = h.child_id WHERE ga.group_id = ? AND h.allergies IS NOT NULL LIMIT 1',
            [$groups[0]],
        );
        self::assertGreaterThan(0, $childId);
        $this->db->update('health_notes', ['medical_details' => 'Vertrauliche Diagnose'], ['child_id' => $childId]);

        $this->login('erzieher');
        $educatorView = (string) $this->get('/children/' . $childId . '/health')->getBody();
        self::assertStringNotContainsString('Vertrauliche Diagnose', $educatorView);

        $this->login('leitung');
        $leitungView = (string) $this->get('/children/' . $childId . '/health')->getBody();
        self::assertStringContainsString('Vertrauliche Diagnose', $leitungView);
    }

    public function testLeitungIsLimitedToOwnFacility(): void
    {
        $this->login('leitung');
        $this->assertStatus(200, $this->get('/children/' . $this->childInFacility(1)));
        $this->assertProblem(403, 'forbidden', $this->get('/children/' . $this->childInFacility(2)));
        $this->assertProblem(403, 'forbidden', $this->get('/attendance/today?group_id=' . $this->db->value('SELECT id FROM kita_groups WHERE facility_id = 3 LIMIT 1')));
        foreach ($this->json($this->get('/children?per_page=100'))['data'] as $child) {
            self::assertSame(1, $child['facility_id']);
        }
    }

    public function testCarrierSeesAllFacilitiesButCannotRunFees(): void
    {
        $this->login('traeger');
        $dashboard = $this->json($this->get('/reports/dashboard'))['data'];
        self::assertCount(3, $dashboard['facilities']);
        $this->assertStatus(200, $this->get('/children/' . $this->childInFacility(3)));
        $this->assertProblem(403, 'forbidden', $this->post('/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-15'], ['Idempotency-Key' => 'traeger-run-1']));
    }

    public function testAdministrationHasFeesButNoDevelopmentDocumentation(): void
    {
        $this->login('verwaltung');
        $this->assertStatus(200, $this->get('/fee-runs'));
        $this->assertProblem(403, 'forbidden', $this->get('/children/' . $this->childInFacility(1) . '/observations'));
    }

    public function testRolesMatrixForSensitiveEndpoints(): void
    {
        $matrix = [
            // endpoint => [leitung, erzieher, verwaltung, traeger, eltern]
            '/fee-runs' => [403, 403, 200, 200, 403],
            '/mandates' => [403, 403, 200, 200, 403],
            '/audit-events' => [200, 403, 403, 200, 403],
            '/staff' => [200, 403, 403, 200, 403],
            '/pre-registrations?facility_id=1' => [200, 403, 403, 200, 403],
            '/users' => [403, 403, 403, 200, 403],
            '/parent/overview' => [403, 403, 403, 403, 200],
        ];
        $accounts = ['leitung', 'erzieher', 'verwaltung', 'traeger', 'eltern'];
        $actual = [];
        foreach ($accounts as $i => $account) {
            $this->login($account);
            foreach (array_keys($matrix) as $path) {
                $actual[$path][$i] = $this->get($path)->getStatusCode();
            }
        }
        self::assertSame($matrix, $actual);
    }
}
