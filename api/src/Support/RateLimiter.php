<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use KitaPlus\Infrastructure\Database\Database;

/**
 * Fixed-window rate limiter stored in the database so it works across
 * PHP workers without Redis.
 */
final class RateLimiter
{
    public function __construct(private readonly Database $db, private readonly Clock $clock, private readonly bool $enabled = true) {}

    /** @return int seconds to wait, 0 when the hit is allowed */
    public function hit(string $bucket, int $max, int $windowSeconds): int
    {
        if (!$this->enabled) {
            return 0;
        }
        $bucket = hash('sha256', $bucket);
        $now = $this->clock->now()->getTimestamp();

        return $this->db->transaction(function () use ($bucket, $max, $windowSeconds, $now): int {
            $row = $this->db->one('SELECT * FROM rate_limits WHERE bucket = ?', [$bucket]);
            $start = $row === null ? 0 : (int) strtotime((string) $row['window_start'] . ' UTC');
            if ($row === null || $start + $windowSeconds <= $now) {
                if ($row === null) {
                    $this->db->insert('rate_limits', ['bucket' => $bucket, 'hits' => 1, 'window_start' => gmdate('Y-m-d H:i:s', $now)]);
                } else {
                    $this->db->update('rate_limits', ['hits' => 1, 'window_start' => gmdate('Y-m-d H:i:s', $now)], ['bucket' => $bucket]);
                }

                return 0;
            }
            if ((int) $row['hits'] >= $max) {
                return max(1, $start + $windowSeconds - $now);
            }
            $this->db->execute('UPDATE rate_limits SET hits = hits + 1 WHERE bucket = ?', [$bucket]);

            return 0;
        });
    }
}
