FROM docker.io/library/php:8.6.0-fpm-alpine

# Neither mbstring nor zip is built into the 8.6 base image.
RUN apk add --no-cache nginx libzip oniguruma \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS libzip-dev oniguruma-dev \
    && docker-php-ext-install mbstring zip \
    && apk del .build-deps \
    && rm -f /etc/nginx/http.d/default.conf

COPY container/php.ini /usr/local/etc/php/conf.d/90-brevrom.ini
COPY container/nginx.conf /etc/nginx/nginx.conf
COPY --chmod=755 container/start.sh /usr/local/bin/brevrom-start

WORKDIR /var/www/html

# 8081: nginx (static files, routing, PHP). 9000: PHP-FPM, used directly by
# the EPUB and regression tooling.
EXPOSE 8081 9000
CMD ["brevrom-start"]
