<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Carrier;

use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Csv;
use KitaPlus\Http\Support\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class ReportController extends Controller
{
    public function __construct(private readonly ReportService $reports) {}

    public function dashboard(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->reports->dashboard($this->user($request), $this->facilityId($request)));
    }

    public function occupancy(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->reports->occupancy($this->user($request), $this->facilityId($request)));
    }

    public function occupancyCsv(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $rows = $this->reports->occupancy($this->user($request), $this->facilityId($request));
        $csv = Csv::build(
            ['Einrichtung', 'Gruppe', 'Altersbereich', 'Plätze', 'Belegt', 'Davon U3', '25 Std.', '35 Std.', '45 Std.', 'Frei'],
            array_map(static fn(array $r): array => [$r['facility'], $r['group'], $r['age_band'], $r['capacity'], $r['children'], $r['u3'], $r['hours_25'], $r['hours_35'], $r['hours_45'], $r['free']], $rows),
        );

        return Json::file($response, $csv, 'text/csv; charset=utf-8', 'belegung.csv');
    }

    public function audit(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $p = $this->pagination($request);

        return $this->page($response, $this->reports->audit($this->user($request), $this->facilityId($request), $p, $this->query($request, 'action')), $p);
    }
}
