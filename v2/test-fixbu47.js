'use strict';
/* test-fixbu47.js — fix-bu47-1213 (BU-47 residue).
 *
 * BU-47 (deck-selection summary orphan) was fixed 2026-11-16
 * (fix-oldbu2-1116: turn rides my line, opponent entry is line
 * 2), but the ledger state line was never updated, so morning
 * checks kept reporting it unstarted. Re-verifying on
 * 2026-12-13 found the residue: with a long saved-deck name
 * (30 chars) line 1 wrapped and left 「先攻・後攻ランダム」 alone
 * on its own line — the same orphan shape — and an extreme
 * name + unsupported note stretched the summary to four lines.
 * The same probe found the deck page's current rows missing
 * the modal rows' shrinkable text cell, so a long name pushed
 * the 変更 chip off-screen entirely.
 *
 * The fix: each summary line is a flex row where only the deck
 * name shrinks (ellipsis, the deck row's own omission); label
 * and turn are fixed and can never orphan. The unsupported
 * note is its own third line wrapping at nbHTML units. The
 * current rows get class="txt" + the min-width:0 rule.
 * Live proof: Chromium probe at 390x620/700 (RECORD.md).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { TextEncoder, TextDecoder } = require('util');

const V2 = __dirname;
const data = JSON.parse(fs.readFileSync(path.join(V2, 'data.json'), 'utf8'));
const fxmap = JSON.parse(fs.readFileSync(path.join(V2, 'fxmap.json'), 'utf8'));
const clientSrc = fs.readFileSync(path.join(V2, 'client.js'), 'utf8');
const html = fs.readFileSync(path.join(V2, 'index.html'), 'utf8');

let failures = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS' : 'FAIL'), label); if (!cond) failures++; };

// ================= source pins =================
ok(clientSrc.includes("'<span class=\"dsum-line\"><span class=\"dsum-fix\">自分：</span>'"),
  'H47a: summary line 1 is a flex row with a fixed label');
ok(clientSrc.includes("'<span class=\"dsum-name\">' + esc(deckDisplayName(myDeckKey)) + '</span>'"),
  'H47a: my deck name sits in the shrinkable name cell (escaped)');
ok(clientSrc.includes("'<span class=\"dsum-fix\"> ／ ' + turn + '</span></span>'"),
  'H47a: the turn is a fixed cell on my line — it cannot orphan');
ok(clientSrc.includes("'<span class=\"dsum-line dsum-note\">' + nbHTML('未対応：' + rec.unsupported.join('、')) + '</span>'"),
  'H47b: the unsupported note is its own line wrapping at unit boundaries');
ok(html.includes('#decksum .dsum-line{display:flex;justify-content:center;align-items:baseline;white-space:nowrap;}'),
  'H47c: summary lines are nowrap flex rows');
ok(html.includes('#decksum .dsum-name{min-width:0;overflow:hidden;text-overflow:ellipsis;}'),
  'H47c: only the deck name shrinks, with ellipsis');
ok(html.includes('#decksum .dsum-fix{flex:none;}'),
  'H47c: label and turn cells never shrink');
ok(html.includes('#deckpage .deck .txt{min-width:0;flex:1 1 auto;}'),
  'H47d: deck-page current rows get the shrinkable text cell');
ok((html.match(/class="deck cur sel" id="(?:my|op)deckcur"><img[^>]*><span class="txt">/g) || []).length === 2,
  'H47d: both current rows carry class="txt" so the 変更 chip stays on-screen');

// ================= vm drive (same rig as test-fixoldbu2) =================
function stubEl() {
  return {
    children: [], style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    textContent: '', innerHTML: '', className: '', disabled: false, volume: 1,
    addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    appendChild() {}, click() {}, animate: () => ({}), getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    setAttribute() {}, removeAttribute() {}, remove() {}, play: () => Promise.resolve(), pause() {}, load() {},
  };
}
const els = {};
const documentStub = {
  getElementById: (id) => els[id] || (els[id] = stubEl()),
  querySelector: () => null, querySelectorAll: () => [],
  addEventListener() {}, createElement: () => stubEl(), body: stubEl(),
};
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Math, JSON,
  TextEncoder, TextDecoder,
  document: documentStub,
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  Audio: class { constructor() {} play() { return Promise.resolve(); } pause() {} },
  fetch: async () => ({ ok: true, json: async () => data, arrayBuffer: async () => new ArrayBuffer(0) }),
  performance: { now: () => 0 },
  requestAnimationFrame: () => 0,
  location: { href: 'http://localhost/v2/', search: '' },
  navigator: { userAgent: 'node' },
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(V2, 'engine.js'), 'utf8'), sandbox, { filename: 'engine.js' });
const trailer = '\n;globalThis.__T = { updateDeckSum,' +
  ' setDATA: (d) => { DATA = d; },' +
  ' setFXMAP: (m) => { FXMAP = m; },' +
  ' setDecks: (my, op, first) => { myDeckKey = my; opDeckKey = op; firstChoice = first; },' +
  ' setSaved: (k, v) => { SAVED_DECKS[k] = v; },' +
  ' decksumEl: () => document.getElementById(\'decksum\') };';
vm.runInContext(clientSrc + trailer, sandbox, { filename: 'client.js' });
const T = sandbox.__T;
T.setDATA(data);
T.setFXMAP(fxmap);
const strip = (s) => s.replace(/<[^>]+>/g, '');
const lines = () => T.decksumEl().innerHTML.split('<span class="dsum-line').slice(1).map(strip);

{
  T.setDecks('ishizu', 'gg', 'first');
  T.updateDeckSum();
  const ls = lines();
  ok(ls.length === 2, 'H47e: exactly two summary lines (got ' + ls.length + ')');
  ok(ls[0] === '">自分：MILLENNIUM PROPHECY ／ 先攻',
    'H47e: line 1 is my deck + the turn (got ' + JSON.stringify(ls[0]) + ')');
  ok(ls[1] === '">相手：ゲート・ガーディアン',
    'H47e: line 2 is the whole opponent entry (got ' + JSON.stringify(ls[1]) + ')');
}
{
  // the residue case: 30-char saved name + random turn — the name
  // stays whole in the text (ellipsis is display-only) and the
  // turn stays on line 1 by structure, not by wrap luck
  const long = '千年を越えて墓地と現世を入れ替えるイシズの逆転デッキ最終版';
  T.setSaved('saved:long', { name: long, poolOk: true, main: Array(45).fill(0), extra: Array(15).fill(0), pt: 99 });
  T.setDecks('saved:long', 'gg', 'random');
  T.updateDeckSum();
  const ls = lines();
  ok(ls.length === 2, 'H47f: long name + random still two lines (got ' + ls.length + ')');
  ok(ls[0].includes(long) && ls[0].endsWith(' ／ 先攻・後攻ランダム'),
    'H47f: turn phrase ends line 1, never orphaned (got ' + JSON.stringify(ls[0]) + ')');
  ok(T.decksumEl().innerHTML.includes('<span class="dsum-name">' + long + '</span>'),
    'H47f: the long name is inside the shrinkable name cell');
}
{
  // extreme name + unsupported note: note is line 3, lines 1-2 intact
  T.setSaved('saved:x', { name: 'MILLENNIUM PROPHECY OF THE ETERNAL TOMB KEEPER FINAL VERSION 2026', poolOk: false, unsupported: ['《死者蘇生》', '《強欲な壺》', '《天使の施し》'], main: Array(45).fill(0), extra: Array(15).fill(0), pt: 99 });
  T.setDecks('saved:x', 'elfennotes', 'first');
  T.updateDeckSum();
  const ls = lines();
  ok(ls.length === 3, 'H47g: unsupported note adds exactly one line (got ' + ls.length + ')');
  ok(ls[0].endsWith(' ／ 先攻'), 'H47g: line 1 still ends with the turn');
  ok(ls[1] === '">相手：エルフェンノーツ', 'H47g: opponent line unchanged');
  ok(ls[2].includes('未対応：《死者蘇生》、《強欲な壺》、《天使の施し》'),
    'H47g: note line carries all unsupported cards (got ' + JSON.stringify(ls[2]) + ')');
}
{
  // HTML in a saved name is escaped, never injected
  T.setSaved('saved:evil', { name: '<img src=x onerror=alert(1)>', poolOk: true, main: [], extra: [], pt: 0 });
  T.setDecks('saved:evil', 'gg', 'second');
  T.updateDeckSum();
  ok(!T.decksumEl().innerHTML.includes('<img src=x'),
    'H47h: saved-deck name HTML is escaped in the summary');
  ok(T.decksumEl().innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;'),
    'H47h: escaped name text is present verbatim');
}

console.log(failures ? failures + ' FAILURES' : 'ALL PASS');
process.exit(failures ? 1 : 0);
