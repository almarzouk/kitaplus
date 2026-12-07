<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Privacy;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;

/**
 * DSGVO: data export (Art. 15 / 20) and erasure (Art. 17) for a child and
 * its family, plus the retention job that erases archived children after
 * the retention period. Billing records are kept anonymised for the legal
 * retention of accounting documents.
 */
final class PrivacyService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    /** @return array<string, mixed> */
    public function exportChild(CurrentUser $user, int $childId, bool $asGuardian = false): array
    {
        if ($asGuardian) {
            if (!$this->policy->isGuardianOf($user, $childId)) {
                throw ApiException::forbidden();
            }
            $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$childId]) ?? throw ApiException::forbidden();
        } else {
            $this->policy->require($user, 'dsgvo.manage');
            $child = $this->policy->child($user, $childId, 'dsgvo.manage');
        }
        $guardians = $this->db->all('SELECT g.id, g.first_name, g.last_name, g.email, g.phone, g.street, g.zip, g.city, cg.relation FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE cg.child_id = ?', [$childId]);
        $guardianIds = array_map(static fn(array $g): int => (int) $g['id'], $guardians);
        [$inG, $pG] = Database::in('guardian_id', $guardianIds);
        $export = [
            'generated_at' => $this->clock->stamp(),
            'legal_basis' => 'Art. 15 und Art. 20 DSGVO',
            'child' => array_diff_key($child, array_flip(['fee_bracket'])),
            'guardians' => $guardians,
            'pickup_persons' => $this->db->all('SELECT name, relation, phone, valid_until FROM pickup_persons WHERE child_id = ?', [$childId]),
            'emergency_contacts' => $this->db->all('SELECT name, relation, phone, priority FROM emergency_contacts WHERE child_id = ?', [$childId]),
            'health' => $this->db->one('SELECT allergies, instructions, medical_details, doctor_name, doctor_phone FROM health_notes WHERE child_id = ?', [$childId]),
            'vaccination' => $this->db->one('SELECT status, proof_date FROM vaccination_proofs WHERE child_id = ?', [$childId]),
            'contracts' => $this->db->all('SELECT contract_no, start_date, end_date, status FROM care_contracts WHERE child_id = ?', [$childId]),
            'attendance' => $this->db->all('SELECT day, status, check_in_at, check_out_at FROM attendance_records WHERE child_id = ? ORDER BY day', [$childId]),
            'absence_notices' => $this->db->all('SELECT date_from, date_to, reason, note FROM absence_notices WHERE child_id = ?', [$childId]),
            'consents' => $this->db->all('SELECT cf.title, cr.answer, cr.answered_at FROM consent_responses cr JOIN consent_forms cf ON cf.id = cr.consent_form_id WHERE cr.child_id = ?', [$childId]),
            'meal_orders' => $this->db->all('SELECT day, status FROM meal_orders WHERE child_id = ? ORDER BY day', [$childId]),
            'fees' => $this->db->all('SELECT fr.period, fi.kind, fi.description, fi.amount_cents, fi.status FROM fee_items fi JOIN fee_runs fr ON fr.id = fi.fee_run_id WHERE fi.child_id = ? AND fr.status <> ?', [$childId, 'draft']),
            'sepa_mandates' => array_map(static fn(array $m): array => ['mandate_ref' => $m['mandate_ref'], 'account_holder' => $m['account_holder'], 'iban' => Iban::mask((string) $m['iban']), 'signed_on' => $m['signed_on'], 'status' => $m['status']], $this->db->all("SELECT * FROM sepa_mandates WHERE {$inG}", $pG)),
            'portfolio' => $this->db->all('SELECT title, text, entry_date FROM portfolio_entries WHERE child_id = ? AND shared_with_parents = 1', [$childId]),
            'parent_meetings' => $this->db->all('SELECT scheduled_at, status, agenda, CASE WHEN protocol_shared = 1 THEN protocol ELSE NULL END AS protocol FROM parent_meetings WHERE child_id = ?', [$childId]),
        ];
        if (!$asGuardian) {
            $export['observations'] = $this->db->all('SELECT area, text, observed_on FROM observations WHERE child_id = ?', [$childId]);
        }
        $this->db->insert('data_requests', ['requested_by' => $user->id, 'kind' => 'export', 'subject_type' => 'child', 'subject_id' => $childId, 'status' => 'done', 'created_at' => $this->clock->stamp()]);
        $this->audit->log('dsgvo.export', 'child', $childId, (int) $child['facility_id']);

        return $export;
    }

    /**
     * Erases personal data of an archived child. Accounting rows stay but
     * point to an anonymised record.
     */
    public function eraseChild(CurrentUser $user, int $childId): void
    {
        $this->policy->require($user, 'dsgvo.manage');
        $child = $this->policy->child($user, $childId, 'dsgvo.manage');
        if ($child['status'] !== 'archived') {
            throw ApiException::businessRule('Nur archivierte Kinder (Vertrag beendet) können gelöscht werden.');
        }
        $this->erase($childId);
        $this->db->insert('data_requests', ['requested_by' => $user->id, 'kind' => 'erase', 'subject_type' => 'child', 'subject_id' => $childId, 'status' => 'done', 'created_at' => $this->clock->stamp()]);
        $this->audit->log('dsgvo.erase', 'child', $childId, (int) $child['facility_id']);
    }

    /** Job: erase every archived child whose retention period has passed. */
    public function runRetention(): int
    {
        $ids = array_map('intval', array_column($this->db->all("SELECT id FROM children WHERE status = 'archived' AND erase_after IS NOT NULL AND erase_after <= ? AND first_name <> 'Gelöscht'", [$this->clock->today()]), 'id'));
        foreach ($ids as $id) {
            $this->erase($id);
            $this->audit->log('dsgvo.retention_erase', 'child', $id, null, [], null);
        }

        return count($ids);
    }

    private function erase(int $childId): void
    {
        $this->db->transaction(function () use ($childId): void {
            foreach (['pickup_persons', 'emergency_contacts', 'health_notes', 'vaccination_proofs', 'absence_notices', 'observations', 'portfolio_entries', 'parent_meetings', 'consent_responses', 'meal_orders'] as $table) {
                $this->db->delete($table, ['child_id' => $childId]);
            }
            $this->db->execute('DELETE FROM pickup_logs WHERE attendance_id IN (SELECT id FROM attendance_records WHERE child_id = ?)', [$childId]);
            $this->db->delete('attendance_records', ['child_id' => $childId]);
            // Messages about the child; replies first because of the thread foreign key.
            $this->db->execute('DELETE FROM message_recipients WHERE message_id IN (SELECT id FROM messages WHERE child_id = ?)', [$childId]);
            $this->db->execute('DELETE FROM messages WHERE child_id = ? AND parent_id IS NOT NULL', [$childId]);
            $this->db->delete('messages', ['child_id' => $childId]);
            // Fee items stay (§ 147 AO retention) but only reference the pseudonymised child.
            $this->db->update('children', [
                'first_name' => 'Gelöscht',
                'last_name' => 'Kind #' . $childId,
                'birth_date' => substr((string) $this->db->value('SELECT birth_date FROM children WHERE id = ?', [$childId]), 0, 4) . '-01-01',
                'street' => '–',
                'zip' => '–',
                'city' => '–',
                'photo_consent' => false,
                'updated_at' => $this->clock->stamp(),
            ], ['id' => $childId]);
            // Guardians that are no longer linked to any other child are anonymised too.
            $guardians = array_map('intval', array_column($this->db->all('SELECT guardian_id FROM child_guardians WHERE child_id = ?', [$childId]), 'guardian_id'));
            foreach ($guardians as $gid) {
                $others = (int) $this->db->value("SELECT COUNT(*) FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE cg.guardian_id = ? AND c.id <> ? AND c.first_name <> 'Gelöscht'", [$gid, $childId]);
                if ($others === 0) {
                    $userId = $this->db->value('SELECT user_id FROM guardians WHERE id = ?', [$gid]);
                    $this->db->update('guardians', ['first_name' => 'Gelöscht', 'last_name' => 'Person #' . $gid, 'email' => null, 'phone' => null, 'street' => '–', 'zip' => '–', 'city' => '–', 'user_id' => null], ['id' => $gid]);
                    if ($userId !== null) {
                        $this->db->update('users', ['is_active' => 0, 'email' => 'geloescht-' . $userId . '@invalid.local', 'first_name' => 'Gelöscht', 'last_name' => '–'], ['id' => (int) $userId]);
                        $this->db->execute('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [$this->clock->stamp(), (int) $userId]);
                    }
                }
            }
        });
    }
}
