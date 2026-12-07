<?php

declare(strict_types=1);

namespace KitaPlus\Http\Support;

/**
 * CSV for German Excel: semicolon separated, UTF-8 BOM, and formula
 * injection prevented by prefixing dangerous leading characters.
 */
final class Csv
{
    /**
     * @param list<string> $header
     * @param list<list<mixed>> $rows
     */
    public static function build(array $header, array $rows): string
    {
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            throw new \RuntimeException('Cannot open temp stream');
        }
        fwrite($handle, "\xEF\xBB\xBF");
        fputcsv($handle, $header, ';', '"', '');
        foreach ($rows as $row) {
            fputcsv($handle, array_map([self::class, 'cell'], $row), ';', '"', '');
        }
        rewind($handle);
        $csv = (string) stream_get_contents($handle);
        fclose($handle);

        return $csv;
    }

    public static function cell(mixed $value): string
    {
        $value = (string) ($value ?? '');
        if ($value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'" . $value;
        }

        return $value;
    }
}
