// Calendrical arithmetic uses whole UTC days, independent of host DST.
const day = 86400000;
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const latin =
  'IANUARII FEBRUARII MARTII APRILIS MAII IUNII IULII AUGUSTI SEPTEMBRIS OCTOBRIS NOVEMBRIS DECEMBRIS'.split(
    ' ',
  );
const date =
  process.env.SOURCE_DATE_EPOCH === undefined
    ? new Date()
    : new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000);
const year = date.getUTCFullYear();
if (!Number.isFinite(year)) throw Error('Invalid SOURCE_DATE_EPOCH');
function roman(n) {
  let result = '';
  for (const [value, letters] of [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]) {
    while (n >= value) {
      result += letters;
      n -= value;
    }
  }
  return result;
}
const titleDate = [roman(date.getUTCDate()), latin[date.getUTCMonth()], roman(year)].join(' ');
const publicationDate = date.toLocaleDateString('en-GB', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

function feasts(y) {
  // Gregorian computus, including the two late-Easter exceptions from the sheet.
  const century = Math.floor(y / 100);
  const solar = century - Math.floor(century / 4);
  const lunar = Math.floor((8 * century + 13) / 25);
  const cycle = y % 19;
  const fullMoon = (19 * cycle + 15 + solar - lunar) % 30;
  const sunday = (2 * (y % 4) + 4 * (y % 7) + 6 * fullMoon + 4 + solar) % 7;
  let offset = fullMoon + sunday;
  if (offset === 35 || (offset === 34 && fullMoon === 28 && cycle > 10)) offset -= 7;
  const easter = Date.UTC(y, 2, 22) / day + offset;
  const pentecost = easter + 49;
  const weeks = Math.floor((Date.UTC(y, 11, 25) / day - pentecost - 1) / 7) - 4;
  const jan = new Date(Date.UTC(y, 0, 1)).getUTCDay();
  const leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
  const letters = 'AgfedcbA';
  const epact = (53 - fullMoon) % 30;
  const numeral = epact === 0 ? '*' : epact === 25 && cycle >= 11 ? '25' : roman(epact);
  const symbol = 'PabcdefghiklmnpqrstuABCDEFGHMN'[epact];
  const fmt = (n) => {
    const d = new Date(n * day);
    return d.getUTCDate() + ' ' + months[d.getUTCMonth()];
  };
  return [
    String(y),
    fmt(easter - 63),
    fmt(easter - 46),
    fmt(easter),
    fmt(easter + 39),
    fmt(pentecost),
    String(weeks),
    fmt(pentecost + 7 * (weeks + 1)),
    letters[jan] + (leap ? ' ' + letters[jan + 1] : ''),
    String(cycle + 1),
    numeral + ' (' + symbol + ')',
  ];
}

function movable(profile, start = year - 3) {
  const count = require('./texdown').td.tableRows(profile);
  if (count < 4) throw Error('Insufficient room for the movable feasts');
  const rows = [
    'Year of↵our Lord | Septuagesima↵Sunday | Ash↵Wednesday | Easter↵Sunday | Ascension↵Thursday | Pentecost↵Whit-Sunday | Sundays after↵Pentecost | 1st Sunday↵of Advent | Sunday↵Letters | Golden↵Number | Epact',
  ];
  for (let i = 0; i < count; i++) rows.push(feasts(start + i).join(' | '));
  return (
    'div(table){+widths:7,11,10,9,10,10,11,9,7,7,9;+title:Table of Movable Feasts}.\n' +
    rows.map((s, i) => (i && (start + i - 1) % 5 === 0 ? '+p(group). ' + s : '+p. ' + s)).join('\n')
  );
}
module.exports = { feasts, movable, titleDate, publicationDate, year };
