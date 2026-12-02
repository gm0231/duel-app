'use strict';
/* test-fixbu141.js — fix-bu141-1202 (2026-12-02).
 *
 * BU-141: after filtering a grid sheet by name (e.g. 「ダイ」 -> 2
 * tiles, no scroll left), the 「▼ まだ下にカードがあります」 cue
 * stayed visible although nothing was below the fold. Same staleness
 * class as BU-36, different component (the F7 cue, not the floating
 * buttons): the word-search filter flips tile display in place
 * (applyCardSearch, no draw()), and nobody called
 * gridScrollCueUpdate() after the flip, so the cue kept the state
 * it had at draw time.
 *
 * Measured pre-fix (Chromium probe verify-bu141.js, real layout):
 *   700h grid 30 cards: scroller scrollH 1772 / clientH 379 /
 *     overflow 1393, cue visible (correct).
 *   700h after typing the 2-match query 「ダイ」: 2 tiles,
 *     scrollH 170 / clientH 170 / overflow 0 — cue STILL visible.
 *   620h same shape: filtered overflow 0, cue still visible.
 *   Clearing the query restores 30 tiles, overflow 1443/1523,
 *   cue visible (correct in both heights).
 * The cue was only re-sized at draw time (requestAnimationFrame in
 * gridSheet's draw) and on scroller scroll events; the in-place
 * filter was the one path that changed scrollability without
 * re-sizing it.
 *
 * Adopted: gridSheet's word-search input handler now calls
 * gridScrollCueUpdate() right after applySearch(), on every
 * keystroke. The reads inside force layout, so the measurements
 * are current in the same handler; no rAF is needed. The cue rule
 * itself is unchanged (visible while scrollHeight - scrollTop -
 * clientHeight > 24).
 *
 * Rejected: (a) letting the BU-36 sheet ResizeObserver cover the
 * cue too — the observer only fires on a sheet BOX change, and it
 * exists to re-seat the floating buttons; the cue depends on the
 * scroller's metrics, which can cross the 24px threshold while the
 * sheet box stays at max height. (b) putting the call inside the
 * shared applyCardSearch — the helper is used by the unselect and
 * declare sheets, which have no #gridmore cue; the cue belongs to
 * gridSheet, and the call site stays next to the filter it serves.
 * (c) a CSS-only fix — there is no CSS signal for "scroller has
 * more below".
 *
 * Measured post-fix (same probe, same steps):
 *   700h filtered: 2 tiles, overflow 0, cue HIDDEN; cleared:
 *     30 tiles, overflow 1443, cue visible again.
 *   620h filtered: 2 tiles, overflow 0, cue HIDDEN; cleared:
 *     30 tiles, overflow 1523, cue visible again.
 *   Tall (unfiltered) state unchanged in both heights (cue visible).
 *   Full-screen目視: h700/h620-grid-filtered.png show the two tiles
 *     with no cue pill; h700-grid-tall.png shows the cue present.
 *
 * Pinned by source + jsdom wiring below. jsdom reports 0 sizes, so
 * the cue's display is always 'none' there; the live test pins the
 * WIRING (the filter input calls gridScrollCueUpdate) with a spy,
 * and the real geometry is pinned by the Chromium probe.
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

// ---------- BU-141 source pins ----------
{
  ok(/wireCardSearch\(\$\('sheet'\), \(q\) => \{ searchQuery = q; applySearch\(\); gridScrollCueUpdate\(\); \}\);/.test(clientSrc),
    'F141a: the grid sheet filter input re-sizes the cue after every keystroke (applySearch then gridScrollCueUpdate)');
  ok(/sheetRO = new ResizeObserver\(\(\) => \{ try \{ placeSheetBtns\(\); \} catch \(e\) \{\} \}\);/.test(clientSrc),
    'F141b: the BU-36 sheet observer still only re-seats the buttons (the cue is not smuggled into it)');
  ok((clientSrc.match(/id="gridmore"/g) || []).length === 1,
    'F141c: exactly one #gridmore template exists (gridSheet only — unselect / declare sheets have no cue to update)');
  ok(/const more = sc\.scrollHeight - sc\.scrollTop - sc\.clientHeight > 24;/.test(clientSrc) &&
     /cue\.style\.display = more \? '' : 'none';/.test(clientSrc),
    'F141d: the cue rule is unchanged (visible while >24px remains below the fold, hidden otherwise)');
  ok(/function sheetScrollCueUpdate\(\)/.test(clientSrc) && /document\.querySelector\('#sheet #sheetmore'\)/.test(clientSrc),
    'F141e: the BU-134b action-sheet cue (#sheetmore) is untouched');
  ok(/sheetRO\.observe\(\$\('sheet'\)\);/.test(clientSrc),
    'F141f: the BU-36 sheet observer is still bound (non-regression)');
  ok(/requestAnimationFrame\(\(\) => \{ gridScrollCueUpdate\(\); placeSheetBtns\(\); \}\);/.test(clientSrc),
    'F141g: draw-time cue sizing is intact (the filter call is an addition, not a replacement)');
}

// ---------- live behaviour in jsdom ----------
async function boot() {
  const dom = new JSDOM(html, { url: 'http://localhost/v2/', runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  window.Audio = class { constructor(src) { this.src = src; this.volume = 1; } play() { return Promise.resolve(); } pause() {} };
  window.Image = class { constructor() { this._src = ''; } set src(v) { this._src = v; } get src() { return this._src; } };
  window.__roBindings = [];
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { window.__roBindings.push({ cb: this.cb, el }); }
    unobserve() {} disconnect() {}
  };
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

function driveGrid(window) {
  return window.eval(`(() => {
    const codes = Object.keys(DATA.cards || {}).slice(0, 30).map(Number);
    const cards = codes.map((code, i) => ({ code, con: 0, loc: 1, seq: i, desc: 0 }));
    const names = codes.map((c) => { try { return cardName(c); } catch (e) { return ''; } });
    let q = null;
    outer: for (let len = 2; len <= 4; len++) {
      for (const n of names) {
        for (let s = 0; s + len <= n.length; s++) {
          const sub = n.slice(s, s + len);
          if (names.filter((x) => x.includes(sub)).length === 2) { q = sub; break outer; }
        }
      }
    }
    const prompt = { name: 'SELECT_CARD', cards, min: 1, max: 1, cancelable: true, context: null, retryCount: 0 };
    gridSheet({ prompt, purpose: null, title: 'カードの選択', sub: '自分のデッキから 1〜1 枚選んでください（現在 0 枚）',
      confirmLabel: undefined, cards: cards.map((c) => ({ code: c.code, locLabel: '自分のデッキ', extra: '', ref: c })),
      selected: new Set(), locked: [], cancelable: true, valid: () => true,
      needLabel: () => '決定', onToggle: () => {}, onConfirm: () => {} });
    window.__q2 = q;
    return { opened: true, nCards: codes.length, q };
  })()`);
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const ev = (src) => window.eval(src);
  ok(doc.getElementById('loadmsg').textContent.includes('準備完了'), 'F141h: client boots (setup)');

  const driven = driveGrid(window);
  ok(driven && driven.opened && driven.nCards === 30 && !!driven.q,
    'F141i: grid sheet opens with 30 cards and a 2-match query exists (q=' + (driven && driven.q) + ')');
  const cue = doc.querySelector('#sheet #gridmore');
  ok(!!cue, 'F141j: the #gridmore cue element exists on the grid sheet (setup)');
  ok(cue && cue.style.display === 'none',
    'F141k: cue hidden at first paint in jsdom (0 sizes — geometry itself is pinned by the Chromium probe)');
  const visTiles = () => [...doc.querySelectorAll('#sheet [data-grid]')].filter((el) => el.style.display !== 'none').length;
  ok(visTiles() === 30, 'F141l: 30 tiles visible before filtering (got ' + visTiles() + ')');

  // Spy on the cue updater: the filter input must call it (the
  // wiring is what jsdom can pin — the display flip itself needs
  // real layout, covered by the Chromium probe).
  let cueCalls = 0;
  const origCue = window.gridScrollCueUpdate;
  window.gridScrollCueUpdate = (...a) => { cueCalls++; return origCue(...a); };
  const tog = doc.querySelector('#grid-search-toggle');
  if (tog) tog.click();
  await sleep(50);
  const inp = doc.querySelector('.cardsearch-input');
  ok(!!inp, 'F141m: the search field opens behind its toggle (setup)');
  const beforeType = cueCalls;
  if (inp) {
    inp.value = driven.q;
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  await sleep(50);
  ok(visTiles() === 2, 'F141n: typing the query filters the tiles in place to 2 (got ' + visTiles() + ')');
  ok(cueCalls > beforeType,
    'F141o: typing the query re-sizes the cue (gridScrollCueUpdate calls ' + beforeType + ' -> ' + cueCalls + ')');
  ok(cue && cue.style.display === 'none',
    'F141p: cue stays hidden after filtering to a no-scroll state in jsdom');
  // Clearing the query must re-size the cue again (back to scrollable).
  const beforeClear = cueCalls;
  if (inp) {
    inp.value = '';
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  await sleep(50);
  ok(visTiles() === 30, 'F141q: clearing the query restores 30 tiles (got ' + visTiles() + ')');
  ok(cueCalls > beforeClear,
    'F141r: clearing the query re-sizes the cue again (calls ' + beforeClear + ' -> ' + cueCalls + ')');
  window.gridScrollCueUpdate = origCue;

  // ---- BU-36 non-regression: the sheet observer still re-seats ----
  const sheetBindings = window.__roBindings.filter((b) => b.el && b.el.id === 'sheet');
  ok(sheetBindings.length === 1, 'F141s (BU-36): exactly one ResizeObserver observes #sheet (got ' + sheetBindings.length + ')');
  let seatCalls = 0;
  const origSeat = window.placeSheetBtns;
  window.placeSheetBtns = (...a) => { seatCalls++; return origSeat(...a); };
  const seatBefore = seatCalls;
  for (const b of sheetBindings) b.cb([{ target: b.el }]);
  ok(seatCalls > seatBefore, 'F141t (BU-36): a sheet box change still re-seats the buttons (calls ' + seatBefore + ' -> ' + seatCalls + ')');
  window.placeSheetBtns = origSeat;
  const pk = doc.querySelector('#peekbtn');
  ok(!!pk && window.getComputedStyle(pk).display !== 'none',
    'F141u (BU-36): the 盤面を見る button still shows on the grid sheet');

  ok(!ev('__fx.error'), 'F141v: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU141 CHECKS PASSED' : failures + ' FIXBU141 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
