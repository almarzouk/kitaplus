<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use KitaPlus\Infrastructure\Database\Database;

/**
 * In-app notifications. E-mail delivery is queued as a job so requests
 * never wait on SMTP.
 */
final class Notifier
{
    public function __construct(private readonly Database $db, private readonly Clock $clock) {}

    public function toUser(int $userId, string $type, string $title, ?string $body = null, ?string $link = null): void
    {
        $this->db->insert('notifications', [
            'user_id' => $userId,
            'type' => $type,
            'title' => mb_substr($title, 0, 191),
            'body' => $body,
            'link' => $link,
            'created_at' => $this->clock->stamp(),
        ]);
    }

    /** @param list<int> $userIds */
    public function toUsers(array $userIds, string $type, string $title, ?string $body = null, ?string $link = null): void
    {
        $rows = [];
        foreach (array_unique($userIds) as $id) {
            $rows[] = ['user_id' => $id, 'type' => $type, 'title' => mb_substr($title, 0, 191), 'body' => $body, 'link' => $link, 'read_at' => null, 'created_at' => $this->clock->stamp()];
        }
        $this->db->insertMany('notifications', $rows);
    }

    /** Educators of the child's current group. */
    public function toGroupStaff(int $childId, string $type, string $title, ?string $body = null, ?string $link = null): void
    {
        $today = $this->clock->today();
        $users = array_map('intval', array_column($this->db->all(
            'SELECT s.user_id FROM group_assignments ga JOIN staff s ON s.group_id = ga.group_id
             WHERE ga.child_id = ? AND ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) AND s.user_id IS NOT NULL',
            [$childId, $today, $today],
        ), 'user_id'));
        $this->toUsers($users, $type, $title, $body, $link);
    }

    /**
     * Login accounts of the guardians of the given children.
     *
     * @param list<int> $childIds
     * @return list<int>
     */
    public function guardianUserIds(array $childIds): array
    {
        if ($childIds === []) {
            return [];
        }
        [$in, $params] = Database::in('cg.child_id', $childIds);

        return array_values(array_unique(array_map('intval', array_column($this->db->all(
            "SELECT DISTINCT g.user_id FROM child_guardians cg JOIN guardians g ON g.id = cg.guardian_id WHERE {$in} AND g.user_id IS NOT NULL",
            $params,
        ), 'user_id'))));
    }

    public function queueEmail(int $userId, string $subject, string $template): void
    {
        $this->db->insert('jobs', [
            'type' => 'send_email',
            'payload' => json_encode(['user_id' => $userId, 'subject' => $subject, 'template' => $template], JSON_UNESCAPED_UNICODE),
            'run_after' => $this->clock->stamp(),
            'created_at' => $this->clock->stamp(),
        ]);
    }
}
