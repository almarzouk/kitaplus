<?php

declare(strict_types=1);

namespace KitaPlus\Support;

/**
 * Structured JSON logs to stderr (collected by Docker). Never logs request
 * bodies, tokens or personal data.
 */
final class Logger
{
    public function __construct(private readonly string $stream = 'php://stderr', private readonly bool $enabled = true) {}

    /** @param array<string, mixed> $context */
    public function info(string $message, array $context = []): void
    {
        $this->write('info', $message, $context);
    }

    /** @param array<string, mixed> $context */
    public function error(string $message, array $context = []): void
    {
        $this->write('error', $message, $context);
    }

    /** @param array<string, mixed> $context */
    private function write(string $level, string $message, array $context): void
    {
        if (!$this->enabled) {
            return;
        }
        $line = json_encode(['ts' => gmdate('c'), 'level' => $level, 'msg' => $message] + $context, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        file_put_contents($this->stream, $line . "\n", FILE_APPEND);
    }
}
