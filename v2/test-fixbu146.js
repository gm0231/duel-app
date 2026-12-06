'use strict';
/* test-fixbu146.js — fix-bu146-147-1207 (run 36, 2026-12-07).
 *
 * BU-146: the phase banner (.fx-phase) sat centred on the LP band
 * (the BU-44 seat) and covered both deck names for its 820 ms —
 * run36 620/084 "エンドフェイズ" hid "ゲート・ガーディアン" and
 * cut "MILLENNIUM PROPHECY" to "MILLEN", 700/078 the same. The LP
 * numerals stayed readable only because BU-88 steps the font down
 * to clear them; the names sit mid-plate and were never cleared.
 *
 * The fix moves the seat just below the band: the banner's top edge
 * sits 2px under the band's bottom edge, so the band (both deck
 * names, the LP labels, both numerals) is never covered. The plaque
 * covers only the top of the player's own monster row (art + slot
 * numbers); the ATK/DEF plates sit at the tiles' bottom edge,
 * below the plaque, and stay readable. There is no free vertical
 * band to move to instead — mirror-measured gaps between the bands
 * are 0-3px at both heights, so any other seat covers a log row,
 * a pile bar, a zone row, the preview, or the hand.
 *
 * The live proof is the Chromium probe (probe-bu146-layout.js, real
 * banner at 620h/700h, longest labels): label-over-name false at
 * both heights and the banner's top edge at/below the band's bottom
 * edge, with screenshots. jsdom (0 rects) pins the seat formula,
 * the retained BU-88 guard, and the below-band invariant against
 * stubbed mirror geometry.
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

// ---------- BU-146 source pins ----------
{
  ok(/BU-146/.test(clientSrc) && /Math\.round\(lpR\.y \+ lpR\.h\)/.test(clientSrc) && !/lpR\.h\) \+ 2/.test(clientSrc),
    'F146a: the banner seat is flush just below the LP band (top = lpBottom, no gap — a 2px gap shaved the ATK row at 620h)');
  ok(!/lpR\.h \/ 2/.test(clientSrc) && !/translateY\(calc\(-50%/.test(clientSrc),
    'F146b: the old centre seat is gone — no lpBand-centre top and no -50% translate anywhere');
  ok(/const lpEls = \[\$\('oppLp'\), \$\('myLp'\)\]/.test(clientSrc) && /while \(fs > 15 && hitsLp\(\)\)/.test(clientSrc),
    'F146c: BU-88 survives — the font-stepping guard against the LP numerals is retained (a no-op at the new seat, still a guard)');
  ok(/\.fx-phase \.lbl\{[^}]*padding:10px 15px/.test(html),
    'F146d: the plaque CSS seat/padding is unchanged (BU-44 grammar kept)');
  ok(/d\.style\.transform = 'translateY\(4px\)'/.test(clientSrc),
    'F146e: the t=0 transform is a plain 4px settle-in (no -50% centring)');
}

// ---------- live seat in jsdom (stubbed mirror geometry) ----------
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

  // Fallback path first (real jsdom rects are all 0): no measurable
  // band, so no inline top — the CSS top:38% seat applies.
  ev(`window.fxPhaseBanner('end')`);
  let banner = doc.querySelector('#fxlayer .fx-phase');
  ok(!!banner && banner.textContent.includes('エンドフェイズ'),
    'F146f: the banner node renders in #fxlayer (fallback path, no measurable band)');
  ok(!!banner && banner.style.top === '',
    'F146g: with no measurable band there is no inline top — the CSS seat applies (got "' + (banner ? banner.style.top : 'no banner') + '")');
  ev(`window.fxPhaseBannerCut()`);
  await sleep(50);
  ok(!doc.querySelector('#fxlayer .fx-phase'),
    'F146h: the banner is cut cleanly (cut path leaves no banner node)');

  // Mirror geometry (620h, probe-bu146-layout.js): #app 390x620,
  // #lpband y253 h53 (bottom 306), numerals at x323.4 w56.6.
  ev(`(function(){
    const orig = window.Element.prototype.getBoundingClientRect;
    window.__origGBCR = orig;
    const R = (x, y, w, h) => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y });
    window.Element.prototype.getBoundingClientRect = function() {
      if (this.id === 'app') return R(0, 0, 390, 620);
      if (this.id === 'lpband') return R(0, 253, 390, 53);
      if (this.id === 'oppLp') return R(323.4, 255, 56.6, 24);
      if (this.id === 'myLp') return R(323.4, 280, 56.6, 24);
      return orig.call(this);
    };
  })()`);
  ev(`window.fxPhaseBanner('standby')`);
  banner = doc.querySelector('#fxlayer .fx-phase');
  ok(!!banner && banner.textContent.includes('スタンバイフェイズ'),
    'F146i: the longest label renders (standby, the BU-88 worst case)');
  ok(!!banner && banner.style.top === '306px',
    'F146j: the banner top sits flush on the band bottom (top ' + (banner ? banner.style.top : 'no banner') + ', band bottom 306px)');
  if (banner) {
    const top = parseFloat(banner.style.top);
    ok(top >= 306,
      'F146k: the below-band invariant — banner top (' + top + 'px) is at or below the LP band bottom (306px), so the band is never covered');
    ok(banner.style.transform === 'translateY(4px)',
      'F146l: the t=0 transform is a plain 4px settle-in (got "' + banner.style.transform + '")');
    const lbl = banner.querySelector('.lbl');
    ok(!!lbl && window.getComputedStyle(lbl).fontSize === '23px',
      'F146m: at the new seat the label keeps its full 23px — the BU-88 stepping is a no-op because the label never meets the numerals (got ' + (lbl ? window.getComputedStyle(lbl).fontSize : 'no label') + ')');
  }
  ok(!!doc.querySelector('#fxlayer .fx-phase-sweep'),
    'F146n: the sweep segment still runs over the header (seat change did not disturb it)');
  ev(`window.Element.prototype.getBoundingClientRect = window.__origGBCR; window.fxPhaseBannerCut();`);
  await sleep(50);
  ok(!doc.querySelector('#fxlayer .fx-phase'),
    'F146o: the banner is cut cleanly after the seated case too');
  ok(!ev('__fx.error'), 'F146p: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU146 CHECKS PASSED' : failures + ' FIXBU146 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
