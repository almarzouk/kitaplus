<?php

// Router for the PHP built-in server in local development only:
// php -S 127.0.0.1:8640 -t public public/router.php
declare(strict_types=1);

if (PHP_SAPI !== 'cli-server') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/index.php';
