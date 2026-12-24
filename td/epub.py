"""Package the TD-generated reflowable editions with Brevrom's Calibre checks."""
from pathlib import Path
import re
import sys
import subprocess
import tempfile
import json
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit, unquote
from lxml import html

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'container'))
from build_epubs import PROFILES, calibre_environment, check_epub

OUT = ROOT / 'b/output/td'
BASE = OUT / 'epub'


def check_pages(base):
    ids = {}
    links = []
    for file in base.rglob('*.htm*'):
        doc = html.fromstring(file.read_text())
        anchors = doc.xpath('//@id')
        if len(anchors) != len(set(anchors)):
            raise ValueError(f'Duplicate IDs in {file}')
        ids[file] = set(anchors)
        for attr in doc.xpath('//@href | //@src'):
            link = urlsplit(attr)
            if not link.scheme:
                target = (file.parent / unquote(link.path)).resolve() if link.path else file
                if link.path.startswith('/'):
                    target = base / unquote(link.path).lstrip('/')
                links.append((file, target, unquote(link.fragment)))
    for file in base.rglob('*.css'):
        styles = re.sub(r'/\*.*?\*/', '', file.read_text(), flags=re.S)
        for url in re.findall(r'''url\(['"]?([^'")]+)''', styles):
            links.append((file, (file.parent / url).resolve(), ''))
    for file, target, frag in links:
        if not target.is_relative_to(base) or not target.is_file() or frag and frag not in ids.get(target, set()):
            raise ValueError(f'{file}: missing {target}#{frag}')


def build():
    check_pages(BASE)
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        work = Path(tmp)
        env = calibre_environment(work)

        def convert(profile):
            target = work / PROFILES[profile]
            with (OUT / (profile + '.log')).open('w') as log:
                subprocess.run(['ebook-convert', BASE / f'htm_k_{profile}.html', target,
                    '--title', 'Breviarium Romanum', '--authors', 'Catholic Church', '--language', 'lat',
                    '--breadth-first', '--max-levels', '100', '--use-auto-toc', '--disable-dehyphenate',
                    '--no-default-epub-cover', '--chapter', "//*[@class='Head1' or @class='Head2']",
                    '--level1-toc', "//*[@class='Head1']", '--level2-toc', "//*[@class='Head2']",
                    '--max-toc-links', '5000', '--duplicate-links-in-toc', '--toc-threshold', '500'],
                    stdout=log, stderr=subprocess.STDOUT, env=env, check=True)
            return dict(check_epub(target), file=target.name)

        with ThreadPoolExecutor(2) as pool:
            books = list(pool.map(convert, PROFILES))
        for name in PROFILES.values():
            (work / name).replace(OUT / name)
        report = json.dumps(books, indent=2)
        (OUT / 'epub-checks.json').write_text(report+'\n')
        print(report)


if __name__ == '__main__':
    build()
