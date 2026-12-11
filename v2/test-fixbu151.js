'use strict';
/* test-fixbu151.js — fix-bu151-1212 (run41).
 *
 * BU-151: an effect placement banner named only the asking
 * effect (「賢瑞官カルダーン」の効果：置く場所…), never the card
 * being placed (墓守の罠, chosen in the grid a step earlier) —
 * and read as if the source itself were being placed. The
 * preview band did not show the placed card either.
 *
 * The fix: when a SELECT_CARD grid declares a place-purpose
 * (HINTMSG_SUMMON 508 / SPSUMMON 509 / SET 510 / TOFIELD 527 via
 * prompt.selectHint) and exactly one visible card is confirmed,
 * that card is recorded as an 'effect' place marker; uiPlace
 * then names both the asking effect and 《the placed card》, and
 * the existing preview sync shows the placed card. Any other
 * purpose, a multi-card selection, a hidden candidate, or no
 * hint records nothing — the banner keeps the source-only
 * wording rather than guess (a wrong name is worse than none).
 * The marker survives only the placement questions, so a stale
 * name cannot reach an unrelated placement.
 *
 * jsdom drives the real grid (__select) and place prompt
 * (__place); the live proof is the Chromium probe at both
 * heights.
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

const KALDAAN = 86605515;   // 賢瑞官カルダーン (asking effect)
const GRAVE_TRAP = 98715423; // 墓守の罠 (card being set)
const GAIUS = 9748752;       // 邪帝ガイウス (revival target stand-in)
const LOC = { DECK: 0x01, HAND: 0x02, MZONE: 0x04, SZONE: 0x08, GRAVE: 0x10 };

// ---------- BU-151 source pins ----------
{
  ok(/const PLACE_SELECT_HINTS = new Set\(\[508, 509, 510, 527\]\)/.test(clientSrc),
    'F151a: place-purpose hint set is exactly SUMMON/SPSUMMON/SET/TOFIELD');
  ok(/PLACE_SELECT_HINTS\.has\(prompt\.selectHint\)/.test(clientSrc) &&
     /kind: 'effect' \}/.test(clientSrc) &&
     /!selCardHidden\(c, prompt\)/.test(clientSrc),
    'F151b: grid confirm records the effect marker only for a visible single choice');
  ok(/lastPlaceCard\.kind === 'effect'\)\s*\n\s*title = contextText\(prompt\) \+ '《'/.test(clientSrc),
    'F151c: uiPlace names both the asking effect and the placed card for an effect marker');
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
  const ctx = { code: KALDAAN, con: 0, loc: LOC.MZONE, seq: 2, desc: 0 };
  const pickAndConfirm = async (prompt, cellIdx) => {
    ev(`window.__place.setMarker(null)`);
    window.__select.open(prompt);
    await sleep(50);
    const cells = [...doc.querySelectorAll('#sheet .gcard')];
    cells[cellIdx].click();
    await sleep(50);
    const btn = doc.querySelector('#grid-confirm');
    ok(btn && !btn.disabled, 'grid confirm is enabled after the pick (selection really registered)');
    btn.click();
    await sleep(50);
    return ev(`window.__place.marker()`);
  };

  // Survival: an effect marker lives only through the placement
  // questions (no stale name reaches an unrelated placement).
  {
    const t = ev(`(function(){
      const s = window.__place.survives;
      const eff = { key: '0:1:3', code: ${GRAVE_TRAP}, kind: 'effect' };
      return {
        place: s('SELECT_PLACE', eff), position: s('SELECT_POSITION', eff),
        card: s('SELECT_CARD', eff), chain: s('SELECT_CHAIN', eff),
        idle: s('SELECT_IDLECMD', eff), yesno: s('SELECT_YESNO', eff),
      };
    })()`);
    ok(t.place && t.position && !t.card && !t.chain && !t.idle && !t.yesno,
      `F151d: an effect marker survives only the placement questions (${JSON.stringify(t)})`);
  }

  // SPSUMMON purpose (死者蘇生型): the revival target is named,
  // never the spell.
  {
    const marker = await pickAndConfirm({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 1, max: 1,
      selectHint: 509, context: { code: 28958464, con: 0, loc: LOC.SZONE, seq: 0, desc: 0 },
      cards: [{ code: GAIUS, con: 0, loc: LOC.GRAVE, seq: 1, pos: 0xa }],
    }, 0);
    ok(marker && marker.code === GAIUS && marker.kind === 'effect',
      `F151h: an SPSUMMON-purpose grid records the revival target (${JSON.stringify(marker)})`);
  }

  // Non-place purpose (対象とする 551): no marker, no guessed name.
  {
    const marker = await pickAndConfirm({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 1, max: 1,
      selectHint: 551, context: ctx,
      cards: [{ code: GRAVE_TRAP, con: 0, loc: LOC.DECK, seq: 3, pos: 0xa }],
    }, 0);
    ok(marker === null,
      `F151i: a target-purpose grid records no marker (${JSON.stringify(marker)})`);
  }

  // No hint at all: purpose unprovable -> no marker.
  {
    const marker = await pickAndConfirm({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 1, max: 1,
      context: ctx,
      cards: [{ code: GRAVE_TRAP, con: 0, loc: LOC.DECK, seq: 3, pos: 0xa }],
    }, 0);
    ok(marker === null,
      `F151j: a hintless grid records no marker (${JSON.stringify(marker)})`);
  }

  // Multi-card selection: place order is not selection order.
  {
    ev(`window.__place.setMarker(null)`);
    window.__select.open({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 2, max: 2,
      selectHint: 510, context: ctx,
      cards: [
        { code: GRAVE_TRAP, con: 0, loc: LOC.DECK, seq: 3, pos: 0xa },
        { code: GAIUS, con: 0, loc: LOC.DECK, seq: 5, pos: 0xa },
      ],
    });
    await sleep(50);
    const cells = [...doc.querySelectorAll('#sheet .gcard')];
    cells[0].click(); await sleep(50);
    [...doc.querySelectorAll('#sheet .gcard')][1].click(); await sleep(50);
    doc.querySelector('#grid-confirm').click();
    await sleep(50);
    const marker = ev(`window.__place.marker()`);
    ok(marker === null,
      `F151k: a two-card set selection records no marker (${JSON.stringify(marker)})`);
  }

  // Hidden candidate (opponent deck): naming it would leak.
  {
    const marker = await pickAndConfirm({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 1, max: 1,
      selectHint: 510, context: ctx,
      cards: [{ code: GRAVE_TRAP, con: 1, loc: LOC.DECK, seq: 3, pos: 0xa }],
    }, 0);
    ok(marker === null,
      `F151l: a hidden candidate records no marker (${JSON.stringify(marker)})`);
  }

  // NOTE: this block runs last — it opens a place prompt and
  // leaves it unanswered, so placeCtx stays active and the next
  // finishPrompt would consume a freshly recorded marker in
  // clearInteraction. That is a rig artifact: in a real duel the
  // placement is answered (consuming its marker) before the next
  // selection is confirmed.
  // The run41 scene: カルダーン effect, grid「セットするカードを選択」
  // (hint 510), choose 墓守の罠 from the deck -> both names + preview.
  {
    const marker = await pickAndConfirm({
      name: 'SELECT_CARD', player: 0, cancelable: false, min: 1, max: 1,
      selectHint: 510, context: ctx,
      cards: [
        { code: GRAVE_TRAP, con: 0, loc: LOC.DECK, seq: 3, pos: 0xa },
        { code: GAIUS, con: 0, loc: LOC.DECK, seq: 5, pos: 0xa },
      ],
    }, 0);
    ok(marker && marker.code === GRAVE_TRAP && marker.kind === 'effect',
      `F151e: confirming a SET-purpose grid records the effect marker (${JSON.stringify(marker)})`);
    ev(`window.__place.open({ name: 'SELECT_PLACE', player: 0, flag: (~0x1f00) >>> 0, count: 1,
      context: { code: ${KALDAAN}, con: 0, loc: ${LOC.MZONE}, seq: 2, desc: 0 } })`);
    const hint = doc.querySelector('#placehint').textContent;
    const pv = doc.querySelector('#preview .pv-name');
    ok(hint.includes('「賢瑞官カルダーン」の効果：《墓守の罠》を置く場所'),
      `F151f: the banner names both the effect and the placed card (${hint.trim().slice(0, 50)})`);
    ok(pv && pv.textContent.trim() === '墓守の罠',
      `F151g: the preview band shows the placed card (${pv ? pv.textContent.trim() : 'none'})`);
  }


  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST FAIL', e); process.exit(1); });
