#!/bin/sh
# Applies pending migrations, seeds the demo once on an empty database, then starts the server.
set -e
cd /app
php bin/console migrate
if [ "${DEMO_MODE:-false}" = "true" ] && [ ! -f storage/.seeded ]; then
  php bin/console seed && touch storage/.seeded
fi
exec "$@"
