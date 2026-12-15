# Validating a PHP upgrade

Use Python 3 and rootless Podman (`docker` on this machine). Keep the current
container running until validation passes. Do not generate test books against
the live `/home/user/www/brevrom` mount.

1. Update the pinned PHP version in `Dockerfile` to a supported security release.
   Check PHP migration notes, extension compatibility, and advisories. If an
   advisory needs a temporary php.ini mitigation, add it to `container/php.ini`
   with a comment naming the release that fixes it.

2. Build a separate candidate and validate it:

   ```sh
   cd /home/user/www/brevrom
   docker build -t localhost/brevrom:php-candidate .
   python3 container/regression.py run --candidate localhost/brevrom:php-candidate
   ```

   The check copies the current source into separate web roots, uses the running
   container's exact image as the baseline, and publishes temporary FPM ports on
   `127.0.0.1` only. It preserves a rollback image and the original `b.xml`, and
   removes its test containers when finished. Captures and diffs stay outside Git
   in `~/.local/state/brevrom-php-upgrade/`.

3. Require exit code **0** and review the printed `summary.json` and
   `after-content/comparison.json`. The suite currently covers 276 requests:
   all content linked from the web/Kindle menus through three renderers,
   Latin/English Kindle output, selected display options, and both book modes.
   It compares HTML, response status/type, generated XML, and uncompressed ODT
   members. Only `htm.php`'s changing section IDs are normalized, with their
   targets checked. ZIP timestamps are excluded by comparing archive members.

   A separate raw pass checks for changed warnings. The content pass logs
   diagnostics instead of embedding them in HTML; this is a test-only setting. Inspect existing warnings too. For any
   changes, review captured responses/diffs before proceeding. Add important new
   routes/options to `cases()` as the application grows. If the saved `b.xml`
   differs from the regenerated baseline, investigate stale output/source drift.
   Browser interactions and LibreOffice/PDF pagination need a separate manual
   check when their inputs or tooling change.

4. After validation, retain the rollback tag printed in `summary.json`, then
   switch the service to the tested image:

   ```sh
   docker tag localhost/brevrom:php-candidate localhost/brevrom:latest
   systemctl --user restart brevrom-docker.service
   timeout 20 sh -c 'until docker exec brevrom php -v 2>/dev/null; do sleep 0.2; done'
   curl --fail --noproxy '*' 'http://localhost/b/w/100_intro.php' -o /tmp/brevrom-smoke.html
   ```

   Check your usual pages. Validation has not overwritten live book outputs;
   regenerate them through your normal workflow when needed.

5. To roll back, substitute the preserved tag from `summary.json`:

   ```sh
   docker tag localhost/brevrom:rollback-TIMESTAMP localhost/brevrom:latest
   systemctl --user restart brevrom-docker.service
   ```

   Retain validation captures and the rollback image until satisfied. Python
   bytecode/cache files are ignored; keep the regression script and the PHP
   configuration in version control.
