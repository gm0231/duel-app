'use strict';
/* test-fixbu134.js — fix-bu134-1129 (run 28, 2026-11-29).
 *
 * BU-134: in the chain-response dock (#dock) a candidate's effect
 * text is cut off with no sign that more follows. Filed case
 * (parent eyeballed the full screen): 700, chain dock for
 * 《真源の帝王》 effect ② ends at "このカードは通常モンスター
 * （天使族・光・星５・攻１０００／守２４００）となり、" — mid-sentence
 * at a comma, no fade, no "▼続き" cue. The region IS scrollable
 * (.cand .fxline{max-height:97px;overflow-y:auto}, layout-fix3 K4)
 * so the full body is reachable, but nothing says so.
 *
 * Requirement (R-SEL-1): while choosing, the candidate's detail
 * must be readable; if reading needs a scroll, the scroll's
 * existence must be visible.
 *
 * Adopted: a bottom fade on the fxline while it can scroll, lifted
 * once scrolled to the bottom — the hand/chainbar BU-78 pattern
 * (canscroll + mask-image, scrolled-end lifts it), vertical.
 * A fade is chosen over a "▼続き" text row because the fxline sits
 * between the name and the action buttons: a text row would push
 * the buttons down and change the candidate's height, while the
 * mask changes no layout at all. Short texts never overflow, so
 * the cue never shows for them. The 詳細 button (full text in
 * the modal) is untouched.
 * Rejected: clamping the text shorter / widening the region —
 * the 97px frame is the K4 user decision (comparable candidate
 * boxes); the defect is the missing cue, not the frame.
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method); the
 * live proof is the Chromium probe run (real play, RESP='every'):
 * a chain dock with a long effect must show the fade at first
 * paint, and the fade must lift at the bottom of the scroll.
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

// ---------- BU-134 source pins ----------
{
  ok(/\.cand \.fxline\.canscroll\{[^}]*mask-image:linear-gradient\(180deg,#000 calc\(100% - 22px\),transparent 100%\)/.test(html),
    'F134a: the fxline gets a vertical bottom fade while it can scroll (canscroll mask)');
  ok(/\.cand \.fxline\.canscroll\.scrolled-end\{[^}]*mask-image:none/.test(html),
    'F134b: the fade lifts once scrolled to the bottom (scrolled-end clears the mask)');
  const s = clientSrc.indexOf('function dockFxlineCueUpdate()');
  const e = clientSrc.indexOf('function chainbarScrollUpdate', s);
  ok(s > 0 && e > s, 'F134c: dockFxlineCueUpdate is defined (setup)');
  if (s > 0 && e > s) {
    const body = clientSrc.slice(s, e);
    ok(body.includes('fx.scrollHeight > fx.clientHeight + 1'), 'F134d: scrollability is measured the BU-78 way (scrollHeight > clientHeight + 1)');
    ok(body.includes("fx.classList.toggle('canscroll', can)"), 'F134e: canscroll rides on scrollability');
    ok(body.includes("fx.classList.toggle('scrolled-end', can && fx.scrollTop + fx.clientHeight >= fx.scrollHeight - 1)"),
      'F134f: scrolled-end rides on reaching the bottom');
    ok(clientSrc.slice(Math.max(0, s - 900), s).includes('BU-134'),
      'F134g: the cue is documented as BU-134 (comment block above the function)');
  }
  ok(clientSrc.includes("fx.addEventListener('scroll', () => dockFxlineCueUpdate(), { passive: true })"),
    'F134h: each fxline wires a scroll listener to the cue update');
  ok(clientSrc.includes('dockFxlineCueUpdate();\n    // fix-oldbu-1116'),
    'F134i: the dock draw() sets the cue state after wiring (first paint carries the cue)');
  ok(/\.cand \.fxline\{[^}]*max-height:60px[^}]*overflow-y:auto/.test(html),
    'F134j: the 60px scrolling frame (BU-139 lowered it from 97px so the action row fits; the scroll + fade contract holds)');
  ok(clientSrc.includes("'<button class=\"candinfo\" data-info=\"' + i + '\">詳細</button></div>'"),
    'F134k: the 詳細 button (full text in the modal) is untouched');
}

// ---------- live behaviour in jsdom ----------
async function boot() {
  const dom = new JSDOM(html, { url: 'http://localhost/v2/', runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  window.Audio = class { constructor(src) { this.src = src; this.volume = 1; } play() { return Promise.resolve(); } pause() {} };
  window.Image = class { constructor() { this._src = ''; } set src(v) { this._src = v; } get src() { return this._src; } };
  const wasmBuf = wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength);
  window.fetch = async (url) => {
    if (String(url).includes('ocgcore.wasm')) return { ok: true, status: 200, url: String(url), arrayBuffer: async () => wasmBuf };
    // fxmap.json must be the REAL map: the stub that answers every
    // fetch with data.json leaves FXMAP empty and entryEffect
    // cannot identify any effect (client.js says so in its boot).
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

// jsdom reports 0 heights — stub the scroll metrics on the live node.
function stubScrollMetrics(el, sh, ch, top) {
  Object.defineProperty(el, 'scrollHeight', { value: sh, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: ch, configurable: true });
  el.scrollTop = top;
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const ev = (src) => window.eval(src);

  // drive a REAL dock (test-layoutfix3 K4 method): a long-effect
  // candidate through window.__chain, tray second stage.
  const probe = window.eval(`(() => {
    const cands = [99937011, 63542003, 25926710];
    for (const code of cands) for (let idx = 0; idx < 3; idx++) {
      const e = { code, con: 0, loc: 16, seq: 0, desc: code * 1048576 + idx };
      const fx = entryEffect(e, 'chain');
      if (fx && fx.body && fx.body.length > 28) return { code, idx, body: fx.body };
    }
    return null;
  })()`);
  ok(!!probe, 'F134l: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU134 CHECK(S) FAILED'); process.exit(1); }
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false,
    entries: [{ code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 }],
    context: null, trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };
  window.__chain.open(chainFx, chainState);
  doc.querySelector('#chaintray .ct-yes').click(); // BU-74: the dock is the tray's second stage
  const fx = doc.querySelector('#dock .cand .fxline');
  ok(!!fx, 'F134m: the dock candidate renders its effect line');
  if (fx) {
    const cs = window.getComputedStyle(fx);
    ok(cs.maxHeight === '60px' && cs.overflowY === 'auto',
      'F134n: the effect region is fixed-height with its own scroll (max-height ' + cs.maxHeight + ', overflow-y ' + cs.overflowY + ')');
    ok(fx.textContent.replace(/\s+/g, ' ').includes(probe.body.replace(/\s+/g, ' ')),
      'F134o: the region carries the FULL body (' + fx.textContent.length + ' chars), not an excerpt');
    ok(!!doc.querySelector('#dock .cand .candinfo'), 'F134p: the 詳細 button is rendered beside the region');

    // long effect, at the top: the cue is ON, the end-lift is OFF.
    stubScrollMetrics(fx, 180, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F134q: long effect at top shows the cue (canscroll on, scrolled-end off)');
    // scrolled to the bottom: the cue lifts (via the scroll listener).
    fx.scrollTop = 83;
    fx.dispatchEvent(new window.Event('scroll'));
    ok(fx.classList.contains('canscroll') && fx.classList.contains('scrolled-end'),
      'F134r: at the bottom the fade lifts (scrolled-end on, canscroll stays)');
    // scrolled back to the top: the cue returns.
    fx.scrollTop = 0;
    fx.dispatchEvent(new window.Event('scroll'));
    ok(fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F134s: back at the top the cue returns (scrolled-end off)');
    // short effect, no overflow: no cue at all.
    stubScrollMetrics(fx, 40, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(!fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F134t: short effect shows no cue (neither class)');
    // exactly fitting: still no cue (the +1 tolerance).
    stubScrollMetrics(fx, 98, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(!fx.classList.contains('canscroll'),
      'F134u: a 1px overflow (98 vs 97) shows no cue (tolerance, no flicker)');
    // one more line over: the cue appears.
    stubScrollMetrics(fx, 117, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(fx.classList.contains('canscroll'),
      'F134v: a real overflow (117 vs 97) shows the cue');
  }
  ok(!!doc.getElementById('chain-pass'), 'F134w: パス stays rendered beside the region (buttons always visible)');
  ok(!ev('__fx.error'), 'F134x: no FX error across the cases (got ' + ev('__fx.error') + ')');

  // ---------- BU-134b: action-sheet scroll cue (#sheetmore) ----------
  // Triage (Chromium probe, real play at 620h): the 現世 action sheet
  // holds 641px of content in a 536px box, and the first paint shows
  // the effect text half-cut behind the sticky 選択に戻る row with no
  // cue that the sheet scrolls. The remedy reuses the grid sheet's
  // #gridmore shape (a pill floating just above the sticky button
  // while there is more below). Drive the REAL sheet: the same
  // fabrication the Chromium probe used (one actionMap entry for
  // 現世 in hand seq 0; the sheet itself is built by the real
  // openActionSheet from real card data).
  {
    ok(/#sheetmore\{[^}]*position:absolute[^}]*bottom:100%[^}]*pointer-events:none/.test(html),
      'F134y: #sheetmore shares the #gridmore cue rule (absolute, above the button, pointer-events none)');
    const s2 = clientSrc.indexOf('function sheetScrollCueUpdate()');
    ok(s2 > 0, 'F134z: sheetScrollCueUpdate is defined (setup)');
    if (s2 > 0) {
      const body2 = clientSrc.slice(s2, s2 + 600);
      ok(body2.includes("document.querySelector('#sheet #sheetmore')"), 'F134aa: the cue is looked up inside #sheet');
      ok(body2.includes('sh.scrollHeight - sh.scrollTop - sh.clientHeight > 24'), 'F134ab: more-below is measured the grid-cue way (> 24px remaining)');
      ok(body2.includes("cue.style.display = more ? '' : 'none'"), 'F134ac: the cue shows only while there is more below');
      ok(clientSrc.slice(Math.max(0, s2 - 1400), s2).includes('BU-134b'), 'F134ad: the cue is documented as BU-134b (comment block above the function)');
    }
    ok(clientSrc.includes("'<div class=\"btnrow\"><div id=\"sheetmore\" style=\"display:none\">▼ まだ下に続きがあります</div><button class=\"bigbtn sub\" id=\"sheet-cancel\">選択に戻る</button></div>'"),
      'F134ae: the action sheet builds the cue pill inside its btnrow (hidden by default)');
    ok(clientSrc.includes("sh0.addEventListener('scroll', sheetScrollCueUpdate, { passive: true })"),
      'F134af: the sheet wires a scroll listener to the cue update (bound once)');
    ok(clientSrc.includes('requestAnimationFrame(() => sheetScrollCueUpdate());'),
      'F134ag: the cue is sized to the draw on open (first paint carries it)');
    let sheetOpened = 'not-run';
    try {
      sheetOpened = window.eval(`(() => {
        actionMap.set('0:2:0', [{ code: 17484499, label: '魔法・罠をセット' }]);
        openActionSheet('0:2:0');
        return 'opened';
      })()`);
    } catch (e) { sheetOpened = 'throw:' + e.message; }
    ok(sheetOpened === 'opened', 'F134ah: the real action sheet opens for 現世 in hand (got ' + sheetOpened + ')');
    if (sheetOpened === 'opened') {
      const cue = doc.querySelector('#sheet #sheetmore');
      const sheetEl = doc.querySelector('#sheet');
      const ct = doc.querySelector('#sheet .cardtext');
      ok(!!cue, 'F134ai: the cue pill is rendered in the sheet');
      if (cue) {
        ok(cue.parentElement && cue.parentElement.classList.contains('btnrow'), 'F134aj: the cue sits inside the sticky btnrow (floats above the button)');
        ok((cue.textContent || '').includes('まだ下に続きがあります'), 'F134ak: the cue names the scroll (text: ' + (cue.textContent || '').trim() + ')');
        ok(cue.style.display === 'none', 'F134al: the cue starts hidden until sized (no flash on a fitting sheet)');
      }
      ok(!!ct && (ct.textContent || '').includes('シャッフルする'), 'F134am: the sheet carries the full 現世 effect text');
      ok(!!doc.querySelector('#sheet #sheet-cancel'), 'F134an: 選択に戻る stays rendered (buttons always visible)');
      if (cue && sheetEl) {
        // overflow (the filed 620h geometry: 641 in a 534 box), at top.
        stubScrollMetrics(sheetEl, 641, 534, 0);
        ev('sheetScrollCueUpdate()');
        ok(cue.style.display === '', 'F134ao: overflowing sheet at top shows the cue');
        // scrolled to the bottom: the cue hides (via the scroll listener).
        sheetEl.scrollTop = 107;
        sheetEl.dispatchEvent(new window.Event('scroll'));
        ok(cue.style.display === 'none', 'F134ap: at the bottom the cue hides');
        // scrolled back to the top: the cue returns.
        sheetEl.scrollTop = 0;
        sheetEl.dispatchEvent(new window.Event('scroll'));
        ok(cue.style.display === '', 'F134aq: back at the top the cue returns');
        // fitting content: no cue at all.
        stubScrollMetrics(sheetEl, 500, 534, 0);
        ev('sheetScrollCueUpdate()');
        ok(cue.style.display === 'none', 'F134ar: a fitting sheet shows no cue');
        // exactly at the 24px threshold: still no cue (no flicker).
        stubScrollMetrics(sheetEl, 558, 534, 0);
        ev('sheetScrollCueUpdate()');
        ok(cue.style.display === 'none', 'F134as: 24px remaining shows no cue (threshold, no flicker)');
        // one px more: the cue appears.
        stubScrollMetrics(sheetEl, 559, 534, 0);
        ev('sheetScrollCueUpdate()');
        ok(cue.style.display === '', 'F134at: 25px remaining shows the cue');
      }
    }
    ok(!ev('__fx.error'), 'F134au: no FX error across the sheet cases (got ' + ev('__fx.error') + ')');
  }
  console.log(failures === 0 ? 'ALL FIXBU134 CHECKS PASSED' : failures + ' FIXBU134 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
