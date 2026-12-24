// Reading order is shared. Translation alignment is by section and paragraph,
// so a stanza may have a different number of lines in each language.
const fs = require('node:fs');
const path = require('node:path');
const read = (file) =>
  fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replaceAll('\r\n', '\n');
const names = (folder) => fs.readdirSync(path.join(__dirname, '..', folder), { recursive: true }).sort();
const order = ['front', 'calendar', 'seasons', 'ordinary', 'psalter', 'saints', 'commons', 'appendix'];
function library(lang) {
  const sections = new Map();
  for (const file of names('texts/' + lang).filter(
    (f) => f.endsWith('.td') && f !== 'calendar/days.td',
  )) {
    const parts = read('texts/' + lang + '/' + file)
      .trim()
      .split(/^\[([\w-]+)\]\n/gm);
    if (parts.shift()) throw Error('Expected a section in ' + file);
    for (let i = 0; i < parts.length; i += 2) {
      const key = file.slice(0, -3) + '#' + parts[i];
      if (sections.has(key)) throw Error('Duplicate ' + lang + '/' + key);
      sections.set(
        key,
        parts[i + 1]
          .trim()
          .split(/\n\n+/)
          .map((block) =>
            block.split('\n').map((line) => line.replace(/^(p|h[1-6])(?=[.(])/, '$1[' + lang + ']')),
          ),
      );
    }
  }
  return sections;
}

const la = library('la'),
  en = library('en');
function* sequence(name, format) {
  let mode = 'both';
  for (let line of read('offices/' + name + '.txt')
    .trim()
    .split('\n')) {
    if (/^\[(print|digital|both)\]$/.test(line)) {
      mode = line.slice(1, -1);
      continue;
    }
    const only = /^(print|digital) /.exec(line);
    const target = only ? only[1] : mode;
    if (target !== 'both' && target !== format) continue;
    if (only) line = line.slice(only[0].length);
    if (!line) line = '@break';
    if (line.startsWith('@')) {
      const [kind, ...args] = line.slice(1).split(' ');
      yield { kind, value: args.join(' ') };
      continue;
    }
    const [, layout, ref] = /^(?:(single|parallel) )?([\w/#-]+)$/.exec(line) || [];
    const key = ref?.includes('#') ? ref : name + '#' + ref;
    const left = la.get(key),
      right = en.get(key);
    if (!left && !right) throw Error(name + ': missing section ' + line);
    if (left && right && left.length !== right.length) throw Error('Misaligned ' + key);
    for (let i = 0; i < (left || right).length; i++) {
      const a = left?.[i],
        b = right?.[i];
      const single = layout
        ? layout === 'single'
        : /^(h|p\[la\]\((note|instruction)\))/.test((a || b)[0]);
      yield { kind: 'text', a, b, single };
    }
  }
}

// Each aligned poetry block is a stanza. Keep lines within it tight.
function* office(name, format) {
  let poetry = false;
  for (const row of sequence(name, format)) {
    const stanza = (row.a || row.b)?.[0].includes('(poetry)');
    if (poetry && stanza) yield { kind: 'stanza' };
    if (row.kind !== 'anchor') poetry = stanza;
    yield row;
  }
}

function digital() {
  const files = new Map();
  const extra = names('offices')
    .filter((x) => x.endsWith('.txt'))
    .map((x) => x.slice(0, -4))
    .filter((x) => !order.includes(x));
  for (const section of [...order, ...extra]) {
    let rows;
    for (const row of office(section, 'digital')) {
      if (row.kind === 'route') {
        if (files.has(row.value)) throw Error('Duplicate route ' + row.value);
        files.set(row.value, (rows = []));
      } else if (rows) rows.push(row);
      else throw Error('Missing route in ' + section);
    }
  }
  return files;
}
function parallel(a, b) {
  return ['div(parallel).', ...[...a, ...b].map((p) => '+' + p)].join('\n');
}
module.exports = { order, office, read, names, digital, parallel };
