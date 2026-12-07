<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

use KitaPlus\Domain\FeeCalculator;

/**
 * Full monthly fee run: calculate → confirm (frozen) → SEPA pain.008 export.
 */
final class FeeRunTest extends IntegrationTestCase
{
    public function testFullFeeRunWithIdempotencyAndImmutability(): void
    {
        $this->login('verwaltung');
        $draftId = (int) $this->db->value("SELECT id FROM fee_runs WHERE period = '2026-12'");

        // Money operations require an Idempotency-Key.
        $this->assertProblem(400, 'idempotency-key-required', $this->post('/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-15']));

        $created = $this->post('/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-15'], ['Idempotency-Key' => 'run-2026-12-a']);
        $this->assertStatus(201, $created);
        $run = $this->json($created)['data'];
        self::assertSame($draftId, $run['id'], 'the existing draft is recalculated, not duplicated');
        self::assertSame('draft', $run['status']);
        self::assertGreaterThan(100, count($run['items']));
        self::assertNotEmpty($run['warnings'], 'the child without income bracket is reported');
        self::assertSame(array_sum(array_column($run['items'], 'amount_cents')), $run['total_cents']);

        // Replay returns the stored response without recalculating.
        $replay = $this->post('/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-15'], ['Idempotency-Key' => 'run-2026-12-a']);
        self::assertSame('true', $replay->getHeaderLine('Idempotent-Replayed'));
        self::assertSame((string) $created->getBody(), (string) $replay->getBody());
        self::assertSame(1, (int) $this->db->value("SELECT COUNT(*) FROM fee_runs WHERE period = '2026-12'"));

        $notificationsBefore = (int) $this->db->value("SELECT COUNT(*) FROM notifications WHERE type = 'pre_notification'");
        $confirmed = $this->post('/fee-runs/' . $draftId . '/confirm', [], ['Idempotency-Key' => 'confirm-2026-12']);
        $this->assertStatus(200, $confirmed);
        self::assertSame('confirmed', $this->json($confirmed)['data']['status']);
        self::assertGreaterThan($notificationsBefore + 50, (int) $this->db->value("SELECT COUNT(*) FROM notifications WHERE type = 'pre_notification'"));

        // A confirmed run is immutable.
        $this->assertProblem(409, 'conflict', $this->post('/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-16'], ['Idempotency-Key' => 'run-2026-12-b']));
        $this->assertProblem(409, 'conflict', $this->post('/fee-runs/' . $draftId . '/confirm', [], ['Idempotency-Key' => 'confirm-2026-12-again']));

        $file = $this->post('/fee-runs/' . $draftId . '/sepa-file');
        $this->assertStatus(200, $file);
        self::assertStringContainsString('attachment', $file->getHeaderLine('Content-Disposition'));
        $doc = new \DOMDocument();
        self::assertTrue($doc->loadXML((string) $file->getBody()));
        $xpath = new \DOMXPath($doc);
        $xpath->registerNamespace('p', 'urn:iso:std:iso:20022:tech:xsd:pain.008.001.08');

        $expectedMandates = (int) $this->db->value('SELECT COUNT(DISTINCT mandate_id) FROM fee_items WHERE fee_run_id = ? AND mandate_id IS NOT NULL AND amount_cents > 0', [$draftId]);
        $expectedSum = (int) $this->db->value('SELECT SUM(amount_cents) FROM fee_items WHERE fee_run_id = ? AND mandate_id IS NOT NULL', [$draftId]);
        self::assertSame((string) $expectedMandates, $xpath->evaluate('string(//p:GrpHdr/p:NbOfTxs)'));
        self::assertSame(number_format($expectedSum / 100, 2, '.', ''), $xpath->evaluate('string(//p:GrpHdr/p:CtrlSum)'));
        self::assertSame('2026-12-15', $xpath->evaluate('string(//p:PmtInf/p:ReqdColltnDt)'));
        self::assertSame('exported', $this->db->value('SELECT status FROM fee_runs WHERE id = ?', [$draftId]));
    }

    public function testCalculationMatchesTheFeeTableIncludingSiblingDiscount(): void
    {
        // Pick a payer with two children under contract.
        $payer = $this->db->one(
            "SELECT payer_guardian_id, COUNT(DISTINCT child_id) AS n FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id
             WHERE fr.period = '2026-11' AND fi.kind = 'care' GROUP BY payer_guardian_id HAVING COUNT(DISTINCT child_id) = 2 LIMIT 1",
        );
        self::assertNotNull($payer);
        $items = $this->db->all(
            "SELECT fi.amount_cents, fi.description, c.birth_date, c.fee_bracket, cc.start_date FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id
             JOIN children c ON c.id = fi.child_id JOIN care_contracts cc ON cc.id = fi.contract_id
             WHERE fr.period = '2026-11' AND fi.kind = 'care' AND fi.payer_guardian_id = ? ORDER BY c.birth_date",
            [$payer['payer_guardian_id']],
        );
        self::assertCount(2, $items);
        self::assertStringNotContainsString('Geschwisterermäßigung', (string) $items[0]['description']);
        self::assertStringContainsString('Geschwisterermäßigung 50 %', (string) $items[1]['description']);

        foreach ($items as $rank => $item) {
            preg_match('/(\d+) Std\./', (string) $item['description'], $m);
            $band = FeeCalculator::ageBand((string) $item['birth_date'], '2026-11-01');
            $base = (int) $this->db->value(
                "SELECT b.amount_cents FROM fee_brackets b JOIN fee_tables t ON t.id = b.fee_table_id WHERE t.valid_from <= '2026-11-01' AND (t.valid_to IS NULL OR t.valid_to >= '2026-11-01') AND b.bracket = ? AND b.weekly_hours = ? AND b.age_band = ?",
                [$item['fee_bracket'], (int) $m[1], $band],
            );
            $expected = $rank === 0 ? $base : intdiv($base + 1, 2);
            if ((string) $item['start_date'] <= '2026-11-01') {
                self::assertSame($expected, (int) $item['amount_cents']);
            }
        }
    }

    public function testHourChangeIsBlockedForConfirmedMonths(): void
    {
        $this->login('leitung');
        $contract = $this->db->one("SELECT cc.id FROM care_contracts cc JOIN children c ON c.id = cc.child_id WHERE c.facility_id = 1 AND cc.status = 'active' AND cc.start_date < '2026-06-01' LIMIT 1");
        self::assertNotNull($contract);
        // November is exported → no retroactive change.
        $this->assertProblem(422, 'business-rule', $this->post('/contracts/' . $contract['id'] . '/change-hours', ['weekly_hours' => 45, 'valid_from' => '2026-11-01']));
        // Not the first of a month.
        $this->assertProblem(422, 'validation', $this->post('/contracts/' . $contract['id'] . '/change-hours', ['weekly_hours' => 45, 'valid_from' => '2027-01-15']));
        $this->assertStatus(200, $this->post('/contracts/' . $contract['id'] . '/change-hours', ['weekly_hours' => 45, 'valid_from' => '2027-01-01']));
    }

    public function testParentsSeeOnlyTheirOwnInvoices(): void
    {
        $this->login('demo-eltern');
        $own = $this->childrenOf('demo-eltern');
        $periods = $this->json($this->get('/parent/invoices'))['data'];
        self::assertNotEmpty($periods);
        $names = array_map('strval', array_column($this->db->all('SELECT first_name FROM children WHERE id IN (' . implode(',', $own) . ')'), 'first_name'));
        foreach ($periods as $period) {
            self::assertNotSame('2026-12', $period['period'], 'drafts are not visible to parents');
            foreach ($period['items'] as $item) {
                self::assertContains($item['child'], $names);
            }
        }
    }

    public function testPaymentReturnFlow(): void
    {
        $this->login('verwaltung');
        $item = $this->db->one("SELECT fi.id FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id WHERE fr.period = '2026-11' AND fi.status = 'collected' LIMIT 1");
        self::assertNotNull($item);
        $created = $this->post('/payment-returns', ['fee_item_id' => $item['id'], 'reason_code' => 'AM04', 'return_fee_cents' => 350, 'returned_on' => '2026-12-03'], ['Idempotency-Key' => 'return-' . $item['id']]);
        $this->assertStatus(201, $created);
        self::assertSame('returned', $this->db->value('SELECT status FROM fee_items WHERE id = ?', [$item['id']]));
        $returnId = $this->json($created)['data']['id'];
        $this->assertStatus(204, $this->post('/payment-returns/' . $returnId . '/remind'));
        $this->assertStatus(204, $this->post('/payment-returns/' . $returnId . '/resolve', ['note' => 'Überweisung eingegangen']));
        self::assertSame('paid', $this->db->value('SELECT status FROM fee_items WHERE id = ?', [$item['id']]));
    }
}
