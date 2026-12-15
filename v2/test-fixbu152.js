'use strict';
/* test-fixbu152.js — fix-bu152-1216 (run45, 2026-12-16).
 *
 * BU-152: the chain dock's continuation cue (#dockmore) read the
 * generic 「▼ まだ下に続きがあります」 even when whole candidates
 * sat hidden below the fold. Run45 (620h, 2 candidates): only the
 * first candidate showed, the second was below the fold, the cue
 * did not say a candidate continued (unlike the grid's 「まだ下に
 * カードがあります」), and the big パス button was fully visible —
 * the question could be passed without knowing a second candidate
 * existed. パス commits to activating nothing, so a hidden
 * candidate's existence is itself decision material.
 *
 * Fix: dockCandsCueUpdate counts the candidates still hidden
 * below the fold (less than a 28px sliver showing, name row
 * unreadable) and, while any remain, the cue names them:
 * 「▼ まだ下に候補がN件あります（全M件）」. Once every
 * candidate's head is visible and only a tail continues — or a
 * single candidate's own body continues — the generic wording
 * stays; the effect text's own continuation remains the fxcue
 * pill's job (BU-142), so the two cues never read alike. The
 * initial rendered string is unchanged (F135ae/F136 source pins);
 * only the live textContent is rewritten, on draw and on scroll.
 * The grid cue and the fxcue wording are untouched.
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, geometry stubbed the F135 way — jsdom
 * reports 0 offsets); the live geometry proof is the Chromium
 * probe in hidden_files/fix-bu152-1216/probe/.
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

// ---------- BU-152 source pins ----------
{
  const fn = clientSrc.slice(clientSrc.indexOf('function dockCandsCueUpdate()'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  ok(body.includes("'▼ まだ下に候補が' + below + '件あります（全' + list.length + '件）'"),
    'F152a: the cue names hidden candidates with count and total');
  ok(body.includes("'▼ まだ下に続きがあります'"),
    'F152b: the generic wording remains the fallback (tail-only / single candidate)');
  ok(/cand\.offsetTop - cands\.offsetTop >= fold - 28/.test(body),
    'F152c: hidden = less than a 28px sliver below the fold (name row unreadable)');
  ok(clientSrc.includes("'<div id=\"dockmore\" style=\"display:none\">▼ まだ下に続きがあります</div>' +\n      '<div class=\"row\">'"),
    'F152d: the pill still renders as its own row before the パス row (BU-136 intact)');
  ok(clientSrc.includes('▼ まだ下にカードがあります'),
    'F152e: the grid cue wording is untouched');
  ok(clientSrc.includes('▼ 効果文の続きがあります'),
    'F152f: the fxcue wording is untouched (BU-142 intact, cues stay distinguishable)');
  ok(/candsEl\.addEventListener\('scroll', \(\) => dockCandsCueUpdate\(\)/.test(clientSrc),
    'F152g: scroll still drives the cue updater (count follows scrolling)');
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

function driveDock(window, chainFx, chainState) {
  window.__chain.open(chainFx, chainState);
  window.document.querySelector('#chaintray .ct-yes').click();
}
function stub(el, prop, value) {
  Object.defineProperty(el, prop, { value, configurable: true });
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
  ok(!!probe, 'F152h: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU152 CHECK(S) FAILED'); process.exit(1); }
  const entries3 = [
    { code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 },
    { code: 63542003, con: 0, loc: 2, seq: 0, desc: 63542003 * 1048576 + 1, mode: 0 },
    { code: 17484499, con: 1, loc: 16, seq: 0, desc: 17484499 * 1048576 + 2, mode: 0 },
  ];
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };
  const mkFx = (entries) => ({ name: 'SELECT_CHAIN', player: 0, forced: false,
    entries, context: null,
    trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 });

  // ---- 3 candidates: hidden count names them, scroll updates it ----
  driveDock(window, mkFx(entries3), chainState);
  const candsEl = doc.querySelector('#dock .cands');
  const pill = doc.querySelector('#dock #dockmore');
  const candEls = [...doc.querySelectorAll('#dock .cand')];
  ok(!!candsEl && !!pill && candEls.length === 3,
    'F152i: 3-candidate dock renders with list and cue pill (setup, got ' + candEls.length + ')');
  if (candsEl && pill && candEls.length === 3) {
    // Geometry of the run45 shape, scaled to 3: list top at 100
    // (offsetParent coords), clientHeight 261 (the run45 measure),
    // candidates 252 tall + 8 gap -> tops 0 / 260 / 520 in list
    // coords, content 800.
    stub(candsEl, 'offsetTop', 100);
    stub(candsEl, 'scrollHeight', 800);
    stub(candsEl, 'clientHeight', 261);
    [100, 360, 620].forEach((t, i) => stub(candEls[i], 'offsetTop', t));
    candsEl.scrollTop = 0;
    ev('dockCandsCueUpdate()');
    ok(pill.style.display !== 'none' && pill.textContent === '▼ まだ下に候補が2件あります（全3件）',
      'F152j: at rest 2 hidden candidates are named with the total (text: ' + pill.textContent + ')');
    candsEl.scrollTop = 260; // fold 521: 3rd head still under it
    candsEl.dispatchEvent(new window.Event('scroll'));
    ok(pill.textContent === '▼ まだ下に候補が1件あります（全3件）',
      'F152k: scrolling one candidate into view drops the count to 1 (text: ' + pill.textContent + ')');
    candsEl.scrollTop = 300; // fold 561: every head visible, tail remains
    candsEl.dispatchEvent(new window.Event('scroll'));
    ok(pill.style.display !== 'none' && pill.textContent === '▼ まだ下に続きがあります',
      'F152l: all heads visible but tail below -> generic wording, cue stays (text: ' + pill.textContent + ')');
    candsEl.scrollTop = 520; // remaining 19px <= 24 threshold
    candsEl.dispatchEvent(new window.Event('scroll'));
    ok(pill.style.display === 'none',
      'F152m: at the bottom the cue hides (BU-135 threshold intact)');
    ok(!!doc.getElementById('chain-pass'), 'F152n: パス stays rendered beside the cue');
  }
  const pass = doc.getElementById('chain-pass');
  if (pass) pass.click();
  await sleep(100);

  // ---- 1 candidate: only its own body continues -> generic ----
  driveDock(window, mkFx([entries3[0]]), chainState);
  const cands1 = doc.querySelector('#dock .cands');
  const pill1 = doc.querySelector('#dock #dockmore');
  const cand1 = [...doc.querySelectorAll('#dock .cand')];
  ok(!!cands1 && !!pill1 && cand1.length === 1,
    'F152o: 1-candidate dock renders (setup, got ' + cand1.length + ')');
  if (cands1 && pill1 && cand1.length === 1) {
    stub(cands1, 'offsetTop', 100);
    stub(cands1, 'scrollHeight', 500);
    stub(cands1, 'clientHeight', 261);
    stub(cand1[0], 'offsetTop', 100);
    cands1.scrollTop = 0;
    ev('dockCandsCueUpdate()');
    ok(pill1.style.display !== 'none' && pill1.textContent === '▼ まだ下に続きがあります',
      'F152p: single candidate overflowing keeps the generic wording (text: ' + pill1.textContent + ')');
    const fxcue = doc.querySelector('#dock .cand .fxcue');
    ok(!!fxcue && fxcue.textContent.includes('効果文の続きがあります'),
      'F152q: the effect-text cue remains its own pill (BU-142 intact)');
  }
  ok(!ev('__fx.error'), 'F152r: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU152 CHECKS PASSED' : failures + ' FIXBU152 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
