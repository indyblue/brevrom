#!/usr/bin/env python3
"""Render Kindle pages through isolated PHP-FPM, then build and check both EPUBs."""
import argparse
from collections import deque
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import posixpath
import re
import shutil
import subprocess
import tempfile
import time
from urllib.parse import unquote, urljoin, urlsplit
import uuid
import zipfile

from lxml import etree, html
from regression import fcgi

SOURCE = Path(__file__).resolve().parent.parent
BASE = 'http://localhost/brevrom/b/'
PROFILES = {'parvum': 'breviary_parvum.epub', 'br': 'breviary_br.epub'}


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


@contextmanager
def renderer(container, work):
    """Use the current runtime with a fresh link cache, without touching live output."""
    info = json.loads(subprocess.check_output(['docker', 'inspect', container]))[0]
    source = work / 'source' / 'brevrom'
    shutil.copytree(SOURCE, source, symlinks=True,
                    ignore=shutil.ignore_patterns('.git', 'output', '__pycache__'))
    name = 'brevrom-epub-' + uuid.uuid4().hex[:10]
    run('docker', 'run', '-d', '--name', name,
        '--userns=keep-id:uid=82,gid=82', '--user', '0:0',
        '-v', f'{source.parent}:/var/www/html:ro',
        '-p', '127.0.0.1::9000', info['Image'], stdout=subprocess.DEVNULL)
    try:
        info = json.loads(subprocess.check_output(['docker', 'inspect', name]))[0]
        yield int(info['NetworkSettings']['Ports']['9000/tcp'][0]['HostPort'])
    finally:
        run('docker', 'rm', '-f', name, stdout=subprocess.DEVNULL)


def local_path(url, current):
    url = urlsplit(urljoin(BASE + current, url))
    if url.scheme not in ('http', 'https') or url.netloc != 'localhost':
        return None
    path = unquote(url.path)
    for prefix in ('/brevrom/b/', '/b/'):
        if path.startswith(prefix):
            path = posixpath.normpath(path[len(prefix):])
            if path.startswith('../') or path.startswith('/'):
                raise ValueError(f'Unsafe local path: {url.geturl()}')
            return path, unquote(url.fragment)
    raise ValueError(f'Unexpected local URL: {url.geturl()}')


def static_path(path):
    return path[:-4] + '.html' if path.endswith('.php') else path


def epub_typography(doc):
    """Apply the old first-letter.js --brev presentation before Calibre converts."""
    for span in doc.xpath('//span[@class="Bold"]'):
        span.drop_tag()
    for el in doc.xpath('//div[@class="BodyDrop" or @class="BodyLDrop" or @class="BodyEDrop"]'):
        # The source sometimes puts two opening verses in one drop-cap paragraph.
        # Keep the language's body style: the next sibling can be a 2pt spacer
        # or rule (not another verse), especially after the two-verse Psalm 116.
        body_class = el.get('class').removesuffix('Drop')
        for br in list(el.findall('br')):
            new = etree.Element('div', {'class': body_class})
            new.text = br.tail
            br.tail = None
            children = list(el)
            for child in children[children.index(br) + 1:]:
                new.append(child)
            el.remove(br)
            el.addnext(new)
        # Preserve inline rubrics while wrapping only the first nonspace letter.
        for text in el.xpath('.//text()'):
            match = re.search(r'\S', str(text))
            if not match:
                continue
            parent = text.getparent()
            prefix, letter, rest = str(text)[:match.start()], str(text)[match.start()], str(text)[match.start()+1:]
            span = etree.Element('span', {'class': 'fl-drop'})
            span.text, span.tail = letter, rest
            if text.is_tail:
                parent.tail = prefix
                parent.addnext(span)
            else:
                parent.text = prefix
                parent.insert(0, span)
            break


def stylesheet():
    css = (SOURCE / 'b/htm_k.css').read_text()
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    css = css.replace(':first-letter', ' .fl-drop')
    css += '''\n/* Kindle drop caps previously applied by first-letter.js --brev. */
.fl-drop {font-family: BlackLetter; line-height: 1; padding: 0 0.1em;
 margin-right: 0.1em; font-size: 2.1em; border: 3px double black; float: left;}
'''
    return css


def export_html(port, destination, jobs):
    destination.mkdir()
    menu = (SOURCE / 'b/htm_k.htm').read_text()
    head, content = menu.split('<!-- sec1 -->', 1)
    parvum, br = content.split('<!-- sec3 -->', 1)
    menus = {'parvum': head + parvum + '</body></html>', 'br': head + br}
    queue, seen, docs = deque(), set(), {}

    def save(text, path):
        doc = html.document_fromstring(text)
        for script in doc.xpath('//script'):
            script.drop_tree()
        for el in doc.xpath('//*[@href or @src]'):
            for attr in ('href', 'src'):
                value = el.get(attr)
                if value is None:
                    continue
                target = local_path(value, path)
                if target is None:
                    continue
                target_path, fragment = target
                if target_path.startswith('kindle/') and target_path.endswith('.php'):
                    queue.append(target_path)
                elif target_path != path:
                    asset = SOURCE / 'b' / target_path
                    if not asset.is_file():
                        raise ValueError(f'Unsupported asset/link: {path}: {value}')
                    target_asset = destination / target_path
                    target_asset.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(asset, target_asset)
                relative = posixpath.relpath(static_path(target_path), posixpath.dirname(static_path(path)) or '.')
                el.set(attr, relative + ('#' + fragment if fragment else ''))
        epub_typography(doc)
        out = destination / static_path(path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(html.tostring(doc, encoding='utf-8', doctype='<!DOCTYPE html>'))
        docs[static_path(path)] = doc

    for profile, text in menus.items():
        save(text, f'htm_k_{profile}.html')
    def fetch(path):
        route = path[len('kindle/'):]
        lang = 'en' if route.startswith('en/') else 'la'
        if lang == 'en':
            route = route[3:]
        body, errors, headers = fcgi(port, 'htm_k.php', {'url': route, 'lang': lang},
                                     '/brevrom/b/' + path, True)
        if errors or any(k == 'status' and not v.startswith('200') for k, v in headers):
            raise RuntimeError(f'PHP failed for {path}: {errors.decode(errors="replace")} {headers}')
        if re.search(rb'(?:Fatal error|Uncaught exception|Warning:|Parse error)', body):
            raise RuntimeError(f'PHP diagnostics in {path}')
        return body

    # Warm the bookmark cache once before concurrent FPM requests can see it.
    first = queue.popleft()
    seen.add(first)
    save(fetch(first), first)
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        while queue:
            batch = []
            while queue:
                path = queue.popleft()
                if path not in seen:
                    seen.add(path)
                    batch.append(path)
            for path, body in zip(batch, pool.map(fetch, batch)):
                save(body, path)
            print(f'Rendered {len(seen)} Kindle pages', flush=True)
    (destination / 'htm_k.css').write_text(stylesheet())
    for font in ('FancyVR.ttf', 'oldlondon.ttf'):
        target = destination / 'font' / font
        target.parent.mkdir(exist_ok=True)
        shutil.copy2(SOURCE / 'b/font' / font, target)
    # Check every repaired reference BEFORE conversion too.
    errors = []
    for path, doc in docs.items():
        for link in doc.xpath('//*[@href]'):
            value = urlsplit(link.get('href'))
            if value.scheme or value.netloc:
                continue
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), unquote(value.path))) if value.path else path
            if target not in docs:
                if not (destination / target).is_file():
                    errors.append(f'{path}: missing file {link.get("href")}')
            elif value.fragment:
                frag = unquote(value.fragment)
                if not docs[target].xpath('//*[@id=$f or @name=$f]', f=frag):
                    errors.append(f'{path}: missing anchor {link.get("href")}')
    if errors:
        raise RuntimeError('\n'.join(errors))
    print(f'Validated {len(seen)} rendered pages and all static link targets', flush=True)
    return len(seen)


def finish_typography(path):
    """Match the historical post-Calibre drop-cap sizes and English indentation.

    Calibre rescales font sizes during conversion, so the old postprocessor's
    2.1em declaration must be applied afterward, not only to the input CSS.
    """
    replacement = path.with_suffix('.typography.epub')
    with zipfile.ZipFile(path) as source, zipfile.ZipFile(replacement, 'w') as target:
        for info in source.infolist():
            data = source.read(info.filename)
            if info.filename.endswith('stylesheet.css'):
                css = data.decode()
                css, count = re.subn(
                    r'([^{}]*\.fl-drop[^{}]*\{)[^}]*}',
                    lambda m: m[1] + '\n line-height: 1; padding: 0 0.1em; margin-right: 0.1em;'
                    '\n font-size: 2.1em; border: 3px double black; float: left;\n}', css)
                if not count:
                    raise RuntimeError('Calibre lost the drop-cap CSS class')
                css = re.sub(r'(\.body[le]\s.*\n)(\s*)(.*)',
                             lambda m: m[1] + ('' if 'text-indent' in m[3] else m[2] + 'text-indent: 1em;\n') + m[2] + m[3],
                             css, count=1)
                data = css.encode()
            target.writestr(info, data)
    os.replace(replacement, path)


def check_epub(path):
    """Check package, XML, resources, spine, TOC and internal fragment links."""
    errors = []
    with zipfile.ZipFile(path) as archive:
        if archive.testzip():
            errors.append('ZIP checksum failure')
        first = archive.infolist()[0]
        if first.filename != 'mimetype' or first.compress_type != zipfile.ZIP_STORED or archive.read('mimetype') != b'application/epub+zip':
            errors.append('Invalid EPUB mimetype entry')
        container = etree.fromstring(archive.read('META-INF/container.xml'))
        opf_path = container.xpath('string(//*[local-name()="rootfile"]/@full-path)')
        opf = etree.fromstring(archive.read(opf_path))
        base = posixpath.dirname(opf_path)
        items, xml = {}, {}
        for item in opf.xpath('//*[local-name()="manifest"]/*'):
            name = posixpath.normpath(posixpath.join(base, unquote(item.get('href'))))
            items[item.get('id')] = (name, item.get('media-type'))
            if name not in archive.namelist():
                errors.append(f'Missing manifest resource {name}')
            elif item.get('media-type') in ('application/xhtml+xml', 'application/x-dtbncx+xml'):
                xml[name] = etree.fromstring(archive.read(name))
        spine = opf.xpath('//*[local-name()="spine"]/*/@idref')
        for item in spine:
            if item not in items:
                errors.append(f'Missing spine item {item}')
        for name, doc in xml.items():
            ids = doc.xpath('//@id')
            if len(ids) != len(set(ids)):
                errors.append(f'Duplicate XML IDs in {name}')
            for el in doc.xpath('//*[@href or @src]'):
                for attr in ('href', 'src'):
                    val = el.get(attr)
                    if val is None:
                        continue
                    url = urlsplit(val)
                    if url.scheme or url.netloc:
                        if url.netloc == 'localhost':
                            errors.append(f'Unresolved localhost link: {name}: {val}')
                        continue
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(name), unquote(url.path))) if url.path else name
                    if target not in archive.namelist():
                        errors.append(f'Missing link resource: {name}: {val}')
                    elif url.fragment and target in xml and not xml[target].xpath('//*[@id=$f or @name=$f]', f=unquote(url.fragment)):
                        errors.append(f'Missing link anchor: {name}: {val}')
        for name, kind in items.values():
            if kind == 'text/css':
                css = archive.read(name).decode()
                for _, value in re.findall(r"url\(\s*(['\"]?)(.*?)\1\s*\)", css):
                    url = urlsplit(value)
                    if url.scheme or url.netloc:
                        continue
                    target = posixpath.normpath(posixpath.join(posixpath.dirname(name), unquote(url.path)))
                    if target not in archive.namelist():
                        errors.append(f'Missing CSS asset: {name}: {value}')
        soft_hyphens = sum(archive.read(n).decode().count('\xad') for n in xml if n.endswith(('.html', '.xhtml')))
        drop_caps = sum(len(doc.xpath('//*[contains(concat(" ", normalize-space(@class), " "), " fl-drop ")]'))
                        for doc in xml.values())
        if not soft_hyphens or not drop_caps:
            errors.append('Expected authored soft hyphens and explicit drop caps')
        # Calibre must include all readable content in its reading order.
        for key, (name, kind) in items.items():
            if kind == 'application/xhtml+xml' and key not in spine:
                errors.append(f'Document missing from spine: {name}')
        if not any(kind == 'application/x-dtbncx+xml' for _, kind in items.values()):
            errors.append('Missing EPUB 2 navigation document')
    if errors:
        raise RuntimeError('\n'.join(errors))
    return {'file': str(path), 'documents': sum(k == 'application/xhtml+xml' for _, k in items.values()),
            'spine_entries': len(spine), 'soft_hyphens': soft_hyphens,
            'drop_caps': drop_caps, 'errors': []}


def calibre_environment(work):
    """Keep authored soft hyphens without editing the installed Calibre plugin.

    The distro CLI supports CALIBRE_PYTHON_PATH. The old manual customization
    commented out this loop, leaving empty if blocks in the installed plugin.
    Replace the whole ADE character-stripping block in an isolated copy instead.
    """
    library = Path(os.environ.get('CALIBRE_PYTHON_PATH', '/usr/lib/calibre'))
    plugin = Path('calibre/ebooks/conversion/plugins/epub_output.py')
    if not (library / plugin).is_file():
        raise RuntimeError('Cannot locate Calibre Python library; set CALIBRE_PYTHON_PATH. '
                           'This builder currently supports the Linux distro Calibre layout.')
    private = work / 'calibre'
    shutil.copytree(library, private, symlinks=True,
                    ignore=shutil.ignore_patterns('__pycache__'))
    code = (private / plugin).read_text()
    code, count = re.subn(
        r'            # ADE fails to render non breaking hyphens/soft hyphens/zero width spaces.*?(?=            if stylesheet is not None:)',
        '            # Preserve authored soft hyphens and nonbreaking hyphens.\n\n',
        code, flags=re.S)
    if count != 1:
        raise RuntimeError('Calibre EPUB plugin changed: review soft-hyphen handling before building.')
    compile(code, str(private / plugin), 'exec')
    (private / plugin).write_text(code)
    return dict(os.environ, CALIBRE_PYTHON_PATH=str(private))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--container', default='brevrom', help='Running PHP container whose exact image to use')
    parser.add_argument('--output', type=Path, default=SOURCE / 'b/output/epub')
    parser.add_argument('--jobs', type=int, choices=range(1, 5), default=4,
                        help='Concurrent PHP requests (1–4; first request warms the link map)')
    parser.add_argument('--check', type=Path, help='Validate an existing EPUB only')
    args = parser.parse_args()
    if args.check:
        print(json.dumps(check_epub(args.check), indent=2))
        return
    for command in ('docker', 'ebook-convert'):
        if not shutil.which(command):
            parser.error(f'Required command not found: {command}')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    timings = {}
    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix='brevrom-epub-') as temp:
        work = Path(temp)
        with renderer(args.container, work) as port:
            render_started = time.perf_counter()
            count = export_html(port, work / 'html', args.jobs)
            timings['render_and_link_check_seconds'] = round(time.perf_counter() - render_started, 2)
        environment = calibre_environment(work)
        def convert(profile):
            filename = PROFILES[profile]
            conversion_started = time.perf_counter()
            log = output / f'{profile}-convert.log'
            with log.open('w') as stream:
                run('ebook-convert', str(work / 'html' / f'htm_k_{profile}.html'), str(work / filename),
                    '--title', 'Breviarium Romanum', '--authors', 'Catholic Church', '--language', 'lat',
                    '--breadth-first', '--max-levels', '100', '--use-auto-toc', '--disable-dehyphenate',
                    '--no-default-epub-cover', '--chapter', "//*[@class='Head1' or @class='Head2']",
                    '--level1-toc', "//*[@class='Head1']", '--level2-toc', "//*[@class='Head2']",
                    '--max-toc-links', '5000', '--duplicate-links-in-toc', '--toc-threshold', '500',
                    stdout=stream, stderr=subprocess.STDOUT, env=environment)
            finish_typography(work / filename)
            result = check_epub(work / filename)
            result['conversion_and_check_seconds'] = round(time.perf_counter() - conversion_started, 2)
            print(f'Validated {filename}', flush=True)
            return result
        with ThreadPoolExecutor(max_workers=min(args.jobs, 2)) as pool:
            results = list(pool.map(convert, PROFILES))
        # Publish only when BOTH complete books have passed validation.
        for filename in PROFILES.values():
            target = output / filename
            if target.exists():
                shutil.copy2(target, output / (filename + '.bak'))
            shutil.copy2(work / filename, output / (filename + '.new'))
            os.replace(output / (filename + '.new'), target)
        for result in results:
            result['file'] = str(output / Path(result['file']).name)
        timings['total_seconds'] = round(time.perf_counter() - started, 2)
        (output / 'validation.json').write_text(json.dumps({'rendered_pages': count, 'timings': timings, 'books': results}, indent=2) + '\n')
        print(json.dumps({'timings': timings, 'books': results}, indent=2))


if __name__ == '__main__':
    main()
