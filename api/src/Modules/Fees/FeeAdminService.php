<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Fees;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Domain\Money;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;
use KitaPlus\Support\Pdf;

/**
 * Fee tables, SEPA mandates, returned debits and annual certificates.
 */
final class FeeAdminService
{
    public const RETURN_REASONS = [
        'AC04' => 'Konto erloschen',
        'AM04' => 'Deckung unzureichend',
        'MD01' => 'Kein gültiges Mandat',
        'MD06' => 'Rückgabe auf Verlangen des Zahlers',
        'MS03' => 'Sonstige Gründe',
    ];

    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
        private readonly Pdf $pdf,
    ) {}

    // ---- fee tables -------------------------------------------------------

    /** @return list<array<string, mixed>> */
    public function tables(CurrentUser $user): array
    {
        $this->policy->require($user, 'fees.read');

        return array_map(fn(array $t): array => $this->presentTable($t), $this->db->all('SELECT * FROM fee_tables WHERE carrier_id = ? ORDER BY valid_from DESC', [$user->carrierId]));
    }

    /** @return array<string, mixed> */
    public function table(CurrentUser $user, int $id): array
    {
        $this->policy->require($user, 'fees.read');
        $table = $this->db->one('SELECT * FROM fee_tables WHERE id = ? AND carrier_id = ?', [$id, $user->carrierId]) ?? throw ApiException::notFound();
        $result = $this->presentTable($table);
        $result['brackets'] = array_map(static fn(array $b): array => [
            'id' => (int) $b['id'],
            'bracket' => $b['bracket'],
            'label' => $b['label'],
            'income_up_to_cents' => $b['income_up_to_cents'] === null ? null : (int) $b['income_up_to_cents'],
            'weekly_hours' => (int) $b['weekly_hours'],
            'age_band' => $b['age_band'],
            'amount_cents' => (int) $b['amount_cents'],
        ], $this->db->all('SELECT * FROM fee_brackets WHERE fee_table_id = ? ORDER BY bracket, age_band, weekly_hours', [$id]));

        return $result;
    }

    /**
     * New table version; the previous open-ended table ends the day before.
     *
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function createTable(CurrentUser $user, array $data): array
    {
        $this->policy->require($user, 'fees.write');
        $id = $this->db->transaction(function () use ($user, $data): int {
            $dayBefore = (new \DateTimeImmutable((string) $data['valid_from']))->modify('-1 day')->format('Y-m-d');
            $this->db->execute('UPDATE fee_tables SET valid_to = ? WHERE carrier_id = ? AND valid_to IS NULL AND valid_from < ?', [$dayBefore, $user->carrierId, $data['valid_from']]);
            $id = $this->db->insert('fee_tables', [
                'carrier_id' => $user->carrierId,
                'name' => $data['name'],
                'valid_from' => $data['valid_from'],
                'sibling_discount_percent' => $data['sibling_discount_percent'],
                'sibling_discount_max_percent' => $data['sibling_discount_max_percent'] ?? 100,
                'meal_price_cents' => $data['meal_price_cents'],
                'created_at' => $this->clock->stamp(),
            ]);
            if (isset($data['copy_from_id'])) {
                $source = (int) $data['copy_from_id'];
                if ($this->db->value('SELECT 1 FROM fee_tables WHERE id = ? AND carrier_id = ?', [$source, $user->carrierId]) === null) {
                    throw ApiException::forbidden();
                }
                $rows = $this->db->all('SELECT bracket, label, income_up_to_cents, weekly_hours, age_band, amount_cents FROM fee_brackets WHERE fee_table_id = ?', [$source]);
                $this->db->insertMany('fee_brackets', array_map(static fn(array $r): array => $r + ['fee_table_id' => $id], $rows));
            }
            $this->audit->log('fee_table.created', 'fee_table', $id);

            return $id;
        });

        return $this->table($user, $id);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function saveBracket(CurrentUser $user, int $tableId, array $data): array
    {
        $this->policy->require($user, 'fees.write');
        $this->table($user, $tableId);
        $used = $this->db->value(
            "SELECT 1 FROM fee_runs fr JOIN fee_tables ft ON ft.carrier_id = fr.carrier_id WHERE ft.id = ? AND fr.status <> 'draft' AND fr.period >= substr(ft.valid_from, 1, 7) AND (ft.valid_to IS NULL OR fr.period <= substr(ft.valid_to, 1, 7)) LIMIT 1",
            [$tableId],
        );
        if ($used !== null) {
            throw ApiException::businessRule('Diese Tabelle wurde bereits abgerechnet. Bitte eine neue Version anlegen.');
        }
        $existing = $this->db->one('SELECT id FROM fee_brackets WHERE fee_table_id = ? AND bracket = ? AND weekly_hours = ? AND age_band = ?', [$tableId, $data['bracket'], $data['weekly_hours'], $data['age_band']]);
        $values = ['label' => $data['label'], 'income_up_to_cents' => $data['income_up_to_cents'] ?? null, 'amount_cents' => $data['amount_cents']];
        if ($existing === null) {
            $this->db->insert('fee_brackets', $values + ['fee_table_id' => $tableId, 'bracket' => $data['bracket'], 'weekly_hours' => $data['weekly_hours'], 'age_band' => $data['age_band']]);
        } else {
            $this->db->update('fee_brackets', $values, ['id' => $existing['id']]);
        }
        $this->audit->log('fee_table.bracket_saved', 'fee_table', $tableId, null, ['bracket' => $data['bracket'], 'hours' => $data['weekly_hours'], 'band' => $data['age_band']]);

        return $this->table($user, $tableId);
    }

    // ---- mandates ----------------------------------------------------------

    /** @return list<array<string, mixed>> */
    public function mandates(CurrentUser $user, ?string $q): array
    {
        $this->policy->require($user, 'fees.read');
        $params = [$user->carrierId];
        $filter = '';
        if ($q !== null && $q !== '') {
            $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $q) . '%';
            $filter = " AND (m.account_holder LIKE ? ESCAPE '!' OR m.mandate_ref LIKE ? ESCAPE '!' OR g.last_name LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        $rows = $this->db->all(
            "SELECT m.*, g.first_name, g.last_name FROM sepa_mandates m JOIN guardians g ON g.id = m.guardian_id
             WHERE EXISTS (SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id JOIN facilities f ON f.id = c.facility_id WHERE cg.guardian_id = g.id AND f.carrier_id = ?){$filter}
             ORDER BY g.last_name, g.first_name LIMIT 500",
            $params,
        );

        return array_map([self::class, 'presentMandate'], $rows);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function createMandate(CurrentUser $user, array $data): array
    {
        $this->policy->require($user, 'fees.write');
        $guardianId = (int) $data['guardian_id'];
        $belongs = $this->db->value(
            'SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id JOIN facilities f ON f.id = c.facility_id WHERE cg.guardian_id = ? AND f.carrier_id = ? LIMIT 1',
            [$guardianId, $user->carrierId],
        );
        if ($belongs === null) {
            throw ApiException::forbidden();
        }
        $id = $this->db->transaction(function () use ($guardianId, $data): int {
            // A new mandate replaces the previous one of the same payer.
            $this->db->execute("UPDATE sepa_mandates SET status = 'revoked', revoked_at = ? WHERE guardian_id = ? AND status = 'active'", [$this->clock->stamp(), $guardianId]);
            $id = $this->db->insert('sepa_mandates', [
                'guardian_id' => $guardianId,
                'mandate_ref' => 'TMP' . bin2hex(random_bytes(6)),
                'account_holder' => $data['account_holder'],
                'iban' => $data['iban'],
                'bic' => $data['bic'] ?? null,
                'signed_on' => $data['signed_on'],
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->update('sepa_mandates', ['mandate_ref' => sprintf('KP-M-%06d', $id)], ['id' => $id]);
            $this->db->execute('UPDATE child_guardians SET is_payer = 1 WHERE guardian_id = ?', [$guardianId]);

            return $id;
        });
        $this->audit->log('mandate.created', 'sepa_mandate', $id, null, ['guardian_id' => $guardianId]);

        return self::presentMandate($this->db->one('SELECT m.*, g.first_name, g.last_name FROM sepa_mandates m JOIN guardians g ON g.id = m.guardian_id WHERE m.id = ?', [$id]) ?? []);
    }

    public function revokeMandate(CurrentUser $user, int $id): void
    {
        $this->policy->require($user, 'fees.write');
        $m = $this->db->one(
            'SELECT m.* FROM sepa_mandates m WHERE m.id = ? AND EXISTS (SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id JOIN facilities f ON f.id = c.facility_id WHERE cg.guardian_id = m.guardian_id AND f.carrier_id = ?)',
            [$id, $user->carrierId],
        ) ?? throw ApiException::notFound();
        if ($m['status'] !== 'active') {
            throw ApiException::conflict('Das Mandat ist bereits widerrufen.');
        }
        $this->db->update('sepa_mandates', ['status' => 'revoked', 'revoked_at' => $this->clock->stamp()], ['id' => $id]);
        $this->audit->log('mandate.revoked', 'sepa_mandate', $id);
    }

    // ---- returns -------------------------------------------------------

    /** @return list<array<string, mixed>> */
    public function returns(CurrentUser $user, ?string $status): array
    {
        $this->policy->require($user, 'fees.read');
        $params = [$user->carrierId];
        $filter = '';
        if ($status !== null && in_array($status, ['open', 'reminded', 'resolved'], true)) {
            $filter = ' AND pr.status = ?';
            $params[] = $status;
        }
        $rows = $this->db->all(
            "SELECT pr.*, fi.amount_cents, fi.description, fr.period, c.first_name, c.last_name, g.first_name AS payer_first, g.last_name AS payer_last
             FROM payment_returns pr JOIN fee_items fi ON fi.id = pr.fee_item_id JOIN fee_runs fr ON fr.id = fi.fee_run_id
             JOIN children c ON c.id = fi.child_id LEFT JOIN guardians g ON g.id = fi.payer_guardian_id
             WHERE fr.carrier_id = ?{$filter} ORDER BY pr.returned_on DESC",
            $params,
        );

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'fee_item_id' => (int) $r['fee_item_id'],
            'period' => $r['period'],
            'child' => $r['first_name'] . ' ' . $r['last_name'],
            'payer' => $r['payer_first'] === null ? null : $r['payer_first'] . ' ' . $r['payer_last'],
            'description' => $r['description'],
            'amount_cents' => (int) $r['amount_cents'],
            'return_fee_cents' => (int) $r['return_fee_cents'],
            'reason_code' => $r['reason_code'],
            'reason' => self::RETURN_REASONS[$r['reason_code']] ?? $r['reason_code'],
            'returned_on' => $r['returned_on'],
            'status' => $r['status'],
            'reminded_at' => $r['reminded_at'],
            'resolved_at' => $r['resolved_at'],
            'note' => $r['note'],
        ], $rows);
    }

    /**
     * Records a returned debit (Rücklastschrift) from the bank statement.
     *
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function recordReturn(CurrentUser $user, array $data): array
    {
        $this->policy->require($user, 'fees.write');
        $item = $this->db->one(
            'SELECT fi.*, fr.carrier_id, fr.period FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id WHERE fi.id = ?',
            [$data['fee_item_id']],
        );
        if ($item === null || (int) $item['carrier_id'] !== $user->carrierId) {
            throw ApiException::notFound();
        }
        if ($item['status'] !== 'collected') {
            throw ApiException::businessRule('Nur eingezogene Positionen können zurückgebucht werden.');
        }
        $id = $this->db->transaction(function () use ($item, $data): int {
            $this->db->update('fee_items', ['status' => 'returned'], ['id' => $item['id']]);

            return $this->db->insert('payment_returns', [
                'fee_item_id' => $item['id'],
                'reason_code' => $data['reason_code'],
                'return_fee_cents' => $data['return_fee_cents'] ?? 0,
                'returned_on' => $data['returned_on'],
                'note' => $data['note'] ?? null,
                'created_at' => $this->clock->stamp(),
            ]);
        });
        $this->audit->log('payment_return.recorded', 'payment_return', $id, null, ['fee_item_id' => $item['id'], 'reason' => $data['reason_code']]);

        return ['id' => $id];
    }

    /** Sends the payer a reminder (Zahlungserinnerung) for a returned debit. */
    public function remind(CurrentUser $user, int $id): void
    {
        $this->policy->require($user, 'fees.write');
        $r = $this->loadReturn($user, $id);
        if ($r['status'] === 'resolved') {
            throw ApiException::businessRule('Die Rücklastschrift ist bereits erledigt.');
        }
        if ($r['payer_user_id'] !== null) {
            $total = Money::cents((int) $r['amount_cents'] + (int) $r['return_fee_cents']);
            $this->notifier->toUser((int) $r['payer_user_id'], 'payment_reminder', 'Zahlungserinnerung', sprintf('Die Lastschrift für %s wurde zurückgegeben. Bitte überweisen Sie %s.', $r['period'], $total->format()), '/eltern/rechnungen');
        }
        $this->db->update('payment_returns', ['status' => 'reminded', 'reminded_at' => $this->clock->stamp()], ['id' => $id]);
        $this->audit->log('payment_return.reminded', 'payment_return', $id);
    }

    public function resolve(CurrentUser $user, int $id, ?string $note): void
    {
        $this->policy->require($user, 'fees.write');
        $r = $this->loadReturn($user, $id);
        if ($r['status'] === 'resolved') {
            throw ApiException::conflict('Die Rücklastschrift ist bereits erledigt.');
        }
        $this->db->transaction(function () use ($r, $id, $note): void {
            $this->db->update('payment_returns', ['status' => 'resolved', 'resolved_at' => $this->clock->stamp(), 'note' => $note ?? $r['note']], ['id' => $id]);
            $this->db->update('fee_items', ['status' => 'paid'], ['id' => $r['fee_item_id']]);
        });
        $this->audit->log('payment_return.resolved', 'payment_return', $id);
    }

    // ---- certificates ----------------------------------------------------

    /**
     * Annual statement of childcare costs (for the tax return). Returned
     * and unpaid items are not included.
     *
     * @return list<array<string, mixed>>
     */
    public function certificates(CurrentUser $user, int $year, ?int $facilityId): array
    {
        $this->policy->require($user, 'fees.read');
        $facilities = $this->policy->facilities($user, 'fees.read', $facilityId);
        [$in, $params] = Database::in('c.facility_id', $facilities);
        $rows = $this->db->all(
            "SELECT c.id, c.first_name, c.last_name, f.short_name AS facility,
                SUM(CASE WHEN fi.kind = 'care' THEN fi.amount_cents ELSE 0 END) AS care_cents,
                SUM(CASE WHEN fi.kind = 'meals' THEN fi.amount_cents ELSE 0 END) AS meal_cents,
                (SELECT issued_at FROM fee_certificates fc WHERE fc.child_id = c.id AND fc.year = ?) AS issued_at
             FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id JOIN children c ON c.id = fi.child_id JOIN facilities f ON f.id = c.facility_id
             WHERE {$in} AND fr.period LIKE ? AND fr.status <> 'draft' AND fi.status IN ('collected', 'paid')
             GROUP BY c.id, c.first_name, c.last_name, f.short_name ORDER BY c.last_name, c.first_name",
            array_merge([$year], $params, [$year . '-%']),
        );

        return array_map(static fn(array $r): array => [
            'child_id' => (int) $r['id'],
            'child' => $r['first_name'] . ' ' . $r['last_name'],
            'facility' => $r['facility'],
            'care_cents' => (int) $r['care_cents'],
            'meal_cents' => (int) $r['meal_cents'],
            'issued_at' => $r['issued_at'],
        ], $rows);
    }

    public function certificatePdf(CurrentUser $user, int $childId, int $year, bool $asGuardian = false): string
    {
        if ($asGuardian) {
            if (!$this->policy->isGuardianOf($user, $childId)) {
                throw ApiException::forbidden();
            }
            $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$childId]) ?? throw ApiException::forbidden();
        } else {
            $child = $this->policy->child($user, $childId, 'fees.read');
        }
        $sums = $this->db->one(
            "SELECT SUM(CASE WHEN fi.kind = 'care' THEN fi.amount_cents ELSE 0 END) AS care, SUM(CASE WHEN fi.kind = 'meals' THEN fi.amount_cents ELSE 0 END) AS meals
             FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id WHERE fi.child_id = ? AND fr.period LIKE ? AND fr.status <> 'draft' AND fi.status IN ('collected', 'paid')",
            [$childId, $year . '-%'],
        ) ?? [];
        $care = Money::cents((int) ($sums['care'] ?? 0));
        $meals = Money::cents((int) ($sums['meals'] ?? 0));
        if (!$asGuardian && $user->can('fees.write')) {
            $existing = $this->db->value('SELECT 1 FROM fee_certificates WHERE child_id = ? AND year = ?', [$childId, $year]);
            $values = ['care_cents' => $care->cents, 'meal_cents' => $meals->cents, 'issued_at' => $this->clock->stamp(), 'issued_by' => $user->id];
            if ($existing === null) {
                $this->db->insert('fee_certificates', $values + ['child_id' => $childId, 'year' => $year]);
            } else {
                $this->db->update('fee_certificates', $values, ['child_id' => $childId, 'year' => $year]);
            }
        }
        $carrier = $this->db->one('SELECT ca.* FROM carriers ca JOIN facilities f ON f.carrier_id = ca.id WHERE f.id = ?', [$child['facility_id']]) ?? [];
        $payers = $this->db->all('SELECT g.first_name, g.last_name, g.street, g.zip, g.city FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE cg.child_id = ? ORDER BY cg.is_payer DESC LIMIT 1', [$childId]);
        $e = [Pdf::class, 'e'];
        $html = '<div class="header"><h1>Bescheinigung über Kinderbetreuungskosten ' . $year . '</h1><div class="muted">' . $e($carrier['name'] ?? '') . ' · ' . $e(($carrier['street'] ?? '') . ', ' . ($carrier['zip'] ?? '') . ' ' . ($carrier['city'] ?? '')) . '</div></div>';
        if ($payers !== []) {
            $p = $payers[0];
            $html .= '<p>' . $e($p['first_name'] . ' ' . $p['last_name']) . '<br>' . $e($p['street']) . '<br>' . $e($p['zip'] . ' ' . $p['city']) . '</p>';
        }
        $html .= '<p>Hiermit bescheinigen wir, dass für die Betreuung von <strong>' . $e($child['first_name'] . ' ' . $child['last_name']) . '</strong> (geb. ' . Pdf::date((string) $child['birth_date']) . ') im Kalenderjahr ' . $year . ' folgende Beträge gezahlt wurden:</p>';
        $html .= '<table><tr><th>Position</th><th class="right">Betrag</th></tr>';
        $html .= '<tr><td>Elternbeiträge für Betreuung</td><td class="right">' . $e($care->format()) . '</td></tr>';
        $html .= '<tr><td>Verpflegung (nicht als Betreuungskosten absetzbar)</td><td class="right">' . $e($meals->format()) . '</td></tr>';
        $html .= '<tr><th>Summe gezahlt</th><th class="right">' . $e($care->add($meals)->format()) . '</th></tr></table>';
        $html .= '<p class="muted">Zurückgegebene und offene Lastschriften sind nicht enthalten. Kosten für Verpflegung sind gesondert ausgewiesen.</p>';
        $html .= '<div class="box">Hinweis: Diese Bescheinigung wurde mit fiktiven Demodaten erzeugt.</div>';
        $this->audit->log('certificate.downloaded', 'child', $childId, (int) $child['facility_id'], ['year' => $year]);

        return $this->pdf->render('Betreuungskosten ' . $year, $html);
    }

    /**
     * Parent portal: fee items of the user's own children.
     *
     * @return list<array<string, mixed>>
     */
    public function parentInvoices(CurrentUser $user): array
    {
        $this->policy->require($user, 'parent.portal');
        $children = $this->policy->ownChildIds($user);
        if ($children === []) {
            return [];
        }
        [$in, $params] = Database::in('fi.child_id', $children);
        $rows = $this->db->all(
            "SELECT fr.period, fr.collection_date, fr.status AS run_status, fi.id, fi.kind, fi.description, fi.amount_cents, fi.status, c.first_name
             FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id JOIN children c ON c.id = fi.child_id
             WHERE {$in} AND fr.status <> 'draft' ORDER BY fr.period DESC, c.first_name, fi.kind",
            $params,
        );
        $periods = [];
        foreach ($rows as $r) {
            $key = (string) $r['period'];
            $periods[$key] ??= ['period' => $key, 'collection_date' => $r['collection_date'], 'total_cents' => 0, 'items' => []];
            $periods[$key]['total_cents'] += (int) $r['amount_cents'];
            $periods[$key]['items'][] = [
                'id' => (int) $r['id'],
                'child' => $r['first_name'],
                'kind' => $r['kind'],
                'description' => $r['description'],
                'amount_cents' => (int) $r['amount_cents'],
                'status' => $r['status'],
            ];
        }

        return array_values($periods);
    }

    /** @return array<string, mixed> */
    private function loadReturn(CurrentUser $user, int $id): array
    {
        $r = $this->db->one(
            'SELECT pr.*, fi.amount_cents, fr.period, fr.carrier_id, g.user_id AS payer_user_id FROM payment_returns pr JOIN fee_items fi ON fi.id = pr.fee_item_id
             JOIN fee_runs fr ON fr.id = fi.fee_run_id LEFT JOIN guardians g ON g.id = fi.payer_guardian_id WHERE pr.id = ?',
            [$id],
        );
        if ($r === null || (int) $r['carrier_id'] !== $user->carrierId) {
            throw ApiException::notFound();
        }

        return $r;
    }

    /**
     * @param array<string, mixed> $t
     * @return array<string, mixed>
     */
    private function presentTable(array $t): array
    {
        return [
            'id' => (int) $t['id'],
            'name' => $t['name'],
            'valid_from' => $t['valid_from'],
            'valid_to' => $t['valid_to'],
            'sibling_discount_percent' => (int) $t['sibling_discount_percent'],
            'sibling_discount_max_percent' => (int) $t['sibling_discount_max_percent'],
            'meal_price_cents' => (int) $t['meal_price_cents'],
            'is_current' => (string) $t['valid_from'] <= $this->clock->today() && ($t['valid_to'] === null || (string) $t['valid_to'] >= $this->clock->today()),
        ];
    }

    /**
     * @param array<string, mixed> $m
     * @return array<string, mixed>
     */
    public static function presentMandate(array $m): array
    {
        return [
            'id' => (int) $m['id'],
            'guardian_id' => (int) $m['guardian_id'],
            'guardian' => ($m['first_name'] ?? '') . ' ' . ($m['last_name'] ?? ''),
            'mandate_ref' => $m['mandate_ref'],
            'account_holder' => $m['account_holder'],
            'iban_masked' => Iban::mask((string) $m['iban']),
            'bic' => $m['bic'],
            'signed_on' => $m['signed_on'],
            'sequence' => $m['sequence'],
            'status' => $m['status'],
            'revoked_at' => $m['revoked_at'],
        ];
    }
}
