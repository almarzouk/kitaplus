<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use RuntimeException;

/**
 * Typed access to environment configuration.
 *
 * Values come from the process environment, optionally pre-filled from a
 * .env file. Required values are validated once at boot so a misconfigured
 * container fails fast instead of serving requests with broken security.
 */
final class Config
{
    /** @param array<string, string> $values */
    private function __construct(private readonly array $values) {}

    public static function fromEnvironment(?string $envFile = null): self
    {
        $values = [];
        if ($envFile !== null && is_file($envFile)) {
            $values = self::parseEnvFile($envFile);
        }
        foreach (getenv() as $key => $value) {
            $values[$key] = $value;
        }

        $config = new self($values);
        $config->validate();

        return $config;
    }

    /** @param array<string, string> $values */
    public static function fromArray(array $values): self
    {
        $config = new self($values);
        $config->validate();

        return $config;
    }

    public function get(string $key, ?string $default = null): ?string
    {
        $value = $this->values[$key] ?? null;

        return ($value === null || $value === '') ? $default : $value;
    }

    public function require(string $key): string
    {
        $value = $this->get($key);
        if ($value === null) {
            throw new RuntimeException(sprintf('Missing required environment variable %s', $key));
        }

        return $value;
    }

    public function bool(string $key, bool $default = false): bool
    {
        $value = $this->get($key);
        if ($value === null) {
            return $default;
        }

        return in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true);
    }

    public function int(string $key, int $default): int
    {
        $value = $this->get($key);

        return $value === null ? $default : (int) $value;
    }

    public function env(): string
    {
        return $this->get('APP_ENV', 'production') ?? 'production';
    }

    public function isProduction(): bool
    {
        return $this->env() === 'production';
    }

    private function validate(): void
    {
        $driver = $this->get('DB_DRIVER', 'mysql');
        if (!in_array($driver, ['mysql', 'sqlite'], true)) {
            throw new RuntimeException('DB_DRIVER must be "mysql" or "sqlite"');
        }
        if ($driver === 'mysql') {
            foreach (['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'] as $key) {
                $this->require($key);
            }
        }
        $secret = $this->require('APP_SECRET');
        if (strlen($secret) < 32) {
            throw new RuntimeException('APP_SECRET must be at least 32 characters long');
        }
        if ($this->isProduction() && str_contains(strtolower($secret), 'change-me')) {
            throw new RuntimeException('APP_SECRET still has its example value');
        }
    }

    /** @return array<string, string> */
    private static function parseEnvFile(string $path): array
    {
        $values = [];
        $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
        foreach ($lines as $line) {
            $line = trim($line);
            if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
                continue;
            }
            [$key, $value] = explode('=', $line, 2);
            $value = trim($value);
            if (strlen($value) >= 2 && ($value[0] === '"' || $value[0] === "'") && $value[-1] === $value[0]) {
                $value = substr($value, 1, -1);
            }
            $values[trim($key)] = $value;
        }

        return $values;
    }
}
