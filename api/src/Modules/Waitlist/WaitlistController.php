<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Waitlist;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Validator;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class WaitlistController extends Controller
{
    public function __construct(private readonly WaitlistService $waitlist) {}

    // ---- public (no login) ----------------------------------------------

    public function publicFacilities(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->waitlist->publicFacilities());
    }

    public function register(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'facility_id' => 'required|int',
            'child_first_name' => 'required|string|max:100',
            'child_last_name' => 'required|string|max:100',
            'child_birth_date' => 'required|date',
            'desired_start' => 'required|date',
            'desired_hours' => 'required|in:25,35,45',
            'guardian_first_name' => 'required|string|max:100',
            'guardian_last_name' => 'required|string|max:100',
            'guardian_email' => 'required|email|max:191',
            'guardian_phone' => 'string|max:40',
            'street' => 'required|string|max:191',
            'zip' => 'required|string|max:10',
            'city' => 'required|string|max:100',
            'sibling_in_facility' => 'bool',
            'both_parents_working' => 'bool',
            'single_parent' => 'bool',
            'lives_in_municipality' => 'bool',
            'note' => 'string|max:1000',
            'privacy_accepted' => 'required|bool',
            'website' => 'string|max:0', // honeypot: must stay empty
        ]);
        if ($data['privacy_accepted'] !== true) {
            throw ApiException::validation(['privacy_accepted' => ['Bitte stimmen Sie der Datenschutzerklärung zu.']]);
        }

        return $this->created($response, $this->waitlist->register($data));
    }

    public function publicStatus(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->credentials($request);

        return $this->ok($response, $this->waitlist->publicStatus($data['reference'], $data['token']));
    }

    public function publicAccept(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->credentials($request);

        return $this->ok($response, $this->waitlist->respondPublic($data['reference'], $data['token'], true));
    }

    public function publicDecline(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->credentials($request);

        return $this->ok($response, $this->waitlist->respondPublic($data['reference'], $data['token'], false));
    }

    // ---- staff ----------------------------------------------------------

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->waitlist->list($this->user($request), $this->facilityId($request), $this->query($request, 'status', 'waiting')));
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->waitlist->show($this->user($request), $this->id($args)));
    }

    /** @param array<string, string> $args */
    public function setStatus(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['status' => 'required|in:waiting,withdrawn']);

        return $this->ok($response, $this->waitlist->setStatus($this->user($request), $this->id($args), (string) $data['status']));
    }

    /** @param array<string, string> $args */
    public function convert(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->created($response, $this->waitlist->convert($this->user($request), $this->id($args)));
    }

    public function offer(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, [
            'pre_registration_id' => 'required|int',
            'group_id' => 'int',
            'start_date' => 'required|date',
            'weekly_hours' => 'required|in:25,35,45',
        ]);

        return $this->created($response, $this->waitlist->offer($this->user($request), $data));
    }

    public function offers(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return $this->ok($response, $this->waitlist->offers($this->user($request), $this->facilityId($request)));
    }

    /** @param array<string, string> $args */
    public function withdrawOffer(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->waitlist->withdrawOffer($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    public function criteria(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $facility = $this->facilityId($request) ?? throw ApiException::validation(['facility_id' => ['Bitte eine Einrichtung wählen.']]);

        return $this->ok($response, $this->waitlist->criteria($this->user($request), $facility));
    }

    public function saveCriteria(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $data = $this->validate($request, ['facility_id' => 'required|int', 'criteria' => 'required|list|max:10']);
        $criteria = array_map(static fn(mixed $c): array => is_array($c) ? $c : [], (array) $data['criteria']);

        return $this->ok($response, $this->waitlist->saveCriteria($this->user($request), (int) $data['facility_id'], $criteria));
    }

    /** @return array{reference: string, token: string} */
    private function credentials(ServerRequestInterface $request): array
    {
        $data = Validator::validate($this->body($request), ['reference' => 'required|string|max:20', 'token' => 'required|string|max:64']);

        return ['reference' => (string) $data['reference'], 'token' => (string) $data['token']];
    }
}
