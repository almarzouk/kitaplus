<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Fees;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Json;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class FeeController extends Controller
{
    public function __construct(
        private readonly FeeRunService $runs,
        private readonly FeeAdminService $admin,
        private readonly Clock $clock,
    ) {}

    public function tables(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->admin->tables($this->user($request)));
    }

    /** @param array<string, string> $args */
    public function table(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->admin->table($this->user($request), $this->id($args)));
    }

    public function createTable(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'name' => 'required|string|max:150',
            'valid_from' => 'required|date',
            'sibling_discount_percent' => 'required|int|min:0|max:100',
            'sibling_discount_max_percent' => 'int|min:0|max:100',
            'meal_price_cents' => 'required|int|min:0|max:2000',
            'copy_from_id' => 'int',
        ]);
        if (substr((string) $data['valid_from'], 8, 2) !== '01') {
            throw ApiException::validation(['valid_from' => ['Beitragstabellen gelten immer ab dem Monatsersten.']]);
        }

        return $this->created($response, $this->admin->createTable($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function saveBracket(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'bracket' => 'required|in:A,B,C,D,E,F',
            'label' => 'required|string|max:100',
            'income_up_to_cents' => 'nullable|int|min:0',
            'weekly_hours' => 'required|in:25,35,45',
            'age_band' => 'required|in:u3,ue3',
            'amount_cents' => 'required|int|min:0|max:200000',
        ]);
        $data['weekly_hours'] = (int) $data['weekly_hours'];

        return $this->ok($response, $this->admin->saveBracket($this->user($request), $this->id($args), $data));
    }

    public function runs(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->runs->list($this->user($request)));
    }

    /** @param array<string, string> $args */
    public function run(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->runs->show($this->user($request), $this->id($args), $this->facilityId($request)));
    }

    public function createRun(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['period' => 'required|string', 'collection_date' => 'required|date']);
        if (preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string) $data['period']) !== 1) {
            throw ApiException::validation(['period' => ['Monat im Format JJJJ-MM erwartet.']]);
        }

        return $this->created($response, $this->runs->createDraft($this->user($request), (string) $data['period'], (string) $data['collection_date']));
    }

    /** @param array<string, string> $args */
    public function confirm(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->runs->confirm($this->user($request), $this->id($args)));
    }

    /** @param array<string, string> $args */
    public function sepaFile(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $xml = $this->runs->sepaFile($this->user($request), $id);

        return Json::file($response, $xml, 'application/xml; charset=utf-8', sprintf('lastschrift-%d.xml', $id));
    }

    /** @param array<string, string> $args */
    public function storedSepaFile(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $xml = $this->runs->storedSepaFile($this->user($request), $id, $this->id($args, 'fileId'));

        return Json::file($response, $xml, 'application/xml; charset=utf-8', sprintf('lastschrift-%d-%d.xml', $id, $this->id($args, 'fileId')));
    }

    public function mandates(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->admin->mandates($this->user($request), $this->query($request, 'q')));
    }

    public function createMandate(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'guardian_id' => 'required|int',
            'account_holder' => 'required|string|max:70',
            'iban' => 'required|iban',
            'bic' => 'string|max:11',
            'signed_on' => 'required|date',
        ]);

        return $this->created($response, $this->admin->createMandate($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function revokeMandate(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->admin->revokeMandate($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    public function returns(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->admin->returns($this->user($request), $this->query($request, 'status')));
    }

    public function recordReturn(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'fee_item_id' => 'required|int',
            'reason_code' => 'required|in:' . implode(',', array_keys(FeeAdminService::RETURN_REASONS)),
            'return_fee_cents' => 'int|min:0|max:5000',
            'returned_on' => 'required|date',
            'note' => 'string|max:500',
        ]);

        return $this->created($response, $this->admin->recordReturn($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function remind(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->admin->remind($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function resolve(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['note' => 'string|max:500']);
        $this->admin->resolve($this->user($request), $this->id($args), $data['note'] ?? null);

        return $this->noContent($response);
    }

    public function certificates(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $year = $this->queryInt($request, 'year') ?? ((int) substr($this->clock->today(), 0, 4) - 1);

        return $this->ok($response, $this->admin->certificates($this->user($request), $year, $this->facilityId($request)));
    }

    /** @param array<string, string> $args */
    public function certificatePdf(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $childId = $this->id($args, 'childId');
        $year = $this->id($args, 'year');
        $user = $this->user($request);
        $pdf = $this->admin->certificatePdf($user, $childId, $year, !$user->isStaff());

        return Json::file($response, $pdf, 'application/pdf', sprintf('betreuungskosten-%d-%d.pdf', $year, $childId));
    }

    public function parentInvoices(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->admin->parentInvoices($this->user($request)));
    }

    public function returnReasons(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->user($request);

        return $this->ok($response, array_map(static fn(string $code, string $label): array => ['code' => $code, 'label' => $label], array_keys(FeeAdminService::RETURN_REASONS), FeeAdminService::RETURN_REASONS));
    }
}
