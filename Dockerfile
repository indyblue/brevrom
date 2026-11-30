FROM docker.io/library/php:8.4.27-fpm-alpine

RUN apk add --no-cache $PHPIZE_DEPS libzip oniguruma bash vim libzip-dev oniguruma-dev linux-headers \
    && pecl install xdebug-3.4.5 \
    && docker-php-ext-install zip \
    && docker-php-ext-install mbstring \
    && docker-php-ext-enable xdebug \
    && apk del $PHPIZE_DEPS libzip-dev oniguruma-dev linux-headers \
    && echo "short_open_tag=Off" > /usr/local/etc/php/conf.d/99-short-open-tag.ini

COPY container/security.ini /usr/local/etc/php/conf.d/99-security.ini

WORKDIR /var/www/html

EXPOSE 9000 9003
