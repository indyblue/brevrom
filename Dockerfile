FROM docker.io/library/php:8.4.27-fpm-alpine

# mbstring is already built into the base image; zip is not.
RUN apk add --no-cache nginx libzip \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS libzip-dev \
    && docker-php-ext-install zip \
    && apk del .build-deps \
    && rm -f /etc/nginx/http.d/default.conf

COPY container/php.ini /usr/local/etc/php/conf.d/90-brevrom.ini
COPY container/security.ini /usr/local/etc/php/conf.d/99-security.ini
COPY container/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=755 container/start.sh /usr/local/bin/brevrom-start

WORKDIR /var/www/html

# 8081: nginx (static files, routing, PHP). 9000: PHP-FPM, used directly by
# the EPUB and regression tooling.
EXPOSE 8081 9000
CMD ["brevrom-start"]
