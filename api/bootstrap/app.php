<?php

declare(strict_types=1);

use KitaPlus\Http\Middleware\ErrorMiddleware;
use KitaPlus\Http\Middleware\RequestContextMiddleware;
use Psr\Container\ContainerInterface;
use Slim\App;
use Slim\Factory\AppFactory;

/**
 * Creates the Slim application (PSR-15 pipeline).
 */
return static function (ContainerInterface $container): App {
    AppFactory::setContainer($container);
    $app = AppFactory::create();

    (require __DIR__ . '/../config/routes.php')($app, $container);

    // Middleware runs last-added first: context → errors → routing → body parsing.
    $app->addBodyParsingMiddleware();
    $app->addRoutingMiddleware();
    $app->add(ErrorMiddleware::class);
    $app->add(RequestContextMiddleware::class);

    return $app;
};
