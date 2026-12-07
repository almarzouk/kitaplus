<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

/**
 * Minimal declarative validator. Rules per field are a pipe-separated list:
 * required, nullable, string, int, bool, date, time, email, iban, max:N,
 * min:N, in:a,b,c, between:a,b. Unknown fields are dropped (whitelist).
 */
final class Validator
{
    /**
     * @param array<string, mixed> $input
     * @param array<string, string> $rules
     * @return array<string, mixed>
     */
    public static function validate(array $input, array $rules): array
    {
        $errors = [];
        $clean = [];
        foreach ($rules as $field => $ruleString) {
            $fieldRules = explode('|', $ruleString);
            $present = array_key_exists($field, $input) && $input[$field] !== null && $input[$field] !== '';
            if (!$present) {
                if (in_array('required', $fieldRules, true)) {
                    $errors[$field][] = 'Dieses Feld ist erforderlich.';
                } elseif (in_array('nullable', $fieldRules, true) && array_key_exists($field, $input)) {
                    $clean[$field] = null;
                }
                continue;
            }
            $value = $input[$field];
            foreach ($fieldRules as $rule) {
                [$name, $arg] = array_pad(explode(':', $rule, 2), 2, null);
                $error = self::check($name, $arg, $value);
                if ($error !== null) {
                    $errors[$field][] = $error;
                    break;
                }
                $value = self::cast($name, $value);
            }
            $clean[$field] = $value;
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }

        return $clean;
    }

    private static function check(string $rule, ?string $arg, mixed $value): ?string
    {
        return match ($rule) {
            'required', 'nullable' => null,
            'string' => is_string($value) ? null : 'Text erwartet.',
            'int' => (is_int($value) || (is_string($value) && preg_match('/^-?\d+$/', $value) === 1)) ? null : 'Ganze Zahl erwartet.',
            'bool' => (is_bool($value) || in_array($value, [0, 1, '0', '1', 'true', 'false'], true)) ? null : 'Ja/Nein erwartet.',
            'date' => self::isDate($value) ? null : 'Datum im Format JJJJ-MM-TT erwartet.',
            'time' => (is_string($value) && preg_match('/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/', $value) === 1) ? null : 'Uhrzeit im Format HH:MM erwartet.',
            'email' => (is_string($value) && filter_var($value, FILTER_VALIDATE_EMAIL) !== false) ? null : 'Gültige E-Mail-Adresse erwartet.',
            'iban' => (is_string($value) && Iban::isValid($value)) ? null : 'Ungültige IBAN.',
            'max' => self::length($value) <= (int) $arg ? null : sprintf('Höchstens %s erlaubt.', $arg),
            'min' => self::length($value) >= (int) $arg ? null : sprintf('Mindestens %s erforderlich.', $arg),
            'in' => in_array((string) $value, explode(',', (string) $arg), true) ? null : 'Ungültiger Wert.',
            'list' => is_array($value) && array_is_list($value) ? null : 'Liste erwartet.',
            default => throw new \LogicException('Unknown validation rule ' . $rule),
        };
    }

    private static function cast(string $rule, mixed $value): mixed
    {
        return match ($rule) {
            'int' => (int) $value,
            'bool' => in_array($value, [true, 1, '1', 'true'], true),
            'string' => trim((string) $value),
            'time' => substr((string) $value, 0, 5),
            'iban' => Iban::normalize((string) $value),
            default => $value,
        };
    }

    private static function length(mixed $value): float
    {
        if (is_string($value)) {
            return mb_strlen($value);
        }
        if (is_array($value)) {
            return count($value);
        }

        return (float) $value;
    }

    public static function isDate(mixed $value): bool
    {
        if (!is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
            return false;
        }
        [$y, $m, $d] = array_map('intval', explode('-', $value));

        return checkdate($m, $d, $y);
    }
}
