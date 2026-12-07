<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Children;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Support\Config;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class ChildController extends Controller
{
    private const CHILD_RULES = [
        'first_name' => 'string|max:100',
        'last_name' => 'string|max:100',
        'birth_date' => 'date',
        'gender' => 'in:w,m,d',
        'street' => 'string|max:191',
        'zip' => 'string|max:10',
        'city' => 'string|max:100',
        'photo_consent' => 'bool',
    ];

    public function __construct(
        private readonly ChildService $children,
        private readonly AccessPolicy $policy,
        private readonly Config $config,
    ) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $p = $this->pagination($request);

        return $this->page($response, $this->children->list(
            $this->user($request),
            $this->facilityId($request),
            $p,
            $this->queryInt($request, 'group_id'),
            $this->query($request, 'status', 'active') ?? 'active',
        ), $p);
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return $this->ok($response, $this->children->show($this->user($request), $this->id($args)));
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $rules = array_map(static fn(string $r): string => 'required|' . $r, self::CHILD_RULES);
        $rules['photo_consent'] = 'bool';
        $rules['facility_id'] = 'required|int';
        $rules['group_id'] = 'int';
        $rules['group_from'] = 'date';
        $data = $this->validate($request, $rules);

        return $this->created($response, $this->children->create($this->user($request), $data));
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, self::CHILD_RULES);

        return $this->ok($response, $this->children->update($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function archive(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $years = $this->config->int('RETENTION_YEARS_AFTER_EXIT', 3);

        return $this->ok($response, $this->children->archive($this->user($request), $this->id($args), $years));
    }

    /** @param array<string, string> $args */
    public function assignGroup(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['group_id' => 'required|int', 'valid_from' => 'required|date']);
        $user = $this->user($request);
        $this->children->assignGroup($user, $this->id($args), (int) $data['group_id'], (string) $data['valid_from']);

        return $this->ok($response, $this->children->show($user, $this->id($args)));
    }

    /** @param array<string, string> $args */
    public function guardians(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $this->policy->child($this->user($request), $id);

        return $this->ok($response, $this->children->guardians($id));
    }

    /** @param array<string, string> $args */
    public function addGuardian(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'guardian_id' => 'int',
            'first_name' => 'string|max:100',
            'last_name' => 'string|max:100',
            'email' => 'email|max:191',
            'phone' => 'string|max:40',
            'street' => 'string|max:191',
            'zip' => 'string|max:10',
            'city' => 'string|max:100',
            'relation' => 'required|in:mutter,vater,sorgeberechtigt,pflegeeltern',
            'has_custody' => 'bool',
            'is_payer' => 'bool',
        ]);

        return $this->created($response, $this->children->addGuardian($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function removeGuardian(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->children->removeGuardian($this->user($request), $this->id($args), $this->id($args, 'guardianId'));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function pickupPersons(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $this->policy->child($this->user($request), $id);

        return $this->ok($response, $this->children->pickupPersons($id));
    }

    /** @param array<string, string> $args */
    public function addPickupPerson(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'name' => 'required|string|max:150',
            'relation' => 'required|string|max:60',
            'phone' => 'string|max:40',
            'valid_until' => 'date',
        ]);

        return $this->created($response, $this->children->addPickupPerson($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function removePickupPerson(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->children->removePickupPerson($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function emergencyContacts(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = $this->id($args);
        $this->policy->child($this->user($request), $id);

        return $this->ok($response, $this->children->emergencyContacts($id));
    }

    /** @param array<string, string> $args */
    public function addEmergencyContact(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'name' => 'required|string|max:150',
            'relation' => 'required|string|max:60',
            'phone' => 'required|string|max:40',
            'priority' => 'int|min:1|max:9',
        ]);

        return $this->created($response, $this->children->addEmergencyContact($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function removeEmergencyContact(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->children->removeEmergencyContact($this->user($request), $this->id($args));

        return $this->noContent($response);
    }

    /** @param array<string, string> $args */
    public function health(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $id = $this->id($args);
        $this->policy->child($user, $id);
        $this->policy->require($user, 'health.read');

        return $this->ok($response, $this->children->health($user, $id));
    }

    /** @param array<string, string> $args */
    public function saveHealth(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'allergies' => 'nullable|string|max:1000',
            'instructions' => 'nullable|string|max:2000',
            'medical_details' => 'nullable|string|max:2000',
            'doctor_name' => 'nullable|string|max:150',
            'doctor_phone' => 'nullable|string|max:40',
        ]);

        return $this->ok($response, $this->children->saveHealth($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function saveVaccination(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, [
            'status' => 'required|in:nachgewiesen,immun,kontraindikation,ausstehend',
            'proof_date' => 'nullable|date',
        ]);

        return $this->ok($response, $this->children->saveVaccination($this->user($request), $this->id($args), $data));
    }

    /** @param array<string, string> $args */
    public function setFeeBracket(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $data = $this->validate($request, ['bracket' => 'required|in:A,B,C,D,E,F']);
        $this->children->setFeeBracket($this->user($request), $this->id($args), (string) $data['bracket']);

        return $this->ok($response, ['bracket' => $data['bracket']]);
    }
}
