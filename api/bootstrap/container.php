<?php

declare(strict_types=1);

use DI\ContainerBuilder;
use KitaPlus\Auth\TokenService;
use KitaPlus\Http\Middleware\ErrorMiddleware;
use KitaPlus\Http\Support\Cookies;
use KitaPlus\Infrastructure\Database\Database;
use KitaPlus\Support\ClientIp;
use KitaPlus\Support\Clock;
use KitaPlus\Support\Config;
use KitaPlus\Support\Logger;
use KitaPlus\Support\RateLimiter;
use Psr\Container\ContainerInterface;
use Psr\Http\Message\ResponseFactoryInterface;
use Slim\Psr7\Factory\ResponseFactory;

/**
 * Builds the DI container. Services are autowired; only infrastructure
 * that needs configuration is defined here.
 */
return static function (Config $config, ?Database $database = null, ?Clock $clock = null): ContainerInterface {
    $builder = new ContainerBuilder();
    $builder->useAutowiring(true);
    $builder->addDefinitions([
        Config::class => $config,
        Clock::class => $clock ?? new Clock(),
        Database::class => $database ?? static function (Config $c): Database {
            return Database::connect((string) $c->get('DB_DRIVER', 'mysql'), [
                'path' => $c->get('DB_PATH', __DIR__ . '/../storage/kitaplus.sqlite'),
                'host' => $c->get('DB_HOST'),
                'port' => $c->int('DB_PORT', 3306),
                'name' => $c->get('DB_NAME'),
                'user' => $c->get('DB_USER'),
                'password' => $c->get('DB_PASSWORD'),
            ]);
        },
        TokenService::class => static fn(Config $c): TokenService => new TokenService($c->require('APP_SECRET')),
        Cookies::class => static fn(Config $c): Cookies => new Cookies($c->bool('COOKIE_SECURE', true)),
        Logger::class => static fn(Config $c): Logger => new Logger('php://stderr', $c->bool('LOG_ENABLED', true)),
        ClientIp::class => static fn(Config $c): ClientIp => new ClientIp((string) $c->get('TRUSTED_PROXIES', '')),
        RateLimiter::class => static fn(Database $db, Clock $clock, Config $c): RateLimiter => new RateLimiter($db, $clock, $c->bool('RATE_LIMIT_ENABLED', true)),
        ResponseFactoryInterface::class => static fn(): ResponseFactoryInterface => new ResponseFactory(),
        ErrorMiddleware::class => static fn(ResponseFactoryInterface $f, Logger $l, Config $c): ErrorMiddleware => new ErrorMiddleware($f, $l, $c->bool('APP_DEBUG', false)),
    ]);

    return $builder->build();
};
