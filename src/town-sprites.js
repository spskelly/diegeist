import { BUILDING_DEFS } from './town-data.js';

// one palette, light from the top left: lit faces left/top, shade right/bottom
export const TOWN_ART = {
  outline: '#1f1822',
  grass: '#55803d', grassDark: '#48703a', grassLight: '#649145', grassTip: '#7ca650',
  dirt: '#b59a6a', dirtDark: '#98804f', dirtLight: '#cbb385',
  cobble: '#a39b8c', cobbleDark: '#7e776d', cobbleLight: '#bdb5a3',
  water: '#2f6a95', waterDeep: '#285b86', waterLight: '#4d90b4', foam: '#a9d3dd',
  bank: '#8a6d45', bankDark: '#5d4a33',
  stone: '#8f8c95', stoneDark: '#65626f', stoneLight: '#b4b1b8', stoneDeep: '#46434f',
  wood: '#8d5c37', woodDark: '#64402a', woodLight: '#b07c4b',
  plaster: '#dfcfa8', plasterDark: '#b9a47c',
  glass: '#35506e', glassLight: '#7fb0c8', warm: '#ffd06a', fire: '#ff8a2a', fireHot: '#ffe27a',
  iron: '#4a4a58', gold: '#e6bc4a', crystal: '#8fe6f0', magic: '#b58cff',
};

const TS_ROOFS = {
  red: ['#a9493d', '#7e3238', '#c96a4b'],
  slate: ['#516089', '#3a4469', '#7081ac'],
  thatch: ['#c99b47', '#9c7332', '#e5bd62'],
  green: ['#4f7f5b', '#365c48', '#6da072'],
  brown: ['#8a5a3c', '#66402f', '#ab754c'],
  purple: ['#6f4e86', '#503763', '#9170a8'],
  teal: ['#3f7d82', '#2d5a66', '#5fa2a0'],
};

export function tsRect(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

// cheap deterministic noise so scenery never shimmers between redraws
export function tsHash(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 1274126177) | 0;
  h = (h ^ (h >>> 13)) * 1103515245;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// draws into a scratch canvas, then rings it with a 1px dark outline
function tsSprite(createCanvas, w, h, draw, meta = {}) {
  const art = createCanvas(w, h);
  draw(art.getContext('2d'), meta);
  const sil = createCanvas(w, h);
  const s = sil.getContext('2d');
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) s.drawImage(art, dx, dy);
  s.globalCompositeOperation = 'source-in';
  tsRect(s, 0, 0, w, h, TOWN_ART.outline);
  const out = createCanvas(w, h);
  const o = out.getContext('2d');
  o.drawImage(sil, 0, 0);
  o.drawImage(art, 0, 0);
  out.townMeta = { lights: meta.lights || [], smoke: meta.smoke || [] };
  return out;
}

// pitched roof seen from the front: narrow ridge, wide eaves, shingle courses
function tsRoof(c, x, y, w, h, roof, inset = 6) {
  const [base, dark, light] = TS_ROOFS[roof];
  for (let i = 0; i < h; i++) {
    const cut = Math.round(inset * (1 - i / Math.max(1, h - 1)));
    const left = x + cut;
    const width = w - cut * 2;
    tsRect(c, left, y + i, width, 1, i % 4 === 3 ? dark : base);
    if (i % 4 !== 3) {
      tsRect(c, left, y + i, Math.floor(width * 0.35), 1, light);
      for (let sx = left + ((Math.floor(i / 4) % 2) * 3) + 2; sx < left + width - 1; sx += 6) {
        tsRect(c, sx, y + i, 1, 1, dark);
      }
    }
    tsRect(c, left + width - 2, y + i, 2, 1, dark);
  }
  tsRect(c, x + inset, y, w - inset * 2, 1, light);
  tsRect(c, x, y + h - 1, w, 1, dark);
}

function tsStoneWall(c, x, y, w, h) {
  tsRect(c, x, y, w, h, TOWN_ART.stone);
  for (let row = 0; row * 4 < h; row++) {
    const ry = y + row * 4;
    tsRect(c, x, ry + 3, w, 1, TOWN_ART.stoneDark);
    for (let bx = x + (row % 2 ? 3 : 7); bx < x + w; bx += 8) {
      tsRect(c, bx, ry, 1, Math.min(3, y + h - ry), TOWN_ART.stoneDark);
      tsRect(c, bx + 1, ry, Math.min(3, x + w - bx - 1), 1, TOWN_ART.stoneLight);
    }
  }
  tsRect(c, x + w - 3, y, 3, h, 'rgba(30,20,40,0.28)');
  tsRect(c, x, y, w, 2, 'rgba(30,20,40,0.35)');
}

function tsPlankWall(c, x, y, w, h) {
  tsRect(c, x, y, w, h, TOWN_ART.wood);
  for (let px = x + 3; px < x + w; px += 4) tsRect(c, px, y, 1, h, TOWN_ART.woodDark);
  tsRect(c, x, y, 2, h, TOWN_ART.woodLight);
  tsRect(c, x + w - 3, y, 3, h, 'rgba(30,20,40,0.28)');
  tsRect(c, x, y, w, 2, 'rgba(30,20,40,0.35)');
}

// half-timbered plaster
function tsTimberWall(c, x, y, w, h) {
  tsRect(c, x, y, w, h, TOWN_ART.plaster);
  tsRect(c, x + w - 4, y, 4, h, TOWN_ART.plasterDark);
  tsRect(c, x, y, w, 2, TOWN_ART.woodDark);
  tsRect(c, x, y + h - 2, w, 2, TOWN_ART.woodDark);
  for (const px of [x, x + Math.floor(w * 0.3), x + Math.floor(w * 0.68), x + w - 2]) {
    tsRect(c, px, y, 2, h, TOWN_ART.woodDark);
  }
}

function tsDoor(c, x, y, w, h, color = TOWN_ART.woodDark) {
  tsRect(c, x - 1, y, w + 2, h, TOWN_ART.outline);
  tsRect(c, x, y + 1, w, h - 1, color);
  tsRect(c, x + Math.floor(w / 2), y + 1, 1, h - 1, TOWN_ART.outline);
  tsRect(c, x, y + 1, 1, h - 1, TOWN_ART.woodLight);
  tsRect(c, x + w - 2, y + Math.floor(h / 2), 1, 1, TOWN_ART.gold);
}

function tsWindow(c, meta, x, y, w = 6, h = 6, glass = TOWN_ART.glass) {
  tsRect(c, x - 1, y - 1, w + 2, h + 2, TOWN_ART.woodDark);
  tsRect(c, x, y, w, h, glass);
  tsRect(c, x, y, 2, 2, TOWN_ART.glassLight);
  tsRect(c, x + Math.floor(w / 2), y, 1, h, TOWN_ART.woodDark);
  tsRect(c, x - 1, y + h + 1, w + 2, 1, TOWN_ART.woodLight);
  meta.lights.push({ x: x + w / 2, y: y + h / 2, r: 9 });
}

function tsChimney(c, meta, x, y, w, h) {
  tsRect(c, x, y, w, h, TOWN_ART.stoneDark);
  tsRect(c, x, y, 2, h, TOWN_ART.stone);
  for (let ry = y + 4; ry < y + h; ry += 4) tsRect(c, x, ry, w, 1, TOWN_ART.stoneDeep);
  tsRect(c, x - 1, y, w + 2, 2, TOWN_ART.stoneLight);
  meta.smoke.push({ x: x + w / 2, y });
}

function tsFlag(c, x, y, h, color) {
  tsRect(c, x, y, 1, h, TOWN_ART.woodDark);
  tsRect(c, x + 1, y, 6, 4, color);
  tsRect(c, x + 7, y + 1, 1, 2, color);
  tsRect(c, x + 1, y, 6, 1, 'rgba(255,255,255,0.35)');
}

function tsBase(c, x, y, w) {
  tsRect(c, x, y, w, 2, TOWN_ART.stoneDeep);
  tsRect(c, x, y, w, 1, TOWN_ART.stoneDark);
}

// ---- buildings, one painter per type. canvas is w*16 by (h+1)*16 ----

function tsDrawFarm(c, meta, level) {
  // tilled field fills the footprint, the barn sits at the back
  tsRect(c, 1, 34, 46, 29, '#7a5532');
  for (let y = 36; y < 62; y += 5) {
    tsRect(c, 2, y, 44, 2, '#5f3f26');
    tsRect(c, 2, y + 2, 44, 1, '#93693e');
  }
  for (let y = 37; y < 61; y += 5) {
    for (let x = 3; x < 45; x += 4) {
      if (x > 16 && x < 31) continue;
      const tall = level === 1 ? 2 : level === 2 ? 4 : 5;
      const gold = level === 3 || (level === 2 && x > 24);
      tsRect(c, x, y + 2 - tall, 2, tall, gold ? '#d9b23f' : '#6fae3f');
      tsRect(c, x, y + 2 - tall, 1, 1, gold ? '#ffe08a' : '#a8d96a');
    }
  }
  tsRect(c, 19, 34, 10, 29, TOWN_ART.dirt);
  tsRect(c, 19, 34, 2, 29, TOWN_ART.dirtLight);
  tsRect(c, 27, 34, 2, 29, TOWN_ART.dirtDark);
  const barn = level === 1 ? [12, 20, 24, 'thatch'] : level === 2 ? [8, 16, 32, 'thatch'] : [3, 9, 32, 'red'];
  const [bx, by, bw, roof] = barn;
  if (level === 3) {
    // silo
    tsRect(c, 34, 12, 12, 30, TOWN_ART.stoneLight);
    tsRect(c, 42, 12, 4, 30, TOWN_ART.stoneDark);
    for (let y = 18; y < 42; y += 7) tsRect(c, 34, y, 12, 1, TOWN_ART.stoneDeep);
    tsRoof(c, 33, 3, 14, 10, 'slate', 5);
  }
  if (level === 3) tsPlankWall(c, bx + 2, by + 17, bw - 4, 16);
  else tsTimberWall(c, bx + 2, by + 15, bw - 4, 42 - by - 15);
  tsRoof(c, bx, by, bw, level === 3 ? 18 : 16, roof, 9);
  tsDoor(c, 20, 30, 8, 12);
  if (level >= 2) {
    tsWindow(c, meta, bx + 5, 33, 4, 4);
    // scarecrow
    tsRect(c, 39, 46, 1, 11, TOWN_ART.woodDark);
    tsRect(c, 35, 49, 9, 1, TOWN_ART.woodDark);
    tsRect(c, 37, 49, 5, 4, '#a9493d');
    tsRect(c, 38, 45, 3, 3, '#e8c48a');
    tsRect(c, 36, 44, 7, 1, TOWN_ART.gold);
    tsRect(c, 38, 43, 3, 1, TOWN_ART.gold);
  }
  if (level === 3) {
    for (const [px, py] of [[4, 55], [10, 58], [7, 50]]) {
      tsRect(c, px, py, 5, 4, '#e07b28');
      tsRect(c, px, py, 2, 2, '#ffac4a');
      tsRect(c, px + 2, py - 1, 1, 1, '#4f7a2a');
    }
    tsWindow(c, meta, 22, 17, 4, 4);
  }
  // front rail with a gap for the path
  for (const [from, to] of [[1, 18], [30, 47]]) {
    tsRect(c, from, 59, to - from, 1, TOWN_ART.woodLight);
    for (let x = from; x < to; x += 5) tsRect(c, x, 57, 2, 6, TOWN_ART.wood);
  }
}

function tsDrawForge(c, meta, level) {
  const top = level === 1 ? 17 : level === 2 ? 12 : 8;
  tsChimney(c, meta, 36, level === 1 ? 10 : level === 2 ? 4 : 1, 8, 26);
  if (level === 3) tsChimney(c, meta, 4, 3, 6, 18);
  tsStoneWall(c, 3, top + 14, 42, 46 - top - 14);
  tsRoof(c, 1, top, level === 1 ? 40 : 46, 16, level === 1 ? 'brown' : 'slate', 7);
  // open hearth
  tsRect(c, 5, 33, 13, 12, TOWN_ART.outline);
  tsRect(c, 6, 34, 11, 11, '#3a1d1a');
  tsRect(c, 7, 40, 9, 5, TOWN_ART.fire);
  tsRect(c, 9, 38, 4, 5, TOWN_ART.fire);
  tsRect(c, 10, 41, 3, 4, TOWN_ART.fireHot);
  tsRect(c, 8, 43, 7, 2, TOWN_ART.fireHot);
  meta.lights.push({ x: 11.5, y: 41, r: 20, color: 'fire', always: true });
  tsDoor(c, 21, 33, 7, 13);
  // anvil
  tsRect(c, 32, 39, 12, 3, TOWN_ART.iron);
  tsRect(c, 32, 39, 12, 1, TOWN_ART.stoneLight);
  tsRect(c, 30, 40, 3, 1, TOWN_ART.iron);
  tsRect(c, 36, 42, 4, 3, TOWN_ART.iron);
  tsRect(c, 34, 45, 8, 2, TOWN_ART.woodDark);
  if (level >= 2) {
    tsRect(c, 19, 27, 11, 5, TOWN_ART.woodDark);
    tsRect(c, 21, 28, 5, 2, TOWN_ART.stoneLight);
    tsRect(c, 25, 29, 3, 2, TOWN_ART.woodLight);
  }
  if (level === 3) {
    tsRect(c, 31, 26, 6, 10, '#a9493d');
    tsRect(c, 32, 28, 4, 2, TOWN_ART.gold);
    tsRect(c, 33, 36, 2, 2, '#a9493d');
  }
  tsBase(c, 2, 45, level === 1 ? 26 : 29);
}

function tsDrawWatchtower(c, meta, level) {
  if (level === 1) {
    // timber platform on stilts
    for (const x of [5, 24]) tsRect(c, x, 24, 3, 23, TOWN_ART.wood);
    for (let i = 0; i < 16; i++) {
      tsRect(c, 8 + i, 29 + i, 1, 2, TOWN_ART.woodDark);
      tsRect(c, 23 - i, 29 + i, 1, 2, TOWN_ART.woodDark);
    }
    tsPlankWall(c, 3, 19, 26, 9);
    tsRect(c, 2, 27, 28, 2, TOWN_ART.woodDark);
    tsRect(c, 5, 12, 2, 7, TOWN_ART.woodDark);
    tsRect(c, 25, 12, 2, 7, TOWN_ART.woodDark);
    tsRoof(c, 2, 5, 28, 9, 'thatch', 10);
    tsRect(c, 9, 36, 6, 11, TOWN_ART.woodLight);
    for (let y = 37; y < 47; y += 3) tsRect(c, 10, y, 4, 1, TOWN_ART.woodDark);
    return;
  }
  const full = level === 3;
  tsStoneWall(c, 5, full ? 17 : 24, 22, full ? 29 : 22);
  const deck = full ? 13 : 19;
  tsRect(c, 2, deck, 28, 6, TOWN_ART.stoneLight);
  tsRect(c, 2, deck + 5, 28, 1, TOWN_ART.stoneDeep);
  tsRect(c, 24, deck, 6, 6, TOWN_ART.stone);
  if (full) {
    for (let x = 2; x < 30; x += 6) tsRect(c, x, deck - 3, 4, 3, TOWN_ART.stoneLight);
    tsRoof(c, 6, 3, 20, 10, 'slate', 9);
    tsFlag(c, 16, 0, 5, '#c94f45');
    tsWindow(c, meta, 13, 23, 5, 6, TOWN_ART.warm);
  } else {
    for (const x of [5, 25]) tsRect(c, x, 12, 2, 7, TOWN_ART.woodDark);
    tsRoof(c, 2, 4, 28, 10, 'brown', 10);
  }
  tsWindow(c, meta, 20, 32, 4, 5);
  tsDoor(c, 6, 35, 6, 11);
  tsBase(c, 4, 45, 24);
}

function tsDrawApothecary(c, meta, level) {
  const top = level === 1 ? 16 : level === 2 ? 11 : 9;
  if (level >= 2) {
    tsChimney(c, meta, 23, level === 2 ? 6 : 3, 6, 18);
    meta.smoke[meta.smoke.length - 1].color = 'magic';
  }
  tsTimberWall(c, 3, top + 14, 26, 46 - top - 14);
  tsRoof(c, 0, top, 32, 16, 'green', 10);
  if (level === 3) {
    // glass cupola
    tsRect(c, 8, 7, 12, 8, TOWN_ART.woodDark);
    tsRect(c, 9, 8, 10, 6, '#7de3c4');
    tsRect(c, 13, 8, 1, 6, TOWN_ART.woodDark);
    tsRect(c, 9, 8, 3, 2, '#d8fff0');
    tsRoof(c, 6, 1, 16, 7, 'green', 7);
    meta.lights.push({ x: 14, y: 11, r: 14, color: 'magic', always: true });
  }
  tsDoor(c, 5, 34, 6, 12);
  tsWindow(c, meta, 19, 34, 7, 5);
  // flask sign over the door
  tsRect(c, 5, top + 16, 7, 6, TOWN_ART.woodDark);
  tsRect(c, 8, top + 17, 1, 2, '#d8fff0');
  tsRect(c, 7, top + 19, 3, 2, '#c96ad8');
  // herb box
  tsRect(c, 17, 41, 11, 4, TOWN_ART.woodLight);
  for (let x = 18; x < 27; x += 3) {
    tsRect(c, x, 39, 2, 2, '#7cc14c');
    if (level >= 2) tsRect(c, x, 38, 1, 1, '#e58ac0');
  }
  if (level === 3) {
    tsRect(c, 14, 40, 3, 6, '#c96ad8');
    tsRect(c, 14, 39, 2, 1, '#d8fff0');
  }
  tsBase(c, 2, 45, 28);
}

function tsDrawMine(c, meta, level) {
  // rock mound
  const mound = [[11, 10], [7, 18], [4, 24], [3, 26], [2, 28], [1, 30]];
  mound.forEach(([x, w], i) => {
    const y = 22 + i * 4;
    tsRect(c, x, y, w, 5, TOWN_ART.stoneDark);
    tsRect(c, x, y, Math.floor(w * 0.45), 2, TOWN_ART.stone);
    tsRect(c, x + 1, y, Math.floor(w * 0.25), 1, TOWN_ART.stoneLight);
    tsRect(c, x + w - 4, y + 2, 4, 3, TOWN_ART.stoneDeep);
  });
  if (level >= 2) {
    // headframe and winding wheel
    const top = level === 2 ? 9 : 3;
    const post = level === 2 ? TOWN_ART.wood : TOWN_ART.iron;
    for (let i = 0; i < 28 - top; i++) {
      const s = Math.floor(i / 4);
      tsRect(c, 18 - s, top + i, 2, 1, post);
      tsRect(c, 24 + s, top + i, 2, 1, post);
    }
    for (let y = top + 7; y < 28; y += 7) tsRect(c, 16, y, 12, 1, post);
    tsRect(c, 18, top - 2, 8, 8, TOWN_ART.woodDark);
    tsRect(c, 19, top - 1, 6, 6, TOWN_ART.stoneLight);
    tsRect(c, 21, top + 1, 2, 2, TOWN_ART.outline);
    tsRect(c, 21, top + 5, 1, 22 - top, TOWN_ART.outline);
    if (level === 3) tsRoof(c, 14, 0, 16, 5, 'red', 5);
  }
  // timbered adit on the door column
  tsRect(c, 3, 31, 12, 16, TOWN_ART.outline);
  tsRect(c, 2, 30, 3, 17, TOWN_ART.wood);
  tsRect(c, 13, 30, 3, 17, TOWN_ART.woodDark);
  tsRect(c, 1, 29, 16, 3, TOWN_ART.woodLight);
  tsRect(c, 6, 44, 1, 3, TOWN_ART.stoneLight);
  tsRect(c, 11, 44, 1, 3, TOWN_ART.stoneLight);
  tsRect(c, 13, 34, 2, 3, TOWN_ART.warm);
  meta.lights.push({ x: 14, y: 35, r: 14, always: true });
  // ore cart
  tsRect(c, 19, 38, 11, 6, level === 3 ? TOWN_ART.iron : TOWN_ART.woodDark);
  tsRect(c, 19, 38, 11, 1, TOWN_ART.stoneLight);
  tsRect(c, 20, 44, 3, 3, TOWN_ART.outline);
  tsRect(c, 26, 44, 3, 3, TOWN_ART.outline);
  tsRect(c, 21, 36, 3, 2, TOWN_ART.stoneLight);
  tsRect(c, 25, 35, 3, 3, level === 3 ? TOWN_ART.crystal : '#c07a4a');
  if (level === 3) {
    tsRect(c, 27, 27, 3, 7, TOWN_ART.crystal);
    tsRect(c, 27, 27, 1, 4, '#e8ffff');
    meta.lights.push({ x: 28, y: 30, r: 10, color: 'magic', always: true });
  }
}

function tsDrawTavern(c, meta, level) {
  const top = level === 1 ? 14 : level === 2 ? 9 : 2;
  tsChimney(c, meta, 37, top - 1, 6, 16);
  tsTimberWall(c, 3, top + 15, 42, 46 - top - 15);
  tsRoof(c, 0, top, 48, 17, 'red', 9);
  if (level >= 2) {
    // dormer
    tsTimberWall(c, 16, top + 6, 16, 10);
    tsRoof(c, 14, top, 20, 8, 'red', 8);
    tsWindow(c, meta, 21, top + 9, 6, 5, TOWN_ART.warm);
  }
  if (level === 3) {
    tsRect(c, 2, 28, 44, 2, TOWN_ART.woodDark);
    for (let x = 4; x < 45; x += 4) tsRect(c, x, 25, 1, 3, TOWN_ART.woodLight);
    tsRect(c, 3, 24, 42, 1, TOWN_ART.woodLight);
    for (const x of [6, 40]) {
      tsRect(c, x, 30, 3, 4, '#ff7a3a');
      tsRect(c, x + 1, 31, 1, 2, TOWN_ART.fireHot);
      meta.lights.push({ x: x + 1.5, y: 32, r: 14, color: 'fire' });
    }
  }
  tsDoor(c, 20, 33, 8, 13);
  tsWindow(c, meta, 8, 35, 7, 6, TOWN_ART.warm);
  tsWindow(c, meta, 32, 35, 7, 6, TOWN_ART.warm);
  // hanging mug sign
  tsRect(c, 28, 29, 8, 1, TOWN_ART.iron);
  tsRect(c, 29, 30, 8, 8, TOWN_ART.woodLight);
  tsRect(c, 31, 32, 4, 5, TOWN_ART.gold);
  tsRect(c, 31, 31, 4, 2, '#fff6dc');
  tsRect(c, 35, 33, 1, 3, TOWN_ART.gold);
  tsBase(c, 2, 45, 44);
}

function tsDrawBarracks(c, meta, level) {
  const top = level === 1 ? 24 : level === 2 ? 19 : 17;
  if (level === 3) {
    for (const x of [1, 36]) {
      tsStoneWall(c, x, 9, 11, 37);
      for (let m = 0; m < 3; m++) tsRect(c, x + m * 4, 6, 3, 4, TOWN_ART.stoneLight);
      tsWindow(c, meta, x + 4, 15, 3, 5);
    }
  }
  tsStoneWall(c, 4, top, 40, 46 - top);
  for (let x = 4; x < 42; x += 7) {
    tsRect(c, x, top - 4, 4, 4, TOWN_ART.stoneLight);
    tsRect(c, x + 3, top - 4, 1, 4, TOWN_ART.stoneDark);
  }
  tsRect(c, 4, top, 40, 2, TOWN_ART.stoneLight);
  tsDoor(c, 20, 33, 8, 13);
  for (const x of level === 1 ? [13] : [13, 31]) {
    tsRect(c, x, top + 4, 5, 11, '#a9493d');
    tsRect(c, x, top + 4, 5, 1, TOWN_ART.gold);
    tsRect(c, x + 2, top + 7, 1, 4, TOWN_ART.gold);
    tsRect(c, x + 1, top + 15, 1, 2, '#a9493d');
    tsRect(c, x + 3, top + 15, 1, 2, '#a9493d');
  }
  if (level >= 2) {
    tsFlag(c, 23, level === 3 ? 3 : 6, top - (level === 3 ? 6 : 9), '#c94f45');
    // training dummy
    tsRect(c, 39, 34, 2, 13, TOWN_ART.woodDark);
    tsRect(c, 35, 37, 10, 2, TOWN_ART.wood);
    tsRect(c, 37, 36, 6, 7, TOWN_ART.gold);
    tsRect(c, 38, 32, 4, 4, '#e5bd62');
  }
  // weapon rack
  tsRect(c, 6, 40, 10, 1, TOWN_ART.woodLight);
  for (let x = 7; x < 16; x += 3) {
    tsRect(c, x, 34, 1, 12, TOWN_ART.woodDark);
    tsRect(c, x - 1, 32, 3, 3, TOWN_ART.stoneLight);
  }
  tsBase(c, 3, 45, 32);
}

function tsAwning(c, x, y, w, color) {
  for (let i = 0; i < w; i += 4) {
    const stripe = (i / 4) % 2 ? '#efe4c6' : color;
    const width = Math.min(4, w - i);
    tsRect(c, x + i, y, width, 8, stripe);
    tsRect(c, x + i + 1, y + 8, Math.max(1, width - 2), 2, stripe);
  }
  tsRect(c, x, y, w, 2, 'rgba(255,255,255,0.3)');
  tsRect(c, x, y + 6, w, 2, 'rgba(30,20,40,0.22)');
}

function tsStall(c, x, y, w, color, seed) {
  tsRect(c, x + 1, y, 2, 46 - y, TOWN_ART.woodDark);
  tsRect(c, x + w - 3, y, 2, 46 - y, TOWN_ART.woodDark);
  tsRect(c, x + 3, y + 8, w - 6, 16, '#3f2a2a');
  tsPlankWall(c, x, 37, w, 9);
  tsRect(c, x, 36, w, 2, TOWN_ART.woodLight);
  const goods = ['#e0533f', '#e6bc4a', '#8fd16a', '#8fe6f0', '#c96ad8'];
  for (let i = 0, gx = x + 3; gx < x + w - 5; gx += 4, i++) {
    tsRect(c, gx, 33, 3, 3, goods[(i + seed) % goods.length]);
    tsRect(c, gx, 33, 1, 1, '#ffffff');
  }
  tsAwning(c, x - 1, y, w + 2, color);
}

function tsDrawMarket(c, meta, level) {
  if (level === 1) {
    tsStall(c, 11, 21, 26, '#c94f45', 0);
  } else if (level === 2) {
    tsStall(c, 2, 19, 22, '#c94f45', 0);
    tsStall(c, 25, 19, 21, '#3f7d82', 2);
  } else {
    tsStall(c, 1, 22, 15, '#3f7d82', 2);
    tsStall(c, 32, 22, 15, '#6f4e86', 4);
    tsStall(c, 13, 14, 22, '#c94f45', 0);
    tsRoof(c, 14, 7, 20, 7, 'red', 9);
    tsFlag(c, 24, 0, 8, TOWN_ART.gold);
  }
  // crate and barrel
  tsRect(c, 2, 39, 7, 7, TOWN_ART.woodLight);
  tsRect(c, 2, 39, 7, 1, TOWN_ART.woodDark);
  tsRect(c, 5, 39, 1, 7, TOWN_ART.woodDark);
  if (level >= 2) {
    tsRect(c, 40, 38, 6, 8, TOWN_ART.wood);
    tsRect(c, 40, 40, 6, 1, TOWN_ART.iron);
    tsRect(c, 40, 43, 6, 1, TOWN_ART.iron);
  }
  meta.lights.push({ x: 24, y: 30, r: 18 });
}

function tsColumn(c, x, y) {
  tsRect(c, x, y, 3, 46 - y, TOWN_ART.plaster);
  tsRect(c, x + 2, y, 1, 46 - y, TOWN_ART.plasterDark);
  tsRect(c, x - 1, y, 5, 2, '#f4ead0');
  tsRect(c, x - 1, 43, 5, 2, '#f4ead0');
}

function tsDrawLibrary(c, meta, level) {
  const top = level === 1 ? 17 : level === 2 ? 12 : 11;
  if (level === 3) {
    // observatory dome and spire
    for (const [x, y, w] of [[19, 2, 10], [16, 4, 16], [14, 6, 20], [13, 9, 22]]) {
      tsRect(c, x, y, w, 4, '#3f7d82');
      tsRect(c, x + 2, y, Math.floor(w * 0.35), 2, '#7fc0bc');
      tsRect(c, x + w - 4, y, 4, 4, '#2d5a66');
    }
    tsRect(c, 23, 0, 2, 3, TOWN_ART.gold);
  }
  tsStoneWall(c, 4, top + 13, 40, 46 - top - 13);
  tsRoof(c, 1, top + 2, 46, 12, 'slate', 12);
  tsRect(c, 2, top + 13, 44, 3, TOWN_ART.stoneLight);
  tsDoor(c, 21, 33, 6, 13, '#5a3348');
  tsColumn(c, 16, top + 16);
  tsColumn(c, 29, top + 16);
  const columns = level === 1 ? [7, 37] : [6, 11, 34, 39];
  for (const x of columns) tsWindow(c, meta, x, 34, 3, 7, TOWN_ART.warm);
  if (level === 3) {
    for (const x of [7, 38]) tsWindow(c, meta, x, 27, 3, 3, TOWN_ART.warm);
    tsWindow(c, meta, 21, 18, 6, 5, TOWN_ART.warm);
  }
  // open book crest
  tsRect(c, 20, 28, 8, 4, '#f4ead0');
  tsRect(c, 23, 28, 2, 4, '#a9493d');
  tsBase(c, 3, 45, 42);
}

function tsRuneStone(c, x, y, w) {
  tsRect(c, x + 1, y, w - 2, 2, TOWN_ART.stoneLight);
  tsRect(c, x, y + 2, w, 44 - y - 2, TOWN_ART.stone);
  tsRect(c, x, y + 2, 2, 44 - y - 2, TOWN_ART.stoneLight);
  tsRect(c, x + w - 3, y + 2, 3, 44 - y - 2, TOWN_ART.stoneDark);
  const mid = x + Math.floor(w / 2) - 1;
  tsRect(c, mid, y + 4, 1, 8, TOWN_ART.magic);
  tsRect(c, mid - 1, y + 5, 3, 1, TOWN_ART.magic);
  tsRect(c, mid + 1, y + 9, 1, 2, TOWN_ART.magic);
}

function tsDrawShrine(c, meta, level) {
  tsRect(c, 2, 42, 28, 5, TOWN_ART.stoneDark);
  tsRect(c, 4, 40, 24, 3, TOWN_ART.stoneLight);
  if (level >= 2) {
    tsRuneStone(c, 2, 26, 7);
    tsRuneStone(c, 23, 26, 7);
  }
  if (level === 3) {
    tsRuneStone(c, 3, 13, 7);
    tsRuneStone(c, 22, 13, 7);
    tsRect(c, 2, 9, 28, 5, TOWN_ART.stone);
    tsRect(c, 2, 9, 28, 1, TOWN_ART.stoneLight);
    tsRect(c, 13, 1, 6, 8, TOWN_ART.magic);
    tsRect(c, 15, 0, 2, 11, TOWN_ART.magic);
    tsRect(c, 14, 2, 2, 4, '#efe0ff');
    meta.lights.push({ x: 16, y: 5, r: 20, color: 'magic', always: true });
  }
  tsRuneStone(c, 11, level === 1 ? 22 : 18, 10);
  meta.lights.push({ x: 16, y: 26, r: 18, color: 'magic', always: true });
  // offering candles
  for (const x of [6, 25]) {
    tsRect(c, x, 37, 2, 4, TOWN_ART.plaster);
    tsRect(c, x, 35, 2, 2, TOWN_ART.fireHot);
  }
}

const TS_BUILDING_PAINTERS = {
  farm: tsDrawFarm, forge: tsDrawForge, watchtower: tsDrawWatchtower,
  apothecary: tsDrawApothecary, mine: tsDrawMine, tavern: tsDrawTavern,
  barracks: tsDrawBarracks, market: tsDrawMarket, library: tsDrawLibrary,
  shrine: tsDrawShrine,
};

function tsDrawShelter(c, meta) {
  tsChimney(c, meta, 5, 7, 6, 14);
  tsPlankWall(c, 3, 27, 26, 19);
  tsRoof(c, 0, 12, 32, 17, 'brown', 11);
  tsDoor(c, 20, 33, 7, 13);
  tsWindow(c, meta, 7, 34, 7, 6, TOWN_ART.warm);
  // a patch and a woodpile: it has been lived in
  tsRect(c, 19, 19, 5, 4, '#c99b47');
  tsRect(c, 20, 20, 3, 1, '#9c7332');
  for (const [x, y] of [[2, 43], [6, 43], [4, 40]]) {
    tsRect(c, x, y, 4, 3, TOWN_ART.woodLight);
    tsRect(c, x + 1, y + 1, 2, 1, TOWN_ART.woodDark);
  }
  tsBase(c, 2, 45, 28);
}

// ---- people ----

const TS_VILLAGER_LOOKS = {
  lena: { skin: '#e8b98a', hair: '#c46a32', top: '#5f9a4a', legs: '#6b4a2e', extra: 'strawhat' },
  kael: { skin: '#b97f56', hair: '#2a1e1c', top: '#7a4a34', legs: '#3a3440', extra: 'smith' },
  wren: { skin: '#e2b08a', hair: '#4a3022', top: '#3d6b45', legs: '#4a3a2a', extra: 'hood' },
  mira: { skin: '#f0c8a0', hair: '#e4e0d0', top: '#8a4e96', legs: '#4a2f55', extra: 'bun' },
  grist: { skin: '#d79a72', hair: '#8a8a90', top: '#5a6478', legs: '#3a3a48', extra: 'helmet' },
  duff: { skin: '#eab088', hair: '#7a3a22', top: '#b0563c', legs: '#4a3424', extra: 'apron' },
  bronk: { skin: '#c88c64', hair: '#3a2a20', top: '#8f8c95', legs: '#46434f', extra: 'plume' },
  thessa: { skin: '#a86c48', hair: '#1e1420', top: '#d08a34', legs: '#7e3238', extra: 'scarf' },
  aldric: { skin: '#eec39c', hair: '#d8d4cc', top: '#3a4a8a', legs: '#2a3264', extra: 'glasses' },
  sable: { skin: '#d8c0b0', hair: '#1e1830', top: '#3a2c52', legs: '#241c38', extra: 'cowl' },
};

function tsDrawVillager(c, look, frame) {
  const bob = frame === 1 ? 1 : 0;
  const y = 2 + bob;
  const robe = look.extra === 'glasses' || look.extra === 'cowl' || look.extra === 'bun';
  tsRect(c, 5, 12, 2, 3, look.legs);
  tsRect(c, 9, 12, 2, 3, look.legs);
  tsRect(c, 4, 7 + bob, 8, 6 - bob, look.top);
  tsRect(c, 4, 7 + bob, 2, 6 - bob, 'rgba(255,255,255,0.2)');
  tsRect(c, 10, 7 + bob, 2, 6 - bob, 'rgba(20,10,30,0.25)');
  if (robe) tsRect(c, 4, 12, 8, 2, look.top);
  tsRect(c, 3, 8 + bob, 1, 3, look.top);
  tsRect(c, 12, 8 + bob, 1, 3, look.top);
  tsRect(c, 3, 11 + bob, 1, 1, look.skin);
  tsRect(c, 12, 11 + bob, 1, 1, look.skin);
  tsRect(c, 5, y, 6, 5, look.skin);
  tsRect(c, 5, y, 6, 2, look.hair);
  tsRect(c, 5, y + 2, 1, 2, look.hair);
  tsRect(c, 6, y + 3, 1, 1, TOWN_ART.outline);
  tsRect(c, 9, y + 3, 1, 1, TOWN_ART.outline);
  const extra = look.extra;
  if (extra === 'strawhat') {
    tsRect(c, 3, y, 10, 1, TOWN_ART.gold);
    tsRect(c, 5, y - 1, 6, 1, '#f4d77a');
    tsRect(c, 4, y + 3, 1, 4, look.hair);
    tsRect(c, 11, y + 3, 1, 4, look.hair);
  } else if (extra === 'smith') {
    tsRect(c, 5, y, 6, 2, look.skin);
    tsRect(c, 6, y, 2, 1, '#f0c49c');
    tsRect(c, 5, y + 4, 6, 3, look.hair);
    tsRect(c, 6, 9 + bob, 4, 4, '#4a3424');
    tsRect(c, 13, 6, 1, 7, TOWN_ART.woodDark);
    tsRect(c, 12, 5, 3, 3, TOWN_ART.stoneLight);
  } else if (extra === 'hood') {
    tsRect(c, 4, y - 1, 8, 3, look.top);
    tsRect(c, 4, y + 2, 1, 4, look.top);
    tsRect(c, 11, y + 2, 1, 4, look.top);
    tsRect(c, 13, 4, 1, 9, TOWN_ART.woodLight);
    tsRect(c, 12, 3, 1, 1, TOWN_ART.woodLight);
    tsRect(c, 12, 13, 1, 1, TOWN_ART.woodLight);
  } else if (extra === 'bun') {
    tsRect(c, 6, y - 2, 4, 2, look.hair);
    tsRect(c, 6, 7 + bob, 4, 1, '#f4ead0');
    tsRect(c, 2, 10, 2, 3, '#7de3c4');
  } else if (extra === 'helmet') {
    tsRect(c, 4, y - 1, 8, 3, '#c9a13c');
    tsRect(c, 7, y - 1, 2, 2, '#fff6c0');
    tsRect(c, 5, y + 4, 6, 2, look.hair);
  } else if (extra === 'apron') {
    tsRect(c, 3, 8 + bob, 10, 4, look.top);
    tsRect(c, 5, 9 + bob, 6, 4, '#f4ead0');
    tsRect(c, 5, y + 4, 6, 1, look.hair);
  } else if (extra === 'plume') {
    tsRect(c, 4, y - 1, 8, 3, TOWN_ART.stoneLight);
    tsRect(c, 4, y + 2, 1, 2, TOWN_ART.stone);
    tsRect(c, 11, y + 2, 1, 2, TOWN_ART.stone);
    tsRect(c, 7, y - 2, 4, 2, '#d0433a');
    tsRect(c, 7, 8 + bob, 2, 4, '#a9493d');
  } else if (extra === 'scarf') {
    tsRect(c, 4, y - 1, 8, 3, '#2fa6a0');
    tsRect(c, 11, y + 2, 2, 4, '#2fa6a0');
    tsRect(c, 4, y + 3, 1, 1, TOWN_ART.gold);
    tsRect(c, 4, 11, 8, 1, TOWN_ART.gold);
  } else if (extra === 'glasses') {
    tsRect(c, 5, y + 3, 6, 1, TOWN_ART.iron);
    tsRect(c, 6, y + 3, 1, 1, TOWN_ART.glassLight);
    tsRect(c, 9, y + 3, 1, 1, TOWN_ART.glassLight);
    tsRect(c, 6, y + 5, 4, 2, look.hair);
    tsRect(c, 2, 9, 3, 4, '#a9493d');
  } else if (extra === 'cowl') {
    tsRect(c, 4, y - 1, 8, 3, look.top);
    tsRect(c, 4, y + 2, 2, 5, look.top);
    tsRect(c, 10, y + 2, 2, 5, look.top);
    tsRect(c, 6, y + 3, 1, 1, TOWN_ART.magic);
    tsRect(c, 9, y + 3, 1, 1, TOWN_ART.magic);
  }
}

// ---- decor and landmarks ----

function tsLeafBlob(c, cx, cy, rx, ry, color) {
  for (let y = -ry; y <= ry; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.5))));
    tsRect(c, cx - half, cy + y, half * 2, 1, color);
  }
}

function tsDrawTree(c, dark) {
  tsRect(c, 6, 22, 4, 9, TOWN_ART.woodDark);
  tsRect(c, 6, 22, 2, 9, TOWN_ART.wood);
  tsRect(c, 4, 30, 8, 1, TOWN_ART.woodDark);
  const [deep, mid, light] = dark ? ['#27503a', '#346440', '#47804a'] : ['#346a37', '#478a3d', '#6aab48'];
  tsLeafBlob(c, 8, 16, 7, 9, deep);
  tsLeafBlob(c, 7, 13, 6, 8, mid);
  tsLeafBlob(c, 6, 10, 4, 4, light);
  for (const [x, y] of [[10, 16], [4, 17], [9, 20], [12, 12], [7, 7]]) tsRect(c, x, y, 2, 1, light);
  for (const [x, y] of [[11, 19], [6, 22], [13, 15]]) tsRect(c, x, y, 2, 1, deep);
}

function tsDrawPine(c) {
  tsRect(c, 7, 26, 2, 5, TOWN_ART.woodDark);
  for (const [y, w] of [[4, 2], [7, 6], [10, 4], [12, 8], [15, 6], [17, 10], [20, 8], [22, 14], [25, 12]]) {
    tsRect(c, 8 - w / 2, y, w, 4, '#2a5540');
    tsRect(c, 8 - w / 2, y, w / 2, 2, '#3f7450');
  }
}

function tsDrawLamp(c, meta) {
  tsRect(c, 7, 13, 2, 17, TOWN_ART.iron);
  tsRect(c, 7, 13, 1, 17, TOWN_ART.stoneLight);
  tsRect(c, 5, 29, 6, 2, TOWN_ART.iron);
  tsRect(c, 4, 6, 8, 8, TOWN_ART.iron);
  tsRect(c, 5, 7, 6, 6, TOWN_ART.warm);
  tsRect(c, 6, 8, 2, 3, '#fff6c8');
  tsRect(c, 8, 7, 1, 6, TOWN_ART.iron);
  tsRect(c, 3, 4, 10, 2, TOWN_ART.iron);
  tsRect(c, 7, 2, 2, 2, TOWN_ART.iron);
  meta.lights.push({ x: 8, y: 10, r: 34 });
}

function tsDrawFlowers(c) {
  tsRect(c, 1, 4, 14, 10, '#6b4a2e');
  tsRect(c, 1, 4, 14, 1, TOWN_ART.woodLight);
  tsRect(c, 1, 13, 14, 1, TOWN_ART.woodDark);
  const petals = ['#e5617a', '#f2cf4a', '#e8e4f4', '#b58cff'];
  let i = 0;
  for (const [x, y] of [[3, 7], [8, 6], [12, 8], [5, 11], [10, 11], [2, 10], [13, 5]]) {
    tsRect(c, x - 1, y + 1, 3, 1, '#4f8a38');
    tsRect(c, x - 1, y - 1, 3, 1, petals[i % petals.length]);
    tsRect(c, x, y - 2, 1, 3, petals[i % petals.length]);
    tsRect(c, x, y - 1, 1, 1, '#fff6c8');
    i++;
  }
}

function tsDrawWell(c) {
  tsRect(c, 3, 8, 2, 11, TOWN_ART.woodDark);
  tsRect(c, 11, 8, 2, 11, TOWN_ART.woodDark);
  tsRect(c, 5, 10, 6, 1, TOWN_ART.wood);
  tsRect(c, 8, 11, 1, 5, TOWN_ART.outline);
  tsRect(c, 7, 14, 3, 3, TOWN_ART.woodLight);
  tsRoof(c, 0, 2, 16, 7, 'red', 6);
  tsStoneWall(c, 2, 21, 12, 9);
  tsRect(c, 1, 17, 14, 5, TOWN_ART.stoneLight);
  tsRect(c, 3, 18, 10, 3, TOWN_ART.waterDeep);
  tsRect(c, 4, 18, 3, 1, TOWN_ART.foam);
}

function tsDrawBench(c) {
  tsRect(c, 1, 5, 14, 3, TOWN_ART.woodLight);
  tsRect(c, 1, 7, 14, 1, TOWN_ART.woodDark);
  tsRect(c, 1, 9, 14, 3, TOWN_ART.wood);
  tsRect(c, 1, 9, 14, 1, TOWN_ART.woodLight);
  for (const x of [2, 12]) {
    tsRect(c, x, 4, 2, 9, TOWN_ART.woodDark);
    tsRect(c, x, 12, 2, 3, TOWN_ART.iron);
  }
}

// mask bits match the path mask: n=1 e=2 s=4 w=8. a lone post reads as a short run
function tsDrawFence(c, mask) {
  const m = mask || 10;
  const rails = (from, w) => {
    for (const y of [6, 10]) {
      tsRect(c, from, y, w, 2, TOWN_ART.wood);
      tsRect(c, from, y, w, 1, TOWN_ART.woodLight);
    }
  };
  if (m & 8) rails(0, 8);
  if (m & 2) rails(8, 8);
  const upright = (from) => {
    tsRect(c, 7, from, 2, 8, TOWN_ART.woodDark);
    tsRect(c, 6, from + 1, 4, 5, TOWN_ART.woodLight);
    tsRect(c, 9, from + 1, 1, 5, TOWN_ART.woodDark);
    tsRect(c, 6, from + 6, 4, 1, TOWN_ART.outline);
  };
  if (m & 1) upright(0);
  if (m & 4) upright(8);
  for (const x of (m & 10) ? [1, 7, 12] : [6]) {
    tsRect(c, x, 4, 3, 10, TOWN_ART.woodLight);
    tsRect(c, x + 2, 4, 1, 10, TOWN_ART.woodDark);
    tsRect(c, x + 1, 3, 1, 1, TOWN_ART.woodLight);
  }
}

function tsDrawStatue(c) {
  tsStoneWall(c, 3, 23, 10, 8);
  tsRect(c, 2, 21, 12, 3, TOWN_ART.stoneLight);
  tsRect(c, 5, 11, 6, 10, TOWN_ART.stone);
  tsRect(c, 5, 11, 2, 10, TOWN_ART.stoneLight);
  tsRect(c, 9, 11, 2, 10, TOWN_ART.stoneDark);
  tsRect(c, 6, 6, 4, 5, TOWN_ART.stoneLight);
  tsRect(c, 9, 7, 1, 4, TOWN_ART.stone);
  tsRect(c, 3, 12, 2, 6, TOWN_ART.stone);
  tsRect(c, 12, 2, 1, 19, TOWN_ART.stoneLight);
  tsRect(c, 11, 1, 3, 3, TOWN_ART.gold);
  tsRect(c, 11, 11, 1, 2, TOWN_ART.stone);
}

// stage 0 is cold iron; 1-3 grow the flame
function tsDrawBeacon(c, meta, stage) {
  tsStoneWall(c, 4, 24, 8, 21);
  tsRect(c, 2, 43, 12, 4, TOWN_ART.stoneDark);
  tsRect(c, 2, 43, 12, 1, TOWN_ART.stoneLight);
  tsRect(c, 2, 20, 12, 5, TOWN_ART.iron);
  tsRect(c, 1, 19, 14, 2, TOWN_ART.stoneLight);
  if (stage === 0) {
    tsRect(c, 4, 17, 8, 2, TOWN_ART.woodDark);
    tsRect(c, 6, 15, 3, 2, TOWN_ART.woodDark);
    return;
  }
  const h = [0, 7, 12, 18][stage];
  const w = [0, 6, 8, 10][stage];
  tsRect(c, 8 - w / 2, 19 - Math.ceil(h * 0.5), w, Math.ceil(h * 0.5), TOWN_ART.fire);
  tsRect(c, 8 - w / 2 + 1, 19 - Math.ceil(h * 0.75), w - 3, Math.ceil(h * 0.4), TOWN_ART.fire);
  tsRect(c, 8, 19 - h, 2, Math.ceil(h * 0.4), TOWN_ART.fire);
  tsRect(c, 8 - w / 4, 19 - Math.ceil(h * 0.5), w / 2, Math.ceil(h * 0.45), TOWN_ART.fireHot);
  meta.lights.push({ x: 8, y: 16 - h / 3, r: 18 + stage * 14, color: 'fire', always: true });
}

// 3x2 tiles of cliff-face wall with the stairs down in the middle
function tsDrawGate(c, meta) {
  tsStoneWall(c, 1, 14, 46, 32);
  tsRect(c, 4, 9, 40, 6, TOWN_ART.stone);
  tsRect(c, 4, 9, 40, 1, TOWN_ART.stoneLight);
  for (const x of [1, 36]) {
    tsStoneWall(c, x, 8, 11, 38);
    tsRect(c, x - 1, 5, 13, 4, TOWN_ART.stoneLight);
    tsRect(c, x + 3, 1, 5, 5, TOWN_ART.stone);
  }
  // archway
  for (const [x, y, w] of [[19, 14, 10], [17, 16, 14], [15, 19, 18], [14, 23, 20]]) {
    tsRect(c, x, y, w, 46 - y, TOWN_ART.stoneLight);
    tsRect(c, x + 2, y + 2, w - 4, 46 - y - 2, '#120c1c');
  }
  for (let i = 0; i < 4; i++) {
    tsRect(c, 18 + i, 44 - i * 4, 12 - i * 2, 2, ['#5a5566', '#46434f', '#322e40', '#221d30'][i]);
  }
  tsRect(c, 22, 11, 4, 4, TOWN_ART.magic);
  tsRect(c, 23, 12, 1, 1, '#ffffff');
  meta.lights.push({ x: 24, y: 34, r: 22, color: 'magic', always: true });
  for (const x of [8, 39]) {
    tsRect(c, x, 28, 1, 5, TOWN_ART.woodDark);
    tsRect(c, x - 1, 24, 3, 4, TOWN_ART.fire);
    tsRect(c, x, 25, 1, 3, TOWN_ART.fireHot);
    meta.lights.push({ x: x + 0.5, y: 26, r: 22, color: 'fire', always: true });
  }
  tsRect(c, 3, 18, 3, 6, '#48703a');
  tsRect(c, 43, 32, 3, 8, '#48703a');
}

// 3 tiles wide, 16px deck with rails above and posts below
function tsDrawBridge(c, broken) {
  const spans = broken ? [[0, 12], [38, 10]] : [[0, 48]];
  for (const [from, w] of spans) {
    tsRect(c, from, 25, w, 5, 'rgba(10,30,50,0.45)');
    tsRect(c, from, 9, w, 14, TOWN_ART.woodLight);
    for (let x = from; x < from + w; x += 4) tsRect(c, x, 9, 1, 14, TOWN_ART.wood);
    tsRect(c, from, 22, w, 3, TOWN_ART.woodDark);
    for (const y of [5, 19]) {
      tsRect(c, from, y, w, 2, '#d09a62');
      tsRect(c, from, y + 2, w, 1, TOWN_ART.woodDark);
      for (let x = from + 1; x < from + w; x += 11) {
        tsRect(c, x, y - 1, 2, 6, TOWN_ART.woodDark);
        tsRect(c, x, y - 1, 2, 1, '#d09a62');
      }
    }
  }
  if (broken) {
    // splinters and planks adrift
    for (const [x, y, w] of [[12, 10, 4], [12, 16, 2], [35, 12, 3], [34, 18, 4]]) tsRect(c, x, y, w, 2, TOWN_ART.woodLight);
    tsRect(c, 18, 24, 9, 3, TOWN_ART.woodDark);
    tsRect(c, 18, 24, 9, 1, TOWN_ART.woodLight);
    tsRect(c, 25, 11, 6, 2, TOWN_ART.wood);
  }
}

function tsDrawRock(c, seed) {
  const rocks = seed % 2
    ? [[1, 6, 9, 9], [8, 3, 8, 11]]
    : [[2, 2, 11, 12], [9, 8, 6, 7], [0, 10, 5, 5]];
  for (const [x, y, w, h] of rocks) {
    tsRect(c, x + 2, y, w - 4, 2, TOWN_ART.stoneLight);
    tsRect(c, x, y + 2, w, h - 2, TOWN_ART.stone);
    tsRect(c, x, y + 2, Math.ceil(w / 3), 3, TOWN_ART.stoneLight);
    tsRect(c, x + w - 3, y + 3, 3, h - 3, TOWN_ART.stoneDark);
    tsRect(c, x, y + h - 2, w, 2, TOWN_ART.stoneDeep);
  }
}

function tsDrawCrag(c) {
  for (const [x, y, w] of [[6, 1, 4], [4, 4, 8], [3, 8, 11], [1, 13, 14], [0, 18, 16]]) {
    tsRect(c, x, y, w, 23 - y, TOWN_ART.stone);
    tsRect(c, x, y, Math.ceil(w * 0.4), 3, TOWN_ART.stoneLight);
    tsRect(c, x + w - 3, y + 1, 3, 22 - y, TOWN_ART.stoneDark);
  }
  tsRect(c, 6, 12, 1, 6, TOWN_ART.stoneDeep);
  tsRect(c, 0, 21, 16, 2, TOWN_ART.stoneDeep);
}

// ---- terrain tiles, painted straight into the ground cache ----

export function paintGrassTile(c, px, py, tx, ty) {
  tsRect(c, px, py, 16, 16, TOWN_ART.grass);
  for (let i = 0; i < 5; i++) {
    const x = px + Math.floor(tsHash(tx, ty, i) * 14);
    const y = py + 2 + Math.floor(tsHash(tx, ty, i + 20) * 12);
    if (i < 2) {
      tsRect(c, x, y, 1, 2, TOWN_ART.grassDark);
      tsRect(c, x + 2, y, 1, 2, TOWN_ART.grassDark);
      tsRect(c, x + 1, y + 1, 1, 1, TOWN_ART.grassDark);
    } else {
      tsRect(c, x, y, 1, 1, i === 2 ? TOWN_ART.grassTip : TOWN_ART.grassLight);
    }
  }
  if (tsHash(tx, ty, 99) > 0.955) {
    const color = ['#f2e9b0', '#e99ab4', '#cfd8ff'][Math.floor(tsHash(tx, ty, 98) * 3)];
    for (const [dx, dy] of [[4, 5], [10, 11], [12, 4]]) {
      tsRect(c, px + dx, py + dy, 2, 2, color);
      tsRect(c, px + dx, py + dy + 2, 1, 1, TOWN_ART.grassDark);
    }
  }
}

// soft irregular patch of lighter or darker grass, so tiles never read as squares
export function paintGrassPatch(c, cx, cy, rx, ry, light) {
  c.fillStyle = light ? 'rgba(140,175,60,0.11)' : 'rgba(15,55,45,0.11)';
  for (let y = -ry; y <= ry; y += 2) {
    const half = rx * Math.sqrt(1 - (y * y) / (ry * ry + 1));
    const jag = Math.floor(tsHash(cx + y, cy, 12) * 8) - 4;
    c.fillRect(Math.round(cx - half) + jag, cy + y, Math.round(half * 2), 2);
  }
}

// tall grass, pebbles and the odd foundation stone of a house that sank
export function paintGroundClutter(c, px, py, tx, ty) {
  const roll = tsHash(tx, ty, 140);
  const x = px + 2 + Math.floor(tsHash(tx, ty, 141) * 7);
  const y = py + 4 + Math.floor(tsHash(tx, ty, 142) * 6);
  if (roll < 0.05) {
    for (const [dx, h] of [[0, 4], [2, 6], [4, 3], [6, 5]]) {
      tsRect(c, x + dx, y + 6 - h, 1, h, TOWN_ART.grassDark);
      tsRect(c, x + dx, y + 6 - h, 1, 1, TOWN_ART.grassTip);
    }
  } else if (roll < 0.075) {
    tsRect(c, x, y + 2, 4, 3, TOWN_ART.stoneDark);
    tsRect(c, x, y + 2, 3, 2, TOWN_ART.stoneLight);
    tsRect(c, x + 6, y + 5, 2, 2, TOWN_ART.stone);
  } else if (roll > 0.994) {
    // broken corner of an old footing
    const stones = tsHash(tx, ty, 143) > 0.5
      ? [[1, 3, 6], [8, 4, 5], [1, 7, 4], [2, 12, 3]]
      : [[2, 9, 4], [7, 10, 6], [10, 5, 4], [11, 1, 3]];
    for (const [dx, dy, w] of stones) {
      tsRect(c, px + dx, py + dy + 1, w, 3, TOWN_ART.stoneDeep);
      tsRect(c, px + dx, py + dy, w, 3, TOWN_ART.stoneDark);
      tsRect(c, px + dx, py + dy, w - 1, 1, TOWN_ART.stone);
    }
  }
}

// stepping stones for a door that no road reaches yet
export function paintDoorstone(c, px, py) {
  for (const [x, y, w] of [[3, 0, 10], [5, 7, 6]]) {
    tsRect(c, px + x, py + y + 1, w, 5, TOWN_ART.stoneDark);
    tsRect(c, px + x + 1, py + y, w - 2, 5, TOWN_ART.cobble);
    tsRect(c, px + x + 1, py + y, w - 3, 1, TOWN_ART.cobbleLight);
  }
}

export function paintRubbleTile(c, px, py, tx, ty) {
  for (let i = 0; i < 9; i++) {
    const x = px - 2 + Math.floor(tsHash(tx, ty, i + 150) * 15);
    const y = py - 1 + Math.floor(tsHash(tx, ty, i + 160) * 14);
    tsRect(c, x, y, 5, 4, i % 2 ? '#6f6a62' : '#5f5a58');
    tsRect(c, x, y, 3, 1, TOWN_ART.stone);
  }
}

// dirt road or cobbles; unconnected sides pull in and round off. grass must be underneath
export function paintPathTile(c, px, py, tx, ty, mask, cobbled) {
  const m = cobbled ? 1 : 3;
  const n = (mask & 1) ? 0 : m;
  const e = (mask & 2) ? 0 : m;
  const s = (mask & 4) ? 0 : m;
  const w = (mask & 8) ? 0 : m;
  const x0 = px + w, y0 = py + n, wd = 16 - w - e, ht = 16 - n - s;
  const base = cobbled ? TOWN_ART.cobble : TOWN_ART.dirt;
  const dark = cobbled ? TOWN_ART.cobbleDark : TOWN_ART.dirtDark;
  const light = cobbled ? TOWN_ART.cobbleLight : TOWN_ART.dirtLight;
  tsRect(c, x0, y0, wd, ht, base);
  if (cobbled) {
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 3; col++) {
        const sx = px + col * 6 - (row % 2 ? 3 : 0);
        const sy = py + row * 4;
        if (sx + 5 < x0 || sx >= x0 + wd || sy + 3 < y0 || sy >= y0 + ht) continue;
        const left = Math.max(sx, x0);
        const width = Math.min(sx + 5, x0 + wd) - left;
        tsRect(c, left, Math.min(sy + 3, y0 + ht - 1), width, 1, dark);
        if (tsHash(tx * 3 + col, ty * 4 + row, 3) > 0.55) tsRect(c, left, Math.max(sy, y0), Math.max(1, width - 2), 1, light);
        if (sx + 5 < x0 + wd && sx + 5 >= x0) tsRect(c, sx + 5, Math.max(sy, y0), 1, Math.min(3, y0 + ht - sy), dark);
      }
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const x = x0 + Math.floor(tsHash(tx, ty, i + 40) * Math.max(1, wd - 2));
      const y = y0 + Math.floor(tsHash(tx, ty, i + 60) * Math.max(1, ht - 1));
      tsRect(c, x, y, i % 3 === 0 ? 2 : 1, 1, i % 2 ? dark : light);
    }
  }
  if (n) tsRect(c, x0, y0, wd, 1, dark);
  if (s) tsRect(c, x0, y0 + ht - 1, wd, 1, TOWN_ART.bankDark);
  if (w) tsRect(c, x0, y0, 1, ht, dark);
  if (e) tsRect(c, x0 + wd - 1, y0, 1, ht, dark);
  // ragged grass lip and rounded outer corners
  for (let i = 1; i < 15; i += 3) {
    if (n && tsHash(tx, ty, i) > 0.5) tsRect(c, px + i, y0, 2, 1, TOWN_ART.grass);
    if (s && tsHash(tx, ty, i + 1) > 0.5) tsRect(c, px + i, y0 + ht - 1, 2, 1, TOWN_ART.grass);
    if (w && tsHash(tx, ty, i + 2) > 0.5) tsRect(c, x0, py + i, 1, 2, TOWN_ART.grass);
    if (e && tsHash(tx, ty, i + 3) > 0.5) tsRect(c, x0 + wd - 1, py + i, 1, 2, TOWN_ART.grass);
  }
  const corner = (cx, cy, dx, dy) => {
    tsRect(c, cx + (dx < 0 ? -2 : 0), cy, 3, 1, TOWN_ART.grass);
    tsRect(c, cx, cy + (dy < 0 ? -2 : 0), 1, 3, TOWN_ART.grass);
  };
  if (n && w) corner(x0, y0, 1, 1);
  if (n && e) corner(x0 + wd - 1, y0, -1, 1);
  if (s && w) corner(x0, y0 + ht - 1, 1, -1);
  if (s && e) corner(x0 + wd - 1, y0 + ht - 1, -1, -1);
}

// the river is painted row by row between per-tile-row edges, so the meander
// reads as a curve instead of stair steps. spans[i] = [left, right) in pixels
export function paintRiver(c, spans) {
  const last = spans.length - 1;
  for (let py = 0; py < spans.length * 16; py++) {
    const at = Math.max(0, Math.min(last, (py - 8) / 16));
    const i = Math.floor(at);
    const t = at - i;
    const ease = t * t * (3 - 2 * t);
    const a = spans[i];
    const b = spans[Math.min(last, i + 1)];
    if (!a || !b) continue;
    const left = Math.round(a[0] + (b[0] - a[0]) * ease);
    const right = Math.round(a[1] + (b[1] - a[1]) * ease);
    const wobble = Math.floor(tsHash(0, py >> 2, 21) * 2);
    tsRect(c, left - 4 - wobble, py, right - left + 8 + wobble * 2, 1, TOWN_ART.bank);
    tsRect(c, left - 1, py, right - left + 2, 1, TOWN_ART.bankDark);
    tsRect(c, left, py, right - left, 1, TOWN_ART.water);
    // near bank throws shade, far bank catches foam
    tsRect(c, left, py, 3, 1, TOWN_ART.waterDeep);
    tsRect(c, right - 1, py, 1, 1, TOWN_ART.foam);
    for (let n = 0; n < 2; n++) {
      if (tsHash(n, py, 22) > 0.13) continue;
      const x = left + 4 + Math.floor(tsHash(n, py, 23) * Math.max(1, right - left - 12));
      tsRect(c, x, py, 6, 1, n ? TOWN_ART.waterDeep : TOWN_ART.waterLight);
    }
  }
}

// the hill is one rounded mound built from per-tile-row edges, like the river.
// spans are [left, right) in pixels, top is the canvas y of the first row.
// every pixel column gets a lit crest and an earth face under its south edge
export function paintHill(c, spans, top, face, shade) {
  if (!spans.length) return;
  const narrow = ([l, r]) => [l + (r - l) * 0.22, r - (r - l) * 0.22];
  const rows = [narrow(spans[0]), ...spans, narrow(spans[spans.length - 1])];
  const columns = new Map();
  for (let py = 0; py < spans.length * 16; py++) {
    const at = (py + 8) / 16;
    const i = Math.floor(at);
    const t = at - i;
    const a = rows[i];
    const b = rows[Math.min(rows.length - 1, i + 1)];
    const jag = Math.floor(tsHash(1, py >> 2, 24) * 3) - 1;
    const left = Math.round(a[0] + (b[0] - a[0]) * t) + jag;
    const right = Math.round(a[1] + (b[1] - a[1]) * t) - jag;
    for (let x = left; x < right; x++) {
      const col = columns.get(x);
      if (col) col[1] = py;
      else columns.set(x, [py, py]);
    }
  }
  for (const [x, [first, last]] of columns) {
    const y0 = top + first;
    const y1 = top + last + 1;
    tsRect(c, x, y1, 1, face + 3, 'rgba(15,35,25,0.25)');
    tsRect(c, x, y0, 1, y1 - y0, shade);
    tsRect(c, x, y0, 1, 2, '#a3c766');
    tsRect(c, x, y1 - face, 1, face, x % 5 < 2 ? '#6f563d' : '#8a6c4b');
    tsRect(c, x, y1 - face - 1, 1, 2, '#9cc261');
    tsRect(c, x, y1 - 1, 1, 1, TOWN_ART.bankDark);
  }
  // grass tufts and pebbles so the slope has texture
  let n = 0;
  for (const [x, [first, last]] of columns) {
    if (++n % 3 || last - first < face + 8) continue;
    for (let k = 0; k < 3; k++) {
      const y = top + first + 3 + Math.floor(tsHash(x, k, 25) * (last - first - face - 6));
      const roll = tsHash(x, k, 26);
      if (roll < 0.25) tsRect(c, x, y, 1, 2, '#547a38');
      else if (roll < 0.4) tsRect(c, x, y, 3, 1, '#8db455');
      else if (roll > 0.985) tsRect(c, x, y, 3, 2, TOWN_ART.stoneLight);
    }
  }
}

// returns canvases keyed by `${type}_${level}`, `villager_${id}_${frame}`, etc.
export function buildTownSceneSprites(createCanvas) {
  const out = {};
  const make = (key, w, h, draw, meta) => {
    out[key] = tsSprite(createCanvas, w, h, draw, { lights: [], smoke: [], ...meta });
  };
  for (const [type, def] of Object.entries(BUILDING_DEFS)) {
    const paint = TS_BUILDING_PAINTERS[type];
    if (!paint) continue;
    for (let level = 1; level <= 3; level++) {
      make(`${type}_${level}`, def.w * 16, (def.h + 1) * 16, (c, meta) => paint(c, meta, level));
    }
  }
  make('shelter', 32, 48, tsDrawShelter);
  for (const [id, look] of Object.entries(TS_VILLAGER_LOOKS)) {
    for (let f = 0; f < 2; f++) make(`villager_${id}_${f}`, 16, 16, c => tsDrawVillager(c, look, f));
  }
  make('decor_tree', 16, 32, c => tsDrawTree(c, false));
  make('decor_lamp', 16, 32, tsDrawLamp);
  make('decor_flowers', 16, 16, tsDrawFlowers);
  make('decor_well', 16, 32, tsDrawWell);
  make('decor_bench', 16, 16, tsDrawBench);
  make('decor_statue', 16, 32, tsDrawStatue);
  for (let m = 0; m < 16; m++) make(`fence_${m}`, 16, 16, c => tsDrawFence(c, m));
  for (let s = 0; s < 4; s++) make(`beacon_${s}`, 16, 48, (c, meta) => tsDrawBeacon(c, meta, s));
  make('gate', 48, 48, tsDrawGate);
  make('bridge_whole', 48, 32, c => tsDrawBridge(c, false));
  make('bridge_broken', 48, 32, c => tsDrawBridge(c, true));
  make('rock_0', 16, 16, c => tsDrawRock(c, 0));
  make('rock_1', 16, 16, c => tsDrawRock(c, 1));
  make('rock_2', 16, 24, c => tsDrawCrag(c));
  make('tree_oak', 16, 32, c => tsDrawTree(c, true));
  make('tree_pine', 16, 32, tsDrawPine);
  return out;
}
