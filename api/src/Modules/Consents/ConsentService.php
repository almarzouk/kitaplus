<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Consents;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Notifier;
use KitaPlus\Support\ParentScope;

/**
 * Digital consent forms (excursions, photos). Each answer is per child and
 * given by a guardian account; the form shows who has not answered yet.
 */
final class ConsentService
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
        private readonly Notifier $notifier,
        private readonly ParentScope $parentScope,
    ) {}

    /** @return list<array<string, mixed>> */
    public function list(CurrentUser $user, ?int $facilityId): array
    {
        if ($user->isStaff()) {
            $facilities = $this->policy->facilities($user, 'consents.read', $facilityId);
            [$where, $params] = Database::in('cf.facility_id', $facilities);
        } else {
            $this->policy->require($user, 'parent.portal');
            [$where, $params] = $this->parentScope->condition($user, 'cf');
        }
        $forms = $this->db->all(
            "SELECT cf.*, g.name AS group_name, f.short_name AS facility FROM consent_forms cf JOIN facilities f ON f.id = cf.facility_id LEFT JOIN kita_groups g ON g.id = cf.group_id
             WHERE {$where} ORDER BY cf.due_date DESC LIMIT 100",
            $params,
        );
        $result = [];
        foreach ($forms as $form) {
            if ($user->isStaff() && $form['group_id'] !== null && $user->isGroupScopedIn((int) $form['facility_id']) && !in_array((int) $form['group_id'], $user->groupIds, true)) {
                continue;
            }
            $item = $this->present($form);
            if ($user->isStaff()) {
                $statuses = $this->statusList($form);
                $item['stats'] = [
                    'total' => count($statuses),
                    'yes' => count(array_filter($statuses, static fn(array $s): bool => $s['answer'] === 'yes')),
                    'no' => count(array_filter($statuses, static fn(array $s): bool => $s['answer'] === 'no')),
                    'missing' => count(array_filter($statuses, static fn(array $s): bool => $s['answer'] === null)),
                ];
            } else {
                $item['my_children'] = $this->ownChildrenStatus($user, $form);
            }
            $result[] = $item;
        }

        return $result;
    }

    /** @return array<string, mixed> */
    public function show(CurrentUser $user, int $id): array
    {
        $form = $this->load($user, $id);
        $item = $this->present($form);
        if ($user->isStaff()) {
            $item['children'] = $this->statusList($form);
        } else {
            $item['my_children'] = $this->ownChildrenStatus($user, $form);
        }

        return $item;
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function create(CurrentUser $user, array $data): array
    {
        $facilityId = (int) $data['facility_id'];
        $this->policy->requireFacility($user, 'consents.write', $facilityId);
        if (isset($data['group_id'])) {
            $group = $this->policy->group($user, (int) $data['group_id']);
            if ((int) $group['facility_id'] !== $facilityId) {
                throw ApiException::businessRule('Die Gruppe gehört zu einer anderen Einrichtung.');
            }
        }
        if ((string) $data['due_date'] < $this->clock->today()) {
            throw ApiException::validation(['due_date' => ['Die Frist liegt in der Vergangenheit.']]);
        }
        $id = $this->db->insert('consent_forms', [
            'facility_id' => $facilityId,
            'group_id' => $data['group_id'] ?? null,
            'author_id' => $user->id,
            'kind' => $data['kind'],
            'title' => $data['title'],
            'description' => $data['description'],
            'event_date' => $data['event_date'] ?? null,
            'due_date' => $data['due_date'],
            'created_at' => $this->clock->stamp(),
        ]);
        $form = $this->db->one('SELECT * FROM consent_forms WHERE id = ?', [$id]) ?? [];
        $children = array_map(static fn(array $s): int => $s['child_id'], $this->statusList($form));
        $this->notifier->toUsers($this->notifier->guardianUserIds($children), 'consent', 'Einverständnis erbeten: ' . $data['title'], 'Bitte bis ' . $data['due_date'] . ' beantworten.', '/eltern/einverstaendnisse');
        $this->audit->log('consent.created', 'consent_form', $id, $facilityId);

        return $this->show($user, $id);
    }

    /** @return array<string, mixed> */
    public function respond(CurrentUser $user, int $formId, int $childId, string $answer, ?string $comment): array
    {
        $this->policy->require($user, 'parent.portal');
        if (!$this->policy->isGuardianOf($user, $childId)) {
            throw ApiException::forbidden();
        }
        $form = $this->load($user, $formId);
        if (!in_array($childId, array_map(static fn(array $s): int => $s['child_id'], $this->statusList($form)), true)) {
            throw ApiException::forbidden('Diese Anfrage betrifft Ihr Kind nicht.');
        }
        if ((string) $form['due_date'] < $this->clock->today()) {
            throw ApiException::businessRule('Die Frist für diese Anfrage ist abgelaufen.');
        }
        $existing = $this->db->one('SELECT id FROM consent_responses WHERE consent_form_id = ? AND child_id = ?', [$formId, $childId]);
        $values = ['guardian_user_id' => $user->id, 'answer' => $answer, 'comment' => $comment, 'answered_at' => $this->clock->stamp()];
        if ($existing === null) {
            $this->db->insert('consent_responses', $values + ['consent_form_id' => $formId, 'child_id' => $childId]);
        } else {
            $this->db->update('consent_responses', $values, ['id' => $existing['id']]);
        }
        if ($form['kind'] === 'foto') {
            $this->db->update('children', ['photo_consent' => $answer === 'yes'], ['id' => $childId]);
        }
        $this->audit->log('consent.answered', 'consent_form', $formId, (int) $form['facility_id'], ['child_id' => $childId, 'answer' => $answer]);

        return $this->show($user, $formId);
    }

    /** @return list<array<string, mixed>> */
    public function missing(CurrentUser $user, int $id): array
    {
        $form = $this->load($user, $id);
        $this->policy->require($user, 'consents.read');

        return array_values(array_filter($this->statusList($form), static fn(array $s): bool => $s['answer'] === null));
    }

    /** Reminds guardians who have not answered; used by the nightly job. */
    public function sendReminders(): int
    {
        $today = $this->clock->today();
        $sent = 0;
        foreach ($this->db->all('SELECT * FROM consent_forms WHERE due_date >= ?', [$today]) as $form) {
            $missing = array_map(static fn(array $s): int => $s['child_id'], array_filter($this->statusList($form), static fn(array $s): bool => $s['answer'] === null));
            $users = $this->notifier->guardianUserIds(array_values($missing));
            $this->notifier->toUsers($users, 'consent_reminder', 'Erinnerung: ' . $form['title'], 'Frist: ' . $form['due_date'], '/eltern/einverstaendnisse');
            $sent += count($users);
        }

        return $sent;
    }

    /**
     * @param array<string, mixed> $form
     * @return list<array{child_id: int, name: string, group: string|null, answer: string|null, comment: string|null, answered_at: string|null}>
     */
    private function statusList(array $form): array
    {
        $day = $this->clock->today();
        $params = [$form['id'], $day, $day, $form['facility_id']];
        $groupFilter = '';
        if ($form['group_id'] !== null) {
            $groupFilter = ' AND ga.group_id = ?';
            $params[] = $form['group_id'];
        }
        $rows = $this->db->all(
            "SELECT c.id, c.first_name, c.last_name, g.name AS group_name, r.answer, r.comment, r.answered_at
             FROM children c
             JOIN group_assignments ga ON ga.child_id = c.id
             JOIN kita_groups g ON g.id = ga.group_id
             LEFT JOIN consent_responses r ON r.child_id = c.id AND r.consent_form_id = ?
             WHERE ga.valid_from <= ? AND (ga.valid_to IS NULL OR ga.valid_to >= ?) AND c.status = 'active' AND c.facility_id = ?{$groupFilter}
             ORDER BY g.name, c.last_name, c.first_name",
            $params,
        );

        return array_map(static fn(array $r): array => [
            'child_id' => (int) $r['id'],
            'name' => $r['first_name'] . ' ' . $r['last_name'],
            'group' => $r['group_name'],
            'answer' => $r['answer'],
            'comment' => $r['comment'],
            'answered_at' => $r['answered_at'],
        ], $rows);
    }

    /**
     * @param array<string, mixed> $form
     * @return list<array<string, mixed>>
     */
    private function ownChildrenStatus(CurrentUser $user, array $form): array
    {
        $own = $this->policy->ownChildIds($user);

        return array_values(array_filter($this->statusList($form), static fn(array $s): bool => in_array($s['child_id'], $own, true)));
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id): array
    {
        $form = $this->db->one('SELECT cf.*, g.name AS group_name, f.short_name AS facility FROM consent_forms cf JOIN facilities f ON f.id = cf.facility_id LEFT JOIN kita_groups g ON g.id = cf.group_id WHERE cf.id = ?', [$id]);
        if ($form === null) {
            throw ApiException::forbidden();
        }
        if ($user->isStaff()) {
            $this->policy->requireFacility($user, 'consents.read', (int) $form['facility_id']);
            if ($form['group_id'] !== null && $user->isGroupScopedIn((int) $form['facility_id']) && !in_array((int) $form['group_id'], $user->groupIds, true)) {
                throw ApiException::forbidden();
            }
        } else {
            $scope = $this->parentScope->of($user);
            $visible = in_array((int) $form['facility_id'], $scope['facilities'], true)
                && ($form['group_id'] === null || in_array((int) $form['group_id'], $scope['groups'], true));
            if (!$visible) {
                throw ApiException::forbidden();
            }
        }

        return $form;
    }

    /**
     * @param array<string, mixed> $form
     * @return array<string, mixed>
     */
    private function present(array $form): array
    {
        return [
            'id' => (int) $form['id'],
            'facility_id' => (int) $form['facility_id'],
            'facility' => $form['facility'] ?? null,
            'group_id' => $form['group_id'] === null ? null : (int) $form['group_id'],
            'group' => $form['group_name'] ?? null,
            'kind' => $form['kind'],
            'title' => $form['title'],
            'description' => $form['description'],
            'event_date' => $form['event_date'],
            'due_date' => $form['due_date'],
            'is_open' => (string) $form['due_date'] >= $this->clock->today(),
            'created_at' => $form['created_at'],
        ];
    }
}
