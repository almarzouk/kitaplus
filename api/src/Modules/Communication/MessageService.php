<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Communication;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Auth\Role;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;

/**
 * Direct messages between staff and the guardians of one child. Every
 * thread is bound to a child, which defines who may take part.
 */
final class MessageService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
    ) {}

    /** @return list<array<string, mixed>> */
    public function threads(CurrentUser $user, string $box): array
    {
        $this->policy->require($user, 'messages.use');
        $condition = $box === 'sent'
            ? 'm.sender_id = ?'
            : 'EXISTS (SELECT 1 FROM message_recipients r WHERE r.message_id = m.id AND r.user_id = ?)
               OR EXISTS (SELECT 1 FROM messages rep JOIN message_recipients rr ON rr.message_id = rep.id WHERE rep.parent_id = m.id AND rr.user_id = ?)';
        $params = $box === 'sent' ? [$user->id] : [$user->id, $user->id];
        $rows = $this->db->all(
            "SELECT m.id, m.subject, m.created_at, m.child_id, c.first_name AS child_first_name, c.last_name AS child_last_name,
                u.first_name AS sender_first_name, u.last_name AS sender_last_name, m.sender_id,
                (SELECT MAX(x.created_at) FROM messages x WHERE x.parent_id = m.id) AS last_reply_at,
                (SELECT COUNT(*) FROM messages x WHERE x.parent_id = m.id) AS reply_count,
                (SELECT COUNT(*) FROM message_recipients r2 JOIN messages m2 ON m2.id = r2.message_id
                    WHERE (m2.id = m.id OR m2.parent_id = m.id) AND r2.user_id = ? AND r2.read_at IS NULL) AS unread
             FROM messages m JOIN users u ON u.id = m.sender_id LEFT JOIN children c ON c.id = m.child_id
             WHERE m.parent_id IS NULL AND ({$condition})
             ORDER BY COALESCE((SELECT MAX(x.created_at) FROM messages x WHERE x.parent_id = m.id), m.created_at) DESC LIMIT 200",
            array_merge([$user->id], $params),
        );

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'subject' => $r['subject'],
            'child' => $r['child_id'] === null ? null : ['id' => (int) $r['child_id'], 'name' => $r['child_first_name'] . ' ' . $r['child_last_name']],
            'sender' => $r['sender_first_name'] . ' ' . $r['sender_last_name'],
            'is_mine' => (int) $r['sender_id'] === $user->id,
            'created_at' => $r['created_at'],
            'last_activity_at' => $r['last_reply_at'] ?? $r['created_at'],
            'reply_count' => (int) $r['reply_count'],
            'unread' => (int) $r['unread'],
        ], $rows);
    }

    /** @return array<string, mixed> */
    public function thread(CurrentUser $user, int $id): array
    {
        $root = $this->loadRoot($user, $id);
        $messages = $this->db->all(
            'SELECT m.id, m.body, m.created_at, m.sender_id, u.first_name, u.last_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ? OR m.parent_id = ? ORDER BY m.created_at, m.id',
            [$id, $id],
        );
        $participants = $this->participants($id);
        $receipts = [];
        [$in, $params] = Database::in('mr.message_id', array_map(static fn(array $m): int => (int) $m['id'], $messages));
        foreach ($this->db->all("SELECT mr.message_id, mr.read_at, u.first_name, u.last_name FROM message_recipients mr JOIN users u ON u.id = mr.user_id WHERE {$in} AND mr.read_at IS NOT NULL ORDER BY mr.read_at", $params) as $r) {
            $receipts[(int) $r['message_id']][] = ['name' => $r['first_name'] . ' ' . $r['last_name'], 'read_at' => $r['read_at']];
        }
        $child = $root['child_id'] === null ? null : $this->db->one('SELECT id, first_name, last_name FROM children WHERE id = ?', [$root['child_id']]);

        return [
            'id' => (int) $root['id'],
            'subject' => $root['subject'],
            'child' => $child === null ? null : ['id' => (int) $child['id'], 'name' => $child['first_name'] . ' ' . $child['last_name']],
            'participants' => $participants,
            'messages' => array_map(static fn(array $m): array => [
                'id' => (int) $m['id'],
                'body' => $m['body'],
                'created_at' => $m['created_at'],
                'sender' => $m['first_name'] . ' ' . $m['last_name'],
                'is_mine' => (int) $m['sender_id'] === $user->id,
                // Read receipts are shown to the sender only.
                'read_by' => (int) $m['sender_id'] === $user->id ? ($receipts[(int) $m['id']] ?? []) : null,
            ], $messages),
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function send(CurrentUser $user, array $data): array
    {
        $this->policy->require($user, 'messages.use');
        $childId = (int) $data['child_id'];
        $recipients = $this->recipientsFor($user, $childId);
        if ($recipients === []) {
            throw ApiException::businessRule('Für dieses Kind gibt es keine erreichbaren Empfänger.');
        }
        $facilityId = (int) $this->db->value('SELECT facility_id FROM children WHERE id = ?', [$childId]);
        $id = $this->db->transaction(function () use ($user, $data, $childId, $recipients, $facilityId): int {
            $id = $this->db->insert('messages', [
                'facility_id' => $facilityId,
                'sender_id' => $user->id,
                'child_id' => $childId,
                'subject' => $data['subject'],
                'body' => $data['body'],
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->insertMany('message_recipients', array_map(static fn(array $r): array => ['message_id' => $id, 'user_id' => $r['id'], 'read_at' => null], $recipients));
            $this->notifier->toUsers(array_map(static fn(array $r): int => $r['id'], $recipients), 'message', 'Neue Nachricht: ' . $data['subject'], null, '/nachrichten/' . $id);

            return $id;
        });
        $this->audit->log('message.sent', 'message', $id, $facilityId);

        return $this->thread($user, $id);
    }

    /** @return array<string, mixed> */
    public function reply(CurrentUser $user, int $rootId, string $body): array
    {
        $root = $this->loadRoot($user, $rootId);
        $participants = array_values(array_filter($this->participants($rootId), static fn(array $p): bool => $p['id'] !== $user->id));
        $this->db->transaction(function () use ($user, $root, $body, $participants): void {
            $id = $this->db->insert('messages', [
                'facility_id' => $root['facility_id'],
                'sender_id' => $user->id,
                'child_id' => $root['child_id'],
                'parent_id' => $root['id'],
                'subject' => 'Re: ' . $root['subject'],
                'body' => $body,
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->insertMany('message_recipients', array_map(static fn(array $p): array => ['message_id' => $id, 'user_id' => $p['id'], 'read_at' => null], $participants));
            $this->notifier->toUsers(array_map(static fn(array $p): int => $p['id'], $participants), 'message', 'Antwort: ' . $root['subject'], null, '/nachrichten/' . $root['id']);
        });

        return $this->thread($user, $rootId);
    }

    public function markRead(CurrentUser $user, int $rootId): void
    {
        $this->loadRoot($user, $rootId);
        $this->db->execute(
            'UPDATE message_recipients SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND message_id IN (SELECT id FROM messages WHERE id = ? OR parent_id = ?)',
            [$this->clock->stamp(), $user->id, $rootId, $rootId],
        );
    }

    /**
     * Staff write to the child's guardians; guardians write to the child's
     * group educators and the facility's Leitung.
     *
     * @return list<array{id: int, name: string, role: string}>
     */
    public function recipientsFor(CurrentUser $user, int $childId): array
    {
        if ($user->can('parent.portal') && $this->policy->isGuardianOf($user, $childId)) {
            $child = $this->db->one('SELECT facility_id FROM children WHERE id = ?', [$childId]) ?? throw ApiException::forbidden();
            $today = $this->clock->today();
            $rows = $this->db->all(
                "SELECT DISTINCT u.id, u.first_name, u.last_name, 'erzieher' AS role FROM group_assignments ga JOIN staff s ON s.group_id = ga.group_id JOIN users u ON u.id = s.user_id
                 WHERE ga.child_id = ? AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) AND u.is_active = 1
                 UNION
                 SELECT DISTINCT u.id, u.first_name, u.last_name, 'leitung' AS role FROM user_facility_roles ufr JOIN roles r ON r.id = ufr.role_id JOIN users u ON u.id = ufr.user_id
                 WHERE r.slug = ? AND ufr.facility_id = ? AND u.is_active = 1",
                [$childId, $today, $today, Role::LEITUNG, $child['facility_id']],
            );
        } else {
            $this->policy->child($user, $childId, 'messages.use');
            $rows = $this->db->all(
                "SELECT DISTINCT u.id, u.first_name, u.last_name, 'eltern' AS role FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id JOIN users u ON u.id = g.user_id
                 WHERE cg.child_id = ? AND u.is_active = 1",
                [$childId],
            );
        }

        return array_values(array_map(static fn(array $r): array => ['id' => (int) $r['id'], 'name' => $r['first_name'] . ' ' . $r['last_name'], 'role' => (string) $r['role']], array_filter($rows, static fn(array $r): bool => (int) $r['id'] !== $user->id)));
    }

    /** @return array<string, mixed> */
    private function loadRoot(CurrentUser $user, int $id): array
    {
        $root = $this->db->one('SELECT * FROM messages WHERE id = ? AND parent_id IS NULL', [$id]);
        if ($root === null) {
            throw ApiException::forbidden();
        }
        $isParticipant = (int) $root['sender_id'] === $user->id
            || $this->db->value('SELECT 1 FROM message_recipients WHERE message_id = ? AND user_id = ?', [$id, $user->id]) !== null;
        if (!$isParticipant) {
            throw ApiException::forbidden();
        }

        return $root;
    }

    /** @return list<array{id: int, name: string}> */
    private function participants(int $rootId): array
    {
        $rows = $this->db->all(
            'SELECT DISTINCT u.id, u.first_name, u.last_name FROM users u WHERE u.id IN (SELECT sender_id FROM messages WHERE id = ?) OR u.id IN (SELECT user_id FROM message_recipients WHERE message_id = ?) ORDER BY u.last_name',
            [$rootId, $rootId],
        );

        return array_map(static fn(array $r): array => ['id' => (int) $r['id'], 'name' => $r['first_name'] . ' ' . $r['last_name']], $rows);
    }
}
