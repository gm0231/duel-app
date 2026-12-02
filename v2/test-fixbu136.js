'use strict';
/* test-fixbu136.js — fix-bu136-137-1201 (run 30, 2026-12-01).
 *
 * BU-136: the chain dock's scroll-cue pill #dockmore (BU-135
 * follow-up) floated just above the パス row (absolute, bottom:100%
 * against the relative .row) — and at 700h with 3 candidates it
 * covered the bottom half of the first candidate's 聞かない buttons
 * (run 30: pill rect y550-576 over the disrow; the left button's
 * text was half hidden, the right one fully visible). The pill is
 * pointer-events:none so taps still landed, and scrolling to the
 * bottom hid it — but a near-irreversible choice ("don't ask")
 * must never be offered with its wording half covered (same family
 * as BU-15). At 620h in 毎回 mode the same float clipped the top
 * of the respnote's first line.
 *
 * Requirement: the cue pill must never cover operation wording
 * (the 聞かない buttons, the respnote — BU-139, 2026-12-02, merged
 * the respnote row into the .sub, so the wording it must not cover
 * is now the .sub's merged note) at any scroll position.
 *
 * Adopted: the pill becomes an in-flow row of its own, between the
 * candidate list (or the dismissal note) and the パス row. It can
 * cover nothing by construction; the list absorbs the ~26px by
 * shrinking (it is the dock's only flexible child), and display:none
 * at the bottom gives the space back. The gold pill look, the
 * >24px threshold and the updater are unchanged.
 * Rejected: moving the float to the .cands bottom edge — it would
 * still overlay whatever text sits at the viewport bottom. Keeping
 * the float but shrinking the list — the pill would still cover the
 * candbtns row instead of the disrow (one covered action for
 * another).
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method, in both
 * おまかせ and 毎回 modes); the live proof is the Chromium probe,
 * which measures the pill against every button rect at real layout
 * (jsdom reports 0 sizes, so overlap can only be measured there).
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

// ---------- BU-136 source pins ----------
{
  ok(/#dockmore\{[^}]*flex:0 0 auto[^}]*margin:2px 0 0[^}]*text-align:center/.test(html) &&
    !/#dockmore\{[^}]*position:absolute/.test(html),
    'F136a: the #dockmore cue rule is an in-flow row (flex, no absolute positioning)');
  ok(!clientSrc.includes("'<div class=\"row\"><div id=\"dockmore\""),
    'F136b: the pill is no longer rendered inside the パス row');
  ok(clientSrc.includes("'<div id=\"dockmore\" style=\"display:none\">▼ まだ下に続きがあります</div>' +\n      '<div class=\"row\">'"),
    'F136c: the pill is rendered as its own row before the パス row');
  ok(!/#dock \.row\{[^}]*position:relative/.test(html),
    'F136d: the パス row no longer carries the float anchor');
  ok(clientSrc.includes('function dockCandsCueUpdate()') &&
    /dockCandsCueUpdate\(\) \{[\s\S]*?scrollHeight - cands\.scrollTop - cands\.clientHeight > 24/.test(clientSrc),
    'F136e: the cue updater and its >24px threshold are unchanged');
  ok(/#dockmore\{[^}]*font-size:11px[^}]*color:var\(--gold\)[^}]*background:#1d1811[^}]*border:1px solid var\(--gold-dim\)/.test(html),
    'F136f: the gold pill look is unchanged (same text, colours, border)');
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

function driveDock(window, chainFx, chainState) {
  window.__chain.open(chainFx, chainState);
  window.document.querySelector('#chaintray .ct-yes').click();
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const ev = (src) => window.eval(src);

  const probe = window.eval(`(() => {
    const cands = [99937011, 63542003, 25926710];
    for (const code of cands) for (let idx = 0; idx < 3; idx++) {
      const e = { code, con: 0, loc: 16, seq: 0, desc: code * 1048576 + idx };
      const fx = entryEffect(e, 'chain');
      if (fx && fx.body && fx.body.length > 28) return { code, idx, body: fx.body };
    }
    return null;
  })()`);
  ok(!!probe, 'F136g: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU136 CHECK(S) FAILED'); process.exit(1); }
  const entries = [
    { code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 },
    { code: 63542003, con: 0, loc: 2, seq: 0, desc: 63542003 * 1048576 + 1, mode: 0 },
    { code: 17484499, con: 1, loc: 16, seq: 0, desc: 17484499 * 1048576 + 2, mode: 0 },
  ];
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false,
    entries, context: null,
    trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };

  // ---- おまかせ mode (default resp 'auto'): disbtns render ----
  driveDock(window, chainFx, chainState);
  const dock = doc.querySelector('#dock');
  const pill = doc.querySelector('#dock #dockmore');
  const row = doc.querySelector('#dock .row');
  ok(!!dock && !!pill && !!row, 'F136h: the dock, cue pill and パス row render (setup)');
  if (dock && pill && row) {
    ok(pill.parentElement === dock,
      'F136i: the pill is a direct child of #dock (in-flow, not inside .cands or .row)');
    ok(pill.nextElementSibling === row,
      'F136j: the pill sits immediately before the パス row');
    ok(window.getComputedStyle(pill).position !== 'absolute',
      'F136k: the pill is not absolutely positioned (computed position ' + window.getComputedStyle(pill).position + ')');
    const disbtns = [...doc.querySelectorAll('#dock .disbtn')];
    ok(disbtns.length > 0, 'F136l: the 聞かない buttons render in おまかせ mode (' + disbtns.length + ')');
    // Structural guarantee: the pill and the buttons live in disjoint
    // subtrees (pill under #dock, buttons under .cands), so no
    // positioning of the pill can ever cover a button's wording.
    ok(disbtns.every(b => !pill.contains(b) && !b.contains(pill)) &&
      disbtns.every(b => b.closest('.cands') && pill.closest('.cands') == null),
      'F136m: pill and 聞かない buttons are in disjoint subtrees (no overlap by construction)');
    // The cue behaviour is unchanged: show while more below, hide
    // at the bottom, never show when the list fits.
    const candsEl = doc.querySelector('#dock .cands');
    if (candsEl) {
      stubScrollMetrics(candsEl, 900, 400, 0);
      ev('dockCandsCueUpdate()');
      ok(pill.style.display !== 'none',
        'F136n: with more below the fold the cue pill shows (display ' + pill.style.display + ')');
      candsEl.scrollTop = 476;
      candsEl.dispatchEvent(new window.Event('scroll'));
      ok(pill.style.display === 'none',
        'F136o: scrolled to the bottom the cue pill hides (display ' + pill.style.display + ')');
      stubScrollMetrics(candsEl, 400, 400, 0);
      ev('dockCandsCueUpdate()');
      ok(pill.style.display === 'none',
        'F136p: a fitting list never shows the cue (display ' + pill.style.display + ')');
    } else ok(false, 'F136n-p: the candidate list renders (setup)');
    ok(!!doc.getElementById('chain-pass'), 'F136q: パス stays rendered');
  }
  // Close the dock (pass) before the second drive.
  const pass = doc.getElementById('chain-pass');
  if (pass) pass.click();
  await sleep(100);

  // ---- 毎回 mode (resp 'on'): no disbtns; the respnote row is gone
  // (BU-139 merged it into .sub), so the pill follows .cands ----
  ev('fxSettings.resp = "on"');
  driveDock(window, chainFx, chainState);
  const pill2 = doc.querySelector('#dock #dockmore');
  const respnote = doc.querySelector('#dock .duelsection.respnote');
  const cands2 = doc.querySelector('#dock .cands');
  const disbtns2 = [...doc.querySelectorAll('#dock .disbtn')];
  ok(!!pill2, 'F136r: the cue pill renders in 毎回 mode (setup)');
  ok(disbtns2.length === 0, 'F136s: no 聞かない buttons render in 毎回 mode (got ' + disbtns2.length + ')');
  ok(!respnote, 'F136t: no respnote row in 毎回 mode (BU-139 merged it into .sub)');
  if (pill2 && cands2) {
    ok(pill2.previousElementSibling === cands2,
      'F136u: the pill sits after the candidate list (it cannot cover its first line)');
    ok(pill2.parentElement === doc.querySelector('#dock'),
      'F136v: the pill is still a direct child of #dock in 毎回 mode');
  }
  // BU-134 / BU-135 non-regression (spot checks; full behaviour is
  // pinned by test-fixbu134 / test-fixbu135).
  const arts = [...doc.querySelectorAll('#dock .cand .causeart')];
  ok(arts.length === 3 && arts.every(a => { const cs = window.getComputedStyle(a); return cs.width === '38px' && cs.height === '52px'; }),
    'F136w: candidate thumbnails are still 38x52 (BU-135 intact, ' + arts.length + '/3)');
  ok(!ev('__fx.error'), 'F136x: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU136 CHECKS PASSED' : failures + ' FIXBU136 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
