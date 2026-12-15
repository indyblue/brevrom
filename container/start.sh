#!/bin/sh
# Run PHP-FPM and nginx together. If either exits, stop the other and exit
# non-zero so the service manager restarts the container.
set -u

php-fpm & fpm=$!
nginx -g 'daemon off;' & web=$!

# The base image's stop signal is SIGQUIT, which both treat as a graceful stop.
stop() {
    kill -"$1" "$fpm" "$web" 2>/dev/null
    wait
    exit 0
}
trap 'stop QUIT' QUIT
trap 'stop TERM' TERM INT

while kill -0 "$fpm" 2>/dev/null && kill -0 "$web" 2>/dev/null; do
    sleep 2 &
    wait $!
done

echo "brevrom: php-fpm or nginx exited; stopping container" >&2
kill -TERM "$fpm" "$web" 2>/dev/null
wait
exit 1
