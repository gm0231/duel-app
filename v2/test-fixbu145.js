'use strict';
/* test-fixbu145.js — fix-bu144-145-1206 (run 35, 2026-12-06).
 *
 * BU-145: a 2-link chain always clipped something in the 238px
 * chainbar (390px viewport, right:144px reserved for 履歴 / the
 * phase button). (a) 620: building a chain scrolled the CHAIN label
 * off the left edge ("HAIN", run35 620/140-141-145). (b) 700: with
 * link 1 solving, link 2 was cut at the bar's right edge ("2 剣神"
 * only, run35 700/209-211) — the solving tag's ~40px pushed the
 * 299px of content past the bar. The scroll logic favours the
 * solving / last link, so the label and the other link paid for it.
 *
 * The fix has two parts, both pinned here; the live proof is the
 * Chromium probe (verify-bu145.js, synthetic 2-link chains at
 * 620h/700h):
 *  1. The CHAIN label is sticky-pinned (position:sticky; left:0;
 *     z-index:4, own opaque background) — scrolling can never push
 *     it off the left edge again.
 *  2. The bar widens to the full row (.wide, right:0) when its
 *     content overflows the narrow bar AND no phase advance is on
 *     offer (phaseAction null). The phase button is disabled while
 *     a chain resolves (run35: it read 処理中… / 相手のターン),
 *     so covering it costs no clickable control — and the guard
 *     (phaseAction != null forces narrow) makes that structural,
 *     not a hope about the engine. A 1-link chain never widens
 *     (nothing to gain); 3+ links / longest names still scroll,
 *     with the label pinned and the solving link in view.
 *
 * Known residual (recorded, not a defect of this fix): a 3-link
 * chain with the longest names still scrolls, and the first link's
 * number + first glyph slide under the pinned label while the
 * solving link sits clear of the fade. The foreground link stays
 * fully readable; the tail link stays reachable by swipe.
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

// ---------- BU-145 source pins ----------
{
  const base = html.match(/#chainbar\{[^}]*\}/);
  ok(!!base && /right:144px/.test(base[0]),
    'F145a: the narrow bar keeps right:144px (the 履歴 / phase-button reservation is the default)');
  const wide = html.match(/#chainbar\.wide\{[^}]*\}/);
  ok(!!wide && /right:0/.test(wide[0]),
    'F145b: the wide bar takes the full row (' + (wide ? wide[0] : 'rule missing') + ')');
  const lbl = html.match(/#chainbar \.chainlbl\{[^}]*\}/g);
  const lblRule = (lbl || []).find((r) => /position:sticky/.test(r));
  ok(!!lblRule && /left:0/.test(lblRule) && /z-index:4/.test(lblRule),
    'F145c: the CHAIN label is sticky-pinned (position:sticky; left:0; z-index:4 — it can never scroll off the left edge)');
  ok(!!lblRule && /background:#12222b/.test(lblRule),
    'F145d: the pinned label keeps its own opaque background (chips sliding under it stay covered)');
  ok(/BU-145/.test(clientSrc) && /classList\.toggle\('wide'/.test(clientSrc),
    'F145e: chainbarScrollUpdate toggles .wide (BU-145 documented at the decision)');
  ok(/!phaseAction/.test(clientSrc) && /fxChainWide/.test(clientSrc),
    'F145f: widening is gated on phaseAction == null and re-scrolls when the mode flips (a clickable phase button is never covered)');
  ok(!/\.link\{[^}]*max-width/.test(html),
    'F145g: no chip max-width/ellipsis was introduced — names are not truncated to fit (the bar widens instead)');
}

// ---------- live cascade in jsdom ----------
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
  const cs = (el, prop) => window.getComputedStyle(el)[prop];
  const cb = doc.querySelector('#chainbar');

  ok(!!cb, 'F145h: the chainbar element exists');
  ok(cs(cb, 'right') === '144px',
    'F145i: the bar defaults to the narrow reservation (right ' + cs(cb, 'right') + ')');
  // Build a 2-link chain exactly like render() does (same template),
  // link 1 solving, link 2 solved — the run35(b) shape — and run
  // the real scroll updater. jsdom reports 0 widths, so wide stays
  // off there (the Chromium probe proves the wide flip); what jsdom
  // CAN prove is that the updater runs cleanly, the label is
  // sticky, and BU-24's emphasis survives.
  ev(`(function(){
    const cb = document.querySelector('#chainbar');
    cb.className = 'on';
    cb.innerHTML = '<span class="chainlbl">CHAIN</span>'
      + '<span class="link solving"><span class="no">1</span> ' + window.cardName(67584223) + '<span class="solvingtag">解決中</span></span>'
      + '<span class="link done"><span class="no">2</span> ' + window.cardName(99937011) + ' ✓</span>';
    window.chainbarScrollUpdate({ chain: [{ code: 67584223 }, { code: 99937011, solved: true }], solvingLink: 1 }, 0);
  })()`);
  await sleep(100);
  const lbl = doc.querySelector('#chainbar .chainlbl');
  ok(!!lbl && lbl.textContent === 'CHAIN', 'F145j: the CHAIN label renders first in a 2-link chain');
  if (lbl) {
    ok(cs(lbl, 'position') === 'sticky' && cs(lbl, 'left') === '0px',
      'F145k: the label computes sticky at left:0 (position ' + cs(lbl, 'position') + ', left ' + cs(lbl, 'left') + ')');
  }
  const chips = [...doc.querySelectorAll('#chainbar .link')];
  ok(chips.length === 2, 'F145l: both link chips render (got ' + chips.length + ')');
  const tag = doc.querySelector('#chainbar .link .solvingtag');
  ok(!!tag && tag.textContent === '解決中',
    'F145m: BU-24 survives — the solving link still carries its gold 「解決中」 tag in words');
  ok(chips[1] && chips[1].classList.contains('done') && chips[1].textContent.includes('✓'),
    'F145n: BU-24 survives — the solved link is still dimmed (done) with its ✓');
  ok(chips[0] && chips[0].textContent.includes('源帝従騎テセラ'),
    'F145o: the solving chip keeps its full card name (no truncation)');
  ok(chips[1] && chips[1].textContent.includes('剣神官ムドラ'),
    'F145p: the solved chip keeps its full card name (no truncation)');
  ok(!cb.classList.contains('wide'),
    'F145q: jsdom (0 widths, no overflow) stays narrow — wide only engages on a real overflow, never by default');
  ok(!ev('__fx.error'), 'F145r: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU145 CHECKS PASSED' : failures + ' FIXBU145 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
