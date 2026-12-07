<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Communication;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

/**
 * Notices to a whole facility or one group, with read receipts.
 */
final class AnnouncementService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(CurrentUser $user, ?int $facilityId): array
    {
        if ($user->isStaff()) {
            $facilities = $this->policy->facilities($user, 'announcements.read', $facilityId);
            [$in, $params] = Database::in('a.facility_id', $facilities);
            $where = $in;
        } else {
            [$where, $params] = $this->parentScope($user);
        }
        $rows = $this->db->all(
            "SELECT a.*, u.first_name, u.last_name, g.name AS group_name, f.short_name AS facility,
                (SELECT read_at FROM announcement_reads ar WHERE ar.announcement_id = a.id AND ar.user_id = ?) AS read_at,
                (SELECT COUNT(*) FROM announcement_reads ar2 WHERE ar2.announcement_id = a.id) AS read_count
             FROM announcements a JOIN users u ON u.id = a.author_id JOIN facilities f ON f.id = a.facility_id LEFT JOIN kita_groups g ON g.id = a.group_id
             WHERE {$where} ORDER BY a.published_at DESC LIMIT 100",
            array_merge([$user->id], $params),
        );

        return array_map(fn(array $r): array => [
            'id' => (int) $r['id'],
            'title' => $r['title'],
            'body' => $r['body'],
            'facility' => $r['facility'],
            'group' => $r['group_name'],
            'group_id' => $r['group_id'] === null ? null : (int) $r['group_id'],
            'author' => $r['first_name'] . ' ' . $r['last_name'],
            'published_at' => $r['published_at'],
            'requires_read_receipt' => (int) $r['requires_read_receipt'] === 1,
            'read_at' => $r['read_at'],
            'read_count' => $user->isStaff() ? (int) $r['read_count'] : null,
        ], $rows);
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function publish(CurrentUser $user, array $data): array
    {
        $facilityId = (int) $data['facility_id'];
        $this->policy->requireFacility($user, 'announcements.write', $facilityId);
        $groupId = isset($data['group_id']) ? (int) $data['group_id'] : null;
        if ($groupId !== null) {
            $group = $this->policy->group($user, $groupId, 'announcements.write');
            if ((int) $group['facility_id'] !== $facilityId) {
                throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
            }
        } elseif ($user->isGroupScopedIn($facilityId)) {
            throw ApiException::forbidden('Erzieher/innen können nur an die eigene Gruppe schreiben.');
        }
        $id = $this->db->insert('announcements', [
            'facility_id' => $facilityId,
            'group_id' => $groupId,
            'author_id' => $user->id,
            'title' => $data['title'],
            'body' => $data['body'],
            'requires_read_receipt' => (bool) ($data['requires_read_receipt'] ?? true),
            'published_at' => $this->clock->stamp(),
        ]);
        $this->notifier->toUsers($this->audienceUserIds($facilityId, $groupId), 'announcement', 'Neue Mitteilung: ' . $data['title'], null, '/eltern/mitteilungen');
        $this->audit->log('announcement.published', 'announcement', $id, $facilityId);

        return ['id' => $id];
    }

    public function markRead(CurrentUser $user, int $id): void
    {
        $this->assertVisible($user, $id);
        if ($this->db->value('SELECT 1 FROM announcement_reads WHERE announcement_id = ? AND user_id = ?', [$id, $user->id]) === null) {
            $this->db->insert('announcement_reads', ['announcement_id' => $id, 'user_id' => $user->id, 'read_at' => $this->clock->stamp()]);
        }
    }

    /**
     * Read receipts: which guardian accounts have (not) read it.
     *
     * @return array<string, mixed>
     */
    public function receipts(CurrentUser $user, int $id): array
    {
        $a = $this->db->one('SELECT * FROM announcements WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        $this->policy->requireFacility($user, 'announcements.read', (int) $a['facility_id']);
        if ($a['group_id'] !== null && $user->isGroupScopedIn((int) $a['facility_id']) && !in_array((int) $a['group_id'], $user->groupIds, true)) {
            throw ApiException::forbidden();
        }
        $audience = $this->audienceUserIds((int) $a['facility_id'], $a['group_id'] === null ? null : (int) $a['group_id']);
        if ($audience === []) {
            return ['read' => [], 'unread' => []];
        }
        [$in, $params] = Database::in('u.id', $audience);
        $rows = $this->db->all(
            "SELECT u.id, u.first_name, u.last_name, ar.read_at FROM users u LEFT JOIN announcement_reads ar ON ar.user_id = u.id AND ar.announcement_id = ? WHERE {$in} ORDER BY u.last_name",
            array_merge([$id], $params),
        );
        $read = [];
        $unread = [];
        foreach ($rows as $r) {
            $entry = ['id' => (int) $r['id'], 'name' => $r['first_name'] . ' ' . $r['last_name'], 'read_at' => $r['read_at']];
            if ($r['read_at'] === null) {
                $unread[] = $entry;
            } else {
                $read[] = $entry;
            }
        }

        return ['read' => $read, 'unread' => $unread];
    }

    /** @return list<int> */
    private function audienceUserIds(int $facilityId, ?int $groupId): array
    {
        $today = $this->clock->today();
        if ($groupId !== null) {
            $children = array_map('intval', array_column($this->db->all(
                'SELECT child_id FROM group_assignments WHERE group_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)',
                [$groupId, $today, $today],
            ), 'child_id'));
        } else {
            $children = array_map('intval', array_column($this->db->all("SELECT id FROM children WHERE facility_id = ? AND status = 'active'", [$facilityId]), 'id'));
        }

        return $this->notifier->guardianUserIds($children);
    }

    private function assertVisible(CurrentUser $user, int $id): void
    {
        $a = $this->db->one('SELECT * FROM announcements WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        if ($user->isStaff()) {
            $this->policy->requireFacility($user, 'announcements.read', (int) $a['facility_id']);

            return;
        }
        [$where, $params] = $this->parentScope($user);
        if ($this->db->value("SELECT 1 FROM announcements a WHERE a.id = ? AND ({$where})", array_merge([$id], $params)) === null) {
            throw ApiException::forbidden();
        }
    }

    /** @return array{0: string, 1: list<int|string>} */
    private function parentScope(CurrentUser $user): array
    {
        $this->policy->require($user, 'parent.portal');
        $children = $this->policy->ownChildIds($user);
        if ($children === []) {
            return ['1 = 0', []];
        }
        $today = $this->clock->today();
        [$inC, $pC] = Database::in('id', $children);
        $facilities = array_map('intval', array_column($this->db->all("SELECT DISTINCT facility_id FROM children WHERE {$inC}", $pC), 'facility_id'));
        [$inG, $pG] = Database::in('child_id', $children);
        $groups = array_map('intval', array_column($this->db->all("SELECT DISTINCT group_id FROM group_assignments WHERE {$inG} AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)", array_merge($pG, [$today, $today])), 'group_id'));
        [$inF, $pF] = Database::in('a.facility_id', $facilities);
        [$inGr, $pGr] = Database::in('a.group_id', $groups);

        return ["({$inF} AND (a.group_id IS NULL OR {$inGr}))", array_merge($pF, $pGr)];
    }
}
