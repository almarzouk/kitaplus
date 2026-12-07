<?php

declare(strict_types=1);

namespace KitaPlus\Tests\Unit;

use KitaPlus\Support\ClientIp;
use PHPUnit\Framework\TestCase;
use Slim\Psr7\Factory\ServerRequestFactory;

final class ClientIpTest extends TestCase
{
    private function request(string $peer, ?string $xff = null): \Psr\Http\Message\ServerRequestInterface
    {
        $r = (new ServerRequestFactory())->createServerRequest('GET', '/', ['REMOTE_ADDR' => $peer]);

        return $xff === null ? $r : $r->withHeader('X-Forwarded-For', $xff);
    }

    public function testWithoutTrustedProxiesTheHeaderIsIgnored(): void
    {
        $ip = new ClientIp('');
        self::assertSame('172.18.0.5', $ip->resolve($this->request('172.18.0.5', '198.51.100.7')));
    }

    public function testBehindTrustedProxiesTheFirstUntrustedHopFromTheRightWins(): void
    {
        $ip = new ClientIp('private');
        // Browser → Caddy → Next.js → API
        self::assertSame('198.51.100.7', $ip->resolve($this->request('172.18.0.5', '198.51.100.7, 172.18.0.2')));
    }

    public function testASpoofedLeftmostEntryCannotOverrideTheRealClient(): void
    {
        $ip = new ClientIp('private');
        self::assertSame('198.51.100.7', $ip->resolve($this->request('172.18.0.5', '10.0.0.1, 203.0.113.99, 198.51.100.7, 172.18.0.2')));
    }

    public function testAnUntrustedPeerIsNeverReplaced(): void
    {
        $ip = new ClientIp('private');
        self::assertSame('203.0.113.4', $ip->resolve($this->request('203.0.113.4', '1.2.3.4')));
    }

    public function testCidrMatchingForIpv4AndIpv6(): void
    {
        $ip = new ClientIp('192.0.2.0/25, 2001:db8::/32');
        self::assertTrue($ip->isTrusted('192.0.2.100'));
        self::assertFalse($ip->isTrusted('192.0.2.200'));
        self::assertTrue($ip->isTrusted('2001:db8:1::5'));
        self::assertFalse($ip->isTrusted('2001:db9::5'));
    }
}
