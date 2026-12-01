'use strict';
/* test-fixbu138.js — fix-bu138-1201 (run 30 follow-up, 2026-12-01).
 *
 * BU-138: in 毎回 mode the dock's note .respnote ("『聞かない』設定
 * は、応答モード「毎回」では効きません（「おまかせ」で有効になり
 * ます）") was squeezed by flex-shrink from 2 lines (scrollHeight 54)
 * to ~1 line (clientHeight 23 at 620h, ~28 at 700h) whenever the dock
 * was full (3 candidates), hiding the second line with no cue that
 * the note itself scrolls (run 30 / fix-bu136-137-1201 probe).
 *
 * Requirement: the note's whole text must be readable at first paint
 * (BU-134b's rule: if there is more, there must be a cue — here the
 * note is short enough that it should simply all show), without
 * hiding the first candidate's action buttons.
 *
 * Adopted (measured, not assumed):
 * - (a) the note stops shrinking: #dock>.duelsection.respnote gets
 *   flex:0 0 auto (scoped to .respnote only — the 自動パス設定中
 *   .duelsection keeps flex:0 1 auto and its internal scroll).
 *   On its own this costs .cands ~31px at 620h and ~26px at 700h.
 *   At 620h the first candidate's button is already below the fold
 *   (no change), but at 700h it went from 35/48px visible (label
 *   readable) to a 9px sliver (label hidden) — a real regression,
 *   so (a) alone was rejected after measuring it.
 * - (c) the note text is shortened to one line, keeping both facts:
 *   "『聞かない』設定は毎回では効かず、おまかせで有効" (24 chars,
 *   ~300px in a ~350px content width, so it cannot wrap). The old
 *   wording's facts are all kept (subject, inert in 毎回, effective
 *   in おまかせ); only "応答モード" and the polite form are dropped.
 * - the one-line note is tightened slightly (line-height 1.5,
 *   padding 5px) so it costs 31px total instead of 36px: at 700h
 *   .cands is 204 vs the 205 baseline and the first candidate's
 *   button stays 34/48px visible with its label fully readable
 *   (baseline 35/48px); at 620h .cands is 124 vs 130 and the button
 *   is below the fold exactly as in the baseline.
 * Rejected: (b) a cue on the note row itself — the row is ~23-31px
 * tall, so any cue would cover the very line it should protect.
 * Shortening the text without (a) — flex-shrink would still squeeze
 * the 1-line note to ~8px (measured reasoning: the squeeze is
 * proportional to flex-basis, so a shorter note loses most of its
 * height too).
 *
 * Pinned by source + jsdom behaviour below (a real dock driven
 * through window.__chain, the test-layoutfix3 K4 method, in both
 * modes); the live proof is the Chromium probe verify-bu138.js,
 * which measures the note's scrollH/clientH and every button rect
 * at real layout at 620h and 700h (jsdom reports 0 sizes, so
 * geometry can only be measured there).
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

const NOTE_TEXT = '『聞かない』設定は毎回では効かず、おまかせで有効';
const NOTE_OLD = '『聞かない』設定は、応答モード「毎回」では効きません（「おまかせ」で有効になります）';

// ---------- BU-138 source pins ----------
{
  ok(/#dock>\.duelsection\.respnote\{flex:0 0 auto;line-height:1\.5;padding:5px 9px;\}/.test(html),
    'F138a: the respnote has its own no-shrink rule (flex:0 0 auto, tightened metrics)');
  ok(/#dock>\.duelsection\{flex:0 1 auto;overflow-y:auto;max-height:110px;\}/.test(html),
    'F138b: the general .duelsection rule is unchanged (the 自動パス設定中 section still shrinks)');
  ok(clientSrc.includes("'<div class=\"duelsection respnote\">" + NOTE_TEXT + '</div>'),
    'F138c: the respnote renders the one-line wording (both facts kept)');
  ok(!clientSrc.includes(NOTE_OLD),
    'F138d: the old two-line wording is gone');
  ok(!clientSrc.includes("'<div class=\"duelsection respnote\">『聞かない』設定は、応答モード"),
    'F138e: no other respnote wording with the long form remains');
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
  ok(!!probe, 'F138f: probe found a long-effect candidate for the dock (setup)');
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

  // ---- 毎回 mode (resp 'on'): the respnote shows, one line, no shrink ----
  ev('fxSettings.resp = "on"');
  driveDock(window, chainFx, chainState);
  const dock = doc.querySelector('#dock');
  const note = doc.querySelector('#dock .duelsection.respnote');
  const pill = doc.querySelector('#dock #dockmore');
  ok(!!dock && !!note && !!pill, 'F138g: the dock, respnote and cue pill render in 毎回 mode (setup)');
  if (note) {
    ok(note.textContent.trim() === NOTE_TEXT,
      'F138h: the respnote text is the one-line wording (' + note.textContent.trim().length + ' chars)');
    // The one-line guard: at 12.5px in a ~350px content width a line
    // holds ~28 chars. Longer text would wrap to a second line and
    // the note would cost the dock the height this fix gives back.
    ok(NOTE_TEXT.length <= 26 && !NOTE_TEXT.includes('\n') && !NOTE_TEXT.includes('（'),
      'F138i: the wording fits one line (24 chars, no parenthetical second clause)');
    const cs = window.getComputedStyle(note);
    ok(cs.flexShrink === '0' && cs.flexGrow === '0',
      'F138j: the respnote does not shrink or grow (computed flex-shrink ' + cs.flexShrink + ', flex-grow ' + cs.flexGrow + ')');
    ok(note.parentElement === dock,
      'F138k: the respnote is a direct child of #dock (in-flow, in the squeezed column)');
  }
  if (pill && note) {
    ok(pill.previousElementSibling === note,
      'F138l: the cue pill still sits after the respnote (BU-136 intact)');
    ok(pill.parentElement === dock,
      'F138m: the cue pill is still a direct child of #dock (BU-136 intact)');
  }
  const disbtns = [...doc.querySelectorAll('#dock .disbtn')];
  ok(disbtns.length === 0, 'F138n: no 聞かない buttons render in 毎回 mode (got ' + disbtns.length + ')');
  // BU-134 / BU-135 non-regression (spot checks; full behaviour is
  // pinned by test-fixbu134 / test-fixbu135).
  const fx = doc.querySelector('#dock .cand .fxline');
  ok(!!fx && fx.className.includes('fxline'),
    'F138o: the candidate effect line renders (BU-134 intact)');
  const arts = [...doc.querySelectorAll('#dock .cand .causeart')];
  ok(arts.length === 3 && arts.every(a => { const cs = window.getComputedStyle(a); return cs.width === '38px' && cs.height === '52px'; }),
    'F138p: candidate thumbnails are still 38x52 (BU-135 intact, ' + arts.length + '/3)');
  ok(!!doc.getElementById('chain-pass'), 'F138q: パス stays rendered');
  const pass = doc.getElementById('chain-pass');
  if (pass) pass.click();
  await sleep(100);

  // ---- おまかせ mode: no respnote, disbtns render (unchanged) ----
  ev('fxSettings.resp = "auto"');
  driveDock(window, chainFx, chainState);
  ok(!doc.querySelector('#dock .duelsection.respnote'),
    'F138r: おまかせ mode renders no respnote');
  const disbtns2 = [...doc.querySelectorAll('#dock .disbtn')];
  ok(disbtns2.length > 0, 'F138s: the 聞かない buttons render in おまかせ mode (' + disbtns2.length + ')');
  // The dismissed-section keeps its shrinkable rule: it is a plain
  // .duelsection (no .respnote), so the general rule still applies.
  ok(!/#dock>\.duelsection\.respnote\{[^}]*flex:0 1/.test(html),
    'F138t: the respnote rule never re-enables shrinking');
  ok(!ev('__fx.error'), 'F138u: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU138 CHECKS PASSED' : failures + ' FIXBU138 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.log('ERROR', e && e.stack || e); process.exit(1); });
