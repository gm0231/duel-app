'use strict';
/* test-fixbu139.js — fix-bu139-140-1202 (run 31, 2026-12-02).
 *
 * BU-139: in a 3-candidate chain-response dock, the first candidate's
 * action row did not fit the list's visible height at first paint.
 * 620h: .cands clientHeight 163px vs a ~293px first candidate row, so
 * the 発動する/詳細 buttons (rect y469-517) were entirely below the
 * fold (gold scan: 0 rows of the button's gold) — the first thing the
 * user must choose was invisible. 700h: 発動する/詳細 showed, but the
 * suppress row below them (rect y523-574) was cut at the list edge
 * (542), its top 19px only, its label half-cut.
 *
 * Adopted (measured, not assumed) — four moves, all of them small:
 * 1. 毎回 mode: the respnote row is GONE (its text merged into the
 *    .sub, pinned by test-fixbu138.js). The row cost 31px + 8px
 *    margin; in 毎回 mode the sub is the merged 2-line wording.
 * 2. おまかせ mode: the .sub is shortened to 2 lines (47 chars,
 *    both BU-81 triggers kept, compressed, and the hedge "来ることが
 *    あります" kept — a new confirmation MAY come; CB10b pins the
 *    hedged form). Saves 19px.
 * 3. .cand .fxline max-height 97px -> 60px (~3.1 lines; the text
 *    still scrolls, the BU-134 fade still names the continuation,
 *    詳細 still opens the whole card). Saves 33px of row height.
 * 4. #dockmore margin-top 6px -> 2px. Saves 4px.
 *    (The dockpeekbtn was first lowered 52px -> 44px, then REVERTED:
 *    CB8b pins the peek toggle at >= 52px, and the 5px margin at
 *    620h holds without the trim — so the button stays 52px and
 *    contributes nothing to the fix.)
 * Measured (Chromium probe verify-bu139-140.js, real layout):
 *   620h おまかせ: .cands 186 (bottom 485), btns y432-480 visH 48/48
 *   620h 毎回:     .cands 186 (bottom 485), btns y432-480 visH 48/48
 *   700h おまかせ: .cands 266 (bottom 565), btns visH 48/48,
 *                    suppress row visH 51/51 (fully readable)
 *   700h 毎回:     .cands 266 (bottom 565), btns visH 48/48
 *   fxline still scrolls in all four (scrollH 252 > clientH 60);
 *   the cue pill shows at first paint and hides at the bottom.
 *
 * RESIDUAL (measured, reported, not hidden): at 620h おまかせ the
 * suppress row sits 52px below the fold (visH 0px).
 * Getting it into first paint would need a further ~48px that does
 * not exist: the fixed chrome is ~330px and one candidate row is
 * ~252px against a 512px dock, and the remaining levers (shaving
 * every margin to near-zero, covering the 108px header reserve) were
 * measured and rejected — even all margins shaved together still
 * leaves it ~24px short. The primary action (発動する/詳細) is
 * visible in all four cases, and the #dockmore cue names the
 * continuation (the BU-135 follow-up pattern). The suppress row is
 * one small scroll away.
 *
 * Rejected: (a) fxline alone (needs ~2 lines, leaves 0-1px margins
 * and breaks the read-then-decide flow); (b) eating into the 108px
 * header reserve (covers the pile rows); (c) moving only the first
 * candidate's action row out of the list (state-sync risk); (d)
 * reversing the order (effect text after the buttons).
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method, in both
 * modes); the live geometry proof is the Chromium probe
 * verify-bu139-140.js (jsdom reports 0 sizes, so geometry can only
 * be measured there).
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

const SUB_EVERY = 'パス＝この確認では発動しません。『聞かない』設定は毎回では効きません。新しい確認が来ることがあります。';
const SUB_AUTO = 'パス＝この確認では発動しません。チェーンが重なる・場面が変わると新しい確認が来ることがあります。';

// ---------- BU-139 source pins ----------
{
  ok(/\.cand \.fxline\{[^}]*max-height:60px;/.test(html),
    'F139a: the fxline caps at 60px (was 97px) so the action row rises above the fold');
  ok(/#dock \.dockpeekbtn\{[^}]*min-height:52px;/.test(html),
    'F139b: the 盤面を見る button stays 52px (CB8b floor: BU-139 first tried 44px, then reverted — the margin holds without it)');
  ok(/#dockmore\{[^}]*margin:2px 0 0;/.test(html),
    'F139c: the cue pill sits 2px below the list (was 6px)');
  ok(!/#dock>\.duelsection\.respnote\{/.test(html) && !/duelsection respnote/.test(clientSrc),
    'F139d: the respnote row is gone (its 31px + 8px margin go back to the list)');
  ok(clientSrc.includes(SUB_EVERY) && clientSrc.includes(SUB_AUTO),
    'F139e: both merged/shortened .sub wordings render (2 lines each)');
  ok(/\.cand \.fxline\.canscroll\{-webkit-mask-image:linear-gradient\(180deg,#000 calc\(100% - 22px\),transparent 100%\);/.test(html),
    'F139f: the BU-134 fade on a scrolling fxline is intact (the shortened text still names its continuation)');
  ok(/#dockmore\{[^}]*\}/.test(html) && /id="dockmore"/.test(clientSrc),
    'F139g: the cue pill row still exists (BU-136 intact)');
  ok(/#dock>\.ttl,#dock>\.ctx,#dock>\.cause,#dock>\.row,#dock>\.sub\{flex:0 0 auto;\}/.test(html),
    'F139h: the dock rows stay fixed (BU-138 intact: .sub never shrinks)');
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
  ok(!!probe, 'F139i: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU139 CHECK(S) FAILED'); process.exit(1); }
  const entries = [
    { code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 },
    { code: 63542003, con: 0, loc: 2, seq: 0, desc: 63542003 * 1048576 + 1, mode: 0 },
    { code: 17484499, con: 1, loc: 16, seq: 0, desc: 17484499 * 1048576 + 2, mode: 0 },
  ];
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false,
    entries, context: null,
    trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };

  // ---- 毎回 mode: merged sub, no respnote, action row renders ----
  ev('fxSettings.resp = "on"');
  driveDock(window, chainFx, chainState);
  const dock = doc.querySelector('#dock');
  const sub = doc.querySelector('#dock .sub');
  const fx = doc.querySelector('#dock .cand .fxline');
  const peek = doc.querySelector('#dock .dockpeekbtn');
  const pill = doc.querySelector('#dock #dockmore');
  ok(!!dock && !!sub && !!fx && !!peek && !!pill, 'F139j: dock, .sub, fxline, 盤面を見る and cue pill render in 毎回 mode (setup)');
  ok(!doc.querySelector('#dock .duelsection.respnote'),
    'F139k: no respnote row in 毎回 mode (the 39px goes to the list)');
  if (sub) ok(sub.textContent.trim() === SUB_EVERY,
    'F139l: 毎回 .sub is the merged wording (' + sub.textContent.trim().length + ' chars, 2 lines)');
  if (fx) {
    const cs = window.getComputedStyle(fx);
    ok(cs.maxHeight === '60px', 'F139m: fxline max-height computes to 60px (got ' + cs.maxHeight + ')');
    ok(fx.scrollHeight >= 0 && fx.textContent.length > 50 && fx.textContent.startsWith('効果'),
      'F139n: the fxline still carries the effect text (' + fx.textContent.length + ' chars; the cap is visual max-height, scroll + 詳細 reach the rest — scrollH 252 measured in the Chromium probe)');
  }
  if (peek) {
    const cs = window.getComputedStyle(peek);
    ok(cs.minHeight === '52px', 'F139o: 盤面を見る min-height computes to 52px (got ' + cs.minHeight + ')');
  }
  if (pill) {
    const cs = window.getComputedStyle(pill);
    ok(cs.marginTop === '2px', 'F139p: cue pill margin-top computes to 2px (got ' + cs.marginTop + ')');
  }
  const actBtn = doc.querySelector('#dock .cand .candbtns .candact');
  const infoBtn = doc.querySelector('#dock .cand .candbtns .candinfo');
  ok(!!actBtn && actBtn.textContent.trim() === '発動する',
    'F139q: the first candidate renders 発動する (the button BU-139 was about)');
  ok(!!infoBtn && infoBtn.textContent.trim() === '詳細',
    'F139r: the first candidate renders 詳細');
  const arts = [...doc.querySelectorAll('#dock .cand .causeart')];
  ok(arts.length === 3 && arts.every(a => { const cs = window.getComputedStyle(a); return cs.width === '38px' && cs.height === '52px'; }),
    'F139s: candidate thumbnails are still 38x52 (BU-135 intact, ' + arts.length + '/3)');
  ok([...doc.querySelectorAll('#dock .disbtn')].length === 0,
    'F139t: no 聞かない buttons in 毎回 mode (BU-32 by design)');
  ok(!!doc.getElementById('chain-pass'), 'F139u: パス stays rendered');
  const pass = doc.getElementById('chain-pass');
  if (pass) pass.click();
  await sleep(100);

  // ---- おまかせ mode: shortened sub, suppress row renders ----
  ev('fxSettings.resp = "auto"');
  driveDock(window, chainFx, chainState);
  const sub2 = doc.querySelector('#dock .sub');
  ok(!!sub2 && sub2.textContent.trim() === SUB_AUTO,
    'F139v: おまかせ .sub is the shortened wording (' + (sub2 ? sub2.textContent.trim().length : -1) + ' chars, 2 lines)');
  const disbtns = [...doc.querySelectorAll('#dock .disbtn')];
  ok(disbtns.length === 6, 'F139w: the suppress rows render in おまかせ mode (3 candidates x 2 = ' + disbtns.length + ' buttons)');
  const pill2 = doc.querySelector('#dock #dockmore');
  const cands = doc.querySelector('#dock .cands');
  ok(!!pill2 && !!cands && (pill2.compareDocumentPosition(cands) & window.Node.DOCUMENT_POSITION_PRECEDING) !== 0,
    'F139x: the cue pill sits after the candidate list (BU-136 intact)');
  const fx2 = doc.querySelector('#dock .cand .fxline');
  ok(!!fx2 && window.getComputedStyle(fx2).maxHeight === '60px',
    'F139y: fxline stays capped at 60px in おまかせ mode');
  ok(!ev('__fx.error'), 'F139z: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU139 CHECKS PASSED' : failures + ' FIXBU139 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
