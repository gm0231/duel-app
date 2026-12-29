'use strict';
/* test-fixbu160.js — fix-bu160-1229 (run58, 2026-12-29).
 *
 * BU-160: at 390x620 with a notice-grown header, the yes/no sheet's
 * context line 「相手のターン・メイン1（このターン1回目の確認）」
 * ran under the 盤面を見る button (run58 t=255/256, tail unreadable).
 * Cause: placeSheetBtns floors the button seat at header-bottom+4
 * (BU-36), so a grown header slides the buttons below the sheet's
 * reserved 60px strip onto its first text rows. Every sheet builder
 * leads with the same header rows (.ttl/.ctx/.sub/.purpose/
 * .cf-reason/.warn), and the Chromium probe reproduced the same
 * overlap on three kinds before the fix (yn ctx 457px², action-sheet
 * ttl 2183px², grid sub 1074px² at hdrB=141).
 *
 * Fix: when the slide actually happens (button bottom past the
 * strip), placeSheetBtns adds .btnslide + a measured --btnslide-pad
 * (button width+4, or 172px for view sheets carrying the ×) and
 * marks only the header rows the buttons reach (.btnslide-row);
 * those rows wrap clear. .cardtext/.optbtn are deliberately not
 * padded (probe: padding them re-wrapped the sheet 563->700 and
 * pushed 発動しない below the fold). Normal header / 700 yn: no
 * class, geometry unchanged. Live proof is the Chromium probe
 * (620/700 full screens, overlap 0 everywhere); jsdom has no
 * layout, so the DOM cases stub rects with the measured geometry.
 */
const fs = require('fs');
const path = require('path');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); }
catch (e) { console.log('SKIP: jsdom not resolvable (set NODE_PATH)'); process.exit(0); }

const V2 = __dirname;
const html = fs.readFileSync(path.join(V2, 'index.html'), 'utf8');
const clientSrc = fs.readFileSync(path.join(V2, 'client.js'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(V2, 'data.json'), 'utf8'));
const fxmap = JSON.parse(fs.readFileSync(path.join(V2, 'fxmap.json'), 'utf8'));
const wasmBinary = fs.readFileSync(path.join(V2, 'build', 'ocgcore.wasm'));
let failures = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS' : 'FAIL'), label); if (!cond) failures++; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- source pins ----------
{
  ok(/top \+ 52 > sheetTop \+ 72/.test(clientSrc) &&
     /classList\.add\('btnslide'\)/.test(clientSrc) &&
     /btnslide-row/.test(clientSrc),
    'F160a: placeSheetBtns detects the slide past the 60px strip and marks reached header rows');
  ok(/view \? 172 : \(\(pk && pk\.offsetWidth\) \? pk\.offsetWidth \+ 4 : 124\)/.test(clientSrc),
    'F160b: pad is measured from the live peek button (view sheets reach the × seat, 172px)');
  const rule = html.match(/#sheet\.btnslide > \.btnslide-row\{[^}]*\}/);
  ok(!!rule && /padding-right:var\(--btnslide-pad,124px\)/.test(rule[0]),
    'F160c: only marked header rows take the right pad');
  ok(!/btnslide[^{]*> \.(cardtext|optbtn)/.test(html),
    'F160d: .cardtext/.optbtn are never padded (answer buttons stay in first paint)');
  ok(/\/\^\(ttl\|ctx\|sub\|purpose\|cf-reason\|warn\)\$\//.test(clientSrc),
    'F160e: the marked row set is the shared sheet header rows (all builders)');
}

async function boot() {
  const dom = new JSDOM(html, { url: 'http://localhost/v2/', runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  window.Audio = class { constructor(src) { this.src = src; this.volume = 1; } play() { return Promise.resolve(); } pause() {} };
  window.Image = class { constructor() { this._src = ''; } set src(v) { this._src = v; } get src() { return this._src; } };
  const wasmBuf = wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength);
  window.fetch = async (url) => {
    if (String(url).includes('ocgcore.wasm')) return { ok: true, status: 200, url: String(url), arrayBuffer: async () => wasmBuf };
    if (String(url).includes('fxmap.json')) return { ok: true, status: 200, json: async () => fxmap };
    return { ok: true, status: 200, json: async () => data, arrayBuffer: async () => wasmBuf };
  };
  const inject = (file) => {
    const s = window.document.createElement('script');
    s.textContent = fs.readFileSync(path.join(V2, file), 'utf8');
    window.document.body.appendChild(s);
  };
  inject('build/ocgcore.js');
  const origFactory = window.OcgCoreModule;
  window.OcgCoreModule = (opts) => origFactory(Object.assign({}, opts, { wasmBinary }));
  inject('engine.js');
  inject('duel-worker.js');
  inject('neuron.js');
  inject('client.js');
  for (let i = 0; i < 100 && !window.document.getElementById('loadmsg').textContent.includes('準備完了'); i++)
    await sleep(50);
  return window;
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const wrap = doc.querySelector('#sheetwrap');
  const sheet = doc.querySelector('#sheet');
  const pk = doc.querySelector('#peekbtn');
  const hdr = doc.querySelector('#header');

  const stubRect = (el, top, height) => {
    el.getBoundingClientRect = () => ({
      top, bottom: top + height, height, left: 12, right: 378, width: 366, x: 12, y: top,
    });
  };
  // Measured run58/probe geometry at 620: sheet top 84 (capped,
  // h536), ttl y158, ctx y183, sub y207; peek button w113.
  const setup = ({ kind, hdrBottom }) => {
    wrap.className = 'on';
    wrap.dataset.kind = kind;
    sheet.classList.remove('btnslide');
    sheet.style.removeProperty('--btnslide-pad');
    sheet.innerHTML =
      '<div class="ttl">源帝従騎テセラ の効果</div>' +
      '<div class="ctx">相手のターン・メイン1（このターン1回目の確認）</div>' +
      '<div class="sub">墓地にあるこのカードの効果を発動しますか？</div>' +
      '<div class="cardtext">…</div><button class="optbtn">発動する</button>';
    sheet.style.bottom = '';
    Object.defineProperty(wrap, 'offsetHeight', { value: 620, configurable: true });
    Object.defineProperty(sheet, 'offsetHeight', { value: 536, configurable: true });
    Object.defineProperty(pk, 'offsetWidth', { value: 113, configurable: true });
    stubRect(hdr, 0, hdrBottom);
    stubRect(sheet, 84, 536);
    stubRect(sheet.querySelector('.ttl'), 158, 23);
    stubRect(sheet.querySelector('.ctx'), 183, 18);
    stubRect(sheet.querySelector('.sub'), 207, 20);
    stubRect(sheet.querySelector('.cardtext'), 235, 214);
    window.placeSheetBtns();
  };
  const marked = () => [...sheet.children].filter(el => el.classList.contains('btnslide-row'))
    .map(el => el.className.split(' ')[0]);

  // Grown header (hdrB 141): seat top 145, bottom 197 — past the
  // strip (content top 156), reaching ttl+ctx but not sub (207).
  setup({ kind: 'prompt', hdrBottom: 141 });
  ok(sheet.classList.contains('btnslide'), 'F160f: grown header adds .btnslide');
  ok(sheet.style.getPropertyValue('--btnslide-pad') === '117px',
    `F160g: prompt pad = peek width 113 + 4 (got ${sheet.style.getPropertyValue('--btnslide-pad')})`);
  ok(JSON.stringify(marked()) === JSON.stringify(['ttl', 'ctx']),
    `F160h: only reached rows marked ttl+ctx, sub/cardtext/optbtn untouched (got ${marked()})`);
  ok(pk.style.top === '145px', `F160i: button seat itself unchanged (top ${pk.style.top})`);

  // Normal header (hdrB 77): seat inside the strip, no slide.
  setup({ kind: 'prompt', hdrBottom: 77 });
  ok(!sheet.classList.contains('btnslide') && marked().length === 0,
    'F160j: normal header — no .btnslide, no marks (geometry unchanged)');
  ok(pk.style.top === '92px', `F160k: normal seat at sheetTop+8 (top ${pk.style.top})`);

  // View sheet (× present): pad reaches the × left edge.
  setup({ kind: 'view', hdrBottom: 141 });
  ok(sheet.style.getPropertyValue('--btnslide-pad') === '172px',
    `F160l: view pad 172px clears the × seat (got ${sheet.style.getPropertyValue('--btnslide-pad')})`);

  // Marks are add-only within one open (anti-oscillation): a later
  // call with the header back to normal keeps the class/marks.
  stubRect(hdr, 0, 77);
  window.placeSheetBtns();
  ok(sheet.classList.contains('btnslide') && marked().length === 2,
    'F160m: marks persist within the open (no oscillation on re-seat)');

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
