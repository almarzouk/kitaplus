<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Integration;

use KitaPlus\Modules\Waitlist\WaitlistService;

/**
 * Public pre-registration → points → offer → acceptance → contract,
 * and automatic expiry to the next family.
 */
final class WaitlistTest extends IntegrationTestCase
{
    /** @return array<string, mixed> */
    private function application(array $overrides = []): array
    {
        return $overrides + [
            'facility_id' => 1,
            'child_first_name' => 'Ida',
            'child_last_name' => 'Testfamilie',
            'child_birth_date' => '2025-09-01',
            'desired_start' => '2027-02-01',
            'desired_hours' => 35,
            'guardian_first_name' => 'Petra',
            'guardian_last_name' => 'Testfamilie',
            'guardian_email' => 'petra.testfamilie@eltern.example',
            'street' => 'Venloer Straße 1',
            'zip' => '50823',
            'city' => 'Köln',
            'sibling_in_facility' => true,
            'both_parents_working' => true,
            'single_parent' => true,
            'lives_in_municipality' => true,
            'privacy_accepted' => true,
        ];
    }

    public function testFullJourneyFromPublicFormToContract(): void
    {
        $this->assertStatus(200, $this->get('/public/facilities'));
        $this->assertProblem(422, 'validation', $this->post('/public/pre-registrations', $this->application(['privacy_accepted' => false])));
        $this->assertProblem(422, 'validation', $this->post('/public/pre-registrations', $this->application(['website' => 'http://spam'])));

        $created = $this->post('/public/pre-registrations', $this->application());
        $this->assertStatus(201, $created);
        $credentials = $this->json($created)['data'];
        self::assertMatchesRegularExpression('/^VA-[0-9A-F]{6}$/', $credentials['reference']);
        self::assertSame(1, (int) $this->db->value('SELECT COUNT(*) FROM pre_registrations WHERE reference = ? AND access_token_hash <> ?', [$credentials['reference'], $credentials['token']]), 'only a hash of the token is stored');

        // Wrong token reveals nothing.
        $this->assertStatus(404, $this->post('/public/pre-registrations/status', ['reference' => $credentials['reference'], 'token' => str_repeat('a', 43)]));
        $status = $this->json($this->post('/public/pre-registrations/status', $credentials))['data'];
        self::assertSame('waiting', $status['status']);

        // Highest score: all criteria apply.
        $this->login('leitung');
        $list = $this->json($this->get('/pre-registrations?facility_id=1&status=waiting'))['data'];
        self::assertSame($credentials['reference'], $list[0]['reference']);
        self::assertSame(1, $list[0]['rank']);
        $regId = $list[0]['id'];

        $this->assertStatus(201, $this->post('/place-offers', ['pre_registration_id' => $regId, 'start_date' => '2027-01-01', 'weekly_hours' => 35, 'group_id' => 1]));
        $offer = $this->json($this->post('/public/pre-registrations/status', $credentials))['data']['offer'];
        self::assertSame('open', $offer['status']);

        $this->assertStatus(200, $this->post('/public/place-offers/accept', $credentials));
        $converted = $this->post('/pre-registrations/' . $regId . '/convert', [], ['Idempotency-Key' => 'convert-' . $regId]);
        $this->assertStatus(201, $converted);
        $result = $this->json($converted)['data'];
        self::assertNotEmpty($result['temporary_password']);
        self::assertSame('contracted', $this->db->value('SELECT status FROM pre_registrations WHERE id = ?', [$regId]));

        // The new parent can sign in and sees exactly the new child.
        $this->cookies = [];
        $this->csrf = null;
        $login = $this->post('/auth/login', ['email' => 'petra.testfamilie@eltern.example', 'password' => $result['temporary_password']]);
        $this->assertStatus(200, $login);
        $this->csrf = $this->json($login)['csrf_token'];
        $children = $this->json($this->get('/parent/overview'))['data']['children'];
        self::assertSame([$result['child_id']], array_column($children, 'id'));
    }

    public function testExpiredOfferMovesToNextFamily(): void
    {
        $open = $this->db->one("SELECT o.id, o.pre_registration_id, p.facility_id FROM place_offers o JOIN pre_registrations p ON p.id = o.pre_registration_id WHERE o.status = 'open' LIMIT 1");
        self::assertNotNull($open);
        $next = $this->db->value(
            "SELECT p.id FROM pre_registrations p JOIN waitlist_scores s ON s.pre_registration_id = p.id WHERE p.facility_id = ? AND p.status = 'waiting' ORDER BY s.score DESC, p.created_at ASC LIMIT 1",
            [$open['facility_id']],
        );
        $this->clock->freeze('2026-12-20 12:00:00');
        $expired = $this->container->get(WaitlistService::class)->expireOffers();

        self::assertGreaterThanOrEqual(1, $expired);
        self::assertSame('expired', $this->db->value('SELECT status FROM place_offers WHERE id = ?', [$open['id']]));
        self::assertSame('offered', $this->db->value('SELECT status FROM pre_registrations WHERE id = ?', [$next]));
        self::assertSame(1, (int) $this->db->value("SELECT COUNT(*) FROM place_offers WHERE pre_registration_id = ? AND status = 'open'", [$next]));
    }

    public function testLateAcceptanceIsRefused(): void
    {
        $this->login('leitung');
        $created = $this->json($this->post('/public/pre-registrations', $this->application(['guardian_email' => 'spaet@eltern.example'])))['data'];
        $regId = (int) $this->db->value('SELECT id FROM pre_registrations WHERE reference = ?', [$created['reference']]);
        $this->assertStatus(201, $this->post('/place-offers', ['pre_registration_id' => $regId, 'start_date' => '2027-01-01', 'weekly_hours' => 35]));
        $this->clock->freeze('2026-12-22 12:00:00');
        $this->assertProblem(422, 'offer-expired', $this->post('/public/place-offers/accept', $created));
    }

    public function testEducatorHasNoWaitlistAccess(): void
    {
        $this->login('erzieher');
        $this->assertProblem(403, 'forbidden', $this->get('/pre-registrations?facility_id=1'));
    }
}
