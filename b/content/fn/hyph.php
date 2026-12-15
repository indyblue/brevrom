<?php

class hyph {
	private const MAX_PATTERN_LENGTH = 20;
	private const CACHE = __DIR__ . '/../../../.hyph-cache';
	private const DICTIONARY_DIR = __DIR__ . '/../../hyph/curr/';
	private const DICTIONARIES = [
		'la' => 'hyph.la.liturgical.txt',
		'en' => 'hyph_en_GB.dic',
	];
	private const LANGUAGES = [
		'BodyL' => 'la', 'BodyLDrop' => 'la', 'BodyLIndent' => 'la', 'BodyLSm' => 'la',
		'BodyE' => 'en', 'BodyEDrop' => 'en', 'BodyEIndent' => 'en', 'BodyESm' => 'en',
	];
	private const BOUNDARIES = "<>\t\n\r\0\x0B !\"§$%&/()=?….,;:-–_„”«»‘’'/\\‹›[]{}*+´`^|©℗®™℠¹²³";

	public $hyphen = '&shy;';
	private string $boundaryRx;
	private string $version;
	private array $sources = [];
	private array $tables = [];
	private array $words = [];

	public function __construct() {
		mb_internal_encoding('UTF-8');
		$this->boundaryRx = '/([' . preg_quote(self::BOUNDARIES, '/') . ']++)/u';

		// Hash the actual inputs, including same-size edits within one second.
		$this->version = PHP_VERSION . LIBXML_DOTTED_VERSION . hash_file('xxh128', __FILE__);
		foreach(self::DICTIONARIES as $lang => $name) {
			$this->sources[$lang] = file_get_contents(self::DICTIONARY_DIR . $name);
			$this->version .= hash('xxh128', $this->sources[$lang]);
		}
	}

	public function html($html, $page = null) {
		$this->hyphen = "\u{00AD}";
		if($page !== null) {
			// One slot per page and edition. Always check the complete input, including
			// markup from nested includes and any request-specific display options.
			$file = 'page-' . hash('xxh128', $page);
			$key = hash('xxh128', $this->version . $html);
			$cached = $this->readCache($file, $key);
			if($cached !== null) return $cached;
		}

		$dom = new DOMDocument();
		$previous = libxml_use_internal_errors(true);
		try {
			$dom->loadHTML($html);
		} finally {
			libxml_clear_errors();
			libxml_use_internal_errors($previous);
		}
		$this->walk($dom, []);
		$output = $dom->saveHTML();
		if($page !== null && $output !== false) $this->writeCache($file, $key, $output);
		return $output;
	}

	// A language applies to all descendants. VR and NH exclude only their direct
	// text children. Nested language classes still run Latin before English.
	private function walk(DOMNode $node, array $active): void {
		$class = $node instanceof DOMElement ? $node->getAttribute('class') : '';
		if(isset(self::LANGUAGES[$class])) $active[self::LANGUAGES[$class]] = true;
		$skip = $class === 'VR' || $class === 'NH';
		for($child = $node->firstChild; $child; $child = $child->nextSibling) {
			if($child instanceof DOMElement) {
				$this->walk($child, $active);
			} elseif($active && !$skip && $child instanceof DOMText) {
				$text = $child->nodeValue;
				if(isset($active['la'])) $text = $this->text($text, 'la');
				if(isset($active['en'])) $text = $this->text($text, 'en');
				$child->nodeValue = $text;
			}
		}
	}

	public function text($text, $lang) {
		if(strpbrk($text, '<>') !== false) return $this->taggedText($text, $lang);

		// Captured separators occupy the odd indexes, leaving the words at even indexes.
		$parts = preg_split($this->boundaryRx, $text, -1, PREG_SPLIT_DELIM_CAPTURE);
		$words = &$this->words[$lang][$this->hyphen];
		for($i = 0, $count = count($parts); $i < $count; $i += 2) {
			$word = $parts[$i];
			if(strlen($word) < 4) continue;
			$parts[$i] = $words[$word] ??= $this->word($word, $lang);
		}
		return implode('', $parts);
	}

	// Preserve the legacy handling of literal angle brackets in decoded text.
	private function taggedText($text, $lang) {
		$output = $plain = $tag = '';
		$closing = '';
		foreach(mb_str_split($text) as $char) {
			if($tag === '' && $char !== '<') {
				if($char === '>') {
					$output .= $this->text($plain, $lang);
					$plain = '';
				} else {
					$plain .= $char;
				}
				continue;
			}
			$tag .= $char;
			if($char !== '>') continue;
			if($closing === '' && preg_match('/^<(code|pre|script|style)[ >]/i', $tag, $match)) {
				$closing = '</' . strtolower($match[1]) . '>';
			}
			if($closing !== '' && strtolower(substr($tag, -strlen($closing))) !== $closing) continue;
			$output .= $this->text($plain, $lang) . $tag;
			$plain = $tag = $closing = '';
		}
		$output .= $this->text($plain, $lang);
		return $tag === '' ? $output : substr($output, 0, -1);
	}

	private function word($word, $lang) {
		if(str_contains($word, $this->hyphen)) return $word;
		$padded = '_' . $word . '_';
		$letters = mb_str_split($padded);
		$length = count($letters);
		if($length < 6) return $word; // Leave at least two letters on either side.

		// Match lowercase patterns, but keep the original case and character offsets.
		$lower = mb_str_split(mb_strtolower($padded));
		// Score a complete match before checking whether a longer match is possible.
		[$points, $prefixes] = $this->tables[$lang] ??= $this->dictionary($lang);
		$best = [];
		for($start = 0; $start < $length; $start++) {
			$part = '';
			$end = min($length, $start + self::MAX_PATTERN_LENGTH);
			for($i = $start; $i < $end; $i++) {
				$part .= $lower[$i];
				if(isset($points[$part])) {
					foreach($points[$part] as $offset => $weight) {
						$at = $start + $offset;
						if(($best[$at] ?? 0) < $weight) $best[$at] = $weight;
					}
				}
				if(!isset($prefixes[$part])) break;
			}
		}
		// The highest weight wins. Odd weights allow a break.
		$output = '';
		for($i = 1; $i < $length - 1; $i++) {
			$output .= $letters[$i];
			if($i >= 2 && $i <= $length - 4 && ($best[$i] ?? 0) % 2) $output .= $this->hyphen;
		}
		return $output;
	}

	// A versioned path lets OPcache share the literal tables across requests.
	// Only page misses load the languages they actually use.
	private function dictionary(string $lang): array {
		$key = hash('xxh128', $this->version . $lang);
		$path = self::CACHE . '/patterns-' . $key . '.php';
		// Verify the complete file before including it, so a damaged entry is rebuilt.
		$cached = @file_get_contents($path);
		if($cached !== false && str_contains($cached, "\n")) {
			[$header, $code] = explode("\n", $cached, 2);
			if($header === '<?php // ' . hash('xxh128', $key . $code)) {
				$tables = @include $path;
				if(is_array($tables)) return $tables;
			}
		}

		$source = preg_replace('/^\.|\.$/m', '_', $this->sources[$lang]);
		$points = $prefixes = [];
		foreach(preg_split('/[\r\n]+/', $source, -1, PREG_SPLIT_NO_EMPTY) as $pattern) {
			$letters = '';
			$weights = [];
			$offset = -1;
			foreach(mb_str_split($pattern) as $char) {
				if(ctype_digit($char)) {
					// Each digit scores the gap after the preceding letter.
					$weights[$offset] = (int)$char;
				} else {
					if($letters !== '') $prefixes[$letters] = true;
					$letters .= $char;
					$offset++;
				}
			}
			$points[$letters] = $weights;
		}

		$tables = [$points, $prefixes];
		$code = 'return ' . var_export($tables, true) . ';';
		$header = '<?php // ' . hash('xxh128', $key . $code);
		$sourceTime = filemtime(self::DICTIONARY_DIR . self::DICTIONARIES[$lang]);
		$this->publish($path, $header . "\n" . $code, $sourceTime);
		return $tables;
	}

	// Page cache files contain a fixed-length input hash, output checksum and data.
	// Missing, stale or truncated entries are rebuilt on demand.
	private function readCache(string $file, string $key): ?string {
		$data = @file_get_contents(self::CACHE . '/' . $file);
		if($data === false || !str_starts_with($data, $key)) return null;
		$size = strlen($key);
		$value = substr($data, 2 * $size);
		return hash('xxh128', $value) === substr($data, $size, $size) ? $value : null;
	}

	private function writeCache(string $file, string $key, string $value): void {
		$this->publish(self::CACHE . '/' . $file, $key . hash('xxh128', $value) . $value);
	}

	private function publish(string $path, string $data, ?int $sourceTime = null): void {
		if(!is_dir(self::CACHE) && !@mkdir(self::CACHE, 0700) && !is_dir(self::CACHE)) return;
		// Concurrent web and EPUB renders must only see complete entries.
		$tmp = $path . '.' . bin2hex(random_bytes(8));
		if(@file_put_contents($tmp, $data) !== strlen($data)) {
			@unlink($tmp);
			return;
		}
		// Immutable tables inherit the dictionary timestamp so OPcache can cache
		// them immediately instead of reparsing them during the first batch.
		if($sourceTime !== null) @touch($tmp, $sourceTime);
		if(!@rename($tmp, $path)) @unlink($tmp);
	}
}
