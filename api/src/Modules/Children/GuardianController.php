<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Children;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final class GuardianController extends Controller
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    public function index(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'children.read');
        [$scope, $params] = $this->policy->childScope($user, 'children.read', $this->facilityId($request));
        $p = $this->pagination($request);
        $from = "FROM guardians g WHERE EXISTS (SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE cg.guardian_id = g.id AND {$scope})";
        if (($like = $p->like()) !== null) {
            $from .= " AND (g.first_name LIKE ? ESCAPE '!' OR g.last_name LIKE ? ESCAPE '!' OR g.email LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        [$rows, $total] = $p->run(
            $this->db,
            'g.id, g.first_name, g.last_name, g.email, g.phone, g.city, g.user_id',
            $from,
            $params,
            $p->orderBy(['name' => 'g.last_name', 'city' => 'g.city'], 'g.last_name ASC, g.first_name ASC'),
        );
        $rows = $this->withChildren($user, $rows);

        return $this->page($response, [$rows, $total], $p);
    }

    /** @param array<string, string> $args */
    public function show(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $row = $this->load($user, $this->id($args));
        $result = $this->withChildren($user, [$row])[0];
        if ($user->can('fees.read')) {
            $result['mandates'] = array_map(static function (array $m): array {
                $m['iban'] = \KitaPlus\Http\Support\Iban::mask((string) $m['iban']);

                return $m;
            }, $this->db->all('SELECT id, mandate_ref, account_holder, iban, signed_on, status FROM sepa_mandates WHERE guardian_id = ? ORDER BY signed_on DESC', [$row['id']]));
        }

        return $this->ok($response, $result);
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'children.write');
        $row = $this->load($user, $this->id($args), 'children.write');
        $data = $this->validate($request, [
            'first_name' => 'string|max:100',
            'last_name' => 'string|max:100',
            'email' => 'nullable|email|max:191',
            'phone' => 'nullable|string|max:40',
            'street' => 'string|max:191',
            'zip' => 'string|max:10',
            'city' => 'string|max:100',
        ]);
        if ($data !== []) {
            $this->db->update('guardians', $data + ['updated_at' => $this->clock->stamp()], ['id' => $row['id']]);
            $this->audit->log('guardian.updated', 'guardian', (int) $row['id'], null, ['fields' => array_keys($data)]);
        }

        return $this->show($request, $response, $args);
    }

    /** @return array<string, mixed> */
    private function load(CurrentUser $user, int $id, string $permission = 'children.read'): array
    {
        [$scope, $params] = $this->policy->childScope($user, $permission, null);
        $row = $this->db->one(
            "SELECT g.* FROM guardians g WHERE g.id = ? AND EXISTS (SELECT 1 FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE cg.guardian_id = g.id AND {$scope})",
            array_merge([$id], $params),
        );
        if ($row === null) {
            throw ApiException::forbidden();
        }

        return $row;
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @return list<array<string, mixed>>
     */
    private function withChildren(CurrentUser $user, array $rows): array
    {
        if ($rows === []) {
            return [];
        }
        [$scope, $scopeParams] = $this->policy->childScope($user, 'children.read', null);
        [$in, $params] = Database::in('cg.guardian_id', array_map(static fn(array $r): int => (int) $r['id'], $rows));
        $children = [];
        foreach ($this->db->all("SELECT cg.guardian_id, c.id, c.first_name, c.last_name, c.status, cg.relation FROM child_guardians cg JOIN children c ON c.id = cg.child_id WHERE {$in} AND {$scope}", array_merge($params, $scopeParams)) as $c) {
            $children[(int) $c['guardian_id']][] = ['id' => (int) $c['id'], 'first_name' => $c['first_name'], 'last_name' => $c['last_name'], 'status' => $c['status'], 'relation' => $c['relation']];
        }

        return array_map(static function (array $r) use ($children): array {
            $r['id'] = (int) $r['id'];
            $r['has_account'] = $r['user_id'] !== null;
            unset($r['user_id'], $r['created_at'], $r['updated_at']);
            $r['children'] = $children[$r['id']] ?? [];

            return $r;
        }, $rows);
    }
}
