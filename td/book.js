// Brevrom's source dialect groups parallel Texdown paragraphs in blank-line
// separated rows. A resource is resolved before choosing the edition.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.env.TD_ROOT || path.join(__dirname, '../../root'));
const { texdown } = require(path.join(root, 'texdown/dist/texdown.node'));
const source = path.join(__dirname, 'text');
const out = path.join(__dirname, '../b/output/td');
const read = (file) => fs.readFileSync(file, 'utf8');
const names = (dir) =>
  fs
    .readdirSync(path.join(source, dir), { recursive: true })
    .filter((x) => x.endsWith('.td'))
    .sort();
const text = (n) => (typeof n === 'string' ? n : n.children.map(text).join(''));
const publicationDate = new Date(
  Number(process.env.SOURCE_DATE_EPOCH ?? Date.now() / 1000) * 1000,
).toLocaleDateString('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
const shared = new Map();
for (const f of names('shared')) {
  const s = read(path.join(source, 'shared', f)).replaceAll('\r\n', '\n');
  for (const m of s.matchAll(/^\[([\w/-]+)\]\n([\s\S]*?)(?=^\[|(?![\s\S]))/gm)) {
    if (shared.has(m[1])) throw Error('Duplicate resource ' + m[1]);
    shared.set(m[1], m[2].trim());
  }
}
const cache = new Map();
function paragraphs(src) {
  if (cache.has(src)) return cache.get(src);
  const { dom } = texdown.getDom(src);
  if (
    dom.length !== src.split('\n').length ||
    dom.some((n) => !['p', 'h1', 'h2', 'h3'].includes(n.tag))
  ) {
    throw Error('Invalid TD paragraph in ' + src);
  }
  for (const n of dom) {
    if (typeof n.children[0] === 'string') n.children[0] = n.children[0].trimStart();
    n.style = n.attrs.class || 'Body';
    n.lang = n.attrs.lang || (/^(BodyL|HymnL)/.test(n.style) ? 'la' : 'en');
  }
  cache.set(src, dom);
  return dom;
}
function parse(src, stack = []) {
  const rows = [];
  for (let block of src
    .replaceAll('\r\n', '\n')
    .trim()
    .split(/\n\s*\n/)) {
    const ref = /^(use|select)\. ([\w/-]+)$/.exec(block);
    if (ref) {
      const name = ref[2];
      if (!shared.has(name) || stack.includes(name))
        throw Error('Missing or cyclic reference ' + [...stack, name].join(' -> '));
      const resources = parse(shared.get(name), [...stack, name]);
      if (ref[1] === 'select' && resources.some((r) => !r.paired))
        throw Error('Expected paired resource ' + name);
      for (const row of resources) rows.push(ref[1] === 'select' ? { ...row, single: true } : row);
      continue;
    }
    const single = block.startsWith('single.\n');
    if (single) block = block.slice(8);
    block = block.replace(/^anchor\. ([^\n]+)\n/gm, (_, value) => {
      rows.push({ kind: 'anchor', value });
      return '';
    });
    const control =
      /^(anchor|space|page|image|rule|day|chant|endchant|table|date)\.(?: (.*))?$/.exec(block);
    if (control) {
      const [, kind, value] = control;
      const noValue = ['page', 'rule', 'endchant', 'date'].includes(kind);
      if (noValue ? value !== undefined : !value) throw Error('Invalid directive ' + block);
      rows.push({ kind, value });
      continue;
    }
    if (block.split('\n').some((line) => !/^p(?:\[(la|en)\])?(?:\(\w+\))?\.(?: |$)/.test(line)))
      throw Error('Unknown directive ' + block);
    const ps = paragraphs(block);
    const paired = ps.some((n) => n.attrs.lang);
    const left = ps.filter((n) => n.lang === 'la'),
      right = ps.filter((n) => n.lang === 'en');
    if (single && !paired) throw Error('Expected language pair in ' + block);
    if (paired && (!left.length || !right.length)) throw Error('Missing translation in ' + block);
    rows.push({ kind: 'text', ps, paired, left, right, single });
  }
  return rows;
}
function load(name) {
  try {
    const file = path.join(source, name + '.td');
    const input = read(file)
      .replaceAll('\r\n', '\n')
      .replace(/^resource\. ([a-z0-9-]+\.td)$/gm, (_, part) =>
        read(path.join(path.dirname(file), part)),
      );
    const rows = parse(input);
    const ids = rows.filter((r) => r.kind === 'anchor').map((r) => r.value);
    if (new Set(ids).size !== ids.length)
      throw Error('Duplicate anchor ' + ids.find((v, i) => ids.indexOf(v) !== i));
    return rows;
  } catch (e) {
    e.message = name + ': ' + e.message;
    throw e;
  }
}
function grid(name) {
  const cols = { Occurrence: 17, Concurrence: 4, Movable: 11 }[name];
  if (!cols) throw Error('Unknown grid ' + name);
  const rows = read(path.join(source, 'tables', name + '.txt'))
    .trimEnd()
    .split('\n')
    .map((x) => x.split('|').map((s) => s.trim()));
  if (rows.some((row) => row.length !== cols)) throw Error('Malformed ' + name + ' grid');
  return rows;
}
module.exports = { load, parse, names, paragraphs, grid, text, read, root, out, publicationDate };
