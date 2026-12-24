// Compare normalized text and navigation with the pre-migration release.
// Folios, line endings, hyphenation and the publication date can change.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { profiles, printText } = require('../src/print');
const { feasts, year, titleDate } = require('../src/calendar');
const { root, td } = require('../src/texdown');
const { printImages, digitalImages } = require('../src/images');
const expected = require('./parity.json');
const out = path.join(__dirname, '../output');
const read = (file) => fs.readFileSync(file, 'utf8');
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 96 * 1024 * 1024 });
function compare(key, s) {
  const normalized = s.normalize('NFC').replace(/[\s\xad\u200b↵‖]/gu, '');
  const hash = createHash('sha256').update(normalized).digest('hex');
  assert.equal(hash, expected[key], key + ' changed');
}
function words(n) {
  if (typeof n === 'string') return n;
  return n.tag === 'a' && !n.children.length ? 'Link' : n.children.map(words).join('');
}
function print(name) {
  const source = read(path.join(out, 'td', name + '.td'));
  assert(source === printText(name), 'Rebuild ' + name + ' for this publication date');
  const rows = td.blocks(source);
  const table = rows.find((r) => r.kind === 'table');
  assert.deepEqual(
    table.data,
    Array.from(table.data, (_, i) => feasts(year - 3 + i)),
  );
  assert(table.data.length >= 40);
  assert.deepEqual(
    table.rules,
    table.data.flatMap(([y], i) => (Number(y) % 5 ? [] : [i + 1])),
  );
  for (const side of name === 'latin' ? ['latin'] : ['left', 'right']) {
    const stream = [];
    for (const r of rows) {
      if (r.kind === 'entry') stream.push((r.attrs.label || '') + ' | ' + words(r));
      if (r.kind === 'contents') stream.push('Contents');
      if (r.kind === 'table') stream.push(r.attrs.title, 'Movable');
      if (r.kind === 'matrix') {
        const key = r.labels.length > 5 ? 'Occurrence' : 'Concurrence';
        compare(key, JSON.stringify([...r.data, r.labels]));
        stream.push(key);
      }
      if (r.ps)
        for (const p of r.paired ? r[side] : r.ps) if (words(p) !== titleDate) stream.push(words(p));
    }
    compare(side, stream.join('\n'));
  }
}

// These projections are specific to Texdown's static pages and Calibre XHTML.
const content = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
const body = (s) => s.match(/<body\b[^>]*>([\s\S]*?)<\/body>/)[1];
function linked(dir, initial) {
  const pages = new Map(),
    queue = new Set(initial);
  const links = [];
  for (const file of queue) {
    const s = read(path.join(dir, file));
    const ids = [...s.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'Duplicate ID in ' + file);
    pages.set(file, { s, ids: new Set(ids) });
    for (const [, url] of s.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|data:)/.test(url)) continue;
      const [target, id] = url.split('#');
      const dest = target ? path.join(path.dirname(file), target) : file;
      assert(fs.existsSync(path.join(dir, dest)), file + ' missing ' + dest);
      if (dest.endsWith('.html')) queue.add(dest);
      if (id) links.push([file, dest, id]);
    }
  }
  for (const [from, file, id] of links)
    assert(pages.get(file)?.ids.has(id), from + ' -> ' + file + '#' + id);
  return pages;
}
function web() {
  const dir = path.join(out, 'web');
  const pages = linked(dir, ['index.html']);
  pages.delete('index.html');
  assert.equal(pages.size, 67);
  const files = [...pages.keys()].sort();
  for (const [side, other] of [
    ['latin', 'right'],
    ['english', 'left'],
  ]) {
    const remove = new RegExp('<td class="' + other + '">[\\s\\S]*?</td>', 'g');
    compare(
      'web-' + side,
      files
        .map((file) => {
          const page = body(pages.get(file).s)
            .replace(/<script[^>]*>[\s\S]*?<\/script>|<div class="PublicationDate"[^>]*>.*?<\/div>/g, '')
            .replace(remove, '');
          return path.relative('b/w', file) + '\0' + content(page);
        })
        .join('\0'),
    );
  }
  const all = [...pages.values()].map((p) => p.s).join('');
  assert.match(read(path.join(dir, 'b/reader.css')), /^body\s*\{[^}]*font-family:\s*FreeSerif/m);
  assert.equal(all.match(/height:0\.37em/g).length, 790);
  assert.doesNotMatch(all, /<a class="(?:a-toc|abbrev)[^>]*>[^<]*<span/);
  console.log('Web reader, both languages and all 67 linked pages verified');
}
// Check all unique chapters before Calibre splits them into spine entries.
function chapters() {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'brevrom-chapters-'));
  try {
    const pages = new Map();
    for (const name of ['br', 'parvum']) {
      const folder = path.join(out, 'td', name);
      for (const file of fs.readdirSync(folder, { recursive: true }).filter((f) => f.endsWith('.td'))) {
        const source = read(path.join(folder, file));
        const page = file.replace(/\.td$/, '.html');
        if (pages.has(page)) assert(pages.get(page) === source, 'Different shared chapter ' + page);
        pages.set(page, source);
      }
    }
    td.web({ pages }, { output: dir });
    compare(
      'epub',
      [...pages.keys()]
        .sort()
        .map((file) => {
          const html = read(path.join(dir, file));
          return (
            file +
            '\0' +
            content(body(html).replace(/<div class="PublicationDate"[^>]*>.*?<\/div>/g, ''))
          );
        })
        .join('\0'),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function epub(name) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'brevrom-'));
  try {
    run('unzip', '-qq', path.join(out, 'epub', 'breviary_' + name + '.epub'), '-d', dir);
    const toc = read(path.join(dir, 'toc.ncx'));
    const labels = [...toc.matchAll(/<navLabel>\s*<text>(.*?)<\/text>/gs)].map((m) => content(m[1]));
    compare(name + '-contents', labels.join('\0'));
    const opf = read(path.join(dir, 'content.opf'));
    const files = new Map(
      [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]),
    );
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => files.get(m[1]));
    const pages = linked(dir, [...spine, 'toc.ncx']);
    run(
      'xmllint',
      '--nonet',
      '--noout',
      ...['content.opf', 'toc.ncx', ...spine].map((f) => path.join(dir, f)),
    );
    const texts = spine.map((f) =>
      content(body(pages.get(f).s))
        .replaceAll('\xad', '')
        .replace(/(This volume was published on)\s*\d+ \w+ \d{4}/g, '$1'),
    );
    compare(name + '-spine', texts.join('\0'));
    console.log(name, spine.length, 'spine entries and', labels.length, 'contents links verified');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function illustrations() {
  const art = printImages();
  assert.match(art.get('amen.png'), /amen\.svg$/);
  assert.match(art.get('crucifix.png'), /crucifix\.png$/);
  const assets = new Map(),
    files = new Map();
  const web = digitalImages(root, 'svg', assets, files, 'b/');
  const epub = digitalImages(root, 'png', assets, files);
  assert.equal(web('amen.png'), 'images/amen.svg');
  assert.equal(assets.get('b/images/amen.svg'), art.get('amen.png'));
  assert.equal(epub('amen.png'), 'images/amen.png');
  const png = files.get('images/amen.png');
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(png[24], 4); // Same grayscale depth as chant output.
  assert.equal(png[25], 0);
  assert.equal(epub('crucifix.png'), 'images/crucifix.png');
  assert.equal(assets.get('images/crucifix.png'), art.get('crucifix.png'));
  assert.throws(() => web('missing.png'), /Missing image/);
}
function proof(name, profile) {
  const file = path.join(out, 'pdf', 'breviary-' + name + '.pdf');
  const w = profile.width * 72,
    h = profile.height * 72,
    safe = w === 396 ? 18 : 36;
  let pages = 0,
    words = 0;
  const xml = run('pdftotext', '-q', '-bbox', file, '-');
  for (const [tag] of xml.matchAll(/<(?:word|page) [^>]+>/g)) {
    const [x, y, right, bottom] = Array.from(tag.matchAll(/="([-\d.]+)"/g), (m) => Number(m[1]));
    if (tag.startsWith('<page ')) {
      pages++;
      assert(x === w && y === h, 'Incorrect trim on ' + name + ' ' + pages);
    } else {
      words++;
      const inside = pages % 2 ? x : w - right;
      assert(
        inside >= profile.inside * 72 - 0.01 && Math.min(x, w - right, y, h - bottom) >= safe - 0.01,
        name + ' page ' + pages + ' exceeds safe area ' + tag,
      );
    }
  }
  assert(pages > 0 && pages <= profile.limit && words > 100000);
  const fonts = run('pdffonts', file).trim().split('\n').slice(2);
  assert(fonts.length && fonts.every((line) => line.split(/\s+/).at(-5) === 'yes'));
  const dest = run('pdfinfo', '-dests', file).trim().split('\n').slice(1);
  assert(dest.length === 490 && dest.every((line) => parseInt(line) >= 1 && parseInt(line) <= pages));
  // Each PNG placement should appear in the PDF image list. SVG paths should not.
  const art = printImages();
  const expectedImages = td
    .blocks(read(path.join(out, 'td', name + '.td')))
    .filter((r) => ['frontispiece', 'titlepage', 'image'].includes(r.kind))
    .map((r) => art.get(r.attrs.src))
    .filter((file) => file.endsWith('.png'))
    .map((file) => {
      const png = fs.readFileSync(file);
      return png.readUInt32BE(16) + 'x' + png.readUInt32BE(20);
    });
  const embedded = [
    ...run('pdfimages', '-list', file).matchAll(/^\s*\d+\s+\d+\s+image\s+(\d+)\s+(\d+)/gm),
  ];
  assert.deepEqual(embedded.map((m) => m[1] + 'x' + m[2]).sort(), expectedImages.sort());
  console.log(name, pages, 'pages,', words, 'word boxes within margins,', dest.length, 'destinations');
}
compare('Movable', JSON.stringify(Array.from({ length: 40 }, (_, i) => feasts(2020 + i))));
illustrations();
for (const name in profiles) print(name);
console.log('Print text, calendar and all 440 reference cells verified');
web();
chapters();
for (const name of ['parvum', 'br']) epub(name);
for (const [name, p] of Object.entries(profiles)) proof(name, p);
