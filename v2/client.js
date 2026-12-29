'use strict';
/* client.js — tap-first phone UI for the ocgcore client (Phase 1).
   Interaction semantics follow YGOPro/EDOPro conventions: actions are listed
   on the card, placement/position happen on the field, chain responses are a
   dock with numbered chain links shown in the mid bar. The client only ever
   answers prompts the core issues — it never invents game actions. */
const E = window.Engine;
const $ = (id) => document.getElementById(id);

let DATA = null;
let duel = null;
let HP = 0; // core seat occupied by the human (0 = first player, 1 = second player)
let currentPrompt = null;   // {prompt, resolve} while a human prompt is open
let cmdPromptOpen = false;  // BU-02: an idle/battle command prompt is on screen
let actionMap = new Map();  // "con:loc:seq" -> [{label, bytes}] for idle/battle prompts
let pendingTap = null;      // triage-#2: a board tap buffered during the no-prompt window {key, at}
let phaseAction = null;     // {label, bytes} for the phase button
let menuActions = [];       // extra idle actions (hand shuffle)
let placeCtx = null;        // active SELECT_PLACE/DISFIELD interaction
let lastPlaceCard = null;   // {key, code, kind} of a just-chosen summon/set ('summon'), hand spell/trap activation ('activate'), or effect-chosen card to place ('effect', BU-151) — BU-53: names the SELECT_PLACE banner
let lastPlaceSel = null;    // BU-21: {con, loc, seq} of the placement answer just sent (position sheet names it)
let pendingAttacker = null; // {code} of a just-chosen 攻撃 action (BATTLECMD)
let promptAttacker = null;  // pendingAttacker, bound to the prompt it preceded
let dismissedChains = new Set(); // chain-candidate dismissals (this chain only)
let dismissedDuel = new Map();   // chain-candidate dismissals (whole duel): duelKey (card+effect class) -> {code, desc, loc}
// start-screen choices (Phase 2 item 5)
let myDeckKey = 'ishizu', opDeckKey = 'gg', firstChoice = 'first';
let autoPassFlashUntil = 0;

function cardName(code) { return (DATA && DATA.names[code]) || ('#' + code); }
// Token card data (BU-102, 2026-11-15): tokens are NOT pool cards —
// data.json carries only their names (綿毛トークン / ドッペル・
// トークン), deliberately no cards row, so the pool stays 362 and
// every count built from DATA.cards keys is untouched. But the
// display layer resolves a card through cardData(), and a null row
// made tokens invisible to it: isMonster() was false, so the field
// ATK/DEF plate never printed for a token and the detail surfaces
// (resident preview / info pop / card-info sheet) showed no stats
// at all. The rows below mirror the engine's TOKEN_CARD_DATA
// (engine.js — the babelcdb values the core registers) in the
// data.json row shape, and cardData() falls back to them.
// 16401 = TYPE_MONSTER|TYPE_NORMAL|TYPE_TOKEN; attribute 8 = WIND,
// 32 = DARK; race 1024 = Plant, 1 = Warrior.
const TOKEN_CARD_DATA = {
  15341822: { code: 15341822, alias: 0, setcodes: [], type: 16401, level: 1, lscale: 0, rscale: 0, attribute: 8, race: 1024, atk: 0, def: 0, link_marker: 0 },
  15341823: { code: 15341823, alias: 0, setcodes: [], type: 16401, level: 1, lscale: 0, rscale: 0, attribute: 8, race: 1024, atk: 0, def: 0, link_marker: 0 },
  53855410: { code: 53855410, alias: 0, setcodes: [], type: 16401, level: 1, lscale: 0, rscale: 0, attribute: 32, race: 1, atk: 400, def: 400, link_marker: 0 },
  53855411: { code: 53855411, alias: 0, setcodes: [], type: 16401, level: 1, lscale: 0, rscale: 0, attribute: 32, race: 1, atk: 400, def: 400, link_marker: 0 },
};
function cardData(code) { return (DATA && DATA.cards[code]) || TOKEN_CARD_DATA[code] || null; }
// ---- per-card illustrations (decided 2026-11-03: the user supplies
// an image per card and each is applied as it arrives; cards without
// an entry keep the shared placeholder art — the fallback IS the
// default). Files: ../assets/card-art-<slug>-s.jpg (tiles, hand,
// grid, preview, ghosts) and ../assets/card-art-<slug>.jpg (the big
// cut-in card). Cropping rule (user, 2026-11-03, all cards): when
// the art does not fit a window, keep the TOP and cut from the
// bottom — never crop the head. That is why artInline pins
// background-position to top; the delivered files are themselves
// top-anchored crops.
const CARD_ART = { 99937011: 'mudora', 62320425: 'agido', 16135253: 'agido', 25926710: 'kelbek', 63542003: 'keldo', 31525442: 'zolga', 86605515: 'cardan', 46148485: 'sphinx', 38699854: 'taiyou', 14087893: 'tsuki', 79106360: 'chaospod', 9350312: 'oka', 62133026: 'hana', 36745317: 'mori', 14108995: 'kakan', 15079028: 'carbon', 55702233: 'silky', 36898537: 'horus', 98715423: 'hakamori', 45409943: 'luce', 30100551: 'minerva', 82633039: 'castel', 62967433: 'baromett', 37706769: 'pluto', 21368273: 'trilo', 63101468: 'hyperion', 17484499: 'gensei', 51208877: 'bakudan', 89041555: 'bakudan-ishizu', 35726888: 'fukuso', 16435215: 'michizure', 67037924: 'kyoshin', 78625592: 'gofuu', 51612489: 'soudo', 46652477: 'yogen', 29228529: 'yogen-ishizu', 83764718: 'sosei', 71593652: 'hangyaku', 6351147: 'rollback' }; // 剣神官ムドラ / 古衛兵アギド / 古尖兵ケルベク / 宿神像ケルドウ / 予見者ゾルガ / 賢瑞官カルダーン / 転輪のスフィンクス / 太陽の書 / 月の書 / カオスポッド / 丘と芽吹の春化精 / 花と野原の春化精 / 森と目覚の春化精 / 春化精の花冠 / 地久神－カルボン / 生きる偲びのシルキィ / メタファイズ・ホルス・ドラゴン (user art 2026-11-03) / 墓守の罠 (user art 2026-11-04, 18th delivery — the first TRAP with individual art, and a keycard-activation presentation target) / 宵闇のルーチェ (user art 2026-11-05, 19th delivery — an Ishizu keycard, so its summon cut-in and the Keycard BGM stage resolve this art too) / ライトロード・セイント ミネルバ (user art 2026-11-05, 20th delivery — a regular CARD_ART entry, not a keycard; see ART_FOCUS for her band exception) / 鳥銃士カステル (user art 2026-11-06, 21st delivery — a regular CARD_ART entry, not a keycard; no ART_FOCUS — his head sits high enough that both detail bands frame it under center top) / 神羊樹バロメット (user art 2026-11-06, 22nd delivery — a regular CARD_ART entry, not a keycard; the first painting delivered at 3:4 (1086x1448) instead of 2:3, so the big file keeps the FULL height and takes its 640:882 window horizontally (x=35, width 1051 — the 35px comes off the left edge, background only); the small file is the standard top-anchored square; see ART_FOCUS for her band exception) / 冥府の執行者 プルート (user art 2026-11-06, 23rd delivery — a regular CARD_ART entry, not a keycard; no ART_FOCUS — his face sits high (~16-25% of the big file) so both detail bands frame head, wings and the star orb under center top) / マナドゥム・トリロスークタ (user art 2026-11-06, 24th delivery — a regular CARD_ART entry, not a keycard; no ART_FOCUS — his helmeted head sits high (face ~17-19% of the big file) so both detail bands frame helmet, face and torso under center top) / マスターフレア・ヒュペリオン (user art 2026-11-06, 25th delivery — a regular CARD_ART entry, NOT a keycard (removed from the keycard list by the user's decision, so no keycard list or test is touched); no ART_FOCUS — his winged helmet sits high (crest ~4%, masked face ~10-13% of the big file) so both detail bands frame helmet, face and torso under center top; this registration completes the Ishizu EXTRA deck — every one of its cards now has individual art) / 現世と冥界の逆転 (user art 2026-11-06, 26th delivery — a TRAP and an Ishizu keycard that fires on ACTIVATION: the keycardact stage art resolves this BIG file through CARD_ART exactly like 《墓守の罠》, and 17484499 was already in KEYCARD_ACTIVATE_CODES, so the keycard lists themselves are untouched; no deck-scoped override; see ART_FOCUS for its band exception) / 運命の抱く爆弾 (user art 2026-11-07, 27th delivery — a regular CARD_ART entry, a TRAP, not a keycard; no ART_FOCUS — the demon's face sits high (~10-20% of the big file, the horned head spanning ~4-27%) and the chest flash core sits at ~26-54%, so both detail bands frame head and flash under center top; the Ishizu deck runs its own painting of the same card — see DECK_ART) / 生贄の抱く爆弾 (user art 2026-11-07 — by the user's instruction this card REUSES the bakudan-ishizu painting (the boy with the glowing bomb in his chest) as its common art: it is registered on the 'bakudan-ishizu' slug and shares that slug's delivered big/small files, so no separate files exist; 89041555 is not in the current pool, so no surface resolves it until the pool grows) / おろかな副葬 (user art 2026-11-07, 28th delivery — a regular CARD_ART entry, a SPELL, not a keycard; see ART_FOCUS for its band exception — the subject sits LOW in this painting; the Ishizu deck runs its own painting of the same card — see DECK_ART) / 墓穴の道連れ (user art 2026-11-07, 29th delivery — a regular CARD_ART entry, a SPELL, not a keycard; the painting was delivered at 1025x1535 (1px over the standard 1024x1536 in both dimensions), so the big file applies the standard crop by ratio (full width x the top 1411/1536 of the height -> 640x882) and the small file is the standard top-anchored square; see ART_FOCUS for its band exception — the man's screaming face sits mid-frame (~33-45% of the big file), not high; no deck-scoped override) / 巨神封じの矢 (user art 2026-11-07, 30th delivery — a regular CARD_ART entry, a SPELL, not a keycard; see ART_FOCUS for its band exception — the blue-haired archer's head sits mid-frame (~30-42% of the big file), not high; the Ishizu deck runs its own painting of the same card — see DECK_ART) / 光の護封霊剣 (user art 2026-11-07, 31st delivery — a regular CARD_ART entry, a SPELL, not a keycard; see ART_FOCUS for its band exception — the great central sword's star guard sits mid-frame (~35-52% of the big file, gem ~44%), not high; no deck-scoped override) / 騒動 (user art 2026-11-07, 32nd delivery — a regular CARD_ART entry, a TRAP, not a keycard; see ART_FOCUS for its band exception — the foreground goblin's face sits mid-frame (~37-56% of the big file), not high; no deck-scoped override) / 転生の予言 (user art 2026-11-07, 33rd delivery — a regular CARD_ART entry, a SPELL, not a keycard; see ART_FOCUS for its band exception — the hooded fortune teller's visible face sits mid-frame (~34-39% of the big file, her hooded head spanning ~15-42%) with the glowing card she holds at ~46-56%, not high; the Ishizu deck runs its own painting of the same card — see DECK_ART) / 魔法再生 (user art 2026-11-07 — by the user's instruction this card REUSES the yogen-ishizu painting (the glowing pentagram with a card floating at its center) as its common art: it is registered on the 'yogen-ishizu' slug and shares that slug's delivered big/small files, so no separate files exist; 29228529 is not in the current pool, so no surface resolves it until the pool grows) / 死者蘇生 (user art 2026-11-07, 34th delivery — a regular CARD_ART entry, a SPELL, not a keycard; the registered painting is the NORMAL printing's art (83764718), the one the Ishizu deck runs — the Mai deck's Magic Card printing is a different passcode and is not touched; see ART_FOCUS for its band exception — the green ankh spans ~16-84% of the big file with the star core at its junction at ~49-54%, mid-frame, not high; no deck-scoped override) / 天至る叛逆 (user art 2026-11-08, 35th delivery — a regular CARD_ART entry, a TRAP, not a keycard; see ART_FOCUS for its band exceptions — BOTH paintings needed one, each measured separately; the Ishizu deck runs its own painting of the same card — see DECK_ART; this registration completes the Ishizu deck: every card in its main and extra decks now has individual art) / トランザクション・ロールバック (user art 2026-11-11, 36th delivery — a regular CARD_ART entry, a TRAP, not a keycard; the first card to GRADUATE from STD_ART: it entered the pool in the v12 round with processed standard art, and that registration is retired by this delivery (the std files are deleted with it), so the card resolves its user painting on every surface; see ART_FOCUS for its band exception — the pixel slab sits mid-frame; the Ishizu deck runs its own painting of the same card — see DECK_ART)
// ---- standard art for cards with no user-supplied painting
// (user ruling 2026-11-04: decks other than the original-work
// character decks use YGOPRODeck — ゆごぷろ — images; low quality
// is fine). STD_ART maps passcode -> 'std-<passcode>'; the files
// are that passcode's cropped illustration from YGOPRODeck,
// delivered locally in the same geometry as the user art (big
// 640x882 / small 320x320, JPEG q88) so every surface and the
// deck-select preload treat them identically, with no runtime
// fetch and no blank flash. Resolution order in artSlug:
// DECK_ART override > CARD_ART > STD_ART > placeholder. Registered
// for exactly the 26 cards the Super Quant built-in added
// (2026-11-08 field report: those cards showed the shared
// placeholder on every surface); the pre-existing 63 cards are
// deliberately NOT listed here, so their display — individual
// art or placeholder — stays byte-identical to before.
// Extended 2026-11-08 (env-decks round): the 55 cards newly
// implemented for the Elfennotes / White Forest built-ins are
// registered the same way, so all 81 deck-added cards resolve
// standard art while the original 63 stay untouched.
// Painterly round (2026-11-09, user ruling): EVERY STD_ART file
// now carries the heavy painterly processing the user approved
// from samples — median filter x2, blur, 16-colour quantize,
// saturation x2.2, and a two-layer gradient-shaded canvas
// texture, saved JPEG q90 — applied to the YGOPRODeck cropped
// illustration (the first 81 files' unprocessed originals are
// backed up outside the repo). The same round registers the GG
// deck's 28 previously unlisted cards the same way (generated
// from the cropped illustrations in the standard geometry,
// then processed identically), so all 144 pool cards now
// resolve some art and no surface falls back to the shared
// placeholder. User-supplied paintings (CARD_ART / DECK_ART)
// are untouched and still win resolution.
// 2026-11-11 (36th delivery): 《トランザクション・ロールバック》
// (6351147) received a user painting and graduated to CARD_ART —
// its entry here is retired and its std files are deleted,
// leaving 111 codes. It is the first card to make that move (it
// had entered the pool through this registry in the v12 round).
// 2026-11-11 (Monarch round): the 18 cards newly implemented for
// the Monarch built-in (the first CLASSIC deck) are registered
// the same way, bringing this registry to 129 codes and the pool
// to 165. Their files were generated from the YGOPRODeck cropped
// illustrations in the standard geometry (cover-fit 640x882 /
// 320x320) and processed with the same painterly pipeline
// (re-implemented in approximation; the original script is not
// in the workspace).
const STD_ART = { 1825445: 'std-1825445', 10424147: 'std-10424147', 11646785: 'std-11646785', 12369277: 'std-12369277', 14883228: 'std-14883228', 17063599: 'std-17063599', 20145685: 'std-20145685', 21147203: 'std-21147203', 27480536: 'std-27480536', 29401950: 'std-29401950', 47819246: 'std-47819246', 57031794: 'std-57031794', 57450198: 'std-57450198', 58753372: 'std-58753372', 59975920: 'std-59975920', 66646087: 'std-66646087', 67630394: 'std-67630394', 72332074: 'std-72332074', 73046708: 'std-73046708', 73422829: 'std-73422829', 75493362: 'std-75493362', 84025439: 'std-84025439', 85252081: 'std-85252081', 85374678: 'std-85374678', 92034192: 'std-92034192', 98349765: 'std-98349765', 821049: 'std-821049', 3496543: 'std-3496543', 4398189: 'std-4398189', 5800323: 'std-5800323', 5914858: 'std-5914858', 12375297: 'std-12375297', 13597785: 'std-13597785', 17749468: 'std-17749468', 18158393: 'std-18158393', 21281085: 'std-21281085', 23151193: 'std-23151193', 24092792: 'std-24092792', 24508238: 'std-24508238', 24779554: 'std-24779554', 25592142: 'std-25592142', 29726552: 'std-29726552', 31002402: 'std-31002402', 31924889: 'std-31924889', 35569555: 'std-35569555', 35778533: 'std-35778533', 41373230: 'std-41373230', 41924516: 'std-41924516', 42302563: 'std-42302563', 44508094: 'std-44508094', 50590801: 'std-50590801', 50954680: 'std-50954680', 51522296: 'std-51522296', 53971455: 'std-53971455', 59432181: 'std-59432181', 59581480: 'std-59581480', 60145298: 'std-60145298', 60303688: 'std-60303688', 60921537: 'std-60921537', 61980241: 'std-61980241', 62849088: 'std-62849088', 62995268: 'std-62995268', 64491754: 'std-64491754', 64880894: 'std-64880894', 67750322: 'std-67750322', 69680031: 'std-69680031', 70913714: 'std-70913714', 72444406: 'std-72444406', 73355772: 'std-73355772', 76666602: 'std-76666602', 77313225: 'std-77313225', 78397661: 'std-78397661', 80532587: 'std-80532587', 82044279: 'std-82044279', 82956214: 'std-82956214', 85065943: 'std-85065943', 85976588: 'std-85976588', 94192409: 'std-94192409', 98385955: 'std-98385955', 98506199: 'std-98506199', 99289828: 'std-99289828', 2694423: 'std-2694423', 6498706: 'std-6498706', 8505920: 'std-8505920', 12580477: 'std-12580477', 12923641: 'std-12923641', 25955164: 'std-25955164', 26746975: 'std-26746975', 31548215: 'std-31548215', 33055499: 'std-33055499', 34771947: 'std-34771947', 34904525: 'std-34904525', 35026117: 'std-35026117', 40605147: 'std-40605147', 45223540: 'std-45223540', 45725480: 'std-45725480', 53194323: 'std-53194323', 60176682: 'std-60176682', 61398234: 'std-61398234', 62340868: 'std-62340868', 62411811: 'std-62411811', 73628505: 'std-73628505', 74003290: 'std-74003290', 89208725: 'std-89208725', 96661780: 'std-96661780', 97783338: 'std-97783338', 97940434: 'std-97940434', 98434877: 'std-98434877', 99551425: 'std-99551425', 74848038: 'std-74848038', 28958464: 'std-28958464', 31596518: 'std-31596518', 96570609: 'std-96570609', 23064604: 'std-23064604', 67584223: 'std-67584223', 95457011: 'std-95457011', 59463312: 'std-59463312', 9748752: 'std-9748752', 87288189: 'std-87288189', 69230391: 'std-69230391', 22842126: 'std-22842126', 33609262: 'std-33609262', 9283801: 'std-9283801', 63899196: 'std-63899196', 79844764: 'std-79844764', 61466310: 'std-61466310', 5795980: 'std-5795980', 54241725: 'std-54241725', 18235309: 'std-18235309' , 691925: 'std-691925', 4031928: 'std-4031928', 4779823: 'std-4779823', 4906301: 'std-4906301', 5318639: 'std-5318639', 7183277: 'std-7183277', 7572887: 'std-7572887', 8131171: 'std-8131171', 9596126: 'std-9596126', 10719350: 'std-10719350', 12014404: 'std-12014404', 18144506: 'std-18144506', 21502796: 'std-21502796', 22201234: 'std-22201234', 22624373: 'std-22624373', 22993208: 'std-22993208', 23015896: 'std-23015896', 23205979: 'std-23205979', 26202165: 'std-26202165', 31560081: 'std-31560081', 33184167: 'std-33184167', 33420078: 'std-33420078', 34460239: 'std-34460239', 34853266: 'std-34853266', 37043180: 'std-37043180', 38798785: 'std-38798785', 38910263: 'std-38910263', 40737112: 'std-40737112', 44095762: 'std-44095762', 44178886: 'std-44178886', 46411259: 'std-46411259', 46772449: 'std-46772449', 48739166: 'std-48739166', 53129443: 'std-53129443', 53582587: 'std-53582587', 54149433: 'std-54149433', 55144522: 'std-55144522', 57103969: 'std-57103969', 57554544: 'std-57554544', 57774843: 'std-57774843', 58996430: 'std-58996430', 59019082: 'std-59019082', 59388357: 'std-59388357', 61441708: 'std-61441708', 63519819: 'std-63519819', 66413481: 'std-66413481', 67441435: 'std-67441435', 69000994: 'std-69000994', 71044499: 'std-71044499', 71413901: 'std-71413901', 72989439: 'std-72989439', 73580471: 'std-73580471', 74131780: 'std-74131780', 74845897: 'std-74845897', 76922029: 'std-76922029', 77558536: 'std-77558536', 78010363: 'std-78010363', 82301904: 'std-82301904', 83555666: 'std-83555666', 87910978: 'std-87910978', 88240808: 'std-88240808', 94381039: 'std-94381039', 94886282: 'std-94886282', 95169481: 'std-95169481', 95503687: 'std-95503687', 96235275: 'std-96235275', 96594609: 'std-96594609', 97077563: 'std-97077563', 97169186: 'std-97169186', 1498130: 'std-1498130', 2511717: 'std-2511717', 49721904: 'std-49721904', 75116619: 'std-75116619', 78792195: 'std-78792195', 83039729: 'std-83039729', 74094021: 'std-74094021', 48505422: 'std-48505422', 95519486: 'std-95519486', 27782503: 'std-27782503', 64398890: 'std-64398890', 90397998: 'std-90397998', 61737116: 'std-61737116', 72345736: 'std-72345736', 54031490: 'std-54031490', 32807846: 'std-32807846', 27821104: 'std-27821104', 27178262: 'std-27178262', 29981921: 'std-29981921', 1828513: 'std-1828513', 50321796: 'std-50321796', 26593852: 'std-26593852', 68184115: 'std-68184115', 69207766: 'std-69207766', 21790410: 'std-21790410', 94573223: 'std-94573223', 21977828: 'std-21977828', 2461031: 'std-2461031', 95395761: 'std-95395761', 52601736: 'std-52601736', 65844845: 'std-65844845', 28985331: 'std-28985331', 65192027: 'std-65192027', 16550875: 'std-16550875', 38643567: 'std-38643567', 81439173: 'std-81439173', 44505297: 'std-44505297', 26211048: 'std-26211048', 47805931: 'std-47805931', 581014: 'std-581014', 37926346: 'std-37926346', 91188343: 'std-91188343', 64734921: 'std-64734921', 39552864: 'std-39552864', 28573958: 'std-28573958', 55794644: 'std-55794644', 17266660: 'std-17266660', 12171659: 'std-12171659', 1353770: 'std-1353770', 54977057: 'std-54977057', 56433456: 'std-56433456', 38120068: 'std-38120068', 81066751: 'std-81066751', 10002346: 'std-10002346', 2766877: 'std-2766877', 1249315: 'std-1249315', 612115: 'std-612115', 1006081: 'std-1006081', 1142880: 'std-1142880', 1546123: 'std-1546123', 2619149: 'std-2619149', 3370104: 'std-3370104', 3659803: 'std-3659803', 5373478: 'std-5373478', 5556499: 'std-5556499', 5975022: 'std-5975022', 7573135: 'std-7573135', 10443957: 'std-10443957', 11747708: 'std-11747708', 13839120: 'std-13839120', 15341821: 'std-15341821', 20932152: 'std-20932152', 23171610: 'std-23171610', 23571046: 'std-23571046', 23893227: 'std-23893227', 24696097: 'std-24696097', 25924653: 'std-25924653', 27346636: 'std-27346636', 28912357: 'std-28912357', 29021114: 'std-29021114', 29357956: 'std-29357956', 29975188: 'std-29975188', 33652635: 'std-33652635', 35224440: 'std-35224440', 37630732: 'std-37630732', 37993923: 'std-37993923', 41172955: 'std-41172955', 41470137: 'std-41470137', 42810973: 'std-42810973', 42940404: 'std-42940404', 48156348: 'std-48156348', 50091196: 'std-50091196', 53855409: 'std-53855409', 55010259: 'std-55010259', 56364287: 'std-56364287', 56410040: 'std-56410040', 57731460: 'std-57731460', 58069384: 'std-58069384', 59281922: 'std-59281922', 59771339: 'std-59771339', 60600126: 'std-60600126', 60800381: 'std-60800381', 63031396: 'std-63031396', 63977008: 'std-63977008', 63995093: 'std-63995093', 64599569: 'std-64599569', 67968069: 'std-67968069', 70095154: 'std-70095154', 70342110: 'std-70342110', 73285669: 'std-73285669', 74157028: 'std-74157028', 74860293: 'std-74860293', 77642288: 'std-77642288', 78349103: 'std-78349103', 78868776: 'std-78868776', 78922939: 'std-78922939', 79229522: 'std-79229522', 84058253: 'std-84058253', 84749824: 'std-84749824', 86445415: 'std-86445415', 86686671: 'std-86686671', 90582719: 'std-90582719', 90953320: 'std-90953320', 92373006: 'std-92373006', 96216229: 'std-96216229', 96363153: 'std-96363153', 97268402: 'std-97268402', 98891840: 'std-98891840' }; // マジックカード「死者蘇生」 / 超量合神－マグナフォーメーション / 超量機艦マグナキャリア / 超量機獣エアロボロス / 超量士ブルーレイヤー / タイフーン / 風の天翼ミラドーラ / エクシーズ・アーマー・フォートレス / ミニマリアン / アーマード・シャーク / 奈落の落とし穴 / 超量機神剣－マグナスレイヤー / 超量機獣マグナライガー / 超量機獣ラスターレックス / 超量妖精アルファン / 超量士レッドレイヤー / 超量妖精ゼータン / FA－ダーク・ナイト・ランサー / 超量必殺アルファンボール / アーマード・エクシーズ / 超量士ホワイトレイヤー / ヴィンゴルヴの祝福 / 超量機神王グレート・マグナス / 超量機獣グランパルス / 超量士グリーンレイヤー / 超量士ブラックレイヤー / 第１９層『襲来干渉！漆黒の超量士！！』 / ヴィサス＝アムリターラ / 白き森の罪宝 / 白き森の魔女 / 白き森の幻妖 / 調獄神ジュノーラ / 燿ける聖詩の獄神精 / 耀聖の花詩ルキナ / 贖罪神女 / 伍世壊浄心 / 魔轟神レヴェルゼブル / 断罪のディアベルスター / エルフェンノーツ～狂奏のラプソディア～ / D.D.クロウ / 白き森のルシア / 白き森のアステーリャ / 粘糸壊獣クモグス / 凶導の福音 / アーカナイト・マジシャン / 凶導の聖告 / 白き森にはいるべからず / 灰燼竜バスタード / 白き森の魔狼シルウィア / 獄花の大燿聖ストリチア / スターダスト・ドラゴン / エルフェンノーツ～託選のアリスティア～ / クリスタルウィング・シンクロ・ドラゴン / 凶導の白き天底 / 赫聖の妖騎士 / 融合識別 / 耀聖の波詩ディーナ / 白魔女ディアベルゼ / 教導の聖女エクレシア / 凶導の葬列 / 白き森のリゼット / 妖眼の相剣師 / 白き森のわざわいなり / エルフェンノーツ～廻郷のパラレリズム～ / スターダスト・チャージ・ウォリアー / スカル・マイスター / 教導の騎士フルルドリス / 古神ハストール / エニグマスター・パックビット / 教導の雷霆フルルドリス / 聖痕喰らいし竜 / 白き森の魔性ルシエラ / 黒き竜のエクレシア / 旧神ヌトス / クリアウィング・シンクロ・ドラゴン / ドラグマ・パニッシュメント / 聖アザミナ / 耀聖の月詩フォルトナ / 強制脱出装置 / 白き森のシルヴィ / ウィンドペガサス＠イグニスター / 白き森のいいつたえ / メデューサ・ワーム / 融合派兵 / 合体魔神－ゲート・ガーディアン / サンダー・ボルト / 闇の護封剣 / 雷魔神－サンガ / 闇の守護神－ダーク・ガーディアン / 墓穴ホール / 地雷蜘蛛の餌食 / ラビリンス・ウォール・シャドウ / 雷風魔神－ゲート・ガーディアン / 迷宮の重魔戦車 / 神の通告 / 沼地の魔道王 / 七星の宝刀 / ダーク・エレメント / 魔風衝撃波 / 風水魔神－ゲート・ガーディアン / 風魔神－ヒューガ / 迷宮に潜むシャドウ・グール / テラ・フォーミング / 迷い風 / メタバース / フォース・オブ・ガーディアン / 水雷魔神－ゲート・ガーディアン / カオスハンター / 水魔神－スーガ / 迷宮の魔戦車 / 死者転生 / 冥帝王エイドス / 天帝アイテール / 冥帝エレボス / 源帝従騎テセラ / 天帝従騎イデア / 冥帝従騎エイドス / 邪帝ガイウス / 怨邪帝ガイウス / 爆炎帝テスタロス / 汎神の帝王 / 帝王の深怨 / 叛逆の帝王 / 帝王の策略 / 帝王の烈旋 / 帝王の開岩 / 帝王の轟毅 / 真源の帝王 / 連撃の帝王 / 六武衆の影武者 / 真六武衆－カゲキ / 真六武衆－キザン / 真六武衆－エニシ / 六武衆の露払い / 六武衆の師範 / 真六武衆－ミズホ / 真六武衆－シナイ / 六武衆－ザンジ / 六武衆－イロウ / 六武衆－ヤイチ / 六武衆－カモン / 六武衆のご隠居 / 六武衆の結束 / 紫炎の狼煙 / 増援 / 六武衆の荒行 / 六武衆の理 / 真六武衆－シエン / 六武衆の影－紫炎 / 氷結界の龍 ブリューナク / A・O・J カタストル / 甲虫装機 ダンセル / 甲虫装機 ホーネット / 甲虫装機 センチピード / 甲虫装機 ギガマンティス / 甲虫装機 ギガウィービル / 甲虫装機 グルフ / 甲虫装機 アーマイゼ / 甲虫装機 ホッパー / 甲虫装機 ギガグリオル / 終末の騎士 / ダーク・アームド・ドラゴン / 甲虫装機の魔剣 ゼクトキャリバー / 甲虫装機の宝珠 / おろかな埋葬 / 甲虫装機 エクサビートル / 甲虫装機 エクサスタッグ / No.20 蟻岩土ブリリアント / ダイガスタ・エメラル / インヴェルズ・ローチ / 神秘の代行者 アース / 創造の代行者 ヴィーナス / 神聖なる球体 / 奇跡の代行者 ジュピター / マスター・ヒュペリオン / 朱光の宣告者 / 天空の使者 ゼラディアス / 神の居城－ヴァルハラ / 天空の宝札 / 天空の聖域 / トレード・イン / 神罰 / ガチガチガンテツ / ダイガスタ・フェニクス / 聖光の宣告者
// ---- deck-scoped art overrides (user decision 2026-11-03): a card
// can carry a DIFFERENT illustration while it belongs to a specific
// deck. DECK_ART maps deck id (the data.json decks key) -> passcode
// -> slug, and resolution prefers it over CARD_ART whenever the
// caller supplies the deck context of the card instance. First
// entries: the three Vernusylph sisters (Mori, Hana, Oka) wear
// their Egyptian illustrations only inside the Ishizu deck; in
// any other deck — a future Neuron-imported deck among them —
// they fall back to their plain art on their own. The 4th entry
// extends the same treatment to 《春化精の花冠》 (14108995), the
// sisters' own spell: its Egyptian variant lives here, while
// the forest painting stays in CARD_ART as the plain art any
// other deck sees. The 5th entry is 《地久神－カルボン》
// (15079028), the first MONSTER with an override: the giant
// wears gold-and-hieroglyph regalia inside the Ishizu deck
// and stays bare stone anywhere else. The 6th entry is
// 《生きる偲びのシルキィ》 (55702233): the translucent girl
// wears an Egyptian white dress with a gold sash inside the
// Ishizu deck, and keeps her plain room painting anywhere
// else. The 7th entry is 《宵闇のルーチェ》 (45409943,
// user art 2026-11-05, the deck-override companion to the
// 19th delivery): the white-winged painting stays in
// CARD_ART as the plain art any other deck sees, while
// inside the Ishizu deck — the only deck that runs her —
// she wears the all-gold Egyptian form (golden wings,
// Eye-of-Horus shields, the pyramids and the Nile below).
// As a keycard, her summon cut-in inside an Ishizu duel
// resolves this art too. The 8th entry is 《ライトロード・
// セイント ミネルバ》 (30100551, user art 2026-11-05, the
// deck-override companion to the 20th delivery): the
// floating cathedral painting stays in CARD_ART as the
// plain art any other deck sees, while inside the Ishizu
// deck she floats over an Egyptian temple hall instead —
// blue-and-gold feathered wings, hieroglyph pillars, the
// same owl on her hand. Like Luce she is an EXTRA-deck
// monster; unlike her she is not a keycard, so no cut-in
// or BGM surface keys off this entry. Generic by design:
// new decks and cards are data, not branches.
// The 14th entry is 《運命の抱く爆弾》 (51208877,
// user art 2026-11-07, the deck-override companion to the
// 27th delivery): the dark demon painting stays in
// CARD_ART as the plain art any other deck sees, while
// inside the Ishizu deck a boy with the glowing bomb
// grown into his chest takes its place instead. It is
// a TRAP and not a keycard, so no cut-in or BGM surface
// keys off this entry. Judged separately for ART_FOCUS
// like the other pairs: no exception — the boy's face
// sits at the very top of the frame (head ~5-27% of the
// delivered big file), so center top seats his face in
// the pop band and face, torso and the chest glow (core
// ~40-60%) in the sheet band.
// The 15th entry is 《おろかな副葬》 (35726888,
// user art 2026-11-07, the deck-override companion to
// the 28th delivery): the purple graveyard painting
// stays in CARD_ART as the plain art any other deck
// sees, while inside the Ishizu deck an Egyptian tomb
// takes its place — a mummified hand gripping a
// bouquet of white lilies over a gold winged collar
// with an ankh pendant, under a hieroglyph-carved
// stele. It is a SPELL and not a keycard, so no cut-in
// or BGM surface keys off this entry. Judged separately
// for ART_FOCUS like the other pairs: BOTH paintings
// take an exception here — their subjects sit low
// (see the ART_FOCUS notes at entries 10 and 11).
// The 16th entry is 《巨神封じの矢》 (67037924,
// user art 2026-11-07, the deck-override companion to
// the 30th delivery): the blue-haired archer painting
// stays in CARD_ART as the plain art any other deck
// sees, while inside the Ishizu deck a white-robed
// archer with a golden bow takes its place instead,
// loosing a shining arrow at the blue giant god
// looming over the temple. It is a SPELL and not a
// keycard, so no cut-in or BGM surface keys off this
// entry. Judged separately for ART_FOCUS like the
// other pairs: BOTH paintings take an exception
// here — their archers' faces sit mid-frame (see
// the ART_FOCUS notes at entries 13 and 14).
// The 17th entry is 《転生の予言》 (46652477,
// user art 2026-11-07, the deck-override companion to
// the 33rd delivery): the hooded fortune teller
// painting stays in CARD_ART as the plain art any
// other deck sees, while inside the Ishizu deck a
// glowing golden pentagram with a card floating at
// its center takes its place instead, raised over a
// golden cauldron by a hooded figure with clawed
// hands. The painting is the second delivered at
// 3:4 (1086x1448) instead of 2:3, so its big file
// follows the baromett method — full height kept,
// the 640:882 window taken horizontally (x=35,
// width 1051) — and the small file is the standard
// top-anchored square. The same painting also
// serves 《魔法再生》 as its common art through
// CARD_ART (see the CARD_ART note there). It is a
// SPELL and not a keycard, so no cut-in or BGM
// surface keys off this entry. Judged separately
// for ART_FOCUS like the other pairs: BOTH paintings
// take an exception here (see the ART_FOCUS notes
// at entries 17 and 18).
const DECK_ART = { ishizu: { 36745317: 'mori-ishizu', 62133026: 'hana-ishizu', 9350312: 'oka-ishizu', 14108995: 'kakan-ishizu', 15079028: 'carbon-ishizu', 55702233: 'silky-ishizu', 45409943: 'luce-ishizu', 30100551: 'minerva-ishizu', 82633039: 'castel-ishizu', 62967433: 'baromett-ishizu', 37706769: 'pluto-ishizu', 21368273: 'trilo-ishizu', 63101468: 'hyperion-ishizu', 51208877: 'bakudan-ishizu', 35726888: 'fukuso-ishizu', 67037924: 'kyoshin-ishizu', 46652477: 'yogen-ishizu', 71593652: 'hangyaku-ishizu', 6351147: 'rollback-ishizu', 28958464: 'sosei' }, gg: { 28958464: 'sosei' } }; // 森と目覚の春化精 / 花と野原の春化精 / 丘と芽吹の春化精 / 春化精の花冠 / 地久神－カルボン / 生きる偲びのシルキィ / 宵闇のルーチェ / ライトロード・セイント ミネルバ / 鳥銃士カステル / 神羊樹バロメット / 冥府の執行者 プルート / マナドゥム・トリロスークタ / マスターフレア・ヒュペリオン / 運命の抱く爆弾 / おろかな副葬 / 巨神封じの矢 / 転生の予言 / 天至る叛逆 / トランザクション・ロールバック (Egyptian art, Ishizu deck only — the 19th DECK_ART entry: the museum stone tablet under scan above, Ishizu's face with the great golden eye headdress filling the lower tier) / マジックカード「死者蘇生」 (28958464 — NOT its own painting: by the user's rule, 2026-11-11, the Magic Card printing REUSES the classic 《死者蘇生》 painting 'sosei' (83764718, 34th delivery) inside the CHARACTER decks only — the 20th ishizu entry above, and the FIRST gg entry, both pointing at the one 'sosei' slug; everywhere else — environment themes, imported decks, the player's side — the printing keeps its STD_ART registration, which is therefore NOT retired. There is no 'sosei-ishizu' painting: the classic printing resolves 'sosei' through CARD_ART in every deck, so both entries name that same slug)
// Which deck each core seat is playing this duel ([seat0, seat1]),
// set at duel start; nulls outside a duel. Every art surface
// derives its deck context from the seat that owns the card
// instance, never from the viewing seat — the override follows
// the deck, not the chair.
let seatDeckKeys = [null, null];
function deckKeyOfSeat(p) { return (p === 0 || p === 1) ? seatDeckKeys[p] : null; }
// Deck context for code-only surfaces (a preview without an
// instance ref, the name catalogue): the deck key when exactly
// one of the two duel decks contains the code — the only case
// where "the deck it belongs to" is unambiguous without an
// instance. In both or neither -> null (base art).
function deckKeyOfCode(code) {
  if (code == null || !DATA || !DATA.decks) return null;
  const found = new Set();
  for (let p = 0; p < 2; p++) {
    const k = seatDeckKeys[p]; if (!k) continue;
    const d = deckListOf(k); if (!d) continue;
    if ((d.main || []).includes(code) || (d.extra || []).includes(code)) found.add(k);
  }
  return found.size === 1 ? [...found][0] : null;
}
function artSlug(code, deckKey) {
  if (code == null) return null;
  const over = deckKey ? (DECK_ART[deckKey] || {})[code] : null;
  return over || CARD_ART[code] || STD_ART[code] || null;
}
function cardArtFile(code, big, deckKey) {
  const s = artSlug(code, deckKey);
  return s ? '../assets/card-art-' + s + (big ? '.jpg' : '-s.jpg') : null;
}
// ---- focus exceptions for the wide BIG-art bands (user ruling
// 2026-11-05): the crop rule above stays the default — top
// anchored, 'center top' — but a painting whose subject sits so
// low in the frame that a top-only crop leaves the subject
// essentially OUT of the band may shift its band position, that
// card only. Measured 2026-11-05 over every registered art (26
// slugs) by reproducing both bands (detail sheet 390 x 280, info
// pop 390 x 180, background-size cover) from the delivered big
// files; full table in the brushup cropfix report.
// Re-measured 2026-11-06 for the detail-band-400 round (the
// sheet band grew to 390 x 400; the pop band is unchanged): at
// any position the new sheet window strictly contains the old
// one and the pop window is identical, and the reproductions
// (cropfix band400-<slug>-*) confirm every subject still sits
// inside both bands — all nine exceptions below stand with
// their values unchanged. Only three
// qualified: 《カオスポッド》 — the pod itself sits at y 55-85% of
// the frame, so the band showed the shelf and jar tops only;
// 《宵闇のルーチェ》 (both paintings) — her head and torso sit at
// the sheet band's bottom edge and fall outside the pop band
// entirely, leaving wings and tower. Keyed by slug, so a base art
// and its deck variant are judged — and shifted — separately.
// Consulted only for the BIG file: the bands (.infoart/.popart)
// and the cut-in cards. (On the cut-ins the shift is a numerical
// no-op: the bigcard box, 242 x 334 at phone width, matches the
// 640 x 882 file's aspect to under a pixel of cover overflow, so
// no position can move anything there.) The small square file
// keeps 'center top' everywhere: it is itself a top-anchored
// crop in which every subject already reads fine on tiles, hand
// and grid (measured in the same pass).
// A 4th entry arrived with delivery #20 (measured the same way,
// 2026-11-05): 《ライトロード・セイント ミネルバ》 — her face
// sits at ~43% of the frame, so the sheet band caught it only at
// its bottom edge and the pop band (top 33.5%) missed her
// entirely, showing dome, light rays and banner alone. 40%
// centers her face in the pop band and seats face and torso
// mid-band in the sheet band (before/after reproductions in the
// cropfix folder: minerva-band-{sheet,pop}-{before,after}.jpg).
// A 5th entry arrived the same day with her deck-scoped
// override (the 8th DECK_ART entry), judged separately like
// luce / luce-ishizu: in the Egyptian painting her face sits
// at the same height as the v2 plain painting (eyes ~29% of
// the delivered big file), so center top again pushes her
// face to the pop band's bottom edge with the mouth and chin
// outside it, while 'center 20%' — the same value as the
// plain painting — centers face, torso and owl in both
// bands (reproductions in the cropfix folder:
// minerva-ishizu-band-{sheet,pop}-{top,20}.jpg).
// A 6th entry arrived with delivery #21b (2026-11-06), the
// deck-scoped override for 《鳥銃士カステル》 (the 9th DECK_ART
// entry), judged separately like the other pairs: the plain
// painting needs no exception — his head sits high — but in
// the Egyptian painting the tall nemes headdress pushes his
// face lower (face and beak at ~29-37% of the delivered big
// file), so center top leaves the face at the pop band's
// bottom edge with the beak outside it, while 'center 20%'
// seats the whole head mid-band in both bands (reproductions
// in the cropfix folder: castel-ishizu-band-{sheet,pop}-{top,20}.jpg).
// A 7th entry arrived with delivery #22 (2026-11-06):
// 《神羊樹バロメット》 — her face sits mid-frame (eyes ~47% of
// the delivered big file), so center top leaves the sheet
// band showing wool, horn and vines with the face cut off at
// its bottom edge, and the pop band shows rainbow light and
// vine curls with the sheep essentially absent; 'center 40%'
// seats the whole head — horns, face, muzzle — mid-band in
// both bands (reproductions in the cropfix folder:
// baromett-band-{sheet,pop}-{top,30,40,50}.jpg, with
// -before / -after aliases for the top / 40% pair).
// An 8th entry arrived with delivery #22b (2026-11-06), the
// deck-scoped override for 《神羊樹バロメット》 (the 10th
// DECK_ART entry), judged separately like the other pairs:
// in the Egyptian painting her face sits mid-frame just as
// in the plain one (eyes ~50% of the delivered big file),
// so center top again leaves the pop band showing rainbow
// light and vine curls with the sheep essentially absent,
// while 'center 40%' — the same value as the plain
// painting — seats the whole head, golden crown, horns,
// face, muzzle and ankh collar mid-band in both bands
// (reproductions in the cropfix folder:
// baromett-ishizu-band-{sheet,pop}-{top,40,50}.jpg, with
// -before / -after aliases for the top / 40% pair).
// A 9th entry arrived with delivery #26 (2026-11-06):
// 《現世と冥界の逆転》 — the painting has no human face; its
// subjects are the two warriors mid-frame (the red skeleton's
// skull at ~26-33% of the delivered big file, its ribcage to
// ~45%, the blue armored warrior below it). Center top keeps
// the skeleton in the sheet band, but the pop band (top
// 33.5%) shows the paradise window and the vortex with only
// the demon blade, one arm and the crown of the skull at its
// bottom edge — the subject essentially absent there.
// 'center 30%' seats the skeleton's head and ribcage
// mid-band in both bands (40% was measured too: it starts
// clipping the blade and head at the pop band's top edge).
// Reproductions in the cropfix folder:
// gensei-band-{sheet,pop}-{top,30,40}.jpg, with
// -before / -after aliases for the top / 30% pair.
// A 10th entry arrived with delivery #28 (2026-11-07):
// 《おろかな副葬》 — the painting has no face; its subject
// is the hand risen from the grave gripping a bouquet
// of white flowers, the dropped rings beside it (hand
// and bouquet at ~53-87% of the delivered big file).
// Center top leaves the pop band (top 33.5%) on the
// tombstone and the night sky with the subject entirely
// absent, and clips the hand at the sheet band's bottom
// edge. 'center 80%' seats hand and bouquet exactly in
// the pop band (window ~53-87%) and whole in the sheet
// band.
// An 11th entry arrived the same day with its
// deck-scoped override (the 15th DECK_ART entry),
// judged separately like the other pairs: in the
// Egyptian painting the mummified hand and the lilies
// it grips span ~32-90% of the big file, so center top
// again leaves the pop band on the carved stele alone
// and cuts the hand at the sheet band's bottom edge,
// while 'center 65%' seats the gripping hand and the
// gold collar in the pop band and the whole subject in
// the sheet band.
// A 12th entry arrived with delivery #29 (2026-11-07):
// 《墓穴の道連れ》 — the subjects are the screaming face
// of the man being dragged down (~33-45% of the delivered
// big file) and the great stone fist gripping his leg
// (~55-67%). Center top leaves the pop band (top 33.5%)
// on the night sky, the swirling robe and one reaching
// hand, with the face just below its bottom edge — the
// subject essentially absent there — while 'center 50%'
// seats face and fist in the pop band (window ~33-67%)
// and the whole scene, the two cards clutched in his
// other hand (~72-84%) included, in the sheet band.
// Reproductions in the cropfix folder:
// michizure-band-{sheet,pop}-{top,50}.jpg, with
// -before / -after aliases for the top / 50% pair.
// A 13th entry arrived with delivery #30 (2026-11-07):
// 《巨神封じの矢》 — the subject is the blue-haired
// archer drawing her great winged bow; her head spans
// ~30-42% of the delivered big file (face ~34-40%),
// mid-frame, not high. Center top leaves the pop band
// (top 33.5%) on the bellowing giant (face ~8-24%)
// and the bow's upper wing with the archer's face
// just below its bottom edge — the subject
// essentially absent there — while 'center 40%'
// seats her whole head and drawing arms in the pop
// band (window ~27-60%) and head, torso, bow and
// the giant's face in the sheet band.
// A 14th entry arrived the same day with its
// deck-scoped override (the 16th DECK_ART entry),
// judged separately like the other pairs: in the
// Egyptian painting the white-robed archer's face
// sits under her hood at ~37-44% of the big file.
// Center top leaves the pop band on the blue giant
// god and the temple pillars with the archer
// entirely absent, while 'center 40%' seats her
// hooded head, face and golden bow in the pop band
// (window ~27-60%) and her whole figure, the god
// and the temple in the sheet band.
// Reproductions in the cropfix folder:
// kyoshin-band-{sheet,pop}-{top,40}.jpg and
// kyoshin-ishizu-band-{sheet,pop}-{top,40}.jpg, with
// -before / -after aliases for the top / 40% pairs.
// A 15th entry arrived with delivery #31
// (2026-11-07): 《光の護封霊剣》 — the subject is the
// great central sword of the three golden swords; its
// star guard spans ~35-52% of the delivered big file
// (gem ~44%), mid-frame, not high, and the sword's
// pommel tops out at ~33%. Center top leaves the
// pop band (top 33.5%) on the green light burst and
// the two flanking swords' star tops with only the
// central pommel tips showing at its bottom edge —
// the main subject cropped away there — while
// 'center 40%' seats the central star guard mid
// pop band (window ~27-60%) and keeps all three
// guards and most of the blades in the sheet band
// (window ~10-85%). Reproductions in the cropfix
// folder: gofuu-band-{sheet,pop}-{top,40}.jpg, with
// -before / -after aliases for the top / 40% pair.
// A 16th entry arrived with delivery #32
// (2026-11-07): 《騒動》 — the subject is the
// foreground goblin fleeing the shadow monster; his
// face spans ~37-56% of the delivered big file,
// mid-frame, not high (the shadow monster's glowing
// face sits high at ~10-20%). Center top leaves the
// pop band (top 33.5%) on the shadow monster alone
// with the goblin's face entirely below its bottom
// edge — the main subject absent there — while
// 'center 40%' seats the goblin's whole face in the
// pop band (window ~27-60%) and his whole figure,
// the two goblins behind him and the monster in the
// sheet band (window ~10-85%). Reproductions in the
// cropfix folder:
// soudo-band-{sheet,pop}-{top,40}.jpg, with
// -before / -after aliases for the top / 40% pair.
// A 17th entry arrived with delivery #33
// (2026-11-07): 《転生の予言》 — the subject is the
// hooded fortune teller at her table; her hooded
// head spans ~15-42% of the delivered big file,
// her visible face sits at ~34-39% and the glowing
// card she holds at ~46-56%, mid-frame, not high.
// Center top leaves the pop band (top 33.5%) on
// the curtains, skulls and the hood's crown with
// her face just below its bottom edge and the
// glowing card entirely out — the subject
// essentially absent there — while 'center 40%'
// seats her face, the candles and the glowing
// card in the pop band (window ~27-60%) and head,
// face, card and both her hands in the sheet band
// (window ~10-85%).
// An 18th entry arrived the same day with its
// deck-scoped override (the 17th DECK_ART entry),
// judged separately like the other pairs: in the
// pentagram painting the golden star spans
// ~22-65% of the big file with the card floating
// at its center at ~40-50% and the hooded figure's
// head at ~8-38%. Center top leaves the pop band
// on the hood, the clawed hands and the star's top
// point alone — the star's center and its card
// cropped away — while 'center 30%' seats the
// star from its top point through the central
// card, with the figure's glowing eyes, in the pop
// band (window ~20-53%) and star, card, hands and
// the golden cauldron in the sheet band (window
// ~8-82%); 'center 40%' was measured and rejected
// here — it clips the star's top point and the
// figure's eyes at the pop band's top edge.
// Reproductions in the cropfix folder:
// yogen-band-{sheet,pop}-{top,40}.jpg and
// yogen-ishizu-band-{sheet,pop}-{top,30,40}.jpg,
// with -before / -after aliases for the top /
// adopted pairs.
// A 19th entry arrived with delivery #34
// (2026-11-07): 《死者蘇生》 — the subject is the
// green ankh floating in a burst of blue light;
// the ankh is one tall subject spanning ~16-84%
// of the delivered big file (loop ~16-52%,
// crossbar ~45-58%), with the star core at its
// junction at ~49-54%, mid-frame, not high.
// Center top leaves the pop band (top 33.5%) on
// the light rays and the loop's top arc alone —
// the ankh itself essentially absent there — and
// cuts the ankh's bottom tip (~84%) out of the
// sheet band (top ~74.5%), while 'center 40%'
// seats the loop's lower half, the whole crossbar
// and the star core in the pop band (window
// ~27-60%) and frames the whole ankh, tip
// included, in the sheet band (window ~10-85%);
// 'center 50%' was measured and rejected here —
// its pop window (~33-67%) loses almost all of
// the loop. Reproductions in the cropfix folder:
// sosei-band-{sheet,pop}-{top,40,50}.jpg, with
// -before / -after aliases for the top / 40% pair.
// A 20th entry arrived with delivery #35
// (2026-11-08): 《天至る叛逆》 — the subject is the
// white-robed figure with black wings flying up
// toward the sun: the sun sits at ~10-24% of the
// delivered big file, the hair/head mass at
// ~34-52% and the torso with its red-gem sash at
// ~50-62%. Center top leaves the pop band (top
// 33.5%) on the sun and the great wing alone —
// the figure itself essentially absent there —
// while 'center 40%' seats the head and the whole
// upper body in the pop band (window ~27-60%)
// and frames sun and figure together in the sheet
// band (window ~10-85%); 'center 30%' was
// measured and rejected — its pop window
// (~20-54%) pushes the torso and sash onto the
// band's bottom edge. Reproductions in the
// cropfix folder:
// hangyaku-band-{sheet,pop}-{top,30,40,50}.jpg.
// A 21st entry arrived with the same delivery's
// deck-scoped override, judged separately like
// the other pairs: hangyaku-ishizu — in the
// Egyptian painting the gold-and-teal armored
// figure stands with its back to the viewer,
// gazing up at the sun: the helmeted head spans
// ~28-42% of the big file, the chest and shoulder
// armor ~40-60% (the red-gem shoulder guards
// ~55-70%). Center top leaves the pop band on
// the sun and clouds with only the helmet's crest
// tips at its bottom edge — the figure again
// essentially absent — while 'center 30%' seats
// the helmeted head mid-band with shoulders and
// chest armor in the pop band (window ~20-54%)
// and frames sun, head and both red-gem guards
// in the sheet band (window ~8-82%); 'center 40%'
// was measured and rejected — it pushes the
// helmet crest onto the pop band's top edge and
// drops the sun out of the pop band entirely.
// Reproductions in the cropfix folder:
// hangyaku-ishizu-band-{sheet,pop}-{top,20,30,40}.jpg.
const ART_FOCUS = { chaospod: 'center 85%', luce: 'center 38%', 'luce-ishizu': 'center 38%', minerva: 'center 20%', 'minerva-ishizu': 'center 20%', 'castel-ishizu': 'center 20%', baromett: 'center 40%', 'baromett-ishizu': 'center 40%', gensei: 'center 30%', fukuso: 'center 80%', 'fukuso-ishizu': 'center 65%', michizure: 'center 50%', kyoshin: 'center 40%', 'kyoshin-ishizu': 'center 40%', gofuu: 'center 40%', soudo: 'center 40%', yogen: 'center 40%', 'yogen-ishizu': 'center 30%', sosei: 'center 40%', hangyaku: 'center 40%', 'hangyaku-ishizu': 'center 30%', rollback: 'center 30%', 'rollback-ishizu': 'center 85%' };
function artPosition(code, big, deckKey) {
  if (!big) return 'center top';
  const s = artSlug(code, deckKey);
  return (s && ART_FOCUS[s]) || 'center top';
}
// inline style for an HTML-string surface (tile art, hand, preview,
// grid cards): empty string for unlisted codes, so their markup is
// byte-identical to before.
function artCss(code, big, deckKey) {
  const f = cardArtFile(code, big, deckKey);
  return f ? 'background-image:url(' + f + ');background-position:' + artPosition(code, big, deckKey) : '';
}
function artInline(code, big, deckKey) {
  const css = artCss(code, big, deckKey);
  return css ? ' style="' + css + '"' : '';
}
// DOM-element surfaces (cut-in big cards, FX ghosts): set the same
// two properties directly; a no-op for unlisted codes.
function artApply(el, code, big, deckKey) {
  const f = code != null ? cardArtFile(code, big, deckKey) : null;
  if (!f || !el) return;
  el.style.backgroundImage = 'url(' + f + ')';
  el.style.backgroundPosition = artPosition(code, big, deckKey);
}
const artPreloaded = new Set();
function preloadCardArt(deckKeys) {
  // start-screen preload (user spec: art is fetched from deck-select
  // time so no surface ever flashes blank or '?'): warm every listed
  // art whose card sits in one of the given decks, both sizes.
  if (!DATA || !DATA.decks) return;
  const files = new Set();
  for (const k of deckKeys) {
    const d = deckListOf(k); if (!d) continue;
    for (const c of (d.main || []).concat(d.extra || [])) {
      if (!CARD_ART[c] && !STD_ART[c] && !(DECK_ART[k] || {})[c]) continue;
      for (const big of [false, true]) {
        const f1 = cardArtFile(c, big); if (f1) files.add(f1);
        // the deck-scoped variant too (DECK_ART): a Mori in the
        // Ishizu deck paints mori-ishizu from the first frame, and
        // the base file stays warm for code-only surfaces whose
        // context resolves the other way.
        const f2 = cardArtFile(c, big, k); if (f2) files.add(f2);
      }
    }
  }
  for (const f of files) {
    if (!artPreloaded.has(f)) { artPreloaded.add(f); const im = new Image(); im.src = f; }
  }
}
// deck-select page: display names + the live selection summary
// above the start button (what is chosen, on one line, always
// current — the page's seg handlers refresh it on every change).
function deckDisplayName(k) {
  if (SAVED_DECKS[k]) return SAVED_DECKS[k].name;
  return { gg: 'ゲート・ガーディアン', superquant: '超量', elfennotes: 'エルフェンノーツ', whiteforest: '白き森', monarch: '帝王', lightsworn: 'ライトロード', fireking: '炎王', chaos: 'カオス', sixsam: '六武衆', inzektor: '甲虫装機', agents: '代行者', gladiator: '剣闘獣', cyber: 'サイバー流', junkdoppel: 'ジャンド', gadget: 'ガジェット' }[k] || 'MILLENNIUM PROPHECY';
}
// BU-147: the watch-mode final-LP line — two lines, one seat's LP
// per line (see the resultSub assignment for why the one-liner
// had to go). The '\n' renders via white-space:pre-line on
// #resultSub. Pure: kept separate so the wrap rule is pinnable
// without driving a duel to its end.
function watchFinalLpText(myKey, opKey, myLp, opLp, over) {
  return '最終LP ' + deckDisplayName(myKey) + ' ' + Math.max(0, myLp) + '\n' + deckDisplayName(opKey) + ' ' + Math.max(0, opLp) + over;
}
// deck choice flow (2026-11-08, user design): the deck page shows
// only the current choice per side; changing it walks deck page ->
// category page -> deck modal. The category split is data-driven:
// DATA.decks entries carry a category ('character' / 'genesys' /
// 'classic'); saved (imported) decks form the last category, own
// side only.
const DECK_BLURB = {
  // BU-51 residue (bigfix2-1115): some blurbs carry a zero-width
  // space (\u200b) at a phrase joint. In the deck modal the
  // description column is narrower (~230px), and a blurb with no
  // break opportunity at all was split mid-word by the last-
  // resort overflow wrap (measured: 「エルフェンノーツデ／ッキ」
  // and 「クラシッ／クデッキ」). The joint gives the line a
  // clean place to break; where the line is wide enough the
  // blurb still stands whole.
  ishizu: 'イシズ・墓地を入れ替える逆転のデッキ',
  gg: '三魔神の合体と壁のデッキ',
  // BU-51 residue (bigfix2-1115): shortened by 3 chars — with the
  // name protected (see deckMetaLine), the blurb + pt suffix must
  // still fit the second line whole, or the pt orphans to a third.
  superquant: '超量を重ねてグレート・マグナスを呼ぶ',
  // BU-51: the pt total is appended by deckMetaLine itself, so the
  // blurbs no longer repeat it — shorter lines, fewer mid-name wraps.
  elfennotes: 'Genesys環境テーマの\u200bエルフェンノーツデッキ',
  whiteforest: 'Genesys環境テーマの\u200b白き森デッキ',
  monarch: '従騎から帝を\u200bアドバンス召喚する\u200bクラシックデッキ（領域なし）',
  lightsworn: '墓地を肥やして\u200b裁きの龍を呼ぶ\u200bクラシックデッキ',
  fireking: '破壊されても蘇る\u200bガルドニクスの\u200bクラシックデッキ',
  chaos: '光と闇を除外して\u200b混沌帝龍と開闢を呼ぶ\u200bクラシックデッキ',
  sixsam: '六武衆を並べて\u200b真六武衆－シエンを呼ぶ\u200bクラシックデッキ',
  inzektor: '装備で除去を回す\u200b甲虫装機の\u200bクラシックデッキ',
  agents: '天空の聖域で\u200bヒュペリオンを呼ぶ\u200bクラシックデッキ',
  gladiator: '戦闘で入れ替わり\u200bガイザレスを呼ぶ\u200bクラシックデッキ',
  cyber: 'サイバー・ドラゴンを重ねて\u200bインフィニティを呼ぶ\u200bクラシックデッキ',
  junkdoppel: 'ジャンクとドッペルで\u200bシンクロを重ねる\u200bクラシックデッキ',
  gadget: 'ガジェット同士で\u200bサーチを回す\u200bクラシックデッキ',
};
const DECK_CATEGORIES = [
  { id: 'character', label: 'キャラクターデッキ' },
  { id: 'genesys', label: 'Genesys環境テーマ（2026年10月時点）' },
  { id: 'classic', label: 'クラシックデッキ' },
  { id: 'imported', label: '取り込んだデッキ' },
];
function deckCategoryOf(k) {
  const d = DATA && DATA.decks ? DATA.decks[k] : null;
  return (d && d.category) || 'character';
}
function deckCategoryLabel(id) {
  const c = DECK_CATEGORIES.find(x => x.id === id);
  return c ? c.label : id;
}
let deckCatSide = 'my', deckModalSide = null, deckModalCat = null;
// points are computed mechanically from genesys-data via the same
// NeuronLib validation the import flow uses — never hardcoded; a
// deck whose points are not computed yet simply shows no pt figure.
const deckPtCache = new Map();
function computeDeckPoints() {
  if (!window.NeuronLib || !NeuronLib.dataReady() || !DATA || !DATA.decks) return false;
  let any = false;
  for (const k of Object.keys(DATA.decks)) {
    try {
      const d = DATA.decks[k];
      const val = NeuronLib.validateGenesis({ main: d.main, extra: d.extra, side: [], names: DATA.names });
      deckPtCache.set(k, val.totalPt); any = true;
    } catch (e) {}
  }
  return any;
}
function savedMetaLine(r) {
  return 'メイン' + r.main.length + '枚／EX' + r.extra.length + '枚・' + r.pt + 'pt' + (r.poolOk ? '' : '・未対応カードあり（対戦不可）');
}
function deckMetaLine(k) {
  const rec = SAVED_DECKS[k];
  if (rec) return savedMetaLine(rec);
  const d = DATA && DATA.decks ? DATA.decks[k] : null;
  if (!d) return '';
  let s = 'メイン' + d.main.length + '枚／EX' + d.extra.length + '枚';
  // BU-51 residue (bigfix2-1115): a word joiner (U+2060, invisible)
  // rides both sides of every ・ inside a blurb, so a proper noun
  // containing one (グレート・マグナス) can never split at it —
  // under word-break:keep-all the dot was the only break
  // opportunity inside the name (mirror-measured split:
  // 「グレート・／マグナス」; with the joiners the line breaks at
  // the ／ before the blurb instead and the name stands whole).
  if (DECK_BLURB[k]) s += '／' + DECK_BLURB[k].replace(/・/g, '\u2060・\u2060');
  if (deckPtCache.has(k)) s += '・' + deckPtCache.get(k) + 'pt';
  return s;
}
// BU-52: a deck row's face is the deck's own key card, not the
// shared placeholder (codes verified against data.json). Saved /
// future decks fall back to their first main-deck card, and a
// card with no art at all falls back to the placeholder.
const DECK_KEYCARD = { ishizu: 45409943, gg: 8505920, superquant: 84025439, elfennotes: 13597785, whiteforest: 4398189, monarch: 96570609, lightsworn: 57774843, fireking: 23015896, chaos: 82301904, sixsam: 29981921, inzektor: 44505297, agents: 55794644, gladiator: 48156348, cyber: 70095154, junkdoppel: 60800381, gadget: 28912357 };
function deckThumbSrc(key) {
  let code = DECK_KEYCARD[key];
  if (code == null) { const d = deckListOf(key); if (d && d.main && d.main.length) code = d.main[0]; }
  if (code == null) return null;
  return cardArtFile(code, false, key);
}
function renderDeckCurrents() {
  const fill = (el, key) => {
    if (!el) return;
    const dn = el.querySelector('.dn'), dd = el.querySelector('.dd');
    if (dn) dn.textContent = deckDisplayName(key);
    if (dd) dd.textContent = deckMetaLine(key);
    const img = el.querySelector('img'), src = deckThumbSrc(key);
    if (img && src) img.src = src;
  };
  fill($('mydeckcur'), myDeckKey);
  fill($('opdeckcur'), opDeckKey);
}
function refreshDeckMeta() {
  document.querySelectorAll('.deckrow').forEach(w => {
    const dd = w.querySelector('.dd');
    if (dd && w.dataset.key) dd.textContent = deckMetaLine(w.dataset.key);
  });
  renderDeckCurrents();
  dpTightUpdate(); // BU-82 residue: the pt suffix can grow a row after arrival
}
// ----------------------------------------------------------------
// Neuron import (Phase 1): decks the user imported and saved live
// under keys 'saved:<id>' in SAVED_DECKS, persisted in localStorage
// ('v2saveddecks', via NeuronLib). Built-in decks stay in
// DATA.decks; deckListOf is the single lookup both worlds share, so
// the start flow, the art preload and the deck-context resolution
// never branch on where a deck came from. Saved decks are own-side
// only (the opponent roster stays curated), and a saved deck whose
// cards exceed the current 63-card pool is listed and selectable
// but can never start a duel — refreshStartGate enforces that with
// the reason on the summary line.
const SAVED_DECKS = {};
let savedDeckList = [];
function deckListOf(k) {
  if (!k) return null;
  if (DATA && DATA.decks && DATA.decks[k]) return DATA.decks[k];
  const r = SAVED_DECKS[k];
  return r ? { main: r.main, extra: r.extra } : null;
}
function loadSavedDecks() {
  savedDeckList = [];
  try {
    if (window.NeuronLib) savedDeckList = NeuronLib.loadSavedDecks(localStorage) || [];
  } catch (e) { savedDeckList = []; }
  for (const r of savedDeckList) SAVED_DECKS['saved:' + r.id] = r;
}
loadSavedDecks();
let bootReady = false; // set when the boot load completes (start gate input)
function refreshStartGate() {
  const sb = $('startbtn'); if (!sb || !bootReady) return;
  const rec = SAVED_DECKS[myDeckKey];
  if (rec && !rec.poolOk) { sb.disabled = true; sb.textContent = '未対応カードがあるため開始できません'; }
  else { sb.disabled = false; sb.textContent = 'デュエル開始'; }
}
function updateDeckSum() {
  const el = $('decksum'); if (!el) return;
  const turn = firstChoice === 'first' ? '先攻' : firstChoice === 'second' ? '後攻' : '先攻・後攻ランダム';
  const rec = SAVED_DECKS[myDeckKey];
  // fix-oldbu2-1116 (BU-47, redo): the fix-oldbu-1116 two-line
  // split (decks on line 1, turn alone on line 2) FAILED the
  // live re-verification — the screen still read 「先攻」 alone
  // on line 2, the exact orphan the item was about. A lone word
  // on its own line IS the orphan, whether the <br> was wrapped
  // or deliberate. The turn rides MY line (it is my turn order:
  // 自分：<deck> ／ 先攻), and line 2 carries the whole opponent
  // entry, so neither line is a single word.
  // fix-bu47-1213 (BU-47 residue): that still orphaned the turn
  // phrase when MY deck name was long — a 30-char saved-deck
  // name wrapped line 1 and left 「先攻・後攻ランダム」 alone on
  // its own line (measured 390x620, 2026-12-13). Each line is
  // now a flex row: the label and the turn are fixed, the deck
  // name is the only shrinkable part and ellipsises inside its
  // line (the same display omission the deck row above uses),
  // so no name length can push the turn onto a line of its own.
  // The unsupported-cards note (my deck's) gets its own line
  // below the opponent entry, wrapping at nbHTML unit
  // boundaries (BU-67) — it only appears when the duel cannot
  // start, and squeezing it into line 1 was what stretched the
  // summary to four lines with an extreme name.
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let html = '<span class="dsum-line"><span class="dsum-fix">自分：</span>'
    + '<span class="dsum-name">' + esc(deckDisplayName(myDeckKey)) + '</span>'
    + '<span class="dsum-fix"> ／ ' + turn + '</span></span>'
    + '<span class="dsum-line"><span class="dsum-fix">相手：</span>'
    + '<span class="dsum-name">' + esc(deckDisplayName(opDeckKey)) + '</span></span>';
  if (rec && !rec.poolOk && rec.unsupported && rec.unsupported.length)
    html += '<span class="dsum-line dsum-note">' + nbHTML('未対応：' + rec.unsupported.join('、')) + '</span>';
  el.innerHTML = html;
  // BU-47: shrink-to-fit — step the font down (floor 10.5px)
  // while the summary needs a THIRD line (two lines at 12px /
  // 1.5 = 36px + slack), so a long line 1 still fits. jsdom
  // reports height 0, which reads as "fits" and leaves the
  // size untouched.
  el.style.fontSize = '';
  let fs = 12;
  while (el.scrollHeight > 38 && fs > 10.5) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
  refreshStartGate();
  renderDeckCurrents();
  dpCueUpdate(); // BU-82: a selection change can grow the settings stack
  dpTightUpdate(); // BU-82 residue: and can push it past the region (dp-tight)
}
// BU-82 residue (bigfix2-1115): picking a deck whose current-row
// description wraps to a third line (Monarch is the worst case:
// +27px at 390x620, mirror-measured) pushed the settings stack
// past the region again — the sound row arrived as a 5px sliver
// behind the scroll cue. A third tier, dp-tight, buys back the
// vertical rhythm ONLY while the region actually overflows:
// the update measures with the tier off, then engages it if the
// stack still does not fit, so the arrival state and taller
// screens keep the compact rhythm untouched. If even the tight
// tier overflows (a WebView band shorter than any current
// phone), the BU-82 scroll cue remains as the floor.
// BU-112: this MUST be re-run whenever the deck page becomes
// visible again (finishDeckPick / closeDeckCat / #todeck / the
// boot and rematch landings all do). The selection paths call it
// while the page is display:none — 0 heights read as "fits", so
// the tier never engaged and the sound row stayed cut behind a
// truthful scroll cue (390x620, GG picked: scrollH 448 against
// clientH 421, sound row 25px cut; calling it once while visible
// fits the stack exactly, 444 = 444, and the cue drops). It is
// deliberately NOT called from dpCueUpdate's MutationObserver:
// dpTightUpdate always mutates the class when engaging, which
// would re-trigger the observer into a ping-pong.
function dpTightUpdate() {
  const dp = $('deckpage'); if (!dp) return;
  const m = dp.querySelector('.dp-main'); if (!m) return;
  if (dp.classList.contains('dp-tight')) dp.classList.remove('dp-tight');
  // jsdom reports 0 heights — reads as "fits", tier stays off.
  dp.classList.toggle('dp-tight', m.scrollHeight > m.clientHeight + 1);
}
// BU-82: the deck page's scroll cue (see the CSS note in
// index.html). The class lives on #deckpage; it is on exactly
// while the settings region has more content below the fold.
// jsdom reports 0 heights — the cue stays off there.
let dpCueWired = false;
function dpCueUpdate() {
  const dp = $('deckpage'); if (!dp) return;
  const m = dp.querySelector('.dp-main'); if (!m) return;
  if (!dpCueWired) {
    dpCueWired = true;
    m.addEventListener('scroll', () => dpCueUpdate(), { passive: true });
    window.addEventListener('resize', () => { dpCueUpdate(); dpTightUpdate(); });
    if (window.MutationObserver) new MutationObserver(() => dpCueUpdate()).observe(dp, { attributes: true, attributeFilter: ['style', 'class'] });
  }
  // BU-82: the compact tier for this page rides on the same
  // visible-height signal the duel layout budgets against.
  try { dp.classList.toggle('dp-compact', viewportHeights().baseH <= 700); } catch (e) {}
  const more = m.scrollHeight > m.clientHeight + 1 && (m.scrollTop + m.clientHeight < m.scrollHeight - 1);
  dp.classList.toggle('dp-canscroll', !!more);
}
function syncDeckSelection() {
  document.querySelectorAll('#seg-mydeck button.deck').forEach(b => b.classList.toggle('sel', b.dataset.v === myDeckKey));
  document.querySelectorAll('#seg-mydeck .deck.saveditem').forEach(b => b.classList.toggle('sel', b.dataset.k === myDeckKey));
  // a selected saved deck sits below the built-ins inside the
  // list's own scroll region; bring its row into view so the
  // selection is visible feedback, not just a summary line
  if (myDeckKey && myDeckKey.indexOf('saved:') === 0) {
    const row = document.querySelector('#seg-mydeck .deck.saveditem[data-k="' + myDeckKey + '"]');
    if (row && row.scrollIntoView) { try { row.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
}
function selectMyDeck(key) {
  myDeckKey = key;
  syncDeckSelection();
  preloadCardArt([myDeckKey, opDeckKey]);
  updateDeckSum();
  finishDeckPick();
}
function selectOpDeck(key) {
  opDeckKey = key;
  document.querySelectorAll('#seg-opdeck button.deck').forEach(b => b.classList.toggle('sel', b.dataset.v === opDeckKey));
  preloadCardArt([myDeckKey, opDeckKey]);
  updateDeckSum();
  finishDeckPick();
}
let delArm = null; // {key, until} — two-step delete confirm on the button itself
function renderSavedDecks() {
  const el = $('seg-mydeck'); if (!el) return;
  el.querySelectorAll('.saveditem').forEach(n => n.remove());
  if (savedDeckList.length) {
    const div = document.createElement('div');
    div.className = 'saveddiv saveditem';
    div.textContent = '保存したデッキ';
    el.appendChild(div);
  }
  for (const r of savedDeckList) {
    const key = 'saved:' + r.id;
    const d = document.createElement('div');
    d.className = 'deck saved saveditem' + (myDeckKey === key ? ' sel' : '');
    d.dataset.k = key;
    d.innerHTML = '<img src="' + (deckThumbSrc(key) || '../assets/card-art-placeholder-s.jpg') + '" alt=""><span class="txt"><span class="dn"></span><span class="dd"></span></span><span class="check"></span><button class="decklist-btn">一覧</button><button class="deckdel">削除</button>';
    d.querySelector('.dn').textContent = r.name;
    d.querySelector('.dd').textContent = savedMetaLine(r);
    d.addEventListener('click', () => { playClick(); selectMyDeck(key); });
    d.querySelector('.decklist-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      playClick();
      openDeckView(key);
    });
    const del = d.querySelector('.deckdel');
    del.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const now = Date.now();
      if (!delArm || delArm.key !== key || delArm.until < now) {
        delArm = { key, until: now + 3000 };
        del.textContent = '本当に削除'; del.classList.add('armed');
        setTimeout(() => { if (delArm && delArm.key === key) { delArm = null; renderSavedDecks(); } }, 3200);
        return;
      }
      delArm = null;
      savedDeckList = savedDeckList.filter(x => 'saved:' + x.id !== key);
      delete SAVED_DECKS[key];
      try { if (window.NeuronLib) NeuronLib.storeSavedDecks(localStorage, savedDeckList); } catch (e) {}
      if (myDeckKey === key) myDeckKey = 'ishizu';
      renderSavedDecks(); syncDeckSelection(); updateDeckSum();
    });
    el.appendChild(d);
  }
  if (deckModalSide) applyDeckModalFilter();
}
// ----------------------------------------------------------------
// category page + deck modal: the deck page's current-choice rows
// open the category page for that side; a category opens the modal
// with that category's decks (rows carry a 一覧 button into the
// in-modal contents view); picking a deck closes both and lands
// back on the deck page with the choice applied.
let deckCatImpBtn = null; // kept while detached (opponent side)
function openDeckCat(side) {
  deckCatSide = side;
  $('deckcattitle').textContent = side === 'my' ? '自分のデッキ' : '相手のデッキ';
  // the imported category exists on the own side only. On the
  // opponent side the button is REMOVED from the DOM, not merely
  // display:none'd. Removal alone did not cure the faint remnant
  // seen on the real device, though: the artifact lived in the
  // composited paint of the page's translucent .overlay surface
  // (#0d0b08f5), not in the live DOM — #deckcat's background is
  // fully opaque for exactly that reason (see index.html).
  const imp = $('deckcatimp') || deckCatImpBtn;
  if (imp) {
    deckCatImpBtn = imp;
    if (side === 'my') {
      if (!imp.isConnected) $('deckcatlist').appendChild(imp);
      imp.style.display = '';
    } else {
      imp.remove();
    }
  }
  $('deckpage').style.display = 'none';
  $('deckcat').style.display = 'flex';
}
function closeDeckCat() {
  $('deckcat').style.display = 'none';
  $('deckpage').style.display = 'flex';
  dpTightUpdate(); // BU-112: re-measure now that the page is visible again
}
// mid-duel exit to the deck-selection page (field report
// 2026-11-08): the duel had NO exit of its own — the only buttons
// that left a duel were the result screen's, and the その他
// menu's 選択に戻る merely closed the sheet, so the user could
// get back to deck selection only by reloading the page by hand.
// Follow the result screen's own exit pattern (A-06): stash the
// current selections, reload, and let the boot block below land
// on the deck page with those selections kept.
function quitToDeckSelection() {
  // BU-69: the stash also carries the summary line exactly as it
  // should read on landing, so the inline landing script in
  // index.html can show the CORRECT selections at HTML-parse
  // time — before any external script has loaded — instead of
  // the boot defaults (measured: the summary transiently named
  // the default opponent ゲート・ガーディアン after a return).
  updateDeckSum();
  try { sessionStorage.setItem('v3todeck', JSON.stringify({ my: myDeckKey, op: opDeckKey, first: firstChoice, sum: $('decksum').textContent })); } catch (e) {}
  location.reload();
}
// BU-63: the exit above is IRREVERSIBLE for the duel in progress
// — no result screen, no history, the match simply ceases — and
// the menu's bottom button sits where a sheet's cancel usually
// sits, so a single mis-tap ended a duel outright (the parent's
// verification lost a whole match this way, twice). The menu now
// routes through one confirmation sheet first. Ending stays a
// deliberate two-step act; going back is the sheet's ordinary
// close (button, × or backdrop), which never ends the duel.
function askQuitToDeckSelection() {
  sheetOpenView('<div class="ttl">対局を終了しますか？</div>' +
    '<div class="sub">対局を終了してデッキ選択に戻ります。この対局の記録は残りません。</div>' +
    '<div class="btnrow"><button class="bigbtn" id="quit-confirm">終了する</button>' +
    '<button class="bigbtn sub" id="quit-cancel">対局に戻る</button></div>');
  $('quit-confirm').addEventListener('click', () => { playClick(); quitToDeckSelection(); });
  $('quit-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
}
// the modal lists never carry a scroll offset over from a
// previous view: a leftover horizontal offset once left the deck
// names visibly cut on their left edge after returning from the
// contents view. Reset on every open and every return.
function resetDeckListScroll() {
  for (const id of ['seg-mydeck', 'seg-opdeck']) {
    const el = $(id);
    if (el) { el.scrollTop = 0; el.scrollLeft = 0; }
  }
}
function openDeckModal(cat) {
  deckModalSide = deckCatSide;
  deckModalCat = cat;
  $('deckmodaltitle').textContent = deckCategoryLabel(cat);
  $('deckview').style.display = 'none';
  $('deckmodal').style.display = 'flex';
  applyDeckModalFilter();
  resetDeckListScroll();
  // points appear once genesys-data is in (same lazy load the
  // import panel uses); until then the rows simply carry no pt.
  ensureGenesysData().then(() => { if (computeDeckPoints()) refreshDeckMeta(); });
}
function closeDeckModal() {
  $('deckmodal').style.display = 'none';
  $('deckview').style.display = 'none';
  deckModalSide = null;
  deckModalCat = null;
}
function finishDeckPick() {
  const m = $('deckmodal');
  if (!m || m.style.display === 'none') return;
  closeDeckModal();
  $('deckcat').style.display = 'none';
  $('deckpage').style.display = 'flex';
  dpTightUpdate(); // BU-112: re-measure now that the page is visible again
}
function applyDeckModalFilter() {
  if (!deckModalSide) return;
  const cont = $(deckModalSide === 'my' ? 'seg-mydeck' : 'seg-opdeck');
  $('seg-mydeck').style.display = deckModalSide === 'my' ? '' : 'none';
  $('seg-opdeck').style.display = deckModalSide === 'op' ? '' : 'none';
  let visible = 0;
  Array.prototype.forEach.call(cont.children, (ch) => {
    const c = ch.dataset.cat || (ch.classList.contains('saveditem') ? 'imported' : 'character');
    const show = c === deckModalCat;
    ch.style.display = show ? '' : 'none';
    if (show) visible++;
  });
  const emp = $('deckmodalempty');
  emp.style.display = visible ? 'none' : 'block';
  emp.textContent = deckModalCat === 'imported' ? '取り込んだデッキはまだありません' : '準備中';
}
function deckCardName(code, rec) {
  if (DATA && DATA.names && DATA.names[code]) return DATA.names[code];
  if (rec && rec.names && rec.names[code]) return rec.names[code];
  if (window.NeuronLib && NeuronLib.dataReady()) {
    const nm = NeuronLib._sets().names.get(code);
    if (nm) return nm;
  }
  return 'カード ' + code;
}
function openDeckView(key) {
  const list = deckListOf(key); if (!list) return;
  const rec = SAVED_DECKS[key] || null;
  $('deckviewtitle').textContent = deckDisplayName(key);
  const el = $('deckviewlist');
  el.innerHTML = '';
  const addSec = (label, codes) => {
    const h = document.createElement('div');
    h.className = 'dv-sec';
    h.textContent = label + '（' + codes.length + '枚）';
    el.appendChild(h);
    const seen = new Map();
    for (const c of codes) seen.set(c, (seen.get(c) || 0) + 1);
    for (const [c, n] of seen) {
      const row = document.createElement('div');
      row.className = 'dv-card';
      const nm = document.createElement('span');
      nm.textContent = deckCardName(c, rec);
      row.appendChild(nm);
      if (n > 1) {
        const cnt = document.createElement('span');
        cnt.className = 'cnt';
        cnt.textContent = ' ×' + n;
        row.appendChild(cnt);
      }
      el.appendChild(row);
    }
  };
  addSec('メイン', list.main);
  addSec('エクストラ', list.extra);
  $('seg-mydeck').style.display = 'none';
  $('seg-opdeck').style.display = 'none';
  $('deckmodalempty').style.display = 'none';
  el.scrollTop = 0;
  el.scrollLeft = 0;
  $('deckview').style.display = 'flex';
}
function hideDeckView() {
  $('deckview').style.display = 'none';
  if (deckModalSide) applyDeckModalFilter();
  resetDeckListScroll();
}
// built-in deck rows are generated from DATA.decks (category and
// counts included), ahead of any saved rows already in the list.
function buildDeckRows() {
  if (!DATA || !DATA.decks) return;
  for (const contId of ['seg-mydeck', 'seg-opdeck']) {
    const el = $(contId);
    if (!el || el.dataset.built) continue;
    el.dataset.built = '1';
    const rows = [];
    for (const k of Object.keys(DATA.decks)) {
      const wrap = document.createElement('div');
      wrap.className = 'deckrow';
      wrap.dataset.cat = deckCategoryOf(k);
      wrap.dataset.key = k;
      const b = document.createElement('button');
      b.className = 'deck' + ((contId === 'seg-mydeck' ? myDeckKey : opDeckKey) === k ? ' sel' : '');
      b.dataset.v = k;
      b.innerHTML = '<img src="' + (deckThumbSrc(k) || '../assets/card-art-placeholder-s.jpg') + '" alt=""><span class="txt"><span class="dn"></span><span class="dd"></span></span><span class="check"></span>';
      b.querySelector('.dn').textContent = deckDisplayName(k);
      b.querySelector('.dd').textContent = deckMetaLine(k);
      const vb = document.createElement('button');
      vb.className = 'decklist-btn';
      vb.textContent = '一覧';
      vb.addEventListener('click', (ev) => { ev.stopPropagation(); playClick(); openDeckView(k); });
      wrap.appendChild(b);
      wrap.appendChild(vb);
      rows.push(wrap);
    }
    for (let i = rows.length - 1; i >= 0; i--) el.insertBefore(rows[i], el.firstChild);
  }
}
// deck rows only: the seg containers also hold 一覧 buttons, which
// must never act as selection options (generic wireSeg wires every
// button in the container, so the deck lists get their own wiring).
function wireDeckSeg(id, apply) {
  const el = $(id);
  el.querySelectorAll('button.deck[data-v]').forEach(b => b.addEventListener('click', () => {
    playClick();
    el.querySelectorAll('button.deck[data-v]').forEach(x => x.classList.toggle('sel', x === b));
    apply(b.dataset.v);
  }));
}
// genesys-data.json loads lazily — only the import panel needs it,
// so the boot path and every other test never pay for it. Shape is
// validated by NeuronLib.setData (foreign JSON leaves it unset).
let genesysDataPromise = null;
function ensureGenesysData() {
  if (!window.NeuronLib) return Promise.resolve(false);
  if (NeuronLib.dataReady()) return Promise.resolve(true);
  if (!genesysDataPromise) {
    genesysDataPromise = fetch('genesys-data.json').then(r => r.json()).then(gd => {
      const okd = NeuronLib.setData(gd);
      if (okd && DATA && DATA.names) NeuronLib.addPoolNames(DATA.names);
      return okd;
    }).catch(() => false);
  }
  return genesysDataPromise;
}
let neuronPending = null; // record candidate from the last successful parse
let neuronUrlFetchRunning = false; // re-entry guard: one relay chain at a time (a second paste/click mid-fetch must not start a competing chain over the same panel)
function neuronProvisionalName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return '取り込みデッキ ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function neuronGroupLines(codes, namesSnap) {
  const order = [], count = new Map();
  for (const c of codes) { if (!count.has(c)) { count.set(c, 0); order.push(c); } count.set(c, count.get(c) + 1); }
  return order.map(c => {
    const nm = (namesSnap && namesSnap[c]) || (window.NeuronLib ? NeuronLib.displayName(c) : '#' + c);
    return nm + (count.get(c) > 1 ? ' ×' + count.get(c) : '');
  });
}
function renderNeuronResult(deck, val, pool) {
  const el = $('neuronresult');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let h = '<div class="np-name">' + esc(deck.name) + '</div>';
  const secs = [['メイン', deck.main], ['エクストラ', deck.extra], ['サイド', deck.side]];
  for (const [label, codes] of secs) {
    if (!codes.length && label !== 'メイン') continue;
    h += '<div class="np-sec">' + label + '（' + codes.length + '枚）</div><div class="np-cards">' +
      neuronGroupLines(codes, deck.names).map(esc).join('、') + '</div>';
  }
  if (deck.side.length) h += '<div class="np-pt">※サイドデッキは対戦では使いませんが、ポイント判定には含めています</div>';
  h += '<div class="np-pt">ポイント合計：' + val.totalPt + 'pt（上限100pt）</div>';
  if (!val.ok) {
    h += '<div class="np-ng">このデッキは使えません</div><ul>';
    for (const v of val.violations) {
      h += '<li>' + esc(v.text);
      if (v.items && v.items.length) h += '<div class="np-items">' + v.items.map(esc).join('、') + '</div>';
      h += '</li>';
    }
    h += '</ul>';
  } else if (!pool.ok) {
    h += '<div class="np-warn">Genesisには適合していますが、このアプリでは未対応のカードが含まれています（対戦はまだできません）</div>' +
      '<div class="np-sec">未対応のカード</div><div class="np-items">' + pool.unsupported.map(u => esc(u.name)).join('、') + '</div>';
  } else {
    h += '<div class="np-ok">Genesis適合 ― そのまま対戦できます</div>';
  }
  el.innerHTML = h;
}
// ---- URL import (user spec 2026-11-04: pasting the link is
// enough). The official hosts (neuron.konami.net and
// db.yugioh-card.com) send no CORS headers — verified in a real
// browser from the app's own origin — so a direct fetch always
// fails and the chain then tries public CORS relays in order.
// Every payload is content-checked before use (a real deck page
// carries input.link_value rows), so a relay answering with the
// Neuron app stub or an error page never counts as success. The
// relays are third-party services that can stop without notice;
// when the whole chain fails the panel says so plainly and
// points at the copy-paste fallback instead of failing silently.
//
// Robustness round (2026-11-04, after a real-device total
// failure at 08:35): every candidate relay was re-measured from
// the app's own origin in a real Chromium (full table in
// NOTES.md). Only routes that have actually delivered a deck
// page are in the chain. Design: 20s per attempt, up to 2 rounds
// over the route list with a 3s pause, one 150s deadline shared
// by both hops, and progress callbacks so the panel shows which
// route is being tried. Failures are classified by what the
// relays actually returned:
//   - 'deck' / 'searchlink': usable payloads (success paths).
//   - 'page': a relay DID answer with a real page that is not a
//     deck page. A private deck's share link resolves server-side
//     to the Neuron top page, so when two different routes agree
//     on a non-deck page the chain stops early and the panel
//     reports the link itself (private deck is the main cause)
//     instead of blaming the relays.
//   - nothing usable at all: the relays did not answer; the
//     panel keeps the relay explanation + paste fallback.
const NEURON_FETCH_TIMEOUT_MS = 20000;
const NEURON_FETCH_ROUNDS = 2;
const NEURON_FETCH_ROUND_PAUSE_MS = 3000;
const NEURON_FETCH_BUDGET_MS = 150000;
const NEURON_ROUTES = [
  { id: 'direct', wrap: u => u }, // expected to fail by CORS today; kept first so a future ACAO header just works
  { id: 'allorigins-raw', wrap: u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u) }, // measured working 2026-11-04 (follows the share link's redirect to the deck page)
  { id: 'codetabs', wrap: u => 'https://api.codetabs.com/v1/proxy/?quest=' + encodeURIComponent(u) }, // measured working 2026-11-04
  { id: 'allorigins-get', wrap: u => 'https://api.allorigins.win/get?url=' + encodeURIComponent(u) }, // same service as raw, JSON envelope; a differently-shaped request when raw is refused
];
async function neuronFetchOnce(url, timeoutMs) {
  const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const to = ctl ? setTimeout(() => ctl.abort(), timeoutMs || NEURON_FETCH_TIMEOUT_MS) : null;
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
    if (!r) return { kind: 'error' };
    const text = await r.text().catch(() => '');
    return { kind: r.ok ? 'ok' : 'http', status: r.status, text };
  } catch (e) {
    return { kind: (e && e.name === 'AbortError') ? 'timeout' : 'error' };
  } finally { if (to) clearTimeout(to); }
}
function neuronUnwrapEnvelope(t) {
  if (t && t.includes('"contents"')) { // allorigins /get envelope
    try { const j = JSON.parse(t); if (j && typeof j.contents === 'string') return j.contents; } catch (e) {}
  }
  return t;
}
function neuronLooksLikeDeckHtml(t) {
  return !!t && t.includes('link_value') && t.includes('cid=') && /(monster_list|spell_list|extra_list)/.test(t);
}
function neuronExtractMemberDeckUrl(html) {
  const re = /member_deck\.action\?([^"'<>\s]+)/g;
  let mm;
  while ((mm = re.exec(html))) {
    const q = mm[1].replace(/&amp;/g, '&');
    const cg = /(?:^|&)cgid=([a-f0-9]{32})/.exec(q), dn = /(?:^|&)dno=(\d+)/.exec(q);
    if (cg && dn) return 'https://www.db.yugioh-card.com/yugiohdb/member_deck.action?ope=1&cgid=' + cg[1] + '&dno=' + dn[1];
  }
  return null;
}
// Classify one answered payload. 'junk' covers error bodies,
// rate-limit notices, app stubs and empty answers — none of them
// say anything about the target link, so the chain keeps trying.
function neuronClassifyPayload(t) {
  if (!t) return 'junk';
  if (neuronLooksLikeDeckHtml(t)) return 'deck';
  if (neuronExtractMemberDeckUrl(t)) return 'searchlink';
  if (/<html[\s>]/i.test(t) && t.length > 4000) return 'page';
  return 'junk';
}
async function neuronFetchViaChain(targetUrl, opts) {
  opts = opts || {};
  const onProgress = opts.onProgress || null;
  const deadline = opts.deadline || (Date.now() + NEURON_FETCH_BUDGET_MS);
  const routes = opts.preferredRoute
    ? [opts.preferredRoute, ...NEURON_ROUTES.filter(r => r !== opts.preferredRoute)]
    : NEURON_ROUTES;
  let sawPage = false;
  const pageRoutes = new Set();
  for (let round = 1; round <= NEURON_FETCH_ROUNDS; round++) {
    for (let i = 0; i < routes.length; i++) {
      const remain = deadline - Date.now();
      if (remain <= 0) return { ok: false, sawPage };
      const route = routes[i];
      if (onProgress) onProgress({ index: i + 1, total: routes.length, round });
      const res = await neuronFetchOnce(route.wrap(targetUrl), Math.min(NEURON_FETCH_TIMEOUT_MS, remain));
      if (res.kind !== 'ok' && res.kind !== 'http') continue;
      const text = neuronUnwrapEnvelope(res.text || '');
      const cls = neuronClassifyPayload(text);
      if (cls === 'deck' || cls === 'searchlink') return { ok: true, text, route, cls };
      if (cls === 'page') {
        // Two DIFFERENT routes returning a real non-deck page is
        // conclusive about the link (the relays are only
        // couriers); stop instead of burning the whole budget.
        sawPage = true; pageRoutes.add(route.id);
        if (pageRoutes.size >= 2) return { ok: false, sawPage };
      }
    }
    if (round < NEURON_FETCH_ROUNDS && deadline - Date.now() > 0)
      await new Promise(r => setTimeout(r, NEURON_FETCH_ROUND_PAUSE_MS));
  }
  return { ok: false, sawPage };
}
async function neuronFetchDeckHtml(startUrl, onProgress) {
  const deadline = Date.now() + NEURON_FETCH_BUDGET_MS;
  const first = await neuronFetchViaChain(startUrl, { onProgress, deadline });
  if (first.ok && first.cls === 'deck') return { ok: true, html: first.text };
  if (first.ok && first.cls === 'searchlink') {
    // a deck-search result page (or any page) that links the deck:
    // follow the embedded member_deck URL once, trying first the
    // relay that just answered (it is the likeliest to answer
    // again right now).
    const next = neuronExtractMemberDeckUrl(first.text);
    if (next && next !== startUrl) {
      const second = await neuronFetchViaChain(next, { onProgress, deadline, preferredRoute: first.route });
      if (second.ok && second.cls === 'deck') return { ok: true, html: second.text };
      return { ok: false, reason: second.sawPage ? 'notdeck' : 'noanswer' };
    }
  }
  return { ok: false, reason: first.sawPage ? 'notdeck' : 'noanswer' };
}
function neuronSaveRecord(rec) {
  while (SAVED_DECKS['saved:' + rec.id]) rec = Object.assign({}, rec, { id: rec.id + 'x' });
  savedDeckList.push(rec);
  SAVED_DECKS['saved:' + rec.id] = rec;
  try { if (window.NeuronLib) NeuronLib.storeSavedDecks(localStorage, savedDeckList); } catch (e) {}
  renderSavedDecks();
  selectMyDeck('saved:' + rec.id);
  return rec;
}
function neuronPresentResult(parsed, autoSave) {
  const resEl = $('neuronresult');
  const saveBtn = $('neuronsave');
  if (!parsed.ok) {
    resEl.innerHTML = '<div class="np-err">読み込めませんでした</div><ul>' + parsed.errors.map(e => '<li>' + e.replace(/</g, '&lt;') + '</li>').join('') + '</ul>';
    return;
  }
  const deck = parsed.deck;
  if (!deck.name) deck.name = neuronProvisionalName();
  const val = NeuronLib.validateGenesis(deck);
  const pool = NeuronLib.poolCheck(deck, new Set(Object.keys(DATA.cards).map(Number)));
  renderNeuronResult(deck, val, pool);
  if (!val.ok) return;
  const rec = NeuronLib.makeRecord(deck, val, pool);
  if (autoSave) {
    neuronSaveRecord(rec);
    resEl.insertAdjacentHTML('beforeend', '<div class="np-pt">判定が終わり、自動で保存しました（デッキ選択の「保存したデッキ」にあります）</div>');
  } else {
    neuronPending = rec;
    saveBtn.textContent = pool.ok ? '保存する' : '保存する（対戦はまだできません）';
    saveBtn.style.display = '';
  }
}
async function neuronDoParse() {
  const resEl = $('neuronresult');
  const saveBtn = $('neuronsave');
  saveBtn.style.display = 'none'; neuronPending = null;
  if (!window.NeuronLib) { resEl.innerHTML = '<div class="np-err">取り込み機能が読み込めていません</div>'; return; }
  const parseBtn = $('neuronparse');
  parseBtn.disabled = true; parseBtn.textContent = '読み込み中…';
  const finishBtn = () => { parseBtn.disabled = false; parseBtn.textContent = '読み込む'; };
  const okd = await ensureGenesysData();
  if (!okd) { finishBtn(); resEl.innerHTML = '<div class="np-err">カードデータ（genesys-data.json）を読み込めませんでした。通信環境を確認してください</div>'; return; }
  if (!DATA) { finishBtn(); resEl.innerHTML = '<div class="np-err">カードデータの読み込みが終わっていません</div>'; return; }
  const rawText = $('neurontext').value;
  // A URL (or a bare deck code) only counts as the URL flow when
  // it is essentially the whole input — a pasted HTML page also
  // CONTAINS official URLs and must stay on the paste path.
  const url = rawText.trim().length <= 500 ? NeuronLib.extractImportUrl(rawText) : null;
  const code = !url && NeuronLib.isDeckCode(rawText) ? rawText.trim() : null;
  if ((url || code) && neuronUrlFetchRunning) { finishBtn(); return; } // a URL fetch is already in flight; never run two chains over one panel
  if (url || code) {
    neuronUrlFetchRunning = true;
    const startUrl = url || NeuronLib.deckCodeSearchUrl(code);
    const showProgress = (p) => {
      resEl.innerHTML = '<div class="np-pt">公式デッキページを取得しています…（中継経路 ' + p.index + '/' + p.total + (p.round > 1 ? '・' + p.round + '回目' : '') + '。外部の中継サービス経由のため、時間がかかることがあります）</div>';
    };
    showProgress({ index: 1, total: NEURON_ROUTES.length, round: 1 });
    const got = await neuronFetchDeckHtml(startUrl, showProgress);
    neuronUrlFetchRunning = false;
    finishBtn();
    if (!got.ok) {
      if (got.reason === 'notdeck') {
        resEl.innerHTML = '<div class="np-err">リンク先からデッキを取得できませんでした</div>' +
          '<div class="np-pt">共有リンクの飛び先がデッキページではありませんでした。デッキが非公開だと取り込めません。ニューロンでデッキを公開設定にしてから、リンクを貼り直してください（取り込みが終われば、非公開に戻して構いません）。公開済みの場合は、リンクが正しいか確認してください。</div>';
      } else {
        resEl.innerHTML = '<div class="np-err">デッキページを取得できませんでした</div>' +
          '<div class="np-pt">公式サイトはアプリからの直接の取得を許可していないため、外部の中継サービス経由で取得を試しましたが、応答がありませんでした。中継サービスは予告なく止まることがあります。時間をおいて再度お試しいただくか、リンクをブラウザで開いてページ全体を選択コピーし、ここに貼り付けてください（そのまま読み込めます）。</div>';
      }
      return;
    }
    neuronPresentResult(NeuronLib.parseImport(got.html, (h) => new DOMParser().parseFromString(h, 'text/html')), true);
    return;
  }
  finishBtn();
  neuronPresentResult(NeuronLib.parseImport(rawText, (h) => new DOMParser().parseFromString(h, 'text/html')), false);
}
function locLabel(e) {
  const who = e.con === HP ? '自分' : '相手';
  switch (e.loc) {
    case E.LOC.HAND: return who + 'の手札';
    case E.LOC.MZONE: return who + 'のモンスターゾーン' + (e.seq + 1);
    case E.LOC.SZONE: return who + 'の魔法・罠ゾーン' + (e.seq + 1);
    case E.LOC.GRAVE: return who + 'の墓地';
    case E.LOC.REMOVED: return who + 'の除外';
    case E.LOC.EXTRA: return who + 'のEXデッキ';
    case E.LOC.DECK: return who + 'のデッキ';
    default: return who;
  }
}
// fix9396c-1115 (obs-3): the sheet tile's location badge splits
// the label into a truncatable text part and a never-clipped
// number part — a narrow sheet used to ellipsize
// 「相手のモンスターゾーン3」 to 「相手のモンスターゾー…」
// and hide the 3 (the number is the part the player chooses
// by). The wording is unchanged; only the markup is split.
// Labels with no trailing digit (墓地, 手札, EXデッキ) render
// as plain text, exactly as before.
function locBadgeHTML(label) {
  const m = /^(.*?)(\d+)$/.exec(label);
  if (!m) return label;
  return '<span class="loc-txt">' + m[1] + '</span><span class="loc-num">' + m[2] + '</span>';
}
// ---- hidden candidates in selection prompts (user report
// 2026-11-04: a target-selection grid showed the opponent's set
// cards with their names and art). The engine strips the code of
// such entries before delivery (maskPromptForHuman); this predicate
// is the render-side twin, so a candidate list that still carries a
// code is masked here too. A candidate is hidden when its identity
// is not public information for the viewer: an opponent's face-down
// field / Extra card, or an opponent hand / deck card. The one
// legal exception is shared with the engine: 墓穴の道連れ's own
// effect reveals both hands before the choice (context code), so
// its candidates stay visible. One's OWN face-down cards are never
// hidden — the owner knows them.
const HAND_DESTRUCTION_CODE = 16435215;
function selCardHidden(e, prompt) {
  if (!e) return false;
  if (e.code == null) return true; // no identity delivered, nothing to show
  if (e.con == null || e.con === HP) return false;
  if (prompt && prompt.context && prompt.context.code === HAND_DESTRUCTION_CODE) return false;
  if (e.loc === E.LOC.HAND || e.loc === E.LOC.DECK) return true;
  if ((e.loc === E.LOC.MZONE || e.loc === E.LOC.SZONE || e.loc === E.LOC.EXTRA) && e.pos != null && !(e.pos & E.POS_FACEUP)) return true;
  return false;
}
// Public-only label for a hidden candidate: which slot it sits in is
// table information (the loc line already says it); for a face-down
// monster its position form is public too (the board shows it).
function hiddenCardLabel(e) {
  if (!e) return '裏側のカード';
  if (e.loc === E.LOC.MZONE) {
    if (e.pos != null && (e.pos & E.POS.FD_ATK)) return '裏側のモンスター（攻撃表示）';
    if (e.pos != null && (e.pos & E.POS.FD_DEF)) return '裏側のモンスター（守備表示）';
    return '裏側のモンスター';
  }
  if (e.loc === E.LOC.SZONE) return '裏側のカード';
  if (e.loc === E.LOC.HAND) return '相手の手札のカード';
  if (e.loc === E.LOC.DECK) return '相手のデッキのカード';
  if (e.loc === E.LOC.EXTRA) return '相手のEXデッキのカード';
  return '裏側のカード';
}
function isMonster(code) { const d = cardData(code); return d && (d.type & 0x1); }
// card-kind (original frame) key, derived mechanically from the core
// type bitmask in data.json (cards[code].type) — no per-card hand
// assignment, so every card in the pool is covered (user request
// 2026-11-03: kind colors on the name band). Priority: spell/trap,
// then the extra-deck kinds, ritual, plain normal (TYPE_NORMAL
// without TYPE_EFFECT); any other monster is an effect monster.
// '' when the card is unknown, so unclassed bands keep today's look.
function cardKind(code) {
  const d = cardData(code); if (!d) return '';
  const t = d.type | 0;
  if (t & 0x2) return 'spell';
  if (t & 0x4) return 'trap';
  if (t & 0x40) return 'fusion';
  if (t & 0x2000) return 'synchro';
  if (t & 0x800000) return 'xyz';
  if (t & 0x80) return 'ritual';
  if ((t & 0x10) && !(t & 0x20)) return 'normal';
  if (t & 0x1) return 'effect';
  return '';
}
function kindCls(code) { const k = cardKind(code); return k ? ' k-' + k : ''; }
function statsLine(code) {
  const d = cardData(code); if (!d || !(d.type & 0x1)) return '';
  return '攻' + d.atk + '／守' + d.def;
}
function cardText(code) { return (DATA && DATA.texts && DATA.texts[code]) ? DATA.texts[code].text : ''; }
// ---- which effect is being asked about (user report 2026-11-03:
//    a confirmation that does not say WHICH effect is a defect) ----
// The core identifies the effect behind every activatable entry and
// most yes/no questions with its description string id. In this
// build's bundled scripts (data.json utility.lua) the id is
//   aux.Stringid(code, idx) = code<<20 | idx     (idx = 0-based)
// where idx is the SAME index the script passes to SetDescription,
// and script practice registers ONE description per activatable
// effect, in effect order — so desc index n names official text
// effect n+1 (verified live over 12 seeded duels: 1330 activatable
// entries, desc code always equalled the entry's card, idx always
// named an existing numbered segment; see NOTES). desc == 0 means
// "no description set" (single implicit effect) and small descs are
// core system strings — neither misidentifies, neither resolves.
function descEffect(desc) {
  if (desc == null || desc === 0) return null;
  const code = Math.floor(desc / 1048576), idx = desc % 1048576;
  if (code === 0 || idx >= 16 || !DATA || !DATA.cards[code]) return null;
  return { code, idx };
}
const CIRCLED_NUM = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯';
function effectSegments(code) { // [{n, body}] split of the official text on ①：-style markers
  const t = cardText(code).replace(/[\r\n]+/g, '\n');
  const out = [];
  const re = /([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯])：/g;
  let m, last = null;
  while ((m = re.exec(t))) {
    if (last) out.push({ n: last.n, body: t.slice(last.end, m.index).trim() });
    last = { n: CIRCLED_NUM.indexOf(m[1]) + 1, end: m.index + m[0].length };
  }
  if (last) out.push({ n: last.n, body: t.slice(last.end).trim() });
  return out;
}
// The desc-index -> printed-effect-number correspondence is NOT
// universally idx+1 (printed continuous effects own no description,
// so the indices shift). fxmap.json (derived by gen-fxmap.js from
// the bundled scripts + official texts, audited per card) says, per
// card: {id:1} = identity is proven for this card, {map:{idx:n}} =
// hand-audited override, {n} = count of described activatable
// indices (for the follow-up rule below). Cards absent from fxmap
// (or an fxmap that failed to load) get NO effect number anywhere —
// the full text is shown instead of a possibly wrong number.
let FXMAP = {};
// Resolve (entry code, desc) to the effect the prompt is about:
//   {n, body}        the numbered effect itself
//   {follow:true}    desc index == the count of described effects:
//                    the core's yes/no for the optional follow-up
//                    clause of the effect now resolving (its desc is
//                    registered one past the described effects)
//   null             cannot be pinned — callers fall back to the
//                    full text, never to a guessed effect
function resolveEffect(code, desc) {
  const de = descEffect(desc);
  if (!de || de.code !== code) return null;
  const m = FXMAP[code];
  if (!m) return null;
  const segs = effectSegments(code);
  // A mapped/identity index names its effect outright — checked
  // FIRST (pool-coverage round): a hand-audited map may sit on an
  // index equal to m.n (Pluto's only described idx is 1 with n=1),
  // and such an index is a real activation, never a follow-up.
  let n = 0;
  if (m.map) n = m.map[de.idx] || 0;
  else if (m.id && de.idx < m.n) n = de.idx + 1;
  if (n) {
    const seg = segs.find(s => s.n === n);
    if (seg) return { n: seg.n, body: seg.body };
  }
  // follow-up yes/no (index == the card's described-effect count).
  // Only for cards whose mapped effects exist at all: when a card
  // has described-but-unnumbered indices (collisions, fxmap "n"
  // without id/map), an index at the boundary cannot be trusted
  // either, so it stays unidentified like every other index there.
  if (de.idx === m.n && (m.id || m.map)) return { follow: true };
  return null;
}
// Prompt-scoped resolution (pool-coverage round) — two audited
// extensions resolveEffect deliberately does not guess at:
//   pmap: one desc idx naming DIFFERENT effects per prompt scope
//     (Masterflare Hyperion registers idx 0 twice — its IGNITION
//     copy effect, only ever an idle/battle command entry, and
//     its QUICK_O EVENT_CHAINING effect, only ever a chain
//     candidate; the script's effect types keep the scopes
//     disjoint by construction).
//   bare: a desc-LESS entry pinned by (location, scope) when the
//     script leaves exactly one activatable effect there
//     (Minerva / Pluto / Zorga — fxmap "bare", hand-audited in
//     gen-fxmap.js). scope is 'idle' (IDLECMD/BATTLECMD entries)
//     or 'chain' (SELECT_CHAIN candidates and chain links).
function scopedEffect(code, desc, loc, scope) {
  const m = FXMAP[code];
  if (!m) return null;
  const segs = effectSegments(code);
  const de = descEffect(desc);
  if (de && de.code === code && m.pmap) {
    const pm = m.pmap[de.idx];
    const n = pm ? (pm[scope] || 0) : 0;
    if (n) { const seg = segs.find(s => s.n === n); if (seg) return { n: seg.n, body: seg.body }; }
  }
  // bare pinning: the prompt/entry carries NO usable description
  // — desc is 0, or a small non-Stringid value (Minerva's real
  // EFFECTYN arrives with desc=221, captured from the core), or
  // otherwise undecodable against this card. A desc that DOES
  // decode to this card's own Stringid stands on its own merits
  // (resolveEffect / pmap above) and never reaches here.
  if (!de && m.bare) {
    const b = m.bare.find(x => x.loc === loc && (x.scope === scope || x.scope === 'any'));
    if (b) { const seg = segs.find(s => s.n === b.n); if (seg) return { n: seg.n, body: seg.body }; }
  }
  return null;
}
// A plain SELECT_YESNO whose desc the fxmap "yn" table pins to
// the optional follow-up clause of one printed effect: the
// script's only SelectYesNo carrying that idx lives inside that
// effect's operation (Minerva ②'s optional destruction, Heavy
// Magical Tank ③'s optional destruction, Agido ②'s second mill).
function resolveYesNo(code, desc) {
  const de = descEffect(desc);
  if (!de || de.code !== code) return null;
  const m = FXMAP[code];
  if (!m || !m.yn) return null;
  const n = m.yn[de.idx];
  if (!n) return null;
  const seg = effectSegments(code).find(s => s.n === n);
  return seg ? { follow: true, n: seg.n, body: seg.body } : null;
}
// A follow-up question whose desc belongs to a shared helper's
// string table rather than to the asking card (the Vernusylph
// family's resolution asks its optional special summon with
// Stringid(9350312, 1)): the RESOLVING link pins the parent
// effect, and the parent's own text carries the 「その後、…できる」
// step — the only optional step a mid-resolution yes/no can ask
// about inside that effect in this pool. Since the v11 recipe
// swap the string-base card (9350312) is itself in the pool, so
// its descs now DECODE — they are still foreign when a DIFFERENT
// Vernusylph card is the one resolving; a desc of the asking
// card itself stands or falls on its own merits, as does a desc
// decoding to any unrelated card.
const VERN_STRING_BASE = 9350312; // 丘と芽吹の春化精 (helper string table owner)
function foreignFollowFx(ctx, prompt) {
  if (!prompt.desc) return null;
  const de = descEffect(prompt.desc);
  if (de && de.code === ctx.code) return null; // the asking card's own desc: not foreign
  if (de && de.code !== VERN_STRING_BASE) return null; // decodable elsewhere: not the shared-helper case
  const parent = resolveEffect(ctx.code, ctx.desc);
  if (!parent || !parent.n) return null;
  if (!stepClause(ctx.code, parent.n)) return null;
  return { follow: true };
}
// The clause a follow-up yes/no asks about: the 「その後、…できる」
// sentence of the effect now resolving. Every follow-up observed
// in this pool (Mudora/Kelbek/the Trap spider, desc index == the
// described-effect count in each case) asks exactly that, and for
// each of those cards the LAST 「その後…できる」 sentence of the
// text is the clause its prompt carries. When a card has none, the
// fallback is the last 「〜できる」 sentence; '' when neither
// exists (the block then says it is the resolving effect's
// follow-up without quoting a clause).
function followUpClause(code) {
  const sentences = cardText(code).split('。').map(s => s.trim()).filter(Boolean);
  const steps = sentences.filter(s => s.includes('その後') && s.includes('できる'));
  const opt = steps.length ? steps : sentences.filter(s => s.includes('できる'));
  const s = opt.length ? opt[opt.length - 1] : '';
  if (!s) return '';
  return s.length > 72 ? s.slice(0, 72) + '…' : s;
}
// The 「その後、…できる」 step clause INSIDE one numbered effect's
// own text (a follow-up question's parent effect), '' when that
// effect carries no such clause.
function stepClause(code, n) {
  const seg = effectSegments(code).find(s => s.n === n);
  if (!seg) return '';
  const s = seg.body.split('。').map(x => x.trim()).filter(x => x.includes('その後') && x.includes('できる'));
  const out = s.length ? s[s.length - 1] : '';
  return out.length > 72 ? out.slice(0, 72) + '…' : out;
}
function fxExcerpt(fx) { // one-line preview of an effect body
  const s = (fx.body || '').replace(/\s+/g, ' ');
  return s.length > 28 ? s.slice(0, 28) + '…' : s;
}
// BU-28: whether fxExcerpt actually cut anything — the chain
// dock prints its guide to the full text only when it did, so
// the truncation is never silent.
function fxTruncated(fx) {
  const s = (fx.body || '').replace(/\s+/g, ' ');
  return s.length > 28;
}
// The effect behind a prompt ENTRY (chain candidate / command
// activation): resolveEffect first; when the core sends NO desc
// for a Spell/Trap entry, the entry IS the card activation itself
// (the ACTIVATE block of these cards carries no SetDescription —
// census-verified: every desc-less S/T entry in this pool is a
// fresh activation, and every effect activation carries a desc).
// A Spell/Trap's activation effect is its FIRST numbered segment,
// labelled as the activation rather than as a resolved number.
function entryEffect(e, scope) {
  const fx = resolveEffect(e.code, e.desc) || scopedEffect(e.code, e.desc, e.loc, scope || 'idle');
  if (fx) return fx;
  if (!e.desc) {
    const d = cardData(e.code);
    if (d && (d.type & 0x6)) { // Spell or Trap card
      const seg = effectSegments(e.code)[0];
      if (seg) return { n: seg.n, body: seg.body, act: true };
    }
  }
  return null;
}
// The highlight block: the asked-about effect alone, with its
// number, over the full card text in a dimmer role (the full text
// stays so nothing is hidden; the eye is told where to look).
function fxBlockHTML(code, fx) {
  const segBody = fx ? (fx.follow ? followUpClause(code) : (fx.body || '')) : '';
  if (!segBody) return cardText(code) ? '<div class="cardtext">' + cardText(code) + '</div>' : '';
  const head = fx.follow
    ? '<div class="fxlab">この後、追加で選べる処理</div>'
    : fx.act
      ? '<div class="fxlab">発動する効果（このカードの発動）</div>'
      : '<div class="fxlab">聞かれている効果：' + CIRCLED_NUM[fx.n - 1] + '</div>';
  return head + '<div class="cardtext fxmain">' + segBody + '</div>' +
    (cardText(code) ? '<details class="fxfull"><summary>カード全体のテキスト</summary><div class="cardtext">' + cardText(code) + '</div></details>' : '');
}
// Name as the dismissal manager shows it: with the effect number
// when the dismissed class is one specific effect of the card.
// Dismissals live on chain prompts, so the resolution is
// chain-scoped (Hyperion's dismissed class is its ②); a bare card
// activation (fx.act) carries no number, as before.
function dismissalName(e) {
  const fx = entryEffect(e, 'chain');
  return cardName(e.code) + (fx && fx.n && !fx.act ? ' の効果' + CIRCLED_NUM[fx.n - 1] : '');
}
function isXyzCode(code) { const d = cardData(code); return !!(d && (d.type & 0x800000)); }
// Spell/trap classification (user report 2026-11-08: the detail
// said nothing about what KIND of spell or trap a card is — not
// even that it was one). Derived mechanically from the type
// bitmask in data.json, in the official compound names, and the
// plain case is spelled out too: a normal spell reads 通常魔法,
// never just 魔法. Subtype bits are mutually exclusive on real
// cards; the check order only matters for malformed data.
// Monsters return '' — their meta line below already carries
// attribute / race / level instead.
function cardTypeLabel(code) {
  const d = cardData(code); if (!d) return '';
  const t = d.type | 0;
  if (t & 0x2) {
    if (t & 0x80000) return 'フィールド魔法';
    if (t & 0x40000) return '装備魔法';
    if (t & 0x10000) return '速攻魔法';
    if (t & 0x20000) return '永続魔法';
    if (t & 0x80) return '儀式魔法';
    return '通常魔法';
  }
  if (t & 0x4) {
    if (t & 0x100000) return 'カウンター罠';
    if (t & 0x20000) return '永続罠';
    return '通常罠';
  }
  return '';
}
// ---- marks chip (layout redesign 2026-11-12) ----
// Attribute / level / race as ONE icon set (pixel glyphs in
// assets/icons/, generated by tools/make_icons.py). The chip's
// placement is the design: the card's top-left corner badge
// position on a near-solid stone ground, fixed order
// [attribute][star + level][race], the same on board / hand /
// selection / detail surfaces — readability at 11-13px comes
// from the ground and the consistency, never from size (user
// ruling: icons may be small). Visibility follows the name:
// face-up cards, plus the owner's own cards wherever their
// face is shown. Monsters carry [attribute][star+level][race];
// spells/traps carry their subtype symbol instead (user
// instruction 2026-11-13 — the official card symbols: quick-play
// bolt, continuous infinity, equip cross, field compass, ritual
// flame, counter bent arrow; normal spells/traps have no symbol
// on real cards either, so they get no chip).
const ATTR_ICON = { 0x01: 'earth', 0x02: 'water', 0x04: 'fire', 0x08: 'wind', 0x10: 'light', 0x20: 'dark', 0x40: 'divine' };
// spell/trap subtype icons (2026-11-13): derived from the SAME
// type bits cardTypeLabel reads, so the symbol and the words can
// never disagree. Bit priority mirrors cardTypeLabel's order.
function stIconFile(code) {
  const d = cardData(code); if (!d) return null;
  const t = d.type | 0;
  if (t & 0x2) {
    if (t & 0x80000) return 'st-field.png';
    if (t & 0x40000) return 'st-equip.png';
    if (t & 0x10000) return 'st-quick.png';
    if (t & 0x20000) return 'st-continuous.png';
    if (t & 0x80) return 'st-ritual.png';
    return null; // 通常魔法
  }
  if (t & 0x4) {
    if (t & 0x100000) return 'st-counter.png';
    if (t & 0x20000) return 'st-continuous.png';
    return null; // 通常罠
  }
  return null;
}
const RACE_ICON = { 0x1: 'warrior', 0x2: 'spellcaster', 0x4: 'fairy', 0x8: 'fiend', 0x10: 'zombie', 0x20: 'machine', 0x40: 'aqua', 0x80: 'pyro', 0x100: 'rock', 0x200: 'wingedbeast', 0x400: 'plant', 0x800: 'insect', 0x1000: 'thunder', 0x2000: 'dragon', 0x4000: 'beast', 0x8000: 'beastwarrior', 0x10000: 'dinosaur', 0x20000: 'fish', 0x40000: 'seaserpent', 0x80000: 'reptile', 0x100000: 'psychic', 0x200000: 'divinebeast', 0x400000: 'creatorgod', 0x800000: 'wyrm', 0x1000000: 'cyberse', 0x2000000: 'illusion' };
function marksChipHTML(code) {
  const d = cardData(code);
  if (!d) return '';
  if (!(d.type & 0x1)) {
    // spell/trap: the subtype symbol chip (same badge seat, same
    // stone ground as the monster marks)
    const f = stIconFile(code);
    return f ? '<span class="marks"><img src="../assets/icons/' + f + '" alt=""></span>' : '';
  }
  const a = ATTR_ICON[d.attribute];
  const rEnt = E.RACES.find(([b]) => BigInt(b) === BigInt(d.race));
  const r = rEnt ? RACE_ICON[rEnt[0]] : null;
  if (!a && !r) return '';
  return '<span class="marks">' +
    (a ? '<img src="../assets/icons/attr-' + a + '.png" alt="">' : '') +
    '<span class="lv"><img src="../assets/icons/star.png" alt="">' + (d.level || 0) + '</span>' +
    (r ? '<img src="../assets/icons/race-' + r + '.png" alt="">' : '') + '</span>';
}
function cardMetaLine(code, mats) {
  const d = cardData(code); if (!d) return '';
  const parts = [];
  const tl = cardTypeLabel(code);
  if (tl) { const f = stIconFile(code); parts.push(f ? '<img class="sticon" src="../assets/icons/' + f + '" alt="">' + tl : tl); }
  const attr = E.ATTRIBUTES.find(([b]) => b === d.attribute); if (attr) parts.push(attr[1] + '属性');
  const race = E.RACES.find(([b]) => BigInt(b) === BigInt(d.race)); if (race && (d.type & 0x1)) parts.push(race[1] + '族');
  if (d.type & 0x1) parts.push(isXyzCode(code) ? 'ランク' + d.level : 'レベル' + d.level);
  if (isXyzCode(code) && mats != null) parts.push('素材×' + mats); // Minerva item: the count is information, not decoration
  return parts.join('／');
}
function liveMats(con, loc, seq) {
  if (!duelState || loc !== E.LOC.MZONE) return null;
  const c = duelState.players[con] && duelState.players[con].mzone[seq];
  return c ? (c.materials || 0) : null;
}
// fx-ui round 2 (F5): the LIVE stats of the monster standing at
// a zone key — the same values the zone strip prints (curAtk /
// curDef). Presentation cards (ace banner, cut-in) must read
// these, never the printed base values alone: a monster whose
// stats come from its materials or from modifiers showed the
// wrong numbers (and the old 0 -> base count-up showed
// ATK 0 / DEF 0 for most of its window). Falls back to the
// printed values when the standing entry cannot be read or is
// a different card — a stale snapshot never lends its numbers
// to another monster.
function fxLiveStatsAt(key, code) {
  if (key && duelState && duelState.players) {
    const [con, loc, seq] = key.split(':').map(Number);
    if (loc === E.LOC.MZONE) {
      const c = duelState.players[con] && duelState.players[con].mzone[seq];
      if (c && c.code === code && c.curAtk != null) return { atk: c.curAtk, def: c.curDef };
    }
  }
  const d = cardData(code);
  return { atk: d ? d.atk : 0, def: d ? d.def : 0 };
}
// layout-fix2 J2': render a status sentence as a row of
// UNBREAKABLE units. Card names arrive as 《…》 (the engine's
// band feed is composed that way since this round; dock and
// context lines always used 《》/「」), quotations are atomic,
// and the plain text between them may only break after ：、｜。
// or at a space (the space leads the next unit) — never inside
// a word, so the シャド／ウ and 特殊／召喚 splits of the band
// and the dock context line cannot occur. A unit too wide for
// its line box is shrunk by the caller's fixup, never broken.
function nbHTML(text) {
  const esc = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const units = [];
  let cur = '';
  const push = () => {
    if (!cur) return;
    if (/^[、：｜。 ]+$/.test(cur) && units.length) units[units.length - 1] += cur; // a dangling delimiter run rides the previous unit
    else units.push(cur);
    cur = '';
  };
  for (let i = 0; i < esc.length; i++) {
    const ch = esc[i];
    if (ch === '《' || ch === '「') {
      push();
      const close = ch === '《' ? '》' : '」';
      const j = esc.indexOf(close, i);
      const end = j < 0 ? esc.length : j + 1;
      units.push(esc.slice(i, end));
      i = end - 1;
      continue;
    }
    if (ch === ' ') { push(); cur = ' '; continue; }
    cur += ch;
    if (ch === '：' || ch === '、' || ch === '｜' || ch === '。') push();
  }
  push();
  // layout-fix3 K2 (second form, found by the completeness
  // measurement): adjacent inline spans with nothing between
  // them are GLUED — the browser has no break opportunity
  // between units, so a multi-unit line (an attack naming two
  // monsters) ran in one overflowing line past the column and
  // the viewport edge, while round 2's containment checks only
  // ever measured the vertical axis. A <wbr> between units is a
  // zero-width break opportunity: units still never split, but
  // the line can wrap between them.
  return units.map(u => '<span class="nb">' + u + '</span>').join('<wbr>');
}
// Shrink any unit wider than its line box, stepwise, so a long
// name stays whole on its own line instead of breaking.
function nbFit(container) {
  if (!container) return;
  // layout-fix4 L1: compare FRACTIONAL widths (getBoundingClientRect).
  // The integer clientWidth/offsetWidth pair called a 212.0px unit in
  // a 211.6px line "fitting" and left a sub-pixel overflow; the
  // rects see it and shrink the unit one step.
  const w = container.getBoundingClientRect().width;
  if (!w) return;
  container.querySelectorAll('.nb').forEach(sp => {
    sp.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(sp).fontSize) || 12.5;
    while (sp.getBoundingClientRect().width > w && fs > 9.5) { fs -= 0.5; sp.style.fontSize = fs + 'px'; }
  });
}
// layout-fix4 L1: the band-height invariant. The band is auto-height
// and SHOULD always contain its content — but on the published build
// a 3-line chain display was seen with its last line half-cut at the
// band's bottom edge (twice, real play; the Chrome rig cannot
// reproduce it for any string variant, so the cause is in the real
// device's rendering — a flex squeeze under a short visual viewport
// or an iOS line-box difference). Instead of trusting auto-height,
// ENFORCE it after every band fit: if the content is taller than
// the box, force the floor up to the measured content height; when
// it fits again, release the forced floor. Inert when unconstrained
// (scrollHeight == clientHeight), so it changes nothing in the rig
// and only ever fires when a clip is actually happening.
function ensureBandFits() {
  // BU-73: the band whose content must never clip is the HEADER
  // now (its row 2 carries the event line); the invariant and the
  // mechanism are unchanged from the mid-bar era.
  const mb = $('header'); if (!mb) return;
  // Release any forced floor first, so the measurement sees the
  // natural height; then grow only as far as the content needs.
  // Loop to convergence: one pass can leave a 1–2px residual (the
  // centered-overflow measurement shifts as the box grows), so
  // re-measure and grow again until the content fits or the guard
  // stops it. The content height is independent of the box height,
  // so this converges in at most two passes in practice.
  if (mb.style.minHeight) mb.style.minHeight = '';
  let guard = 0;
  while (mb.scrollHeight > mb.clientHeight + 1 && guard++ < 4) {
    // border-box (the app is *{box-sizing:border-box}): the used
    // border-box height must grow by the whole deficit, not by
    // scrollHeight alone (that leaves the 1px top+bottom borders
    // short — the exact half-clipped line seen in real play).
    mb.style.minHeight = (mb.offsetHeight + (mb.scrollHeight - mb.clientHeight)) + 'px';
  }
}
// layout-fix3 K2 -> BU-73 (2026-11-13): the whole-line shrink
// (the old fitLogline) is ABOLISHED by the user's decision — the
// latest event stands at its full 12.5px type, two lines are the
// standard form, and a line that still needs a third line grows
// the header, whose new height layoutFit then absorbs (the
// lastBandH refit hook in render). The tail is never cut and the
// type is never shrunk. (nbFit below stays: it only shrinks a
// single unbreakable UNIT that is wider than the line itself —
// a pathological long card name — never the line as a whole.)
// Source context of a prompt (Phase 2 item 1): the chain link whose effect is
// asking. Attached by the engine driver from the core's CHAINING stream.
// BU-57: quote a card name without ever doubling the brackets —
// a name that itself carries 「」/《》 (《マジックカード「死者蘇生」》)
// is wrapped in 《》, every other name in 「」.
function qName(name) {
  const n = String(name == null ? '' : name);
  return /[「」《》]/.test(n) ? '《' + n + '》' : '「' + n + '」';
}
function contextLineHTML(prompt) {
  const ctx = prompt && prompt.context;
  if (!ctx) return '';
  // Name the effect number too when the asking link's desc pins it
  // (same wording everywhere a context line appears).
  const fx = resolveEffect(ctx.code, ctx.desc);
  const what = 'の効果' + (fx && fx.n ? CIRCLED_NUM[fx.n - 1] : '');
  // BU-14: the source's location LEADS the line as attribution
  // («自分の手札の「X」の効果①による確認») — trailing it in
  // parentheses read as "the place you are choosing from now",
  // which goes stale across a multi-step selection while the
  // source (the thing the line actually names) never changes.
  return '<div class="ctx">' + nbHTML(locLabel(ctx) + 'の' + qName(cardName(ctx.code)) + what + 'による確認') + '</div>';
}
function contextText(prompt) {
  const ctx = prompt && prompt.context;
  return ctx ? qName(cardName(ctx.code)) + 'の効果：' : '';
}
// ---------------------------------------------------------------- audio (item 6)
// User-assigned files only (assets/se, assets/bgm). No generated audio.
const SE_FILES = new Set(['ui_click', 'set_card', 'activate_card', 'vs_start',
  'atk_dark', 'atk_earth', 'atk_fire', 'atk_light', 'atk_water', 'atk_wind', 'atk_sword_big',
  'hit_big', 'hit_critical', 'destroy_blast', 'destroy_stone', 'banish_warp', 'recover',
  'negate_shield', 'summon_circle', 'summon_big', 'summon_land']);
const seCache = {}, seLast = {};
let audioOn = true;
try { const savedAudio = localStorage.getItem('v2audio'); if (savedAudio != null) audioOn = savedAudio === '1'; } catch (e) {}
function saveAudioPref() { try { localStorage.setItem('v2audio', audioOn ? '1' : '0'); } catch (e) {} }
function playSe(name, vol) {
  if (!audioOn || !SE_FILES.has(name)) return;
  const now = performance.now();
  if (seLast[name] && now - seLast[name] < 150) return;
  seLast[name] = now;
  try {
    let a = seCache[name];
    if (!a) { a = new Audio('../assets/se/' + name + '.mp3'); seCache[name] = a; }
    // BU-72: per-call volume (default 0.6, the standing level). The
    // small-damage tier reuses hit_big at 0.35 — there is no
    // dedicated small-hit file and generated audio is not used.
    a.volume = vol != null ? vol : 0.6;
    a.currentTime = 0; a.play().catch(() => {});
  } catch (e) {}
}
function playClick() { playSe('ui_click'); }
// BGM (user decision 2026-11-03 — replaces the old advantage-score
// scenes): the start screen plays the user's upload track, looped, and
// the duel itself uses the MD-style 3-stage ladder Normal -> Keycard ->
// Climax. Stages only ever go UP. Each stage owns a 2-track pool; the
// track is picked at random, stage tracks do NOT loop — when one ends,
// the next pick from the same stage excludes the track that just
// finished. Triggers: Keycard = either player summons a key card
// (KEYCARD_CODES below) or activates a key trap (KEYCARD_ACTIVATE_CODES
// below — traps fire on activation, not summon); Climax = either
// player's LP reaches 2000 or below. Result: a win plays the pyramid
// track, a loss draws from the Climax pool.
const BGM_START_FILE = 'ishizu-upload.mp3';
const BGM_STAGES = {
  normal: ['ishizu-start.mp3', 'ishizu-caravan.mp3'],
  keycard: ['ishizu-advantage.mp3', 'ishizu-big-advantage.mp3'],
  climax: ['ishizu-voice-note-2.mp3', 'ishizu-mystical.mp3'],
};
const BGM_STAGE_RANK = { normal: 0, keycard: 1, climax: 2 };
const BGM_STAGE_NAME = ['normal', 'keycard', 'climax'];
const BGM_WIN_FILE = 'ishizu-big-advantage.mp3';
// Boss-class cards of both decks, five per side (codes/names from
// data.json; the rationale and the borderline candidates are recorded
// in NOTES.md, section "BGM 3-stage"). Summon triggers: the four
// combined Gate Guardians + Dark Guardian (GG deck), Yami no Luce +
// Tenrin no Sphinx + Metaphys Horus Dragon (Ishizu deck).
// Masterflare Hyperion was in the first list and was REMOVED by the
// user's decision (2026-11-03) — it is deliberately not here.
const KEYCARD_CODES = new Set([8505920, 97783338, 34904525, 61398234, 26746975, 45409943, 46148485, 36898537]);
// Key TRAPS (Ishizu deck): a trap has no summon, so these latch on
// ACTIVATION instead — 98715423 Gravekeeper's Trap (a permanent trap,
// it stays face-up once flipped) and 17484499 Exchange of the Spirit
// (the deck's signature reversal). User decision 2026-11-03.
const KEYCARD_ACTIVATE_CODES = new Set([98715423, 17484499]);
let bgmEl = null, bgmScene = null, bgmFile = null;
let bgmWantedRank = -1;            // highest stage this duel's triggers have demanded (latched)
const bgmSeenKeys = new Set();     // key-card codes already seen on a field this duel
function bgmPick(pool, exclude) {
  if (pool.length <= 1) return pool[0];
  let f = exclude;
  while (f === exclude) f = pool[Math.floor(Math.random() * pool.length)];
  return f;
}
function playBgmFile(file, loop) {
  try {
    if (!bgmEl) {
      bgmEl = new Audio(); bgmEl.volume = 0.55;
      bgmEl.addEventListener('ended', () => {
        // Stage tracks do not loop: draw the next track of the SAME
        // stage, excluding the one that just ended. Looping scenes
        // ('start' / 'win') never reach this handler.
        if (!audioOn || !bgmScene || !BGM_STAGES[bgmScene]) return;
        playBgmFile(bgmPick(BGM_STAGES[bgmScene], bgmFile), false);
      });
    }
    bgmEl.loop = !!loop;
    bgmEl.src = '../assets/bgm/' + file;
    bgmEl.play().catch(() => {});
    bgmFile = file;
  } catch (e) {}
}
// scene: 'start' | 'normal' | 'keycard' | 'climax' | 'win' | 'lose'
function setBgmScene(scene, force) {
  if (!audioOn) return;
  if (scene === bgmScene && !force) return;
  if (scene === bgmScene && force && bgmFile) { playBgmFile(bgmFile, scene === 'start' || scene === 'win'); return; }
  if (scene === 'start') { bgmScene = 'start'; playBgmFile(BGM_START_FILE, true); return; }
  if (scene === 'win') { bgmScene = 'win'; playBgmFile(BGM_WIN_FILE, true); return; }
  if (scene === 'lose') { bgmScene = 'climax'; playBgmFile(bgmPick(BGM_STAGES.climax, null), false); return; }
  if (BGM_STAGES[scene]) { bgmScene = scene; playBgmFile(bgmPick(BGM_STAGES[scene], null), false); }
}
function noteBgmEvent(ev) {
  // Summon events carry the card code (engine.js MSG_SUMMONING /
  // MSG_SPSUMMONING presentation events), so a key card is latched the
  // moment it is summoned — even if it leaves the field again before
  // the next render. Either player's summon counts.
  if ((ev.kind === 'summon' || ev.kind === 'spsummon') && ev.code != null && KEYCARD_CODES.has(ev.code))
    bgmWantedRank = Math.max(bgmWantedRank, BGM_STAGE_RANK.keycard);
  // Activation events (engine.js MSG_CHAINING presentation event) also
  // carry the card code, so a key TRAP is latched the moment it is
  // activated — flipping a set trap face-up is its activation, and a
  // permanent trap's later effect activations chain with the same code.
  // Either player's activation counts.
  if (ev.kind === 'activate' && ev.code != null && KEYCARD_ACTIVATE_CODES.has(ev.code))
    bgmWantedRank = Math.max(bgmWantedRank, BGM_STAGE_RANK.keycard);
}
function updateBgm(state) {
  if (!state || state.winner != null || !bgmScene || bgmScene === 'start' || bgmScene === 'win') return;
  // Trigger detection runs (and latches) even while a prompt is open,
  // so a stage-up is deferred, never lost. The field scan complements
  // noteBgmEvent: a key card still on a field counts however it got
  // there (control change, revival with a missed event, ...).
  if (state.players[0].lp <= 2000 || state.players[1].lp <= 2000)
    bgmWantedRank = Math.max(bgmWantedRank, BGM_STAGE_RANK.climax);
  for (const P of state.players) for (const c of P.mzone) {
    if (c && c.code != null && KEYCARD_CODES.has(c.code) && !bgmSeenKeys.has(c.code)) {
      bgmSeenKeys.add(c.code);
      bgmWantedRank = Math.max(bgmWantedRank, BGM_STAGE_RANK.keycard);
    }
  }
  // Same complement for the key traps: one that is FACE-UP in a spell/
  // trap zone has been activated, however the event stream went (the
  // permanent Gravekeeper's Trap stays face-up after its flip). A trap
  // that is merely set (face-down) has NOT been activated and must not
  // latch — hence the face-up requirement.
  for (const P of state.players) for (const c of P.szone) {
    if (c && c.code != null && KEYCARD_ACTIVATE_CODES.has(c.code) && (c.pos & E.POS_FACEUP) !== 0 && !bgmSeenKeys.has(c.code)) {
      bgmSeenKeys.add(c.code);
      bgmWantedRank = Math.max(bgmWantedRank, BGM_STAGE_RANK.keycard);
    }
  }
  if (currentPrompt) return; // never switch under the player's fingers
  // Stage-ups bypass the old 8-second dwell: stages never go back down,
  // so there is nothing left to flap, and the cue belongs to the moment
  // itself (MD cuts the music when the key card lands) — holding it
  // back up to 8 s would detach it from the play it marks.
  const cur = BGM_STAGE_RANK[bgmScene];
  if (cur == null || bgmWantedRank <= cur) return;
  setBgmScene(BGM_STAGE_NAME[bgmWantedRank]);
}
// Test surface (same spirit as window.__layout): lets the jsdom harness
// observe BGM state and drive updateBgm / setBgmScene with synthetic
// states — the same functions the duel flow itself calls.
window.__bgm = {
  get scene() { return bgmScene; },
  get file() { return bgmFile; },
  get wantedRank() { return bgmWantedRank; },
  update(state) { updateBgm(state); },
  note(ev) { noteBgmEvent(ev); },
  sceneTo(scene) { setBgmScene(scene, true); },
};
// ---------------------------------------------------------------- activation locks (Minerva 3rd triage, 2026-11-03)
// Some effects lock the activating player out of monster-effect
// activations for the rest of the turn except one attribute — in
// this pool the Vernusylph hand effects: 「このターン、自分は○属性
// 以外のモンスターの効果を発動できない」. The core then CORRECTLY
// omits a blocked ignition from SELECT_IDLECMD (a LIGHT Minerva
// Xyz-summoned after a Vernusylph effect fired simply has no 発動
// action — no engine or parser bug; the first two triages missed
// it because their reproductions never played the Vernusylph
// line). But the action sheet could only answer with the generic
// 「今は発動できません」, because the reason lives in ANOTHER
// card's text. The lock is mechanically knowable: the restricting
// cards are derived from the pool's own card texts, and
// activations arrive on the same presentation event stream BGM
// uses. Track the human's lock for the turn and let the sheet
// state the real reason. (The stage-4 rule stands: a reason is
// shown only when it is mechanically certain — anything else
// keeps the generic form.)
const LOCK_ATTR_BY_KANJI = { '地': 1, '水': 2, '炎': 4, '風': 8, '光': 16, '闇': 32, '神': 64 };
let _lockCards = null; // Map code -> {attr, kanji}, derived from DATA.texts on first use
function lockCards() {
  if (_lockCards) return _lockCards;
  _lockCards = new Map();
  if (DATA && DATA.texts) {
    for (const code of Object.keys(DATA.texts)) {
      const t = DATA.texts[code];
      const m = t && t.text && t.text.match(/このターン、自分は([地水炎風光闇神])属性以外のモンスターの効果を発動できない/);
      if (m) _lockCards.set(+code, { attr: LOCK_ATTR_BY_KANJI[m[1]], kanji: m[1] });
    }
  }
  return _lockCards;
}
let monsterLock = null; // {attr, kanji, turnCount, code} — the human player's lock for this turn; code = the card whose effect imposed it
function noteMonsterLock(ev, state) {
  if (ev.kind !== 'activate' || ev.con !== HP || !state) return;
  const lk = lockCards().get(ev.code);
  if (lk) monsterLock = { attr: lk.attr, kanji: lk.kanji, turnCount: state.turnCount, code: ev.code };
}
// The reason the sheet may state for `code` right now, or null
// when no tracked lock explains a missing activation. The turn
// defaults to the live duel state; tests may pass it explicitly.
function monsterLockReason(code, turnCount) {
  if (!monsterLock) return null;
  const tc = turnCount != null ? turnCount : (duelState ? duelState.turnCount : null);
  if (tc == null || tc !== monsterLock.turnCount) return null;
  const d = cardData(code);
  if (!d || !(d.type & 0x1)) return null;            // monsters only
  if (d.attribute === monsterLock.attr) return null; // the excepted attribute is unaffected
  // Name the source (user direction 2026-11-03): a bare restriction
  // still leaves the player guessing WHICH card is holding them.
  // The latch records the imposing card's code, so the name is as
  // mechanically certain as the lock itself. If the name somehow
  // does not resolve, keep the unnamed form rather than printing a
  // raw code. (The latch is keyed on the activating event + code,
  // so a future lock imposed by the OPPONENT's card can ride the
  // same record — only the derivation/latch conditions would grow.)
  const src = monsterLock.code != null ? cardName(monsterLock.code) : null;
  const named = src && src[0] !== '#';
  return (named ? '《' + src + '》の効果の制約で、' : '') +
    'このターンは' + monsterLock.kanji + '属性以外のモンスター効果を発動できません';
}
// Test surface (same spirit as window.__bgm): lets the jsdom harness
// observe the derived lock set and drive the tracker with synthetic
// events — the same functions the duel flow itself calls.
window.__mlock = {
  cards() { return [...lockCards().entries()].map(([code, v]) => ({ code, attr: v.attr, kanji: v.kanji })); },
  note(ev, state) { noteMonsterLock(ev, state); },
  reason(code, turnCount) { return monsterLockReason(code, turnCount); },
  get active() { return monsterLock; },
  reset() { monsterLock = null; },
};
// ---- pool-coverage round: cannot-activate reasons, generalized ----
// The Minerva fix answered ONE card's silence. The same silence
// covers every card whose activation the engine does not offer:
// the sheet showed a greyed row only for the attribute lock and
// for Xyz detach/mill patterns, and nothing at all otherwise.
// The trackers below keep the same discipline — a reason is
// stated only when it is mechanically certain — and generalize
// the coverage to the whole pool:
//   (1) activations the HUMAN chained this turn are recorded from
//       the chain links themselves (desc-resolved, chain-scoped),
//       so a card-name once-per-turn clause that is already spent
//       can be stated as the reason (optUsedReason);
//   (2) a monster special summoned by 《死者蘇生》 this turn is
//       latched from the presentation event batch (its printed
//       rider forbids its effects for the turn — and names the
//       source, like the attribute lock does).
// What stays UNSTATED, by design: "no valid target", phase and
// timing windows, and any blocker whose evidence is not in the
// client's own records. Those keep the generic row (shown when
// the card provably HAS a field-activatable effect) or silence.
let usedFxTurn = -1;
const usedFxByCode = new Map(); // code -> {n:Set<number>, any:boolean}
let usedFxChainEpoch = 0, usedFxSeen = new Set();
function trackUsedFx(state) {
  if (!state) return;
  if (state.turnCount !== usedFxTurn) { usedFxTurn = state.turnCount; usedFxByCode.clear(); }
  if (!state.chain || !state.chain.length) { usedFxSeen = new Set(); usedFxChainEpoch++; return; }
  state.chain.forEach((l, i) => {
    const key = usedFxChainEpoch + '|' + i + '|' + l.code + '|' + (l.desc || 0);
    if (usedFxSeen.has(key)) return;
    usedFxSeen.add(key);
    if (l.con === HP) usedNamesDuel.add(l.code); // duel-scope card-name limits (brushup round 2 block below)
    if (l.con !== HP) return;
    let rec = usedFxByCode.get(l.code);
    if (!rec) { rec = { n: new Set(), any: false }; usedFxByCode.set(l.code, rec); }
    rec.any = true;
    // pmap cards (Hyperion) register one desc idx for two effects
    // of disjoint types: the ignition always OPENS its chain
    // (index 0), the quick effect always responds (index >= 1) —
    // attribute by position. All other cards resolve chain-side.
    const fxm = FXMAP[l.code];
    const scope = fxm && fxm.pmap ? (i === 0 ? 'idle' : 'chain') : 'chain';
    const fx = entryEffect({ code: l.code, desc: l.desc, loc: l.loc }, scope);
    if (fx && fx.n && !fx.act) rec.n.add(fx.n);
  });
}
// Printed numbers a card-name once-per-turn clause covers, parsed
// from the official text (「このカード名の①②の効果はそれぞれ
// １ターンに１度しか使用できない」 / 「…の②の効果は１ターンに
// １度しか使用できない」 / 「このカード名の効果は１ターンに
// １度しか使用できない」 = every numbered effect).
// The card's own once-per-turn clause, parsed from the official
// text: which printed numbers it covers, and whether the limit
// is SHARED across them (「１ターンに１度、いずれか１つしか
// 使用できない」, or the whole-card form このカード名の効果は…)
// or PER-EFFECT (「それぞれ１ターンに１度しか使用できない」, or
// a clause naming a single effect). Returns { set, shared } or
// null when the card carries no such clause.
function optCoverage(code) {
  const t = cardText(code);
  const all = new Set(effectSegments(code).map(s => s.n));
  const set = new Set();
  let shared = false, listed = false;
  const re = /このカード名の([①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯]+)の効果は([^。]*?)使用できない/g;
  let m;
  while ((m = re.exec(t))) {
    listed = true;
    for (const ch of m[1]) { const n = CIRCLED_NUM.indexOf(ch) + 1; if (all.has(n)) set.add(n); }
    if (/いずれか/.test(m[2])) shared = true;
  }
  if (listed) return set.size ? { set, shared } : null;
  if (/このカード名の効果は１ターンに１度しか使用できない/.test(t)) {
    return all.size ? { set: all, shared: true } : null;
  }
  return null;
}
function optCovered(code) { const c = optCoverage(code); return c ? c.set : new Set(); }
// Numbered effects that can be activated while the card sits
// face-up on the field: the segment says 発動できる, is not
// trigger-phrased (場合に/時に発動できる), and is not bound to
// another location (墓地のこのカード…, 手札…, 除外状態…).
// Text-derived, so the pool test can enumerate it per card.
function fieldCandidates(code) {
  return effectSegments(code).filter(s => {
    const at = s.body.indexOf('発動できる');
    if (at < 0) return false;
    if (/(場合|時)に発動できる/.test(s.body)) return false;
    // a condition clause (〜場合、／〜時、) before the activation
    // wording marks a trigger, not a field ignition (Trilosucuta
    // ①, Luce ③, Sphinx ①③)
    if (/(場合|時)、/.test(s.body.slice(0, at))) return false;
    // an effect whose cost discards THIS card from the hand is a
    // hand effect (the Vernusylph ①s), never usable from the field
    if (/このカード[^。]*を手札から捨てて発動できる/.test(s.body)) return false;
    if (/墓地のこのカード|このカードが墓地に存在|手札のこのカード|このカードが手札に存在|除外状態のこのカード|このカードが除外状態/.test(s.body)) return false;
    return true;
  }).map(s => s.n);
}
// "Already used this turn" is stated ONLY when it fully explains
// the missing activation: every field candidate of the card is
// covered by its once-per-turn clause AND the clause is spent —
// for a per-effect clause that means every candidate is recorded
// as chained this turn; for a shared clause (いずれか１つ), any
// one of them. Anything less could mask a second, different
// blocker, so it stays unstated.
function optUsedReason(code) {
  const cands = fieldCandidates(code);
  if (!cands.length) return null;
  const cov = optCoverage(code);
  if (!cov || !cands.every(n => cov.set.has(n))) return null;
  const rec = usedFxByCode.get(code);
  if (!rec) return null;
  // A shared clause is spent by ANY covered candidate; a
  // per-effect clause only when EVERY candidate is spent.
  const spent = cov.shared ? cands.some(n => rec.n.has(n)) : cands.every(n => rec.n.has(n));
  return spent ? 'このターン既に使用済みです' : null;
}
// ---- hand-activation reasons (fix-handreason-1117) ----
// Triage triage-1116-obs found the hand sheet silent when an
// activation was not offered: the prompt was correct (offering
// tracks target / condition availability exactly) but nothing
// said WHY, so a correct ruling read as a bug. The hand sheet
// previously stated only a spent card-name limit (nameLimitReason).
// This round extends it to every reason the client can derive
// mechanically from the live state — and stays silent otherwise
// (no generic row: when nothing is derivable, no reason is
// stated, never a guessed one).
// Measured first (probe-handreason.js, 60 headless duels Ishizu
// vs GG, 2,902 idle prompts): 1,309 sightings of a hand card
// that HAS a hand-activatable effect but is not offered. The
// buckets below explain 1,279 of them; the residual 30 are
// 丘と芽吹の春化精 ① (7 — the deck holds no 春化精 monster to
// add, and deck contents are not live-known) and 天至る叛逆 ①
// (23 — the grave holds 3+ fiend/angel monsters yet the effect
// is not offered; the likely cause is EX-side, e.g. every
// ルーチェ copy already summoned, which the client cannot
// track — see RECORD). Everything else is pinned by the buckets
// and by test-fixhandreason.js.
// handCandidates: numbered effects activatable from the hand,
// text-derived like fieldCandidates. Monsters: ignition segments
// with hand-range evidence (a trigger is a past-tense event —
// 「送られた場合、」 — not a state condition such as 「存在する
// 場合」; the distinction matters for シルキィ / ゾルガ). Spells:
// the activation itself (segment 1 even when the wording omits
// 発動できる — normal / quick-play spells state the effect
// without the verb, and a continuous / field / equip ① is the
// placement itself) plus any hand-ranged ignition. Traps: only
// an explicit 「手札から発動できる」 segment — a set-first trap
// has no hand activation to explain. Validated empirically: in
// the 60-duel probe every card the engine ever offered from the
// hand was predicted, and every predicted card was offered at
// least once (no false positives in the two decks played).
const HAND_TRIGGER_RE = /[ただ](場合|時)[に、]/;
// Hand-range evidence must tie the HAND to the activation
// itself — not to a summon source: 《旧神ヌトス》① activates
// on the FIELD and summons a level 4 from the hand ("手札から
// レベル４モンスター１体を特殊召喚する"), so a bare 手札から
// would misclassify it. What counts: this card sitting in the
// hand, this card being discarded / banished / sent from the
// hand as the cost, or another card discarded from the hand as
// the cost (ケルドウ / ムドラ).
const HAND_RANGE_RE = /手札のこのカード|このカードが手札に存在|手札・墓地に存在|このカードを手札から|手札から[^。]*?(捨てて|除外して|墓地へ送って)発動できる/;
const HAND_OTHER_LOC_RE = /墓地のこのカード|このカードが墓地に存在|除外状態のこのカード|このカードが除外状態|自分の墓地から[^。]*?発動できる|自分の墓地のこのカードを除外して/;
function handCandidates(code) {
  const d = cardData(code);
  if (!d) return [];
  const segs = effectSegments(code);
  if (!segs.length) return [];
  if (d.type & 0x4) { // Trap: only an explicit hand activation
    return segs.filter(s => /発動できる/.test(s.body) && /手札から発動できる/.test(s.body)).map(s => s.n);
  }
  if (d.type & 0x2) { // Spell: the activation itself + hand-ranged ignitions
    // A field / continuous / equip spell is PLACED from the hand
    // (segment ①); its ②+ are effects that activate on the FIELD
    // after placement, so they are never hand candidates.
    const placed = (d.type & 0xE0000) !== 0;
    return segs.filter(s => {
      if (placed && s.n !== 1) return false;
      const at = s.body.indexOf('発動できる');
      if (at >= 0) {
        if (HAND_TRIGGER_RE.test(s.body.slice(0, at))) return false;
        // A hand-ranged segment beats the other-location check:
        // アイテール② banishes from the GY as the COST of a hand
        // effect ("このカードが手札に存在する場合"), while a bare
        // "自分の墓地から…発動できる" is a grave effect.
        if (!HAND_RANGE_RE.test(s.body) && HAND_OTHER_LOC_RE.test(s.body)) return false;
        return true;
      }
      if (s.n !== 1) return false;
      if (HAND_TRIGGER_RE.test(s.body)) return false;
      if (!HAND_RANGE_RE.test(s.body) && HAND_OTHER_LOC_RE.test(s.body)) return false;
      return true;
    }).map(s => s.n);
  }
  // Monster: hand-range ignition segments. The hand-range wording
  // itself establishes the activation location, so no separate
  // other-location check is needed here (and it would wrongly
  // exclude アイテール②, whose GY banish is a cost).
  return segs.filter(s => {
    const at = s.body.indexOf('発動できる');
    if (at < 0) return false;
    if (HAND_TRIGGER_RE.test(s.body.slice(0, at))) return false;
    if (!HAND_RANGE_RE.test(s.body)) return false;
    return true;
  }).map(s => s.n);
}
// Hand analogue of optUsedReason: every hand candidate is covered
// by the card's once-per-turn clause AND the clause is spent.
// This is NOT subsumed by nameLimitReason — that only covers the
// 「このカード名のカードは１ターンに１枚しか発動できない」 form,
// while most hand effects carry the 「このカード名の①の効果は
// １ターンに１度しか使用できない」 form (花 / 森 / ケルドウ /
// ムドラ / シルキィ), which nameLimitCards() never lists.
function handUsedReason(code) {
  const cands = handCandidates(code);
  if (!cands.length) return null;
  const cov = optCoverage(code);
  if (!cov || !cands.every(n => cov.set.has(n))) return null;
  const rec = usedFxByCode.get(code);
  if (!rec) return null;
  const spent = cov.shared ? cands.some(n => rec.n.has(n)) : cands.every(n => rec.n.has(n));
  return spent ? 'このターン既に使用済みです' : null;
}
const HAND_ATTR_BIT = { '地': 0x1, '水': 0x2, '炎': 0x4, '風': 0x8, '光': 0x10, '闇': 0x20 };
function handRaceBit(token) {
  for (const [bit, name] of E.RACES) if (token === name + '族') return bit;
  return 0;
}
function handIsVernusylph(code) {
  const c = cardData(code);
  if (!c) return false;
  if ((c.setcodes || []).includes(387)) return true;
  return (cardName(code) || '').indexOf('春化精') >= 0;
}
// The target / condition / cost reason for a hand card whose
// activation is not offered — one reason, in a fixed order, when
// it is mechanically certain from the live state (state defaults
// to duelState). Deck contents are NOT live-known, so anything
// that turns on what is left in the deck (丘①'s add target,
// 森①'s send target, おろかな副葬's send target) stays silent.
// Order: targets first (what the effect needs on the board / in
// the grave), then costs, then zones. A reason is returned only
// when the card HAS a hand-activatable effect; anything else
// returns null and the sheet stays as it was.
// BU-158 (run55, 2026-12-26): the hand sheet was silent again
// for a whole family handTargetReason never covered — state
// conditions and costs phrased outside its original buckets
// (《教導の騎士フルルドリス》① needs an EX-summoned monster on
// the field; the sheet showed only the normal-summon row, so
// "condition unmet" read as "no such effect", the BU-156 defect
// on the effect side). Census 2026-12-26: 101 pool cards carry
// a hand-activatable candidate; in the blocked state (empty
// fields/graves, hand = the card alone) the old buckets stated
// a reason for 24. The patterns below add every further reason
// that is mechanically certain from the live state — a required
// target / condition monster / cost card demonstrably absent,
// or a phase window demonstrably closed. What stays silent is
// enumerated in test-fixbu158159.js: placed spells whose ① is
// the placement itself, deck-search / no-condition spells
// (deck contents are not live-known), and fusion/ritual
// material checks that turn on the deck. Two conditions the
// client cannot track directly still yield a certain negative:
// an EX-summoned monster must be an EX type (fusion / synchro /
// xyz / link), so no EX-type monster on either field proves
// the condition unmet (an EX-type monster present stays
// silent — it may have been revived); a negated monster must
// be face-up, so no face-up monster proves 妖眼① unmet.
// Archetype tokens map to setcode constants
// (archetype_setcode_constants.lua); sub-archetypes match by
// the low 12 bits the way IsSetCard does (超量士 0x10dc counts
// as 超量 0xdc, サイバー・ドラゴン 0x1093 as サイバー 0x93),
// while a token that itself carries subtype bits (超量士)
// matches exactly. An unknown token stays silent.
const HAND_ARCH_SETCODE = {
  '白き森': 0x1aa, 'ゲート・ガーディアン': 0x1052, '超量': 0xdc, '超量士': 0x10dc,
  '六武衆': 0x3d, '甲虫装機': 0x56, 'ギミック・パペット': 0x1083, 'ライトロード': 0x38,
  '帝王': 0xbe, 'サイバー': 0x93, 'サイバー・ドラゴン': 0x1093, 'ドラグマ': 0x146, '春化精': 0x183,
};
function handArchMatch(cd, token) {
  const sc = HAND_ARCH_SETCODE[token];
  if (sc == null) return false;
  return ((cardData(cd) || {}).setcodes || []).some(x => x === sc || (sc < 0x1000 && (x & 0xfff) === sc));
}
const HAND_RACE_RE = /(戦士族|魔法使い族|天使族|悪魔族|アンデット族|機械族|水族|炎族|岩石族|鳥獣族|植物族|昆虫族|雷族|ドラゴン族|獣族|獣戦士族|恐竜族|魚族|海竜族|爬虫類族|サイキック族|幻神獣族|創造神族|幻竜族|サイバース族|幻想魔族)/g;
function handConditionReason(code, body, st) {
  const me = st.players[HP], opp = st.players[1 - HP];
  const mons = (P) => (P.mzone || []).filter(c => c && c.code != null);
  const faceUpMons = (P) => mons(P).filter(c => (c.pos & E.POS_FACEUP) !== 0);
  const grave = (P) => (P.grave || []).filter(x => x != null);
  const gyMon = (P) => grave(P).filter(cd => { const c = cardData(cd); return c && (c.type & 0x1); });
  const stCards = (P) => (P.szone || []).filter(c => c && c.code != null);
  const hand = (me.hand || []).filter(h => h && h.code != null);
  const others = hand.filter(h => h.code !== code);
  const fw = (s) => +String(s).replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  const racesIn = (s) => [...s.matchAll(HAND_RACE_RE)].map(m => m[1]);
  const raceOk = (cd, races) => { const c = cardData(cd); return c && races.some(r => (c.race & handRaceBit(r)) !== 0); };
  let m;
  // EX-summoned monster must exist (エクレシア / フルルドリス×2)
  if (/EXデッキから特殊召喚されたモンスターがフィールドに存在する場合/.test(body)) {
    const EX_TYPE = 0x40 | 0x2000 | 0x800000 | 0x4000000; // fusion|synchro|xyz|link
    const any = [...mons(me), ...mons(opp)].some(c => { const c2 = cardData(c.code); return c2 && (c2.type & EX_TYPE) !== 0; });
    if (!any) return 'EXデッキから特殊召喚されたモンスターがフィールドにいません';
  }
  // a negated monster must exist (妖眼の相剣師①)
  if (/効果が無効化されているモンスターがフィールドに存在する場合/.test(body)) {
    if (!faceUpMons(me).length && !faceUpMons(opp).length) return '効果が無効化されているモンスターがフィールドにいません';
  }
  // opponent field only (炎王の急襲①)
  if (/相手フィールドにのみモンスターが存在する場合/.test(body)) {
    if (!mons(opp).length) return '相手フィールドにモンスターがいません';
    if (mons(me).length) return '自分フィールドにモンスターが存在します';
  }
  // own-field archetype condition, kinds counted (アルファンボール①)
  m = body.match(/自分フィールドに「(.+?)」モンスターが([０-９]+)種類以上存在する場合/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null) {
    const kinds = new Set(faceUpMons(me).filter(c => handArchMatch(c.code, m[1])).map(c => c.code)).size;
    if (kinds < fw(m[2])) return '自分フィールドの「' + m[1] + '」モンスターが' + fw(m[2]) + '種類未満です（現在' + kinds + '種類）';
  }
  // own-field archetype condition (ルシア① / ゼータン① / 魔風衝撃波①)
  m = body.match(/自分フィールドに「(.+?)」以外の「(.+?)」モンスターが存在する場合/) ||
      body.match(/自分フィールドに「(.+?)」モンスターが存在する場合/);
  if (m) {
    const token = m[2] || m[1];
    if (HAND_ARCH_SETCODE[token] != null) {
      const ok = faceUpMons(me).some(c => handArchMatch(c.code, token) && (!m[2] || cardName(c.code) !== m[1]));
      if (!ok) return '自分フィールドに表側表示の「' + token + '」モンスターがいません';
    }
  }
  // own-field race condition, alternation honoured
  // (罪宝① / いいつたえ① / べからず① with its level floor)
  m = body.match(/自分フィールドに(レベル([０-９]+)以上の、)?(.+?)モンスター(のいずれか)?が存在する場合/);
  if (m) {
    const races = racesIn(m[3]);
    if (races.length) {
      const lv = m[2] ? fw(m[2]) : 0;
      const am = m[3].match(/(地|水|炎|風|光|闇)属性/);
      const excl = (m[3].match(/「(.+?)」以外/) || [])[1];
      const ok = faceUpMons(me).some(c => raceOk(c.code, races) &&
        (!lv || ((cardData(c.code).level & 0xff) >= lv)) &&
        (!am || (cardData(c.code).attribute & HAND_ATTR_BIT[am[1]]) !== 0) &&
        (!excl || cardName(c.code) !== excl));
      if (!ok) return (am && !lv ? 'フィールドに' : '自分フィールドに') + (lv ? 'レベル' + lv + '以上の' : '') +
        races.join('・') + (am ? '・' + am[1] + '属性' : '') + 'モンスターがいません';
    }
  }
  // grave archetype existence (ダーク・エレメント① / リペア・プラント①)
  m = body.match(/自分の墓地に「(.+?)」(モンスター)?が存在する場合/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null) {
    if (!grave(me).some(cd => handArchMatch(cd, m[1]))) return '自分の墓地に「' + m[1] + '」' + (m[2] || 'カード') + 'がありません';
  }
  // LP comparison (フォース・オブ・ガーディアン①)
  if (/自分のLPが相手より少ない場合/.test(body) && (me.lp || 0) >= (opp.lp || 0))
    return '自分のLPが相手より少なくありません';
  // field-wide, no-target effects still need their field
  // (羽根帚① / ブラック・ホール① / 地砕き① / リミッター解除①)
  if (/相手フィールドの魔法・罠カードを全て破壊/.test(body) && !stCards(opp).length)
    return '相手フィールドに魔法・罠カードがありません';
  if (/フィールドのモンスターを全て破壊/.test(body) && !mons(me).length && !mons(opp).length)
    return 'フィールドにモンスターがいません';
  if (/相手フィールドの守備力が一番高いモンスター/.test(body) && !mons(opp).length)
    return '相手フィールドにモンスターがいません';
  if (/自分フィールドの全ての機械族モンスター/.test(body) &&
      !faceUpMons(me).some(c => (cardData(c.code).race & handRaceBit('機械族')) !== 0))
    return '自分フィールドに表側表示の機械族モンスターがいません';
  // targets the older buckets do not phrase-match
  if (/フィールドの魔法・罠カード１枚を対象として/.test(body) && !stCards(me).length && !stCards(opp).length)
    return 'フィールドに魔法・罠カードがありません';
  if (/相手フィールドのカード１枚を対象として/.test(body) && !mons(opp).length && !stCards(opp).length)
    return '相手フィールドにカードがありません';
  if (/フィールドのカード１枚を対象として/.test(body) &&
      !mons(me).length && !mons(opp).length && !stCards(me).length && !stCards(opp).length)
    return 'フィールドにカードがありません';
  m = body.match(/自分フィールドの「(.+?)」モンスター１体を対象として/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null &&
      !faceUpMons(me).some(c => handArchMatch(c.code, m[1])))
    return '自分フィールドに表側表示の「' + m[1] + '」モンスターがいません';
  if (/自分フィールドのモンスター１体を対象として/.test(body) && !faceUpMons(me).length)
    return '自分フィールドに表側表示モンスターがいません';
  m = body.match(/自分フィールドの攻撃力([０-９]+)以下の機械族モンスター１体を対象として/);
  if (m && !faceUpMons(me).some(c => { const c2 = cardData(c.code); return c2 && (c2.race & handRaceBit('機械族')) !== 0 && c2.atk <= fw(m[1]); }))
    return '自分フィールドに攻撃力' + fw(m[1]) + '以下の表側表示の機械族モンスターがいません';
  if (/自分の墓地のモンスター１体を対象として/.test(body) && !gyMon(me).length)
    return '自分の墓地にモンスターがいません';
  m = body.match(/自分の墓地の「(.+?)」モンスター１体を対象として/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null && !gyMon(me).some(cd => handArchMatch(cd, m[1])))
    return '自分の墓地に「' + m[1] + '」モンスターがいません';
  if (/相手の墓地のカード１枚を対象として/.test(body) && !grave(opp).length)
    return '相手の墓地にカードがありません';
  if (/自分フィールドの炎属性モンスター１体と自分の墓地の炎属性モンスター１体を対象として/.test(body)) {
    if (!faceUpMons(me).some(c => (cardData(c.code).attribute & HAND_ATTR_BIT['炎']) !== 0))
      return '自分フィールドに表側表示の炎属性モンスターがいません';
    if (!gyMon(me).some(cd => (cardData(cd).attribute & HAND_ATTR_BIT['炎']) !== 0))
      return '自分の墓地に炎属性モンスターがいません';
  }
  if (/自分の墓地から守備力([０-９]+)の炎属性モンスターを/.test(body)) {
    const def = fw(body.match(/自分の墓地から守備力([０-９]+)の炎属性モンスターを/)[1]);
    if (!gyMon(me).some(cd => { const c = cardData(cd); return c.def === def && (c.attribute & HAND_ATTR_BIT['炎']) !== 0; }))
      return '自分の墓地に守備力' + def + 'の炎属性モンスターがいません';
  }
  // release costs (突然変異① / 轟毅①)
  if (/自分フィールドのレベル５以上の通常召喚された表側表示モンスター１体をリリース/.test(body)) {
    if (!faceUpMons(me).some(c => (cardData(c.code).level & 0xff) >= 5))
      return '自分フィールドにレベル5以上の表側表示モンスターがいません';
  } else if (/自分フィールドのモンスター１体をリリースして/.test(body) && !mons(me).length) {
    return '自分フィールドにモンスターがいません';
  }
  // hand costs: discard / banish / send / reveal a specific card
  m = body.match(/手札から「(.+?)」モンスター１体を捨てて/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null && !others.some(h => handArchMatch(h.code, m[1])))
    return '手札に捨てる「' + m[1] + '」モンスターがありません';
  m = body.match(/手札からレベル([０-９]+)モンスター１体を捨てて/);
  if (m && !others.some(h => { const c = cardData(h.code); return c && (c.type & 0x1) && (c.level & 0xff) === fw(m[1]); }))
    return '手札に捨てるレベル' + fw(m[1]) + 'モンスターがありません';
  if (/手札から他のモンスター１体を捨てて/.test(body) &&
      !others.some(h => (cardData(h.code).type & 0x1) !== 0))
    return '手札に捨てるモンスターがありません';
  if (/手札を１枚捨て/.test(body) && !others.length)
    return '手札に捨てるカードがありません';
  if (/手札から他のカード１枚を除外して/.test(body) && !others.length)
    return '手札に除外するカードがありません';
  m = body.match(/手札・フィールド（表側表示）からレベル([０-９]+)モンスター１体を除外して/);
  if (m) {
    const lv = fw(m[1]);
    const ok = hand.some(h => { const c = cardData(h.code); return c && (c.type & 0x1) && (c.level & 0xff) === lv; }) ||
      faceUpMons(me).some(c => (cardData(c.code).level & 0xff) === lv);
    if (!ok) return '手札・フィールド（表側表示）にレベル' + lv + 'モンスターがいません';
  }
  m = body.match(/手札から(.+?)モンスター１体を除外し/);
  if (m) {
    const races = racesIn(m[1]);
    const am = m[1].match(/(地|水|炎|風|光|闇)属性/);
    if (races.length || am) {
      const ok = others.some(h => {
        const c = cardData(h.code); if (!c || !(c.type & 0x1)) return false;
        if (races.length && !raceOk(h.code, races)) return false;
        if (am && (c.attribute & HAND_ATTR_BIT[am[1]]) === 0) return false;
        return true;
      });
      if (!ok) return '手札に除外する' + races.join('・') + (am ? '・' + am[1] + '属性' : '') + 'モンスターがありません';
    }
  }
  if (/自分の手札・フィールドから魔法・罠カード１枚を墓地へ送って/.test(body)) {
    const ok = others.some(h => (cardData(h.code).type & 0x6) !== 0) || stCards(me).length > 0;
    if (!ok) return '手札・フィールドに墓地へ送る魔法・罠カードがありません';
  }
  m = body.match(/手札から「(.+?)」魔法・罠カード１枚を墓地へ送って/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null &&
      !others.some(h => (cardData(h.code).type & 0x6) !== 0 && handArchMatch(h.code, m[1])))
    return '手札に墓地へ送る「' + m[1] + '」魔法・罠カードがありません';
  m = body.match(/手札の「(.+?)」魔法・罠カード１枚を相手に見せて/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null &&
      !others.some(h => (cardData(h.code).type & 0x6) !== 0 && handArchMatch(h.code, m[1])))
    return '手札に「' + m[1] + '」魔法・罠カードがありません';
  m = body.match(/手札の攻撃力([０-９]+)／守備力([０-９]+)のモンスター１体または攻撃力([０-９]+)／守備力([０-９]+)のモンスター１体を相手に見せて/);
  if (m) {
    const ok = others.some(h => {
      const c = cardData(h.code); if (!c || !(c.type & 0x1)) return false;
      return (c.atk === fw(m[1]) && c.def === fw(m[2])) || (c.atk === fw(m[3]) && c.def === fw(m[4]));
    });
    if (!ok) return '手札に攻撃力' + fw(m[1]) + '／守備力' + fw(m[2]) + 'か攻撃力' + fw(m[3]) + '／守備力' + fw(m[4]) + 'のモンスターがありません';
  }
  m = body.match(/手札及び自分フィールドの表側表示モンスターの中から、(.+?)以外の「(.+?)」モンスター１体を墓地へ送って/);
  if (m && HAND_ARCH_SETCODE[m[2]] != null) {
    const am = m[1].match(/(地|水|炎|風|光|闇)属性/);
    const ok = [...others.map(h => h.code), ...faceUpMons(me).map(c => c.code)]
      .some(cd => handArchMatch(cd, m[2]) && (!am || (cardData(cd).attribute & HAND_ATTR_BIT[am[1]]) === 0));
    if (!ok) return '手札・フィールドに墓地へ送る' + (am ? am[1] + '属性以外の' : '') + '「' + m[2] + '」モンスターがいません';
  }
  m = body.match(/自分の墓地から「(.+?)」魔法・罠カード１枚を除外して/);
  if (m && HAND_ARCH_SETCODE[m[1]] != null &&
      !grave(me).some(cd => (cardData(cd).type & 0x6) !== 0 && handArchMatch(cd, m[1])))
    return '自分の墓地に「' + m[1] + '」魔法・罠カードがありません';
  // fusion / ritual material that is live-known: the EX recipe
  // is known, the deck is not — claim only what the hand /
  // field / grave already prove missing.
  if (/自分のフィールド・墓地のモンスターを融合素材として除外し/.test(body)) {
    if (mons(me).length + gyMon(me).length < 2) return 'フィールド・墓地に融合素材が足りません';
  }
  if (/自分の手札・フィールドのモンスターを融合素材とし/.test(body)) {
    const n = hand.filter(h => h.code !== code && (cardData(h.code).type & 0x1) !== 0).length + mons(me).length;
    if (n < 2) return '手札・フィールドに融合素材が足りません';
  }
  if (/手札から「ドラグマ」儀式モンスター１体を儀式召喚/.test(body)) {
    if (!others.some(h => handArchMatch(h.code, 'ドラグマ') && (cardData(h.code).type & 0x80) !== 0))
      return '手札に「ドラグマ」儀式モンスターがありません';
  }
  if (/自分の手札・墓地から「ドラグマ」儀式モンスター１体を儀式召喚/.test(body)) {
    const ok = others.some(h => handArchMatch(h.code, 'ドラグマ') && (cardData(h.code).type & 0x80) !== 0) ||
      gyMon(me).some(cd => handArchMatch(cd, 'ドラグマ') && (cardData(cd).type & 0x80) !== 0);
    if (!ok) return '手札・墓地に「ドラグマ」儀式モンスターがありません';
  }
  // phase windows (ヴェーラー① / アイテール② / フルルドリス①):
  // stated only from a known turn/phase, never guessed.
  if (st.turnPlayer != null && st.phaseName) {
    if (/相手メインフェイズに/.test(body) && !(st.turnPlayer !== HP && /^MAIN/.test(st.phaseName)))
      return '相手メインフェイズにしか発動できません';
    if (/自分・相手のメインフェイズに/.test(body) && !/^MAIN/.test(st.phaseName))
      return 'メインフェイズにしか発動できません';
  }
  return null;
}
function handTargetReason(code, state) {
  const cands = handCandidates(code);
  if (!cands.length) return null;
  const st = state || duelState;
  if (!st || !st.players || !st.players[HP]) return null;
  const me = st.players[HP], opp = st.players[1 - HP];
  const segs = effectSegments(code);
  const body = segs.filter(s => cands.includes(s.n)).map(s => s.body).join(' / ');
  const mons = (P) => (P.mzone || []).filter(c => c && c.code != null);
  const faceUp = (P) => mons(P).some(c => (c.pos & E.POS_FACEUP) !== 0);
  const faceDown = (P) => mons(P).some(c => (c.pos & 0xA) !== 0);
  const grave = (P) => (P.grave || []).filter(x => x != null);
  const gyMon = (P) => grave(P).filter(cd => { const c = cardData(cd); return c && (c.type & 0x1); });
  const hand = (me.hand || []).filter(h => h && h.code != null);
  const fw = (s) => +String(s).replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  // targets on the field
  if (/裏側.*表示モンスター.*を対象として/.test(body) && !faceDown(me) && !faceDown(opp)) return '対象になる裏側表示モンスターがいません';
  if (/自分及び相手フィールドの表側表示モンスターを１体ずつ対象/.test(body)) {
    if (!faceUp(me) || !faceUp(opp)) return '両方のフィールドに表側表示モンスターがいません';
  } else if (/表側表示モンスター.*を対象として/.test(body) && !faceUp(me) && !faceUp(opp)) return '対象になる表側表示モンスターがいません';
  if (/相手フィールドのモンスター/.test(body) && !mons(opp).length) return '相手フィールドにモンスターがいません';
  // targets in the grave
  if (/自分か相手の墓地のモンスター１体を対象として/.test(body) && !gyMon(me).length && !gyMon(opp).length) return '自分か相手の墓地にモンスターがいません';
  // A grave selection the effect MUST make to activate. An optional
  // follow-up ("選んで特殊召喚できる") is not a requirement: 丘①
  // may activate with an empty grave (the deck-add is the effect),
  // while 花① may not (the salvage has no できる). Only a mandatory
  // clause may produce a reason. Proven in the probe: 丘's 26
  // noAttrGYMonster cases all overlapped a real blocker
  // (noValidDiscard x25, optSpent x1), while 花's 91 were explained
  // by this bucket alone.
  function mandatoryGYSelection(body) {
    const re = /自分の墓地から[^。]*?(選んで[^。]*)/g;
    let m;
    while ((m = re.exec(body))) {
      if (!/できる/.test(m[1])) return m[0];
    }
    return null;
  }
  const gySel = mandatoryGYSelection(body);
  const attrGYM = gySel ? (gySel.match(/(地|水|炎|風|光|闇)属性モンスター/) || [])[1] : null;
  if (attrGYM) {
    const n = gyMon(me).filter(cd => cd !== code && (cardData(cd).attribute & HAND_ATTR_BIT[attrGYM]) !== 0).length;
    if (!n) return '自分の墓地に' + attrGYM + '属性モンスターがいません';
  } else if (gySel && /モンスター/.test(gySel) && !gyMon(me).length) return '自分の墓地にモンスターがいません';
  const bothGYM = body.match(/お互いの墓地のカードを合計([０-９]+)枚対象として/);
  if (bothGYM && grave(me).length + grave(opp).length < fw(bothGYM[1])) return 'お互いの墓地にカードが' + fw(bothGYM[1]) + '枚ありません';
  // a field condition the effect itself states (ゾルガ①: another
  // earth-angel on the field) — attribute / race parsed from the
  // clause, checked against the live face-up field
  const fcM = body.match(/自分フィールドに(.+?)が存在する場合に発動できる/);
  if (fcM && fcM[1].indexOf('「') < 0) { // archetype clauses are handConditionReason's
    const am = fcM[1].match(/(地|水|炎|風|光|闇)属性/);
    // BU-158: a race ALTERNATION （幻想魔族か魔法使い族） must
    // accept either race — reading only the first stated a false
    // reason when the second race alone was on the field.
    const races = [...fcM[1].matchAll(HAND_RACE_RE)].map(x => x[1]);
    const ok = mons(me).some(c => {
      if ((c.pos & E.POS_FACEUP) === 0) return false;
      const cc = cardData(c.code); if (!cc) return false;
      if (am && (cc.attribute & HAND_ATTR_BIT[am[1]]) === 0) return false;
      if (races.length && !races.some(r => (cc.race & handRaceBit(r)) !== 0)) return false;
      return true;
    });
    if (!ok) return 'フィールドに' + (races.length ? races.join('・') + '・' : '') + (am ? am[1] + '属性' : '') + 'モンスターがいません';
  }
  // discard costs — the OTHER card must be a valid discard, not
  // just any card (花 / 森: a monster or a 春化精 card;
  // ケルドウ / ムドラ: another earth-angel monster)
  if (/このカードと、モンスター１体または「春化精」カード１枚を手札から捨てて/.test(body)) {
    const ok = hand.some(h => h.code !== code && ((cardData(h.code).type & 0x1) !== 0 || handIsVernusylph(h.code)));
    if (!ok) return '手札に捨てるモンスターまたは「春化精」カードがありません';
  } else if (/このカードと、.*を手札から捨てて/.test(body) && hand.length <= 1) return '手札に捨てるカードがありません';
  const discM = body.match(/手札から他の(.+?)モンスター１体を捨てて/);
  if (discM) {
    const am = discM[1].match(/(地|水|炎|風|光|闇)属性/);
    const rm = discM[1].match(/(戦士族|魔法使い族|天使族|悪魔族|アンデット族|機械族|水族|炎族|岩石族|鳥獣族|植物族|昆虫族|雷族|ドラゴン族|獣族|獣戦士族|恐竜族|魚族|海竜族|爬虫類族|サイキック族|幻神獣族|創造神族|幻竜族|サイバース族|幻想魔族)/);
    const ok = hand.some(h => {
      if (h.code === code) return false;
      const cc = cardData(h.code); if (!cc || !(cc.type & 0x1)) return false;
      if (am && (cc.attribute & HAND_ATTR_BIT[am[1]]) === 0) return false;
      if (rm && (cc.race & handRaceBit(rm[1])) === 0) return false;
      return true;
    });
    if (!ok) return '手札に捨てる' + (rm ? rm[1] + '・' : '') + (am ? am[1] + '属性' : '') + 'モンスターがありません';
  }
  // fusion material (天至る叛逆 ①): the grave must hold enough
  // fiend / angel monsters for SOME fusion in the human's EX
  // recipe. The minimum material count is derived from the
  // recipe's own texts (ルーチェ: ×３); a fusion whose count
  // cannot be parsed counts as 2 (no fusion summons on fewer).
  // When the deck is unknown (no seat key) nothing is claimed;
  // when the known recipe holds no fiend / angel fusion at all,
  // that itself is the reason.
  if (/自分の墓地の悪魔族・天使族モンスターを融合素材として/.test(body)) {
    const d = deckListOf(deckKeyOfSeat(HP));
    if (d && d.extra) {
      let minN = null;
      for (const ec of d.extra) {
        const cd = cardData(ec);
        if (!cd || !(cd.type & 0x40)) continue;
        if ((cd.race & 0x4) === 0 && (cd.race & 0x8) === 0) continue;
        const m = cardText(ec).match(/モンスター×([０-９]+)/);
        const n = m ? fw(m[1]) : 2;
        if (minN == null || n < minN) minN = n;
      }
      if (minN == null) return 'EXデッキに悪魔族・天使族の融合モンスターがありません';
      const have = gyMon(me).filter(cd => { const c = cardData(cd); return c && ((c.race & 0x4) !== 0 || (c.race & 0x8) !== 0); }).length;
      if (have < minN) return '墓地に融合素材が足りません（現在' + have + '体／必要' + minN + '体）';
    }
  }
  // both players must have a card to discard (墓穴の道連れ ①)
  if (/お互いは、それぞれ相手の手札を確認し/.test(body)) {
    if (!((opp.hand || []).length)) return '相手の手札がありません';
    if (hand.length <= 1) return '自分の手札に捨てるカードがありません';
  }
  // LP cost
  const lpM = body.match(/([０-９]+)LPを払って/);
  if (lpM && fw(lpM[1]) > (me.lp || 0)) return 'LPが足りません';
  // BU-158: state conditions / costs / phase windows the
  // buckets above do not phrase-match (handConditionReason).
  const condReason = handConditionReason(code, body, st);
  if (condReason) return condReason;
  // zones the activation itself needs
  if (/このカードを(手札から)?特殊召喚する/.test(body) && (me.mzone || []).slice(0, 5).every(c => c)) return 'モンスターゾーンに空きがありません';
  const cd = cardData(code);
  if (cd && (cd.type & 0x80000) && me.szone && me.szone[5]) return 'フィールドゾーンに空きがありません';
  if (cd && (cd.type & 0x6) && !(cd.type & 0x80000) && me.szone && [0, 1, 2, 3, 4].every(i => me.szone[i])) return '魔法・罠ゾーンに空きがありません';
  return null;
}
// ---- trap-activation reasons (fix-handreason2-1117) ----
// The hand sheet stayed silent for TRAPS: handCandidates only
// counts a trap with an explicit 「手札から発動できる」 segment,
// so 現世 / ロールバック got no row at all — only the set
// button. From the player's side a hand trap with no activation
// offered asks the same question as a spell ("why can't I fire
// this now?"), so the sheet states two tiers on one grey row:
//   (a) the rule, true for every set-first trap: a trap cannot
//       be activated from the hand; it must be set first. The
//       one pool exception is タイフーン, whose own text grants a
//       conditional hand activation (「このカードの発動は手札から
//       もできる」) — it never gets the blanket rule, only its
//       condition (see trapHandReason).
//   (b) the activation condition of segment ①, when it is
//       mechanically derivable from the live state (grave counts,
//       a target's existence) — the same discipline as
//       handTargetReason: first sentence only, one reason, and
//       silence when nothing is derivable (a trigger's event, a
//       deck's contents, a phase window). A condition that HOLDS
//       also stays silent — the row then carries (a) alone, which
//       is the true blocker for a card still in the hand.
// Two corrections to the round's brief, both from the official
// texts (not memory): 現世の条件 is 「お互いの墓地のカードが
// それぞれ１５枚以上」 — EACH grave 15+, not 15 total — so the
// reason names both counts; ロールバック① targets the
// OPPONENT's grave (「相手の墓地の通常罠カード」), not the
// player's own. The pool audit (36 traps, pinned in
// test-fixhandreason2.js H5) says 14 traps carry a derivable
// (b) pattern and 22 stay (a)-only (11 triggers + 11 with no
// derivable condition).
const TRAP_RULE_REASON = '罠は手札からは発動できない。セットしてから発動する';
const TRAP_TRIGGER_RE = /[ただ](場合|時)|宣言時/;
function trapActivationBody(code) {
  const segs = effectSegments(code);
  const one = segs.find(s => s.n === 1);
  if (one) return one.body.split('。')[0];
  const t = cardText(code);
  return t ? t.split('。')[0] : '';
}
// The condition of a set-first trap's ①, when mechanically
// derivable — null when the segment is a trigger (its event is
// the blocker, not a state), when the condition holds, or when
// nothing in the segment matches a known pattern.
function trapConditionReason(code, state) {
  const st = state || duelState;
  if (!st || !st.players || !st.players[HP]) return null;
  const me = st.players[HP], opp = st.players[1 - HP];
  const body = trapActivationBody(code);
  if (!body) return null;
  if (TRAP_TRIGGER_RE.test(body)) return null;
  const fw = (s) => +String(s).replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  const mons = (P) => (P.mzone || []).filter(c => c && c.code != null);
  const faceUpM = (P) => mons(P).some(c => (c.pos & E.POS_FACEUP) !== 0);
  const grave = (P) => (P.grave || []).filter(x => x != null);
  const gyMon = (P) => grave(P).filter(cd => { const c = cardData(cd); return c && (c.type & 0x1); });
  const stCards = (P) => (P.szone || []).filter(c => c && c.code != null);
  const faceUpST = (P) => stCards(P).some(c => (c.pos & E.POS_FACEUP) !== 0);
  const isNormalTrap = (cd) => { const c = cardData(cd); return c && (c.type & 0x4) && !(c.type & 0x120000); };
  let m;
  // (P1) each grave must hold N+ cards (現世)
  m = body.match(/お互いの墓地のカードがそれぞれ([０-９]+)枚以上/);
  if (m) {
    const n = fw(m[1]);
    if (grave(me).length < n || grave(opp).length < n)
      return 'お互いの墓地のカードがそれぞれ' + n + '枚以上必要です（現在 自分' + grave(me).length + '枚／相手' + grave(opp).length + '枚）';
  }
  // (P2) both graves together must hold N cards (転生の予言)
  m = body.match(/お互いの墓地のカードを合計([０-９]+)枚対象として/);
  if (m) {
    const n = fw(m[1]);
    if (grave(me).length + grave(opp).length < n) return 'お互いの墓地にカードが' + n + '枚ありません';
  }
  // (P3) a normal trap in (own|opponent) grave to target
  // (ロールバック① — the opponent's grave; 「『X』以外」 drops
  // copies of the named card itself from the count)
  m = body.match(/(自分|相手)の墓地の通常罠カード１枚を対象として/);
  if (m) {
    const who = m[1] === '自分' ? me : opp;
    const excludeSelf = body.indexOf('「' + cardName(code) + '」以外') >= 0;
    const n = grave(who).filter(cd => (!excludeSelf || cd !== code) && isNormalTrap(cd)).length;
    if (!n) return (m[1] === '自分' ? '自分の墓地に通常罠カードがありません' : '相手の墓地に通常罠カードがありません');
  }
  // (P9) N named spell/trap cards in the own grave (真源の帝王①)
  m = body.match(/自分の墓地の「(.+?)」魔法・罠カード([０-９]+)枚を対象として/);
  if (m) {
    const n = fw(m[2]);
    const have = grave(me).filter(cd => { const c = cardData(cd); return c && (c.type & 0x6) && (cardName(cd) || '').indexOf(m[1]) >= 0; }).length;
    if (have < n) return '自分の墓地に「' + m[1] + '」魔法・罠カードが' + n + '枚ありません';
  }
  // (P6) a monster in the own grave to target (リビングデッド①)
  if (/自分の墓地のモンスター１体を対象として/.test(body) && !gyMon(me).length) return '自分の墓地にモンスターがいません';
  // (P4) a face-up spell/trap on the field to target (タイフーン①)
  if (/フィールドの表側表示の魔法・罠カード１枚を対象として/.test(body) && !faceUpST(me) && !faceUpST(opp)) return 'フィールドに表側表示の魔法・罠カードがありません';
  // (P5) a face-up monster on the opponent field to target
  // (ドラグマ / 破壊輪 / 巨神封じの矢① — the last also needs
  // the target EX-summoned, which the client cannot track, so
  // the reason fires only when NO face-up monster exists at all)
  if (/相手フィールドの表側表示モンスター１体を対象として/.test(body) && !faceUpM(opp)) return '相手フィールドに表側表示モンスターがいません';
  // (P7) a monster on either field to target (強制脱出装置①)
  if (/フィールドのモンスター１体を対象として/.test(body) && !mons(me).length && !mons(opp).length) return 'フィールドにモンスターがいません';
  // (P8) a face-up monster on the own field to target
  // (アリスティア①)
  if (/自分フィールドの表側表示モンスター１体を対象として/.test(body) && !faceUpM(me)) return '自分フィールドに表側表示モンスターがいません';
  // (P10) a named Xyz monster on the own field to target
  // (超量機神剣－マグナスレイヤー①)
  m = body.match(/自分フィールドの「(.+?)」Xモンスター１体を対象として/);
  if (m) {
    const ok = mons(me).some(c => (c.pos & E.POS_FACEUP) !== 0 && cardData(c.code) && (cardData(c.code).type & 0x800000) !== 0 && (cardName(c.code) || '').indexOf(m[1]) >= 0);
    if (!ok) return '自分フィールドに「' + m[1] + '」Xモンスターがいません';
  }
  // (P11) a named monster on the own field to equip to
  // (甲虫装機の宝珠)
  m = body.match(/自分フィールド上の「(.+?)」と名のついたモンスター１体に装備する/);
  if (m) {
    const ok = mons(me).some(c => (c.pos & E.POS_FACEUP) !== 0 && (cardName(c.code) || '').indexOf(m[1]) >= 0);
    if (!ok) return '自分フィールドに「' + m[1] + '」と名のついたモンスターがいません';
  }
  // (P12) a face-up monster on the own field to select
  // (ジェネレーション・チェンジ)
  if (/自分フィールド上に表側表示で存在するモンスター１体/.test(body) && !faceUpM(me)) return '自分フィールドに表側表示モンスターがいません';
  return null;
}
function trapHandReason(code, state) {
  const d = cardData(code);
  if (!d || !(d.type & 0x4)) return null;
  // an explicit hand activation is the existing hand
  // machinery's job — never the blanket rule
  if (handCandidates(code).length) return null;
  // タイフーン: the only pool trap whose text grants a
  // conditional hand activation. The blanket rule would be false
  // for it, so it gets its hand condition instead: the opponent
  // field must hold 2+ spell/trap cards and the own field none.
  // When the condition holds, the ① target check below decides.
  const head = cardText(code).match(/相手フィールドに魔法・罠カードが([０-９]+)枚以上存在し、自分フィールドに魔法・罠カードが存在しない場合、このカードの発動は手札からもできる/);
  if (head) {
    const st = state || duelState;
    if (st && st.players && st.players[HP]) {
      const me = st.players[HP], opp = st.players[1 - HP];
      const n = +String(head[1]).replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
      const oppN = (opp.szone || []).filter(c => c && c.code != null).length;
      const ownN = (me.szone || []).filter(c => c && c.code != null).length;
      if (oppN < n) return '相手フィールドに魔法・罠カードが' + n + '枚以上ありません（現在' + oppN + '枚）';
      if (ownN > 0) return '自分フィールドに魔法・罠カードがあるため、手札からは発動できません';
    }
    return trapConditionReason(code, state);
  }
  const cond = trapConditionReason(code, state);
  return TRAP_RULE_REASON + (cond ? '。' + cond : '');
}
// ---- field-phase reason (fix-handreason2-1117, secondary) ----
// The generic '今は発動できません' also fires for an ignition
// in the wrong phase — the observed case was カルボン① in
// battle phase. Ignitions (the only thing fieldCandidates
// returns) activate in the controller's Main Phase only, so at
// an idle prompt on the player's own turn the phase itself is
// the certain reason. Guards: only at an idle prompt (during a
// chain the immediate blocker is the chain itself), only a
// known non-main phase, and never for a segment that can fire
// on the opponent's turn (「相手ターン」「お互いのメインフェ
// イズ」「クイックエフェクト」 — e.g. 墓守の罠②). Anything else
// keeps the generic form.
const NON_MAIN_PHASES = ['DRAW', 'STANDBY', 'BATTLE_START', 'BATTLE_STEP', 'DAMAGE', 'DAMAGE_CAL', 'BATTLE', 'END'];
function fieldPhaseReason(code) {
  const cands = fieldCandidates(code);
  if (!cands.length) return null;
  if (!duelState || !duelState.players || !duelState.players[HP]) return null;
  if (duelState.turnPlayer !== HP) return null;
  if (!currentPrompt || !isIdlePromptName(currentPrompt.prompt && currentPrompt.prompt.name)) return null;
  if (NON_MAIN_PHASES.indexOf(duelState.phaseName) < 0) return null;
  const segs = effectSegments(code).filter(s => cands.includes(s.n));
  if (segs.some(s => /相手ターン|お互いのメインフェイズ|クイックエフェクト/.test(s.body))) return null;
  return '起動効果はメインフェイズにしか発動できません';
}
// The revive rider («この効果で特殊召喚したモンスターは攻撃できず、
// その効果は発動できない») is DERIVED from the pool's texts, like
// the lock / name-limit sets — not hardcoded to one card. No card
// in the current pool carries the rider (《マジックカード「死者
// 蘇生」》 left with the v11 recipe swap, and the classic 《死者
// 蘇生》 that replaced it has no rider), so the latch below never
// arms today; it stays correct for any future pool card whose
// text carries the rider. Deliberately uncached: tests swap DATA.
const REVIVE_RIDER_RE = /この効果で特殊召喚したモンスターは攻撃できず、その効果は発動できない/;
function reviveRiderCode() {
  if (!DATA || !DATA.texts) return null;
  for (const code of Object.keys(DATA.texts)) {
    const t = DATA.texts[code];
    if (t && t.text && REVIVE_RIDER_RE.test(t.text)) return +code;
  }
  return null;
}
let monsterRevived = null; // {seq, code, turnCount, rider} — the human's monster the rider card brought back this turn
// Attribution rule (documented boundary): presentation events
// arrive in per-process batches, and 死者蘇生's activation and
// its summon NEVER share one (chain windows intervene) — so the
// latch is ARMED by the activation and fires on the next own
// special summon while armed. 死者蘇生 summons exactly one
// monster, and in this pool no other effect special summons to
// the human's field while a chain is resolving. The arm dies
// when the chain has fully closed in an earlier batch without
// a summon (negated), when the human activates something else
// first (a chained own effect also lands here — a conservative
// miss), or when the turn moves on. When the evidence is short
// of that shape, nothing is latched (silence, never a wrong
// claim).
let reviveArm = null; // {turnCount, batch}
let reviveBatch = 0;
function noteReviveFromEvents(evs, state) {
  if (!state || !evs) return;
  reviveBatch++;
  const chainLen = state.chain ? state.chain.length : 0;
  const ownAct = evs.filter(e => e.kind === 'activate' && e.con === HP);
  const rider = reviveRiderCode();
  if (rider != null && ownAct.some(e => e.code === rider)) {
    reviveArm = { turnCount: state.turnCount, batch: reviveBatch, code: rider };
  } else if (reviveArm && reviveArm.batch < reviveBatch && ownAct.length) {
    reviveArm = null;
  }
  if (reviveArm && state.turnCount === reviveArm.turnCount) {
    const sums = evs.filter(e => e.kind === 'spsummon' && e.con === HP);
    if (sums.length === 1) {
      const P = state.players && state.players[HP];
      const seq = P ? P.mzone.findIndex(c => c && c.code === sums[0].code) : -1;
      if (seq >= 0) monsterRevived = { seq, code: sums[0].code, turnCount: state.turnCount, rider: reviveArm.code };
      reviveArm = null;
    } else if (sums.length > 1) reviveArm = null;
  }
  // stale arm: its chain closed in an earlier batch (the
  // resolution batch itself already shows an empty chain, which
  // is why the summon check above runs first).
  if (reviveArm && reviveArm.batch < reviveBatch && (chainLen === 0 || state.turnCount !== reviveArm.turnCount)) {
    reviveArm = null;
  }
}
function monsterRevivedReason(code, loc, seq, turnCount) {
  if (!monsterRevived || loc !== E.LOC.MZONE) return null;
  const tc = turnCount != null ? turnCount : (duelState ? duelState.turnCount : null);
  if (tc == null || tc !== monsterRevived.turnCount) return null;
  if (monsterRevived.code !== code || monsterRevived.seq !== seq) return null;
  return '《' + cardName(monsterRevived.rider) + '》の効果で特殊召喚されたため、このターンは効果を発動できません';
}
// ---- brushup round 2: cannot-activate reasons on the OTHER surfaces ----
// The pool-coverage round stated reasons on the FIELD sheet and
// enumerated three groups whose surface is elsewhere (NOTES,
// Pool-wide coverage section 3). This block covers those surfaces
// with the same discipline — text-derived sets, mechanically
// certain evidence only, silence over a guessed reason:
//   (4) card-name activation limits (「このカード名のカードは
//       １ターンに１枚／デュエル中に１枚しか発動できない」) on
//       the HAND surface: the action sheet for a hand card whose
//       activation is spent, and the preview reason line when the
//       card has no offered action at all. Usage evidence is the
//       chain-link record itself (turn scope: usedFxByCode; duel
//       scope: usedNamesDuel, fed by the same tracker).
//   (5) 《巨神封じの矢》-type grave timing (「このカードが墓地へ
//       送られたターンには発動できない」) on the GRAVE pile
//       sheet. Arrival evidence is a multiset diff of the human's
//       own grave across state updates, stamped with the turn —
//       deliberately NOT stamped across an observation that
//       contained identity-less (null) entries, so the deck/grave
//       swap of 《現世と冥界の逆転》 can never mint a false claim.
//       Stamps are per CODE: with several copies in the grave the
//       note marks the code, not the individual copy — and if any
//       copy of a code leaves, the code's stamps drop entirely,
//       because counts cannot say which copy went.
//   (6) Trilosucuta-type EX-summon type locks (「このターン、
//       自分は○モンスターしかEXデッキから特殊召喚できない」)
//       on the EXTRA pile sheet, where EX summons are launched:
//       while the lock is live (the restricting effect sits in
//       this turn's chain-link record), each own EX monster of a
//       blocked type that carries no offered summon action gets
//       the named reason under its row.
let _nameLimitCards = null; // Map code -> 'turn' | 'duel', derived from DATA.texts
function nameLimitCards() {
  if (_nameLimitCards) return _nameLimitCards;
  _nameLimitCards = new Map();
  if (DATA && DATA.texts) {
    for (const code of Object.keys(DATA.texts)) {
      const t = DATA.texts[code];
      if (!t || !t.text) continue;
      if (/このカード名のカードはデュエル中に１枚しか発動できない/.test(t.text)) _nameLimitCards.set(+code, 'duel');
      else if (/このカード名のカードは１ターンに１枚しか発動できない/.test(t.text)) _nameLimitCards.set(+code, 'turn');
    }
  }
  return _nameLimitCards;
}
const usedNamesDuel = new Set(); // codes the human has put on a chain this duel (fed by trackUsedFx)
function nameLimitReason(code) {
  const scope = nameLimitCards().get(code);
  if (!scope) return null;
  if (scope === 'duel') {
    return usedNamesDuel.has(code) ? 'このカード名のカードはデュエル中に１枚しか発動できません' : null;
  }
  const rec = usedFxByCode.get(code);
  return rec && rec.any ? 'このカード名のカードは１ターンに１枚しか発動できません' : null;
}
// BU-39: why a tapped hand card cannot be played right now —
// ONLY reasons the client can derive with certainty from the
// live state, in the order the older tap handler established
// (battle-phase lock, then a spent card-name limit), plus the
// two the old handler could not say: a full zone row (the core
// offers no summon/set/activation that needs a zone it cannot
// have) and the opponent's turn. Anything else returns null and
// the preview simply shows no reason — never a guessed one.
function handTapReason(code, key) {
  if (!duelState || code == null) return null;
  const d = cardData(code); if (!d) return null;
  const hasAct = key ? actionMap.has(key) : false;
  if (cmdPromptOpen && !hasAct) {
    if (currentPrompt && currentPrompt.prompt.name === 'SELECT_BATTLECMD' && isMonster(code)) return 'バトルフェイズ中は通常召喚できません';
    const nl = nameLimitReason(code); if (nl) return nl;
    // fix-handreason-1117: the preview states the same reasons
    // the sheet does (per-effect spend, targets / conditions /
    // costs) — the preview is the surface a tap reaches first.
    const hu = handUsedReason(code); if (hu) return hu;
    const ht = handTargetReason(code); if (ht) return ht;
    const me = duelState.players[HP];
    if (isMonster(code) && me.mzone.slice(0, 5).every(c => c)) return 'モンスターゾーンに空きがありません';
    if (d.type & 0x6) {
      if (d.type & 0x80000) { if (me.szone[5]) return 'フィールドゾーンに空きがありません'; }
      else if ([0, 1, 2, 3, 4].every(i => me.szone[i])) return '魔法・罠ゾーンに空きがありません';
    }
    // fix-handreason2-1117: the preview states the trap rule too
    // (after the more immediate zone reasons above) — a hand trap
    // with no offered action at all gets the same answer as its
    // sheet.
    const tr = trapHandReason(code); if (tr) return tr;
    return null;
  }
  if (!currentPrompt && duelState.winner == null && duelState.turnPlayer !== HP) return '相手のターンです';
  return null;
}
// fix-bu131-132-1127 (BU-132): why a hand MONSTER's action sheet
// offers NO action at all. The sheet exists to be READ (R-SEL-1):
// with zero buttons and no reason the player can only guess
// whether the card is broken, the summon was spent, or a tribute
// is missing (run 26: 冥帝王エイドス, level 6, empty field —
// the sheet showed art + text + 「選択に戻る」 and nothing else).
// Only mechanically certain reasons, in the order the sheet's own
// evidence supports:
//   (a) not the human's turn;
//   (b) a non-main phase (a normal summon/set is a Main Phase
//       action — the battle-phase wording matches handTapReason);
//   (c) a monster that cannot be normal summoned at all
//       (Ritual / Fusion / Synchro / Xyz / Link, or a text that
//       says so) — the tribute arithmetic below would lie for it;
//   (d) a level 5+ monster with fewer releasable monsters on the
//       field than the tribute count (level 5-6: 1, level 7+: 2).
//       Every own monster counts as releasable: restrictions can
//       only shrink the count, so a shortfall on the full count
//       is certain. A tribute frees its own zone, so a full zone
//       never blocks a tribute summon and is not checked here;
//   (e) a level 4-or-lower monster with a full monster zone;
//   (f) the turn's normal summon/set already spent — read off
//       summonMarks, the same arrival evidence
//       monsterRevivedReason trusts: a human mark from this turn
//       carrying a 'summon' or 'set' kind. The mark dies when
//       the monster leaves the field, so absence means "unknown",
//       never "not spent" — silence, not a guessed reason. The
//       kind attribution in trackFieldSummons covers the
//       split-batch order too (the arrival observed in one
//       update, its SUMMONING announcement in the next), so a
//       kind-less mark alone never arms this reason — an
//       arrival without its event could be a special summon.
// A spell/trap with zero actions is out of scope here: its
// activation-missing case already rides the 効果を発動 row above,
// and its set-missing reasons are stated by handTapReason's
// preview. Anything else returns null and the sheet stays as it
// was — never a guessed reason.
function handNoActionReason(code, state) {
  const st = state || duelState;
  if (!st || !st.players || !st.players[HP] || code == null) return null;
  const d = cardData(code); if (!d) return null;
  if (!(d.type & 0x1)) return null;
  // a state that does not say whose turn it is says nothing:
  // an absent turnPlayer is "unknown", never the opponent's
  // turn (a synthetic state must stay silent, not guess).
  if (st.turnPlayer != null && st.turnPlayer !== HP) return '相手のターンです';
  if (st.phaseName && NON_MAIN_PHASES.indexOf(st.phaseName) >= 0) {
    if (st.phaseName === 'BATTLE' || st.phaseName === 'BATTLE_START' || st.phaseName === 'BATTLE_STEP' || st.phaseName === 'DAMAGE' || st.phaseName === 'DAMAGE_CAL') return 'バトルフェイズ中は通常召喚できません';
    return 'このフェイズでは通常召喚できません';
  }
  // a monster that cannot be normal summoned at all
  if ((d.type & 0x80) || (d.type & 0x40) || (d.type & 0x2000) || (d.type & 0x800000) || (d.type & 0x4000000)) return 'このカードは通常召喚できません';
  const txt = cardText(code) || '';
  if (/通常召喚できない/.test(txt)) return 'このカードは通常召喚できません';
  const lv = d.level & 0xff;
  const me = st.players[HP];
  if (lv >= 5) {
    const need = lv <= 6 ? 1 : 2;
    const rel = (me.mzone || []).filter(c => c && c.code != null).length;
    if (rel < need) return 'リリースできるモンスターがいません（レベル' + lv + 'はリリース' + need + '体が必要です）';
  } else {
    if ((me.mzone || []).slice(0, 5).every(c => c)) return 'モンスターゾーンに空きがありません';
  }
  for (const [key, m] of summonMarks.entries()) {
    const [kcon] = key.split(':').map(Number);
    if (kcon === HP && m.turn === st.turnCount && (m.kinds.has('summon') || m.kinds.has('set'))) return 'このターン通常召喚済みです';
  }
  return null;
}
let _graveSentCards = null; // Map code -> printed number of the segment carrying the clause
function graveSentCards() {
  if (_graveSentCards) return _graveSentCards;
  _graveSentCards = new Map();
  for (const code of Object.keys(DATA && DATA.texts ? DATA.texts : {})) {
    const seg = effectSegments(+code).find(s => /このカードが墓地へ送られたターンには発動できない/.test(s.body));
    if (seg) _graveSentCards.set(+code, seg.n);
  }
  return _graveSentCards;
}
let gravePrev = null; // Map code -> count in the human's grave at the previous observation (null = none yet)
let gravePrevNulls = 0;
let graveStamps = []; // {code, turn} — arrivals of the human's own grave cards
function trackGraveArrivals(state) {
  if (!state || !state.players || !state.players[HP]) return;
  const cur = new Map();
  let nulls = 0;
  for (const c of state.players[HP].grave) {
    if (c == null) { nulls++; continue; }
    cur.set(c, (cur.get(c) || 0) + 1);
  }
  // stamp only across a clean pair of observations: if either side
  // held identity-less entries (post-swap resync window), the diff
  // proves nothing about how a card reached the grave — update the
  // baseline and stay silent.
  if (gravePrev && !gravePrevNulls && !nulls) {
    for (const [code, n] of cur) {
      const before = gravePrev.get(code) || 0;
      for (let i = before; i < n; i++) graveStamps.push({ code, turn: state.turnCount });
    }
  }
  // a departure makes the per-code record ambiguous: counts cannot
  // say WHICH copy left, so if any copy of a code left since the
  // previous observation, drop that code's stamps entirely
  // (silence) rather than risk attributing an arrival turn to a
  // copy that was already in the grave
  const prevCounts = gravePrev;
  gravePrev = cur; gravePrevNulls = nulls;
  if (prevCounts) {
    graveStamps = graveStamps.filter(s => (cur.get(s.code) || 0) >= (prevCounts.get(s.code) || 0));
  }
  // stamps die with the copy that carried them: cap each code's
  // stamps at the number of copies currently in the grave
  const kept = new Map();
  graveStamps = graveStamps.filter(s => {
    const used = kept.get(s.code) || 0;
    if (used >= (cur.get(s.code) || 0)) return false;
    kept.set(s.code, used + 1);
    return true;
  });
}
function graveSentReason(code, turnCount) {
  const n = graveSentCards().get(code);
  if (!n) return null;
  const tc = turnCount != null ? turnCount : (duelState ? duelState.turnCount : null);
  if (tc == null) return null;
  if (!graveStamps.some(s => s.code === code && s.turn === tc)) return null;
  return 'このターンに墓地へ送られたため、' + CIRCLED_NUM[n - 1] + 'の効果は発動できません';
}
const EX_TYPE_TOKENS = [['Sモンスター', 0x2000], ['シンクロモンスター', 0x2000], ['Xモンスター', 0x800000], ['エクシーズモンスター', 0x800000], ['融合モンスター', 0x40], ['リンクモンスター', 0x4000000]];
let _exLockCards = null; // Map code -> {n, typeBit, token} from the segment carrying the clause
function exLockCards() {
  if (_exLockCards) return _exLockCards;
  _exLockCards = new Map();
  for (const code of Object.keys(DATA && DATA.texts ? DATA.texts : {})) {
    for (const seg of effectSegments(+code)) {
      const m = seg.body.match(/このターン、自分は(.+?)しかEXデッキから特殊召喚できない/);
      if (!m) continue;
      const hit = EX_TYPE_TOKENS.find(([tok]) => m[1].indexOf(tok) >= 0);
      if (hit) _exLockCards.set(+code, { n: seg.n, typeBit: hit[1], token: hit[0] });
    }
  }
  return _exLockCards;
}
// The EX-summon type lock in force for the human right now, or
// null: the restricting effect's number sits in this turn's own
// chain-link record (the same evidence optUsedReason trusts).
function exSummonLock() {
  for (const [code, info] of exLockCards()) {
    const rec = usedFxByCode.get(code);
    if (rec && rec.n.has(info.n)) return { code, n: info.n, typeBit: info.typeBit, token: info.token };
  }
  return null;
}
function exLockReason(lock) {
  return '《' + cardName(lock.code) + '》' + CIRCLED_NUM[lock.n - 1] + 'の効果の制約で、このターンは' + lock.token + 'しかEXデッキから特殊召喚できません';
}
// Test surface for the pool-coverage checks (same spirit as __mlock).
window.__poolcov = {
  resolveYesNo, scopedEffect, optCovered, optCoverage, fieldCandidates, optUsedReason,
  handCandidates, handUsedReason, handTargetReason, handNoActionReason, handConditionReason, trapHandReason, trapConditionReason, fieldPhaseReason,
  spsummonBlockRows, dockDisFitPlan,
  trackUsedFx,
  usedFx() { return [...usedFxByCode.entries()].map(([code, r]) => ({ code, n: [...r.n], any: r.any })); },
  noteRevive(evs, state) { noteReviveFromEvents(evs, state); },
  revivedReason(code, loc, seq, tc) { return monsterRevivedReason(code, loc, seq, tc); },
  nameLimitCards() { return [...nameLimitCards().entries()].map(([code, scope]) => ({ code, scope })); },
  nameLimitReason,
  graveSentCards() { return [...graveSentCards().entries()].map(([code, n]) => ({ code, n })); },
  trackGraveArrivals, graveSentReason,
  graveStamps() { return graveStamps.map(s => ({ code: s.code, turn: s.turn })); },
  exLockCards() { return [...exLockCards().entries()].map(([code, v]) => ({ code, n: v.n, typeBit: v.typeBit, token: v.token })); },
  exSummonLock, exLockReason,
  reset() { usedFxTurn = -1; usedFxByCode.clear(); usedFxSeen = new Set(); monsterRevived = null; reviveArm = null; reviveBatch = 0; usedNamesDuel.clear(); gravePrev = null; gravePrevNulls = 0; graveStamps = []; },
};
// ---- cannot-attack reasons (attack-block round, 2026-11-04) ----
// The twin of the cannot-activate silence: a monster whose attack
// the core does not offer in SELECT_BATTLECMD got NO row at all,
// so a correct ruling read as a bug — the reported case: Baromett
// Xyz-summoned under the opponent's 《ラビリンス・ウォール・
// シャドウ》 could not attack and nothing anywhere said why.
// Same discipline as the trackers above: sets are DERIVED from
// the pool's own texts, the live evidence is the client's own
// records, and a reason is stated only when it fully explains
// the missing command. Derivations:
//   (1) FIELD summon-turn block — a face-up field spell whose
//       text bars monsters summoned this turn from attacking
//       (except original Level N+): the source sits in a field
//       zone (szone[5]) of either player, the monster arrived /
//       was flip-summoned this turn (summonMarks), and it is not
//       in the printed-Level exception (Xyz monsters have no
//       Level and are always barred — the Baromett case).
//   (2) SELF summon-turn block — the monster's OWN text carries
//       「このカードは召喚したターンには攻撃できない」 and it was
//       normal summoned / set this turn (kind-attributed mark).
//   (3) the revive rider's attack half — the monsterRevived
//       latch above already proves the summon and its source;
//       the rider bars attacks as well as effects.
// Enumerated NOT covered (pool audit in test-atkblock.js):
//   - 《メタファイズ・ホルス・ドラゴン》's Pendulum-material
//     rider (a monster whose control it stole cannot attack
//     this turn): unreachable — the pool holds ZERO Pendulum
//     monsters, so the branch can never arm.
//   - 《光の護封霊剣》② (this turn, the opponent's monsters
//     cannot DIRECT attack): the blocked side is always the
//     CPU — the card sits only in the human's deck, so the
//     human's own attack sheet can never be its surface.
// "Summoned this turn" evidence is a zone-diff tracker in the
// spirit of trackGraveArrivals: a zone newly holding a monster
// is an arrival (normal summon, set and special summon all
// arrive; a set flipped face-up by an effect keeps its arrival
// turn, exactly like STATUS_SUMMON_TURN). Flip summons of a
// monster set on an EARLIER turn arrive through the flipsummon
// presentation event instead: the zone whose previous face was
// down and is up now, when it is the only candidate — several
// candidates stay silent. Kind attribution (summon / set /
// spsummon) rides the same batch's presentation events; when
// the batch does not attribute a kind, derivation (1) still
// applies (it is kind-agnostic) and (2) stays silent. Control
// changes write no summon event, so a stolen monster keeps the
// marks of its own summon turn — no pool card changes control
// today (audit), and a future one would need the swap case
// revisited before its marks could be trusted across zones.
let _summonTurnBlockCards = null; // Map code -> exempt original level, derived from DATA.texts
function summonTurnBlockCards() {
  if (_summonTurnBlockCards) return _summonTurnBlockCards;
  _summonTurnBlockCards = new Map();
  for (const code of Object.keys(DATA && DATA.texts ? DATA.texts : {})) {
    const t = DATA.texts[code];
    if (!t || !t.text) continue;
    const norm = t.text.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    const m = norm.match(/元々のレベルが(\d+)以上のモンスターを除く、召喚・反転召喚・特殊召喚されたモンスターは、そのターンには攻撃できない/);
    if (m) _summonTurnBlockCards.set(+code, +m[1]);
  }
  return _summonTurnBlockCards;
}
let _selfSummonBlockCards = null; // Set of codes whose own text bars attacking on their summon turn
function selfSummonBlockCards() {
  if (_selfSummonBlockCards) return _selfSummonBlockCards;
  _selfSummonBlockCards = new Set();
  for (const code of Object.keys(DATA && DATA.texts ? DATA.texts : {})) {
    const t = DATA.texts[code];
    if (t && t.text && /このカードは召喚したターンには攻撃できない/.test(t.text)) _selfSummonBlockCards.add(+code);
  }
  return _selfSummonBlockCards;
}
let fieldPrev = null; // per player: [{code, pos}|null] per mzone seq at the previous observation
const summonMarks = new Map(); // 'con:seq' -> {code, turn, kinds:Set<string>}
function trackFieldSummons(evs, state) {
  if (!state || !state.players) return;
  const cur = state.players.map(P => {
    const row = [];
    for (let s = 0; s < P.mzone.length; s++) {
      const c = P.mzone[s];
      row.push(c ? { code: c.code != null ? c.code : null, pos: c.pos != null ? c.pos : null } : null);
    }
    return row;
  });
  const fresh = new Set(); // zone keys whose arrival this very observation proves
  for (let con = 0; con < 2; con++) {
    for (let s = 0; s < cur[con].length; s++) {
      const key = con + ':' + s;
      const c = cur[con][s], p = fieldPrev ? fieldPrev[con][s] : null;
      if (c && c.code != null && c.code !== 0 && (!p || (p.code != null && p.code !== 0 && p.code !== c.code))) {
        // the zone newly holds this monster: an arrival. A
        // previous IDENTITY-LESS occupant proves nothing (the
        // monster may have been there all along) — stay silent,
        // the grave tracker's discipline.
        summonMarks.set(key, { code: c.code, turn: state.turnCount, kinds: new Set() });
        fresh.add(key);
      } else if (!c || c.code !== (summonMarks.get(key) || {}).code) {
        summonMarks.delete(key); // zone emptied or the card is gone
      }
    }
  }
  // Kind attribution from THIS batch's presentation events
  // (the same evidence noteReviveFromEvents reads). Summon /
  // set / special summon events name con + code only, so they
  // attribute to the fresh arrivals they can only mean.
  // BU-132 follow-up: the arrival and its announcement can
  // land in DIFFERENT observations — the engine MOVEs the card
  // into the zone in one message and announces SUMMONING in
  // the next, and onUpdate fires between them. The mark is
  // then already there (kind-less) when the event arrives, so
  // attribute by (con, code, turn) as well: the event itself
  // proves a summon/set of that code happened this turn. The
  // reverse order (event before arrival) cannot happen: within
  // the SUMMONING message the placement precedes the event,
  // and the MOVE precedes the announcement — so no pending
  // queue is needed. Same-code over-attribution needs two
  // copies of one selfSummonBlock card out the same turn by
  // different kinds; the pool holds one such card (迷宮の重魔戦車),
  // so the risk is negligible against the spent-summon reason
  // this attribution carries.
  if (evs) {
    for (const ev of evs) {
      if (ev.kind !== 'summon' && ev.kind !== 'spsummon' && ev.kind !== 'set' && ev.kind !== 'flipsummon') continue;
      if (ev.kind === 'set' && ev.loc !== E.LOC.MZONE) continue;
      if (ev.kind === 'flipsummon') {
        // the monster was already on the field face-down: mark
        // the one zone that turned face-up with this observation
        const cands = [];
        for (let s = 0; s < cur[ev.con].length; s++) {
          const c = cur[ev.con][s], p = fieldPrev ? fieldPrev[ev.con][s] : null;
          if (!c || c.code !== ev.code || !p) continue;
          const wasDown = p.pos != null && (p.pos & E.POS_FACEUP) === 0;
          const isUp = c.pos != null && (c.pos & E.POS_FACEUP) !== 0;
          const marked = summonMarks.get(ev.con + ':' + s);
          if (wasDown && isUp && !(marked && marked.turn === state.turnCount)) cands.push(s);
        }
        if (cands.length === 1) {
          summonMarks.set(ev.con + ':' + cands[0], { code: ev.code, turn: state.turnCount, kinds: new Set(['flipsummon']) });
        }
        continue;
      }
      for (const key of fresh) {
        const [kcon] = key.split(':').map(Number);
        const mk = summonMarks.get(key);
        if (kcon === ev.con && mk && mk.code === ev.code) mk.kinds.add(ev.kind);
      }
      // BU-132: the arrival may already be marked (kind-less)
      // from an earlier observation — attribute the event to
      // that mark by (con, code, turn) as well.
      for (const [key, mk] of summonMarks.entries()) {
        const [kcon] = key.split(':').map(Number);
        if (kcon === ev.con && mk.code === ev.code && mk.turn === state.turnCount) mk.kinds.add(ev.kind);
      }
    }
  }
  fieldPrev = cur;
}
// The field-zone card imposing a summon-turn attack block right
// now: {code, exempt} or null. Field spells live at szone[5];
// the effect ranges over BOTH players' monster zones, so either
// player's field zone counts.
function liveSummonTurnBlock(state) {
  const set = summonTurnBlockCards();
  if (!set.size || !state || !state.players) return null;
  for (let con = 0; con < 2; con++) {
    const P = state.players[con];
    const fz = P && P.szone ? P.szone[5] : null;
    if (fz && fz.code != null && (fz.pos & E.POS_FACEUP) !== 0 && set.has(fz.code)) {
      return { code: fz.code, exempt: set.get(fz.code) };
    }
  }
  return null;
}
// The attack reason the sheet may state for the monster at
// (con, loc, seq), or null. Callers gate the context first
// (SELECT_BATTLECMD live, no 攻撃 action offered); this function
// gates the monster itself: it must still be the marked card,
// face-up in attack position — a face-down or defense monster
// has no attack command by the basic rules, and claiming an
// effect reason for it would be a false claim.
function attackBlockReason(code, con, loc, seq, state) {
  const st = state || duelState;
  if (!st || loc !== E.LOC.MZONE || !st.players || !st.players[con]) return null;
  const cell = st.players[con].mzone[seq];
  if (!cell || cell.code !== code) return null;
  if ((cell.pos & E.POS_FACEUP) === 0 || cell.pos !== E.POS.FU_ATK) return null;
  const mark = summonMarks.get(con + ':' + seq);
  const marked = mark && mark.code === code && mark.turn === st.turnCount ? mark : null;
  // (3) the revive rider's attack half (same latch as the
  // effect half in monsterRevivedReason; no pool card carries
  // the rider today, so this arms only for a future pool card).
  if (monsterRevived && monsterRevived.code === code && monsterRevived.seq === seq && monsterRevived.turnCount === st.turnCount) {
    return '《' + cardName(monsterRevived.rider) + '》の効果で特殊召喚されたため、このターンは攻撃できません';
  }
  if (!marked) return null;
  // (2) the monster's own printed clause — only a real normal
  // summon / set arms it (its script hooks SUMMON_SUCCESS), so
  // the mark must carry the kind.
  if (selfSummonBlockCards().has(code) && (marked.kinds.has('summon') || marked.kinds.has('set'))) {
    return 'このカードは召喚したターンには攻撃できません';
  }
  // (1) the field block: any summon kind counts (the core's
  // STATUS_*_SUMMON_TURN covers them all); the printed-Level
  // exception exempts — Xyz monsters have no Level at all.
  const fb = liveSummonTurnBlock(st);
  if (fb) {
    const d = cardData(code);
    const hasLevel = d && !(d.type & 0x800000);
    if (!(hasLevel && d.level >= fb.exempt)) {
      return '《' + cardName(fb.code) + '》の効果で、召喚したターンのモンスターは攻撃できません';
    }
  }
  return null;
}
// Test surface (same spirit as __poolcov).
window.__atkblock = {
  summonTurnBlockCards() { return [...summonTurnBlockCards().entries()].map(([code, exempt]) => ({ code, exempt })); },
  selfSummonBlockCards() { return [...selfSummonBlockCards()]; },
  track(evs, state) { trackFieldSummons(evs, state); },
  marks() { return [...summonMarks.entries()].map(([key, m]) => ({ key, code: m.code, turn: m.turn, kinds: [...m.kinds] })); },
  liveBlock(state) { return liveSummonTurnBlock(state || duelState); },
  reason(code, con, loc, seq, state) { return attackBlockReason(code, con, loc, seq, state); },
  reset() { fieldPrev = null; summonMarks.clear(); },
};
// Drain the engine's presentation event queue into SE cues.
const ATTR_SE = { 1: 'atk_earth', 2: 'atk_water', 4: 'atk_fire', 8: 'atk_wind', 16: 'atk_light', 32: 'atk_dark', 64: 'atk_light' };
function drainSeEvents(state) {
  if (!state.events || !state.events.length) return;
  const evs = state.events.splice(0, state.events.length);
  noteReviveFromEvents(evs, state); // 死者蘇生 rider latch (pool-coverage block above)
  // a pending battle SE whose attack scene never came (geometry
  // failure) fires now, one batch late — sound must mark the truth,
  // never be dropped and never leak into a later battle.
  if (fxPendingBattleSe) { const p = fxPendingBattleSe; fxPendingBattleSe = null; if (p.atk) playSe(p.atk); if (p.hit) playSe(p.hit, p.hitVol); }
  // V3 stage 2 SE sync: battle damage arriving in the SAME batch as
  // its attack is one beat — its hit SE is held for the attack
  // scene's impact cue (t=280 on the FX clock). Damage arriving in a
  // later batch (a chain window separated declaration from
  // resolution) fires immediately: that arrival IS the damage
  // moment, and sound must mark the truth, not a guessed time.
  const batchAtk = evs.find(e => e.kind === 'attack');
  for (const ev of evs) {
    noteBgmEvent(ev); // BGM key-card latch (see the BGM block above)
    noteMonsterLock(ev, state); // activation-lock latch (Minerva 3rd triage block above)
    switch (ev.kind) {
      case 'set': playSe('set_card'); break;
      case 'activate': playSe('activate_card'); break;
      case 'summon': playSe('summon_circle'); break;
      case 'spsummon': playSe('summon_big'); break;
      case 'flipsummon': playSe('summon_land'); break;
      case 'attack': { const d = ev.code != null ? cardData(ev.code) : null; if (!fxPendingBattleSe) fxPendingBattleSe = { atk: null, hit: null, hitVol: null, at: performance.now() }; fxPendingBattleSe.atk = d ? (ATTR_SE[d.attribute] || 'atk_sword_big') : 'atk_sword_big'; break; }
      case 'damage': {
        // BU-72: EVERY damage has a sound (the old sub-500 silence
        // is gone — the user's "with the damage SE" is the premise).
        // Tier by amount: T3 hit_critical, T2 hit_big, T1 hit_big
        // played small (0.35) — no dedicated small-hit file exists.
        const tier = ev.amount >= 1500 ? 3 : ev.amount >= 500 ? 2 : 1;
        const seName = tier === 3 ? 'hit_critical' : 'hit_big';
        const seVol = tier === 1 ? 0.35 : 0.6;
        if (batchAtk && ev.player === 1 - batchAtk.con) { if (!fxPendingBattleSe) fxPendingBattleSe = { atk: null, hit: null, hitVol: null, at: performance.now() }; fxPendingBattleSe.hit = seName; fxPendingBattleSe.hitVol = seVol; }
        else playSe(seName, seVol);
        break;
      }
      case 'destroy': playSe(ev.battle ? 'destroy_blast' : 'destroy_stone'); break;
      case 'banish': playSe('banish_warp'); break;
      case 'recover': playSe('recover'); break;
      case 'negate': playSe('negate_shield'); break;
    }
  }
}

// ---------------------------------------------------------------- card confirmation (MSG_CONFIRM_CARDS)
// The core's way of saying "this player may look at these cards" —
// e.g. Zolga the Prophet shows the activator the top 5 of BOTH decks.
// The engine forwards it as a 'confirm' event, but a look is not a
// board change: nothing on the field moves, so without a dedicated
// surface the effect resolved invisibly (only the single top card
// ever surfaced, buried in the deck pile sheet). Confirms addressed
// to the human seat are queued as they arrive and presented as ONE
// read-only sheet at the head of the next human prompt — before the
// prompt itself opens, because the information belongs to the
// decision the player is about to make. Rows open the usual card
// detail on top of the sheet; every exit settles the wait (below).
let pendingConfirms = [];
// The confirm sheet is a 'view' sheet, so it has THREE exits (its own
// close button, the x button, a backdrop tap) and C-20 makes them the
// same single exit. The presentation wait must settle on ANY of them:
// sheetClose() calls settleConfirmSheet(), so no exit can strand the
// awaited promise in humanAnswerer (which would freeze the duel).
let confirmSheetResolve = null;
function settleConfirmSheet() {
  const r = confirmSheetResolve; confirmSheetResolve = null;
  if (r) r();
}
// BU-58: the most recent batch of cards the game itself showed
// this player (MSG_CONFIRM_CARDS), kept after the confirm sheet
// drains the queue — a selection prompt that follows for exactly
// those cards may name them (see confirmRevealIdx). promptsAgo
// counts human prompts dispatched since the batch landed; the
// reveal is only offered to the first one.
let lastConfirm = null;
// fix-a07bu19-1117 (BU-19): the one-line reason for a card
// confirmation — WHY this card is being shown. The cause is the
// resolving chain link the engine stamped on the confirm event
// (or the trap ③ draw check, derived in queueConfirmEvents).
// The line names the effect and what it did with the card. A
// cause whose effect number cannot be pinned still names the
// card ("《X》の効果で確認") — the card IS the resolving link,
// a fact, not a guess — while a cause with no card at all stays
// silent: an unlabelled confirm is better than a wrong one.
function confirmCauseReason(code, desc, loc) {
  if (!code || !DATA || !DATA.names[code]) return '';
  const name = '《' + cardName(code) + '》';
  const de = descEffect(desc);
  let r = (de && de.code === code) ? resolveEffect(code, desc) : null;
  if (!r && !de) {
    // No usable description (テラ・フォーミング: desc 0 and no
    // fxmap entry): a card with exactly one numbered segment can
    // only be that effect. A desc that DOES decode to this card
    // but resolveEffect cannot pin stays silent about the number
    // — its numbering is unaudited, and a guessed number would be
    // worse than naming the card alone.
    const segs = effectSegments(code);
    if (segs.length === 1) r = { n: segs[0].n, body: segs[0].body };
  }
  if (!r && !de && code === 98715423) {
    // 墓守の罠 with no desc, stamped from a resolving link, can
    // only be ②: ① is continuous and never confirms, and ③'s
    // draw check confirms outside chain resolution (never
    // stamped) — measured: all 20 desc-less stamped trap confirms
    // in 60 duels were MAIN-phase hand searches. The derived draw
    // check always carries idx 1, so it never reaches here.
    const seg = effectSegments(code).find(s => s.n === 2);
    if (seg) r = { n: seg.n, body: seg.body };
  }
  if (!r || !r.n || !r.body) return name + 'の効果で確認';
  const n = name + CIRCLED_NUM[r.n - 1];
  const b = r.body;
  // the draw check: a name declared before the draw, the drawn
  // card confirmed against it.
  if (b.includes('宣言') && b.includes('確認')) return n + 'の宣言チェック：引いたカード';
  // an EX monster shown to the opponent (融合派兵 / 沼地の魔道王).
  if (loc === E.LOC.EXTRA && b.includes('見せ')) return n + 'で見せたカード';
  // a card searched into the hand.
  if (loc === E.LOC.HAND && b.includes('手札に加える')) return n + 'で加えたカード';
  // a card the effect confirms while it sits in the deck.
  if (loc === E.LOC.DECK && b.includes('確認')) return n + 'の効果で確認したカード';
  return n + 'の効果で確認';
}
// One reason line per group, only when every card in the group
// shares exactly one cause. Two causes in one group means the
// batch mixed two effects — the line would name one of them for
// the other's cards, so it stays off.
function confirmGroupReason(g) {
  if (!g.causes || g.causes.length !== 1) return '';
  return confirmCauseReason(g.causes[0].code, g.causes[0].desc, g.loc);
}
// fix-a07bu19-1117 (BU-19): the trap ③ draw check resolves no
// chain link, so the engine stamps nothing for it — but its
// activation IS an observed event in the same draw phase. The
// turn of the last 98715423 activation seen in DRAW phase is
// remembered here; a link-less confirm in that turn is the check
// that activation set up. (An activation of 98715423 in DRAW
// phase can only be ③: ② activates in main phase only.)
let trap3DrawCheckTurn = -1;
function queueConfirmEvents(evs, state) {
  const phase = state ? state.phaseName : (duelState ? duelState.phaseName : null);
  const turn = state && state.turnCount != null ? state.turnCount : (duelState ? duelState.turnCount : null);
  for (const ev of evs || []) {
    if (ev.kind === 'activate' && ev.code === 98715423 && phase === 'DRAW' && turn != null) trap3DrawCheckTurn = turn;
    if (ev.kind === 'confirm' && ev.shown === HP && ev.cards && ev.cards.some(c => c.code)) {
      // The cause rides on the event so the presentation (which
      // happens later, at the next human prompt, possibly in a
      // different phase) reads the context of the moment the
      // confirm arrived, not of the moment it is shown.
      if (ev.solCode != null) { ev.causeCode = ev.solCode; ev.causeDesc = ev.solDesc; }
      else if (turn != null && trap3DrawCheckTurn === turn) { ev.causeCode = 98715423; ev.causeDesc = 98715423 * 1048576 + 1; }
      pendingConfirms.push(ev);
      lastConfirm = { cards: ev.cards.filter(c => c.code), turn: duelState ? duelState.turnCount : null, promptsAgo: 0 };
    }
  }
}
// BU-58: candidate indices that may be shown face-up because the
// game just confirmed exactly this set to the player, as a Map of
// index -> the code to display. ALL of: same controller +
// location across the hidden candidates; every candidate carries
// a code; the confirmed set for that (con, loc) has the same
// size; and the two code MULTISETS are exactly equal. Each tile
// then displays its OWN code's name/art — the match only proves
// the identities are already public to this player, it never
// assigns one. seq is deliberately NOT used: measured in the
// Alphan scene (probe bfdbg, 2026-11-15), the candidates' deck
// seqs (23/9/0) had nothing in common with the confirmed set's
// (14/24/19) although the codes matched exactly — deck seqs are
// not stable across an excavation. A candidate without a code
// cannot be verified and stays hidden. Any doubt keeps the card
// hidden — the reveal is never guessed.
function confirmRevealIdx(o) {
  const out = new Map();
  if (!o || !o.cards || !lastConfirm || lastConfirm.promptsAgo > 1) return out;
  if (lastConfirm.turn != null && duelState && lastConfirm.turn !== duelState.turnCount) return out;
  const hidden = [];
  o.cards.forEach((c, i) => { const e = c.ref || c; if (selCardHidden(e, o.prompt)) hidden.push([e, i]); });
  if (!hidden.length) return out;
  const con = hidden[0][0].con, loc = hidden[0][0].loc;
  if (hidden.some(([e]) => e.con !== con || e.loc !== loc)) return out;
  if (hidden.some(([e]) => !e.code)) return out;
  const conf = lastConfirm.cards.filter(c => c.con === con && c.loc === loc && c.code);
  if (conf.length !== hidden.length) return out;
  const tally = (arr) => { const m = new Map(); for (const c of arr) m.set(c.code, (m.get(c.code) || 0) + 1); return m; };
  const a = tally(conf), b = tally(hidden.map(([e]) => e));
  if (a.size !== b.size) return out;
  for (const [code, n] of a) if (b.get(code) !== n) return out;
  for (const [e, i] of hidden) out.set(i, e.code);
  return out;
}
function confirmGroupLabel(con, loc) {
  const whose = con === HP ? '自分' : '相手';
  if (loc === E.LOC.DECK) return whose + 'のデッキ（上から）';
  if (loc === E.LOC.HAND) return whose + 'の手札';
  if (loc === E.LOC.EXTRA) return whose + 'のEXデッキ';
  return 'カード';
}
// lightconfirm-1116: 1-2 card confirms no longer take the blocking
// sheet. They are public information the player must READ (not a
// notice — fxSettings.notice does NOT gate them, exactly as the
// sheet was never gated), but at ~5 per duel, 57 of 61 of them
// directly before a chain prompt, the sheet's close tap was pure
// friction. The light form floats large art + name + group label
// in #fxlayer (absolute, board layout untouched), dwells long
// enough to read, then advances on its own. 3+ cards keep the
// sheet: Zolga's two deck tops, a full hand reveal and the like
// are read at the player's own pace.
const CONFIRM_LIGHT_MS = { 1: 2000, 2: 2600 };
const CONFIRM_LIGHT_AFTER_POP_MS = 800;
let confirmLightState = null; // { el, total, duration } while a light confirm is up (test surface)
function confirmLightDuration(total) { return CONFIRM_LIGHT_MS[total] || 2600; }
function isInfoPopOpen() {
  const p = $('infopop'); if (!p) return false;
  if (p.classList && typeof p.classList.contains === 'function') return p.classList.contains('on');
  return p.className === 'on';
}
function showLightConfirms(groups, total) {
  const duration = confirmLightDuration(total);
  return new Promise((resolve) => {
    const layer = (typeof fxLayerEl === 'function' ? fxLayerEl() : null) || $('app') || document.body;
    const el = document.createElement('div');
    el.className = 'fx-confirm-light';
    el.setAttribute('data-count', String(total));
    el.setAttribute('data-duration', String(duration));
    let html = '<div class="fcl-head">カードの確認</div>';
    for (const g of groups) {
      const sorted = g.cards.slice().sort((a, b) => g.loc === E.LOC.DECK ? b.seq - a.seq : a.seq - b.seq);
      const reason = confirmGroupReason(g);
      html += '<div class="fcl-group"><div class="fcl-label">' + confirmGroupLabel(g.con, g.loc) + '</div>' +
        (reason ? '<div class="fcl-reason">' + reason + '</div>' : '') + '<div class="fcl-cards">' +
        sorted.map((c, i) => '<div class="fcl-card" data-info="' + c.code + '">' +
          '<div class="fcl-art"' + artInline(c.code, true, deckKeyOfSeat(c.con)) + '>' + marksChipHTML(c.code) + '</div>' +
          '<div class="fcl-name">' + (g.loc === E.LOC.DECK ? (i + 1) + '枚目：' : '') + cardName(c.code) + '</div></div>').join('') +
        '</div></div>';
    }
    el.innerHTML = html;
    layer.appendChild(el);
    try { fxRecord('confirmlight', { count: total, duration }); } catch (e) {}
    el.querySelectorAll('[data-info]').forEach(cardEl => cardEl.addEventListener('click', () => {
      if (cardEl.dataset.info) { playClick(); openInfoPop(+cardEl.dataset.info); }
    }));
    confirmLightState = { el, total, duration };
    // Countdown that PAUSES while the detail pop is open: the
    // player reading a card must never be advanced past. Poll on
    // a short interval, decrement only while no pop is open, and
    // when a pop that was open closes, guarantee at least
    // CONFIRM_LIGHT_AFTER_POP_MS of dwell remains.
    let remaining = duration;
    let lastTick = Date.now();
    let popWasOpen = false;
    let finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      clearInterval(iv);
      try { el.remove(); } catch (e) {}
      if (confirmLightState && confirmLightState.el === el) confirmLightState = null;
      resolve();
    };
    const iv = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTick; lastTick = now;
      if (isInfoPopOpen()) { popWasOpen = true; return; }
      if (popWasOpen) { popWasOpen = false; remaining = Math.max(remaining, CONFIRM_LIGHT_AFTER_POP_MS); }
      remaining -= dt;
      if (remaining <= 0) finish();
    }, 50);
  });
}
function showPendingConfirms() {
  if (!pendingConfirms.length) return Promise.resolve();
  const evs = pendingConfirms; pendingConfirms = [];
  // group consecutive entries by (controller, location), arrival order
  const groups = [];
  for (const ev of evs) for (const c of ev.cards) {
    if (!c.code) continue;
    let g = groups[groups.length - 1];
    if (!g || g.con !== c.con || g.loc !== c.loc) { g = { con: c.con, loc: c.loc, cards: [], causes: [] }; groups.push(g); }
    g.cards.push(c);
    if (ev.causeCode != null && !g.causes.some(x => x.code === ev.causeCode && x.desc === ev.causeDesc)) g.causes.push({ code: ev.causeCode, desc: ev.causeDesc });
  }
  if (!groups.length) return Promise.resolve();
  const totalCards = groups.reduce((n, g) => n + g.cards.length, 0);
  if (totalCards <= 2) return showLightConfirms(groups, totalCards);
  return new Promise((resolve) => {
    confirmSheetResolve = resolve;
    let html = '<div class="ttl">カードの確認</div>';
    for (const g of groups) {
      // deck entries arrive in group order, not position order: the
      // top of the deck is the HIGHEST seq (the mirror's deckTop rule)
      const sorted = g.cards.slice().sort((a, b) => g.loc === E.LOC.DECK ? b.seq - a.seq : a.seq - b.seq);
      const reason = confirmGroupReason(g);
      html += '<div class="ttl" style="margin-top:8px">' + confirmGroupLabel(g.con, g.loc) + '</div>' +
        (reason ? '<div class="cf-reason">' + reason + '</div>' : '') +
        // BU-45: every row carries the card's face (the row tap
        // already opens the detail pop; the thumb is the same
        // small art the board tiles use, deck context included).
        sorted.map((c, i) => { const f = cardArtFile(c.code, false, deckKeyOfSeat(c.con)); return '<div class="sortrow" data-info="' + c.code + '">' +
          '<span class="cthumb"' + (f ? ' style="background-image:url(' + f + ')"' : '') + '></span>' +
          (g.loc === E.LOC.DECK ? (i + 1) + '枚目：' : '') + cardName(c.code) + '<span class="chev">›</span></div>'; }).join('');
    }
    html += '<div class="btnrow"><button class="bigbtn" id="sheet-cancel">閉じる</button></div>';
    sheetOpenView(html);
    // rows open the FLOATING detail (openInfoPop), never openCardInfo:
    // the latter replaces the sheet's content, which would destroy
    // this sheet's own close button and strand the presentation wait.
    $('sheet').querySelectorAll('[data-info]').forEach(el => el.addEventListener('click', () => {
      if (el.dataset.info) { playClick(); openInfoPop(+el.dataset.info); }
    }));
    $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); settleConfirmSheet(); });
  });
}
// Test surface (same spirit as window.__fx / window.__bgm).
window.__confirm = {
  queue: () => pendingConfirms.slice(),
  push: (ev) => { pendingConfirms.push(ev); },
  show: showPendingConfirms,
  queueEvents: (evs, state) => queueConfirmEvents(evs, state),
  reason: confirmCauseReason,
  last: () => lastConfirm,
  light: () => document.querySelector('.fx-confirm-light'),
  lightState: () => confirmLightState,
  lightDuration: (n) => confirmLightDuration(n),
};

// ---------------------------------------------------------------- presentation FX (rounds A/B)
// Read-only presentation: this layer consumes the engine's event queue
// (the same transient queue drainSeEvents reads) and state diffs
// between renders, and draws overlays in #fxlayer. It NEVER answers a
// prompt, mutates state, or touches layout: the layer is absolutely
// positioned, pointer-events:none, and not part of the in-flow stack,
// so the frozen board (applyLayout) cannot be affected, and a zone
// re-render cannot kill an in-flight overlay (zone DOM is rebuilt per
// batch; the layer is not). Geometry comes from painted rects of the
// standing board — the same rect discipline as the layout fit loop.
// Grammar follows the approved presentation (method = portal shape,
// destination = how a move reads; see NOTES "FX round A/B").
const fxLog = [];            // spawn record for tests: {kind, ...}
let fxError = null;          // last FX processor error (must stay null)
let fxPrev = null;           // previous render's snapshot (fxSnap)
let fxHandRects = [];        // own-hand card rects captured pre-render (FLIP reflow)
function fxRecord(kind, detail) { fxLog.push(Object.assign({ kind }, detail || {})); if (fxLog.length > 400) fxLog.splice(0, fxLog.length - 400); }
function fxLayerEl() { return $('fxlayer'); }
function fxRel(el) { // element rect in fx-layer coordinates + center
  const a = $('app').getBoundingClientRect(), r = el.getBoundingClientRect();
  return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height, cx: r.left - a.left + r.width / 2, cy: r.top - a.top + r.height / 2 };
}
function fxSlotEl(key) { return document.querySelector('.slot[data-zone="' + key + '"]'); }
function fxPileEl(con, kind) { return document.querySelector('[data-pile="' + kind + ':' + con + '"]'); }
function fxAnim(el, frames, opts) { if (el && el.animate) { try { el.animate(frames, opts); } catch (e) {} } }
function fxNode(cls, cx, cy, w, h) {
  const layer = fxLayerEl(); if (!layer) return null;
  const d = document.createElement('div');
  d.className = 'fx ' + cls;
  d.style.left = (cx - w / 2) + 'px'; d.style.top = (cy - h / 2) + 'px';
  d.style.width = w + 'px'; d.style.height = h + 'px';
  layer.appendChild(d);
  return d;
}
function fxKill(el, ms) { if (el) setTimeout(() => { try { el.remove(); } catch (e) {} }, ms); }
function fxGhostEl(code, faceDown, w, h, deckKey) {
  const d = document.createElement('div');
  d.className = 'fx fx-ghost' + (faceDown ? ' back' : '');
  d.style.width = w + 'px'; d.style.height = h + 'px';
  if (!faceDown && code != null) { artApply(d, code, false, deckKey); d.innerHTML = '<div class="nm' + kindCls(code) + '">' + cardName(code) + '</div>'; }
  return d;
}
function fxPlaceGhost(code, faceDown, pt, w, h, deckKey) {
  const layer = fxLayerEl(); if (!layer) return null;
  const d = fxGhostEl(code, faceDown, w, h, deckKey);
  d.style.left = (pt.cx - w / 2) + 'px'; d.style.top = (pt.cy - h / 2) + 'px';
  layer.appendChild(d);
  return d;
}
// A card ghost flies from one point to another (slight arc). Used for
// every "hand-ward / pile-ward" movement: the destination is what the
// player reads (presentation 3-5, supplement grammar asymmetry).
// `delay` (optional, redesign I(1)): stagger for multi-card flights —
// the ghost waits invisible at its origin until its turn, so cards
// leaving together still land one after another. The delay rides the
// WAAPI animation itself (no per-frame writes), like the sheet-row
// stagger elsewhere; the kill timer accounts for it.
// `deckKey` (optional): the owning seat's deck id, so the ghost wears
// that deck's per-deck art override (DECK_ART) like the tiles do.
// fx-ui round: hand-origin detection for field arrivals. Own hand:
// the card's identity left the hand bag this batch. Opponent: only
// the public signal — the hand count dropped (identities are hidden;
// a face-up arrival's code is public, a set flies face-down anyway).
// Grave / removed origins are excluded by the callers' own checks
// before this is consulted.
function fxHandOrigin(con, code, prev, cur) {
  if (con === HP) {
    if (code == null) return false;
    return fxBagDiff(prev.myHand, cur.myHand).removed.includes(code);
  }
  return cur.handLen[con] < prev.handLen[con];
}
// where a card leaves the hand: own seat uses the exact pre-render
// card rect when captured, both seats fall back to the hand anchor
// (the anchor helper itself is local to fxProcessInner, so callers
// pass it in).
function fxHandFromPt(con, code, anchorPt) {
  if (con === HP && code != null) {
    const r = fxHandRects.find(x => x.code === code);
    if (r) return r;
  }
  return anchorPt;
}
function fxFly(code, faceDown, fromPt, toPt, w, h, dur, delay, deckKey, via) {
  const d = fxPlaceGhost(code, faceDown, fromPt, w, h, deckKey); if (!d) return;
  const dl = delay || 0;
  if (dl > 0) d.style.opacity = '0'; // held until the delayed animation takes over (fill:backwards shows frame 0)
  const dx = toPt.cx - fromPt.cx, dy = toPt.cy - fromPt.cy;
  // fix9396d-1115 (BU-106): `via` bends the flight through an
  // absolute layer point — the opponent-draw flight used to cut
  // straight across the header (measured in the wild: the
  // card-back ghost covered the logline by up to 1,236 px2 on
  // every opponent draw). With a via the ghost drops below the
  // header first, slides across, then rises to the hand chip,
  // so the logline is never under it. Without a via the flight
  // is exactly as before (the -16px mid-flight lift).
  const frames = via
    ? [ { transform: 'translate(0px,0px)', opacity: 1 },
        { transform: 'translate(' + (via.cx - fromPt.cx) + 'px,' + (via.cy - fromPt.cy) + 'px)', opacity: 1, offset: 0.55 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.72)', opacity: 0.9 } ]
    : [ { transform: 'translate(0px,0px)', opacity: 1 },
        { transform: 'translate(' + (dx * 0.5) + 'px,' + (dy * 0.5 - 16) + 'px)', opacity: 1, offset: 0.55 },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.72)', opacity: 0.9 } ];
  fxAnim(d, frames, { duration: dur || 430, easing: 'ease-in-out', delay: dl, fill: dl > 0 ? 'backwards' : 'none' });
  fxKill(d, dl + (dur || 430) + 40);
}
// fix9396d-1115 (BU-106, second instance): a flight that leaves
// the opponent's hand chip starts inside the header band — the
// zone-sized ghost angles down-left while still high and covers
// the logline's tail (probe post: 161 px2 on opponent sets; the
// draw flight was the same defect at 1,236 px2). Bend it: drop
// vertically at the chip's x to below the header, then angle to
// the zone. Returns null when the flight starts below the header
// already (own-seat flights from the handbar), so those keep the
// straight flight. The draw flight does NOT use this — its start
// is the deck pile, which needs the start itself shifted down
// (see the draw call site), not just a bend.
function fxChipVia(fromPt, w, h) {
  const hb = document.getElementById('header');
  const hbR = hb ? fxRel(hb) : null;
  const hbBottom = hbR ? hbR.y + hbR.h : 0;
  if (fromPt.cy - h / 2 >= hbBottom) return null;
  return { cx: fromPt.cx, cy: hbBottom + h / 2 + 2 };
}
function fxZoneGlow(key, ms) {
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const d = fxNode('fx-zoneglows', r.cx, r.cy, r.w, r.h); if (!d) return;
  fxAnim(d, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: ms || 620, easing: 'ease-out' });
  fxKill(d, (ms || 620) + 40);
}
function fxPortal(key, method, glowMs, t0) {
  // V4-5: the portal is a scene on the shared clock (was WAAPI).
  // 60 ms staging: zone glow 0-, rings 60-, spiral 180, birth
  // flash 330, the summon lands 330-520. Two counter-rotating
  // layers spin up (quadratic), cruise, then brake into a scale
  // collapse (720-840). The paired zone glow is folded into the
  // scene (its third argument is the glow's duration).
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const size = Math.max(r.w, r.h) * 1.3;
  const col = method === 'fusion' ? '#b78bff' : method === 'synchro' ? '#cfe8d8' : '#ffd94d';
  const glow = fxNode('fx-zoneglows', r.cx, r.cy, r.w, r.h);
  if (glow) glow.style.opacity = '0';
  const d = fxNode('fx3-portal ' + method, r.cx, r.cy, size, size);
  if (!d) { if (glow) glow.remove(); return; }
  d.innerHTML = '<div class="r1"></div><div class="r2"></div>';
  d.style.opacity = '0';
  const gMs = glowMs || 620;
  // fx-ui round: an explicit t0 means the caller already booked the
  // beat (a flight + portal + callout share one slot); otherwise the
  // portal books its own.
  const portalDef = { kind: 'portal', dur: 840, winLow: [[320, 540]] };
  if (t0 != null) portalDef.t0 = t0; else portalDef.beat = 700;
  fxAddScene(Object.assign(portalDef, {
    cues: [
      { at: 180, fn: () => fxSpawnBurst('low', { seed: (Math.random() * 1e9) | 0, o: [r.cx, r.cy], n: 10, t0: fxTimeMs + 180, life: [380, 620], mode: 'spiral', r: [6, size * 0.52], turns: 1.5, size: [2.5, 4.5], cols: [col, '#ffffff'] }) },
      { at: 330, fn: () => { const t2 = fxSlotEl(key); if (t2) fxAnim(t2, [{ filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], { duration: 190, easing: 'ease-out' }); } },
    ],
    drawLow(ctx, t) { // the birth flash: a bloom as the summon lands
      const bt = fxSeg(t, 330, 470);
      if (bt > 0) fxDrawGlow(ctx, r.cx, r.cy, fxLerp(40, 90, bt), col, .8 * (1 - bt));
    },
    render(t) {
      if (glow) { // the folded zone glow: in by 25%, out by gMs
        glow.style.opacity = String(t >= gMs ? 0 : (t < gMs * 0.25 ? t / (gMs * 0.25) : 1 - (t - gMs * 0.25) / (gMs * 0.75)));
      }
      const sp = fxSeg(t, 60, 400), su = sp * sp;
      const brk = fxSeg(t, 600, 840);
      const rot = 360 * su + Math.max(0, t - 400) * 0.36 * (1 - brk * 0.8);
      let s;
      if (t < 240) s = fxLerp(.55, 1.04, FXE.outCubic(fxSeg(t, 60, 240)));
      else if (t < 400) s = fxLerp(1.04, 1, fxSeg(t, 240, 400));
      else if (t < 720) s = 1;
      else s = fxLerp(1, .8, fxSeg(t, 720, 840));
      d.style.opacity = String(fxSeg(t, 60, 240) * (1 - fxSeg(t, 720, 840)));
      d.style.transform = 'scale(' + s.toFixed(3) + ')';
      d.children[0].style.transform = 'rotate(' + rot.toFixed(1) + 'deg)';
      d.children[1].style.transform = 'rotate(' + (-rot * 0.7).toFixed(1) + 'deg)';
    },
    onDone() { try { d.remove(); } catch (e) {} if (glow) { try { glow.remove(); } catch (e) {} } },
  }));
}
function fxPuff(key) { // normal summons & sets: a small placement beat only
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const d = fxNode('fx-portal generic', r.cx, r.cy, Math.max(r.w, r.h) * 0.95, Math.max(r.w, r.h) * 0.95);
  if (!d) return;
  d.innerHTML = '<div class="ring"></div>';
  fxAnim(d, [{ opacity: 0 }, { opacity: 0.9, offset: 0.3 }, { opacity: 0 }], { duration: 430, easing: 'ease-out' });
  fxKill(d, 470);
}
// ---- summon callout (FX coverage round): every summon that no
// bigger scene owns still NAMES its card. The summoned card's image
// stamps in over its own zone — settle-in, a seat rim (gold = the
// human seat, lapis = the opponent, the redesign colour grammar),
// a readable hold (longer for the opponent, whose actions run on
// the CPU's pace), then an ease-out. It claims no input window and
// sits in the FX layer, so it can never cover a prompt or the
// result; a face-down arrival never calls out (its identity is not
// public yet), and the ace scene's summons stand down via the
// arrival branch order (they are consumed before reaching here).
function fxSummonCallout(key, code, con, pos, t0) {
  if (code == null || (pos != null && (pos & E.POS_FACEUP) === 0)) return;
  const el = fxSlotEl(key); if (!el) return;
  const app = $('app'); if (!app) return;
  const ar = fxRel(app);
  const r = fxRel(el);
  const W = Math.round(r.w * 1.5), H = Math.round(W * 1.36);
  let cx = r.cx, cy = r.y + (r.h - 24) / 2;
  cx = Math.max(W / 2 + 2, Math.min(ar.w - W / 2 - 2, cx));
  cy = Math.max(H / 2 + 2, Math.min(ar.h - H / 2 - 2, cy));
  const card = fxPlaceGhost(code, false, { cx, cy }, W, H, deckKeyOfSeat(con));
  if (!card) return;
  card.style.zIndex = 6; card.style.opacity = '0';
  const rim = fxNode(con === HP ? 'fx3-goldframe' : 'fx3-lapisframe', cx, cy, W, H);
  if (rim) { rim.style.opacity = '0'; rim.style.zIndex = 7; }
  const hold = con === HP ? 640 : 800, dur = hold + 260;
  // fx-ui round: the callout is a major beat. Callers staging a
  // hand->field flight pass the booked t0 so the card leaves the
  // hand exactly as the callout opens; otherwise the beat is booked
  // here (span = the hold plus a breath of air before the next act).
  const callDef = { kind: 'summoncall', dur };
  if (t0 != null) callDef.t0 = t0; else callDef.beat = dur - 80;
  fxAddScene(Object.assign(callDef, {
    render(t) {
      const s = 0.7 + 0.3 * FXE.settle(fxSeg(t, 0, 200));
      card.style.transform = 'scale(' + s.toFixed(3) + ')';
      card.style.opacity = String(Math.min(fxSeg(t, 0, 90), 1 - fxSeg(t, hold, dur)));
      if (rim) {
        // ignition flash (0-460), then a low seat-coloured floor for
        // the rest of the hold — the frame is what makes the stamp
        // read as a presentation rather than a merely bigger tile
        const ri = t < 80 ? t / 80 : Math.max(0.38, 1 - fxSeg(t, 240, 460));
        rim.style.transform = card.style.transform;
        rim.style.opacity = String(0.95 * ri * (1 - fxSeg(t, hold, dur)));
      }
    },
    onDone() { try { card.remove(); } catch (e) {} if (rim) { try { rim.remove(); } catch (e) {} } },
  }));
}
function fxWhiteFlash(key) { // destruction: flash white, gone (restrained)
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const d = fxNode('fx-flash', r.cx, r.cy, r.w * 1.25, r.h * 1.25); if (!d) return;
  fxAnim(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  fxKill(d, 360);
}
// ---- Redesign C (proto 案3): the battle-destruction result chip
// (residual light). An engraved stone tablet reading 「破壊」
// (~44x18px, CSS .fx3-resultchip) stands beside the destroyed
// zone's lower-right corner — its left edge 8px inside the zone's
// right edge, its top 12px above the zone's bottom edge, exactly
// the prototype's placement (cap-proto p3fresh) — and lingers
// ~2.6 s, dissolving by opacity + a 3px rise ONLY (p3fade: opacity
// .30 at the risen position). WAAPI transform/opacity, like the
// other residual chips; all paint is static CSS. Called ONLY for
// battle destruction from the fxProcessInner destroy pass (the
// destroy event's battle flag, or a destruction the batch's
// attack scene owns) — effect destruction never reaches here.
function fxResultChip(key, code) {
  const el = fxSlotEl(key); if (!el) return null;
  const r = fxRel(el);
  // fxNode centres the box on (cx, cy): left = r.x + r.w - 8 and
  // top = r.y + r.h - 12 for a 44x18 chip give the centres below
  const d = fxNode('fx3-resultchip', r.x + r.w + 14, r.y + r.h - 3, 44, 18);
  if (!d) return null;
  d.textContent = '破壊';
  d.dataset.resultKind = 'destroy';
  if (code != null) d.dataset.code = String(code);
  fxAnim(d, [
    { transform: 'translateY(0px)', opacity: 0 },
    { transform: 'translateY(0px)', opacity: 1, offset: 0.06 },
    { transform: 'translateY(-2px)', opacity: 1, offset: 0.75 },
    { transform: 'translateY(-3px)', opacity: 0 },
  ], { duration: 2600, easing: 'ease-out' });
  fxKill(d, 2640);
  return d;
}
function fxVanish(key, code, faceDown) { // deck returns: gone in place, no flight (supplement)
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const d = fxPlaceGhost(code, faceDown, r, r.w - 2, r.h - 24, deckKeyOfSeat(+key.split(':')[0])); if (!d) return;
  fxAnim(d, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.55)', opacity: 0 }], { duration: 340, easing: 'ease-in' });
  fxKill(d, 380);
}
function fxSlide(fromKey, toKey, code, faceDown) { // control change: the card slides (supplement)
  const a = fxSlotEl(fromKey), b = fxSlotEl(toKey); if (!a || !b) return;
  const ra = fxRel(a), rb = fxRel(b);
  const d = fxPlaceGhost(code, faceDown, ra, ra.w - 2, ra.h - 24, deckKeyOfSeat(+fromKey.split(':')[0])); if (!d) return;
  const dx = rb.cx - ra.cx, dy = rb.cy - ra.cy;
  fxAnim(d, [
    { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
    { transform: 'translate(' + (dx * 0.5) + 'px,' + (dy * 0.5) + 'px) scale(1.18)', opacity: 1, offset: 0.5 },
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1)', opacity: 0.95 },
  ], { duration: 480, easing: 'ease-in-out' });
  fxKill(d, 520);
}
function fxConverge(fromKey, toKey) { // materials: glow (red when chosen) -> vanish -> one point
  const a = fxSlotEl(fromKey), b = fxSlotEl(toKey); if (!a || !b) return;
  const ra = fxRel(a), rb = fxRel(b);
  const d = fxPlaceGhost(null, true, ra, ra.w - 2, ra.h - 24); if (!d) return;
  d.classList.add('srcglow');
  const dx = rb.cx - ra.cx, dy = rb.cy - ra.cy;
  fxAnim(d, [
    { transform: 'translate(0px,0px) scale(1)', opacity: 1 },
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.25)', opacity: 0.4 },
  ], { duration: 400, easing: 'ease-in' });
  fxKill(d, 440);
}
// ------------------------------------------------------------ synchro grammar
// Proposal S / proto 案6: a synchro summon must READ as one — the
// materials light (tuner = a lapis ring + tag, the rest = gold light,
// principle 4), their levels stand as pips, the pips flow into the
// summon zone and accumulate (the count only ever rises as pips land,
// principle 2), a stone ring closes on the total, and the summoned
// card settles onto its real tile. The decor builder below is shared
// by the standalone scene (non-cutin synchros) and the ace scene
// (cut-in synchros) so both paths speak the same grammar
// (principle 7); only the timing windows differ.
// Returns null when the materials cannot be read honestly (no
// materials, an unknown code, or a level that is not a number >= 1 —
// e.g. a token): the caller then falls back to the generic portal
// and the materials fly individually, exactly as before. The FX
// layer never invents a level it could not read.
function fxSynchroInfo(mats) {
  if (!mats || !mats.length) return null;
  const list = [], tunerCodes = [];
  let total = 0;
  for (const m of mats) {
    if (!m || m.code == null) return null;
    const d = cardData(m.code);
    if (!d) return null;
    const lv = d.level;
    if (typeof lv !== 'number' || !isFinite(lv) || lv < 1) return null;
    const tuner = (d.type & 0x1000) !== 0;
    list.push({ key: m.key, code: m.code, level: lv, tuner });
    total += lv;
    if (tuner) tunerCodes.push(m.code);
  }
  if (total < 1) return null;
  return { list, total, tunerCodes };
}
// Builds the shared decor DOM for one synchro presentation: per
// material a light layer (+ tuner tag), per level a pip that starts
// over its material and lands on the accumulation row over the
// summon zone (stone outlines mark the not-yet-landed slots), and
// the engraved count at the zone. All glow is preset in CSS; the
// render only ever writes transform / opacity (textContent changes
// only when the landed count itself changes).
// destCx/rowY: the accumulation row; numPt: the count's centre.
function fxSynchroDecor(info, destCx, rowY, numPt) {
  const pts = [];
  for (const e of info.list) {
    // geometry fallback, same contract as the ace scene's nominal
    // zone rect: with no painted slot (synthetic drives) a nominal
    // rect under the accumulation row stands in — the LEVELS are
    // always the real read values; only the geometry degrades.
    pts.push(fxPtOfKey(e.key) || { cx: destCx, cy: rowY + 60, x: destCx - 28, y: rowY + 22, w: 56, h: 76 });
  }
  const nodes = [], matsDecor = [], pips = [];
  info.list.forEach((e, i) => {
    const pt = pts[i];
    const glow = fxNode(e.tuner ? 'fx3-syntuner' : 'fx3-syngold', pt.cx, pt.cy, pt.w + 4, pt.h + 4);
    if (glow) { glow.style.opacity = '0'; nodes.push(glow); }
    let tag = null;
    if (e.tuner) {
      tag = fxNode('fx3-syntag', pt.cx, pt.y - 26, 58, 15);
      if (tag) { tag.textContent = 'チューナー'; tag.style.opacity = '0'; nodes.push(tag); }
    }
    matsDecor.push({ glow, tag });
  });
  const outlines = [];
  for (let k = 0; k < info.total; k++) {
    const dx = destCx + (k - (info.total - 1) / 2) * 12;
    const ol = fxNode('fx3-synpip outline', dx, rowY, 10, 10);
    if (ol) { ol.style.opacity = '0'; nodes.push(ol); outlines.push(ol); }
  }
  let k = 0;
  info.list.forEach((e, i) => {
    const pt = pts[i];
    for (let j = 0; j < e.level; j++, k++) {
      const home = { x: pt.cx + (j - (e.level - 1) / 2) * 12, y: pt.y - 10 };
      const dest = { x: destCx + (k - (info.total - 1) / 2) * 12, y: rowY };
      const el = fxNode('fx3-synpip ' + (e.tuner ? 'lapis' : 'gold'), home.x, home.y, 10, 10);
      if (el) { el.style.opacity = '0'; nodes.push(el); }
      pips.push({ el, home, dest, k });
    }
  });
  const numEl = fxNode('fx3-synnum', numPt.cx, numPt.cy, 76, 40);
  let numSpan = null;
  if (numEl) {
    numEl.innerHTML = '<span class="n">0</span><span class="tot">/ ' + info.total + '</span>';
    numEl.style.opacity = '0';
    nodes.push(numEl);
    numSpan = numEl.querySelector('.n');
  }
  let shown = -1;
  // T: {appearBase, appearStep, flyBase, flyStep, flyDur, glowIn,
  // glowOut, tagOut, outlineIn, outlineOut, pipFade, numOut} — the
  // two call sites pass their own windows on the same grammar.
  function render(t, T) {
    const glowOp = fxSeg(t, T.glowIn[0], T.glowIn[1]) * (1 - fxSeg(t, T.glowOut[0], T.glowOut[1]));
    const tagOp = fxSeg(t, T.glowIn[0], T.glowIn[1]) * (1 - fxSeg(t, T.tagOut[0], T.tagOut[1]));
    for (const md of matsDecor) {
      if (md.glow) md.glow.style.opacity = String(glowOp);
      if (md.tag) md.tag.style.opacity = String(tagOp);
    }
    const olOp = 0.9 * fxSeg(t, T.outlineIn[0], T.outlineIn[1]) * (1 - fxSeg(t, T.outlineOut[0], T.outlineOut[1]));
    for (const ol of outlines) ol.style.opacity = String(olOp);
    const pipFade = 1 - fxSeg(t, T.pipFade[0], T.pipFade[1]);
    let arrived = 0;
    for (const p of pips) {
      const flyStart = T.flyBase + p.k * T.flyStep, flyEnd = flyStart + T.flyDur;
      if (t >= flyEnd) arrived++;
      if (!p.el) continue;
      const appearAt = T.appearBase + p.k * T.appearStep;
      const op = fxSeg(t, appearAt, appearAt + 80) * pipFade;
      let tr;
      if (t < flyStart) {
        const s = FXE.settle(fxSeg(t, appearAt, appearAt + 110));
        tr = 'scale(' + Math.max(0.01, s).toFixed(3) + ')';
      } else {
        const u = FXE.inOut(fxSeg(t, flyStart, flyEnd));
        tr = 'translate(' + ((p.dest.x - p.home.x) * u).toFixed(1) + 'px,' +
          ((p.dest.y - p.home.y) * u - Math.sin(Math.PI * u) * 10).toFixed(1) + 'px)';
      }
      p.el.style.transform = tr;
      p.el.style.opacity = String(op);
    }
    if (numEl) {
      if (arrived !== shown) { shown = arrived; if (numSpan) numSpan.textContent = String(arrived); }
      numEl.style.opacity = String((arrived > 0 ? 1 : 0) * (1 - fxSeg(t, T.numOut[0], T.numOut[1])));
    }
  }
  return { nodes, render, numEl };
}
// Standalone synchro scene (~1900 ms, the proto strip's six beats)
// for synchros the ace cut-in does not own. Returns the scene, or
// null when the presentation cannot be built (no layer / no zone
// geometry / unreadable materials) — the caller falls back.
function fxSynchroSceneV3(o) {
  const layer = fxLayerEl(); if (!layer) return null;
  const info = o.info || fxSynchroInfo(o.mats);
  if (!info) return null;
  const app = $('app'); if (!app) return null;
  const ar = fxRel(app);
  const slotEl = fxSlotEl(o.key);
  const zr = slotEl ? fxRel(slotEl) : { cx: ar.cx, cy: ar.y + ar.h * (o.con === HP ? 0.60 : 0.28), w: 56, h: 76, x: ar.cx - 28, y: ar.y + ar.h * (o.con === HP ? 0.60 : 0.28) - 38 };
  const ringD = Math.max(zr.w, zr.h) * 1.12;
  const nodes = [];
  // the materials are already gone from the board at diff time, so
  // — exactly as the ace scene does — ghosts stand in for them
  // while they light; they are consumed quietly as the pips leave.
  // DOM order is paint order: ghosts, then the decor (lights/pips),
  // then the ring, the count re-stacked over the ring's core, and
  // the summoned ghost last so nothing ever covers the card.
  const matGhosts = [];
  for (const e of info.list) {
    const pt = fxPtOfKey(e.key); if (!pt) continue;
    const g = fxPlaceGhost(e.code, false, pt, Math.max(10, pt.w - 2), Math.max(10, pt.h - 24));
    if (g) { matGhosts.push(g); nodes.push(g); }
  }
  // the accumulation row rides just INSIDE the ring's top edge
  // (proto p6d): anchored above the zone it lands in the chrome —
  // only ~3px separate the band's bottom (BU-73: the LP band over
  // my zones, the header over the opponent's) from the mzone's
  // top at both app heights, so an above-zone row strikes the
  // phase buttons.
  const decor = fxSynchroDecor(info, zr.cx, zr.cy - ringD / 2 + 14, { cx: zr.cx, cy: zr.cy });
  if (!decor) { for (const n of nodes) { try { n.remove(); } catch (e) {} } return null; }
  for (const n of decor.nodes) nodes.push(n);
  const ring = fxNode('fx3-synring', zr.cx, zr.cy, ringD, ringD);
  if (ring) { ring.innerHTML = '<div class="core"></div><div class="seam"></div>'; ring.style.opacity = '0'; nodes.push(ring); }
  if (decor.numEl) layer.appendChild(decor.numEl); // the count stands ON the ring's dark core (proto p6d)
  const gw = Math.max(10, zr.w - 2), gh = Math.max(10, zr.h - 24);
  const rim = fxNode('fx3-synrim', zr.cx, zr.cy, gw + 4, gh + 4);
  if (rim) { rim.style.opacity = '0'; nodes.push(rim); }
  const ghost = fxPlaceGhost(o.code, false, zr, gw, gh);
  if (ghost) { ghost.style.opacity = '0'; nodes.push(ghost); }
  const flyStep = info.total > 1 ? Math.min(65, 500 / (info.total - 1)) : 0;
  const T = {
    appearBase: 200, appearStep: 25, flyBase: 450, flyStep, flyDur: 380,
    glowIn: [0, 140], glowOut: [430, 620], tagOut: [430, 600],
    outlineIn: [450, 550], outlineOut: [1000, 1200], pipFade: [1400, 1600], numOut: [1380, 1560],
  };
  const sc = fxAddScene({
    kind: 'synchro', dur: 1900, beat: 1200,
    render(t) {
      for (const g of matGhosts) {
        const u = fxSeg(t, 480, 720);
        g.style.opacity = String(1 - u);
        g.style.transform = 'scale(' + (1 - 0.18 * u).toFixed(3) + ')';
      }
      decor.render(t, T);
      if (ring) {
        const base = fxSeg(t, 1000, 1150);
        const remnant = (1 - 0.6 * fxSeg(t, 1450, 1650)) * (1 - fxSeg(t, 1720, 1900));
        ring.style.opacity = String(base * remnant);
        ring.style.transform = 'scale(' + (0.72 + 0.28 * FXE.outCubic(fxSeg(t, 1000, 1350))).toFixed(3) + ')';
      }
      const gOp = fxSeg(t, 1350, 1470) * (1 - fxSeg(t, 1700, 1850));
      const gScale = 1.18 - 0.18 * FXE.settle(fxSeg(t, 1350, 1780));
      if (ghost) { ghost.style.opacity = String(gOp); ghost.style.transform = 'scale(' + gScale.toFixed(3) + ')'; }
      if (rim) {
        rim.style.opacity = String(fxSeg(t, 1350, 1470) * (1 - fxSeg(t, 1580, 1780)));
        rim.style.transform = 'scale(' + gScale.toFixed(3) + ')';
      }
    },
    onDone() { for (const n of nodes) { try { n.remove(); } catch (e) {} } },
  });
  return sc;
}
function fxPeel(key) { // an Xyz material leaves: the stack visibly thins first
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const layer = fxLayerEl(); if (!layer) return;
  const d = document.createElement('div');
  d.className = 'fx fx-peel';
  d.style.left = (r.x + 4) + 'px'; d.style.top = (r.y + 4) + 'px';
  d.style.width = (r.w - 4) + 'px'; d.style.height = (r.h - 26) + 'px';
  layer.appendChild(d);
  fxAnim(d, [{ transform: 'translate(0px,0px)', opacity: 1 }, { transform: 'translate(3px,14px)', opacity: 0 }], { duration: 460, easing: 'ease-in' });
  fxKill(d, 500);
}
function fxStripFlash(key) { // ATK/DEF changed: the value flashes, once (3-7)
  const el = fxSlotEl(key); if (!el) return;
  const r = fxRel(el);
  const layer = fxLayerEl(); if (!layer) return;
  const d = document.createElement('div');
  d.className = 'fx fx-stripflash';
  d.style.left = r.x + 'px'; d.style.top = (r.y + r.h - 22) + 'px';
  d.style.width = r.w + 'px'; d.style.height = '22px';
  layer.appendChild(d);
  fxAnim(d, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
  fxKill(d, 690);
}
function fxPileFlash(con, kind) { // landing reaction: the pile lights up (3-5)
  const el = fxPileEl(con, kind); if (!el) return;
  const r = fxRel(el);
  const d = fxNode('fx-pilebox', r.cx, r.cy, r.w, r.h); if (!d) return;
  fxAnim(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
  fxKill(d, 460);
}
const FX_PHASES = {
  draw: { label: 'ドローフェイズ', battle: false }, standby: { label: 'スタンバイフェイズ', battle: false },
  main1: { label: 'メインフェイズ 1', battle: false }, battle: { label: 'バトルフェイズ', battle: true },
  main2: { label: 'メインフェイズ 2', battle: false }, end: { label: 'エンドフェイズ', battle: false },
};
function fxPhaseFamily(ph) {
  if (!ph) return null;
  if (ph === 'DRAW') return 'draw';
  if (ph === 'STANDBY') return 'standby';
  if (ph === 'MAIN1') return 'main1';
  if (ph === 'MAIN2') return 'main2';
  if (ph === 'END') return 'end';
  if (/BATTLE|DAMAGE/.test(ph)) return 'battle';
  return null;
}
let fxBannerEl = null, fxBannerScene = null, fxPhaseSweepEl = null, fxPhaseHairlineEl = null;
// Redesign E (proto 案5): the settled remnant of a phase sweep —
// a 1px gold hairline (opacity 0.30) that stays ON the header as
// pure decoration (the header's layout never changes). It lives
// as a child of #header (BU-73: the phase readout's home — it was
// a child of the mid bar before), so it is NOT wiped with
// #fxlayer; it is created lazily by the banner, re-shown at each
// settle, and removed only by a duel reset (fxPhaseClearSeated).
function fxPhaseHairline() {
  const mb = $('header'); if (!mb) return null;
  if (fxPhaseHairlineEl && fxPhaseHairlineEl.parentElement === mb) return fxPhaseHairlineEl;
  const h = document.createElement('div');
  h.className = 'fx-phase-hairline';
  h.style.opacity = '0';
  mb.appendChild(h);
  fxPhaseHairlineEl = h;
  return h;
}
function fxPhaseClearSeated() { // duel reset: no seated phase, no hairline
  const pi = $('phaseinfo'); if (pi) pi.classList.remove('fx-seated');
  if (fxPhaseHairlineEl) { try { fxPhaseHairlineEl.remove(); } catch (e) {} fxPhaseHairlineEl = null; }
}
// BU-44: a phase banner must never paint over a decision UI or
// the board's stat plates. Three guards, one seat:
//  - seat: the label rides JUST BELOW the LP band (BU-146) — its
//    top edge sits flush on the band's bottom edge, so the band
//    (both deck names, the LP labels, both numerals) is never
//    covered. The plaque covers only the top of the player's own
//    monster row (art + slot numbers); the ATK/DEF plates sit at
//    the tiles' bottom edge, below the plaque, and stay readable.
//    (Before: the BU-44 seat centred the plaque on the band and
//    covered both deck names for the banner's 820 ms — BU-146.)
//  - defer: if a decision UI is already open when the transition
//    lands, the banner waits for it to close (cap ~2.6s, then it
//    settles silently into the header readout, no banner).
//  - cut: if a decision UI opens mid-banner, the banner settles
//    instantly (fxPhaseBannerCut, called from the UI openers).
let fxPhasePending = null;
function fxDecisionUiOpen() {
  const sw = $('sheetwrap'), dk = $('dock'), cu = $('chainui');
  return !!((sw && sw.classList.contains('on')) || (dk && dk.className === 'on') || (cu && cu.classList.contains('on')) || placeCtx);
}
function fxPhaseSettleSilent() {
  const hair = fxPhaseHairline(); if (hair) hair.style.opacity = '0.30';
  const pi = $('phaseinfo'); if (pi) pi.classList.add('fx-seated');
}
function fxPhaseBannerCut() {
  if (fxPhasePending) { try { clearInterval(fxPhasePending.timer); } catch (e) {} fxPhasePending = null; fxPhaseSettleSilent(); }
  if (fxBannerScene && !fxBannerScene.dead) {
    fxBannerScene.dead = true; fxBannerScene = null;
    if (fxBannerEl) { try { fxBannerEl.remove(); } catch (e) {} fxBannerEl = null; }
    if (fxPhaseSweepEl) { try { fxPhaseSweepEl.remove(); } catch (e) {} fxPhaseSweepEl = null; }
    fxPhaseSettleSilent();
  }
}
function fxPhaseBanner(fam) {
  const info = FX_PHASES[fam]; if (!info) return;
  const layer = fxLayerEl(); if (!layer) return;
  // BU-92: a live turn banner outranks the phase banner — the
  // phase banner waits behind it on this same pending machinery.
  if (fxDecisionUiOpen() || fxTurnBannerBusy()) {
    if (fxPhasePending) { fxPhasePending.fam = fam; fxPhasePending.since = performance.now(); return; }
    const pend = { fam, since: performance.now(), timer: null };
    pend.timer = setInterval(() => {
      if (fxPhasePending !== pend) { try { clearInterval(pend.timer); } catch (e) {} return; }
      if (!fxDecisionUiOpen() && !fxTurnBannerBusy()) { clearInterval(pend.timer); fxPhasePending = null; fxPhaseBanner(pend.fam); }
      else if (performance.now() - pend.since > 2600) { clearInterval(pend.timer); fxPhasePending = null; fxPhaseSettleSilent(); }
    }, 120);
    fxPhasePending = pend;
    return;
  }
  if (fxBannerEl) { try { fxBannerEl.remove(); } catch (e) {} fxBannerEl = null; }
  if (fxBannerScene && !fxBannerScene.dead) fxBannerScene.dead = true;
  if (fxPhaseSweepEl) { try { fxPhaseSweepEl.remove(); } catch (e) {} fxPhaseSweepEl = null; }
  // a new transition un-seats the previous phase: the readout is
  // plain again and the old hairline hides until THIS sweep settles
  const pi = $('phaseinfo'); if (pi) pi.classList.remove('fx-seated');
  const hair = fxPhaseHairline(); if (hair) hair.style.opacity = '0';
  const d = document.createElement('div');
  // the battle class is kept for record compatibility, but its
  // paint is gold like every other phase (prototype over variant)
  d.className = 'fx-phase' + (info.battle ? ' battle' : '');
  d.innerHTML = '<span class="lbl">' + info.label + '</span>';
  d.style.opacity = '0';
  layer.appendChild(d);
  fxBannerEl = d;
  // BU-146 seat: the label rides just below the LP band — its
  // top edge sits flush on the band's bottom edge, so the band
  // (both deck names, the LP labels, both numerals) is never
  // covered for the banner's 820 ms. The plaque covers only the
  // top of the player's own monster row (art + slot numbers);
  // the ATK/DEF plates sit at the tiles' bottom edge, below the
  // plaque, and stay readable — and the seat stays near the
  // screen's vertical centre, so the banner still reads as a
  // centre announcement. (Before: the BU-44 seat centred the
  // plaque on the band and covered both deck names — BU-146.
  // There is no free vertical band anywhere on the board to move
  // to instead: mirror-measured gaps between the bands are 0-3px
  // at both heights, so any other seat covers a log row, a pile
  // bar, a zone row, the preview, or the hand. The seat is
  // flush, not gapped: a 2px gap put the 55px plaque 2px further
  // down, shaving ~2px off the top of the ATK row at 620h; flush,
  // the plaque ends 1px above the ATK glyphs and the deck-name
  // glyphs end 7px above the band's bottom edge, so neither side
  // is touched. The birth computation is only the starting seat:
  // the scene render re-asserts top = band bottom every frame
  // (BU-148) — the band moves mid-banner as the board re-flows,
  // and a one-shot seat strands the plaque below the band or
  // rides it up over the band.)
  // No measurable band (jsdom) keeps the CSS seat.
  const lpR = $('lpband') ? fxRel($('lpband')) : null;
  const lpSeat = !!(lpR && lpR.h > 0);
  if (lpSeat) d.style.top = Math.round(lpR.y + lpR.h) + 'px';
  // BU-88: the wide labels reach the LP numerals at the plates'
  // right edge and hide the leading digit (mirror-measured on the
  // round-3 build: メインフェイズ 1's plaque is 296px wide and
  // covers 20px of the 57px numeral — LP 8000 read as 3000;
  // スタンバイフェイズ is 324px wide, 34px over). The label steps
  // its font down until the plaque clears BOTH numerals with a 4px
  // margin. Kept as a guard after BU-146 moved the seat below
  // the band, where the label never meets the numerals — the loop
  // is a no-op there, but it still protects the numerals if the
  // layout ever shifts. Short labels never intersect and keep the
  // full 23px — their look is untouched. The t=0 transform is
  // applied up front so the measurement reads the seated geometry
  // (the scene render rewrites the same formula every frame).
  d.style.transform = 'translateY(4px)';
  const lblEl = d.querySelector('.lbl');
  if (lblEl) {
    const lpEls = [$('oppLp'), $('myLp')].filter(Boolean);
    const hitsLp = () => {
      const lr = lblEl.getBoundingClientRect();
      if (!(lr.width > 0)) return false;
      return lpEls.some(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && lr.left < r.right + 4 && r.left - 4 < lr.right && lr.top < r.bottom && r.top < lr.bottom;
      });
    };
    let fs = 23;
    while (fs > 15 && hitsLp()) { fs -= 1; lblEl.style.fontSize = fs + 'px'; }
  }
  // ---- the sweep segment: a 2px gold line (gradient + bright
  // leading tip, CSS .fx-phase-sweep) that runs left -> right
  // across the TOP of the header (prototype offset: bar top + 3px,
  // so the 2px line's centre sits at +4). It is an overlay in
  // #fxlayer computed from the bar's painted rect — the bar
  // itself never moves. Travel is transform-only: the segment is
  // laid at the bar's left edge and translates from fully off the
  // left end to fully off the right end over 0-650 ms.
  const mb = $('header');
  const mr = mb ? fxRel(mb) : null;
  const ar = $('app') ? fxRel($('app')) : null;
  const barW = mr && mr.w > 0 ? mr.w : (ar ? ar.w : 0);
  const barX = mr ? mr.x : 0;
  const barY = mr ? mr.y : (ar ? ar.y + ar.h * 0.38 : 0);
  const segW = Math.max(44, Math.round(barW * 0.45));
  const sweep = fxNode('fx-phase-sweep', barX + segW / 2, barY + 4, segW, 2);
  if (sweep) { sweep.style.opacity = '0'; sweep.style.transform = 'translateX(' + (-segW) + 'px)'; fxPhaseSweepEl = sweep; }
  const travel = barW + segW;
  // Redesign E timeline (one scene on the shared clock, total
  // span unchanged at ~820 ms): the phase name snaps in standing
  // (0-160) while the sweep runs (0-650); the sweep then dissolves
  // into the hairline (650-820, hairline fading up to its settled
  // 0.30), the name makes its short exit pass (700-820), and at
  // settle the name "sits" in #phaseinfo (gold + bold, the
  // fx-seated class) while the hairline remains on the bar.
  fxBannerScene = fxAddScene({
    kind: 'phase', dur: 820,
    render(t) {
      const inU = FXE.snap(fxSeg(t, 0, 160));
      const outU = FXE.inQuad(fxSeg(t, 700, 820));
      d.style.opacity = String(Math.min(inU, 1 - outU));
      d.style.transform = 'translateY(' + ((1 - inU) * 4).toFixed(2) + 'px)';
      // BU-148: the LP band moves during the banner's 820 ms — the
      // board re-flows as the header log wraps, the autopass chip
      // toggles, or field rows fill — so the seat is re-read from
      // the live band rect every frame instead of once at birth.
      // Run37 measured the one-shot seat stranding the plaque
      // 59-74px below the band, and riding 22px up over it, when
      // the band moved mid-banner. The seat stays flush (top =
      // band bottom) for the whole span, so the band is never
      // covered and the plaque never sinks into the monster row.
      // No band, or an unmeasurable one, keeps the birth seat.
      // Two guards: (a) a new bottom is only seated after it is
      // confirmed on 2 consecutive frames — a header reflow can
      // make the band dip and return within one frame (battle
      // phase log churn), and chasing that dip seats the banner
      // 16px into the band for the one frame before the scene is
      // cut by the opening decision UI; (b) ceil, not round, so
      // the seated top never sits a sub-pixel above the band's
      // bottom edge (the birth seat rounds; the ≤1px step on the
      // first follow frame is invisible).
      const lpLive = $('lpband') ? fxRel($('lpband')) : null;
      if (lpLive && lpLive.h > 0) {
        const b = Math.ceil(lpLive.y + lpLive.h);
        if (b === d._bu148LpBottom) d._bu148LpCount = (d._bu148LpCount || 0) + 1;
        else { d._bu148LpBottom = b; d._bu148LpCount = 1; }
        if (d._bu148LpCount >= 2) d.style.top = b + 'px';
      }
      if (sweep) {
        const u = FXE.outCubic(fxSeg(t, 0, 650));
        sweep.style.transform = 'translateX(' + (-segW + travel * u).toFixed(1) + 'px)';
        sweep.style.opacity = String(Math.min(1, fxSeg(t, 0, 60) * 4) * (1 - fxSeg(t, 650, 820)));
      }
      if (hair) hair.style.opacity = String(0.30 * fxSeg(t, 650, 820));
    },
    onDone() {
      try { d.remove(); } catch (e) {} if (fxBannerEl === d) fxBannerEl = null;
      if (sweep) { try { sweep.remove(); } catch (e) {} if (fxPhaseSweepEl === sweep) fxPhaseSweepEl = null; }
      if (hair) hair.style.opacity = '0.30'; // the hairline remains
      const pi2 = $('phaseinfo'); if (pi2) pi2.classList.add('fx-seated'); // the name sits in the bar
    },
  });
  fxRecord('phase', { phase: fam });
}
// ------------------------------------------------------------ BU-92: turn-change banner + input lock
// User direction (2026-11-15, from real play): at every turn
// change, show WHOSE turn it is, large, with a proper effect, so
// the switch is unmistakable — and (follow-up the same day) lock
// player input while the effect runs, so a stray tap at the
// switch cannot misfire. Design (RECORD turnfx-1115):
//  - text: main line 「自分のターン」/「相手のターン」, sub line
//    「ターン N」 — the header readout's grammar, made large.
//  - seat: centre of #app, 42px, seat colours (gold = human,
//    lapis = opponent), radial glow + a seat-coloured rule that
//    sweeps open under the words.
//  - span: 1300 ms on the FX clock (in 0-220, hold to 950, out
//    950-1300) — longer than the phase banner's 820 ms, in line
//    with the summon callout's hold.
//  - rank: turn banner > phase banner. Displaying cuts a live
//    phase banner (it settles silently into the header readout),
//    and the phase banner defers behind a live turn banner on
//    its own pending machinery.
//  - input lock: the element itself is the veil — .fx-turn is
//    inset:0 with pointer-events:auto inside the otherwise
//    pointer-events:none #fxlayer, so the element's lifetime IS
//    the lock's lifetime. Decision UIs live above #fxlayer and
//    their openers call fxTurnBannerCut() (the same four sites
//    that cut the phase banner).
//  - BU-98 (turnfxfix-1115): the cut-on-prompt rule above made
//    the HUMAN's own turn banner invisible in real play. The
//    engine asks its draw-phase prompt in the same relay step
//    right after the state update that flips the turn, so the
//    prompt's opener cut the banner within a frame of its birth
//    — before its 220 ms in-animation could paint it (the
//    opponent's flips survived because the prompt that follows
//    them is usually an auto-passed zero-option chain check,
//    which opens no UI). Fix: prompt presentation itself now
//    waits out the banner — humanAnswerer awaits
//    fxTurnBannerHold() before showPendingConfirms / uiAnswer,
//    so at a turn change the banner always runs its full span
//    and the prompt is presented right after it retires. The
//    prompt is delayed, never eaten: the banner retires on its
//    own clock, the pending wait caps at ~2.6 s and the safety
//    timer force-cuts at 3000 ms, and the hold itself caps at
//    4200 ms and proceeds regardless — no starvation path. The
//    cut wiring stays for every non-prompt opener (views and
//    other programmatic sheets keep the old priority).
//  - defer: if a decision UI is already open at the flip, the
//    banner waits on a 120 ms poll until it closes, then shows.
//    fix-bu131-132-1127 (BU-131): the old ~2.6 s cap dropped the
//    banner silently when a notice chain outlasted it — run 26
//    measured 6 of 33 flips missed (18%), every one with a
//    notice live at the flip (initial-draw notice, end-phase
//    discard -> draw chains). A delayed banner loses nothing
//    (the header readout already shows whose turn it is) but a
//    dropped one loses the turn-change signal itself, so the
//    cap is gone: the banner waits until the notice retires and
//    then shows. The wait is still bounded in practice — a
//    re-flip replaces the pending, any decision-UI opener cuts
//    it (sheet/tray/dock/place-hint), a reset cuts it, and a
//    live notice retires on its own dwell or its safety timer.
//  - safety: a wall-clock timer force-cuts the banner at
//    3000 ms. The FX clock freezes with rAF in a backgrounded
//    tab; a lock-bearing element must never be able to stick.
let fxTurnEl = null, fxTurnScene = null, fxTurnPending = null, fxTurnSafety = null;
// fix-bu116-119-1119 (BU-116 reverse race): a notice element is
// live in the layer (finish() removes it the moment the notice
// retires, so the signal is exact — no polling lag).
function fxNoticeLive() { const l = fxLayerEl(); return !!(l && l.querySelector('.fx-notice')); }
function fxTurnBannerBusy() { return !!fxTurnEl; }
function fxTurnBannerActive() { return !!(fxTurnEl || fxTurnPending); }
// BU-98: resolves once no turn banner is live or waiting. The
// prompt funnel (humanAnswerer) awaits this at a turn change so
// the banner completes before any decision UI is presented.
// Capped at 4200 ms, then proceeds regardless — the hold can
// delay a prompt, never swallow it. fix-bu131-132-1127 (BU-131):
// the pending no longer drops at ~2.6 s, so a long notice chain
// can still be waiting when the cap hits; the hold then proceeds
// and the prompt opener cuts the pending, so the prompt is never
// swallowed and the banner is dropped only when a decision UI
// actually needs the seat.
function fxTurnBannerHold() {
  if (!fxTurnBannerActive()) return Promise.resolve();
  return new Promise((res) => {
    const t0 = performance.now();
    const iv = setInterval(() => {
      if (!fxTurnBannerActive() || performance.now() - t0 > 4200) { clearInterval(iv); res(); }
    }, 40);
  });
}
function fxTurnBannerCut() {
  if (fxTurnPending) { try { clearInterval(fxTurnPending.timer); } catch (e) {} fxTurnPending = null; }
  if (fxTurnSafety) { try { clearTimeout(fxTurnSafety); } catch (e) {} fxTurnSafety = null; }
  if (fxTurnScene && !fxTurnScene.dead) fxTurnScene.dead = true;
  fxTurnScene = null;
  if (fxTurnEl) { try { fxTurnEl.remove(); } catch (e) {} fxTurnEl = null; }
}
function fxTurnBanner(mine, turnNo) {
  const layer = fxLayerEl(); if (!layer) return;
  // fix-bu131-132-1127 (BU-131): the 2.6 s silent drop is gone.
  // Run 26 measured 6 of 33 flips missed (18%) exactly when a
  // notice chain outlasted the cap (initial-draw notice, end-phase
  // discard -> draw chains). Hold the banner until the notice
  // retires, then show it: the header readout already shows whose
  // turn it is, so a delayed banner loses nothing, while a dropped
  // one loses the turn-change signal. No deadlock with the notice
  // hold: a HELD notice is not live, so the banner's poll never
  // waits for one; a live notice retires on its own dwell or its
  // safety timer. The wait stays bounded in practice: a re-flip
  // replaces the pending, any decision-UI opener cuts it, a reset
  // cuts it.
  if (fxDecisionUiOpen() || fxNoticeLive()) {
    if (fxTurnPending) { fxTurnPending.mine = mine; fxTurnPending.turnNo = turnNo; return; }
    const pend = { mine, turnNo, timer: null };
    pend.timer = setInterval(() => {
      if (fxTurnPending !== pend) { try { clearInterval(pend.timer); } catch (e) {} return; }
      if (!fxDecisionUiOpen() && !fxNoticeLive()) { clearInterval(pend.timer); fxTurnPending = null; fxTurnBanner(pend.mine, pend.turnNo); }
    }, 120);
    fxTurnPending = pend;
    return;
  }
  fxTurnBannerCut(); // a re-flip replaces any live banner
  fxPhaseBannerCut(); // rank: the phase banner settles silently
  const d = document.createElement('div');
  d.className = 'fx-turn' + (mine ? ' mine' : ' opp');
  d.innerHTML = '<div class="fx-turn-in"><div class="fx-turn-sub">ターン ' + turnNo + '</div>' +
    '<div class="fx-turn-main">' + (mine ? '自分のターン' : '相手のターン') + '</div><div class="fx-turn-line"></div></div>';
  layer.appendChild(d);
  fxTurnEl = d;
  const inner = d.firstChild, line = inner.lastChild;
  fxTurnSafety = setTimeout(() => fxTurnBannerCut(), 3000);
  const sc = fxAddScene({
    kind: 'turnbanner', dur: 1300,
    render(t) {
      const inU = FXE.snap(fxSeg(t, 0, 220));
      const outU = fxSeg(t, 950, 1300);
      inner.style.opacity = String(Math.min(inU, 1 - outU));
      inner.style.transform = 'scale(' + (0.92 + 0.08 * inU).toFixed(3) + ') translateY(' + (-10 * outU).toFixed(1) + 'px)';
      line.style.transform = 'scaleX(' + FXE.outCubic(fxSeg(t, 60, 560)).toFixed(3) + ')';
    },
    onDone() {
      if (fxTurnSafety) { try { clearTimeout(fxTurnSafety); } catch (e) {} fxTurnSafety = null; }
      try { d.remove(); } catch (e) {} if (fxTurnEl === d) fxTurnEl = null;
      if (fxTurnScene === sc) fxTurnScene = null;
    },
  });
  fxTurnScene = sc;
  fxRecord('turnbanner', { turn: turnNo, mine: !!mine });
}
// ------------------------------------------------------------ V3 stage 1: FX foundation
// One clock, a scene engine, signature easings, sprite particles and
// hit-stop — the foundation every V3 scene stands on. Requirements
// and the layer-order table live in NOTES ("V3 integration —
// Stage 1"); the short form:
//  - every scene is a function of ONE shared FX clock (fxTimeMs);
//    layers are scheduled against scene-local time on that clock.
//  - hit-stop freezes the FX clock itself (all scenes + particles);
//    the game (engine / prompts / board) is never on this clock.
//  - particles are pre-rendered sprites, drawImage only, capped at
//    FX_PARTICLE_CAP live across all scenes; no shadowBlur anywhere.
//  - scene rendering writes transform / opacity (+ canvas) only.
// Legacy round A/B effects keep their own WAAPI/interval timers in
// this stage; scenes built from stage 2 onward run on this engine.
function fxCubicBezier(x1, y1, x2, y2) {
  const ax = 3 * x1 - 3 * x2 + 1, bx = 3 * x2 - 6 * x1, cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1, by = 3 * y2 - 6 * y1, cy = 3 * y1;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t, dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => { let t = x; for (let i = 0; i < 5; i++) { const e = sx(t) - x; if (Math.abs(e) < 1e-5) break; t -= e / dx(t); } return sy(t < 0 ? 0 : t > 1 ? 1 : t); };
}
// Signature easings (proposal 1.5): a curve per PURPOSE, replacing the
// round A/B habit of reusing ease-out / ease-in-out / ease-in for
// everything. CSS-side equivalents are the same cubic-bezier tuples.
const FXE = {
  settle: fxCubicBezier(.16, 1.3, .3, 1),   // card appearance (summon / cut-in): slight overshoot, then settles
  snap: fxCubicBezier(.2, .9, .25, 1),      // information UI (banners, result): quick, clean stop
  launch: fxCubicBezier(.6, 0, .9, .4),     // lines / beams: accelerates into the target
  washOut: fxCubicBezier(.16, .8, .26, 1),  // full-screen washes: long decay tail
  spinUp: fxCubicBezier(.25, .6, .35, 1),   // portal rotation ramp
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inCubic: t => t * t * t,
  inQuad: t => t * t,
  outExpo: t => t >= 1 ? 1 : 1 - Math.pow(2, -10 * t),
  inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  linear: t => t,
};
const fxSeg = (t, a, b) => { const v = (t - a) / (b - a); return v < 0 ? 0 : v > 1 ? 1 : v; };
const fxLerp = (a, b, t) => a + (b - a) * t;
// ---- the FX clock + scene engine
let fxTimeMs = 0;          // the shared FX clock; freezes during hit-stop
let fxLastWall = 0;        // last pump's wall timestamp
let fxStopUntilWall = 0;   // hit-stop: wall time until which the clock is frozen
let fxScenes = [];         // active scenes {kind, t0, dur, render, onDone, dead}
let fxLoopOn = false, fxFrameNo = 0;
function fxNow() { return fxTimeMs; }
function fxHitStop(ms) {
  const until = performance.now() + ms;
  if (until > fxStopUntilWall) fxStopUntilWall = until;
  fxEnsureLoop();
}
// ---- beat book (fx-ui round): the "間" scheduler. Major presentations
// (opponent activations / summons / solves / attacks) reserve a start
// slot on the FX clock so they play one after another with a readable
// dwell instead of all firing on the same frame and overlapping into
// mush (the "パッパ進む" defect). A scene opts in with def.beat = the
// dwell (ms) its slot reserves; fxAddScene starts it at the booked
// time. Backlog cap: if the book runs more than FX_BEAT_CAP ahead of
// the clock, the tail compresses toward now — queued presentation
// never lags the game state by more than the cap (compress, never
// drop: every booked beat still plays, just closer together).
let fxBeatTail = 0;
const FX_BEAT_CAP = 2400;
function fxBookBeat(spanMs) {
  const now = fxTimeMs;
  if (fxBeatTail < now) fxBeatTail = now;
  if (fxBeatTail - now > FX_BEAT_CAP) fxBeatTail = now + 350;
  const start = fxBeatTail;
  fxBeatTail = start + Math.max(0, spanMs | 0);
  return start;
}
// ms until every booked beat has STARTED (0 when the book is clear) —
// the prompt gate waits on this so a choice never pops up while the
// action that caused it is still queued behind earlier beats.
function fxBeatPendingMs() { return Math.max(0, fxBeatTail - fxTimeMs); }

// Reading time (user principle, 2026-11-12 — the top criterion
// for every presentation): a presentation lasts as long as the
// user needs to UNDERSTAND what happened, scaled by how much
// text it carries — never by the animation's convenience. A
// scene that carries text opts in with def.readText; its booked
// beat then reserves at least the reading time, so the next
// event (and the prompt gate) waits until it could be read.
// Presentations are never confirmation prompts: when there is
// no decision to make they play for their reading time and the
// game moves on by itself.
function fxReadMs(text) {
  const n = (text || '').length;
  return Math.max(650, Math.min(2600, 420 + n * 62));
}
function fxAddScene(def) {
  const sc = Object.assign({ t0: fxTimeMs, dead: false }, def);
  if (sc.t0 == null) sc.t0 = fxTimeMs; // an explicit t0: undefined must not poison the clock math
  if (def.readText != null && def.t0 == null) {
    const need = fxReadMs(def.readText);
    if (def.beat == null || def.beat < need) sc.beat = need;
  }
  if (sc.beat != null && def.t0 == null) sc.t0 = fxBookBeat(sc.beat);
  fxScenes.push(sc);
  fxEnsureLoop();
  return sc;
}
function fxEnsureLoop() {
  if (fxLoopOn) return;
  fxLoopOn = true;
  const seen = fxFrameNo;
  try { requestAnimationFrame(fxPump); } catch (e) {}
  // watchdog: if rAF is throttled (background tab, jsdom), pump by hand
  setTimeout(() => { if (fxLoopOn && fxFrameNo === seen) fxPump(performance.now()); }, 90);
}
function fxPump(wall) {
  fxFrameNo++;
  if (!fxLastWall) fxLastWall = wall;
  let dt = wall - fxLastWall;
  fxLastWall = wall;
  if (dt > 100) dt = 100; // a jank frame must not teleport a scene
  if (dt < 0) dt = 0;
  if (wall >= fxStopUntilWall) fxTimeMs += dt; // during hit-stop the clock (and every scene on it) is frozen
  let alive = false;
  for (const sc of fxScenes) {
    if (sc.dead) continue; // superseded scenes never render again (their cleanup already ran)
    const t = fxTimeMs - sc.t0;
    if (t < 0) { alive = true; continue; }
    if (t >= sc.dur) {
      if (!sc.dead) {
        sc.dead = true;
        try { if (sc.render) sc.render(sc.dur); } catch (e) {}
        try { if (sc.onDone) sc.onDone(); } catch (e) {}
      }
      continue;
    }
    alive = true;
    try { sc.render(t); } catch (e) { fxError = String((e && e.stack) || e); sc.dead = true; }
    if (!sc.dead && sc.cues) { // timed cues on the shared clock (SE sync points, hit-stop triggers)
      for (const q of sc.cues) {
        if (!q.done && t >= q.at) { q.done = true; try { q.fn(); } catch (e) {} }
      }
    }
  }
  fxScenes = fxScenes.filter(s => !s.dead);
  fxDrawParticles();
  fxLoopOn = false;
  if (alive || fxBursts.length) fxEnsureLoop();
}
// ---- particles: seeded, closed-form, sprite-only (ported from the
// approved prototype). A burst's particles are fully determined by
// (seed, index), so any frame renders identically in playback and in
// still capture — and freezing the FX clock freezes them mid-flight.
const FX_PARTICLE_CAP = 90;
let fxBursts = []; // {cv:'low'|'top', mode:'burst'|'spiral', seed, o:[x,y], n, t0, life:[min,max], ...}
const fxSpriteCache = {};
function fxSprite(col, r) {
  const k = col + '_' + r;
  if (fxSpriteCache[k]) return fxSpriteCache[k];
  const c = document.createElement('canvas'); c.width = c.height = r * 2;
  const g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(.25, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
  fxSpriteCache[k] = c; return c;
}
function fxMulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// particles of one burst alive at FX time t (closed form, exact count)
function fxBurstAliveAt(b, t) {
  const rnd = fxMulberry32(b.seed);
  let n = 0;
  for (let i = 0; i < b.n; i++) {
    const dl = rnd() * (b.delayMax || 0), life = fxLerp(b.life[0], b.life[1], rnd());
    rnd(); rnd(); rnd(); rnd(); // keep the stream aligned with the draw functions
    const age = t - b.t0 - dl;
    if (age >= 0 && age <= life) n++;
  }
  return n;
}
function fxParticlesAliveAt(t) { return fxBursts.reduce((a, b) => a + fxBurstAliveAt(b, t), 0); }
function fxSpawnBurst(cvKind, b) {
  b.cv = cvKind; b.mode = b.mode || 'burst';
  // spiral bursts need a radius band and a turn count; default them
  // here so a caller that omits them can never crash the draw pass
  if (b.mode === 'spiral') { if (!b.r) b.r = [0, 60]; if (b.turns == null) b.turns = 1.5; }
  if (b.t0 == null) b.t0 = fxTimeMs;
  // budget: clip this burst so the projected live total (sampled over
  // its lifetime) never exceeds the cap; the draw pass hard-stops at
  // the cap as a second net.
  let peak = 0;
  const maxLife = b.life[1] + (b.delayMax || 0);
  for (let dt = 0; dt <= maxLife; dt += 50) peak = Math.max(peak, fxParticlesAliveAt(b.t0 + dt));
  const room = Math.max(0, FX_PARTICLE_CAP - peak);
  if (b.n > room) b.n = room;
  if (b.n > 0) { fxBursts.push(b); fxEnsureLoop(); }
  return b;
}
function fxCanvasEl(kind) {
  // find-or-create: the round A/B code clears #fxlayer / #fxcutin via
  // innerHTML (duel reset, cut-in show), which would wipe a static
  // canvas — so the particle canvases re-create themselves on demand
  // and always land back inside their table row's host.
  const id = kind === 'low' ? 'fxcv' : 'fxcvTop';
  let c = $(id);
  if (!c) {
    c = document.createElement('canvas');
    c.id = id;
    const host = $(kind === 'low' ? 'fxlayer' : 'fxcutin');
    if (host) host.appendChild(c);
  }
  return c;
}
function fxCtxOf(id) {
  const c = fxCanvasEl(id === 'fxcv' ? 'low' : 'top');
  if (!c || !c.getContext) return null;
  const layer = c.parentElement;
  const w = layer ? layer.clientWidth : 0, h = layer ? layer.clientHeight : 0;
  if (!w || !h) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
// ---- V4 polish: additive bloom painting (proposal 追記 V4).
// Scenes may register drawLow / drawTop hooks fn(ctx, sceneLocalT);
// the pump paints them on the shared FX clock right after the
// particle pass, so light freezes with hit-stop exactly like
// everything else. DOM stays for cards and text; light lives here.
const fxBloomCache = {};
function fxBloomSprite(col) {
  let c = fxBloomCache[col];
  if (c) return c;
  c = fxBloomCache[col] = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(.16, 'rgba(255,255,255,.92)'); gr.addColorStop(.38, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
}
const fxRingCache = {};
function fxRingSprite(col, wf) {
  const key = col + '|' + wf;
  let c = fxRingCache[key];
  if (c) return c;
  c = fxRingCache[key] = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  const a = Math.max(0, .5 - wf), d = Math.min(1, .5 + wf);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(a, 'rgba(0,0,0,0)'); gr.addColorStop(.5, col); gr.addColorStop(d, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
}
// V4 R4: rotating conic backdrops are pre-rendered ONCE into an
// offscreen raster per (colour, pattern) and thereafter only
// rotated on the canvas — the DOM versions forced a full repaint
// of a 430-520 px gradient layer on every frame, which the stage-0
// and R3 distributions both identified as the ace/finisher cost.
const fxRasterCache = {};
function fxConicRaster(col, size, onDeg, periodDeg, alpha) {
  const key = col + '|' + size + '|' + onDeg + '|' + periodDeg + '|' + alpha;
  if (fxRasterCache[key]) return fxRasterCache[key];
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
  const c2 = cv.getContext && cv.getContext('2d');
  if (c2) {
    c2.fillStyle = col; c2.globalAlpha = alpha;
    const cx = size / 2;
    for (let a = 0; a < 360; a += periodDeg) { // CSS conic 'from 0deg' = from the top, clockwise
      c2.beginPath(); c2.moveTo(cx, cx);
      c2.arc(cx, cx, cx, (a - 90) * Math.PI / 180, (a + onDeg - 90) * Math.PI / 180);
      c2.closePath(); c2.fill();
    }
  }
  fxRasterCache[key] = cv; return cv;
}
function fxDrawRotRaster(ctx, cv, cx, cy, rotDeg, alpha) {
  if (!(alpha > 0) || !cv || !cv.width) return;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rotDeg * Math.PI / 180);
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(cv, -cv.width / 2, -cv.height / 2);
  ctx.restore(); ctx.globalAlpha = 1;
}
function fxDiscRaster(col, size) { // radial wash disc: solid to 30%, gone by 68%
  const key = 'disc|' + col + '|' + size;
  if (fxRasterCache[key]) return fxRasterCache[key];
  const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
  const c2 = cv.getContext && cv.getContext('2d');
  if (c2) {
    const g = c2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, col); g.addColorStop(.30, col); g.addColorStop(.68, 'rgba(0,0,0,0)');
    c2.fillStyle = g; c2.fillRect(0, 0, size, size);
  }
  fxRasterCache[key] = cv; return cv;
}
function fxDrawGlow(ctx, x, y, r, col, alpha, additive) {
  if (!(r > 0) || !(alpha > 0)) return;
  if (additive !== false) ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(fxBloomSprite(col), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function fxDrawSoftRing(ctx, x, y, r, col, alpha, wf) {
  if (!(r > 0) || !(alpha > 0)) return;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(fxRingSprite(col, wf == null ? .10 : wf), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function fxDrawComet(ctx, x1, y1, x2, y2, ext, col, alphaMul, trails) {
  if (!(ext > 0) || !(alphaMul > 0)) return;
  const hx = fxLerp(x1, x2, ext), hy = fxLerp(y1, y2, ext);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  const tail = Math.min(len * .55, 90), tx = hx - ux * tail, ty = hy - uy * tail;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const g = ctx.createLinearGradient(tx, ty, hx, hy);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.55, col); g.addColorStop(1, '#ffffff');
  ctx.strokeStyle = g;
  ctx.globalAlpha = .95 * alphaMul; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
  ctx.globalAlpha = .33 * alphaMul; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
  ctx.restore();
  if (trails) for (const tr of trails) { if (tr.e > 0 && tr.e < ext) fxDrawGlow(ctx, fxLerp(x1, x2, tr.e), fxLerp(y1, y2, tr.e), 10, col, tr.a * alphaMul); }
  fxDrawGlow(ctx, hx, hy, 16, col, .95 * alphaMul);
  fxDrawGlow(ctx, hx, hy, 34, col, .40 * alphaMul);
}
function fxDrawBurstSet(ctx, cvKind, t, drawn, wantAdd) {
  for (const b of fxBursts) {
    if (b.cv !== cvKind) continue;
    if (!!b.add !== wantAdd) continue;
    const rnd = fxMulberry32(b.seed);
      for (let i = 0; i < b.n && drawn < FX_PARTICLE_CAP; i++) {
        const dl = rnd() * (b.delayMax || 0), life = fxLerp(b.life[0], b.life[1], rnd());
        const age = t - b.t0 - dl;
        if (b.mode === 'spiral') {
          // stream order mirrors the prototype's drawSpiral: a0, r0, col, sz
          const a0 = rnd() * Math.PI * 2, r0 = fxLerp(b.r[0], b.r[1], rnd());
          const col = b.cols[(rnd() * b.cols.length) | 0], sz = fxLerp(b.size[0], b.size[1], rnd());
          if (age < 0 || age > life) continue;
          const u = age / life, ang = a0 + u * b.turns * Math.PI * 2, rad = r0 * (1 - FXE.inCubic(u));
          const px = b.o[0] + Math.cos(ang) * rad, py = b.o[1] + Math.sin(ang) * rad * .62;
          ctx.globalAlpha = Math.sin(Math.PI * u) * (b.alpha || 1);
          const spr = fxSprite(col, 16);
          ctx.drawImage(spr, px - sz, py - sz, sz * 2, sz * 2);
          drawn++;
        } else {
          const sp = fxLerp(b.speed[0], b.speed[1], rnd()), an = b.ang[0] + (rnd() - .5) * b.ang[1];
          const sz = fxLerp(b.size[0], b.size[1], rnd()), col = b.cols[(rnd() * b.cols.length) | 0];
          if (age < 0 || age > life) continue;
          const k = b.dragK || 0; let px, py;
          // drag: distance = sp * (1 - e^{-k t}) / k (t in seconds, sp in px/s).
          // DEVIATION from the prototype, recorded in NOTES: the
          // prototype's divisor (k/1000) made every dragK particle
          // land ~1000x too far away — i.e. off-screen and invisible.
          if (k > 0) { const f = (1 - Math.exp(-k * age / 1000)) / k; px = b.o[0] + Math.cos(an) * sp * f; py = b.o[1] + Math.sin(an) * sp * f + (b.grav || 0) * age * age / 2e6; }
          else { px = b.o[0] + Math.cos(an) * sp * age / 1000; py = b.o[1] + Math.sin(an) * sp * age / 1000 + (b.grav || 0) * age * age / 2e6; }
          const u = age / life, alpha = Math.sin(Math.PI * Math.min(1, u)) * (b.alpha || 1);
          const spr = fxSprite(col, 16), s = sz * (0.6 + 0.4 * Math.sin(Math.PI * u));
          ctx.globalAlpha = alpha; ctx.drawImage(spr, px - s, py - s, s * 2, s * 2);
          drawn++;
        }
      }
  }
  return drawn;
}
const fxCanvasDirty = { low: false, top: false };
function fxPaintCanvases() {
  const t = fxTimeMs;
  fxBursts = fxBursts.filter(b => t - b.t0 <= b.life[1] + (b.delayMax || 0) + 40);
  let drawn = 0;
  for (const cvKind of ['low', 'top']) {
    const hooks = [];
    for (const sc of fxScenes) {
      if (sc.dead) continue;
      const h = cvKind === 'low' ? sc.drawLow : sc.drawTop;
      if (!h) continue;
      // a scene may declare the local-time windows in which its hook
      // actually paints (winLow / winTop: [[a, b], ...]); outside
      // them the canvas is left completely untouched — a full-screen
      // clear + repaint every frame for an idle hook is exactly the
      // kind of cost V4 exists to remove.
      const win = cvKind === 'low' ? sc.winLow : sc.winTop;
      if (win) { const lt = t - sc.t0; let on = false; for (const sg of win) { if (lt >= sg[0] && lt <= sg[1]) { on = true; break; } } if (!on) continue; }
      hooks.push([sc, h]);
    }
    const hasBursts = fxBursts.some(b => b.cv === cvKind);
    const id = cvKind === 'low' ? 'fxcv' : 'fxcvTop';
    if (!hooks.length && !hasBursts) {
      if (fxCanvasDirty[cvKind]) {
        const ctx0 = fxCtxOf(id);
        if (ctx0) { const layer0 = $(id).parentElement; ctx0.clearRect(0, 0, layer0.clientWidth, layer0.clientHeight); }
        fxCanvasDirty[cvKind] = false;
      }
      continue;
    }
    const ctx = fxCtxOf(id);
    if (!ctx) continue;
    const layer = $(id).parentElement;
    ctx.clearRect(0, 0, layer.clientWidth, layer.clientHeight);
    drawn = fxDrawBurstSet(ctx, cvKind, t, drawn, false);
    ctx.globalAlpha = 1;
    // V4: bursts flagged add paint in a second, additive pass (light,
    // not dust) — still inside the shared particle budget.
    if (fxBursts.some(b => b.cv === cvKind && b.add)) {
      ctx.globalCompositeOperation = 'lighter';
      drawn = fxDrawBurstSet(ctx, cvKind, t, drawn, true);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    for (const pair of hooks) { try { pair[1](ctx, t - pair[0].t0); } catch (e) { fxError = fxError || ('paint hook: ' + (e && e.message)); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    fxCanvasDirty[cvKind] = true;
  }
}
function fxDrawParticles() { fxPaintCanvases(); }
// Foundation self-check scene (verification only): a 90-particle
// spiral+burst over the board centre on the shared clock. Driven via
// window.__fx.stress() by the stage-1 FPS / freeze harness.
function fxStressScene() {
  const app = $('app'); if (!app) return null;
  const r = fxRel(app), cx = r.cx, cy = r.y + r.h * 0.42;
  fxSpawnBurst('low', { mode: 'spiral', seed: 11, o: [cx, cy], n: 46, life: [500, 850], r: [46, 96], turns: 1.6, size: [3, 7], cols: ['#9a6bff', '#cdb2ff', '#5a8cff'], delayMax: 280, alpha: .95 });
  fxSpawnBurst('low', { seed: 23, o: [cx, cy], n: 44, life: [600, 1100], speed: [90, 260], ang: [0, Math.PI * 2], grav: 300, dragK: 2.2, size: [3, 7], cols: ['#9a6bff', '#cdb2ff', '#ffffff'], alpha: .95 });
  return fxAddScene({ kind: 'stress', dur: 3000, render: () => {} });
}
function fxResetFoundation() {
  fxScenes = []; fxBursts = [];
  // layout-fix J3: scenes die WITHOUT onDone here — the notice
  // queue must not inherit a stuck busy flag across duels.
  // notice-center-1118: the notice's input-lock veil dies here
  // too (fxResetDuel also wipes the layer right after) — the
  // lock must never survive a reset.
  try {
    fxNoticeQ.length = 0; fxNoticeBusy = false; fxNoticeGen++; // fix-bu116-119-1119 (BU-116): retires any held show
    if (fxNoticeSafety) { clearTimeout(fxNoticeSafety); fxNoticeSafety = null; }
    const nl = fxLayerEl();
    if (nl) {
      const no = nl.querySelector('.fx-notice'); if (no) no.remove();
      const nv = nl.querySelector('.fx-notice-veil'); if (nv) nv.remove();
    }
  } catch (e) {}
  fxStopUntilWall = 0; fxTimeMs = 0; fxLastWall = 0; fxBeatTail = 0; // beat book restarts with the FX clock
  fxAceSceneRef = null; fxFinisherSceneRef = null; fxAceRecent = null; fxKeycardSceneRef = null; // stage 3 scene refs (hosts are wiped by fxResetDuel)
  fxChainWordScene = null; fxBannerScene = null; // V4 scene refs
  fxTurnBannerCut(); // BU-92: no turn banner, lock or pending wait survives a reset
  // redesign E: the sweep's leftovers live outside #fxlayer (the
  // hairline is a #header child, the seated state a #phaseinfo
  // class) — clear them explicitly so no gold survives a reset
  fxPhaseSweepEl = null; fxPhaseClearSeated();
  try { fxChainLanded.clear(); } catch (e) {} // redesign B: landed flags never survive a duel reset
  const appEl = $('app'); if (appEl) appEl.style.transform = ''; // a finisher tilt must not survive the duel
  for (const id of ['fxcv', 'fxcvTop']) { const c = $(id); if (c && c.getContext) { const x = c.getContext('2d'); if (x) x.clearRect(0, 0, c.width, c.height); } }
  fxCanvasDirty.low = fxCanvasDirty.top = false;
}

// ------------------------------------------------------------ FX snapshots
function fxSnap(state) {
  const z = {};
  for (let p = 0; p < 2; p++) {
    const P = state.players[p];
    for (let s = 0; s < 5; s++) { const c = P.mzone[s]; z[p + ':' + E.LOC.MZONE + ':' + s] = c ? { code: c.code, pos: c.pos, mats: c.materials || 0, atk: c.curAtk, def: c.curDef } : null; }
    for (let s = 0; s < 6; s++) { const c = P.szone[s]; z[p + ':' + E.LOC.SZONE + ':' + s] = c ? { code: c.code, pos: c.pos } : null; }
  }
  return {
    z,
    grave: state.players.map(P => P.grave.slice()),
    removed: state.players.map(P => P.removed.slice()),
    extra: state.players.map(P => P.extra.map(e => e.code)),
    deck: state.players.map(P => P.deckCount),
    handLen: state.players.map(P => P.hand.length),
    myHand: state.players[HP].hand.map(c => c.code),
    phaseFam: fxPhaseFamily(state.phaseName), turn: state.turnCount, tp: state.turnPlayer,
    chainLen: state.chain.length, solving: state.solvingLink,
    links: state.chain.map(l => ({ code: l.code, con: l.con, solved: !!l.solved, neg: !!(l.negated || l.disabled) })),
    lp: state.players.map(P => P.lp), winner: state.winner,
  };
}
function fxBagDiff(before, after) {
  const count = (arr) => { const m = new Map(); for (const c of arr) m.set(c, (m.get(c) || 0) + 1); return m; };
  const bm = count(before), am = count(after), added = [], removed = [];
  am.forEach((n, c) => { for (let i = 0; i < n - (bm.get(c) || 0); i++) added.push(c); });
  bm.forEach((n, c) => { for (let i = 0; i < n - (am.get(c) || 0); i++) removed.push(c); });
  return { added, removed };
}
function fxMethodOf(code) {
  const d = code != null ? cardData(code) : null;
  if (!d) return 'generic';
  if (d.type & 0x40) return 'fusion';
  if (d.type & 0x800000) return 'xyz';
  if (d.type & 0x2000) return 'synchro';
  return 'generic';
}
function fxCaptureDom() { // pre-render hand geometry for the FLIP reflow
  fxHandRects = [...document.querySelectorAll('#hand .hcard')].map(el => {
    const r = fxRel(el);
    return { code: el.dataset.code != null ? +el.dataset.code : null, cx: r.cx, cy: r.cy, w: r.w, h: r.h };
  });
}
function fxResetDuel() {
  fxResetFoundation(); // V3 stage 1: scenes / bursts / the FX clock restart with the duel
  fxPrev = null; fxHandRects = []; fxLog.length = 0; fxError = null;
  const layer = fxLayerEl(); if (layer) layer.innerHTML = '';
  const cut = $('fxcutin'); if (cut) { cut.className = ''; cut.innerHTML = ''; }
  fxResetRoundB();
}
// ------------------------------------------------------------ FX processor
function fxProcess(evs, state) {
  if (!state || !state.players || !fxLayerEl()) return;
  try { fxProcessInner(evs || [], state); }
  catch (e) { fxError = String((e && e.stack) || e); }
}
function fxProcessInner(evs, state) {
  const cur = fxSnap(state);
  const prev = fxPrev;
  fxPrev = cur;
  if (!prev) {
    // First update of the duel is the baseline: no diff events
    // "happened" yet. If it already carries a live turn, that
    // turn banners (BU-98: the opening turn is a turn start
    // like any other for the player reading the board — the VS
    // curtain has already lifted before the duel is created,
    // so nothing covers it). In the real flow the first update
    // is the virgin turn-0 state and the opening banner fires
    // on the 0 -> 1 transition below instead.
    if (cur.tp != null && cur.turn > 0 && cur.winner == null) fxTurnBanner(cur.tp === HP, Math.max(1, cur.turn));
    return;
  }
  // redesign B (p2b): a chain that emptied or shrank (ended /
  // rebuilt) takes its landed flags with it — the next chain
  // starts un-absorbed and re-earns the gold on its own landings
  if (cur.chainLen === 0 || cur.chainLen < prev.chainLen) { try { fxChainLanded.clear(); } catch (e) {} }
  // ---- BU-92: turn-change banner. The turn player flipping is
  // the loudest event in a duel: it gets its own large banner +
  // input lock (fxTurnBanner), fired BEFORE the phase banner so
  // the phase banner's defer machinery can queue behind it.
  if (prev.tp != null && cur.tp != null && cur.tp !== prev.tp && cur.turn > 0 && cur.winner == null) fxTurnBanner(cur.tp === HP, Math.max(1, cur.turn));
  // BU-98 follow-up: the opening turn is neither the baseline
  // nor a flip in the real flow — the engine emits the virgin
  // turn-0 state first (measured: two snapshots), then turn 1
  // arrives with the SAME turn player, so the flip condition
  // never sees it. The 0 -> 1 transition is the opening turn
  // start and banners like any other.
  if (prev.turn === 0 && cur.turn > 0 && cur.tp != null && cur.winner == null) fxTurnBanner(cur.tp === HP, Math.max(1, cur.turn));
  // ---- phase banner (3-8): only at the transition, an overlay band
  if (cur.phaseFam && cur.phaseFam !== prev.phaseFam && cur.turn > 0) fxPhaseBanner(cur.phaseFam);
  // ---- zone cell diffs
  const arrived = [], departed = [], changed = [];
  for (const key of Object.keys(cur.z)) {
    const a = prev.z[key], b = cur.z[key];
    if (!a && b) arrived.push({ key, entry: b });
    else if (a && !b) departed.push({ key, entry: a });
    else if (a && b) changed.push({ key, before: a, after: b });
  }
  const evSummon = evs.filter(e => e.kind === 'summon'), evSp = evs.filter(e => e.kind === 'spsummon');
  const graveD = cur.grave.map((g, p) => fxBagDiff(prev.grave[p], g));
  const remD = cur.removed.map((g, p) => fxBagDiff(prev.removed[p], g));
  const extraD = cur.extra.map((g, p) => fxBagDiff(prev.extra[p], g));
  const flashed = new Set(); // piles already given a landing reaction this batch
  const pileLand = (con, kind) => { const k = kind + ':' + con; if (!flashed.has(k)) { flashed.add(k); fxPileFlash(con, kind); } };
  const ptOf = (key) => { const el = fxSlotEl(key); return el ? fxRel(el) : null; };
  const handPt = (con) => {
    if (con === HP) { const el = $('handbar'); return el ? fxRel(el) : null; }
    // fx-ui round: $('opppiles') does not exist — the opponent's
    // hand anchor was their 手札 pile chip (it is also where their
    // cards visibly live in this UI). The old lookup returned null,
    // which silently killed every opponent hand flight (the deck ->
    // hand draw flight included: recorded, never seen).
    // layout redesign (2026-11-12): the hand chip left the pile
    // row for the top status bar — the anchor moved with it.
    const el = $('oppHandChip') || fxPileEl(con, 'hand'); return el ? fxRel(el) : null;
  };
  const pilePt = (con, kind) => { const el = fxPileEl(con, kind); return el ? fxRel(el) : null; };
  const consumedArr = new Set(), consumedDep = new Set();
  // Redesign I(1) — deck -> grave accounting: codes that ALREADY flew
  // to a graveyard in this batch (field departures below, then the
  // own-hand departures further down), as a per-player multiset.
  // The deck-origin pass after the hand movements subtracts these
  // from graveD[p].added; flying a code twice (e.g. a hand discard
  // re-flown as if it came from the deck) is forbidden, so every
  // grave flight in this batch MUST register here.
  const graveFlown = [[], []];
  // layout-fix3 K5: EVERY card movement gets a floating notice
  // (user decision: "カードの移動は全部あってもいいくらい").
  // The passes below already track each movement for its flight;
  // they now also register it here, and one grouped emission at
  // the end of the batch turns each (seat, from, to) set into a
  // single notice listing every name — simultaneous moves never
  // spam the queue one by one. Cards whose identity is hidden
  // (a face-down field card, the opponent's hand) register as
  // setCard / anonymous: the movement is announced, the name is
  // not invented. Presentation-owned moves are excluded by the
  // passes themselves: summons/sets/activations (callout /
  // showcase), destroyed cards (the destroy notice), control
  // changes (their own notice above).
  const moveNotes = [];
  const noteMove = (con, from, to, code, setCard) => { moveNotes.push({ con, from, to, code: code != null ? code : null, setCard: !!setCard }); };
  const removedFlown = [[], []]; // codes that reached the removed pile from field/hand this batch (deck->removed residual accounting)
  // ---- control change: a monster leaves one field and appears on the
  // other in the same batch — it slides (supplement), never teleports
  for (const ar of arrived) {
    if (ar.entry.code == null) continue;
    const [con, loc] = ar.key.split(':').map(Number);
    if (loc !== E.LOC.MZONE) continue;
    const dep = departed.find(d => !consumedDep.has(d.key) && d.entry.code === ar.entry.code &&
      d.key.split(':').map(Number)[0] === 1 - con && d.key.split(':').map(Number)[1] === E.LOC.MZONE);
    if (dep) {
      consumedDep.add(dep.key); consumedArr.add(ar.key);
      fxSlide(dep.key, ar.key, ar.entry.code, (ar.entry.pos & E.POS_FACEUP) === 0);
      fxRecord('controlslide', { code: ar.entry.code });
      // layout-fix J3: a control change is a board result too —
      // announce it (named only when the card lies face-up on
      // either side; a face-down card keeps its identity).
      if ((dep.entry.pos & E.POS_FACEUP) !== 0 || (ar.entry.pos & E.POS_FACEUP) !== 0)
        fxNotice('《' + cardName(ar.entry.code) + '》のコントロールが移った', 'コントロール変更');
      else fxNotice('セットカードのコントロールが移った', 'コントロール変更');
    }
  }
  // ---- field departures: the destination is what reads (3-5)
  const fieldDeps = departed.filter(d => !consumedDep.has(d.key));
  const destOfDep = (dep) => { // returns {kind:'grave'|'removed'|'extra'|'hand'|'deck'|'gone', idx}
    const [con] = dep.key.split(':').map(Number);
    const code = dep.entry.code;
    if (code != null) {
      if (graveD[con].added.includes(code)) return 'grave';
      if (remD[con].added.includes(code)) return 'removed';
      if (extraD[con].added.includes(code)) return 'extra';
    }
    return null;
  };
  // ---- arrivals on the monster zone: summons & returns
  const spArrivals = arrived.filter(a => !consumedArr.has(a.key) && a.key.split(':').map(Number)[1] === E.LOC.MZONE);
  // fusion / xyz materials: same-controller field departures in this batch
  const matDepsOf = (con) => fieldDeps.filter(d => !consumedDep.has(d.key) &&
    d.key.split(':').map(Number)[0] === con && d.key.split(':').map(Number)[1] === E.LOC.MZONE);
  for (const ar of spArrivals) {
    const [con] = ar.key.split(':').map(Number);
    const code = ar.entry.code;
    const fromGrave = code != null && graveD[con].removed.includes(code);
    const fromRemoved = code != null && remD[con].removed.includes(code);
    const method = fxMethodOf(code);
    const isSp = evSp.length > 0, isNormal = evSummon.length > 0 && !isSp;
    const isSetMon = !isSp && !isNormal && code != null &&
      evs.some(e => e.kind === 'set' && e.loc === E.LOC.MZONE && e.con === con && e.code === code);
    if (fromGrave || fromRemoved) { // revival / return: NO flight — the zone lights and it appears
      const rvStart = fxBookBeat(con !== HP ? 1000 : 800); // fx-ui round: portal + callout share one beat
      fxPortal(ar.key, 'revive', 700, rvStart); // V4-5: the zone glow is folded into the portal scene
      fxRecord('portal', { method: 'revive', code });
      if ((ar.entry.pos & E.POS_FACEUP) !== 0) { // FX coverage: a revival names its card too
        fxSummonCallout(ar.key, code, con, ar.entry.pos, rvStart + 300);
        fxRecord('summoncall', { code, how: 'revive', con });
      }
      consumedArr.add(ar.key);
      continue;
    }
    // V3 stage 3: an ace arrival (cut-in roster, setting ON) is
    // owned end-to-end by the ace scene — the round-A converge /
    // portal and the round-B cut-in for this summon stand down.
    if (fxSettings.cutin && code != null && FX_CUTIN_CODES.has(code)) {
      // the summon EVENT may have beaten the state diff (the two
      // land in different fxProcess batches): if the event pass
      // already owns this summon, stand down completely.
      if (fxAceRecent && fxAceRecent.code === code && fxAceRecent.con === con && fxTimeMs <= fxAceRecent.until) { consumedArr.add(ar.key); continue; }
      const mats = (method === 'fusion' || method === 'xyz' || method === 'synchro') ? matDepsOf(con) : [];
      const sc = fxAceSceneV3({ code, key: ar.key, con, method, stats: (ar.entry && ar.entry.atk != null) ? { atk: ar.entry.atk, def: ar.entry.def } : null, mats: mats.map(m => ({ key: m.key, code: m.entry.code })) });
      if (sc) {
        for (const m of mats) { consumedDep.add(m.key); fxRecord('converge', { code: m.entry.code, via: 'acescene' }); }
        fxRecord('portal', { method, code, via: 'acescene' });
        fxRecord('cutin', { code, via: 'acescene' });
        fxAceRecent = { code, con, until: fxTimeMs + 8000 };
        consumedArr.add(ar.key);
        continue;
      }
      // scene busy (another ace is presenting): fall through to
      // the normal treatment below.
    }
    if (method === 'fusion' || method === 'xyz') {
      const mats = matDepsOf(con);
      for (const m of mats) { consumedDep.add(m.key); fxConverge(m.key, ar.key); fxRecord('converge', { code: m.entry.code }); }
      fxPortal(ar.key, method, 640); // V4-5: glow folded in
      fxRecord('portal', { method, code });
      consumedArr.add(ar.key);
      continue;
    }
    if (method === 'synchro') {
      // Proposal S: a synchro gets its own scene (materials light,
      // levels accumulate, the stone ring closes) instead of the
      // generic portal — but ONLY when every material's level can
      // be read. Otherwise fall through to the generic portal below
      // and let the materials fly individually: the presentation
      // never invents a level it could not read.
      const mats = matDepsOf(con);
      const info = fxSynchroInfo(mats.map(m => ({ key: m.key, code: m.entry.code })));
      const sc = info ? fxSynchroSceneV3({ code, key: ar.key, con, info }) : null;
      if (sc) {
        for (const m of mats) { consumedDep.add(m.key); fxRecord('converge', { code: m.entry.code, via: 'synchro' }); }
        fxRecord('synchro', { code, total: info.total, tunerCodes: info.tunerCodes });
        consumedArr.add(ar.key);
        continue;
      }
    }
    if (isNormal || isSetMon) {
      // fx-ui round: a summon / set OUT OF THE HAND flies hand ->
      // zone — the physical tell every other movement in the game
      // already had (the old "grammar asymmetry" left the plainest
      // play in the game teleporting). The flight and the callout
      // share one booked beat: the card leaves the hand as its
      // presentation opens and lands into the callout's settle.
      const fromHand = fxHandOrigin(con, code, prev, cur);
      if (fromHand) {
        const bStart = fxBookBeat(con !== HP ? 960 : 740);
        const bDelay = Math.max(0, bStart - fxTimeMs);
        const fromPt = fxHandFromPt(con, code, handPt(con)), toPt = ptOf(ar.key);
        if (fromPt && toPt) { fxFly(isNormal ? code : null, !isNormal, fromPt, toPt, toPt.w - 2, toPt.h - 24, 400, bDelay, deckKeyOfSeat(con), fxChipVia(fromPt, toPt.w - 2, toPt.h - 24)); fxRecord('flight', { to: 'field', from: 'hand', code }); }
        fxRecord('place', { how: isNormal ? 'summon' : 'set', code });
        if (isNormal && (ar.entry.pos & E.POS_FACEUP) !== 0) {
          fxSummonCallout(ar.key, code, con, ar.entry.pos, bStart + 180);
          fxRecord('summoncall', { code, how: 'summon', con });
        }
      } else {
        fxPuff(ar.key); fxRecord('place', { how: isNormal ? 'summon' : 'set', code });
        if (isNormal && (ar.entry.pos & E.POS_FACEUP) !== 0) { // FX coverage: the plainest summon in the game was the one with no card presentation at all
          fxSummonCallout(ar.key, code, con, ar.entry.pos);
          fxRecord('summoncall', { code, how: 'summon', con });
        }
      }
      // Round B (B10): an advance (tribute) summon's tributes leave the
      // way fusion/Xyz materials do — they glow and converge into the
      // summon point instead of flying to the graveyard — and the
      // arrival light is a touch stronger. No seniority ceremony.
      const lv = code != null && cardData(code) ? cardData(code).level : 0;
      if (lv >= 5) {
        const mats = matDepsOf(con);
        for (const m of mats) { consumedDep.add(m.key); fxConverge(m.key, ar.key); fxRecord('converge', { code: m.entry.code, how: 'tribute' }); }
        fxZoneGlow(ar.key, 850);
        fxRecord('advance', { code, level: lv });
      }
      consumedArr.add(ar.key); continue;
    }
    // other special summons (from hand / deck / extra): zone glows first
    if (fxHandOrigin(con, code, prev, cur)) {
      // fx-ui round: out of the hand, the card itself travels —
      // flight, then the portal births it, then the callout names
      // it, all on one booked beat.
      const bStart = fxBookBeat(con !== HP ? 1040 : 820);
      const bDelay = Math.max(0, bStart - fxTimeMs);
      const fromPt = fxHandFromPt(con, code, handPt(con)), toPt = ptOf(ar.key);
      const faceDown = (ar.entry.pos & E.POS_FACEUP) === 0;
      if (fromPt && toPt) { fxFly(faceDown ? null : code, faceDown, fromPt, toPt, toPt.w - 2, toPt.h - 24, 380, bDelay, deckKeyOfSeat(con), fxChipVia(fromPt, toPt.w - 2, toPt.h - 24)); fxRecord('flight', { to: 'field', from: 'hand', code }); }
      fxPortal(ar.key, method, 600, bStart + 150);
      fxRecord('portal', { method, code });
      if (!faceDown) {
        fxSummonCallout(ar.key, code, con, ar.entry.pos, bStart + 330);
        fxRecord('summoncall', { code, how: 'spsummon', con });
      }
    } else {
      fxPortal(ar.key, method, 600); // V4-5: glow folded in
      fxRecord('portal', { method, code });
      if ((ar.entry.pos & E.POS_FACEUP) !== 0) { // FX coverage: the portal lights the zone; the callout names the card (never for a face-down arrival — not public yet)
        fxSummonCallout(ar.key, code, con, ar.entry.pos);
        fxRecord('summoncall', { code, how: 'spsummon', con });
      }
    }
    consumedArr.add(ar.key);
  }
  // arrivals on the spell/trap zone (sets): a small placement beat
  for (const ar of arrived) {
    if (consumedArr.has(ar.key)) continue;
    if (ar.key.split(':').map(Number)[1] === E.LOC.SZONE) {
      // fx-ui round: a set out of the hand flies face-down to its
      // zone like everything else; a set arriving from elsewhere
      // (deck / grave) keeps the placement beat.
      if (fxHandOrigin(ar.key.split(':').map(Number)[0], ar.entry.code, prev, cur)) {
        const con2 = ar.key.split(':').map(Number)[0];
        const fromPt = fxHandFromPt(con2, ar.entry.code, handPt(con2)), toPt = ptOf(ar.key);
        if (fromPt && toPt) { fxFly(null, true, fromPt, toPt, toPt.w - 2, toPt.h - 24, 380, 0, deckKeyOfSeat(con2), fxChipVia(fromPt, toPt.w - 2, toPt.h - 24)); fxRecord('flight', { to: 'field', from: 'hand', code: ar.entry.code }); }
        fxRecord('place', { how: 'set', code: ar.entry.code });
      } else { fxPuff(ar.key); fxRecord('place', { how: 'set', code: ar.entry.code }); }
      consumedArr.add(ar.key);
    }
  }
  // remaining departures fly / vanish by destination
  for (const dep of fieldDeps) {
    if (consumedDep.has(dep.key)) continue;
    consumedDep.add(dep.key);
    const [con] = dep.key.split(':').map(Number);
    const fromPt = ptOf(dep.key);
    const faceDown = (dep.entry.pos & E.POS_FACEUP) === 0;
    const dest = destOfDep(dep);
    if (dest === 'grave' || dest === 'removed' || dest === 'extra') {
      const toPt = pilePt(con, dest);
      fxRecord('flight', { to: dest, code: dep.entry.code }); // intent is recorded even if a rect is momentarily unreadable; the ghost spawns when geometry exists (always, post-render)
      // layout-fix J3: EVERY departure from the field to a public
      // pile is announced large — either seat, either turn. A card
      // that reaches the graveyard is public there, so sending
      // names it even if it lay face-down; a card banished
      // face-down or returned to hand/deck keeps its identity
      // hidden and is announced as a set card. (K5 below widens
      // the naming to every movement and groups it.)
      // layout-fix3 K5: the J3 per-card notices here are replaced
      // by move registrations — the grouped emission at the end
      // of the batch names EVERY card that moved (spells/traps
      // included; the old monsters-only grave rule and the
      // summon-batch exclusion are gone, per the user's "all
      // movements" decision). The one exclusion kept: a card
      // destroyed this batch is named by the destroy notice
      // below, not again as a grave arrival.
      if (dest === 'removed') {
        if (dep.entry.code != null) removedFlown[con].push(dep.entry.code);
        noteMove(con, 'field', 'removed', faceDown ? null : dep.entry.code, faceDown);
      } else if (dest === 'extra') {
        if (!faceDown && dep.entry.code != null) noteMove(con, 'field', 'extra', dep.entry.code, false);
        else if (faceDown) noteMove(con, 'field', 'extra', null, true);
      } else if (dest === 'grave') {
        if (dep.entry.code != null &&
            !evs.some(e => e.kind === 'destroy' && e.code === dep.entry.code && e.con === con))
          noteMove(con, 'field', 'grave', dep.entry.code, false);
      }
      if (dest === 'grave' && dep.entry.code != null) graveFlown[con].push(dep.entry.code); // I(1): already flown — the deck-origin pass must not fly it again
      if (fromPt && toPt) fxFly(dep.entry.code, faceDown, fromPt, toPt, fromPt.w - 2, fromPt.h - 24, undefined, undefined, deckKeyOfSeat(con));
      pileLand(con, dest);
    } else if (cur.handLen[con] > prev.handLen[con]) { // bounced to a hand
      const toPt = handPt(con);
      fxRecord('flight', { to: 'hand', code: dep.entry.code });
      // layout-fix J3 -> K5: a bounce is a movement (named only
      // when the card lay face-up — a set card returns unrevealed).
      noteMove(con, 'field', 'hand', faceDown ? null : dep.entry.code, faceDown);
      if (fromPt && toPt) fxFly(dep.entry.code, faceDown, fromPt, toPt, fromPt.w - 2, fromPt.h - 24, undefined, undefined, deckKeyOfSeat(con));
    } else if (cur.deck[con] > prev.deck[con]) { // returned to the deck: vanishes in place
      fxVanish(dep.key, dep.entry.code, faceDown);
      fxRecord('vanish', { to: 'deck', code: dep.entry.code });
      // layout-fix J3 -> K5: a return to the deck is a movement too.
      noteMove(con, 'field', 'deck', faceDown ? null : dep.entry.code, faceDown);
      pileLand(con, 'deck');
    } else { // token / material / untracked: a quiet fade
      fxVanish(dep.key, dep.entry.code, faceDown);
      fxRecord('vanish', { to: 'gone', code: dep.entry.code });
      // layout-fix3 K5: materials and tokens leave the field too —
      // the emission labels a gone-group in a summon batch as
      // エクシーズ素材 (see fxEmitMoveNotes).
      if (dep.entry.code != null) noteMove(con, 'field', 'gone', faceDown ? null : dep.entry.code, faceDown);
    }
  }
  // destroy events: white flash at the zone the card occupied.
  // V3 stage 2: if this batch's attack scene targets that zone, the
  // scene owns the white peak (timed to the blow at its t=350) — an
  // immediate flash here would double it into a strobe.
  const atkTargetKeys = new Set(fxAttackKeys(evs, state).map(x => x.tKey).filter(Boolean));
  for (const ev of evs) {
    if (ev.kind !== 'destroy') continue;
    const dep = departed.find(d => d.entry.code === ev.code && d.key.split(':').map(Number)[0] === ev.con);
    if (dep) {
      const viaScene = atkTargetKeys.has(dep.key);
      if (viaScene) fxRecord('destroyflash', { code: ev.code, via: 'scene' });
      else { fxWhiteFlash(dep.key); fxRecord('destroyflash', { code: ev.code }); }
      // Redesign C (proto 案3): the result chip is for BATTLE
      // destruction only — the destroy event's battle flag
      // (engine: reason & 0x20), or a destruction this batch's
      // attack scene owns (its target zone). Effect destruction
      // (battle flag clear, no attack scene) gets NO chip: its
      // grammar stays the white flash + flight above.
      if (ev.battle || viaScene) {
        fxResultChip(dep.key, ev.code);
        fxRecord('resultchip', { code: ev.code, key: dep.key, battle: !!ev.battle, via: viaScene ? 'scene' : 'battle' });
      }
      // layout redesign (user principle) + layout-fix J3: an
      // EFFECT destruction is presented large and floating for
      // its reading time (see fxNotice) — now for EITHER seat on
      // EITHER turn, face-up or set: the old gate (my face-up
      // card on the opponent's turn only) is what let a
      // battle-phase field-spell destruction of my set-up
      // monster pass in silence whenever the timing fell
      // outside it. Destruction reveals the card in the
      // graveyard, so a set card is named as what it was.
      // Battle destruction keeps its own grammar (attack line +
      // result chip), as before.
      if (!ev.battle && !viaScene && dep.entry.code != null) {
        const fd = (dep.entry.pos & E.POS_FACEUP) === 0;
        // BU-71: when this batch's classification record for the
        // move names a reason the generic '効果で破壊' would
        // misstate — a negated summon is not the effect
        // destruction of a summoned monster, and a lost-target /
        // rule destruction is not an effect destruction either —
        // the large notice names THAT reason. The card is in the
        // graveyard now, so naming it stays inside the current
        // publicity rules (this notice already names set cards).
        const mcEv = (evs || []).find(e => e.kind === 'movecls' && e.con === ev.con && e.code === ev.code &&
          e.from === 'field' && e.to === 'grave' && !fxMcUsed.has(e) &&
          (e.cls === 'R1' || e.cls === 'R2' || e.cls === 'R4' || e.cls === 'R8' || e.cls === 'R9'));
        const seatD = ev.con === HP ? '自分の' : '相手の';
        const nmD = '《' + cardName(ev.code) + '》';
        if (mcEv) {
          fxMcUsed.add(mcEv);
          if (mcEv.cls === 'R1') fxNotice(seatD + nmD + 'の召喚が無効化され、破壊された', '召喚無効で破壊');
          else if (mcEv.cls === 'R2') fxNotice(seatD + nmD + 'の発動が無効化され、破壊された', '発動無効で破壊');
          else if (mcEv.cls === 'R4') fxNotice(seatD + nmD + 'の効果が無効化され、破壊された', '効果無効で破壊');
          else if (mcEv.cls === 'R8') fxNotice(seatD + nmD + 'が対象を失って破壊された', '対象を失い破壊');
          else fxNotice(seatD + nmD + 'が破壊された', fd ? 'ルール処理で破壊｜セットカード' : 'ルール処理で破壊');
        } else {
          fxNotice(seatD + nmD + 'が破壊された',
            fd ? '効果で破壊｜セットカード' : '効果で破壊');
        }
      }
    }
  }
  // ---- flip summons (FX coverage): the flip itself is animated by
  // the changed-diff below (round B); the callout names the card —
  // a flip summon is a summon, and every summon presents its card.
  for (const ev of evs) {
    if (ev.kind !== 'flipsummon' || ev.code == null) continue;
    for (const key of Object.keys(cur.z)) {
      const ze = cur.z[key], parts = key.split(':').map(Number);
      if (ze && ze.code === ev.code && parts[0] === ev.con && parts[1] === E.LOC.MZONE) {
        if ((ze.pos & E.POS_FACEUP) !== 0) {
          fxSummonCallout(key, ev.code, ev.con, ze.pos);
          fxRecord('summoncall', { code: ev.code, how: 'flipsummon', con: ev.con });
        }
        break;
      }
    }
  }
  // ---- in-place changes: xyz detach / attach, stat changes, flips (round B hook)
  for (const ch of changed) {
    const [con, loc] = ch.key.split(':').map(Number);
    if (loc !== E.LOC.MZONE) { fxRoundBChanged(ch, evs, prev, cur); continue; }
    if (ch.before.code === ch.after.code) {
      if ((ch.after.mats || 0) < (ch.before.mats || 0)) { fxPeel(ch.key); fxRecord('peel', { code: ch.after.code }); }
      else if ((ch.after.mats || 0) > (ch.before.mats || 0)) { fxZoneGlow(ch.key, 450); fxRecord('attach', { code: ch.after.code }); }
      // layout-fix J3: my face-up monster flipped face-down on the
      // opponent's turn (the Book of Moon class) is a result, not a
      // detail — announce it like the other departures instead of
      // letting the player discover a face-down card later.
      if (con === HP && ch.after.code != null && state.turnPlayer !== HP &&
          (ch.before.pos & E.POS_FACEUP) !== 0 && (ch.after.pos & E.POS_FACEUP) === 0) {
        fxNotice('自分の《' + cardName(ch.after.code) + '》が裏側守備表示になった', '効果で表示変更');
        fxRecord('flipnotice', { code: ch.after.code });
      }
      if (ch.before.atk != null && ch.after.atk != null && (ch.before.atk !== ch.after.atk || ch.before.def !== ch.after.def)) {
        fxStripFlash(ch.key);
        fxRecord('statflash', { code: ch.after.code });
      }
    }
    fxRoundBChanged(ch, evs, prev, cur);
  }
  // ---- hand movements (own hand: identities known)
  const myD = fxBagDiff(prev.myHand, cur.myHand);
  for (const code of myD.added) {
    let fromPt = null, fromKind = null;
    if (graveD[HP].removed.includes(code)) { fromPt = pilePt(HP, 'grave'); fromKind = 'grave'; }
    else if (remD[HP].removed.includes(code)) { fromPt = pilePt(HP, 'removed'); fromKind = 'removed'; }
    else if (extraD[HP].removed.includes(code)) { fromPt = pilePt(HP, 'extra'); fromKind = 'extra'; }
    else if (cur.deck[HP] < prev.deck[HP]) { fromPt = pilePt(HP, 'deck'); fromKind = 'deck'; }
    const toPt = handPt(HP);
    if (fromKind) { fxRecord('flight', { to: 'hand', from: fromKind, code }); noteMove(HP, fromKind, 'hand', code, false); } // K5: draws / searches / salvages are movements
    if (fromPt && toPt) fxFly(code, false, fromPt, toPt, 44, 58, undefined, undefined, deckKeyOfSeat(HP));
  }
  for (const code of myD.removed) {
    // placed on the field? the arrival/puff already tells it — no flight (grammar asymmetry)
    const placed = arrived.some(a => a.entry.code === code);
    if (placed) continue;
    const fromRect = fxHandRects.find(r => r.code === code);
    const fromPt = fromRect || handPt(HP);
    if (graveD[HP].added.includes(code)) { const toPt = pilePt(HP, 'grave'); fxRecord('flight', { to: 'grave', from: 'hand', code }); graveFlown[HP].push(code); noteMove(HP, 'hand', 'grave', code, false); if (fromPt && toPt) fxFly(code, false, fromPt, toPt, 44, 58, undefined, undefined, deckKeyOfSeat(HP)); pileLand(HP, 'grave'); }
    else if (remD[HP].added.includes(code)) { const toPt = pilePt(HP, 'removed'); fxRecord('flight', { to: 'removed', from: 'hand', code }); removedFlown[HP].push(code); noteMove(HP, 'hand', 'removed', code, false); if (fromPt && toPt) fxFly(code, false, fromPt, toPt, 44, 58, undefined, undefined, deckKeyOfSeat(HP)); pileLand(HP, 'removed'); }
    else if (cur.deck[HP] > prev.deck[HP]) { if (fromRect) { const layer = fxLayerEl(); const d = fxPlaceGhost(code, false, fromRect, fromRect.w - 2, fromRect.h - 2, deckKeyOfSeat(HP)); if (d) { fxAnim(d, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.55)', opacity: 0 }], { duration: 320, easing: 'ease-in' }); fxKill(d, 360); } } fxRecord('vanish', { to: 'deck', from: 'hand', code }); noteMove(HP, 'hand', 'deck', code, false); pileLand(HP, 'deck'); }
  }
  // opponent hand count changes: draws fly in as card backs
  const opp = 1 - HP;
  if (cur.handLen[opp] > prev.handLen[opp] && cur.deck[opp] < prev.deck[opp]) {
    const fromPt = pilePt(opp, 'deck'), toPt = handPt(opp);
    fxRecord('flight', { to: 'opphand', from: 'deck' });
    // K5: the opponent's draw/search is a movement too — the
    // identity is hidden information, so it registers anonymous
    // (the emission words it as a count, never a name).
    for (let i = 0; i < Math.min(5, cur.handLen[opp] - prev.handLen[opp]); i++) noteMove(opp, 'deck', 'hand', null, false);
    // fix9396d-1115 (BU-106): the draw ghost used to fly
    // straight from the deck pile to the hand chip — across the
    // header, over the logline (probe-fix9396d pre: up to
    // 1,236 px2, every opponent draw; the re-verification saw
    // the card-back icon hide 「ロー」 of 「相手：1枚ドロー」).
    // The ghost now starts below the header (its top edge sits
    // 2px under the header's live bottom — a notice grows it,
    // so the bottom is read live) and bends at the chip's x:
    // drop below the header, slide across, rise to the chip.
    // The rise runs at the chip's x, right of the logline's
    // right edge, so the logline (and the notice band, which
    // shares its column) is never under the ghost.
    if (fromPt && toPt) {
      const hb = document.getElementById('header');
      const hbR = hb ? fxRel(hb) : null;
      const hbBottom = hbR ? hbR.y + hbR.h : 0;
      const belowY = Math.max(fromPt.cy + 26, hbBottom + 28); // 26 = half the ghost's 52px height
      const startPt = { cx: fromPt.cx, cy: belowY, w: fromPt.w, h: fromPt.h };
      fxFly(null, true, startPt, toPt, 40, 52, undefined, undefined, undefined, { cx: toPt.cx, cy: belowY });
    }
  }
  // ---- deck -> grave (redesign I(1)): cards an effect sends
  // straight from the deck to the graveyard (《おろかな副葬》's
  // resolution, mills, ...) previously only ticked the grave
  // counter — nothing flew, so "what fell" could not be followed.
  // Deck-origin candidates are what is LEFT of graveD[p].added
  // after subtracting (as a multiset, one occurrence per flight)
  // every code that already flew to that grave in this batch from
  // the field or the hand (graveFlown, filled above). A candidate
  // flies ONLY when the deck actually shrank, and never more
  // cards than the deck shrank by — the count/code cross-check
  // that keeps a hand discard (deck unchanged) or an unrelated
  // grave arrival from ever being re-flown as a deck card.
  // DEVIATION from proposals-rest item I, deliberate and decided:
  // the proposal's wording has a face-DOWN (card-back) ghost fly,
  // but the decided behaviour is a face-UP ghost. The graveyard
  // is public information and the point of this item is that the
  // player can follow WHAT fell — a back would hide exactly that.
  // Multiple cards falling together stagger by 110 ms per card
  // (the fxFly delay above), in grave-arrival order.
  // Scope: grave only — deck -> removed / hand / field are not
  // covered here (draws/searches already have their own grammar).
  for (let p = 0; p < 2; p++) {
    const deckDrop = prev.deck[p] - cur.deck[p];
    if (deckDrop <= 0) continue;
    const residual = graveD[p].added.slice();
    for (const flown of graveFlown[p]) {
      const i = residual.indexOf(flown);
      if (i >= 0) residual.splice(i, 1);
    }
    if (!residual.length) continue;
    const n = Math.min(residual.length, deckDrop);
    const fromPt = pilePt(p, 'deck'), toPt = pilePt(p, 'grave');
    for (let i = 0; i < n; i++) {
      const code = residual[i];
      fxRecord('flight', { to: 'grave', from: 'deck', code }); // from:'deck' is the deck-origin marker (same `from` convention as the hand flights)
      noteMove(p, 'deck', 'grave', code, false); // K5: a mill names every card that fell
      if (fromPt && toPt) fxFly(code, false, fromPt, toPt, 44, 58, 430, i * 110, deckKeyOfSeat(p));
    }
    if (n > 0) pileLand(p, 'grave');
  }
  // layout-fix3 K5: deck -> removed (a mill/send redirected to the
  // banish pile, e.g. under a Macro Cosmos-class effect) — the
  // notice half of the deck-origin accounting above; no flight
  // grammar exists for this pair, the notice is the presentation.
  for (let p = 0; p < 2; p++) {
    const deckDrop = prev.deck[p] - cur.deck[p];
    if (deckDrop <= 0) continue;
    const residual = remD[p].added.slice();
    for (const flown of removedFlown[p]) { const i = residual.indexOf(flown); if (i >= 0) residual.splice(i, 1); }
    if (!residual.length) continue;
    const n = Math.min(residual.length, deckDrop);
    for (let i = 0; i < n; i++) noteMove(p, 'deck', 'removed', residual[i], false);
  }
  // ---- public pile departures (fx-ui round): cards leaving the
  // graveyard / removed pile for the OTHER public pile or back to
  // the deck — Mudora/Keldo banishing themselves as a cost, their
  // returns shuffling cards into the deck, grave banishes — only
  // ticked the pile counters until now: the movement itself was
  // invisible, the same hole redesign I(1) closed for deck ->
  // grave. Both piles are public, so ghosts are face-up. Matching
  // is by multiset against the destination pile's arrivals, with
  // the arrivals this batch already presented (revivals, own-hand
  // salvage) subtracted first, and deck returns count-capped by
  // the deck's actual growth — the I(1) cross-check discipline.
  for (const srcKind of ['grave', 'removed']) {
    const srcD = srcKind === 'grave' ? graveD : remD;
    const otherKind = srcKind === 'grave' ? 'removed' : 'grave';
    const otherD = srcKind === 'grave' ? remD : graveD;
    for (let p = 0; p < 2; p++) {
      if (!srcD[p].removed.length) continue;
      const left = srcD[p].removed.slice();
      const subtract = (code) => { const i = left.indexOf(code); if (i >= 0) left.splice(i, 1); };
      for (const ar of arrived) { // revivals / returns to the field already presented by the arrival pass
        const [acon] = ar.key.split(':').map(Number);
        if (acon === p && ar.entry.code != null) subtract(ar.entry.code);
      }
      if (p === HP) for (const code of myD.added) subtract(code); // own salvage already flew in the hand pass
      if (!left.length) continue;
      const fromPt = pilePt(p, srcKind);
      let n = 0;
      const toOther = [];
      for (const code of otherD[p].added.slice()) { const i = left.indexOf(code); if (i >= 0) { toOther.push(code); left.splice(i, 1); } }
      const toPtOther = pilePt(p, otherKind);
      for (const code of toOther) {
        fxRecord('flight', { to: otherKind, from: srcKind, code });
        noteMove(p, srcKind, otherKind, code, false); // K5
        if (fromPt && toPtOther) fxFly(code, false, fromPt, toPtOther, 44, 58, 430, n++ * 110, deckKeyOfSeat(p));
      }
      if (toOther.length) pileLand(p, otherKind);
      const deckGrowth = Math.max(0, cur.deck[p] - prev.deck[p]);
      const toDeck = left.splice(0, Math.min(left.length, deckGrowth));
      const toPtDeck = pilePt(p, 'deck');
      for (const code of toDeck) {
        fxRecord('flight', { to: 'deck', from: srcKind, code });
        noteMove(p, srcKind, 'deck', code, false); // K5
        if (fromPt && toPtDeck) fxFly(code, false, fromPt, toPtDeck, 44, 58, 430, n++ * 110, deckKeyOfSeat(p));
      }
      if (toDeck.length) pileLand(p, 'deck');
      // layout-fix3 K5: what is left of the source pile's
      // departures and matches a hand gain is a salvage (for the
      // opponent this hook is the only naming route — their hand
      // identities are hidden, but the card LEFT a public pile).
      const handGain = Math.max(0, cur.handLen[p] - prev.handLen[p]);
      if (left.length && handGain > 0) {
        const toHand = left.splice(0, Math.min(left.length, handGain));
        for (const code of toHand) noteMove(p, srcKind, 'hand', code, false);
      }
    }
  }
  // layout-fix3 K5: leftover pile arrivals no pass claimed — a
  // detached Xyz material reaching the graveyard is the standing
  // case (its source is the overlay, which no bag tracks), an
  // Extra-Deck card sent straight to a pile is the other. The
  // moved card and its destination are certain from the bags;
  // the source label follows the evidence available (a mats
  // decrease this batch, or a matching Extra departure).
  for (let p = 0; p < 2; p++) {
    const notedCount = (to) => { const m = new Map(); for (const n of moveNotes) if (n.con === p && n.to === to && n.code != null) m.set(n.code, (m.get(n.code) || 0) + 1); return m; };
    const detached = changed.some(ch => { const [c0, l0] = ch.key.split(':').map(Number); return c0 === p && l0 === E.LOC.MZONE && (ch.after.mats || 0) < (ch.before.mats || 0); });
    // layout-fix4 L3: the opponent's hand is count-only (identities
    // hidden), so a hand departure reaching a pile has no pass of
    // its own — this leftover loop is the only naming route. The
    // evidence order is field (a recorded departure) -> hand (the
    // hand shrank this batch, capped at the shrinkage minus moves
    // already noted from the hand) -> extra (a matching Extra
    // departure) -> overlay (only when a mats decrease was actually
    // recorded this batch). With no evidence at all the card is
    // COUNTED (moveleft), never guessed at — the round-3 fallback
    // printed 'overlay' on no evidence at all, which is how an
    // opponent's hand discard was announced as "エクシーズ素材→
    // 墓地". Residual limit: a batch holding BOTH a detach and a
    // hand discard to the same pile cannot tell the two cards
    // apart by code (the mirror holds no overlay-unit codes), so
    // the loop's arrival order decides which gets which label.
    const handShrink = Math.max(0, (prev.handLen[p] || 0) - (cur.handLen[p] || 0));
    const notedFromHand = () => moveNotes.filter(n => n.con === p && n.from === 'hand').length;
    const gc = notedCount('grave');
    for (const code of graveD[p].added) {
      if ((gc.get(code) || 0) > 0) { gc.set(code, gc.get(code) - 1); continue; }
      const fromField = departed.some(d => d.entry.code === code && d.key.split(':').map(Number)[0] === p);
      if (fromField) noteMove(p, 'field', 'grave', code, false);
      else if (notedFromHand() < handShrink) noteMove(p, 'hand', 'grave', code, false);
      else if (extraD[p].removed.includes(code)) noteMove(p, 'extra', 'grave', code, false);
      else if (detached) noteMove(p, 'overlay', 'grave', code, false);
      else fxRecord('moveleft', { to: 'grave', code, con: p });
    }
    const rc = notedCount('removed');
    for (const code of remD[p].added) {
      if ((rc.get(code) || 0) > 0) { rc.set(code, rc.get(code) - 1); continue; }
      if (extraD[p].removed.includes(code)) noteMove(p, 'extra', 'removed', code, false);
      else if (notedFromHand() < handShrink) noteMove(p, 'hand', 'removed', code, false);
      else fxRecord('moveleft', { to: 'removed', code, con: p }); // counted, not silently dropped (see design record)
    }
  }
  // layout-fix3 K5: attack declarations are notices too — the
  // attacker and the target (the engine event now carries both).
  for (const ev of evs) {
    if (ev.kind !== 'attack' || ev.code == null) continue;
    const seat = ev.con === HP ? '' : '相手の';
    if (ev.direct || !ev.target) fxNotice(seat + '《' + cardName(ev.code) + '》が直接攻撃', '攻撃宣言', true);
    else fxNotice(seat + '《' + cardName(ev.code) + '》が《' + cardName(ev.target) + '》に攻撃', '攻撃宣言', true);
  }
  // layout-fix3 K5: the grouped movement emission for this batch.
  fxEmitMoveNotes(moveNotes, evs);
  // ---- pile count ticks where no flight already landed
  for (let p = 0; p < 2; p++) {
    if (graveD[p].added.length || graveD[p].removed.length) pileLand(p, 'grave');
    if (remD[p].added.length || remD[p].removed.length) pileLand(p, 'removed');
    if (extraD[p].added.length || extraD[p].removed.length) pileLand(p, 'extra');
    if (cur.deck[p] !== prev.deck[p]) pileLand(p, 'deck');
  }
  // ---- hand reflow (FLIP): surviving cards slide to their new spots
  if (fxHandRects.length) {
    const used = new Array(fxHandRects.length).fill(false);
    document.querySelectorAll('#hand .hcard').forEach(el => {
      const code = el.dataset.code != null ? +el.dataset.code : null;
      if (code == null) return;
      const i = fxHandRects.findIndex((r, j) => !used[j] && r.code === code);
      if (i < 0) return;
      used[i] = true;
      const now = fxRel(el), dx = fxHandRects[i].cx - now.cx, dy = fxHandRects[i].cy - now.cy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        fxAnim(el, [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'translate(0px,0px)' }], { duration: 280, easing: 'ease-out' });
        fxRecord('reflow', { code });
      }
    });
  }
  fxRoundBEvents(evs, prev, cur, { arrived, departed, changed, state });
}
// ------------------------------------------------------------ FX round B
// Settings (B11): presentation toggles, persisted best-effort. They
// only ever change how prompts/effects are PRESENTED — never the
// legal answers the core offers: chain 'off' answers pass (i32 -1),
// which SELECT_CHAIN always accepts; chain 'on' merely un-hides
// candidates the player had dismissed earlier in the duel.
const fxSettings = { cutin: true, resp: 'auto', notice: true }; // resp: 'auto' | 'on' | 'off'; notice: layout-fix3 K5 event notices (default ON, user decision)
try {
  const savedFx = JSON.parse(localStorage.getItem('v2fx') || 'null');
  if (savedFx) {
    if (typeof savedFx.cutin === 'boolean') fxSettings.cutin = savedFx.cutin;
    if (savedFx.resp === 'auto' || savedFx.resp === 'on' || savedFx.resp === 'off') fxSettings.resp = savedFx.resp;
    if (typeof savedFx.notice === 'boolean') fxSettings.notice = savedFx.notice;
  }
} catch (e) {}
function fxSaveSettings() { try { localStorage.setItem('v2fx', JSON.stringify(fxSettings)); } catch (e) {} }
// Ace cut-in roster (B6): the same boss class as the BGM key-card list
// (NOTES "BGM 3-stage") — the eight SUMMON-trigger key cards. The two
// key TRAPS (墓守の罠 / 現世と冥界の逆転) latch the BGM stage on
// ACTIVATION; a cut-in is a summon presentation with an ATK/DEF
// banner, and a trap has neither a summon nor ATK/DEF, so trap
// activations keep the chain/showcase presentation (see NOTES).
const FX_CUTIN_CODES = KEYCARD_CODES;
function fxPtOfKey(key) { const el = fxSlotEl(key); return el ? fxRel(el) : null; }
// ---- LP counter (B7): damage/recovery counts on the counter itself;
// a heal additionally floats a blue number (MD shows floats only there)
const fxLpShown = [null, null];   // per seat: the value the counter currently shows
const fxLpScenes = [null, null];  // per seat: active count scene (render defers to it)
function fxLpBusy(con) { return !!fxLpScenes[con] && !fxLpScenes[con].dead; }
function fxLpEl(con) { return con === HP ? $('myLp') : $('oppLp'); }
function fxLpPlate(con) { return con === HP ? $('myPlate') : $('oppPlate'); }
// BU-72: the ± numeral grammar — tiers by amount, shared by the
// damage numeral, the heal numeral and the SE choice. Damage
// shakes (a decaying horizontal oscillation: bigger = heavier,
// slower, longer — never vertical, the digits stay readable) and
// the plate itself takes a micro-shake at 0.35x the amplitude.
function fxDmgTier(amount) { return amount >= 1500 ? 3 : amount >= 500 ? 2 : 1; }
const FX_NUM_SIZE = { 1: 22, 2: 28, 3: 36 };
const FX_SHAKE = { 1: { a: 3, f: 18, tau: 90, dur: 260 }, 2: { a: 5, f: 16, tau: 120, dur: 340 }, 3: { a: 8, f: 14, tau: 160, dur: 460 } };
function fxShakeX(tier, t) {
  const s = FX_SHAKE[tier];
  if (t < 0 || t > s.dur) return 0;
  return s.a * Math.sin(2 * Math.PI * s.f * t / 1000) * Math.exp(-t / s.tau);
}
function fxRenderDmgNum(numEl, plate, tier, nt) {
  if (nt < 0) { numEl.style.opacity = '0'; return; }
  const life = tier === 3 ? 720 : 620;
  if (nt >= life) { numEl.style.opacity = '0'; if (plate) plate.style.transform = ''; return; }
  const fadeStart = tier === 3 ? 540 : 460, fadeEnd = tier === 3 ? 700 : 600;
  let op = Math.min(1, nt / 40);
  if (nt > fadeStart) op = Math.min(op, Math.max(0, 1 - (nt - fadeStart) / (fadeEnd - fadeStart)));
  numEl.style.opacity = String(Math.max(0, op));
  const s = 1.45 - 0.45 * FXE.settle(fxSeg(nt, 0, 130));
  const sh = fxShakeX(tier, nt);
  numEl.style.transform = 'translate(-100%,-50%) translateX(' + sh.toFixed(2) + 'px) scale(' + s.toFixed(3) + ')';
  if (plate) plate.style.transform = sh !== 0 ? 'translateX(' + (sh * 0.35).toFixed(2) + 'px)' : '';
  // the white-hot ramp: white for 35 ms, #ffc9c2 to 70 ms, then red
  const hstep = nt < 35 ? 0 : nt < 70 ? 1 : 2;
  if (numEl._hs !== hstep) { numEl._hs = hstep; numEl.style.color = hstep === 0 ? '#ffffff' : hstep === 1 ? '#ffc9c2' : '#ff5348'; }
}
function fxRenderHealNum(numEl, nt) {
  // the reversed grammar: no shake — a soft swell (0.85 -> 1.06 ->
  // 1.0) while rising 12px over 700 ms, gone at 900 ms (about
  // 1.4x the damage numeral's tempo).
  if (nt < 0 || nt >= 900) { numEl.style.opacity = '0'; return; }
  let op = Math.min(1, nt / 60);
  if (nt > 700) op = Math.min(op, Math.max(0, 1 - (nt - 700) / 180));
  numEl.style.opacity = String(Math.max(0, op));
  let s;
  if (nt < 300) s = 0.85 + 0.21 * FXE.outCubic(Math.min(1, nt / 300));
  else s = 1.06 - 0.06 * FXE.outCubic(Math.min(1, (nt - 300) / 200));
  const rise = -12 * FXE.outCubic(Math.min(1, nt / 700));
  numEl.style.transform = 'translate(-100%,-50%) translateY(' + rise.toFixed(2) + 'px) scale(' + s.toFixed(3) + ')';
  const col = nt < 60 ? '#eafff0' : '#6fe38c';
  if (numEl._hc !== col) { numEl._hc = col; numEl.style.color = col; }
}
// V3 stage 2: the count runs on the shared FX clock (600 ms,
// easeOutCubic — proposal L11), so it can be SCHEDULED. A scene
// that is superseded mid-count restarts from the value currently
// shown.
// BU-72 (2026-11-13): the count scene also carries the ± numeral
// (opts.num = {amount, heal}) on its own schedule (opts.numAtFx):
// for battle damage the numeral and the SE land on the attack
// scene's impact (t0+280) and the count follows 60 ms later —
// sound, numeral and shock on one point, the counter chasing.
// For effect damage and heals everything fires at the batch's
// presentation instant. The numeral is anchored to the PLATE
// (opts.num is passed only when the LP loop decided a numeral is
// presented: never for an LP cost — that stays the gold chip —
// and never while a finisher owns the seat).
// BU-77 round 2 (2026-11-14): the numeral is NO LONGER a
// passenger of the count scene — it floats on its own scene
// (fxFloatNum, below). A count scene is superseded by the next LP
// change to the same seat, and its cleanup used to delete the
// numeral with it: a battle numeral scheduled at its attack
// scene's beat-booked impact (up to ~1.6 s FX after the damage
// batch) was routinely deleted at opacity ~0 before it ever
// appeared — reproduced in a real browser: 1 of 6 battle numerals
// (maxOp 0.025, never red), killed 1 ms before its appearance
// time by the next damage. The numeral now lives its own life:
// it appears at its scheduled time and is removed only by its own
// expiry (a duel reset wipes the whole layer, so it never survives
// into the next duel). The count scene keeps only the counter.
function fxFloatNum(con, num, numDelay) {
  const plate = fxLpPlate(con);
  const layer = fxLayerEl(), r = plate ? fxRel(plate) : null;
  if (!layer || !r) return;
  const tier = fxDmgTier(num.amount);
  const numEl = document.createElement('div');
  numEl.className = 'fx ' + (num.heal ? 'fx3-healnum' : 'fx3-dmgnum') + ' fx3-num--t' + tier;
  numEl.textContent = (num.heal ? '+' : '−') + num.amount;
  numEl.style.fontSize = FX_NUM_SIZE[tier] + 'px';
  // BU-72 anchor (prototype-measured, both seats the same):
  // the numeral's RIGHT edge at the plate's right edge minus
  // 100px, its vertical centre on the plate's centre — it
  // stands in the empty field left of the LP digits, never on
  // the digits and never on the deck name (capped at 118px).
  numEl.style.left = (r.x + r.w - 100) + 'px';
  numEl.style.top = (r.y + r.h / 2) + 'px';
  numEl.style.opacity = '0';
  layer.appendChild(numEl);
  const numLife = num.heal ? 900 : (tier === 3 ? 720 : 620);
  const sc = fxAddScene({
    kind: num.heal ? 'healnum' : 'dmgnum', dur: numDelay + numLife,
    render(t) {
      const nt = t - numDelay;
      if (num.heal) fxRenderHealNum(numEl, nt);
      else fxRenderDmgNum(numEl, plate, tier, nt);
    },
    onDone() { numEl.remove(); if (plate) plate.style.transform = ''; },
  });
  sc.cleanup = () => { numEl.remove(); if (plate) plate.style.transform = ''; };
}
function fxLpCount(con, to, startAtFx, opts) {
  const el = fxLpEl(con); if (!el) return;
  // BU-133 (fix-bu133-1128): the engine keeps overkill LP (negative)
  // in the snapshot until the trailing MSG_WIN batch, and render()
  // already wrote it to the plate — the plate must never SHOW a
  // negative value. Clamp the DISPLAY target at 0 (the engine value,
  // the lpchange records and the overkill accounting stay raw; the
  // result screen already clamps the same way). MD stops the
  // counter at 0: a lethal count runs start -> 0, never below.
  to = Math.max(0, to);
  let start = fxLpShown[con];
  if (start != null && start < 0) { start = 0; fxLpShown[con] = 0; }
  // V3 stage 3: while a finisher scene owns this seat's counter
  // (its LP drain), no count scene is started for it
  if (fxLpScenes[con] && !fxLpScenes[con].dead && fxLpScenes[con].kind === 'finisher') return;
  if (fxLpScenes[con] && !fxLpScenes[con].dead) { const old = fxLpScenes[con]; old.dead = true; if (old.cleanup) old.cleanup(); }
  fxLpScenes[con] = null;
  if (start == null || start === to) { fxLpShown[con] = to; el.textContent = to; return; }
  // Redesign A / F1: pin the counter to the START value the moment
  // the scene is created. render() runs BEFORE fxProcess in
  // onUpdate and only defers to a count scene that already exists,
  // so by the time we get here the DOM already shows the batch's
  // FINAL value. Without this pin the final value is what the
  // player sees until the count starts, and the count then jumps
  // BACK to the start — a non-monotonic display (audit-fx F1).
  // Pinning synchronously at creation closes that window before
  // any paint can happen; the delay branch below then re-writes
  // the start value unconditionally on every frame.
  el.textContent = start;
  const delay = Math.max(0, (startAtFx != null ? startAtFx : fxTimeMs) - fxTimeMs);
  const num = opts && opts.num ? opts.num : null;
  const numDelay = Math.max(0, ((opts && opts.numAtFx != null) ? opts.numAtFx : fxTimeMs) - fxTimeMs);
  const isDmg = to < start;
  // BU-77 round 2: the numeral floats on its own scene now — the
  // count scene no longer owns it (see fxFloatNum), so a
  // superseding LP change cannot delete it before it appears.
  if (num && num.amount > 0) fxFloatNum(con, num, numDelay);
  let flashed = false;
  const sc = fxAddScene({
    kind: 'lpcount', dur: delay + 620,
    render(t) {
      const tt = t - delay;
      if (tt < 0) { fxLpShown[con] = start; el.textContent = start; } // F1: unconditional — in the delay window the DOM must hold the start value on EVERY frame, so no path (a stray render, a superseding batch) can flash the final value first
      else {
        if (!flashed) {
          flashed = true;
          const cls = isDmg ? 'lpflash' : 'lpflash-heal';
          el.classList.remove('lpflash', 'lpflash-heal'); void el.offsetWidth; el.classList.add(cls);
        }
        const u = Math.min(1, tt / 600);
        const v = Math.round(start + (to - start) * FXE.outCubic(u));
        if (v !== fxLpShown[con]) { fxLpShown[con] = v; el.textContent = v; }
      }
    },
    onDone() {
      fxLpShown[con] = to; el.textContent = to;
      el.classList.remove('lpflash', 'lpflash-heal');
      if (fxLpScenes[con] === sc) fxLpScenes[con] = null;
    },
  });
  sc.cleanup = () => { el.classList.remove('lpflash', 'lpflash-heal'); };
  fxLpScenes[con] = sc;
}
// BU-72: fxHealFloat is abolished — the heal numeral now rides
// the fxLpCount rise scene (fxRenderHealNum), one clock for the
// count, the numeral and the SE.
// ---- The LP-cost chip (redesign F, kept by BU-72). An LP cost
// (engine 'pay' event, MSG_PAY_LPCOST) gets an engraved gold chip
// at the LP plate — paid by choice — and NEVER the ± numeral
// grammar, so "paid" and "was dealt" never read the same. The
// chip lingers (residual light, ~2.4 s) while fxLpCount counts
// the counter monotonically underneath it.
// BU-149 (2026-12-09): the chip seats INSIDE its own plate, in
// the same empty field the damage numeral uses — right edge at the
// plate's right edge minus 100px, vertically centred — and its
// drift is clamped to the plate's slack, so it never crosses the
// plate's edge onto the other seat's LP digits. (The old seat
// anchored at the payer's digit element and drifted 6px down; for
// the upper plate that covered the lower seat's digits for the
// chip's whole life — run38 700 t=103. The redesign-A "downward
// never clips" rule assumed the space below the digits was free;
// below the upper plate's digits is the lower plate's digit row.)
// `stack` steps a second chip in the same batch LEFT, so stacked
// chips never overlap and never leave the plate. The chip also
// FOLLOWS its plate (scene render, BU-148 pattern): the band
// moves during the chip's 2.4 s life, and a statically seated
// chip strands in the other plate's empty field (live probe 620h
// ep2: the band moved 20px mid-chip, the chip ended 21.5px
// outside its own plate, reading as the other seat's payment).
// Animation is WAAPI transform/opacity only; all glow is static
// CSS paint.
function fxLpChip(con, chip, amount, stack) {
  const plate = fxLpPlate(con); if (!plate) return null;
  const r = fxRel(plate); if (!r) return null;
  const layer = fxLayerEl(); if (!layer) return null;
  const idx = stack || 0;
  const d = document.createElement('div');
  d.className = 'fx fx3-lpchip fx3-lpchip--' + chip + ' fx3-lpchip--inplate';
  d.dataset.direction = 'inplate';
  d.dataset.lpKind = chip;
  d.textContent = '−' + amount;
  const rightEdge = r.x + r.w - 100;
  d.style.left = rightEdge + 'px';
  d.style.top = (r.y + r.h / 2) + 'px';
  layer.appendChild(d);
  // keep the whole chip on screen: the LP plate hugs the screen
  // edge, so a wide chip centered on it bleeds off the side
  // (measured: a -1500 pay chip started at x=-7). Guarded so the
  // zero-geometry test environment skips the clamp.
  const appW = $('app').getBoundingClientRect().width, halfW = d.offsetWidth / 2;
  let cx = rightEdge - halfW - idx * (d.offsetWidth + 8);
  if (appW > 0 && halfW > 0) cx = Math.max(halfW + 2, Math.min(cx, appW - halfW - 2));
  d.style.left = cx + 'px';
  // BU-149 follow: the band moves during the chip's 2.4 s life
  // (BU-148: header reflow, field rows filling), and a statically
  // seated chip strands in the other plate's empty field — live
  // probe 620h ep2: the band moved 20px mid-chip and the chip
  // ended 21.5px outside its own plate, reading as the other
  // seat's payment. Re-seat from the live plate rect every frame,
  // the same follow the phase banner uses (BU-148). The WAAPI
  // animation owns transform/opacity; this scene owns left/top.
  fxAddScene({ kind: 'lpchip', dur: 2400, render() {
    if (!d.isConnected) return;
    const pr = fxRel(fxLpPlate(con)); if (!pr) return;
    const rEdge = pr.x + pr.w - 100;
    const hw = d.offsetWidth / 2;
    let cx2 = rEdge - hw - idx * (d.offsetWidth + 8);
    const aw = $('app').getBoundingClientRect().width;
    if (aw > 0 && hw > 0) cx2 = Math.max(hw + 2, Math.min(cx2, aw - hw - 2));
    d.style.left = cx2 + 'px';
    d.style.top = (pr.y + pr.h / 2) + 'px';
  } });
  // Drift stays inside the plate: the chip is ~21px tall
  // (line-height:1) and the plate ~24px, so the old 6px downward
  // drift is clamped to the slack, and the chip never crosses the
  // plate's edge into the other seat's digit row.
  const drift = Math.max(0, Math.min(6, (r.h - d.offsetHeight) / 2));
  const base = 'translate(-50%,-50%)';
  fxAnim(d, [
    { transform: base + ' translateY(0px)', opacity: 0 },
    { transform: base + ' translateY(' + (drift * 0.4) + 'px)', opacity: 1, offset: 0.08 },
    { transform: base + ' translateY(' + drift + 'px)', opacity: 1, offset: 0.8 },
    { transform: base + ' translateY(' + drift + 'px)', opacity: 0 },
  ], { duration: 2400, easing: 'ease-out' });
  fxKill(d, 2440);
  return d;
}
// ---- battle (B7): attacker glows, a thin cyan line reaches the
// target, the attribute-coloured impact lands there. The attacking
// card itself never leaves its zone; no formula is ever shown.
const FX_ATTR_COLORS = { 1: '#d29a55', 2: '#4aa3ff', 4: '#ff6a3d', 8: '#7fe08a', 16: '#ffe98a', 32: '#9a6aff', 64: '#ffd94d' };
const FX_ATTR_WASH = { 1: 'rgba(170,115,60,.50)', 2: 'rgba(40,110,255,.42)', 4: 'rgba(255,90,30,.48)', 8: 'rgba(90,230,140,.38)', 16: 'rgba(255,250,225,.88)', 32: 'rgba(16,4,38,.85)', 64: 'rgba(255,215,80,.55)' };
// ---- V3 stage 2: the attack scene (proposal 1.2). One timeline on
// the shared FX clock; every layer is scheduled against the single
// impact point t=280, where a 70 ms hit-stop freezes the whole FX
// world (line, particles, LP alike). The board itself never moves:
// the target shake rides a ghost, and battle destruction keeps the
// round-A removal grammar (the card flies to its pile) — this scene
// owns the white peak + rising particles at the target, timed to
// the blow, and suppresses the diff pass's immediate white flash.
let fxLastAttackScene = null; // {t0, defCon} — the LP loop schedules its count from this
// fx-ui round: battle SEs (declaration whoosh + hit) are stashed by
// drainSeEvents and cued by the attack SCENE itself (declaration at
// its start, hit at its t=280 impact) — with beat-booked scenes the
// batch-arrival time is no longer the presentation time, and sound
// must land on the picture, not on the engine's bookkeeping.
let fxPendingBattleSe = null; // {atk, hit, hitVol, at}
function fxAttackKeys(evs, state) {
  // attacker/target zone keys for each attack event in a batch
  // (shared by the scene wiring and the destroy-flash suppression)
  const out = [];
  const la = state ? state.lastAttack : null;
  for (const ev of evs) {
    if (ev.kind !== 'attack') continue;
    let aKey = null, tKey = null;
    if (la && la.attacker && la.attacker.con === ev.con) {
      aKey = la.attacker.con + ':' + E.LOC.MZONE + ':' + la.attacker.seq;
      if (la.target) tKey = la.target.con + ':' + E.LOC.MZONE + ':' + la.target.seq;
    }
    out.push({ ev, aKey, tKey });
  }
  return out;
}
function fxAttackSceneV3(o) {
  const layer = fxLayerEl(); if (!layer) return null;
  const aPt = o.aPt, tPt = o.tPt; if (!aPt || !tPt) return null;
  const col = FX_ATTR_COLORS[o.attr] || '#ffe9a8';
  const dx = tPt.cx - aPt.cx, dy = tPt.cy - aPt.cy, len = Math.hypot(dx, dy);
  const nodes = [];
  const mk = (cls, cx, cy, w, h) => { const d = fxNode(cls, cx, cy, w, h); if (d) nodes.push(d); return d; };
  const emph = mk('fx3-emph', aPt.cx, aPt.cy, aPt.w, aPt.h);            // L1 attacker emphasis
  const trim = mk('fx3-trim', tPt.cx, tPt.cy, Math.max(tPt.w, 30), Math.max(tPt.h, 30)); // L2 target rim
  if (trim) trim.style.borderColor = col;
  // L8/L9 ghost stack (V4): the shake and the dissolve ride three
  // stacked copies — main, a white-hot copy, a gray copy — whose
  // filters are set ONCE here; the dissolve becomes an opacity
  // cross-fade, so no filter is ever written per frame.
  let ghost = null, ghostHot = null, ghostGray = null, ghostSil = null;
  if (!o.direct && o.targetCode != null) {
    const gw = Math.max(10, tPt.w - 2), gh = Math.max(10, tPt.h - 24);
    ghost = fxPlaceGhost(o.targetCode, false, tPt, gw, gh, o.tDeck);
    if (ghost) {
      ghost.style.opacity = '0'; nodes.push(ghost);
      ghostHot = fxPlaceGhost(o.targetCode, false, tPt, gw, gh, o.tDeck);
      if (ghostHot) { ghostHot.style.filter = 'brightness(2.7) saturate(0)'; ghostHot.style.opacity = '0'; nodes.push(ghostHot); }
      ghostGray = fxPlaceGhost(o.targetCode, false, tPt, gw, gh, o.tDeck);
      if (ghostGray) { ghostGray.style.filter = 'grayscale(1) brightness(.82)'; ghostGray.style.opacity = '0'; nodes.push(ghostGray); }
      // Redesign A / F3 (proto p1d): a dedicated silhouette layer
      // ABOVE the hot/gray copies — a white card rectangle with a
      // gold rim and a readable name band, all static paint in CSS
      // (.fx3-silhouette); only its opacity/transform are animated.
      // At the shifted white-hot peak (430-490, see render) this is
      // what the player reads, so the target stays a CARD instead
      // of dissolving into the bloom's white core.
      if (o.destroyed) {
        ghostSil = mk('fx3-silhouette', tPt.cx, tPt.cy, gw, gh);
        if (ghostSil) { ghostSil.style.opacity = '0'; ghostSil.innerHTML = '<div class="nm">' + cardName(o.targetCode) + '</div>'; }
      }
    }
  }
  // L7 attribute particles, born at the impact point on the FX clock
  // fx-ui round: the beat is booked up front — bursts and the
  // stashed battle SEs all ride the scene's own start, so the blow
  // looks and sounds like one event even when it queued behind
  // earlier presentations.
  const atkStart = fxBookBeat(1020);
  fxSpawnBurst('low', { add: 1, seed: (Math.random() * 1e9) | 0, o: [tPt.cx, tPt.cy], n: 26, t0: atkStart + 280, life: [300, 560], speed: [110, 330], ang: [0, Math.PI * 2], grav: 520, dragK: 2.6, size: [2.5, 6], cols: [col, '#ffffff', col], alpha: .95 });
  if (o.destroyed) fxSpawnBurst('low', { add: 1, seed: (Math.random() * 1e9) | 0, o: [tPt.cx, tPt.cy], n: 8, t0: atkStart + 410, life: [320, 520], speed: [16, 54], ang: [-Math.PI / 2, 0.9], grav: -60, size: [2.5, 5], cols: ['#ffffff', '#ffe9a8'], alpha: .9 });
  const atkCues = [{ at: 280, fn: () => fxHitStop(70) }]; // L4: the world stops at the collision
  // BU-93 (fix9396-1115): for a DIRECT attack the impact point IS the
  // defender's LP numerals (tPt = fxRel of the .lp span). The impact
  // white core (r=34, alpha .95) sat exactly on the digits: continuous
  // sampling showed 64-80% of the numerals' pixels over luminance 200
  // for ~180 ms at the peak, so the leading digit read as covered.
  // The scene's low-canvas light must never paint over the numerals
  // themselves: drawLow is clipped around the numerals' rect (+4px),
  // so the comet, bloom and rings stop at the digits' box while the
  // blow still lands on the LP plate. The burst particles ride a
  // separate pass and still cross the digits as sparse moving dots;
  // they cannot white the glyphs out. Non-direct attacks keep their
  // monster target and are unclipped. (The layer box is the clip's
  // outer rect; fxRel coords are app coords and the layer is inset 0
  // of #app, so the two share an origin.)
  const layerEl0 = fxLayerEl();
  const directClip = (o.direct && layerEl0 && layerEl0.clientWidth > 0)
    ? { x: tPt.x - 4, y: tPt.y - 4, w: tPt.w + 8, h: tPt.h + 8, lw: layerEl0.clientWidth, lh: layerEl0.clientHeight }
    : null;
  if (fxPendingBattleSe && performance.now() - fxPendingBattleSe.at < 1500) {
    const p = fxPendingBattleSe; fxPendingBattleSe = null;
    if (p.atk) atkCues.push({ at: 5, fn: () => playSe(p.atk) });
    if (p.hit) atkCues.push({ at: 280, fn: () => playSe(p.hit, p.hitVol) });
  }
  const sc = fxAddScene({
    kind: 'attack', dur: 1000, winLow: [[0, 780]], t0: atkStart,
    cues: atkCues,
    // V4 (proposal 追記 V4-2): every light layer lives on the low
    // canvas — L1 halo + rim sweep, the L3 comet, the L5 three-tier
    // impact bloom, L6 soft rings, L9 rising streaks. The DOM keeps
    // only the two card rims and the ghost stack (transform/opacity).
    drawLow(ctx, t) {
      // BU-93: keep the scene's light off the LP numerals (direct only).
      let directClipped = false;
      if (directClip) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, directClip.lw, directClip.lh);
        ctx.rect(directClip.x, directClip.y, directClip.w, directClip.h);
        ctx.clip('evenodd');
        directClipped = true;
      }
      const halo = t < 300 ? fxSeg(t, 0, 300) : 1 - fxSeg(t, 300, 640);
      if (halo > 0) fxDrawGlow(ctx, aPt.cx, aPt.cy, 64, col, .5 * halo);
      if (t > 0 && t < 170) { // rim light runs once around the attacker's edge
        const u = fxSeg(t, 0, 170), sweep = -Math.PI / 2 + u * Math.PI * 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        ctx.globalAlpha = .9 * (1 - .4 * u);
        ctx.beginPath(); ctx.arc(aPt.cx, aPt.cy, Math.max(aPt.w, aPt.h) * .62, sweep - .5, sweep + .5); ctx.stroke();
        ctx.restore();
      }
      if (len >= 8 && t >= 60 && t <= 430) { // the tapered comet; trail ghosts sample the launch curve 30/60/95 ms back
        const af = Math.min(fxSeg(t, 60, 100), 1 - fxSeg(t, 300, 430));
        const ext = FXE.launch(fxSeg(t, 100, 280));
        const trails = [30, 60, 95].map((L, i) => ({ e: FXE.launch(fxSeg(t - L, 100, 280)), a: [.4, .25, .15][i] }));
        if (af > 0 && ext > 0) fxDrawComet(ctx, aPt.cx, aPt.cy, tPt.cx, tPt.cy, ext, col, af, trails);
      }
      if (t >= 280 && t <= 560) { // impact: white core / colour halo / wash
        fxDrawGlow(ctx, tPt.cx, tPt.cy, 34, '#ffffff', .95 * (1 - fxSeg(t, 335, 500)));
        fxDrawGlow(ctx, tPt.cx, tPt.cy, 62, col, .6 * (.35 + .65 * fxSeg(t, 280, 370)) * (1 - fxSeg(t, 370, 520)));
        fxDrawGlow(ctx, tPt.cx, tPt.cy, 110, col, .30 * fxSeg(t, 280, 320) * (1 - fxSeg(t, 280, 560)));
      }
      if (t >= 280 && t < 700) { // two soft rings, 60 ms stagger
        const u1 = FXE.outCubic(fxSeg(t, 280, 620)); if (u1 > 0) fxDrawSoftRing(ctx, tPt.cx, tPt.cy, 13 + 34 * u1, col, .8 * (1 - u1), .12);
        const u2 = FXE.outCubic(fxSeg(t, 340, 680)); if (u2 > 0) fxDrawSoftRing(ctx, tPt.cx, tPt.cy, 13 + 35 * u2, col, .7 * (1 - u2), .12);
      }
      if (o.destroyed && t >= 380 && t < 760) { // thin light streaks rise off the broken body
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const u = fxSeg(t, 380 + i * 40, 660 + i * 40); if (u <= 0 || u >= 1) continue;
          const x = tPt.cx - 14 + i * 14, y0 = tPt.cy + 10, y1 = y0 - 52 * FXE.outCubic(u);
          const g = ctx.createLinearGradient(0, y0, 0, y1);
          g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, '#ffffff');
          ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.globalAlpha = .55 * (1 - u);
          ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
        }
        ctx.restore();
      }
      if (directClipped) ctx.restore(); // BU-93: release the numerals clip
    },
    render(t) {
      if (emph) { // L1: 1 -> 1.06 with the settle curve's own overshoot; gone by ~640 (the glow itself is canvas now)
        emph.style.transform = 'scale(' + (1 + 0.06 * FXE.settle(fxSeg(t, 0, 120))).toFixed(3) + ')';
        emph.style.opacity = String(1 - fxSeg(t, 480, 640));
      }
      if (trim) { // L2: one rim pulse, 60-210
        const p = Math.sin(Math.PI * fxSeg(t, 60, 210));
        trim.style.transform = 'scale(' + (1 + 0.045 * p).toFixed(3) + ')';
        trim.style.opacity = String(0.85 * p * (1 - fxSeg(t, 300, 460)));
      }
      if (ghost) {
        if (t < 280) { ghost.style.opacity = '0'; if (ghostHot) ghostHot.style.opacity = '0'; if (ghostGray) ghostGray.style.opacity = '0'; if (ghostSil) ghostSil.style.opacity = '0'; }
        else {
          const st = t - 280;
          const gx = 3 * Math.sin(st / 17) * Math.exp(-st / 85); // L8: damped +-3px shake
          if (o.destroyed && t >= 430) { // L9 (Redesign A / F3): the white-hot peak moved 350-410 -> 430-490, AFTER the bloom white core (280-500, alpha up to .95) has decayed; the silhouette layer peaks in the same window so the card rectangle + gold rim + name band stay readable at the peak. The dissolve fade itself (500-660) is unchanged.
            const du = fxSeg(t, 430, 600);
            const tr = 'translate(' + gx.toFixed(1) + 'px,' + (-12 * FXE.inCubic(du)).toFixed(1) + 'px)';
            // Brushup FX-1a: the fade used to run 470-600, leaving
            // the colour copy at ~0.42 mid-dissolve while the gray
            // copy (x0.85) carried the read — in stills the dying
            // card was nearly invisible (audit-fx s545 frame). The
            // fade now runs 500-660: the colour copy stays the
            // readable one through the dissolve's middle, and the
            // tail still lands inside the scene's 1000 ms.
            const fade = 1 - fxSeg(t, 500, 660);
            ghost.style.transform = tr;
            ghost.style.opacity = String(fade);
            if (ghostHot) { ghostHot.style.transform = tr; ghostHot.style.opacity = String(.85 * Math.sin(Math.PI * fxSeg(t, 430, 490)) * fade); }
            if (ghostGray) { ghostGray.style.transform = tr; ghostGray.style.opacity = String(.85 * fxSeg(t, 490, 600) * fade); }
            if (ghostSil) { ghostSil.style.transform = tr; ghostSil.style.opacity = String(.96 * Math.sin(Math.PI * fxSeg(t, 430, 490)) * fade); }
          } else {
            ghost.style.transform = 'translate(' + gx.toFixed(1) + 'px,0px)';
            ghost.style.opacity = String(o.destroyed ? 1 : 1 - fxSeg(t, 450, 480));
            if (ghostHot) ghostHot.style.opacity = '0';
            if (ghostGray) ghostGray.style.opacity = '0';
            if (ghostSil) ghostSil.style.opacity = '0';
          }
        }
      }
    },
    onDone() { for (const n of nodes) { try { n.remove(); } catch (e) {} } },
  });
  return sc;
}
function fxAtkBanner() {
  const layer = fxLayerEl(); if (!layer) return;
  const d = document.createElement('div');
  d.className = 'fx-atkbanner';
  d.textContent = '直接攻撃';
  layer.appendChild(d);
  // BU-54: straddle the LP band's bottom edge instead of the old
  // top:30% full-width seat, which painted over the attacker's
  // monster row and its ATK/DEF plates. Here the banner's glyphs
  // sit between the fields: it touches the lower sliver of the
  // LP band and the top edge of the far field's art — no stat
  // plate and no LP numeral (both ride clear of the centre) is
  // covered. No measurable band (jsdom) keeps the CSS seat.
  // bigfix2-1115 (BU-54 residue): the banner element itself is
  // now a centred plaque (see the .fx-atkbanner CSS note) — the
  // full-width band's gradient tail still veiled the LP
  // numerals' lower half; the plaque's box never reaches them.
  const lpR = $('lpband') ? fxRel($('lpband')) : null;
  if (lpR && lpR.h > 0) d.style.top = Math.round(lpR.y + lpR.h - 16) + 'px';
  fxAnim(d, [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
  fxKill(d, 940);
}
// ---- redesign D (p4b): the opponent's action name tag. A thin
// lapis strip at the top of the screen that names ONE public
// opponent action and is gone in ~1.6 s. INFORMATION DISCIPLINE
// (strict): a card name is shown ONLY for the opponent's public
// summon events — normal / special / flip summon, whose identity
// the summon itself reveals. A SET is announced with generic
// wording only («モンスターをセット» / «カードをセット»): the
// set event stream carries the real code locally, and it must
// never reach this tag's text or record. Attacks (the attack
// scene names them), chain activations (the chain pop names
// them), draws and phase changes get NO tag, and neither do the
// human's own actions. One tag at a time: a newer action replaces
// the tag that is still up. Animation is WAAPI opacity/transform
// only, on the shared kill-timer discipline of the other tags.
let fxOppTagEl = null, fxOppTagTimer = null, fxTagRaf = 0;
// fix9396b-1115 (BU-94 remainder): the extra header height (px)
// the opponent-name tag has currently added. The tag's own loop
// recomputes it per frame. (notice-center-1118: the notice no
// longer grows the header — it sits at screen centre — so this
// ledger is the tag's alone now.)
let fxTagGrowPx = 0;
function fxOppNameTag(text, detail) {
  fxRecord('oppnametag', detail);
  const layer = fxLayerEl(); if (!layer) return;
  if (fxOppTagTimer) { clearTimeout(fxOppTagTimer); fxOppTagTimer = null; }
  if (fxTagRaf) { cancelAnimationFrame(fxTagRaf); fxTagRaf = 0; }
  // a replacement tag takes the old tag's growth back first —
  // the new tag's loop re-adds only what it still needs
  if (fxOppTagEl) { fxTagRestoreHeader(); try { fxOppTagEl.remove(); } catch (e) {} fxOppTagEl = null; }
  const d = document.createElement('div');
  d.className = 'fx-oppnametag';
  d.dataset.how = detail.how || '';
  d.textContent = text;
  layer.appendChild(d);
  fxOppTagEl = d;
  // fix9396b-1115 (BU-94 remainder): the tag used to sit at a
  // fixed top:47px — row 2's band — so it covered the turn
  // readout (measured 1,152 px2), the latest-event line
  // (4,411 px2) and the opponent-hand chip (839 px2), and a
  // move notice covered it in turn (4,416 px2). It now gets its
  // own band BELOW row 2, positioned per frame while it lives:
  // the header grows to hold it, and the board shifts down
  // for the tag's dwell. (notice-center-1118: it no longer
  // stacks below a live notice — the notice sits at screen
  // centre, outside the header entirely.)
  const step = () => {
    if (!fxOppTagEl || fxOppTagEl !== d) return;
    fxOppTagPosition();
    fxTagRaf = requestAnimationFrame(step);
  };
  fxOppTagPosition();
  fxTagRaf = requestAnimationFrame(step);
  // reading time (user principle 2026-11-12): the tag stays for
  // as long as its text needs, not a flat 1.6s.
  const tagDur = Math.max(1600, Math.min(3200, 600 + (text || '').length * 75));
  fxAnim(d, [
    { opacity: 0, transform: 'translateX(-6px)' },
    { opacity: 1, transform: 'translateX(0px)', offset: 0.12 },
    { opacity: 1, transform: 'translateX(0px)', offset: 0.82 },
    { opacity: 0, transform: 'translateX(0px)' },
  ], { duration: tagDur, easing: 'ease-out' });
  fxOppTagTimer = setTimeout(() => {
    fxOppTagTimer = null;
    if (fxTagRaf) { cancelAnimationFrame(fxTagRaf); fxTagRaf = 0; }
    if (fxOppTagEl === d) fxOppTagEl = null;
    try { d.remove(); } catch (e) {}
    fxTagRestoreHeader();
  }, tagDur + 40);
}
// fix9396b-1115 (BU-94 remainder): one positioning pass for the
// opponent-name tag. Its band starts below the lowest row-2
// content (turn readout / event line / chips). The header grows
// by exactly the deficit (sticky); the loop runs per frame, so
// the event line wrapping to a third row re-seats it at once.
// (notice-center-1118: the tag used to stack below a live move
// notice as well; the notice is at screen centre now, outside
// the header, so the two announcements can never meet.)
// fix9396c-1115 (BU-94): the lowest row-2 content edge (turn
// readout / event line / chips) — the seat the name tag's band
// stacks BELOW.
function fxRow2Bottom() {
  const hb = document.getElementById('header'); if (!hb) return 0;
  const hr = hb.getBoundingClientRect();
  let bottom = hr.top + 71; // row 2's nominal bottom (47 + 24)
  for (const id of ['turninfo', 'logline', 'oppHandChip', 'autopass']) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) bottom = Math.max(bottom, r.bottom);
  }
  return bottom;
}
// BU-115 (2026-11-18): the seat for the name tag's band below
// row 2. In watch mode the watchbar is the header's bottom row,
// so a band seated below row 2 covers the watchbar's label and
// the 観戦をやめる button (measured in run 17). The seat moves
// below the watchbar instead; the header growth below absorbs
// the extra height exactly as in normal duels. In normal duels
// the watchbar is display:none, so the seat is unchanged.
// (notice-center-1118: the event notice used this seat too
// until the 2026-11-18 user decision moved it to screen centre;
// the tag is now the seat's only tenant.)
function fxBelowRow2Seat() {
  let seat = fxRow2Bottom() + 2;
  if (watchModeOn) {
    const wb = document.getElementById('watchbar');
    if (wb) { const wr = wb.getBoundingClientRect(); if (wr.height > 0) seat = wr.bottom + 2; }
  }
  return seat;
}
function fxOppTagPosition() {
  const d = fxOppTagEl; if (!d) return;
  const layer = fxLayerEl(); const hb = document.getElementById('header');
  if (!layer || !hb) return;
  const lr = layer.getBoundingClientRect(), hr = hb.getBoundingClientRect();
  if (!lr.width || !hr.height) return;
  // lowest row-2 content edge (only visible elements count)
  let tagTopVp = fxBelowRow2Seat();
  d.style.top = Math.max(0, Math.round(tagTopVp - lr.top)) + 'px';
  // grow the header so the tag's band stays inside it
  const need = Math.round(tagTopVp + 24 - hr.bottom);
  if (need > 0) {
    if (fxNoticeHdrPrevMinH == null) fxNoticeHdrPrevMinH = hb.style.minHeight || '';
    const want = (hb.offsetHeight + need) + 'px';
    if (hb.style.minHeight !== want) {
      hb.style.minHeight = want;
      fxTagGrowPx += need;
      fxNoticeHdrGrew = true;
      try { layoutFit(false); } catch (e) {}
    }
  }
}
// fix9396b-1115 (BU-94 remainder): when the tag leaves, take
// only its own growth back — never below the recorded base —
// and release the base record.
// notice-center-1118: the fix-oldbu-1116 (BU-46) hold that used
// to keep the growth while a notice was live is gone. It
// existed because the notice's own header growth absorbed the
// tag's share, so taking the share back shrank the header
// below the live notice. The notice sits at screen centre now
// and never grows the header, so nothing depends on the tag's
// growth and the share is always taken back at once.
function fxTagRestoreHeader() {
  const hb = document.getElementById('header');
  const grew = fxTagGrowPx; fxTagGrowPx = 0;
  if (!hb || !grew) return;
  const base = parseFloat(fxNoticeHdrPrevMinH || '0') || 0;
  const cur = parseFloat(hb.style.minHeight || '0') || 0;
  const want = Math.max(base, cur - grew);
  if (hb.style.minHeight !== want + 'px') hb.style.minHeight = want ? want + 'px' : (fxNoticeHdrPrevMinH || '');
  try { layoutFit(false); } catch (e) {}
  fxNoticeHdrPrevMinH = null; fxNoticeHdrGrew = false;
}
// ---- floating notice (layout redesign; user principle
// 2026-11-12): a situation line shown LARGE, floating at screen
// centre, at the moment it matters — held for its reading time
// on the beat book, then gone by itself. It is never a
// confirmation prompt: no tap is asked for, and where no
// decision exists the game simply moves on when it ends. The
// first tenants are the events that used to pass unnoticed on
// the opponent's turn: my face-up card destroyed or banished
// by an effect (battle has its own grammar and is excluded).
// layout-fix J3: notices QUEUE. The single-instance original
// replaced whatever was showing, so two results in one resolution
// (a destruction and a banish, a double removal) silently ate the
// first — the exact "it was gone before I noticed" class J3 is
// about. Each notice now gets its full reading time in turn; the
// queue is capped at 3 waiting (a flood drops its tail, recorded).
const fxNoticeQ = [];
let fxNoticeBusy = false;
let fxNoticeGen = 0; // fix-bu116-119-1119 (BU-116): a deferred show (apflash/banner hold) must not resurrect a notice after a duel reset retired it
// layout-fix3 K5: the grouped movement emission. Registrations
// from one processing batch are grouped by (seat, from, to) into
// ONE notice naming every card that moved together (the user's
// batching rule for simultaneous moves); more than four distinct
// names collapse to the first four + a count, so one resolution
// can never build an unreadable wall. Hidden identities arrive
// as setCard (a face-down card: announced as セットカード) or
// anonymous counts (the opponent's hand gains: announced as a
// count) — a movement is always announced, a name is never
// invented. 'gone' departures in a summon batch are materials
// becoming overlay (the only same-batch route off the field that
// reaches no pile), and are worded as such.
const MOVE_ZONE_JA = { field: 'フィールド', hand: '手札', deck: 'デッキ', grave: '墓地', removed: '除外', extra: 'EXデッキ', overlay: 'エクシーズ素材', gone: 'フィールド外' };
// BU-71: movecls records already claimed by the destroy
// presentation in this batch (event-object identity). A destroyed
// card's move never registers a note, so a claim can only retire
// a record no note would have used — it exists so two same-code
// destructions in one batch cannot borrow each other's reason.
const fxMcUsed = new WeakSet();
// BU-71: the floating wording for a classified group (design §6,
// floating column). namesStr is the joined 《name》 parts; the
// returned text names the REASON only where the engine's
// classifier was certain — anything else falls through to the
// destination-only verb, exactly as before.
function fxMoveClsText(g, seat, namesStr, verb) {
  const c = g.cls;
  if (c === 'R6') return seat + '手札上限で' + namesStr + 'を捨てた';
  if (c && g.redirect) {
    const manner = { R1: 'の召喚が無効化され、破壊され', R2: 'の発動が無効化され、破壊され', R4: 'の効果が無効化され、破壊され',
      R7: 'が破壊され', R8: 'が対象を失って破壊され', R9: 'が破壊され', R10: 'が破壊され',
      R11: 'がシンクロ素材として送られ', R12: 'が素材として送られ', R13: 'が融合素材として送られ',
      R14: 'がリリースされ', R15: 'がリリースされ', R16: 'が効果でリリースされ',
      R17: 'がコストで送られ', R18: 'が効果で捨てられ', R22: 'が効果で送られ' }[c];
    return seat + namesStr + (manner ? manner + '、代わりに除外された' : 'が代わりに除外された');
  }
  switch (c) {
    case 'R1': return seat + namesStr + 'の召喚が無効化され、破壊された';
    case 'R2': return seat + namesStr + 'の発動が無効化され、破壊された';
    case 'R3': return seat + namesStr + 'の発動が無効化された';
    case 'R4': return seat + namesStr + 'の効果が無効化され、破壊された';
    case 'R5': return seat + namesStr + 'の効果が無効化された';
    case 'R8': return seat + namesStr + 'が対象を失って破壊された';
    case 'R9': return seat + namesStr + 'が破壊された（ルール処理）';
    case 'R11': return seat + namesStr + 'がシンクロ素材になった';
    case 'R12': return seat + namesStr + 'が素材として墓地へ送られた';
    case 'R13': return seat + namesStr + (g.to === 'deck' ? 'が融合素材としてデッキに戻った' : g.to === 'extra' ? 'が融合素材としてEXデッキに戻った' : g.to === 'grave' ? 'が融合素材として墓地へ送られた' : 'が融合素材として除外された');
    case 'R14': return seat + namesStr + 'がリリースされた';
    case 'R15': return seat + namesStr + 'をリリースして発動';
    case 'R16': return seat + namesStr + 'が効果でリリースされた';
    case 'R17': return seat + namesStr + (g.to === 'grave' ? (g.discard ? 'をコストで捨てた' : 'をコストで墓地へ送った')
      : g.to === 'removed' ? 'をコストで除外した' : g.to === 'deck' ? 'をコストでデッキに戻した'
      : g.to === 'extra' ? 'をコストでEXデッキに戻した' : g.to === 'hand' ? 'をコストで手札に戻した' : verb);
    case 'R18': return seat + namesStr + 'が効果で捨てられた';
    case 'R19': return seat + namesStr + '（エクシーズ素材）を取り除いた';
    case 'R20': return seat + namesStr + '（エクシーズ素材）が墓地へ送られた';
    case 'R22': return seat + namesStr + (g.to === 'grave' ? 'が効果で墓地へ送られた' : g.to === 'removed' ? 'が効果で除外された' : g.to === 'deck' ? 'が効果でデッキに戻った' : g.to === 'extra' ? 'が効果でEXデッキに戻った' : verb);
    case 'R23': return seat + namesStr + 'が一時的に除外された';
    case 'R24': return seat + namesStr + 'が破壊され、除外された';
    case 'HS': return seat + namesStr + 'を手札に加えた';
    case 'HV': return seat + namesStr + 'を墓地から手札に加えた';
    case 'HR': return seat + namesStr + 'を除外から手札に加えた';
    case 'HB': return seat + namesStr + 'が手札に戻った';
    case 'HX': return seat + namesStr + 'をEXデッキから手札に加えた';
  }
  return seat + namesStr + verb;
}
function fxEmitMoveNotes(notes, evs) {
  if (!notes || !notes.length) return;
  const summonBatch = (evs || []).some(e => e.kind === 'spsummon' || e.kind === 'summon');
  // BU-71 (design §8): pair the registrations with the engine's
  // classification records of the SAME batch, as a multiset on
  // (con, code, from, to). A registration that pairs takes the
  // record's class; one that does not keeps the destination-only
  // wording — a reason is never invented on this side. Records
  // are consumed even by a pairing that yields no wording (R21,
  // an activated spell/trap's rule send, is history-only by
  // design: it must still retire its record so a same-key twin
  // cannot borrow it). Registrations without a code (a set card,
  // an anonymous count) never pair — the publicity rules are
  // exactly the current ones.
  const clsQ = new Map();
  for (const e of (evs || [])) {
    if (e.kind !== 'movecls' || e.code == null || fxMcUsed.has(e)) continue;
    const k = e.con + '|' + e.code + '|' + e.from + '|' + e.to;
    if (!clsQ.has(k)) clsQ.set(k, []);
    clsQ.get(k).push(e);
  }
  for (const n of notes) {
    if (n.code == null) continue;
    const q = clsQ.get(n.con + '|' + n.code + '|' + n.from + '|' + n.to);
    if (q && q.length) {
      const e = q.shift();
      if (e.cls && e.cls !== 'R21') {
        // A destruction from the field to the graveyard is owned
        // by the destroy presentation in the same batch, which
        // names the reason largely (BU-71): the grouped note for
        // that move keeps the generic wording, so one reason is
        // never floated twice (design §6 gives R7/R10 to the
        // dedicated presentations outright; the same one-carrier
        // rule is applied to R1/R2/R4/R8/R9 here). The record is
        // still consumed. Every other route keeps its class: a
        // negated HAND activation has no destroy presentation,
        // and a redirected destruction lands in the banished
        // pile, where this note is the only carrier.
        const destroyOwned = !e.redirect && n.from === 'field' && n.to === 'grave' &&
          (e.cls === 'R1' || e.cls === 'R2' || e.cls === 'R4' || e.cls === 'R7' ||
           e.cls === 'R8' || e.cls === 'R9' || e.cls === 'R10');
        if (!destroyOwned) { n.cls = e.cls; n.redirect = !!e.redirect; n.discard = !!e.discard; }
      }
    }
  }
  const groups = new Map();
  for (const n of notes) {
    // BU-71: the group key gains the reason class (design §6) —
    // simultaneous moves with different reasons are never merged
    // under one verb. discard splits only the cost-send wording
    // (捨てた vs 送った); it is inert for every other class.
    const k = n.con + '|' + n.from + '|' + n.to + '|' + (n.cls || '') + '|' + (n.redirect ? 1 : 0) + '|' + (n.discard ? 1 : 0);
    if (!groups.has(k)) groups.set(k, { con: n.con, from: n.from, to: n.to, cls: n.cls || null, redirect: !!n.redirect, discard: !!n.discard, names: [], sets: 0, anon: 0 });
    const g = groups.get(k);
    if (n.code != null) g.names.push(n.code);
    else if (n.setCard) g.sets++;
    else g.anon++;
  }
  const verb = (g) => g.to === 'grave' ? 'が墓地へ送られた'
    : g.to === 'removed' ? 'が除外された'
    : g.to === 'deck' ? 'がデッキに戻った'
    : g.to === 'extra' ? 'がEXデッキに戻った'
    : g.to === 'hand' ? (g.from === 'field' ? 'が手札に戻った' : 'が手札に加わった')
    : g.to === 'gone' ? (summonBatch ? 'がエクシーズ素材になった' : 'がフィールドを離れた')
    : 'が移動した';
  for (const g of groups.values()) {
    const seat = g.con === HP ? '自分の' : '相手の';
    const counts = new Map();
    for (const c of g.names) counts.set(c, (counts.get(c) || 0) + 1);
    const parts = [...counts.entries()].map(([c, n]) => '《' + cardName(c) + '》' + (n > 1 ? '×' + n : ''));
    if (g.sets) parts.push('セットカード' + (g.sets > 1 ? '×' + g.sets : ''));
    let text = null;
    if (parts.length) {
      const shown = parts.slice(0, 4);
      const rest = parts.length - shown.length;
      const namesStr = shown.join('') + (rest > 0 ? ' ほか' + rest + '種' : '');
      text = g.cls ? fxMoveClsText(g, seat, namesStr, verb(g)) : seat + namesStr + verb(g);
    } else if (g.anon) {
      text = seat + 'カード' + (g.anon > 1 ? g.anon + '枚' : '') + verb(g);
    }
    if (!text) continue;
    fxRecord('movenote', { from: g.from, to: g.to, con: g.con, cls: g.cls || null, redirect: !!g.redirect, text });
    fxNotice(text, 'カードの移動｜' + (MOVE_ZONE_JA[g.from] || g.from) + '→' + (g.to === 'gone' && summonBatch ? 'エクシーズ素材' : (MOVE_ZONE_JA[g.to] || g.to)), true);
  }
}
function fxNotice(text, sub, noBeat) {
  // layout-fix3 K5: the event notices are a user setting (default
  // ON). Off means off — nothing queues, nothing shows; the band
  // line and the history keep recording as always.
  if (!fxSettings.notice) { fxRecord('noticesuppressed', { text }); return; }
  fxRecord('notice', { text });
  if (fxNoticeBusy || fxNoticeQ.length) {
    // layout-fix3 K5: the queue cap rises 3 -> 6 with the wider
    // coverage; simultaneous moves are grouped into ONE notice by
    // the move pass, so a batch rarely produces more than a few.
    if (fxNoticeQ.length < 6) fxNoticeQ.push({ text, sub, noBeat: !!noBeat });
    else fxRecord('noticedrop', { text });
    fxNoticePump();
    return;
  }
  fxNoticeShow(text, sub, noBeat);
}
function fxNoticePump() {
  if (fxNoticeBusy) return;
  const n = fxNoticeQ.shift();
  if (n) fxNoticeShow(n.text, n.sub, n.noBeat);
}
// notice-center-1118 (USER DECISION 2026-11-18): the BU-94
// header seat is retired. The notice sat in its own band below
// row 2 and grew the header by its height (fxNoticeGrowHeader /
// fxNoticeRestoreHeader, both removed with the seat); it now
// sits at screen centre again and never touches the header.
// The two ledger variables below survive for the name tag's
// own growth (fxOppTagPosition / fxTagRestoreHeader), which
// still seats below row 2 and still grows the header.
let fxNoticeHdrPrevMinH = null; // the header's minHeight before the name tag grew it (null = none recorded yet)
let fxNoticeHdrGrew = false; // whether the name tag grew the header at all
let fxNoticeSafety = null; // notice-center-1118: the live notice's wall-clock safety timer (see fxNoticeShow)
// fix-bu107-1118 (BU-107 remainder): the notice body is one keep-all
// run, so a phrase with no break opportunity was split mid-word by
// overflow-wrap:anywhere as a last resort — the ledger case was
// "相手のカードが手札に加わっ／た" (16-char run, fix9396d section;
// parent re-verification: 23+ notices, 0 splits, this one case
// unobserved). Unitize the text at render time: a <wbr> break
// opportunity sits after every particle / punctuation mark and
// after an "×N" count, so the line breaks BETWEEN phrase units,
// never inside a word. (The BU-107-era "no font-fit" parent decision was
// about the header strip; notice-center-1118 restores the
// centre band's 18px form, and the unitize guard is unchanged.)
// fix-bu116-119-1119 (BU-117): names are no longer left wholly
// intact inside 《》. At the widened 335px seat every name with a
// separator still fits or breaks at it, but the longest
// separator-less names (e.g. 《第１９層『襲来干渉！漆黒の超量士！！』》,
// 21 chars incl. 《》) exceed even one full line, so keep-all +
// overflow-wrap:anywhere would split them mid-word as a last
// resort. Names now carry EXPLICIT <wbr> opportunities at their
// own separators and punctuation (after － / ・ / ～ / 〜 / 、 / 。
// / ！ / ？ / ＠, before 『 / 「 / （) — exactly the
// points the fix9396d verification already counts as NOT a
// mid-word split — so every rendered break lands on a boundary
// the reader accepts. Close brackets (』 / 」 / ）) never sit
// mid-name in the pool, so no opportunity is placed after
// them — a break there would strand 》 alone on the next line.
// Two names back to back (《A》《B》, the move-notice shape)
// get an explicit <wbr> between them as well: the UAX#14 》《
// boundary already breaks there in Chrome (probe w620, the
// run-18 N1 notice rides intact), but an explicit opportunity
// makes it engine-independent — Safari/WKWebView is the real
// target, and keep-all + overflow-wrap:anywhere must never be
// the thing deciding it.
// The plain recorded text is untouched.
// The recorded text (fxRecord 'notice') keeps the plain string;
// only the rendered HTML is unitized.
function fxNoticeUnitize(text) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // BU-121: compound particles and verb forms are single words —
  // a break may sit BEFORE / AFTER one, never inside it. The
  // particle rule below would put one after と/て inside 「として」
  // (the filed 620-056 split 「と／して」), after か inside
  // 「から」「加えた」「加わった」, after も inside 「戻った」,
  // after と inside 「取り除いた」, after て inside 「捨てた」
  // 「捨てられた」「失って」 — every one of these occurs in the
  // notice templates (fxMoveClsText / the move verb / the
  // destroy, control and attack notices). The protected phrases
  // are WHOLE forms: 「捨てられた」, not the stem 「捨てられ」,
  // or the trailing <wbr> would split it from its た. Split the
  // gap text on the protected phrases, run the particle rule on
  // the gaps only, and rejoin with a <wbr> on both sides of each
  // phrase, so the line can still break at the phrase boundary.
  const PROT = /として|から|加えた|加わった|戻った|取り除いた|捨てた|捨てられた|失って/g;
  const plain = (s) => s.replace(/([がをにでともはのやかへて、。！？」』）]|×\d+)/g, '$1<wbr>');
  const unitizePlain = (s) => {
    const out = [];
    let last = 0, m;
    PROT.lastIndex = 0;
    while ((m = PROT.exec(s)) !== null) {
      // the gap's own trailing <wbr> (e.g. after に in 「手札に」)
      // would double with the phrase's leading one — drop it; the
      // phrase's <wbr> is the break opportunity (B107g pins the
      // exact string, no <wbr><wbr>).
      let gap = plain(s.slice(last, m.index));
      if (gap.endsWith('<wbr>')) gap = gap.slice(0, -'<wbr>'.length);
      out.push(gap);
      // no trailing <wbr> when the phrase ends the text: there is
      // nothing after it to break onto a new line (B107g again).
      const atEnd = m.index + m[0].length >= s.length;
      out.push('<wbr>' + m[0] + (atEnd ? '' : '<wbr>'));
      last = m.index + m[0].length;
    }
    out.push(plain(s.slice(last)));
    return out.join('');
  };
  return String(text).split(/(《[^》]*》)/g).map((p) => {
    if (/^《[^》]*》$/.test(p)) return esc(p).replace(/([－・～〜、。！？＠])/g, '$1<wbr>').replace(/(?=[『「（])/g, '<wbr>');
    return unitizePlain(esc(p));
  }).join('').replace(/》(?=《)/g, '》<wbr>');
}
function fxNoticeShow(text, sub, noBeat, deferrals, gen) {
  if (gen == null) gen = fxNoticeGen;
  if (gen !== fxNoticeGen) return; // retired by a reset while held (fxResetFoundation)
  // BU-89 (bigfix2-1115): while the auto-pass flash owns the
  // header (2.6s), hold the notice until the flash settles —
  // bounded: after ~2.7s of retries it shows regardless. The
  // busy flag stays up across the hold so the queue behind it
  // keeps its order. (The original reason was the header-strip
  // seat squeezing into the flash-collapsed log line column;
  // notice-center-1118's centre seat no longer touches the
  // header, but the flash/notice serialization is kept as-is.)
  const hd0 = document.getElementById('header');
  if (hd0 && hd0.classList.contains('apflash') && (deferrals || 0) < 6) {
    fxNoticeBusy = true;
    setTimeout(() => fxNoticeShow(text, sub, noBeat, (deferrals || 0) + 1, gen), 450);
    return;
  }
  // fix-bu116-119-1119 (BU-116): the centre notice and the turn
  // banner share the screen centre — a notice born at a turn change
  // lands on 「自分のターン」/「相手のターン」. Hold the notice
  // until the banner retires (the BU-89 deferral pattern: busy
  // stays up, the queue keeps its order). Bounded: the banner's
  // worst case is a 2.6 s pending wait + the 1.3 s span, so 10
  // retries x 450 ms (~4.5 s) covers it; past the cap the notice
  // shows regardless, so a notice is never swallowed by a stuck
  // banner. While held, the banner itself is the input lock
  // (.fx-turn is inset:0, pointer-events:auto), so the board is
  // never operable under an unseen notice.
  if (fxTurnBannerActive() && (deferrals || 0) < 10) {
    fxNoticeBusy = true;
    setTimeout(() => fxNoticeShow(text, sub, noBeat, (deferrals || 0) + 1, gen), 450);
    return;
  }
  const layer = fxLayerEl(); if (!layer) return;
  // notice-center-1118: a notice this call replaces takes its
  // veil (the input lock) and its safety timer with it — the
  // lock never outlives its notice.
  const old = layer.querySelector('.fx-notice'); if (old) old.remove();
  const oldVeil = layer.querySelector('.fx-notice-veil'); if (oldVeil) oldVeil.remove();
  if (fxNoticeSafety) { try { clearTimeout(fxNoticeSafety); } catch (e) {} fxNoticeSafety = null; }
  fxNoticeBusy = true;
  // notice-center-1118 (USER DECISION 2026-11-18): while the
  // notice is up, the board surface is inert. The veil is born
  // with the notice and removed with it (finish below; the
  // layer wipe in fxResetDuel; the replacement above), so its
  // lifetime IS the lock's lifetime — the .fx-turn discipline.
  const veil = document.createElement('div');
  veil.className = 'fx-notice-veil';
  layer.appendChild(veil);
  const d = document.createElement('div');
  d.className = 'fx-notice';
  // BU-89: a gold separator stands between the label and the
  // body — with only the label's 7px margin the two ran together
  // on one line (mirror text: 「…デッキ→手札相手のカードが…」)
  // and the junction was unreadable at a glance.
  d.innerHTML = '<div class="nt">' + (sub ? '<span class="ns">' + sub + '</span><span class="nsep">｜</span>' : '') + fxNoticeUnitize(text) + '</div>';
  d.style.opacity = '0';
  layer.appendChild(d);
  const hb = document.getElementById('header');
  // The veil's top edge rides the header's bottom edge, re-set
  // on every frame of the dwell (the header is auto-height:
  // the event line can wrap to a third row, the name tag can
  // grow it). Everything below that edge — both fields, the
  // pile rows, the LP band, the preview, the hand — takes no
  // hit while the notice is up. The header itself (turn
  // readout, history, phase, the watch bar) stays live, and
  // every decision UI sits above #fxlayer and stays
  // answerable: the prompt funnel never waits for a notice,
  // so a chain question that lands mid-dwell is answered on
  // its own UI, over the veil.
  const anchorVeil = () => {
    if (!hb) { veil.style.top = '0px'; return; }
    const lr = layer.getBoundingClientRect(), hr = hb.getBoundingClientRect();
    veil.style.top = Math.max(0, Math.round(hr.bottom - lr.top)) + 'px';
  };
  anchorVeil();
  const hold = fxReadMs(text + (sub || ''));
  // layout-fix3 K5 (test-fx attribution): the high-frequency
  // move/attack notices present on the notice track only — they
  // do NOT book a beat. Booking one pushed every combat beat
  // behind it (the LP count settled late, the finisher gate
  // compressed), which is exactly the duel-stretching the K5
  // decision told us to avoid; the low-frequency result notices
  // (destroyed, control change, flip) keep their booked dwell.
  let sc = null;
  const finish = () => {
    if (fxNoticeSafety) { try { clearTimeout(fxNoticeSafety); } catch (e) {} fxNoticeSafety = null; }
    try { d.remove(); } catch (e) {}
    try { veil.remove(); } catch (e) {}
    fxNoticeBusy = false; fxNoticePump();
  };
  const def = {
    kind: 'notice', dur: hold + 480,
    render(t) {
      anchorVeil(); // the header is auto-height: track its bottom edge every frame
      const a = t < 160 ? t / 160 : (t > hold + 130 ? Math.max(0, 1 - (t - hold - 130) / 350) : 1);
      d.style.opacity = String(a);
    },
    onDone() { finish(); },
  };
  if (!noBeat) def.beat = hold + 200;
  sc = fxAddScene(def);
  // Safety (the fxTurnSafety discipline): a scene can die
  // WITHOUT onDone — a render error marks it dead in fxPump,
  // and the FX clock freezes with rAF in a backgrounded tab.
  // A lock-bearing element must never be able to stick, so a
  // wall-clock timer force-finishes this notice if its element
  // is still up well past the longest possible dwell (hold +
  // 480 on the FX clock, plus hit-stop stretch). finish()
  // clears the timer on the normal path.
  fxNoticeSafety = setTimeout(() => {
    fxNoticeSafety = null;
    if (d.isConnected) { if (sc) sc.dead = true; finish(); }
  }, hold + 480 + 4000);
}
function fxOppTagsFromEvents(evs, state) {
  const opp = 1 - HP;
  const VERB = { summon: '召喚', spsummon: '特殊召喚', flipsummon: '反転召喚' };
  for (const ev of evs) {
    if (ev.con !== opp) continue; // the human's own actions get no tag
    if (ev.kind === 'set') {
      // generic wording ONLY — ev.code is deliberately never read
      // here, so a face-down card's identity cannot leak (above)
      const text = ev.loc === E.LOC.MZONE ? '相手：モンスターをセット' : '相手：カードをセット';
      fxOppNameTag(text, { how: 'set', text });
      continue;
    }
    const verb = VERB[ev.kind];
    if (!verb) continue; // attack / activate / draw / damage ...: other grammar owns them
    if (ev.code == null || ev.code === 0) continue; // a code-less announcement (face-down special summon on the wire) names nothing — silence over a guess
    // a special summon that landed FACE-DOWN is not public either:
    // when the standing state shows this card face-down on the
    // opponent's field, keep the name out and announce the act
    // generically, exactly like a set
    let faceDown = false;
    if (state && state.players && state.players[opp]) {
      const z = state.players[opp].mzone.find(c => c && c.code === ev.code);
      if (z && z.pos != null && (z.pos & E.POS_FACEUP) === 0) faceDown = true;
    }
    if (faceDown) fxOppNameTag('相手：モンスターを' + verb, { how: ev.kind, text: '相手：モンスターを' + verb });
    else fxOppNameTag('相手：《' + cardName(ev.code) + '》を' + verb, { how: ev.kind, code: ev.code });
  }
}
// ---- V3 stage 3: the finisher scene (proposal 1.3). Lives INSIDE
// the layer table (#fxcutin, z35); the result display is separated
// from it by TIME (a gate at scene-local 2450 ms — redesign G, see
// fxFinisherGateMs — never by stacking above it. The wash is a
// radial bloom FROM the defender's LP plate — it has an origin
// and a direction.
let fxFinisherSceneRef = null;
function fxFinisherGateMs() {
  const sc = fxFinisherSceneRef;
  if (!sc || sc.dead) return 0;
  // Redesign G (audit A-07): the gate sits at scene-local 2450 ms,
  // AFTER the wash is fully gone (its last paint is at 2400 ms,
  // fxFinisherSceneV3 drawTop). The old 2300 ms let the result
  // (z60) stand under the wash's 2300-2400 ms tail (drawn on the
  // z65 canvas) for a beat; 2450 leaves a 50 ms clear margin so
  // the result always stands after the veil recedes. Sole caller:
  // the duel-end handler below, which awaits this before showing
  // the result — nothing else in the flow reads the gate.
  const remain = (sc.t0 + 2450) - fxTimeMs;
  // fx-ui round: the finisher may itself start late (it books a
  // beat behind a same-batch lethal attack) — the cap must cover
  // that delay or the result would resurface under the wash tail.
  return Math.max(0, Math.min(3600, remain));
}
// fix-a07bu19-1117 (A-07): wait until the finisher gate reads 0.
// A single capped wait could end early twice over: the 3600 ms
// cap truncated a late-start finisher's remain (up to ~4676 ms
// measured), and the FX clock runs behind wall time under
// hit-stop, so even an uncapped wait lands early (196 ms
// measured). The gate is re-read after each wait; the total is
// only a hang guard for a frozen FX clock (a real remain is ~5 s
// at most), so a stuck clock still lets the result through
// instead of freezing the duel. readGate / maxWaitMs are test
// seams — production calls with no arguments.
async function awaitFinisherGate(readGate, maxWaitMs) {
  const gate = readGate || fxFinisherGateMs;
  const maxWait = maxWaitMs != null ? maxWaitMs : 20000;
  let ms = gate();
  let waited = 0;
  while (ms > 0 && waited < maxWait) {
    await new Promise(r => setTimeout(r, ms));
    waited += ms;
    ms = gate();
  }
}
function fxFinisherSceneV3(attr, defConArg) {
  const host = $('fxcutin'); if (!host) return;
  const la = fxLastAttackScene; if (!la || !la.aPt) return;
  const layer = fxLayerEl(); if (!layer) return;
  const app = $('app'); if (!app) return;
  const ar = fxRel(app);
  // BU-77: the drained seat is the LOSER, passed by the caller
  // (1 - winner) — never the last attack's defender. A lethal
  // effect kill (e.g. the bomb) leaves a stale attack scene whose
  // defender is the eventual WINNER; deriving the seat from it
  // drained the winner's counter to zero (observed: 2500 -> 0
  // while the loser sat at -1250). The attack scene still supplies
  // the charge halo's position only.
  const defCon = defConArg != null ? defConArg : la.defCon;
  const lpEl = fxLpEl(defCon);
  const lpPt = lpEl ? fxRel(lpEl) : la.tPt;
  if (!lpPt) return;
  const col = FX_ATTR_COLORS[attr] || '#ffe9a8';
  const washCol = FX_ATTR_WASH[attr] || 'rgba(255,233,168,.5)';
  // the finisher owns the loser's counter from here: stop any count
  // scene for that seat and take the currently-shown value as the
  // drain's start (the LP loop defers to us via fxLpCount's guard)
  let drainFrom = fxLpShown[defCon];
  if (fxLpScenes[defCon] && !fxLpScenes[defCon].dead) { const old = fxLpScenes[defCon]; old.dead = true; if (old.cleanup) old.cleanup(); }
  if (drainFrom == null) drainFrom = 4000;
  const lpElRef = lpEl;
  // ---- nodes: charge + vignette on the board layer; the rest in the host
  const nodes = [];
  const charge = fxNode('fx3-emph', la.aPt.cx, la.aPt.cy, la.aPt.w, la.aPt.h);
  if (charge) { charge.style.borderColor = col; charge.style.boxShadow = '0 0 26px ' + col + ', inset 0 0 14px ' + col; nodes.push(charge); } // V4: shadow set once; the charge is opacity/transform only
  const vig = document.createElement('div'); vig.className = 'fx3-vignette'; vig.style.opacity = '0'; layer.appendChild(vig); nodes.push(vig);
  host.innerHTML = ''; host.className = 'on';
  const hmk = (cls) => { const d = document.createElement('div'); d.className = cls; host.appendChild(d); nodes.push(d); return d; };
  const scrim = hmk('scrim'); scrim.style.opacity = '0';
  // (the swirl backdrop is a rotating raster in drawTop, R4 — no DOM layer)
  const vw = Math.min(window.innerWidth || 390, 430);
  const cw = Math.round(Math.min(250, vw * 0.62)), chh = Math.round(cw * 1.38);
  const card = hmk('bigcard');
  card.style.width = cw + 'px'; card.style.height = chh + 'px'; card.style.opacity = '0';
  artApply(card, la.code, true, la.aKey ? deckKeyOfSeat(+la.aKey.split(':')[0]) : null);
  card.innerHTML = '<div class="nm' + kindCls(la.code) + '">' + cardName(la.code) + '</div>';
  // beam: attacker -> defender LP plate (fxcutin shares the app coordinate space)
  const dx = lpPt.cx - la.aPt.cx, dy = lpPt.cy - la.aPt.cy, len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx) * 180 / Math.PI;
  const beam = document.createElement('div');
  beam.className = 'fx fx3-linew fx3-beam';
  beam.style.left = la.aPt.cx + 'px'; beam.style.top = la.aPt.cy + 'px'; beam.style.width = len + 'px'; beam.style.opacity = '0';
  beam.innerHTML = '<div class="gl"></div><div class="cl"></div>';
  host.appendChild(beam); nodes.push(beam);
  // (the wash is drawn in drawTop as a scaled disc raster, R4)
  const appEl = app;
  const sc = fxAddScene({
    kind: 'finisher', dur: 2900, winTop: [[110, 2400]], beat: 1080, // fx-ui round: if the lethal attack shared this batch, the wash rises after its beat, never before the blow lands
    cues: [
      { at: 1200, fn: () => playSe((ATTR_SE && ATTR_SE[attr]) || 'atk_sword_big') },  // launch
      { at: 1420, fn: () => { fxHitStop(110); playSe('hit_critical'); } },          // impact
    ],
    // V4-4: the charge halo (tier 2), the impact as a three-tier
    // bloom, the wash's second source + the contracting last-light
    // ring, and the result's gold bloom — all on the top canvas.
    drawTop(ctx, t) {
      // V4 R4: the rotating swirl backdrop as a pre-rendered raster
      const bgA = .8 * fxSeg(t, 500, 900) * (1 - fxSeg(t, 2100, 2400));
      if (bgA > 0) fxDrawRotRaster(ctx, fxConicRaster(col, 430, 14, 30, .18), ar.cx, ar.y + ar.h * 0.40, (t * 12 / 1000) % 360, bgA);
      const tier2 = fxSeg(t, 120, 420);
      if (tier2 > 0) fxDrawGlow(ctx, la.aPt.cx, la.aPt.cy, fxLerp(54, 84, tier2), col, .45 * tier2 * (1 - fxSeg(t, 500, 700)));
      if (t >= 1400 && t < 1700) { // impact bloom at the LP plate
        const a = fxSeg(t, 1420, 1460) * (1 - fxSeg(t, 1500, 1650));
        if (a > 0) {
          fxDrawGlow(ctx, lpPt.cx, lpPt.cy, 34, '#ffffff', .95 * a);
          fxDrawGlow(ctx, lpPt.cx, lpPt.cy, 74, col, .60 * a);
          fxDrawGlow(ctx, lpPt.cx, lpPt.cy, 130, col, .32 * a);
        }
      }
      if (t >= 1420 && t < 2400) {
        // L6 wash (R4: a scaled disc raster — the DOM wash was a
        // 720 px gradient repainted on every frame of its window)
        let wa = 0;
        if (t < 1530) wa = fxSeg(t, 1420, 1530);
        else if (t < 1750) wa = 1;
        else wa = 1 - FXE.washOut(fxSeg(t, 1750, 2400));
        if (wa > 0) {
          const ws = 0.55 + 0.45 * FXE.outCubic(fxSeg(t, 1420, 1900));
          ctx.save(); ctx.translate(lpPt.cx, lpPt.cy); ctx.scale(ws, ws);
          ctx.globalAlpha = wa * 0.95;
          ctx.drawImage(fxDiscRaster(washCol, 720), -360, -360);
          ctx.restore(); ctx.globalAlpha = 1;
        }
        // the wash gets a second source at screen centre
        const wu = fxSeg(t, 1420, 2400);
        fxDrawGlow(ctx, ar.cx, ar.y + ar.h * 0.45, 190, col, .30 * Math.pow(1 - wu, 1.6));
      }
      if (t >= 1900 && t < 2350) { // the last light contracts as the wash decays
        const cu = fxSeg(t, 1900, 2350);
        fxDrawSoftRing(ctx, ar.cx, ar.y + ar.h * 0.45, fxLerp(260, 40, cu), '#ffe9a8', .5 * (1 - cu), .14);
      }
    },
    render(t) {
      // L1 charge, V4 three-tier stagger: rim 0-300 (this element),
      // halo 120-420 (drawTop), vignette 240-500
      if (charge) {
        const u = fxSeg(t, 0, 500);
        charge.style.transform = 'scale(' + (1 + 0.05 * u).toFixed(3) + ')';
        charge.style.opacity = String(0.9 * fxSeg(t, 0, 300) * (1 - fxSeg(t, 500, 700)));
      }
      if (vig) vig.style.opacity = String(0.55 * fxSeg(t, 240, 500) * (1 - fxSeg(t, 1900, 2400)));
      // L2 cut-in flash 500-1250: scrim to .6 (CSS scrim is already
      // translucent; opacity scales it), background swirl fades in
      // and turns, the card scales in (settle) by +250
      if (scrim) scrim.style.opacity = String(0.85 * fxSeg(t, 500, 750) * (1 - fxSeg(t, 2100, 2400)));
      // (backdrop: drawTop raster)
      if (card) {
        const u = FXE.settle(fxSeg(t, 500, 750));
        card.style.transform = 'translate(-50%,-50%) scale(' + (0.7 + 0.3 * u).toFixed(3) + ')';
        card.style.opacity = String(fxSeg(t, 500, 620) * (1 - fxSeg(t, 2050, 2350)));
      }
      // L3 beam 1200-1420: accelerates to the LP plate, gone by 1600
      if (beam) {
        const ext = FXE.launch(fxSeg(t, 1200, 1420));
        beam.style.transform = 'rotate(' + ang + 'deg) scaleX(' + ext.toFixed(3) + ')';
        beam.style.opacity = String(t < 1200 ? 0 : 1 - fxSeg(t, 1450, 1600));
      }
      // L5: the impact flash is the drawTop three-tier bloom now
      // L6 wash 1420-2400: radial from the origin; peak 1530, held
      // to 1750, washOut decay to FULLY GONE at 2400
      // (L6 wash: drawn in drawTop as a scaled disc raster, R4)
      // L7 tilt 1420-2050: V4 decaying recovery — the frame leans
      // 0.5 degrees, overshoots +0.10 the other way, and settles
      if (appEl) {
        const tu = fxSeg(t, 1420, 2050);
        appEl.style.transform = tu > 0 && tu < 1 ? 'rotate(' + (-0.5 * Math.sin(Math.PI * tu) - 0.10 * Math.sin(2 * Math.PI * tu) * (1 - tu)).toFixed(3) + 'deg)' : '';
      }
      // L9 LP drain 1600-2200: accelerating (quadratic) to zero.
      // V4: a red pulse rides the drain rate (10 quantized steps),
      // and the landing pop is a settle ON THE FX CLOCK (it was a
      // wall-clock setTimeout, outside the hit-stop world)
      if (lpElRef) {
        if (t >= 1600 && t <= 2200) {
          const u = fxSeg(t, 1600, 2200);
          const v = Math.max(0, Math.round(drainFrom * (1 - u * u)));
          if (fxLpShown[defCon] !== v) { fxLpShown[defCon] = v; lpElRef.textContent = v; }
          lpElRef.style.transform = '';
          const rate = 2 * u * (1 - u) + 0.2, step = Math.round(rate * 10);
          if (lpElRef._pulse !== step) { lpElRef._pulse = step; lpElRef.style.textShadow = '0 0 ' + Math.round(6 + 14 * rate) + 'px rgba(255,60,40,' + (0.5 * Math.min(1, rate)).toFixed(2) + ')'; }
        } else if (t > 2200) {
          if (fxLpShown[defCon] !== 0) { fxLpShown[defCon] = 0; lpElRef.textContent = '0'; }
          if (lpElRef._pulse !== -1) { lpElRef._pulse = -1; lpElRef.style.textShadow = ''; }
          const pu = fxSeg(t, 2200, 2330);
          lpElRef.style.transform = pu < 1 ? 'scale(' + (1 + 0.15 * (1 - FXE.settle(pu))).toFixed(3) + ')' : '';
        }
      }
    },
    onDone() {
      for (const n of nodes) { try { n.remove(); } catch (e) {} }
      host.className = '';
      if (appEl) appEl.style.transform = '';
      if (lpElRef) { lpElRef.style.textShadow = ''; lpElRef.style.transform = ''; lpElRef._pulse = -1; }
      if (fxLpScenes[defCon] === sc) fxLpScenes[defCon] = null;
      fxFinisherSceneRef = null;
    },
  });
  sc.cleanup = () => {};
  fxLpScenes[defCon] = sc; // the LP loop defers to the finisher for this seat (fxLpCount guard)
  fxFinisherSceneRef = sc;
  // L8 afterglow: 38 particles drift down from the origin (top canvas)
  fxSpawnBurst('top', { seed: (Math.random() * 1e9) | 0, o: [lpPt.cx, lpPt.cy], n: 38, t0: fxTimeMs + 1530, life: [500, 900], speed: [20, 90], ang: [Math.PI / 2, 2.2], grav: 60, dragK: 0.8, size: [3, 7], cols: [col, '#ffffff', '#ffe9a8'], alpha: .8 });
  return sc;
}
// The core often delivers MSG_WIN in its own trailing batch, one
// process step AFTER the lethal damage batch — so the winner
// transition alone cannot require the blow in the same event list.
// The finisher instead keys on a recent hit (attack/damage event
// within the last few seconds of duel time); a deck-out win has no
// recent hit and correctly gets no wash.
let fxLastHitAt = 0, fxLastHitAttr = null;
// ---- chain scenes (B8 -> V3 stage 2, proposal 1.4). The pop is
// the CARD ITSELF (round B showed a name-only panel), its number
// slams onto the lower edge, and after the hold it TRAVELS to its
// chip in the bar — the landing ties the foreground card to its
// slot in the stack. Solving brings the link back to the
// foreground with a gold ignition; a negated link gets no gold —
// it grays out and leaves, so "negated" reads at board centre.
function fxChainChipEl(n) {
  const chips = document.querySelectorAll('#chainbar .link');
  return chips && chips[n - 1] ? chips[n - 1] : null;
}
// ---- redesign B (proto 案2 / p2b): the landed state of a chain
// link. When a pop lands on its chip, the floating CHAIN word is
// absorbed into the bar — the bar's CHAIN label turns gold with a
// gold underline and the landed chip keeps a gold frame. #chainbar
// is rebuilt by render() via innerHTML, so a class the FX layer
// pasted on would vanish at the next render: the landed set lives
// HERE, on the module side, and render() reads it when it paints
// the bar. Entries are pruned when the chain empties (render and
// the fx diff both clear), when it shrinks / is rebuilt (the diff
// clears on a length drop), and per-link when the link now sitting
// at that number is a different card (render-time prune).
let fxChainLanded = new Map(); // link number -> code (null when the code is unknown)
function fxChainPruneLanded(chain) {
  if (!chain || !chain.length) { fxChainLanded.clear(); return; }
  for (const [n, code] of [...fxChainLanded]) {
    const l = chain[n - 1];
    if (!l || (code != null && l.code !== code)) fxChainLanded.delete(n);
  }
}
function fxChainApplyLanded() { // paint the absorbed state onto the CURRENT bar DOM (between renders)
  if (!fxChainLanded.size) return;
  const lbl = document.querySelector('#chainbar .chainlbl');
  if (lbl) lbl.classList.add('landed');
  document.querySelectorAll('#chainbar .link').forEach((chip, i) => { if (fxChainLanded.has(i + 1)) chip.classList.add('landed'); });
}
function fxChainMarkLanded(n, code) {
  if (!n) return;
  fxChainLanded.set(n, code != null ? code : (fxChainLanded.get(n) || null));
  fxChainApplyLanded();
}
// V4-3: from the 2nd link, the word CHAIN stands up above the pop,
// letter by letter (30 ms stagger), and stays while the chain is
// the foreground event. Redesign B (p2b): it does NOT outlive the
// presentation — it fades out into the landing (the last 150 ms of
// its duration), because at the landing the word is absorbed into
// the chain bar's label (fxChainMarkLanded). Callers pass the
// duration of their own presentation (chain pop 950, set tilt 820).
let fxChainWordScene = null;
function fxChainWord(cx, cy, durMs, t0) {
  const layer = fxLayerEl(); if (!layer) return;
  if (fxChainWordScene && !fxChainWordScene.dead) { fxChainWordScene.dead = true; if (fxChainWordScene.cleanup) fxChainWordScene.cleanup(); }
  const dur = durMs || 950;
  const d = document.createElement('div');
  d.className = 'fx3-chainword';
  d.style.left = cx + 'px'; d.style.top = cy + 'px'; d.style.opacity = '0';
  d.innerHTML = '<span>C</span><span>H</span><span>A</span><span>I</span><span>N</span>';
  layer.appendChild(d);
  const spans = [...d.children];
  const wordDef = { kind: 'chainword', dur };
  if (t0 != null) wordDef.t0 = t0;
  const sc = fxAddScene(Object.assign(wordDef, {
    render(t) {
      d.style.opacity = String(Math.min(fxSeg(t, 130, 250), 1 - fxSeg(t, dur - 150, dur)));
      spans.forEach((sp, i) => {
        const u = FXE.settle(fxSeg(t, 150 + i * 30, 310 + i * 30));
        sp.style.transform = 'translateY(' + (10 * (1 - u)).toFixed(1) + 'px) scale(' + (0.6 + 0.4 * u).toFixed(3) + ')';
        sp.style.opacity = String(u);
      });
    },
    onDone() { try { d.remove(); } catch (e) {} if (fxChainWordScene === sc) fxChainWordScene = null; },
  }));
  sc.cleanup = () => { try { d.remove(); } catch (e) {} };
  fxChainWordScene = sc;
}
function fxChainSceneV3(n, code, deckKey, con) {
  const layer = fxLayerEl(); if (!layer) return;
  const app = $('app'); if (!app) return;
  const ar = fxRel(app);
  const W = 104, H = 142;
  // Redesign B (p2a): zero occlusion while the chain builds / holds.
  // The pop's lower edge used to cover the link chips under it
  // (~13 px in the audit frame). The whole bundle — pop card, rim
  // and the CHAIN word — is lifted as ONE piece until the card's
  // bottom edge sits 4 px above the chain bar's top edge. The lift
  // is computed from the measured rects at scene creation (in the
  // prototype's environment it came to 58 px; that number is an
  // outcome of the geometry, never a constant), and it is applied
  // ONCE, here, as the creation position — no per-frame writes,
  // and neither the bar nor the board layout moves.
  const baseCy = ar.y + ar.h * 0.34;
  let lift = 0;
  const barEl0 = $('chainbar');
  if (barEl0) {
    const br = fxRel(barEl0);
    if (br.w > 0 || br.h > 0) lift = Math.max(0, Math.ceil((baseCy + H / 2) - (br.y - 4)));
  }
  const cx = ar.cx, cy = baseCy - lift;
  const card = fxPlaceGhost(code, false, { cx, cy }, W, H, deckKey);
  if (!card) return;
  card.style.zIndex = 6;
  card.dataset.chainLift = String(lift);
  if (lift > 0) fxRecord('chainlift', { n, lift });
  // V4: the white rim is a preset-shadow overlay that only ever
  // changes opacity/transform — the card itself gets no per-frame
  // boxShadow write.
  const rimEl = fxNode('fx3-chainrim', cx, cy, W, H);
  if (rimEl) { rimEl.style.opacity = '0'; rimEl.style.zIndex = 7; }
  const no = document.createElement('div'); no.className = 'fx3-chainno'; no.textContent = n; card.appendChild(no);
  // landing target: this link's own chip (fall back to the bar centre)
  let tx = cx, ty = cy, chip = fxChainChipEl(n);
  if (chip) { const r = fxRel(chip); if (r.w > 0) { tx = r.cx; ty = r.cy; } }
  if (tx === cx && ty === cy) { const bar = $('chainbar'); if (bar) { const r = fxRel(bar); if (r.w > 0) { tx = r.cx; ty = r.cy; } } }
  const dx = tx - cx, dy = ty - cy;
  // L5: from the 2nd link, a glowing cord + a travelling pulse join
  // the previous chip to the new one (V4: canvas, in drawLow)
  let linkPts = null;
  if (n >= 2) {
    const prevChip = fxChainChipEl(n - 1);
    if (prevChip && chip) {
      const r1 = fxRel(prevChip), r2 = fxRel(chip);
      if (Math.hypot(r2.cx - r1.cx, r2.cy - r1.cy) > 4) linkPts = { x1: r1.cx, y1: r1.cy, x2: r2.cx, y2: r2.cy };
    }
    fxChainWord(cx, cy - H / 2 - 40);
  }
  // fx-ui round: the dwell scales with the amount of information —
  // a long effect text earns a longer at-rest read before the card
  // travels to its chip (間の配分は情報量で決める). hold extends ONLY
  // the rest segment; arrival (220) and travel (250) are unchanged.
  const holdMs = Math.max(0, Math.min(450, Math.round((cardText(code).length - 130) * 1.1)));
  const DUR = 950 + holdMs, TV0 = 700 + holdMs, TV1 = 950 + holdMs;
  fxAddScene({
    kind: 'chainpop', dur: DUR, winLow: [[0, DUR]],
    // beat: the next major presentation waits out this pop's read —
    // the opponent's chain builds link by link instead of stacking.
    beat: DUR - 100 + (con != null && con !== HP ? 180 : 40),
    drawLow(ctx, t) {
      if (t < 150) { // rim light runs once around the popped card
        const u = fxSeg(t, 0, 150), a0 = -Math.PI / 2 + u * Math.PI * 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        ctx.globalAlpha = .9 * (1 - .4 * u);
        ctx.beginPath(); ctx.arc(cx, cy, 58, a0 - .5, a0 + .5); ctx.stroke();
        ctx.restore();
      }
      const ru = fxSeg(t, 60, 300); // soft ring behind the slamming number
      if (ru > 0 && ru < 1) fxDrawSoftRing(ctx, cx, cy + H / 2 + 1, 26 * (0.6 + 0.75 * FXE.outCubic(ru)), '#59d8f2', .8 * (1 - ru), .12);
      if (linkPts) {
        const du = fxSeg(t, 150, 400), la = .85 * (1 - fxSeg(t, TV1 - 150, TV1));
        if (du > 0 && la > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#59d8f2'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
          ctx.globalAlpha = .55 * la;
          ctx.beginPath(); ctx.moveTo(linkPts.x1, linkPts.y1); ctx.lineTo(fxLerp(linkPts.x1, linkPts.x2, du), fxLerp(linkPts.y1, linkPts.y2, du)); ctx.stroke();
          ctx.restore();
          if (t >= 150) { const pu = ((t - 150) % 600) / 600; fxDrawGlow(ctx, fxLerp(linkPts.x1, linkPts.x2, pu * du), fxLerp(linkPts.y1, linkPts.y2, pu * du), 10, '#59d8f2', .8 * la); }
        }
      }
    },
    render(t) {
      // L1: the card arrives by 220 ms (settle curve overshoots, then rests); white rim ignites in 80 ms
      const s = 0.7 + 0.3 * FXE.settle(fxSeg(t, 0, 220));
      // L4: TV0-TV1 the card travels FLIP-style to its chip and lands small
      const u = FXE.inOut(fxSeg(t, TV0, TV1));
      const sc2 = fxLerp(s, Math.max(0.14, 26 / H), u);
      card.style.transform = 'translate(' + (dx * u).toFixed(1) + 'px,' + (dy * u).toFixed(1) + 'px) scale(' + sc2.toFixed(3) + ')';
      const rim = t < 80 ? t / 80 : 1 - fxSeg(t, 260, 480);
      if (rimEl) { rimEl.style.transform = card.style.transform; rimEl.style.opacity = String(0.95 * Math.max(0, rim) * (1 - fxSeg(t, TV1 - 60, TV1))); }
      card.style.opacity = String(1 - fxSeg(t, TV1 - 60, TV1));
      // L2: the number slams 1.6 -> 1.0 over 60-220 (its ring is the drawLow soft ring now)
      const ns = 1.6 - 0.6 * FXE.settle(fxSeg(t, 60, 220));
      no.style.transform = 'translateX(-50%) scale(' + ns.toFixed(3) + ')';
      no.style.opacity = String(1 - fxSeg(t, TV1 - 60, TV1));
    },
    onDone() {
      card.remove();
      if (rimEl) rimEl.remove();
      // redesign B (p2b): the landing absorbs the CHAIN word into
      // the bar — flag this link as landed (module-side, so the
      // state survives render()'s innerHTML rebuild of the bar)
      fxChainMarkLanded(n, code);
      if (chip) fxAnim(chip, [{ transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' }); // the chip swells on landing
    },
  });
}
function fxChainSolveSceneV3(n, code, neg, deckKey, con) {
  const layer = fxLayerEl(); if (!layer) return;
  const app = $('app'); if (!app) return;
  const ar = fxRel(app);
  const cx = ar.cx, cy = ar.y + ar.h * 0.34, W = 104, H = 142;
  // V4: the link FLIPs back from its own chip — it starts at the
  // chip's rect (position + scale) and arrives centre at 180 ms
  let sx = cx, sy = cy, s0 = 0.8;
  const chip = fxChainChipEl(n);
  if (chip) { const r = fxRel(chip); if (r.w > 0) { sx = r.cx; sy = r.cy; s0 = Math.max(0.1, r.h / H); } }
  const card = fxPlaceGhost(code, false, { cx, cy }, W, H, deckKey);
  if (!card) return;
  card.style.zIndex = 6;
  const no = document.createElement('div'); no.className = 'fx3-chainno'; no.textContent = n;
  if (neg) no.style.color = '#b9b9b9';
  card.appendChild(no);
  // V4: frames/glow are preset-shadow overlays + a preset-filter
  // gray copy — opacity cross-fades only, no per-frame writes of
  // boxShadow / filter.
  const glowEl = neg ? null : fxNode('fx3-goldglow', cx, cy, W, H);
  if (glowEl) { glowEl.style.opacity = '0'; glowEl.style.zIndex = 7; }
  const frameEl = fxNode(neg ? 'fx3-grayframe' : 'fx3-goldframe', cx, cy, W, H);
  if (frameEl) { frameEl.style.opacity = '0'; frameEl.style.zIndex = 7; }
  let grayCopy = null;
  if (neg) { grayCopy = fxPlaceGhost(code, false, { cx, cy }, W, H, deckKey); if (grayCopy) { grayCopy.style.filter = 'grayscale(1)'; grayCopy.style.opacity = '0'; grayCopy.style.zIndex = 7; } }
  fxAddScene({
    kind: 'chainsolve', dur: 450,
    // beat: a chain unwinds link by link — the next solve (or the
    // next action) waits for this link's flip-and-land to read.
    beat: 470 + (con != null && con !== HP ? 150 : 0),
    cues: neg ? [] : [{ at: 200, fn: () => fxSpawnBurst('low', { seed: (Math.random() * 1e9) | 0, o: [cx, cy], n: 10, life: [380, 620], speed: [14, 46], ang: [-Math.PI / 2, 0.8], grav: -50, size: [2.5, 5], cols: ['#ffd94d', '#ffe9a8'], alpha: .95 }) }],
    render(t) {
      const u = FXE.snap(fxSeg(t, 0, 180));
      const sink = 8 * fxSeg(t, 300, 450);
      const tr = 'translate(' + ((sx - cx) * (1 - u)).toFixed(1) + 'px,' + ((sy - cy) * (1 - u) + sink).toFixed(1) + 'px) scale(' + fxLerp(s0, 1, u).toFixed(3) + ')';
      card.style.transform = tr;
      const fade = 1 - fxSeg(t, 330, 450);
      card.style.opacity = String(fade);
      if (glowEl) { // V4: ignition moved back to 200-330; on exit the
        // glow dies FIRST (330-400), then the card sinks away
        glowEl.style.transform = tr;
        glowEl.style.opacity = String(fxSeg(t, 200, 330) * (1 - fxSeg(t, 330, 400)));
      }
      if (frameEl) {
        frameEl.style.transform = tr;
        frameEl.style.opacity = String((neg ? fxSeg(t, 120, 300) : fxSeg(t, 200, 330)) * fade);
      }
      if (grayCopy) { // negated: the gray copy takes over 120-300, no gold anywhere
        grayCopy.style.transform = tr;
        grayCopy.style.opacity = String(fxSeg(t, 120, 300) * fade);
      }
    },
    onDone() { card.remove(); if (glowEl) glowEl.remove(); if (frameEl) frameEl.remove(); if (grayCopy) grayCopy.remove(); },
  });
}
// ---- set S/T activation (B9): the card tips into the chain
// presentation — tilted, white-rimmed — it never flips inside its zone
function fxSetActivate(code, linkNo, targetKey, deckKey, con) {
  const layer = fxLayerEl(); if (!layer) return;
  const app = $('app'); if (!app) return;
  // fx-ui round: a set card flipping up is a major beat like any
  // other activation — book its slot so it does not fire on top of
  // the previous action; the WAAPI tilt and its scenes start at the
  // booked time (delay on the same FX-clock reading).
  const beatStart = fxBookBeat((con != null && con !== HP) ? 800 : 580);
  const beatDelay = Math.max(0, beatStart - fxTimeMs);
  const ar = fxRel(app);
  const d = fxPlaceGhost(code, false, { cx: ar.cx, cy: ar.y + ar.h * 0.36 }, 74, 96, deckKey); if (!d) return;
  // Redesign B (p2c, audit C3): when a SET S/T becomes link 2+, the
  // tilt path speaks the SAME grammar as a hand / field activation —
  // until now it had neither the CHAIN word nor a gold frame, so a
  // set trap joining the chain read as a lesser event. The word
  // stands by the chain bar (centred over it, 16 px above its top
  // edge, as in the prototype) and the gold frame (the preset
  // .fx3-goldframe layer — opacity only, never a per-frame shadow
  // write) sits over the flipped card's own tile. The frame is over
  // the face-up tile, so it does not depend on the card-back art.
  if (linkNo >= 2) {
    // setact word seat (bigfix-1115, defect confirmed by the
    // triage round): the word used to stand 16px above the chain
    // bar — but in the current layout the bar itself sits at the
    // very top of the screen (y=0), so the word landed at
    // y −30..−1 and never appeared (measured on the published
    // build, CDP cast + DOM sampling). The word now follows the
    // normal activation grammar (fxChainSceneV3): it stands above
    // the presentation card itself — here the tilted pop (74x96
    // at 36% height) — clamped so it can never leave the screen.
    const wx = ar.cx, wy = Math.max(14, ar.y + ar.h * 0.36 - 96 / 2 - 40);
    fxChainWord(wx, wy, 820, beatStart);
    if (!targetKey && duelState && duelState.players) { // fallback: locate the tile from the standing state by code
      for (let con = 0; con < 2 && !targetKey; con++) {
        const P = duelState.players[con];
        if (!P || !P.szone) continue;
        const si = P.szone.findIndex(c => c && c.code === code);
        if (si >= 0) targetKey = con + ':' + E.LOC.SZONE + ':' + si;
      }
    }
    let frameEl = null;
    if (targetKey) {
      const slotEl = fxSlotEl(targetKey);
      if (slotEl) {
        const r = fxRel(slotEl);
        frameEl = fxNode('fx3-goldframe', r.cx, r.cy, Math.max(10, r.w - 2), Math.max(10, r.h - 2));
        if (frameEl) { frameEl.style.opacity = '0'; frameEl.style.zIndex = 6; }
      }
    }
    fxRecord('setactivatechain', { code, n: linkNo, frame: !!frameEl, targetKey: targetKey || null });
    fxAddScene({
      kind: 'setland', dur: 820, t0: beatStart,
      render(t) { if (frameEl) frameEl.style.opacity = String(0.95 * fxSeg(t, 40, 160) * (1 - fxSeg(t, 640, 820))); },
      onDone() { if (frameEl) frameEl.remove(); fxChainMarkLanded(linkNo, code); }, // the tilt lands like a pop: the word is absorbed into the bar
    });
  }
  // when this activation IS the chain's new link, the tilted card is
  // the foreground pop (B8) and carries the big link number itself —
  // a separate pop panel on top of it would just bury both.
  // V3 stage 2: the number SLAMS in (proposal 1.4 L2) instead of
  // sitting static for the whole presentation.
  if (linkNo) {
    d.innerHTML += '<div class="setno">' + linkNo + '</div>';
    const noEl = d.querySelector('.setno');
    if (noEl) {
      noEl.style.transformOrigin = '0 0';
      fxAddScene({ kind: 'setno', dur: 780, t0: beatStart, render(t) { noEl.style.transform = 'scale(' + (1.7 - 0.7 * FXE.settle(fxSeg(t, 40, 200))).toFixed(3) + ')'; } });
    }
  }
  d.style.transform = 'rotate(-14deg)';
  d.style.boxShadow = '0 0 0 2px #ffffff, 0 0 20px #ffffffaa';
  d.style.zIndex = 5;
  d.style.opacity = '0'; // held invisible until the booked beat starts the tilt (the WAAPI delay below)
  fxAnim(d, [{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 780, easing: 'ease-out', delay: beatDelay });
  fxKill(d, 820 + beatDelay);
}
// ---- V3 stage 3: the ace appearance scene (proposal 1.1). ONE
// timeline (4,600 ms) owns the whole event — materials, portal,
// flash, cut-in, landing — so the round-A converge/portal and the
// round-B cut-in for the same summon are suppressed (takeover is
// total or not at all). The hold is ALIVE: background vortex and
// light streaks keep turning, particles drift up, the card's glow
// breathes, and the banner's ATK/DEF count up to their real
// values. A tap skips to the exit (the tap is never consumed).
let fxAceSceneRef = null;
// stage 3: cross-batch ace takeover marker {code, con, until} —
// the state diff and the summon event land in different
// fxProcess batches, so the marker must outlive a single call.
let fxAceRecent = null;
const FX_PORTAL_COLS = { fusion: ['#b286ff', '#4a2cb2'], synchro: ['#6fe08a', '#1d7a3a'], xyz: ['#59d8f2', '#1a6f8a'], generic: ['#ffd94d', '#c9a227'], revive: ['#ffe9a8', '#c9a227'] };
function fxAceSkip() {
  const sc = fxAceSceneRef;
  if (!sc || sc.dead || sc.skipLocal != null) return;
  const local = fxTimeMs - sc.t0;
  if (local < 3900) {
    sc.skipLocal = local; sc.dur = local + 700; // exit (300) + landing (350) + margin
    // the exit/landing now happen at THIS local time, not at
    // 3900/4200 — retarget the V4 paint windows to match
    sc.winLow = [[140, 1200], [local, local + 700]];
    sc.winTop = [[Math.min(1400, local), local + 700]];
  }
}
function fxAceSceneV3(o) {
  const layer = fxLayerEl(); if (!layer) return null;
  const host = $('fxcutin'); if (!host) return null;
  const app = $('app'); if (!app) return null;
  const ar = fxRel(app);
  const slotEl = fxSlotEl(o.key);
  // geometry fallback: with no painted slot (synthetic drives), the
  // zone side uses a nominal rect on the summoner's half — the
  // presentation must still run (the cut-in is the payload)
  const zr = slotEl ? fxRel(slotEl) : { cx: ar.cx, cy: ar.y + ar.h * (o.con === HP ? 0.60 : 0.28), w: 56, h: 76 };
  const d = cardData(o.code);
  // F5: the banner's numbers are the monster's LIVE stats — the
  // callers pass the zone snapshot's values when they have them,
  // otherwise they are read off the standing state here.
  const live = (o.stats && o.stats.atk != null) ? o.stats : fxLiveStatsAt(o.key, o.code);
  const cols = FX_PORTAL_COLS[o.method] || FX_PORTAL_COLS.generic;
  const nodes = [];
  // ---- zone side (#fxlayer)
  const preglow = fxNode('fx fx3-core', zr.cx, zr.cy, Math.max(30, zr.w * 2.2), Math.max(30, zr.w * 2.2)); // L3
  if (preglow) { preglow.style.background = 'radial-gradient(circle,' + cols[0] + '88 0%,transparent 65%)'; preglow.style.opacity = '0'; nodes.push(preglow); }
  const psize = Math.max(zr.w, zr.h) * 1.35 || 60;
  const vA = fxNode('fx3-vortexA', zr.cx, zr.cy, psize, psize); // L4 outer vortex
  if (vA) { vA.style.background = 'repeating-conic-gradient(from 10deg,' + cols[0] + 'f2 0deg 16deg,' + cols[1] + '4d 16deg 34deg)'; vA.style.webkitMask = vA.style.mask = 'radial-gradient(circle,transparent 52%,#000 62%,#000 88%,transparent 96%)'; vA.style.opacity = '0'; nodes.push(vA); }
  const vB = fxNode('fx3-vortexB', zr.cx, zr.cy, psize * 0.62, psize * 0.62); // L4 inner counter-vortex
  if (vB) { vB.style.background = 'repeating-conic-gradient(from 190deg,' + cols[0] + 'd9 0deg 10deg,' + cols[1] + '33 10deg 26deg)'; vB.style.webkitMask = vB.style.mask = 'radial-gradient(circle,transparent 50%,#000 62%,#000 84%,transparent 94%)'; vB.style.opacity = '0'; nodes.push(vB); }
  // L6 converge flash is a three-tier bloom on the low canvas now (V4)
  const matGhosts = []; // L1/L2 materials (+ V4: two trail ghosts
  // under the card and a red-hot copy over it per material — the heat
  // is a preset filter on the copy, cross-faded by opacity only)
  for (const m of o.mats) {
    const pt = fxPtOfKey(m.key); if (!pt) continue;
    const gw = Math.max(10, pt.w - 2), gh = Math.max(10, pt.h - 24);
    const mDeck = deckKeyOfSeat(+m.key.split(':')[0]);
    const tr2 = fxPlaceGhost(m.code, false, pt, gw, gh, mDeck);
    if (tr2) { tr2.style.opacity = '0'; nodes.push(tr2); }
    const tr1 = fxPlaceGhost(m.code, false, pt, gw, gh, mDeck);
    if (tr1) { tr1.style.opacity = '0'; nodes.push(tr1); }
    const g = fxPlaceGhost(m.code, false, pt, gw, gh, mDeck);
    if (g) {
      const hot = fxPlaceGhost(m.code, false, pt, gw, gh, mDeck);
      if (hot) { hot.style.filter = 'brightness(2.1) saturate(1.6) hue-rotate(-18deg)'; hot.style.opacity = '0'; nodes.push(hot); }
      matGhosts.push({ el: g, hot, tr1, tr2, pt }); nodes.push(g);
    }
  }
  // Proposal S (ace path): a SYNCHRO ace also speaks the synchro
  // grammar on the zone side — the materials light (tuner = lapis
  // ring, the rest gold), their level pips ride the converge, and
  // the total stands at the zone, readable before the scrim covers
  // the board (~1000 ms). The 4600 ms timeline and the cut-in body
  // are untouched, and there is no second presentation: this decor
  // lives entirely inside the ace scene's own zone phase. When the
  // materials' levels cannot be read, nothing is added (the ace
  // scene runs exactly as before).
  let synDecor = null;
  if (o.method === 'synchro' && o.mats && o.mats.length) {
    const synInfo = fxSynchroInfo(o.mats);
    if (synInfo) {
      synDecor = fxSynchroDecor(synInfo, zr.cx, zr.cy - 30, { cx: zr.cx, cy: zr.cy });
      if (synDecor) for (const n of synDecor.nodes) nodes.push(n);
    }
  }
  const SYN_T_ACE = {
    appearBase: 40, appearStep: 20, flyBase: 150, flyStep: 30, flyDur: 280,
    glowIn: [0, 250], glowOut: [500, 560], tagOut: [480, 560],
    outlineIn: [150, 260], outlineOut: [560, 700], pipFade: [720, 900], numOut: [880, 1000],
  };
  // L17 landing rings are soft rings on the low canvas now (V4)
  const aceStart = fxBookBeat(1500); // fx-ui round: booked up front so every burst below rides the scene's own start
  const zoneGlowL = fxNode('fx3-emph', zr.cx, zr.cy, zr.w, zr.h); // L17 zone glow
  if (zoneGlowL) { zoneGlowL.style.borderColor = cols[0]; zoneGlowL.style.opacity = '0'; nodes.push(zoneGlowL); }
  fxSpawnBurst('low', { mode: 'spiral', seed: (Math.random() * 1e9) | 0, o: [zr.cx, zr.cy], n: 46, t0: aceStart + 300, life: [500, 850], r: [46, 96], turns: 1.6, size: [3, 7], cols: [cols[0], '#ffffff', cols[1]], delayMax: 300, alpha: .95 }); // L5
  fxSpawnBurst('low', { seed: (Math.random() * 1e9) | 0, o: [zr.cx, zr.cy], n: 10, t0: aceStart + 4200, life: [300, 520], speed: [40, 120], ang: [0, Math.PI * 2], grav: 380, dragK: 1.6, size: [2, 5], cols: ['#ffe9a8', '#ffffff'], alpha: .8 }); // L17 dust
  // ---- presentation side (#fxcutin)
  host.innerHTML = ''; host.className = 'on';
  const hmk = (cls) => { const n2 = document.createElement('div'); n2.className = cls; host.appendChild(n2); nodes.push(n2); return n2; };
  const scrim = hmk('scrim'); scrim.style.opacity = '0'; // L7
  // L8 backdrop + streaks: V4 R4 — drawn as rotating rasters in drawTop, no DOM layers
  const vw = Math.min(window.innerWidth || 390, 430);
  const cw = Math.round(Math.min(250, vw * 0.62)), chh = Math.round(cw * 1.38);
  const after1 = hmk('bigcard'); after1.style.width = cw + 'px'; after1.style.height = chh + 'px'; after1.style.opacity = '0'; after1.style.filter = 'brightness(1.5) saturate(1.3)'; // L9 V4 afterimages, 55/120 ms behind the card
  after1.innerHTML = '<div class="nm' + kindCls(o.code) + '">' + cardName(o.code) + '</div>';
  const after2 = hmk('bigcard'); after2.style.width = cw + 'px'; after2.style.height = chh + 'px'; after2.style.opacity = '0'; after2.style.filter = 'brightness(1.5) saturate(1.3)';
  after2.innerHTML = '<div class="nm' + kindCls(o.code) + '">' + cardName(o.code) + '</div>';
  const card = hmk('bigcard'); card.style.width = cw + 'px'; card.style.height = chh + 'px'; card.style.opacity = '0'; // L9
  artApply(after1, o.code, true, deckKeyOfSeat(o.con)); artApply(after2, o.code, true, deckKeyOfSeat(o.con)); artApply(card, o.code, true, deckKeyOfSeat(o.con));
  card.style.boxShadow = '0 0 42px ' + cols[0] + '77, 0 6px 24px #000c'; // static frame shadow, set once; the breathing glow is canvas now (V4)
  card.innerHTML = '<div class="nm' + kindCls(o.code) + '">' + cardName(o.code) + '</div>';
  const banner = hmk('banner'); banner.style.opacity = '0'; // L12/L13
  banner.innerHTML = '<div class="cn">' + cardName(o.code) + '</div><div class="rule"></div><div class="cs">' + (d && (d.type & 0x1) ? 'ATK ' + live.atk + ' ／ DEF ' + live.def : '') + '</div>';
  const ruleEl = banner.querySelector('.rule');
  const csEl = banner.querySelector('.cs');
  const ccx = ar.cx, ccy = ar.y + ar.h * 0.40;
  const ringMk = () => { const r = hmk('fx fx3-ring'); r.style.left = (ccx - 32) + 'px'; r.style.top = (ccy - 32) + 'px'; r.style.width = '64px'; r.style.height = '64px'; r.style.borderColor = cols[0]; r.style.opacity = '0'; return r; };
  const ringA = ringMk(), ringB = ringMk(); // L10
  fxSpawnBurst('top', { seed: (Math.random() * 1e9) | 0, o: [ccx, ccy], n: 24, t0: aceStart + 950, life: [380, 720], speed: [120, 300], ang: [0, Math.PI * 2], grav: 300, dragK: 2.2, size: [3, 7], cols: [cols[0], '#ffffff', cols[1]], alpha: .95 }); // L11
  fxSpawnBurst('top', { seed: (Math.random() * 1e9) | 0, o: [ccx, ccy + 40], n: 26, t0: aceStart + 1300, life: [1800, 2600], speed: [8, 26], ang: [-Math.PI / 2, .9], grav: -14, dragK: .4, size: [2, 5], cols: [cols[0], '#ffffff'], delayMax: 800, alpha: .55 }); // L14
  const portalAngle = (te) => { const ds = (te - 300) / 1000; if (ds <= 0) return 0; if (ds < 0.4) return 625 * ds * ds; return 100 + 500 * (ds - 0.4); };
  const sc = fxAddScene({
    kind: 'ace', dur: 4600, winLow: [[140, 1200], [4150, 4600]], winTop: [[740, 4600]], t0: aceStart,
    cues: [{ at: 700, fn: () => playSe('summon_big') }], // L6 is the SE sync point A (the landing sound of the special summon)
    // V4 (proposal 追記 V4-1): the light layers — funnel core + rim
    // at the zone, material heat, the 700 ms three-tier flash bloom
    // and the landing soft rings (low canvas); the breathing hold
    // glow and the exit implosion ring (top canvas).
    drawLow(ctx, t) {
      const te = sc.skipLocal != null && t > sc.skipLocal ? 3900 + (t - sc.skipLocal) : t;
      const po = fxSeg(te, 300, 380) * (1 - fxSeg(te, 1020, 1180));
      if (po > 0) { // dark funnel core + rim light breathing with the spin-up
        const spin = fxSeg(te, 300, 700);
        fxDrawGlow(ctx, zr.cx, zr.cy, fxLerp(30, 86, spin), '#05030a', .55 * po, false);
        fxDrawSoftRing(ctx, zr.cx, zr.cy, psize * .40, cols[0], (.25 + .55 * spin + .08 * Math.sin(te / 37)) * po, .10);
      }
      for (const mg of matGhosts) { // white heat at each converging material
        const cu = FXE.inCubic(fxSeg(te, 150, 550));
        if (cu > 0 && cu < 1) fxDrawGlow(ctx, fxLerp(mg.pt.cx, zr.cx, cu), fxLerp(mg.pt.cy, zr.cy, cu), 26, '#ffffff', .5 * cu);
      }
      if (te > 700 && te < 860) { // L6: the flash, as a three-tier bloom
        const fl = Math.sin(Math.PI * fxSeg(te, 700, 860));
        fxDrawGlow(ctx, zr.cx, zr.cy, 52, '#ffffff', .95 * fl);
        fxDrawGlow(ctx, zr.cx, zr.cy, 120, cols[0], .55 * fl);
        fxDrawGlow(ctx, zr.cx, zr.cy, 215, cols[0], .30 * fl);
      }
      if (te >= 4200) { // L17: landing soft rings, 60 ms stagger
        const u1 = fxSeg(te, 4200, 4520); if (u1 > 0 && u1 < 1) fxDrawSoftRing(ctx, zr.cx, zr.cy, 32 * (0.5 + 0.8 * FXE.outCubic(u1)), cols[0], .9 * (1 - u1), .12);
        const u2 = fxSeg(te, 4260, 4580); if (u2 > 0 && u2 < 1) fxDrawSoftRing(ctx, zr.cx, zr.cy, 32 * (0.5 + 0.8 * FXE.outCubic(u2)), cols[0], .7 * (1 - u2), .12);
      }
    },
    drawTop(ctx, t) {
      const te = sc.skipLocal != null && t > sc.skipLocal ? 3900 + (t - sc.skipLocal) : t;
      // V4 R4: the swirl backdrop + counter-rotating streaks as
      // canvas rasters (they were DOM conic layers — the repaint
      // cost the distributions kept flagging in the hold phase)
      const bgIn = fxSeg(te, 750, 1100), bgOut = 1 - fxSeg(te, 3900, 4200);
      if (bgIn > 0 && bgOut > 0) {
        const rotTe = Math.min(te, 3900);
        fxDrawRotRaster(ctx, fxConicRaster(cols[0], 430, 14, 30, .19), ccx, ccy, ((rotTe - 750) * 12 / 1000) % 360, .85 * bgIn * bgOut);
        fxDrawRotRaster(ctx, fxConicRaster('#fff0c8', 520, 2, 18, .14), ccx, ccy, -((rotTe - 750) * 6 / 1000) % 360, .7 * bgIn * bgOut);
      }
      if (te < 1400) return;
      const cardOp = fxSeg(te, 900, 1030) * (1 - fxSeg(te, 3900, 4200));
      if (cardOp <= 0) return;
      const exitU = fxSeg(te, 3900, 4200), shrink = 1 - .45 * exitU;
      const ph = 2 * Math.PI * (te - 1400) / 2400;
      fxDrawGlow(ctx, ccx, ccy, 200 * shrink, cols[0], (.30 + .08 * Math.sin(ph)) * cardOp);
      fxDrawGlow(ctx, ccx, ccy, 130 * shrink, '#ffe9a8', (.14 + .05 * Math.sin(ph + 1.2)) * cardOp);
      if (exitU > 0 && exitU < 1) fxDrawSoftRing(ctx, ccx, ccy, 190 * shrink, cols[0], .4 * exitU, .14); // the glow collapses inward before the scrim lifts
    },
    render(t) {
      const te = sc.skipLocal != null && t > sc.skipLocal ? 3900 + (t - sc.skipLocal) : t;
      // L1/L2: materials glow red-hot (the preset-filter copy fades
      // in over the card), trail ghosts ride at 66% / 33% of the
      // path, then everything converges into the point (V4)
      for (const mg of matGhosts) {
        const glow = FXE.outCubic(fxSeg(te, 0, 250));
        const cu = FXE.inCubic(fxSeg(te, 150, 550));
        const op = 1 - fxSeg(te, 500, 560);
        const tr = 'translate(' + ((zr.cx - mg.pt.cx) * cu).toFixed(1) + 'px,' + ((zr.cy - mg.pt.cy) * cu).toFixed(1) + 'px) scale(' + (1 - 0.78 * cu).toFixed(3) + ')';
        mg.el.style.transform = tr;
        mg.el.style.opacity = String(op);
        if (mg.hot) { mg.hot.style.transform = tr; mg.hot.style.opacity = String(glow * op); }
        const trailIn = fxSeg(te, 150, 250);
        for (const tp of [[mg.tr1, .66, .30], [mg.tr2, .33, .15]]) {
          if (!tp[0]) continue;
          const cuT = cu * tp[1];
          tp[0].style.transform = 'translate(' + ((zr.cx - mg.pt.cx) * cuT).toFixed(1) + 'px,' + ((zr.cy - mg.pt.cy) * cuT).toFixed(1) + 'px) scale(' + (1 - 0.78 * cuT).toFixed(3) + ')';
          tp[0].style.opacity = String(tp[2] * op * trailIn);
        }
      }
      // Proposal S (ace path): the synchro decor rides the same
      // zone phase — lights with the 0-250 ms glow, pips converge
      // with the material ghosts (150-560 ms), the total is read
      // and gone before the scrim finishes rising (750-1000 ms)
      if (synDecor) synDecor.render(te, SYN_T_ACE);
      // L3: the zone lights before the portal opens
      if (preglow) preglow.style.opacity = String(0.85 * fxSeg(te, 250, 380) * (1 - fxSeg(te, 480, 800)));
      // L4: rotation RAMPS 0 -> 500 deg/s (300-700), inner ring counter-rotates at -1.6x
      if (vA || vB) {
        const th = portalAngle(te);
        const ps = 0.55 + 0.45 * FXE.settle(fxSeg(te, 300, 700));
        const po = fxSeg(te, 300, 380) * (1 - fxSeg(te, 1020, 1180));
        if (vA) { vA.style.transform = 'rotate(' + th.toFixed(1) + 'deg) scale(' + ps.toFixed(3) + ')'; vA.style.opacity = String(po); }
        if (vB) { vB.style.transform = 'rotate(' + (-1.6 * th).toFixed(1) + 'deg) scale(' + ps.toFixed(3) + ')'; vB.style.opacity = String(po); }
      }
      // L6: the converge flash is the drawLow three-tier bloom now
      // L7/L8: scrim in; background vortex + streaks turn for the
      // WHOLE hold — but the exit is two-stage (V4): the rotation
      // freezes at 3900 and the scrim only lifts from 3980
      const holdOut = 1 - fxSeg(te, 3900, 4200);
      const rotTe = Math.min(te, 3900);
      if (scrim) scrim.style.opacity = String(0.78 * fxSeg(te, 750, 1000) * (1 - fxSeg(te, 3980, 4200)));
      // (the swirl backdrop is drawn in drawTop as rasters, R4)
      // L9/L15/L16: card settles in (its breathing glow is the
      // drawTop canvas now) and sinks 6 px as it exits
      if (card) {
        const sIn = 1.35 - 0.35 * FXE.settle(fxSeg(te, 900, 1350));
        const sOut = 1 - 0.15 * fxSeg(te, 3900, 4200);
        card.style.transform = 'translate(-50%,-50%) translateY(' + (6 * fxSeg(te, 3900, 4200)).toFixed(1) + 'px) scale(' + (sIn * sOut).toFixed(3) + ')';
        card.style.opacity = String(fxSeg(te, 900, 1030) * holdOut);
      }
      // L9 V4: two afterimages trail the card's entrance by 55/120 ms
      for (const ap of [[after1, 55, .30], [after2, 120, .14]]) {
        if (!ap[0]) continue;
        const teL = te - ap[1];
        if (teL >= 900 && te < 2100) {
          const sL = 1.35 - 0.35 * FXE.settle(fxSeg(teL, 900, 1350));
          ap[0].style.transform = 'translate(-50%,-50%) scale(' + sL.toFixed(3) + ')';
          ap[0].style.opacity = String(ap[2] * (1 - fxSeg(teL, 1200, 1900)) * fxSeg(teL, 900, 1030));
        } else ap[0].style.opacity = '0';
      }
      // L10: burst rings, 150 ms apart
      if (ringA) { const u = FXE.outCubic(fxSeg(te, 950, 1550)); ringA.style.transform = 'scale(' + (0.4 + 1.2 * u).toFixed(3) + ')'; ringA.style.opacity = String(0.8 * (1 - u) * (te >= 950 ? 1 : 0)); }
      if (ringB) { const u = FXE.outCubic(fxSeg(te, 1100, 1700)); ringB.style.transform = 'scale(' + (0.4 + 1.2 * u).toFixed(3) + ')'; ringB.style.opacity = String(0.7 * (1 - u) * (te >= 1100 ? 1 : 0)); }
      // L12/L13: banner snaps in; V4 stagger — the name lands, the
      // gold rule draws (1180-1400). fx-ui round 2 (F5): the stats
      // no longer count up from 0 over the printed base values —
      // that window read as ATK 0 / DEF 0 on a standing monster
      // and landed on the wrong total for anything modified. The
      // live values are set in the banner markup at build time
      // and simply land with the banner.
      if (banner) {
        banner.style.opacity = String(fxSeg(te, 1100, 1400) * holdOut);
        banner.style.transform = 'translateX(' + (-26 * (1 - FXE.snap(fxSeg(te, 1100, 1400)))).toFixed(1) + 'px)';
        if (ruleEl) { ruleEl.style.transform = 'scaleX(' + fxSeg(te, 1180, 1400).toFixed(3) + ')'; ruleEl.style.opacity = String(fxSeg(te, 1100, 1400) * holdOut); }
      }
      // L17: the landing beat on the real board zone (the rings are
      // drawLow soft rings now; the zone glow stays DOM)
      if (zoneGlowL) zoneGlowL.style.opacity = String(0.9 * Math.sin(Math.PI * fxSeg(te, 4200, 4550)));
    },
    onDone() {
      for (const n of nodes) { try { n.remove(); } catch (e) {} }
      if (host.className === 'on') host.className = '';
      fxAceSceneRef = null;
    },
  });
  fxAceSceneRef = sc;
  return sc;
}
// ---- keycard spell/trap activation cut-in (user, 2026-11-04):
// a key card that is a SPELL or TRAP gets an ace-grade presentation
// when it ACTIVATES — the same trigger that raises the BGM ladder
// (the codes come from KEYCARD_ACTIVATE_CODES, the keycard
// definitions themselves, never a per-name branch in the FX code).
// The summon ace scene is built around materials converging on an
// empty zone, so an activation — the card already stands in its
// S/T zone — takes the same STAGE instead: a gold frame stands
// over the card's own tile, the scrim rises, and the card itself
// stands large with its name banner. Shorter than the summon
// scene (2400 ms): an activation usually sits inside a chain and
// must not hold the duel up. While it runs it OWNS the event —
// fxRoundBEvents skips the generic fxSetActivate tilt pop for the
// same activation, so the two never stack. Any tap skips to the
// exit, like the ace scene.
let fxKeycardSceneRef = null;
function fxKeycardSkip() {
  const sc = fxKeycardSceneRef;
  if (!sc || sc.dead || sc.skipLocal != null) return;
  const local = fxTimeMs - sc.t0;
  if (local < 2000) { sc.skipLocal = local; sc.dur = local + 420; }
}
function fxKeycardCutin(code, con, key) {
  const layer = fxLayerEl(); if (!layer) return null;
  const host = $('fxcutin'); if (!host) return null;
  const app = $('app'); if (!app) return null;
  const ar = fxRel(app);
  const cols = FX_PORTAL_COLS.generic;
  const nodes = [];
  // zone side: the gold frame over the activating card's own tile
  // (the card does not move; the frame is what says this one is
  // the key card — the same preset fxSetActivate uses for chain
  // links, held for the whole presentation here)
  let frameEl = null;
  const slotEl = key ? fxSlotEl(key) : null;
  if (slotEl) {
    const r = fxRel(slotEl);
    frameEl = fxNode('fx3-goldframe', r.cx, r.cy, Math.max(10, r.w - 2), Math.max(10, r.h - 2));
    if (frameEl) { frameEl.style.opacity = '0'; frameEl.style.zIndex = 6; nodes.push(frameEl); }
  }
  // presentation side (#fxcutin): scrim, the big card (big art
  // file, top-anchored; unlisted key S/T fall back to the shared
  // placeholder through the .bigcard class background, exactly
  // like the summon cut-in), the name banner, burst rings.
  host.innerHTML = ''; host.className = 'on';
  const hmk = (cls) => { const n2 = document.createElement('div'); n2.className = cls; host.appendChild(n2); nodes.push(n2); return n2; };
  const scrim = hmk('scrim'); scrim.style.opacity = '0';
  const vw = Math.min(window.innerWidth || 390, 430);
  const cw = Math.round(Math.min(250, vw * 0.62)), chh = Math.round(cw * 1.38);
  const card = hmk('bigcard'); card.style.width = cw + 'px'; card.style.height = chh + 'px'; card.style.opacity = '0';
  artApply(card, code, true, deckKeyOfSeat(con));
  card.style.boxShadow = '0 0 42px ' + cols[0] + '77, 0 6px 24px #000c';
  card.innerHTML = '<div class="nm' + kindCls(code) + '">' + cardName(code) + '</div>';
  const banner = hmk('banner'); banner.style.opacity = '0';
  const d = cardData(code);
  banner.innerHTML = '<div class="cn">' + cardName(code) + '</div><div class="rule"></div><div class="cs">' + (d && (d.type & 0x4) ? '罠カード' : '魔法カード') + '</div>';
  const ruleEl = banner.querySelector('.rule');
  const ccx = ar.cx, ccy = ar.y + ar.h * 0.40;
  const ringMk = () => { const r = hmk('fx fx3-ring'); r.style.left = (ccx - 32) + 'px'; r.style.top = (ccy - 32) + 'px'; r.style.width = '64px'; r.style.height = '64px'; r.style.borderColor = cols[0]; r.style.opacity = '0'; return r; };
  const ringA = ringMk(), ringB = ringMk();
  const kcStart = fxBookBeat(1500); // fx-ui round: booked up front so the burst rides the same start as the scene
  fxSpawnBurst('top', { seed: (Math.random() * 1e9) | 0, o: [ccx, ccy], n: 20, t0: kcStart + 350, life: [380, 720], speed: [120, 300], ang: [0, Math.PI * 2], grav: 300, dragK: 2.2, size: [3, 7], cols: [cols[0], '#ffffff', cols[1]], alpha: .95 });
  const sc = fxAddScene({
    kind: 'keycardact', dur: 2400, t0: kcStart,
    render(t) {
      const te = sc.skipLocal != null && t > sc.skipLocal ? 2000 + (t - sc.skipLocal) : t;
      const holdOut = 1 - fxSeg(te, 2000, 2320);
      if (frameEl) frameEl.style.opacity = String(0.95 * fxSeg(te, 0, 160) * (1 - fxSeg(te, 1900, 2320)));
      if (scrim) scrim.style.opacity = String(0.78 * fxSeg(te, 150, 400) * (1 - fxSeg(te, 2050, 2320)));
      if (card) {
        const sIn = 1.35 - 0.35 * FXE.settle(fxSeg(te, 300, 750));
        const sOut = 1 - 0.15 * fxSeg(te, 2000, 2320);
        card.style.transform = 'translate(-50%,-50%) translateY(' + (6 * fxSeg(te, 2000, 2320)).toFixed(1) + 'px) scale(' + (sIn * sOut).toFixed(3) + ')';
        card.style.opacity = String(fxSeg(te, 300, 430) * holdOut);
      }
      if (ringA) { const u = FXE.outCubic(fxSeg(te, 350, 950)); ringA.style.transform = 'scale(' + (0.4 + 1.2 * u).toFixed(3) + ')'; ringA.style.opacity = String(0.8 * (1 - u) * (te >= 350 ? 1 : 0)); }
      if (ringB) { const u = FXE.outCubic(fxSeg(te, 500, 1100)); ringB.style.transform = 'scale(' + (0.4 + 1.2 * u).toFixed(3) + ')'; ringB.style.opacity = String(0.7 * (1 - u) * (te >= 500 ? 1 : 0)); }
      if (banner) {
        banner.style.opacity = String(fxSeg(te, 500, 800) * holdOut);
        banner.style.transform = 'translateX(' + (-26 * (1 - FXE.snap(fxSeg(te, 500, 800)))).toFixed(1) + 'px)';
        if (ruleEl) { ruleEl.style.transform = 'scaleX(' + fxSeg(te, 580, 800).toFixed(3) + ')'; ruleEl.style.opacity = String(fxSeg(te, 500, 800) * holdOut); }
      }
    },
    onDone() {
      for (const n of nodes) { try { n.remove(); } catch (e) {} }
      if (host.className === 'on') host.className = '';
      fxKeycardSceneRef = null;
    },
  });
  fxKeycardSceneRef = sc;
  return sc;
}
// ---- ace cut-in (B6, legacy path for arrivals the stage-3 scene
// does not take over — revivals): portal flash on the zone (round
// A) -> the scrim dims the field -> the card, large, with a
// name/ATK/DEF banner. ~4.7 s; any tap skips it.
let fxCutinTimer = null, fxCutinGen = 0;
function fxCutinShow(code, deckKey, con) {
  const host = $('fxcutin'); if (!host) return;
  ++fxCutinGen;
  const d = cardData(code);
  // F5: same live-stats rule as the ace banner — when the seat
  // is known, the numbers come from the monster standing on
  // that seat's field, not from the printed card.
  let liveSt = null;
  if (con != null && duelState && duelState.players && duelState.players[con]) {
    const c = duelState.players[con].mzone.find(m => m && m.code === code);
    if (c && c.curAtk != null) liveSt = { atk: c.curAtk, def: c.curDef };
  }
  const st = liveSt || (d ? { atk: d.atk, def: d.def } : null);
  const vw = Math.min(window.innerWidth || 390, 430);
  const w = Math.round(Math.min(250, vw * 0.62)), h = Math.round(w * 1.38);
  host.innerHTML = '<div class="scrim"></div>' +
    '<div class="bigcard" style="width:' + w + 'px;height:' + h + 'px;' + artCss(code, true, deckKey) + '"><div class="nm' + kindCls(code) + '">' + cardName(code) + '</div></div>' +
    '<div class="banner"><div class="cn">' + cardName(code) + '</div>' +
    '<div class="cs">' + (d && (d.type & 0x1) && st ? 'ATK ' + st.atk + ' ／ DEF ' + st.def : '') + '</div></div>';
  host.className = 'on';
  const sc = host.querySelector('.scrim'); fxAnim(sc, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
  const bc = host.querySelector('.bigcard');
  fxAnim(bc, [
    { transform: 'translate(-50%,-50%) scale(.68)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
  ], { duration: 400, easing: 'ease-out' });
  const bn = host.querySelector('.banner'); fxAnim(bn, [{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 160, easing: 'ease-out' });
  if (fxCutinTimer) clearTimeout(fxCutinTimer);
  fxCutinTimer = setTimeout(() => fxCutinHide(), 4400);
}
function fxCutinHide() {
  if (fxAceSceneRef && !fxAceSceneRef.dead) return; // V3 stage 3: the ace scene owns the host (tap = its skip)
  const host = $('fxcutin'); if (!host || host.className !== 'on') return;
  const gen = ++fxCutinGen;
  if (fxCutinTimer) { clearTimeout(fxCutinTimer); fxCutinTimer = null; }
  [...host.children].forEach(ch => fxAnim(ch, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in' }));
  setTimeout(() => { if (fxCutinGen === gen) { host.className = ''; host.innerHTML = ''; } }, 280);
}
document.addEventListener('pointerdown', () => { if (fxAceSceneRef && !fxAceSceneRef.dead) fxAceSkip(); else if (fxKeycardSceneRef && !fxKeycardSceneRef.dead) fxKeycardSkip(); else fxCutinHide(); }, true); // tap anywhere skips; never consumes the tap
// ---- in-place position changes (B9): flips and ATK<->DEF rotation
function fxRoundBChanged(ch, evs, prev, cur) {
  const [con, loc] = ch.key.split(':').map(Number);
  const b = ch.before, a = ch.after;
  if (!b || !a || b.code !== a.code) return;
  const bUp = (b.pos & E.POS_FACEUP) !== 0, aUp = (a.pos & E.POS_FACEUP) !== 0;
  if (!bUp && aUp) { // face-down -> face-up: white flash + edge-on flip
    fxWhiteFlash(ch.key);
    const tile = document.querySelector('.slot[data-zone="' + ch.key + '"] .tile');
    if (tile) fxAnim(tile, [
      { transform: 'scaleX(1)' }, { transform: 'scaleX(.06)', offset: 0.45 }, { transform: 'scaleX(1)' },
    ], { duration: 430, easing: 'ease-in-out' });
    fxRecord('flip', { code: a.code });
    return;
  }
  if (bUp && aUp && loc === E.LOC.MZONE) { // attack <-> defense: the card body rotates
    const bDef = (b.pos & E.POS_DEFENSE) !== 0, aDef = (a.pos & E.POS_DEFENSE) !== 0;
    if (bDef !== aDef) {
      const inner = document.querySelector('.slot[data-zone="' + ch.key + '"] .tile .inner');
      if (inner) fxAnim(inner, aDef
        ? [{ transform: 'rotate(0deg) scale(1)' }, { transform: 'rotate(90deg) scale(.82)' }]
        : [{ transform: 'rotate(90deg) scale(.82)' }, { transform: 'rotate(0deg) scale(1)' }], { duration: 330, easing: 'ease-in-out' });
      fxRecord('poschange', { code: a.code, to: aDef ? 'def' : 'atk' });
    }
  }
}
function fxRoundBEvents(evs, prev, cur, diff) {
  const st = diff.state;
  // redesign D (p4b): the opponent's action name tag reads the
  // same event batch (see fxOppTagsFromEvents for its strict
  // public-events-only scope)
  fxOppTagsFromEvents(evs, st);
  // ---- ace cut-in (B6; V3 stage 3: arrivals the ace scene took
  // over are skipped here — the scene already presented them)
  if (fxSettings.cutin) {
    for (const ev of evs) {
      if ((ev.kind === 'summon' || ev.kind === 'spsummon') && ev.code != null && FX_CUTIN_CODES.has(ev.code)) {
        // arrivals pass already owns this summon (the marker
        // survives across fxProcess batches; the state diff and
        // the summon event routinely land in different batches)
        if (fxAceRecent && fxAceRecent.code === ev.code && fxAceRecent.con === ev.con && fxTimeMs <= fxAceRecent.until) { fxAceRecent = null; continue; }
        // fallback: the event beat the state diff — take the
        // summon over from here so it still gets exactly one
        // presentation, the scene (materials unknown on this
        // path; the presentation runs without the converge)
        let key = null;
        for (const k in cur.z) { const ze = cur.z[k]; if (ze && ze.code === ev.code && k.split(':')[0] === String(ev.con) && k.split(':')[1] === String(E.LOC.MZONE)) { key = k; break; } }
        const ze = key ? cur.z[key] : null;
        const sc = key ? fxAceSceneV3({ code: ev.code, key, con: ev.con, method: null, stats: (ze && ze.atk != null) ? { atk: ze.atk, def: ze.def } : null, mats: [] }) : null;
        if (sc) { fxRecord('cutin', { code: ev.code, via: 'acescene-event' }); fxAceRecent = { code: ev.code, con: ev.con, until: fxTimeMs + 8000 }; continue; }
        if (fxAceSceneRef && !fxAceSceneRef.dead) continue; // an ace scene is presenting; never poster over it
        fxCutinShow(ev.code, deckKeyOfSeat(ev.con), ev.con);
        fxRecord('cutin', { code: ev.code });
      }
    }
  }
  // ---- keycard spell/trap activations (user, 2026-11-04): the
  // ace-grade stage, on the BGM ladder's own trigger (an
  // 'activate' event for a KEYCARD_ACTIVATE_CODES code). When the
  // presentation runs it owns the event — the generic set S/T
  // tilt below stands down for it, so the two never stack. With
  // the cut-in setting off, or while an ace scene is presenting,
  // the generic presentation keeps the activation as before.
  const keyActOwned = new Set();
  if (fxSettings.cutin) {
    for (const ev of evs) {
      if (ev.kind !== 'activate' || ev.code == null || !KEYCARD_ACTIVATE_CODES.has(ev.code)) continue;
      if (fxAceSceneRef && !fxAceSceneRef.dead) continue; // never poster over an ace scene
      if (fxKeycardSceneRef && !fxKeycardSceneRef.dead) continue; // one keycard stage at a time
      let key = null;
      for (const k in cur.z) { const ze = cur.z[k]; if (ze && ze.code === ev.code && k.split(':')[0] === String(ev.con) && k.split(':')[1] === String(ev.loc)) { key = k; break; } }
      const scK = fxKeycardCutin(ev.code, ev.con, key);
      if (scK) { keyActOwned.add(ev); fxRecord('keycardact', { code: ev.code }); fxRecord('cutin', { code: ev.code, via: 'keycardact' }); }
    }
  }
  // ---- chain growth is computed first: a set S/T activation that
  // IS the new link merges its tilt pop with the chain pop (B8+B9)
  const grew = cur.links.length > prev.links.length;
  const newLink = grew ? cur.links[cur.links.length - 1] : null;
  let popDone = false;
  // ---- set S/T activations (B9): SZONE activations tip into the
  // chain presentation; activations from hand/grave keep the
  // existing showcase side
  for (const ev of evs) {
    if (ev.kind !== 'activate' || ev.loc !== E.LOC.SZONE) continue;
    if (keyActOwned.has(ev)) continue; // the keycard stage owns this activation (no stacking)
    const isNewLink = !!(newLink && ev.code === newLink.code && ev.con === newLink.con);
    // redesign B (p2c): the raw chain link carries the set card's
    // own zone (con/loc/seq) — pass it so fxSetActivate can put the
    // gold frame on that exact tile
    let targetKey = null;
    if (isNewLink && st && Array.isArray(st.chain)) {
      const raw = st.chain[cur.links.length - 1];
      if (raw && raw.loc === E.LOC.SZONE && raw.seq != null) targetKey = raw.con + ':' + raw.loc + ':' + raw.seq;
    }
    fxSetActivate(ev.code, isNewLink ? cur.links.length : 0, targetKey, deckKeyOfSeat(ev.con), ev.con);
    if (isNewLink) popDone = true;
    fxRecord('setactivate', { code: ev.code });
  }
  // ---- attacks (B7 -> V3 stage 2 scene)
  let lastAtkAttr = null;
  const atkList = fxAttackKeys(evs, st);
  for (const ev of evs) {
    if (ev.kind === 'damage') fxLastHitAt = performance.now();
    if (ev.kind !== 'attack') continue;
    const d = ev.code != null ? cardData(ev.code) : null;
    const attr = d ? d.attribute : null;
    lastAtkAttr = attr;
    fxLastHitAt = performance.now(); fxLastHitAttr = attr;
    const ak = atkList.find(x => x.ev === ev) || {};
    let aKey = ak.aKey || null, tKey = ak.tKey || null;
    if (!aKey && ev.code != null) { // fallback: find the attacker in the standing snapshot
      for (const k of Object.keys(cur.z)) {
        const e2 = cur.z[k], parts = k.split(':').map(Number);
        if (e2 && e2.code === ev.code && parts[0] === ev.con && parts[1] === E.LOC.MZONE) { aKey = k; break; }
      }
    }
    const direct = ev.direct || !tKey;
    const aPt = aKey ? fxPtOfKey(aKey) : null;
    let tPt = null, targetCode = null, destroyed = false;
    if (direct) { // direct attack: the line runs to the LP plate + banner
      const lpEl = fxLpEl(1 - ev.con);
      tPt = lpEl ? fxRel(lpEl) : null;
    } else {
      tPt = tKey ? fxPtOfKey(tKey) : null;
      const dep = diff.departed.find(dd => dd.key === tKey);
      const standing = cur.z[tKey];
      targetCode = dep ? dep.entry.code : (standing ? standing.code : null);
      destroyed = !!dep && evs.some(e2 => e2.kind === 'destroy' && e2.code === dep.entry.code);
    }
    if (aPt && tPt) {
      const sc = fxAttackSceneV3({ aPt, tPt, attr, direct, targetCode, destroyed, tDeck: deckKeyOfSeat(tKey ? +tKey.split(':')[0] : 1 - ev.con) });
      if (sc) fxLastAttackScene = { t0: sc.t0, defCon: 1 - ev.con, aPt, tPt, attr, code: ev.code, aKey };
    }
    if (direct) fxAtkBanner();
    fxRecord('attackline', { code: ev.code, direct: !!direct });
    if (direct) fxRecord('directattack', { code: ev.code });
    else fxRecord('impact', { code: ev.code, attr });
  }
  // fx-ui round: if this batch declared an attack but no attack
  // scene took its stashed SEs (geometry failure), fire them now —
  // late truth beats silence, and nothing leaks into the next battle.
  if (fxPendingBattleSe) { const p = fxPendingBattleSe; fxPendingBattleSe = null; if (p.atk) playSe(p.atk); if (p.hit) playSe(p.hit, p.hitVol); }
  // ---- finisher (B7): only the blow that ends the duel gets the
  // full-screen wash (attribute-tinted); the result overlay follows.
  // Keyed on the winner transition + a recent hit (see fxLastHitAt)
  if (cur.winner != null && prev.winner == null && fxLastHitAt && performance.now() - fxLastHitAt < 5000) {
    fxFinisherSceneV3(lastAtkAttr != null ? lastAtkAttr : fxLastHitAttr, 1 - cur.winner);
    fxRecord('finisher', { attr: lastAtkAttr != null ? lastAtkAttr : fxLastHitAttr });
  }
  // ---- chain (B8): newest link pops forward; solving is recorded
  // (its glow lives on the bar chip in render). Skipped when the new
  // link is a set S/T activation — its tilt pop already carries the
  // number (see fxSetActivate)
  if (grew && !popDone) {
    const n = cur.links.length;
    fxChainSceneV3(n, cur.links[n - 1].code, deckKeyOfSeat(cur.links[n - 1].con), cur.links[n - 1].con);
    fxRecord('chainpop', { n, code: cur.links[n - 1].code });
  } else if (grew) {
    fxRecord('chainpop', { n: cur.links.length, code: cur.links[cur.links.length - 1].code, via: 'tilt' });
  }
  if (cur.solving !== prev.solving && cur.solving > 0) {
    fxRecord('chainsolving', { n: cur.solving });
    const link = cur.links[cur.solving - 1];
    if (link) fxChainSolveSceneV3(cur.solving, link.code, !!link.neg, deckKeyOfSeat(link.con), link.con);
  }
  // ---- LP (B7 -> V3 stage 2 -> Redesign F -> BU-72): the counter
  // counts on the FX clock. BU-72 classification, per seat/batch:
  //  - attack-scheduled drop (an attack scene for this seat started
  //    <400 ms ago — the predicate that schedules the count):
  //    BATTLE damage. The numeral and the hit SE land on the
  //    scene's impact (t0+280) and the count starts 60 ms after
  //    the impact (t0+340) — sound, numeral and shock on one
  //    point, the counter chasing (the old attack+400 count start
  //    is superseded). No chip of any kind (no double presentation).
  //  - any other drop: split by the batch's events — 'pay' events
  //    (MSG_PAY_LPCOST) are LP COSTS (the gold chip, unchanged),
  //    'damage' events are EFFECT damage, which now takes the SAME
  //    numeral grammar as battle damage, presented at the batch
  //    instant together with the count. A drop no event explains
  //    (e.g. an LPUPDATE sync) falls back to effect damage.
  //  - a rise: a heal — the green numeral rides the count scene
  //    (the reversed grammar: swell + rise, no shake).
  //  - while a finisher scene owns the seat, NO numeral and NO
  //    chip: its drain is the presentation (guard inherited).
  //  - BU-77: the same holds for a LETHAL drop whose winner has
  //    not arrived yet (the core delivers MSG_WIN in a trailing
  //    batch — test-fx FXB4b/c). Without this the loop creates a
  //    numeral the trailing finisher kills ~instantly (observed
  //    69 ms, never visible), so the lethal blow's presentation
  //    is the finisher's drain either way the batches land.
  for (let p = 0; p < 2; p++) {
    if (cur.lp[p] === prev.lp[p]) continue;
    if (fxLpShown[p] == null) fxLpShown[p] = prev.lp[p];
    const delta = cur.lp[p] - prev.lp[p];
    const lethal = cur.lp[p] <= 0; // this drop ends the duel: the finisher owns it
    const finisherOwns = !!(fxLpScenes[p] && !fxLpScenes[p].dead && fxLpScenes[p].kind === 'finisher');
    let countStartAt = null, numAtFx = null, num = null;
    if (delta < 0 && fxLastAttackScene && fxLastAttackScene.defCon === p && fxTimeMs - fxLastAttackScene.t0 < 400) {
      countStartAt = fxLastAttackScene.t0 + 340;
      numAtFx = fxLastAttackScene.t0 + 280;
      if (!finisherOwns && !lethal) {
        num = { amount: -delta, heal: false };
        fxRecord('dmgnum', { player: p, amount: -delta, tier: fxDmgTier(-delta), battle: true });
      }
    } else if (delta < 0 && !finisherOwns) {
      const loss = -delta;
      let payAmt = 0, dmgAmt = 0;
      for (const ev of evs) {
        if (ev.player !== p || ev.amount == null) continue;
        if (ev.kind === 'pay') payAmt += ev.amount;
        else if (ev.kind === 'damage') dmgAmt += ev.amount;
      }
      // Reconcile the event split with the actual net loss: an
      // unexplained remainder reads as effect damage; if the events
      // overshoot the net (a heal offset the same batch), trim
      // damage first, then pay, so the presentations always sum
      // to the loss.
      if (payAmt + dmgAmt < loss) dmgAmt += loss - (payAmt + dmgAmt);
      else if (payAmt + dmgAmt > loss) {
        let excess = payAmt + dmgAmt - loss;
        const cutD = Math.min(dmgAmt, excess); dmgAmt -= cutD; excess -= cutD;
        payAmt -= excess;
      }
      if (payAmt > 0) { fxLpChip(p, 'pay', payAmt, 0); fxRecord('lpchip', { player: p, chip: 'pay', amount: payAmt, signed: -payAmt, variant: 'pay', down: false }); } // BU-149: the chip seats in-plate now, it no longer drifts down below the payer's digits
      if (dmgAmt > 0 && !lethal) { num = { amount: dmgAmt, heal: false }; fxRecord('dmgnum', { player: p, amount: dmgAmt, tier: fxDmgTier(dmgAmt), battle: false }); }
    } else if (delta > 0 && !finisherOwns) {
      num = { amount: delta, heal: true };
      fxRecord('healnum', { player: p, amount: delta, tier: fxDmgTier(delta) });
    }
    fxLpCount(p, cur.lp[p], countStartAt, num ? { num, numAtFx } : null);
    fxRecord('lpchange', { player: p, from: prev.lp[p], to: cur.lp[p] });
  }
}
function fxResetRoundB() {
  if (fxCutinTimer) { clearTimeout(fxCutinTimer); fxCutinTimer = null; }
  fxCutinGen++;
  fxLastHitAt = 0; fxLastHitAttr = null;
  fxLastAttackScene = null;
  for (let p = 0; p < 2; p++) {
    if (fxLpScenes[p]) { const s = fxLpScenes[p]; s.dead = true; if (s.cleanup) s.cleanup(); fxLpScenes[p] = null; }
    fxLpShown[p] = null;
    // BU-77 round 2: the numeral owns the plate micro-shake now,
    // and a duel reset wipes its scene without cleanup — a shake
    // frozen mid-flight must not survive onto the next duel.
    const pl = fxLpPlate(p); if (pl) pl.style.transform = '';
  }
}
// Test surface (same spirit as window.__layout / window.__bgm). process/snap
// let test-fx drive the diff pipeline with synthetic state pairs so each
// grammar is asserted deterministically, not just observed in live duels.
window.__fx = {
  log: fxLog,
  get error() { return fxError; },
  get ready() { return !!fxPrev; },
  process: fxProcess,
  reset: fxResetDuel,
  settings: fxSettings, // round B (B11): the same object the prompt UI reads
  cutinOn: () => { const h = $('fxcutin'); return !!h && h.className === 'on'; },
  lpShown: (con) => fxLpShown[con],
  // redesign D (p4b): the live opponent-action name tag's text, or
  // null when no tag is up — harnesses assert its wording (and, for
  // sets, the ABSENCE of the hidden card's name) against this
  oppTagText: () => { const el = document.querySelector('#fxlayer .fx-oppnametag'); return el ? el.textContent : null; },
  // redesign B (p2b): the landed-link flags behind the chain bar's
  // gold absorption — read them, or stand a link as landed, so
  // harnesses verify the render() output against the flag itself
  chainLanded: () => [...fxChainLanded.keys()].sort((a, b) => a - b),
  markChainLanded: (n, code) => fxChainMarkLanded(n, code),
  finisherGateMs: () => fxFinisherGateMs(), // redesign G: the result gate, readable for verification
  awaitFinisherGate: (readGate, maxWaitMs) => awaitFinisherGate(readGate, maxWaitMs), // fix-a07bu19-1117 (A-07): the loop-until-0 wait, testable with a scripted gate
  phaseSeated: () => { const pi = $('phaseinfo'); return !!pi && pi.classList.contains('fx-seated'); }, // redesign E: the settled phase state
  // BU-92: the live turn banner's text (main + sub), or null when
  // no banner is up — the banner element IS the input lock, so
  // non-null also means input is locked. turnCut lets a harness
  // exercise the same release the decision-UI openers trigger.
  turnBannerText: () => { const el = document.querySelector('#fxlayer .fx-turn'); return el ? el.textContent : null; },
  turnCut: () => fxTurnBannerCut(),
  // BU-98: the prompt funnel's hold, exposed so a harness can
  // stand in for humanAnswerer and verify a prompt presented at
  // the flip waits out the banner's full span.
  turnHold: () => fxTurnBannerHold(),
  clearChainLanded: () => fxChainLanded.clear(),
  // V3 stage 1 foundation surface: the shared clock, the scene
  // registry, the particle budget and the hit-stop — so harnesses
  // verify the foundation's numbers, not just its wiring.
  now: () => fxTimeMs,
  scenes: () => fxScenes.map(s => ({ kind: s.kind, t0: Math.round(s.t0), dur: s.dur })),
  particles: () => fxParticlesAliveAt(fxTimeMs),
  hitStop: (ms) => fxHitStop(ms),
  stress: () => fxStressScene(),
  spawnBurst: (cv, b) => fxSpawnBurst(cv, b),
};

// ---------------------------------------------------------------- rendering
function tileHTML(card, con, actKey, loc) {
  if (!card) return '';
  const faceUp = (card.pos & E.POS_FACEUP) !== 0;
  // defense rotation is a MONSTER-zone concept only: in the core's
  // position encoding a spell/trap is 0x5 face-up / 0xa face-down,
  // which ALWAYS intersects POS_DEFENSE (0xC) — an unguarded bit test
  // rotated every S/T tile 90 degrees (user report 2026-11-03)
  const isDef = loc === E.LOC.MZONE && (card.pos & E.POS_DEFENSE) !== 0;
  const showFace = faceUp || con === HP;
  // the owner's own face-down cards (user design 2026-11-03): no plain
  // back and no 「裏」 badge — the back pattern is veiled over the real
  // face, which ghosts through with a slow opacity breath (.setown).
  // Opponent face-down cards keep the plain back (showFace false).
  const ownSet = con === HP && !faceUp && card.code != null;
  const nm = showFace && card.code != null ? cardName(card.code) : '';
  const ctrTotal = card.counters ? (Array.isArray(card.counters) ? card.counters.reduce((a, c) => a + (c.count || 0), 0) : card.counters) : 0;
  // board-tile kind frame (user decision 2026-11-04, variant 1): on
  // the board the name band is covered by the art, so a face-up tile
  // carries the kind class on .tile itself and the stylesheet draws a
  // 2px frame in the card-kind frame color. Gated on faceUp
  // specifically — an opponent's face-down card AND the owner's own
  // set card get no kind class at all (information asymmetry). The
  // class sits on .tile, which never rotates, so a defense tile's
  // 90-degree inner rotation cannot disturb the upright frame.
  const kindTile = faceUp && card.code != null ? kindCls(card.code) : '';
  return '<div class="tile' + kindTile + (isDef ? ' def' : '') + (showFace ? '' : ' back') + (ownSet ? ' setown' : '') +
    (card.materials >= 2 ? ' mats2' : card.materials === 1 ? ' mats1' : '') +
    (actKey && actionMap.has(actKey) ? ' actionable' : '') + '"' +
    (actKey ? ' data-act="' + actKey + '"' : '') + '>' +
    ((card.materials || isXyzCode(card.code)) ? '<div class="mats">×' + (card.materials || 0) + '</div>' : '') +
    (ctrTotal ? '<div class="ctrs">◉' + ctrTotal + '</div>' : '') +
    // marks chip: a child of .tile (never of the rotating
    // .inner), so a defense tile's marks stay upright; same
    // visibility rule as the face itself. layout-fix J5: not in
    // the spell/trap zone — a monster lying there as a Continuous
    // Spell (《ラビリンス・ウォール・シャドウ》②) is not a monster
    // while it lies there, and its monster marks misread.
    (showFace && card.code != null && (loc !== E.LOC.SZONE || !isMonster(card.code)) ? marksChipHTML(card.code) : '') +
    // the artwork lives INSIDE .inner (round B): in defense position
    // the whole inner — art + name band — rotates 90 degrees, while
    // the corner badges (.mats/.ctrs) and the stat strip stay upright.
    // The .art layer is the ONLY drawing of the card face: the tile's
    // own background must stay plain, or an unrotated copy of the face
    // (or of the back pattern) shows behind the rotated inner and the
    // tile reads as two overlapping cards (user report 2026-11-03).
    '<div class="inner"><div class="art"' + (showFace && card.code != null ? artInline(card.code, false, deckKeyOfSeat(con)) : '') + '></div>' +
    (ownSet ? '<div class="veil"></div>' : '') +
    // BU-65: the owner's set card keeps its name INSIDE .inner
    // only when the inner does not rotate. In defense position
    // the inner turns 90 degrees, so the band turned with it and
    // its usable length collapsed to the tile's HEIGHT run
    // (measured 26.2px painted on a 36px tile, 5-6 glyphs max) —
    // the set card read as a narrow vertical strip, not as the
    // name plate a face-up tile carries. Set cards therefore
    // render the band as a direct child of the tile, upright,
    // spanning the tile's full width exactly like the face-up
    // band (same font, same ellipsis rule — the tile width is
    // the budget). The veil stays inside .inner, untouched.
    (ownSet ? '' : (nm ? '<div class="nm' + kindCls(card.code) + '">' + nm + '</div>' : '')) +
    '</div>' +
    (ownSet && nm ? '<div class="nm' + kindCls(card.code) + '">' + nm + '</div>' : '') +
    '</div>';
}
// ATK/DEF strip rendered at the SLOT level — outside the card frame, with
// ATK/DEF labels (user spec). Live (effect-modified) values from the core
// query when available, printed values otherwise. Same visibility rule as
// the tile face: face-up cards, plus the owner's own face-down cards.
function slotStatsHTML(card, con, loc) {
  if (!card || card.code == null) return '';
  // layout-fix J5: no ATK/DEF plate in the spell/trap zone — a
  // monster lying there as a Continuous Spell has no battle
  // stats in play, and the plate made it read as a monster
  // standing in the wrong row.
  if (loc === E.LOC.SZONE) return '';
  const faceUp = (card.pos & E.POS_FACEUP) !== 0;
  if (!faceUp && con !== HP) return '';
  if (!isMonster(card.code)) return '';
  const d = cardData(card.code);
  const atk = card.curAtk != null ? card.curAtk : d.atk;
  const def = card.curDef != null ? card.curDef : d.def;
  // round B (B9): in defense position the strip stays upright outside
  // the rotated card, and the DEF line is emphasised so the form
  // reads off the numbers as well as the rotation
  const isDef = (card.pos & E.POS_DEFENSE) !== 0;
  const big5 = Math.abs(atk) >= 10000 || Math.abs(def) >= 10000 ? ' big5' : ''; // B-15 lineage: 5-digit values shrink instead of overflowing
  // layout redesign: the compact plate (see .slotplate in
  // index.html) — ATK over DEF in two stacked lines (the
  // one-line form overflowed the tile width in live play),
  // ATK gold / DEF lapis, DEF emphasised in defense position
  // while the plate itself stays upright outside the card.
  return '<div class="slotplate' + (isDef ? ' defmode' : '') + big5 + '"><span class="pl-atk">ATK <b>' + atk + '</b></span><span class="pl-def">DEF <b>' + def + '</b></span></div>';
}
function zoneRow(el, cards, con, loc) {
  el.innerHTML = cards.map((card, seq) => {
    const key = con + ':' + loc + ':' + seq;
    const hl = placeCtx && placeCtx.avail.has(key) ? ' hl' : '';
    const pk = placeCtx && placeCtx.chosen.has(key) ? ' picked' : '';
    const st = card ? slotStatsHTML(card, con, loc) : '';
    const fz = loc === E.LOC.SZONE && seq === 5;
    return '<div class="slot' + (st ? ' hs' : '') + hl + pk + (fz ? ' fzone' : '') + '" data-zone="' + key + '">' +
      // the zone number is a reference for EMPTY slots; on an
      // occupied slot the marks chip owns the top-left corner
      (card ? '' : '<span class="znum">' + (fz ? '' : (seq + 1)) + '</span>') +
      (card ? tileHTML(card, con, key, loc) + st : '') +
      '</div>';
  }).join('');
}
function pileHTML(p, con) {
  const P = duelState.players[con];
  const actGrave = [...actionMap.keys()].some(k => k.startsWith(con + ':' + E.LOC.GRAVE + ':'));
  const actExtra = [...actionMap.keys()].some(k => k.startsWith(con + ':' + E.LOC.EXTRA + ':'));
  const actRem = [...actionMap.keys()].some(k => k.startsWith(con + ':' + E.LOC.REMOVED + ':'));
  return '<div class="pile" data-pile="deck:' + con + '">デッキ <b>' + P.deckCount + '</b></div>' +
    '<div class="pile' + (actExtra ? ' actionable' : '') + '" data-pile="extra:' + con + '">EX <b>' + P.extra.length + '</b>' + (actExtra ? '<span class="pact">発動可</span>' : '') + '</div>' +
    '<div class="pile' + (actGrave ? ' actionable' : '') + '" data-pile="grave:' + con + '">墓地 <b>' + P.grave.length + '</b>' + (actGrave ? '<span class="pact">発動可</span>' : '') + '</div>' +
    '<div class="pile' + (actRem ? ' actionable' : '') + '" data-pile="removed:' + con + '">除外 <b>' + P.removed.length + '</b>' + (actRem ? '<span class="pact">発動可</span>' : '') + '</div>';
}
let duelState = null;
let renderLogTxt = null; // layout-fix J2: last band line rendered (the 《》 span wrap is rebuilt only on change)
let lastBandH = 0;       // layout-fix3 K2: last #header height (BU-73: the header inherited the band's role) — a change means the grown/shrunk header must be re-absorbed by layoutFit
let lastLogW = 0;        // layout-fix4 L1: the logline's width at the last fit — the phase button's label can narrow it WITHOUT the text changing (a new prompt), and the old fit then overflows the box; a width change re-fits even when the text is unchanged
let histFromResult = false; // layout-fix J5: the history sheet was opened from the result overlay — closing it restores the result
// B-10: the engine mirror caps its log at 60 lines; the client
// keeps its own turn-tagged copy so the history sheet can show
// what happened, with the turn it happened on.
let logHist = [], logPrev = [];
function captureLog(state) {
  const cur = state.log;
  let fresh = [];
  if (logPrev.length && cur.length >= logPrev.length && logPrev.every((v, i) => cur[i] === v)) {
    fresh = cur.slice(logPrev.length);
  } else if (logPrev.length) {
    let k = Math.min(logPrev.length, cur.length);
    while (k > 0 && logPrev.slice(logPrev.length - k).join('\n') !== cur.slice(0, k).join('\n')) k--;
    fresh = cur.slice(k);
  } else fresh = cur.slice();
  for (const t of fresh) logHist.push({ turn: state.turnCount, text: t });
  if (logHist.length > 80) logHist = logHist.slice(-80);
  logPrev = cur.slice();
}
// Detailed history (log-detail round): the engine mirror keeps a
// structured detailed stream (state.dlog) next to the headline
// log — activations with their chain links, resolution headers,
// and outcome lines (destroyed / banished / milled / LP deltas /
// stat changes), all composed from message data. The client
// captures it turn-stamped like captureLog and renders it grouped
// by turn and by chain episode, oldest first, so a duel can be
// re-read as a story. The one thing the mirror cannot do is name
// WHICH printed effect a chain link is — that needs fxmap, which
// lives here; chain entries therefore arrive structured and get
// their effect suffix at capture time from the same audited
// resolver the prompt sheets use.
let dlogPrev = [], histEntries = [];
function dlogFxSuffix(code, desc, loc) {
  const fx = resolveEffect(code, desc) || scopedEffect(code, desc, loc, 'chain');
  if (fx && fx.n) return ' の効果' + CIRCLED_NUM[fx.n - 1];
  const d = cardData(code);
  if (d && (d.type & 0x6)) return ' の発動'; // Spell/Trap: the card activation itself
  return ' の効果';
}
function dlogText(e) {
  const who = e.con === HP ? '自分' : '相手';
  // layout-fix J5: the history speaks of チェーン, never リンク
  // (the rest of the UI unified on チェーン long ago).
  if (e.k === 'act') return 'チェーン' + e.link + '：' + who + ' の ' + cardName(e.code) + dlogFxSuffix(e.code, e.desc, e.loc) + (e.tgt ? '（対象：' + e.tgt + '）' : '');
  if (e.k === 'solve') return '▼ 解決：チェーン' + e.link + ' ' + cardName(e.code) + dlogFxSuffix(e.code, e.desc, e.loc);
  if (e.k === 'neg') return who + ' の ' + cardName(e.code) + dlogFxSuffix(e.code, e.desc, e.loc) + ' の発動が無効になった（チェーン' + e.link + '）';
  if (e.k === 'dis') return who + ' の ' + cardName(e.code) + dlogFxSuffix(e.code, e.desc, e.loc) + ' の効果が無効になった（チェーン' + e.link + '）';
  return e.s || '';
}
function dlogKey(e) {
  return [e.turn, e.tp, e.ph, e.k, e.code, e.desc, e.loc, e.link, e.tgt, e.cid, e.sol, e.s].join('|');
}
function captureDLog(state) {
  const cur = state.dlog || [];
  // fx-ui round 5 (I3): the anchor must be a VALUE, not an object
  // identity. The stream crosses from the engine Worker by
  // structured clone, so every render delivers brand-new entry
  // objects — an identity anchor (cur.lastIndexOf(prevEntry))
  // never matched, and the WHOLE stream was re-appended on every
  // render (measured on the published build: 222 of 240 history
  // rows were duplicates). Align by serialized keys instead —
  // the same prefix-alignment captureLog uses for the headline
  // log: exact prefix when the stream only grew, else the longest
  // suffix-of-prev that prefixes cur (the mirror trims the head
  // past 600, which shifts the window).
  const curKeys = cur.map(dlogKey);
  let fresh;
  if (!dlogPrev.length) fresh = cur.slice();
  else if (curKeys.length >= dlogPrev.length && dlogPrev.every((v, i) => curKeys[i] === v)) {
    fresh = cur.slice(dlogPrev.length);
  } else {
    let k = Math.min(dlogPrev.length, curKeys.length);
    while (k > 0 && dlogPrev.slice(dlogPrev.length - k).join('\n') !== curKeys.slice(0, k).join('\n')) k--;
    fresh = cur.slice(k);
  }
  // Setup entries are stamped turn 0 by the engine (the opening
  // draws); the sheet groups them under turn 1 like the headline
  // log's T-numbering does (frame check: a raw 0/1 split printed
  // the ターン1 heading twice).
  for (const e of fresh) histEntries.push({ turn: Math.max(1, e.turn), tp: e.tp, ph: e.ph, k: e.k, cid: e.cid, sol: e.sol, text: dlogText(e) });
  if (histEntries.length > 500) histEntries = histEntries.slice(-500);
  dlogPrev = curKeys;
}
function openLogHistory() {
  // B-10 fix (2026-11-03, user report: 履歴ボタンが押しても何も
  // 起きない): do NOT gate on currentPrompt. SELECT_IDLECMD /
  // SELECT_BATTLECMD stay open for the player's whole turn, so the
  // old blanket guard silently swallowed the tap at every moment
  // it would actually be used. A view sheet is read-only, overlays
  // the board and never answers the pending prompt — the pile
  // sheets and the menu sheet already open over a live prompt the
  // same way, and an arriving sheet prompt reclaims the sheet via
  // sheetOpen. What still blocks: a sheet or the dock already
  // owning the screen (those prompts live there).
  if (!logHist.length && !histEntries.length) return;
  if ($('sheetwrap').classList.contains('on') || $('dock').className === 'on') return;
  // BU-62 (brushup round 2026-11-13): EVERY entry into the history
  // funnels through here (the result screen's button, the mid-bar
  // history button, a tap on the log line), so the result
  // overlay's retreat lives HERE. It used to sit only in the
  // result button's own handler; entering from anywhere else left
  // the result (z 60) painted over the sheet wrap (z 50) and the
  // history opened invisibly underneath it. sheetClose restores
  // the result via histFromResult, exactly as before.
  const resEl = $('result');
  if (resEl && resEl.style.display === 'flex') { resEl.style.display = 'none'; histFromResult = true; }
  let rows, sub;
  if (histEntries.length) {
    // Detailed rendering: chronological (oldest first — the sheet
    // opens scrolled to the newest entry), grouped by turn, with
    // chain episodes boxed and each resolution header followed by
    // its outcome lines, so activation <-> resolution correspondence
    // can be traced by eye.
    const entries = histEntries.slice(-240);
    const parts = [];
    let lastTurn = null, lastPh = null, chainOpen = false, boxCid = 0;
    const closeChain = () => { if (chainOpen) { parts.push('</div>'); chainOpen = false; boxCid = 0; } };
    for (const e of entries) {
      if (e.turn !== lastTurn) {
        closeChain();
        parts.push('<div class="logturn">ターン' + Math.max(1, e.turn) + '（' + (e.tp === HP ? '自分' : '相手') + 'のターン）</div>');
        lastTurn = e.turn; lastPh = null;
      }
      // One box per chain EPISODE: back-to-back episodes in the
      // same phase (trigger effects firing in sequence) merge
      // into a single box if the box only follows "has cid" —
      // the frame check showed three episodes in one frame.
      if (e.cid) { if (!chainOpen || boxCid !== e.cid) { closeChain(); parts.push('<div class="logchain">'); chainOpen = true; boxCid = e.cid; } }
      else closeChain();
      if (e.ph && e.ph !== lastPh) { parts.push('<div class="logphase">' + phaseJa(e.ph) + '</div>'); lastPh = e.ph; }
      const cls = 'loghistrow' + (e.k === 'solve' ? ' solve' : '') + (e.k === 'neg' || e.k === 'dis' ? ' neg' : '') + (e.sol ? ' res' : '');
      parts.push('<div class="' + cls + '">' + e.text + '</div>');
    }
    closeChain();
    rows = parts.join('');
    sub = '全 ' + histEntries.length + ' 件（古い順・効果と処理の詳細）';
  } else {
    rows = logHist.slice(-30).reverse().map(e =>
      '<div class="loghistrow"><span class="lt">T' + Math.max(1, e.turn) + '</span>' + e.text + '</div>').join('');
    sub = '直近 ' + Math.min(30, logHist.length) + ' 件（新しい順）';
  }
  // BU-62 (rest): the history is a flex sheet — title + count stay
  // pinned at the top, ONLY the entries scroll, and the close row
  // is always on screen. The old single-scroll sheet opened at the
  // newest entry with its own title scrolled out of sight.
  sheetOpenView('<div class="ttl">対戦の履歴</div><div class="sub">' + sub + '</div><div class="sheet-scroll">' + rows + '</div>' +
    '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">閉じる</button></div>');
  $('sheet').classList.add('flexsheet');
  $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
  // Open at the newest entry (the bottom of the chronological list).
  const sc = $('sheet').querySelector('.sheet-scroll');
  requestAnimationFrame(() => { try { if (sc) sc.scrollTop = sc.scrollHeight; } catch (e) {} });
}
// BU-78: the hand bar's scroll cue (see the .hcard note in
// index.html). jsdom reports 0 widths — the cue simply stays
// off there; it is a painted-state class, never a gate.
function handCueUpdate() {
  const hel = $('hand'); if (!hel) return;
  const more = hel.scrollWidth > hel.clientWidth + 1 && (hel.scrollLeft + hel.clientWidth < hel.scrollWidth - 1);
  hel.classList.toggle('canscroll', !!more);
}
// flashnotice-1116 (BU-89 residual, chainbar): the bar is 246px
// wide and scrolls, but render() rebuilds its innerHTML on every
// call, which resets scrollLeft to 0 — a 2-link chain with a
// solving tag is ~479px, so the default position cuts link 1
// mid-name and hides link 2 entirely (measured 620/700). When the
// chain's signature changes (new link / new solving link), bring
// the foreground link fully into view; otherwise restore the
// position the bar had before the rebuild, so a manual swipe is
// not yanked back. The cue is the hand's BU-78 fade pattern.
let fxChainScrollSig = null; // chain signature the bar was last scrolled for
let fxChainWide = null; // wide mode the bar was last laid out in (BU-145)
function chainbarCueUpdate() {
  const cb = $('chainbar'); if (!cb) return;
  const more = cb.scrollWidth > cb.clientWidth + 1 && (cb.scrollLeft + cb.clientWidth < cb.scrollWidth - 1);
  cb.classList.toggle('canscroll', !!more);
  // BU-150: the right fade above only ever cued links hidden on
  // the RIGHT. Once the bar auto-scrolls to a late solving link
  // (run40 620 t=299: 6 links, 4-6 shown), links 1-3 sit hidden
  // on the left with no sign but a chip sliver peeking through
  // the bar's left padding strip beside the sticky label. The
  // left cue rides ON the sticky label (a ◀ that lights while
  // scrollLeft > 1 — see .moreleft in index.html): a mask fade
  // like the right side's would fade the label itself, since
  // the label lives inside the scroller. Fired from the same
  // scroll listener and from chainbarScrollUpdate's tail, so
  // auto-scroll and manual swipe both keep it honest.
  cb.classList.toggle('moreleft', cb.scrollLeft > 1);
}
// BU-134: the dock candidate's effect text scrolls inside a
// 97px frame, but a cut-off tail reads as the end of the text
// (run 28: 《真源の帝王》② ends mid-sentence at a comma, no
// fade, no cue). While the region can scroll, its bottom edge
// fades — the hand/chainbar BU-78 pattern, vertical; once
// scrolled to the bottom the fade lifts. jsdom reports 0
// heights — the cue simply stays off there. Wired fresh on
// every dock draw (draw() rebuilds the dock's innerHTML, so the
// listeners die with the old nodes, like the click handlers).
// BU-142: the BU-134 fade alone is not enough — when the visible cut
// lands on a sentence end ("。") the text reads complete and
// the fade is too weak a hint (run 33: 《死者蘇生》①). The
// per-candidate pill (.fxcue, the fxline's next sibling) is
// the explicit, readable cue: on while the fxline can scroll
// and is not at its bottom, off at the bottom and for short
// effects. It overlays the fxline's faded tail with a negative
// top margin (zero layout growth — an in-flow row pushed the
// first candidate's 発動する 28px down at 620h, probe
// 2026-12-04). Same updater, same scroll listener.
function dockFxlineCueUpdate() {
  document.querySelectorAll('#dock .cand .fxline').forEach((fx) => {
    const can = fx.scrollHeight > fx.clientHeight + 1;
    fx.classList.toggle('canscroll', can);
    fx.classList.toggle('scrolled-end', can && fx.scrollTop + fx.clientHeight >= fx.scrollHeight - 1);
    const cue = fx.parentElement ? fx.parentElement.querySelector('.fxcue') : null;
    if (cue) cue.classList.toggle('on', can && !(fx.scrollTop + fx.clientHeight >= fx.scrollHeight - 1));
  });
}
// BU-135 follow-up (2026-11-30): the candidate LIST itself scrolls
// (.cands is the dock's flex scroller), and BU-135's thumbnails
// pushed the first candidate's 発動する button half off the bottom
// edge at 620h with 3 candidates — with no sign the list scrolls
// (the BU-134 fade is the effect text's cue, not the list's). So
// the list gets the same gold pill as the grid/action sheets
// (#gridmore / #sheetmore): visible only while more candidates sit
// below the fold (>24px, the same threshold), gone at the bottom.
// BU-136: the pill is an in-flow row of its own (not a floating
// overlay) — it used to sit just above the パス row and covered
// the first candidate's 聞かない buttons at 700h. In flow it can
// cover nothing; the list absorbs it by shrinking.
// jsdom reports 0 heights — the cue simply stays off there.
function dockCandsCueUpdate() {
  const cue = document.querySelector('#dock #dockmore'); if (!cue) return;
  const cands = document.querySelector('#dock .cands'); if (!cands) return;
  const more = cands.scrollHeight - cands.scrollTop - cands.clientHeight > 24;
  cue.style.display = more ? '' : 'none';
  if (!more) return;
  // BU-152 (2026-12-16, run45): the generic 「まだ下に続きが
  // あります」 does not say WHAT continues — in a 2-candidate dock
  // at 620h only the first candidate showed, the second sat below
  // the fold, and the big パス button was fully visible, so the
  // question could be passed without ever knowing a second
  // candidate existed. When whole candidates are still hidden
  // below the fold, the cue names them with their count (and the
  // total, so the choice's size is known before deciding); when
  // every candidate's head is already visible and only the tail
  // of the last one continues (or a single candidate's own body),
  // the generic wording stays — the effect text's own continuation
  // is the fxcue pill's job (BU-142), not this cue's. A candidate
  // counts as hidden while less than a 28px sliver of it shows
  // (9px padding + the name line: under 28px the name is not
  // readable — measured at 700h, where the second candidate's
  // 10px sliver showed nothing of its name); offsetTop is layout
  // position, so scrolling updates the count through the same
  // scroll listener. jsdom reports 0 offsets — every candidate
  // reads as visible there and the generic wording stays.
  const fold = cands.scrollTop + cands.clientHeight;
  const list = cands.querySelectorAll('.cand');
  let below = 0;
  list.forEach((cand) => {
    if (cand.offsetTop - cands.offsetTop >= fold - 28) below++;
  });
  cue.textContent = below > 0
    ? '▼ まだ下に候補が' + below + '件あります（全' + list.length + '件）'
    : '▼ まだ下に続きがあります';
}
// BU-159 (run55, 2026-12-26): at 620h with a cause row, the
// first candidate's suppression row （このチェーンでは聞かない /
// このデュエル中は聞かない) sat ENTIRELY below the candidate
// list's fold, under the 「▼まだ下に続きがあります」 cue — the
// 発動する/詳細 row showed, the 聞かない choice did not, so the
// dock read as if suppression did not exist (probe: cands
// 186/250, disrow visible height 0). BU-157's shape applied to
// the dock: only when the suppression row crosses the fold,
// compress — first the candidate's effect frame (60px -> one
// line floor 20px; the text stays reachable by its own scroll
// and the BU-142 pill), then the cause art (52 -> 30px), then
// the candidate head art (52 -> 36px) — by exactly the overflow.
// No cause row / 700h / already fitting: untouched. When the
// compression makes the list fit and the cue row collapses, the
// freed height is given back (cause art first, then the effect
// frame) so the dock does not stay over-compressed. jsdom
// reports 0 rects — no overflow, no change there.
function dockDisFitPlan(overflow, avail) {
  // fx first only down to ~2 lines (44px): at one line the
  // BU-142 pill overlays the whole visible line and no effect
  // text shows at all (probe 2026-12-26). Deeper fx compression
  // (to 20px) is the last resort, after both arts.
  const plan = { fx: 0, cause: 0, head: 0, misc: 0 };
  let need = Math.max(0, Math.ceil(overflow));
  for (const k of ['fx', 'cause', 'head', 'misc', 'fxDeep']) {
    const take = Math.min(need, Math.max(0, avail[k] || 0));
    if (k === 'fxDeep') plan.fx += take; else plan[k] = take;
    need -= take;
  }
  return plan;
}
function fitDockDisrow() {
  const dock = $('dock'); if (!dock) return;
  const cands = dock.querySelector('.cands');
  const disrow = dock.querySelector('.cand .disrow');
  if (!cands || !disrow) { dockCandsCueUpdate(); return; }
  if (!cands.clientHeight) { dockCandsCueUpdate(); return; } // jsdom: no layout, nothing to fit
  const cand = disrow.closest('.cand');
  const fx = cand ? cand.querySelector('.fxline') : null;
  const causeArt = dock.querySelector('.cause .causeart');
  const headArt = cand ? cand.querySelector('.candhead .causeart') : null;
  const overflow = () => disrow.getBoundingClientRect().bottom - cands.getBoundingClientRect().bottom;
  // idempotent: clear any earlier compression first, so the
  // fonts-ready re-fit (draw wiring) measures the true layout —
  // at first paint the context line can wrap an extra line
  // before the font lands, over-compressing by ~20px and
  // leaving the effect frame under its pill (probe 2026-12-26)
  if (fx) fx.style.maxHeight = '';
  if (causeArt) causeArt.style.height = '';
  if (headArt) headArt.style.height = '';
  const causeEl = dock.querySelector('.cause');
  const ctxEl = dock.querySelector('.ctx');
  const subEl = dock.querySelector('.sub');
  const rowEl = dock.querySelector('.row');
  for (const el of [causeEl, cand, ctxEl, subEl, rowEl]) if (el) { el.style.padding = ''; el.style.marginTop = ''; el.style.marginBottom = ''; }
  let miscDone = false;
  for (let iter = 0; iter < 4; iter++) {
    dockCandsCueUpdate();
    const over = overflow();
    if (over <= 1) break;
    const plan = dockDisFitPlan(over, {
      fx: fx ? fx.clientHeight - 44 : 0,
      cause: causeArt ? causeArt.clientHeight - 30 : 0,
      head: headArt ? headArt.clientHeight - 36 : 0,
      // padding/margin trims (~22px): the cause art below the
      // text height saves nothing, so without these the frame
      // alone absorbed the overflow and sank under its pill
      misc: miscDone ? 0 : 22,
      fxDeep: fx ? Math.min(fx.clientHeight, 44) - 20 : 0,
    });
    if (!plan.fx && !plan.cause && !plan.head && !plan.misc) break; // floors reached; the cue + scroll remain the honest signal
    if (plan.fx) fx.style.maxHeight = (fx.clientHeight - plan.fx) + 'px';
    if (plan.cause) causeArt.style.height = (causeArt.clientHeight - plan.cause) + 'px';
    if (plan.head) headArt.style.height = (headArt.clientHeight - plan.head) + 'px';
    if (plan.misc && !miscDone) {
      miscDone = true;
      if (causeEl) causeEl.style.padding = '3px 8px';
      if (cand) cand.style.padding = '6px 10px';
      if (ctxEl) ctxEl.style.marginBottom = '4px';
      if (subEl) subEl.style.marginTop = '3px';
      if (rowEl) rowEl.style.marginTop = '5px';
    }
  }
  dockCandsCueUpdate();
  // rebalance: the effect frame must keep ~2 lines visible —
  // below that the BU-142 pill overlays the whole frame and no
  // effect text shows (probe 2026-12-26: fx 26px, pill only).
  // Fund it from the arts, which compress further instead.
  if (fx && fx.clientHeight < 44 && overflow() <= 1) {
    let need = 44 - fx.clientHeight;
    if (causeArt && causeArt.clientHeight > 30) {
      const take = Math.min(need, causeArt.clientHeight - 30);
      causeArt.style.height = (causeArt.clientHeight - take) + 'px'; need -= take;
    }
    if (need > 0 && headArt && headArt.clientHeight > 36) {
      const take = Math.min(need, headArt.clientHeight - 36);
      headArt.style.height = (headArt.clientHeight - take) + 'px'; need -= take;
    }
    fx.style.maxHeight = (44 - need) + 'px';
    dockCandsCueUpdate();
  }
  // give back over-compression when the cue collapsed
  const cue = dock.querySelector('#dockmore');
  if (cue && cue.style.display === 'none') {
    let slack = -overflow() - 2;
    // the effect frame first (back to ~2 lines, then full),
    // the cause art second — restoring the art first left the
    // frame at 26px under its pill (probe 2026-12-26)
    if (slack > 0 && fx && fx.style.maxHeight) {
      const grow = Math.min(slack, 44 - fx.clientHeight);
      if (grow > 0) { fx.style.maxHeight = (fx.clientHeight + grow) + 'px'; slack -= grow; }
    }
    if (slack > 0 && causeArt && causeArt.style.height) {
      const grow = Math.min(slack, 52 - causeArt.clientHeight);
      if (grow > 0) { causeArt.style.height = (causeArt.clientHeight + grow) + 'px'; slack -= grow; }
    }
    if (slack > 0 && fx && fx.style.maxHeight) {
      const grow = Math.min(slack, 60 - fx.clientHeight);
      if (grow > 0) fx.style.maxHeight = (fx.clientHeight + grow) + 'px';
    }
    dockCandsCueUpdate();
  }
}
function chainbarScrollUpdate(state, savedScroll) {
  const cb = $('chainbar'); if (!cb) return;
  if (!cb.dataset.cueWired) {
    cb.dataset.cueWired = '1';
    cb.addEventListener('scroll', () => chainbarCueUpdate(), { passive: true });
  }
  const sig = state.chain.map((l) => (l.code || '') + ':' + (l.solved ? 1 : 0) + ':' + (l.negated ? 1 : 0)).join('|') + '#' + (state.solvingLink || 0);
  // BU-145: a 2-link chain is ~260-300px of content in a 238px bar,
  // so the narrow bar always cut something — the CHAIN label at the
  // left (scrolled off: "HAIN", run35 620) or link 2 at the right
  // (cut under the phase button's edge, run35 700). When the content
  // overflows the narrow bar AND no phase advance is on offer
  // (phaseAction null — the phase button is disabled, so covering it
  // costs no clickable control), widen the bar to the full row
  // (.wide, right:0) so every link name reads at rest. Measure in
  // narrow mode first (remove .wide, read widths), then toggle; the
  // scroll target below is re-run when the mode changes, so a
  // mode flip never leaves a stale scroll position behind.
  cb.classList.remove('wide');
  const wide = cb.scrollWidth > cb.clientWidth + 1 && !phaseAction;
  cb.classList.toggle('wide', wide);
  if (sig !== fxChainScrollSig || wide !== fxChainWide) {
    fxChainScrollSig = sig; fxChainWide = wide;
    const t = cb.querySelector('.link.solving') || cb.querySelector('.link:last-child');
    if (t) {
      // chainpill-1116: need alone lands the target's right edge
      // exactly on the bar's right edge — but the bar's right
      // padding (6px) still counts as scrollable, so the scroll
      // stops short of max, .canscroll stays on, and the 26px fade
      // dims the target's tail (live 2-link measured: scrollLeft
      // 6 vs max 12, and 55 vs 65; the newest link's last
      // character sat in the fade). Scroll 26px further so the
      // target clears the fade zone, clamped to the max scroll —
      // at max scroll the fade lifts (chainbarCueUpdate), so a
      // last-link target ends at full opacity; a middle solving
      // link ends clear of the fade with the next link peeking
      // under it as the cue. (26 must match the fade width in
      // #chainbar.canscroll in index.html.)
      const need = t.offsetLeft + t.offsetWidth - cb.clientWidth;
      const maxScroll = cb.scrollWidth - cb.clientWidth;
      cb.scrollLeft = Math.min(Math.max(need + 26, 0), Math.max(maxScroll, 0));
    }
  } else if (savedScroll != null) {
    cb.scrollLeft = savedScroll;
  }
  chainbarCueUpdate();
}
// BU-126 (fix-bu124-126-1122): hand names that share a long prefix
// collide in the 5-char band — "ライトロード・サモナー ルミナス",
// "ライトロード・アサシン ライデン" and "ライトロード・ハンター
// ライコウ" all read "ライトロ…". The band cannot grow: the hand
// is floored at 56px and the board dimensions are frozen (BU-122),
// so colliding cards show their distinguishing TAIL instead of
// their head: the last word after the final ' ' or '・' (ルミナス
// / ライデン / ライコウ), prefixed with '…' while it still fits
// the 5-glyph field. Non-colliding cards are untouched (full name
// in the DOM, CSS ellipsis as before); the preview band still
// shows the full name on tap, so the tail is a disambiguator, not
// the identification. Same-code copies share one display (the ×N
// badge already counts them). If two tails would collide too,
// those cards keep the head — no worse than today. v3 B-16 asks
// for unique identification, not the full name.
const HAND_NAME_CAP = 5;
function handNameHead(name) { return name.length <= HAND_NAME_CAP ? name : name.slice(0, HAND_NAME_CAP - 1) + '…'; }
function handNameTail(name) {
  const cut = Math.max(name.lastIndexOf(' '), name.lastIndexOf('・'));
  const word = cut >= 0 ? name.slice(cut + 1) : name;
  if (word.length >= 1 && word.length <= HAND_NAME_CAP) return word.length <= HAND_NAME_CAP - 1 ? '…' + word : word;
  return name.slice(-HAND_NAME_CAP);
}
function handNameDisplays(names) {
  const out = names.map(handNameHead);
  const groups = new Map();
  out.forEach((h, i) => { if (!groups.has(h)) groups.set(h, []); groups.get(h).push(i); });
  for (const idxs of groups.values()) {
    if (idxs.length < 2) continue;
    if (new Set(idxs.map(i => names[i])).size < 2) continue; // same-name copies: the ×N badge counts them
    for (const i of idxs) {
      const t = handNameTail(names[i]);
      // unique across the hand among different cards, counting
      // tails already assigned in this group — otherwise it trades
      // one collision for another.
      if (out.some((d, j) => j !== i && names[j] !== names[i] && d === t)) continue;
      out[i] = t;
    }
  }
  return out;
}
function render(state) {
  duelState = state;
  const me = state.players[HP], op = state.players[1 - HP];
  // round B (B7): while an LP count animation owns a counter, render
  // must not stomp it — the count lands exactly on the state value
  // BU-133 (fix-bu133-1128): the engine LP can be negative (overkill
  // until the trailing MSG_WIN batch); the plate never shows it.
  // This also covers the same-batch winner case, where render writes
  // the final value and fxLpCount returns early (finisher owns the
  // seat), so nothing would correct a negative write until the
  // finisher drain starts. Display-only clamp — the engine value
  // and the overkill accounting stay raw.
  if (!fxLpBusy(1 - HP)) $('oppLp').textContent = Math.max(0, op.lp);
  if (!fxLpBusy(HP)) $('myLp').textContent = Math.max(0, me.lp);
  // LP plates (BU-73): each side's deck name rides its own plate
  // in the central band; the opponent's hand count is the header
  // row-2 chip. The turn player's plate carries the gold frame
  // (the .turn-on inset ring + gold seat label, CSS in index.html).
  $('oppDeckName').textContent = deckDisplayName(opDeckKey);
  $('myDeckName').textContent = deckDisplayName(myDeckKey);
  $('oppHandN').textContent = op.hand.length;
  { const opP = $('oppPlate'), myP = $('myPlate');
    if (opP) opP.classList.toggle('turn-on', state.turnPlayer !== HP);
    if (myP) myP.classList.toggle('turn-on', state.turnPlayer === HP); }
  // whose-turn rides compactly (ターンN・自分／相手) at the head
  // of header row 2: the full のターン phrasing squeezed the phase
  // name — the header's primary readout — into an ellipsis in
  // live play. The phase button and the log line carry the turn's
  // owner in words.
  $('turninfo').textContent = 'ターン' + Math.max(1, state.turnCount) + '・' + (state.turnPlayer === HP ? '自分' : '相手');
  // redesign D (p4a): opponent-turn air — render() only toggles
  // the class; the lapis rim preset inside #oppField breathes by
  // CSS animation (opacity 0.55<->1.0, 2.6 s) and the dim preset
  // inside #myField fades in. No layout is touched either way.
  { const appEl = $('app'); if (appEl) appEl.classList.toggle('opp-turn', state.turnPlayer !== HP && state.winner == null); }
  // B-08: the phase readout shows the phase name only — whose
  // turn it is already lives at the head of header row 2, and the
  // long form wrapped into a 5-line collapse whenever a button
  // appeared.
  $('phaseinfo').textContent = state.phaseName ? phaseJa(state.phaseName) : '—';
  zoneRow($('oppSzone'), [0,1,2,3,4,5].map(i => op.szone[i]), 1 - HP, E.LOC.SZONE);
  // Genesis format: no Extra Monster Zones — render main monster zones 0-4
  // only. The state mirror keeps 7 slots (the core's RELOAD_FIELD always
  // serializes 7), but seq 5/6 can never be offered or occupied now.
  zoneRow($('oppMzone'), op.mzone.slice(0, 5), 1 - HP, E.LOC.MZONE);
  zoneRow($('myMzone'), me.mzone.slice(0, 5), HP, E.LOC.MZONE);
  zoneRow($('mySzone'), [0,1,2,3,4,5].map(i => me.szone[i]), HP, E.LOC.SZONE);
  $('oppPilebar').innerHTML = pileHTML(null, 1 - HP);
  $('myPilebar').innerHTML = pileHTML(null, HP);
  captureLog(state);
  captureDLog(state);
  // hand (layout redesign): the art fills the card except a 16px
  // band carrying name + stats on ONE line; the marks chip rides
  // the art's top-left corner, same seat as on the board.
  const handCounts = {};
  me.hand.forEach(c => { if (c.code != null) handCounts[c.code] = (handCounts[c.code] || 0) + 1; });
  // fix-oldbu-1116 (BU-39): while a chain question is open (tray
  // or dock), the hand cards that are not chain candidates are
  // dimmed — the same grey the idle/opponent-turn rule already
  // uses. The entry keys (con:loc:seq) are the hand keys
  // (HP:LOC.HAND:index), so membership is exact, not a name
  // match; a card that IS a candidate is never dimmed. The
  // dock/tray-open guard keeps a stale dim from surviving the
  // question: finishPrompt clears the interaction before its
  // render, so the guard is off there. Dim is look-only — the
  // tap is not blocked, matching the existing grey-out rule.
  // (Cost reasons are NOT attempted here: the only LP-cost card
  // playable from the hand in the pool is 《洗脳－ブレイン
  // コントロール》, and LP shortage is never the uniquely
  // provable cause — targets and timing can fail at once — so
  // under 「憶測の文言は出さない」 no reason line is shown.)
  const chainDimKeys = (() => {
    if (!currentPrompt || !currentPrompt.prompt || currentPrompt.prompt.name !== 'SELECT_CHAIN') return null;
    const dock = document.getElementById('dock'), tray = document.getElementById('chainui');
    const open = (dock && dock.className === 'on') || (tray && tray.classList.contains('on'));
    if (!open) return null;
    return new Set((currentPrompt.prompt.entries || []).map(e => e.con + ':' + e.loc + ':' + e.seq));
  })();
  // BU-126: colliding same-family names show their distinguishing
  // tail in the band (see handNameDisplays); the full name stays
  // in the preview band on tap.
  const handDisplays = handNameDisplays(me.hand.map(c => c.code != null ? cardName(c.code) : '？'));
  $('hand').innerHTML = me.hand.map((c, i) => {
    const key = HP + ':' + E.LOC.HAND + ':' + i;
    // BU-39: on the opponent's turn (no prompt of mine live) the
    // hand greys too, so the tap reason below reads as a state,
    // not as a dead tap.
    const act = (actionMap.has(key) ? ' actionable' : '') + (lastPlaceCard && lastPlaceCard.key === key ? ' placing' : '') +
      ((cmdPromptOpen && !actionMap.has(key)) || (!currentPrompt && state.winner == null && state.turnPlayer !== HP && !actionMap.has(key)) ? ' dim' : '') +
      (chainDimKeys && !chainDimKeys.has(key) ? ' dim' : '');
    const big5 = c.code != null && isMonster(c.code) && (Math.abs(cardData(c.code).atk) >= 10000 || Math.abs(cardData(c.code).def) >= 10000);
    // the band is the NAME's (name + stats on one 16px line
    // measured wider than the card in live play — the name was
    // squeezed out entirely); a monster's stats ride a plate at
    // the art's bottom edge, the board plate's seat.
    const band = '<div class="hband' + (c.code != null ? kindCls(c.code) : '') + '"><span class="nm">' + handDisplays[i] + '</span></div>';
    const hplate = (c.code != null && isMonster(c.code)) ? '<div class="hplate' + (big5 ? ' big5' : '') + '"><b class="a">' + cardData(c.code).atk + '</b><span class="sep">/</span><b class="d">' + cardData(c.code).def + '</b></div>' : '';
    return '<div class="hcard' + act + '" data-act="' + key + '"' + (c.code != null ? ' data-code="' + c.code + '"' : '') + '>' +
      (c.code != null && handCounts[c.code] > 1 ? '<div class="cnt">×' + handCounts[c.code] + '</div>' : '') +
      '<div class="himg"' + (c.code != null ? artInline(c.code, false, deckKeyOfSeat(HP)) : '') + '>' + (c.code != null ? marksChipHTML(c.code) : '') + hplate + '</div>' + band + '</div>';
  }).join('');
  // BU-78: while more cards wait off the right edge (only
  // reachable past the 46px shrink floor), fade that edge as
  // the scroll cue; at the scroll end the fade lifts.
  { const hel = $('hand');
    if (hel && !hel.dataset.cueWired) { hel.dataset.cueWired = '1'; hel.addEventListener('scroll', () => handCueUpdate(), { passive: true }); }
    handCueUpdate();
  }
  // opponent hand = backs in the header chip only (count); chain bar
  const cb = $('chainbar');
  // redesign B (p2b): prune the FX layer's landed flags against
  // THIS chain first (empty chain clears them; a different card at
  // a landed number drops that flag) — the bar below then paints
  // the absorbed gold straight from the surviving flags
  fxChainPruneLanded(state.chain);
  const chainScrollSaved = cb ? cb.scrollLeft : 0;
  if (state.chain.length) {
    cb.className = 'on';
    // round B (B8): with 2+ links the bundle carries a CHAIN label
    // from the moment it stacks; the newest link rides forward while
    // stacking; the solving link glows; resolved links dim
    cb.innerHTML = (state.chain.length >= 2 ? '<span class="chainlbl' + (fxChainLanded.size ? ' landed' : '') + '">CHAIN</span>' : '') + state.chain.map((l, i) => {
      const n = i + 1;
      const cls = 'link' + (state.solvingLink === n ? ' solving' : '') + (l.negated || l.disabled ? ' negated' : '') +
        (l.solved ? ' done' : '') + (fxChainLanded.has(n) ? ' landed' : '') + (!state.solvingLink && i === state.chain.length - 1 ? ' newest' : '');
      return '<span class="' + cls + '"><span class="no">' + n + '</span> ' + cardName(l.code) + (state.solvingLink === n ? '<span class="solvingtag">解決中</span>' : '') + (l.solved ? ' ✓' : '') + '</span>';
    }).join('');
    chainbarScrollUpdate(state, chainScrollSaved);
  } else {
    // layout redesign: the chain bar is an overlay on the mid
    // band and simply absent while no chain is up — the latest
    // event line and the (now permanent) 履歴 button carry the
    // idle band; the previous event lives in the history sheet.
    cb.className = '';
    cb.innerHTML = '';
    fxChainScrollSig = null;
  }
  // phase button
  const pb = $('phasebtn');
  if (phaseAction) { pb.disabled = false; pb.textContent = phaseAction.label; }
  else {
    pb.disabled = true;
    // triage-#2 fix: between prompts the game is PROCESSING
    // (opponent chain check, batch pacing) — say so, never leave
    // a dead "—" up while taps would be meaningless.
    // C-30: on the opponent's turn the disabled button says so —
    // waiting-for-the-opponent is not waiting-for-the-engine.
    pb.textContent = currentPrompt ? '選択中…' : (state.winner != null ? '—' : (state.turnPlayer !== HP ? '相手のターン' : '処理中…'));
  }
  $('header').classList.toggle('busy', !currentPrompt && !!duelState && state.winner == null);
  // The header's event line — AFTER the phase button is set, so
  // the width measured here is the width the line actually gets
  // this render (layout-fix4 L1: the hook used to run before the
  // button was labelled, so a label change narrowed the line a
  // render late and the old fit overflowed the box). layout-fix
  // J2 wrapped 《…》 names in nowrap spans — but the engine
  // composed band lines with BARE names, so the guard never
  // matched and names still split mid-word (シャド／ウ), and the
  // plain remainder split inside words too (特殊／召喚).
  // layout-fix2 J2': the engine now composes band lines with 《》
  // around names, and the line is rendered as unbreakable units
  // (nbHTML): breaks happen only between units, an over-wide
  // unit shrinks its own type.
  // layout-fix3 K2 -> BU-73: the two-line clamp is GONE (it cut
  // tails — see the CSS note) and the whole-line shrink is gone
  // too: the line stands at full type, two lines are the
  // standard form, and any residual third line grows the header,
  // whose new height layoutFit then absorbs (the refit hook
  // under the draw below).
  { const ll = $('logline');
    const txt = state.log.length ? state.log[state.log.length - 1] : '';
    const lw = ll.clientWidth;
    // layout-fix4 L1: re-fit when the TEXT changed OR the line's
    // WIDTH changed (a label change narrows the line without a
    // text change — the old fit then overflows the box by the
    // narrowed amount). ensureBandFits enforces the header-height
    // invariant after the fit (see its note).
    if (txt !== renderLogTxt || (lw && lw !== lastLogW)) {
      renderLogTxt = txt;
      ll.innerHTML = nbHTML(txt);
      nbFit(ll);
      ensureBandFits();
      if (lw) lastLogW = lw;
      const mb = $('header');
      const bh = mb ? mb.offsetHeight : 0;
      if (bh && lastBandH && Math.abs(bh - lastBandH) >= 2) { try { layoutFit(false); } catch (e) {} }
      if (bh) lastBandH = bh;
    } }
  // B-08: the button never appears/disappears (that reflowed the
  // whole phase bar); it is present and disabled when there is
  // nothing behind it, so every width in the bar is constant.
  $('menubtn').disabled = !menuActions.length;
  updatePreviewFromState(state);
}
function phaseJa(n) {
  // layout redesign: the header names the main phases in full
  // (メインフェイズ 1/2) — the readout is a display, so it takes
  // the room the mock's hierarchy gives it. phaseJaContext keeps
  // its own compact names for confirmation context lines.
  return { DRAW: 'ドロー', STANDBY: 'スタンバイ', MAIN1: 'メインフェイズ 1', BATTLE_START: 'バトル開始', BATTLE_STEP: 'バトルステップ',
    DAMAGE: 'ダメージ計算前', DAMAGE_CAL: 'ダメージ計算時', BATTLE: 'バトル', BATTLE_STEP_END: 'バトルステップ終了', MAIN2: 'メインフェイズ 2', END: 'エンド' }[n] || n;
}
// Confirmation prompts (chain / effect-yes-no) recur at MANY timings with
// the same candidate set — a set quick-play spell is re-offered at every
// phase boundary of the opponent's turn (measured in Node: 170+ prompts in
// one duel, nearly all with identical candidates). Each one IS a new
// timing: passing (SELECT_CHAIN i32 -1 / EFFECTYN i32 0) is always accepted
// (0 MSG_RETRY) and really advances the game — but a byte-identical dock
// made it look stuck. So every shown confirmation now carries the turn
// owner + phase and a per-turn sequence number that increments per prompt.
let confirmTurn = -1, confirmSeq = 0;
function phaseJaContext(n) {
  // W-27 (brushup round 3): context lines name the phase at the
  // granularity a confirmation actually needs. The battle
  // sub-steps (BATTLE_START / BATTLE_STEP / BATTLE) collapse to
  // バトルフェイズ — the player cannot act on their boundaries,
  // and バトル開始 sat one row away from the phase button's
  // destination labels, inviting a misread. The one sub-phase
  // distinction that changes what a confirmation means — a
  // damage-step timing — is named explicitly instead. The
  // phase READOUT in the header keeps the fine phaseJa names:
  // it is a display, not a context line, and the damage-step
  // readout is real information there (B-08 compression stands).
  if (n === 'BATTLE_START' || n === 'BATTLE_STEP' || n === 'BATTLE') return 'バトルフェイズ';
  if (n === 'DAMAGE' || n === 'DAMAGE_CAL') return 'ダメージ計算の確認';
  // context lines keep the compact names (W6) — the full
  // メインフェイズ 1/2 spelling belongs to the mid-band readout
  // only (phaseJa), so this table is deliberately NOT a delegate.
  return { DRAW: 'ドロー', STANDBY: 'スタンバイ', MAIN1: 'メイン1', MAIN2: 'メイン2', END: 'エンド' }[n] || n;
}
function timingText(state) {
  const ph = state.phaseName ? '・' + phaseJaContext(state.phaseName) : '';
  return (state.turnPlayer === HP ? '自分のターン' : '相手のターン') + ph;
}
// fix9396b-1115 (obs-1): the trigger wording for a phase window.
// The Start Step and the Battle Step's End Step are DIFFERENT
// windows and must not share one label — the old
// phaseJaContext(phase) + '開始時' printed the identical
// 「バトルフェイズ開始時にチェーンできます」 for both, so a
// player who had just answered "no" saw the same question again
// and read it as a swallowed tap. The end-step windows get their
// own 終了時 wording; every other phase keeps 開始時. Deliberate
// exception to the W-27 collapse (phaseJaContext folds the battle
// sub-steps to バトルフェイズ for the phase readout): the collapse
// is for the readout, but a confirmation's cause must name the
// window it actually answers.
function phaseTrigText(ph) {
  if (!ph) return 'ターン開始時';
  if (ph === 'BATTLE_STEP_END') return 'バトルステップ終了時';
  if (ph === 'BATTLE') return 'バトルフェイズ終了時';
  return phaseJaContext(ph) + '開始時';
}
function confirmTag(state) { // call ONCE per shown prompt, never per redraw
  if (state.turnCount !== confirmTurn) { confirmTurn = state.turnCount; confirmSeq = 0; }
  confirmSeq++;
  // From the FIRST confirmation, not the third: "is this the same
  // question again?" is the player's cue to use the suppression
  // exits, and it matters most on the early repeats (care audit
  // W-19; supersedes the C-27 from-the-3rd rule).
  return '（このターン' + confirmSeq + '回目の確認）';
}
// C-27: duel-long suppression for effect-activation yes/no,
// keyed per card AND effect descriptor — the exit the chain
// dock already had, which SELECT_EFFECTYN never offered.
let duelNoConfirm = new Set();
const effectYnKey = (p) => p.code + '|' + p.desc;

// ---------------------------------------------------------------- prompt UI
let sheetKind = 'prompt';
// BU-125 (fix-bu124-126-1122): the idle action sheet is a 'view'
// sheet (openActionSheet uses sheetOpenView), so any other view
// sheet — FX settings, the auto-pass manager, a pile sheet —
// replaces it, and closing that sheet used to leave the pending
// idle choice with no sheet at all (the player had to re-tap the
// card to get the choice back). Remember which action sheet is on
// screen so a view sheet that covers it can give the choice back
// when it closes: idleSheetKey is the action sheet now showing,
// viewOverIdle is the { prompt, key } stashed while a view sheet
// covers it.
let idleSheetKey = null;
let viewOverIdle = null;
let sheetAnimGen = 0, sheetCloseTimer = null, sheetBlockerOn = false;
function sheetAnimCancel(el) { if (el && el.getAnimations) { try { for (const a of el.getAnimations()) a.cancel(); } catch (e) {} } }
function sheetOpenView(html) { sheetOpen(html, 'view'); }
// BU-36: where the peek / close buttons sit.
// The old seat (8px above the sheet's top edge, clamped only
// against the header) put them over the board above the sheet —
// the opponent zones, the pile row and the LP band — whenever
// the sheet was short or tall (mirror-measured up to ~5900px²),
// and in peek the clamp's anchor itself moved: the header grows
// to hold notices (77→171px), so header-bottom+4 landed on the
// pile row / S-zone. Both seats are gone:
//  - open: the buttons ride INSIDE the sheet's own reserved top
//    strip (#sheet::before, 60px). The sheet is a modal over the
//    board, so nothing inside it can cover the board; the header's
//    bottom edge is still a floor, so a grown header slides the
//    buttons down over the sheet's own top rows instead of over
//    the header. The seat is the sheet's measured top edge + 8px
//    (offsetHeight is immune to the entrance transform); the lift
//    (ensureSheetFits) shifts the sheet up, so it counts too.
//  - peek: the buttons live IN the fold band (#peekbar, built by
//    syncPeekBar) — the floating elements are hidden and there is
//    nothing to place here; stale inline seats are cleared so
//    un-peeking re-seats from scratch.
function placeSheetBtns() {
  const wrap = $('sheetwrap'), sheet = $('sheet');
  const pk = $('peekbtn'), sx = $('sheetx');
  if (!wrap || !sheet || !wrap.classList.contains('on')) return;
  if (wrap.classList.contains('peek')) {
    if (pk) { pk.style.top = ''; pk.style.bottom = ''; }
    if (sx) { sx.style.top = ''; sx.style.bottom = ''; }
    return;
  }
  const hdr = $('header');
  const hdrB = hdr && hdr.getBoundingClientRect ? hdr.getBoundingClientRect().bottom : 0;
  const lift = parseFloat(sheet.style.bottom) || 0;
  const wrapH = wrap.offsetHeight || 0;
  const sheetTop = wrapH - (sheet.offsetHeight + lift);
  const top = Math.max(sheetTop + 8, hdrB ? Math.round(hdrB) + 4 : 0);
  // bottom:'auto' (not ''): the stylesheet still carries the old
  // bottom:calc(62dvh+8px) seat, and top+bottom+auto-height would
  // stretch the button vertically. The inline auto kills it.
  if (pk) { pk.style.top = top + 'px'; pk.style.bottom = 'auto'; }
  if (sx) { sx.style.top = top + 'px'; sx.style.bottom = 'auto'; }
  // BU-160 (run58): the header floor can slide the buttons BELOW
  // the reserved 60px strip (content starts at sheetTop+12+60),
  // onto the sheet's own first text rows — at 620 with a notice
  // grown header the yes/no context line's tail （確認）) sat
  // under 盤面を見る. Every sheet builder leads with the same
  // header rows (.ttl/.ctx/.sub/.purpose/.cf-reason), so the fix
  // is seat-driven, not per-sheet: when the slide actually
  // happens, .btnslide gives the rows the buttons actually reach
  // a right padding of the buttons' width, so the text wraps
  // clear instead of running underneath. The pad is measured
  // from the live buttons (view sheets also carry the × at
  // right:130px, so their pad reaches its left edge).
  // Add-only within one open: padding can grow the sheet, which
  // re-fires the sheet ResizeObserver into here; removing the
  // class on the re-measure would shrink it back and oscillate.
  // sheetOpen clears the class, so the next sheet re-derives.
  if (top + 52 > sheetTop + 72) {
    // The class rides on #sheet, not #sheetwrap: wrap.className
    // === 'on' is a load-bearing contract for test clickers.
    if (!sheet.classList.contains('btnslide')) {
      const view = wrap.dataset.kind === 'view';
      const pad = view ? 172 : ((pk && pk.offsetWidth) ? pk.offsetWidth + 4 : 124);
      sheet.style.setProperty('--btnslide-pad', pad + 'px');
      sheet.classList.add('btnslide');
    }
    // Only the rows the buttons actually reach get the pad —
    // padding every header row re-wrapped rows below the buttons
    // too and pushed the answer buttons down (probe: the yn
    // sheet's sub wrapped for nothing). Row tops are measured
    // relative to the sheet's own rect, so the entrance transform
    // (which moves both) cancels out. Later calls (header grows
    // further) may mark more rows; marks are never removed
    // within one open, for the same anti-oscillation reason.
    const sheetRectTop = sheet.getBoundingClientRect().top;
    const btnBottomRel = (top + 52) - sheetTop;
    for (const el of sheet.children) {
      if (!/^(ttl|ctx|sub|purpose|cf-reason|warn)$/.test(el.className.split(' ')[0])) continue;
      if (el.getBoundingClientRect().top - sheetRectTop < btnBottomRel) el.classList.add('btnslide-row');
    }
  }
}
// layout-fix5 M1: post-open fit self-check for sheets. The budget
// is re-measured at open (sheetOpen), but a WebView whose dvh /
// layout viewport runs taller than the visible area can still leave
// a sheet overflowing, and a flex scroller that sizes to its content
// (the iOS flex-scroll quirk) can leave the sheet unscrollable with
// the confirm row pushed out of reach. Verify from painted rects
// after the entrance settles (360 ms, same point as placeSheetBtns):
// (a) clamp the sheet into the live visible area; (b) if a scroller
// with overflowing content cannot move, pin its height from the
// sheet's own box. Idempotent; records the verdict in
// sheet.dataset.fit ('ok' / 'clamped' / 'scroller-forced') for tests.
function ensureSheetFits() {
  try {
    const sheet = $('sheet'); if (!sheet || !$('sheetwrap').classList.contains('on')) return;
    const vh = viewportHeights();
    const r = sheet.getBoundingClientRect();
    let fit = '';
    // (a) the sheet must end inside the live visible area. Two
    // causes: a height budget taller than the visible area (clamp
    // it), and an anchor below the visible bottom — the sheet is
    // bottom-anchored to the fixed wrap, whose bottom is the layout
    // viewport's bottom, which on a phone WebView can sit below
    // the visible area (app chrome over the WebView). Then the
    // sheet must also be LIFTED so its bottom meets the visible
    // bottom; the buttons are re-placed after the lift. (The lift
    // path cannot be exercised in Chrome — the layout viewport
    // always equals the window there — so it is recorded here and
    // confirmed by real-play re-verification, not by the rig.)
    // BU-86: a peeked sheet's bottom is SUPPOSED to sit below the visible area —
    // the peek transform slides it down on purpose (translateY(calc(100% - 44px))).
    // The lift below reads that off-screen bottom as a defect and lifts the sheet
    // back up by exactly the peek distance, cancelling the peek while the peek
    // class, peekbar and button seats all stay peeked (measured in the mirror:
    // a peek tap inside the 360ms window after sheetOpen leaves the sheet at
    // y=108 with transform 468 at +650ms — the 045 half-state). The 360ms timer
    // from sheetOpen fires after a fast peek tap, so the defect bites exactly
    // when the player peeks quickly. Skip the lift while peeked; the scroller
    // path below still runs, and an unpeeked sheet is checked as before.
    const peeked = $('sheetwrap').classList.contains('peek');
    if (!peeked && r.bottom > vh.visibleBottom + 1) {
      const excess = r.bottom - vh.visibleBottom;
      sheet.style.maxHeight = Math.max(120, vh.visibleBottom - 84) + 'px';
      sheet.style.bottom = excess + 'px';
      fit = 'clamped';
      try { placeSheetBtns(); } catch (e) {}
    }
    // (b) a scroller with overflowing content must actually move
    const sc = sheet.querySelector('.sheet-scroll');
    if (sc && sc.scrollHeight > sc.clientHeight + 1) {
      const before = sc.scrollTop;
      sc.scrollTop = 1;
      if (sc.scrollTop === 0) {
        // flex sizing failed on this engine: pin the scroller's
        // height from the sheet's own box (sheet height minus the
        // other rows and the sheet padding).
        let others = 0;
        for (const ch of sheet.children) { if (ch !== sc) others += ch.offsetHeight || 0; }
        const h = Math.max(80, sheet.clientHeight - others - 24);
        sc.style.flex = 'none';
        sc.style.height = h + 'px';
        sc.scrollTop = 1;
        fit = fit ? fit + '+scroller-forced' : 'scroller-forced';
      }
      if (sc.scrollTop !== 0) sc.scrollTop = before;
    }
    sheet.dataset.fit = fit || 'ok';
  } catch (e) {}
}
function sheetOpen(html, kind) {
  sheetKind = kind || 'prompt';
  fxPhaseBannerCut(); fxTurnBannerCut(); // BU-44/BU-92: a decision UI opening settles any live phase banner and releases the turn lock
  closeInfoPop();
  const wrap = $('sheetwrap'), sheet = $('sheet');
  // BU-125: a view sheet opening over the idle action sheet stashes
  // the choice so sheetClose can restore it. The stash needs the
  // action sheet to actually be the one on screen (wrap open, not
  // mid-close) and the same idle prompt still pending; a modal
  // prompt arriving, an answer, or a duel end all leave
  // currentPrompt different or null, and then there is nothing to
  // restore. The action sheet itself opens through here too —
  // openActionSheet drops the stash right after, since that is a
  // new choice, not a cover.
  if (kind === 'view' && idleSheetKey != null && currentPrompt && currentPrompt.prompt && isIdlePromptName(currentPrompt.prompt.name) &&
      wrap.classList.contains('on') && !wrap.dataset.closing) {
    viewOverIdle = { prompt: currentPrompt, key: idleSheetKey };
  }
  idleSheetKey = null; // the outgoing sheet is replaced whatever it was
  // layout-fix5 M1: the sheet's height budget (--appvh) was frozen
  // at duel start (one-shot layout, no resize listener), so a
  // visible area that shrank afterwards (app chrome) left the sheet
  // budgeted taller than the screen — its bottom and detail buttons
  // fell outside the visible area and the scroller could not reach
  // them. Re-measure the conservative visible height on every open,
  // so max-height: min(100dvh-84, appvh-84) tracks the live
  // viewport. A stale inline clamp from a previous fit-check is
  // cleared here and re-derived below if still needed.
  // (BU-36: the 84px reserve — was 108 — pays for the 60px
  // button strip inside the sheet; see the #sheet rule.)
  try { document.documentElement.style.setProperty('--appvh', viewportHeights().baseH + 'px'); } catch (e) {}
  sheet.style.maxHeight = '';
  sheet.style.bottom = '';
  delete sheet.dataset.fit;
  sheet.classList.remove('flexsheet'); // layout-fix J1: grid sheets re-add it after open (sheetOpen is structure-agnostic)
  sheet.classList.remove('btnslide'); // BU-160: re-derived by placeSheetBtns below for this sheet's seat
  const wasOpen = wrap.classList.contains('on');
  if (sheetCloseTimer) { clearTimeout(sheetCloseTimer); sheetCloseTimer = null; }
  sheetAnimGen++;
  delete wrap.dataset.closing;
  sheetAnimCancel(sheet); sheetAnimCancel(wrap);
  sheet.innerHTML = html;
  wrap.className = 'on';
  // fix9396b-1115 (obs-3): a tile's location badge used to wrap
  // mid-word (「相手のモンスターゾー ン3」, 2 lines, 30.5px) —
  // the longest label (相手のモンスターゾーンN, 12 chars) is
  // wider than a tile at 9.5px. The badge is nowrap now, and the
  // TEXT part steps down to the 8px floor before it ever clips
  // (the 12-char label fits a 390px tile at 8px; jsdom measures 0
  // widths and the loop simply never runs there, as with the
  // tray's name fit). The number part (.loc-num) is never shrunk
  // or clipped — it is the part the player chooses by
  // (fix9396c-1115, obs-3). Runs in sheetOpen so every sheet
  // builder gets it, including redraws.
  sheet.querySelectorAll('.gcard .loc').forEach(el => {
    const txt = el.querySelector('.loc-txt') || el;
    let fs = 9.5;
    while (txt.scrollWidth > txt.clientWidth + 1 && fs > 8) { fs -= 0.5; txt.style.fontSize = fs + 'px'; }
  });
  clearPeekBar(); // a fresh sheet resets peek (className above); its mirrors die with the old content
  wrap.dataset.kind = sheetKind;
  const pk = $('peekbtn'); if (pk) pk.textContent = '盤面を見る';
  placeSheetBtns(); // layout-fix J1: ride the buttons on this sheet's height
  // a freshly built sheet's height settles a few hundred ms late
  // (grid rows finish sizing after the entrance) — re-place once
  // it has settled, or the buttons keep the pre-settle height.
  setTimeout(placeSheetBtns, 360);
  // layout-fix5 M1: same settle point for the fit self-check.
  setTimeout(ensureSheetFits, 360);
  if (!wasOpen) {
    // V4-6: opening is a motion, not a cut — the sheet slides up on
    // the sheetIn curve (its overshoot IS the 4%), the scrim fades
    // in over 180 ms, and content rows stagger up at 25 ms from
    // +90 ms. Redraws of an already-open sheet never re-animate.
    fxAnim(wrap, [{ backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,0.53)' }], { duration: 180, easing: 'ease-out' });
    fxAnim(sheet, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: 280, easing: 'cubic-bezier(.16,1.12,.3,1)' });
    const rows = sheet.children;
    for (let i = 0; i < Math.min(rows.length, 8); i++)
      fxAnim(rows[i], [{ opacity: '0', transform: 'translateY(8px)' }, { opacity: '1', transform: 'translateY(0)' }], { duration: 150, delay: 90 + i * 25, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'both' });
  }
}
function sheetClose() {
  settleConfirmSheet(); // any exit from the confirm sheet ends its wait
  closeInfoPop();
  clearPeekBar();
  const wrap = $('sheetwrap'), sheet = $('sheet');
  if (!wrap.classList.contains('on')) { wrap.removeAttribute('data-kind'); sheet.innerHTML = ''; return; }
  if (wrap.dataset.closing) return; // a close motion is already in flight
  const gen = ++sheetAnimGen;
  sheetAnimCancel(sheet); sheetAnimCancel(wrap);
  // the closing state rides in data-closing, NEVER the class list:
  // className === 'on' is a load-bearing contract (test clickers,
  // the pending-tap guard) and stays true until the motion lands.
  wrap.dataset.closing = '1';
  if (!sheetBlockerOn) { // while closing, the sheet's content is inert:
    sheetBlockerOn = true; // a capture-phase blocker eats stale taps
    sheet.addEventListener('click', (ev) => { if ($('sheetwrap').dataset.closing) { ev.stopPropagation(); ev.preventDefault(); } }, true);
  }
  const fromPeek = wrap.classList.contains('peek');
  fxAnim(wrap, [{ backgroundColor: 'rgba(0,0,0,0.53)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 180, easing: 'ease-in' });
  fxAnim(sheet, [{ transform: fromPeek ? 'translateY(calc(100% - 44px))' : 'translateY(0)' }, { transform: 'translateY(100%)' }], { duration: 180, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' });
  if (sheetCloseTimer) clearTimeout(sheetCloseTimer);
  sheetCloseTimer = setTimeout(() => {
    sheetCloseTimer = null;
    if (sheetAnimGen !== gen) return; // superseded by a newer open/close
    wrap.className = '';
    wrap.removeAttribute('data-kind');
    delete wrap.dataset.closing;
    sheet.innerHTML = '';
    // layout-fix J5: a history read from the result screen hands
    // the screen back to the result when it closes.
    if (histFromResult) { histFromResult = false; const r = $('result'); if (r) r.style.display = 'flex'; }
    // BU-125: a view sheet that covered the idle action sheet gives
    // the choice back — but only while the SAME idle prompt is
    // still pending. A newer prompt, an answer, or a duel end all
    // fail the identity check, and then there is nothing to
    // restore; the stash is dropped either way.
    if (viewOverIdle && currentPrompt === viewOverIdle.prompt && currentPrompt.prompt && isIdlePromptName(currentPrompt.prompt.name)) {
      const k = viewOverIdle.key; viewOverIdle = null;
      openActionSheet(k);
    } else {
      viewOverIdle = null;
    }
  }, 185);
}
// BU-22 (R-SEL-2): peeking the sheet down to look at the board
// used to take the answer buttons off-screen with it — checking
// the board cost the player their place in the question. While
// peeked, the sheet's answer controls (big buttons, option
// buttons, position tiles — never the view sheet's close) are
// mirrored into #peekbar, a bottom band that stays put; a tap
// on a mirror clicks the original control, so the answer path
// is the sheet's own, handlers and disabled state included.
// Sheet content is static while peeked (the grid is off-screen,
// and any redraw goes through sheetOpen, which resets peek), so
// the mirrors cannot go stale mid-peek.
function clearPeekBar() {
  const bar = $('peekbar'); if (!bar) return;
  bar.innerHTML = ''; bar.classList.remove('onbar');
}
// fix-bu116-119-1119 (BU-119): a long activation label ("効果を
// 発動：① 手札を１枚捨てて発動できる。攻撃力が…") reads only as
// its head in the fold band. Shorten the MIRROR's label to its
// first sentence — the mirror only names the action; the tap still
// fires the original button, so the full wording is not lost and
// the sheet behind it still shows it. Standard labels (<=30 chars)
// are untouched.
// fix-bu127-128-1123 (BU-127): the first-sentence short form still
// never names the CARD ("効果を発動：① 手札から「帝王」魔法・罠
// カード１枚を墓地へ送って発動でき…") — and in the fold band the
// button sits third, so only ~87px of it is visible at first paint:
// the player cannot tell WHICH card's effect it is. When the
// sheet's title names the card (action sheets only — the label
// prefix is created in uiCmd and nowhere else), the mirror carries
// "効果を発動：<card>①" / "カードを発動：<card>" instead. The name
// is capped so the whole label fits the narrowest band scroller
// (201px at 12.5px type: 15 chars): a long name keeps its tail
// ("…<last 7 chars>"), the part that distinguishes family members
// (BU-126's lesson: heads collide, tails distinguish). Without a
// card name the behaviour is exactly the BU-119 rule.
function peekBarLabel(text, cardName) {
  const t = (text || '').trim();
  // BU-120: the suppression label rides third in a yes/no band
  // (after 発動する / 発動しない); the Chromium probe measured
  // only ~114px of it visible at first paint in the 255px
  // scroller, so its mirror must carry the verb AND the scope in
  // ~8 chars. The sheet keeps the full wording plus its
  // explanatory sub, so nothing is lost — the mirror is the
  // BU-119-style short form for the band only.
  if (t === 'この効果の確認を省略（このデュエル中）') return '省略（デュエル中）';
  if (cardName) {
    const m = t.match(/^(効果を発動|カードを発動)：([①-⑳])?\s?/);
    if (m) {
      const verb = m[1], num = m[2] || '';
      const budget = 15 - verb.length - 1 - num.length; // '：' + number
      let name = cardName;
      if (name.length > budget) name = '…' + name.slice(-(budget - 1));
      return verb + '：' + name + num;
    }
  }
  if (t.length <= 30) return t;
  const dot = t.indexOf('。');
  if (dot >= 0 && dot < 40) return t.slice(0, dot + 1);
  return t.slice(0, 30) + '…';
}
function syncPeekBar() {
  const bar = $('peekbar'); if (!bar) return;
  clearPeekBar();
  const wrap = $('sheetwrap');
  if (!wrap.classList.contains('on') || !wrap.classList.contains('peek')) return;
  // BU-36: the floating × / 選択に戻る used to sit at
  // header-bottom+4, over the opponent pile row and S-zone
  // whenever the header grew to hold a notice. They now ride in
  // this band — the sheet's own reserved fold band — so they can
  // never cover the board, the header or the chain bar. The band
  // therefore shows whenever the sheet is peeked, even with no
  // answer to mirror: it always holds at least 選択に戻る (and ×
  // on view sheets, the same visibility rule the floating seats
  // had). Both chrome buttons drive the original controls, so the
  // toggle and the close keep their exact behaviour.
  if (wrap.dataset.kind === 'view') {
    const x = document.createElement('button');
    x.className = 'bigbtn pb-x';
    x.textContent = '×';
    x.setAttribute('aria-label', '閉じる');
    x.addEventListener('click', () => { const sx = $('sheetx'); if (sx) sx.click(); });
    bar.appendChild(x);
  }
  // fix-bu116-119-1119 (BU-119): the mirrors ride in their own
  // inner scroller (.pb-scroll); the chrome buttons are fixed
  // flex siblings with reserved slots, so no label ever slides
  // under 選択に戻る (a sticky button overlays whatever scrolls
  // beneath it — no padding can keep it clear).
  const sc = document.createElement('div');
  sc.className = 'pb-scroll';
  // fix-bu127-128-1123 (BU-127): the sheet's title names the card
  // whose actions these mirrors are (action sheets only — see
  // peekBarLabel). Other sheets' titles (pile names, history,
  // settings) never reach the short form, because only uiCmd
  // creates the "効果を発動：" / "カードを発動：" prefix.
  const ttlEl = $('sheet').querySelector('.ttl');
  const sheetCard = ttlEl ? (ttlEl.textContent || '').trim() : null;
  const srcs = $('sheet').querySelectorAll('button.bigbtn:not(#sheet-cancel), button.optbtn, .posbtn');
  srcs.forEach(el => {
    const b = document.createElement('button');
    b.className = 'bigbtn' + (el.classList.contains('sub') ? ' sub' : '');
    b.textContent = peekBarLabel((el.textContent || '').trim(), sheetCard);
    if (el.disabled) b.disabled = true;
    b.addEventListener('click', () => { el.click(); });
    sc.appendChild(b);
  });
  bar.appendChild(sc);
  const back = document.createElement('button');
  back.className = 'bigbtn pb-back';
  back.textContent = '選択に戻る';
  back.addEventListener('click', () => { const pk = $('peekbtn'); if (pk) pk.click(); });
  bar.appendChild(back);
  bar.classList.add('onbar');
  // the scroll fade: while the row overflows, the scroller's
  // right edge fades so the user can see there is more; once
  // scrolled to the end the fade lifts.
  const updFade = () => {
    const can = sc.scrollWidth > sc.clientWidth + 1;
    sc.classList.toggle('canscroll', can);
    sc.classList.toggle('scrolled-end', can && sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 1);
  };
  sc.addEventListener('scroll', updFade, { passive: true });
  updFade();
}
// R-SEL-1: a read-only detail that floats OVER whatever selection
// is in progress — opening or closing it never answers, toggles
// or cancels anything, so a choice can be checked mid-selection
// and the selection is exactly as it was left.
// BU-130: the sticky close row covers the text tail when the pop
// overflows (same structure as BU-129: the scroller is #infopop
// itself and .btnrow is position:sticky; bottom:0, opaque). Shrink
// the art band in 20px steps until the whole content fits, so the
// full effect text reads at first paint. The band keeps its full
// 180px whenever it fits and never goes below 70px; the loop runs
// synchronously inside openInfoPop, before first paint, so there is
// no visible jump. Re-run on the fx <details> toggle, since
// expanding it grows the content after the open.
function fitInfoPop() {
  const pop = $('infopop'); if (!pop || !pop.className.includes('on')) return;
  const art = pop.querySelector('.popart'); if (!art) return;
  art.style.height = ''; // reset: re-fit from the full band every time,
  // so closing the fx <details> grows the band back
  let h = Math.round(art.getBoundingClientRect().height);
  while (pop.scrollHeight > pop.clientHeight && h > 70) {
    h = Math.max(70, h - 20); art.style.height = h + 'px';
  }
}
function openInfoPop(code, ref, fx) {
  if (code == null || !DATA || !cardData(code)) return; // BU-102: cardData, not DATA.cards — tokens have no pool row but do have display data
  setPreview(code, ref || null);
  const mats = ref ? liveMats(ref.con, ref.loc, ref.seq) : null;
  const meta = cardMetaLine(code, mats);
  const st = statsLine(code);
  // card-view rule (user, 2026-11-04): every surface that shows a
  // card's detail leads with its BIG art. The floating pop was the
  // one surface still missing it; the band resolves its deck
  // context exactly like setPreview does (the instance's seat when
  // a ref names one, unique deck membership for a bare code), and
  // unlisted cards fall back to the shared placeholder through the
  // .popart class background, exactly like .infoart. The secrecy
  // guard is unchanged: a null/hidden code never reaches this
  // function (boardCardAt and friends), so no art or name can leak
  // for an opponent's face-down card.
  const popDeckKey = ref && ref.con != null ? deckKeyOfSeat(ref.con) : deckKeyOfCode(code);
  $('infopop').innerHTML = '<div class="popart"' + artInline(code, true, popDeckKey) + '>' + marksChipHTML(code) + '</div>' +
    '<div class="ttl">' + cardName(code) + '</div>' +
    '<div class="sub">' + [meta, st].filter(Boolean).join('／') + '</div>' +
    (cardText(code) ? (fx ? fxBlockHTML(code, fx) : '<div class="cardtext">' + cardText(code) + '</div>') : '<div class="sub">このカードのテキストは表示できません</div>') +
    // W-28: the detail pop floats over whatever is beneath it;
    // while a prompt is open, closing returns to that selection
    // (選択に戻る); over a pure view it is just 閉じる.
    '<div class="btnrow"><button class="bigbtn sub" id="infopop-close">' + (currentPrompt ? '選択に戻る' : '閉じる') + '</button></div>';
  $('infopop').className = 'on';
  $('infopop-close').addEventListener('click', () => { playClick(); closeInfoPop(); });
  fitInfoPop();
  const det = $('infopop').querySelector('details.fxfull');
  if (det) det.addEventListener('toggle', fitInfoPop);
}
function closeInfoPop() { const p = $('infopop'); if (p && p.className) { p.className = ''; p.innerHTML = ''; } }
// The one visibility rule for board info (opponent-info round):
// a field card's public info may be shown iff it is face-up, or
// it is the player's own card (own face-down cards ghost through
// by design). An opponent's face-down card NEVER resolves here —
// its code stays hidden behind this single guard, the same rule
// the tile art and the stat strip already obey.
function boardCardAt(key) {
  if (!duelState || !key) return null;
  const [con, loc, seq] = key.split(':').map(Number);
  if (loc !== E.LOC.MZONE && loc !== E.LOC.SZONE) return null;
  const P = duelState.players[con];
  if (!P) return null;
  const card = loc === E.LOC.MZONE ? P.mzone[seq] : P.szone[seq];
  if (!card || card.code == null) return null;
  if ((card.pos & E.POS_FACEUP) === 0 && con !== HP) return null;
  return { code: card.code, ref: { con, loc, seq } };
}
// R-SEL-2 extension (opponent-info round): while a selection
// sheet is peeked down, a tap on a board card is an INFO tap —
// the read-only detail floats over the board, and closing it
// returns to the peeked sheet with the selection untouched.
// The prompt is never answered, toggled or cancelled from here.
function peekInfoTap(key) {
  const hit = boardCardAt(key);
  if (!hit) return false;
  playClick();
  openInfoPop(hit.code, hit.ref);
  return true;
}
function peekBoardTap(x, y) {
  if (!document.elementsFromPoint) return false;
  const els = document.elementsFromPoint(x, y);
  for (const el of els) {
    if (!el || !el.closest) continue;
    const zoneEl = el.closest('[data-zone]');
    if (zoneEl) return peekInfoTap(zoneEl.dataset.zone);
    if (el.closest('#preview') && previewState) {
      playClick();
      openInfoPop(previewState.code, previewState.con != null && previewState.loc != null ? { con: previewState.con, loc: previewState.loc, seq: previewState.seq } : null);
      return true;
    }
    const handEl = el.closest('#hand .hcard');
    if (handEl && handEl.dataset.code) { setPreview(+handEl.dataset.code, null); return true; }
  }
  return false;
}
function dockClose() { $('dock').className = ''; $('dock').innerHTML = ''; const ap = document.getElementById('app'); if (ap) ap.classList.remove('dockpeek'); }
// BU-74 (2026-11-13): the chain question's first stage is a badge
// tray at the bottom right (design: fx-design-2026-11-13-
// chainbadge). uiChain calls showChainTray INSTEAD of drawing the
// dock; the gate decisions (uiAnswer's choke point, uiChain's
// flash / silent-pass early returns) are untouched, so the tray
// appears exactly where the dock used to be the first thing
// shown. チェーンする hands over to the dock's own draw();
// しない answers with the pass button's exact bytes through the
// same finishPrompt path.
let chainTrayCtx = null; // { draw } while a tray is up
let chainTrayDefer = null; // BU-84: { timer } while a tray waits out a cut-in
let lastChainQ = null; // fix9396c-1115 (BU-99/BU-105): { key, n } — the last SHOWN chain question, for the re-ask ordinal
let chainTrayForce = false; // BU-84: the defer failsafe's one-shot bypass (never defer twice)
function fxCutinActive() { const h = $('fxcutin'); return !!h && h.className === 'on'; }
// fix-oldbu2-1116 (BU-39 follow-up): render() dereferences
// .hand/.mzone/.szone on both players, so "players present" is
// not a sufficient guard for calling it — the stub rigs
// (test-layoutfix3, test-clarity) drive uiChain with
// players:[{},{}], and the fix-oldbu-1116 uiChain-end render
// crashed on them (pre-existing on main 5df70cc, found by the
// full suite). The real engine always ships full players; a
// state without them skips the board render (the dock/tray DOM
// is what those callers need). Used by uiChain's two renders and
// by the deferred-tray re-render below.
function renderableState(s) {
  return !!(s && s.players && s.players[0] && s.players[1] &&
    Array.isArray(s.players[0].hand) && Array.isArray(s.players[1].hand) &&
    Array.isArray(s.players[0].mzone) && Array.isArray(s.players[1].mzone) &&
    Array.isArray(s.players[0].szone) && Array.isArray(s.players[1].szone));
}
function showChainTray(prompt, cause, liveIdx, openDock) {
  const host = $('chainui'), tray = $('chaintray');
  if (!host || !tray) { openDock(); return; } // no tray DOM: the dock owns the question directly
  const forcedShow = chainTrayForce; chainTrayForce = false;
  // BU-84 (2026-11-14): a chain question that lands while a
  // summon / ace / keycard cut-in owns #fxcutin used to surface
  // its tray ON TOP of the still-playing cut-in — the player
  // had to decide チェーンする/しない with the board hidden
  // behind the big card. The tray now waits until the cut-in
  // releases the host (a tap skips the cut-in as before, so
  // the wait is the player's to end), with a 6s failsafe so
  // the question can never be swallowed. The prompt itself is
  // untouched: it resolves only through the tray/dock as
  // before, and chainTrayClose cancels a pending tray.
  if (fxCutinActive() && !chainTrayDefer && !forcedShow) {
    chainTrayCtx = { draw: openDock, pending: true };
    fxRecord('chaintray', { action: 'defer-cutin', count: liveIdx.length, forced: !!prompt.forced });
    const started = Date.now();
    const timer = setInterval(() => {
      if (!chainTrayCtx || !chainTrayCtx.pending) { clearInterval(timer); if (chainTrayDefer && chainTrayDefer.timer === timer) chainTrayDefer = null; return; }
      if (!fxCutinActive() || Date.now() - started > 6000) {
        clearInterval(timer); chainTrayDefer = null;
        chainTrayCtx = { draw: openDock };
        if (fxCutinActive()) chainTrayForce = true; // failsafe path: show even under a stuck cut-in
        showChainTray(prompt, cause, liveIdx, openDock);
        // fix-oldbu2-1116 (BU-39): the deferred re-show arrives
        // AFTER uiChain returned, so the render at the end of
        // uiChain ran while the tray was still hidden (the dim
        // guard was off) — without this render the hand stays
        // undimmed for the whole tray lifetime (measured in
        // live Chromium: 9 tray moments / 5 duels with every
        // hand card lit, 26 cards). The tray is the stage where
        // the hand is actually visible (the dock covers it), so
        // this is the hole the live re-verification saw.
        // duelState is the last rendered board state; the
        // prompt is still open, so the guard applies.
        if (renderableState(duelState)) render(duelState);
      }
    }, 100);
    chainTrayDefer = { timer };
    return;
  }
  fxPhaseBannerCut(); fxTurnBannerCut(); // BU-44/BU-92: the tray opening settles any live phase banner and releases the turn lock
  // BU-95 (fix9396-1115): a detail pop left open when the tray shows
  // (e.g. opened from the preview during a BU-84 defer wait) would
  // float above the tray (z55 over z40). The tray is a decision UI;
  // a stale view must not cover it. (The dock stage closes it again
  // on first draw — see draw() — so a tray-cause detail cannot leak
  // into the dock either.)
  closeInfoPop();
  const shown = liveIdx.slice(0, 4).map(i => prompt.entries[i]);
  const more = liveIdx.length - shown.length;
  const wcls = shown.length >= 4 ? ' w32' : shown.length === 3 ? ' w40' : '';
  tray.innerHTML =
    '<div class="ct-cause">' + (cause && cause.code ? '<span class="ct-cause-art"' + artInline(cause.code, false, deckKeyOfSeat(cause.con)) + '></span>' : '') +
      '<span class="ct-cause-txt">' + (cause ? cause.tray : 'チェーンできます') + (prompt.forced ? '｜発動必須' : '') + '</span></div>' +
    '<div class="ct-cards' + wcls + '">' + shown.map((e, k) =>
      '<span class="ct-card ph' + k + '"><span class="ct-art"' + artInline(e.code, false, deckKeyOfSeat(e.con)) + '></span><span class="ct-name">' + cardName(e.code) + '</span></span>').join('') +
      (more > 0 ? '<span class="ct-more">他' + more + '枚</span>' : '') + '</div>' +
    '<div class="ct-badges"><button class="ct-yes">チェーンする</button>' + (prompt.forced ? '' : '<button class="ct-no">しない</button>') + '</div>';
  host.classList.remove('peek');
  const ap = document.getElementById('app'); if (ap) ap.classList.remove('traypeek');
  const pk = $('ctpeek'); if (pk) pk.textContent = '盤面を見る';
  host.classList.add('on');
  // BU-74 (rest): a floating card's name steps its font down
  // (10px -> 8px floor) before it ever truncates — at the wider
  // card most names now stand whole. jsdom measures 0 widths and
  // the loop simply never runs there.
  tray.querySelectorAll('.ct-name').forEach(el => {
    let fs = 10;
    while (el.scrollWidth > el.clientWidth + 1 && fs > 8) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    // The longest pool names (11+ chars, e.g. 教導の騎士フルルドリス
    // measured 88px at the 8px floor against the 72px card) still
    // overflow after the shrink — those wrap to two lines instead
    // of truncating. Short names never reach this branch.
    if (el.scrollWidth > el.clientWidth + 1) el.classList.add('wrap2');
  });
  chainTrayCtx = { draw: openDock };
  fxRecord('chaintray', { action: 'show', count: liveIdx.length, forced: !!prompt.forced });
  const yes = tray.querySelector('.ct-yes');
  if (yes) yes.addEventListener('click', () => chainTrayYes());
  const no = tray.querySelector('.ct-no');
  if (no) no.addEventListener('click', () => chainTrayNo());
  const ca = tray.querySelector('.ct-cause');
  if (ca && cause && cause.code) ca.addEventListener('click', () => { playClick(); openInfoPop(cause.code, cause); });
}
function chainTrayYes() {
  if (!chainTrayCtx) return;
  const openDock = chainTrayCtx.draw;
  playClick();
  fxRecord('chaintray', { action: 'chain' });
  chainTrayClose();
  openDock();
}
function chainTrayNo() {
  playClick();
  fxRecord('chaintray', { action: 'pass' });
  finishPrompt(E.i32resp(-1)); // exactly the dock パス button's answer, same path
}
function chainTrayClose() {
  if (chainTrayDefer) { clearInterval(chainTrayDefer.timer); chainTrayDefer = null; } // BU-84: a pending (deferred) tray dies with its prompt
  chainTrayCtx = null;
  const host = $('chainui');
  if (host) host.classList.remove('on', 'peek');
  const ap = document.getElementById('app'); if (ap) ap.classList.remove('traypeek');
  const tray = $('chaintray'); if (tray) tray.innerHTML = '';
  const pk = $('ctpeek'); if (pk) pk.textContent = '盤面を見る';
}
function clearInteraction() {
  sheetClose(); dockClose(); chainTrayClose();
  cmdPromptOpen = false;
  actionMap = new Map(); phaseAction = null; menuActions = [];
  // BU-125: the prompt is answered or replaced — a stashed idle
  // choice belongs to the old prompt and must not come back.
  viewOverIdle = null; idleSheetKey = null;
  if (placeCtx) lastPlaceCard = null; // a finished placement consumes the marker
  placeCtx = null;
  $('placehint').className = '';
}
function retryWarn(prompt) {
  return prompt.retryCount ? '<div class="warn">その選択はできませんでした。選び直してください。</div>' : '';
}
function finishPrompt(bytes) {
  const cp = currentPrompt;
  closeInfoPop();
  clearInteraction();
  if (duelState) render(duelState);
  if (cp) { currentPrompt = null; cp.resolve(bytes); }
  syncFxBtnInert();
}
// BU-110 (lightconfirm-1116): idle prompts (SELECT_IDLECMD /
// SELECT_BATTLECMD) stay open for the player's WHOLE turn and are
// not modal — the board, pile sheets and history all stay usable
// under them. View sheets (FX settings, the auto-pass manager)
// therefore open under an idle prompt exactly like a pile sheet
// does; only a MODAL prompt (SELECT_CHAIN, SELECT_CARD, ...) owns
// the screen and keeps them closed. An arriving modal prompt
// reclaims the sheet through uiAnswer's existing view-sheet path
// (sheetClose on a kind==='view' sheet), so a settings sheet left
// open is closed/replaced by the next real prompt, never stranded.
function isIdlePromptName(name) { return name === 'SELECT_IDLECMD' || name === 'SELECT_BATTLECMD'; }
function promptBlocksViewSheets() {
  return !!currentPrompt && !(currentPrompt.prompt && isIdlePromptName(currentPrompt.prompt.name));
}
// BU-25: while a MODAL prompt is open the FX settings sheet cannot
// open (openFxSettings stands down) — say so on the button itself
// (dimmed + not-pressed look) instead of silently ignoring taps.
// BU-110: an idle prompt no longer makes the button inert.
function syncFxBtnInert() {
  const b = $('fxbtn'); if (!b) return;
  const inert = promptBlocksViewSheets();
  b.classList.toggle('inert', inert);
  b.setAttribute('aria-disabled', inert ? 'true' : 'false');
  syncChipInert();
}
// BU-37 (rest, confirmed a defect by the triage round): the
// auto-pass chip had the same silent-return path the FX button
// had — openDismissManager stands down during a prompt, and a
// tap only clicked. Give the chip the same inert look while a
// prompt is open. The chip's class list is owned by
// updateAutoPassChip / flashAutoPass (on / flash), so the flag
// is re-applied from there as well as from here.
function syncChipInert() {
  const el = $('autopass'); if (!el) return;
  const inert = promptBlocksViewSheets();
  el.classList.toggle('inert', inert);
  el.setAttribute('aria-disabled', inert ? 'true' : 'false');
}
function uiAnswer(prompt, state) {
  return new Promise((resolve) => {
    // Response mode 'off' (round B, B11): every non-forced chain
    // prompt is passed without opening the dock. A presentation
    // choice only — passing (i32 -1) is always a legal SELECT_CHAIN
    // answer, and forced prompts are still shown in every mode.
    if (fxSettings.resp === 'off' && prompt.name === 'SELECT_CHAIN' && !prompt.forced) { resolve(E.i32resp(-1)); return; }
    // Zero-option chain prompts (user report 2026-11-04): the core
    // sends MSG_SELECT_CHAIN at every timing window even when the
    // player has nothing chainable (measured: 58% of chain prompts
    // in bot duels carry 0 entries) — passing is then the ONLY legal
    // answer, so asking is pure friction. Resolve immediately, before
    // any prompt cycle (no currentPrompt, no stats refresh, no dock).
    if (prompt.name === 'SELECT_CHAIN' && chainPassDecision(prompt, state) === 'pass') { resolve(E.i32resp(-1)); return; }
    if (prompt.name === 'SELECT_EFFECTYN' && duelNoConfirm.has(effectYnKey(prompt))) { flashSuppressed(cardName(prompt.code)); resolve(E.i32resp(0)); return; }
    // An arriving prompt takes the sheet back from any open view
    // (round B took it from the FX settings sheet; fx-ui round 2
    // F4 generalises): a card detail / pile / log view left open
    // behind an arriving prompt kept its text over the prompt —
    // worst with the chain dock, which draws UNDER the sheet, so
    // the two texts overlapped. The floating detail pop goes too
    // (sheet prompts closed it via sheetOpen; dock prompts never
    // did). A prompt-owned sheet is never open at this point: the
    // previous prompt's answer already closed it (finishPrompt ->
    // clearInteraction), so what is open here can only be a view.
    closeInfoPop();
    // fx-ui round 3 (G1): classList, not className === 'on' — a
    // PEEKED view carries 'on peek', and round 2's exact match let
    // exactly that state survive the prompt's arrival (measured:
    // the peeked detail stayed up behind the chain dock).
    { const sw = $('sheetwrap'); if (sw && sw.classList.contains('on') && sw.dataset.kind === 'view') sheetClose(); }
    currentPrompt = { prompt, resolve };
    if (lastConfirm) lastConfirm.promptsAgo++; // BU-58: the reveal window is the first prompt after the batch
    syncFxBtnInert();
    // The 攻撃 action's target choice is the SELECT_CARD that
    // immediately follows it; bind the attacker to that one prompt
    // only, so its sheet can name whose attack it is (P1-2).
    promptAttacker = prompt.name === 'SELECT_CARD' ? pendingAttacker : null;
    pendingAttacker = null;
    // Refresh live ATK/DEF behind the prompt UI, then dispatch. With the
    // engine in a Worker, refreshFieldStats() returns a Promise for a
    // worker round-trip (only serviceable while this prompt waits); the
    // in-process Duel's version is synchronous and returns undefined, so
    // awaiting it keeps the fallback path behaving exactly as before.
    const refreshed = duel ? Promise.resolve().then(() => duel.refreshFieldStats()) : Promise.resolve();
    // fx-ui round: the prompt never pops out of nowhere. It opens
    // only after every booked presentation beat has STARTED (the
    // action that caused this choice has visibly begun, usually
    // finished), then points back at its cause (fxPromptLink). The
    // instant-resolve paths above (auto-pass, zero-option chains)
    // skip the gate entirely — they open no UI, so there is nothing
    // to be surprised by. Hard cap so a long opponent combo can
    // never stall the duel behind its own presentation queue.
    refreshed.catch(() => {}).then(() => fxPromptGate()).then(() => {
      try {
        dispatchPrompt(prompt, state);
        fxPromptLink(prompt, state);
        syncFxBtnInert();
      } catch (err) {
        // never dead-end: fall back to the bot policy answer for this prompt
        finishPrompt(E.botAnswer(prompt, state, DATA, E.makeBotMemory()));
      }
    });
  });
}
// Wait until the beat book has drained to "everything started" —
// polled on the FX clock (hit-stop freezes both sides coherently).
function fxPromptGate() {
  if (fxBeatPendingMs() <= 40) return Promise.resolve();
  return new Promise((res) => {
    const t0 = performance.now();
    const iv = setInterval(() => {
      if (fxBeatPendingMs() <= 40 || performance.now() - t0 > 1200) { clearInterval(iv); res(); }
    }, 40);
  });
}
// Point back at the prompt's cause: the chain's top link pulses in
// gold when a chain is live; otherwise the activating card's zone
// (when the prompt carries its code and that card stands face-up)
// gets one quiet glow. Nothing is pointed at when the cause cannot
// be identified — the link is never invented.
function fxPromptLink(prompt, state) {
  try {
    if (state && state.chain && state.chain.length) {
      const chip = fxChainChipEl(state.chain.length);
      if (chip) { chip.classList.remove('linkpulse'); void chip.offsetWidth; chip.classList.add('linkpulse'); setTimeout(() => { try { chip.classList.remove('linkpulse'); } catch (e) {} }, 2000); }
      return;
    }
    if (prompt && prompt.code != null && state && state.players) {
      for (let con = 0; con < 2; con++) {
        const P = state.players[con]; if (!P) continue;
        for (const [loc, zone] of [[E.LOC.MZONE, P.mzone], [E.LOC.SZONE, P.szone]]) {
          if (!zone) continue;
          const i = zone.findIndex(c => c && c.code === prompt.code && (c.pos & E.POS_FACEUP) !== 0);
          if (i >= 0) { fxZoneGlow(con + ':' + loc + ':' + i, 900); return; }
        }
      }
    }
  } catch (e) {}
}
// BU-53: which prompts may arrive between choosing a summon/set
// or a hand spell/trap activation and its SELECT_PLACE without
// killing the place banner's card name. The placement questions
// themselves always keep it. A SUMMON marker also survives the
// procedure's own intermediate selections — tribute
// (SELECT_TRIBUTE: run38 700 t=98, 邪帝ガイウス placed nameless
// because the tribute question cleared the marker) and
// materials (SELECT_CARD / SELECT_UNSELECT_CARD for fusion /
// synchro / xyz) — because the place that follows is that same
// monster's. An ACTIVATE marker does NOT survive a card
// selection: a hand spell's own placement comes first, so a
// SELECT_CARD in between means the place after it belongs to
// something the effect brings out (《死者蘇生》 reviving a
// monster), and naming the spell there would be a wrong name —
// worse than no name. Cancelling out of tribute/materials
// returns to an idle prompt, which clears the marker here, so
// no stale name can reach an unrelated placement.
// BU-151: an EFFECT marker (recorded when a grid selection whose
// declared purpose is to summon/set/field the chosen card is
// confirmed — see PLACE_SELECT_HINTS) names the card the effect
// is about to place. It is recorded after that selection's own
// dispatch, so only the placement questions may follow it; any
// other prompt in between means the place belongs to something
// else, and the marker dies here rather than misname it.
function placeMarkerSurvives(promptName, marker) {
  if (promptName === 'SELECT_PLACE' || promptName === 'SELECT_DISFIELD' || promptName === 'SELECT_POSITION') return true;
  if (marker && marker.kind === 'summon' &&
      (promptName === 'SELECT_TRIBUTE' || promptName === 'SELECT_CARD' || promptName === 'SELECT_UNSELECT_CARD')) return true;
  return false;
}
function dispatchPrompt(prompt, state) {
  // fx-ui round 3 (G1): re-assert the no-stale-detail invariant at
  // the moment of dispatch. uiAnswer already closed the pop and any
  // view sheet when the prompt ARRIVED, but the prompt gate can sit
  // behind presentation beats before dispatch; nothing the player
  // does in that window may leave a detail pop floating over the
  // prompt that is about to render.
  closeInfoPop();
  if (!placeMarkerSurvives(prompt.name, lastPlaceCard)) lastPlaceCard = null;
  // BU-21: the recorded placement survives exactly one step — the
  // SELECT_POSITION that directly follows the place answer. Any
  // other prompt in between means the position question belongs
  // to a different summon, and the line must not be shown.
  if (prompt.name !== 'SELECT_POSITION') lastPlaceSel = null;
  switch (prompt.name) {
    case 'SELECT_IDLECMD': case 'SELECT_BATTLECMD': return uiCmd(prompt, state);
    case 'SELECT_CHAIN': return uiChain(prompt, state);
    case 'SELECT_PLACE': case 'SELECT_DISFIELD': return uiPlace(prompt, state);
    case 'SELECT_POSITION': return uiPosition(prompt, state);
    case 'SELECT_CARD': case 'SELECT_TRIBUTE': return uiSelectCards(prompt, state);
    case 'SELECT_UNSELECT_CARD': return uiUnselect(prompt, state);
    case 'SELECT_SUM': return uiSelectSum(prompt, state);
    case 'SELECT_COUNTER': return uiCounter(prompt, state);
    case 'SORT_CARD': case 'SORT_CHAIN': return uiSort(prompt, state);
    case 'SELECT_YESNO': case 'SELECT_EFFECTYN': return uiYesNo(prompt, state);
    case 'SELECT_OPTION': return uiOption(prompt, state);
    case 'ANNOUNCE_RACE': case 'ANNOUNCE_ATTRIB': return uiAnnounceBits(prompt, state);
    case 'ANNOUNCE_NUMBER': return uiAnnounceNumber(prompt, state);
    case 'ANNOUNCE_CARD': return uiAnnounceCard(prompt, state);
    case 'ROCK_PAPER_SCISSORS': return uiRps(prompt, state);
    default: return uiFallback(prompt, state);
  }
}
// ---- idle / battle commands (EDOPro-style: actions live on the card) ----
// BU-154 (run49): one card instance can carry TWO command entries
// with the identical label — 《粘糸壊獣クモグス》 in hand lists
// 「特殊召喚」 twice, and the sheet showed two indistinguishable
// buttons. Measured on the real core (hidden_files/fix-bu154-1220/
// probe/order-check.js + order-matrix.js): the two entries do NOT
// execute different procedures. Whichever index is answered, the
// core runs ONE procedure, chosen by board state — ② (own field)
// when a face-up 「壊獣」 sits on the opponent's field, otherwise
// ① (release an opponent's monster, land on the opponent's
// field); with an empty opponent field or a full own monster
// zone no entry is listed at all. So labelling the pair ①/②
// would be a fabrication: the honest sheet has ONE button naming
// the outcome that will actually happen. The derivation reads
// the card's own numbered segments (a 「壊獣」-conditional own-field
// segment + an opponent-release opponent-field segment) and the
// live board; it is not a per-card table. Pool scan: Kumongous is
// the only card whose script registers two summon procedures
// (aux.AddKaijuProcedure), so no other sheet changes. A duplicate
// group the derivation cannot pin keeps both buttons with ordinal
// suffixes — distinguishable, without claiming an outcome.
const SET_KAIJU = 0xd3; // archetype_setcode_constants.lua
function deriveDupSpsummonLabel(a, state) {
  if (a.verb !== '特殊召喚' || a.code == null) return null;
  const segs = effectSegments(a.code).filter(s => s.body.includes('特殊召喚できる'));
  const kaijuSeg = segs.find(s => /相手フィールドに「壊獣」/.test(s.body));
  const lavaSeg = segs.find(s => s !== kaijuSeg && /相手フィールドのモンスター/.test(s.body) &&
    /リリースし/.test(s.body) && /相手フィールドに/.test(s.body));
  if (!kaijuSeg || !lavaSeg) return null;
  const opp = state && state.players ? state.players[1 - HP] : null;
  const oppKaiju = !!(opp && (opp.mzone || []).some(c => c && c.code != null &&
    (c.pos & E.POS_FACEUP) !== 0 && ((cardData(c.code) || {}).setcodes || []).includes(SET_KAIJU)));
  return oppKaiju
    ? '特殊召喚' + CIRCLED_NUM[kaijuSeg.n - 1] + '：自分フィールドへ'
    : '特殊召喚' + CIRCLED_NUM[lavaSeg.n - 1] + '：相手のモンスターをリリースして相手フィールドへ';
}
function dedupeCmdActions(state) {
  actionMap.forEach((acts) => {
    const groups = new Map();
    acts.forEach(a => {
      if (!groups.has(a.label)) groups.set(a.label, []);
      groups.get(a.label).push(a);
    });
    groups.forEach((group, label) => {
      if (group.length < 2) return;
      const derived = deriveDupSpsummonLabel(group[0], state);
      if (derived) {
        group[0].label = derived;
        for (let i = 1; i < group.length; i++) acts.splice(acts.indexOf(group[i]), 1);
      } else {
        group.forEach((a, i) => { a.label = label + '（' + (i + 1) + 'つ目）'; });
      }
    });
  });
}
// BU-156 (run52): the mirror of BU-154. When a hand monster's
// printed special-summon procedure is NOT offered (its condition
// is unmet), the action sheet said nothing about it at all —
// Kumongous with an empty opposing field showed only the normal
// summon/set rows (with their reason), so the player could not
// tell "condition unmet" from "no such procedure". The same
// silence covered every pool card with a summon procedure
// (EFFECT_SPSUMMON_PROC / AddKaijuProcedure in the scripts):
// census 2026-12-23 = 24 cards, of which 贖罪神女 is an EX-deck
// procedure the hand sheet never sees; the other 23 are covered
// below by text-derived patterns (pinned against the script
// census in test-fixbu156.js — a pattern matching a card with no
// procedure, or a procedure card no pattern covers, fails).
// Rows appear only when NO 特殊召喚 entry is offered for this
// instance, and only with a mechanically certain reason read
// from the live board / grave / hand (the handTargetReason
// discipline): a condition that HOLDS stays silent (the blocker
// is then a lock, a spent once-per-turn, or the phase — none of
// which this helper claims to know), except the own-zone-full
// fallback, which is itself certain. Kaiju states were measured
// on the real core (hidden_files/fix-bu156-1223/probe/
// kaiju-core-check.js): own zone full + opposing non-Kaiju still
// lists ①; an opposing face-up Kaiju with a full own zone, or
// face-up Kaiju on both fields, lists nothing — ③'s one-Kaiju
// limit blocks ① as well as ②, so each row names that limit.
// Archetype tokens map to setcodes (archetype_setcode_
// constants.lua); an unknown token stays silent.
const SPSUMMON_ARCH_SETCODE = { '六武衆': 0x3d, '剣闘獣': 0x1019, 'ジャンク': 0x43 };
function spsummonBlockRows(code, seq, state) {
  const st = state || duelState;
  if (!st || !st.players || !st.players[HP] || code == null) return [];
  const d = cardData(code); if (!d || !(d.type & 0x1)) return [];
  const me = st.players[HP], opp = st.players[1 - HP];
  const txt = cardText(code) || '';
  const segs = effectSegments(code);
  const mons = (P) => (P.mzone || []).filter(c => c && c.code != null);
  const faceUpMons = (P) => mons(P).filter(c => (c.pos & E.POS_FACEUP) !== 0);
  const hasSet = (cd, sc) => ((cardData(cd) || {}).setcodes || []).includes(sc);
  const ownFull = (me.mzone || []).slice(0, 5).every(c => c);
  const zoneRow = (label) => ownFull ? [{ label, reason: 'モンスターゾーンに空きがありません' }] : [];
  const labelFor = (re) => {
    const seg = segs.find(s => re.test(s.body));
    return '特殊召喚' + (seg ? CIRCLED_NUM[seg.n - 1] : '');
  };
  // Kaiju pair (the BU-154 segments): one row per procedure.
  const spSegs = segs.filter(s => s.body.includes('特殊召喚できる'));
  const kaijuSeg = spSegs.find(s => /相手フィールドに「壊獣」/.test(s.body));
  const lavaSeg = spSegs.find(s => s !== kaijuSeg && /相手フィールドのモンスター/.test(s.body) &&
    /リリースし/.test(s.body) && /相手フィールドに/.test(s.body));
  if (kaijuSeg && lavaSeg) {
    const oppKaiju = faceUpMons(opp).some(c => hasSet(c.code, SET_KAIJU));
    const ownKaiju = faceUpMons(me).some(c => hasSet(c.code, SET_KAIJU));
    const rows = [];
    if (!mons(opp).length) rows.push({ label: '特殊召喚' + CIRCLED_NUM[lavaSeg.n - 1], reason: '相手フィールドにモンスターがいません' });
    else if (oppKaiju) rows.push({ label: '特殊召喚' + CIRCLED_NUM[lavaSeg.n - 1], reason: '相手フィールドに「壊獣」モンスターが既に存在します' });
    if (!oppKaiju) rows.push({ label: '特殊召喚' + CIRCLED_NUM[kaijuSeg.n - 1], reason: '相手フィールドに「壊獣」モンスターがいません' });
    else if (ownKaiju) rows.push({ label: '特殊召喚' + CIRCLED_NUM[kaijuSeg.n - 1], reason: '自分フィールドに「壊獣」モンスターが既に存在します' });
    else if (ownFull) rows.push({ label: '特殊召喚' + CIRCLED_NUM[kaijuSeg.n - 1], reason: 'モンスターゾーンに空きがありません' });
    return rows;
  }
  // 「X」は自分フィールドに１体しか表側表示で存在できない
  // (六武衆の師範): a face-up copy already there blocks the
  // procedure whatever its own condition says.
  const uniqM = txt.match(/「(.+?)」は自分フィールドに１体しか表側表示で存在できない/);
  const uniqBlocked = uniqM && faceUpMons(me).some(c => c.code === code);
  const one = (re, reason) => {
    if (!re.test(txt)) return null;
    const label = labelFor(re);
    if (uniqBlocked) return [{ label, reason: '自分フィールドに表側表示の「' + uniqM[1] + '」が既に存在します' }];
    if (reason) return [{ label, reason }];
    return zoneRow(label);
  };
  let m, rows;
  // 相手にモンスターがいて自分にいない場合 (六武衆のご隠居)
  rows = one(/相手フィールド(上)?にモンスターが存在し、自分フィールド(上)?にモンスターが存在しない場合、このカードは手札から特殊召喚/,
    !mons(opp).length ? '相手フィールドにモンスターがいません'
      : mons(me).length ? '自分フィールドにモンスターが存在します' : null);
  if (rows) return rows;
  // 相手フィールドにのみモンスターが存在する場合 (サイバー・ドラゴン)
  rows = one(/相手フィールドにのみモンスターが存在する場合、このカードは手札から特殊召喚/,
    !mons(opp).length ? '相手フィールドにモンスターがいません'
      : mons(me).length ? '自分フィールドにモンスターが存在します' : null);
  if (rows) return rows;
  // 自分フィールドにモンスターが存在しない場合
  // (超量士レッドレイヤー① / ジャンク・フォアード)
  rows = one(/自分フィールド(上)?にモンスターが存在しない場合、このカードは手札から特殊召喚/,
    mons(me).length ? '自分フィールドにモンスターが存在します' : null);
  if (rows) return rows;
  // 自分フィールドに「X」以外の「Y」モンスターが存在する場合
  // (真六武衆－キザン①; the script requires face-up)
  m = txt.match(/自分フィールドに「(.+?)」以外の「(.+?)」モンスターが存在する場合、このカードは手札から特殊召喚/);
  if (m && SPSUMMON_ARCH_SETCODE[m[2]] != null) {
    const sc = SPSUMMON_ARCH_SETCODE[m[2]];
    rows = one(/自分フィールドに「.+?」以外の「.+?」モンスターが存在する場合、このカードは手札から特殊召喚/,
      faceUpMons(me).some(c => c.code !== code && hasSet(c.code, sc)) ? null
        : '自分フィールドに表側表示の「' + m[1] + '」以外の「' + m[2] + '」モンスターがいません');
    if (rows) return rows;
  }
  // 自分フィールドに「Y」モンスターが存在する場合
  // (六武衆の師範② / スレイブタイガー①; face-up per script)
  m = txt.match(/自分フィールドに「(.+?)」モンスターが存在する場合、このカードは手札から特殊召喚/);
  if (m && SPSUMMON_ARCH_SETCODE[m[1]] != null) {
    const sc = SPSUMMON_ARCH_SETCODE[m[1]];
    rows = one(/自分フィールドに「.+?」モンスターが存在する場合、このカードは手札から特殊召喚/,
      faceUpMons(me).some(c => hasSet(c.code, sc)) ? null
        : '自分フィールドに表側表示の「' + m[1] + '」モンスターがいません');
    if (rows) return rows;
  }
  // 自分フィールド上に「Y」と名のついたモンスターが表側表示で
  // 存在する場合 (ジャンク・サーバント)
  m = txt.match(/自分フィールド(上)?に「(.+?)」と名のついたモンスターが表側表示で存在する場合、このカードは手札から特殊召喚/);
  if (m && SPSUMMON_ARCH_SETCODE[m[2]] != null) {
    const sc = SPSUMMON_ARCH_SETCODE[m[2]];
    rows = one(/自分フィールド(上)?に「.+?」と名のついたモンスターが表側表示で存在する場合、このカードは手札から特殊召喚/,
      faceUpMons(me).some(c => hasSet(c.code, sc)) ? null
        : '自分フィールドに表側表示の「' + m[2] + '」モンスターがいません');
    if (rows) return rows;
  }
  // 自分フィールド上に「X」が表側表示で存在する場合
  // (真六武衆－シナイ / －ミズホ; script checks ONFIELD face-up)
  m = txt.match(/自分フィールド(上)?に「(.+?)」が表側表示で存在する場合、このカードは手札から特殊召喚/);
  if (m) {
    const onField = [...(me.mzone || []), ...(me.szone || [])].filter(c => c && c.code != null);
    rows = one(/自分フィールド(上)?に「.+?」が表側表示で存在する場合、このカードは手札から特殊召喚/,
      onField.some(c => (c.pos & E.POS_FACEUP) !== 0 && cardName(c.code) === m[2]) ? null
        : '自分フィールドに表側表示の「' + m[2] + '」がいません');
    if (rows) return rows;
  }
  // 中央のメインモンスターゾーン (エルフェンノーツ×3): the
  // centre seat is the only board condition; a spent
  // once-per-turn oath stays silent, so no zone-full fallback.
  if (/手札から自分の中央のメインモンスターゾーンに特殊召喚できる/.test(txt)) {
    const label = labelFor(/中央のメインモンスターゾーンに特殊召喚できる/);
    return (me.mzone || [])[2] ? [{ label, reason: '中央のメインモンスターゾーンに空きがありません' }] : [];
  }
  const grave = (me.grave || []).filter(x => x != null);
  const gyMon = grave.filter(cd => { const c = cardData(cd); return c && (c.type & 0x1); });
  // 墓地から光・闇属性モンスターを１体ずつ除外
  // (カオス・ソーサラー / 開闢の使者 / 混沌帝龍)
  rows = one(/自分の墓地から光・闇属性モンスターを１体ずつ除外した場合(に|のみ)特殊召喚できる/, (() => {
    const hasLight = gyMon.some(cd => (cardData(cd).attribute & 0x10) !== 0);
    const hasDark = gyMon.some(cd => (cardData(cd).attribute & 0x20) !== 0);
    if (!hasLight && !hasDark) return '自分の墓地に光・闇属性モンスターがいません';
    if (!hasLight) return '自分の墓地に光属性モンスターがいません';
    if (!hasDark) return '自分の墓地に闇属性モンスターがいません';
    return null;
  })());
  if (rows) return rows;
  // 墓地の「ライトロード」モンスターが４種類以上 (裁きの龍)
  rows = one(/自分の墓地の「ライトロード」モンスターが４種類以上の場合のみ特殊召喚できる/, (() => {
    const kinds = new Set(gyMon.filter(cd => hasSet(cd, 0x38))).size;
    return kinds >= 4 ? null : '自分の墓地の「ライトロード」モンスターが4種類未満です（現在' + kinds + '種類）';
  })());
  if (rows) return rows;
  // 墓地の闇属性モンスターが３体の場合のみ (ダーク・アームド)
  rows = one(/自分の墓地の闇属性モンスターが３体の場合のみ特殊召喚できる/, (() => {
    const n = gyMon.filter(cd => (cardData(cd).attribute & 0x20) !== 0).length;
    return n === 3 ? null : '自分の墓地の闇属性モンスターが3体ではありません（現在' + n + '体）';
  })());
  if (rows) return rows;
  // 手札・フィールド・墓地の「代行者」モンスター１体を除外
  // (マスター・ヒュペリオン①; itself carries no 代行者 setcode,
  // and the script needs no face-up on the field)
  rows = one(/自分の手札・フィールド・墓地の「代行者」モンスター１体を除外し、手札から特殊召喚できる/, (() => {
    const inHand = (me.hand || []).some(h => h && h.code != null && hasSet(h.code, 0x44));
    const onField = [...(me.mzone || []), ...(me.szone || [])].some(c => c && c.code != null && hasSet(c.code, 0x44));
    const inGrave = grave.some(cd => hasSet(cd, 0x44));
    return (inHand || onField || inGrave) ? null : '手札・フィールド・墓地に「代行者」モンスターがいません';
  })());
  if (rows) return rows;
  // レベルの合計が８以上になるように手札の機械族を捨てて
  // (マシンナーズ・フォートレス①; itself counts)
  rows = one(/レベルの合計が８以上になるように手札の機械族モンスターを捨てて、手札・墓地から特殊召喚できる/, (() => {
    const sum = (me.hand || []).reduce((a, h) => {
      if (!h || h.code == null) return a;
      const c = cardData(h.code);
      return a + (c && (c.type & 0x1) && (c.race & 0x20) ? (c.level & 0xff) : 0); // RACE_MACHINE
    }, 0);
    return sum >= 8 ? null : '手札の機械族モンスターのレベルの合計が8未満です（現在' + sum + '）';
  })());
  if (rows) return rows;
  // 手札のモンスター１体を墓地へ送り (クイック・シンクロン①)
  rows = one(/手札のモンスター１体を墓地へ送り、手札から特殊召喚できる/, (() => {
    const other = (me.hand || []).some((h, i) => i !== seq && h && h.code != null && isMonster(h.code));
    return other ? null : '手札に墓地へ送るモンスターがありません';
  })());
  if (rows) return rows;
  // ●三魔神を１枚ずつデッキに戻し (闇の守護神－ダーク・
  // ガーディアン): hand / face-up field / grave / banished.
  // The banished pile carries codes without positions, so a
  // face-down banished god counts as present here — silence,
  // never a false "missing" (the script needs it face-up).
  m = txt.match(/●自分の手札・フィールド（表側表示）・墓地・除外状態の「(.+?)」「(.+?)」「(.+?)」を１枚ずつデッキに戻し、手札・墓地から特殊召喚できる/);
  if (m) {
    const present = (name) =>
      (me.hand || []).some(h => h && h.code != null && cardName(h.code) === name) ||
      [...(me.mzone || []), ...(me.szone || [])].some(c => c && c.code != null && (c.pos & E.POS_FACEUP) !== 0 && cardName(c.code) === name) ||
      grave.some(cd => cardName(cd) === name) ||
      (me.removed || []).some(cd => cd != null && cardName(cd) === name);
    const missing = [m[1], m[2], m[3]].filter(name => !present(name));
    if (missing.length) return [{ label: '特殊召喚', reason: missing.map(name => '「' + name + '」').join('') + 'が手札・フィールド（表側表示）・墓地・除外にありません' }];
    // returning a god from the monster zone frees its seat, so
    // the zone-full fallback only holds with no god seated there
    const godSeated = faceUpMons(me).some(c => [m[1], m[2], m[3]].includes(cardName(c.code)));
    return godSeated ? [] : zoneRow('特殊召喚');
  }
  return [];
}
function uiCmd(prompt, state) {
  cmdPromptOpen = true;
  actionMap = new Map(); menuActions = [];
  const add = (list, label, type) => list.forEach((e, i) => {
    const key = e.con + ':' + e.loc + ':' + e.seq;
    if (!actionMap.has(key)) actionMap.set(key, []);
    const lab0 = typeof label === 'function' ? label(e) : label;
    // Activatable entries keep their desc: two effects of the same
    // card must not collapse into indistinguishable buttons.
    const fx = lab0 === '効果を発動' ? entryEffect(e, 'idle') : null;
    const lab = fx && fx.n ? (fx.act ? 'カードを発動：' + fxExcerpt(fx) : '効果を発動：' + CIRCLED_NUM[fx.n - 1] + ' ' + fxExcerpt(fx)) : lab0;
    actionMap.get(key).push({ label: lab, verb: lab0, bytes: E.cmdResp(type, i), code: e.code, desc: e.desc, activate: lab0 === '効果を発動' });
  });
  // W-20: a position change names its DESTINATION, read from the
  // monster's current position — 「表示形式を変更」 never said
  // which way the card would end up facing.
  const reposLabel = (e) => {
    const P = state && state.players ? state.players[e.con] : null;
    const c = P && e.loc === E.LOC.MZONE ? P.mzone[e.seq] : null;
    const pos = c ? c.pos : null;
    if (pos === E.POS.FU_ATK) return '守備表示に変更する';
    if (pos === E.POS.FU_DEF) return '攻撃表示に変更する';
    if (pos != null && (pos & (E.POS.FD_ATK | E.POS.FD_DEF))) return '表側攻撃表示にする';
    return '表示形式を変更';
  };
  if (prompt.name === 'SELECT_IDLECMD') {
    add(prompt.summon, '通常召喚', 0);
    add(prompt.spsummon, '特殊召喚', 1);
    add(prompt.repos, reposLabel, 2);
    add(prompt.mset, 'モンスターをセット', 3);
    add(prompt.sset, '魔法・罠をセット', 4);
    add(prompt.activate, '効果を発動', 5);
    if (prompt.toBP) phaseAction = { label: 'バトルフェイズへ', bytes: E.cmdResp(6, 0) };
    else if (prompt.toEP) phaseAction = { label: 'エンドフェイズへ', bytes: E.cmdResp(7, 0) };
    if (prompt.toEP && prompt.toBP) menuActions.push({ label: 'エンドフェイズへ', bytes: E.cmdResp(7, 0) });
    if (prompt.canShuffle) menuActions.push({ label: '手札をシャッフル', bytes: E.cmdResp(8, 0) });
  } else {
    add(prompt.activate, '効果を発動', 0);
    add(prompt.attack, '攻撃', 1);
    if (prompt.toM2) phaseAction = { label: 'メインフェイズ2へ', bytes: E.cmdResp(2, 0) };
    else if (prompt.toEP) phaseAction = { label: 'エンドフェイズへ', bytes: E.cmdResp(3, 0) };
    if (prompt.toM2 && prompt.toEP) menuActions.push({ label: 'エンドフェイズへ', bytes: E.cmdResp(3, 0) });
  }
  dedupeCmdActions(state);
  render(state);
  // triage-#2: honor a tap buffered during the processing
  // window — its sheet opens at once (leading input), with the
  // same reach a direct tap has: the action sheet when the key
  // is actionable, the info view for my face-up field monster
  // otherwise. Stale buffers (>4s) die quietly.
  if (pendingTap) {
    const pt = pendingTap; pendingTap = null;
    if (Date.now() - pt.at < 4000) {
      if (actionMap.has(pt.key)) openActionSheet(pt.key);
      else {
        const [con2, loc2, seq2] = pt.key.split(':').map(Number);
        if (con2 === HP && loc2 === E.LOC.HAND && duelState) {
          const c = duelState.players[con2].hand[seq2];
          if (c && c.code != null) openActionSheet(pt.key);
        } else if (con2 === HP && loc2 === E.LOC.MZONE && duelState) {
          const c = duelState.players[con2].mzone[seq2];
          if (c && c.code != null && (c.pos & E.POS_FACEUP) !== 0) openActionSheet(pt.key);
        }
      }
    }
  }
}
// BU-157 (run53, 2026-12-24): at 390x620 the Kumongous action
// sheet's three greyed reason rows (通常召喚・セット / 特殊召喚① /
// 特殊召喚②) ran past the fold — ②'s reason sat under the
// 「まだ下に続きがあります」 cue (measured: art 149px, last row
// bottom 596, cue top 530), so the sheet opened answering only
// part of "why can't I use this". The reason rows are the answer,
// so they win the space: shrink the art band by exactly the
// overflow (never below 70px, the fitInfoPop floor) when — and
// only when — the last greyed row would cross the cue/cancel
// boundary. Sheets whose rows already fit (700px, fewer/shorter
// rows) keep the full band untouched; the card text below stays
// scrollable behind the cue as before. Pure height rule first so
// the pin can drive it without a layout engine.
function actionArtFitHeight(artH, lastRowBottom, boundary) {
  if (!(artH > 0) || lastRowBottom <= boundary) return artH;
  return Math.max(Math.min(70, artH), artH - Math.ceil(lastRowBottom - boundary));
}
function fitActionSheetArt() {
  const sheet = $('sheet'); if (!sheet) return null;
  const art = sheet.querySelector('.actart'); if (!art) return null;
  const rows = sheet.querySelectorAll('.optbtn.disabled');
  if (!rows.length) return null;
  const cancel = sheet.querySelector('#sheet-cancel'); if (!cancel) return null;
  const artH = art.getBoundingClientRect().height;
  const lastBottom = rows[rows.length - 1].getBoundingClientRect().bottom;
  // The cue pill (26px, seated 34px above the sticky cancel row:
  // measured cue top 530 vs cancel top 564 at 620) rides there
  // whenever more content follows; reserve its seat plus a 4px
  // gap. With nothing more below, only the gap is reserved.
  const moreBelow = sheet.scrollHeight - sheet.clientHeight > 24;
  const boundary = cancel.getBoundingClientRect().top - (moreBelow ? 38 : 4);
  const h = actionArtFitHeight(artH, lastBottom, boundary);
  if (h < artH) art.style.height = h + 'px';
  return h;
}
function openActionSheet(key) {
  const acts = actionMap.get(key) || [];
  const [con, loc, seq] = key.split(':').map(Number);
  // with no offered actions the sheet is an info view (opened for
  // own face-up monsters) — the card comes from the zone itself
  let zoneCode = acts.length ? acts[0].code : null;
  if (zoneCode == null && duelState) {
    const P = duelState.players[con];
    const c = loc === E.LOC.MZONE ? P.mzone[seq] : loc === E.LOC.SZONE ? P.szone[seq] : loc === E.LOC.HAND ? P.hand[seq] : null;
    zoneCode = c ? c.code : null;
  }
  if (zoneCode == null && !acts.length) return;
  // attack-block round: in a live battle command, an own monster
  // the core offers no 攻撃 for gets the same courtesy as a
  // missing activation — a greyed row WITH the reason when one
  // is mechanically certain (attackBlockReason), and the same
  // reason on the persistent preview. A monster WITH an attack
  // action is untouched, as is every non-battle sheet.
  let atkReason = null;
  if (zoneCode != null && con === HP && loc === E.LOC.MZONE &&
      currentPrompt && currentPrompt.prompt.name === 'SELECT_BATTLECMD' &&
      !acts.some(a => a.verb === '攻撃')) {
    atkReason = attackBlockReason(zoneCode, con, loc, seq);
  }
  if (zoneCode != null) setPreview(zoneCode, { con, loc, seq }, atkReason);
  const title = zoneCode != null ? cardName(zoneCode) : 'アクション';
  const txt = zoneCode != null ? cardText(zoneCode) : '';
  const meta = zoneCode != null ? cardMetaLine(zoneCode, liveMats(con, loc, seq)) : '';
  // Minerva item (2), generalized pool-wide (pool-coverage
  // round): an effect the engine does NOT offer gets a greyed
  // row WITH the reason, instead of silence — "cannot use" is
  // shown by greying (the user's UI principle) and the reason
  // is readable right here in the sheet. Only mechanically
  // derivable reasons are stated; anything else stays with the
  // generic form rather than a guessed reason. Reasons, in
  // order of certainty: (a) a tracked activation lock from
  // another card's lingering restriction (3rd triage — blocks
  // regardless of materials or deck, any monster); (b) the
  // 死者蘇生 rider on a monster it brought back this turn;
  // (c) every field-activatable effect already spent under its
  // once-per-turn clause (tracked from the chain links) — and,
  // brushup round 2, a spent card-name activation limit
  // (nameLimitReason), which also serves the HAND sheet below;
  // (d) for Xyz monsters, the detach cost vs live materials /
  // a mill count vs the live deck. When none is derivable but
  // the card provably HAS a field-activatable effect, the row
  // still appears with the generic form — silence was the
  // original defect. (Offered-activation detection reads the
  // act's own flag: identified effects carry numbered labels,
  // so matching the bare label text missed them.)
  let unusable = '';
  if (zoneCode != null && con === HP && loc === E.LOC.HAND && !acts.some(a => a.activate)) {
    // fix-handreason-1117 (the hand surface): a spent card-name
    // limit is only one of the reasons a hand activation can be
    // missing. The per-effect once-per-turn spend and every
    // mechanically derivable target / condition / cost reason
    // (handUsedReason / handTargetReason) ride the same greyed
    // row; when none is derivable the row stays absent — never a
    // guessed reason, and no generic row.
    // fix-handreason2-1117: a hand TRAP gets the same row — the
    // rule (set first) plus, when derivable, its ① condition
    // (trapHandReason). The set button stays above the row.
    const hReason = nameLimitReason(zoneCode) || handUsedReason(zoneCode) || handTargetReason(zoneCode) || trapHandReason(zoneCode);
    // BU-158: the row names WHICH effect is blocked (the
    // candidate numbers), like the offered buttons do — a bare
    // 効果を発動 beside a ①② text left the player to guess.
    const hNums = handCandidates(zoneCode).map(n => CIRCLED_NUM[n - 1]).join('');
    if (hReason) unusable = '<div class="optbtn disabled">効果を発動' + (hNums ? '（' + hNums + '）' : '') + '<span class="reason">' + hReason + '</span></div>';
  }
  // fix-bu131-132-1127 (BU-132): a hand MONSTER with NO action at
  // all gets its own reason row — the 効果を発動 row above only
  // covers a missing activation, and a monster with no summon/set
  // offered showed nothing at all (run 26: Eidos, level 6, empty
  // field). Same greyed-row form as the effect row; the label
  // names the two missing actions. A spell/trap with zero actions
  // stays out of scope (see handNoActionReason).
  if (zoneCode != null && con === HP && loc === E.LOC.HAND && acts.length === 0 && isMonster(zoneCode)) {
    const naReason = handNoActionReason(zoneCode);
    if (naReason) unusable += '<div class="optbtn disabled">通常召喚・セット<span class="reason">' + naReason + '</span></div>';
  }
  // BU-156: a hand monster whose printed special-summon
  // procedure is not offered gets greyed row(s) naming the
  // procedure and the mechanically certain blocker
  // (spsummonBlockRows) — the sheet no longer stays silent
  // about a procedure the card text promises. When the
  // procedure IS offered (BU-154's single named button for
  // Kumongous included) nothing is added.
  if (zoneCode != null && con === HP && loc === E.LOC.HAND && isMonster(zoneCode) &&
      !acts.some(a => a.verb === '特殊召喚')) {
    for (const r of spsummonBlockRows(zoneCode, seq)) {
      unusable += '<div class="optbtn disabled">' + r.label + '<span class="reason">' + r.reason + '</span></div>';
    }
  }
  if (zoneCode != null && con === HP && (loc === E.LOC.MZONE || loc === E.LOC.SZONE) && !acts.some(a => a.activate)) {
    let faceup = true;
    if (duelState) {
      const P = duelState.players[con];
      const zc = loc === E.LOC.MZONE ? P.mzone[seq] : P.szone[seq];
      if (zc && zc.pos != null) faceup = (zc.pos & E.POS_FACEUP) !== 0;
    }
    let reason = null;
    if (faceup) {
      if (loc === E.LOC.MZONE) {
        reason = monsterLockReason(zoneCode) || monsterRevivedReason(zoneCode, loc, seq);
      }
      if (!reason) reason = nameLimitReason(zoneCode);
      if (!reason) reason = optUsedReason(zoneCode);
      if (!reason && loc === E.LOC.MZONE && isXyzCode(zoneCode)) {
        const norm = txt.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
        const detach = norm.match(/X素材を(\d+)つ取り除/);
        const mill = norm.match(/デッキの上からカードを(\d+)枚墓地へ送る/);
        if (detach || mill) {
          const mats = liveMats(con, loc, seq) || 0;
          reason = '今は発動できません';
          if (detach && mats < +detach[1]) reason = '素材が足りません（現在×' + mats + '）';
          else if (mill && duelState && duelState.players[con].deckCount < +mill[1]) reason = 'デッキが ' + mill[1] + ' 枚未満です';
        }
      }
      if (!reason && fieldCandidates(zoneCode).length) reason = fieldPhaseReason(zoneCode);
      if (!reason && fieldCandidates(zoneCode).length) reason = '今は発動できません';
    }
    if (reason) unusable = '<div class="optbtn disabled">効果を発動<span class="reason">' + reason + '</span></div>';
  }
  // When this card has several offered effects, pin the texts: the
  // offered effects are highlighted one by one (full text stays
  // readable below, R-SEL-1 style).
  const offeredFx = [...new Set(acts.map(a => { const f = entryEffect(a, 'idle'); return f && f.n ? f.n : 0; }).filter(Boolean))].sort();
  const fxBlocks = zoneCode != null && offeredFx.length > 1
    ? offeredFx.map(n => { const seg = effectSegments(zoneCode).find(s => s.n === n); return seg ? fxBlockHTML(zoneCode, seg) : ''; }).join('')
    : '';
  const atkRow = atkReason ? '<div class="optbtn disabled">攻撃<span class="reason">' + atkReason + '</span></div>' : '';
  // BU-38: the action sheet leads with the card's big art, the
  // same seat the detail pop gives it — the sheet was the last
  // card surface still opening on bare text.
  const artBand = zoneCode != null ? '<div class="actart"' + artInline(zoneCode, true, deckKeyOfSeat(con)) + '>' + marksChipHTML(zoneCode) + '</div>' : '';
  sheetOpenView('<div class="ttl">' + title + '</div><div class="sub">' + locLabel({ con, loc, seq }) + (meta ? '／' + meta : '') + '</div>' + artBand +
    acts.map((a, i) => '<button class="optbtn" data-action-idx="' + i + '">' + a.label + '</button>').join('') +
    atkRow +
    unusable +
    (fxBlocks || (txt ? '<div class="cardtext">' + txt + '</div>' : '')) +
    // W-28 (brushup round 3): this sheet IS the pending idle
    // choice — closing it returns to that choice, so it takes
    // the selection-context label, not the viewing one.
    // BU-134b: the sheet is a scroller, and the cue pill rides
    // the grid sheet's #gridmore shape (absolute, just above the
    // sticky button, pointer-events none) — see sheetScrollCueUpdate.
    '<div class="btnrow"><div id="sheetmore" style="display:none">▼ まだ下に続きがあります</div><button class="bigbtn sub" id="sheet-cancel">選択に戻る</button></div>');
  // BU-157: before first paint, give the greyed reason rows their
  // space by shrinking the art band if they would cross the fold.
  fitActionSheetArt();
  // BU-134b: size the scroll cue to this draw, and bind the sheet's
  // scroll listener once (the #sheet element itself persists across
  // opens; only its innerHTML is rebuilt).
  const sh0 = $('sheet');
  if (sh0 && !sh0.dataset.sheetmoreBound) { sh0.dataset.sheetmoreBound = '1'; sh0.addEventListener('scroll', sheetScrollCueUpdate, { passive: true }); }
  requestAnimationFrame(() => sheetScrollCueUpdate());
  // BU-125: this sheet is the pending idle choice — remember its
  // key so a view sheet that covers it can restore it on close.
  // A stash from the sheet this one just replaced is dropped: the
  // player is making a new choice, not returning to the old one.
  // (No idle prompt live — e.g. an info view outside a prompt —
  // means there is no choice to restore.)
  viewOverIdle = null;
  idleSheetKey = (currentPrompt && currentPrompt.prompt && isIdlePromptName(currentPrompt.prompt.name)) ? key : null;
  $('sheet').querySelectorAll('[data-action-idx]').forEach(b => b.addEventListener('click', () => {
    const a = acts[+b.dataset.actionIdx];
    if (a.verb === '通常召喚' || a.verb === '特殊召喚' || a.verb === 'モンスターをセット' || a.verb === '魔法・罠をセット') lastPlaceCard = { key, code: a.code, kind: 'summon' };
    // BU-53: activating a spell/trap FROM THE HAND is always
    // followed by that card's own SELECT_PLACE, so the place
    // banner can name it exactly like a summon/set does. A hand
    // MONSTER's activation is excluded on purpose: the place it
    // may ask for belongs to whatever it summons, not to itself.
    if (a.activate && loc === E.LOC.HAND && a.code != null) { const d = cardData(a.code); if (d && (d.type & 0x6)) lastPlaceCard = { key, code: a.code, kind: 'activate' }; }
    if (a.verb === '攻撃') pendingAttacker = { code: a.code };
    playClick(); finishPrompt(a.bytes);
  }));
  $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
}
// BU-64: what remains in MY deck, derived only from what the
// owner can legitimately know mid-duel: the starting list minus
// every own card whose code is visible outside the deck (hand,
// own field, own graveyard, own face-up removals). The result is
// a multiset DIFFERENCE, so it is exact exactly when its size
// agrees with the core's deckCount; cards the mirror cannot see
// (own cards riding as Xyz materials, face-down banished cards,
// own cards on the opponent's side) break that agreement, and
// the sheet then says the count only — an honest partial answer
// instead of a fabricated list. Opponent decks never enter here:
// their contents are hidden information.
function ownDeckRemainder(con) {
  const list = deckListOf(seatDeckKeys[con]);
  const state = duelState; if (!list || !state) return null;
  const P = state.players[con];
  const rest = new Map();
  for (const code of list.main) rest.set(code, (rest.get(code) || 0) + 1);
  const take = (code) => { if (code == null) return; const n = rest.get(code) || 0; if (n > 0) rest.set(code, n - 1); };
  for (const c of P.hand) take(c && c.code);
  for (const c of P.mzone) if (c) take(c.code);
  for (const c of P.szone) if (c) take(c.code);
  for (const c of P.grave) take(c);
  for (const c of P.removed) take(c);
  const rows = [];
  for (const [code, n] of rest) for (let i = 0; i < n; i++) rows.push(code);
  rows.sort((a, b) => a - b);
  return { rows, deckCount: P.deckCount, exact: rows.length === P.deckCount };
}
function openPileSheet(kind, con) {
  const state = duelState; if (!state) return;
  const P = state.players[con];
  const loc = { grave: E.LOC.GRAVE, removed: E.LOC.REMOVED, extra: E.LOC.EXTRA, deck: E.LOC.DECK, hand: E.LOC.HAND }[kind];
  // actions available from this pile
  const pileActs = [];
  actionMap.forEach((acts, key) => {
    const [c, l, s] = key.split(':').map(Number);
    if (c === con && l === loc) pileActs.push({ seq: s, acts });
  });
  let body = '';
  if (kind === 'grave' || kind === 'removed') {
    const list = kind === 'grave' ? P.grave : P.removed;
    body = list.length ? list.slice().reverse().map(c => {
      // card-view round: a known card leads with its thumbnail
      // (small art, the instance's deck context); a hidden card
      // (code null — face-down banished) keeps the bare '？' row:
      // no thumbnail element, no name, nothing to resolve.
      let row = '<div class="sortrow" data-info="' + (c != null ? c : '') + '">' + (c != null ? '<span class="pthumb"' + artInline(c, false, deckKeyOfSeat(con)) + '></span>' + cardName(c) : '？') + '<span class="chev">›</span></div>';
      // brushup round 2 (the grave surface): a grave effect barred
      // on the turn its card was sent there says so under its row.
      if (kind === 'grave' && con === HP && c != null) {
        const gr = graveSentReason(c);
        if (gr) row += '<div class="rowreason">' + gr + '</div>';
      }
      return row;
    }).join('') : '<div class="sub">' + (kind === 'grave' ? '墓地は空です（0枚）' : '除外されているカードはありません（0枚）') + '</div>';
  } else if (kind === 'extra') {
    // brushup round 2 (the EX surface): while an EX-summon type
    // lock is live, an own EX monster of a blocked type that the
    // engine offers no summon for carries the named reason.
    const exLock = con === HP ? exSummonLock() : null;
    const actSeqs = new Set(pileActs.map(pa => pa.seq));
    body = con === HP ? (P.extra.length ? P.extra.map((c, i) => {
      let row = '<div class="sortrow" data-info="' + (c.code != null ? c.code : '') + '">' + (c.code != null ? '<span class="pthumb"' + artInline(c.code, false, deckKeyOfSeat(con)) + '></span>' + cardName(c.code) : '？') + '<span class="chev">›</span></div>';
      if (exLock && !actSeqs.has(i)) {
        const d = cardData(c.code);
        if (d && !(d.type & exLock.typeBit)) row += '<div class="rowreason">' + exLockReason(exLock) + '</div>';
      }
      return row;
    }).join('') : '<div class="sub">EXデッキは空です（0枚）</div>') : '<div class="sub">相手のEXデッキは見られません（残り ' + P.extra.length + ' 枚）</div>';
  } else if (kind === 'deck') {
    // BU-64: the deck sheet used to print the count and nothing
    // else — the rows simply did not exist, so "check what is
    // left" (a routine mid-duel decision) was impossible here
    // even though the card-selection sheets render rows fine.
    // Own deck: the derivable remainder (see ownDeckRemainder)
    // renders as rows in draw order unknown — hence （順不同）;
    // when the count disagrees the list stays hidden behind an
    // explicit note instead of quietly lying.
    const top = state.deckTop[con] ? '<br>一番上（公開中）：' + cardName(state.deckTop[con]) : '';
    if (con === HP) {
      const rem = ownDeckRemainder(con);
      if (rem && rem.exact) {
        body = '<div class="sub">残り ' + P.deckCount + ' 枚（順不同）' + top + '</div>' +
          (rem.rows.length ? rem.rows.map(c =>
            '<div class="sortrow" data-info="' + c + '"><span class="pthumb"' + artInline(c, false, deckKeyOfSeat(con)) + '></span>' + cardName(c) + '<span class="chev">›</span></div>').join('')
            : '<div class="sub">デッキは空です</div>');
      } else {
        body = '<div class="sub">残り ' + P.deckCount + ' 枚' + top + '<br>内訳を確認できないカードがあります（エクシーズ素材・裏側で除外されたカードなど）</div>';
      }
    } else {
      body = '<div class="sub">残り ' + P.deckCount + ' 枚' + top + '</div>';
    }
  } else if (kind === 'hand') {
    body = '<div class="sub">' + P.hand.length + ' 枚</div>';
  }
  if (pileActs.length) {
    body += '<div class="ttl" style="margin-top:8px">実行できるアクション</div>' + pileActs.map((pa, i) =>
      pa.acts.map((a, j) => '<button class="optbtn" data-pile-act="' + i + ':' + j + '">' + cardName(a.code) + '：' + a.label + '</button>').join('')).join('');
  }
  sheetOpenView('<div class="ttl">' + ({ grave: '墓地', removed: '除外', extra: 'EXデッキ', deck: 'デッキ', hand: '手札' }[kind]) + '（' + (con === HP ? '自分' : '相手') + '）</div>' + body +
    // W-28: with executable actions this sheet serves the
    // pending choice (選択に戻る); without them it is a viewer
    // (閉じる). The label follows what closing actually does.
    '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">' + (pileActs.length ? '選択に戻る' : '閉じる') + '</button></div>');
  $('sheet').querySelectorAll('[data-pile-act]').forEach(b => b.addEventListener('click', () => {
    const [i, j] = b.dataset.pileAct.split(':').map(Number); playClick(); finishPrompt(pileActs[i].acts[j].bytes);
  }));
  $('sheet').querySelectorAll('[data-info]').forEach(el => el.addEventListener('click', () => {
    if (el.dataset.info) { playClick(); openCardInfo(+el.dataset.info); }
  }));
  $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
}
// read-only card detail (Japanese name + official text) — view only, never
// part of an answer; safe to open over pile views.
function openCardInfo(code) {
  setPreview(code, null);
  const txt = cardText(code);
  const meta = cardMetaLine(code);
  const st = statsLine(code);
  sheetOpenView(
    // card-view round: the sheet leads with the BIG art (the
    // cut-in file, deck context resolved like the resident preview
    // resolves a bare code); unlisted cards fall back to the shared
    // placeholder through the .infoart class background, exactly
    // like the FX big card. Name, meta, stats and text follow
    // below the art, unchanged.
    '<div class="infoart"' + artInline(code, true, deckKeyOfCode(code)) + '>' + marksChipHTML(code) + '</div>' +
    '<div class="ttl">' + cardName(code) + '</div>' +
    '<div class="sub">' + [meta, st].filter(Boolean).join('／') + '</div>' +
    (txt ? '<div class="cardtext">' + txt + '</div>' : '<div class="sub">このカードのテキストは表示できません</div>') +
    '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">閉じる</button></div>');
  $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
}
// ---- chain dock (EDOPro-style; numbered links live in the mid bar) ----
function chainKey(e) { return e.code + '|' + e.con + '|' + e.loc + '|' + e.seq + '|' + e.desc; }
// Duel-long dismissal class (BU-04, user ruling 2026-11-05): the
// card + its effect, nothing else. Location, copy (seq) and the
// scene/timing the question arrived in are NOT part of the class —
// the same card's same effect is never asked again this duel,
// wherever it currently sits. Effect identity comes from the same
// resolution that names the class for the player (entryEffect,
// chain scope — dismissalName), so the key and the shown name can
// never describe different classes. An entry whose effect cannot
// be pinned (a bare card activation, fx.act, or nothing resolvable)
// classes by the card alone.
function duelKey(e) {
  const fx = entryEffect(e, 'chain');
  if (fx && fx.n && !fx.act) return e.code + '|fx' + fx.n;
  return e.code + '|card';
}
// Does this SELECT_CHAIN prompt have any option worth asking about?
// Returns:
//   'pass'  — no live candidate: answer pass (-1) at once, show
//             nothing. Covers BOTH the core's zero-entry prompts
//             and prompts whose every candidate is dismissed for
//             this chain (mixed with duel dismissals).
//   'flash' — every candidate is duel-dismissed: uiChain owns this
//             case (visible 自動パス flash + short delay), so the
//             player can see their setting fire.
//   'show'  — at least one live candidate, or the prompt is forced
//             (mandatory responses are always shown; passing is not
//             even legal there).
// Dismissals never apply in response mode 'on' （毎回）, exactly as
// in uiChain. The per-chain dismissal reset mirrors uiChain's own
// (a finished chain's dismissals must not leak into an open-state
// activation window), and stays idempotent when uiChain repeats it.
function chainPassDecision(prompt, state) {
  if (prompt.forced) return 'show';
  const entries = prompt.entries || [];
  if (!entries.length) return 'pass';
  if (fxSettings.resp === 'on') return 'show';
  if (state && !state.chain.length) dismissedChains = new Set();
  let allDuel = true, allAny = true;
  for (const e of entries) {
    const dk = duelKey(e); // duel dismissals key on the card+effect class (BU-04)
    if (!dismissedDuel.has(dk)) allDuel = false;
    if (!dismissedDuel.has(dk) && !dismissedChains.has(chainKey(e))) allAny = false;
  }
  if (allDuel) return 'flash';
  return allAny ? 'pass' : 'show';
}
// BU-15 (fx-ui round 3): the auto-pass chip is in-flow in the top
// bar (see index.html) — it no longer has a position to sync. It
// used to float over the board and ride above the open dock; both
// placements covered content (preview text, the pile row, dock
// buttons). In flow it can never overlay anything.
function updateAutoPassChip() {
  const el = $('autopass'); if (!el) return;
  if (Date.now() < autoPassFlashUntil) return; // flash text still showing
  const hd = $('header'); if (hd) hd.classList.remove('apflash'); // BU-85: flash over, the log line wraps normally again
  let ap1 = null, ap2 = null;
  if (dismissedDuel.size) {
    // BU-32: in 毎回 mode the dismissals are inert by design; the
    // chip must say so instead of implying suppression is active.
    // flashnotice-1116: two spans so the label wraps cleanly at
    // 170px (line 1 the count, line 2 the hint) instead of
    // truncating (measured: 88px wide, only 「自動パス設定」
    // visible). textContent is unchanged, so the CL9a / FX3-11
    // pins on the label text still hold.
    ap1 = fxSettings.resp === 'on' ? '自動パス：' + dismissedDuel.size + ' 件' : '自動パス設定中：' + dismissedDuel.size + ' 件';
    ap2 = fxSettings.resp === 'on' ? '（毎回モードでは無効）' : '（タップで管理）';
  } else if (duelNoConfirm.size) {
    // fix-obs2-1116: the manager (and its omitted-effects list)
    // is reachable only through this pill, and the pill only
    // appeared for auto-pass entries — a suppression-only duel
    // left the manager unreachable (the pill is display:none
    // without .on). Show the pill for suppression alone, with its
    // own label so the two mechanisms stay visually distinct;
    // when both exist the auto-pass count wins (pinned by CL9a /
    // FX3-11) and the suppression count lives in the manager.
    ap1 = '省略中：' + duelNoConfirm.size + ' 件';
    ap2 = '（タップで管理）';
  }
  if (ap1) {
    el.textContent = '';
    const sp1 = document.createElement('span'); sp1.className = 'ap-p1'; sp1.textContent = ap1;
    const sp2 = document.createElement('span'); sp2.className = 'ap-p2'; sp2.textContent = ap2;
    el.appendChild(sp1); el.appendChild(sp2);
    el.className = 'on';
  }
  else { el.className = ''; el.textContent = ''; }
  syncChipInert(); // BU-37: className was just rewritten — re-apply the inert flag
}
function flashAutoPass(names) { flashChip(names, '自動パス：'); }
// fix-obs2-1116: the C-27 suppression auto-answer used to ride the
// same flash as auto-pass, so a suppressed effect looked like an
// auto-passed one while never appearing in the manager (triage
// 1116-obs2 observation E). Suppression gets its own label; the
// chip mechanics (2-line wrap, 2600ms dwell, header flash) are shared.
function flashSuppressed(names) { flashChip(names, '省略中：'); }
function flashChip(names, label) {
  const el = $('autopass'); if (!el) return;
  // BU-85: the suppressed card's name gets its own line — one line truncated it
  // (measured: 「自動パス：帝王の烈旋」 cut to 「自動パス：帝王の」 at 103px).
  // smallfix3-1116: a 2-3 name join (199/279px) cannot fit the 148px line,
  // so .ap-name wraps at '・' (keep-all) instead of truncating — the full
  // joined text stays in the DOM and in view. The span is appended after a
  // plain-text label; if the element cannot hold children (a minimal stub whose
  // querySelector/appendChild are no-ops), the plain full text is restored so
  // the flash still names the card (DK12) instead of throwing mid-flash.
  el.textContent = label + names;
  try {
    const sp = document.createElement('span');
    sp.className = 'ap-name'; sp.textContent = names;
    el.textContent = label;
    el.appendChild(sp);
    if (!sp.isConnected) el.textContent = label + names;
  } catch (e) {
    el.textContent = label + names;
  }
  el.className = 'on flash';
  const hd = $('header'); if (hd) hd.classList.add('apflash'); // BU-85: keep the log line one line while flashing
  syncChipInert(); // BU-37: same re-apply as updateAutoPassChip
  autoPassFlashUntil = Date.now() + 2600;
  setTimeout(updateAutoPassChip, 2700);
}
function openDismissManager() {
  if (promptBlocksViewSheets()) return; // during a MODAL prompt the dock itself carries the controls (BU-110: idle prompts do not block)
  const rows = [...dismissedDuel.entries()].map(([k, v]) =>
    '<div class="sortrow"><span>' + dismissalName(v) + '</span><span class="mv"><button data-undismiss="' + k + '">解除</button></span></div>').join('');
  // fix-obs2-1116: the C-27 suppression list (duelNoConfirm) was
  // invisible — the pill counts dismissedDuel only, and the manager
  // showed only that map (triage 1116-obs2 observation E). The
  // suppressed effects are listed here so the player can see what
  // they silenced; there is no 解除 for them, matching the button
  // wording 「このデュエル中は省略する」 (a duel-long decision).
  // Keys are code|desc (effectYnKey), so the row re-derives the
  // effect number the same way dismissalName does for chain entries.
  const supRows = [...duelNoConfirm].map(k => {
    const i = k.indexOf('|');
    const v = { code: +k.slice(0, i), desc: +k.slice(i + 1) };
    return '<div class="sortrow"><span>' + dismissalName(v) + '</span><span class="mv">省略中</span></div>';
  }).join('');
  sheetOpenView('<div class="ttl">自動パスと省略の確認（このデュエル）</div>' +
    (fxSettings.resp === 'on' ? '<div class="sub" style="color:#f0c08a">いまの応答モードは「毎回」のため、下の設定は効いていません（「おまかせ」で有効になります）。</div>' : '') +
    '<div class="sub">ここにある「カードの効果」だけが残ったチェーン確認は、自動でパスされます。同じカードの同じ効果なら、置かれた場所・コピー・場面が変わっても聞きません。他に候補がある確認は通常どおり表示されます。</div>' +
    (rows || (supRows ? '' : '<div class="sub">設定中のカードはありません</div>')) +
    '<div class="segrow">省略中の確認（このデュエル）</div>' +
    '<div class="sub">ここにある効果の確認は、このデュエル中は出ません。自動で「発動しない」として進みます。取り消しはできません。</div>' +
    (supRows || '<div class="sub">省略中の確認はありません</div>') +
    '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">閉じる</button></div>');
  $('sheet').querySelectorAll('[data-undismiss]').forEach(b => b.addEventListener('click', () => {
    playClick(); dismissedDuel.delete(b.dataset.undismiss); updateAutoPassChip(); openDismissManager();
  }));
  $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
}
// ---- FX / response settings (round B, B11) ----
// The same toggles live on the start screen (seg-cutin / seg-resp)
// and in this sheet, reachable mid-duel from the small 演出設定
// button in the phase bar. Neither place ever touches the board:
// the sheet is an overlay, and while a prompt is open the button is
// inert (a prompt owns the sheet).
function syncFxSegs() {
  const mark = (id, v) => { const el = $(id); if (el) el.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.v === v)); };
  mark('seg-cutin', fxSettings.cutin ? 'on' : 'off');
  mark('seg-resp', fxSettings.resp);
  mark('seg-notice', fxSettings.notice ? 'on' : 'off'); // layout-fix3 K5
}
function openFxSettings() {
  if (promptBlocksViewSheets()) return; // during a MODAL prompt the dock/sheet carries the interaction (BU-110: idle prompts do not block)
  const draw = () => {
    sheetOpenView('<div class="ttl">演出・応答の設定</div>' +
      '<div class="sub">見せ方と確認の仕方だけの設定です。対戦の処理には影響しません。</div>' +
      '<div class="segrow">召喚カットイン</div><div class="seg" id="fxseg-cutin">' +
      '<button data-v="on"' + (fxSettings.cutin ? ' class="sel"' : '') + '>ON</button>' +
      '<button data-v="off"' + (!fxSettings.cutin ? ' class="sel"' : '') + '>OFF</button></div>' +
      '<div class="segrow">出来事の通知（カードの移動・攻撃など）</div><div class="seg" id="fxseg-notice">' +
      '<button data-v="on"' + (fxSettings.notice ? ' class="sel"' : '') + '>ON</button>' +
      '<button data-v="off"' + (!fxSettings.notice ? ' class="sel"' : '') + '>OFF</button></div>' +
      '<div class="segrow">応答モード（チェーン確認）</div><div class="seg" id="fxseg-resp">' +
      '<button data-v="auto"' + (fxSettings.resp === 'auto' ? ' class="sel"' : '') + '>おまかせ</button>' +
      '<button data-v="on"' + (fxSettings.resp === 'on' ? ' class="sel"' : '') + '>毎回</button>' +
      '<button data-v="off"' + (fxSettings.resp === 'off' ? ' class="sel"' : '') + '>自動</button></div>' +
      '<div class="sub">おまかせ：「聞かない」にしたカードだけ自動でパス。それ以外は毎回確認します<br>毎回：全てのチェーンで確認します（「聞かない」設定は無効）<br>自動：任意のチェーン確認は全てパス。必須だけ表示します</div>' +
      '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">閉じる</button></div>');
    const wire = (id, apply) => {
      const el = $(id); if (!el) return;
      el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { playClick(); apply(b.dataset.v); draw(); }));
    };
    wire('fxseg-cutin', (v) => { fxSettings.cutin = v === 'on'; fxSaveSettings(); syncFxSegs(); });
    wire('fxseg-notice', (v) => { fxSettings.notice = v === 'on'; fxSaveSettings(); syncFxSegs(); }); // layout-fix3 K5
    wire('fxseg-resp', (v) => { fxSettings.resp = v; fxSaveSettings(); syncFxSegs(); updateAutoPassChip(); });
    $('sheet-cancel').addEventListener('click', () => { playClick(); sheetClose(); });
  };
  draw();
}
function uiChain(prompt, state) {
  if (!state.chain.length) dismissedChains = new Set();
  // Response mode 'on' (round B, B11): confirm at EVERY timing — the
  // per-chain / per-duel dismissals neither hide candidates nor
  // auto-pass. 'auto' keeps the item-4 behaviour exactly as before.
  const noDismiss = fxSettings.resp === 'on';
  const hidden = (e) => !noDismiss && (dismissedChains.has(chainKey(e)) || dismissedDuel.has(duelKey(e)));
  const visibleIdx = () => prompt.entries.map((e, i) => i).filter(i => prompt.forced || !hidden(prompt.entries[i]));
  // Duel-long dismissal (item 4): auto-answer pass ONLY when every remaining
  // candidate belongs to a dismissed card class. Prompts with any other
  // candidate, and all forced prompts, are shown normally. A visible flash
  // indicator tells the player the auto-pass happened.
  if (!noDismiss && !prompt.forced && prompt.entries.length > 0 && prompt.entries.every(e => dismissedDuel.has(duelKey(e)))) {
    flashAutoPass([...new Set(prompt.entries.map(e => dismissalName(e)))].join('・'));
    const cp = currentPrompt;
    clearInteraction(); // board is inert during the short delay: no stale actions can fire
    if (duelState) render(duelState);
    setTimeout(() => { if (currentPrompt === cp && cp) { currentPrompt = null; cp.resolve(E.i32resp(-1)); } }, 450);
    return;
  }
  if (!prompt.forced && visibleIdx().length === 0) { // nothing chainable (or all chain-dismissed): auto-pass, no dock
    const cp = currentPrompt; currentPrompt = null; cp.resolve(E.i32resp(-1)); return;
  }
  const tag = confirmTag(state); // this prompt's sequence label (see timing note)
  let firstDraw = true;
  // BU-74: the cause is computed once, here — the badge tray and
  // the dock describe the same antecedent, so each cause carries
  // its tray wording (cause.tray) beside the dock's context label
  // (cause.label). The computation itself is unchanged.
  const top = state.chain[state.chain.length - 1];
  // layout-fix J4: the trigger is ALWAYS named when one exists.
  // Priority: (1) prompt.context — the link actually being
  // answered (while a chain resolves that is the SOLVING link,
  // which is not necessarily the chain's top; the old code read
  // only the top); (2) the chain's top link while building;
  // (3) prompt.trigger — the summon / attack declaration that
  // opened an empty-chain window (the driver attaches the
  // mirror's lastTrigger, same turn+phase only). A prompt with
  // none of the three is a pure timing window (a phase change):
  // there is genuinely no card to name, and the line says so by
  // keeping the plain 効果への応答.
  const ctxLink = prompt.context && prompt.context.code ? prompt.context : null;
  const trig = !ctxLink && !top ? prompt.trigger : null;
  // layout-fix2 J4': the trigger vocabulary grew — a window can
  // now name the resolution it follows (kind 'solved') or the
  // phase it opened in (kind 'phase'), not only a summon or an
  // attack. With the driver's turn-scoped attach, a same-turn
  // window always has one of the four; the bare 効果への応答
  // remains only for a window with no antecedent at all.
  const seatOf = (c) => (c.con === HP ? '自分の' : '相手の');
  const cause = ctxLink
    ? { code: ctxLink.code, con: ctxLink.con, label: 'チェーン' + (ctxLink.link || '') + '：《' + cardName(ctxLink.code) + '》' + (ctxLink.solving ? 'の効果（解決中）への応答' : 'への応答'),
        tray: seatOf(ctxLink) + '<b>《' + cardName(ctxLink.code) + '》</b>' + (ctxLink.solving ? 'の効果（解決中）への応答です' : 'の発動にチェーンできます') }
    : top
      ? { code: top.code, con: top.con, label: 'チェーン' + state.chain.length + '：《' + cardName(top.code) + '》への応答',
          tray: seatOf(top) + '<b>《' + cardName(top.code) + '》</b>の発動にチェーンできます' }
      : trig
        ? { code: trig.code || null, con: trig.con, label: trig.kind === 'attack'
            ? '《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》の攻撃宣言への応答'
            : trig.kind === 'solved'
              ? '《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》の効果解決の後'
              : trig.kind === 'phase'
                ? phaseTrigText(trig.phase)
                : '《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》の' + (trig.verb === 62 ? '特殊召喚' : trig.verb === 64 ? '反転召喚' : '召喚') + 'への応答',
            tray: trig.kind === 'attack'
              ? '<b>《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》</b>の攻撃宣言にチェーンできます'
              : trig.kind === 'solved'
                ? '<b>《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》</b>の効果解決の後にチェーンできます'
                : trig.kind === 'phase'
                  ? phaseTrigText(trig.phase) + 'にチェーンできます'
                  : '<b>《' + (trig.code ? cardName(trig.code) : 'モンスター') + '》</b>の' + (trig.verb === 62 ? '特殊召喚' : trig.verb === 64 ? '反転召喚' : '召喚') + 'にチェーンできます' }
        : null;
  // fix9396c-1115 (BU-99/BU-105): the engine asks the same
  // question twice at one timing — the phase-start window and
  // the draw-event window (and, after a resolution, the phase
  // window again and the point-event window) carry the identical
  // wording, identical trigger and identical entries (measured:
  // 40 in-process duels, 4,851 human chain prompts — 594
  // byte-identical re-asks and 1,331 same-label re-asks at the
  // same turn+phase, 594/594 and 1,329/1,331 with a PASS as the
  // first answer, MSG_RETRY 0: the first tap IS accepted, the
  // engine asks again). The player reads the re-ask as a
  // swallowed tap — at DRAW, 66% of draw phases ask 2+ times
  // and the re-verification saw 13/13 first taps "fail". The
  // second window is a real, rule-correct window (a fresh chance
  // to chain), so it must not be suppressed; instead the
  // question is numbered: the Nth time the same wording arrives
  // in one turn+phase it reads （N回目）. Counted here on SHOWN
  // questions only (auto-passed zero-option prompts never reach
  // uiChain, so they never number a question the player has not
  // seen). The key is the cause label — the wording the player
  // reads — so a new chain link (a new cause) correctly resets
  // the count. The ordinal rides on both the tray text and the
  // dock context line, since the tray is where しない is tapped.
  let reaskN = 1;
  {
    const qkey = state.turnCount + '|' + state.phaseName + '|' + (cause ? cause.label : '効果への応答');
    if (lastChainQ && lastChainQ.key === qkey) reaskN = lastChainQ.n + 1;
    lastChainQ = { key: qkey, n: reaskN };
  }
  // fix9396d-1115 (BU-104 remainder): the ordinal is one
  // unbreakable unit on the TRAY — the re-verification saw
  // 「（2回／目）」 split across lines. It rides as a nowrap
  // span in cause.tray (raw innerHTML there); cause.label stays
  // plain text because the dock runs it through nbHTML, which
  // escapes markup and already glues the suffix into its unit.
  if (cause && reaskN > 1) { const sfx = '（' + reaskN + '回目）'; cause.label += sfx; cause.tray += '<span class="reask-n">' + sfx + '</span>'; }
  const draw = () => {
    fxPhaseBannerCut(); fxTurnBannerCut(); // BU-44/BU-92: the dock opening settles any live phase banner and releases the turn lock
    const peeked = document.getElementById('app').classList.contains('dockpeek');
    $('dock').innerHTML =
      // layout redesign: the header carries the 盤面を見る
      // (peek) control — the dock slides down to this strip and
      // board taps become info taps until it is pressed again.
      '<div class="ttl"><span>チェーン応答</span><button class="dockpeekbtn" id="dock-peek">' + (peeked ? 'ドックに戻る' : '盤面を見る') + '</button></div>' +
      // layout-fix2 J2': the context line wraps by unbreakable
      // units too — a long cause name split mid-word here
      // (シャド／ウ) exactly like the band did.
      '<div class="ctx">' + nbHTML(timingText(state) + '｜' + (cause ? cause.label : '効果への応答') + (prompt.forced ? '（発動必須）' : '') + tag) + '</div>' +
      retryWarn(prompt) +
      // the CAUSE card as its own row (thumbnail + name): what
      // is being responded to is a card you can look at, not a
      // name inside a sentence. Tapping it floats its detail
      // (the data-topinfo wiring below), answering nothing.
      (cause && cause.code ? '<div class="cause" data-topinfo="1"><span class="causeart"' + artInline(cause.code, false, deckKeyOfSeat(cause.con)) + '></span><span><span class="causename">《' + cardName(cause.code) + '》</span><br><span class="causesub">' + (cause.con === HP ? '自分のカード' : '相手のカード') + '｜タップで詳細</span></span></div>' : '') +
      // BU-24: the whole chain, listed inside the dock — with 2+
      // links the cause row alone cannot show what is already
      // stacked under the link being answered. The link this
      // prompt answers is marked (cur), the one resolving is
      // marked (solving), mirroring the header chain bar's facts.
      (state.chain.length >= 2 ? '<div class="chainlist">' + state.chain.map((l, i) => {
        const n = i + 1;
        const isSolving = state.solvingLink === n;
        const isCur = !!(ctxLink && ctxLink.link === n);
        return '<span class="cl-chip' + (isSolving ? ' solving' : '') + (isCur ? ' cur' : '') + '">' + n + ' 《' + cardName(l.code) + '》' + (isSolving ? '（解決中）' : '') + (l.negated || l.disabled ? '（無効）' : '') + (l.solved ? ' ✓' : '') + '</span>';
      }).join('') + '</div>' : '') +
      '<div class="cands">' + prompt.entries.map((e, i) => {
        if (!noDismiss && dismissedDuel.has(duelKey(e))) return ''; // duel-dismissed: hidden here, managed in the section below
        const disChain = dismissedChains.has(chainKey(e));
        // the candidate's own effect, named on the candidate itself
        // (a card with several chainable effects must not read as
        // one undifferentiated name)
        const cfx = entryEffect(e, 'chain');
        // BU-135: the candidate carries the same small thumbnail as
        // the cause row above (38x52 .causeart, artInline with the
        // candidate's own seat deck key) — the dock showed the
        // trigger card with art and the candidates as bare text, so
        // a candidate could not be told apart by its picture. The
        // head row grows to the art's height (52px); the fxline
        // frame and its BU-134 fade are untouched.
        return '<div class="cand' + (disChain ? ' dismissed' : '') + '" data-chain="' + i + '"><div class="candhead"><span class="causeart"' + artInline(e.code, false, deckKeyOfSeat(e.con)) + '></span><div class="candheadtxt"><div class="cname">' + cardName(e.code) + '</div>' +
          '<div class="loc">' + locLabel(e) + (disChain ? '（このチェーンでは聞かない）' : '') + '</div></div></div>' +
          // layout-fix J4 -> layout-fix3 K4: the candidate carries
          // its effect's FULL body (the old 28-character excerpt
          // cut the effect away) — but inside a fixed-height
          // region with its own scroll (.cand .fxline), so a long
          // effect no longer stretches the candidate into a wall
          // of text; the whole body stays reachable right there.
          // BU-142: the fxline's own scroll cue is a gold pill
          // over the text's faded tail (same cue language as
          // #dockmore) — the BU-134 fade alone reads as the end
          // when the cut lands on "。". It overlays with a
          // negative top margin, so the candidate grows by 0px
          // and the action row stays put (an in-flow row pushed
          // 発動する 28px down at 620h — probe 2026-12-04).
          // Rendered with the fxline, toggled by
          // dockFxlineCueUpdate; tapping it scrolls the fxline
          // (wired in the dock draw below).
          (cfx && cfx.n ? '<div class="fxline">' + (cfx.act ? '発動：' : '効果' + CIRCLED_NUM[cfx.n - 1] + '：') + (cfx.body || '').replace(/\s+/g, ' ') + '</div><div class="fxcue">▼ 効果文の続きがあります</div>' : '') +
          // the actions are real buttons, one row: 発動する
          // (gold, the primary) + 詳細. A chain-dismissed
          // candidate cannot be activated (its box tap is inert
          // too), so it gets no activation button.
          '<div class="candbtns">' + (disChain ? '' : '<button class="candact" data-chainact="' + i + '">発動する</button>') +
          '<button class="candinfo" data-info="' + i + '">詳細</button></div>' +
          // BU-32 (fx-ui round 3): in 毎回 mode dismissals are
          // inert BY DESIGN (chainPassDecision always shows), so
          // the 聞かない controls are not rendered at all — the
          // dock shows the respnote below instead. Rendering them
          // let a tap register a dismissal, light the chip and
          // even auto-pass the CURRENT prompt via the click
          // handler, while the next prompt asked again: a promise
          // the mode cannot keep.
          // layout redesign: the two 聞かない are buttons of the
          // same grade as the other actions (they were text
          // links), in their own row under the actions.
          (prompt.forced || noDismiss ? '' : '<div class="disrow"><button class="disbtn" data-dismiss="' + i + '">' + (disChain ? '聞くに戻す' : 'このチェーンでは聞かない') + '</button>' +
            (disChain ? '' : '<button class="disbtn" data-dueldismiss="' + i + '">このデュエル中は聞かない（このカードのこの効果）</button>') + '</div>') + '</div>';
      }).join('') + '</div>' +
      (() => {
        // one row per dismissed CLASS: two copies of one card's
        // effect in a single prompt are the same class (BU-04)
        const dd = [...new Map(prompt.entries.filter(e => dismissedDuel.has(duelKey(e))).map(e => [duelKey(e), e])).values()];
        // fix-bu139-140-1201 (BU-139): the 毎回 respnote is NO LONGER
        // its own row. It cost 31px + 8px margin of dock height, and
        // in a full dock (620h, 3 candidates) that pushed the first
        // candidate's 発動する button below the list's fold entirely.
        // Its text now lives in the .sub below (merged with the パス
        // note), so the note is still readable in full — the row was
        // the problem, not the words. The 自動パス設定中 section
        // below is untouched (おまかせ mode only).
        if (noDismiss) return '';
        if (!dd.length) return '';
        return '<div class="duelsection">自動パス設定中：' + [...new Set(dd.map(e => dismissalName(e)))].join('・') +
          dd.map(e => '<button data-undismiss="' + duelKey(e) + '">' + dismissalName(e) + ' を解除</button>').join('') + '</div>';
      })() +
      // BU-136 (2026-12-01): the cue is an in-flow row of its own
      // between the list (or the dismissal note) and the パス row.
      // It used to float just above the パス row and covered the
      // bottom half of the first candidate's 聞かない buttons at
      // 700h (run 30). In flow it can cover nothing; display:none
      // at the bottom collapses the row and gives the space back.
      '<div id="dockmore" style="display:none">▼ まだ下に続きがあります</div>' +
      '<div class="row">' + (prompt.forced ? '' : '<button class="bigbtn" id="chain-pass">パス</button>') + '</div>' +
      // W-17: what パス commits to, and that the question can
      // return — stated once, under the button itself.
      // BU-81 (2026-11-14): the old line promised "at this
      // timing you activate nothing", but a pass answers only
      // THIS question — when the opponent stacks another link
      // or the timing moves on, a NEW question arrives (the
      // tray comes back), which read as the pass not taking.
      // The pass itself is real (the exact bytes of the tray's
      // しない, through finishPrompt); the wording now says
      // exactly that scope.
      // fix-bu139-140-1201 (BU-139): the sub is kept to 2 lines so the
      // first candidate's action row fits at first paint (620h). In
      // 毎回 mode it also carries the old respnote's words — the
      // respnote row itself is gone (see the duelsection note above).
      // The おまかせ wording keeps both triggers BU-81 named
      // (chain stacking / scene change), compressed, AND the hedge
      // "来ることがあります" (a new confirmation MAY come — "来ます"
      // would overstate it as certain; CB10b pins the hedged form).
      // The 毎回 wording keeps the arrival of a new confirmation
      // but drops the trigger enumeration to stay on 2 lines.
      (prompt.forced ? '' : '<div class="sub">' + (noDismiss ? 'パス＝この確認では発動しません。『聞かない』設定は毎回では効きません。新しい確認が来ることがあります。' : 'パス＝この確認では発動しません。チェーンが重なる・場面が変わると新しい確認が来ることがあります。') + '</div>');
    $('dock').className = 'on'; // exact class is a contract (tests/tools match on it) — do not append state classes here
    // BU-99 (fix9396-1115): the first-draw slide (translateY 14px over
    // 300 ms) is REMOVED. Round 4 (H1) chose the slide over an opacity
    // fade so the ground stayed opaque — but a translating dock moves
    // the パス button under the finger exactly like the tray's ctin
    // did: press-and-hold taps on パス at 0/100 ms after チェーンする
    // were absorbed (measured 2 of 3), succeeding only from ~200 ms.
    // The dock appears as the direct consequence of tapping
    // チェーンする, so no arrival motion is needed; it appears at once
    // with its ground opaque at every frame, as H1 required.
    const isFirstDraw = firstDraw; // fix-oldbu-1116 (BU-39): the dock-open render below runs once
    if (firstDraw) closeInfoPop(); // BU-95: a detail opened from the TRAY's cause row must not survive into the dock stage — it floated above the dock (z55 over z40) and covered the context line (22,106 px2) and the 盤面を見る button (5,772 px2). Gated on firstDraw: a detail opened FROM the dock (R-SEL-1) only exists after the first draw, so it is untouched.
    firstDraw = false;
    // BU-53: activating a spell/trap FROM THE HAND through the
    // dock is followed by that card's own SELECT_PLACE exactly
    // like the action-sheet path — record the marker there too,
    // or the place banner comes up nameless (run38: 月の書 /
    // 死者蘇生 / 帝王の烈旋 from the dock; run40 reproduced it
    // twice more). Same exclusions as the sheet: hand monsters
    // and field/graveyard activations place nothing of their own.
    const markDockPlace = (e) => {
      if (e && e.loc === E.LOC.HAND && e.code != null) { const d = cardData(e.code); if (d && (d.type & 0x6)) lastPlaceCard = { key: e.con + ':' + e.loc + ':' + e.seq, code: e.code, kind: 'activate' }; }
    };
    $('dock').querySelectorAll('[data-chain]').forEach(c => c.addEventListener('click', (ev) => {
      if (ev.target.dataset.dismiss != null || ev.target.dataset.dueldismiss != null || ev.target.dataset.info != null || ev.target.dataset.chainact != null) return;
      if (dismissedChains.has(chainKey(prompt.entries[+c.dataset.chain]))) return; // chain-dismissed: un-dismiss via × first
      markDockPlace(prompt.entries[+c.dataset.chain]);
      playClick(); finishPrompt(E.i32resp(+c.dataset.chain));
    }));
    // F3: the explicit 発動する button answers with exactly the
    // box tap's bytes; stopPropagation keeps the box handler from
    // answering twice.
    $('dock').querySelectorAll('[data-chainact]').forEach(b => b.addEventListener('click', (ev) => {
      ev.stopPropagation(); markDockPlace(prompt.entries[+b.dataset.chainact]); playClick(); finishPrompt(E.i32resp(+b.dataset.chainact));
    }));
    // R-SEL-1: reading a candidate never answers the prompt —
    // the detail floats over the dock and closes back onto it.
    $('dock').querySelectorAll('[data-info]').forEach(x => x.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      const e = prompt.entries[+x.dataset.info]; openInfoPop(e.code, e, entryEffect(e, 'chain'));
    }));
    // P2-5: the link being answered is itself readable in full —
    // tapping its name in the context line floats its detail,
    // without answering anything.
    $('dock').querySelectorAll('[data-topinfo]').forEach(x => x.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      // layout-fix J4: the cause row opens the CAUSE card (the
      // context link / trigger), which is not always the chain top.
      if (cause && cause.code) openInfoPop(cause.code, cause);
      else if (top) openInfoPop(top.code, top);
    }));
    $('dock').querySelectorAll('[data-dismiss]').forEach(x => x.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      const e = prompt.entries[+x.dataset.dismiss]; const k = chainKey(e);
      if (dismissedChains.has(k)) dismissedChains.delete(k); else dismissedChains.add(k);
      if (!prompt.forced && visibleIdx().length === 0) { finishPrompt(E.i32resp(-1)); return; }
      draw();
    }));
    $('dock').querySelectorAll('[data-dueldismiss]').forEach(x => x.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      const e = prompt.entries[+x.dataset.dueldismiss];
      dismissedDuel.set(duelKey(e), { code: e.code, desc: e.desc, loc: e.loc });
      updateAutoPassChip();
      // if that was the last visible candidate class, the prompt now auto-passes
      if (!prompt.forced && prompt.entries.every(en => dismissedDuel.has(duelKey(en)))) {
        flashAutoPass([...new Set(prompt.entries.map(en => dismissalName(en)))].join('・'));
        const cp = currentPrompt;
        clearInteraction();
        if (duelState) render(duelState);
        setTimeout(() => { if (currentPrompt === cp && cp) { currentPrompt = null; cp.resolve(E.i32resp(-1)); } }, 450);
        return;
      }
      draw();
    }));
    $('dock').querySelectorAll('[data-undismiss]').forEach(x => x.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      dismissedDuel.delete(x.dataset.undismiss); updateAutoPassChip(); draw();
    }));
    const pass = $('chain-pass');
    if (pass) pass.addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(-1)); });
    // peek: slide the dock down to its header strip so the
    // board can be read mid-question; the board taps route to
    // info (see the document click delegate). The state rides
    // on #app, never on #dock (its className is a contract).
    const pk = $('dock-peek');
    if (pk) pk.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick();
      const on = document.getElementById('app').classList.toggle('dockpeek');
      pk.textContent = on ? 'ドックに戻る' : '盤面を見る';
    });
    // BU-135 follow-up: the candidate list's own scroll cue — wire
    // .cands (rebuilt on every draw, so the listener dies with the
    // old nodes like the fxline ones) and set its initial state.
    // Placed BEFORE the BU-134 fxline wiring so the F134i source
    // pin (dockFxlineCueUpdate() directly followed by the
    // fix-oldbu-1116 comment) keeps passing; the two updaters are
    // independent and order between them does not matter.
    const candsEl = $('dock').querySelector('.cands');
    if (candsEl) candsEl.addEventListener('scroll', () => dockCandsCueUpdate(), { passive: true });
    fitDockDisrow(); // BU-159: suppression row inside the fold (calls dockCandsCueUpdate)
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if ($('dock').className === 'on') { fitDockDisrow(); dockFxlineCueUpdate(); } });
    // BU-134: the candidate effect region's scroll cue — wire
    // each fxline's scroll listener and set its initial state
    // (a long effect shows the bottom fade until scrolled to
    // the end; a short one never overflows, so no cue).
    // BU-142: tapping the pill scrolls its own fxline one page
    // down (the pill overlays the fxline's tail, so the tap must
    // not fall through to the candidate box — that would answer
    // the prompt; stopPropagation like [data-chainact]).
    $('dock').querySelectorAll('.cand .fxline').forEach((fx) => {
      fx.addEventListener('scroll', () => dockFxlineCueUpdate(), { passive: true });
      const cue = fx.parentElement ? fx.parentElement.querySelector('.fxcue') : null;
      if (cue) cue.addEventListener('click', (ev) => {
        ev.stopPropagation(); playClick();
        fx.scrollTop = Math.min(fx.scrollTop + fx.clientHeight, fx.scrollHeight);
      });
    });
    dockFxlineCueUpdate();
    // fix-oldbu-1116 (BU-39): the dock is open now — re-render
    // so the hand dims the non-candidates (humanAnswerer's
    // render ran before this prompt existed, and the tray-stage
    // render at the end of uiChain only covers the non-deferred
    // path). Gated on the first draw: re-draws (dismiss
    // toggles) change the dock's candidates, not the hand's
    // chain membership. The renderable guard is for the
    // stub-DOM rigs (test-chainpass drives uiChain with a
    // players-less state, test-layoutfix3 / test-clarity with
    // players:[{},{}]); the real engine always ships players.
    if (isFirstDraw && renderableState(state)) render(state);
  };
  // BU-74: the first stage is the badge tray, not the dock. The
  // candidates that float on it are exactly the ones the dock
  // would give a 発動する button: a duel-dismissed candidate is
  // not rendered in the dock at all, and a chain-dismissed one
  // renders there without the button.
  const liveIdx = prompt.entries.map((e, i) => i).filter(i => {
    const e = prompt.entries[i];
    if (!noDismiss && dismissedDuel.has(duelKey(e))) return false;
    if (dismissedChains.has(chainKey(e))) return false;
    return true;
  });
  showChainTray(prompt, cause, liveIdx, draw);
  // fix-oldbu-1116 (BU-39): the tray is up now (unless deferred
  // behind a cut-in — then neither tray nor dock is open and the
  // render's open-guard keeps the hand undimmed). Re-render so
  // the hand dims the non-candidates while the question is
  // visible; humanAnswerer's render ran before this prompt
  // existed, so without this the dim would never appear.
  // (uiCmd already renders after its own setup — same pattern.)
  // The renderable guard is for the stub-DOM rigs (test-chainpass
  // drives uiChain with a players-less state, test-layoutfix3 /
  // test-clarity with players:[{},{}]); the real engine always
  // ships full players.
  if (renderableState(state)) render(state);
}
// ---- place / disfield: tap the actual zones ----
function availZones(prompt) {
  const avail = (~prompt.flag) >>> 0; const out = [];
  const add = (con, loc, seq) => out.push({ con, loc, seq });
  for (let s = 0; s < 7; s++) if (avail & (1 << s)) add(prompt.player, E.LOC.MZONE, s);
  for (let s = 0; s < 5; s++) if (avail & (0x100 << s)) add(prompt.player, E.LOC.SZONE, s);
  // bigfix-1115: the field zone (flag 0x2000 -> SZONE seq 5, the
  // board's fzone slot) was missing here — the bot's placeAnswer
  // has always had it, so a human offered ONLY the field zone
  // (every field spell) had no tappable tile. Root cause, fixed.
  if (avail & 0x2000) add(prompt.player, E.LOC.SZONE, 5);
  if (avail & 0x4000) add(prompt.player, E.LOC.SZONE, 6);
  if (avail & 0x8000) add(prompt.player, E.LOC.SZONE, 7);
  for (let s = 0; s < 7; s++) if (avail & (0x10000 << s)) add(1 - prompt.player, E.LOC.MZONE, s);
  for (let s = 0; s < 5; s++) if (avail & (0x1000000 << s)) add(1 - prompt.player, E.LOC.SZONE, s);
  if (avail & 0x40000000) add(1 - prompt.player, E.LOC.SZONE, 6);
  if (avail & 0x80000000) add(1 - prompt.player, E.LOC.SZONE, 7);
  return out;
}
function renderPlaceHint() {
  const h = $('placehint');
  if (!h || !placeCtx) return;
  h.innerHTML = placeCtx.title + '（あと ' + (placeCtx.count - placeCtx.chosen.size) + '）' +
    (placeCtx.retry ? '<div class="retry">その場所には置けません。光っている場所から選んでください。</div>' : '');
}
function uiPlace(prompt, state) {
  fxPhaseBannerCut(); fxTurnBannerCut(); // BU-44/BU-92: the place hint is decision UI too — it settles the phase banner and releases the turn lock
  const zones = availZones(prompt);
  let title;
  if (prompt.name === 'SELECT_PLACE') {
    // C-26: name what is being placed whenever the identity is
    // certain — the just-chosen procedure action's card, else
    // the asking effect in the context form (never a guess).
    // W-05: a tap here is an immediate, unchangeable commitment —
    // the banner must say so BEFORE the tap, not after.
    // BU-151: an effect placement names both — the asking effect
    // (context form) AND the card being placed. Source alone
    // read as if the source itself were being placed, and the
    // card chosen a step earlier appeared nowhere (run41).
    if (lastPlaceCard && lastPlaceCard.kind === 'effect')
      title = contextText(prompt) + '《' + cardName(lastPlaceCard.code) + '》を置く場所をタップしてください。タップした場所にそのまま置かれます（選び直せません）';
    else if (lastPlaceCard) title = '《' + cardName(lastPlaceCard.code) + '》を置く場所をタップしてください。タップした場所にそのまま置かれます（選び直せません）';
    else title = contextText(prompt) + '置く場所をタップしてください。タップした場所にそのまま置かれます（選び直せません）';
    // BU-53: the preview band must agree with the banner. The
    // action-sheet path already previewed the chosen card, but
    // the dock path never touched the preview, so during a dock
    // activation's placement the band still showed whatever was
    // tapped before — a different card from the one being
    // placed (run39). Sync it to the placing card whenever the
    // identity is certain; when it is not, leave the band alone
    // rather than guess.
    if (lastPlaceCard) { const con0 = parseInt(String(lastPlaceCard.key || '').split(':')[0], 10); setPreview(lastPlaceCard.code, { con: Number.isNaN(con0) ? HP : con0 }); }
  } else {
    title = contextText(prompt) + '無効にするゾーンをタップしてください。タップしたゾーンはそのまま無効になります（選び直せません）';
  }
  placeCtx = { avail: new Set(zones.map(z => z.con + ':' + z.loc + ':' + z.seq)), chosen: new Map(), count: prompt.count, retry: !!prompt.retryCount, title };
  const h = $('placehint');
  // C-26: directly under the band, over the top edge of the
  // player's own field — no longer hiding the opponent's piles.
  // BU-73: the band in that seat is the LP band now (it sits where
  // the mid bar sat, between the two fields), so the hint keeps
  // its exact on-screen seat, anchored to the LP band's bottom.
  const mb = $('lpband'), ap = $('app');
  if (mb && ap && ap.getBoundingClientRect) {
    const mbB = mb.getBoundingClientRect().bottom, apT = ap.getBoundingClientRect().top;
    if (mbB) h.style.top = Math.round(mbB - apT) + 'px';
  }
  h.className = 'on';
  renderPlaceHint();
  if (renderableState(state)) render(state); // stub-DOM rigs drive uiPlace without a duel state (uiChain pattern)
}

// ---- position ----
// BU-21: name a just-committed placement zone. SZONE seq 5 is the
// field zone (the board's fzone slot); seq 6/7 have no board name
// of their own and stay generic rather than inventing one.
function placeZoneLabel(z) {
  const who = z.con === HP ? '自分' : '相手';
  if (z.loc === E.LOC.MZONE) return who + 'のモンスターゾーン' + (z.seq + 1);
  if (z.loc === E.LOC.SZONE) {
    if (z.seq === 5) return who + 'のフィールドゾーン';
    if (z.seq <= 4) return who + 'の魔法・罠ゾーン' + (z.seq + 1);
    return who + 'の魔法・罠ゾーン';
  }
  return locLabel(z);
}
function uiPosition(prompt, state) {
  const defs = [
    { bit: E.POS.FU_ATK, label: '表側攻撃表示', cls: '' },
    { bit: E.POS.FU_DEF, label: '表側守備表示', cls: 'def' },
    { bit: E.POS.FD_ATK, label: '裏側攻撃表示', cls: 'back' },
    { bit: E.POS.FD_DEF, label: '裏側守備表示', cls: 'def back' },
  ].filter(d => prompt.mask & d.bit);
  sheetOpen('<div class="ttl">' + cardName(prompt.code) + ' の表示形式</div><div class="sub">表示形式を選んでください。タップした表示形式で即確定し、取り消すことはできません。</div>' +
    // BU-21: name the zone the (irreversible) place answer just
    // committed, so the sheet never pretends the place is still
    // open to change.
    (lastPlaceSel ? '<div class="sub">置く場所：' + placeZoneLabel(lastPlaceSel) + '（場所は変更できません）</div>' : '') + contextLineHTML(prompt) + retryWarn(prompt) +
    '<div class="posrow">' + defs.map(d => '<div class="posbtn" data-pos="' + d.bit + '"><div class="glyph ' + d.cls + '"></div>' + d.label + '</div>').join('') + '</div>');
  $('sheet').querySelectorAll('[data-pos]').forEach(b => b.addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(+b.dataset.pos)); }));
}
// BU-23: whether a grid selection is mandatory must be readable
// BEFORE the first tap, and it is derived from the prompt's own
// terms only — never guessed: a cancel exit makes it optional
// (the whole operation can be abandoned), a zero minimum makes
// it optional (confirm with nothing), anything else is a
// requirement the core will enforce with a retry.
function gridReqNote(o) {
  if (o.cancelable) return '（任意：選ばずにやめることもできます）';
  if (o.prompt && o.prompt.min === 0) return '（任意：0枚でも決定できます）';
  return '（必須）';
}
// ---- generic card-grid selection sheet (tray conventions) ----
// fx-ui round 2 (F7): a selection grid taller than the sheet
// must SAY it continues — a candidate below the fold was
// indistinguishable from a candidate that does not exist (an
// attack-target sheet read as offering a single target). The
// cue shows only while more cards sit below the fold and goes
// away at the bottom.
function gridScrollCueUpdate() {
  const cue = document.querySelector('#sheet #gridmore'); if (!cue) return;
  const sh = $('sheet'); if (!sh) return;
  // layout-fix J1: on a flex sheet the CANDIDATE region scrolls,
  // not the sheet — measure whichever box actually scrolls.
  const sc = sh.querySelector('.sheet-scroll') || sh;
  const more = sc.scrollHeight - sc.scrollTop - sc.clientHeight > 24;
  cue.style.display = more ? '' : 'none';
}
// BU-134b (triage of the run28 observation, 2026-11-29): the ACTION
// sheet is a scroller too, but nothing said so. At 620h the 現世 sheet
// holds 641px of content in a 536px box (Chromium probe: scrollHeight
// 641 vs clientHeight 534, last cardtext line 16px below the sheet
// bottom), and the first paint shows the effect text half-cut behind
// the sticky opaque 選択に戻る row — the BU-129/130 shape, but making
// it fit is not feasible here (107px overflow against a 150px art
// band would leave a ~43px art strip). So the remedy is the cue, not
// the fit: the same #gridmore shape, a pill floating just above the
// button while there is more below, hidden once scrolled to the
// bottom. It shows only when the sheet actually overflows; a fitting
// sheet never sees it. (The half-cut line itself stays visible as
// the scroll's own trace — the cue names it instead of looking like
// a rendering bug.)
function sheetScrollCueUpdate() {
  const cue = document.querySelector('#sheet #sheetmore'); if (!cue) return;
  const sh = $('sheet'); if (!sh) return;
  const more = sh.scrollHeight - sh.scrollTop - sh.clientHeight > 24;
  cue.style.display = more ? '' : 'none';
}
// ---- BU-100: card-name word search on the declare grid and
// the card-selection sheets (user instruction 2026-11-15). The
// declare prompt (《墓守の罠》③ and every other ANNOUNCE_CARD)
// offers the whole pool by name — finding one card by eye in a
// 165-name grid is the pain the user named; the selection
// sheets (deck / grave / banished picks) get the same field
// secondarily. The search is a DISPLAY filter only: it never
// touches selection state, so a chosen card stays chosen — and
// confirmable — while filtered out of view. Matching is a
// substring test on the DISPLAYED name after NFKC / case /
// whitespace normalization, and a hidden candidate answers
// with its public label, so a real name can never leak
// through the filter.
function cardSearchNorm(s) { return String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/\s+/g, ''); }
function cardNameMatches(name, query) { const q = cardSearchNorm(query); return q === '' || cardSearchNorm(name).includes(q); }
function cardSearchEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function cardSearchHTML(query, hidden) {
  return '<div class="cardsearch"' + (hidden ? ' style="display:none"' : '') + '><input class="cardsearch-input" type="search" placeholder="カード名で検索" autocomplete="off" value="' + cardSearchEsc(query) + '"></div>';
}
// Applies a query to already-rendered tiles: items are
// {el, name} pairs. Also drives the sheet's 0-hit line.
// Returns the visible count.
function applyCardSearch(root, query, items) {
  let vis = 0;
  for (const it of items) {
    const show = cardNameMatches(it.name, query);
    it.el.style.display = show ? '' : 'none';
    if (show) vis++;
  }
  const none = root.querySelector('.search-none');
  if (none) {
    const showNone = cardSearchNorm(query) !== '' && vis === 0;
    none.style.display = showNone ? '' : 'none';
    if (showNone) none.textContent = '「' + query + '」に一致するカードがありません';
  }
  return vis;
}
// Typing must not rebuild the sheet (a rebuild would drop the
// field, its focus and the on-screen keyboard mid-word), so
// the input event only re-filters the tiles already in the
// DOM. Rebuilds (a tile tap redraws the sheet) re-apply the
// stored query, and focus goes back to the field when it had
// it — a tap on a tile never summons the keyboard by itself.
function wireCardSearch(root, apply) {
  const inp = root.querySelector('.cardsearch-input');
  if (inp) inp.addEventListener('input', () => apply(inp.value));
}
function cardSearchWasFocused(root) { const inp = root && root.querySelector('.cardsearch-input'); return !!(inp && document.activeElement === inp); }
function cardSearchFocusRestore(root, wasFocused) {
  if (!wasFocused) return;
  const inp = root.querySelector('.cardsearch-input');
  if (!inp) return;
  inp.focus();
  try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) {}
}
function gridSheet(o) {
  // o: {title, purpose?, sub, cards:[{code,locLabel,extra,locked}], selected:Set(idx), valid:fn, confirmLabel, cancelable, onToggle}
  // purpose: the plain-words purpose line (selectPurposeText), rendered
  // under the title when present; absent = the sheet renders as before.
  let searchQuery = ''; // BU-100: display-only filter, survives redraws
  // BU-100: on the selection sheets the field starts CLOSED
  // behind a toggle in the button row. The 620px fit budget of
  // these sheets is measured to the last pixels (layout-fix5:
  // a 4-candidate sheet's last tile centre sits 10px inside
  // the scroller) — an always-open field row would push the
  // candidates down and out of first-render reach. The declare
  // grid (165 names, always scrolled) keeps its field open.
  let searchOpen = false;
  const draw = () => {
    // Hidden candidates (opponent's face-down / hand / deck cards)
    // render as the card back with a public-only label: no name, no
    // art, no stats, no text, no detail button. BU-58 exception:
    // a candidate the game itself just confirmed to this player
    // (exact set match, see confirmRevealIdx) is shown face-up —
    // its identity is already public to the player by the rules.
    const revealIdx = confirmRevealIdx(o);
    const hidOf = (c, i) => selCardHidden(c.ref || c, o.prompt) && !(i != null && revealIdx.has(i));
    const effCode = (c, i) => revealIdx.has(i) ? revealIdx.get(i) : c.code; // BU-58: a revealed candidate's identity comes from the confirm set (its own code may be masked)
    const nameOf = (c, i) => hidOf(c, i) ? hiddenCardLabel(c.ref || c) : cardName(effCode(c, i));
    const tray = [...o.selected].map(i => '<span class="chip" data-chip="' + i + '">' + nameOf(o.cards[i], i) + ' ✕</span>').join('') +
      (o.locked || []).map(c => '<span class="chip locked">' + (selCardHidden(c, o.prompt) ? hiddenCardLabel(c) : cardName(c.code)) + '（固定）</span>').join('');
    const subTxt = typeof o.sub === 'function' ? o.sub() : o.sub;
    // layout-fix J1: draw() rebuilds the sheet per toggle — keep
    // the candidate region's scroll position across rebuilds.
    const prevSc = $('sheet') ? $('sheet').querySelector('.sheet-scroll') : null;
    const keepScroll = prevSc ? prevSc.scrollTop : 0;
    const searchWasFocused = cardSearchWasFocused($('sheet')); // BU-100
    sheetOpen('<div class="ttl">' + o.title + '</div>' + (o.purpose ? '<div class="purpose">' + o.purpose + '</div>' : '') + '<div class="sub" id="gsub">' + subTxt + gridReqNote(o) + '</div>' + contextLineHTML(o.prompt) + retryWarn(o.prompt) +
      // (W-24: a retry used to repeat the sub as a 「条件：」 line
      // under the warning — the same sentence twice. The shortfall
      // already lives on the disabled confirm button's label.)
      cardSearchHTML(searchQuery, !searchOpen) +
      (tray ? '<div id="tray">' + tray + '</div>' : '<div id="tray"></div>') +
      // layout-fix J1: the candidates live in their own scroller
      // (the dock discipline) — header and the confirm row below
      // are fixed flex children, always inside the sheet.
      // layout-fix3 K4 (user decision, replaces the round-1/2
      // "full effect text inline on every candidate" policy): a
      // candidate tile carries NO effect text — art, name, marks,
      // stats, location and the 詳細 button only, all tiles one
      // uniform size so candidates compare at a glance. The full
      // text lives in the detail modal (詳細) and nowhere else.
      '<div class="sheet-scroll"><div class="grid">' + o.cards.map((c, i) => {
        const hid = hidOf(c, i), ec = effCode(c, i);
        return '<div class="gcard' + (hid ? ' back' : '') + (o.selected.has(i) ? ' sel' : '') + '" data-grid="' + i + '"' + (hid ? '' : artInline(ec, false, c.ref && c.ref.con != null ? deckKeyOfSeat(c.ref.con) : deckKeyOfSeat(HP))) + '>' +
        '<div class="loc">' + locBadgeHTML(c.locLabel) + '</div>' + (hid ? '' : marksChipHTML(ec)) + '<div class="nm' + (hid ? '' : kindCls(ec)) + '">' + (hid ? hiddenCardLabel(c.ref || c) : '<span class="nmtext">' + cardName(ec) + (c.extra ? ' ' + c.extra : '') + '</span><button class="gdetail" data-gdetail="' + i + '">詳細</button>') + '</div>' +
        (hid ? '' : (statsLine(ec) ? '<div class="stats">' + statsLine(ec) + '</div>' : '')) + '</div>';
      }).join('') + '</div><div class="search-none" style="display:none"></div></div>' +
      // F7: the scroll cue rides INSIDE the button row as a
      // full-width first line — shown only while the candidate
      // region can still scroll (gridScrollCueUpdate), so it is
      // always in view without ever covering buttons or tiles.
      '<div class="btnrow"><div id="gridmore" style="display:none">▼ まだ下にカードがあります</div><button class="bigbtn" id="grid-confirm" ' + (o.valid() ? '' : 'disabled') + '>' + (o.valid() ? (o.confirmLabel || '決定') : (o.needLabel ? o.needLabel() : (o.confirmLabel || '決定'))) + '</button>' +
      (o.cancelable ? '<button class="bigbtn sub" id="grid-cancel">選ばずにやめる</button>' : '') +
      '<button class="searchtoggle" id="grid-search-toggle">' + (searchOpen ? '検索を閉じる' : 'カード名で検索') + '</button></div>');
    // layout-fix J1: engage the flex structure for this sheet and
    // wire the candidate scroller (a fresh element per draw).
    $('sheet').classList.add('flexsheet');
    { const sc = $('sheet').querySelector('.sheet-scroll');
      if (sc) { sc.addEventListener('scroll', gridScrollCueUpdate, { passive: true }); if (keepScroll) sc.scrollTop = keepScroll; } }
    placeSheetBtns();
    $('sheet').querySelectorAll('[data-grid]').forEach(g => g.addEventListener('click', (ev) => { if (ev.target.closest('[data-gdetail]')) return; playClick();
      if (o.onToggle(+g.dataset.grid) === 'max') { const gs = $('gsub'); if (gs) { const orig = gs.innerHTML; gs.textContent = 'これ以上選べません。選んだカードをタップすると外せます'; setTimeout(() => { if (gs.isConnected) gs.innerHTML = orig; }, 1500); } return; }
      draw(); }));
    // R-SEL-1: detail opens over the sheet; the selection (held
    // in o's closure) is untouched by opening or closing it.
    $('sheet').querySelectorAll('[data-gdetail]').forEach(b => b.addEventListener('click', (ev) => { ev.stopPropagation(); playClick(); const gi = +b.dataset.gdetail; openInfoPop(revealIdx.has(gi) ? revealIdx.get(gi) : o.cards[gi].code, o.cards[gi].ref || null); }));
    $('sheet').querySelectorAll('[data-chip]').forEach(ch => ch.addEventListener('click', () => { playClick(); o.onToggle(+ch.dataset.chip); draw(); }));
    $('grid-confirm').addEventListener('click', () => { playClick(); o.onConfirm([...o.selected]); });
    const cancel = $('grid-cancel');
    if (cancel) cancel.addEventListener('click', () => { playClick(); finishPrompt(E.cancelResp()); });
    // BU-100: the word-search field. Typing filters the tiles
    // in place (nameOf answers with the public label for a
    // hidden candidate, so nothing leaks); every redraw
    // re-applies the stored query. o.selected is never touched.
    const applySearch = () => applyCardSearch($('sheet'), searchQuery,
      [...$('sheet').querySelectorAll('[data-grid]')].map(el => ({ el, name: nameOf(o.cards[+el.dataset.grid], +el.dataset.grid) })));
    // BU-141 (fix-bu141-1202): typing filters the tiles in place
    // with no draw(), so the #gridmore cue — sized at draw time by
    // gridScrollCueUpdate — goes stale: filtering to 2 tiles leaves
    // the 「▼ まだ下にカードがあります」 pill visible although
    // nothing is below the fold (the BU-36 sheet observer does not
    // cover this: it re-seats the floating buttons, not the cue,
    // and only fires on a box change). Re-size the cue on every
    // filter keystroke, right after the tiles flip; the reads force
    // layout, so the measurements are current in the same handler.
    wireCardSearch($('sheet'), (q) => { searchQuery = q; applySearch(); gridScrollCueUpdate(); });
    applySearch();
    cardSearchFocusRestore($('sheet'), searchWasFocused);
    // BU-100: the toggle opens the field (and focuses it);
    // closing it clears the query, so a closed field never
    // leaves an invisible filter behind.
    const searchTog = $('grid-search-toggle');
    if (searchTog) searchTog.addEventListener('click', () => {
      playClick();
      searchOpen = !searchOpen;
      if (!searchOpen) searchQuery = '';
      draw();
      if (searchOpen) { const inp = $('sheet').querySelector('.cardsearch-input'); if (inp) inp.focus(); }
    });
    requestAnimationFrame(() => { gridScrollCueUpdate(); placeSheetBtns(); }); // F7: size the cue to this draw; J1: and the buttons ride the settled height
  };
  const sh0 = $('sheet');
  if (sh0 && !sh0.dataset.cueBound) { sh0.dataset.cueBound = '1'; sh0.addEventListener('scroll', gridScrollCueUpdate, { passive: true }); }
  draw();
}
// BU-13 (brushup round 3): SELECT_CARD itself carries no purpose
// tag, so for the one selection the CORE asks on its own behalf —
// the rule-process hand-limit discard — this client states only
// the purpose it can PROVE from the prompt + state alone. Every
// guard must hold: END phase, no chain in progress and no asking
// effect (context null), not cancelable, every candidate is the
// asked player's own hand card, and min == max == exactly the
// over-limit count (hand - 6). Effect-driven selections from the
// hand (a discard COST, a target, a material) fail at least the
// context / chain / count guards and keep the generic title — a
// guessed purpose that mislabels a cost as a rule discard would
// be worse than none. Returns 'handlimit' or null.
// (Effect-driven purposes come from the core's own declaration
// instead — see selectPurposeText below.)
function inferSelectPurpose(prompt, state) {
  if (!state || !prompt || prompt.name !== 'SELECT_CARD' || prompt.context) return null;
  if (state.phaseName !== 'END' || (state.chain && state.chain.length)) return null;
  if (prompt.cancelable) return null;
  const P = state.players && state.players[prompt.player];
  if (!P || !P.hand) return null;
  const excess = P.hand.length - 6;
  if (excess <= 0 || prompt.min !== excess || prompt.max !== excess) return null;
  if (!prompt.cards.length || prompt.cards.some(c => c.con !== prompt.player || c.loc !== E.LOC.HAND)) return null;
  return 'handlimit';
}
// ---- select purpose (user instruction 2026-11-05: when an
// effect asks for cards, say in plain words WHAT the selection
// is for — "特殊召喚するカードを選択", "除外するカードを選択" —
// for every card, not per-card patches; the effect context line
// stays as it was, this line is added, never a replacement).
// Primary source: the core's own declaration. Before a scripted
// selection, the effect script (or a core procedure) calls
// Duel.Hint(HINT_SELECTMSG, player, value); the driver attaches
// the value to the prompt as prompt.selectHint (engine.js,
// consume-on-dispatch, so it cannot be stale). Generic values
// are the HINTMSG_* system ids from the bundled constant.lua and
// map mechanically through the table below — no per-card text.
// Anything else (560 HINTMSG_SELECT = a bare "select", a raw card
// code, an aux.Stringid card-string id, or no hint at all) proves
// NO specific purpose and yields null: the sheet then keeps the
// generic heading rather than printing a guessed purpose. The
// provable-inference fallback for the core's own rule process
// (hand-limit discard, BU-13) already renders as that sheet's
// title/sub, so it is not repeated here.
const SELECT_HINT_PURPOSE = {
  500: 'リリースするカードを選択',          // HINTMSG_RELEASE
  501: '捨てるカードを選択',                // HINTMSG_DISCARD
  502: '破壊するカードを選択',              // HINTMSG_DESTROY
  503: '除外するカードを選択',              // HINTMSG_REMOVE
  504: '墓地へ送るカードを選択',            // HINTMSG_TOGRAVE
  505: '手札に戻すカードを選択',            // HINTMSG_RTOHAND
  506: '手札に加えるカードを選択',          // HINTMSG_ATOHAND
  507: 'デッキに戻すカードを選択',          // HINTMSG_TODECK
  508: '召喚するカードを選択',              // HINTMSG_SUMMON
  509: '特殊召喚するカードを選択',          // HINTMSG_SPSUMMON
  510: 'セットするカードを選択',            // HINTMSG_SET
  511: '融合素材にするカードを選択',        // HINTMSG_FMATERIAL
  512: 'シンクロ素材にするカードを選択',    // HINTMSG_SMATERIAL
  513: 'エクシーズ素材にするカードを選択',  // HINTMSG_XMATERIAL
  514: '表側表示にするカードを選択',        // HINTMSG_FACEUP
  515: '裏側表示にするカードを選択',        // HINTMSG_FACEDOWN
  516: '攻撃表示にするカードを選択',        // HINTMSG_ATTACK
  517: '守備表示にするカードを選択',        // HINTMSG_DEFENSE
  518: '装備するカードを選択',              // HINTMSG_EQUIP
  519: '取り除くエクシーズ素材を選択',      // HINTMSG_REMOVEXYZ
  520: 'コントロールを得るカードを選択',    // HINTMSG_CONTROL
  521: '破壊の身代わりになるカードを選択',  // HINTMSG_DESREPLACE
  522: '表側攻撃表示にするカードを選択',    // HINTMSG_FACEUPATTACK
  523: '表側守備表示にするカードを選択',    // HINTMSG_FACEUPDEFENSE
  524: '裏側攻撃表示にするカードを選択',    // HINTMSG_FACEDOWNATTACK
  525: '裏側守備表示にするカードを選択',    // HINTMSG_FACEDOWNDEFENSE
  526: '確認するカードを選択',              // HINTMSG_CONFIRM
  527: 'フィールドに出すカードを選択',      // HINTMSG_TOFIELD
  528: '表示形式を変更するカードを選択',    // HINTMSG_POSCHANGE
  531: 'リリースするカードを選択',          // HINTMSG_TRIBUTE
  533: 'リンク素材にするカードを選択',      // HINTMSG_LMATERIAL
  549: '攻撃対象のカードを選択',            // HINTMSG_ATTACKTARGET
  551: '対象とするカードを選択',            // HINTMSG_TARGET
  575: '発動を無効にするカードを選択',      // HINTMSG_NEGATE
  576: '攻撃力・守備力が変わるカードを選択', // HINTMSG_ATKDEF
  578: 'エクシーズ素材として重ねるカードを選択', // HINTMSG_ATTACH
  579: '墓地に戻すカードを選択',            // HINTMSG_RTOGRAVE
};
function selectHintPurpose(value) {
  if (typeof value !== 'number' || !isFinite(value)) return null;
  return SELECT_HINT_PURPOSE[value] || null;
}
// The purpose line for a card-selection prompt, or null when no
// purpose is provable (the sheet then renders exactly as before).
function selectPurposeText(prompt) {
  if (!prompt) return null;
  return selectHintPurpose(prompt.selectHint);
}
// BU-151: the HINTMSG purposes whose chosen card is the very card
// the effect then asks a place for — summon / special summon /
// set / to-field. When a grid selection declares one of these
// and exactly one visible card is confirmed, that card's identity
// is certain, so it is recorded as the place marker and the
// SELECT_PLACE banner can name BOTH the asking effect and the
// card being placed (run41: 「賢瑞官カルダーン」の効果：置く場所…
// named only the source, and read as if カルダーン itself were
// being placed; the 墓守の罠 chosen a step earlier appeared
// nowhere on screen). Every other purpose (target, destroy,
// equip, materials, …), a multi-card selection (the core's place
// order is not the selection order), a hidden candidate (naming
// it would leak what the grid deliberately masked), or no hint
// at all proves nothing — no marker, and the banner keeps the
// source-only wording rather than guess.
const PLACE_SELECT_HINTS = new Set([508, 509, 510, 527]); // HINTMSG_SUMMON / SPSUMMON / SET / TOFIELD
function uiSelectCards(prompt, state) {
  const isTrib = prompt.name === 'SELECT_TRIBUTE';
  const atk = !isTrib && promptAttacker ? promptAttacker : null;
  const isHandLimit = !isTrib && !atk && inferSelectPurpose(prompt, state) === 'handlimit';
  // BU-58: when every candidate sits in one (controller, location),
  // the sheet names whose cards these are («相手のデッキから …») —
  // derivable from the candidates themselves, never guessed for a
  // mixed selection.
  const sharedLoc = (() => {
    if (!prompt.cards.length) return null;
    const c0 = prompt.cards[0];
    return prompt.cards.every(c => c.con === c0.con && c.loc === c0.loc) ? locLabel(c0) : null;
  })();
  const selected = new Set();
  const sum = () => [...selected].reduce((a, i) => a + (prompt.cards[i].releaseParam || 0), 0);
  gridSheet({
    prompt,
    // Tribute / attack-target / hand-limit sheets already state
    // their purpose in the title or sub — the purpose line would
    // only repeat it, so it is suppressed there.
    purpose: (isTrib || atk || isHandLimit) ? null : selectPurposeText(prompt),
    title: isTrib ? 'リリースするカード' : atk ? cardName(atk.code) + ' の攻撃' : isHandLimit ? '手札の上限' : 'カードの選択',
    sub: () => isTrib ? '合計 ' + prompt.min + ' 以上になるよう選んでください（現在 ' + sum() + '）'
                      : atk ? '攻撃する相手を選んでください'
                      : isHandLimit ? '手札が上限（6枚）を超えています。捨てるカードを ' + prompt.min + ' 枚選んでください（現在 ' + selected.size + ' 枚）'
                      : (sharedLoc ? sharedLoc + 'から ' : '') + prompt.min + '〜' + prompt.max + ' 枚選んでください（現在 ' + selected.size + ' 枚）',
    confirmLabel: atk ? 'この相手を攻撃する' : isHandLimit ? 'このカードを捨てる' : undefined,
    cards: prompt.cards.map(c => ({ code: c.code, locLabel: locLabel(c), extra: isTrib ? '（リリース値 ' + c.releaseParam + '）' : '', ref: c })),
    selected,
    locked: [],
    cancelable: prompt.cancelable,
    valid: () => isTrib ? (sum() >= prompt.min && selected.size <= prompt.max) : (selected.size >= prompt.min && selected.size <= prompt.max),
    needLabel: () => isTrib ? '決定（合計あと' + Math.max(0, prompt.min - sum()) + '）' : isHandLimit ? '捨てる（あと' + Math.max(0, prompt.min - selected.size) + '枚）' : '決定（あと' + Math.max(0, prompt.min - selected.size) + '枚）',
    onToggle: (i) => {
      if (selected.has(i)) selected.delete(i);
      else { if (!isTrib && selected.size >= prompt.max) return 'max'; selected.add(i); }
    },
    onConfirm: (idx) => {
      // BU-151: record the card an effect is about to place (see
      // PLACE_SELECT_HINTS). Tribute / attack-target / hand-limit
      // selections never place the chosen card, so they are out
      // even before the hint is consulted.
      if (!isTrib && !atk && !isHandLimit && idx.length === 1 && PLACE_SELECT_HINTS.has(prompt.selectHint)) {
        const c = prompt.cards[idx[0]];
        if (c && c.code != null && !selCardHidden(c, prompt))
          lastPlaceCard = { key: c.con + ':' + c.loc + ':' + c.seq, code: c.code, kind: 'effect' };
      }
      finishPrompt(E.cardsResp(idx));
    },
  });
}
function uiUnselect(prompt, state) {
  const combined = prompt.select.map((c, i) => ({ c, idx: i, sel: false }))
    .concat(prompt.unselect.map((c, i) => ({ c, idx: prompt.select.length + i, sel: true })));
  const selCount = prompt.unselect.length;
  let searchQuery = ''; // BU-100: display-only name filter (this sheet renders once)
  let searchOpen = false; // BU-100: field starts closed behind the button-row toggle, as on the grid sheets
  // Both buttons below send the same wire reply (-1), and the core
  // reads it by state (playerop.cpp SelectUnselectCard, operations
  // SelectTribute case 3): with a finishable selection of >= min it
  // FINISHES with the current selection; with nothing selected it
  // cancels the whole operation. So 「選ばずにやめる」 may only be
  // offered while -1 would truly cancel — nothing selected yet, or
  // a prompt that is not finishable at all. Offering it beside 決定
  // let "やめる" silently confirm the selection instead.
  const cancelTruthful = prompt.cancelable && !(prompt.finishable && selCount > 0);
  let hint = '';
  if (prompt.finishable && selCount > 0 && selCount < prompt.min) hint = 'あと' + (prompt.min - selCount) + '枚選ぶと決定できます。';
  if (prompt.finishable && selCount > 0) hint += 'やめる場合は選択をすべて外してください。';
  // layout-fix2 J1': a NON-finishable prompt has no 決定 button
  // by the core's own protocol — toggling is the only input and
  // the parent process completes on its own once it has enough
  // cards (a -1 answer is rejected in this state). The pool's
  // instance is the Xyz material selection: measured on the real
  // core, every material prompt arrives finishable=false (the
  // second one also cancelable=false, with min already met) —
  // and the sheet rendered NEITHER button and no guidance for
  // that state, so the footer stood empty and the summon looked
  // stalled in real play. State the way forward, and the way
  // back, on the sheet itself.
  if (!prompt.finishable) {
    hint = 'この選択に決定ボタンはありません。カードをタップして選ぶと、必要な枚数がそろった時点でそのまま進みます。';
    if (selCount > 0 && !prompt.cancelable) hint += 'やめる場合は選択をすべて外してください。';
  }
  // BU-23: same derived mandatory/optional note as the grid
  // sheet — a truthful cancel exit says so, no cancel at all
  // says 必須, and the middle case (cancel exists but a live
  // selection would turn it into a confirm) is already spelled
  // out by the hint above, so it gets no tag rather than a lie.
  const purpose = selectPurposeText(prompt);
  const reqNoteU = cancelTruthful ? '（任意：選ばずにやめることもできます）' : (!prompt.cancelable ? '（必須）' : '');
  // layout-fix3 K1: for an Xyz material selection the driver
  // attaches the TRUE requirement (prompt.materialFor) — the
  // prompt's own min/max are per-step toggle bounds and read
  // 1〜1 for a 2-material summon, which claimed one card sufficed
  // and left the sheet looking stalled at 1 selected. The count
  // line names the monster, the requirement and what remains.
  // Prompts without materialFor render the count exactly as
  // before (every other unselect use measured — fusion/synchro
  // materials, releases, Magnacarrier's effect summon whose
  // min/max are already the true count — is untouched).
  const mf = prompt.materialFor;
  const countU = mf
    ? '《' + cardName(mf.code) + '》のエクシーズ素材 ' + (mf.max == null ? mf.min + ' 枚以上' : (mf.min === mf.max ? mf.min + ' 枚' : mf.min + '〜' + mf.max + ' 枚')) + '（現在 ' + selCount + ' 枚選択中' + (selCount < mf.min ? '、あと ' + (mf.min - selCount) + ' 枚' : '') + '）'
    : prompt.min + '〜' + prompt.max + ' 枚（現在 ' + selCount + ' 枚選択中）';
  sheetOpen('<div class="ttl">カードの選択</div>' + (purpose ? '<div class="purpose">' + purpose + '</div>' : '') + '<div class="sub">' + countU + '。タップで選択／解除します。' + reqNoteU + (hint ? ' ' + hint : '') + '</div>' + contextLineHTML(prompt) + retryWarn(prompt) +
    cardSearchHTML(searchQuery, !searchOpen) +
    '<div class="grid">' + combined.map((x, k) => {
      const hid = selCardHidden(x.c, prompt);
      return '<div class="gcard' + (hid ? ' back' : '') + (x.sel ? ' sel' : '') + '" data-unselect="' + x.idx + '"' + (hid ? '' : artInline(x.c.code, false, deckKeyOfSeat(x.c.con))) + '>' +
      '<div class="loc">' + locBadgeHTML(locLabel(x.c)) + '</div>' + (hid ? '' : marksChipHTML(x.c.code)) + '<div class="nm' + (hid ? '' : kindCls(x.c.code)) + '">' + (hid ? hiddenCardLabel(x.c) : '<span class="nmtext">' + cardName(x.c.code) + '</span><button class="gdetail" data-uinfo="' + k + '">詳細</button>') + '</div>' +
      (hid ? '' : (statsLine(x.c.code) ? '<div class="stats">' + statsLine(x.c.code) + '</div>' : '')) + '</div>';
    }).join('') + '</div><div class="search-none" style="display:none"></div>' +
    '<div class="btnrow">' +
    (prompt.finishable && selCount >= prompt.min ? '<button class="bigbtn" id="unselect-finish">決定</button>' : '') +
    (cancelTruthful ? '<button class="bigbtn sub" id="unselect-cancel">選ばずにやめる</button>' : '') +
    // layout-fix2 J1': never leave the footer an empty strip —
    // when neither button exists (non-finishable, mid-selection)
    // the row itself carries the instruction.
    (!(prompt.finishable && selCount >= prompt.min) && !cancelTruthful ? '<div class="btnnote">タップで選ぶと進みます</div>' : '') +
    '<button class="searchtoggle" id="unselect-search-toggle">カード名で検索</button></div>');
  $('sheet').querySelectorAll('[data-unselect]').forEach(g => g.addEventListener('click', (ev) => { if (ev.target.closest('[data-uinfo]')) return; playClick(); finishPrompt(E.unselectToggleResp(+g.dataset.unselect)); }));
  $('sheet').querySelectorAll('[data-uinfo]').forEach(b => b.addEventListener('click', (ev) => { ev.stopPropagation(); playClick(); const x = combined[+b.dataset.uinfo]; openInfoPop(x.c.code, x.c); }));
  const fin = $('unselect-finish'); if (fin) fin.addEventListener('click', () => { playClick(); finishPrompt(E.cancelResp()); });
  const can = $('unselect-cancel'); if (can) can.addEventListener('click', () => { playClick(); finishPrompt(E.cancelResp()); });
  // BU-100: the same word-search field as the grid sheets,
  // behind the same button-row toggle (this sheet renders
  // once, so the toggle just flips the row's display). Tiles
  // answer with their public label when hidden, so a real
  // name never leaks through the filter; toggling a tile
  // answers the prompt immediately, so the filter is purely
  // visual here too. Closing the field clears the query.
  const applySearch = () => applyCardSearch($('sheet'), searchQuery, [...$('sheet').querySelectorAll('[data-unselect]')].map((el, k) => {
    const x = combined[k];
    return { el, name: selCardHidden(x.c, prompt) ? hiddenCardLabel(x.c) : cardName(x.c.code) };
  }));
  wireCardSearch($('sheet'), (q) => { searchQuery = q; applySearch(); });
  const searchTog = $('unselect-search-toggle');
  if (searchTog) searchTog.addEventListener('click', () => {
    playClick();
    searchOpen = !searchOpen;
    const row = $('sheet').querySelector('.cardsearch');
    if (row) row.style.display = searchOpen ? '' : 'none';
    searchTog.textContent = searchOpen ? '検索を閉じる' : 'カード名で検索';
    if (!searchOpen) {
      searchQuery = '';
      const inp = $('sheet').querySelector('.cardsearch-input');
      if (inp) inp.value = '';
      applySearch();
    } else {
      const inp = $('sheet').querySelector('.cardsearch-input');
      if (inp) inp.focus();
    }
  });
}
function uiSelectSum(prompt, state) {
  const selected = new Set();
  const fmt = (c) => { const o1 = c.sumParam & 0xffff, o2 = c.sumParam >> 16; return o2 && o2 !== o1 ? '値 ' + o1 + '／' + o2 : '値 ' + o1; };
  // Current total of must + selected, as a RANGE: cards with two
  // values make any single "current sum" a lie, so the sub states
  // the reachable span and collapses to one number when it is one
  // (care audit W-13, on the TRIBUTE sheet's established format).
  const span = () => {
    let lo = 0, hi = 0;
    for (const c of prompt.must.concat([...selected].map(i => prompt.cards[i]))) {
      const o1 = c.sumParam & 0xffff, o2 = c.sumParam >> 16;
      const a = o2 ? Math.min(o1, o2) : o1, b = o2 ? Math.max(o1, o2) : o1;
      lo += a; hi += b;
    }
    return { lo, hi };
  };
  gridSheet({
    prompt,
    purpose: selectPurposeText(prompt),
    title: 'カードの選択（合計値）',
    sub: () => {
      const s = span();
      const cur = s.lo === s.hi ? '現在の合計 ' + s.lo : '現在の合計 ' + s.lo + '〜' + s.hi;
      return (prompt.mode === 'exact' ? '合計がちょうど ' + prompt.acc + ' になるよう選んでください' : '合計が ' + prompt.acc + ' 以上になるよう選んでください') + '（' + cur + '）';
    },
    cards: prompt.cards.map(c => ({ code: c.code, locLabel: locLabel(c), extra: fmt(c), ref: c })),
    selected,
    locked: prompt.must,
    cancelable: false,
    valid: () => E.sumSelectionValid(prompt, [...selected]),
    needLabel: () => {
      const s = span();
      if (prompt.mode === 'exact' && s.lo === s.hi && s.hi < prompt.acc) return '決定（合計あと' + (prompt.acc - s.hi) + '）';
      if (prompt.mode !== 'exact' && s.hi < prompt.acc) return '決定（合計あと' + (prompt.acc - s.hi) + '）';
      return '決定';
    },
    onToggle: (i) => { selected.has(i) ? selected.delete(i) : selected.add(i); },
    onConfirm: (idx) => finishPrompt(E.cardsResp(idx)),
  });
}
// ---- counter ----
function uiCounter(prompt, state) {
  const amounts = prompt.cards.map(() => 0);
  const draw = () => {
    const total = amounts.reduce((a, b) => a + b, 0);
    sheetOpen('<div class="ttl">カウンターの取り除き</div><div class="sub">合計 ' + prompt.count + ' 個（現在 ' + total + ' 個）</div>' + contextLineHTML(prompt) + retryWarn(prompt) +
      prompt.cards.map((c, i) => '<div class="counterrow"><span>' + (selCardHidden(c, prompt) ? hiddenCardLabel(c) : cardName(c.code)) + '（' + locLabel(c) + '／' + c.count + '個）</span>' +
        '<span class="ctl"><button data-dec="' + i + '">−</button><b>' + amounts[i] + '</b><button data-inc="' + i + '">＋</button></span></div>').join('') +
      '<div class="btnrow"><button class="bigbtn" id="counter-confirm" ' + (total === prompt.count ? '' : 'disabled') + '>決定</button></div>');
    $('sheet').querySelectorAll('[data-inc]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.inc; if (amounts[i] < prompt.cards[i].count) amounts[i]++; playClick(); draw(); }));
    $('sheet').querySelectorAll('[data-dec]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.dec; if (amounts[i] > 0) amounts[i]--; playClick(); draw(); }));
    $('counter-confirm').addEventListener('click', () => { playClick(); finishPrompt(E.counterResp(amounts)); });
  };
  draw();
}
// ---- sort ----
function uiSort(prompt, state) {
  let order = prompt.cards.map((_, i) => i); // order[pos] = original index
  // BU-58: same confirm-reveal as the selection grids (a sort over
  // cards the game just showed the player names them).
  const revealIdx = confirmRevealIdx({ cards: prompt.cards.map(c => ({ ref: c })), prompt });
  const draw = () => {
    sheetOpen('<div class="ttl">' + (prompt.name === 'SORT_CHAIN' ? 'チェーンの順番' : 'カードの順番') + '</div><div class="sub">' + (prompt.name === 'SORT_CHAIN' ? '上から順に処理される順番です。並べ替えて「この順番で決定」を押してください。' : '上から順に、次に使う順番に並べてください。') + '</div>' + contextLineHTML(prompt) + retryWarn(prompt) +
      order.map((ci, pos) => '<div class="sortrow"><span>' + (pos + 1) + '. ' + (selCardHidden(prompt.cards[ci], prompt) && !revealIdx.has(ci) ? hiddenCardLabel(prompt.cards[ci]) : cardName(revealIdx.has(ci) ? revealIdx.get(ci) : prompt.cards[ci].code)) + '</span><span class="mv">' +
        '<button data-up="' + pos + '">↑</button><button data-down="' + pos + '">↓</button></span></div>').join('') +
      '<div class="btnrow"><button class="bigbtn" id="sort-ok">この順番で決定</button><button class="bigbtn sub" id="sort-keep">元の順番のままにする</button></div>');
    $('sheet').querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => { const p = +b.dataset.up; if (p > 0) { [order[p-1], order[p]] = [order[p], order[p-1]]; } playClick(); draw(); }));
    $('sheet').querySelectorAll('[data-down]').forEach(b => b.addEventListener('click', () => { const p = +b.dataset.down; if (p < order.length - 1) { [order[p+1], order[p]] = [order[p], order[p+1]]; } playClick(); draw(); }));
    $('sort-ok').addEventListener('click', () => { playClick(); finishPrompt(E.sortResp(order)); });
    $('sort-keep').addEventListener('click', () => { playClick(); finishPrompt(E.cancelResp()); });
  };
  draw();
}
// ---- yes/no, option ----
// BU-155 (run51): SELECT_OPTION sub-choices whose meaning the card
// text cannot derive mechanically — the script's option descs name
// a location / amount / "both", not a printed ● clause. Hand-audited
// against the bundled scripts (test-fixbu155.js censuses every
// SelectEffect/SelectOption Stringid in the pool and fails if a new
// one appears unlabelled). ●-clause options need no entry here:
// optionBulletLabel derives them from the printed text.
const OPTION_LABELS = {
  '86686671|3': '両方の効果を適用する', // サイバー・リペア・プラント (both ●)
  '23064604|3': '相手の手札からデッキに戻す（ランダム）', // 冥帝エレボス ①
  '23064604|4': '相手のフィールドからデッキに戻す',
  '23064604|5': '相手の墓地からデッキに戻す',
  '2461031|2': '対象のレベルを1つ上げる', // 甲虫装機 グルフ
  '2461031|3': '対象のレベルを2つ上げる',
  '35569555|3': '自分のEXデッキを確認して1体を墓地へ送る', // 凶導の聖告 ②
  '35569555|4': '相手のEXデッキを確認して1体を墓地へ送る',
  '60921537|1': '自分のEXデッキを確認して1体を墓地へ送る', // 凶導の葬列
  '60921537|2': '相手のEXデッキを確認して1体を墓地へ送る',
};
function optionLabelText(desc) {
  if (typeof desc !== 'number' || !isFinite(desc)) return null;
  // desc = aux.Stringid(code, idx) = code<<20 | idx (see
  // descEffect; the code*16+n form names no real card)
  const code = Math.floor(desc / 1048576), idx = desc % 1048576;
  return OPTION_LABELS[code + '|' + idx] || null;
}
// BU-155: a 「以下の効果から１つを…」 effect registers its ●
// clauses as option descs right after its described effects —
// script practice in this pool (census in test-fixbu155.js: 8
// cards, option order == printed ● order in every one), so desc
// index n+k names the (k+1)-th ● clause, n being the fxmap count
// of described activatable indices. The label is that clause's
// first sentence, verbatim from the printed text — the outcome
// difference is readable before pressing (C-24), which the old
// 「その他の効果」 fallback never allowed (two identical buttons
// in run51's follow-up scenes). Guards keep the derivation from
// claiming what it cannot prove: the card must be fxmap-audited,
// the index must land inside the printed ● count, and the text
// must actually frame the bullets as a choose-one (a ● list that
// is not a choice — 神の通告 and kin — never derives). Cards
// whose ● clauses are separately described effects （妖眼の相剣師,
// マシンナーズ union pair) resolve through the numbered tier in
// uiOption before this is consulted.
function bulletClauses(code) {
  const t = cardText(code);
  const parts = t.split('●');
  if (parts.length < 2) return [];
  return parts.slice(1).map((p) => p.trim());
}
function optionBulletLabel(desc) {
  const de = descEffect(desc);
  if (!de) return null;
  const m = FXMAP[de.code];
  if (!m || typeof m.n !== 'number') return null;
  const t = cardText(de.code);
  if (!t.split('●')[0].includes('以下の効果から１つを')) return null;
  const bullets = bulletClauses(de.code);
  const k = de.idx - m.n;
  if (k < 0 || k >= bullets.length) return null;
  const first = bullets[k].split('。')[0].replace(/\s+/g, '');
  return first ? '●' + first : null;
}
window.__optLabel = { resolve: optionLabelText };
// Test surface (brushup round 3): the SELECT_CARD purpose
// inference and the context-line phase granularity, so the
// guard set is pinned by test-purpose.js. hintText /
// purposeText pin the select-hint purpose line (2026-11-05).
window.__purpose = { infer: inferSelectPurpose, phaseCtx: phaseJaContext, hintText: selectHintPurpose, purposeText: selectPurposeText };
// Test surface: render the SELECT_UNSELECT_CARD sheet for a synthetic
// prompt so its button states can be asserted without a live duel.
window.__unselect = { open: (prompt) => uiUnselect(prompt, null) };
// Test surface (layout-fix2): render the chain dock for a captured
// prompt + state snapshot, so the context line's wrapping and the
// J4' trigger labels can be asserted in a real browser without
// waiting for a live duel to deal the exact timing.
window.__chain = { open: (prompt, state) => uiChain(prompt, state) };
// Test surface (BU-150): drive the chain bar's scroll/cue updater
// against synthetic chain states in a real browser, so the label
// seat, the left cue and the right fade can be measured at 4-6
// links without waiting for a live duel to stack that deep.
window.__chainbar = { scrollUpdate: chainbarScrollUpdate, cueUpdate: chainbarCueUpdate };
// Test surface (BU-53): open the place prompt against the live
// duel state and read the place marker, so a dock activation ->
// SELECT_PLACE sequence can be driven deterministically; the
// survival rule is pinned as a pure function.
window.__place = { open: (prompt) => uiPlace(prompt, duelState), marker: () => lastPlaceCard, setMarker: (m) => { lastPlaceCard = m; }, survives: placeMarkerSurvives };
// Test surface (BU-154): drive an idle/battle command prompt
// against a synthetic state and read the built action map, so
// duplicate-label dedupe can be pinned without a live Kaiju duel.
window.__cmd = { open: (prompt, state) => uiCmd(prompt, state),
  actions: (key) => (actionMap.get(key) || []).map(a => ({ label: a.label, verb: a.verb, code: a.code })),
  sheet: openActionSheet, artFitHeight: actionArtFitHeight, fitArt: fitActionSheetArt };
// Test surface (BU-155): render the SELECT_OPTION sheet for a
// synthetic prompt and resolve one option desc's label tiers, so
// bullet derivation + hand labels can be pinned without a live duel.
window.__option = { open: (prompt, state) => uiOption(prompt, state),
  bullet: optionBulletLabel, hand: optionLabelText };
// Test surface: render the SELECT_CARD grid sheet for a synthetic
// prompt (same seam as __unselect), for test-facedown-select.js.
window.__select = { open: (prompt) => uiSelectCards(prompt, null) };
// Test surface (BU-100): render the ANNOUNCE_CARD declare sheet
// for a synthetic prompt, and the word-search matcher itself,
// for test-cardsearch.js.
window.__announce = { open: (prompt) => uiAnnounceCard(prompt, null) };
window.__cardsearch = { matches: cardNameMatches, norm: cardSearchNorm };
// Test surface (opponent-info round): the board info-tap guard
// and the peek info tap, so test-oppinfo.js can pin the
// visibility rule and the selection-untouched contract without
// hit-testing (jsdom has no elementsFromPoint).
window.__oppinfo = { boardCardAt, peekInfoTap };
// Test surface (selection-clarity round): the BU-15 chip
// placement, the BU-22 peek answer band, the BU-23 derived
// requirement notes and the BU-28 truncation flag, so
// test-clarity.js can pin them without a live duel.
window.__clarity = { syncPeekBar, gridReqNote, announceDupNote, fxTruncated };
// Test surface (bigfix-1115): this round's pure helpers, pinned by
// test-bigfix.js without driving whole duels.
window.__bigfix = { qName, contextLineHTML, handTapReason, confirmRevealIdx, deckThumbSrc, availZones, placeZoneLabel,
  setLastConfirm: (cards, turn) => { lastConfirm = { cards, turn: turn == null ? null : turn, promptsAgo: 0 }; } };
function uiYesNo(prompt, state) {
  const isEff = prompt.name === 'SELECT_EFFECTYN';
  // WHICH card and WHICH effect is being asked must be readable on
  // the sheet itself (user report 2026-11-03). Sources, in order:
  // EFFECTYN names its card outright; a plain YESNO carries the
  // asking card in the prompt context AND, when its desc is that
  // card's string id, the exact effect index being resolved.
  const ctx = !isEff && prompt.context && prompt.context.code ? prompt.context : null;
  const named = isEff ? { code: prompt.code } : ctx;
  // Resolution order (pool-coverage round): an EFFECTYN falls
  // back to the prompt-scoped pinning (desc-less triggers whose
  // location+scope leave one candidate — Minerva ② from the
  // graveyard); a plain YESNO first tries the audited yn table
  // (a follow-up whose desc index the count rule cannot see),
  // then the shared-helper follow-up rule — BEFORE the asking
  // link's own desc, because the context link always resolves
  // and would shadow the follow-up (observed in the browser:
  // the Vernusylph optional-summon question rendered as an
  // activation confirmation) — then the desc itself, then the
  // asking link's desc.
  const fx = isEff ? (resolveEffect(prompt.code, prompt.desc) || scopedEffect(prompt.code, prompt.desc, prompt.loc, 'chain'))
                   : (ctx ? (resolveYesNo(ctx.code, prompt.desc) || foreignFollowFx(ctx, prompt) || resolveEffect(ctx.code, prompt.desc) || resolveEffect(ctx.code, ctx.desc)) : null);
  const ttl = named
    ? cardName(named.code) + ' の効果' + (fx && fx.n ? CIRCLED_NUM[fx.n - 1] : '')
    : '確認';
  let sub, block;
  if (isEff) {
    // Per-location phrasing: locLabel + ' の効果' glued a floating
    // particle (「自分の墓地 の効果…」). Each location gets its own
    // whole sentence (care audit W-14).
    sub = prompt.loc === E.LOC.HAND ? '手札にあるこのカードの効果を発動しますか？'
      : prompt.loc === E.LOC.GRAVE ? '墓地にあるこのカードの効果を発動しますか？'
      : prompt.loc === E.LOC.REMOVED ? '除外されているこのカードの効果を発動しますか？'
      : 'フィールドのこのカードの効果を発動しますか？';
    block = fxBlockHTML(prompt.code, fx);
  } else if (fx && fx.follow) {
    // yes/no about the optional clause inside the resolving effect.
    // The parent effect is the one the context (the solving chain
    // link) names: when its number is known, the question is pinned
    // to it and its own step clause is quoted; otherwise the clause
    // is quoted from the card text as a whole. (The yn table pins
    // the parent number on fx itself — the asking link's desc may
    // be absent, e.g. Minerva's undescribed ②.)
    const parentFx = (fx.n ? fx : null) || resolveEffect(ctx.code, ctx.desc) || scopedEffect(ctx.code, ctx.desc, ctx.loc, 'chain');
    const clause = (parentFx && parentFx.n ? stepClause(ctx.code, parentFx.n) : '')
      || followUpClause(ctx.code);
    sub = qName(cardName(ctx.code)) + 'の効果の続きです。' + (clause ? '次も行いますか？' : 'この効果の処理を続けますか？');
    block = fxBlockHTML(ctx.code, parentFx && parentFx.n ? parentFx : fx);
  } else if (named) {
    sub = qName(cardName(named.code)) + (fx && fx.n ? 'の効果' + CIRCLED_NUM[fx.n - 1] : 'の効果') + 'について確認です。この効果を進めますか？';
    block = fxBlockHTML(named.code, fx);
  } else {
    // No card could be pinned to this question: say what the
    // question IS instead of a bare 「選択してください」 (W-18).
    // (No card text can be attached here — by construction this
    // branch has no context card to quote.)
    sub = '効果の処理についての確認です。';
    block = '';
  }
  sheetOpen('<div class="ttl">' + ttl + '</div>' +
    '<div class="ctx">' + timingText(state) + confirmTag(state) + '</div>' +
    '<div class="sub">' + sub + '</div>' + (isEff || named ? '' : contextLineHTML(prompt)) + retryWarn(prompt) +
    block +
    // a follow-up question is not an activation: its answer pair
    // says 行う/行わない, matching the question's own wording
    '<button class="optbtn" id="yn-yes">' + (fx && fx.follow ? '行う' : (isEff || named ? '発動する' : 'はい')) + '</button>' +
    '<button class="optbtn" id="yn-no">' + (fx && fx.follow ? '行わない' : (isEff || named ? '発動しない' : 'いいえ')) + '</button>' +
    // C-27 (audit round): an effectyn class can be suppressed for
    // the rest of the duel; the auto-answer is then 発動しない.
    (isEff ? '<button class="optbtn" id="yn-suppress">この効果の確認を省略（このデュエル中）</button><div class="sub">省略すると、次回からは自動で「発動しない」として進みます</div>' : ''));
  $('yn-yes').addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(1)); });
  $('yn-no').addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(0)); });
  const sup = $('yn-suppress');
  if (sup) sup.addEventListener('click', () => { playClick(); duelNoConfirm.add(effectYnKey(prompt)); updateAutoPassChip(); finishPrompt(E.i32resp(0)); });
}
function uiOption(prompt, state) {
  // C-24: option entries are the same desc string ids as everywhere
  // else. A button's label, in order of precision: the hand-audited
  // wording for sub-choices the text cannot derive (OPTION_LABELS),
  // then the numbered effect the desc decodes to, then the printed
  // ● clause the desc names (BU-155, optionBulletLabel), then the
  // last-resort pointer at the full text. The SOURCE card (from
  // the context or the first decodable option) is named in the
  // title and its full text rides below.
  const optFx = prompt.options.map(o => descEffect(o));
  const srcCode = (prompt.context && prompt.context.code) || (optFx.find(d => d) || {}).code || null;
  const ttl = srcCode ? cardName(srcCode) + ' の効果の選択' : '効果の選択';
  sheetOpen('<div class="ttl">' + ttl + '</div><div class="sub">適用する効果を選んでください。タップするとその効果で確定します（選び直せません）。</div>' + contextLineHTML(prompt) + retryWarn(prompt) +
    prompt.options.map((o, i) => {
      const lb = optionLabelText(o);
      if (lb) return '<button class="optbtn" data-opt="' + i + '">' + lb + '</button>';
      const d = optFx[i];
      const fx = d ? resolveEffect(d.code, o) : null;
      if (fx && fx.n) return '<button class="optbtn" data-opt="' + i + '">効果' + CIRCLED_NUM[fx.n - 1] + '：' + fxExcerpt(fx) + '</button>';
      const bl = optionBulletLabel(o);
      if (bl) return '<button class="optbtn" data-opt="' + i + '">' + bl + '</button>';
      // Last resort (W-07): never a bare number the result cannot
      // be read from — point at the full text printed below.
      return '<button class="optbtn" data-opt="' + i + '">その他の効果（全文は下のカードテキストで確認してください）</button>';
    }).join('') +
    (srcCode ? fxBlockHTML(srcCode, null) : ''));
  $('sheet').querySelectorAll('[data-opt]').forEach(b => b.addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(+b.dataset.opt)); }));
}
// ---- announce ----
function uiAnnounceBits(prompt, state) {
  const isRace = prompt.name === 'ANNOUNCE_RACE';
  const table = isRace ? E.RACES : E.ATTRIBUTES;
  // race bits all fit in the low u32 for the current table (max 0x2000000)
  const bits = table.filter(([bit]) => isRace ? (prompt.availLo & bit) !== 0 : (prompt.avail & bit) !== 0);
  const selected = new Set();
  const draw = () => {
    sheetOpen('<div class="ttl">' + (isRace ? '種族' : '属性') + 'の宣言</div><div class="sub">' + (prompt.context && prompt.context.code ? qName(cardName(prompt.context.code)) + 'の効果で宣言する' + (isRace ? '種族' : '属性') + 'を ' : '') + prompt.count + ' つ選んでください（現在 ' + selected.size + '）</div>' + contextLineHTML(prompt) + retryWarn(prompt) +
      '<div class="grid">' + bits.map(([bit, nm]) => '<div class="gcard' + (selected.has(bit) ? ' sel' : '') + '" data-bit="' + bit + '"><div class="nm">' + nm + '</div></div>').join('') + '</div>' +
      '<div class="btnrow"><button class="bigbtn" id="ann-confirm" ' + (selected.size === prompt.count ? '' : 'disabled') + '>決定</button></div>' +
      // P2-3: the declaring card's own text rides the sheet, so
      // "what is this declaration FOR" is answerable in place.
      (prompt.context && prompt.context.code ? fxBlockHTML(prompt.context.code, null) : ''));
    $('sheet').querySelectorAll('[data-bit]').forEach(g => g.addEventListener('click', () => {
      const bit = +g.dataset.bit;
      if (selected.has(bit)) selected.delete(bit); else if (selected.size < prompt.count) selected.add(bit);
      playClick(); draw();
    }));
    $('ann-confirm').addEventListener('click', () => {
      playClick();
      let mask = 0; selected.forEach(bit => { mask |= bit; });
      if (isRace) finishPrompt(E.u64resp(mask >>> 0, 0));
      else finishPrompt(E.i32resp(mask));
    });
  };
  draw();
}
function uiAnnounceNumber(prompt, state) {
  // BU-137 (2026-12-01): (a) the declaration is mandatory — the
  // engine issues ANNOUNCE_NUMBER with no cancel path (the human
  // answers only by tapping a number; finishPrompt is the sole
  // resolution, and the bot fallback's i32resp(0) is a safety net
  // only). The sheet's × is display:none for prompt sheets
  // (index.html shows #sheetx for data-kind="view" only) and a
  // scrim tap closes view sheets only, so there is no cancel
  // affordance to explain — the sheet says so instead, with the
  // same （必須） the card-declare sheet (uiAnnounceCard) uses.
  // (b) the effect text below the numbers can run past the
  // sheet's bottom edge with no cue, so the sheet carries the
  // action sheet's #sheetmore pill (same shape, same updater,
  // same >24px threshold) in a sticky btnrow.
  sheetOpen('<div class="ttl">数値の宣言</div>' + contextLineHTML(prompt) +
    (prompt.context && prompt.context.code ? '<div class="sub">' + qName(cardName(prompt.context.code)) + 'の効果で宣言する数を選んでください。タップするとその数で確定します。（必須）</div>' : '') + retryWarn(prompt) +
    prompt.options.map((o, i) => '<button class="optbtn" data-num="' + i + '">' + o + '</button>').join('') +
    (prompt.context && prompt.context.code ? fxBlockHTML(prompt.context.code, null) : '') +
    '<div class="btnrow"><div id="sheetmore" style="display:none">▼ まだ下に続きがあります</div></div>');
  $('sheet').querySelectorAll('[data-num]').forEach(b => b.addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(+b.dataset.num)); }));
  // BU-137(b): size the scroll cue to this draw, and bind the
  // sheet's scroll listener once (shared with the action sheet's
  // binding through dataset.sheetmoreBound — the #sheet element
  // persists across opens, only its innerHTML is rebuilt).
  const sh0 = $('sheet');
  if (sh0 && !sh0.dataset.sheetmoreBound) { sh0.dataset.sheetmoreBound = '1'; sh0.addEventListener('scroll', sheetScrollCueUpdate, { passive: true }); }
  requestAnimationFrame(() => sheetScrollCueUpdate());
}
// BU-23 (declare grid): copies of the SAME code are fungible —
// announcing any of them announces that code, so the grid may
// say so. Same NAME on different codes is a different matter:
// those are different declarations and must never carry the
// note. The pool is built from Object.keys(DATA.cards), so a
// repeated code cannot occur today; the note is wired to the
// literal condition so a future pool source that ever feeds
// copies gets the line, and nothing else ever does.
function announceDupNote(codes) {
  const seen = new Set();
  for (const c of codes) { if (seen.has(c)) return '同名カードはどれを選んでも同じです。'; seen.add(c); }
  return '';
}
function uiAnnounceCard(prompt, state) {
  // Offer only cards the core will accept: the prompt's opcode filter is the
  // core's own declarable rule (is_declarable in playerop.cpp), ported to
  // engine.js. If the filter somehow empties the pool, fall back to all cards
  // rather than dead-ending the prompt.
  let pool = Object.keys(DATA.cards).map(Number);
  if (prompt.opcodes && prompt.opcodes.length) {
    const filtered = pool.filter(code => E.isDeclarable({ code, ...DATA.cards[code] }, prompt.opcodes));
    if (filtered.length) pool = filtered;
  }
  pool.sort((a, b) => cardName(a).localeCompare(cardName(b), 'ja'));
  // Two steps, not tap-to-declare (P1-4/W-10): a declaration is
  // irreversible and a name-only grid invites mis-taps, so a tap
  // only SELECTS (with a detail button per candidate, the tray
  // convention) and the named confirm button declares.
  let chosen = null;
  let query = ''; // BU-100: display-only name filter, survives redraws
  const draw = () => {
    const searchWasFocused = cardSearchWasFocused($('sheet')); // BU-100
    // BU-41: flex sheet, like the selection grids — the candidate
    // grid scrolls inside the sheet and the declare row is a fixed
    // flex child (it used to ride at the very end of a 165-card
    // flow, over the grid's last row at short heights).
    sheetOpen('<div class="ttl">カードの宣言</div>' + contextLineHTML(prompt) +
      '<div class="sub">宣言するカードをタップで選び、「宣言する」を押してください。（必須）' + (announceDupNote(pool) ? ' ' + announceDupNote(pool) : '') + '</div>' + retryWarn(prompt) +
      cardSearchHTML(query) +
      '<div class="sheet-scroll"><div class="grid">' + pool.map(code => '<div class="gcard' + (chosen === code ? ' sel' : '') + '" data-code="' + code + '"' + artInline(code, false, deckKeyOfCode(code)) + '>' + marksChipHTML(code) + '<div class="nm' + kindCls(code) + '">' + '<span class="nmtext">' + cardName(code) + '</span><button class="gdetail" data-acinfo="' + code + '">詳細</button></div></div>').join('') + '</div><div class="search-none" style="display:none"></div></div>' +
      '<div class="btnrow"><button class="bigbtn" id="announce-ok" ' + (chosen == null ? 'disabled' : '') + '>' + (chosen == null ? '宣言する' : '《' + cardName(chosen) + '》を宣言する') + '</button></div>');
    $('sheet').classList.add('flexsheet');
    $('sheet').querySelectorAll('[data-code]').forEach(g => g.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-acinfo]')) return;
      playClick(); chosen = +g.dataset.code; draw();
    }));
    $('sheet').querySelectorAll('[data-acinfo]').forEach(b => b.addEventListener('click', (ev) => {
      ev.stopPropagation(); playClick(); openInfoPop(+b.dataset.acinfo);
    }));
    const ok = $('announce-ok');
    if (ok) ok.addEventListener('click', () => { if (chosen != null) { playClick(); finishPrompt(E.i32resp(chosen)); } });
    // BU-100: the word-search field — the primary fix. Typing
    // filters the rendered name tiles in place (no rebuild, so
    // focus and the keyboard survive); a tile tap redraws the
    // sheet through the same stored query. `chosen` is never
    // touched: a pick stays picked while filtered out of view,
    // and the declare button keeps naming it.
    const applySearch = () => applyCardSearch($('sheet'), query,
      [...$('sheet').querySelectorAll('[data-code]')].map(el => ({ el, name: cardName(+el.dataset.code) })));
    wireCardSearch($('sheet'), (q) => { query = q; applySearch(); });
    applySearch();
    cardSearchFocusRestore($('sheet'), searchWasFocused);
  };
  draw();
}
function uiRps(prompt, state) {
  sheetOpen('<div class="ttl">じゃんけん</div>' + retryWarn(prompt) +
    '<div class="posrow">' +
    '<div class="posbtn" data-rps="1">✌<br>チョキ</div>' +
    '<div class="posbtn" data-rps="2">✋<br>パー</div>' +
    '<div class="posbtn" data-rps="3">✊<br>グー</div></div>');
  $('sheet').querySelectorAll('[data-rps]').forEach(b => b.addEventListener('click', () => { playClick(); finishPrompt(E.i32resp(+b.dataset.rps)); }));
}
function uiFallback(prompt, state) {
  // W-01: never leak the internal prompt name to the player. This
  // sheet is itself the failure surface — say so, and say what the
  // button does about it.
  sheetOpen('<div class="ttl">確認の表示に失敗しました</div><div class="sub">この確認は正しく表示できませんでした。自動で無難な答えを返して対戦を続けます。</div>' +
    '<div class="btnrow"><button class="bigbtn" id="fb-auto">自動で答えて続ける</button></div>');
  $('fb-auto').addEventListener('click', () => { playClick(); finishPrompt(E.botAnswer(prompt, state, DATA, E.makeBotMemory())); });
}
// ---------------------------------------------------------------- global taps
$('autopass').addEventListener('click', () => { playClick(); openDismissManager(); });
$('preview').addEventListener('click', () => { if (previewState) { playClick(); openCardInfo(previewState.code); } });
document.addEventListener('click', (ev) => {
  // layout redesign: while the chain dock is peeked down to its
  // header strip, board taps are INFO taps (the sheet peek's
  // rule) — the pending chain question is never answered,
  // toggled or cancelled from the board. Bars and the preview
  // are pointer-events:none in this state (CSS), so what
  // reaches here is the fields, the hand and the piles; taps
  // the info routing does not claim are swallowed, not passed
  // through to the controls under the dock.
  if (document.getElementById('app').classList.contains('dockpeek') && !ev.target.closest('#dock')) {
    peekBoardTap(ev.clientX, ev.clientY);
    return;
  }
  // BU-74: the same rule while the chain TRAY is peeked away —
  // board taps are info taps, the pending question is never
  // answered from the board, and the peek chip itself (inside
  // #chainui) is the only way back.
  const chainuiEl = document.getElementById('chainui');
  if (chainuiEl && chainuiEl.classList.contains('on') && chainuiEl.classList.contains('peek') && !ev.target.closest('#chainui')) {
    peekBoardTap(ev.clientX, ev.clientY);
    return;
  }
  // B-10: the whole log strip is the history target — the 履歴
  // button and the latest log line. The strip is what the player
  // actually sees as "the log", and taps landing on its text
  // went nowhere before this routing existed.
  if (ev.target.closest('#loghistbtn') || ev.target.closest('#logline')) { playClick(); openLogHistory(); return; }
  // preview follows the player's taps (hand cards always; field zones when
  // not placing) — it never consumes the tap, the handlers below still run
  const handEl = ev.target.closest('#hand .hcard');
  if (handEl && handEl.dataset.code) {
    // BU-02 -> BU-39: state only the reasons that are mechanically
    // certain (handTapReason derives them from the live state:
    // battle-phase lock, spent name limit, full zone row,
    // opponent's turn). A card that can be played gets no reason.
    setPreview(+handEl.dataset.code, null, handTapReason(+handEl.dataset.code, handEl.dataset.act));
  }
  const zoneEl = ev.target.closest('[data-zone]');
  if (zoneEl && placeCtx) {
    const key = zoneEl.dataset.zone;
    if (placeCtx.avail.has(key) && !placeCtx.chosen.has(key)) {
      playClick();
      const [con, loc, seq] = key.split(':').map(Number);
      placeCtx.chosen.set(key, { con, loc, seq });
      if (placeCtx.chosen.size >= placeCtx.count) {
        // BU-21: a "back" button on the position sheet is
        // impossible (the place answer is already with the core,
        // which never re-asks) — instead the position sheet names
        // the zone just committed. Single-zone answers only: a
        // multi-zone disfield has no single "the place" to name.
        if (placeCtx.chosen.size === 1) { const z = [...placeCtx.chosen.values()][0]; lastPlaceSel = { con: z.con, loc: z.loc, seq: z.seq }; }
        finishPrompt(E.placeResp([...placeCtx.chosen.values()]));
        return;
      }
      renderPlaceHint();
      if (duelState) render(duelState);
      return;
    }
    // a zone the placement does not target is an INFO tap, not a
    // placement: show the card's public info in the resident
    // preview and leave the placement exactly as it was
    // (opponent-info round; boardCardAt hides opponent face-down).
    const hit = boardCardAt(key);
    if (hit) setPreview(hit.code, hit.ref);
    return;
  }
  if (zoneEl && !placeCtx && duelState) {
    const hit = boardCardAt(zoneEl.dataset.zone);
    if (hit) {
      // attack-block round: the persistent preview carries the
      // same certain reason the action sheet states — an own
      // monster with no offered 攻撃 in a live battle command.
      let reason = null;
      const { con: zcon, loc: zloc, seq: zseq } = hit.ref;
      if (zcon === HP && zloc === E.LOC.MZONE && currentPrompt && currentPrompt.prompt.name === 'SELECT_BATTLECMD' &&
          !(actionMap.get(zcon + ':' + zloc + ':' + zseq) || []).some(a => a.verb === '攻撃')) {
        reason = attackBlockReason(hit.code, zcon, zloc, zseq);
      }
      setPreview(hit.code, hit.ref, reason);
    }
  }
  const actEl = ev.target.closest('[data-act]');
  // triage-#2: a tap that lands while no IDLE/BATTLE prompt is
  // live (the processing window after a resolution) is BUFFERED,
  // never silently dropped — the tile pulses so the tap visibly
  // landed, and uiCmd opens the sheet the moment the prompt
  // makes the key actionable. Not buffered while a sheet/dock
  // owns the screen (those taps belong to that UI).
  if (actEl && duelState && !currentPrompt && $('sheetwrap').className !== 'on' && $('dock').className !== 'on' && !placeCtx) {
    pendingTap = { key: actEl.dataset.act, at: Date.now() };
    playClick();
    try { actEl.animate([{ transform: 'scale(.93)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' }); } catch (e) {}
    return;
  }
  if (actEl && currentPrompt && (currentPrompt.prompt.name === 'SELECT_IDLECMD' || currentPrompt.prompt.name === 'SELECT_BATTLECMD')) {
    const key = actEl.dataset.act;
    if (actionMap.has(key)) { playClick(); openActionSheet(key); }
    else {
      // no offered actions: my face-up field monsters still open
      // the sheet as an info view, so an unusable effect can say
      // why instead of the tap going nowhere (Minerva item).
      // fix-handreason-1117: the same for my HAND cards — a card
      // with no offered action at all (no summon, no set, no
      // activation) is exactly the card whose missing activation
      // needs a reason, so its tap must open the info view too.
      const [con2, loc2, seq2] = key.split(':').map(Number);
      if (con2 === HP && loc2 === E.LOC.HAND && duelState) {
        const c = duelState.players[con2].hand[seq2];
        if (c && c.code != null) { playClick(); openActionSheet(key); }
      } else if (con2 === HP && loc2 === E.LOC.MZONE && duelState) {
        const c = duelState.players[con2].mzone[seq2];
        if (c && c.code != null && (c.pos & E.POS_FACEUP) !== 0) { playClick(); openActionSheet(key); }
      }
    }
    return;
  }
  const pileEl = ev.target.closest('[data-pile]');
  if (pileEl) {
    const [kind, con] = pileEl.dataset.pile.split(':');
    playClick(); openPileSheet(kind, +con);
  }
});
$('phasebtn').addEventListener('click', () => { if (phaseAction) { playClick(); finishPrompt(phaseAction.bytes); } });
$('menubtn').addEventListener('click', () => {
  if (!menuActions.length) return;
  sheetOpenView('<div class="ttl">その他のアクション</div>' +
    menuActions.map((a, i) => '<button class="optbtn" data-menu="' + i + '">' + a.label + '</button>').join('') +
    // W-28 put 選択に戻る here as this sheet's cancel; the
    // 2026-11-08 field report showed that reading is wrong in
    // THIS menu — pressed mid-duel it must do what it says and
    // leave for the deck-selection page (quitToDeckSelection).
    // Merely closing the sheet stays available on the sheet's ×.
    '<div class="btnrow"><button class="bigbtn sub" id="sheet-cancel">選択に戻る</button></div>');
  $('sheet').querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', () => { playClick(); finishPrompt(menuActions[+b.dataset.menu].bytes); }));
  $('sheet-cancel').addEventListener('click', () => { playClick(); askQuitToDeckSelection(); });
});
// ---------------------------------------------------------------- layout
// User decision (2026-11-02): "fit the board to the screen; if space
// remains, a persistent card-detail preview." Sizes are computed ONCE at
// duel start from the viewport and then frozen for the whole duel — prompts
// (dock/sheets) overlay absolutely and the chain row's height is always
// reserved, so nothing can resize or shift the board mid-duel.
//
// Vertical budget (px, mirrors index.html exactly — every bar has an
// explicit height there; re-derived element by element in the layout-fix
// round and confirmed exact):
//   topbar 42 + opp field (pad 4 + pilebar 30 + 2 zone rows) + midbar 78
//   (chainbar 21 reserved + logline 15 + phasebar 34 + padding/borders 8)
//   + my field (2 zone rows + pilebar 30 + pad 4) + handbar extras 19
//   (who 11 + padding 8) + 4 zone-row margins 8  =  FIXED 215
//   plus 4 × slotH + handH + previewH.
//   (This is the RETIRED pre-redesign accounting, kept because
//   legacyParts/legacyTileW below preserve that build's formula
//   verbatim as the redesign's tile floor. Round 5's I1 fittings
//   (phasebar 39 / FIXED 220) belonged to the same retired
//   structure and are superseded by the redesign header below.)
//   (V3 stage 4: pile chips grew 21->28px for tap size (B-11) and
//   the handbar/margins gave the difference back; the strip grew
//   22->24px (B-15). The fit loop still verifies against the real
//   rendered bottom, so this constant only steers the first pass.)
// Slot: width W, image height round(W×1.22), +24 stats strip = slotH.
// Hand: width round(W×56/47), image round(handW×1.22), +24 stats strip.
// (Round 4: the strip is two stacked 11px lines — see the round-4 note
// below; it was a single 15/14px row until then.)
//
// LAYOUT FIX (real-browser defect): the formula targets an EXACT fill —
// whenever the preview is shown, the distribution consumes every leftover
// px and contentH == the height read from window.innerHeight, i.e. the
// dead band is 0 by construction. But window.innerHeight is NOT always
// the visible height (browser chrome states, app webview bands, 100dvh
// divergence): when the visible region is even a few tens of px shorter,
// exactly that much is clipped off the bottom of the stack and the page
// does not scroll — the hand's ATK/DEF strip went first. The constants
// were not the cause (217 is exact; margin collapsing inside .field can
// only make the real stack a few px SHORTER than the model).
// Fix: (1) budget against the VISUAL viewport height (visualViewport
// when available) minus a safety margin; (2) after applying, measure
// the real stack and step the budget down until it fits — all still
// inside the duel-start click, so the mid-duel freeze is untouched.
//
// LAYOUT FIX ROUND 2 (real-browser defect in the round above): round
// 1's step-down measured the stack bottom as offsetTop + offsetHeight
// accumulated up the offsetParent chain — a DOCUMENT-coordinate value
// (distance from the document's top edge; it does not move with scroll
// or with the visual viewport) — and compared it against a VIEWPORT-
// coordinate budget (visualViewport.height). The two numbers are only
// interchangeable when scrollY == 0, visualViewport.offsetTop == 0 and
// vv.height == innerHeight == documentElement.clientHeight; round 1
// never read offsetTop, scrollY or clientHeight, so it could not
// notice when that identity failed (in-app webview bands overlaying
// the layout viewport, chrome states, 100dvh on #app making the
// document box taller than the painted visible region — document
// coordinates happily extend below the visible bottom while the page
// does not scroll). Round 1's "fit" certified document fit against a
// modeled target, never painted visibility: in the verification
// browser the formula content sat within vv.height − 4 while the
// PAINTED hand strip was still half-clipped at the screen's bottom
// edge, flush, with no dead band — a delta a document-space loop
// cannot see at all.
// Fix: close the loop on the painted box. The formula budget now
// starts from the most conservative of the reported heights
// (visualViewport.height / innerHeight / clientHeight — a 0 reading
// means "no signal" and is ignored), and the step-down measures the
// stack's real bottom with getBoundingClientRect() — the same
// coordinate system the browser paints in — stepping down until
// rect.bottom <= visualViewport.offsetTop + visualViewport.height
// − safety. window.__layout records both bottoms (document and rect),
// every height signal, and each step, so a real-browser check can
// read the numbers directly. Where getBoundingClientRect has no
// layout to report (jsdom: all-zero rects), the loop stays inert and
// __layout.fit reports 'unmeasurable' instead of claiming a fit.
//
// LAYOUT FIX ROUND 3 (the loop still certified a clip in the real
// browser; measured in headless Chromium 156 against this code):
// (1) THE LOOP MEASURED A SKELETON. applyLayout runs inside the
// start-button click, BEFORE the duel's first render — the four zone
// rows are still empty divs, so the painted stack it measured was
// shorter than the real one by exactly the four zone rows. At
// 430×1080 the fit recorded rectBottom 685 and fit:true while the
// post-render stack actually painted to 1069 — a 384px blind spot
// (4 × slotH 96). Any formula/signal overshoot smaller than that
// sailed through both rounds untouched. Fix: after the duel's first
// render (the engine calls onUpdate after the first message batch,
// strictly BEFORE the first prompt is delivered — see maybeSettleLayout),
// the fit pass runs ONCE more against the fully rendered stack,
// continuing from the standing budget (sizes only ever shrink).
// It is part of the duel-start sizing: armed by the start click,
// one-shot, no listeners, and the mid-duel freeze is unchanged.
// (2) THE TARGET TRUSTED THE LARGEST CANDIDATE. Round 2's ceiling
// was vv.offsetTop + vv.height; rect coordinates are anchored at
// the visual viewport's own top edge, so with an offset visual
// viewport the visible bottom in rect coords is vv.height — the
// +offsetTop form overstates it by exactly offsetTop (a 13px offset
// overstates by 13px: with the 6px margin, a ~7px clip — the
// observed half-strip). Fix: the target is now the MOST
// CONSERVATIVE visible bottom among the rect-coordinate candidates
// (see viewportHeights) and the safety margin is 8px. Distrusting
// the largest can only over-shrink (a bigger dead band), never clip.
// (3) Checked and NOT a cause: the preview's rendered height equals
// its --pv budget exactly in Chromium at every tested size
// (including compact 26px and full 330px) — no min-content growth.
// Fonts cannot grow the stack either: every in-flow text sits in a
// fixed-height box, and the page loads no webfonts.
// (4) ?layoutdebug=1 renders the final fit state as on-page TEXT
// (renderLayoutDebug) — the verification harness cannot evaluate
// JS, so window.__layout alone was unreachable there.
//
// LAYOUT FIX ROUND 4 (the strip clip was NOT a stack-height defect at
// all; measured in headless Chromium 156 at 390×{620,700,998} against
// this code, and matching the parent's 1919×998 real-browser report):
// every ATK/DEF span measured 28px tall inside its 14px (.hstats) /
// 15px (.slotstats) strip, at EVERY height, with fit=true throughout.
// The strips were one flex ROW of two spans ("ATK 3750" + "DEF 3400"
// ≈ 83px of text at 9/10px) inside 53–64px of strip width: flex-
// shrink narrowed each span to 24–33px, the text wrapped at the
// label/number space, and the resulting two-line span overflowed the
// fixed-height strip symmetrically (7px above, 7px below). The
// overflow below the strip is clipped by the slot's / card's own
// overflow:hidden — visually: the ATK/DEF labels read fine, the
// numbers' lower half is cut, mid-board rows look "covered by the
// next row". The fit loop could never see it: it measures BOX
// bottoms (handbar, stack), and every box was inside the target
// while the glyphs inside the strips were cut. Three rounds of
// stack-height work were therefore treating a healthy quantity.
// Fix: the strips are now two STACKED lines (ATK over DEF), each
// nowrap with an explicit 11px line-height in a 22px strip (CSS in
// index.html; worst line "DEF 3400" measures 38.3px at 8px/9px,
// ~35.8px with the -.5px letter-spacing — inside even the minimum
// tile's 36px inner width, so the wrap cannot recur; a pathological
// 5-digit value can now only graze horizontally inside its own
// line). layoutParts budgets the strip at 22px for both slot and
// hand. The fit loop additionally measures the strips themselves
// (measureStripClip): fit now requires zero vertically-overflowing
// strips wherever strip layout is measurable, so this failure class
// is inside the guarantee from now on. Two companion hardenings in
// index.html: text-size-adjust:100% (a webview inflating text was
// hypothesis (b) — with nowrap lines inflation could no longer wrap
// text, and the explicit 100% removes the variable entirely), and
// #hand's scrollbar is hidden (in classic-scrollbar environments
// the horizontal bar renders inside #hand's fixed height and eats
// the strip whole at 6+ hand cards — the parent's turn-5 symptom;
// iOS overlay scrollbars never consumed the space, so this is a
// no-op there). Hypotheses (b)/(c) are not needed to explain ANY of
// the observed evidence — the wrap reproduces the full symptom set
// in honest Chromium at 998px, signals in agreement, fit=true —
// and the conservative signal target of round 3 stays as defense
// in depth for environments Chromium cannot model.
// LAYOUT REDESIGN (2026-11-12, user-approved mock + principles):
// the permanent chrome shrank to what must always be readable —
// one header (phase / latest event / history / the phase button
// at its press floor), one slim LP band between the fields
// (both plates, stacked), one-line pile chips — and every px
// that freed went to the board.
// Situation information is NOT budgeted here at all: it is
// presented large and floating at the moment it happens (phase
// banner, cut-ins, notices), paced by the beat book. Budgets
// mirror index.html exactly, in two tiers by budget height
// (BU-73, 2026-11-13 — the header + LP band replaced the two
// status bars and the mid band):
//   full    (vh > 700):  header 81 + opp field (pad 4 + piles 28)
//     + LP band 61 + my field (pad 4 + piles 28) + preview 38
//     + handbar extras 10 + zone-row margins 0 = 254
//     (fixedNoPv 216)
//   compact (vh <= 700): header 81 + opp field (pad 4 + piles 24)
//     + LP band 53 + my field (pad 4 + piles 24) + preview 28
//     + handbar extras 8 + zone-row margins 0 = 226
//     (fixedNoPv 198)
// The zone-row margins were 8px (1px top/bottom on each of the 4
// zone rows) until BU-122: the hand name floor's 8px is funded
// from there (rows now touch; slots keep their own borders), so
// the preview keeps its standing value and the board is untouched.
// The header is 81px in both modes: row 1 is the buttons' 46px
// press floor (not split by tier) and row 2 is the latest-event
// line at two lines, in full. The LP band is 53/61: two 1-line
// plates (24 compact / 28 full) around a 1px divider.
// Slot: width W, image height round(W×1.22), slotH = imgH + 24
// (the 20px plate + the tile's own offsets; a monster's art box
// is imgH + 2 — 2px TALLER than the two-line-strip era).
// Hand: width max(56, round(W×56/47)), art round(handW×1.22), +16px band.
// (BU-122 / v3 B-16: the 56px floor is the name floor — below it the
// name band holds 2-3 chars + "…" and same-family names collide
// (run20: three 帝王 cards all "帝王の…"). 56px + the 10px name
// below holds 5 chars, the identification floor. The floor's 8px
// is funded by the zone-row margins (1px top/bottom per row -> 0),
// NOT by the preview: the first version let the preview absorb
// it (pv 38 -> 30 at 620) and the live probe caught the preview
// hiding in 84% of samples (baseline 8%) whenever the header
// grew — the preview is a primary surface, so its standing 38px
// is kept and the board unit is untouched.)
// ABSOLUTE FLOOR (user, 2026-11-12): the tile unit NEVER drops
// below the pre-redesign build's unit for the same viewport —
// board art may only grow in this redesign. legacyTileW keeps
// the old formula verbatim as that floor.
const LAYOUT_SAFETY = 8; // px kept free below the stack, always (round 3: 6 → 8)
const LAYOUT_MODES = {
  full: { fixedNoPv: 216, pvBase: 38 },
  compact: { fixedNoPv: 198, pvBase: 28 },
};
let layoutInfo = null;
function layoutParts(W) {
  const imgH = Math.round(W * 1.22);
  const slotH = imgH + 24;
  // BU-122 / v3 B-16: the hand never drops below 56px wide (see the
  // redesign note above for why — the name floor).
  const handW = Math.max(56, Math.round(W * 56 / 47));
  const handImgH = Math.round(handW * 1.22);
  const handH = handImgH + 16;
  return { imgH, slotH, handW, handImgH, handH };
}
function legacyParts(W) {
  const imgH = Math.round(W * 1.22);
  const slotH = imgH + 24;
  const handW = Math.round(W * 56 / 47);
  const handH = Math.round(handW * 1.22) + 24;
  return { imgH, slotH, handW, handH, stack: 215 + 4 * slotH + handH };
}
function legacyTileW(vwIn, vh) {
  const vw = Math.min(vwIn || 390, 430);
  let W = Math.max(40, Math.floor((vw - 32) / 6));
  let p = legacyParts(W);
  while (p.stack > vh && W > 40) { W--; p = legacyParts(W); }
  while (vh - p.stack < 52 && W > 40) { W--; p = legacyParts(W); }
  return W;
}
function computeLayout(vwIn, vh) {
  const vw = Math.min(vwIn || 390, 430); // #app max-width
  // width cap: the widest row is the spell/trap row — 6 slots + 5 gaps of 4
  // + field padding 12 must fit the app width. All zones share this size.
  const mode = vh <= 700 ? 'compact' : 'full';
  const C = LAYOUT_MODES[mode];
  const pvGrowCap = mode === 'full' ? 62 : (vh <= 640 ? 10 : 24);
  const pvTarget = mode === 'full' ? 52 : (vh <= 640 ? 38 : 52);
  const Wmin = Math.max(40, legacyTileW(vwIn, vh));
  let W = Math.max(40, Math.floor((vw - 32) / 6));
  let p = layoutParts(W);
  let pv = C.pvBase;
  let stack = C.fixedNoPv + 4 * p.slotH + p.handH + pv;
  while (stack > vh && W > Wmin) { W--; p = layoutParts(W); stack = C.fixedNoPv + 4 * p.slotH + p.handH + pv; }
  if (stack > vh) { pv = 0; stack = C.fixedNoPv + 4 * p.slotH + p.handH; } // the preview is the first sink at the floor
  // B-14 lineage: the preview's decided floor is funded by the
  // tiles BEFORE the hand grows — but never below the legacy
  // tile unit (the redesign's absolute floor outranks it).
  while (pv > 0 && pv + Math.max(0, vh - stack) < pvTarget && W > Wmin) { W--; p = layoutParts(W); stack = C.fixedNoPv + 4 * p.slotH + p.handH + pv; }
  // Slack order: the preview first reaches its TARGET (the
  // strip that names the focused card), then the HAND grows to
  // the 1.3x hand rule, then the preview may grow past target
  // to its cap, and any rest sinks into the preview. (First
  // live measurement, 390x844: the preview gorging to its cap
  // before the hand moved left the hand art at 109px against
  // the pre-redesign build's 116px — the hand is a primary
  // surface and outranks preview depth.)
  let leftover = Math.max(0, vh - stack);
  const g1 = Math.min(leftover, Math.max(0, pvTarget - pv)); pv += g1; leftover -= g1;
  const handCap = Math.round((p.handImgH + 16) * 1.45); // 1.45: at tall heights the 1.3 cap left the hand art (113px) under the pre-redesign build's 116px; the hand is a primary surface
  const g2 = Math.min(leftover, Math.max(0, handCap - p.handH));
  const handH = p.handH + g2; leftover -= g2;
  const pvRoom = Math.max(0, (C.pvBase + pvGrowCap) - pv);
  const g3 = Math.min(leftover, pvRoom); pv += g3; leftover -= g3;
  pv += leftover;
  const pvShown = pv >= 24 ? pv : 0; // under 24px not even the one-row strip form fits; it stays as the dead band
  const contentH = C.fixedNoPv + 4 * p.slotH + handH + pvShown;
  return { vw, vh, tileW: W, imgH: p.imgH, slotH: p.slotH, handW: p.handW, handH, handImgH: p.handImgH, pv, pvShown, contentH, dead: vh - contentH, mode, legacyTileW: Wmin };
}
// Every height signal the environment offers, in one place. The
// formula budgets against baseH = the SMALLEST positive signal (the
// most conservative reading wins; a 0 means the API has nothing to
// say here — jsdom reports clientHeight 0 — and is ignored, it must
// never zero the budget).
// visibleBottom — the fit loop's target — is the bottom edge of the
// visible region expressed in RECT coordinates (the coordinate
// system getBoundingClientRect reports in, anchored at the visual
// viewport's own top-left). ROUND 3: it is the MOST CONSERVATIVE of
// the derivable candidates. With an offset visual viewport there
// are two readings of its bottom edge: vv.height (anchored at the
// visual viewport's top edge — the rect-coordinate reading) and
// vv.offsetTop + vv.height (anchored at the layout origin — round
// 2's target, and always the LARGEST candidate when offsetTop > 0).
// When the signals disagree, the largest is distrusted: the layout
// viewport's own edges (clientHeight, innerHeight) are candidates
// on the same footing, and the minimum wins. The cost of distrust
// is bounded (a dead band larger by at most offsetTop); the cost of
// trusting the largest was the observed clip.
function viewportHeights() {
  const vv = window.visualViewport;
  const ih = Math.floor(window.innerHeight || 0);
  const ch = document.documentElement ? Math.floor(document.documentElement.clientHeight || 0) : 0;
  const hasVV = !!(vv && vv.height);
  const vvH = hasVV ? Math.floor(vv.height) : null;
  const vvTop = vv && vv.offsetTop ? vv.offsetTop : 0;
  const signals = [ih, ch, vvH].filter(v => v && v > 0);
  const baseH = signals.length ? Math.min.apply(null, signals) : ih;
  const bottoms = [];
  if (hasVV) { bottoms.push(vvH); bottoms.push(vvTop + vvH); }
  if (ch > 0) bottoms.push(ch);
  if (ih > 0) bottoms.push(ih);
  const visibleBottom = bottoms.length ? Math.min.apply(null, bottoms) : ih;
  return { innerHeight: ih, clientHeight: ch, vvHeight: vvH, vvOffsetTop: vvTop,
           baseH, visibleBottom };
}
// fix-n2-preview-blank-1118: the band must never show open while it has
// no card to show. Its visibility used to ride on layout alone
// (pvShown > 0), so at duel (re)start applyLayout opened it while
// previewState was still null and it stayed visibly empty until the
// engine's first state arrived (~0.6 s, triage-1118-ledger3 r3).
// Gate the class on having content; setPreview re-opens it once
// content lands (same synchronous task, so no empty frame is painted).
function syncPreviewVisibility(pvShown) {
  const el = $('preview');
  if (!el) return;
  const shown = pvShown != null ? pvShown : (layoutInfo ? layoutInfo.pvShown : 0);
  el.className = (previewState && shown > 0) ? (shown < 44 ? 'on compact' : 'on') : '';
}
function applyLayoutVars(info) {
  const rs = document.documentElement.style;
  // layout-fix J1: the conservative visible height, published for
  // the sheet/dock height budgets (CSS dvh alone follows the
  // layout viewport, which can run taller than what is visible).
  try { rs.setProperty('--appvh', viewportHeights().baseH + 'px'); } catch (e) {}
  try { placeSheetBtns(); } catch (e) {} // layout-fix J1: a resize re-rides the sheet buttons on the (possibly re-capped) sheet
  rs.setProperty('--sw', info.tileW + 'px');
  rs.setProperty('--sh', info.slotH + 'px');
  rs.setProperty('--hw', info.handW + 'px');
  rs.setProperty('--hh', info.handH + 'px');
  rs.setProperty('--pv', info.pvShown + 'px');
  syncPreviewVisibility(info.pvShown); // fix-n2-preview-blank-1118: no open band without content
  // stage 4: at the tile floor the B-15 strip type (9/10px) is
  // wider than the tile — the strip shrinks its type instead of
  // clipping digits (measureStripClip watches both axes now).
  $('app').classList.toggle('smalltiles', info.tileW < 44);
  // layout redesign: the compact tier's bar heights ride on this
  // class (CSS in index.html); the budget table in computeLayout
  // is keyed by the same mode.
  $('app').classList.toggle('compactui', info.mode === 'compact');
  if (previewState) renderPreview();
}
// Document-coordinate bottom of the in-flow stack, from offsetTop +
// offsetHeight accumulated over the six in-flow sections (absolute
// children — dock/sheet/overlays — are excluded by construction).
// Kept as a RECORD only: round 1's defect was steering the fit loop
// with this number (see the round-2 note above); visibility is judged
// from painted rects, not from document coordinates.
function measureStackBottom() {
  const app = $('app');
  const base = app && app.offsetTop ? app.offsetTop : 0;
  let bottom = 0;
  for (const id of ['header', 'oppField', 'lpband', 'myField', 'preview', 'handbar']) {
    const el = $(id);
    if (!el || !el.offsetHeight) continue; // display:none (preview off) reads 0
    const b = base + el.offsetTop + el.offsetHeight;
    if (b > bottom) bottom = b;
  }
  return bottom;
}
// Painted bottom of the in-flow stack in RECT coordinates — where the
// browser actually draws the stack's last pixel row, directly
// comparable to viewportHeights().visibleBottom. The hand bar is the
// last in-flow section, but the max is taken over all six (a
// display:none section reads an all-zero rect and drops out). Returns
// null when no rect carries any layout information at all (jsdom:
// every rect is 0) — the caller must then report the fit as
// unmeasurable rather than claim it.
function measureStackRectBottom() {
  let bottom = 0, seen = false;
  for (const id of ['header', 'oppField', 'lpband', 'myField', 'preview', 'handbar']) {
    const el = $(id);
    if (!el || !el.getBoundingClientRect) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 0 || r.bottom !== 0) seen = true;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return seen ? bottom : null;
}
// Painted bottom of the hand bar alone (the stack's last section and
// the element whose ATK/DEF strip was clipped) — recorded on
// window.__layout and shown by the ?layoutdebug=1 readout so a
// real-browser check can compare it against the visible bottom
// directly. Null where rects carry no layout (jsdom).
function measureHandRectBottom() {
  const el = $('handbar');
  if (!el || !el.getBoundingClientRect) return null;
  const r = el.getBoundingClientRect();
  return (r.height > 0 || r.bottom !== 0) ? Math.round(r.bottom * 10) / 10 : null;
}
// Round 4: count stat strips whose TEXT overflows the strip box
// vertically (scrollHeight beyond clientHeight) — the failure class
// the box-bottom loop was blind to for three rounds (see the round-4
// note at LAYOUT_FIXED). Elements without layout (jsdom reports
// clientHeight 0) are skipped; returns null when no strip was
// measurable at all, the clipped count otherwise. Folded into the
// fit verdict in layoutFit: a stack can no longer certify fit while
// a strip's text is cut inside its own box.
function measureStripClip() {
  let seen = 0, clipped = 0;
  const els = document.querySelectorAll('.slotplate, .hband, .hplate');
  for (const el of els) {
    if (!el.clientHeight) continue;
    seen++;
    if (el.scrollHeight > el.clientHeight + 1) { clipped++; continue; }
    // V3 stage 4: the horizontal axis counts too — at the 40px
    // tile floor a 4-digit line overflows SIDEWAYS (the round-4
    // check was vertical-only and certified it as fitting).
    for (const sp of el.querySelectorAll('span')) {
      if (sp.scrollWidth > sp.clientWidth + 1) { clipped++; break; }
    }
  }
  return seen ? clipped : null;
}
// One fit pass. isSettle=false is the duel-start pass (fresh budget
// from the target). isSettle=true is the round-3 settle: it CONTINUES
// from the standing budget — sizes only ever shrink — but measures
// the fully rendered stack (zone slots, hand cards and preview
// content all in the DOM), which the start pass cannot see (its
// zone rows are still empty; see the round-3 note above). Both
// passes run inside the duel-start sequence; nothing here is bound
// to any event, so the mid-duel freeze is untouched.
function layoutFit(isSettle) {
  const vp = viewportHeights();
  const allowedRect = vp.visibleBottom - LAYOUT_SAFETY; // rect-coord ceiling for the painted stack bottom
  const prev = isSettle ? layoutInfo : null;
  // The painted bottom BEFORE this pass touches any size — for the
  // settle this is the number the start pass was blind to.
  const settleRectBefore = isSettle ? measureStackRectBottom() : null;
  let budget = prev && prev.budget != null ? prev.budget : Math.max(0, vp.visibleBottom - LAYOUT_SAFETY);
  const decorate = (info) => {
    info.vh = vp.baseH; info.budget = budget; info.dead = vp.baseH - info.contentH;
    info.innerHeight = vp.innerHeight; info.clientHeight = vp.clientHeight;
    info.vvHeight = vp.vvHeight; info.vvOffsetTop = vp.vvOffsetTop;
    info.visibleBottom = vp.visibleBottom;
    return info;
  };
  let info = decorate(computeLayout(window.innerWidth, budget));
  layoutInfo = info;
  window.__layout = info; // measurement hook for tests (jsdom has no layout engine)
  applyLayoutVars(info);
  // Visible-fit guarantee: measure the PAINTED stack bottom (rect
  // coordinates) and step the budget down by the measured excess until
  // it clears the visible bottom minus the safety margin. Shrinking
  // the budget first eats the preview, then the hand growth, then the
  // tile unit (computeLayout's own order), so the board shrinks only
  // as much as reality demands. Bounded: at most 16 steps, and the
  // loop stops as soon as a step can no longer shrink contentH
  // (minimum layout reached — W floor 40 and no preview; if a visible
  // region is shorter than even that stack, the minimum layout is
  // kept and info.fit reports false). When rect measurement does not
  // exist here (jsdom), the loop is inert, the corrected formula
  // stands, and info.fit reports 'unmeasurable'.
  let measured = measureStackBottom();
  let rect = measureStackRectBottom();
  // The start pass always opens the log; the settle appends its
  // opening entry only when its measurement carries information
  // (a null rect in jsdom adds nothing the start pass didn't say).
  const fitLog = prev && prev.fitLog ? prev.fitLog.slice() : [];
  if (!isSettle || rect !== null)
    fitLog.push({ pass: isSettle ? 'settle' : 'start', step: 0, budget, contentH: info.contentH, measured, rectBottom: rect });
  let steps = 0;
  while (rect !== null && rect > allowedRect && steps < 16) {
    budget = Math.max(0, budget - Math.ceil(rect - allowedRect));
    const next = decorate(computeLayout(window.innerWidth, budget));
    if (next.contentH >= info.contentH) break; // cannot shrink further
    info = next;
    layoutInfo = info;
    window.__layout = info;
    applyLayoutVars(info);
    measured = measureStackBottom();
    rect = measureStackRectBottom();
    steps++;
    fitLog.push({ pass: isSettle ? 'settle' : 'start', step: steps, budget, contentH: info.contentH, measured, rectBottom: rect });
  }
  info.measured = measured;      // document-coordinate bottom (record only)
  info.rectBottom = rect;        // painted bottom in rect coordinates (null = unmeasurable)
  info.handRectBottom = measureHandRectBottom();
  info.fitSteps = (prev && prev.fitSteps ? prev.fitSteps : 0) + steps;
  info.fitLog = fitLog;
  info.stripClip = measureStripClip(); // round 4: vertically overflowing stat strips (null = unmeasurable)
  const stripsOk = info.stripClip === null || info.stripClip === 0;
  info.fitVisible = rect === null ? null : (rect <= allowedRect && stripsOk);
  info.fit = rect === null ? 'unmeasurable' : info.fitVisible; // true only on a rect-verified visible fit with no clipped strip
  if (isSettle) { info.settled = true; info.settleRectBefore = settleRectBefore; }
  else if (prev && prev.settled) { info.settled = true; info.settleRectBefore = prev.settleRectBefore; }
  renderLayoutDebug();
}
function applyLayout() { layoutFit(false); }
// ------------------------------------------------------- layout settle
// Round 3 (see the note at LAYOUT_FIXED): the start pass measures a
// skeleton — the zone rows are empty until the duel's first render.
// The settle re-runs the fit ONCE against the rendered stack. It is
// armed by the start-button handler and fires from the duel's first
// onUpdate (the engine delivers state updates after each message
// batch, strictly before answering the first prompt) or, as a
// fallback, at the head of the first humanAnswerer call — in both
// cases before any duel interaction has been answered, i.e. still
// inside the duel-start sizing. One-shot; no listeners; a resize or
// a later prompt can never re-trigger it.
let layoutSettleArmed = false;
let layoutSettled = false;
function maybeSettleLayout() {
  if (!layoutSettleArmed || layoutSettled) return;
  // A rect measurement only describes the real stack once the board
  // is rendered: zone slots and hand cards in the DOM.
  if (!document.querySelector('#myMzone .slot') || !document.querySelector('#hand .hcard')) return;
  layoutSettled = true;
  try { layoutFit(true); }
  catch (e) { if (window.__layout) window.__layout.settleError = String(e); }
}
// ------------------------------------------------------- layout debug
// ?layoutdebug=1: a small fixed-position TEXT readout (bottom-left,
// monospace, dismissible via the ×) of the final fit state —
// signals, budget, rect bottoms, fit — updated at each fit pass.
// The parent's verification harness cannot evaluate JS in the page,
// so window.__layout's numbers were unreachable in the real
// environment; this puts them on the screen itself. Default off:
// without the parameter nothing is created and nothing changes.
const layoutDebugOn = /[?&]layoutdebug=1(?:&|$)/.test(window.location.search || '');
// watchmode-1116: developer-only watch mode (both seats CPU).
// The ONLY entry is the URL parameter ?watch=1 — no button,
// menu or setting exposes it, so normal players never see it.
// While it is on, the start handler wires the duel with no
// humanAnswerer and the wire flag 'watch', so the engine
// driver routes the human seat's prompts through the same bot
// path the CPU seat uses (botAnswer policy, pace, live-stat
// refresh and the Gravekeeper's Trap oracle included — see
// engine.js's driver routing and engine-worker.js). The point
// is watching the CPU policy play a deck (Ishizu above all) on
// the real screen, FX and all, instead of only in Node benches.
// With no parameter the flag is false and every watch-gated
// branch below resolves to the pre-existing behaviour.
const watchModeOn = /[?&]watch=1(?:&|$)/.test(window.location.search || '');
function renderLayoutDebug() {
  if (!layoutDebugOn) return;
  let el = document.getElementById('layoutdebug');
  if (!el) {
    el = document.createElement('div');
    el.id = 'layoutdebug';
    el.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:999;pointer-events:none;background:rgba(0,0,0,.88);color:#7fc97f;border:1px solid #7fc97f;border-radius:4px;font:10px/1.6 monospace;padding:5px 8px;white-space:pre;';
    const txt = document.createElement('span');
    const x = document.createElement('span');
    x.textContent = ' [×]';
    x.style.cssText = 'cursor:pointer;color:#e06666;pointer-events:auto;';
    x.addEventListener('click', () => { el.remove(); });
    el.appendChild(txt); el.appendChild(x);
    el._txt = txt;
    document.body.appendChild(el);
  }
  const L = window.__layout || {};
  const hb = $('handbar');
  const handNow = hb && hb.getBoundingClientRect ? Math.round(hb.getBoundingClientRect().bottom * 10) / 10 : null;
  el._txt.textContent =
    'LAYOUT FIT\n' +
    'inner=' + L.innerHeight + ' client=' + L.clientHeight + ' vvH=' + L.vvHeight + ' vvTop=' + L.vvOffsetTop + '\n' +
    'baseH=' + L.vh + ' target=' + L.visibleBottom + ' budget=' + L.budget + '\n' +
    'contentH=' + L.contentH + ' rectBottom=' + L.rectBottom + ' handBottom=' + (L.handRectBottom != null ? L.handRectBottom : handNow) + '\n' +
    'fit=' + L.fit + ' steps=' + L.fitSteps + ' settled=' + !!L.settled + (L.settled ? ' settleRect=' + L.settleRectBefore : '') +
    '\nstripClip=' + L.stripClip + ' tile=' + L.tileW + 'x' + L.slotH + ' hand=' + L.handH + ' pv=' + L.pvShown;
}
// ---------------------------------------------------------------- preview
// Persistent card-detail strip in the leftover space (never overlays or
// shrinks the board). Shows the most recently tapped/selected card: larger
// art, name, meta, live ATK/DEF for field cards, full text (scrolls inside
// the strip only). Tapping the strip opens the full card-info sheet.
// Default before any tap: the first card of the opening hand.
let previewState = null; // {code, con, loc, seq, sig, deckKey}
function setPreview(code, ref, reason) {
  if (code == null || !DATA || !cardData(code)) return; // BU-102: cardData, not DATA.cards — tokens have no pool row but do have display data
  // deck-scoped art: the instance's seat decides when a ref names
  // one; a bare code resolves by unique deck membership instead.
  const deckKey = ref && ref.con != null ? deckKeyOfSeat(ref.con) : deckKeyOfCode(code);
  previewState = { code, con: ref ? ref.con : null, loc: ref ? ref.loc : null, seq: ref ? ref.seq : null, sig: '', reason: reason || null, deckKey };
  syncPreviewVisibility(); // fix-n2-preview-blank-1118: decide open/compact BEFORE renderPreview reads the class, so the band opens with content already in it
  renderPreview();
}
// fix-bu116-119-1119 (BU-118): the 700 band is 52px tall, but the
// stack above .pv-text (padding 12 + .pv-top + .pv-meta + the
// reason row) leaves ~11px for it — less than one 17.8px effect
// line — so the first effect line renders cut mid-glyph, and the
// band's overflow:hidden gives no way to reach it. Fit whole
// lines only: measure the space left for .pv-text and clamp it
// to that many whole lines (0 = hide it outright — the band
// then shows name / stats / meta / reason only, all whole, and
// the full text stays one tap away on the band itself).
// Re-measured on every renderPreview (selection AND layout
// changes), so a resize can never strand a half-cut line.
function fitPreviewText() {
  const el = $('preview');
  if (!el || !previewState) return;
  const textEl = el.querySelector('.pv-text');
  if (!textEl) return;
  // compact hides .pv-text in CSS; a band with no layout (jsdom,
  // hidden) has nothing to fit — leave the styles alone.
  if (el.classList.contains('compact') || !el.classList.contains('on')) return;
  const bandH = el.clientHeight;
  if (!bandH) return;
  const cs = (typeof getComputedStyle === 'function') ? getComputedStyle(textEl) : null;
  const fs = cs ? parseFloat(cs.fontSize) || 11.5 : 11.5;
  let lh = cs ? parseFloat(cs.lineHeight) : NaN;
  if (!lh) lh = fs * 1.55;
  else if (lh < 3) lh = lh * fs; // a unitless multiplier (jsdom returns the declared value)
  const hOf = (sel) => { const n = el.querySelector(sel); return n ? n.offsetHeight : 0; };
  const avail = bandH - 12 - hOf('.pv-top') - hOf('.pv-meta') - hOf('.pv-reason') - 2; // 12 = band padding, 2 = .pv-text margin-top
  const n = Math.floor(avail / lh);
  if (n <= 0) { textEl.style.display = 'none'; textEl.style.maxHeight = ''; textEl.style.overflow = ''; }
  else {
    textEl.style.display = '';
    textEl.style.maxHeight = (n * lh) + 'px';
    textEl.style.overflow = 'hidden';
  }
}
function renderPreview() {
  const el = $('preview');
  if (!el || !previewState) return;
  let card = null;
  if (previewState.con != null && duelState) {
    const P = duelState.players[previewState.con];
    if (previewState.loc === E.LOC.MZONE) card = P.mzone[previewState.seq];
    else if (previewState.loc === E.LOC.SZONE) card = P.szone[previewState.seq];
    if (card && card.code !== previewState.code) card = null; // zone changed hands: fall back to printed values
  }
  let stats = '';
  if (isMonster(previewState.code)) {
    const d = cardData(previewState.code);
    const atk = card && card.curAtk != null ? card.curAtk : d.atk;
    const def = card && card.curDef != null ? card.curDef : d.def;
    // changed values are tinted (presentation 3-7): only the value that
    // differs from the printed one is coloured, so "what changed" reads off
    stats = 'ATK ' + (atk !== d.atk ? '<span class="mod">' + atk + '</span>' : atk) +
      '／DEF ' + (def !== d.def ? '<span class="mod">' + def + '</span>' : def);
  }
  // brushup round 2: in compact mode (short viewports) the strip
  // is one line tall and the stacked reason line is clipped away
  // by the fixed height — the reason rides the title line there
  // (and truncates before the name does). Taller strips keep the
  // stacked form.
  const compact = el.classList.contains('compact');
  const sig = previewState.code + '|' + stats + '|' + (card ? card.pos : '') + '|' + (card ? (card.materials || 0) : '') + '|' + (previewState.reason || '') + '|' + (compact ? 'c' : '') + '|' + (previewState.deckKey || '');
  if (sig === previewState.sig) { fitPreviewText(); return; } // no DOM churn on unrelated re-renders (the fit still re-runs: a resize changes the band, not the sig)
  previewState.sig = sig;
  el.innerHTML = '<div class="pv-art"' + artInline(previewState.code, false, previewState.deckKey) + '>' + marksChipHTML(previewState.code) + '</div><div class="pv-body">' +
    '<div class="pv-top"><span class="pv-name' + kindCls(previewState.code) + '">' + cardName(previewState.code) + '</span>' +
    (stats ? '<span class="pv-stats">' + stats + '</span>' : '') +
    (compact && previewState.reason ? '<span class="pv-reason-inline">' + previewState.reason + '</span>' : '') +
    // the strip's one job beyond naming the card: the way into
    // its full detail is PRINTED on it, not left to discover
    // that the strip itself is tappable (the tap still works).
    (compact ? '<span class="pv-open">詳細</span>' : '') + '</div>' +
    '<div class="pv-meta">' + cardMetaLine(previewState.code, card ? (card.materials || 0) : null) + '</div>' +
    (!compact && previewState.reason ? '<div class="pv-reason">' + previewState.reason + '</div>' : '') +
    '<div class="pv-text">' + (cardText(previewState.code) || '') + '</div></div>';
  fitPreviewText(); // fix-bu116-119-1119 (BU-118): whole lines only, never a half-cut row
}
function updatePreviewFromState(state) {
  if (!previewState) {
    const me = state.players[HP];
    if (me && me.hand.length && me.hand[0].code != null) setPreview(me.hand[0].code, null);
    return;
  }
  renderPreview();
}
// ---------------------------------------------------------------- boot
function wireSeg(id, apply) {
  const el = $(id);
  el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    playClick();
    el.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === b));
    apply(b.dataset.v);
  }));
}
(async () => {
  // loadspeed-1116: service worker registration (repeat-visit
  // speed; design in sw.js — versioned cache, network-first code,
  // cache-first heavy data). Registered here, before the data
  // load, so it happens even on the boot failure path. Guarded
  // for jsdom/Node test hosts and non-http(s) pages; a failed
  // registration must never break the boot, so failures are
  // swallowed — the app then behaves exactly as before sw.js.
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol))
      navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) {}
  // deck-select page navigation (pure DOM — wired before the data
  // load so the pages can be walked even on the failure path, whose
  // retry button lives on the deck page).
  // BU-69 round #4: the inline script in index.html may already
  // have put the deck page up — the stash landing, or the user
  // tapping デッキを選ぶ before this file executed (the title
  // screen's navigation is wired at parse time there). Hiding it
  // here would undo that and leave NO screen up (the title is
  // already hidden by the same act) until the boot end, which
  // only re-shows the deck page for the stash path. Reset only
  // the not-yet-shown case.
  if ($('deckpage').style.display !== 'flex') $('deckpage').style.display = 'none';
  // BU-69: the mid-duel exit restore is applied HERE, in the
  // synchronous prefix — not at the bottom of this block. The
  // measured return path (CPU-throttled rig, test-fix1113c)
  // showed what the bottom placement cost: the veil (BU-63's
  // lift) came up at script-execution time, but the summary kept
  // showing the DEFAULT selections （相手：ゲート・ガーディアン
  // ／ 先攻） until data.json had been fetched and parsed and
  // every post-load wiring step had run, because the restore sat
  // behind all of it. The restore needs no DATA at all (deck
  // names are a static table, saved decks load at module level),
  // so it runs before the first await: selections, the seg-first
  // marks and the summary are correct from the first moment the
  // deck page can be seen, and the boot-end block only re-asserts
  // the row marks once the deck rows exist. The inline landing
  // script in index.html covers the window before client.js
  // itself executes.
  let todeckCfg = null;
  let todeckLanded = false;
  try {
    const td = sessionStorage.getItem('v3todeck');
    if (td) {
      sessionStorage.removeItem('v3todeck');
      todeckCfg = JSON.parse(td);
      if (todeckCfg.my) myDeckKey = todeckCfg.my;
      if (todeckCfg.op) opDeckKey = todeckCfg.op;
      if (todeckCfg.first) {
        firstChoice = todeckCfg.first;
        const sf = $('seg-first');
        if (sf) sf.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x.dataset.v === todeckCfg.first));
      }
      todeckLanded = true;
    }
  } catch (e) {}
  updateDeckSum();
  if (todeckLanded) {
    $('start').style.display = 'none';
    $('deckpage').style.display = 'flex';
    dpTightUpdate(); // BU-112: re-measure now that the page is visible again
  }
  renderSavedDecks();
  if (todeckLanded && SAVED_DECKS[myDeckKey]) syncDeckSelection();
  // BU-69: the deck page's own controls are wired in the prefix
  // too (they need no DATA): first/second, the FX-setting segs
  // and the sound switch answer from the moment client.js runs,
  // not from the end of the data load.
  wireSeg('seg-first', (v) => { firstChoice = v; updateDeckSum(); });
  syncFxSegs(); // reflect any persisted round-B settings before wiring
  wireSeg('seg-cutin', (v) => { fxSettings.cutin = v === 'on'; fxSaveSettings(); });
  wireSeg('seg-notice', (v) => { fxSettings.notice = v === 'on'; fxSaveSettings(); }); // layout-fix3 K5
  wireSeg('seg-resp', (v) => { fxSettings.resp = v; fxSaveSettings(); updateAutoPassChip(); });
  // reflect the persisted audio preference in the switch at boot
  $('soundbtn').classList.toggle('on', audioOn);
  $('sndstate').textContent = audioOn ? 'オン' : 'オフ';
  $('soundbtn').addEventListener('click', () => {
    audioOn = !audioOn;
    saveAudioPref();
    // section 4: a switch shape + a state word, not a text button
    $('soundbtn').classList.toggle('on', audioOn);
    $('sndstate').textContent = audioOn ? 'オン' : 'オフ';
    if (!audioOn && bgmEl) { try { bgmEl.pause(); } catch (e) {} }
    if (audioOn) { playClick(); setBgmScene(bgmScene || 'start', true); }
  });
  $('todeck').addEventListener('click', () => { playClick(); $('start').style.display = 'none'; $('deckpage').style.display = 'flex'; dpTightUpdate(); /* BU-112: re-measure now that the page is visible again */ });
  $('deckback').addEventListener('click', () => { playClick(); $('deckpage').style.display = 'none'; $('start').style.display = 'flex'; });
  // deck choice flow: current-choice row -> category page -> modal
  $('deckcat').style.display = 'none';
  $('mydeckcur').addEventListener('click', () => { playClick(); openDeckCat('my'); });
  $('opdeckcur').addEventListener('click', () => { playClick(); openDeckCat('op'); });
  $('deckcatback').addEventListener('click', () => { playClick(); closeDeckCat(); });
  document.querySelectorAll('#deckcatlist .catbtn').forEach(b => b.addEventListener('click', () => { playClick(); openDeckModal(b.dataset.cat); }));
  $('deckmodalx').addEventListener('click', () => { playClick(); closeDeckModal(); });
  $('deckviewback').addEventListener('click', () => { playClick(); hideDeckView(); });
  // neuron import panel (Phase 1): pure DOM wiring here; the data
  // it needs (data.json + genesys-data.json) is fetched lazily by
  // the parse action itself.
  $('deckimport').addEventListener('click', () => { playClick(); $('neuronpanel').style.display = 'flex'; ensureGenesysData(); });
  $('neuronback').addEventListener('click', () => { playClick(); $('neuronpanel').style.display = 'none'; });
  $('neuronparse').addEventListener('click', () => { playClick(); neuronDoParse(); });
  $('neuronsave').addEventListener('click', () => {
    if (!neuronPending) return;
    playClick();
    const rec = neuronPending; neuronPending = null;
    neuronSaveRecord(rec);
    $('neuronpanel').style.display = 'none';
    $('neuronsave').style.display = 'none';
  });
  // pasting a share link (or a bare deck code) starts the import
  // by itself — the user asked for "paste the URL and it is done".
  $('neurontext').addEventListener('paste', (e) => {
    try {
      const t = (e.clipboardData || window.clipboardData).getData('text') || '';
      if (window.NeuronLib && t.trim().length <= 500 && (NeuronLib.extractImportUrl(t) || NeuronLib.isDeckCode(t)))
        setTimeout(() => neuronDoParse(), 60);
    } catch (err) {}
  });
  $('neuronopencode').addEventListener('click', () => {
    playClick();
    const code = $('neuroncode').value.trim();
    if (window.NeuronLib && NeuronLib.isDeckCode(code)) window.open(NeuronLib.deckCodeSearchUrl(code), '_blank');
    else $('neuroncode').focus();
  });
  try {
    // loadspeed-1116: the inline script in index.html started the
    // data.json / fxmap.json downloads at parse time, in parallel
    // with this file's own download; consume those promises when
    // present, fetch directly otherwise (test hosts, no-fetch
    // browsers). A rejected early promise lands in the same
    // failure path as a rejected fetch did before.
    const earlyBoot = (typeof window !== 'undefined' && window.__mdBoot) || null;
    DATA = earlyBoot && earlyBoot.data ? await earlyBoot.data : await (await fetch('data.json')).json();
    // fxmap.json: which printed effect a desc index names. A failed
    // or foreign-shaped response (test stubs answer every fetch
    // with data.json) just leaves FXMAP empty — identification
    // degrades to full-text display, never to wrong numbers.
    try {
      const fm = earlyBoot && earlyBoot.fx ? await earlyBoot.fx : await (await fetch('fxmap.json')).json();
      const k = Object.keys(fm || {})[0];
      if (fm && k && fm[k] && typeof fm[k].n === 'number') FXMAP = fm;
    } catch (e) { /* identification off, display unaffected */ }
    $('loadmsg').textContent = '準備完了（カード ' + Object.keys(DATA.cards).length + ' 種）';
    preloadCardArt([myDeckKey, opDeckKey]); // deck-select-time art preload (no blank/'?' surfaces)
    // A-03: the start button's state IS the load state — disabled
    // and labelled while loading, live only when a duel can start.
    const sb = $('startbtn'); sb.disabled = false; sb.textContent = 'デュエル開始';
    bootReady = true; refreshStartGate(); // a restored unplayable saved deck must not re-enable start
    // loadspeed-1116: warm the engine worker now — the wasm
    // download and compile then happen while the user browses
    // the deck pages, not after the start tap (the tap used to
    // pay worker spin-up + ~390KB gz wasm + compile in series).
    // Best-effort: any failure just leaves the duel start on the
    // old cold path.
    try { if (typeof DuelWorker !== 'undefined' && DuelWorker.prewarmClientDuel) DuelWorker.prewarmClientDuel(); } catch (e) {}
  } catch (e) {
    $('loadmsg').textContent = 'カードデータの読み込みに失敗しました。通信環境を確認して、もう一度お試しください。';
    const sb = $('startbtn'); sb.disabled = false; sb.textContent = '再読み込み';
    sb.addEventListener('click', () => location.reload());
    return;
  }
  buildDeckRows();
  wireDeckSeg('seg-mydeck', (v) => { selectMyDeck(v); });
  wireDeckSeg('seg-opdeck', (v) => { selectOpDeck(v); });
  renderDeckCurrents();
  // BU-69: seg-first / the FX segs / the sound switch are wired
  // in the boot prefix now (they need no DATA) — not repeated here.
  $('fxbtn').addEventListener('click', () => { playClick(); openFxSettings(); });
  // R-SEL-2: while a selection sheet is up, the board can be
  // checked without answering anything — the sheet slides down
  // to a grab strip and the dim lifts; tapping again restores it.
  // C-20: view sheets can also be left by tapping the dimmed
  // backdrop or the x button — the same single exit as their
  // own close button. Prompt sheets ignore backdrop taps.
  $('sheetx').addEventListener('click', () => { playClick(); sheetClose(); });
  $('sheetwrap').addEventListener('click', (ev) => {
    if (ev.target === $('sheetwrap') && sheetKind === 'view') { playClick(); sheetClose(); }
    // opponent-info round: while a prompt sheet is peeked down,
    // the wrap still covers the board, so a backdrop tap is
    // forwarded to the card under the point as a read-only info
    // tap (peekBoardTap). It never reaches the phase/menu buttons
    // beneath — only card surfaces answer, and only with info.
    else if (ev.target === $('sheetwrap') && $('sheetwrap').classList.contains('peek')) peekBoardTap(ev.clientX, ev.clientY);
  });
  $('peekbtn').addEventListener('click', () => {
    playClick();
    const w = $('sheetwrap'); const on = w.classList.toggle('peek');
    $('peekbtn').textContent = on ? '選択に戻る' : '盤面を見る';
    placeSheetBtns(); // BU-36: peek hides the floating seats (the buttons ride in #peekbar now); un-peek re-seats them in the sheet's top strip
    syncPeekBar(); // BU-22: the answer band follows the peek state
  });
  // BU-36: the header grows and shrinks with notices / log rows
  // and the sheet buttons' seat is floored by its bottom edge —
  // re-seat them whenever the header's height changes, so a
  // notice arriving (or leaving) mid-sheet cannot strand the
  // buttons over the header or leave them slid down over the
  // sheet's top rows. placeSheetBtns is a no-op with no sheet
  // open, so the observer is cheap the rest of the time.
  // Guarded: jsdom and old engines have no ResizeObserver.
  if (window.ResizeObserver && $('header')) {
    try {
      const hdrRO = new ResizeObserver(() => { try { placeSheetBtns(); } catch (e) {} });
      hdrRO.observe($('header'));
    } catch (e) {}
  }
  // BU-36 (fix-bu36-1202): the sheet's own height changes without a
  // redraw — typing in the word-search field filters tiles in place
  // (applyCardSearch only flips display, no draw(), no
  // placeSheetBtns), so a filtered sheet shrinks and the floating
  // 盤面を見る / × keep their stale seat above the sheet's new top
  // edge, over the pile band / S-zone (run31 077-search-opened.png;
  // measured in the mirror pre-fix: 700h sheet 616→457px, button
  // stranded 151px above the sheet top, 除外 0 cell covered
  // 1044px²; 620h the same shape, 71px above). The header observer
  // above only fires when the header grows, so the sheet gets its
  // own observer: any box change re-seats the buttons into the
  // sheet's top strip. placeSheetBtns is a no-op with no sheet open,
  // and it only writes the buttons' own inline seats (never the
  // sheet's size), so the observer cannot loop. Guarded: jsdom and
  // old engines have no ResizeObserver.
  if (window.ResizeObserver && $('sheet')) {
    try {
      const sheetRO = new ResizeObserver(() => { try { placeSheetBtns(); } catch (e) {} });
      sheetRO.observe($('sheet'));
    } catch (e) {}
  }
  // BU-74: the chain tray's peek chip — the tray retreats, the
  // chip stays in its seat and reads 選択に戻る (the approved
  // mock's behaviour); the state rides on #chainui + #app.traypeek
  // (the CSS bar muting mirrors the dock peek's).
  $('ctpeek').addEventListener('click', () => {
    playClick();
    const host = $('chainui'); if (!host) return;
    const on = host.classList.toggle('peek');
    document.getElementById('app').classList.toggle('traypeek', on);
    $('ctpeek').textContent = on ? '選択に戻る' : '盤面を見る';
    fxRecord('chaintray', { action: 'peek', on });
  });
  $('startbtn').addEventListener('click', async () => {
    playClick();
    playSe('vs_start');
    preloadCardArt([myDeckKey, opDeckKey]); // belt-and-braces: the chosen decks' art is warm before the first render
    previewState = null; // preview restarts with the duel (default: first hand card)
    // watchmode-1116: the watch bar rides in the header for the
    // whole watch duel (and only then). Set before applyLayout
    // so the fit budgets for it from the first frame.
    $('watchbar').classList.toggle('on', watchModeOn);
    applyLayout(); // fit once to this viewport, then frozen for the whole duel
    layoutSettleArmed = true; layoutSettled = false; // round 3: one post-render settle, still inside the start sequence
    // Seat wiring (item 5): the core's first player is always seat 0, so a
    // second-player human takes seat 1 with the decks swapped.
    const humanFirst = firstChoice === 'first' ? true : firstChoice === 'second' ? false : Math.random() < 0.5;
    HP = humanFirst ? 0 : 1;
    const deckP0 = deckListOf(humanFirst ? myDeckKey : opDeckKey);
    const deckP1 = deckListOf(humanFirst ? opDeckKey : myDeckKey);
    // deck-scoped art (DECK_ART) resolves per seat from here on:
    // seat 0 plays deckP0's key, seat 1 plays deckP1's key.
    seatDeckKeys = [humanFirst ? myDeckKey : opDeckKey, humanFirst ? opDeckKey : myDeckKey];
    // A-01: the VS transition — matchup + first/second, ~0.9s,
    // no button (it advances on its own, as decided). It also
    // covers the engine-start wait, so the tap is never followed
    // by dead time (audit C-33).
    {
      $('vssub').innerHTML = deckDisplayName(myDeckKey) + ' vs ' + deckDisplayName(opDeckKey) + '<br>' +
        (watchModeOn
          ? '観戦モード ― 先攻は' + deckDisplayName(humanFirst ? myDeckKey : opDeckKey)
          : 'あなたは' + (humanFirst ? '先攻' : '後攻') + 'です');
      const vs = $('vsoverlay'); vs.classList.add('on');
      try {
        // DS-07 (brushup round 3): the curtain itself is NEVER
        // faded. An overlay-level opacity fade (0->1 over 220 ms)
        // made the opaque #070503 background translucent for the
        // whole fade, and the still-displayed start screen bled
        // through behind the VS text (reproduced in transition
        // frames at +218 ms / 620 and +226 ms / 700; opaque only
        // from ~+299 ms). The curtain's job is to cover, so it is
        // opaque from the first painted frame; only the contents
        // stage in (beams and VS text already animate themselves;
        // the matchup line gets the small fade the overlay had).
        vs.querySelector('.vss').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        vs.querySelector('.bl').animate([{ transform: 'translateX(-30%) rotate(9deg)', opacity: 0 }, { transform: 'translateX(38%) rotate(9deg)', opacity: 1, offset: .55 }, { transform: 'translateX(60%) rotate(9deg)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
        vs.querySelector('.br').animate([{ transform: 'translateX(30%) rotate(-9deg)', opacity: 0 }, { transform: 'translateX(-38%) rotate(-9deg)', opacity: 1, offset: .55 }, { transform: 'translateX(-60%) rotate(-9deg)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
        vs.querySelector('.vst').animate([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 380, delay: 120, easing: 'cubic-bezier(.16,1.3,.3,1)' });
      } catch (e) {}
      await new Promise(r => setTimeout(r, 950));
      vs.classList.remove('on');
    }
    dismissedChains = new Set();
    logHist = []; logPrev = []; // B-10 history restarts with the duel
    dlogPrev = []; histEntries = []; // detailed history restarts too
    pendingTap = null; // triage-#2: no buffered tap survives into a new duel
    monsterLock = null; // activation lock restarts with the duel (Minerva 3rd triage)
    monsterRevived = null; reviveArm = null; reviveBatch = 0; usedFxTurn = -1; usedFxByCode.clear(); usedFxSeen = new Set(); // pool-coverage trackers restart
    dismissedDuel = new Map();
    duelNoConfirm = new Set(); // C-27 suppression restarts with the duel
    confirmTurn = -1; confirmSeq = 0; // per-turn confirmation counter restarts with the duel
    lastChainQ = null; // fix9396c-1115 (BU-99): the re-ask ordinal restarts with the duel
    pendingConfirms = []; // unshown card confirmations restart with the duel
    trap3DrawCheckTurn = -1; // fix-a07bu19-1117 (BU-19): the trap ③ draw-check memory restarts with the duel
    lastConfirm = null; // BU-58: so does the confirm-reveal batch
    updateAutoPassChip();
    fxResetDuel(); // FX snapshot/layers restart with the duel (stale overlays must not survive)
    bgmWantedRank = -1; bgmSeenKeys.clear(); // BGM stage ladder restarts with the duel
    usedNamesDuel.clear(); gravePrev = null; gravePrevNulls = 0; graveStamps = []; // brushup round 2 trackers restart with the duel
    fieldPrev = null; summonMarks.clear(); // cannot-attack trackers restart with the duel
    setBgmScene('normal', true);
    $('start').style.display = 'none';
    $('deckpage').style.display = 'none';
    // BU-69 round #4: the duel view exists only while a duel
    // runs — #app ships with class "preduel" (duel sections
    // display:none), and starting a duel is the one moment it is
    // lifted. Every entry into a duel passes through this
    // handler (the rematch boot clicks this same button).
    $('app').classList.remove('preduel');
    $('logline').textContent = '対戦を準備中…';
    duel = await createClientDuel(DATA, {
      seed: (Date.now() % 100000) + 1,
      // watchmode-1116: in watch mode every prompt takes the bot
      // path's pace — slowed to a readable ~800ms so each CPU
      // decision can be followed on screen.
      pace: watchModeOn ? { bot: 800, botChain: 800, batch: 40 } : { bot: 620, botChain: 300, batch: 40 },
      deckP0, deckP1, humanTeam: HP,
      watch: watchModeOn || undefined,
      onLog: () => {},
      onUpdate: (state) => {
        if (duel) { try { duel.refreshFieldStats(); } catch (e) {} }
        const fxEvs = state.events ? state.events.slice() : []; // presentation queue: copied before drainSeEvents consumes it
        queueConfirmEvents(fxEvs, state); // MSG_CONFIRM_CARDS -> pending reveal sheet (see the confirm block)
        fxCaptureDom(); // pre-render hand geometry for the FX reflow (FLIP)
        drainSeEvents(state);
        trackUsedFx(state); // this turn's own activations, for cannot-activate reasons
        trackGraveArrivals(state); // own grave arrivals by turn, for the grave-sheet reason
        trackFieldSummons(fxEvs, state); // field arrivals by turn, for the cannot-attack reasons
        render(state);
        updateBgm(state);
        fxProcess(fxEvs, state); // presentation FX overlays (read-only; board geometry is final now)
        maybeSettleLayout(); // round 3: first render done, first prompt not yet delivered (engine order)
      },
      // BU-98: at a turn change the banner runs first — prompt
      // presentation (the confirm sheet included) waits out the
      // turn banner via fxTurnBannerHold, then proceeds. Away
      // from a turn change the hold resolves immediately.
      // watchmode-1116: in watch mode there is NO humanAnswerer —
      // that absence is the whole wiring: the engine driver then
      // answers the human seat from its bot path too (and in the
      // worker build, engine-worker.js likewise omits its
      // main-thread answerer when the 'watch' flag is set, so no
      // prompt ever crosses to this thread; the client only
      // renders the update stream).
      humanAnswerer: watchModeOn ? undefined : async (prompt, state) => { maybeSettleLayout(); render(state); await fxTurnBannerHold(); await showPendingConfirms(); return uiAnswer(prompt, state); },
    });
    const stats = await duel.run();
    const st = duel.state;
    render(st);
    // V3 stage 3: the result waits for the finisher's result beat
    // (scene-local 2450 ms — redesign G: the wash's last paint is
    // at 2400 ms, so the gate sits 50 ms AFTER it is fully gone) —
    // the separation is by TIME inside the layer table, so the
    // result is never seen under an active wash (the round-B
    // defect; audit A-07 was the 2300-2400 ms tail overlap).
    const gateMs = fxFinisherGateMs();
    if (gateMs > 0) await awaitFinisherGate(); // fix-a07bu19-1117 (A-07): loop until the gate reads 0 — one capped wait ended early under a late-start finisher and under hit-stop clock lag
    setBgmScene(st.winner === HP ? 'win' : 'lose', true);
    // A-05: the result explains the ending in the player's words.
    // LP is a quantity that ends the duel AT 0 — a negative final
    // LP is a mid-calculation value, so it is clamped for display
    // and the overkill is written separately.
    const won = st.winner === HP;
    // watchmode-1116: nobody "won" against the viewer in a watch
    // duel — the result names the winning deck and both decks'
    // final LP instead of the player's 勝利/敗北 framing.
    $('resultTitle').textContent = watchModeOn
      ? deckDisplayName(seatDeckKeys[st.winner]) + ' の勝利'
      : (won ? '勝利！' : '敗北');
    const reason = watchModeOn
      ? (st.winReason === 1 ? 'LPが0になって決着' : st.winReason === 2 ? 'デッキが尽きて決着' : '効果による決着')
      : st.winReason === 1
      ? (won ? '相手のLPが0になりました' : 'あなたのLPが0になりました')
      : st.winReason === 2
        ? (won ? '相手のデッキが尽きました' : 'あなたのデッキが尽きました')
        : (won ? '効果による勝利' : '効果による敗北');
    $('resultDetail').textContent = 'ターン ' + stats.turns + ' で決着 ― ' + reason;
    const myLp = st.players[HP].lp, opLp = st.players[1 - HP].lp;
    const over = !won && myLp < 0 ? '（' + (-myLp) + ' の超過ダメージ）' : (won && opLp < 0 ? '（' + (-opLp) + ' の超過ダメージ）' : '');
    // BU-147: in watch mode the final-LP line names both decks,
    // and at 12px the one-liner wrapped with just the loser's "0"
    // left on line 2 (run36 watch-03-end.png; run35 the same) — a
    // lone digit on the second line reads as if either side could
    // be 0. Split the two seats' readings onto two lines at the
    // ― boundary (the break itself is the separator, so the ―
    // goes); each line is one seat's LP and both fit (longest
    // built-in names: MILLENNIUM PROPHECY / ゲート・ガーディアン
    // + the overkill note, vs a 350px line). '\n' renders via
    // white-space:pre-line on #resultSub (see index.html). The
    // human-seat line ("最終LP 自分 0 ― 相手 8000") fits on one
    // line and is unchanged. The overkill note keeps its old
    // place (end of the string = end of line 2).
    $('resultSub').textContent = watchModeOn
      ? watchFinalLpText(myDeckKey, opDeckKey, myLp, opLp, over)
      : '最終LP 自分 ' + Math.max(0, myLp) + ' ― 相手 ' + Math.max(0, opLp) + over;
    $('result').style.display = 'flex';
    // V4-4: the result stands with a snap, sinking 10 px into place;
    // a gold bloom pulls a beat behind it (an element of the result
    // itself — the FX canvas sits under this overlay and its own
    // bloom there was occluded, verified on the R3 frame strip)
    fxAnim($('result'), [{ opacity: '0', transform: 'translateY(-10px)' }, { opacity: '1', transform: 'translateY(0)' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.25,1)' });
    const rb = document.createElement('div');
    rb.style.cssText = 'position:absolute;left:50%;top:42%;width:300px;height:300px;transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(circle,rgba(255,217,77,.5) 0%,rgba(255,217,77,.14) 45%,transparent 70%);pointer-events:none;';
    $('result').appendChild(rb);
    fxAnim(rb, [{ opacity: '0' }, { opacity: '1', offset: 0.3 }, { opacity: '0' }], { duration: 800, delay: 120, easing: 'ease-out' });
    fxKill(rb, 1000);
  });
  // A-06: the two exits say what they do. Rematch keeps the start
  // selections (decks, first/second, response mode, cut-in) and
  // goes straight back in; title is the full reset.
  $('againbtn').addEventListener('click', () => {
    try { sessionStorage.setItem('v3rematch', JSON.stringify({ my: myDeckKey, op: opDeckKey, first: firstChoice })); } catch (e) {}
    location.reload();
  });
  // layout-fix J5: the result overlay (z 60) sits ABOVE the sheet
  // wrap (z 50), so the mid-band history button was unreachable
  // behind it — the result screen carries its own way in. The
  // result hides while the history is read and returns when the
  // sheet closes (sheetClose restores it via histFromResult).
  // BU-62: the hide itself moved into openLogHistory (every entry
  // shares it now); this handler keeps only the safety restore
  // for the case the sheet never opened.
  $('reshistbtn').addEventListener('click', () => {
    playClick();
    openLogHistory();
    if (!$('sheetwrap').classList.contains('on') && histFromResult) { histFromResult = false; $('result').style.display = 'flex'; }
  });
  $('titlebtn').addEventListener('click', () => location.reload());
  // watchmode-1116: the watch bar's stop button — the same exit
  // as the result screen's タイトル button (a plain reload back
  // to the title screen; the ?watch=1 parameter survives the
  // reload, so the next duel started is a watch duel again).
  $('watchstop').addEventListener('click', () => location.reload());
  // mid-duel exit restore: 選択に戻る in the その他 menu reloads
  // with 'v3todeck' stashed. BU-69: the stash was already consumed
  // and applied in the boot prefix (selections + summary correct
  // from the first painted frame); all that remains here is the
  // re-assertion that needs the deck rows, which only exist after
  // buildDeckRows: the seg marks on the built rows and a saved
  // deck's selection sync. If this fired, rematch is skipped —
  // the two exits never legitimately coexist.
  if (todeckCfg) {
    const setSeg = (id, v) => { const el = $(id); if (!el || v == null) return; el.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x.dataset.v === v)); };
    if (todeckCfg.my) { setSeg('seg-mydeck', todeckCfg.my); if (SAVED_DECKS[todeckCfg.my]) syncDeckSelection(); }
    if (todeckCfg.op) setSeg('seg-opdeck', todeckCfg.op);
    updateDeckSum();
    $('start').style.display = 'none';
    $('deckpage').style.display = 'flex';
    dpTightUpdate(); // BU-112: re-measure now that the page is visible again
  }
  // A-06 rematch restore: same settings, straight back in (the VS
  // transition still plays — it is part of starting a duel).
  try {
    const rm = sessionStorage.getItem('v3rematch');
    if (rm && !todeckLanded) {
      sessionStorage.removeItem('v3rematch');
      const cfg = JSON.parse(rm);
      const setSeg = (id, v) => { const el = $(id); if (!el || v == null) return; el.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x.dataset.v === v)); };
      if (cfg.my) { myDeckKey = cfg.my; setSeg('seg-mydeck', cfg.my); if (SAVED_DECKS[cfg.my]) syncDeckSelection(); }
      if (cfg.op) { opDeckKey = cfg.op; setSeg('seg-opdeck', cfg.op); }
      if (cfg.first) { firstChoice = cfg.first; setSeg('seg-first', cfg.first); }
      updateDeckSum();
      $('startbtn').click();
    }
  } catch (e) {}
  // start-screen BGM begins on first tap anywhere (autoplay policy)
  document.addEventListener('pointerdown', function once() {
    setBgmScene('start', true);
    document.removeEventListener('pointerdown', once);
  });
})();
