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
Only this repository is mounted (read-write, at `/var/www/html/brevrom`). The page
`htm_p.php` also loads `/dist/my-preact.js` and `/etc/dom-tools.js` from the
neighbouring `root` site, so just those two folders are mounted read-only beside it.
Nothing else in `/home/user/www` is visible to the container.

## Hyphenation cache

The web and Kindle renderers store compiled patterns and hyphenated pages in
`.hyph-cache/` at the repository root. The existing mount keeps it across
container restarts. The EPUB builder mounts the same directory read-write
beside its read-only snapshot. The cache is ignored by Git and nginx blocks
dotfiles. If a front proxy serves repository files directly, block dotfiles there too.

On a page miss, PHP loads the required languages as versioned PHP arrays so
OPcache can share them across requests. Keep this directory private to the
application user. The checksums detect accidental corruption, and only trusted
processes should have write access. Old dictionary versions can be discarded
along with the rest of the cache.

Each page and edition has one entry. PHP still assembles the page on every
request and checks its HTML against the cache, so changes to included content
and display options take effect without a manual flush. A change to the
dictionaries, hyphenator, PHP or libxml version invalidates cached results.
The legacy `htm.php` renderer generates fresh section IDs and only reuses the
compiled patterns. Word lookups are memoized within a request.

The directory can be removed to reclaim space. PHP renders normally if it
cannot write the cache. To test invalidation with isolated fixture files, run
`docker exec brevrom php /var/www/html/brevrom/container/test_hyph.php`.

## Build and run

Build the image, then run it as a systemd user service from
[`container/brevrom-docker.service`](../container/brevrom-docker.service). The
unit assumes the repository is at `~/www/brevrom` and the root site at `~/www/root`.

```sh
cd ~/www/brevrom
docker build -t localhost/brevrom:latest .

# Link the unit from the repository, so edits to it apply after a daemon-reload.
mkdir -p ~/.config/systemd/user
ln -sf ~/www/brevrom/container/brevrom-docker.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now brevrom-docker.service

# Optional: start at boot and keep running after logout. Without lingering,
# user services run only while you are logged in. This applies to all of
# your user services, not just this one.
loginctl enable-linger "$USER"
```

Check it with `systemctl --user status brevrom-docker.service` and
`curl --noproxy '*' http://127.0.0.1:8081/b/w/100_intro.php`. After rebuilding the
image or editing the unit, run `systemctl --user daemon-reload` (unit edits only) and
`systemctl --user restart brevrom-docker.service`.
Avoid `systemctl --user disable` or `reenable` unless you mean it: disabling a
linked unit also deletes the link, so it has to be linked again before `enable`.

Tested with rootless Podman (`docker` on this machine). The unit runs the container
in the foreground, so its output goes to the journal
(`journalctl --user -u brevrom-docker.service`).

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
