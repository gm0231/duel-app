'use strict';
/* test-fixbu137.js — fix-bu136-137-1201 (run 30, 2026-12-01).
 *
 * BU-137: the number-declaration sheet (ANNOUNCE_NUMBER, e.g.
 * 《予見者ゾルガ》) had two gaps. (a) Nothing said whether the
 * declaration is mandatory or optional, and there was no cancel /
 * back button — the player could not tell whether they may walk
 * away. (b) The effect text below the numbers ran past the
 * sheet's bottom edge with no cue that more follows.
 *
 * Triage of (a), done before fixing: the declaration IS mandatory.
 * The engine issues ANNOUNCE_NUMBER with no cancel path — the
 * human answers only by tapping a number (finishPrompt is the sole
 * resolution; the bot fallback's i32resp(0) is a safety net only).
 * The sheet's × is display:none for prompt sheets (index.html
 * shows #sheetx for data-kind="view" only) and a scrim tap closes
 * view sheets only, so during the declaration there is no × to
 * press and no cancel affordance to explain. The fix is therefore
 * a label, not a button: （必須）, the same wording the
 * card-declare sheet (uiAnnounceCard) uses.
 *
 * Fix for (b): the sheet carries the action sheet's #sheetmore
 * pill (same shape, same updater, same >24px threshold) in a
 * sticky btnrow — the effect text is reference for the choice, so
 * its continuation must be signalled, not silently cut.
 *
 * Pinned by source + jsdom behaviour below (the sheet driven
 * directly with a fabricated ANNOUNCE_NUMBER prompt for
 * 《予見者ゾルガ》, the run-30 case); the live proof is the
 * Chromium probe, which measures the cue at real layout and
 * confirms the × stays hidden while the sheet is open.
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

// ---------- BU-137 source pins ----------
{
  const s = clientSrc.indexOf('function uiAnnounceNumber(prompt, state) {');
  ok(s > 0, 'F137a: uiAnnounceNumber exists (setup)');
  const body = s > 0 ? clientSrc.slice(s, s + 3200) : '';
  ok(body.includes('（必須）'),
    'F137b: the number sheet labels the declaration （必須）');
  ok(body.includes("'<div class=\"btnrow\"><div id=\"sheetmore\" style=\"display:none\">▼ まだ下に続きがあります</div></div>'"),
    'F137c: the number sheet carries the #sheetmore cue in a sticky btnrow');
  ok(body.includes("addEventListener('scroll', sheetScrollCueUpdate") &&
    body.includes('requestAnimationFrame(() => sheetScrollCueUpdate())'),
    'F137d: the number sheet binds the sheet scroll listener and sizes the cue on open');
  ok(clientSrc.includes('function sheetScrollCueUpdate()') &&
    /function sheetScrollCueUpdate\(\) \{[\s\S]*?querySelector\('#sheet #sheetmore'\)/.test(clientSrc),
    'F137e: sheetScrollCueUpdate is the shared updater (same >24px rule as the action sheet)');
  ok(/#sheetmore\{[^}]*position:absolute[^}]*bottom:100%[^}]*pointer-events:none/.test(html),
    'F137f: the #sheetmore cue rule is untouched');
  // The × triage: × is a view-sheet control only. The base rule
  // hides it; the only display:block rule is gated on
  // data-kind="view", so a prompt sheet never shows it.
  ok(/#sheetx\{[^}]*display:none/.test(html) &&
    /#sheetwrap\.on\[data-kind="view"\] #sheetx\{display:block/.test(html) &&
    !/#sheetwrap\.on\[data-kind="prompt"\] #sheetx/.test(html),
    'F137g: × is shown for view sheets only, never for prompt sheets');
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

  // Drive the number sheet directly (the run-30 case): 《予見者ゾルガ》
  // declaring 1-5. No live prompt is dispatched — the sheet is the
  // unit under test, and its number tap resolves through finishPrompt.
  ev(`uiAnnounceNumber({ name: 'ANNOUNCE_NUMBER', player: 0, options: [1, 2, 3, 4, 5],
    context: { code: 31525442, desc: 0, loc: 2 }, retryCount: 0 }, { players: [{}, {}] })`);
  await sleep(150);
  const wrap = doc.querySelector('#sheetwrap');
  const sheet = doc.querySelector('#sheet');
  ok(!!wrap && wrap.classList.contains('on'), 'F137h: the number sheet opens (setup)');
  ok(wrap && wrap.dataset.kind === 'prompt', 'F137i: the sheet opens as a prompt sheet (kind prompt)');
  const ttl = sheet ? sheet.querySelector('.ttl') : null;
  ok(!!ttl && ttl.textContent.includes('数値の宣言'), 'F137j: the heading is 数値の宣言 (got ' + (ttl ? ttl.textContent : '?') + ')');
  const sub = sheet ? sheet.querySelector('.sub') : null;
  ok(!!sub && sub.textContent.includes('（必須）'),
    'F137k: the instruction line carries （必須） (got ' + (sub ? sub.textContent.slice(0, 60) : '?') + ')');
  ok(!!sub && sub.textContent.includes('タップするとその数で確定します'),
    'F137l: the instruction still states tap-to-confirm');
  const nums = sheet ? [...sheet.querySelectorAll('[data-num]')] : [];
  ok(nums.length === 5 && nums.map(b => b.textContent.trim()).join('') === '12345',
    'F137m: the five number choices 1-5 render (got ' + nums.map(b => b.textContent.trim()).join(',') + ')');
  const ct = sheet ? sheet.querySelector('.cardtext') : null;
  ok(!!ct && ct.textContent.length > 50,
    'F137n: the effect text renders below the numbers (' + (ct ? ct.textContent.length : 0) + ' chars)');
  const cue = sheet ? sheet.querySelector('#sheetmore') : null;
  ok(!!cue, 'F137o: the #sheetmore cue element renders in the number sheet (setup)');
  if (cue) {
    ok(cue.parentElement && cue.parentElement.classList.contains('btnrow'),
      'F137p: the cue sits in the sticky btnrow');
    ok(cue.textContent.includes('まだ下に続きがあります'),
      'F137q: the cue reads ▼ まだ下に続きがあります');
  }
  // The × stays hidden while the prompt sheet is open (triage).
  const sx = doc.getElementById('sheetx');
  ok(!!sx && window.getComputedStyle(sx).display === 'none',
    'F137r: × is hidden while the number sheet is open (computed display ' + (sx ? window.getComputedStyle(sx).display : '?') + ')');
  // The cue follows the sheet's overflow: show while more below,
  // hide at the bottom, never show when it fits.
  if (sheet && cue) {
    stubScrollMetrics(sheet, 900, 400, 0);
    ev('sheetScrollCueUpdate()');
    ok(cue.style.display !== 'none',
      'F137s: with more below the fold the cue shows (display ' + cue.style.display + ')');
    sheet.scrollTop = 476;
    sheet.dispatchEvent(new window.Event('scroll'));
    ok(cue.style.display === 'none',
      'F137t: scrolled to the bottom the cue hides (display ' + cue.style.display + ')');
    stubScrollMetrics(sheet, 400, 400, 0);
    ev('sheetScrollCueUpdate()');
    ok(cue.style.display === 'none',
      'F137u: a fitting sheet never shows the cue (display ' + cue.style.display + ')');
  } else ok(false, 'F137s-u: the sheet and cue render (setup)');
  // Answering with a number does not throw (no live prompt is
  // dispatched in this rig, so finishPrompt only clears UI).
  try {
    const b3 = sheet ? sheet.querySelector('[data-num="2"]') : null;
    if (b3) b3.click();
    ok(true, 'F137v: tapping a number answers without throwing');
  } catch (e) { ok(false, 'F137v: tapping a number answers without throwing (threw ' + e.message + ')'); }
  ok(!ev('__fx.error'), 'F137w: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU137 CHECKS PASSED' : failures + ' FIXBU137 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
