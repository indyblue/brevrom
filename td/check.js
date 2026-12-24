// Project the three text streams used for comparison with the old pre-ODT XML.
// Keep generated folios as link labels so page breaks can change freely.
const { load, text, grid, paragraphs, parse } = require('./book');
const assert = require('node:assert/strict');
const { paginate } = require('./print/layout');
assert.throws(() => parse('use. missing'), /Missing/);
assert.throws(() => parse('p[la](BodyL). Ave.'), /translation/);
assert.throws(() => parse('uuse. typo'), /Unknown directive/);
const pair = parse('select. collects/aperi-domine-os-meum-ad-benedicendum')[0];
assert(pair.single && pair.paired && pair.left.length && pair.right.length);
const rows = Array.from({ length: 10 }, (_, i) => ({
  height: 9,
  gap: 0,
  grow: 2,
  shrink: 0,
  keep: i === 4,
}));
const pages = paginate(rows, 50, 9);
assert.deepEqual(pages.flatMap((c) => c.lines).length, 10);
assert(pages.every((c) => c.used <= 50.01 && !c.lines.at(-1).keep));
const book = load('print/diurnale');
const streams = {};
for (const side of ['left', 'right', 'latin']) {
  const stream = book.flatMap((r) => {
    if (r.kind === 'day') return text(paragraphs('p. ' + r.value)[0]);
    if (r.kind === 'table') return r.value;
    if (!r.ps) return [];
    if (!r.paired) return r.ps.map(text);
    if (side === 'latin') return r.left.map(text);
    return (r.single ? r.right : r[side]).map(text);
  });
  streams[side] = stream.join('\n');
}
for (const name of ['Occurrence', 'Concurrence', 'Movable'])
  streams[name] = JSON.stringify(grid(name));
assert.deepEqual(
  grid('Movable').map((r) => +r[0]),
  Array.from({ length: 40 }, (_, i) => 2020 + i),
);
process.stdout.write(JSON.stringify(streams));
