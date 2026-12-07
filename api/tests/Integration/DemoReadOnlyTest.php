<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

final class DemoReadOnlyTest extends IntegrationTestCase
{
    /** @return iterable<string, array{string}> */
    public static function demoAccounts(): iterable
    {
        foreach (['demo-traeger', 'demo-leitung', 'demo-erzieher', 'demo-verwaltung', 'demo-eltern'] as $account) {
            yield $account => [$account];
        }
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('demoAccounts')]
    public function testDemoAccountsCanReadButNeverWrite(string $account): void
    {
        $this->login($account);
        $me = $this->json($this->get('/auth/me'))['data'];
        self::assertTrue($me['is_demo']);

        $childId = $account === 'demo-eltern' ? $this->childrenOf('demo-eltern')[0] : $this->childInFacility(1);
        $before = (int) $this->db->value('SELECT COUNT(*) FROM audit_events');
        $attempts = [
            ['POST', '/attendance/absent', ['child_id' => $childId, 'status' => 'absent_sick']],
            ['PATCH', '/children/' . $childId, ['first_name' => 'Gehackt']],
            ['PUT', '/meal-orders', ['child_id' => $childId, 'day' => '2026-12-10', 'status' => 'cancelled']],
            ['POST', '/messages', ['subject' => 'x', 'body' => 'y', 'recipient_ids' => [1]]],
            ['POST', '/auth/password', ['current_password' => self::DEMO_PASSWORD, 'new_password' => 'Neues-Passwort-123']],
            ['POST', '/fee-runs', ['period' => '2026-12', 'collection_date' => '2026-12-15']],
            ['DELETE', '/events/1', null],
        ];
        foreach ($attempts as [$method, $path, $body]) {
            $this->assertProblem(403, 'demo-read-only', $this->request($method, $path, $body, ['Idempotency-Key' => 'demo-' . $method . $path]));
        }
        self::assertSame('Lotta', $this->db->value('SELECT first_name FROM children WHERE id = ?', [$this->childrenOf('demo-eltern')[0]]));
        self::assertSame($before, (int) $this->db->value('SELECT COUNT(*) FROM audit_events'));

        // Logging out stays possible.
        $this->assertStatus(204, $this->post('/auth/logout'));
    }

    public function testDemoPasswordCannotBeLockedOutByStrangers(): void
    {
        for ($i = 0; $i < 12; $i++) {
            $this->post('/auth/login', ['email' => 'demo-leitung@kitaplus.example', 'password' => 'falsch-' . $i]);
        }
        $this->login('demo-leitung');
    }
}
