const path = require('node:path');
const { root, text } = require('../book');
const { paragraph } = require(path.join(root, 'texdown/node/src/pdf/compose'));
const { register } = require(path.join(root, 'texdown/node/src/fonts'));

module.exports = function typography(doc, em, scale, digits) {
  if (!register(doc)) throw Error('Install the four FreeSerif OTFs or set TD_FONT_DIR');
  doc.registerFont('drop', path.join(__dirname, '../../b/font/oldlondon.ttf'));
  const widths = new Map();
  const measure = (s, { size, face = 'regular' }) => {
    const key = face + '|' + s;
    if (!widths.has(key)) widths.set(key, doc.font(face).fontSize(1).widthOfString(s));
    return widths.get(key) * size * scale;
  };
  // Recompose only paragraphs whose page references change digit count.
  const ledger = new Map();
  const sizes = new Map();
  function resolve(refs) {
    let changed = false;
    for (const [id, paragraphs] of ledger) {
      if (!refs.has(id)) throw Error('Missing bookmark ' + id);
      const length = String(refs.get(id)).length;
      if ((sizes.get(id) ?? digits) !== length) {
        for (const p of paragraphs) cache.delete(p);
        changed = true;
      }
      sizes.set(id, length);
    }
    return changed;
  }
  const missing = new Set();
  const faces = new Map();
  function checkFace(str, face) {
    if (!faces.has(face)) faces.set(face, doc.font(face)._font.font);
    for (const c of str)
      if (!faces.get(face).hasGlyphForCodePoint(c.codePointAt(0))) missing.add(face + ' ' + c);
  }
  function flatten(n, style, runs) {
    if (typeof n === 'string') {
      if (n) runs.push({ ...style, text: n });
      return;
    }
    const c = n.attrs.class;
    const span = { ...style };
    if (n.tag === 'a') {
      const dest = n.attrs.href.slice(1);
      if (text(n) !== 'Link') runs.push({ ...style, text: text(n) + ' ' });
      runs.push({ ...style, face: 'regular', text: '8'.repeat(sizes.get(dest) ?? digits), dest });
      if (text(n) !== 'Link') runs.push({ ...style, text: ' ' });
      return;
    }
    if (['Rubric', 'Italic', 'RubricH', 'L', 'T4'].includes(c) || n.tag === 'i')
      span.face = 'italic';
    if (['Bold', 'BoldR', 'BoldRC', 'BRed', 'HymnR'].includes(c) || n.tag === 'b')
      span.face = 'bold';
    if (c === 'NonRubric') span.face = 'regular';
    if (c === 'VR') {
      // FancyVR contains only the two versicle glyphs. Abbreviations and
      // punctuation must fall back to the body face in a physical PDF.
      for (const part of text(n).split(/([VR])/)) {
        if (part)
          runs.push({ ...style, face: /^[VR]$/.test(part) ? 'symbol' : 'regular', text: part });
      }
      return;
    }
    if (c === 'RubricH' || c === 'Super') {
      span.size *= 0.74;
      span.rise = style.size * 0.2;
    }
    if (c === 'NH') span.noHyphen = true;
    for (const child of n.children) flatten(child, span, runs);
  }
  const cache = new WeakMap();
  function typeset(p, width) {
    const old = cache.get(p);
    if (old?.width === width) return old.lines;
    const c = p.style;
    const heading = c.startsWith('Head'),
      hymn = c.startsWith('Hymn');
    const title = /^P(160|161|201|159)$/.test(c);
    const center = heading || title;
    const factor =
      {
        Head0: 1.36,
        Head1: 1.19,
        Head1NI: 1.13,
        Head2: 1.065,
        Head4: 0.91,
        Head5: 0.91,
        Head2Ps: 0.98,
        Head2Cant: 0.98,
        P160: 0.83,
        P161: 0.86,
        P201: 0.92,
        P159: 0.84,
        P25: 0.88,
      }[c] || (c.endsWith('Sm') ? 0.895 : 1);
    const size = em * factor,
      leading = size * (hymn ? 1.11 : 1.16);
    const face = /^Head[012](NI)?$/.test(c)
      ? 'bold'
      : /^(Head[345]|Head2Ps|Head2Cant|Rubric)/.test(c)
        ? 'italic'
        : 'regular';
    const runs = [];
    for (const child of p.children) flatten(child, { size, face }, runs);
    let cap,
      inset = 0;
    const first = runs.find((r) => r.text.trim());
    if (c.endsWith('Drop') && first && /^\p{L}/u.test(first.text)) {
      const ch = first.text[0];
      const letter = ch.normalize('NFD')[0];
      const initialFace = em > 12 ? 'bold' : 'drop';
      const font = doc.font(initialFace)._font.font;
      if (font.hasGlyphForCodePoint(letter.codePointAt(0))) {
        const glyph = font.glyphForCodePoint(letter.codePointAt(0));
        const capSize =
          (size * 1.78 * font.unitsPerEm) / Math.max(1, glyph.bbox.maxY - glyph.bbox.minY);
        cap = {
          face: initialFace,
          size: capSize,
          text: letter,
          dy: leading + (glyph.bbox.minY * capSize) / font.unitsPerEm,
        };
        inset = measure(letter, cap) + size * 0.23;
        first.text = first.text.slice(1);
      }
    }
    const chunks = [[]];
    for (const run of runs) {
      const parts = run.text.split('↵');
      parts.forEach((piece, i) => {
        if (i) chunks.push([]);
        if (piece) chunks.at(-1).push({ ...run, text: piece });
      });
    }
    const lines = [];
    for (const chunk of chunks) {
      const tab = chunk.findIndex((r) => r.text.includes('‖'));
      let result;
      if (tab >= 0) {
        const s = chunk.map((r) => r.text).join('');
        const [a, b] = s.split('‖').map((t) => t.trim());
        const style = { size, face: 'italic' };
        const w = measure(b, style);
        if (measure(a, style) + w + size < width)
          result = [
            [
              { ...style, text: a, x: 0, width: measure(a, style) },
              { ...style, text: b, x: width - w, width: w },
            ],
          ];
        else chunk[tab].text = chunk[tab].text.replace('‖', ' ');
      }
      if (!result) {
        const options = {
          size,
          width,
          lang: p.lang,
          measure,
          expansion: 0.016,
          align: center ? 'center' : hymn ? 'left' : 'justify',
          balanced: center,
          indent: c.endsWith('Indent') ? size * 0.85 : 0,
          hanging: hymn ? size : 0,
          inset: lines.length ? 0 : inset,
        };
        result = paragraph(chunk, options);
        // A stranded word on a non-final line can be cheaper for the
        // compositor than an enormous space. Retry that paragraph ragged.
        if (
          options.align === 'justify' &&
          result
            .slice(0, -1)
            .some(
              (line) =>
                line.at(-1).x + line.at(-1).width < width * 0.84 ||
                line.some((s, i) => i && s.x - line[i - 1].x - line[i - 1].width > size * 0.8),
            )
        ) {
          result = paragraph(chunk, { ...options, align: 'left' });
        }
      }
      for (const spans of result) {
        for (const s of spans) {
          if (s.x + s.width > width + 0.05 || s.x < -0.05) throw Error('Overfull line: ' + text(p));
          checkFace(s.text, s.face);
          if (s.dest) {
            if (!ledger.has(s.dest)) ledger.set(s.dest, new Set());
            ledger.get(s.dest).add(p);
          }
        }
        lines.push({ spans, leading, size, cap: !lines.length ? cap : null });
      }
    }
    if (cap && lines.length === 1) lines[0].leading += leading;
    cache.set(p, { lines, width });
    return lines;
  }
  function draw(s, x, y, style) {
    doc
      .font(style.face || 'regular')
      .fontSize(style.size)
      .text(s, x, y, {
        lineBreak: false,
        baseline: 'alphabetic',
        horizontalScaling: 100 * scale * (style.stretch || 1),
      });
  }
  function paint(line, x, y, refs) {
    const baseline = y + line.size * 0.82;
    if (line.cap) draw(line.cap.text, x, baseline + line.cap.dy, line.cap);
    for (const s of line.spans) {
      const left = x + s.x;
      if (s.dest) {
        const ref = refs.get(s.dest);
        if (!ref) throw Error('Unknown reference ' + s.dest);
        doc.goTo(left, y, s.width, line.leading, s.dest);
        draw(String(ref), left, baseline, s);
      } else draw(s.text, left, baseline - (s.rise || 0), s);
    }
  }
  return { typeset, paint, measure, draw, resolve, missing };
};
