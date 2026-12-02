'use strict';
/* test-fixbu138.js — fix-bu138-1201 (run 30 follow-up, 2026-12-01),
 * SUPERSEDED in structure by fix-bu139-140-1202 (BU-139, 2026-12-02).
 *
 * BU-138 (original): in 毎回 mode the dock's note .respnote
 * ("『聞かない』設定は、応答モード「毎回」では効きません（「おまか
 * せ」で有効になります）") was squeezed by flex-shrink from 2 lines
 * (scrollHeight 54) to ~1 line (clientHeight 23 at 620h, ~28 at 700h)
 * whenever the dock was full (3 candidates), hiding the second line
 * with no cue that the note itself scrolls.
 *
 * BU-139 (2026-12-02) removed the respnote ROW itself: the row cost
 * 31px + 8px margin of dock height and pushed the first candidate's
 * 発動する button below the list's fold at 620h. The note's words did
 * NOT go away — they moved into the .sub below (merged with the パス
 * note), so the requirement ("the note's whole text must be readable
 * at first paint") is now met by the .sub: it is a fixed row
 * (flex:0 0 auto, #dock>.ttl,...,>.sub) that never shrinks, and the
 * merged wording is 2 lines (51 chars, ~39px). The old one-line
 * wording ("『聞かない』設定は毎回では効かず、おまかせで有効") is
 * gone with the row; the merged wording keeps its facts (inert in
 * 毎回) and adds the arrival of a new confirmation.
 *
 * This file now pins the MERGED design (the respnote element and its
 * CSS rule are gone, the text lives in .sub). The live proof is the
 * Chromium probe verify-bu139-140.js, which measures the .sub's
 * height and every button rect at real layout at 620h and 700h
 * (jsdom reports 0 sizes, so geometry can only be measured there).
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

// BU-139 merged wordings (the respnote's words now live in .sub).
const SUB_EVERY = 'パス＝この確認では発動しません。『聞かない』設定は毎回では効きません。新しい確認が来ることがあります。';
const SUB_AUTO = 'パス＝この確認では発動しません。チェーンが重なる・場面が変わると新しい確認が来ることがあります。';
const NOTE_OLD = '『聞かない』設定は、応答モード「毎回」では効きません（「おまかせ」で有効になります）';
const NOTE_ONELINE = '『聞かない』設定は毎回では効かず、おまかせで有効';

// ---------- BU-138 (merged design) source pins ----------
{
  ok(!/#dock>\.duelsection\.respnote\{/.test(html) && !/duelsection respnote/.test(clientSrc),
    'F138a: the respnote row and its CSS rule are gone (BU-139 merged it into .sub)');
  ok(/#dock>\.duelsection\{flex:0 1 auto;overflow-y:auto;max-height:110px;\}/.test(html),
    'F138b: the general .duelsection rule is unchanged (the 自動パス設定中 section still shrinks)');
  ok(clientSrc.includes(SUB_EVERY),
    'F138c: the merged 毎回 wording renders in .sub (note facts kept: inert in 毎回 + new confirmation arrives)');
  ok(clientSrc.includes(SUB_AUTO),
    'F138d: the shortened おまかせ wording renders in .sub (both BU-81 triggers kept)');
  ok(!clientSrc.includes(NOTE_OLD) && !clientSrc.includes(NOTE_ONELINE),
    'F138e: the old respnote wordings are gone (both the 2-line and the 1-line forms)');
  ok(/#dock>\.ttl,#dock>\.ctx,#dock>\.cause,#dock>\.row,#dock>\.sub\{flex:0 0 auto;\}/.test(html),
    'F138f: .sub is a fixed row (flex:0 0 auto) — the merged note can never be squeezed');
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
  ok(!!probe, 'F138g: probe found a long-effect candidate for the dock (setup)');
  if (!probe) { console.log(failures + ' FIXBU138 CHECK(S) FAILED'); process.exit(1); }
  const entries = [
    { code: probe.code, con: 0, loc: 16, seq: 0, desc: probe.code * 1048576 + probe.idx, mode: 0 },
    { code: 63542003, con: 0, loc: 2, seq: 0, desc: 63542003 * 1048576 + 1, mode: 0 },
    { code: 17484499, con: 1, loc: 16, seq: 0, desc: 17484499 * 1048576 + 2, mode: 0 },
  ];
  const chainFx = { name: 'SELECT_CHAIN', player: 0, forced: false,
    entries, context: null,
    trigger: { kind: 'phase', code: 0, con: 0, turn: 1, phase: 'MAIN1' }, retryCount: 0 };
  const chainState = { players: [{}, {}], chain: [{ code: 63542003, con: 1, loc: 4, seq: 0, desc: 0 }], turnCount: 1, turnPlayer: 1, phaseName: 'MAIN1', log: [] };

  // ---- 毎回 mode (resp 'on'): no respnote row; the note lives in .sub ----
  ev('fxSettings.resp = "on"');
  driveDock(window, chainFx, chainState);
  const dock = doc.querySelector('#dock');
  const note = doc.querySelector('#dock .duelsection.respnote');
  const sub = doc.querySelector('#dock .sub');
  const pill = doc.querySelector('#dock #dockmore');
  ok(!!dock && !!sub && !!pill, 'F138h: the dock, merged .sub and cue pill render in 毎回 mode (setup)');
  ok(!note, 'F138i: no respnote element renders in 毎回 mode (row removed by BU-139)');
  if (sub) {
    ok(sub.textContent.trim() === SUB_EVERY,
      'F138j: the .sub carries the merged 毎回 wording in full (' + sub.textContent.trim().length + ' chars)');
    // 2-line guard: at 12.5px in a ~370px content width a line holds
    // ~29 chars. 51 chars = 2 lines (measured 39px in the Chromium
    // probe); 3 lines would cost the dock the height BU-139 won back.
    ok(SUB_EVERY.length <= 58,
      'F138k: the merged wording stays on 2 lines (' + SUB_EVERY.length + ' chars)');
    const cs = window.getComputedStyle(sub);
    ok(cs.flexShrink === '0' && cs.flexGrow === '0',
      'F138l: the .sub does not shrink or grow (computed flex-shrink ' + cs.flexShrink + ', flex-grow ' + cs.flexGrow + ')');
    ok(sub.parentElement === dock,
      'F138m: the .sub is a direct child of #dock (in-flow, fixed row)');
  }
  if (pill) {
    const cands = doc.querySelector('#dock .cands');
    ok(!!cands && (pill.compareDocumentPosition(cands) & window.Node.DOCUMENT_POSITION_PRECEDING) !== 0,
      'F138n: the cue pill still sits after the candidate list (BU-136 intact)');
    ok(pill.parentElement === dock,
      'F138o: the cue pill is still a direct child of #dock (BU-136 intact)');
  }
  const disbtns = [...doc.querySelectorAll('#dock .disbtn')];
  ok(disbtns.length === 0, 'F138p: no 聞かない buttons render in 毎回 mode (got ' + disbtns.length + ')');
  // BU-134 / BU-135 non-regression (spot checks; full behaviour is
  // pinned by test-fixbu134 / test-fixbu135).
  const fx = doc.querySelector('#dock .cand .fxline');
  ok(!!fx && fx.className.includes('fxline'),
    'F138q: the candidate effect line renders (BU-134 intact)');
  const arts = [...doc.querySelectorAll('#dock .cand .causeart')];
  ok(arts.length === 3 && arts.every(a => { const cs = window.getComputedStyle(a); return cs.width === '38px' && cs.height === '52px'; }),
    'F138r: candidate thumbnails are still 38x52 (BU-135 intact, ' + arts.length + '/3)');
  ok(!!doc.getElementById('chain-pass'), 'F138s: パス stays rendered');
  const pass = doc.getElementById('chain-pass');
  if (pass) pass.click();
  await sleep(100);

  // ---- おまかせ mode: no respnote, disbtns render, shortened sub ----
  ev('fxSettings.resp = "auto"');
  driveDock(window, chainFx, chainState);
  ok(!doc.querySelector('#dock .duelsection.respnote'),
    'F138t: おまかせ mode renders no respnote');
  const sub2 = doc.querySelector('#dock .sub');
  ok(!!sub2 && sub2.textContent.trim() === SUB_AUTO,
    'F138u: おまかせ .sub is the shortened wording (' + (sub2 ? sub2.textContent.trim().length : -1) + ' chars, 2 lines)');
  const disbtns2 = [...doc.querySelectorAll('#dock .disbtn')];
  ok(disbtns2.length > 0, 'F138v: the 聞かない buttons render in おまかせ mode (' + disbtns2.length + ')');
  ok(!ev('__fx.error'), 'F138w: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU138 CHECKS PASSED' : failures + ' FIXBU138 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
