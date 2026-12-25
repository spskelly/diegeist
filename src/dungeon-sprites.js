import { TOWN_ART } from './town-sprites.js';

// pixel maps: one string per row, "." is clear, trailing dots may be left off.
// row 0, row size-1 and the side columns stay empty so the outline fits
const DS_PAL = {
  s: '#e8b98a', S: '#c48f68', w: '#f4ead0', l: '#cfd0dc', m: '#8f8c95', d: '#56545f',
  r: '#cc4b3d', R: '#8c3038', g: '#5c9a4c', G: '#376b40', b: '#4f6cc4', B: '#324188',
  p: '#9a5fc4', P: '#643c84', n: '#8d5c37', N: '#5d3b27', t: '#c08c56', y: '#e6bc4a',
  Y: '#ffe27a', c: '#a5f0f6', C: '#3fb6d8', k: '#1f1822', o: '#ff8a2a', e: '#ece6d2',
  E: '#b5ab93', z: '#a2c96c', Z: '#6c934c', q: '#eca0ac', a: '#b0a39a', A: '#7e706c',
  v: '#86e46c', V: '#45a850', x: '#bc7894', X: '#83506f', h: '#c0527a', H: '#7c2e54',
  T: '#338a84',
};

// frame 1 either drops one row (a breath: the rows above sink) or is its own map
const DS_CHARS = {
  player_fighter: { breath: 11, art: `
    .
    .....rrr.....l
    .....llllmm..lm
    .....lmmmmm..lm
    .....msksks..lm
    .....mssssm..lm
    ......ssssS..lm
    ....llrrrrll.lm
    ...nnrryrrrRyyy
    ..ntyNryrrRRsN
    ..nyyNNNNNNN.N
    ..ntyNrrrrRR.y
    ...nnrrrrrRR
    .....NN...NN
    .....NN...NNN` },
  player_archer: { breath: 11, art: `
    .
    .......GG
    ..ww.gggggg.t
    ..rwgggggggg.t
    ..nNgGsksksGw.t
    ..nNgGssssSGw.t
    ..nNGGGssGG.w.t
    ...nnggggggGw.t
    ...NgnnggggGsst
    ...NggnnggGGw.t
    ....NNNyNNNNw.t
    ....gggggGGG.t
    ....ggggGGGGt
    .....NN...NN
    .....NN...NNN` },
  player_mage: { breath: 11, art: `
    .
    ....BBb.....cc
    .....bbbb..cccC
    ....bbbbbb.CccC
    ..BByyyyyyyyB.C
    .....sksks...n
    .....ssssS...n
    ....bbbwwbbB.n
    ...bbbbybbbBssn
    ...b.bbybbBB.n
    ....NNyyyNNN.n
    ....bbbybbBB.n
    ...bbbbybbbBBn
    ...bbbbybbBBBn
    ..BBBBBBBBBBBn` },
  rat: { art: `
    .
    .
    .
    .
    .
    .
    .
    .q.......qq
    .q....aaqqqa
    .q..aaaaaaaaa
    ..q.aaaaaaarkaa
    ..qaaaaaaaaaaaq
    ....AAAAAAAAAw
    ....qq....qq
    ...qqq...qqq`, alt: `
    .
    .
    .
    .
    .
    .
    .
    .
    .qq.....qq
    .q....aaqqqa
    .q..aaaaaaaaa
    ..qaaaaaaarkaa
    ..qaaaaaaaaaaaq
    ...AAAAAAAAAAw
    ..qqqq....qqq` },
  bat: { art: `
    .
    .
    .x............x
    .xx..........xx
    .xXx..x..x..xXx
    .xXXx.xxxx.xXXx
    .xXXXxYxxYxXXXx
    .X.X.xxxxxx.X.X
    ......xwwx
    .......XX`, alt: `
    .
    .
    .
    .
    .
    .
    ......x..x
    ......xxxx
    ....xxYxxYxx
    ..xXXxxxxxxXXx
    .xXXX.xwwx.XXXx
    .xX.X..XX..X.Xx
    .x............x` },
  leech: { art: `
    .
    .
    .
    .
    .
    .
    .........hhhh
    ........hwkwkh
    ........hkRRRk
    ........hwkwkh
    ....hhh.hhhhh
    ...hhhhhhhhh
    ..hhHhHhhHh
    .hhHHhHHhH
    .HHHH.HHHH`, alt: `
    .
    .
    .
    .
    .
    .
    .
    .
    .........hhhh
    ........hwkwkh
    ........hkRRRk
    ...hhhh.hwkwkh
    ..hhHhhhhhhhh
    .hhHHhHhhHhh
    .HHH..HHHHH` },
  slime: { art: `
    .
    .
    .
    .
    .
    .
    .
    ......vvvv
    ....vvvvvvvv
    ...vwwvvvvvvv
    ..vwvvvvkvvkvv
    ..vvvvvvkvvkvv
    .vvvvvvvvvvvvVv
    .VvvvvvvvvvvVVV
    ..VVVVVVVVVVVV`, alt: `
    .
    .
    .
    .
    .
    .
    .
    .
    .
    .....vvvvvv
    ...vwwvvvvvvv
    ..vwvvvvkvvkvv
    .vvvvvvvkvvkvvv
    .VvvvvvvvvvvVVV
    .VVVVVVVVVVVVVV` },
  skeleton: { breath: 11, art: `
    .
    ....eeeeee
    ...eeeeeeee...l
    ...ekkeekke..ll
    ...ekkeekke..ll
    ...Eeeekeee..ll
    ....EekekE..ll
    ......ee....ll
    ...eeEeeEee.NNN
    ..e..eeee..eeN
    ..e.EeeeeE...N
    ..e...ee
    .....eEEe
    ....ee...ee
    ...eee...eee` },
  skeleton_archer: { breath: 11, art: `
    .
    ....TTTTT..n
    ...TTTTTTT..n
    ...TTeeeee.w.n
    ...TekkekkTw..n
    ...TEeeeeeTw..n
    ....TEkekE.w..n
    ...TTTee...w..n
    ..TTeeEeeeeeeel
    ..TT.eeee..w..n
    ..TT.EeeE..w..n
    ..T...ee...w.n
    .....eEEe..wn
    ....ee..ee.n
    ...eee..eee` },
  zombie: { breath: 11, art: `
    .
    .
    .....zzzzz
    ....NzzzzzZ
    ....zzzzYkz
    ....zzzzzzzz
    ....Zzzkkkz
    ...PPZzzzZ
    ..PPPPPPzzzzzzz
    ..PPpPPPPzzzzzz
    ..PPPPPpP...Z.z
    ...PzPPPP
    ...NNNNNN
    ...zZ..NN
    ..zzZ...zzz` },
  demon: { breath: 11, art: `
    .
    ...w.......w
    ...ww.....ww
    ....wrrrrrw
    ....rrrrrrr
    .R..rYkrrYk
    .RR.rrrrrrr
    .RRR.rwwwr
    .RRRRrrrrrr.y.y
    .R.RrrooorrRy.y
    .R..rroorrRrryy
    ....rrrrrrR..n
    ..R.RRR.RRR..n
    ..RRrr...rr..n
    ....NN...NN..n` },
  cultist: { breath: 11, art: `
    .
    ......pp
    .....pppp
    ....pppppp
    ...ppkkkkkp
    ...pkkYkkYp
    ...pkkkkkkp...l
    ...Pppkkkpp...l
    ..PPppyyypppp.l
    ..PPpppypppppsy
    ..PPpppypPP
    ..PPppypppP
    .PPpppypppPP
    .PPPppypppPPP
    .yyyyyyyyyyyy` },
};

const DS_PROJECTILES = {
  arrow_projectile: `
    .
    .
    .
    .
    .
    .r
    .rr.......ll
    ..rnnnnnnnlll
    .rr.......ll
    .r`,
  arcbolt_projectile: `
    .
    .
    .
    .
    .......CCCC
    ...C..CccccC
    .C..CCccwwccC
    ..CCCccwwwwccC
    .C..CCccwwccC
    ...C..CccccC
    .......CCCC`,
};

const DS_FLASK = `
    .
    .
    ......nnnn
    ......tnnN
    ......wllm
    .......lm
    ......wllm
    ....wwLLLLmm
    ...wwLLLLLLMm
    ...wLwLLLLLMm
    ...lLLLLLLMMm
    ...lLLLLLMMMm
    ....mMMMMMMm
    .....mmmmmm`;

const DS_SCROLL = `
    .
    .
    ..tttttttttttt
    .tNttttttttttNt
    ..tttttttttttt
    ...wwwwwwwwwE
    ...wwLLwLLLwE
    ...wwwwwwwLwE
    ...wLLLwLLwwE
    ...wwLwwwLLwE
    ...wwwwwwwwwE
    ..tttttttttttt
    .tNttttttttttNt
    ..tttttttttttt`;

const DS_ICONS = {
  sword: `
    .
    ............wl
    ...........wll
    ..........wllm
    .........wllm
    ........wllm
    .......wllm
    ...y..wllm
    ...yywllm
    ....yylm
    .....yyy
    ....Nn.yy
    ...Nn
    .yNn
    .yy`,
  greataxe: `
    .
    .......ll...t
    ......lllm.nt
    .....wlllmnn
    .....wllllnm
    .....wlllnnlm
    ......wlnnlllm
    .......nnllllm
    ......nn.llllm
    .....nn...llm
    ....nn
    ...nn
    ..Ny
    .yN`,
  dagger: `
    .
    .
    .
    ..........wl
    .........wll
    ........wllm
    .......wllm
    ......wllm
    ....yywlm
    .....yym
    ....Nnyy
    ...Nn..y
    ..yy
    ..yy`,
  longbow: `
    .
    ....tt
    .....ttt
    ....w..tt
    ....w...tn
    ....w....tn
    ....w....tn
    ....w....NNy
    ....w....NNy
    ....w....tn
    ....w....tn
    ....w...tn
    ....w..tn
    .....tnn
    ....nn`,
  crossbow: `
    .
    .......lll
    ..ttttttttttt
    .tt...wnn...tt
    .t....wnn....t
    ..w...tnn...w
    ...w..tnn..w
    ....w.tnn.w
    .....wtnnw
    ......tnn
    ....lltnn
    .....ltnn
    ......tNN
    ......NNN`,
  staff: `
    .
    ..........yccy
    .........ycwcCy
    .........ycccCy
    ..........CCCy
    ..........tyy
    .........tn
    ........tn
    .......tn
    ......yy
    .....tn
    ....tn
    ...tn
    ..tn
    ..y`,
  wand: `
    .
    ............w
    ..........w.Y.w
    ...........YwY
    .........wYwwwY
    ...........YwY
    ..........yyY.w
    .........PP
    ........PP
    .......PP
    ......yy
    .....Nn
    ....Nn
    ...yy`,
  shield: `
    .
    ..llllllllllll
    ..lbbbbyybbbBm
    ..lbbbbyybbbBm
    ..lbbbbyybbbBm
    ..lyyyyyyyyyym
    ..lbbbbyybbbBm
    ..lbbbbyybbbBm
    ...lbbbyybbBm
    ...lbbbyybbBm
    ....lbbyybBm
    .....lbyyBm
    ......mmmm`,
  orb: `
    .
    .
    ......pppp
    ....ppccpppp
    ...pcwwcppppp
    ...pcwcpppppPP
    ...pccpppppqPP
    ...pppppppqqPP
    ...ppppppqqpPP
    ....ppppppPPP
    .....PPPPPP
    ....yyyyyyyy
    .....yNyyNy
    ....yyyyyyyy`,
  helmet: `
    .
    .......rr
    ......rrrR
    .....lllllm
    ....llllllmm
    ...wllllllmmm
    ...llllllllmm
    ...yyyyyyyyyy
    ...llkkkkkkmm
    ...llmmllmmmm
    ...lm..lm..mm
    ...lm..lm..mm
    ...mm......md`,
  hood: `
    .
    .......gg
    .....gggggg
    ....ggggggggg
    ...gggGGGGggg
    ...ggGkkkkGggG
    ...ggGkkkkkGgG
    ...gGkkkkkkGgG
    ...gGkkkkkkGgG
    ...ggGkkkkGggG
    ..gggyGGGGyggG
    ..ggggyyyygGGG
    .GGGGGGGGGGGGG`,
  crown: `
    .
    .
    .
    ..y....yy....y
    ..Yy...Yy...yY
    ..yy..yyyy..yy
    ..yyy.yyyy.yyy
    ..yyyyyyyyyyyy
    ..yrryyccyyrry
    ..yrryyCCyyrry
    ..yyyyyyyyyyyy
    ..nnnnnnnnnnnn`,
  plate_armor: `
    .
    ..wll......llm
    .wllll....llllm
    .lllllyyyylllmm
    .mm.llllllll.mm
    ....wllllllm
    ....wlllyllm
    ....wllyyylm
    ....wlllyllm
    ....lllllllm
    ....mmmmmmmm
    ....lllyylll
    ...llllmmllll
    ...mmm....mmm`,
  leather_armor: `
    .
    ....tt....tt
    ..tttnn..nntnn
    .ttttnnwwnnttnn
    .tt.tttwwtnn.nn
    ....tttnwtnn
    ....ttwtttnn
    ....tttwttnn
    ....ttwtttnn
    ....NNNyyNNN
    ....tttttnnn
    ...ttttttnnnn
    ...nnnNNNNNNN`,
  robe: `
    .
    .....yy..yy
    ....ppyyyypP
    ...pppyccyppP
    ..ppppyyyypppP
    .pppPppyypPpppP
    .yy.PppyypP.yy
    ....pppyypPP
    ....yyyyyyyy
    ....pppyypPP
    ...ppppyypPPP
    ...ppppyypPPP
    ..pppppyypPPPP
    ..yyyyyyyyyyyy`,
  greaves: `
    .
    .
    ...nnnnnnnnnn
    ...nnnyyyynnn
    ...wlllllllmm
    ...wllllmllmm
    ...wlllm.llmm
    ...wllm..llmm
    ..yyyym..yyyym
    ..ywwym..ywwym
    ...wlm....lmm
    ...wlm....lmm
    ..wllm....llmm
    ..mmmm....mmmm`,
  boots: `
    .
    .
    ..yyyy..yyyy
    ..ttnn..ttnn
    ..tnnn..tnnn
    ..tnnn..tnnn
    ..tnnn..tnnn
    ..tnnn..tnnn
    ..tnnnn.tnnnn
    ..tnnnnntnnnnnn
    ..tnnnnntnnnnnn
    ..NNNNNNNNNNNNN
    ..kkk.kkkkk.kkk`,
  ring: `
    .
    .
    ......rrr
    .....rqrrR
    ......rrR
    .....yyyyy
    ....Yy...yy
    ...Yy.....yy
    ...Y.......y
    ...y.......y
    ...yy.....yn
    ....yy...yn
    .....yyyyn`,
  amulet: `
    .
    ..y..........y
    ..y..........y
    ...y........y
    ...y........y
    ....y......y
    .....y....y
    ......yyyy
    .....yyccyy
    ....yycwcCyy
    ....yycccCyy
    .....yCCCCy
    ......yyyy
    .......yy`,
  bomb: `
    .
    ...........Y.o
    ............Y
    ..........ttoYo
    .........t
    ......ddmm
    ....dddmmmdd
    ...ddllddddkk
    ...dlldddddkk
    ...dlddddddkk
    ...ddddddddkk
    ...ddddddrkkk
    ....ddddrrkk
    ......kkkk`,
  recall: `
    .
    ......nnnn
    ......tnnN
    ......yyyy
    .......lm
    ......lccm
    ....llccccmm
    ...lccwwwwccm
    ...lcwccccwcm
    ..lccwcwwcwccm
    ..lCCwcCCwwCCm
    ...CCCwCCCCCm
    ...mCCCwwwCCm
    ....mmCCCCmm
    ......mmmm`,
  unknown: `
    .
    .
    .....t....t
    ......tttt
    ......yyyy
    .....ttttnn
    ....tttttnnn
    ...tttyytnnnn
    ...ttyttynnnN
    ...tttttynnnN
    ...ttttytnnNN
    ...tttttnnnNN
    ...ttttytnNNN
    ....NNNNNNNN`,
};

// recolors of a shared shape: [base art, { from: to }]
const DS_VARIANTS = {
  rusty_sword: ['sword', { w: 'e', l: 't', m: 'n', y: 'm' }],
  training_bow: ['longbow', { t: 'e', n: 'E', y: 'r', N: 'R' }],
  apprentice_wand: ['wand', { w: 'c', Y: 'C', P: 'n', y: 'm' }],
  potion_minor: [DS_FLASK, { L: 'r', M: 'R' }],
  potion_major: [DS_FLASK, { L: 'r', M: 'R', n: 'y', t: 'Y', N: 'y', w: 'Y', m: 'y', l: 'y' }],
  potion_speed: [DS_FLASK, { L: 'Y', M: 'o' }],
  potion_invisibility: [DS_FLASK, { L: 'c', M: 'b', n: 'd', t: 'm', N: 'd' }],
  potion_unknown: [DS_FLASK, { L: 'v', M: 'V' }],
  scroll_mapping: [DS_SCROLL, { L: 'G' }],
  scroll_teleport: [DS_SCROLL, { L: 'p', t: 'm', N: 'P' }],
};

// ---- bosses: built from shaded shapes, b is the 1px idle bob ----

function dsRect(c, x, y, w, h, color) {
  c.fillStyle = DS_PAL[color] || color;
  c.fillRect(x, y, w, h);
}

// ellipse lit from the top left, ringed so overlapping parts stay readable
function dsBlob(c, cx, cy, rx, ry, light, base, shade, ring = true) {
  const inside = (x, y, gx, gy) => ((x - cx) / gx) ** 2 + ((y - cy) / gy) ** 2 <= 1;
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) {
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      if (x < 1 || y < 1 || x > 30 || y > 30) continue;
      if (inside(x, y, rx, ry)) {
        const lit = (x - cx) / rx + (y - cy) / ry;
        dsRect(c, x, y, 1, 1, lit < -0.7 ? light : lit > 0.55 ? shade : base);
      } else if (ring && inside(x, y, rx + 1, ry + 1)) dsRect(c, x, y, 1, 1, 'k');
    }
  }
}

// thick polyline through [x, y] points
function dsLine(c, color, width, ...points) {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      dsRect(c, Math.round(x0 + (x1 - x0) * s / steps), Math.round(y0 + (y1 - y0) * s / steps), width, width, color);
    }
  }
}

const DS_BOSSES = {
  boss_brood_mother(c, b) {
    // far legs arch high and come back down, so they never read as antennae
    dsLine(c, 'h', 1, [12, 16], [7, 7 + b], [3, 6 + b], [1, 14]);
    dsLine(c, 'h', 1, [15, 15], [14, 5 + b], [10, 2 + b], [7, 4]);
    dsLine(c, 'h', 1, [21, 16], [22, 7 + b], [26, 4 + b], [29, 11]);
    dsBlob(c, 10.5, 16 + b, 9, 8.5, 'h', 'H', '#54213f');
    for (const [x, y] of [[6, 11], [12, 10], [4, 17], [10, 15], [14, 19], [8, 21]]) {
      dsRect(c, x, y + b, 3, 3, '#c6d878');
      dsRect(c, x, y + b, 2, 1, 'w');
      dsRect(c, x + 2, y + 2 + b, 1, 1, 'Z');
    }
    dsBlob(c, 22.5, 20 + b, 6.8, 6, 'q', 'h', 'H');
    // a cluster of red eyes on a dark face
    dsRect(c, 20, 17 + b, 9, 5, 'k');
    for (const [x, y, n] of [[21, 18, 2], [26, 18, 2], [24, 17, 1], [21, 21, 1], [24, 20, 1], [27, 21, 1]]) {
      dsRect(c, x, y + b, n, n, '#ff5a48');
      dsRect(c, x, y + b, 1, 1, 'Y');
    }
    dsLine(c, 'w', 2, [21, 24 + b], [22, 27 + b]);
    dsLine(c, 'w', 2, [26, 24 + b], [25, 27 + b]);
    dsLine(c, 'x', 2, [12, 22], [6, 22 + b], [2, 29]);
    dsLine(c, 'x', 2, [15, 23], [11, 25 + b], [10, 29]);
    dsLine(c, 'x', 2, [18, 24], [17, 29]);
    dsLine(c, 'x', 2, [27, 22], [29, 24 + b], [29, 29]);
  },
  boss_rat_king(c, b) {
    dsLine(c, 'q', 2, [8, 27], [3, 27], [2, 22], [3, 18 - b], [6, 17 - b]);
    // cape, body, belly
    dsBlob(c, 12, 20 + b, 8, 9 - b, 'r', 'R', '#5e1f2c');
    dsBlob(c, 16, 21 + b, 6.5, 8 - b, 'a', 'A', '#584c4c');
    dsBlob(c, 18, 22 + b, 3.6, 5.5, 'w', 'E', 'a');
    dsLine(c, 'w', 1, [10, 14 + b], [21, 15 + b]);
    for (let x = 10; x <= 20; x += 3) dsRect(c, x, 14 + b, 1, 2, 'k');
    // head with long snout
    dsBlob(c, 15.5, 7 + b, 3, 3, 'q', 'q', 'h');
    dsBlob(c, 19, 11 + b, 5.5, 4.8, 'a', 'a', 'A');
    dsBlob(c, 25, 13 + b, 4, 2.6, 'a', 'a', 'A', false);
    dsRect(c, 28, 11 + b, 2, 2, 'q');
    dsRect(c, 21, 9 + b, 3, 2, 'Y');
    dsRect(c, 22, 10 + b, 2, 1, 'r');
    dsRect(c, 25, 15 + b, 1, 2, 'w');
    dsRect(c, 27, 15 + b, 1, 2, 'w');
    // crown
    dsRect(c, 15, 4 + b, 10, 3, 'y');
    for (const x of [15, 19, 23]) dsRect(c, x, 1 + b, 2, 3, 'y');
    dsRect(c, 15, 4 + b, 8, 1, 'Y');
    dsRect(c, 19, 5 + b, 2, 1, 'C');
    // scepter and paws
    dsLine(c, 'n', 2, [26, 17 + b], [26, 28]);
    dsBlob(c, 26.5, 17 + b, 2.2, 2.2, 'c', 'C', 'b');
    dsBlob(c, 23.5, 22 + b, 2.4, 1.8, 'q', 'q', 'h');
    dsRect(c, 11, 28, 5, 2, 'q');
    dsRect(c, 18, 28, 5, 2, 'q');
  },
  boss_bone_lord(c, b) {
    // tattered cloak
    dsBlob(c, 13, 19 + b, 9.5, 10 - b, 'p', 'P', '#3d2654');
    for (const x of [5, 9, 13, 17]) dsRect(c, x, 27, 3, 3 + (x % 2 ? 0 : 1) - (x === 13 ? 1 : 0), 'P');
    // legs, spine and ribs
    dsLine(c, 'e', 2, [13, 23], [11, 29]);
    dsLine(c, 'e', 2, [18, 23], [20, 29]);
    dsRect(c, 9, 29, 4, 2, 'e');
    dsRect(c, 20, 29, 4, 2, 'e');
    dsRect(c, 11, 14 + b, 10, 10, 'k');
    dsRect(c, 15, 14 + b, 2, 10, 'E');
    for (const y of [15, 18, 21]) {
      dsRect(c, 12, y + b, 8, 1, 'e');
      dsRect(c, 12, y + 1 + b, 2, 1, 'E');
    }
    dsRect(c, 13, 23 + b, 6, 2, 'e');
    // pauldrons and arms
    dsBlob(c, 9, 14 + b, 3.4, 2.8, 'w', 'e', 'E');
    dsBlob(c, 22, 14 + b, 3.4, 2.8, 'w', 'e', 'E');
    dsLine(c, 'e', 2, [8, 17 + b], [6, 22 + b], [7, 24 + b]);
    dsLine(c, 'e', 2, [22, 17 + b], [24, 20 + b], [26, 20 + b]);
    // horned skull with cold eyes
    dsLine(c, 'E', 2, [12, 6 + b], [8, 4 + b], [8, 1 + b]);
    dsLine(c, 'E', 2, [19, 6 + b], [23, 4 + b], [23, 1 + b]);
    dsBlob(c, 16, 8 + b, 5.2, 4.8, 'w', 'e', 'E');
    dsRect(c, 13, 7 + b, 3, 3, 'k');
    dsRect(c, 18, 7 + b, 3, 3, 'k');
    dsRect(c, 14, 8 + b, 2, 1, 'c');
    dsRect(c, 19, 8 + b, 2, 1, 'c');
    dsRect(c, 17, 10 + b, 1, 1, 'k');
    for (const x of [14, 16, 18]) dsRect(c, x, 12 + b, 1, 1, 'k');
    dsRect(c, 13, 3 + b, 7, 1, 'y');
    for (const x of [13, 16, 19]) dsRect(c, x, 1 + b, 1, 2, 'y');
    // greatsword
    dsLine(c, 'l', 2, [27, 2 + b], [27, 17 + b]);
    dsLine(c, 'm', 1, [28, 3 + b], [28, 17 + b]);
    dsRect(c, 24, 18 + b, 7, 2, 'y');
    dsRect(c, 27, 20 + b, 2, 4, 'n');
    dsRect(c, 26, 19 + b, 2, 3, 'e');
  },
  boss_tyrant(c, b) {
    // floating shards
    for (const [x, y] of [[2, 6], [28, 4], [2, 21], [28, 20]]) {
      dsRect(c, x, y + 1 - b, 2, 3, '#e070e8');
      dsRect(c, x, y + 1 - b, 1, 1, 'w');
    }
    dsBlob(c, 16, 21 + b, 9, 8.5 - b, 'P', '#43306a', '#2c2048');
    for (const x of [9, 18]) {
      dsRect(c, x, 27, 5, 4, '#7a68c0');
      dsRect(c, x, 27, 5, 1, 'k');
      dsRect(c, x, 28, 1, 3, '#b4a2f4');
      dsRect(c, x + (x < 16 ? -1 : 5), 30, 1, 1, '#b4a2f4');
    }
    dsBlob(c, 16, 17 + b, 6.5, 7, '#b4a2f4', '#7a68c0', '#54448c');
    // glowing core
    dsBlob(c, 16, 18 + b, 2.6, 3, 'w', '#f08cf0', '#b040c0');
    // shoulders, fists
    for (const x of [7.5, 24.5]) {
      dsBlob(c, x, 13 + b, 4.4, 3.6, '#c8b8ff', '#8a76d0', '#54448c');
      dsLine(c, 'l', 2, [Math.round(x) - 1, 9 + b], [Math.round(x < 16 ? 3 : 28), 6 + b]);
      dsBlob(c, x, 22 + b, 2.8, 2.8, '#b4a2f4', '#7a68c0', '#54448c');
    }
    // horned helm
    dsLine(c, 'e', 2, [12, 7 + b], [8, 5 + b], [9, 1 + b]);
    dsLine(c, 'e', 2, [19, 7 + b], [23, 5 + b], [22, 1 + b]);
    dsBlob(c, 16, 8.5 + b, 5, 4.8, '#b4a2f4', '#7a68c0', '#54448c');
    dsRect(c, 13, 8 + b, 8, 3, 'k');
    dsRect(c, 14, 9 + b, 2, 1, 'c');
    dsRect(c, 18, 9 + b, 2, 1, 'c');
    dsRect(c, 16, 4 + b, 1, 4, '#f08cf0');
  },
};

// expands a pixel map into runs of one color
function dsPaint(c, art, swap = {}) {
  art.trim().split('\n').forEach((line, y) => {
    const row = line.trim();
    for (let x = 0, end = 0; x < row.length; x = end) {
      for (end = x + 1; row[end] === row[x]; end++);
      if (row[x] !== '.') dsRect(c, x, y, end - x, 1, swap[row[x]] || row[x]);
    }
  });
}

// the rows above the cut sink by one, everything below stays planted
function dsBreath(art, cut) {
  const rows = art.trim().split('\n').map(r => r.trim());
  rows.splice(cut, 1);
  return ['.', ...rows].join('\n');
}

// scratch draw, then a 1px dark ring like the town sprites
function dsOutlined(createCanvas, size, draw) {
  const art = createCanvas(size, size);
  draw(art.getContext('2d'));
  const ring = createCanvas(size, size);
  const r = ring.getContext('2d');
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) r.drawImage(art, dx, dy);
  r.globalCompositeOperation = 'source-in';
  r.fillStyle = TOWN_ART.outline;
  r.fillRect(0, 0, size, size);
  const out = createCanvas(size, size);
  const o = out.getContext('2d');
  o.drawImage(ring, 0, 0);
  o.drawImage(art, 0, 0);
  return out;
}

export function buildDungeonSprites(createCanvas) {
  const out = {};
  if (typeof createCanvas !== 'function') return out;
  const make = (key, size, draw) => { out[key] = dsOutlined(createCanvas, size, draw); };
  for (const [key, def] of Object.entries(DS_CHARS)) {
    make(`${key}_0`, 16, c => dsPaint(c, def.art));
    make(`${key}_1`, 16, c => dsPaint(c, def.alt || dsBreath(def.art, def.breath)));
  }
  for (const [key, draw] of Object.entries(DS_BOSSES)) {
    for (let f = 0; f < 2; f++) make(`${key}_${f}`, 32, c => draw(c, f));
  }
  for (const [key, art] of Object.entries(DS_PROJECTILES)) make(key, 16, c => dsPaint(c, art));
  for (const [key, art] of Object.entries(DS_ICONS)) make(`item_${key}`, 16, c => dsPaint(c, art));
  for (const [key, [base, swap]] of Object.entries(DS_VARIANTS)) {
    make(`item_${key}`, 16, c => dsPaint(c, DS_ICONS[base] || base, swap));
  }
  return out;
}

// ---- which icon an item gets ----

// longest names first, so "rusty sword" wins over "sword"
const DS_GEAR = [
  'apprentice_wand', 'leather_armor', 'training_bow', 'plate_armor', 'rusty_sword', 'greataxe',
  'crossbow', 'longbow', 'greaves', 'dagger', 'shield', 'helmet', 'amulet', 'sword', 'staff',
  'crown', 'boots', 'wand', 'hood', 'robe', 'ring', 'orb',
];

const DS_EFFECTS = {
  reveal_map: 'scroll_mapping', aoe_damage: 'bomb', speed_boost: 'potion_speed',
  invisibility: 'potion_invisibility', teleport: 'scroll_teleport', recall: 'recall',
};

const DS_SLOTS = {
  leftHand: 'sword', rightHand: 'shield', head: 'helmet', torso: 'leather_armor', legs: 'boots',
  accessory1: 'ring', accessory2: 'amulet',
};

const DS_TYPES = { weapon: 'sword', armor: 'leather_armor', accessory: 'ring' };

export function getItemSpriteKey(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  if (item.type === 'consumable' || item.sprite === 'consumable') {
    if (item.effect === 'heal') return item.magnitude >= 0.5 ? 'item_potion_major' : 'item_potion_minor';
    return `item_${Object.hasOwn(DS_EFFECTS, item.effect) ? DS_EFFECTS[item.effect] : 'potion_unknown'}`;
  }
  if (DS_GEAR.includes(item.sprite)) return `item_${item.sprite}`;
  // older or hand-made items may carry only a name
  const name = typeof item.name === 'string' ? item.name.toLowerCase() : '';
  const named = DS_GEAR.find(g => new RegExp(`\\b${g.replace('_', ' ')}\\b`).test(name));
  if (named) return `item_${named}`;
  if (Object.hasOwn(DS_SLOTS, item.slot)) return `item_${DS_SLOTS[item.slot]}`;
  return Object.hasOwn(DS_TYPES, item.type) ? `item_${DS_TYPES[item.type]}` : null;
}
