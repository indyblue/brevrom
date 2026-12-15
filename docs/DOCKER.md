# Container

One Alpine image runs PHP-FPM and nginx together. It serves the web edition,
the Kindle pages and static assets itself, and is also the PHP runtime for the
EPUB, print and regression tooling. Calibre and LibreOffice run on the host.

| Port | Used by |
|---|---|
| `127.0.0.1:8081` | nginx: put a proxy (TLS, public hostname) in front of this |
| `127.0.0.1:9000` | PHP-FPM, used directly by `container/build_epubs.py` and `container/regression.py` |

The routes are listed at the top of [`container/nginx.conf`](../container/nginx.conf).
PHP errors and warnings go to the container log (`docker logs brevrom`), never into
pages or generated books; see [`container/php.ini`](../container/php.ini).
The page `htm_p.php` also loads `/dist/my-preact.js` and `/etc/dom-tools.js` from the
neighbouring `root` site, so the mounted directory is the whole `www` folder.

```sh
docker build -t localhost/brevrom:latest .

docker run --name brevrom -d --replace \
  --userns=keep-id:uid=82,gid=82 --user 0:0 \
  -v /home/user/www:/var/www/html \
  -p 127.0.0.1:8081:8081 -p 127.0.0.1:9000:9000 \
  localhost/brevrom:latest
```

Tested with rootless Podman (`docker` on this machine). The live service is the
user unit `~/.config/systemd/user/brevrom-docker.service`, which runs the same
command in the foreground; it publishes the same two ports.

A front proxy only needs to forward the brevrom paths, for example in nginx:

```nginx
location ~ ^/(b|brevrom)/ {
    proxy_pass http://127.0.0.1:8081;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
}
# Only if nothing else already serves the root site:
location = /dist/my-preact.js { proxy_pass http://127.0.0.1:8081; }
location = /etc/dom-tools.js  { proxy_pass http://127.0.0.1:8081; }
```

See [UPGRADE.md](UPGRADE.md) before changing the PHP version.
