<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use KitaPlus\Infrastructure\Database\Database;

/**
 * Append-only audit trail for sensitive operations.
 */
final class Audit
{
    private ?int $actorId = null;
    private ?string $ip = null;

    public function __construct(private readonly Database $db, private readonly Clock $clock) {}

    public function setContext(?int $actorId, ?string $ip): void
    {
        $this->actorId = $actorId;
        $this->ip = $ip;
    }

    /** @param array<string, mixed> $details */
    public function log(string $action, string $entityType, ?int $entityId, ?int $facilityId = null, array $details = [], ?int $actorId = null): void
    {
        // The IP only goes into the truncated ip column, never in full into details.
        $ip = $details['ip'] ?? $this->ip;
        unset($details['ip']);
        $this->db->insert('audit_events', [
            'user_id' => $actorId ?? $this->actorId,
            'facility_id' => $facilityId,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'details' => $details === [] ? null : json_encode($details, JSON_UNESCAPED_UNICODE),
            'ip' => self::anonymizeIp($ip),
            'created_at' => $this->clock->stamp(),
        ]);
    }

    /** Stores IPs truncated (last octet / last 80 bits removed) per DSGVO. */
    public static function anonymizeIp(mixed $ip): ?string
    {
        if (!is_string($ip) || $ip === '') {
            return null;
        }
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false) {
            return (string) preg_replace('/\.\d+$/', '.0', $ip);
        }
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false) {
            $bin = (string) inet_pton($ip);

            return (string) inet_ntop(substr($bin, 0, 6) . str_repeat("\0", 10));
        }

        return null;
    }
}
