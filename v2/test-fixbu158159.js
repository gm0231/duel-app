'use strict';
/* test-fixbu158159.js — fix-bu158-159-1226 (run55, 2026-12-26).
 *
 * BU-158: the hand sheet was silent for hand-activatable effects
 * whose condition is a field/grave/hand STATE outside the old
 * handTargetReason buckets (《教導の騎士フルルドリス》① needs an
 * EX-summoned monster on the field — the sheet showed only the
 * normal-summon row). handConditionReason adds every reason
 * mechanically certain from the live state; the census below
 * pins the whole pool: 101 hand-candidate cards, 71 state a
 * reason in the blocked state, 30 stay silent (placed spells
 * whose ① is the placement itself, deck-search / no-condition
 * spells, deck-dependent fusion material — deck contents are
 * not live-known, so no reason is guessed).
 *
 * BU-159: at 390x620 with a cause row, the first candidate's
 * suppression row sat entirely below the candidate list's fold
 * (cands 186/250, disrow visible 0). fitDockDisrow compresses
 * only when the row crosses the fold (effect frame to ~2 lines,
 * arts, padding trims; deeper frame compression last), and
 * gives the height back when the cue collapses. 700h / no cause
 * row are untouched (Chromium probe; jsdom has no layout, so
 * the pure plan is pinned here).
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

// the 30 census-silent cards (see header): placed spells,
// deck-search / no-condition spells, deck-dependent material
const SILENT = [1353770, 4398189, 6498706, 10719350, 12171659, 12923641,
  14108995, 32807846, 34771947, 35569555, 35726888, 45223540, 54031490,
  55144522, 56433456, 57103969, 57554544, 60600126, 61466310, 62411811,
  63031396, 63899196, 64491754, 71593652, 72345736, 73628505, 75493362,
  81439173, 94886282, 96363153];

// ---------- source pins ----------
{
  ok(/function handConditionReason\(code, body, st\)/.test(clientSrc) &&
     /const condReason = handConditionReason\(code, body, st\);/.test(clientSrc),
    'F158a: handTargetReason consults handConditionReason before the zone checks');
  ok(/効果を発動' \+ \(hNums \? '（' \+ hNums \+ '）' : ''\)/.test(clientSrc),
    'F158b: the greyed row names the blocked effect number(s)');
  ok(/function fitDockDisrow\(\)/.test(clientSrc) &&
     /fitDockDisrow\(\); \/\/ BU-159/.test(clientSrc),
    'F159a: the dock draw fits the suppression row inside the fold');
  ok(/document\.fonts\.ready\.then/.test(clientSrc),
    'F159b: the fit re-runs when fonts land (first-paint wrap over-compresses)');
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

function mkState(code, over) {
  const P = () => ({ hand: [], mzone: [null, null, null, null, null, null, null],
    szone: [null, null, null, null, null, null], grave: [], lp: 8000 });
  const st = { players: [P(), P()], turnPlayer: 0, phaseName: 'MAIN1' };
  st.players[0].hand = [{ code }];
  if (over) over(st);
  return st;
}

(async () => {
  const window = await boot();
  const pc = window.__poolcov;
  ok(!!pc, 'boot: __poolcov exposed');

  // ---------- BU-158 census ----------
  {
    let cand = 0, reasoned = 0;
    const silent = [];
    for (const codeS of Object.keys(data.cards)) {
      const code = +codeS;
      if (!pc.handCandidates(code).length) continue;
      cand++;
      if (pc.handTargetReason(code, mkState(code))) reasoned++;
      else silent.push(code);
    }
    ok(cand === 101, 'F158c: 101 pool cards carry a hand-activatable candidate (got ' + cand + ')');
    ok(reasoned === 71, 'F158d: 71 state a reason in the blocked state (got ' + reasoned + ')');
    ok(JSON.stringify(silent.sort((a, b) => a - b)) === JSON.stringify([...SILENT].sort((a, b) => a - b)),
      'F158e: the 30 silent cards are exactly the enumerated non-derivable set (got ' + silent.join(',') + ')');
  }

  // ---------- BU-158 named cases ----------
  const FLEUR = 69680031, FLEUR2 = 73355772, ECCLESIA = 60303688;
  const VEILER = 97268402, CROW = 24508238, ANDAL = 90582719;
  const exReason = 'EXデッキから特殊召喚されたモンスターがフィールドにいません';
  ok(pc.handTargetReason(FLEUR, mkState(FLEUR)) === exReason, 'F158f: フルルドリス① empty field states the EX condition');
  ok(pc.handTargetReason(FLEUR2, mkState(FLEUR2)) === exReason, 'F158g: 雷霆フルルドリス① likewise');
  ok(pc.handTargetReason(ECCLESIA, mkState(ECCLESIA, st => { st.players[1].mzone[1] = { code: ANDAL, pos: 1 }; })) === exReason,
    'F158h: エクレシア① with only a main-deck monster opposite still states it');
  ok(pc.handTargetReason(VEILER, mkState(VEILER, st => { st.players[1].mzone[1] = { code: ANDAL, pos: 1 }; })) === '相手メインフェイズにしか発動できません',
    'F158i: ヴェーラー① on the own turn states the phase window');
  ok(pc.handTargetReason(CROW, mkState(CROW)) === '相手の墓地にカードがありません',
    'F158j: D.D.クロウ① with an empty opposing grave states the target');
  // satisfied conditions stay silent (no false reason)
  const FUSION = Object.keys(data.cards).map(Number).find(c => (data.cards[c].type & 0x40) && (data.cards[c].type & 0x1));
  ok(pc.handTargetReason(FLEUR, mkState(FLEUR, st => { st.players[1].mzone[1] = { code: FUSION, pos: 1 }; })) === null,
    'F158k: an EX-type monster on the field silences the EX reason (summon origin untracked)');
  ok(pc.handTargetReason(CROW, mkState(CROW, st => { st.players[1].grave = [ANDAL]; })) === null,
    'F158l: a card in the opposing grave silences the クロウ reason');
  // race alternation: いいつたえ① accepts 魔法使い族 alone
  const IIT = 99289828;
  const SPELLCASTER = Object.keys(data.cards).map(Number).find(c => (data.cards[c].type & 0x1) && (data.cards[c].race & 0x2));
  ok(pc.handTargetReason(IIT, mkState(IIT, st => { st.players[0].mzone[0] = { code: SPELLCASTER, pos: 1 }; })) === null,
    'F158m: 幻想魔族か魔法使い族 accepts 魔法使い族 alone (alternation, no false reason)');

  // ---------- BU-159 pure plan ----------
  const plan = pc.dockDisFitPlan;
  ok(typeof plan === 'function', 'F159c: dockDisFitPlan exported');
  {
    const p = plan(52, { fx: 16, cause: 20, head: 14, misc: 22, fxDeep: 24 });
    ok(p.fx === 16 && p.cause === 20 && p.head === 14 && p.misc === 2,
      'F159d: run55 overflow 52 compresses frame-to-2-lines, arts, then trims (got ' + JSON.stringify(p) + ')');
    const p2 = plan(0, { fx: 16, cause: 20, head: 14, misc: 22, fxDeep: 24 });
    ok(p2.fx === 0 && p2.cause === 0 && p2.head === 0 && p2.misc === 0,
      'F159e: no overflow (700h / no cause row) compresses nothing');
    const p3 = plan(200, { fx: 16, cause: 20, head: 14, misc: 22, fxDeep: 24 });
    ok(p3.fx === 40 && p3.misc === 22,
      'F159f: deep frame compression is the last resort, after the trims');
  }

  console.log(failures ? ('FAILURES: ' + failures) : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
