<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use Dompdf\Dompdf;
use Dompdf\Options;

/**
 * HTML-to-PDF rendering with remote resources disabled (no external fetches).
 */
final class Pdf
{
    public function render(string $title, string $bodyHtml): string
    {
        $options = new Options();
        $options->set('isRemoteEnabled', false);
        $options->set('isPhpEnabled', false);
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('chroot', [sys_get_temp_dir()]);
        $dompdf = new Dompdf($options);
        $html = '<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>' . self::e($title) . '</title><style>'
            . 'body{font-family:"DejaVu Sans",sans-serif;font-size:10.5pt;color:#1f2937;line-height:1.45}'
            . 'h1{font-size:17pt;color:#0f766e;margin:0 0 4pt}h2{font-size:12pt;margin:16pt 0 6pt;color:#134e4a}'
            . '.muted{color:#6b7280;font-size:9pt}table{width:100%;border-collapse:collapse;margin-top:6pt}'
            . 'th,td{text-align:left;padding:5pt 6pt;border-bottom:0.5pt solid #d1d5db;vertical-align:top}th{background:#f0fdfa;font-weight:bold}'
            . '.right{text-align:right}.box{border:0.6pt solid #99f6e4;background:#f0fdfa;padding:8pt;margin-top:10pt}'
            . '.sign{margin-top:36pt}.sign td{border:none;padding-top:28pt;border-top:0.6pt solid #374151;width:45%}'
            . '.header{border-bottom:1.2pt solid #0f766e;padding-bottom:6pt;margin-bottom:12pt}'
            . '</style></head><body>' . $bodyHtml . '</body></html>';
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4');
        $dompdf->render();

        return (string) $dompdf->output();
    }

    public static function e(mixed $value): string
    {
        return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function date(?string $isoDate): string
    {
        if ($isoDate === null || $isoDate === '') {
            return '–';
        }

        return (new \DateTimeImmutable(substr($isoDate, 0, 10)))->format('d.m.Y');
    }
}
