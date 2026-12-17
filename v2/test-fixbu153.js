'use strict';
/* test-fixbu153.js — fix-bu153-1218 (run47, 2026-12-18).
 *
 * BU-153: at 620h in 毎回 mode answering chain 3, the chain
 * dock's bottom sat 14px below the screen and the パス
 * explanation (.sub — what passing commits to) was cut in half
 * at the fold (run47: dock y122 h512 bottom634 on a 620
 * screen, pass button visible, explanation unreadable).
 *
 * Mechanism: the dock anchored absolute to #app's bottom, and
 * #app is a min-height:100dvh flex column whose in-flow stack
 * grows past the screen when the header grows (logline wrapping
 * to 2 lines under a chain bar). The height cap
 * (100dvh - 108) was never the problem — the ANCHOR sank below
 * the fold with #app's bottom.
 *
 * Fix: the dock is fixed to the viewport like the sheet wrap
 * (layout-fix J1), centred at #app's own max-width (430) so the
 * normal seat is unchanged; peek keeps the -50% centring in its
 * translate. The cap also takes the sheet's conservative
 * visible height (--appvh) so a shrunken visible area shrinks
 * the dock (candidate list absorbs) instead of clipping its
 * foot. The tray stays absolute (ctpeek-1116 rejection stands —
 * a different seat with a different objection).
 *
 * Pinned by source + jsdom computed style below; the live
 * geometry proof is the Chromium probe in
 * hidden_files/fix-bu153-1218/probe/ (before: dock bottom 671 /
 * sub y622-661 off a 620 screen; after: bottom 620 / sub
 * y571-610 fully readable, both heights, peek intact).
 */
const fs = require('fs');
const path = require('path');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); }
catch (e) { console.log('SKIP: jsdom not resolvable (set NODE_PATH)'); process.exit(0); }

const V2 = __dirname;
const html = fs.readFileSync(path.join(V2, 'index.html'), 'utf8');
let failures = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS' : 'FAIL'), label); if (!cond) failures++; };

// ---------- BU-153 source pins ----------
{
  const dockRule = (html.match(/#dock\{[^}]*\}/) || [''])[0];
  ok(/position:fixed/.test(dockRule) && /bottom:0/.test(dockRule),
    'F153a: the dock anchors fixed to the viewport bottom, not to #app (header growth cannot sink it)');
  ok(/left:50%/.test(dockRule) && /width:min\(430px,100%\)/.test(dockRule) && /transform:translateX\(-50%\)/.test(dockRule),
    'F153b: centred at #app\'s own 430 cap — the normal seat is unchanged on wide screens');
  ok(/background:#171208[;}]/.test(dockRule) && /z-index:40/.test(dockRule),
    'F153c: opaque ground and z40 unchanged (fx-ui G1, stacking order intact)');
  const dockOn = (html.match(/#dock\.on\{[^}]*\}/) || [''])[0];
  ok(/display:flex/.test(dockOn) &&
     /max-height:min\(calc\(100dvh - 108px\),calc\(var\(--appvh,100dvh\) - 108px\)\)/.test(dockOn),
    'F153d: open dock is a flex column capped at the conservative visible height - 108 (sheet discipline)');
  const peekRule = (html.match(/#app\.dockpeek #dock\{[^}]*\}/) || [''])[0];
  ok(/transform:translate\(-50%,calc\(100% - 64px\)\)/.test(peekRule),
    'F153e: peek slide keeps the -50% centring (header strip seat unchanged)');
  const candsRule = (html.match(/#dock \.cands\{[^}]*\}/) || [''])[0];
  ok(/overflow-y:auto/.test(candsRule) && /min-height:0/.test(candsRule) && /flex:1 1 auto/.test(candsRule),
    'F153f: only the candidate list absorbs height loss; パス row and .sub stay pinned inside');
  const trayRule = (html.match(/#chainui\{[^}]*\}/) || [''])[0];
  ok(/position:absolute/.test(trayRule),
    'F153g: the chain tray stays absolute against #app (ctpeek-1116 rejection untouched)');
  const sheetRule = (html.match(/#sheetwrap\{[^}]*\}/) || [''])[0];
  ok(/position:fixed/.test(sheetRule),
    'F153h: sheet wrap fixed anchor intact (the precedent this follows)');
}

// ---------- computed style in jsdom ----------
{
  const dom = new JSDOM(html, { url: 'http://localhost/v2/', pretendToBeVisual: true });
  const { window } = dom;
  const dock = window.document.getElementById('dock');
  ok(!!dock, 'F153i: #dock exists in the static markup');
  const cs = window.getComputedStyle(dock);
  ok(cs.position === 'fixed', 'F153j: computed position is fixed (got ' + cs.position + ')');
  ok(cs.bottom === '0px', 'F153k: computed bottom is 0 (got ' + cs.bottom + ')');
  ok(cs.display === 'none', 'F153l: dock starts hidden (got ' + cs.display + ')');
}

console.log(failures ? ('FAILURES: ' + failures) : 'ALL F153 CHECKS PASSED');
process.exit(failures ? 1 : 0);
