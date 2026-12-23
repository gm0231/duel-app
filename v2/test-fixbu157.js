'use strict';
/* test-fixbu157.js — fix-bu157-1224 (run53, 2026-12-24).
 *
 * BU-157: at 390x620 the Kumongous action sheet's three greyed
 * reason rows (通常召喚・セット / 特殊召喚① / 特殊召喚②) ran past
 * the fold — ②'s reason sat under the 「まだ下に続きがあります」
 * cue (Chromium-measured: art band 149px, last row bottom 596,
 * cue top 530, cancel top 564), so the sheet opened answering
 * only part of "why can't I use this".
 *
 * Fix: fitActionSheetArt shrinks the art band by exactly the
 * overflow (floor 70px, the fitInfoPop floor) when — and only
 * when — the last greyed row would cross the cue/cancel
 * boundary. Measured cases pinned below: 620 three rows ->
 * 149-70=79px; the same sheet at 700 (last row bottom 597,
 * boundary 606) and a fitting two-row geometry keep the full
 * band. The live proof is the Chromium probe (620/700 full
 * screens); jsdom has no layout, so the DOM cases stub rects
 * with the measured geometry.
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

const KUMOGUS = 29726552, ANDAL = 90582719;
const LOC = { HAND: 0x02 };

// ---------- source pins ----------
{
  ok(/function fitActionSheetArt\(\)/.test(clientSrc) &&
     /fitActionSheetArt\(\);\n  \/\/ BU-134b/.test(clientSrc),
    'F157a: openActionSheet fits the art band before first paint (before the cue sizing)');
  ok(/querySelectorAll\('\.optbtn\.disabled'\)/.test(clientSrc) &&
     /moreBelow \? 38 : 4/.test(clientSrc),
    'F157b: the fit keys on the last greyed row vs the cue/cancel boundary (38px cue seat + gap)');
  const art = html.match(/#sheet \.actart\{[^}]*\}/);
  ok(!!art && /height:min\(150px,24dvh\)/.test(art[0]),
    'F157c: the stylesheet band is untouched (min(150px,24dvh)) — shrink is inline, per-sheet only');
  const info = html.match(/#sheet \.infoart\{[^}]*\}/);
  ok(!!info && /height:min\(400px,60dvh\)/.test(info[0]),
    'F157d: the detail sheet art (.infoart) is out of scope and unchanged');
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

const empty7 = () => [null, null, null, null, null, null, null];
function mkState({ hand = [], ownM = [], oppM = [] } = {}) {
  const P = (h, mz) => ({
    lp: 8000, hand: h, mzone: mz, szone: [null, null, null, null, null, null],
    grave: [], removed: [], extra: [], deckCount: 35, extraCount: 0,
  });
  const own = empty7(), opp = empty7();
  ownM.forEach((c, i) => { own[i] = c; });
  oppM.forEach((c, i) => { opp[i] = c; });
  return {
    players: [P(hand, own), P([], opp)],
    turnCount: 3, turnPlayer: 0, phaseName: 'MAIN1', winner: null, log: [], chain: [],
  };
}
const mon = (code) => ({ code, pos: 1 });
function idlePrompt({ summon = [], spsummon = [] } = {}) {
  return {
    name: 'SELECT_IDLECMD', player: 0, summon, spsummon, repos: [], mset: [], sset: [],
    activate: [], toBP: true, toEP: true, canShuffle: false,
  };
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const fitH = window.__cmd.artFitHeight;

  // ---------- pure height rule (measured geometry) ----------
  ok(fitH(149, 596, 526) === 79,
    `F157e: 620 three rows — shrink by the 70px overflow + gap (149 -> ${fitH(149, 596, 526)})`);
  ok(fitH(150, 597, 606) === 150,
    'F157f: 700 three rows already fit — band untouched');
  ok(fitH(149, 507, 526) === 149,
    'F157g: fitting two-row geometry at 620 — band untouched');
  ok(fitH(149, 900, 526) === 70,
    'F157h: extreme overflow stops at the 70px floor');
  ok(fitH(60, 900, 526) === 60,
    'F157i: an already-short band never grows to the floor');

  // ---------- DOM fit with stubbed measured rects ----------
  const stubRect = (el, top, height) => {
    el.getBoundingClientRect = () => ({
      top, bottom: top + height, height, left: 12, right: 378, width: 366, x: 12, y: top,
    });
  };
  const stubSheet = ({ artH, rowBottoms, cancelTop, scrollHeight, clientHeight }) => {
    const sheet = doc.querySelector('#sheet');
    const art = sheet.querySelector('.actart');
    const rows = [...sheet.querySelectorAll('.optbtn.disabled')];
    stubRect(art, 211, artH);
    rows.forEach((r, i) => stubRect(r, rowBottoms[i] - 68, 68));
    stubRect(sheet.querySelector('#sheet-cancel'), cancelTop, 46);
    Object.defineProperty(sheet, 'scrollHeight', { value: scrollHeight, configurable: true });
    Object.defineProperty(sheet, 'clientHeight', { value: clientHeight, configurable: true });
    art.style.height = '';
    return art;
  };

  {
    // BU-157 scene: no action offered, three greyed rows.
    const st = mkState({ hand: [{ code: KUMOGUS }] });
    window.__cmd.open(idlePrompt(), st);
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const rows = [...doc.querySelectorAll('#sheet .optbtn.disabled')].map(b => b.textContent);
    ok(rows.length === 3 && rows[2].startsWith('特殊召喚②'),
      `F157j: the sheet carries the three greyed rows (rows=${JSON.stringify(rows)})`);
    const art = stubSheet({ artH: 149, rowBottoms: [453, 524, 596], cancelTop: 564, scrollHeight: 814, clientHeight: 534 });
    const h = window.__cmd.fitArt();
    ok(h === 79 && art.style.height === '79px',
      `F157k: 620 geometry shrinks the band inline to 79px (h=${h}, style=${art.style.height})`);
    // Same sheet, 700 geometry: rows fit, band must not shrink.
    const art2 = stubSheet({ artH: 150, rowBottoms: [453, 524, 597], cancelTop: 644, scrollHeight: 815, clientHeight: 614 });
    const h2 = window.__cmd.fitArt();
    ok(h2 === 150 && art2.style.height === '',
      `F157l: 700 geometry leaves the band at full height (h=${h2}, style="${art2.style.height}")`);
    // Fitting rows at 620 (own-full two-row geometry): no shrink.
    const art3 = stubSheet({ artH: 149, rowBottoms: [435, 507, 507], cancelTop: 564, scrollHeight: 725, clientHeight: 534 });
    const h3 = window.__cmd.fitArt();
    ok(h3 === 149 && art3.style.height === '',
      `F157m: fitting rows at 620 leave the band alone (h=${h3}, style="${art3.style.height}")`);
  }
  {
    // Offered procedure (BU-154 button, no greyed rows): the fit
    // must not touch the band even if content overflows below.
    const st = mkState({ hand: [{ code: KUMOGUS }], oppM: [mon(ANDAL)] });
    const dup = [0, 1].map(() => ({ code: KUMOGUS, con: 0, loc: LOC.HAND, seq: 0 }));
    window.__cmd.open(idlePrompt({ spsummon: dup }), st);
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const art = doc.querySelector('#sheet .actart');
    ok(!!art && doc.querySelectorAll('#sheet .optbtn.disabled').length === 0,
      'F157n: offered-procedure sheet has art and no greyed rows');
    stubRect(art, 211, 149);
    stubRect(doc.querySelector('#sheet-cancel'), 564, 46);
    const sheet = doc.querySelector('#sheet');
    Object.defineProperty(sheet, 'scrollHeight', { value: 814, configurable: true });
    Object.defineProperty(sheet, 'clientHeight', { value: 534, configurable: true });
    art.style.height = '';
    const h = window.__cmd.fitArt();
    ok(h === null && art.style.height === '',
      `F157o: no greyed rows -> fit is a no-op (h=${h}, style="${art.style.height}")`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
