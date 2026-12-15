<?php

// Chant notation over a plain-text fallback. $chant names a chant in root's chant/data/: a
// GregoBase id (30 → gregobase/30.gabc) or a local name (crux_fidelis → crux_fidelis.gabc).
// $text prints the text version (any of the usual helpers). Only the web edition sets
// $_GET['chant']: there the text is wrapped in a .chant-block whose data-gabc names the chant,
// and htm_p.js fetches and draws it with root's renderer, hiding the text once it has drawn.
// Every other edition gets the text alone.
function chant($chant, callable $text) {
	if(empty($_GET['chant'])) return $text();
	echo "\n<div class=\"chant-block\" data-gabc=\"" . htmlspecialchars($chant) . "\"><div class=\"chant-text\">\n";
	$text();
	echo "</div></div>\n";
}
