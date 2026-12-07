<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

/**
 * Super admin (platform) and carrier admin separation.
 */
final class PlatformTest extends IntegrationTestCase
{
    public function testSuperAdminManagesCarriersButSeesNoChildData(): void
    {
        $this->login('superadmin');
        $overview = $this->json($this->get('/platform/overview'))['data'];
        self::assertSame(2, $overview['carriers']);
        self::assertSame(140, $overview['children']);

        $carriers = $this->json($this->get('/platform/carriers'))['data'];
        self::assertSame(['Familienzentrum Bergisches Land e. V.', 'Kinderwelt Rheinland gGmbH'], array_column($carriers, 'name'));

        $this->assertProblem(403, 'forbidden', $this->get('/children'));
        $this->assertProblem(403, 'forbidden', $this->get('/children/1'));
        $this->assertProblem(403, 'forbidden', $this->get('/fee-runs'));
        $this->assertProblem(403, 'forbidden', $this->get('/reports/dashboard'));
    }

    public function testCreateAndSuspendCarrier(): void
    {
        $this->login('superadmin');
        $created = $this->post('/platform/carriers', [
            'name' => 'Kinderhaus Siebengebirge gGmbH', 'legal_form' => 'gGmbH', 'street' => 'Talweg 2', 'zip' => '53639', 'city' => 'Königswinter',
            'creditor_id' => 'DE98ZZZ09999999997', 'iban' => 'DE89370400440532013000', 'bic' => 'COBADEFFXXX',
            'admin_email' => 'admin@kinderhaus.example', 'admin_first_name' => 'Jana', 'admin_last_name' => 'Roth', 'admin_password' => 'Sehr-Sicheres-Passwort-1',
        ]);
        $this->assertStatus(201, $created);
        $carrierId = $this->json($created)['data']['id'];

        $this->cookies = [];
        $login = $this->post('/auth/login', ['email' => 'admin@kinderhaus.example', 'password' => 'Sehr-Sicheres-Passwort-1']);
        $this->assertStatus(200, $login);
        $facilities = $this->get('/facilities');
        self::assertSame([], $this->json($facilities)['data'], 'a new carrier sees nothing of other carriers');
        $this->csrf = $this->json($login)['csrf_token'];
        $facility = $this->post('/facilities', ['name' => 'Kita Drachenfels', 'short_name' => 'Drachenfels', 'street' => 'Talweg 2', 'zip' => '53639', 'city' => 'Königswinter', 'phone' => '02223 1234', 'email' => 'drachenfels@kinderhaus.example', 'capacity' => 45, 'opens_at' => '07:00', 'closes_at' => '16:30']);
        $this->assertStatus(201, $facility);
        self::assertCount(1, $this->json($this->get('/facilities'))['data']);

        $this->login('superadmin');
        $this->assertStatus(204, $this->post('/platform/carriers/' . $carrierId . '/active', ['is_active' => false]));
        $this->cookies = [];
        $this->assertStatus(401, $this->post('/auth/login', ['email' => 'admin@kinderhaus.example', 'password' => 'Sehr-Sicheres-Passwort-1']));
    }

    public function testSuperAdminCanUnlockAndDeactivateAccounts(): void
    {
        $this->login('superadmin');
        $users = $this->json($this->get('/platform/users?q=leitung&per_page=50'))['data'];
        self::assertNotEmpty($users);
        $target = $this->userId('leitung');
        $this->assertStatus(204, $this->post('/platform/users/' . $target . '/active', ['is_active' => false]));
        $this->cookies = [];
        $this->assertStatus(401, $this->post('/auth/login', ['email' => 'leitung@kitaplus.example', 'password' => self::PASSWORD]));
        $this->login('superadmin');
        $this->assertStatus(204, $this->post('/platform/users/' . $target . '/active', ['is_active' => true]));
        $this->login('leitung');
    }

    public function testCarrierAdminCannotGrantPlatformRoleOrReachPlatform(): void
    {
        $this->login('traeger');
        $this->assertProblem(403, 'forbidden', $this->get('/platform/overview'));
        $response = $this->post('/users', ['email' => 'boese@kitaplus.example', 'first_name' => 'B', 'last_name' => 'Ö', 'password' => 'Langes-Passwort-123', 'role' => 'plattform']);
        $this->assertProblem(422, 'validation', $response);
        $slugs = array_column($this->json($this->get('/roles'))['data'], 'slug');
        self::assertNotContains('plattform', $slugs);
        // Platform accounts are invisible to carrier user admin.
        $this->assertProblem(404, 'not-found', $this->request('PATCH', '/users/' . $this->userId('superadmin'), ['first_name' => 'X']));
    }

    public function testDemoSuperAdminIsReadOnly(): void
    {
        $this->login('demo-superadmin');
        $this->assertStatus(200, $this->get('/platform/carriers'));
        $this->assertProblem(403, 'demo-read-only', $this->post('/platform/users/' . $this->userId('leitung') . '/active', ['is_active' => false]));
    }
}
