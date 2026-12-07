<?php

declare(strict_types=1);

namespace KitaPlus\Modules\Platform;

use KitaPlus\Auth\AccessPolicy;
use KitaPlus\Auth\CurrentUser;
use KitaPlus\Auth\Passwords;
use KitaPlus\Auth\Role;
use KitaPlus\Http\Support\ApiException;
use KitaPlus\Http\Support\Controller;
use KitaPlus\Http\Support\Iban;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Platform administration (super admin): carriers (tenants), their admin
 * accounts and the health of the installation. By design this role sees
 * counts and accounts only, never data about children or families.
 */
final class PlatformController extends Controller
{
    public function __construct(
        private readonly Database $db,
        private readonly AccessPolicy $policy,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    public function overview(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->authorize($request);
        $jobs = $this->db->all('SELECT status, COUNT(*) AS n FROM jobs GROUP BY status');

        return $this->ok($response, [
            'carriers' => (int) $this->db->value('SELECT COUNT(*) FROM carriers'),
            'carriers_active' => (int) $this->db->value('SELECT COUNT(*) FROM carriers WHERE is_active = 1'),
            'facilities' => (int) $this->db->value('SELECT COUNT(*) FROM facilities'),
            'children' => (int) $this->db->value("SELECT COUNT(*) FROM children WHERE status = 'active'"),
            'users' => (int) $this->db->value('SELECT COUNT(*) FROM users WHERE is_active = 1'),
            'logins_7d' => (int) $this->db->value('SELECT COUNT(*) FROM users WHERE last_login_at >= ?', [$this->clock->now()->modify('-7 days')->format('Y-m-d H:i:s')]),
            'locked_accounts' => (int) $this->db->value('SELECT COUNT(*) FROM users WHERE locked_until > ?', [$this->clock->stamp()]),
            'jobs' => array_combine(array_map('strval', array_column($jobs, 'status')), array_map('intval', array_column($jobs, 'n'))) ?: [],
            'database' => $this->db->driver(),
            'php' => PHP_VERSION,
        ]);
    }

    public function carriers(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->authorize($request);
        $rows = $this->db->all(
            "SELECT c.id, c.name, c.legal_form, c.city, c.is_active, c.created_at,
                (SELECT COUNT(*) FROM facilities f WHERE f.carrier_id = c.id) AS facilities,
                (SELECT COUNT(*) FROM children ch JOIN facilities f ON f.id = ch.facility_id WHERE f.carrier_id = c.id AND ch.status = 'active') AS children,
                (SELECT COUNT(*) FROM users u WHERE u.carrier_id = c.id AND u.is_active = 1) AS users
             FROM carriers c ORDER BY c.name",
        );

        return $this->ok($response, array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'name' => $r['name'],
            'legal_form' => $r['legal_form'],
            'city' => $r['city'],
            'is_active' => (bool) $r['is_active'],
            'facilities' => (int) $r['facilities'],
            'children' => (int) $r['children'],
            'users' => (int) $r['users'],
            'created_at' => $r['created_at'],
        ], $rows));
    }

    /** Creates a carrier together with its first administrator (Träger role). */
    public function createCarrier(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $user = $this->authorize($request);
        $data = $this->validate($request, [
            'name' => 'required|string|max:191',
            'legal_form' => 'required|string|max:40',
            'street' => 'required|string|max:191',
            'zip' => 'required|string|max:10',
            'city' => 'required|string|max:100',
            'creditor_id' => 'required|string|max:40',
            'iban' => 'required|iban',
            'bic' => 'required|string|max:20',
            'admin_email' => 'required|email|max:191',
            'admin_first_name' => 'required|string|max:100',
            'admin_last_name' => 'required|string|max:100',
            'admin_password' => 'required|string|min:12|max:200',
        ]);
        $email = mb_strtolower((string) $data['admin_email']);
        if ($this->db->value('SELECT 1 FROM users WHERE email = ?', [$email]) !== null) {
            throw ApiException::validation(['admin_email' => ['Diese E-Mail-Adresse ist bereits vergeben.']]);
        }
        $id = $this->db->transaction(function () use ($data, $email, $user): int {
            $carrierId = $this->db->insert('carriers', [
                'name' => $data['name'],
                'legal_form' => $data['legal_form'],
                'street' => $data['street'],
                'zip' => $data['zip'],
                'city' => $data['city'],
                'creditor_id' => $data['creditor_id'],
                'iban' => Iban::normalize((string) $data['iban']),
                'bic' => $data['bic'],
                'created_at' => $this->clock->stamp(),
            ]);
            $adminId = $this->db->insert('users', [
                'carrier_id' => $carrierId,
                'email' => $email,
                'password_hash' => Passwords::hash((string) $data['admin_password']),
                'first_name' => $data['admin_first_name'],
                'last_name' => $data['admin_last_name'],
                'created_at' => $this->clock->stamp(),
            ]);
            $this->db->insert('user_facility_roles', ['user_id' => $adminId, 'facility_id' => null, 'role_id' => $this->roleId(Role::TRAEGER)]);
            $this->audit->log('platform.carrier_created', 'carrier', $carrierId, null, ['admin_user_id' => $adminId], $user->id);

            return $carrierId;
        });

        return $this->created($response, ['id' => $id]);
    }

    /** @param array<string, string> $args */
    public function setCarrierActive(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->authorize($request);
        $id = $this->id($args);
        $data = $this->validate($request, ['is_active' => 'required|bool']);
        if ($this->db->value('SELECT 1 FROM carriers WHERE id = ?', [$id]) === null) {
            throw ApiException::notFound();
        }
        $this->db->transaction(function () use ($id, $data, $user): void {
            $this->db->update('carriers', ['is_active' => $data['is_active'], 'updated_at' => $this->clock->stamp()], ['id' => $id]);
            if ($data['is_active'] === false) {
                // Suspending a carrier ends every open session of its users.
                $this->db->execute(
                    'UPDATE refresh_tokens SET revoked_at = ? WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE carrier_id = ?)',
                    [$this->clock->stamp(), $id],
                );
            }
            $this->audit->log($data['is_active'] ? 'platform.carrier_activated' : 'platform.carrier_suspended', 'carrier', $id, null, [], $user->id);
        });

        return $this->noContent($response);
    }

    /** Accounts across all carriers (no family or child data). */
    public function users(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->authorize($request);
        $p = $this->pagination($request);
        $where = 'FROM users u LEFT JOIN carriers c ON c.id = u.carrier_id WHERE 1 = 1';
        $params = [];
        if (($like = $p->like()) !== null) {
            $where .= " AND (u.first_name LIKE ? ESCAPE '!' OR u.last_name LIKE ? ESCAPE '!' OR u.email LIKE ? ESCAPE '!')";
            array_push($params, $like, $like, $like);
        }
        $carrier = $this->queryInt($request, 'carrier_id');
        if ($carrier !== null) {
            $where .= ' AND u.carrier_id = ?';
            $params[] = $carrier;
        }
        $role = $this->query($request, 'role');
        if ($role !== null && in_array($role, Role::ALL, true)) {
            $where .= ' AND EXISTS (SELECT 1 FROM user_facility_roles x JOIN roles r ON r.id = x.role_id WHERE x.user_id = u.id AND r.slug = ?)';
            $params[] = $role;
        }
        [$rows, $total] = $p->run(
            $this->db,
            'u.id, u.email, u.first_name, u.last_name, u.is_active, u.is_demo, u.last_login_at, u.locked_until, c.name AS carrier',
            $where,
            $params,
            $p->orderBy(['name' => 'u.last_name', 'email' => 'u.email', 'last_login_at' => 'u.last_login_at'], 'u.last_name ASC, u.first_name ASC'),
        );
        $roles = [];
        if ($rows !== []) {
            [$in, $inParams] = Database::in('x.user_id', array_map(static fn(array $r): int => (int) $r['id'], $rows));
            foreach ($this->db->all("SELECT x.user_id, r.slug FROM user_facility_roles x JOIN roles r ON r.id = x.role_id WHERE {$in}", $inParams) as $r) {
                $roles[(int) $r['user_id']][] = (string) $r['slug'];
            }
        }
        $rows = array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'email' => $r['email'],
            'name' => $r['first_name'] . ' ' . $r['last_name'],
            'carrier' => $r['carrier'],
            'roles' => array_values(array_unique($roles[(int) $r['id']] ?? [])),
            'is_active' => (bool) $r['is_active'],
            'is_demo' => (bool) $r['is_demo'],
            'locked' => $r['locked_until'] !== null,
            'last_login_at' => $r['last_login_at'],
        ], $rows);

        return $this->page($response, [$rows, $total], $p);
    }

    /** @param array<string, string> $args */
    public function setUserActive(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $user = $this->authorize($request);
        $id = $this->id($args);
        $data = $this->validate($request, ['is_active' => 'required|bool']);
        if ($id === $user->id) {
            throw ApiException::businessRule('Das eigene Konto kann nicht geändert werden.');
        }
        if ($this->db->value('SELECT 1 FROM users WHERE id = ?', [$id]) === null) {
            throw ApiException::notFound();
        }
        $this->db->update('users', ['is_active' => $data['is_active'], 'failed_logins' => 0, 'locked_until' => null, 'updated_at' => $this->clock->stamp()], ['id' => $id]);
        if ($data['is_active'] === false) {
            $this->db->execute('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [$this->clock->stamp(), $id]);
        }
        $this->audit->log($data['is_active'] ? 'platform.user_activated' : 'platform.user_deactivated', 'user', $id, null, [], $user->id);

        return $this->noContent($response);
    }

    public function audit(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->authorize($request);
        $p = $this->pagination($request);
        [$rows, $total] = $p->run(
            $this->db,
            'a.id, a.action, a.entity_type, a.created_at, u.email AS actor',
            "FROM audit_events a LEFT JOIN users u ON u.id = a.user_id WHERE a.action LIKE 'platform.%' OR a.action LIKE 'auth.%'",
            [],
            'a.id DESC',
        );

        return $this->page($response, [$rows, $total], $p);
    }

    private function authorize(ServerRequestInterface $request): CurrentUser
    {
        $user = $this->user($request);
        $this->policy->require($user, 'platform.manage');

        return $user;
    }

    private function roleId(string $slug): int
    {
        return (int) $this->db->value('SELECT id FROM roles WHERE slug = ?', [$slug]);
    }
}
