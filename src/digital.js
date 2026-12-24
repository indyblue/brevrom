const path = require('node:path');
const { read, names, digital, parallel } = require('./office');
const { publicationDate } = require('./calendar');
const { digitalImages } = require('./images');
const initial = (c) => c.normalize('NFD')[0];
const short = new Map(
  Object.entries({
    'Feria Secunda': 'II',
    'Feria Tertia': 'III',
    'Feria Quarta': 'IV',
    'Feria Quinta': 'V',
    'Feria Sexta': 'VI',
    Sabbato: 'Sab.',
    'ad I Vésperas': '1V',
    'ad Matutínum': 'M',
    'In I Nocturno': 'N1',
    'In II Nocturno': 'N2',
    'In III Nocturno': 'N3',
    'ad Laudes': 'L',
    'ad Primam': 'P',
    'ad Tértiam': 'T',
    'ad Sextam': 'S',
    'ad Nonam': 'N',
    'ad II Vésperas': '2V',
    'ad Vésperas': 'V',
    'ad Completórium': 'C',
  }),
);
const menus = { br: read('editions/br.html'), parvum: read('editions/parvum.html') };
const files = digital();
const anchors = new Map(
  [...files].map(([file, rows]) => [
    file,
    new Set(rows.filter((r) => r.kind === 'anchor').map((r) => r.value)),
  ]),
);
function* links(menu) {
  for (const m of menu.matchAll(/href="kindle\/([^"#]+)\.html/g)) yield m[1];
}
const targets = new Map();
for (const file of [...links(menus.parvum), ...links(menus.br), ...files.keys()]) {
  if (file.startsWith('en/')) continue;
  for (const id of anchors.get(file)) if (!targets.has(id)) targets.set(id, file);
}
function page(file, image, lang, queue) {
  const web = !lang,
    rows = files.get(file);
  const nav = [],
    body = [];
  let compact = /^(3PropT|5PropS)/.test(file),
    show2 = !file.startsWith('1Ordinary'),
    number = 0,
    subIndex,
    lastShort;
  function link(_, url, id) {
    const dest = url
      ? path.join(path.dirname(file), url.slice(0, -3))
      : anchors.get(file).has(id)
        ? file
        : targets.get(id);
    if (!anchors.get(dest)?.has(id)) throw Error(file + ': missing ' + url + '#' + id);
    if (file === dest) return '$[#' + id + ']';
    if (!web) queue.add((lang === 'en' ? 'en/' : '') + dest);
    return '$[' + path.relative(path.dirname(file), dest + '.html') + '#' + id + ']';
  }
  function paragraph(line, side, next) {
    const tag = line.split('. ')[0],
      label = line
        .slice(tag.length + 2)
        .replaceAll('↵', ' ')
        .replace(/<\/?span[^>]*>/g, '')
        .trim();
    if (web && label.includes('Pars Specialis')) {
      show2 = compact = true;
      subIndex = nav.length;
    }
    const section = tag.includes('(section)');
    const main = file.startsWith('5PropS') ? '(unlisted)' : '(chapter)';
    if (label && (tag.includes(main) || (section && show2))) {
      const id = 'index_loc_' + ++number;
      const abbr = compact && short.get(label);
      const date = next?.includes('(subtitle)') && next.split(' \\- ').at(-1);
      if (!web && abbr && lastShort) nav.push('\\-');
      lastShort = abbr;
      const cls = (abbr ? 'abbrev' : 'a-toc') + (side ? ' a-' + side : '');
      nav.push(
        '[$(' +
          cls +
          ')[#' +
          id +
          ']' +
          (abbr || (date && date !== next ? date + ' \\- ' : '') + label) +
          '$]',
      );
      line = line.replace(').', '#' + id + ').');
    }
    if (!web && !show2 && section) line = line.replace('(section)', '(part)');
    return line.replace(/\$\[([^\]#]*?)#([^\]]+)\]/g, link);
  }
  for (let i = 0; i < rows.length; i++) {
    const { kind, value, a, b } = rows[i],
      next = rows[i + 1];
    switch (kind) {
      case 'anchor':
        body.push('div(#' + value + ').');
        if (web && value === 'orSeason') body.push('@season');
        break;
      case 'image': {
        const base = web ? 'w/' : 'kindle/' + (lang === 'en' ? 'en/' : '');
        const url = path.relative(path.dirname(base + file), image(value.split(' ')[0]));
        body.push('div(image){+src:' + url + '}.');
        break;
      }
      case 'chant':
        if (web) body.push('div(chant){+src:' + value + '}.');
        break;
      case 'endchant':
        if (web) body.push('div(endchant).');
        break;
      case 'date':
        body.push('p(PublicationDate). ' + publicationDate);
        break;
      case 'rule':
        body.push('div(rule).');
        break;
      case 'stanza':
        body.push('div(space){+size:0.37}.');
        break;
      case 'break':
        body.push('div(space){+size:0.75}.');
        break;
      case 'page':
        break;
      case 'text': {
        if (web && a && b) {
          body.push(
            parallel(
              a.map((x) => paragraph(x, 'left')),
              b.map((x) => paragraph(x, 'right')),
            ),
          );
          break;
        }
        const ps = (lang === 'la' ? a : b) || a || b;
        const after = next?.a?.[0] || next?.b?.[0];
        if (!web && /^h2/.test(ps[0]) && after?.includes('(alternate)')) {
          const heading =
            lang === 'la'
              ? after.replace('h6[la](alternate)', ps[0].split('.')[0].replace('[en]', '[la]'))
              : ps[0];
          body.push(paragraph(heading, null, rows[i + 2]?.b?.[0]));
          i++;
        } else for (const p of ps) body.push(paragraph(p, null, after));
        break;
      }
      default:
        throw Error('Unknown digital directive ' + kind);
    }
  }
  const index = (items) => 'div(index). ' + items.join(' ');
  return [index(nav), ...body.map((x) => (x === '@season' ? index(nav.slice(subIndex)) : x))]
    .join('\n\n')
    .replace(/(?<!\p{L})[ÁÉÍÓÚÝǼ]/gu, initial);
}

function reader(root, mode = 'svg') {
  const pages = new Map(),
    assets = new Map(),
    siteFiles = new Map();
  const image = digitalImages(root, mode, assets, siteFiles, 'b/');
  for (const file of files.keys()) pages.set('b/w/' + file + '.html', page(file, image));
  const menu = read('src/web/menu.html');
  const shell =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Breviarium Romanum</title>';
  const index =
    shell +
    menu
      .replaceAll('/b/w/', 'b/w/')
      .replace('</style>', '</style><style>' + read('src/web/menu.css') + '</style></head><body>') +
    '</body></html>';
  const dir = path.resolve(__dirname, '..');
  for (const name of ['reader.css', 'reader.js'])
    assets.set('b/' + name, path.join(dir, 'src/web', name));
  for (const name of names('assets/fonts').filter((f) => f.endsWith('.woff')))
    assets.set('b/fonts/' + name, path.join(dir, 'assets/fonts', name));
  const manifest = ['b/htm_p.htm', ...pages.keys(), ...assets.keys(), ...siteFiles.keys()].map(
    (f) => '/' + f,
  );
  siteFiles.set('index.html', index);
  siteFiles.set('b/htm_p.htm', menu);
  siteFiles.set(
    'b/htm_sw_assets.js',
    'const swBrevrom = ' + JSON.stringify({ hrefs: manifest }) + ';\n',
  );
  const fonts = require('node:fs')
    .readdirSync(path.join(root, 'font'))
    .filter((f) => /\.(woff2|ttf)$/.test(f))
    .map((f) => 'font/' + f);
  const chants = [...files.values()]
    .flat()
    .filter((r) => r.kind === 'chant')
    .map((r) => 'chant/data/' + (/^\d+$/.test(r.value) ? 'gregobase/' : '') + r.value + '.gabc');
  for (const f of [
    'dist/my-preact.js',
    'dist/chant.js',
    'etc/dom-tools.js',
    'font/font.css',
    ...fonts,
    ...chants,
  ])
    assets.set(f, path.join(root, f));
  return { pages, assets, files: siteFiles, template: read('src/web/page.html') };
}
function ebook(name, mode = 'png') {
  const entry = name + '.html';
  const assets = new Map(
    ['fonts/FancyVR.ttf', 'fonts/oldlondon.ttf'].map((f) => [
      f,
      path.resolve(__dirname, '../assets', f),
    ]),
  );
  const bookFiles = new Map([
    [entry, menus[name]],
    ['book.css', read('src/epub/book.css')],
  ]);
  const image = digitalImages(require('./texdown').root, mode, assets, bookFiles);
  const pages = new Map(),
    queue = new Set(links(menus[name]));
  for (const f of queue)
    pages.set(
      'kindle/' + f + '.html',
      page(f.replace(/^en\//, ''), image, f.startsWith('en/') ? 'en' : 'la', queue),
    );
  return {
    name: 'breviary_' + name,
    entry,
    title: 'Breviarium Romanum',
    language: 'lat',
    author: 'Catholic Church',
    pages,
    assets,
    files: bookFiles,
    toc: ["//*[@class='chapter']", "//*[@class='section']"],
    template: read('src/epub/page.html'),
  };
}
module.exports = { reader, ebook };
