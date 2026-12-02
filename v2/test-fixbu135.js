'use strict';
/* test-fixbu135.js — fix-bu135-1130 (run 29, 2026-11-30).
 *
 * BU-135: in the chain-response dock (#dock) the trigger (cause)
 * row shows its card art, but the candidate rows (.cand) are bare
 * text — name + location + effect body, no picture. Filed cases
 * (parent eyeballed the full screens): 700, trigger 《墓守の罠》
 * with art, candidate 《帝王の烈旋》 without; 620, candidate
 * 《剣神官ムドラ》 without; probe, candidate 《第19層『襲来干渉！
 * 漆黒の超量士！！』》 without. The 詳細 button still opens the
 * big-art modal, so the art was reachable — but a candidate could
 * not be told apart by its picture at a glance, and the dock was
 * inconsistent inside itself (trigger with art, candidates text-only),
 * worst when several candidates stand side by side.
 *
 * Requirement: a candidate is identifiable by its picture as well as
 * its name and effect text, the same way the trigger row is.
 *
 * Adopted: the candidate head becomes a flex row with the same
 * 38x52 thumbnail the cause row uses (.causeart, artInline with
 * the candidate's own seat deck key). The head row grows to the
 * art's height (52px); the fxline frame (97px) and its BU-134
 * fade are untouched, and the 詳細 button is untouched.
 * Rejected: a smaller thumbnail (e.g. 28x38) — the ledger's fix
 * says "the same small picture as the trigger row", and one size
 * keeps the dock visually consistent.
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method); the live
 * proof is the Chromium probe run (real play, RESP='every'): a
 * chain dock must show a thumbnail on every candidate row at first
 * paint, at both heights.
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

// ---------- BU-135 source pins ----------
{
  ok(/\.cand \.candhead\{[^}]*display:flex[^}]*gap:9px[^}]*align-items:center/.test(html),
    'F135a: the candidate head is a flex row (art beside name+location)');
  ok(/\.cand \.candheadtxt\{[^}]*flex:1 1 auto[^}]*min-width:0/.test(html),
    'F135b: the name+location column flexes inside the head row');
  ok(/#dock \.causeart\{[^}]*width:38px[^}]*height:52px/.test(html),
    'F135c: the shared thumbnail is 38x52 (cause row and candidates use the same size)');
  const s = clientSrc.indexOf("'<div class=\"cand'");
  ok(s > 0 && clientSrc.slice(s, s + 900).includes('<span class="causeart"\' + artInline(e.code, false, deckKeyOfSeat(e.con))'),
    'F135d: the candidate renders the cause-row thumbnail with its own code and seat deck key');
  ok(clientSrc.slice(Math.max(0, s - 900), s).includes('BU-135'),
    'F135e: the thumbnail is documented as BU-135 (comment block above the render)');
  ok(/\.cand \.fxline\{[^}]*max-height:60px[^}]*overflow-y:auto/.test(html),
    'F135f: the 60px fxline frame (BU-139 lowered it from 97px; the scroll + fade contract holds)');
  ok(/\.cand \.fxline\.canscroll\{[^}]*mask-image:linear-gradient\(180deg,#000 calc\(100% - 22px\),transparent 100%\)/.test(html),
    'F135g: the BU-134 bottom fade rule is untouched');
  ok(clientSrc.includes("'<button class=\"candinfo\" data-info=\"' + i + '\">詳細</button></div>'"),
    'F135h: the 詳細 button (full text in the modal) is untouched');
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

  // drive a REAL dock (test-layoutfix3 K4 method): three candidates
  // through window.__chain, tray second stage. One is the long-effect
  // probe from test-fixbu134 (for the BU-134 fade regression below);
  // the other two are ordinary candidates, so the multi-candidate
  // case is covered too.
  const probe = window.eval(`(() => {
    const cands = [99937011, 63542003, 25926710];
    for (const code of cands) for (let idx = 0; idx < 3; idx++) {
      const e = { code, con: 0, loc: 16, seq: 0, desc: code * 1048576 + idx };
      const fx = entryEffect(e, 'chain');
      if (fx && fx.body && fx.body.length > 28) return { code, idx, body: fx.body };
    }
    return null;
  })()`);
  ok(!!probe, 'F135i: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU135 CHECK(S) FAILED'); process.exit(1); }
  const entries = [
    { code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 },
    { code: 63542003, con: 0, loc: 2, seq: 0, desc: 63542003 * 1048576 + 1, mode: 0 },
    { code: 17484499, con: 1, loc: 16, seq: 0, desc: 17484499 * 1048576 + 2, mode: 0 },
  ];
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false,
    entries, context: null,
    trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };
  window.__chain.open(chainFx, chainState);
  doc.querySelector('#chaintray .ct-yes').click(); // BU-74: the dock is the tray's second stage

  const cands = [...doc.querySelectorAll('#dock .cand')];
  ok(cands.length === 3, 'F135j: three candidates render (got ' + cands.length + ')');
  // every candidate carries exactly one thumbnail, the same class and
  // size the trigger row uses.
  const arts = cands.map(c => c.querySelector('.causeart'));
  ok(arts.every(a => !!a), 'F135k: every candidate row has a thumbnail');
  ok(arts.every(a => a.parentElement.classList.contains('candhead')), 'F135l: the thumbnail sits in the head row');
  ok(arts.every(a => { const cs = window.getComputedStyle(a); return cs.width === '38px' && cs.height === '52px'; }),
    'F135m: every candidate thumbnail is 38x52 like the trigger row');
  const causeArt = doc.querySelector('#dock .cause .causeart');
  ok(!!causeArt, 'F135n: the trigger row still has its thumbnail (setup)');
  if (causeArt) {
    const cs = window.getComputedStyle(causeArt);
    ok(cs.width === '38px' && cs.height === '52px', 'F135o: trigger and candidate thumbnails share the size (38x52)');
  }
  // the art actually resolves for a listed card: the inline style
  // carries a background-image (unlisted codes fall back to the
  // placeholder from the .causeart rule, same as the trigger row).
  const resolved = arts.filter(a => a.style.backgroundImage && a.style.backgroundImage.includes('url('));
  ok(resolved.length >= 1, 'F135p: at least one candidate thumbnail resolves to a real art file (' + resolved.length + '/3)');
  // the head row is a flex row, so the name sits beside the art.
  const heads = cands.map(c => c.querySelector('.candhead'));
  ok(heads.every(h => !!h && window.getComputedStyle(h).display === 'flex'),
    'F135q: every candidate head row is a flex row');
  // the name and location are still there, inside the head text column.
  ok(cands.every(c => c.querySelector('.candheadtxt .cname') && c.querySelector('.candheadtxt .loc')),
    'F135r: name and location still render inside the head text column');
  ok(cands.every(c => !!c.querySelector('.candinfo')), 'F135s: the 詳細 button is rendered on every candidate');

  // BU-134 regression: the fade still rides on scrollability.
  const fx = doc.querySelector('#dock .cand .fxline');
  ok(!!fx, 'F135t: the dock candidate still renders its effect line');
  if (fx) {
    stubScrollMetrics(fx, 180, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F135u: long effect at top still shows the BU-134 cue (canscroll on, scrolled-end off)');
    fx.scrollTop = 83;
    fx.dispatchEvent(new window.Event('scroll'));
    ok(fx.classList.contains('canscroll') && fx.classList.contains('scrolled-end'),
      'F135v: at the bottom the BU-134 fade still lifts (scrolled-end on)');
    stubScrollMetrics(fx, 40, 97, 0);
    ev('dockFxlineCueUpdate()');
    ok(!fx.classList.contains('canscroll') && !fx.classList.contains('scrolled-end'),
      'F135w: short effect still shows no cue (neither class)');
  }
  ok(!!doc.getElementById('chain-pass'), 'F135x: パス stays rendered beside the region');
  ok(!ev('__fx.error'), 'F135y: no FX error across the cases (got ' + ev('__fx.error') + ')');

  // BU-134b non-regression (spot check; full behaviour is pinned by
  // test-fixbu134): the sheet cue rule and updater are still there,
  // so this round's dock change did not touch the action sheet.
  ok(/#sheetmore\{[^}]*position:absolute[^}]*bottom:100%[^}]*pointer-events:none/.test(html),
    'F135z: the #sheetmore cue rule is untouched');
  ok(clientSrc.includes('function sheetScrollCueUpdate()'),
    'F135aa: sheetScrollCueUpdate is still defined');

  // BU-135 follow-up (2026-11-30): the candidate LIST scrolls too.
  // BU-135's thumbnails made each candidate ~15px taller, so at
  // 620h with 3 candidates the first candidate's 発動する button is
  // half-cut at the dock's bottom edge (parent eyeballed the full
  // screen) with no sign the list scrolls — the BU-134 fade is the
  // effect text's cue, not the list's. The list gets the same gold
  // pill as the grid/action sheets. BU-136 (2026-12-01) moved it
  // from a floating overlay to its own in-flow row: the float
  // covered the first candidate's 聞かない buttons at 700h.
  // Source pins:
  // BU-136 (2026-12-01): the cue is an in-flow row of its own, not
  // a floating overlay — the floating pill covered the first
  // candidate's 聞かない buttons at 700h (run 30). The rule keeps
  // the gold pill look but takes its own flex row, so it can cover
  // nothing; display:none at the bottom collapses the row.
  ok(/#dockmore\{[^}]*flex:0 0 auto[^}]*margin:2px 0 0[^}]*text-align:center/.test(html) &&
    !/#dockmore\{[^}]*position:absolute/.test(html),
    'F135ab: the #dockmore cue rule exists as its own rule (in-flow gold pill, BU-136)');
  ok(!/#dock \.row\{[^}]*position:relative/.test(html),
    'F135ac: the パス row no longer anchors the pill (BU-136: in-flow, not floating)');
  ok(clientSrc.includes('function dockCandsCueUpdate()'),
    'F135ad: dockCandsCueUpdate is defined');
  ok(clientSrc.includes("'<div id=\"dockmore\" style=\"display:none\">▼ まだ下に続きがあります</div>' +\n      '<div class=\"row\">'"),
    'F135ae: the pill is rendered as its own row before the パス row (not inside it)');
  ok(/candsEl\.addEventListener\('scroll', \(\) => dockCandsCueUpdate\(\)/.test(clientSrc),
    'F135af: the candidate list wires its scroll listener to the cue updater');
  // Behaviour pins on the live dock (same 3-candidate dock as above):
  // the cue shows while more candidates sit below the fold, hides
  // at the bottom, and never shows when the list fits.
  const candsEl = doc.querySelector('#dock .cands');
  const pill = doc.querySelector('#dock #dockmore');
  ok(!!candsEl && !!pill, 'F135ag: the candidate list and its cue pill render (setup)');
  if (candsEl && pill) {
    stubScrollMetrics(candsEl, 900, 400, 0);
    ev('dockCandsCueUpdate()');
    ok(pill.style.display !== 'none',
      'F135ah: with more below the fold the cue pill shows (display ' + pill.style.display + ')');
    candsEl.scrollTop = 476; // 900 - 400 - 24 = bottom edge of the >24px band
    candsEl.dispatchEvent(new window.Event('scroll'));
    ok(pill.style.display === 'none',
      'F135ai: scrolled to the bottom the cue pill hides (display ' + pill.style.display + ')');
    stubScrollMetrics(candsEl, 400, 400, 0);
    ev('dockCandsCueUpdate()');
    ok(pill.style.display === 'none',
      'F135aj: a fitting list never shows the cue (display ' + pill.style.display + ')');
    stubScrollMetrics(candsEl, 425, 400, 0); // 25px remain: just over the threshold
    ev('dockCandsCueUpdate()');
    ok(pill.style.display !== 'none',
      'F135ak: 25px remaining shows the cue (threshold, no flicker)');
    stubScrollMetrics(candsEl, 424, 400, 0); // 24px remain: at the threshold
    ev('dockCandsCueUpdate()');
    ok(pill.style.display === 'none',
      'F135al: 24px remaining shows no cue (threshold)');
  }
  // The pill must not cover the パス button itself (it floats above
  // the row, not over it) and the dock's other cues are untouched.
  ok(!!doc.getElementById('chain-pass') && doc.getElementById('chain-pass').style.display !== 'none',
    'F135am: パス stays rendered beside the region');
  ok(/#gridmore\{[^}]*position:absolute[^}]*bottom:100%[^}]*pointer-events:none/.test(html),
    'F135an: the #gridmore cue rule is untouched');

  console.log(failures === 0 ? 'ALL FIXBU135 CHECKS PASSED' : failures + ' FIXBU135 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
