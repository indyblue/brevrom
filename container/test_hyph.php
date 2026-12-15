<?php
// Run with PHP CLI. Use a private fixture so the real cache and dictionaries stay untouched.
if(PHP_SAPI !== 'cli') exit;

function check($ok, $message) {
	if(!$ok) throw new RuntimeException($message);
}

$root = sys_get_temp_dir() . '/brevrom-test-' . bin2hex(random_bytes(8));
$cache = "$root/.hyph-cache";
$dict = "$root/b/hyph/curr";
$fn = "$root/b/content/fn";
mkdir($fn, 0700, true);
mkdir($dict, 0700, true);
try {
	copy(__DIR__ . '/../b/content/fn/hyph.php', "$fn/hyph.php");
	require "$fn/hyph.php";
	$latin = "$dict/hyph.la.liturgical.txt";
	file_put_contents($latin, ".de1us.\n");
	file_put_contents("$dict/hyph_en_GB.dic", ".de2us.\n");

	$input = '<html><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"></head>'
		. '<body><div class="BodyL" id="test">Deus <span class="VR">Deus</span> '
		. '<span class="NH">Deus <b>Deus</b></span></div><div class="BodyE">Deus</div></body></html>';
	$render = static fn($html) => (new hyph())->html($html, 'test');
	$first = $render($input);
	check(substr_count($first, "De\u{ad}us") === 2, 'Check language and direct parent exclusions');

	// A page hit bypasses both dictionaries. A miss must repair damaged PHP
	// tables before loading them, even when their original length is unchanged.
	$tables = glob("$cache/patterns-*.php");
	check(count($tables) === 2, 'One compiled table per language');
	$original = [];
	foreach($tables as $path) {
		$original[$path] = file_get_contents($path);
		file_put_contents($path, substr_replace($original[$path], '!', -1));
	}

	$page = glob("$cache/page-*")[0];
	touch($page, 100);
	$second = $render($input);
	clearstatcache();
	check($second === $first && filemtime($page) === 100, 'A cache hit should avoid rewriting');
	foreach($tables as $path) {
		check(file_get_contents($path) !== $original[$path], 'Page hit should skip dictionary loading');
	}
	file_put_contents($page, substr(file_get_contents($page), 0, -10));
	check($render($input) === $first, 'Truncated cache entry');
	foreach($tables as $path) {
		check(file_get_contents($path) === $original[$path], 'Damaged dictionary should be rebuilt');
	}
	$upper = $render(str_replace('Deus', 'DEUS', $input));
	check(substr_count($upper, "DE\u{ad}US") === 2, 'Changed input and casing');
	check($render($input) === $first && count(glob("$cache/page-*")) === 1, 'Reuse the same page slot');

	$mtime = filemtime($latin);
	file_put_contents($latin, ".de2us.\n");
	touch($latin, $mtime);
	check(!str_contains($render($input), "\u{ad}"), 'Same-size dictionary edit with unchanged timestamp');
	echo "Hyphenation and cache checks passed.\n";
} finally {
	foreach(glob("$cache/*") as $path) unlink($path);
	if(is_dir($cache)) rmdir($cache);
	foreach([$fn, $dict] as $dir) {
		foreach(glob("$dir/*") as $path) unlink($path);
		rmdir($dir);
		rmdir(dirname($dir));
	}
	rmdir("$root/b");
	rmdir($root);
}
