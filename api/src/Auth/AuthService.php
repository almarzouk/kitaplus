<?php

declare(strict_types=1);

namespace KitaPlus\Auth;

use KitaPlus\Http\Support\ApiException;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\Audit;
use KitaPlus\Support\Clock;

final class AuthService
{
    private const MAX_FAILED = 10;
    private const LOCK_MINUTES = 15;

    public function __construct(
        private readonly Database $db,
        private readonly TokenService $tokens,
        private readonly Clock $clock,
        private readonly Audit $audit,
    ) {}

    /**
     * @return array{user: CurrentUser, access: string, refresh: string, csrf: string}
     */
    public function login(string $email, string $password, ?string $userAgent, ?string $ip): array
    {
        $row = $this->db->one('SELECT * FROM users WHERE email = ?', [mb_strtolower(trim($email))]);
        $now = $this->clock->now();

        // Constant work for unknown users to avoid leaking which emails exist.
        $valid = Passwords::verify($password, $row === null ? Passwords::DUMMY : (string) $row['password_hash']);
        if ($row === null) {
            throw ApiException::unauthorized('E-Mail-Adresse oder Passwort ist falsch.');
        }
        if ($row['locked_until'] !== null && (string) $row['locked_until'] > $this->clock->stamp()) {
            // Only reveal the lock to someone who knows the password; otherwise it would confirm the e-mail exists.
            if (!$valid) {
                throw ApiException::unauthorized('E-Mail-Adresse oder Passwort ist falsch.');
            }
            throw new ApiException(423, 'account-locked', 'Konto vorübergehend gesperrt', 'Zu viele Fehlversuche. Bitte versuchen Sie es später erneut.');
        }
        if (!$valid) {
            $failed = (int) $row['failed_logins'] + 1;
            $update = ['failed_logins' => $failed];
            // Demo accounts have a public password: locking them would only let
            // strangers take the demo offline. The per-IP rate limit still applies.
            if ($failed >= self::MAX_FAILED && (int) $row['is_demo'] !== 1) {
                $update['locked_until'] = $now->modify('+' . self::LOCK_MINUTES . ' minutes')->format('Y-m-d H:i:s');
                $update['failed_logins'] = 0;
            }
            $this->db->update('users', $update, ['id' => $row['id']]);
            $this->audit->log('auth.login_failed', 'user', (int) $row['id'], null, ['ip' => $ip], (int) $row['id']);
            throw ApiException::unauthorized('E-Mail-Adresse oder Passwort ist falsch.');
        }
        if ((int) $row['is_active'] !== 1) {
            throw ApiException::unauthorized('Dieses Konto ist deaktiviert.');
        }
        if (Passwords::needsRehash((string) $row['password_hash'])) {
            $this->db->update('users', ['password_hash' => Passwords::hash($password)], ['id' => $row['id']]);
        }

        $family = bin2hex(random_bytes(16));
        $user = $this->loadUser((int) $row['id'], $family);
        if ($user === null) {
            throw ApiException::unauthorized('Dieses Konto ist deaktiviert oder hat keine Rolle.');
        }
        $this->db->update('users', ['failed_logins' => 0, 'locked_until' => null, 'last_login_at' => $this->clock->stamp()], ['id' => $row['id']]);
        $refresh = $this->storeRefresh((int) $row['id'], $family, $userAgent);
        $this->audit->log('auth.login', 'user', $user->id, null, ['ip' => $ip], $user->id);

        return [
            'user' => $user,
            'access' => $this->tokens->issueAccess($user->id, $family, $now->getTimestamp()),
            'refresh' => $refresh,
            'csrf' => $this->tokens->csrfFor($family),
        ];
    }

    /**
     * Rotates the refresh token. Presenting an already used token revokes
     * the whole family (token theft detection).
     *
     * @return array{user: CurrentUser, access: string, refresh: string, csrf: string}
     */
    public function refresh(string $refreshToken, ?string $userAgent): array
    {
        $row = $this->db->one('SELECT * FROM refresh_tokens WHERE token_hash = ?', [TokenService::hash($refreshToken)]);
        $stamp = $this->clock->stamp();
        if ($row === null || $row['revoked_at'] !== null || (string) $row['expires_at'] < $stamp) {
            throw ApiException::unauthorized('Sitzung abgelaufen. Bitte erneut anmelden.');
        }
        if ($row['used_at'] !== null) {
            $this->revokeFamily((string) $row['family']);
            $this->audit->log('auth.refresh_reuse', 'user', (int) $row['user_id'], null, [], (int) $row['user_id']);
            throw ApiException::unauthorized('Sitzung ungültig. Bitte erneut anmelden.');
        }

        return $this->db->transaction(function () use ($row, $stamp, $userAgent): array {
            $this->db->update('refresh_tokens', ['used_at' => $stamp], ['id' => $row['id']]);
            $family = (string) $row['family'];
            $user = $this->loadUser((int) $row['user_id'], $family);
            if ($user === null) {
                throw ApiException::unauthorized();
            }
            $refresh = $this->storeRefresh($user->id, $family, $userAgent);

            return [
                'user' => $user,
                'access' => $this->tokens->issueAccess($user->id, $family, $this->clock->now()->getTimestamp()),
                'refresh' => $refresh,
                'csrf' => $this->tokens->csrfFor($family),
            ];
        });
    }

    public function logout(string $family): void
    {
        $this->revokeFamily($family);
    }

    public function changePassword(CurrentUser $user, string $current, string $new): void
    {
        $hash = (string) $this->db->value('SELECT password_hash FROM users WHERE id = ?', [$user->id]);
        if (!Passwords::verify($current, $hash)) {
            throw ApiException::validation(['current_password' => ['Das aktuelle Passwort ist falsch.']]);
        }
        $this->db->update('users', ['password_hash' => Passwords::hash($new), 'updated_at' => $this->clock->stamp()], ['id' => $user->id]);
        // Sign out every other session.
        $this->db->execute('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND family <> ? AND revoked_at IS NULL', [$this->clock->stamp(), $user->id, $user->sessionFamily]);
        $this->audit->log('auth.password_changed', 'user', $user->id, null, [], $user->id);
    }

    public function authenticateAccessToken(string $token): ?CurrentUser
    {
        $payload = $this->tokens->verifyAccess($token, $this->clock->now()->getTimestamp());
        if ($payload === null) {
            return null;
        }
        // A logged-out session must stop working immediately, not after 15 minutes.
        $alive = $this->db->value(
            'SELECT 1 FROM refresh_tokens WHERE family = ? AND revoked_at IS NULL LIMIT 1',
            [$payload['fam']],
        );
        if ($alive === null) {
            return null;
        }

        return $this->loadUser($payload['sub'], $payload['fam']);
    }

    public function loadUser(int $userId, string $family = ''): ?CurrentUser
    {
        $row = $this->db->one(
            'SELECT u.* FROM users u LEFT JOIN carriers c ON c.id = u.carrier_id WHERE u.id = ? AND u.is_active = 1 AND (u.carrier_id IS NULL OR c.is_active = 1)',
            [$userId],
        );
        if ($row === null) {
            return null;
        }
        $roles = array_map(
            static fn(array $r): array => ['role' => (string) $r['slug'], 'facility_id' => $r['facility_id'] === null ? null : (int) $r['facility_id']],
            $this->db->all(
                'SELECT r.slug, ufr.facility_id FROM user_facility_roles ufr JOIN roles r ON r.id = ufr.role_id WHERE ufr.user_id = ? ORDER BY r.id',
                [$userId],
            ),
        );
        if ($roles === []) {
            return null;
        }
        $carrierFacilities = array_map('intval', array_column(
            $this->db->all('SELECT id FROM facilities WHERE carrier_id = ? ORDER BY id', [$row['carrier_id']]),
            'id',
        ));
        $groupIds = array_map('intval', array_column(
            $this->db->all('SELECT group_id FROM staff WHERE user_id = ? AND group_id IS NOT NULL', [$userId]),
            'group_id',
        ));
        $guardianIds = array_map('intval', array_column(
            $this->db->all('SELECT id FROM guardians WHERE user_id = ?', [$userId]),
            'id',
        ));

        return new CurrentUser(
            id: (int) $row['id'],
            carrierId: (int) $row['carrier_id'],
            email: (string) $row['email'],
            firstName: (string) $row['first_name'],
            lastName: (string) $row['last_name'],
            locale: (string) $row['locale'],
            isDemo: (int) $row['is_demo'] === 1,
            roles: $roles,
            carrierFacilityIds: $carrierFacilities,
            groupIds: $groupIds,
            guardianIds: $guardianIds,
            sessionFamily: $family,
        );
    }

    private function storeRefresh(int $userId, string $family, ?string $userAgent): string
    {
        $token = $this->tokens->newOpaqueToken();
        $this->db->insert('refresh_tokens', [
            'user_id' => $userId,
            'token_hash' => TokenService::hash($token),
            'family' => $family,
            'expires_at' => $this->clock->now()->modify('+' . TokenService::REFRESH_TTL . ' seconds')->format('Y-m-d H:i:s'),
            'user_agent' => $userAgent === null ? null : mb_substr($userAgent, 0, 180),
            'created_at' => $this->clock->stamp(),
        ]);

        return $token;
    }

    private function revokeFamily(string $family): void
    {
        $this->db->execute('UPDATE refresh_tokens SET revoked_at = ? WHERE family = ? AND revoked_at IS NULL', [$this->clock->stamp(), $family]);
    }
}
