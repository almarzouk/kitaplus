<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Facilities;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\Role;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * User administration for the carrier (Träger).
 */
final class UserController extends Controller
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
        $this->policy->require($user, 'users.manage');
        $p = $this->pagination($request);
        $where = 'FROM users u WHERE u.carrier_id = ?';
        $params = [$user->carrierId];
        if (($like = $p->like()) !== null) {
            $where .= " AND (u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        $role = $this->query($request, 'role');
        if ($role !== null && in_array($role, Role::CARRIER_ROLES, true)) {
            $where .= ' AND EXISTS (SELECT 1 FROM user_facility_roles x JOIN roles r ON r.id = x.role_id WHERE x.user_id = u.id AND r.slug = ?)';
            $params[] = $role;
        }
        [$rows, $total] = $p->run(
            $this->db,
            'u.id, u.email, u.first_name, u.last_name, u.is_active, u.is_demo, u.last_login_at, u.created_at',
            $where,
            $params,
            $p->orderBy(['name' => 'u.last_name', 'email' => 'u.email', 'last_login_at' => 'u.last_login_at'], 'u.last_name ASC, u.first_name ASC'),
        );
        $rows = $this->withRoles($rows);

        return $this->page($response, [$rows, $total], $p);
    }

    public function store(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'users.manage');
        $data = $this->validate($request, [
            'email' => 'required|email|max:191',
            'first_name' => 'required|string|max:100',
            'last_name' => 'required|string|max:100',
            'password' => 'required|string|min:12|max:200',
            'role' => 'required|in:' . implode(',', Role::CARRIER_ROLES),
            'facility_id' => 'nullable|int',
        ]);
        $email = mb_strtolower((string) $data['email']);
        if ($this->db->value('SELECT 1 FROM users WHERE email = ?', [$email]) !== null) {
            throw ApiException::validation(['email' => ['Diese E-Mail-Adresse ist bereits vergeben.']]);
        }
        $facilityId = $this->facilityForRole($user, (string) $data['role'], $data['facility_id'] ?? null);

        $id = $this->db->transaction(function () use ($user, $data, $email, $facilityId): int {
            $id = $this->db->insert('users', [
                'carrier_id' => $user->carrierId,
                'email' => $email,
                'password_hash' => \KitaPlus\Auth\Passwords::hash((string) $data['password']),
                'first_name' => $data['first_name'],
                'last_name' => $data['last_name'],
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->insert('user_facility_roles', [
                'user_id' => $id,
                'facility_id' => $facilityId,
                'role_id' => $this->roleId((string) $data['role']),
            ]);
            $this->audit->log('user.created', 'user', $id, $facilityId, ['role' => $data['role']]);

            return $id;
        });

        return $this->created($response, $this->load($user->carrierId, $id));
    }

    /** @param array<string, string> $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'users.manage');
        $id = $this->id($args);
        $this->load($user->carrierId, $id);
        $data = $this->validate($request, [
            'first_name' => 'string|max:100',
            'last_name' => 'string|max:100',
            'role' => 'in:' . implode(',', Role::CARRIER_ROLES),
            'facility_id' => 'nullable|int',
        ]);
        $this->db->transaction(function () use ($user, $id, $data): void {
            $fields = array_intersect_key($data, ['first_name' => 1, 'last_name' => 1]);
            if ($fields !== []) {
                $this->db->update('users', $fields + ['updated_at' => $this->clock->stamp()], ['id' => $id]);
            }
            if (isset($data['role'])) {
                if ($id === $user->id) {
                    throw ApiException::businessRule('Die eigene Rolle kann nicht geändert werden.');
                }
                $facilityId = $this->facilityForRole($user, (string) $data['role'], $data['facility_id'] ?? null);
                $this->db->delete('user_facility_roles', ['user_id' => $id]);
                $this->db->insert('user_facility_roles', ['user_id' => $id, 'facility_id' => $facilityId, 'role_id' => $this->roleId((string) $data['role'])]);
                $this->audit->log('user.role_changed', 'user', $id, $facilityId, ['role' => $data['role']]);
            }
        });

        return $this->ok($response, $this->load($user->carrierId, $id));
    }

    /** @param array<string, string> $args */
    public function deactivate(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->user($request);
        $this->policy->require($user, 'users.manage');
        $id = $this->id($args);
        if ($id === $user->id) {
            throw ApiException::businessRule('Das eigene Konto kann nicht deaktiviert werden.');
        }
        $this->load($user->carrierId, $id);
        $this->db->update('users', ['is_active' => 0, 'updated_at' => $this->clock->stamp()], ['id' => $id]);
        $this->db->execute('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [$this->clock->stamp(), $id]);
        $this->audit->log('user.deactivated', 'user', $id);

        return $this->ok($response, $this->load($user->carrierId, $id));
    }

    public function roles(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->user($request);
        $rows = $this->db->all("SELECT slug, name_de, name_en FROM roles WHERE slug <> 'plattform' ORDER BY id");

        return $this->ok($response, $rows);
    }

    private function facilityForRole(\KitaPlus\Auth\CurrentUser $user, string $role, mixed $facilityId): ?int
    {
        if ($role === Role::TRAEGER) {
            return null;
        }
        if ($facilityId === null) {
            throw ApiException::validation(['facility_id' => ['Für diese Rolle ist eine Einrichtung erforderlich.']]);
        }
        if (!in_array((int) $facilityId, $user->carrierFacilityIds, true)) {
            throw ApiException::forbidden('Kein Zugriff auf diese Einrichtung.');
        }

        return (int) $facilityId;
    }

    private function roleId(string $slug): int
    {
        return (int) $this->db->value('SELECT id FROM roles WHERE slug = ?', [$slug]);
    }

    /** @return array<string, mixed> */
    private function load(int $carrierId, int $id): array
    {
        $row = $this->db->one(
            'SELECT id, email, first_name, last_name, is_active, is_demo, last_login_at, created_at FROM users WHERE id = ? AND carrier_id = ?',
            [$id, $carrierId],
        ) ?? throw ApiException::notFound();

        return $this->withRoles([$row])[0];
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @return list<array<string, mixed>>
     */
    private function withRoles(array $rows): array
    {
        if ($rows === []) {
            return [];
        }
        [$in, $params] = Database::in('ufr.user_id', array_map(static fn(array $r): int => (int) $r['id'], $rows));
        $roles = [];
        foreach ($this->db->all('SELECT ufr.user_id, r.slug, ufr.facility_id, f.short_name FROM user_facility_roles ufr JOIN roles r ON r.id = ufr.role_id LEFT JOIN facilities f ON f.id = ufr.facility_id WHERE ' . $in, $params) as $r) {
            $roles[(int) $r['user_id']][] = ['role' => $r['slug'], 'facility_id' => $r['facility_id'] === null ? null : (int) $r['facility_id'], 'facility' => $r['short_name']];
        }

        return array_map(static function (array $r) use ($roles): array {
            $r['id'] = (int) $r['id'];
            $r['is_active'] = (int) $r['is_active'] === 1;
            $r['is_demo'] = (int) $r['is_demo'] === 1;
            $r['roles'] = $roles[$r['id']] ?? [];

            return $r;
        }, $rows);
    }
}
