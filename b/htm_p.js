/* global preact, Event, localStorage, addEvent, location, history */
const siteRoot = new URL('../', document.currentScript.src);
const ctlEl = document.querySelector('#controls');
const h = preact.h;
const FONT_DFT = 1.7;
preact.render(h(preact.c.stdMenu,
  {
    // new prefix: 'brev-font-size' was saved on every visit, which would hide the new default
    lsPrefix: 'breviary',
    fontDft: FONT_DFT,
    // chants (drawChants) keep the renderer's reference size at the default text size
    onResize: gx => preact.c.gabcResize(gx / FONT_DFT),
    ctlChildren: [h(parTxt)],
  },
  h(preact.c.menuNav, {
    sel: '.A1 .Head1, .A1 .Head2 ',
    asel: '.A1 .Head2Ps, .A1 .Head2Cant, .A1 .Head4',
  }),
), ctlEl);

function parTxt(p) {
  return h('div', null,
    h('button', { type: 'par', onClick: setcoltype }, 'Par'),
    h('button', { type: 'la', onClick: setcoltype }, 'Lt'),
    h('button', { type: 'en', onClick: setcoltype }, 'En'),
  );
}

function setcoltype(type) {
  if (type instanceof Event) {
    type = type.target.attributes.type.value;
  }
  const body = document.body;
  if (type === 'en') body.classList.add('en');
  else body.classList.remove('en');
  if (type === 'par') body.classList.remove('onecol');
  else body.classList.add('onecol');
  localStorage.setItem('col', type);
}

const coltype = localStorage.getItem('col');
setcoltype(coltype);

let timeout;
document.addEventListener('selectionchange', function(e) {
  if (timeout) clearTimeout(timeout);
  timeout = setTimeout(showHyph.bind(null, e), 250);
});
function showHyph(ev) {
  const sel = document.getSelection();
  const el = sel.anchorNode ? sel.anchorNode.parentElement : null;
  const txt = sel.toString().trim().replace(/(\xad)/g, '-');
  let fel = document.querySelector('#float-hyph');
  if ((!el || !txt)) {
    if (fel) fel.style.display = 'none';
    return;
  }

  if (!fel) {
    fel = document.createElement('div');
    fel.id = 'float-hyph';
    Object.assign(fel.style, {
      display: 'block',
      position: 'fixed',
      backgroundColor: 'gray',
      bottom: '0px',
      color: 'yellow',
      maxHeight: '3em',
    });
    document.body.append(fel);
  }
  fel.textContent = txt;
  fel.style.display = 'block';
}

addEvent(document.body, 'click', 'a', function(e) {
  e.stopImmediatePropagation();
});
addEvent(document.body, 'click', 'tr', function(e, trEl) {
  const sel = document.getSelection().toString();
  if (typeof sel === 'string' && sel.length > 0) return;
  const hyphEl = document.querySelector('#float-hyph');
  if (hyphEl && hyphEl.style.display !== 'none') return;
  trEl.classList.toggle('visible');
  const visibles = document.querySelectorAll('tr.visible');
  for (let i = 0; i < visibles.length; i++) {
    const vel = visibles[i];
    if (vel !== trEl) vel.classList.remove('visible');
  }
});

let stoCursor = null;
function clearCursor() {
  console.log('cursor auto');
  document.body.style.cursor = '';
  if (stoCursor) {
    clearTimeout(stoCursor);
    stoCursor = null;
  }
}
function setCursor() {
  clearCursor();
  stoCursor = setTimeout(function() {
    console.log('cursor none');
    document.body.style.cursor = 'none';
  }, 100);
}
document.body.addEventListener('mousemove', clearCursor);
document.body.addEventListener('touchstart', clearCursor);
document.body.addEventListener('touchend', setCursor);
window.addEventListener('load', e => {
  hashLoad();
  nameLoad();
});

function hashLoad() {
  const hash = location.hash?.replace(/^#/, '');
  if (!hash) return;
  const el = document.getElementById(hash)
    || document.getElementsByName(hash)[0];
  if (!el) return;
  el.scrollIntoView();
  setTimeout(() => el.scrollIntoView(), 100);
  const newLoc = location.toString().replace(/#.*/, '');
  history.replaceState(null, null, newLoc);
}

function nameLoad() {
  const css = document.createElement('style');
  css.innerHTML = `
    a.hfs { text-decoration: none; }
    body.fs a.hfs { display: none; }
  `;
  document.addEventListener('fullscreenchange', e => {
    const ar = document.fullscreenElement ? 'add' : 'remove';
    document.body.classList[ar]('fs');
  });
  document.head.append(css);
  const hdrs = [...document.querySelectorAll('div[class^=Head]')];
  const pre = Date.now().toString(36) + '-';
  hdrs.forEach((el, i) => {
    const a = document.createElement('a');
    a.textContent = ' #';
    a.className = 'hfs';
    a.name = pre + i;
    a.href = '#' + a.name;
    el.append(a);
  });
}

// Chants (fn/chant.php): each .chant-block names a chant in root's chant/data/ (data-gabc: a
// GregoBase id or a local name) and holds its plain-text version in .chant-text. Root's chant
// renderer (/dist/chant.js, fonts from /font/) is loaded only on pages that have a chant; once a
// chant has drawn, its text hides. If anything is missing (brevrom served without root, offline,
// an unknown chant, a render error), the text stays.
document.addEventListener('DOMContentLoaded', () => {
  const blocks = [...document.querySelectorAll('.chant-block')];
  if (!blocks.length) return;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('font/font.css', siteRoot);
  document.head.append(css);
  const js = document.createElement('script');
  js.src = new URL('dist/chant.js', siteRoot);
  js.onload = () => drawChants(blocks);
  document.head.append(js);
});

async function fetchChant(name) {
  for (const p of [`/chant/data/gregobase/${name}.gabc`, `/chant/data/${name}.gabc`]) {
    const r = await fetch(new URL(p.slice(1), siteRoot)).catch(() => null);
    if (r && r.ok) return r.text();
  }
  throw new Error(`chant ${name} not found`);
}

async function drawChants(blocks) {
  const chant = window.chant;
  try {
    await chant.loadFonts();
  } catch (e) {
    console.warn(e);
    return;
  }
  for (const block of blocks) {
    try {
      const src = await fetchChant(block.dataset.gabc);
      chant.renderChant(src, { width: 600 }); // throws on a chant the renderer can't draw
      const el = document.createElement('div');
      el.className = 'chant-render';
      block.prepend(el);
      preact.render(h(preact.c.gabc, { gabc: src }), el);
      block.classList.add('chant-ok');
    } catch (e) {
      console.warn('chant:', e);
    }
  }
}
