const fs = require('node:fs');
const path = require('node:path');
const { grid, text, publicationDate } = require('../book');

module.exports = function paint(book, out) {
  const { doc, em, pages, W, H, width, height, x1, x2, top, col, gutter, refs, name } = book;
  const { draw, measure, paint: line } = book.type;
  fs.mkdirSync(out, { recursive: true });
  const dest = path.join(out, 'breviary-' + name + '.pdf');
  const stream = fs.createWriteStream(dest + '.part');
  doc.pipe(stream);
  const file = (f) => path.join(__dirname, '../../b/Images', f);
  const rule = (x, y, w, weight = 0.35) =>
    doc
      .save()
      .lineWidth(weight)
      .moveTo(x, y)
      .lineTo(x + w, y)
      .stroke()
      .restore();
  function label(value, x, y, w, size, face = 'regular', align = 0.5) {
    if (!value) return;
    const style = { size, face };
    style.size *= Math.min(1, w / measure(value, style));
    draw(value, x + (w - measure(value, style)) * align, y, style);
  }
  function art(f, x, y, w, h) {
    doc.image(file(f), x, y, { fit: [w, h], align: 'center', valign: 'center' });
  }
  function title(page, x) {
    art('border.png', x, top, width, height);
    let y = top + height * 0.17;
    for (const r of page.title) {
      if (r.kind === 'space') y += height * 0.028;
      if (r.kind === 'image') {
        art('Title_JR.png', x, y - height * 0.01, width, height * 0.105);
        y += height * 0.12;
      }
      const s = r.kind === 'date' ? publicationDate : r.ps?.map(text).join(' ');
      if (!s) continue;
      const big = r.ps?.[0]?.style === 'Head1NI';
      for (const t of s.split('↵')) {
        label(
          t.trim(),
          x + width * 0.105,
          y,
          width * 0.79,
          big ? width * 0.082 : height * 0.0185,
          big ? 'bold' : 'regular',
        );
        y += height * (big ? 0.065 : 0.024);
      }
    }
  }
  function contents(p, x) {
    label('Table of Contents', x, top + em * 1.24, width, em * 1.32, 'bold');
    let y = top + em * 3.05;
    for (const item of p.items) {
      const dx = item.major ? 0 : em;
      const face = item.major ? 'bold' : 'regular',
        size = em * (item.major ? 0.99 : 0.94);
      const t = item.label;
      const w = width - dx - em * 3;
      label(t, x + dx, y, w, size, face, 0);
      label(String(refs.get(item.id)), x, y, width, size, face, 1);
      const l = dx + measure(t, { size, face }) + em * 0.6;
      if (l < width - em * 2.9) {
        doc.save().dash(0.45, { space: 2.4 });
        rule(x + l, y - em * 0.19, width - em * 2.65 - l, 0.45);
        doc.restore();
      }
      doc.goTo(x, y - em, width, em * 1.22, item.id);
      y += em * 1.23;
    }
  }
  function movable(x) {
    const rows = grid('Movable');
    if (rows.length !== 40) throw Error('Expected forty years of movable feasts');
    const header = [
      'Year of|our Lord',
      'Septuagesima|Sunday',
      'Ash|Wednesday',
      'Easter|Sunday',
      'Ascension|Thursday',
      'Pentecost|Whit-Sunday',
      'Sundays after|Pentecost',
      '1st Sunday|of Advent',
      'Sunday|Letters',
      'Golden|Number',
      'Epact',
    ];
    label('Table of Movable Feasts', x, top + em * 1.3, width, em * 1.34, 'bold');
    const step = (height - 3 * em) / 43;
    const widths = [8, 11, 10, 9, 10, 10, 9, 9, 7, 7, 10];
    const size = Math.min(width * 0.0225, step * 0.81);
    let y = top + em * 2.45;
    rule(x, y, width, 0.7);
    for (const [i, row] of [header, ...rows].entries()) {
      let offset = 0;
      const rh = step * (i ? 1 : 2.4);
      if (i && i % 2 === 0) doc.save().rect(x, y, width, rh).fill('#f1f1f1').restore();
      for (const [j, cell] of row.entries()) {
        const w = (width * widths[j]) / 100;
        cell
          .split('|')
          .forEach((part, k) =>
            label(
              part,
              x + offset + 1,
              y + rh * (i ? 0.74 : 0.38 + k * 0.39),
              w - 2,
              i ? size : size * 0.83,
              j && i ? 'regular' : 'bold',
            ),
          );
        offset += w;
      }
      y += rh;
      if (!i || i % 5 === 0) rule(x, y, width, 0.4);
    }
  }
  function matrix(r, x, y) {
    const { data, labels, side, step, head } = r.matrix;
    const cell = (width - side) / labels.length;
    rule(x, y, width, 0.7);
    for (const [j, t] of labels.entries()) {
      const left = x + side + j * cell;
      doc
        .save()
        .translate(left + cell * 0.5 + em * 0.24, y + head - em * 0.45)
        .rotate(-90);
      label(t, 0, 0, head - em * 0.8, Math.min(cell * 0.78, em * 0.88), 'bold', 0);
      doc.restore();
    }
    y += head;
    rule(x, y, width, 0.65);
    for (const [i, row] of data.entries()) {
      if (i % 2 === 0) doc.save().rect(x, y, width, step).fill('#efefef').restore();
      label(row[0], x + 2, y + step * 0.72, side - 4, em * 0.89, 'regular', 0);
      row
        .slice(1)
        .forEach((v, j) => label(v, x + side + j * cell, y + step * 0.72, cell, em * 0.92, 'bold'));
      y += step;
    }
    for (let i = 0; i <= labels.length; i++) {
      const left = x + side + cell * i;
      doc
        .save()
        .lineWidth(0.28)
        .moveTo(left, y)
        .lineTo(left, y - data.length * step - head)
        .stroke()
        .restore();
    }
    rule(x, y, width, 0.65);
  }
  let parent;
  for (const [i, p] of pages.entries()) {
    doc.addPage();
    const x = i % 2 ? x2 : x1;
    if (p.special === 'Blank') continue;
    if (p.special === 'Divider') {
      const lines = p.columns[0].lines;
      const illustration = lines[0].image;
      const y = top + height * 0.24;
      doc.image(illustration, x, y, {
        fit: [width, height * 0.35],
        align: 'center',
        valign: 'bottom',
      });
      const base = y + height * 0.35;
      label(p.section, x, base + em * 3, width, em * 1.72, 'bold');
      rule(x + 0.39 * width, base + em * 4.45, width * 0.22, 0.55);
      label(String(i + 1), x, top + height, width, em * 0.9);
      for (const id of lines.flatMap((r) => r.anchors))
        doc.addNamedDestination(id, 'XYZ', null, top, null);
      parent = doc.outline.addItem(p.section);
      continue;
    }
    if (p.special === 'Title') {
      title(p, x);
      continue;
    }
    if (p.special === 'Frontispiece') {
      art('FP_Trinity_Saints.png', x, top, width, height);
      continue;
    }
    const heading = p.section || 'Diurnale Romanum';
    const yHead = top - em * 0.99;
    label(heading, x + em * 3, yHead, width - 6 * em, em * 0.84, 'italic');
    label(String(i + 1), x, yHead, width, em * 0.87, 'regular', i % 2 ? 0 : 1);
    rule(x, top - em * 0.62, width, 0.42);
    if (p.special === 'Contents') {
      contents(p, x);
      continue;
    }
    if (p.special === 'Movable') {
      movable(x);
      continue;
    }
    if (p.two && p.columns.length === 2) {
      const mid = x + width / 2;
      doc
        .save()
        .lineWidth(0.28)
        .moveTo(mid, top)
        .lineTo(mid, top + Math.max(...p.columns.map((c) => c.used)))
        .stroke()
        .restore();
    }
    for (const [j, c] of p.columns.entries()) {
      const left = x + j * (col + gutter),
        w = p.two ? col : width;
      for (const r of c.lines) {
        const y = top + r.y;
        for (const id of r.anchors) {
          doc.addNamedDestination(id, 'XYZ', null, y, null);
          if (id.startsWith('contents-')) {
            const item = book.toc[Number(id.slice(9))];
            const node = (item.major || !parent ? doc.outline : parent).addItem(item.label);
            if (item.major) parent = node;
          }
        }
        if (r.rule) rule(left + w * 0.28, y + r.height / 2, w * 0.44);
        if (r.image) doc.image(r.image, left + (w - r.width) / 2, y, { width: r.width });
        if (r.matrix) matrix(r, left, y);
        if (r.day) label(r.day, left, y + em * 0.82, em * 1.65, em, 'bold', 1);
        if (r.a) line(r.a, left + (r.day === undefined ? 0 : em * 2.3), y, refs);
        if (r.b) line(r.b, left + r.offset, y, refs);
      }
    }
  }
  doc.end();
  stream.on('finish', () => fs.renameSync(dest + '.part', dest));
};
