#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parseArgs } = require('node:util');
const { root, td } = require('./src/texdown');
const { profiles, printText } = require('./src/print');
const { printImages } = require('./src/images');
const output = path.join(__dirname, 'output');

// Keep the exact TD inputs available for proofreading alongside the outputs.
function savePages(name, book) {
  const dir = path.join(output, 'td', name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [page, text] of book.pages) {
    const file = path.join(dir, page.replace(/^(b\/w|kindle)\//, '').replace(/\.html$/, '.td'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}

async function build(name, images) {
  const start = performance.now();
  if (name === 'web') {
    const book = require('./src/digital').reader(root, images);
    const dir = fs.mkdtempSync(path.join(output, '.web-'));
    try {
      td.web(book, { output: dir });
      fs.chmodSync(dir, 0o755);
      const dest = path.join(output, 'web');
      if (fs.existsSync(dest)) fs.renameSync(dest, dir + '.previous');
      try {
        fs.renameSync(dir, dest);
      } catch (e) {
        if (fs.existsSync(dir + '.previous')) fs.renameSync(dir + '.previous', dest);
        throw e;
      }
      fs.rmSync(dir + '.previous', { recursive: true, force: true });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    savePages(name, book);
  } else if (name === 'br' || name === 'parvum') {
    const book = require('./src/digital').ebook(name, images);
    await td.epub(book, { output: path.join(output, 'epub', book.name + '.epub') });
    savePages(name, book);
  } else {
    const assets = printImages();
    assets.set('oldlondon.ttf', path.join(__dirname, 'assets/fonts/oldlondon.ttf'));
    const book = {
      name,
      title: 'Diurnale Romanum',
      author: 'Catholic Church',
      text: printText(name),
      assets,
    };
    const dest = path.join(output, 'pdf', 'breviary-' + name + '.pdf');
    const { pages, refs } = await td.pdf(book, { output: dest + '.part', profile: profiles[name] });
    fs.renameSync(dest + '.part', dest);
    fs.writeFileSync(path.join(output, 'td', name + '.td'), book.text);
    console.log(name, pages.length, 'pages,', refs.size, 'destinations');
  }
  console.log(name, ((performance.now() - start) / 1000).toFixed(2) + 's');
}
async function main() {
  const { values, positionals } = parseArgs({
    options: { jobs: { short: 'j', type: 'string', default: '1' }, images: { type: 'string' } },
    allowPositionals: true,
  });
  const jobs = Number(values.jobs),
    target = positionals[0] || 'all';
  const print = Object.keys(profiles),
    epub = ['parvum', 'br'],
    all = ['web', ...epub, ...print];
  if (
    !Number.isInteger(jobs) ||
    jobs < 1 ||
    (values.images !== undefined && !['svg', 'png'].includes(values.images)) ||
    positionals.length > 1 ||
    !['all', 'print', 'epub', ...all].includes(target)
  )
    throw Error(
      'Usage: node build.js [-j N] [--images png|svg] [all|web|epub|br|parvum|print|' +
        print.join('|') +
        ']',
    );
  fs.mkdirSync(path.join(output, 'td'), { recursive: true });
  fs.mkdirSync(path.join(output, 'pdf'), { recursive: true });
  if (all.includes(target)) return build(target, values.images);
  const flags = values.images ? ['--images', values.images] : [];
  const queue = { print, epub, all }[target];
  async function worker() {
    while (queue.length) {
      const edition = queue.shift();
      await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [__filename, ...flags, edition], {
          stdio: 'inherit',
        });
        child
          .on('error', reject)
          .on('exit', (code) => (code === 0 ? resolve() : reject(Error(edition + ' failed'))));
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, worker));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
