const { movable, titleDate } = require('./calendar');
const { order, office, read, parallel } = require('./office');
const bilingual = { parallelWidth: 0.47, parallelPosition: 'inside' };
const digest = {
  titleFont: 'oldlondon.ttf',
  width: 5.5,
  height: 8.5,
  inside: 0.875,
  outside: 0.32,
  margin: 0.43,
  size: 9,
  initial: 'oldlondon.ttf',
  limit: 828,
};
const large = { titleFont: 'oldlondon.ttf', inside: 1, outside: 0.5, margin: 0.56, limit: 1200 };
const profiles = {
  standard: { ...digest, ...bilingual, scale: 0.95 },
  latin: digest,
  compact: { ...large, ...bilingual, width: 7, height: 10, size: 13.6 },
  enlarged: { ...large, ...bilingual, width: 8.5, height: 11, size: 16 },
};
function table(name, profile) {
  if (name === 'movable') return movable(profile);
  if (name === 'contents') return 'div(contents). Table of Contents';
  const lines = read('texts/tables/' + name[0].toUpperCase() + name.slice(1) + '.txt')
    .trimEnd()
    .split('\n');
  return 'div(matrix).\n' + lines.map((s) => '+p. ' + s).join('\n');
}
function printText(edition) {
  const latin = edition === 'latin';
  const output = [];
  const columns = (n) => {
    if (latin) output.push('div(columns){+count:' + n + '}.');
  };
  columns(2);
  for (const name of order) {
    if (name === 'calendar') columns(1);
    for (const { kind, value, a, b, single } of office(name, 'print')) {
      switch (kind) {
        case 'text':
          if (a && b && !single && !latin) output.push(parallel(a, b));
          else output.push(...(latin ? a || b : b || a));
          break;
        case 'route':
          break;
        case 'anchor':
          output.push('div(#' + value + ').');
          break;
        case 'page':
        case 'rule':
          output.push('div(' + kind + ').');
          break;
        case 'columns':
          columns(value);
          break;
        case 'stanza':
          output.push('div(space){+size:0.37}.');
          break;
        case 'break':
          output.push('div(space){+size:0.52}.');
          break;
        case 'date':
          output.push('p(center). ' + titleDate);
          break;
        case 'calendar':
          output.push(read('texts/en/calendar/days.td').trim());
          break;
        case 'table':
          output.push(table(value, profiles[edition]));
          break;
        case 'image':
        case 'titlepage':
        case 'frontispiece': {
          const [src, width] = value.split(' ');
          output.push('div(' + kind + '){+src:' + src + ';+width:' + width + '}.');
          break;
        }
        default:
          throw Error('Unexpected print directive ' + kind);
      }
    }
  }
  return output.join('\n\n').replaceAll(']Link$]', ']$]');
}
module.exports = { printText, profiles };
