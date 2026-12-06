'use strict';
/* test-fixbu144.js — fix-bu144-145-1206 (run 35, 2026-12-06).
 *
 * BU-144: four Monarch cards showed the unofficial abbreviation
 * 「A召喚」 in their effect text (9 places), while the same file
 * writes 「アドバンス召喚」 in 9 other cards (15 places). The
 * display side does no abbreviation (client.js has 0 「A召喚」) —
 * the drift is data-side. The hand DB's English text writes all
 * nine effects as "Tribute Summon" (= アドバンス召喚); the DB's
 * name_jp / text_jp are NULL for these four cards, so in-file
 * consistency + the English text are the grounds (ledger BU-144).
 *
 * The fix is data-only: the 9 「A召喚」 become 「アドバンス召喚」.
 * Nothing else in the four texts changes.
 *
 * Cards (passcode: A召喚 count -> アドバンス召喚 count):
 *   96570609 天帝アイテール: 4, 23064604 冥帝エレボス: 3,
 *   31596518 冥帝王エイドス: 1, 67584223 源帝従騎テセラ: 1.
 */
const fs = require('fs');
const path = require('path');
const V2 = __dirname;
const raw = fs.readFileSync(path.join(V2, 'data.json'), 'utf8');
const data = JSON.parse(raw);
const clientSrc = fs.readFileSync(path.join(V2, 'client.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(V2, 'engine.js'), 'utf8');
const html = fs.readFileSync(path.join(V2, 'index.html'), 'utf8');
let failures = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS' : 'FAIL'), label); if (!cond) failures++; };

const FOUR = {
  96570609: { name: '天帝アイテール', adv: 4, spots: [
    'このカードはアドバンス召喚したモンスター１体をリリースしてアドバンス召喚できる。',
    '①：このカードがアドバンス召喚した場合に発動できる。',
    'このカードのアドバンス召喚を行う。',
  ] },
  23064604: { name: '冥帝エレボス', adv: 3, spots: [
    'このカードはアドバンス召喚したモンスター１体をリリースしてアドバンス召喚できる。',
    '①：このカードがアドバンス召喚した場合に発動できる。',
  ] },
  31596518: { name: '冥帝王エイドス', adv: 1, spots: [
    '自分が攻撃力２４００以上で守備力１０００のモンスターをアドバンス召喚した場合に発動できる。',
  ] },
  67584223: { name: '源帝従騎テセラ', adv: 1, spots: [
    '②：自分メインフェイズに発動できる。モンスター１体のアドバンス召喚を行う。',
  ] },
};

ok(!raw.includes('A召喚'), 'F144a: data.json contains zero 「A召喚」 (was 9)');
ok((raw.match(/アドバンス召喚/g) || []).length === 24,
  'F144b: 「アドバンス召喚」 appears 24 times in data.json (15 + the 9 unified)');
ok(!clientSrc.includes('A召喚') && !engineSrc.includes('A召喚') && !html.includes('A召喚'),
  'F144c: no 「A召喚」 anywhere in client.js / engine.js / index.html either (the drift was data-side only)');

for (const [pc, want] of Object.entries(FOUR)) {
  const e = data.texts[pc];
  ok(!!e && e.name === want.name, 'F144d-' + pc + ': ' + want.name + ' is still in texts under its passcode');
  if (!e) continue;
  const adv = (e.text.match(/アドバンス召喚/g) || []).length;
  ok(adv === want.adv, 'F144e-' + pc + ': ' + want.name + ' has ' + want.adv + ' アドバンス召喚 (got ' + adv + ')');
  ok(!e.text.includes('A召喚'), 'F144f-' + pc + ': ' + want.name + ' has no 「A召喚」 left');
  for (const spot of want.spots) {
    ok(e.text.includes(spot), 'F144g-' + pc + ': ' + want.name + ' keeps the unified sentence 「' + spot.slice(0, 28) + '…」');
  }
}
// The rest of each text is untouched: the other effect numbers and
// the Monarch S/T references survive the replacement.
ok(data.texts['96570609'].text.includes('手札・デッキから「帝王」魔法・罠カード２種類を１枚ずつ墓地へ送り'),
  'F144h: アイテール① keeps its Monarch S/T sentence (only the summon wording changed)');
ok(data.texts['23064604'].text.includes('相手の手札・フィールド・墓地からカード１枚をデッキに戻す'),
  'F144i: エレボス① keeps its bounce sentence (only the summon wording changed)');
ok(data.texts['31596518'].text.includes('このカード名の①②③の効果はそれぞれ１ターンに１度しか使用できない。'),
  'F144j: エイドス keeps its once-per-turn header (only the summon wording changed)');
ok(data.texts['67584223'].text.includes('このカードを手札から特殊召喚する。'),
  'F144k: テセラ① keeps its self-summon sentence (only the summon wording changed)');
// No other card picked up the abbreviation as a side effect, and the
// pool is intact.
ok(Object.keys(data.texts).length === 362, 'F144l: the texts pool is still 362 cards');

console.log(failures === 0 ? 'ALL FIXBU144 CHECKS PASSED' : failures + ' FIXBU144 CHECK(S) FAILED');
process.exit(failures === 0 ? 0 : 1);
