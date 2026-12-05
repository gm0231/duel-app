'use strict';
/* test-fixbu143.js — fix-bu143-1205 (run 34, 2026-12-05).
 *
 * BU-143: on an action sheet at first paint (scrollTop 0) a .cardtext
 * line straddling the sticky btnrow's bottom edge showed its lower
 * half BELOW the button, in the sheet's 12px bottom padding strip —
 * reading as a broken render, not as a scroll cue. Filed cases
 * (parent eyeballed the full screen + Chromium probe): 620, 《騒動》
 * ①'s tail "ター１体を裏側守備表示で特殊召喚できる。" half-cut
 * under 「選択に戻る」 (pixel check: the line at CSS y608-618,
 * button text at y569-580); probe reproductions 10-12px of visible
 * sliver at 620h (《森と目覚の春化精》, 《転輪のスフィンクス》)
 * and 10px at 700h (《森と目覚の春化精》). The mechanism is code
 * certain: `.btnrow{position:sticky;bottom:0}` but #sheet carries
 * `padding:12px`, so the stuck row stops 12px above the sheet's
 * visible bottom edge and any line crossing that edge leaks its
 * lower half into the padding strip. Whether a line leaks depends
 * on text length vs line pitch, so the roughness is intermittent.
 *
 * Adopted: reach the row down to the sheet's visible bottom edge
 * with `#sheet:not(.flexsheet) .btnrow{bottom:-12px}`. Chromium
 * probe (real play layout at 620h/700h): leak 10-12px -> 0 on the
 * same cards (《騒動》 itself at 700h: gap 12 -> 0, leak 0),
 * buttons unmoved on fitting sheets (short-sheet button rect
 * identical), and the flexsheet confirm button byte-identical to
 * baseline at both heights. Rejected: a box-shadow skirt under the
 * row (the leak rects still straddle — paint-only cover, and the
 * metric cannot prove the cover); margin-bottom:-12px +
 * padding-bottom:14px (did not move the stuck row at all, and
 * grew the short sheet's btnrow 58 -> 70px, shifting its buttons
 * 12px up). The BU-134b cue pill rides inside the btnrow, so it
 * moves 12px down with the row when stuck: the first cardtext
 * line becomes fully readable (it used to lose its bottom 6px to
 * the pill) and the pill now covers parts of lines 2-3 instead of
 * lines 1-2 — the cue still names the continuation, and BU-134b
 * stays a cue, not a defect (run 34's judgement unchanged).
 *
 * Scoping matters: a flexsheet btnrow is position:relative, so a
 * bottom offset would shift it in flow (and its absolute #gridmore
 * cue with it) instead of sticking it — the rule is scoped to
 * non-flex sheets for exactly that reason. #infopop shares the
 * shape (sticky btnrow, 12px padding) but BU-130's fitInfoPop
 * shrinks its art until the content fits, so it is out of this
 * round's scope (noted, not changed).
 *
 * Pinned by source + jsdom cascade below; the live proof is the
 * Chromium probe (verify-bu143.js, real play at 620h/700h):
 * no cardtext line may show below the stuck btnrow's bottom edge.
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

// ---------- BU-143 source pins ----------
{
  const m = html.match(/#sheet:not\(\.flexsheet\) \.btnrow\{[^}]*\}/);
  ok(!!m && /bottom:-12px/.test(m[0]),
    'F143a: the fix reaches the sheet btnrow to the visible bottom edge (' + (m ? m[0] : 'rule missing') + ')');
  const ci = html.indexOf('#sheet:not(.flexsheet) .btnrow');
  ok(ci > 0 && html.slice(Math.max(0, ci - 900), ci).includes('BU-143'),
    'F143b: the rule documents BU-143 (mechanism + scoping reason in the comment above it)');
  const g = html.match(/\.btnrow\{[^}]*position:sticky[^}]*\}/);
  ok(!!g && /position:sticky/.test(g[0]) && /bottom:0/.test(g[0]),
    'F143c: the global .btnrow default is untouched (sticky, bottom:0) — the -12px lives only in the scoped rule');
  ok(/#sheet\.flexsheet \.btnrow\{position:relative;flex:0 0 auto;\}/.test(html),
    'F143d: the flexsheet override is intact (relative btnrow, no bottom shift for grids)');
  const sh = html.match(/#sheet\{[^}]*\}/);
  ok(!!sh && /padding:12px/.test(sh[0]),
    'F143e: #sheet still carries padding:12px — the -12px is tied to it (change one, change both)');
  ok(!/\.btnrow\{[^}]*box-shadow/.test(html) && !/\.btnrow\{[^}]*margin-bottom:-12px/.test(html),
    'F143f: the rejected variants (shadow skirt, negative-margin grow) are not in the stylesheet');
}

// ---------- live cascade in jsdom ----------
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
  const cs = (el, prop) => window.getComputedStyle(el)[prop];

  // A long action-sheet-like sheet: ttl + 9-line cardtext + sticky
  // btnrow (pill + cancel button), the BU-143 shape.
  const longText = '①：このカードが召喚に成功した時、デッキからカードを１枚選んで墓地へ送ることができる。②：１ターンに１度、自分の墓地のカード１枚を対象として発動できる。そのカードを手札に加える。③：このカードが戦闘で破壊された時、自分のデッキからカードを１枚ドローできる。④：このカードは戦闘では破壊されない。';
  const longHtml = '<div class="ttl">テストカード の効果①</div><div class="sub">このカードの効果を発動しますか？</div>'
    + '<div class="cardtext">' + longText + '</div>'
    + '<div class="btnrow"><div id="sheetmore" style="display:none">▼ まだ下に続きがあります</div><button class="bigbtn sub" id="sheet-cancel">選択に戻る</button></div>';
  ev('sheetOpen(' + JSON.stringify(longHtml) + ')');
  await sleep(100);
  const sh = doc.querySelector('#sheet');
  ok(!!sh && !sh.classList.contains('flexsheet'),
    'F143g: the action sheet opens as a plain (non-flex) sheet');
  const btnrow = sh && sh.querySelector('.btnrow');
  ok(!!btnrow, 'F143h: the action sheet renders its sticky button row');
  if (btnrow) {
    ok(cs(btnrow, 'position') === 'sticky',
      'F143i: the action-sheet btnrow stays sticky (position ' + cs(btnrow, 'position') + ')');
    ok(cs(btnrow, 'bottom') === '-12px',
      'F143j: the action-sheet btnrow sticks 12px lower (bottom ' + cs(btnrow, 'bottom') + ' — reaches the sheet edge)');
    ok(cs(btnrow, 'backgroundColor') === 'rgb(29, 24, 17)',
      'F143k: the row stays opaque (#1d1811) so text under it stays covered');
  }
  ok(!!doc.querySelector('#sheet-cancel'),
    'F143l: the cancel button is still rendered in the row');
  ok(cs(sh, 'paddingBottom') === '12px',
    'F143m: the sheet keeps its 12px bottom padding live (the strip the row now covers)');

  // A fitting (short) sheet: same rule, same cascade — the row must
  // not gain a different offset when there is nothing to stick to.
  const shortHtml = '<div class="ttl">確認</div><div class="sub">短い文です。</div>'
    + '<div class="cardtext">短い効果文です。</div>'
    + '<div class="btnrow"><button class="bigbtn" id="yn-yes">はい</button><button class="bigbtn sub" id="yn-no">いいえ</button></div>';
  ev('sheetOpen(' + JSON.stringify(shortHtml) + ')');
  await sleep(100);
  const btnrow2 = doc.querySelector('#sheet .btnrow');
  ok(!!btnrow2 && cs(btnrow2, 'bottom') === '-12px' && cs(btnrow2, 'position') === 'sticky',
    'F143n: a fitting sheet carries the same row rule (bottom ' + (btnrow2 ? cs(btnrow2, 'bottom') : 'n/a') + ') — the Chromium probe proves its buttons do not move');
  ok(!!doc.querySelector('#yn-yes') && !!doc.querySelector('#yn-no'),
    'F143o: the fitting sheet still renders both answer buttons');

  // A grid (flex) sheet: the rule must NOT apply — the confirm row
  // is position:relative and must keep bottom:0 (else it shifts in
  // flow and its absolute #gridmore cue rides with it).
  const tiles = Array.from({ length: 12 }, (_, i) => '<div class="gcard" style="height:170px"><div class="nm"><span class="nmtext">テスト' + (i + 1) + '</span></div></div>').join('');
  const gridHtml = '<div class="ttl">カードの選択</div><div class="sub">選んでください（必須）</div>'
    + '<div class="sheet-scroll"><div class="grid">' + tiles + '</div></div>'
    + '<div class="btnrow"><button class="bigbtn" id="grid-confirm">決定（あと1枚）</button></div>';
  ev('sheetOpen(' + JSON.stringify(gridHtml) + '); document.querySelector("#sheet").classList.add("flexsheet")');
  await sleep(100);
  const btnrow3 = doc.querySelector('#sheet .btnrow');
  ok(!!btnrow3, 'F143p: the grid sheet renders its confirm row');
  if (btnrow3) {
    ok(cs(btnrow3, 'position') === 'relative',
      'F143q: the grid btnrow stays relative (position ' + cs(btnrow3, 'position') + ')');
    ok(cs(btnrow3, 'bottom') === '0px',
      'F143r: the grid btnrow keeps bottom:0 (bottom ' + cs(btnrow3, 'bottom') + ' — no 12px flow shift, #gridmore stays put)');
  }
  ok(!!doc.querySelector('#grid-confirm'),
    'F143s: the grid confirm button is still rendered');
  ok(!ev('__fx.error'), 'F143t: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU143 CHECKS PASSED' : failures + ' FIXBU143 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });
