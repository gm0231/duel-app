'use strict';
/* test-fixbu140.js — fix-bu139-140-1202 (run 31, 2026-12-02).
 *
 * BU-140: in the position sheet, the choice buttons split the label
 * "表側攻撃表示" mid-word ("表側攻撃表" + "示") at both heights.
 * The button was 74px wide (content 66px at border-box, padding 4px
 * each side) at 11px, so a 6-char label (~66px) could not fit on one
 * line — and with no white-space guard the break fell inside the
 * word "表示".
 *
 * Adopted (measured): widen .posbtn 74px -> 84px (content 76px >=
 * ~66px for the longest 6-char label) and add white-space:nowrap so
 * the label can never split mid-word again. The labels were NOT
 * shortened — "表側攻撃表示" keeps its full meaning (表側/裏側 is
 * part of the decision). Measured in the Chromium probe
 * verify-bu139-140.js: both buttons 1 line, rect w 84 h 82, at
 * 620h and 700h, in both response modes.
 * Four buttons still fit: 4 x 84 + 3 x 8 (the .posrow gap) = 360px
 * against the sheet content width 366px (390 viewport - 2 x 12
 * padding). Verified in the probe at mask 15 (all four forms).
 *
 * Other choice sheets checked for the same mid-word fold:
 * - .optbtn is display:block;width:100% (full sheet width), so its
 *   labels wrap as sentences at phrase boundaries, never in a
 *   narrow column; the はい/いいえ buttons are 2-5-char labels.
 * - the RPS .posbtns use an explicit <br> ("✌<br>チョキ"), so no
 *   wrap can split them.
 * No other sheet needed the same fix.
 *
 * Pinned by source + jsdom behaviour below (uiPosition driven
 * directly, the same call the probe uses); the live proof is the
 * Chromium probe verify-bu139-140.js (jsdom reports 0 sizes, so
 * wrapping can only be measured there).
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

// ---------- BU-140 source pins ----------
{
  ok(/\.posbtn\{width:84px;[^}]*white-space:nowrap;\}/.test(html),
    'F140a: .posbtn is 84px wide with white-space:nowrap (was 74px, no guard)');
  ok(/\.posrow\{display:flex;gap:8px;/.test(html),
    'F140b: the .posrow gap is 8px (4 x 84 + 3 x 8 = 360 <= 366 sheet content width)');
  ok(clientSrc.includes("label: '表側攻撃表示'") && clientSrc.includes("label: '裏側攻撃表示'") &&
     clientSrc.includes("label: '表側守備表示'") && clientSrc.includes("label: '裏側守備表示'"),
    'F140c: the four position labels keep their full 6-char wording (no shortening)');
  ok(!/\.posbtn\{width:74px;/.test(html),
    'F140d: the old 74px .posbtn rule is gone');
  ok(/\.optbtn\{display:block;width:100%;/.test(html),
    'F140e: .optbtn stays full-width (no narrow-column fold on the other choice sheets)');
  ok(clientSrc.includes("'<div class=\"posbtn\" data-rps=\"1\">✌<br>チョキ</div>'"),
    'F140f: the RPS .posbtn keeps its explicit <br> (no wrap can split it)');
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

(async () => {
  const window = await boot();
  const doc = window.document;
  const ev = (src) => window.eval(src);

  ok(typeof window.uiPosition === 'function', 'F140g: uiPosition is reachable (setup)');
  if (typeof window.uiPosition !== 'function') { console.log(failures + ' FIXBU140 CHECK(S) FAILED'); process.exit(1); }

  // ---- 2-choice (mask 3: 表側攻撃表示 / 裏側攻撃表示), the run-31 case ----
  ev('uiPosition({code: 32274426, mask: 3, retryCount: 0}, null)');
  let btns = [...doc.querySelectorAll('#sheet .posbtn')];
  ok(btns.length === 2, 'F140h: the 2-choice sheet renders 2 .posbtns (got ' + btns.length + ')');
  const labels = btns.map(b => b.textContent.trim());
  ok(labels.includes('表側攻撃表示') && labels.includes('裏側攻撃表示'),
    'F140i: the buttons carry the full 6-char labels (' + labels.join(' / ') + ')');
  ok(btns.every(b => {
    const cs = window.getComputedStyle(b);
    return cs.width === '84px' && cs.whiteSpace === 'nowrap';
  }), 'F140j: every .posbtn computes to width 84px + white-space:nowrap');
  // The one-line arithmetic: 6 chars at 11px ≈ 66px against the
  // 76px content width (84 - 2 x 4 padding, border-box). With nowrap
  // the label cannot split mid-word even if the font ran wider.
  ok(btns.every(b => b.textContent.trim().length === 6),
    'F140k: each label is 6 chars (~66px at 11px, fits the 76px content width on one line)');
  const sheet = doc.querySelector('#sheetwrap');
  ok(!!sheet && sheet.className.includes('on'),
    'F140l: the sheet is open (the position prompt rendered)');

  // ---- 4-choice (mask 15): all four forms, the fit check ----
  ev('uiPosition({code: 32274426, mask: 15, retryCount: 0}, null)');
  btns = [...doc.querySelectorAll('#sheet .posbtn')];
  ok(btns.length === 4, 'F140m: the 4-choice sheet renders 4 .posbtns (got ' + btns.length + ')');
  const labels4 = btns.map(b => b.textContent.trim());
  ok(['表側攻撃表示', '表側守備表示', '裏側攻撃表示', '裏側守備表示'].every(l => labels4.includes(l)),
    'F140n: all four 6-char labels render (' + labels4.join(' / ') + ')');
  ok(btns.every(b => {
    const cs = window.getComputedStyle(b);
    return cs.width === '84px' && cs.whiteSpace === 'nowrap';
  }), 'F140o: all four buttons compute to 84px + nowrap (4 x 84 + 3 x 8 = 360 <= 366)');
  ok(!ev('__fx.error'), 'F140p: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU140 CHECKS PASSED' : failures + ' FIXBU140 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
