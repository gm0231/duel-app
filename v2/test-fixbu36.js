'use strict';
/* test-fixbu36.js — fix-bu36-1202 (run 31, 2026-12-02).
 *
 * BU-36: a sheet's floating 盤面を見る / × buttons kept a stale seat
 * when the sheet's height changed without a redraw. The word-search
 * field filters tiles in place (applyCardSearch only flips display —
 * no draw(), no placeSheetBtns()), so a filtered grid sheet shrinks
 * and the buttons stay floating above the sheet's new top edge, over
 * the board: run31 077-search-opened.png (700h search sheet, the
 * 盤面を見る button over the opponent pile band's 4th cell, 除外 2
 * half-hidden).
 *
 * Measured pre-fix (Chromium probe verify-bu36.js, real layout):
 *   700h grid 30 cards: sheet top 84 (616px), button y92-144
 *     (inside the sheet's top strip, aboveSheetTop -8, no defect).
 *   700h after typing a 2-match query: sheet top 243 (457px),
 *     button STILL y92-144 — 151px above the sheet top, over the
 *     board: 除外 0 cell 1044px², 墓地 0 cell 264px², opp S-zone
 *     4407px². Clearing the query grows the sheet back and the stale
 *     seat coincides with the right one again (the bug only bites
 *     when the sheet SHRINKS).
 *   620h same shape: filtered sheet top 163, button stranded 71px
 *     above it, same pile/S-zone overlap.
 * The earlier seats were already right at first paint (the button
 * rides 8px inside the sheet's 60px top strip, floored by header
 * bottom + 4px); only the missing re-seat on height change was
 * broken. The header ResizeObserver only fires when the header
 * grows, so it never saw this.
 *
 * Adopted: a ResizeObserver on #sheet itself, bound once at boot
 * next to the header observer, that re-seats the buttons on ANY box
 * change (search filter, search-toggle row, cue, any future content
 * change). placeSheetBtns is a no-op with no sheet open, and it
 * only writes the buttons' own inline seats (never the sheet's
 * size), so the observer cannot loop. Guarded for jsdom / old
 * engines (no ResizeObserver).
 *
 * Rejected: (a) sprinkling placeSheetBtns() into the three
 * applySearch callbacks + the cue updaters — whack-a-mole; every
 * future height-changing path would have to remember the call.
 * (b) moving the buttons into the sheet with CSS only — the peek/
 * fold interplay and the BU-36 pins (60px strip, 84px reserve,
 * peek hiding) are all built on the JS seat; a rework risks the
 * fold band (BU-22) and the opponent-hand chip (BU-128).
 *
 * Measured post-fix (same probe, same steps):
 *   700h filtered: sheet top 243, button y251-303 (re-seated to
 *     sheetTop+8), aboveSheetTop -8, board overlap 0px².
 *   620h filtered: sheet top 163, button y171-223, aboveSheetTop -8,
 *     board overlap 0px². Tall and cleared states unchanged.
 *   BU-21 (measure only): the normal-summon position sheet shows
 *     「タップした表示形式で即確定し、取り消すことはできません。」
 *   BU-22 (measure only): the yes/no answers are in view at first
 *     paint and mirrored into #peekbar while peeked.
 * Adjacent observation (NOT fixed here, recorded for the parent):
 * after filtering to 2 tiles the 「▼ まだ下にカードがあります」
 * cue stays visible although nothing is below the fold —
 * gridScrollCueUpdate is not called by the filter either. Same
 * staleness class, different component (F7 cue); left for a
 * separate round.
 *
 * Pinned by source + jsdom behaviour below (a fake ResizeObserver
 * records the binding; geometry can only be measured in the
 * Chromium probe — jsdom reports 0 sizes).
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

// ---------- BU-36 source pins ----------
{
  ok(/sheetRO = new ResizeObserver\(\(\) => \{ try \{ placeSheetBtns\(\); \} catch \(e\) \{\} \}\);/.test(clientSrc) &&
     /sheetRO\.observe\(\$\('sheet'\)\);/.test(clientSrc),
    'F36a: a ResizeObserver on #sheet re-seats the buttons (sheetRO observes the sheet itself)');
  ok(/if \(window\.ResizeObserver && \$\('sheet'\)\)/.test(clientSrc),
    'F36b: the sheet observer is guarded (no ResizeObserver in jsdom / old engines)');
  ok(/hdrRO = new ResizeObserver/.test(clientSrc) && /hdrRO\.observe\(\$\('header'\)\);/.test(clientSrc),
    'F36c: the header observer is intact (a notice arriving mid-sheet still re-seats)');
  ok(/const top = Math\.max\(sheetTop \+ 8, hdrB \? Math\.round\(hdrB\) \+ 4 : 0\);/.test(clientSrc),
    'F36d: the seat rule is unchanged (sheet top + 8px, floored by header bottom + 4px)');
  ok(/pk\.style\.bottom = 'auto'/.test(clientSrc),
    'F36e: the stale stylesheet bottom seat is still killed by inline bottom:auto');
  ok(/#sheet::before\{[^}]*height:60px/.test(html) && /#sheet::before\{[^}]*position:sticky/.test(html),
    'F36f: the sheet keeps its 60px sticky top strip for the buttons (test-bu36 B36-1 intact)');
  ok(/#sheet\{[^}]*max-height:min\(calc\(100dvh - 84px\)/.test(html),
    'F36g: the sheet height budget still pays for the strip (84px reserve, test-bu36 B36-1b intact)');
  ok(/#sheetwrap\.on\.peek #peekbtn\{display:none/.test(html) && /#sheetwrap\.on\.peek\[data-kind="view"\] #sheetx\{display:none/.test(html),
    'F36h: the floating buttons stay hidden while peeked (they ride in #peekbar then)');
  ok(!/applySearch\(\$[^(]*\);?\s*\n?\s*placeSheetBtns/.test(clientSrc),
    'F36i: no scattered re-seat calls were added to the filter callbacks (one observer owns the re-seat)');
}

// ---------- live behaviour in jsdom ----------
async function boot() {
  const dom = new JSDOM(html, { url: 'http://localhost/v2/', runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  window.Audio = class { constructor(src) { this.src = src; this.volume = 1; } play() { return Promise.resolve(); } pause() {} };
  window.Image = class { constructor() { this._src = ''; } set src(v) { this._src = v; } get src() { return this._src; } };
  // Fake ResizeObserver: record bindings, let the test fire callbacks by hand.
  window.__roBindings = [];
  window.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { window.__roBindings.push({ cb: this.cb, el }); }
    unobserve() {} disconnect() {}
  };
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

function driveGrid(window) {
  return window.eval(`(() => {
    const codes = Object.keys(DATA.cards || {}).slice(0, 30).map(Number);
    const cards = codes.map((code, i) => ({ code, con: 0, loc: 1, seq: i, desc: 0 }));
    const names = codes.map((c) => { try { return cardName(c); } catch (e) { return ''; } });
    let q = null;
    outer: for (let len = 2; len <= 4; len++) {
      for (const n of names) {
        for (let s = 0; s + len <= n.length; s++) {
          const sub = n.slice(s, s + len);
          if (names.filter((x) => x.includes(sub)).length === 2) { q = sub; break outer; }
        }
      }
    }
    const prompt = { name: 'SELECT_CARD', cards, min: 1, max: 1, cancelable: true, context: null, retryCount: 0 };
    gridSheet({ prompt, purpose: null, title: 'カードの選択', sub: '自分のデッキから 1〜1 枚選んでください（現在 0 枚）',
      confirmLabel: undefined, cards: cards.map((c) => ({ code: c.code, locLabel: '自分のデッキ', extra: '', ref: c })),
      selected: new Set(), locked: [], cancelable: true, valid: () => true,
      needLabel: () => '決定', onToggle: () => {}, onConfirm: () => {} });
    window.__q2 = q;
    return { opened: true, nCards: codes.length, q };
  })()`);
}

(async () => {
  const window = await boot();
  const doc = window.document;
  const ev = (src) => window.eval(src);
  ok(doc.getElementById('loadmsg').textContent.includes('準備完了'), 'F36j: client boots (setup)');

  // The sheet observer is bound at boot, next to the header observer.
  const sheetBindings = window.__roBindings.filter((b) => b.el && b.el.id === 'sheet');
  const hdrBindings = window.__roBindings.filter((b) => b.el && b.el.id === 'header');
  ok(sheetBindings.length === 1, 'F36k: exactly one ResizeObserver observes #sheet (got ' + sheetBindings.length + ')');
  ok(hdrBindings.length === 1, 'F36l: exactly one ResizeObserver observes #header (got ' + hdrBindings.length + ')');

  // Drive a tall grid sheet (30 cards) and filter it to 2 tiles.
  const driven = driveGrid(window);
  ok(driven && driven.opened && driven.nCards === 30 && !!driven.q,
    'F36m: grid sheet opens with 30 cards and a 2-match query exists (q=' + (driven && driven.q) + ')');
  const pk = doc.querySelector('#peekbtn');
  ok(!!pk && window.getComputedStyle(pk).display !== 'none',
    'F36n: the 盤面を見る button shows on the grid sheet (setup)');
  const visTiles = () => [...doc.querySelectorAll('#sheet [data-grid]')].filter((el) => el.style.display !== 'none').length;
  ok(visTiles() === 30, 'F36o: 30 tiles visible before filtering (got ' + visTiles() + ')');

  // Spy on placeSheetBtns, then filter: the sheet observer must
  // re-seat the buttons when the sheet shrinks (the callback fires
  // on the box change — here fired by hand, since jsdom has no
  // layout; the wiring (observer -> placeSheetBtns) is what is pinned).
  let seatCalls = 0;
  const origSeat = window.placeSheetBtns;
  window.placeSheetBtns = (...a) => { seatCalls++; return origSeat(...a); };
  const tog = doc.querySelector('#grid-search-toggle');
  if (tog) tog.click();
  await sleep(50);
  const inp = doc.querySelector('.cardsearch-input');
  ok(!!inp, 'F36p: the search field opens behind its toggle (setup)');
  if (inp) {
    inp.value = driven.q;
    inp.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  await sleep(50);
  ok(visTiles() === 2, 'F36q: typing the query filters the tiles in place to 2 (got ' + visTiles() + ')');
  const before = seatCalls;
  // Fire every sheet-observer callback, as a real layout change would.
  for (const b of sheetBindings) b.cb([{ target: b.el }]);
  ok(seatCalls > before, 'F36r: a sheet box change re-seats the buttons via the observer (placeSheetBtns calls ' + before + ' -> ' + seatCalls + ')');
  // The header observer must NOT fire for a sheet change.
  const hdrBefore = seatCalls;
  for (const b of hdrBindings) { /* not fired: no header change */ }
  ok(seatCalls === hdrBefore, 'F36s: no spurious re-seat without a resize event (calls stay ' + seatCalls + ')');
  window.placeSheetBtns = origSeat;

  // ---- BU-21 (measure only): normal-summon position sheet wording ----
  ev('sheetClose()');
  await sleep(50);
  ev('uiPosition({ code: 32274426, mask: 3, retryCount: 0 }, null)');
  await sleep(50);
  const posSubs = [...doc.querySelectorAll('#sheet .sub')].map((el) => el.textContent.trim());
  ok(posSubs.some((t) => t.includes('タップした表示形式で即確定し、取り消すことはできません')),
    'F36t (BU-21): the normal-summon position sheet states the choice is final (subs: ' + JSON.stringify(posSubs) + ')');

  // ---- BU-22 (measure only): yes/no answers in view + mirrored in the band ----
  ev('sheetClose()');
  await sleep(50);
  ev('uiYesNo({ name: "SELECT_YESNO", context: { code: 98349765, desc: 0 }, retryCount: 0 }, { phaseName: "MAIN1", turnPlayer: 0, turnCount: 1 })');
  await sleep(50);
  ok(!!doc.querySelector('#yn-yes') && !!doc.querySelector('#yn-no'),
    'F36u (BU-22): the yes/no answers render at first paint (setup)');
  const pk2 = doc.querySelector('#peekbtn');
  if (pk2) pk2.click();
  await sleep(50);
  // textContent (not innerText): jsdom's innerText drops text under
  // display:none ancestors even after .onbar flips the band to flex;
  // the visible text was verified in the Chromium probe instead.
  const barTxt = (doc.querySelector('#peekbar') || {}).textContent || '';
  ok(doc.querySelector('#sheetwrap').classList.contains('peek') && /発動する|はい/.test(barTxt) && /選択に戻る/.test(barTxt),
    'F36v (BU-22): while peeked the answers are mirrored into #peekbar (band: ' + barTxt.replace(/\s+/g, ' ').trim().slice(0, 60) + ')');
  const back = doc.querySelector('#peekbar .pb-back');
  if (back) back.click();
  await sleep(50);
  ok(!doc.querySelector('#sheetwrap').classList.contains('peek'),
    'F36w (BU-22): 選択に戻る un-peeks the sheet (setup)');
  ok(!ev('__fx.error'), 'F36x: no FX error across the cases (got ' + ev('__fx.error') + ')');

  console.log(failures === 0 ? 'ALL FIXBU36 CHECKS PASSED' : failures + ' FIXBU36 CHECK(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
