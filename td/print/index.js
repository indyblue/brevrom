const path = require('node:path');
const { root, load, text, grid, paragraphs, out } = require('../book');
const PDF = require(require.resolve('pdfkit', { paths: [path.join(root, 'texdown')] }));
const { paginate } = require('./layout');
const typography = require('./type');

// Width, height, inside, outside and vertical margins (inches), body size
// (points), horizontal scale, page limit.
const editions = {
  standard: [5.5, 8.5, 0.875, 0.32, 0.43, 9, 0.95, 828],
  latin: [5.5, 8.5, 0.875, 0.32, 0.43, 9, 1, 828],
  compact: [7, 10, 1, 0.5, 0.56, 13.6, 1, 1200],
  enlarged: [8.5, 11, 1, 0.5, 0.56, 16, 1, 1200],
};
function compose(name) {
  const [w, h, inside, outside, margin, em, scale, limit] = editions[name];
  const W = w * 72,
    H = h * 72,
    width = W - 72 * (inside + outside);
  const height = H - 144 * margin - em * 1.65,
    gutter = 0.94 * em;
  const latin = name === 'latin',
    col = (width - gutter) / 2;
  const doc = new PDF({
    autoFirstPage: false,
    size: [W, H],
    margin: 0,
    info: { Title: 'Diurnale Romanum', Author: 'Catholic Church' },
  });
  const type = typography(doc, em, scale, limit > 999 ? 4 : 3);
  const records = load('print/diurnale');
  const images = new Map();
  for (let pass = 0; pass < 6; pass++) {
    const book = layout();
    if (!type.resolve(book.refs)) {
      const gaps = book.pages.flatMap((p) =>
        p.last ? [] : (p.columns || []).map((c) => height - c.used),
      );
      console.log(
        name,
        book.pages.length,
        'pages,',
        book.refs.size,
        'destinations,',
        gaps.filter((g) => g > 0.1).length,
        'short columns',
      );
      return book;
    }
  }
  throw Error('Page references did not converge in ' + name);
  function layout() {
    let section = 'Diurnale Romanum',
      gap = 0,
      slots = [],
      anchors = [],
      two = false,
      front = true;
    const pages = [],
      toc = [];
    let titlePage = false;
    function flush() {
      if (!slots.length) return;
      const columns = paginate(slots, height, em);
      if (slots[0].image && slots[1]?.division && slots.slice(1).every((r) => r.division)) {
        pages.push({
          special: 'Divider',
          section: slots[1].section,
          columns: [{ lines: slots, used: height }],
        });
        slots = [];
        gap = 0;
        return;
      }
      for (let i = 0; i < columns.length; i += two ? 2 : 1) {
        const group = columns.slice(i, i + (two ? 2 : 1));
        const start = group[0].lines;
        const first = start.find((l) => l.a || l.b);
        pages.push({
          columns: group,
          section: first?.section || start[0].section,
          two,
          last: i + group.length === columns.length,
        });
      }
      slots = [];
      gap = 0;
    }
    function add(r, space = 0) {
      const before = Math.max(space, gap);
      slots.push({
        section,
        anchors,
        gap: before,
        grow: before * 0.72 + em * 0.032,
        shrink: before * 0.46,
        ...r,
      });
      anchors = [];
      gap = 0;
    }
    function place(left, right, offset, p) {
      const heading = p.style.startsWith('Head'),
        hymn = p.style.startsWith('Hymn');
      const major = /^Head(0|1|1NI)$/.test(p.style);
      const label = text(p)
        .replace(/\s*[↵‖]\s*/g, ' · ')
        .trim();
      if (major && label) section = label;
      const n = Math.max(left.length, right.length);
      if (!n) return;
      if (/^Head[01]$/.test(p.style)) {
        const id = 'contents-' + toc.length;
        toc.push({ id, label, major: p.style === 'Head0' });
        anchors.push(id);
      }
      const space = major ? 0.82 : heading ? 0.41 : hymn ? 0.05 : 0.14;
      for (let i = 0; i < n; i++) {
        const a = left[i],
          b = right[i];
        const lh = Math.max(a?.leading || 0, b?.leading || 0);
        const last = i === n - 1;
        const keep =
          text(p).includes('‖') ||
          (i + 2 === left.length && right.length > left.length) ||
          (i + 2 === right.length && left.length > right.length) ||
          (!last && (i === 0 || i === n - 2 || heading || hymn)) ||
          (last && heading);
        add(
          {
            a,
            b,
            offset,
            keep,
            penalty: last ? 0 : 42,
            height: lh,
            division: p.style === 'Head0',
            ...(i ? { grow: em * 0.081, shrink: em * 0.025 } : {}),
          },
          i ? 0 : space * em,
        );
      }
      if (heading) gap = em * (major ? 0.28 : 0.14);
    }
    for (const r of records) {
      switch (r.kind) {
        case 'anchor':
          anchors.push(r.value);
          break;
        case 'page':
          flush();
          titlePage = false;
          break;
        case 'space':
          if (titlePage) break;
          gap = Math.max(gap, em * ({ BodySm: 0.52, HymnS: 0.37, Spacer: 0.22 }[r.value] || 0.32));
          break;
        case 'rule':
          add({ height: em * 0.22, rule: true }, em * 0.18);
          gap = em * 0.15;
          break;
        case 'image': {
          const [file, pct] = r.value.split(' ');
          if (file === 'FP_Trinity_Saints.png' || file === 'border.png') {
            flush();
            two = false;
            if (file === 'border.png') {
              const title = records.slice(records.indexOf(r) + 1);
              pages.push({
                special: 'Title',
                title: title.slice(
                  0,
                  title.findIndex((x) => x.kind === 'page'),
                ),
              });
              front = false;
              titlePage = true;
            } else {
              if (pages.length % 2 === 0) pages.push({ special: 'Blank' });
              pages.push({ special: 'Frontispiece' });
            }
            break;
          }
          if (titlePage) break;
          if (latin && file === 'Tempore/t00_proprium_tempore.png') {
            flush();
            two = true;
          }
          const filePath = path.join(__dirname, '../../b/Images', file);
          if (!images.has(file)) images.set(file, doc.openImage(filePath));
          const img = images.get(file);
          const available = two ? col : width;
          const ratio = Math.min(
            (available * Number(pct)) / 100 / img.width,
            (height * 0.58) / img.height,
          );
          const ih = img.height * ratio;
          add(
            { image: filePath, width: img.width * ratio, height: ih, keep: ih < height * 0.28 },
            em * 0.5,
          );
          gap = em * 0.45;
          break;
        }
        case 'day': {
          const [d, label] = r.value.split('|').map((x) => x.trim());
          const p = paragraphs('p(Body). ' + label)[0];
          const lines = type.typeset(p, width - 2.3 * em);
          lines.forEach((a, i) =>
            add(
              { a, day: i ? '' : d, height: a.leading, keep: i === 0 && lines.length > 1 },
              i ? 0 : 0.14 * em,
            ),
          );
          break;
        }
        case 'table':
          if (['Occurrence', 'Concurrence'].includes(r.value)) {
            const data = grid(r.value);
            const labels = data.pop().slice(1);
            const side = width * (labels.length > 5 ? 0.32 : 0.53);
            const step = em * 1.23;
            const head = em * (labels.length > 5 ? 13.4 : 9);
            add(
              { matrix: { data, labels, side, step, head }, height: head + step * data.length },
              em * 0.6,
            );
            gap = em * 0.62;
            break;
          }
          if (r.value === 'Movable') {
            if (slots.length !== 1 || !slots[0].a || slots[0].anchors.length)
              throw Error('Expected movable feast title');
            slots = [];
            gap = 0;
          } else if (r.value === 'Contents') flush();
          else throw Error('Unknown table ' + r.value);
          two = false;
          pages.push({
            special: r.value,
            section: r.value === 'Contents' ? 'Diurnale Romanum' : section,
          });
          break;
        case 'date':
          if (!titlePage) throw Error('Unexpected date');
          break;
        default:
          throw Error('Unexpected print element ' + r.kind);
        case 'text': {
          if (titlePage) break;
          if (latin && front) two = true;
          if (r.paired && !r.single && !latin) {
            const a = (width - gutter) * 0.48;
            place(
              r.left.flatMap((p) => type.typeset(p, a)),
              r.right.flatMap((p) => type.typeset(p, width - gutter - a)),
              a + gutter,
              r.left[0],
            );
          } else {
            const ps = r.paired ? (latin ? r.left : r.right) : r.ps;
            for (const p of ps) place(type.typeset(p, two ? col : width), [], 0, p);
          }
          break;
        }
      }
    }
    flush();
    if (anchors.length) throw Error('Unplaced anchors ' + anchors);
    const ix = pages.findIndex((p) => p.special === 'Contents');
    if (ix < 0 || !toc.length) throw Error('Missing contents');
    const max = Math.floor((height - em * 3) / (em * 1.23));
    const per = Math.ceil(toc.length / Math.ceil(toc.length / max));
    const contents = [];
    for (let i = 0; i < toc.length; i += per)
      contents.push({ special: 'Contents', items: toc.slice(i, i + per) });
    pages.splice(ix, 1, ...contents);
    const refs = new Map();
    pages.forEach((page, i) => {
      for (const c of page.columns || [])
        for (const row of c.lines) for (const id of row.anchors) refs.set(id, i + 1);
    });
    if (type.missing.size) throw Error('Missing glyphs ' + [...type.missing]);
    if (pages.length > limit) throw Error(name + ' exceeds page budget ' + limit);
    return {
      doc,
      type,
      em,
      pages,
      W,
      H,
      width,
      height,
      x1: inside * 72,
      x2: outside * 72,
      top: margin * 72 + em * 1.65,
      col,
      gutter,
      refs,
      toc,
      name,
    };
  }
}
if (require.main === module) {
  const name = process.argv[2] || 'standard';
  const book = compose(name);
  if (!process.argv.includes('--check')) require('./paint')(book, out);
}
module.exports = { compose, editions };
