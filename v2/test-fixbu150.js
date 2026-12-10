'use strict';
/* test-fixbu150.js — fix-bu150-53-1211 (run 40, 2026-12-11).
 *
 * BU-150: the chain bar's chip row scrolls, and links hidden on
 * the LEFT had no cue. Run40 620 t=299 (6 links, solving 6): links
 * 1-3 sat hidden left of the sticky CHAIN label, with only a chip
 * sliver peeking through the bar's 6px left padding strip beside
 * the label. The right side already had its cue (the .canscroll
 * 26px mask fade, flashnotice-1116); the left had none.
 *
 * The fix: chainbarCueUpdate also toggles .moreleft while
 * scrollLeft > 1, lighting a ◀ reserved inside the sticky label
 * (opacity toggle, so the label width never changes), and the
 * label carries a panel-coloured shadow curtain over the padding
 * strip so no chip sliver shows. A left mask fade like the right
 * side's was rejected: the mask covers the whole bar, label
 * included. Chip names are not shortened (BU-145's rule stands).
 *
 * jsdom (0 layout) pins the cue logic against stubbed scroll
 * geometry; the live proof is the Chromium probe
 * (probe-bu150-53.js): 4 scenes x 2 heights, label fully in bar,
 * chevron lit exactly when scrolled, solving chip visible.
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

// ---------- BU-150 source pins ----------
{
  ok(/cb\.classList\.toggle\('moreleft', cb\.scrollLeft > 1\);/.test(clientSrc),
    'F150a: chainbarCueUpdate toggles .moreleft from scrollLeft (left cue follows auto-scroll and swipe alike)');
  ok(/#chainbar\.moreleft \.chainlbl::before\{opacity:1;\}/.test(html) &&
     /#chainbar \.chainlbl::before\{content:'◀ ';opacity:0;\}/.test(html),
    'F150b: the ◀ space is always reserved in the label (opacity toggle — label width never changes)');
  ok(/#chainbar \.chainlbl\{[^}]*box-shadow:-10px 0 0 2px var\(--panel\);/.test(html),
    'F150c: the label carries the panel-coloured curtain over the left padding strip (no chip sliver)');
  ok(/#chainbar\.canscroll\{-webkit-mask-image:linear-gradient\(90deg,#000 calc\(100% - 26px\),rgba\(0,0,0,\.2\)\)/.test(html),
    'F150d: the right fade (.canscroll 26px mask) is unchanged');
  ok(!/#chainbar \.link\{[^}]*max-width/.test(html) && !/#chainbar \.link\{[^}]*text-overflow/.test(html),
    'F150e: chip names are still not truncated to fit (BU-145 rule)');
  ok(/window\.__chainbar = \{ scrollUpdate: chainbarScrollUpdate, cueUpdate: chainbarCueUpdate \};/.test(clientSrc),
    'F150f: the __chainbar test surface drives the production updater');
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
  const ev = (src) => window.eval(src);

  // Stub the bar's scroll geometry: narrow bar 238px, content 700px
  // (a 6-link chain), chips laid out 110px apart starting after the
  // 65px label. jsdom has no layout, so scrollWidth/clientWidth/
  // offsetLeft/offsetWidth are defined per element.
  ev(`(function(){
    const cb = document.querySelector('#chainbar');
    window.__bar = { scrollWidth: 700, clientWidth: 238 };
    Object.defineProperty(cb, 'scrollWidth', { configurable: true, get: () => window.__bar.scrollWidth });
    Object.defineProperty(cb, 'clientWidth', { configurable: true, get: () => window.__bar.clientWidth });
  })()`);
  const setScene = (names, solving, solved) => ev(`(function(){
    const cb = document.querySelector('#chainbar');
    const names = ${JSON.stringify(names)}, solving = ${solving}, solved = ${JSON.stringify(solved)};
    cb.className = 'on';
    cb.innerHTML = '<span class="chainlbl">CHAIN</span>' + names.map((nm, i) => {
      const n = i + 1;
      const cls = 'link' + (solving === n ? ' solving' : '') + (solved.includes(n) ? ' done' : '');
      return '<span class="' + cls + '"><span class="no">' + n + '</span> ' + nm + (solving === n ? '<span class="solvingtag">解決中</span>' : '') + (solved.includes(n) ? ' ✓' : '') + '</span>';
    }).join('');
    [...cb.querySelectorAll('.link')].forEach((chip, i) => {
      Object.defineProperty(chip, 'offsetLeft', { configurable: true, get: () => 79 + i * 110 });
      Object.defineProperty(chip, 'offsetWidth', { configurable: true, get: () => 106 });
    });
    const state = { chain: names.map((nm, i) => ({ code: 1000 + i, solved: solved.includes(i + 1) })), solvingLink: solving };
    window.__chainbar.scrollUpdate(state, 0);
    return { scrollLeft: cb.scrollLeft, classes: cb.className };
  })()`);
  const names6 = ['邪帝ガイウス', '冥帝王エイドス', '帝王の開岩', '真源の帝王', '天帝アイテール', '天帝アイテール'];

  // A: 6 links, solving 6 — scrolled to max: left cue ON, right fade OFF.
  {
    const m = setScene(names6, 6, [1, 2, 3, 4, 5]);
    ok(m.scrollLeft === 462 && m.classes.includes('moreleft') && !m.classes.includes('canscroll'),
      `F150g: 6 links solving 6 sits at max scroll with the left cue lit and the right fade lifted (${JSON.stringify(m)})`);
  }
  // B: 6 links, solving 3 — mid-scroll: both cues ON.
  {
    const m = setScene(names6, 3, [4, 5, 6]);
    ok(m.scrollLeft > 1 && m.scrollLeft < 462 && m.classes.includes('moreleft') && m.classes.includes('canscroll'),
      `F150h: 6 links solving 3 is mid-scroll with both cues lit (${JSON.stringify(m)})`);
  }
  // C: 2 links, solving 1 — at rest: left cue OFF, right fade ON
  // (content 274px in the 238px bar; wide mode is gated on
  // phaseAction, which is null here, so the bar widens instead —
  // clientWidth stub stays 238, so assert the cue states only).
  {
    ev(`window.__bar.scrollWidth = 274`);
    const m = setScene(['邪帝ガイウス', '神の通告'], 1, []);
    ok(m.scrollLeft === 0 && !m.classes.includes('moreleft'),
      `F150i: at rest (scrollLeft 0) the left cue is dark (${JSON.stringify(m)})`);
    ev(`window.__bar.scrollWidth = 700`);
  }
  // D: manual swipe back to the start clears the left cue via the
  // scroll listener path (cueUpdate is what the listener calls).
  {
    setScene(names6, 6, [1, 2, 3, 4, 5]);
    const m = ev(`(function(){ const cb = document.querySelector('#chainbar'); cb.scrollLeft = 0; window.__chainbar.cueUpdate(); return { classes: cb.className }; })()`);
    ok(!m.classes.includes('moreleft') && m.classes.includes('canscroll'),
      `F150j: swiping back to the start darkens the left cue and relights the right fade (${JSON.stringify(m)})`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST FAIL', e); process.exit(1); });
