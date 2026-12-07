<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Development;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

/**
 * Observations (internal), portfolio entries (optionally shared with the
 * parents) and parent meetings with protocols.
 */
final class DevelopmentService
{
    public const AREAS = ['sprache', 'motorik', 'sozial', 'kognitiv', 'kreativ', 'emotional'];

    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /** @return list<array<string, mixed>> */
    public function observations(CurrentUser $user, int $childId): array
    {
        $this->policy->child($user, $childId, 'development.read');

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'area' => $r['area'],
            'text' => $r['text'],
            'observed_on' => $r['observed_on'],
            'author' => $r['first_name'] . ' ' . $r['last_name'],
        ], $this->db->all('SELECT o.*, u.first_name, u.last_name FROM observations o JOIN users u ON u.id = o.author_id WHERE o.child_id = ? ORDER BY o.observed_on DESC, o.id DESC', [$childId]));
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function addObservation(CurrentUser $user, array $data): array
    {
        $child = $this->policy->child($user, (int) $data['child_id'], 'development.write');
        $id = $this->db->insert('observations', [
            'child_id' => $child['id'],
            'author_id' => $user->id,
            'area' => $data['area'],
            'text' => $data['text'],
            'observed_on' => $data['observed_on'] ?? $this->clock->today(),
            'created_at' => $this->clock->stamp(),
        ]);
        $this->audit->log('observation.created', 'child', (int) $child['id'], (int) $child['facility_id']);

        return ['id' => $id];
    }

    /** @return list<array<string, mixed>> */
    public function portfolio(CurrentUser $user, int $childId): array
    {
        $sharedOnly = false;
        if ($user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId) && !$user->isStaff()) {
            $sharedOnly = true;
        } else {
            $this->policy->child($user, $childId, 'development.read');
        }
        $sql = 'SELECT p.*, u.first_name, u.last_name FROM portfolio_entries p JOIN users u ON u.id = p.author_id WHERE p.child_id = ?' . ($sharedOnly ? ' AND p.shared_with_parents = 1' : '') . ' ORDER BY p.entry_date DESC, p.id DESC';

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'title' => $r['title'],
            'text' => $r['text'],
            'entry_date' => $r['entry_date'],
            'shared_with_parents' => (int) $r['shared_with_parents'] === 1,
            'author' => $r['first_name'] . ' ' . $r['last_name'],
        ], $this->db->all($sql, [$childId]));
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function addPortfolio(CurrentUser $user, array $data): array
    {
        $child = $this->policy->child($user, (int) $data['child_id'], 'development.write');
        $id = $this->db->insert('portfolio_entries', [
            'child_id' => $child['id'],
            'author_id' => $user->id,
            'title' => $data['title'],
            'text' => $data['text'],
            'entry_date' => $data['entry_date'] ?? $this->clock->today(),
            'shared_with_parents' => (bool) ($data['shared_with_parents'] ?? false),
            'created_at' => $this->clock->stamp(),
        ]);
        if ((bool) ($data['shared_with_parents'] ?? false)) {
            $this->notifier->toUsers($this->notifier->guardianUserIds([(int) $child['id']]), 'portfolio', 'Neuer Portfolio-Eintrag: ' . $data['title'], null, '/eltern/kind/' . $child['id']);
        }
        $this->audit->log('portfolio.created', 'child', (int) $child['id'], (int) $child['facility_id']);

        return ['id' => $id];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function updatePortfolio(CurrentUser $user, int $id, array $data): array
    {
        $entry = $this->db->one('SELECT * FROM portfolio_entries WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        $this->policy->child($user, (int) $entry['child_id'], 'development.write');
        $fields = array_intersect_key($data, array_flip(['title', 'text', 'shared_with_parents']));
        if ($fields !== []) {
            $this->db->update('portfolio_entries', $fields, ['id' => $id]);
        }

        return ['id' => $id];
    }

    /** @return list<array<string, mixed>> */
    public function meetings(CurrentUser $user, ?int $facilityId, ?int $childId, bool $upcomingOnly): array
    {
        if ($childId !== null) {
            if ($user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId) && !$user->isStaff()) {
                $where = 'm.child_id = ?';
                $params = [$childId];
            } else {
                $this->policy->child($user, $childId, 'development.read');
                $where = 'm.child_id = ?';
                $params = [$childId];
            }
        } else {
            [$where, $params] = $this->policy->childScope($user, 'development.read', $facilityId);
        }
        if ($upcomingOnly) {
            $where .= " AND m.scheduled_at >= ? AND m.status = 'planned'";
            $params[] = $this->clock->stamp();
        }
        $isParent = !$user->isStaff();

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'child_id' => (int) $r['child_id'],
            'child' => $r['child_first'] . ' ' . $r['child_last'],
            'staff' => $r['first_name'] . ' ' . $r['last_name'],
            'scheduled_at' => $r['scheduled_at'],
            'status' => $r['status'],
            'agenda' => $r['agenda'],
            'protocol' => ($isParent && (int) $r['protocol_shared'] !== 1) ? null : $r['protocol'],
            'protocol_shared' => (int) $r['protocol_shared'] === 1,
        ], $this->db->all(
            "SELECT m.*, u.first_name, u.last_name, c.first_name AS child_first, c.last_name AS child_last FROM parent_meetings m JOIN users u ON u.id = m.staff_user_id JOIN children c ON c.id = m.child_id
             WHERE {$where} ORDER BY m.scheduled_at DESC LIMIT 200",
            $params,
        ));
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function scheduleMeeting(CurrentUser $user, array $data): array
    {
        $child = $this->policy->child($user, (int) $data['child_id'], 'development.write');
        $id = $this->db->insert('parent_meetings', [
            'child_id' => $child['id'],
            'staff_user_id' => $user->id,
            'scheduled_at' => Clock::berlinToUtc($data['date'] . ' ' . $data['time']),
            'agenda' => $data['agenda'] ?? null,
            'created_at' => $this->clock->stamp(),
        ]);
        $this->notifier->toUsers($this->notifier->guardianUserIds([(int) $child['id']]), 'meeting', 'Entwicklungsgespräch am ' . (new \DateTimeImmutable((string) $data['date']))->format('d.m.Y') . ' um ' . $data['time'] . ' Uhr', null, '/eltern/kind/' . $child['id']);
        $this->audit->log('meeting.scheduled', 'child', (int) $child['id'], (int) $child['facility_id']);

        return ['id' => $id];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function updateMeeting(CurrentUser $user, int $id, array $data): array
    {
        $meeting = $this->db->one('SELECT * FROM parent_meetings WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        $this->policy->child($user, (int) $meeting['child_id'], 'development.write');
        $fields = array_intersect_key($data, array_flip(['status', 'agenda', 'protocol', 'protocol_shared']));
        if ($fields !== []) {
            $this->db->update('parent_meetings', $fields + ['updated_at' => $this->clock->stamp()], ['id' => $id]);
            $this->audit->log('meeting.updated', 'child', (int) $meeting['child_id'], null, ['fields' => array_keys($fields)]);
        }

        return ['id' => $id];
    }
}
