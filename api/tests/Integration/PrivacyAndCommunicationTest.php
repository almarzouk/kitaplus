<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

use KitaPlus\Modules\Privacy\PrivacyService;

final class PrivacyAndCommunicationTest extends IntegrationTestCase
{
    public function testExportContainsTheChildsDataOnly(): void
    {
        $this->login('leitung');
        $childId = $this->childInFacility(1);
        $response = $this->get('/children/' . $childId . '/export');
        $this->assertStatus(200, $response);
        $export = $this->json($response);
        $json = json_encode($export, JSON_THROW_ON_ERROR);
        $name = (string) $this->db->value('SELECT first_name FROM children WHERE id = ?', [$childId]);
        self::assertStringContainsString($name, $json);
        self::assertStringNotContainsString('password_hash', $json);
        self::assertSame(1, (int) $this->db->value("SELECT COUNT(*) FROM data_requests WHERE kind = 'export' AND subject_id = ?", [$childId]));
    }

    public function testEraseOnlyAfterArchivingAndRemovesPersonalData(): void
    {
        $this->login('leitung');
        $childId = $this->childInFacility(1);
        $this->assertProblem(422, 'business-rule', $this->post('/children/' . $childId . '/erase'));

        $this->assertStatus(200, $this->post('/children/' . $childId . '/archive'));
        $this->assertStatus(204, $this->post('/children/' . $childId . '/erase'));

        $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$childId]);
        self::assertSame('Gelöscht', $child['first_name']);
        self::assertStringEndsWith('-01-01', (string) $child['birth_date']);
        foreach (['health_notes', 'pickup_persons', 'observations', 'attendance_records', 'messages'] as $table) {
            self::assertSame(0, (int) $this->db->value('SELECT COUNT(*) FROM ' . $table . ' WHERE child_id = ?', [$childId]), $table);
        }
        self::assertGreaterThan(0, (int) $this->db->value('SELECT COUNT(*) FROM fee_items WHERE child_id = ?', [$childId]), 'accounting records are kept');
    }

    public function testRetentionJobErasesExpiredArchives(): void
    {
        $childId = $this->childInFacility(2);
        $this->db->update('children', ['status' => 'archived', 'archived_at' => '2023-07-31', 'erase_after' => '2026-07-31'], ['id' => $childId]);
        self::assertSame(1, $this->container->get(PrivacyService::class)->runRetention());
        self::assertSame('Gelöscht', $this->db->value('SELECT first_name FROM children WHERE id = ?', [$childId]));
    }

    public function testParentMessageReachesGroupStaffWithReadReceipt(): void
    {
        $this->login('eltern');
        $childId = $this->childrenOf('eltern')[0];
        $sent = $this->post('/messages', ['child_id' => $childId, 'subject' => 'Abholung heute', 'body' => 'Heute holt der Opa ab.']);
        $this->assertStatus(201, $sent);
        $messageId = $this->json($sent)['data']['id'];

        $this->login('erzieher');
        $inbox = $this->json($this->get('/messages?box=inbox'))['data'];
        self::assertContains($messageId, array_column($inbox, 'id'));
        $this->assertStatus(204, $this->post('/messages/' . $messageId . '/read'));
        $this->assertStatus(201, $this->post('/messages/' . $messageId . '/reply', ['body' => 'Danke, ist notiert.']));

        $this->login('eltern');
        $thread = $this->json($this->get('/messages/' . $messageId))['data'];
        self::assertCount(2, $thread['messages']);
        self::assertNotEmpty($thread['messages'][0]['read_by']);

        // Another family cannot read the thread.
        $this->login('demo-eltern');
        $this->assertProblem(403, 'forbidden', $this->get('/messages/' . $messageId));
    }

    public function testParentAnswersConsentOnlyForOwnChildAndBeforeDueDate(): void
    {
        $this->login('eltern');
        $childId = $this->childrenOf('eltern')[0];
        $facility = (int) $this->db->value('SELECT facility_id FROM children WHERE id = ?', [$childId]);
        $form = (int) $this->db->value("SELECT id FROM consent_forms WHERE facility_id = ? AND kind = 'foto'", [$facility]);
        $this->db->delete('consent_responses', ['consent_form_id' => $form, 'child_id' => $childId]);

        $this->assertStatus(200, $this->post('/consent-forms/' . $form . '/responses', ['child_id' => $childId, 'answer' => 'yes']));
        self::assertSame(1, (int) $this->db->value('SELECT photo_consent FROM children WHERE id = ?', [$childId]));

        $foreign = (int) $this->db->value('SELECT id FROM children WHERE facility_id = ? AND id NOT IN (' . implode(',', $this->childrenOf('eltern')) . ') LIMIT 1', [$facility]);
        $this->assertProblem(403, 'forbidden', $this->post('/consent-forms/' . $form . '/responses', ['child_id' => $foreign, 'answer' => 'no']));

        $this->db->update('consent_forms', ['due_date' => '2026-12-06'], ['id' => $form]);
        $this->assertProblem(422, 'business-rule', $this->post('/consent-forms/' . $form . '/responses', ['child_id' => $childId, 'answer' => 'no']));
    }

    public function testCalendarFeedIsValidIcal(): void
    {
        $this->login('eltern');
        $response = $this->get('/events.ics');
        $this->assertStatus(200, $response);
        self::assertStringStartsWith('text/calendar', $response->getHeaderLine('Content-Type'));
        $ics = (string) $response->getBody();
        self::assertStringStartsWith("BEGIN:VCALENDAR\r\n", $ics);
        self::assertStringContainsString('SUMMARY:Nikolausfeier', $ics);
        self::assertStringEndsWith("END:VCALENDAR\r\n", $ics);
    }

    public function testAuditLogNeverStoresTheFullIpAddress(): void
    {
        $this->login('leitung');
        $rows = $this->db->all("SELECT ip, details FROM audit_events WHERE action = 'auth.login' ORDER BY id DESC LIMIT 1");
        self::assertCount(1, $rows);
        self::assertStringNotContainsString('"ip"', (string) ($rows[0]['details'] ?? ''));
        self::assertMatchesRegularExpression('/\.0$|::$/', (string) $rows[0]['ip']);
    }

    public function testEducatorCannotSeeMealBillingAmounts(): void
    {
        $this->login('erzieher');
        $this->assertProblem(403, 'forbidden', $this->get('/meal-billing?facility_id=1'));
        $this->login('verwaltung');
        $this->assertStatus(200, $this->get('/meal-billing?facility_id=1'));
    }
}
