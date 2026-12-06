'use strict';
/* test-fixbu147.js — fix-bu146-147-1207 (run 36, 2026-12-07).
 *
 * BU-147: in watch mode (?watch=1) the result screen's final-LP
 * line names both decks, and at 12px the one-liner wrapped with
 * just the loser's "0" left on line 2 — run36 watch-03-end.png
 * ("最終LP MILLENNIUM PROPHECY 5100 ― ゲート・ガーディアン
 * 0（900 の超過ダメージ）", the "0" alone on line 2; run35 the
 * same with a 2600 overkill). A lone digit on the second line
 * reads as if either side could be 0. The human-seat line
 * ("最終LP 自分 0 ― 相手 8000") fits on one line, so this is a
 * watch-mode-only surface.
 *
 * The fix splits the two seats' readings onto two lines at the ―
 * boundary (watchFinalLpText): line 1 is one seat's LP, line 2
 * the other's with the overkill note; the break itself is the
 * separator, so the ― goes. The '\n' renders via
 * white-space:pre-line on #resultSub.
 *
 * The live proof is the Chromium watch probe
 * (probe-bu147-watch.js): a real ?watch=1 duel played to its end,
 * result screen measured (exactly 2 visual lines, no orphaned
 * digit) and screenshotted. jsdom pins the pure line builder
 * (callable without driving a duel) and the pre-line style.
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

// ---------- BU-147 source pins ----------
{
  const fn = clientSrc.match(/function watchFinalLpText\([^)]*\) \{[^}]*\}/);
  ok(!!fn && /\\n/.test(fn[0]) && !/―/.test(fn[0]),
    'F147a: watchFinalLpText splits the two seats onto two lines with \\n and no ― (got ' + (fn ? JSON.stringify(fn[0]) : 'helper missing') + ')');
  ok(/watchModeOn\s*\n?\s*\? watchFinalLpText\(myDeckKey, opDeckKey, myLp, opLp, over\)/.test(clientSrc),
    'F147b: the watch-mode resultSub assignment calls the helper (the one-liner construction is gone)');
  ok(/'最終LP 自分 ' \+ Math\.max\(0, myLp\) \+ ' ― 相手 ' \+ Math\.max\(0, opLp\) \+ over/.test(clientSrc),
    'F147c: the human-seat line keeps its one-line "最終LP 自分 … ― 相手 …" form');
  const sub = html.match(/<p id="resultSub"[^>]*>/);
  ok(!!sub && /white-space:pre-line/.test(sub[0]),
    'F147d: #resultSub carries white-space:pre-line so the \\n renders as a line break (got ' + (sub ? sub[0] : 'element missing') + ')');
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

  // run36 case: MILLENNIUM PROPHECY 5100 beats ゲート・ガーディアン
  // 0 with a 900 overkill (watch-03-end.png).
  const t36 = ev(`window.watchFinalLpText('ishizu', 'gg', 5100, -900, '（900 の超過ダメージ）')`);
  ok(t36 === '最終LP MILLENNIUM PROPHECY 5100\nゲート・ガーディアン 0（900 の超過ダメージ）',
    'F147e: run36 case renders as two lines, loser LP clamped to 0 with the overkill note (got ' + JSON.stringify(t36) + ')');
  const lines36 = String(t36).split('\n');
  ok(lines36.length === 2,
    'F147f: exactly 2 lines (got ' + lines36.length + ')');
  ok(!/―/.test(t36),
    'F147g: no ― separator remains (the line break is the separator)');
  ok(lines36[1].endsWith('（900 の超過ダメージ）'),
    'F147h: the overkill note stays at the end of line 2 (got ' + JSON.stringify(lines36[1]) + ')');
  ok(!lines36.some((l) => /^\d+$/.test(l.trim()) || /^\d+（/.test(l.trim())),
    'F147i: no line is a lone digit (the BU-147 orphan cannot recur: ' + JSON.stringify(lines36) + ')');
  ok(lines36[0].startsWith('最終LP ') && lines36[0].includes('5100'),
    'F147j: line 1 is one seat\'s LP reading (got ' + JSON.stringify(lines36[0]) + ')');

  // Second shape: no overkill, short names, winner on the other seat.
  const t2 = ev(`window.watchFinalLpText('sixsam', 'gg', 8000, 0, '')`);
  ok(t2 === '最終LP 六武衆 8000\nゲート・ガーディアン 0',
    'F147k: no-overkill case renders the same two-line shape (got ' + JSON.stringify(t2) + ')');
  ok(String(t2).split('\n').length === 2 && !/―/.test(t2),
    'F147l: second case is also exactly 2 lines with no ―');

  // The style the '\n' relies on, as computed in the live DOM.
  const sub = doc.querySelector('#resultSub');
  ok(!!sub, 'F147m: #resultSub exists');
  if (sub) {
    ok(window.getComputedStyle(sub).whiteSpace === 'pre-line',
      'F147n: #resultSub computes white-space:pre-line (got "' + window.getComputedStyle(sub).whiteSpace + '")');
  }
  ok(!ev('__fx.error'), 'F147o: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU147 CHECKS PASSED' : failures + ' FIXBU147 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
