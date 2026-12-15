<?php 
// Only pages inside content/ may be loaded; checked before anything is printed.
$content_page = realpath(__DIR__.'/content/'.($_GET['url'] ?? ''));
if($content_page === false || !is_file($content_page)
	|| !str_starts_with($content_page, __DIR__.'/content/')) {
	http_response_code(404);
	exit;
}
// error_reporting(E_ALL);
error_reporting(E_ALL ^ E_NOTICE ^ E_DEPRECATED);
//ini_set('display_errors', 0);

mb_internal_encoding('UTF-8');
$_GET['htm'] = 1;
$_GET['old'] = 1;
$_GET['abbrev'] = 1;
$_GET['L'] = 0;
$_GET['par'] = 1;
$_GET['long'] = 1;
$_GET['root'] = dirname(__FILE__) . '/content';
$pos = strpos($_GET['root'],'\\content');
if($pos>0)
	$_GET['root'] = substr($_GET['root'],0,$pos+8);
require $_GET['root'] . '/fn/0list.php';
$root = $_GET['root'];

$uri = $_SERVER['REQUEST_URI'];

if(array_key_exists('v',$_GET)) {
	$v = $_GET['v'];
	$uri = substr($uri,0,strpos($uri,'&'));
}
else $v = false;

ob_start(); // start buffer


///////////////////////////////////////////////////////////
// Content goes here: /////////////////////////////////////
///////////////////////////////////////////////////////////

//*
$_GET['old'] = 1;
$_GET['long'] = 1;
$_GET['weekly'] = 0;
$_GET['matins'] = 1;
$_GET['matins-l'] ??= 0; // lessons
	
$url = $_GET['url'];
require 'content/'.$url;
// */

///////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////


$txtContent = ob_get_contents(); // assign buffer contents to variable
ob_end_clean(); // end buffer and remove buffer contents

	$Body = 14;
	$BodySm = $Body - 2;
	$RubricHSm = $Body - 3.5;
	$HymnR = $Body + 2;
	$Head1 = $Body * 1.9;
	$Head0 = $Head1 + 3;
	$Head2 = $Body * 1.1;
	$Head3 = $Body * 1.1;

$html1 = '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" 
		"http://www.w3.org/TR/html4/loose.dtd">  
		<html><head>
	<title>Officium Divinum</title>
	<meta name="viewport" content="initial-scale=2"/>
	<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>
	<link href="htm.css" rel="stylesheet" type="text/css" />
	<STYLE type="text/css">
	div.h2 {display:'.($v?'auto':'none').';}
	</STYLE>
	<script type="text/javascript">
		function isVisible(el) {
			return el.getClientRects().length > 0;
		}
		function show(el) {
			el.style.display = "";
			if(!isVisible(el)) el.style.display = "block";
		}
		// A link into a collapsed section opens the sections around its target.
		document.addEventListener("click", function(e) {
			var a = e.target.closest("a");
			if(!a || !a.hash) return;
			var target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
			if(!target || isVisible(target)) return;
			for(var el = target.parentElement; el && el !== document.body; el = el.parentElement) {
				if(getComputedStyle(el).display === "none") show(el);
			}
		});
		function h10(id) {
			div2 = document.getElementById(id).style;
			if(div2!=null) {
				if(div2.display!="block") {
					div2.display="block";
				} else {
					div2.display="none";
				}
			}
		}
		// "Toggle all tags": show or hide every collapsible section.
		function name10() {
			var divs = document.querySelectorAll("div.h2");
			if(!divs.length) return;
			var display = divs[0].style.display != "block" ? "block" : "none";
			divs.forEach(function(div) { div.style.display = display; });
		}
	</script>
	<script type="text/javascript">
		// Remember which sections are on screen, per page, for the Resume button.
		document.addEventListener("DOMContentLoaded", function() {
			var divh2 = document.querySelectorAll("div.h2");
			var lastY = null;
			window.addEventListener("scroll", function() {
				if(window.scrollY < window.innerHeight/2
					|| (lastY !== null && Math.abs(lastY - window.scrollY) < 100))
					return;
				lastY = window.scrollY;
				var arr = [];
				divh2.forEach(function(div, i) {
					var br = div.getBoundingClientRect();
					if(br.top <= window.innerHeight && br.bottom > 0 && br.height > 10)
						arr.push({i: i, y: br.y});
				});
				lsWrite(arr);
			});

			document.getElementById("resume").addEventListener("click", function() {
				(lsRead() || []).forEach(function(obj) {
					var div = divh2[obj.i];
					if(!div) return;
					show(div);
					var tries = 0;
					var timer = setInterval(function() {
						var y = div.getBoundingClientRect().y;
						// Give up after 5 s, e.g. when the page cannot scroll that far.
						if(Math.abs(y - obj.y) > 50 && ++tries < 50) window.scrollBy(0, y - obj.y);
						else clearInterval(timer);
					}, 100);
				});
			});

			document.getElementById("clear").addEventListener("click", function() {
				window.localStorage.clear();
			});
		});

		function lsWrite(obj) {
			var sObj = JSON.stringify(obj);
			var sUrl = document.URL;
			window.localStorage.setItem(sUrl, sObj);
		}
		function lsRead(key) {
			if(typeof key != "string" || key.length==0)
				key = document.URL;
			var obj = null;
			try {
				var sObj = window.localStorage.getItem(key);
				var obj = JSON.parse(sObj);
			} catch(e) { }
			return obj;
		}
	</script>
	</head>
	<body id=""><div>
	<button id="resume">Resume</button> &nbsp; &nbsp; &nbsp;
	<button id="clear">Clear</button>
	<div class="Hidden2" onClick="name10()"><a href="'.$uri.
		($v?'':'&amp;v=1').'">Toggle all tags</a></div>'. "\n";


$regex=array(
	'/<draw:frame.*rel-width="(\d*)%".*href="\.\.\/([^"]*").*<\/draw:frame>/',
	'/<text:note.*text:label="([^"]*)".*<p:Footnote>(.*)<\/p>.*<\/text:note>/',
	'/<text:bookmark-ref[^>]*text:ref-name="([^"]*)"[^>]*>/',
	'/<\/text:bookmark-ref>/',
	'/<text:bookmark.*text:name="([^"]*)"\/>/',
	'/\*/',
	'/<l>/',
	'/<r>/',
	'/<sr>/',
	'/<srh>/',
	'/<snr>/',
	'/<sb>/',
	'/<si>/',
	'/<[ph]:([^\/>]*)>/',
	'/<[ph]:([^\/>]*)\/>/',
	'/<\/[ph]>/',
	'/<s:([^\/>]*)>/',
	'/<s:([^\/>]*)\/>/',
	'/<\/s>/',
	'/<table([^:>]*)>/',
	'/<td:([^\/>]*)/',
	'/<t2>([^<]*)/',
	'/<t>/',
	'/<br\/*>/',
	'/(?<!\pL)Á/u', '/(?<!\pL)É/u', '/(?<!\pL)Í/u', 
	'/(?<!\pL)Ó/u', '/(?<!\pL)Ú/u', '/(?<!\pL)Ý/u', '/(?<!\pL)Ǽ/u'
	//,'/ff/', '/fi/', '/fl/', '/ffi/', '/ffl/', '/st/', '/ct/'
);
$repl=array(
	'<img src="/b/\2 width=\1%>',
	'</td></tr><tr><td colspan=2><span style="font-size:100%;color:red">\1\2</span>',
	'<a href="#\1">',
	'</a>',
	'<a class="anchor" id="\1" name="\1"></a>',
	'<sr>*</s>',
	'<s:L>',
	'<s:Red>',
	'<s:Rubric>',
	'<s:RubricH>',
	'<s:NonRubric>',
	'<s:Bold>',
	'<s:Italic>',
	'<div class="\1">',
	'<div class="\1">&nbsp;</div>',
	'</div>',
	'<span class="\1">',
	'<span class="\1"/>',
	'</span>',
	'<table>',
	'<td class="\1"',
	'<span style="float:right;">\1</span>',
	'&nbsp;',
	'<br/>',
	'A', 'E', 'I', 'O', 'U', 'Y', 'Æ'
	//,'ﬀ', 'ﬁ', 'ﬂ', 'ﬃ', 'ﬄ', 'ﬆ', '﬇'
);
// fb00 = ff, fi, fl, ffi, ffl, x, st, ct

//'/<p:BodyLDrop>([^<]*)<t><br\/>(.*)
//	<p:BodyEDrop>([^<]*)<t><br\/>(.*)'
$txtContent = preg_replace($regex,$repl,$txtContent);

// special function to wrap various sections in a div
// this gives the ability to show/hide sections
$txtContent = preg_replace_callback(
	'/<div class="Hidden([12])">(.*)<\/div>/',
	'hdiv',
	$txtContent);

$html2 = "\n</div></body></html>\n";

$html = $html1 . $txtContent . $html2;
// handle hyphenation
//*
require 'content/fn/hyph.php';
$hyph = new hyph();
$html = $hyph->html($html);
// */

echo $html;

function hdiv($matches)
{
	$x=uniqid("t"); 
	return '</div><div class="Hidden'.$matches[1].
		'" onClick="h10(\''.$x.'\');">'.$matches[2].
		'</div><div id="'.$x.'" class="h'.$matches[1].'">';
}

?>
