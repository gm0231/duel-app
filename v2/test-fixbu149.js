'use strict';
/* test-fixbu149.js — fix-bu149-1209 (run 38, 2026-12-09).
 *
 * BU-149: when the opponent pays an LP cost, the gold pay chip
 * "−1500" hung below the payer's LP digits and drifted 6px down —
 * for the upper (opponent) plate that landed on the LOWER plate's
 * digit row and covered the player's own LP (8000) for the chip's
 * whole ~2.4 s life (run38 700 t=103, Solemn Warning pay; the
 * board shot shows the gold pill where "8000" should be). The
 * redesign-A "downward never clips" rule assumed the space below
 * the digits was free; below the upper plate's digits is the lower
 * plate's digit row.
 *
 * The fix seats the chip INSIDE its own plate, in the same empty
 * field the damage numeral uses (fxFloatNum): right edge at the
 * plate's right edge minus 100px, vertically centred on the plate.
 * Its drift is clamped to the plate's slack (the chip is ~24px
 * tall, the plate ~24px, so the old 6px downward drift had no
 * room — the clamp yields 0 in practice), so the chip never
 * crosses the plate's edge onto the other seat's digits. A second
 * chip in the same batch steps LEFT, not down, so stacked chips
 * stay in the same plate too. Duration 2400 ms / fxKill 2440 ms
 * are unchanged; the chip still reads "−1500" and still marks
 * who paid and how much.
 *
 * jsdom (0 rects) pins the seat formula against stubbed mirror
 * geometry at both heights; the live proof is the Chromium probe
 * (probe-bu149-chip.js): real pay chips in real duels, sampled
 * every ~40 ms against both digit rects, both seats, both heights.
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

// ---------- BU-149 source pins ----------
{
  ok(/BU-149/.test(clientSrc) && /function fxLpChip\(con, chip, amount, stack\) \{\n  const plate = fxLpPlate\(con\)/.test(clientSrc),
    'F149a: the chip seats on the plate (fxLpPlate), not on the payer digit element (BU-149)');
  ok(/const rightEdge = r\.x \+ r\.w - 100;/.test(clientSrc) &&
     /let cx = rightEdge - halfW - idx \* \(d\.offsetWidth \+ 8\);/.test(clientSrc),
    'F149b: the seat is the numeral anchor (right edge = plate right − 100px) and a stacked chip steps LEFT');
  ok(/const drift = Math\.max\(0, Math\.min\(6, \(r\.h - d\.offsetHeight\) \/ 2\)\);/.test(clientSrc),
    'F149c: the drift is clamped to the plate slack — the chip never crosses the plate edge');
  ok(/fx3-lpchip--inplate/.test(clientSrc) && !/fx3-lpchip--down/.test(clientSrc) &&
     /const base = 'translate\(-50%,-50%\)';/.test(clientSrc),
    'F149d: the chip is centred on the plate (inplate class, translate(-50%,-50%)); the old --down seat is gone');
  ok(/d\.dataset\.direction = 'inplate';/.test(clientSrc),
    'F149e: the chip marks its seat as inplate, not down');
  ok(/duration: 2400, easing: 'ease-out'/.test(clientSrc) && /fxKill\(d, 2440\);/.test(clientSrc),
    'F149f: the chip life is unchanged (2400 ms animation, killed at 2440 ms)');
  ok(/fxRecord\('lpchip', \{ player: p, chip: 'pay', amount: payAmt, signed: -payAmt, variant: 'pay', down: false \}\)/.test(clientSrc),
    'F149g: the lpchip record no longer claims the chip drifts down');
  ok(/\.fx3-lpchip--inplate\{transform:translate\(-50%,-50%\);\}/.test(html) && !/\.fx3-lpchip--down/.test(html) &&
     /\.fx3-lpchip\{[^}]*line-height:1;/.test(html),
    'F149h: the inplate CSS seat exists, the dead --down rule is gone, and the chip is line-height:1 so it fits inside the 24px plate');
  ok(/fxAddScene\(\{ kind: 'lpchip', dur: 2400, render\(\) \{/.test(clientSrc) &&
     /const pr = fxRel\(fxLpPlate\(con\)\); if \(!pr\) return;/.test(clientSrc),
    'F149h2: the chip follows its plate — a scene re-reads the live plate rect every frame (BU-149 follow, BU-148 pattern)');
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

  // Mirror geometry: #app 390 wide; the LP band is 53px tall with
  // two 24px plates (digits 24px, "8000" ~53px wide, right edge at
  // plate right − 6px padding). __lpY moves the whole band, so the
  // same checks run at the 620h seat (band y253) and the 700h seat
  // (band y281). The chip measures 62x21 (14px font, line-height:1
  // + padding + border) — stubbed via offsetWidth/offsetHeight for
  // chip nodes.
  ev(`(function(){
    const orig = window.Element.prototype.getBoundingClientRect;
    window.__origGBCR = orig;
    window.__lpY = 253;
    const R = (x, y, w, h) => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y });
    window.Element.prototype.getBoundingClientRect = function() {
      const y = window.__lpY;
      if (this.id === 'app') return R(0, 0, 390, 620);
      if (this.id === 'lpband') return R(0, y, 390, 53);
      if (this.id === 'oppPlate') return R(4, y + 1, 382, 24);
      if (this.id === 'myPlate') return R(4, y + 28, 382, 24);
      if (this.id === 'oppLp') return R(327, y + 1, 53, 24);
      if (this.id === 'myLp') return R(327, y + 28, 53, 24);
      return orig.call(this);
    };
    const ow = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'offsetWidth');
    const oh = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { configurable: true, get() {
      if (this.classList && this.classList.contains('fx3-lpchip')) return 62;
      return ow && ow.get ? ow.get.call(this) : 0; } });
    Object.defineProperty(window.HTMLElement.prototype, 'offsetHeight', { configurable: true, get() {
      if (this.classList && this.classList.contains('fx3-lpchip')) return 21;
      return oh && oh.get ? oh.get.call(this) : 0; } });
  })()`);
  const chipRect = (el) => {
    const cx = parseFloat(el.style.left), cy = parseFloat(el.style.top);
    return { x: cx - 31, y: cy - 10.5, w: 62, h: 21, right: cx + 31, bottom: cy + 10.5 };
  };
  const ovArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const rectOf = (id) => { const r = doc.getElementById(id).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const clearChips = () => doc.querySelectorAll('.fx3-lpchip').forEach(el => el.remove());

  for (const [label, lpY] of [['620h', 253], ['700h', 281]]) {
    ev(`window.__lpY = ${lpY}`);
    clearChips();
    // Opponent pays 1500 — the run38 case: the chip must sit in the
    // OPP plate and touch neither digit row.
    ev(`window.fxLpChip(1, 'pay', 1500, 0)`);
    let chip = doc.querySelector('.fx3-lpchip--pay');
    ok(!!chip && chip.textContent === '−1500' && chip.dataset.lpKind === 'pay' && chip.dataset.direction === 'inplate' &&
       chip.classList.contains('fx3-lpchip--inplate') && !chip.classList.contains('fx3-lpchip--down'),
      `F149i[${label}]: the opponent pay chip reads −1500 and is marked inplate (got ${chip ? chip.className + '/' + chip.dataset.direction : 'none'})`);
    {
      const c = chipRect(chip), op = rectOf('oppPlate'), my = rectOf('myLp'), opLp = rectOf('oppLp');
      ok(c.y >= op.y && c.y + c.h <= op.y + op.h && c.x >= op.x && c.x + c.w <= op.x + op.w,
        `F149j[${label}]: the chip sits fully inside its own (opponent) plate (chip y${c.y}..${c.y + c.h} vs plate y${op.y}..${op.y + op.h}, x${c.x}..${c.x + c.w})`);
      ok(ovArea(c, my) === 0 && ovArea(c, opLp) === 0,
        `F149k[${label}]: the chip overlaps NEITHER digit row (vs myLp ${ovArea(c, my)}px², vs oppLp ${ovArea(c, opLp)}px²)`);
      ok(Math.abs(c.x + c.w - (op.x + op.w - 100)) < 0.01,
        `F149k2[${label}]: the chip right edge is the numeral anchor (plate right − 100px, got ${c.x + c.w})`);
    }
    // I pay 1500 — the mirror case: the chip must sit in MY plate
    // and touch neither digit row either.
    ev(`window.fxLpChip(0, 'pay', 1500, 0)`);
    const chips = [...doc.querySelectorAll('.fx3-lpchip--pay')];
    ok(chips.length === 2, `F149l[${label}]: both seats can hold a chip at once (got ${chips.length})`);
    {
      const myChip = chips[1], c = chipRect(myChip), mp = rectOf('myPlate'), my = rectOf('myLp'), opLp = rectOf('oppLp');
      ok(c.y >= mp.y && c.y + c.h <= mp.y + mp.h,
        `F149l2[${label}]: my pay chip sits fully inside my plate (chip y${c.y}..${c.y + c.h} vs plate y${mp.y}..${mp.y + mp.h})`);
      ok(ovArea(c, my) === 0 && ovArea(c, opLp) === 0,
        `F149l3[${label}]: my chip overlaps NEITHER digit row (vs myLp ${ovArea(c, my)}px², vs oppLp ${ovArea(c, opLp)}px²)`);
    }
    // A second chip in the same batch steps LEFT, not down — the
    // two chips must not overlap each other or any digit row.
    clearChips();
    ev(`window.fxLpChip(1, 'pay', 1500, 0); window.fxLpChip(1, 'pay', 500, 1)`);
    {
      const cs = [...doc.querySelectorAll('.fx3-lpchip--pay')].map(chipRect);
      const my = rectOf('myLp'), opLp = rectOf('oppLp');
      ok(cs.length === 2 && ovArea(cs[0], cs[1]) === 0,
        `F149m[${label}]: stacked chips do not overlap each other (got ${cs.length} chips, overlap ${cs.length === 2 ? ovArea(cs[0], cs[1]) : 'n/a'}px²)`);
      ok(cs.every(c => ovArea(c, my) === 0 && ovArea(c, opLp) === 0),
        `F149m2[${label}]: stacked chips overlap NEITHER digit row`);
      ok(cs[1].x + cs[1].w < cs[0].x,
        `F149m3[${label}]: the second chip steps LEFT of the first (x ${cs[1].x}..${cs[1].x + cs[1].w} vs ${cs[0].x}..${cs[0].x + cs[0].w})`);
    }
    clearChips();
  }

  // Follow: the band moves mid-chip (the live probe's 620h ep2
  // case — the band moved 20px and a static chip stranded 21.5px
  // outside its plate). The chip must ride the plate down AND up.
  ev(`window.__lpY = 253`);
  clearChips();
  ev(`window.fxLpChip(1, 'pay', 1500, 0)`);
  {
    const chip = doc.querySelector('.fx3-lpchip--pay');
    ok(chip && parseFloat(chip.style.top) === 266, 'F149p: the chip is born centred on its plate (top ' + (chip && chip.style.top) + ', plate centre 266px)');
    ev(`window.__lpY = 275`);
    await sleep(250);
    ok(chip && parseFloat(chip.style.top) === 288,
      'F149p2: the band moves down 22px mid-chip and the chip follows (top ' + (chip && chip.style.top) + ', plate centre 288px)');
    {
      const c = chipRect(chip), op = rectOf('oppPlate'), my = rectOf('myLp'), opLp = rectOf('oppLp');
      ok(c.y >= op.y && c.y + c.h <= op.y + op.h,
        `F149p3: after following down, the chip is still fully inside its plate (chip y${c.y}..${c.y + c.h} vs plate y${op.y}..${op.y + op.h})`);
      ok(ovArea(c, my) === 0 && ovArea(c, opLp) === 0,
        `F149p4: after following down, the chip overlaps NEITHER digit row (vs myLp ${ovArea(c, my)}px², vs oppLp ${ovArea(c, opLp)}px²)`);
    }
    ev(`window.__lpY = 230`);
    await sleep(250);
    ok(chip && parseFloat(chip.style.top) === 243,
      'F149p5: the band moves up mid-chip and the chip follows up too (top ' + (chip && chip.style.top) + ', plate centre 243px)');
    ev(`window.__lpY = 253`);
    await sleep(250);
    ok(chip && parseFloat(chip.style.top) === 266,
      'F149p6: the chip returns to its birth seat when the band returns (top ' + (chip && chip.style.top) + ')');
  }
  clearChips();

  // Lifetime: the chip is killed at 2440 ms, like before.
  ev(`window.fxLpChip(1, 'pay', 1500, 0)`);
  ok(!!doc.querySelector('.fx3-lpchip--pay'), 'F149n: the chip is present at birth');
  await sleep(2700);
  ok(!doc.querySelector('.fx3-lpchip--pay'), 'F149n2: the chip is gone after its 2440 ms life');
  ok(!ev('__fx.error'), 'F149o: no FX error across the chip cases (got ' + ev('__fx.error') + ')');
  ev(`window.Element.prototype.getBoundingClientRect = window.__origGBCR;`);

  console.log(failures === 0 ? 'ALL FIXBU149 CHECKS PASSED' : failures + ' FIXBU149 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
