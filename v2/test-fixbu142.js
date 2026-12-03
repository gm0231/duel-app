'use strict';
/* test-fixbu142.js — fix-bu142-1204 (run 33, 2026-12-04).
 *
 * BU-142: in the chain-response dock (#dock) a candidate's effect
 * text (.cand .fxline, 60px scrolling frame) can be cut exactly
 * at a sentence end. Filed cases (parent eyeballed the full
 * screen): 620, 《死者蘇生》① ends "…特殊召喚する。" with the
 * restriction sentence ("このターン、この効果で特殊召喚したモン
 * スターは攻撃できず、その効果は発動できない。") below the fold;
 * 700, 《真源の帝王》② ends "…除外して発動できる。" with the
 * normal-monster sentence hidden. The BU-134 fade is the only cue
 * and it sits on top of a complete-looking sentence (run 33 pixel
 * check: the last line dims 145→102 — present, but too weak to
 * say "there is more"). The requirement (R-SEL-1): while choosing,
 * the restriction text that decides 発動する／パス must be readable
 * — or its existence must be readable at first paint.
 *
 * Adopted: an explicit gold pill over each fxline's faded tail —
 * "▼ 効果文の続きがあります" — the same cue language as
 * #dockmore/#sheetmore/#gridmore, shown only while that fxline
 * can scroll and is not at its bottom (driven by the existing
 * dockFxlineCueUpdate, same scroll listener). REDESIGN: the first
 * version was an in-flow row under the fxline, and the Chromium
 * probe caught it pushing the first candidate's 発動する 28px down
 * at 620h with 3 long candidates (buttons y460-508, bottom 16px
 * cut by the list edge; baseline probe on 12505e9: y432-480 fully
 * visible). So the pill instead OVERLAYS the fxline's bottom 24px
 * (margin-top:-24px): zero layout growth, the action row stays
 * exactly where it was. What it covers is only the faded tail —
 * the sentence end it announces — never an operation button
 * (BU-136's rule is about covering buttons, not text). Tapping
 * the pill scrolls its fxline one page down (it must not fall
 * through to the candidate box, which would answer the prompt).
 * Short effects never overflow, so the pill never shows for them.
 * The BU-134 fade stays as the in-text cue under the pill.
 * Rejected: cutting mid-sentence — the cut point is a product of
 * layout (60px frame x line-height), not controllable per text.
 * Appending "…（続きがあります）" inside the fxline — it would
 * sit at the end of the scrollable text, below the fold, invisible
 * at first paint, i.e. it only helps after the user already knows.
 * A floating overlay chip — BU-136's lesson: overlays cover
 * wording; in flow covers nothing.
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method); the
 * live proof is the Chromium probe (real play layout at 620h/700h):
 * the pill must be fully legible at first paint, the first
 * candidate's 発動する must stay fully visible (no BU-139
 * regression), and the pill must hide at the bottom of the scroll.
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

// ---------- BU-142 source pins ----------
{
  ok(/\.cand \.fxcue\{[^}]*display:none[^}]*margin:-24px 0 0[^}]*background:#1d1811[^}]*border:1px solid var\(--gold-dim\)[^}]*cursor:pointer[^}]*position:relative[^}]*z-index:1/.test(html),
    'F142a: the cue pill shares the gold-pill cue language, overlaid with a -24px top margin (zero layout growth, tappable, above the fxline)');
  ok(/\.cand \.fxcue\.on\{display:block;\}/.test(html),
    'F142b: the pill shows via .on (display:block)');
  ok(clientSrc.includes("<div class=\"fxcue\">▼ 効果文の続きがあります</div>"),
    'F142c: the pill is rendered under the fxline with the wording naming what continues');
  ok(clientSrc.includes("fx.parentElement.querySelector('.fxcue')"),
    'F142d: the pill is looked up per candidate (the fxline\'s own sibling)');
  ok(clientSrc.includes("cue.classList.toggle('on', can && !(fx.scrollTop + fx.clientHeight >= fx.scrollHeight - 1))"),
    'F142e: the pill is on while scrollable and not at the bottom');
  ok(clientSrc.includes("cue.addEventListener('click'") &&
    clientSrc.includes('fx.scrollTop = Math.min(fx.scrollTop + fx.clientHeight, fx.scrollHeight)'),
    'F142e2: tapping the pill scrolls its own fxline one page down');
  ok(clientSrc.includes("fx.classList.toggle('canscroll', can)") &&
    clientSrc.includes("fx.classList.toggle('scrolled-end', can && fx.scrollTop + fx.clientHeight >= fx.scrollHeight - 1)"),
    'F142f: the BU-134 fade contract is unchanged (canscroll / scrolled-end toggles intact)');
  ok(/\(cfx && cfx\.n \? '<div class="fxline">'[^;]*\(cfx\.body \|\| ''\)/.test(clientSrc),
    'F142g: the fxline still carries the FULL body (no excerpt reintroduced)');
  const s = clientSrc.indexOf('function dockFxlineCueUpdate()');
  ok(s > 0 && clientSrc.slice(Math.max(0, s - 1200), s).includes('BU-142'),
    'F142h: the cue updater documents BU-142 (comment block above the function)');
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

  // Find a long-effect candidate (the filed case first: 死者蘇生
  // 28958464) and a short-effect candidate for the same dock.
  const probe = window.eval(`(() => {
    const find = (codes, pred) => {
      for (const code of codes) for (let idx = 0; idx < 3; idx++) {
        const e = { code, con: 0, loc: 16, seq: 0, desc: code * 1048576 + idx };
        const fx = entryEffect(e, 'chain');
        if (fx && fx.body && pred(fx.body)) return { code, idx, body: fx.body };
      }
      return null;
    };
    const seed = [28958464, 99937011, 63542003, 25926710];
    const long1 = find(seed, (b) => b.length > 100);
    let short1 = find(seed, (b) => b.length > 0 && b.length <= 30);
    if (!short1) {
      const all = Object.keys(DATA.cards || {}).slice(0, 400).map(Number);
      short1 = find(all, (b) => b.length > 0 && b.length <= 30);
    }
    return { long1, short1 };
  })()`);
  ok(!!probe.long1, 'F142i: probe found a long-effect candidate for the dock (setup' +
    (probe.long1 ? ': ' + probe.long1.code + ' ' + probe.long1.body.length + ' chars)' : ')'));
  if (!probe.long1) { console.log(failures + ' FIXBU142 CHECK(S) FAILED'); process.exit(1); }
  const entries = [{ code: probe.long1.code, con: 0, loc: 16, seq: 0, desc: probe.long1.code * 1048576 + probe.long1.idx, mode: 0 }];
  if (probe.short1) entries.push({ code: probe.short1.code, con: 0, loc: 16, seq: 0, desc: probe.short1.code * 1048576 + probe.short1.idx, mode: 0 });
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false, entries,
    context: null, trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };
  window.__chain.open(chainFx, chainState);
  doc.querySelector('#chaintray .ct-yes').click(); // BU-74: the dock is the tray's second stage
  const cands = [...doc.querySelectorAll('#dock .cand')];
  ok(cands.length === entries.length, 'F142j: the dock renders one candidate per entry (' + cands.length + ')');
  const fx = doc.querySelector('#dock .cand .fxline');
  ok(!!fx, 'F142k: the dock candidate renders its effect line');
  const pill = fx && fx.nextElementSibling;
  ok(!!pill && pill.classList.contains('fxcue'), 'F142l: the cue pill is the fxline\'s next sibling');
  if (pill) {
    ok(pill.textContent === '▼ 効果文の続きがあります',
      'F142m: the pill names what continues (text: ' + JSON.stringify(pill.textContent) + ')');
    ok(window.getComputedStyle(pill).display === 'none',
      'F142n: the pill is hidden before the cue update (jsdom reports 0 heights)');
  }
  if (fx) {
    const cs = window.getComputedStyle(fx);
    ok(cs.maxHeight === '60px' && cs.overflowY === 'auto',
      'F142o: the effect region is fixed-height with its own scroll (max-height ' + cs.maxHeight + ')');
    ok(fx.textContent.replace(/\s+/g, ' ').includes(probe.long1.body.replace(/\s+/g, ' ')),
      'F142p: the region carries the FULL body (' + fx.textContent.length + ' chars), not an excerpt');

    // Long effect, at the top: pill ON, fade ON, end-lift OFF.
    stubScrollMetrics(fx, 180, 60, 0);
    ev('dockFxlineCueUpdate()');
    ok(fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F142q: long effect at top keeps the fade cue (canscroll on, scrolled-end off)');
    ok(pill && pill.classList.contains('on'),
      'F142r: long effect at top shows the pill (the explicit "there is more")');
    // Scrolled to the bottom: pill OFF, fade lifts (via the scroll listener).
    fx.scrollTop = 120;
    fx.dispatchEvent(new window.Event('scroll'));
    ok(fx.classList.contains('canscroll') && fx.classList.contains('scrolled-end'),
      'F142s: at the bottom the fade lifts (scrolled-end on, canscroll stays)');
    ok(pill && !pill.classList.contains('on'),
      'F142t: at the bottom the pill hides (nothing more below)');
    // Scrolled back to the top: the pill returns.
    fx.scrollTop = 0;
    fx.dispatchEvent(new window.Event('scroll'));
    ok(pill && pill.classList.contains('on') && !fx.classList.contains('scrolled-end'),
      'F142u: back at the top the pill returns (scrolled-end off)');
    // Short effect, no overflow: no pill, no fade.
    stubScrollMetrics(fx, 40, 60, 0);
    ev('dockFxlineCueUpdate()');
    ok(!fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F142v: short effect shows no fade (neither class)');
    ok(pill && !pill.classList.contains('on'),
      'F142w: short effect shows no pill');
    // Exactly fitting: still no pill (the +1 tolerance).
    stubScrollMetrics(fx, 61, 60, 0);
    ev('dockFxlineCueUpdate()');
    ok(!fx.classList.contains('canscroll') && pill && !pill.classList.contains('on'),
      'F142x: a 1px overflow (61 vs 60) shows neither cue (tolerance, no flicker)');
    // One more line over: both cues appear.
    stubScrollMetrics(fx, 80, 60, 0);
    ev('dockFxlineCueUpdate()');
    ok(fx.classList.contains('canscroll') && pill && pill.classList.contains('on'),
      'F142y: a real overflow (80 vs 60) shows both cues');
    // Tapping the pill scrolls its own fxline one page down and
    // must NOT answer the prompt (the candidate box tap would).
    stubScrollMetrics(fx, 180, 60, 0);
    ev('dockFxlineCueUpdate()');
    ok(pill && pill.classList.contains('on'), 'F142y2: pill on again before the tap test');
    pill.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ok(fx.scrollTop === 60, 'F142y3: one pill tap scrolls the fxline one page (scrollTop 0 -> 60)');
    fx.dispatchEvent(new window.Event('scroll'));
    ok(pill && pill.classList.contains('on'), 'F142y4: mid-scroll the pill stays on');
    pill.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ok(fx.scrollTop === 120, 'F142y5: second tap reaches the bottom (scrollTop 60 -> 120)');
    fx.dispatchEvent(new window.Event('scroll'));
    ok(pill && !pill.classList.contains('on') && fx.classList.contains('scrolled-end'),
      'F142y6: at the bottom the pill hides after the taps');
    ok(doc.querySelector('#dock').className.includes('on'),
      'F142y7: the dock is still open after the pill taps (no accidental answer)');
  }
  // The short candidate, if one was found, never gets a pill.
  if (probe.short1 && cands.length > 1) {
    const fx2 = cands[1].querySelector('.fxline');
    const pill2 = cands[1].querySelector('.fxcue');
    ok(!!fx2 && !!pill2, 'F142z: the short candidate renders its own fxline + pill');
    if (fx2) {
      stubScrollMetrics(fx2, 30, 60, 0);
      ev('dockFxlineCueUpdate()');
      ok(!pill2.classList.contains('on') && !fx2.classList.contains('canscroll'),
        'F142aa: the short candidate\'s pill stays off (per-candidate, not dock-wide)');
    }
  } else {
    console.log('NOTE F142z/aa skipped: no short-effect candidate found in the scan');
  }
  ok(!!doc.getElementById('chain-pass'), 'F142ab: パス stays rendered beside the region (buttons always visible)');
  ok(!ev('__fx.error'), 'F142ac: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU142 CHECKS PASSED' : failures + ' FIXBU142 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
