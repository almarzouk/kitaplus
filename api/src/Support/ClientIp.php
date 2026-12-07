<?php

declare(strict_types=1);

namespace KitaPlus\Support;

use Psr\Http\Message\ServerRequestInterface;

/**
 * Resolves the real client IP behind reverse proxies.
 *
 * X-Forwarded-For is only honoured when the direct peer is a trusted proxy;
 * the chain is then walked from the right and the first untrusted hop wins,
 * so a client cannot spoof its address by sending its own header.
 */
final class ClientIp
{
    /** @var list<array{string, int}> */
    private array $ranges = [];

    /** @param string $trusted comma-separated CIDRs, or "private" for loopback + private networks */
    public function __construct(string $trusted = '')
    {
        foreach (array_filter(array_map('trim', explode(',', $trusted))) as $entry) {
            $cidrs = $entry === 'private'
                ? ['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '::1/128', 'fc00::/7']
                : [$entry];
            foreach ($cidrs as $cidr) {
                [$net, $bits] = str_contains($cidr, '/') ? explode('/', $cidr, 2) : [$cidr, null];
                $bin = @inet_pton($net);
                if ($bin === false) {
                    continue;
                }
                $this->ranges[] = [$bin, $bits === null ? strlen($bin) * 8 : (int) $bits];
            }
        }
    }

    public function resolve(ServerRequestInterface $request): ?string
    {
        $peer = $request->getServerParams()['REMOTE_ADDR'] ?? null;
        if (!is_string($peer) || filter_var($peer, FILTER_VALIDATE_IP) === false) {
            return null;
        }
        if (!$this->isTrusted($peer)) {
            return $peer;
        }
        $hops = array_map('trim', explode(',', $request->getHeaderLine('X-Forwarded-For')));
        $ip = $peer;
        for ($i = count($hops) - 1; $i >= 0; $i--) {
            if (filter_var($hops[$i], FILTER_VALIDATE_IP) === false) {
                break;
            }
            $ip = $hops[$i];
            if (!$this->isTrusted($ip)) {
                break;
            }
        }

        return $ip;
    }

    public function isTrusted(string $ip): bool
    {
        $bin = @inet_pton($ip);
        if ($bin === false) {
            return false;
        }
        foreach ($this->ranges as [$net, $bits]) {
            if (strlen($net) !== strlen($bin)) {
                continue;
            }
            $bytes = intdiv($bits, 8);
            if (substr($bin, 0, $bytes) !== substr($net, 0, $bytes)) {
                continue;
            }
            $rest = $bits % 8;
            if ($rest === 0) {
                return true;
            }
            $mask = (0xFF << (8 - $rest)) & 0xFF;
            if ((ord($bin[$bytes]) & $mask) === (ord($net[$bytes]) & $mask)) {
                return true;
            }
        }

        return false;
    }
}
