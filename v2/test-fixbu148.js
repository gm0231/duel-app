'use strict';
/* test-fixbu148.js — fix-bu148-1208 (run 37, 2026-12-08).
 *
 * BU-148: the phase banner (.fx-phase) seats itself flush under the LP
 * band at birth (top = band bottom, BU-146), but the seat is computed
 * once — and the band moves during the banner's 820 ms as the board
 * re-flows (header log wraps, autopass chip toggles, field rows fill).
 * Run37 measured the one-shot seat stranding the plaque 59-74px below
 * the band (620 t=247/270, 700 t=188) and riding 22px up over it
 * (620 t=321, 8580px² over the band, 7640px² over myPlate) — 5
 * drifted banners out of 82 samples. The BU-146 intent (never cover
 * the band) held in the sampled frames only by luck of timing.
 *
 * The fix re-reads the live band rect in the scene's render, every
 * frame: top = band bottom for the whole span. Two guards: a new
 * bottom is only seated after it is confirmed on 2 consecutive
 * frames (a header reflow can make the band dip and return within
 * one frame — battle-phase log churn — and chasing that dip seats
 * the banner 16px into the band for the one frame before the scene
 * is cut by the opening decision UI; the 700h and 620b live runs
 * each caught one such single-tick -16), and ceil, not round, so
 * the seated top never sits a sub-pixel above the band's bottom
 * edge. Tolerance: the banner rect's top stays within [0, 5]px of
 * the band bottom at every sampled frame (4px entry translate +
 * 1px rounding), never more than 1px negative (sub-pixel rounding
 * only — the LP glyphs end 7px above the band's bottom edge, so a
 * fraction of a pixel covers nothing). Encroachment into the own
 * monster row is unchanged from the flush BU-146 seat — the plaque
 * ends 1px above the ATK glyphs at 620h — because the whole board
 * below the band shifts with it.
 *
 * The live proof is the Chromium probe (probe-bu148-track.js): a real
 * banner in a real duel, the band moved both ways mid-banner with a
 * real UI tap (the autopass chip), gap sampled every ~40 ms, plus an
 * organic phase-advance segment. jsdom (0 rects) pins the follow
 * formula and the per-frame re-read against stubbed mirror geometry.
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

// ---------- BU-148 source pins ----------
{
  ok(/BU-148/.test(clientSrc) && /const lpLive = \$\('lpband'\) \? fxRel\(\$\('lpband'\)\) : null;/.test(clientSrc),
    'F148a: the scene render re-reads the live LP band rect every frame (BU-148 follow)');
  ok(/const lpLive = \$\('lpband'\) \? fxRel\(\$\('lpband'\)\) : null;/.test(clientSrc) &&
     /const b = Math\.ceil\(lpLive\.y \+ lpLive\.h\);/.test(clientSrc) &&
     /if \(d\._bu148LpCount >= 2\) d\.style\.top = b \+ 'px';/.test(clientSrc),
    'F148b: the per-frame seat is the flush formula (top = band bottom, ceil so never sub-pixel above) with a 2-frame confirmation guard');
  ok(/Math\.round\(lpR\.y \+ lpR\.h\)/.test(clientSrc),
    'F148c: the birth seat is unchanged (top = lpR.y + lpR.h at creation — BU-146 intact)');
  ok(/const lpEls = \[\$\('oppLp'\), \$\('myLp'\)\]/.test(clientSrc) && /while \(fs > 15 && hitsLp\(\)\)/.test(clientSrc),
    'F148d: BU-88 survives — the font-stepping guard against the LP numerals is retained');
  ok(/kind: 'phase', dur: 820/.test(clientSrc),
    'F148e: the scene span is unchanged at 820 ms (the follow rides the existing render, no new clock)');
}

// ---------- live follow in jsdom (stubbed mirror geometry) ----------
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

  // Mirror geometry (620h): #app 390x620, #lpband y253 h53 (bottom
  // 306), numerals at x323.4 w56.6. The band's y is mutable through
  // window.__lpY so the probe can move the band mid-banner, the way
  // the board re-flow moves it in real play.
  ev(`(function(){
    const orig = window.Element.prototype.getBoundingClientRect;
    window.__origGBCR = orig;
    window.__lpY = 253;
    const R = (x, y, w, h) => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y });
    window.Element.prototype.getBoundingClientRect = function() {
      if (this.id === 'app') return R(0, 0, 390, 620);
      if (this.id === 'lpband') return R(0, window.__lpY, 390, 53);
      if (this.id === 'oppLp') return R(323.4, window.__lpY + 2, 56.6, 24);
      if (this.id === 'myLp') return R(323.4, window.__lpY + 27, 56.6, 24);
      return orig.call(this);
    };
  })()`);
  const topOf = () => { const b = doc.querySelector('#fxlayer .fx-phase'); return b ? b.style.top : null; };

  ev(`window.fxPhaseBanner('standby')`);
  let banner = doc.querySelector('#fxlayer .fx-phase');
  ok(!!banner && banner.textContent.includes('スタンバイフェイズ'),
    'F148f: the longest label renders (standby)');
  ok(topOf() === '306px',
    'F148g: the birth seat is flush on the band bottom (top ' + topOf() + ', band bottom 306px)');
  await sleep(120);
  ok(topOf() === '306px',
    'F148h: before any move the seat holds at the birth position (top ' + topOf() + ')');

  // The band moves DOWN mid-banner (run37 620 t=247/270: +59/+74) —
  // the plaque must follow down, not strand below the band.
  ev(`window.__lpY = 275`);
  await sleep(200);
  ok(topOf() === '328px',
    'F148i: the band moves down to bottom 328px and the banner follows within the scene (top ' + topOf() + ')');

  // The band moves UP mid-banner (run37 620 t=321: the band rode
  // 22px up into the plaque) — the plaque must follow up, not
  // cover the band.
  ev(`window.__lpY = 230`);
  await sleep(200);
  ok(topOf() === '283px',
    'F148j: the band moves up to bottom 283px and the banner follows up too (top ' + topOf() + ')');
  {
    const top = parseFloat(topOf());
    ok(top === 283,
      'F148k: at every sampled frame the banner top equals the live band bottom — no overlap (gap ' + (top - 283) + 'px) and no stranding');
  }

  // A sub-frame band excursion (the band dips and returns between
  // two renders — battle-phase log churn) must never move the
  // banner: the two evals run in one synchronous task, so no render
  // ever sees the dipped value, and the 2-frame guard would hold it
  // even if one render did.
  ev(`window.__lpY = 275; window.__lpY = 230;`);
  await sleep(200);
  ok(topOf() === '283px',
    'F148o: a sub-frame band excursion is ignored — the banner stays seated at the confirmed bottom (top ' + topOf() + ')');

  // Ceil seating: a fractional band bottom (306.4) seats the banner
  // at 307px, never a sub-pixel above the band's bottom edge. The
  // first banner's 820 ms span is nearly over by now, so fire a
  // fresh one (born at the 283px seat) before moving the band.
  ev(`window.fxPhaseBanner('standby')`);
  await sleep(120);
  ok(topOf() === '283px',
    'F148p0: a fresh banner is born flush at the current band bottom (top ' + topOf() + ')');
  ev(`window.__lpY = 253.4`);
  await sleep(200);
  ok(topOf() === '307px',
    'F148p: the follow seats with ceil — fractional band bottom 306.4 gives top ' + topOf() + ' (round would give 306px)');
  ev(`window.__lpY = 230`);
  await sleep(200);
  ok(topOf() === '283px',
    'F148q: the seat returns to 283px after the fractional case (top ' + topOf() + ')');
  ok(!!doc.querySelector('#fxlayer .fx-phase-sweep'),
    'F148l: the sweep segment still runs over the header (the follow did not disturb it)');
  ev(`window.fxPhaseBannerCut()`);
  await sleep(50);
  ok(!doc.querySelector('#fxlayer .fx-phase'),
    'F148m: the banner is cut cleanly after the follow cases');
  ok(!ev('__fx.error'), 'F148n: no FX error across the follow cases (got ' + ev('__fx.error') + ')');
  ev(`window.Element.prototype.getBoundingClientRect = window.__origGBCR;`);

  console.log(failures === 0 ? 'ALL FIXBU148 CHECKS PASSED' : failures + ' FIXBU148 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
