<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Parent;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Modules\Attendance\AttendanceService;
use KitaPlus\Modules\Children\ChildService;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Parent app endpoints. Every query is limited to the user's own children.
 */
final class ParentController extends Controller
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly ChildService $children,
        private readonly AttendanceService $attendance,
        private readonly Clock $clock,
    ) {}

    public function overview(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'parent.portal');
        $today = $this->clock->today();
        $children = [];
        foreach ($this->policy->ownChildIds($user) as $id) {
            $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$id]);
            if ($child === null) {
                continue;
            }
            $base = $this->children->base($child);
            $record = $this->db->one('SELECT a.status, a.check_in_at, a.check_out_at, pl.picked_up_by_name FROM attendance_records a LEFT JOIN pickup_logs pl ON pl.attendance_id = a.id WHERE a.child_id = ? AND a.day = ?', [$id, $today]);
            $notice = $this->db->one('SELECT reason, date_to FROM absence_notices WHERE child_id = ? AND date_from <= ? AND date_to >= ? LIMIT 1', [$id, $today, $today]);
            $meal = $this->db->value('SELECT status FROM meal_orders WHERE child_id = ? AND day = ?', [$id, $today]);
            $base['today'] = [
                'state' => match (true) {
                    $record !== null && $record['check_out_at'] !== null => 'picked_up',
                    $record !== null && $record['status'] === 'present' => 'present',
                    $record !== null || $notice !== null => 'absent',
                    default => 'expected',
                },
                'check_in_at' => $record['check_in_at'] ?? null,
                'check_out_at' => $record['check_out_at'] ?? null,
                'picked_up_by' => $record['picked_up_by_name'] ?? null,
                'absence' => $notice,
                'meal' => $meal,
            ];
            $children[] = $base;
        }
        $unreadMessages = (int) $this->db->value('SELECT COUNT(*) FROM message_recipients WHERE user_id = ? AND read_at IS NULL', [$user->id]);
        $unreadNotifications = (int) $this->db->value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [$user->id]);

        return $this->ok($response, [
            'children' => $children,
            'unread_messages' => $unreadMessages,
            'unread_notifications' => $unreadNotifications,
        ]);
    }

    /** @param array<string, string> $args */
    public function child(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $id = $this->id($args);
        $this->policy->require($user, 'parent.portal');
        if (!$this->policy->isGuardianOf($user, $id)) {
            throw ApiException::forbidden();
        }
        $child = $this->db->one('SELECT * FROM children WHERE id = ?', [$id]) ?? throw ApiException::forbidden();
        $result = $this->children->base($child);
        $result['guardians'] = $this->children->guardians($id);
        $result['pickup_persons'] = $this->children->pickupPersons($id);
        $result['emergency_contacts'] = $this->children->emergencyContacts($id);
        $result['health'] = $this->children->health($user, $id, true);
        $result['vaccination'] = $this->children->vaccination($id);
        $result['contract'] = $this->db->one(
            "SELECT cc.contract_no, cc.start_date, cc.end_date, bs.weekly_hours, bs.daily_start, bs.daily_end FROM care_contracts cc LEFT JOIN booking_schedules bs ON bs.contract_id = cc.id AND bs.valid_to IS NULL WHERE cc.child_id = ? AND cc.status = 'active' LIMIT 1",
            [$id],
        );
        $result['attendance'] = $this->attendance->historyRows($id, (new \DateTimeImmutable($this->clock->today()))->modify('-30 days')->format('Y-m-d'), $this->clock->today());

        return $this->ok($response, $result);
    }
}
