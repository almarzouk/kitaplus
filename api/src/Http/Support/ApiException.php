<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

use RuntimeException;

/**
 * Domain-level error that maps to an RFC 9457 problem response.
 */
class ApiException extends RuntimeException
{
    /** @param array<string, list<string>> $errors */
    public function __construct(
        public readonly int $status,
        public readonly string $type,
        public readonly string $title,
        string $detail = '',
        public readonly array $errors = [],
        public readonly ?int $retryAfter = null,
    ) {
        parent::__construct($detail !== '' ? $detail : $title, $status);
    }

    public static function notFound(string $detail = 'Der Datensatz wurde nicht gefunden.'): self
    {
        return new self(404, 'not-found', 'Nicht gefunden', $detail);
    }

    public static function forbidden(string $detail = 'Für diese Aktion fehlt die Berechtigung.'): self
    {
        return new self(403, 'forbidden', 'Zugriff verweigert', $detail);
    }

    public static function unauthorized(string $detail = 'Bitte melden Sie sich an.'): self
    {
        return new self(401, 'unauthorized', 'Nicht angemeldet', $detail);
    }

    public static function conflict(string $detail): self
    {
        return new self(409, 'conflict', 'Konflikt', $detail);
    }

    public static function businessRule(string $detail, string $type = 'business-rule'): self
    {
        return new self(422, $type, 'Regel verletzt', $detail);
    }

    /** @param array<string, list<string>> $errors */
    public static function validation(array $errors): self
    {
        return new self(422, 'validation', 'Ungültige Eingabe', 'Bitte prüfen Sie die markierten Felder.', $errors);
    }

    public static function demoReadOnly(): self
    {
        return new self(
            403,
            'demo-read-only',
            'Demo-Konto: nur Lesezugriff',
            'Dies ist ein Demo-Konto. Änderungen sind deaktiviert, alle Daten sind fiktiv.',
        );
    }

    public static function tooManyRequests(int $retryAfter): self
    {
        return new self(429, 'rate-limited', 'Zu viele Anfragen', sprintf('Bitte versuchen Sie es in %d Sekunden erneut.', $retryAfter), [], $retryAfter);
    }
}
