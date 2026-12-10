'use strict';
/* test-fixbu53.js — fix-bu150-53-1211 (run 38/39/40).
 *
 * BU-53: the SELECT_PLACE banner came up nameless on three paths:
 * (1) activating a hand spell/trap from the chain DOCK (run38:
 * 月の書 / 死者蘇生 / 帝王の烈旋; run40 reproduced twice) — the
 * place marker was only recorded on the action-sheet path;
 * (2) a tribute summon (run38 700 t=98 邪帝ガイウス) — the
 * SELECT_TRIBUTE in between cleared the summon marker;
 * (3) during a dock activation's placement the preview band kept
 * showing a different card (run39).
 *
 * The fix: the marker carries a kind ('summon' / 'activate'); the
 * dock's two answer paths record it for hand spell/trap exactly
 * like the sheet; placeMarkerSurvives() keeps a summon marker
 * through tribute/material selections (the place after them is
 * that monster's) but never keeps an activate marker through a
 * card selection (《死者蘇生》: the place after SELECT_CARD is the
 * revived monster's — naming the spell would be a wrong name);
 * uiPlace syncs the preview band to the placing card whenever the
 * identity is certain.
 *
 * jsdom drives the real dock (tray -> 発動する) and place prompt
 * through the __chain/__place seams; the live proof is the
 * Chromium probe (probe-bu150-53.js) at both heights.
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

// ---------- BU-53 source pins ----------
{
  ok(/function placeMarkerSurvives\(promptName, marker\)/.test(clientSrc) &&
     /if \(!placeMarkerSurvives\(prompt\.name, lastPlaceCard\)\) lastPlaceCard = null;/.test(clientSrc),
    'F53a: dispatchPrompt clears the marker only through placeMarkerSurvives');
  ok(/const markDockPlace = \(e\) => \{/.test(clientSrc) &&
     /markDockPlace\(prompt\.entries\[\+c\.dataset\.chain\]\);/.test(clientSrc) &&
     /markDockPlace\(prompt\.entries\[\+b\.dataset\.chainact\]\);/.test(clientSrc),
    'F53b: both dock answer paths (candidate tap and 発動する) record the marker');
  ok(/lastPlaceCard = \{ key, code: a\.code, kind: 'summon' \}/.test(clientSrc) &&
     /lastPlaceCard = \{ key, code: a\.code, kind: 'activate' \}/.test(clientSrc) &&
     /kind: 'activate' \}; \}/.test(clientSrc),
    'F53c: sheet summon/set, sheet hand activation and dock activation all tag the marker kind');
  ok(/if \(lastPlaceCard\) \{ const con0 = parseInt/.test(clientSrc) && /setPreview\(lastPlaceCard\.code/.test(clientSrc),
    'F53d: uiPlace syncs the preview band to the placing card');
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

  // Survival rule table.
  {
    const t = ev(`(function(){
      const s = window.__place.survives;
      const summon = { key: '0:2:1', code: 9748752, kind: 'summon' };
      const activate = { key: '0:2:0', code: 28958464, kind: 'activate' };
      return {
        summon_tribute: s('SELECT_TRIBUTE', summon),
        summon_card: s('SELECT_CARD', summon),
        summon_unselect: s('SELECT_UNSELECT_CARD', summon),
        summon_place: s('SELECT_PLACE', summon),
        summon_position: s('SELECT_POSITION', summon),
        summon_idle: s('SELECT_IDLECMD', summon),
        summon_chain: s('SELECT_CHAIN', summon),
        activate_card: s('SELECT_CARD', activate),
        activate_tribute: s('SELECT_TRIBUTE', activate),
        activate_place: s('SELECT_PLACE', activate),
        activate_idle: s('SELECT_IDLECMD', activate),
        none_card: s('SELECT_CARD', null),
      };
    })()`);
    ok(t.summon_tribute && t.summon_card && t.summon_unselect && t.summon_place && t.summon_position,
      `F53e: a summon marker survives tribute/materials and the placement questions (${JSON.stringify(t)})`);
    ok(!t.summon_idle && !t.summon_chain && !t.activate_idle,
      'F53f: idle/chain prompts clear the marker (no stale name reaches an unrelated placement)');
    ok(!t.activate_card && !t.activate_tribute && t.activate_place,
      'F53g: an activate marker never survives a card selection (死者蘇生 wrong-name guard)');
  }

  // Dock activation of a hand quick-play -> named banner + preview.
  {
    ev(`window.__chain.open(
      { name: 'SELECT_CHAIN', forced: false, entries: [{ code: 14087893, con: 0, loc: 0x02, seq: 0, desc: 0 }] },
      { chain: [{ code: 9748752, con: 1 }], solvingLink: 0 })`);
    await sleep(300);
    const yes = doc.querySelector('#chaintray .ct-yes');
    ok(!!yes, 'F53h: the chain tray offers チェーンする for the dock candidate');
    if (yes) yes.click();
    await sleep(300);
    const btn = doc.querySelector('#dock [data-chainact="0"]');
    ok(!!btn && doc.querySelector('#dock').className === 'on',
      'F53i: the dock opens with a 発動する button for 月の書');
    if (btn) btn.click();
    await sleep(100);
    const marker = ev(`window.__place.marker()`);
    ok(marker && marker.code === 14087893 && marker.kind === 'activate' && marker.key === '0:2:0',
      `F53j: dock 発動する records the activate marker (${JSON.stringify(marker)})`);
    ev(`window.__place.open({ name: 'SELECT_PLACE', player: 0, flag: (~0x1f00) >>> 0, count: 1 })`);
    const hint = doc.querySelector('#placehint').textContent;
    const pv = doc.querySelector('#preview .pv-name');
    ok(hint.includes('《月の書》を置く場所'),
      `F53k: the place banner names the dock-activated card (${hint.trim().slice(0, 40)})`);
    ok(pv && pv.textContent.trim() === '月の書',
      `F53l: the preview band agrees with the banner (${pv ? pv.textContent.trim() : 'none'})`);
  }

  // Tribute summon marker -> named banner + preview.
  {
    ev(`window.__place.setMarker({ key: '0:2:1', code: 9748752, kind: 'summon' });
        window.__place.open({ name: 'SELECT_PLACE', player: 0, flag: (~0x1f) >>> 0, count: 1 })`);
    const hint = doc.querySelector('#placehint').textContent;
    const pv = doc.querySelector('#preview .pv-name');
    ok(hint.includes('《邪帝ガイウス》を置く場所'),
      `F53m: the tribute summon place banner names the monster (${hint.trim().slice(0, 40)})`);
    ok(pv && pv.textContent.trim() === '邪帝ガイウス',
      `F53n: the preview band names the tribute monster (${pv ? pv.textContent.trim() : 'none'})`);
  }

  // No marker -> nameless banner (never a guessed/stale name).
  {
    ev(`window.__place.setMarker(null);
        window.__place.open({ name: 'SELECT_PLACE', player: 0, flag: (~0x1f) >>> 0, count: 1 })`);
    const hint = doc.querySelector('#placehint').textContent;
    ok(!hint.includes('《') && hint.includes('置く場所をタップしてください'),
      `F53o: with no marker the banner stays nameless (${hint.trim().slice(0, 40)})`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST FAIL', e); process.exit(1); });
