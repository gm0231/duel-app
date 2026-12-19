'use strict';
/* test-fixbu154.js — fix-bu154-1220 (run49, 2026-12-20).
 *
 * BU-154: 《粘糸壊獣クモグス》 in hand listed 「特殊召喚」 twice in
 * its action sheet — two identical buttons whose destinations
 * (① opponent's field after releasing their monster / ② own
 * field) could not be told apart before pressing.
 *
 * Mechanism (measured on the real core, probe/order-check.js +
 * order-matrix.js): SELECT_IDLECMD spsummon entries carry no
 * desc, and the two entries do NOT execute different procedures.
 * Whichever index is answered, the core runs one procedure
 * chosen by board state — ② when a face-up 「壊獣」 sits on the
 * opponent's field, otherwise ①; no entry is listed when the
 * opponent's field is empty or the own monster zone is full.
 * Labelling the pair ①/② would therefore be a fabrication.
 *
 * Fix: uiCmd dedupes identical-label actions for one card
 * instance. For the Kaiju shape (derived from the card's own
 * numbered segments, not a per-card table) the single remaining
 * button names the outcome that will actually happen, picked by
 * the live board. A duplicate group the derivation cannot pin
 * keeps both buttons with ordinal suffixes. Single actions are
 * untouched. Pool scan: Kumongous is the only card registering
 * two summon procedures (aux.AddKaijuProcedure).
 *
 * jsdom drives the real uiCmd (__cmd) against synthetic states;
 * the live proof is the Chromium probe at both heights.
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

const KUMOGUS = 29726552; // 粘糸壊獣クモグス
const ANDAL = 90582719;   // 剣闘獣アンダル (vanilla stand-in)
const LOC = { HAND: 0x02, MZONE: 0x04 };
const POS_FU_ATK = 0x1, POS_FD_DEF = 0x8;

// ---------- BU-154 source pins ----------
{
  ok(/function dedupeCmdActions\(state\)/.test(clientSrc) && /dedupeCmdActions\(state\);\s*\n\s*render\(state\);/.test(clientSrc),
    'F154a: uiCmd dedupes identical-label actions before rendering');
  ok(/verb: lab0/.test(clientSrc) &&
     /a\.verb === '特殊召喚'/.test(clientSrc) && !/a\.label === '特殊召喚'/.test(clientSrc),
    'F154b: actions keep their base verb; place-marker checks read verb, not the display label');
  ok(/const SET_KAIJU = 0xd3/.test(clientSrc) &&
     /相手フィールドに「壊獣」/.test(clientSrc) &&
     /相手のモンスターをリリースして相手フィールドへ/.test(clientSrc) &&
     /自分フィールドへ/.test(clientSrc),
    'F154c: outcome derivation reads the card segments + SET_KAIJU, no per-card table');
  ok(/（' \+ \(i \+ 1\) \+ 'つ目）/.test(clientSrc),
    'F154d: an unpinnable duplicate group keeps both buttons with ordinal suffixes');
  // Pool census: only Kumongous registers two summon procedures.
  let multi = [];
  for (const [k, src] of Object.entries(data.scripts)) {
    if (!/^c\d+\.lua$/.test(k)) continue;
    let total = (src.match(/EFFECT_SPSUMMON_PROC/g) || []).length;
    for (const h of ['AddKaijuProcedure', 'AddLavaProcedure', 'AddXyzProcedure', 'AddSynchroProcedure',
                     'AddFusionProcedure', 'AddLinkProcedure', 'AddRitualProcedure', 'AddPendulumProcedure']) {
      const n = (src.match(new RegExp(h, 'g')) || []).length;
      total += (h === 'AddKaijuProcedure' ? 2 : 1) * n;
    }
    if (total >= 2) multi.push(+k.slice(1, -4));
  }
  ok(multi.length === 1 && multi[0] === KUMOGUS,
    `F154e: pool census — only Kumongous can list duplicate spsummon entries (${JSON.stringify(multi)})`);
  const segs = data.texts[KUMOGUS].text;
  ok(segs.includes('①：このカードは相手フィールドのモンスター１体をリリースし、手札から相手フィールドに攻撃表示で特殊召喚できる。') &&
     segs.includes('②：相手フィールドに「壊獣」モンスターが存在する場合、このカードは手札から攻撃表示で特殊召喚できる。'),
    'F154f: Kumongous printed ①/② match the derivation patterns (data.json)');
  ok((data.cards[KUMOGUS].setcodes || []).includes(0xd3),
    'F154g: Kumongous carries SET_KAIJU (0xd3) in data.json');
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

function mkState(oppMzone) {
  const P = (hand, mzone) => ({
    lp: 8000, hand, mzone, szone: [null, null, null, null, null, null],
    grave: [], removed: [], extra: [], deckCount: 35, extraCount: 0,
  });
  const empty7 = () => [null, null, null, null, null, null, null];
  const opp = empty7();
  oppMzone.forEach((c, i) => { opp[i] = c; });
  return {
    players: [P([{ code: KUMOGUS }], empty7()), P([], opp)],
    turnCount: 3, turnPlayer: 0, phaseName: 'MAIN1', winner: null, log: [], chain: [],
  };
}
function idlePrompt(spsummon) {
  return {
    name: 'SELECT_IDLECMD', player: 0, summon: [], spsummon, repos: [], mset: [], sset: [],
    activate: [], toBP: true, toEP: true, canShuffle: false,
  };
}
const dupEntries = () => [0, 1].map(() => ({ code: KUMOGUS, con: 0, loc: LOC.HAND, seq: 0 }));

(async () => {
  const window = await boot();
  const doc = window.document;

  // ① state: opponent monster, no Kaiju -> one button naming ①.
  {
    window.__cmd.open(idlePrompt(dupEntries()),
      mkState([{ code: ANDAL, pos: POS_FU_ATK }]));
    const acts = window.__cmd.actions('0:' + LOC.HAND + ':0');
    ok(acts.length === 1 && acts[0].label === '特殊召喚①：相手のモンスターをリリースして相手フィールドへ',
      `F154h: no opposing Kaiju -> single ① button (${JSON.stringify(acts)})`);
  }

  // ② state: face-up Kaiju on opponent's field -> one button naming ②.
  {
    window.__cmd.open(idlePrompt(dupEntries()),
      mkState([{ code: KUMOGUS, pos: POS_FU_ATK }, { code: ANDAL, pos: POS_FU_ATK }]));
    const acts = window.__cmd.actions('0:' + LOC.HAND + ':0');
    ok(acts.length === 1 && acts[0].label === '特殊召喚②：自分フィールドへ',
      `F154i: face-up opposing Kaiju -> single ② button (${JSON.stringify(acts)})`);
    // The sheet itself shows exactly that one button.
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const btns = [...doc.querySelectorAll('#sheet .optbtn[data-action-idx]')].map(b => b.textContent);
    ok(btns.length === 1 && btns[0] === '特殊召喚②：自分フィールドへ',
      `F154j: action sheet renders the single derived button (${JSON.stringify(btns)})`);
  }

  // Face-down opposing Kaiju does not satisfy ② -> ① button.
  {
    window.__cmd.open(idlePrompt(dupEntries()),
      mkState([{ code: KUMOGUS, pos: POS_FD_DEF }]));
    const acts = window.__cmd.actions('0:' + LOC.HAND + ':0');
    ok(acts.length === 1 && acts[0].label.startsWith('特殊召喚①'),
      `F154k: face-down opposing Kaiju -> ① button (${JSON.stringify(acts)})`);
  }

  // A single spsummon entry keeps the bare label (no outcome claim
  // is added where the core offered only one entry).
  {
    window.__cmd.open(idlePrompt([{ code: KUMOGUS, con: 0, loc: LOC.HAND, seq: 0 }]),
      mkState([{ code: ANDAL, pos: POS_FU_ATK }]));
    const acts = window.__cmd.actions('0:' + LOC.HAND + ':0');
    ok(acts.length === 1 && acts[0].label === '特殊召喚',
      `F154l: single entry keeps the bare label (${JSON.stringify(acts)})`);
  }

  // Two copies in hand: each instance dedupes on its own key.
  {
    const entries = [0, 0, 1, 1].map(seq => ({ code: KUMOGUS, con: 0, loc: LOC.HAND, seq }));
    const st = mkState([{ code: KUMOGUS, pos: POS_FU_ATK }]);
    st.players[0].hand = [{ code: KUMOGUS }, { code: KUMOGUS }];
    window.__cmd.open(idlePrompt(entries), st);
    const a0 = window.__cmd.actions('0:' + LOC.HAND + ':0');
    const a1 = window.__cmd.actions('0:' + LOC.HAND + ':1');
    ok(a0.length === 1 && a1.length === 1 && a0[0].label === a1[0].label && a0[0].label.startsWith('特殊召喚②'),
      `F154m: two copies each dedupe to one ② button (${JSON.stringify([a0, a1])})`);
  }

  // Unpinnable duplicate (fabricated double normal summon):
  // both buttons stay, ordinally suffixed.
  {
    const prompt = idlePrompt([]);
    prompt.summon = [0, 1].map(() => ({ code: ANDAL, con: 0, loc: LOC.HAND, seq: 0 }));
    const st = mkState([]);
    st.players[0].hand = [{ code: ANDAL }];
    window.__cmd.open(prompt, st);
    const acts = window.__cmd.actions('0:' + LOC.HAND + ':0');
    ok(acts.length === 2 && acts[0].label === '通常召喚（1つ目）' && acts[1].label === '通常召喚（2つ目）',
      `F154n: unpinnable duplicates keep both buttons with suffixes (${JSON.stringify(acts)})`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
