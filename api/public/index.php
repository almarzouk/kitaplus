<?php

declare(strict_types=1);

use KitaPlus\Support\Config;

require __DIR__ . '/../vendor/autoload.php';

date_default_timezone_set('UTC');

$config = Config::fromEnvironment(__DIR__ . '/../.env');
$container = (require __DIR__ . '/../bootstrap/container.php')($config);
$app = (require __DIR__ . '/../bootstrap/app.php')($container);
$app->run();
