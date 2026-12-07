# syntax=docker/dockerfile:1
# KitaPlus API: FrankenPHP (Caddy + PHP 8.4) serves public/index.php.
FROM composer:2 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --optimize-autoloader --no-scripts

FROM dunglas/frankenphp:1-php8.4-alpine AS prod
RUN install-php-extensions pdo_mysql pdo_sqlite mbstring gd opcache \
 && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
 && printf 'expose_php=Off\nmemory_limit=128M\nopcache.validate_timestamps=0\n' > "$PHP_INI_DIR/conf.d/kitaplus.ini"
ENV SERVER_NAME=":8080" APP_ENV=production
WORKDIR /app
COPY --from=vendor /app/vendor ./vendor
COPY bin ./bin
COPY bootstrap ./bootstrap
COPY config ./config
COPY database ./database
COPY public ./public
COPY src ./src
COPY docker/Caddyfile /etc/frankenphp/Caddyfile
COPY docker/entrypoint.sh /usr/local/bin/kitaplus-entrypoint
RUN mkdir -p storage/files storage/logs \
 && adduser -D -u 10001 kitaplus \
 && chown -R kitaplus:kitaplus storage /data /config \
 && chmod +x /usr/local/bin/kitaplus-entrypoint
USER kitaplus
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/api/v1/health || exit 1
ENTRYPOINT ["kitaplus-entrypoint"]
CMD ["frankenphp", "run", "--config", "/etc/frankenphp/Caddyfile"]
