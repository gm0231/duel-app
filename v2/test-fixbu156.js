'use strict';
/* test-fixbu156.js — fix-bu156-1223 (run52, 2026-12-23).
 *
 * BU-156: a hand monster whose printed special-summon procedure
 * was not offered got no row at all in its action sheet —
 * Kumongous with an empty opposing field showed only the normal
 * summon/set rows, so "condition unmet" read the same as "no
 * such procedure". The same silence covered every pool card
 * with a summon procedure.
 *
 * Fix: spsummonBlockRows derives, from the card's own text +
 * the live board/grave/hand, greyed row(s) naming the procedure
 * (特殊召喚① etc.) and the mechanically certain blocker, shown
 * only when no 特殊召喚 entry is offered for the instance. A
 * condition that holds stays silent (lock / spent once-per-turn
 * / phase are not claimed), except the certain own-zone-full
 * fallback. Kaiju no-entry states measured on the real core
 * (probe/kaiju-core-check.js): own full + opposing non-Kaiju
 * still lists ①; opposing face-up Kaiju + own full, or Kaiju on
 * both fields, lists nothing (③'s one-Kaiju limit).
 *
 * Census pins: script-side EFFECT_SPSUMMON_PROC /
 * AddKaijuProcedure cards (24) vs the helper's coverage — every
 * one except 贖罪神女 (EX-deck procedure, hand sheet never sees
 * it) must produce a row in the blocked state, and no other
 * pool card may produce one there.
 *
 * jsdom drives the real uiCmd/openActionSheet (__cmd) and the
 * helper (__poolcov); the live proof is the Chromium probe.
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

const KUMOGUS = 29726552, ANDAL = 90582719, CYBER = 70095154;
const LOC = { HAND: 0x02, MZONE: 0x04 };
const FU = 0x1, FD = 0x8; // POS_FACEUP_ATTACK / POS_FACEDOWN_DEFENSE

// ---------- source pins ----------
{
  ok(/function spsummonBlockRows\(code, seq, state\)/.test(clientSrc) &&
     /spsummonBlockRows\(zoneCode, seq\)/.test(clientSrc) &&
     /!acts\.some\(a => a\.verb === '特殊召喚'\)/.test(clientSrc),
    'F156a: sheet adds block rows only when no 特殊召喚 entry is offered');
  ok(/相手フィールドにモンスターがいません/.test(clientSrc) &&
     /相手フィールドに「壊獣」モンスターがいません/.test(clientSrc) &&
     /相手フィールドに「壊獣」モンスターが既に存在します/.test(clientSrc) &&
     /自分フィールドに「壊獣」モンスターが既に存在します/.test(clientSrc),
    'F156b: Kaiju rows name the measured blockers (empty / no Kaiju / one-Kaiju limit)');
  ok(/SPSUMMON_ARCH_SETCODE = \{ '六武衆': 0x3d, '剣闘獣': 0x1019, 'ジャンク': 0x43 \}/.test(clientSrc),
    'F156c: archetype tokens map to setcode constants, unknown tokens stay silent');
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
function mkState({ hand = [], ownM = [], oppM = [], grave = [], removed = [] } = {}) {
  const P = (h, mz, gr, rm) => ({
    lp: 8000, hand: h, mzone: mz, szone: [null, null, null, null, null, null],
    grave: gr, removed: rm, extra: [], deckCount: 35, extraCount: 0,
  });
  const own = empty7(), opp = empty7();
  ownM.forEach((c, i) => { own[i] = c; });
  oppM.forEach((c, i) => { opp[i] = c; });
  return {
    players: [P(hand, own, grave, removed), P([], opp, [], [])],
    turnCount: 3, turnPlayer: 0, phaseName: 'MAIN1', winner: null, log: [], chain: [],
  };
}
const mon = (code, pos = FU) => ({ code, pos });
function idlePrompt({ summon = [], spsummon = [] } = {}) {
  return {
    name: 'SELECT_IDLECMD', player: 0, summon, spsummon, repos: [], mset: [], sset: [],
    activate: [], toBP: true, toEP: true, canShuffle: false,
  };
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const rows = (code, seq, st) => window.__poolcov.spsummonBlockRows(code, seq, st);
  const brief = (rs) => rs.map(r => r.label + '|' + r.reason).join(' ; ');

  // ---------- census: script procedures vs helper coverage ----------
  {
    const proc = [];
    for (const [k, src] of Object.entries(data.scripts)) {
      const m = k.match(/^c(\d+)\.lua$/); if (!m) continue;
      const code = +m[1]; if (!data.cards[code]) continue;
      if (/EFFECT_SPSUMMON_PROC|AddKaijuProcedure/.test(src)) proc.push(code);
    }
    ok(proc.length === 24, `F156d: pool census — 24 summon-procedure cards (${proc.length})`);
    // Blocked state: own zone full of Andal, opposing field
    // empty, grave/removed empty, hand = the card alone. Every
    // procedure's condition fails there (or its zone does).
    const blocked = (code) => mkState({
      hand: [{ code }],
      ownM: [mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL)],
    });
    const EX_ONLY = 17749468; // 贖罪神女: EX-deck procedure
    const uncovered = proc.filter(code => code !== EX_ONLY && rows(code, 0, blocked(code)).length === 0);
    ok(uncovered.length === 0,
      `F156e: every hand procedure card yields a block row in the blocked state (uncovered: ${JSON.stringify(uncovered.map(c => data.names[c]))})`);
    ok(rows(EX_ONLY, 0, blocked(EX_ONLY)).length === 0,
      'F156f: 贖罪神女 (EX-deck procedure) yields no hand row — recorded as the one uncovered');
    const falsePos = Object.keys(data.cards).map(Number)
      .filter(code => !proc.includes(code) && rows(code, 0, blocked(code)).length > 0);
    ok(falsePos.length === 0,
      `F156g: no non-procedure pool card yields a row (false positives: ${JSON.stringify(falsePos.map(c => data.names[c]))})`);
  }

  // ---------- Kaiju rows ----------
  {
    const st = mkState({ hand: [{ code: KUMOGUS }] });
    const rs = rows(KUMOGUS, 0, st);
    ok(rs.length === 2 &&
       rs[0].label === '特殊召喚①' && rs[0].reason === '相手フィールドにモンスターがいません' &&
       rs[1].label === '特殊召喚②' && rs[1].reason === '相手フィールドに「壊獣」モンスターがいません',
      `F156h: Kumongous, opposing field empty -> ①/② rows (${brief(rs)})`);
  }
  {
    // own full + opposing Kaiju: core lists nothing (measured)
    const st = mkState({
      hand: [{ code: KUMOGUS }],
      ownM: [mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL)],
      oppM: [mon(KUMOGUS)],
    });
    const rs = rows(KUMOGUS, 0, st);
    ok(rs.length === 2 && rs[0].reason === '相手フィールドに「壊獣」モンスターが既に存在します' &&
       rs[1].reason === 'モンスターゾーンに空きがありません',
      `F156i: Kumongous, own full + opposing Kaiju -> limit/zone rows (${brief(rs)})`);
  }
  {
    // Kaiju on both fields: core lists nothing (measured)
    const st = mkState({ hand: [{ code: KUMOGUS }], ownM: [mon(KUMOGUS)], oppM: [mon(KUMOGUS)] });
    const rs = rows(KUMOGUS, 0, st);
    ok(rs.length === 2 && rs[0].reason === '相手フィールドに「壊獣」モンスターが既に存在します' &&
       rs[1].reason === '自分フィールドに「壊獣」モンスターが既に存在します',
      `F156j: Kumongous, Kaiju both fields -> both limit rows (${brief(rs)})`);
  }
  {
    // opposing non-Kaiju monster: ① is offered by the core, so
    // the helper must not claim a ① blocker; ②'s absence reason
    // is still true (rows render only when nothing is offered).
    const st = mkState({ hand: [{ code: KUMOGUS }], oppM: [mon(ANDAL)] });
    const rs = rows(KUMOGUS, 0, st);
    ok(rs.length === 1 && rs[0].label === '特殊召喚②',
      `F156k: Kumongous vs opposing Andal -> no ① blocker claimed (${brief(rs)})`);
  }

  // ---------- single-procedure families ----------
  {
    const rs = rows(CYBER, 0, mkState({ hand: [{ code: CYBER }] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚①' && rs[0].reason === '相手フィールドにモンスターがいません',
      `F156l: Cyber Dragon, opposing field empty (${brief(rs)})`);
    const rs2 = rows(CYBER, 0, mkState({ hand: [{ code: CYBER }], oppM: [mon(ANDAL)] }));
    ok(rs2.length === 0, `F156m: Cyber Dragon, condition holds -> silence (${brief(rs2)})`);
    const rs3 = rows(CYBER, 0, mkState({ hand: [{ code: CYBER }], ownM: [mon(ANDAL)], oppM: [mon(ANDAL)] }));
    ok(rs3.length === 1 && rs3[0].reason === '自分フィールドにモンスターが存在します',
      `F156n: Cyber Dragon, own monster present (${brief(rs3)})`);
  }
  {
    const RED = 59975920;
    ok(rows(RED, 0, mkState({ hand: [{ code: RED }] })).length === 0,
      'F156o: Red Layer, own field empty -> silence');
    const rs = rows(RED, 0, mkState({ hand: [{ code: RED }], ownM: [mon(ANDAL)] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚①' && rs[0].reason === '自分フィールドにモンスターが存在します',
      `F156p: Red Layer, own monster present (${brief(rs)})`);
  }
  {
    const KIZAN = 49721904, SHINAI = 48505422, MIZUHO = 74094021;
    const rs = rows(KIZAN, 0, mkState({ hand: [{ code: KIZAN }], ownM: [mon(KIZAN)] }));
    ok(rs.length === 1 && rs[0].reason === '自分フィールドに表側表示の「真六武衆－キザン」以外の「六武衆」モンスターがいません',
      `F156q: Kizan, only itself on field (${brief(rs)})`);
    ok(rows(KIZAN, 0, mkState({ hand: [{ code: KIZAN }], ownM: [mon(SHINAI)] })).length === 0,
      'F156r: Kizan, another Six Samurai face-up -> silence');
    ok(rows(KIZAN, 0, mkState({ hand: [{ code: KIZAN }], ownM: [mon(SHINAI, FD)] })).length === 1,
      'F156s: Kizan, face-down Six Samurai does not satisfy (script: face-up)');
    const rs2 = rows(SHINAI, 0, mkState({ hand: [{ code: SHINAI }] }));
    ok(rs2.length === 1 && rs2[0].label === '特殊召喚' && rs2[0].reason === '自分フィールドに表側表示の「真六武衆－ミズホ」がいません',
      `F156t: Shinai without Mizuho (${brief(rs2)})`);
    ok(rows(SHINAI, 0, mkState({ hand: [{ code: SHINAI }], ownM: [mon(MIZUHO)] })).length === 0,
      'F156u: Shinai with Mizuho face-up -> silence');
  }
  {
    const GRAND = 83039729, SHINAI = 48505422;
    const rs = rows(GRAND, 0, mkState({ hand: [{ code: GRAND }], ownM: [mon(GRAND), mon(SHINAI)] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚②' && rs[0].reason === '自分フィールドに表側表示の「六武衆の師範」が既に存在します',
      `F156v: Grandmaster, face-up copy already there -> unique row (${brief(rs)})`);
  }
  {
    const LUCINA = 13597785;
    const ownM = [null, null, mon(ANDAL)];
    const rs = rows(LUCINA, 0, mkState({ hand: [{ code: LUCINA }], ownM }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚①' && rs[0].reason === '中央のメインモンスターゾーンに空きがありません',
      `F156w: Elfnote, centre seat taken (${brief(rs)})`);
    ok(rows(LUCINA, 0, mkState({ hand: [{ code: LUCINA }] })).length === 0,
      'F156x: Elfnote, centre free -> silence (spent oath not claimed)');
  }
  {
    const CHAOS = 9596126, JAIN = 96235275; // light monster
    const rs = rows(CHAOS, 0, mkState({ hand: [{ code: CHAOS }], grave: [JAIN] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚' && rs[0].reason === '自分の墓地に闇属性モンスターがいません',
      `F156y: Chaos Sorcerer, no dark in grave (${brief(rs)})`);
    ok(rows(CHAOS, 0, mkState({ hand: [{ code: CHAOS }], grave: [JAIN, CHAOS] })).length === 0,
      'F156z: Chaos Sorcerer, light+dark in grave -> silence');
    const full = [mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL), mon(ANDAL)];
    const rs2 = rows(CHAOS, 0, mkState({ hand: [{ code: CHAOS }], grave: [JAIN, CHAOS], ownM: full }));
    ok(rs2.length === 1 && rs2[0].reason === 'モンスターゾーンに空きがありません',
      `F156aa: Chaos Sorcerer, condition holds but zone full -> zone row (${brief(rs2)})`);
  }
  {
    const JUDGMENT = 57774843, DAD = 65192027;
    const ls = [96235275, 22624373, 21502796]; // 3 Lightsworn kinds
    const rs = rows(JUDGMENT, 0, mkState({ hand: [{ code: JUDGMENT }], grave: ls }));
    ok(rs.length === 1 && rs[0].reason === '自分の墓地の「ライトロード」モンスターが4種類未満です（現在3種類）',
      `F156ab: Judgment Dragon, 3 kinds (${brief(rs)})`);
    ok(rows(JUDGMENT, 0, mkState({ hand: [{ code: JUDGMENT }], grave: [...ls, 58996430] })).length === 0,
      'F156ac: Judgment Dragon, 4 kinds -> silence');
    const darks = Object.values(data.cards)
      .filter(c => (c.type & 0x1) && (c.attribute & 0x20)).slice(0, 4).map(c => c.code);
    const rs2 = rows(DAD, 0, mkState({ hand: [{ code: DAD }], grave: darks }));
    ok(rs2.length === 1 && rs2[0].reason === '自分の墓地の闇属性モンスターが3体ではありません（現在4体）',
      `F156ad: Dark Armed, 4 dark in grave (${brief(rs2)})`);
    ok(rows(DAD, 0, mkState({ hand: [{ code: DAD }], grave: darks.slice(0, 3) })).length === 0,
      'F156ae: Dark Armed, exactly 3 dark -> silence');
  }
  {
    const HYPERION = 55794644, EARTH = 91188343, FORTRESS = 5556499, QUICK = 20932152;
    const rs = rows(HYPERION, 0, mkState({ hand: [{ code: HYPERION }] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚①' && rs[0].reason === '手札・フィールド・墓地に「代行者」モンスターがいません',
      `F156af: Hyperion, no Agent anywhere (${brief(rs)})`);
    ok(rows(HYPERION, 0, mkState({ hand: [{ code: HYPERION }], grave: [EARTH] })).length === 0,
      'F156ag: Hyperion, Agent in grave -> silence');
    const rs2 = rows(FORTRESS, 0, mkState({ hand: [{ code: FORTRESS }] }));
    ok(rs2.length === 1 && rs2[0].reason === '手札の機械族モンスターのレベルの合計が8未満です（現在7）',
      `F156ah: Fortress alone in hand, level sum 7 (${brief(rs2)})`);
    ok(rows(FORTRESS, 0, mkState({ hand: [{ code: FORTRESS }, { code: FORTRESS }] })).length === 0,
      'F156ai: Fortress + Fortress, sum 14 -> silence');
    const rs3 = rows(QUICK, 0, mkState({ hand: [{ code: QUICK }] }));
    ok(rs3.length === 1 && rs3[0].reason === '手札に墓地へ送るモンスターがありません',
      `F156aj: Quick Synchron alone in hand (${brief(rs3)})`);
    ok(rows(QUICK, 0, mkState({ hand: [{ code: QUICK }, { code: ANDAL }] })).length === 0,
      'F156ak: Quick Synchron with another monster -> silence');
  }
  {
    const GUARDIAN = 26746975;
    const rs = rows(GUARDIAN, 0, mkState({ hand: [{ code: GUARDIAN }] }));
    ok(rs.length === 1 && rs[0].label === '特殊召喚' &&
       rs[0].reason === '「雷魔神－サンガ」「風魔神－ヒューガ」「水魔神－スーガ」が手札・フィールド（表側表示）・墓地・除外にありません',
      `F156al: Dark Guardian, all three gods missing (${brief(rs)})`);
    const gods = Object.values(data.cards)
      .filter(c => ['雷魔神－サンガ', '風魔神－ヒューガ', '水魔神－スーガ'].includes(data.names[c.code]))
      .map(c => c.code);
    ok(gods.length === 3 && rows(GUARDIAN, 0, mkState({ hand: [{ code: GUARDIAN }], grave: gods })).length === 0,
      'F156am: Dark Guardian, gods in grave -> silence');
  }

  // ---------- sheet rendering ----------
  {
    // BU-156 scene: normal summon offered, procedure silent
    // before the fix — now both Kaiju rows sit under the button.
    const st = mkState({ hand: [{ code: KUMOGUS }] });
    window.__cmd.open(idlePrompt({ summon: [{ code: KUMOGUS, con: 0, loc: LOC.HAND, seq: 0 }] }), st);
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const btns = [...doc.querySelectorAll('#sheet .optbtn[data-action-idx]')].map(b => b.textContent);
    const disabled = [...doc.querySelectorAll('#sheet .optbtn.disabled')].map(b => b.textContent);
    ok(btns.length === 1 && btns[0] === '通常召喚' &&
       disabled.some(t => t === '特殊召喚①相手フィールドにモンスターがいません') &&
       disabled.some(t => t === '特殊召喚②相手フィールドに「壊獣」モンスターがいません'),
      `F156an: sheet shows ①/② block rows under the normal-summon button (btns=${JSON.stringify(btns)} disabled=${JSON.stringify(disabled)})`);
  }
  {
    // BU-154 non-regression: procedure offered -> single named
    // button, no block rows.
    const st = mkState({ hand: [{ code: KUMOGUS }], oppM: [mon(ANDAL)] });
    const dup = [0, 1].map(() => ({ code: KUMOGUS, con: 0, loc: LOC.HAND, seq: 0 }));
    window.__cmd.open(idlePrompt({ spsummon: dup }), st);
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const btns = [...doc.querySelectorAll('#sheet .optbtn[data-action-idx]')].map(b => b.textContent);
    const disabled = [...doc.querySelectorAll('#sheet .optbtn.disabled')].map(b => b.textContent);
    ok(btns.length === 1 && btns[0] === '特殊召喚①：相手のモンスターをリリースして相手フィールドへ' &&
       !disabled.some(t => t.startsWith('特殊召喚')),
      `F156ao: offered procedure -> BU-154 button only, no block rows (btns=${JSON.stringify(btns)} disabled=${JSON.stringify(disabled)})`);
  }
  {
    // A plain monster with no procedure: no spsummon rows.
    const st = mkState({ hand: [{ code: ANDAL }] });
    window.__cmd.open(idlePrompt({ summon: [{ code: ANDAL, con: 0, loc: LOC.HAND, seq: 0 }] }), st);
    window.__cmd.sheet('0:' + LOC.HAND + ':0');
    await sleep(50);
    const disabled = [...doc.querySelectorAll('#sheet .optbtn.disabled')].map(b => b.textContent);
    ok(!disabled.some(t => t.startsWith('特殊召喚')),
      `F156ap: vanilla monster sheet gains no spsummon rows (disabled=${JSON.stringify(disabled)})`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
