"""Check a complete build, including all digital text and each printed word box."""
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from zipfile import ZipFile

from lxml import etree, html

from epub import OUT, BASE, check_epub, check_pages, PROFILES

HERE = Path(__file__).resolve().parent
WEB = OUT / 'web'
SNAPSHOT = HERE / 'parity.json'


def digest(text):
    s = unicodedata.normalize('NFC', text)
    s = re.sub(r'[\s\xad\u200b↵‖]', '', s)
    return sha256(s.encode()).hexdigest()


def digital(base, side=None):
    result = []
    for file in sorted(base.rglob('*.html')):
        doc = html.fromstring(file.read_text())
        for el in doc.xpath('//script|//style|//div[@class="PublicationDate"]'):
            el.drop_tree()
        if side:
            for el in doc.xpath(f'//td[@class!="{side}"]'):
                el.drop_tree()
        result.append(str(file.relative_to(base)) + '\0' + doc.find('body').text_content())
    return digest('\0'.join(result))


def snapshot():
    streams = json.loads(subprocess.check_output(['node', HERE / 'check.js']))
    result = {key: digest(value) for key, value in streams.items()}
    result['web-latin'] = digital(WEB / 'b/w', 'A1')
    result['web-english'] = digital(WEB / 'b/w', 'B1')
    result['epub'] = digital(BASE / 'kindle')
    for profile, filename in PROFILES.items():
        with ZipFile(OUT / filename) as book:
            toc = etree.fromstring(book.read('toc.ncx'))
            titles = toc.xpath('//*[local-name()="navLabel"]/*[local-name()="text"]/text()')
            result[profile + '-contents'] = digest('\0'.join(titles))
            opf = etree.fromstring(book.read('content.opf'))
            files = {item.get('id'): item.get('href')
                     for item in opf.xpath('//*[local-name()="item"]')}
            bodies = []
            for ref in opf.xpath('//*[local-name()="itemref"]'):
                doc = etree.fromstring(book.read(files[ref.get('idref')]))
                body = doc.xpath('//*[local-name()="body"]')[0]
                content = ''.join(body.itertext()).replace('\xad', '')
                bodies.append(re.sub(r'(This volume was published on)\s*\d+ \w+ \d{4}',
                                     r'\1', content))
            result[profile + '-spine'] = digest('\0'.join(bodies))
    return result


def site():
    check_pages(WEB)
    check_pages(BASE)
    reached = set()
    pending = [WEB / 'index.html']
    while pending:
        file = pending.pop()
        if file in reached:
            continue
        reached.add(file)
        for link in html.fromstring(file.read_text()).xpath('//a/@href'):
            target = link.partition('#')[0]
            if target.endswith('.html'):
                pending.append((file.parent / target).resolve())
    missed = set(WEB.rglob('*.html')) - reached
    if missed or len(reached) != 68:
        raise ValueError(f'{len(reached)} reachable pages, missing {missed}')
    print('Web menu and 67 pages reachable. Static links and assets verified.')
    for profile, filename in PROFILES.items():
        report = check_epub(OUT / filename)
        print(profile, report['spine_entries'], 'spine entries,', report['drop_caps'], 'initials')


def proof(name, width, height, margin, limit):
    file = OUT / f'breviary-{name}.pdf'
    pages = words = 0
    with subprocess.Popen(['pdftotext', '-bbox', file, '-'], stdout=subprocess.PIPE) as proc:
        for line in proc.stdout:
            if b'<page ' in line:
                pages += 1
                if list(map(float, re.findall(rb'[\d.]+', line))) != [width, height]:
                    raise ValueError(f'{name} page {pages} has incorrect trim')
            if b'<word ' in line:
                words += 1
                l, t, r, b = map(float, re.findall(rb'="([-\d.]+)"', line)[:4])
                inside, outside = (l, width-r) if pages % 2 else (width-r, l)
                binding = 63 if width == 396 else 72
                if inside < binding - 0.01 or min(outside, t, height-b) < margin - 0.01:
                    raise ValueError(f'{name} page {pages} exceeds safe area at {line}')
        if proc.wait() or not 0 < pages <= limit or words < 100000:
            raise ValueError(f'{name} has {words} words on {pages} pages')
    fonts = subprocess.check_output(['pdffonts', file]).splitlines()[2:]
    if not fonts or any(font.split()[-5] != b'yes' for font in fonts):
        raise ValueError(f'{name} missing embedded fonts')
    dest = subprocess.check_output(['pdfinfo', '-dests', file]).splitlines()[1:]
    if len(dest) != 490 or any(not 1 <= int(d.split()[0]) <= pages for d in dest):
        raise ValueError(f'{name} invalid PDF destinations')
    print(name, pages, 'pages,', words, 'word boxes within margins,', len(dest), 'destinations')


if __name__ == '__main__':
    if sys.argv[1:] == ['--snapshot']:
        print(json.dumps(snapshot(), indent=2))
        sys.exit()
    site()
    actual = snapshot()
    expected = json.loads(SNAPSHOT.read_text())
    if actual != expected:
        raise ValueError('Changed text or navigation in ' + str(
            [k for k in actual.keys() | expected.keys() if actual.get(k) != expected.get(k)]))
    print('Text streams, grids and navigation match the migration snapshot.')
    proof('standard', 396, 612, 18, 828)
    proof('latin', 396, 612, 18, 828)
    proof('compact', 504, 720, 36, 1200)
    proof('enlarged', 612, 792, 36, 1200)
