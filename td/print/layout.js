// Page breaks are chosen across a whole section. Space around headings and
// between paragraphs is more elastic than space within a paragraph.
function paginate(rows, height, em) {
  const best = [{ cost: 0 }];
  for (let i = 0; i < rows.length; i++) {
    if (!best[i]) continue;
    let used = 0,
      grow = 0,
      shrink = 0;
    for (let j = i; j < rows.length; j++) {
      const r = rows[j];
      if (i !== j) {
        used += r.gap;
        grow += r.grow;
        shrink += r.shrink;
      }
      used += r.height;
      const free = height - used;
      if (free < -shrink - 0.001) break;
      const last = j === rows.length - 1;
      if (r.keep && !last) continue;
      const delta =
        last && free > 0 ? 0 : Math.min(1, free / Math.max(0.001, free < 0 ? shrink : grow));
      const short = Math.max(0, (free - grow) / em);
      const penalty = last ? (used < height * 0.2 ? 80 : 0) : (r.penalty || 0) + short ** 2 * 70;
      const cost = best[i].cost + 100 + Math.abs(delta) ** 3 * 28 + penalty;
      if (!best[j + 1] || cost < best[j + 1].cost) best[j + 1] = { cost, start: i, delta };
    }
  }
  if (!best[rows.length]) throw Error('No legal break near ' + rows[best.length - 1]?.section);
  const pages = [];
  let end = rows.length;
  while (end) {
    const { start, delta } = best[end];
    let y = 0;
    const lines = rows.slice(start, end).map((r, i) => {
      if (i) y += r.gap + delta * (delta < 0 ? r.shrink : r.grow);
      const top = y;
      y += r.height;
      return { ...r, y: top };
    });
    // Use small residuals after normal glue is exhausted, but never
    // force a short final page or a plate to fill the type area.
    const extra = (height - y) / (lines.length - 1);
    if (end < rows.length && extra > 0 && extra < em * 0.075) {
      lines.forEach((line, i) => (line.y += i * extra));
      y = height;
    }
    if (y > height + 0.01) throw Error('Overflow in ' + lines[0].section);
    pages.push({ lines, used: y });
    end = start;
  }
  return pages.reverse();
}
module.exports = { paginate };
