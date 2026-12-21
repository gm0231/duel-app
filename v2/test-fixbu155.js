'use strict';
/* test-fixbu155.js — fix-bu155-1222 (run51, 2026-12-22).
 *
 * BU-155: the SELECT_OPTION sheet labelled every sub-choice
 * 「その他の効果（全文は下のカードテキストで確認してください）」
 * — run51 caught 《白き森の罪宝》① with a single such button and
 * (mid sheet-entrance stagger) no card text yet visible; the
 * settled sheet does print the full text below, but with two or
 * three legal options the buttons were identical and the outcome
 * difference was unreadable before pressing (C-24).
 *
 * Mechanism (script census of data.json): 12 pool cards ask
 * SELECT_OPTION via Duel.SelectEffect/SelectOption with
 * aux.Stringid descs. For 8 of them the options are the printed
 * ● clauses of a 「以下の効果から１つを…」 effect, registered
 * right after the described effects (desc idx = fxmap n + bullet
 * order, script order == printed order in all 8). The other 4
 * (plus サイバー・リペア・プラント's third "both" option) name a
 * location / amount / both — not derivable from the text.
 *
 * Fix: uiOption gains a bullet tier (optionBulletLabel) between
 * the numbered-effect tier and the fallback: guarded derivation
 * (fxmap-audited card, idx inside the printed ● count, choose-one
 * framing in the text) labelling the button with the ● clause's
 * first sentence verbatim. Non-derivable sub-choices get
 * hand-audited OPTION_LABELS. The census below fails if a new
 * SelectEffect/SelectOption Stringid enters the pool unlabelled.
 *
 * jsdom drives the real uiOption (__option); the live proof is
 * the Chromium probe at both heights.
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
const sid = (code, idx) => code * 1048576 + idx;

// Audited census: every SelectEffect/SelectOption Stringid in the
// pool scripts, and the label tier that must resolve it.
// [code, idx, expectedLabel] — bullet labels are the ● clause's
// first sentence, verbatim from data.json texts.
const EXPECTED = [
  [1006081, 1, '●対象のモンスターのレベルを１つ上げる'],
  [1006081, 2, '●対象のモンスターのレベルを１つ下げる'],
  [3496543, 2, '●手札から悪魔族・幻想魔族・魔法使い族モンスター１体を特殊召喚する'],
  [3496543, 3, '●自分の手札・フィールドのモンスターを融合素材とし、融合モンスター１体を融合召喚する'],
  [51522296, 1, '●自身のEXデッキのカード２枚につき１枚、自身の手札・EXデッキからカードを墓地へ送る'],
  [51522296, 2, '●自身のフィールドの融合・S・X・Lモンスターを全てEXデッキに戻す'],
  [581014, 1, '●自分の墓地のモンスター３体を対象として発動できる'],
  [581014, 2, '●効果モンスター以外の自分の墓地のモンスター１体を対象として発動できる'],
  [61466310, 1, '●そのモンスターとカード名が異なる攻撃力２４００／守備力１０００のモンスター１体をデッキから手札に加える'],
  [61466310, 2, '●そのモンスターとカード名が異なる攻撃力２８００／守備力１０００のモンスター１体をデッキから手札に加える'],
  [76922029, 1, '●相手の手札をランダムに１枚捨てる'],
  [76922029, 2, '●相手のデッキの上からカードを２枚墓地へ送る'],
  [86686671, 1, '●デッキから機械族・光属性モンスター１体を手札に加える'],
  [86686671, 2, '●自分の墓地の機械族・光属性モンスター１体を対象として発動できる'],
  [86686671, 3, '両方の効果を適用する'],
  [98349765, 1, '●フィールドの攻撃表示モンスター１体を対象として発動できる'],
  [98349765, 2, '●自分フィールドに「超量」モンスターが存在する場合に発動できる'],
  [98349765, 3, '●デッキから「超量」罠カード１枚を自分フィールドにセットする'],
  [23064604, 3, '相手の手札からデッキに戻す（ランダム）'],
  [23064604, 4, '相手のフィールドからデッキに戻す'],
  [23064604, 5, '相手の墓地からデッキに戻す'],
  [2461031, 2, '対象のレベルを1つ上げる'],
  [2461031, 3, '対象のレベルを2つ上げる'],
  [35569555, 3, '自分のEXデッキを確認して1体を墓地へ送る'],
  [35569555, 4, '相手のEXデッキを確認して1体を墓地へ送る'],
  [60921537, 1, '自分のEXデッキを確認して1体を墓地へ送る'],
  [60921537, 2, '相手のEXデッキを確認して1体を墓地へ送る'],
];

// ---------- BU-155 source pins ----------
{
  ok(/function optionBulletLabel\(desc\)/.test(clientSrc) &&
     /以下の効果から１つを/.test(clientSrc) &&
     /de\.idx - m\.n/.test(clientSrc),
    'F155a: bullet derivation exists with fxmap-n base + choose-one framing guard');
  const ui = clientSrc.slice(clientSrc.indexOf('function uiOption'));
  const order = ['optionLabelText(o)', 'resolveEffect(d.code, o)', 'optionBulletLabel(o)', 'その他の効果']
    .map((s) => ui.indexOf(s));
  ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])),
    `F155b: uiOption label tiers in order hand > numbered > bullet > fallback (${JSON.stringify(order)})`);
  // Census: SelectEffect/SelectOption (not YesNo) Stringids in pool scripts.
  const found = new Set();
  for (const [k, src] of Object.entries(data.scripts)) {
    if (!/^c\d+\.lua$/.test(k)) continue;
    const code = +k.slice(1, -4);
    for (const m of src.matchAll(/Select(?:Effect|Option)\b(?!YesNo)/g)) {
      const region = src.slice(m.index, m.index + 320);
      for (const s of region.matchAll(/aux\.Stringid\(id,(\d+)\)/g))
        found.add(code + '|' + s[1]);
    }
  }
  const expected = new Set(EXPECTED.map(([c, i]) => c + '|' + i));
  const extra = [...found].filter((x) => !expected.has(x));
  const missing = [...expected].filter((x) => !found.has(x));
  ok(extra.length === 0 && missing.length === 0,
    `F155c: pool census — SelectEffect/SelectOption Stringids == audited table (extra=${JSON.stringify(extra)} missing=${JSON.stringify(missing)})`);
  // Bullet labels are verbatim first sentences of the printed text.
  let verbatim = true;
  for (const [code, , label] of EXPECTED) {
    if (!label.startsWith('●')) continue;
    if (!data.texts[code].text.replace(/\s+/g, '').includes(label.slice(1))) verbatim = false;
  }
  ok(verbatim, 'F155d: every expected bullet label is verbatim in the printed card text');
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
  const O = window.__option;
  ok(!!O, 'F155e: __option test surface present');

  // Every audited option desc resolves to its expected label
  // through the real tiers (hand first, then bullet derivation).
  {
    const bad = [];
    for (const [code, idx, label] of EXPECTED) {
      const got = O.hand(sid(code, idx)) || O.bullet(sid(code, idx));
      if (got !== label) bad.push(code + '|' + idx + ' -> ' + got);
    }
    ok(bad.length === 0, `F155f: all ${EXPECTED.length} audited option descs resolve to expected labels (${JSON.stringify(bad)})`);
  }

  // Guards: no derivation where the text does not frame a choice,
  // or the index lands outside the printed ● count.
  ok(O.bullet(sid(35569555, 2)) === null,
    'F155g: 凶導の聖告 idx2 (yes/no desc, no choose-one framing) does not derive');
  ok(O.bullet(sid(40605147, 2)) === null && O.bullet(sid(40605147, 3)) === null,
    'F155h: 神の通告 ● list is not a choice — no derivation');
  ok(O.bullet(sid(86686671, 3)) === null,
    'F155i: サイバー・リペア・プラント idx3 (both) is past the ● count — hand label only');
  ok(O.bullet(sid(3496543, 4)) === null && O.bullet(sid(3496543, 0)) === null,
    'F155j: out-of-range indices do not derive');

  const openSheet = (code, idxs, ctxIdx, ctxLoc) => {
    window.__fp = [];
    window.finishPrompt = (b) => { window.__fp.push([...b]); };
    O.open({ name: 'SELECT_OPTION', player: 0,
      options: idxs.map((i) => sid(code, i)),
      context: { code, desc: sid(code, ctxIdx), con: 0, loc: ctxLoc, seq: 0 } }, null);
    return [...doc.querySelectorAll('#sheet .optbtn[data-opt]')].map((b) => b.textContent);
  };

  // run51 scene, both legal: two distinct ● buttons, full text below.
  {
    const btns = openSheet(3496543, [2, 3], 0, 8);
    ok(btns.length === 2 && btns[0].startsWith('●手札から') && btns[1].startsWith('●自分の手札・フィールド') && btns[0] !== btns[1],
      `F155k: 罪宝 2-option sheet shows two distinct bullet buttons (${JSON.stringify(btns)})`);
    const ct = doc.querySelector('#sheet .cardtext');
    ok(!!ct && ct.textContent.includes('①：'),
      'F155l: full card text still rides below the buttons');
    doc.querySelector('#sheet .optbtn[data-opt="1"]').click();
    ok(JSON.stringify(window.__fp) === JSON.stringify([[1, 0, 0, 0]]),
      `F155m: tapping the second bullet answers index 1 (${JSON.stringify(window.__fp)})`);
  }
  // run51 scene, one legal (fusion only): the single button names it.
  {
    const btns = openSheet(3496543, [3], 0, 8);
    ok(btns.length === 1 && btns[0].startsWith('●自分の手札・フィールド'),
      `F155n: single legal option names its own bullet (${JSON.stringify(btns)})`);
  }
  // Repair Plant: ● ● both.
  {
    const btns = openSheet(86686671, [1, 2, 3], 0, 8);
    ok(btns.length === 3 && btns[2] === '両方の効果を適用する' && btns[0] !== btns[1],
      `F155o: リペア・プラント third button is the both-label (${JSON.stringify(btns)})`);
  }
  // Erebos: location labels, all distinct.
  {
    const btns = openSheet(23064604, [3, 4, 5], 1, 4);
    ok(new Set(btns).size === 3 && btns.every((b) => !b.includes('その他の効果')),
      `F155p: エレボス location options are named (${JSON.stringify(btns)})`);
  }
  // Fallback survives for a desc nothing can pin.
  {
    const btns = openSheet(40605147, [5], 0, 8);
    ok(btns.length === 1 && btns[0].startsWith('その他の効果'),
      `F155q: unpinnable desc keeps the last-resort label (${JSON.stringify(btns)})`);
  }

  console.log(failures ? `FAILURES: ${failures}` : 'ALL PASS');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
