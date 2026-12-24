const fs = require('node:fs');
const path = require('node:path');
const { load, names, text, root, read, out, publicationDate } = require('./book');
const { Hypher } = require(path.join(root, 'hypher/dist/hypher-full'));
const assets = path.join(__dirname, '../b');
const escape = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const initial = (s) => s.replace(/(?<!\p{L})[ÁÉÍÓÚÝǼ]/gu, (c) => c.normalize('NFD')[0]);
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
const menu = read(path.join(assets, 'htm_k.htm'))
  .replace(/<!--(?! sec[13] -->)[\s\S]*?-->/g, '')
  .replace(/<script.*?<\/script>/gs, '')
  .replace('/brevrom/b/', '')
  .replaceAll('.php', '.html')
  .replace('<head>', '<head><meta charset="utf-8">');
const [head, little, roman] = menu.split(/<!-- sec[13] -->/);
const menus = { parvum: head + little + '</body></html>', br: head + roman };
const pages = new Map(
  names('office').map((file) => [file.slice(0, -3) + '.html', load('office/' + file.slice(0, -3))]),
);
const anchors = new Map(
  [...pages].map(([file, rows]) => [
    file,
    new Set(rows.filter((r) => r.kind === 'anchor').map((r) => r.value)),
  ]),
);
const targets = new Map();
for (const m of menu.matchAll(/href="kindle\/(?!en\/)([^"#]+)"/g)) {
  for (const id of anchors.get(m[1])) if (!targets.has(id)) targets.set(id, m[1]);
}
for (const [name, ids] of anchors)
  for (const id of ids) if (!targets.has(id)) targets.set(id, name);

function page(file, lang, queue) {
  const web = !lang;
  const base = path.relative(path.dirname('w/' + file), '.') + '/';
  const rows = pages.get(file);
  const nav = [],
    body = [];
  let compact = /^(3PropT|5PropS)/.test(file),
    show2 = !file.startsWith('1Ordinary');
  let number = 0,
    subIndex,
    lastShort = false;
  function href(link) {
    const [url, id] = link.split('#');
    const dest = url
      ? path.normalize(path.join(path.dirname(file), url.replace(/\.td$/, '.html')))
      : anchors.get(file).has(id)
        ? file
        : targets.get(id);
    if (!anchors.get(dest)?.has(id)) throw Error(file + ': unknown destination ' + link);
    if (file === dest) return '#' + id;
    if (!web) queue.add((lang === 'en' ? 'en/' : '') + dest);
    return path.relative(path.dirname(file), dest) + '#' + id;
  }
  function inline(n, language, hyph = true) {
    if (typeof n === 'string') {
      const s = initial(n);
      return escape(hyph ? Hypher.languages[language].hyphenateText(s) : s)
        .replaceAll('↵', '<br>')
        .replaceAll('‖', '<span class="tab"> </span>');
    }
    const c = n.attrs.class || '';
    const inner = n.children.map((x) => inline(x, language, hyph && !/^(NH|VR)$/.test(c))).join('');
    if (n.tag === 'a') return '<a href="' + escape(href(n.attrs.href)) + '">' + inner + '</a>';
    return '<' + n.tag + (c ? ' class="' + escape(c) + '"' : '') + '>' + inner + '</' + n.tag + '>';
  }
  function paragraph(p, side, next) {
    const label = initial(text(p)).replaceAll('↵', ' ').trim();
    let index = '';
    if (web && label === 'Pars Specialis') {
      show2 = compact = true;
      subIndex = nav.length;
    }
    const heading = (file.startsWith('5PropS') ? /^Head(1NI|2)$/ : /^Head[12]$/).test(p.style);
    if (label && heading && (p.style !== 'Head2' || show2)) {
      index = 'index_loc_' + ++number;
      const abbrev = compact && short.get(label);
      const date = next?.style === 'Head4' && text(next).match(/ - ([^-]+)$/)?.[1];
      if (!web && abbrev && lastShort) nav.push('-');
      lastShort = abbrev;
      nav.push(
        '<a class="' +
          (abbrev ? 'abbrev' : 'a-toc') +
          (side ? ' a-' + side : '') +
          '" href="#' +
          index +
          '">' +
          escape(abbrev || (date ? date + ' - ' : '') + label) +
          '</a>',
      );
    }
    const cls = !web && !show2 && p.style === 'Head2' ? 'OrdinaryPart' : p.style;
    const html = p.children.map((n) => inline(n, p.lang, !p.style.startsWith('Head'))).join('');
    return (
      '<div class="' +
      cls +
      '" lang="' +
      p.lang +
      '"' +
      (index ? ' id="' + index + '"' : '') +
      '>' +
      html +
      '</div>'
    );
  }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i],
      next = rows[i + 1]?.ps?.[0];
    switch (r.kind) {
      case 'anchor':
        body.push('<div class="BkHidden" id="' + escape(r.value) + '"></div>');
        if (r.value === 'orSeason') body.push('<!--season-->');
        break;
      case 'image': {
        const name = r.value.split(' ')[0];

        const url = web
          ? base + 'Images/' + name
          : path.relative(
              path.dirname('kindle/' + (lang === 'en' ? 'en/' : '') + file),
              'Images/' + name,
            );
        body.push('<img alt="" style="float:left;margin:0 .5em 0 0;width:10em" src="' + url + '">');
        break;
      }
      case 'chant':
        if (web)
          body.push(
            '<div class="chant-block" data-gabc="' + r.value + '"><div class="chant-text">',
          );
        break;
      case 'endchant':
        if (web) body.push('</div></div>');
        break;
      case 'page':
        break;
      case 'date':
        body.push('<div class="PublicationDate">' + publicationDate + '</div>');
        break;
      default:
        throw Error('Unexpected digital element ' + r.kind);
      case 'rule':
        body.push('<div class="Line"></div>');
        break;
      case 'space':
        body.push('<div class="' + r.value + '"> </div>');
        break;
      case 'text':
        if (web && r.paired) {
          const cell = (ps, c) =>
            '<td class="' + c + '">' + ps.map((p) => paragraph(p, c)).join('') + '</td>';
          body.push(
            '<table role="presentation"><tbody><tr>' +
              cell(r.left, 'A1') +
              cell(r.right, 'B1') +
              '</tr></tbody></table>',
          );
        } else if (!web && /^Head1(NI)?$/.test(r.ps[0].style) && next?.style === 'Head5') {
          body.push(
            paragraph(
              lang === 'la' ? { ...next, style: r.ps[0].style, lang: 'la' } : r.ps[0],
              null,
              rows[i + 2]?.ps?.[0],
            ),
          );
          i++;
        } else {
          const ps = !r.paired ? r.ps : lang === 'en' ? r.right : r.left;
          for (const p of ps) body.push(paragraph(p, null, next));
        }
        break;
    }
  }
  const index = (items) =>
    '<div class="Index" style="text-align:left">' + items.join(' ') + '</div>';
  const content = body
    .join('\n')
    .replace('<!--season-->', subIndex === undefined ? '' : index(nav.slice(subIndex)));
  const css = web
    ? base + 'htm_p.css'
    : path.relative(path.dirname('kindle/' + (lang === 'en' ? 'en/' : '') + file), 'htm_k.css');
  const shell = web
    ? '<script src="' +
      base +
      '../dist/my-preact.js"></script><script src="' +
      base +
      '../etc/dom-tools.js"></script><div id="body-center"><div id="controls"></div><br><script src="' +
      base +
      'htm_p.js"></script>'
    : '<div>';
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Officium Divinum</title><link rel="stylesheet" href="' +
    css +
    '"></head><body>' +
    shell +
    index(nav) +
    content +
    '</div></body></html>'
  );
}
function build(web) {
  const dest = path.join(process.argv[3] || out, web ? 'web/b' : 'epub');
  const save = (name, s) => {
    const file = path.join(dest, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, s);
  };
  const copy = (name) => save(name, fs.readFileSync(path.join(assets, name)));
  if (web) {
    const siteMenu = read(path.join(assets, 'htm_p.htm'))
      .replaceAll('.php', '.html')
      .replace(
        '<div id="bvm-sup">',
        `<div id="bvm-sup">
      <h4>From the Common of Saints</h4>
      <a href="/b/w/6ComS/677_BVMp.html">Little Office of the Blessed Virgin Mary</a>
      <a href="/b/w/6ComS/690_OfficeDead.html">Office of the Dead</a>`,
      );
    const files = ['htm_p.htm', 'htm_p.css', 'htm_p.js'];
    copy('htm_p.js');
    save(
      'htm_p.css',
      read(path.join(assets, 'htm_p.css')) + '\n' + read(path.join(__dirname, 'reader.css')),
    );
    save('htm_p.htm', siteMenu);
    const relativeMenu = siteMenu.replaceAll('/b/w/', 'b/w/');
    const menuCss = read(path.join(__dirname, 'menu.css'));
    save(
      '../index.html',
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Breviarium Romanum</title>' +
        relativeMenu.replace('</style>', '</style><style>' + menuCss + '</style></head><body>') +
        '</body></html>',
    );
    const images = new Set(
      [...pages.values()]
        .flat()
        .filter((r) => r.kind === 'image')
        .map((r) => 'Images/' + r.value.split(' ')[0]),
    );
    for (const f of [
      ...images,
      'Images/print_bkg.svg',
      ...fs
        .readdirSync(path.join(assets, 'font'))
        .filter((f) => f.endsWith('.woff'))
        .map((f) => 'font/' + f),
    ]) {
      files.push(f);
      copy(f);
    }
    for (const file of pages.keys()) files.push('w/' + file);
    save(
      'htm_sw_assets.js',
      'const swBrevrom = { hrefs: ' +
        JSON.stringify(
          files.map((f) => '/b/' + f),
          null,
          2,
        ) +
        ' };\n',
    );
    // A static export can also be served on its own, independent of the development proxy.
    const chants = new Set(
      [...pages.values()]
        .flat()
        .filter((r) => r.kind === 'chant')
        .map(
          (r) => 'chant/data/' + (/^\d+$/.test(r.value) ? 'gregobase/' : '') + r.value + '.gabc',
        ),
    );
    for (const f of [
      'dist/my-preact.js',
      'dist/chant.js',
      'etc/dom-tools.js',
      'font/font.css',
      ...fs
        .readdirSync(path.join(root, 'font'))
        .filter((f) => /\.(ttf|woff2)$/.test(f))
        .map((f) => 'font/' + f),
      ...chants,
    ]) {
      const full = path.join(root, f);
      save('../' + f, fs.readFileSync(full));
    }
    for (const file of pages.keys()) save('w/' + file, page(file));
    console.log('Web pages', pages.size);
  } else {
    const queue = new Set();
    for (const [name, s] of Object.entries(menus)) {
      save('htm_k_' + name + '.html', s);
      for (const m of s.matchAll(/href="kindle\/([^"#]+)/g)) queue.add(m[1]);
    }
    for (const f of ['font/FancyVR.ttf', 'font/oldlondon.ttf', 'Images/crucifix.png']) copy(f);
    save(
      'htm_k.css',
      read(path.join(assets, 'htm_k.css')).replace(/\/\*.*?\*\//gs, '') +
        '\n.a-toc {display:block} .OrdinaryPart {font-size:110%;font-variant:small-caps;text-align:center;} .tab {display:inline-block;width:1em} .P159,.P160,.P161,.P201,.PublicationDate {text-align:center}\n',
    );
    for (const f of queue)
      save('kindle/' + f, page(f.replace(/^en\//, ''), f.startsWith('en/') ? 'en' : 'la', queue));
    console.log('EPUB pages', queue.size);
  }
}
if (process.argv[2] !== 'epub') build(true);
if (process.argv[2] !== 'web') build(false);
