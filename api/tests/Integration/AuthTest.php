<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

final class AuthTest extends IntegrationTestCase
{
    public function testLoginSetsHardenedCookiesAndNoTokenInBody(): void
    {
        $response = $this->login('leitung');
        $cookies = implode("\n", $response->getHeader('Set-Cookie'));
        self::assertMatchesRegularExpression('/kp_at=[^;]+;.*Path=\/api;.*Secure.*HttpOnly.*SameSite=Lax/s', $cookies);
        self::assertMatchesRegularExpression('/kp_rt=[^;]+;.*Path=\/api\/v1\/auth/s', $cookies);
        self::assertStringNotContainsString($this->cookies['kp_at'], (string) $response->getBody());
        self::assertStringNotContainsString('password', (string) $response->getBody());
        $this->assertStatus(200, $this->get('/auth/me'));
    }

    public function testUnauthenticatedRequestsAreRejected(): void
    {
        $this->assertProblem(401, 'unauthorized', $this->get('/children'));
        $this->cookies = ['kp_at' => 'forged.token.value'];
        $this->assertProblem(401, 'unauthorized', $this->get('/children'));
    }

    public function testWrongPasswordGivesSameAnswerAsUnknownUser(): void
    {
        $wrong = $this->post('/auth/login', ['email' => 'leitung@kitaplus.example', 'password' => 'falsch-falsch']);
        $unknown = $this->post('/auth/login', ['email' => 'niemand@kitaplus.example', 'password' => 'falsch-falsch']);
        $this->assertStatus(401, $wrong);
        $this->assertStatus(401, $unknown);
        self::assertSame($this->json($wrong)['detail'], $this->json($unknown)['detail']);
    }

    public function testAccountLocksAfterTenFailures(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->post('/auth/login', ['email' => 'erzieher@kitaplus.example', 'password' => 'falsch-' . $i]);
        }
        // A locked account must not be distinguishable from an unknown one without the password …
        $wrong = $this->post('/auth/login', ['email' => 'erzieher@kitaplus.example', 'password' => 'noch-falsch']);
        $this->assertStatus(401, $wrong);
        // … but the real owner learns why the login fails.
        $response = $this->post('/auth/login', ['email' => 'erzieher@kitaplus.example', 'password' => self::PASSWORD]);
        $this->assertStatus(423, $response);
        $this->clock->freeze('2026-12-07 10:50:00');
        $this->login('erzieher');
    }

    public function testBehindATrustedProxyTheForwardedClientIpIsLogged(): void
    {
        $this->configOverrides = ['TRUSTED_PROXIES' => '203.0.113.0/24'];
        $this->boot();
        $this->post('/auth/login', ['email' => 'leitung@kitaplus.example', 'password' => self::PASSWORD], ['X-Forwarded-For' => '198.51.100.7']);
        $ip = $this->db->value("SELECT ip FROM audit_events WHERE action = 'auth.login' ORDER BY id DESC LIMIT 1");
        self::assertSame('198.51.100.0', $ip);
    }

    public function testLoginIsRateLimitedPerIp(): void
    {
        $this->configOverrides = ['RATE_LIMIT_ENABLED' => 'true'];
        $this->boot();
        for ($i = 0; $i < 10; $i++) {
            $this->post('/auth/login', ['email' => 'x' . $i . '@kitaplus.example', 'password' => 'falsch']);
        }
        $response = $this->post('/auth/login', ['email' => 'leitung@kitaplus.example', 'password' => self::PASSWORD]);
        $this->assertProblem(429, 'rate-limited', $response);
        self::assertNotSame('', $response->getHeaderLine('Retry-After'));
    }

    public function testUnsafeRequestsNeedCsrfToken(): void
    {
        $this->login('leitung');
        $childId = $this->childInFacility(1);
        $response = $this->request('POST', '/attendance/absent', ['child_id' => $childId, 'status' => 'absent_sick'], ['X-CSRF-Token' => 'wrong']);
        $this->assertProblem(403, 'csrf', $response);
    }

    public function testRefreshRotatesAndDetectsReuse(): void
    {
        $this->login('leitung');
        $old = $this->cookies['kp_rt'];
        $this->assertStatus(200, $this->post('/auth/refresh'));
        $new = $this->cookies['kp_rt'];
        self::assertNotSame($old, $new);

        // Replaying the old refresh token revokes the whole session family.
        $this->cookies['kp_rt'] = $old;
        $this->assertStatus(401, $this->post('/auth/refresh'));
        $this->cookies['kp_rt'] = $new;
        $this->assertStatus(401, $this->post('/auth/refresh'));
    }

    public function testAccessTokenExpiresAfterFifteenMinutes(): void
    {
        $this->login('leitung');
        $this->clock->freeze('2026-12-07 10:46:00');
        $this->assertStatus(401, $this->get('/auth/me'));
        $this->assertStatus(200, $this->post('/auth/refresh'));
        $this->assertStatus(200, $this->get('/auth/me'));
    }

    public function testLogoutInvalidatesTheAccessTokenImmediately(): void
    {
        $this->login('leitung');
        $access = $this->cookies['kp_at'];
        $this->assertStatus(204, $this->post('/auth/logout'));
        $this->cookies = ['kp_at' => $access];
        $this->assertStatus(401, $this->get('/auth/me'));
    }

    public function testErrorsUseProblemJsonAndSecurityHeaders(): void
    {
        $response = $this->get('/does-not-exist');
        $this->assertStatus(404, $response);
        self::assertStringStartsWith('application/problem+json', $response->getHeaderLine('Content-Type'));
        self::assertSame('nosniff', $response->getHeaderLine('X-Content-Type-Options'));
        self::assertStringContainsString("default-src 'none'", $response->getHeaderLine('Content-Security-Policy'));
        self::assertStringContainsString('no-store', $response->getHeaderLine('Cache-Control'));
    }
}
