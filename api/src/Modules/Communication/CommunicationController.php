<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Communication;

use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class CommunicationController extends Controller
{
    public function __construct(
        private readonly MessageService $messages,
        private readonly AnnouncementService $announcements,
        private readonly Database $db,
        private readonly Clock $clock,
    ) {}

    public function threads(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $box = $this->query($request, 'box', 'inbox') === 'sent' ? 'sent' : 'inbox';

        return $this->ok($response, $this->messages->threads($this->user($request), $box));
    }

    /** @param array<string, string> $args */
    public function thread(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->messages->thread($this->user($request), $this->id($args)));
    }

    public function send(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'child_id' => 'required|int',
            'subject' => 'required|string|max:150',
            'body' => 'required|string|max:5000',
        ]);

        return $this->created($response, $this->messages->send($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function reply(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['body' => 'required|string|max:5000']);

        return $this->created($response, $this->messages->reply($this->user($request), $this->id($args), (string) $data['body']));
    }

    /** @param array<string, string> $args */
    public function markRead(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->messages->markRead($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    public function recipients(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $childId = $this->queryInt($request, 'child_id') ?? 0;

        return $this->ok($response, $this->messages->recipientsFor($this->user($request), $childId));
    }

    public function announcements(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->announcements->list($this->user($request), $this->facilityId($request)));
    }

    public function publish(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'group_id' => 'int',
            'title' => 'required|string|max:150',
            'body' => 'required|string|max:5000',
            'requires_read_receipt' => 'bool',
        ]);

        return $this->created($response, $this->announcements->publish($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function announcementRead(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->announcements->markRead($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function receipts(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->announcements->receipts($this->user($request), $this->id($args)));
    }

    public function notifications(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $rows = $this->db->all('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50', [$user->id]);
        $unread = (int) $this->db->value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL', [$user->id]);
        $messagesUnread = (int) $this->db->value('SELECT COUNT(*) FROM message_recipients WHERE user_id = ? AND read_at IS NULL', [$user->id]);

        return $this->json($response, [
            'data' => array_map(static fn(array $r): array => ['id' => (int) $r['id']] + $r, $rows),
            'meta' => ['unread' => $unread, 'messages_unread' => $messagesUnread],
        ]);
    }

    /** @param array<string, string> $args */
    public function notificationRead(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->db->execute('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [$this->clock->stamp(), $this->id($args), $this->user($request)->id]);

        return $this->noContent($response);
    }

    public function notificationsReadAll(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->db->execute('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [$this->clock->stamp(), $this->user($request)->id]);

        return $this->noContent($response);
    }
}
