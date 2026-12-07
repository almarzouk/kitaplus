<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Fees;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Domain\FeeCalculator;
use KitaPlus\Domain\Money;
use KitaPlus\Domain\SepaDirectDebit;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

/**
 * Monthly fee run: draft → confirmed (immutable, pre-notification) →
 * exported (pain.008 file). A confirmed run is never recalculated.
 */
final class FeeRunService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(CurrentUser $user): array
    {
        $this->policy->require($user, 'fees.read');

        return array_map([self::class, 'castRun'], $this->db->all('SELECT * FROM fee_runs WHERE carrier_id = ? ORDER BY period DESC', [$user->carrierId]));
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $id, ?int $facilityId = null): array
    {
        $run = $this->load($user, $id);
        $params = [$id];
        $facilityFilter = '';
        if ($facilityId !== null) {
            $facilityFilter = ' AND c.facility_id = ?';
            $params[] = $facilityId;
        }
        $items = $this->db->all(
            "SELECT fi.*, c.first_name, c.last_name, c.facility_id, f.short_name AS facility, g.first_name AS payer_first_name, g.last_name AS payer_last_name, m.mandate_ref
             FROM fee_items fi JOIN children c ON c.id = fi.child_id JOIN facilities f ON f.id = c.facility_id
             LEFT JOIN guardians g ON g.id = fi.payer_guardian_id LEFT JOIN sepa_mandates m ON m.id = fi.mandate_id
             WHERE fi.fee_run_id = ?{$facilityFilter} ORDER BY c.last_name, c.first_name, fi.kind",
            $params,
        );
        $result = self::castRun($run);
        $result['items'] = array_map(static fn(array $i): array => [
            'id' => (int) $i['id'],
            'child_id' => (int) $i['child_id'],
            'child' => $i['first_name'] . ' ' . $i['last_name'],
            'facility' => $i['facility'],
            'payer' => $i['payer_first_name'] === null ? null : $i['payer_first_name'] . ' ' . $i['payer_last_name'],
            'kind' => $i['kind'],
            'description' => $i['description'],
            'amount_cents' => (int) $i['amount_cents'],
            'status' => $i['status'],
            'mandate_ref' => $i['mandate_ref'],
        ], $items);
        $result['by_kind'] = [];
        foreach ($result['items'] as $item) {
            $result['by_kind'][$item['kind']] = ($result['by_kind'][$item['kind']] ?? 0) + $item['amount_cents'];
        }
        $result['without_mandate'] = count(array_filter($result['items'], static fn(array $i): bool => $i['mandate_ref'] === null));
        $result['sepa_files'] = $this->db->all('SELECT id, message_id, transaction_count, control_sum_cents, created_at FROM sepa_files WHERE fee_run_id = ? ORDER BY id DESC', [$id]);

        return $result;
    }

    /**
     * Creates or recalculates the draft run for a month.
     *
     * @return array<string, mixed>
     */
    public function createDraft(CurrentUser $user, string $period, string $collectionDate): array
    {
        $this->policy->require($user, 'fees.write');
        $existing = $this->db->one('SELECT * FROM fee_runs WHERE carrier_id = ? AND period = ?', [$user->carrierId, $period]);
        if ($existing !== null && $existing['status'] !== 'draft') {
            throw ApiException::conflict('Der Beitragslauf für diesen Monat ist bereits bestätigt und kann nicht neu berechnet werden.');
        }
        if ($collectionDate < $this->clock->today()) {
            throw ApiException::validation(['collection_date' => ['Das Einzugsdatum liegt in der Vergangenheit.']]);
        }
        $calculation = $this->calculate($user->carrierId, $period);

        $runId = $this->db->transaction(function () use ($user, $period, $collectionDate, $existing, $calculation): int {
            if ($existing !== null) {
                $runId = (int) $existing['id'];
                $this->db->delete('fee_items', ['fee_run_id' => $runId]);
                $this->db->update('fee_runs', ['collection_date' => $collectionDate, 'updated_at' => $this->clock->stamp()], ['id' => $runId]);
            } else {
                $runId = $this->db->insert('fee_runs', [
                    'carrier_id' => $user->carrierId,
                    'period' => $period,
                    'collection_date' => $collectionDate,
                    'created_by' => $user->id,
                    'created_at' => $this->clock->stamp(),
                ]);
            }
            $rows = array_map(static fn(array $i): array => $i + ['fee_run_id' => $runId, 'status' => 'open', 'end_to_end_id' => null], $calculation['items']);
            $this->db->insertMany('fee_items', $rows);
            $total = array_sum(array_column($calculation['items'], 'amount_cents'));
            $this->db->update('fee_runs', ['total_cents' => $total, 'item_count' => count($rows)], ['id' => $runId]);
            $this->audit->log('fee_run.calculated', 'fee_run', $runId, null, ['period' => $period, 'items' => count($rows), 'total_cents' => $total]);

            return $runId;
        });

        return $this->show($user, $runId) + ['warnings' => $calculation['warnings']];
    }

    /**
     * Confirms the run: amounts freeze and payers receive the SEPA
     * pre-notification (amount and collection date).
     *
     * @return array<string, mixed>
     */
    public function confirm(CurrentUser $user, int $id): array
    {
        $this->policy->require($user, 'fees.write');
        $run = $this->load($user, $id);
        if ($run['status'] !== 'draft') {
            throw ApiException::conflict('Dieser Beitragslauf ist bereits bestätigt.');
        }
        if ((int) $run['item_count'] === 0) {
            throw ApiException::businessRule('Ein leerer Beitragslauf kann nicht bestätigt werden.');
        }
        $this->db->transaction(function () use ($user, $id, $run): void {
            $this->db->update('fee_runs', [
                'status' => 'confirmed',
                'confirmed_by' => $user->id,
                'confirmed_at' => $this->clock->stamp(),
                'pre_notified_at' => $this->clock->stamp(),
                'updated_at' => $this->clock->stamp(),
            ], ['id' => $id]);
            $payers = $this->db->all(
                'SELECT g.user_id, SUM(fi.amount_cents) AS total FROM fee_items fi JOIN guardians g ON g.id = fi.payer_guardian_id WHERE fi.fee_run_id = ? AND g.user_id IS NOT NULL GROUP BY g.user_id',
                [$id],
            );
            foreach ($payers as $p) {
                $this->notifier->toUser(
                    (int) $p['user_id'],
                    'pre_notification',
                    sprintf('Vorabankündigung Lastschrift %s', $run['period']),
                    sprintf('Am %s ziehen wir %s ein.', (new \DateTimeImmutable((string) $run['collection_date']))->format('d.m.Y'), Money::cents((int) $p['total'])->format()),
                    '/eltern/rechnungen',
                );
            }
            $this->audit->log('fee_run.confirmed', 'fee_run', $id, null, ['period' => $run['period']]);
        });

        return $this->show($user, $id);
    }

    /** Builds (or rebuilds) the pain.008 file for all items with a mandate. */
    public function sepaFile(CurrentUser $user, int $id): string
    {
        $this->policy->require($user, 'fees.write');
        $run = $this->load($user, $id);
        if ($run['status'] === 'draft') {
            throw ApiException::businessRule('Bitte den Beitragslauf zuerst bestätigen.');
        }
        $carrier = $this->db->one('SELECT * FROM carriers WHERE id = ?', [$user->carrierId]) ?? throw ApiException::notFound();
        $items = $this->db->all(
            "SELECT fi.*, m.mandate_ref, m.signed_on, m.sequence, m.account_holder, m.iban, m.bic, c.first_name, c.last_name
             FROM fee_items fi JOIN sepa_mandates m ON m.id = fi.mandate_id JOIN children c ON c.id = fi.child_id
             WHERE fi.fee_run_id = ? AND m.status = 'active' AND fi.amount_cents > 0 AND fi.status IN ('open', 'collected')
             ORDER BY fi.mandate_id, fi.id",
            [$id],
        );
        if ($items === []) {
            throw ApiException::businessRule('Keine Positionen mit gültigem SEPA-Mandat vorhanden.');
        }
        $messageId = sprintf('KP-%s-%d-%s', str_replace('-', '', (string) $run['period']), $id, substr(bin2hex(random_bytes(3)), 0, 6));
        $sepa = new SepaDirectDebit(
            $messageId,
            (string) $carrier['name'],
            (string) $carrier['iban'],
            (string) $carrier['bic'],
            (string) $carrier['creditor_id'],
            (string) $run['collection_date'],
            $this->clock->now()->format('Y-m-d\TH:i:s'),
        );
        // One debit per mandate (all items of a family summed).
        $byMandate = [];
        foreach ($items as $item) {
            $byMandate[(int) $item['mandate_id']][] = $item;
        }
        $this->db->transaction(function () use ($byMandate, $sepa, $run, $id, $user, $messageId): void {
            foreach ($byMandate as $mandateId => $group) {
                $first = $group[0];
                $sum = Money::zero();
                foreach ($group as $i) {
                    $sum = $sum->add(Money::cents((int) $i['amount_cents']));
                }
                $e2e = sprintf('KP%s%06d', str_replace('-', '', (string) $run['period']), $mandateId);
                $children = implode(', ', array_unique(array_map(static fn(array $i): string => (string) $i['first_name'], $group)));
                $sepa->add($e2e, $sum, (string) $first['mandate_ref'], (string) $first['signed_on'], (string) $first['sequence'], (string) $first['account_holder'], Iban::normalize((string) $first['iban']), $first['bic'] === null ? null : (string) $first['bic'], sprintf('Elternbeitrag %s %s', $run['period'], $children));
                foreach ($group as $i) {
                    $this->db->update('fee_items', ['status' => 'collected', 'end_to_end_id' => $e2e], ['id' => $i['id']]);
                }
                if ($first['sequence'] === 'FRST') {
                    $this->db->update('sepa_mandates', ['sequence' => 'RCUR', 'updated_at' => $this->clock->stamp()], ['id' => $mandateId]);
                }
            }
            $xml = $sepa->toXml();
            $this->db->insert('sepa_files', [
                'fee_run_id' => $id,
                'message_id' => $messageId,
                'transaction_count' => $sepa->count(),
                'control_sum_cents' => $sepa->controlSum()->cents,
                'xml' => $xml,
                'created_by' => $user->id,
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->update('fee_runs', ['status' => 'exported', 'updated_at' => $this->clock->stamp()], ['id' => $id]);
            $this->audit->log('fee_run.sepa_exported', 'fee_run', $id, null, ['message_id' => $messageId, 'transactions' => $sepa->count()]);
        });

        return (string) $this->db->value('SELECT xml FROM sepa_files WHERE message_id = ?', [$messageId]);
    }

    public function storedSepaFile(CurrentUser $user, int $runId, int $fileId): string
    {
        $this->policy->require($user, 'fees.write');
        $this->load($user, $runId);
        $xml = $this->db->value('SELECT xml FROM sepa_files WHERE id = ? AND fee_run_id = ?', [$fileId, $runId]);
        if ($xml === null) {
            throw ApiException::notFound();
        }

        return (string) $xml;
    }

    /**
     * Pure calculation for a period, used for drafts and the preview.
     *
     * @return array{items: list<array<string, mixed>>, warnings: list<string>}
     */
    public function calculate(int $carrierId, string $period): array
    {
        $monthStart = $period . '-01';
        $monthEnd = (new \DateTimeImmutable($monthStart))->modify('last day of this month')->format('Y-m-d');
        $table = $this->db->one(
            'SELECT * FROM fee_tables WHERE carrier_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?) ORDER BY valid_from DESC LIMIT 1',
            [$carrierId, $monthStart, $monthStart],
        );
        if ($table === null) {
            throw ApiException::businessRule('Für diesen Monat ist keine Beitragstabelle gültig.');
        }
        $brackets = [];
        foreach ($this->db->all('SELECT * FROM fee_brackets WHERE fee_table_id = ?', [$table['id']]) as $b) {
            $brackets[FeeCalculator::key((string) $b['bracket'], (int) $b['weekly_hours'], (string) $b['age_band'])] = (int) $b['amount_cents'];
        }
        $calculator = new FeeCalculator($brackets, (int) $table['sibling_discount_percent'], (int) $table['sibling_discount_max_percent']);

        $contracts = $this->db->all(
            'SELECT cc.*, c.first_name, c.last_name, c.birth_date, c.fee_bracket,
                (SELECT bs.weekly_hours FROM booking_schedules bs WHERE bs.contract_id = cc.id AND bs.valid_from <= ? AND (bs.valid_to IS NULL OR bs.valid_to >= ?) ORDER BY bs.valid_from DESC LIMIT 1) AS weekly_hours,
                (SELECT cg.guardian_id FROM child_guardians cg WHERE cg.child_id = c.id ORDER BY cg.is_payer DESC, cg.id LIMIT 1) AS payer_id
             FROM care_contracts cc JOIN children c ON c.id = cc.child_id JOIN facilities f ON f.id = cc.facility_id
             WHERE f.carrier_id = ? AND cc.start_date <= ? AND (cc.end_date IS NULL OR cc.end_date >= ?)
             ORDER BY cc.id',
            [$monthEnd, $monthStart, $carrierId, $monthEnd, $monthStart],
        );

        // Siblings = children billed to the same payer.
        $families = [];
        foreach ($contracts as $c) {
            $families[(int) $c['payer_id']][(int) $c['child_id']] = (string) $c['birth_date'];
        }
        $ranks = [];
        foreach ($families as $children) {
            $ranks += FeeCalculator::siblingRanks($children);
        }
        $mandates = [];
        foreach ($this->db->all("SELECT id, guardian_id FROM sepa_mandates WHERE status = 'active' ORDER BY signed_on DESC") as $m) {
            $mandates[(int) $m['guardian_id']] ??= (int) $m['id'];
        }
        $meals = [];
        foreach ($this->db->all("SELECT child_id, COUNT(*) AS n FROM meal_orders WHERE status = 'ordered' AND day BETWEEN ? AND ? GROUP BY child_id", [$monthStart, $monthEnd]) as $m) {
            $meals[(int) $m['child_id']] = (int) $m['n'];
        }

        $items = [];
        $warnings = [];
        $monthLabel = (new \DateTimeImmutable($monthStart))->format('m/Y');
        foreach ($contracts as $c) {
            $childId = (int) $c['child_id'];
            $name = $c['first_name'] . ' ' . $c['last_name'];
            if ($c['fee_bracket'] === null) {
                $warnings[] = sprintf('%s: keine Einkommensstufe festgesetzt, Beitrag nicht berechnet.', $name);
                continue;
            }
            if ($c['weekly_hours'] === null) {
                $warnings[] = sprintf('%s: keine gültige Buchungszeit im Monat.', $name);
                continue;
            }
            try {
                $fee = $calculator->monthly($period, (string) $c['fee_bracket'], (int) $c['weekly_hours'], (string) $c['birth_date'], $ranks[$childId] ?? 0, (string) $c['start_date'], $c['end_date'] === null ? null : (string) $c['end_date']);
            } catch (\DomainException $e) {
                $warnings[] = $name . ': ' . $e->getMessage();
                continue;
            }
            $payer = $c['payer_id'] === null ? null : (int) $c['payer_id'];
            $base = [
                'child_id' => $childId,
                'contract_id' => (int) $c['id'],
                'payer_guardian_id' => $payer,
                'mandate_id' => $payer === null ? null : ($mandates[$payer] ?? null),
            ];
            if (!$fee['amount']->isZero()) {
                $description = sprintf('Elternbeitrag %s, %d Std./Woche, Stufe %s, %s', $monthLabel, (int) $c['weekly_hours'], $c['fee_bracket'], $fee['age_band'] === 'u3' ? 'U3' : 'Ü3');
                if ($fee['discount_percent'] > 0) {
                    $description .= sprintf(', Geschwisterermäßigung %d %%', $fee['discount_percent']);
                }
                if ($fee['days'] < $fee['days_in_month']) {
                    $description .= sprintf(', anteilig %d/%d Tage', $fee['days'], $fee['days_in_month']);
                }
                $items[] = $base + ['kind' => 'care', 'description' => $description, 'amount_cents' => $fee['amount']->cents];
            }
            $mealCount = $meals[$childId] ?? 0;
            if ((int) $c['meals_included'] === 1 && $mealCount > 0 && (int) $table['meal_price_cents'] > 0) {
                $items[] = $base + [
                    'kind' => 'meals',
                    'description' => sprintf('Mittagessen %s: %d × %s', $monthLabel, $mealCount, Money::cents((int) $table['meal_price_cents'])->format()),
                    'amount_cents' => $mealCount * (int) $table['meal_price_cents'],
                ];
            }
            if ($payer !== null && !isset($mandates[$payer])) {
                $warnings[] = sprintf('%s: kein aktives SEPA-Mandat, Zahlung per Überweisung.', $name);
            }
        }

        return ['items' => $items, 'warnings' => $warnings];
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id): array
    {
        $this->policy->require($user, 'fees.read');
        $run = $this->db->one('SELECT * FROM fee_runs WHERE id = ? AND carrier_id = ?', [$id, $user->carrierId]);
        if ($run === null) {
            throw ApiException::notFound();
        }

        return $run;
    }

    /**
     * @param array<string, mixed> $r
     * @return array<string, mixed>
     */
    public static function castRun(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'period' => $r['period'],
            'status' => $r['status'],
            'collection_date' => $r['collection_date'],
            'total_cents' => (int) $r['total_cents'],
            'item_count' => (int) $r['item_count'],
            'confirmed_at' => $r['confirmed_at'],
            'pre_notified_at' => $r['pre_notified_at'],
            'created_at' => $r['created_at'],
        ];
    }
}
