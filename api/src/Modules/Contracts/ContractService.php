<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Contracts;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Pagination;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Pdf;

final class ContractService
{
    public const HOURS = [25, 35, 45];

    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Pdf $pdf,
    ) {}

    /** @return array{0: list<array<string, mixed>>, 1: int} */
    public function list(CurrentUser $user, ?int $facilityId, Pagination $p, ?string $status): array
    {
        $facilities = $this->policy->facilities($user, 'contracts.read', $facilityId);
        [$in, $params] = Database::in('cc.facility_id', $facilities);
        $from = "FROM care_contracts cc JOIN children c ON c.id = cc.child_id JOIN facilities f ON f.id = cc.facility_id
            LEFT JOIN booking_schedules bs ON bs.contract_id = cc.id AND bs.valid_to IS NULL
            WHERE {$in}";
        if ($status !== null && in_array($status, ['active', 'terminated', 'ended'], true)) {
            $from .= ' AND cc.status = ?';
            $params[] = $status;
        }
        if (($like = $p->like()) !== null) {
            $from .= " AND (c.first_name LIKE ? ESCAPE '!' OR c.last_name LIKE ? ESCAPE '!' OR cc.contract_no LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        [$rows, $total] = $p->run(
            $this->db,
            'cc.id, cc.contract_no, cc.start_date, cc.end_date, cc.status, cc.child_id, c.first_name, c.last_name, f.short_name AS facility, bs.weekly_hours',
            $from,
            $params,
            $p->orderBy(['start_date' => 'cc.start_date', 'contract_no' => 'cc.contract_no', 'name' => 'c.last_name'], 'cc.start_date DESC'),
        );

        return [array_map([self::class, 'castRow'], $rows), $total];
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $id): array
    {
        $contract = $this->load($user, $id, 'contracts.read');
        $contract['schedules'] = array_map(static fn(array $s): array => [
            'id' => (int) $s['id'],
            'weekly_hours' => (int) $s['weekly_hours'],
            'daily_start' => substr((string) $s['daily_start'], 0, 5),
            'daily_end' => substr((string) $s['daily_end'], 0, 5),
            'valid_from' => $s['valid_from'],
            'valid_to' => $s['valid_to'],
        ], $this->db->all('SELECT * FROM booking_schedules WHERE contract_id = ? ORDER BY valid_from DESC', [$id]));
        $settling = $this->db->one('SELECT start_date, end_date, model, notes FROM settling_periods WHERE contract_id = ?', [$id]);
        $contract['settling_period'] = $settling;
        $contract['child'] = $this->db->one('SELECT id, first_name, last_name, birth_date FROM children WHERE id = ?', [$contract['child_id']]);

        return self::castRow($contract);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function create(CurrentUser $user, array $data): array
    {
        $child = $this->policy->child($user, (int) $data['child_id'], 'contracts.write');
        $facilityId = (int) $child['facility_id'];
        $this->assertHours((int) $data['weekly_hours']);
        $overlap = $this->db->value(
            "SELECT 1 FROM care_contracts WHERE child_id = ? AND status = 'active' AND (end_date IS NULL OR end_date >= ?)",
            [$child['id'], $data['start_date']],
        );
        if ($overlap !== null) {
            throw ApiException::businessRule('Für dieses Kind besteht bereits ein laufender Betreuungsvertrag.');
        }

        $id = $this->db->transaction(function () use ($data, $child, $facilityId): int {
            $id = $this->db->insert('care_contracts', [
                'child_id' => $child['id'],
                'facility_id' => $facilityId,
                'contract_no' => $this->nextNumber($facilityId, (string) $data['start_date']),
                'start_date' => $data['start_date'],
                'end_date' => $data['end_date'] ?? null,
                'meals_included' => (bool) ($data['meals_included'] ?? true),
                'notes' => $data['notes'] ?? null,
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->insert('booking_schedules', [
                'contract_id' => $id,
                'weekly_hours' => (int) $data['weekly_hours'],
                'daily_start' => $data['daily_start'] ?? '08:00',
                'daily_end' => $data['daily_end'] ?? self::defaultEnd((int) $data['weekly_hours']),
                'valid_from' => $data['start_date'],
                'created_at' => $this->clock->stamp(),
            ]);
            $settlingDays = (int) ($data['settling_weeks'] ?? 3) * 7;
            if ($settlingDays > 0) {
                $this->db->insert('settling_periods', [
                    'contract_id' => $id,
                    'start_date' => $data['start_date'],
                    'end_date' => (new \DateTimeImmutable((string) $data['start_date']))->modify('+' . ($settlingDays - 1) . ' days')->format('Y-m-d'),
                    'model' => 'berliner',
                ]);
            }
            $this->audit->log('contract.created', 'contract', $id, $facilityId, ['child_id' => $child['id']]);

            return $id;
        });

        return $this->show($user, $id);
    }

    /**
     * Changes booked hours from a month start; the old schedule ends the day before.
     *
     * @return array<string, mixed>
     */
    public function changeHours(CurrentUser $user, int $id, int $hours, string $validFrom, ?string $start, ?string $end): array
    {
        $contract = $this->load($user, $id, 'contracts.write');
        $this->assertHours($hours);
        if ($contract['status'] !== 'active') {
            throw ApiException::businessRule('Nur laufende Verträge können geändert werden.');
        }
        if (substr($validFrom, 8, 2) !== '01') {
            throw ApiException::validation(['valid_from' => ['Stundenänderungen gelten immer ab dem Monatsersten.']]);
        }
        if ($validFrom < (string) $contract['start_date']) {
            throw ApiException::validation(['valid_from' => ['Das Datum liegt vor Vertragsbeginn.']]);
        }
        $locked = $this->db->value(
            "SELECT 1 FROM fee_runs fr JOIN fee_items fi ON fi.fee_run_id = fr.id WHERE fi.contract_id = ? AND fr.status <> 'draft' AND fr.period >= ? LIMIT 1",
            [$id, substr($validFrom, 0, 7)],
        );
        if ($locked !== null) {
            throw ApiException::businessRule('Für diesen Monat ist der Beitragslauf bereits bestätigt.');
        }
        $this->db->transaction(function () use ($id, $hours, $validFrom, $start, $end, $contract): void {
            $this->db->execute('DELETE FROM booking_schedules WHERE contract_id = ? AND valid_from >= ?', [$id, $validFrom]);
            $dayBefore = (new \DateTimeImmutable($validFrom))->modify('-1 day')->format('Y-m-d');
            $this->db->execute('UPDATE booking_schedules SET valid_to = ? WHERE contract_id = ? AND (valid_to IS NULL OR valid_to >= ?)', [$dayBefore, $id, $validFrom]);
            $this->db->insert('booking_schedules', [
                'contract_id' => $id,
                'weekly_hours' => $hours,
                'daily_start' => $start ?? '08:00',
                'daily_end' => $end ?? self::defaultEnd($hours),
                'valid_from' => $validFrom,
                'created_at' => $this->clock->stamp(),
            ]);
            $this->audit->log('contract.hours_changed', 'contract', $id, (int) $contract['facility_id'], ['hours' => $hours, 'from' => $validFrom]);
        });

        return $this->show($user, $id);
    }

    /** @return array<string, mixed> */
    public function terminate(CurrentUser $user, int $id, string $endDate, ?string $reason): array
    {
        $contract = $this->load($user, $id, 'contracts.write');
        if ($contract['status'] !== 'active') {
            throw ApiException::businessRule('Der Vertrag ist bereits beendet.');
        }
        if ($endDate < (string) $contract['start_date']) {
            throw ApiException::validation(['end_date' => ['Das Ende liegt vor Vertragsbeginn.']]);
        }
        $this->db->update('care_contracts', [
            'status' => 'terminated',
            'end_date' => $endDate,
            'notes' => trim(((string) $contract['notes']) . "\nKündigung: " . ($reason ?? '–')),
            'updated_at' => $this->clock->stamp(),
        ], ['id' => $id]);
        $this->db->execute('UPDATE booking_schedules SET valid_to = ? WHERE contract_id = ? AND valid_to IS NULL', [$endDate, $id]);
        $this->audit->log('contract.terminated', 'contract', $id, (int) $contract['facility_id'], ['end_date' => $endDate]);

        return $this->show($user, $id);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function saveSettling(CurrentUser $user, int $id, array $data): array
    {
        $contract = $this->load($user, $id, 'contracts.write');
        if ((string) $data['end_date'] < (string) $data['start_date']) {
            throw ApiException::validation(['end_date' => ['Das Ende liegt vor dem Beginn.']]);
        }
        $values = ['start_date' => $data['start_date'], 'end_date' => $data['end_date'], 'model' => $data['model'] ?? 'berliner', 'notes' => $data['notes'] ?? null];
        if ($this->db->value('SELECT 1 FROM settling_periods WHERE contract_id = ?', [$id]) === null) {
            $this->db->insert('settling_periods', $values + ['contract_id' => $id]);
        } else {
            $this->db->update('settling_periods', $values, ['contract_id' => $id]);
        }
        $this->audit->log('contract.settling_saved', 'contract', $id, (int) $contract['facility_id']);

        return $this->show($user, $id);
    }

    public function pdf(CurrentUser $user, int $id): string
    {
        $c = $this->show($user, $id);
        $facility = $this->db->one('SELECT f.*, ca.name AS carrier_name, ca.street AS carrier_street, ca.zip AS carrier_zip, ca.city AS carrier_city FROM facilities f JOIN carriers ca ON ca.id = f.carrier_id WHERE f.id = ?', [$c['facility_id']]) ?? [];
        $guardians = $this->db->all('SELECT g.first_name, g.last_name, g.street, g.zip, g.city, cg.relation FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE cg.child_id = ?', [$c['child_id']]);
        $schedule = $c['schedules'][0] ?? null;
        $e = [Pdf::class, 'e'];
        $html = '<div class="header"><h1>Betreuungsvertrag</h1><div class="muted">' . $e($facility['carrier_name'] ?? '') . ' · ' . $e($facility['name'] ?? '') . ' · Vertrags-Nr. ' . $e($c['contract_no']) . '</div></div>';
        $html .= '<p>Zwischen dem Träger <strong>' . $e($facility['carrier_name'] ?? '') . '</strong>, ' . $e($facility['carrier_street'] ?? '') . ', ' . $e($facility['carrier_zip'] ?? '') . ' ' . $e($facility['carrier_city'] ?? '') . ', und den Sorgeberechtigten wird folgender Vertrag über die Betreuung des Kindes geschlossen.</p>';
        $html .= '<h2>1. Kind</h2><table><tr><th>Name</th><td>' . $e(($c['child']['first_name'] ?? '') . ' ' . ($c['child']['last_name'] ?? '')) . '</td></tr><tr><th>Geburtsdatum</th><td>' . Pdf::date($c['child']['birth_date'] ?? null) . '</td></tr></table>';
        $html .= '<h2>2. Sorgeberechtigte</h2><table><tr><th>Name</th><th>Beziehung</th><th>Anschrift</th></tr>';
        foreach ($guardians as $g) {
            $html .= '<tr><td>' . $e($g['first_name'] . ' ' . $g['last_name']) . '</td><td>' . $e(ucfirst((string) $g['relation'])) . '</td><td>' . $e($g['street'] . ', ' . $g['zip'] . ' ' . $g['city']) . '</td></tr>';
        }
        $html .= '</table><h2>3. Betreuungsumfang</h2><table><tr><th>Beginn</th><td>' . Pdf::date($c['start_date']) . '</td></tr><tr><th>Ende</th><td>' . ($c['end_date'] ? Pdf::date($c['end_date']) : 'unbefristet bis zum Schuleintritt') . '</td></tr>';
        if ($schedule !== null) {
            $html .= '<tr><th>Wochenstunden</th><td>' . $e($schedule['weekly_hours']) . ' Stunden</td></tr><tr><th>Betreuungszeit</th><td>Montag bis Freitag, ' . $e($schedule['daily_start']) . ' – ' . $e($schedule['daily_end']) . ' Uhr</td></tr>';
        }
        $html .= '<tr><th>Mittagsverpflegung</th><td>' . ($c['meals_included'] ? 'ja, Abrechnung nach Bestellung' : 'nein') . '</td></tr></table>';
        if ($c['settling_period'] !== null) {
            $html .= '<h2>4. Eingewöhnung</h2><p>Die Eingewöhnung erfolgt nach dem ' . $e(ucfirst((string) $c['settling_period']['model'])) . ' Modell vom ' . Pdf::date($c['settling_period']['start_date']) . ' bis voraussichtlich ' . Pdf::date($c['settling_period']['end_date']) . '.</p>';
        }
        $html .= '<h2>5. Elternbeitrag</h2><p>Der Elternbeitrag richtet sich nach der jeweils gültigen Beitragstabelle des Trägers, der gebuchten Betreuungszeit und der festgesetzten Einkommensstufe. Er wird monatlich per SEPA-Lastschrift eingezogen.</p>';
        $html .= '<div class="box">Hinweis: Dieses Dokument wurde mit fiktiven Demodaten erzeugt und ist kein rechtsgültiger Vertrag.</div>';
        $html .= '<table class="sign"><tr><td>Ort, Datum, Träger</td><td style="width:10%;border:none"></td><td>Ort, Datum, Sorgeberechtigte</td></tr></table>';
        $this->audit->log('contract.pdf_downloaded', 'contract', $id, (int) $c['facility_id']);

        return $this->pdf->render('Betreuungsvertrag ' . $c['contract_no'], $html);
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id, string $permission): array
    {
        $row = $this->db->one('SELECT * FROM care_contracts WHERE id = ?', [$id]);
        if ($row === null) {
            throw ApiException::forbidden();
        }
        $this->policy->requireFacility($user, $permission, (int) $row['facility_id']);

        return $row;
    }

    private function assertHours(int $hours): void
    {
        if (!in_array($hours, self::HOURS, true)) {
            throw ApiException::validation(['weekly_hours' => ['Erlaubt sind 25, 35 oder 45 Wochenstunden.']]);
        }
    }

    private function nextNumber(int $facilityId, string $startDate): string
    {
        $year = substr($startDate, 0, 4);
        $count = (int) $this->db->value('SELECT COUNT(*) FROM care_contracts WHERE facility_id = ?', [$facilityId]);

        return sprintf('BV-%s-%02d-%04d', $year, $facilityId, $count + 1);
    }

    public static function defaultEnd(int $hours): string
    {
        return match ($hours) {
            25 => '13:00',
            35 => '15:00',
            default => '17:00',
        };
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public static function castRow(array $row): array
    {
        foreach (['id', 'child_id', 'facility_id', 'weekly_hours'] as $k) {
            if (isset($row[$k])) {
                $row[$k] = (int) $row[$k];
            }
        }
        if (isset($row['meals_included'])) {
            $row['meals_included'] = (int) $row['meals_included'] === 1;
        }
        unset($row['created_at'], $row['updated_at']);

        return $row;
    }
}
