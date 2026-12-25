import { TILE } from './constants.js';
import { tsRect, tsHash } from './town-sprites.js';

// one palette per biome, same light as the town: lit from the top left.
// floor and face run [base, alternate, light, dark]; cap is the top of a wall
// [deep, middle, light]; beyond is what fills the unexplored dark.
export const DUNGEON_ART = {
  wilds: {
    style: 'earth', beyond: ['#0b140d', '#16281a', '#1d3521'],
    floor: ['#51643f', '#495b39', '#62784a', '#3b4a31'], path: ['#6b5c42', '#615339', '#7d6c4e', '#4b402f'],
    face: ['#666e5a', '#596150', '#828b72', '#3c4337'], cap: ['#1f3826', '#2b4d31', '#4f7d43'],
    water: ['#2c6266', '#245257', '#5b9a94', '#a9d3c4'],
    wood: ['#7d5534', '#573722', '#a2764a'], trim: '#c9a13c', flame: ['255,190,90', '#ff9a3a', '#ffe9a0'],
    props: ['grass', 'grass', 'fern', 'flower', 'mushroom', 'leaves', 'rubble', 'wheel', 'bones'], decor: ['ivy'],
  },
  cave: {
    style: 'rock', beyond: ['#0f0a07', '#21170f', '#2b1e14'],
    floor: ['#6b5740', '#614e39', '#7f694b', '#4b3b2c'], path: ['#5b4a3a', '#524234', '#6c5a47', '#3f3228'],
    face: ['#80664b', '#6f5840', '#a38460', '#48372a'], cap: ['#2b2019', '#403026', '#735840'],
    water: ['#2b5a6b', '#234a5a', '#4f8b98', '#9ac7cc'],
    wood: ['#8d5c37', '#64402a', '#b07c4b'], trim: '#e6bc4a', flame: ['255,160,70', '#ff8a2a', '#ffe27a'],
    props: ['pebbles', 'pebbles', 'rubble', 'spire', 'mushroom', 'bones', 'puddle', 'planks'], decor: ['gem', 'crack', 'crack'],
  },
  dungeon: {
    style: 'slab', beyond: ['#090912', '#14142a', '#1b1c36'],
    floor: ['#53566f', '#4b4e67', '#686c88', '#35374d'], path: ['#46485e', '#3f4156', '#575a74', '#2d2f43'],
    face: ['#6f7391', '#626683', '#9094b2', '#3a3c57'], cap: ['#1e1f34', '#2e304c', '#5c6089'],
    water: ['#29507f', '#22426c', '#4d7fb0', '#a4c8e4'],
    wood: ['#6b5a5e', '#473b44', '#8f7c7a'], trim: '#c8cbe0', flame: ['255,175,90', '#ff9232', '#fff0b0'],
    props: ['rubble', 'rubble', 'skull', 'bones', 'planks', 'cloth', 'candle', 'puddle'], decor: ['banner', 'chain', 'bars', 'crack'],
  },
  eldritch: {
    style: 'slab', beyond: ['#0b040b', '#1f0c1d', '#2d1129'],
    floor: ['#4f3754', '#46304b', '#684a6b', '#301f36'], path: ['#412d4c', '#3a2744', '#543b61', '#281a31'],
    face: ['#70455f', '#613a53', '#96627e', '#381f34'], cap: ['#1d0d1b', '#32182e', '#75395d'],
    water: ['#4a2470', '#3b1b5c', '#7b48a8', '#c79bea'],
    wood: ['#7a2f44', '#4d1b2e', '#a34a5c'], trim: '#e0708a', flame: ['170,110,255', '#a25cff', '#ecd4ff'],
    props: ['skull', 'bones', 'glyph', 'glyph', 'tendril', 'tendril', 'candle', 'rubble'], decor: ['eye', 'crack', 'chain'],
  },
};

export function dungeonArt(biome) {
  return DUNGEON_ART[biome] || DUNGEON_ART.dungeon;
}

// ---- small pictures: one letter per pixel, '.' is empty ----

const DG_COLORS = {
  k: '#1f1822', w: '#d9d2bf', W: '#a89f8c', r: '#a9493d', R: '#7e3238', g: '#6a9a48', G: '#3f6b38', L: '#8fbb5c',
  b: '#8d5c37', B: '#5d3d29', y: '#ffd06a', o: '#c98a3a', c: '#8fe6f0', C: '#4c9db4', p: '#b58cff', P: '#6f4e96',
  s: '#96939c', S: '#5f5c6a', f: '#e8c6d8', u: '#5a83a8', U: '#3c5f80', i: '#4a4a58',
};
const DG_PICTURES = {
  grass: ['..L...g...', '.gL..gL..g', '.gG.LgG.gL', 'gGgGgGgGgG', '.GG.GG.GG.'],
  fern: ['....g.....', '.g..L..g..', '..gLgLg...', 'g..GgG..g.', '.gLgGgLg..', '...GGG....'],
  flower: ['..w....r..', '.wyw..ryr.', '..w.w..r..', '..g.yw.g..', '..Gg.g.G..', '...G.G....'],
  mushroom: ['..rr......', '.rwrr.....', 'rrrrwr.rr.', '..ww..rwrr', '..wW...ww.', '..GGG..wG.'],
  leaves: ['..o...b...', '.oob.o..o.', 'b.oobob.b.', '.b.ob..ob.'],
  rubble: ['...ss.....', '..sssS.s..', '.sSssSS.sS', '.SSSSS.sSS'],
  wheel: ['..bbbb....', '.b.b..b...', 'b..b...b..', 'bbbBbb....', 'b..b......', '.b.b..B.b.', '..bb...B..'],
  bones: ['w......w..', 'Www..wwW..', '...ww.....', '..w..ww.w.', 'ww.....WwW'],
  pebbles: ['..s....s..', '.sS...sSS.', '....s.....', '.s.sS..s..'],
  spire: ['...s......', '..ss......', '..ssS..s..', '.sssS..sS.', '.ssSS.ssS.', 'ssSSSSsSSS'],
  puddle: ['...uuuu...', '.uuuUUuuu.', 'uuUUUUUuu.', '..uuuUuu..'],
  planks: ['bbbbbbb...', 'BBBBBBB.b.', '..b...bb..', '.bbbbbbB..', '.BBBBB....'],
  skull: ['..wwww....', '.wwwwwW...', '.wkwkwW...', '.wwkwWW...', '..wWwW....'],
  cloth: ['.rrr.rr...', 'rrRrrrrR..', '.rRRrRrr..', '...rr..R..'],
  candle: ['...y......', '...w..y...', '..ww..w...', '..wW..wW..', '.WwWWWwWW.'],
  glyph: ['..pppp....', '.p.pp.p...', 'p.p..p.p..', 'pp.pp.pp..', '.p.pp.p...', '..pppp....'],
  tendril: ['.....PP...', '..P.P..P..', '.P.P..P...', '.P..PP..P.', '..P...PP..', '...PPP....'],
  ivy: ['gG.g..GgG.gG', 'Gg.GgG.gL..g', '.gLg.g.G..Gg', '..G..Lg....g', '..g..G.....G', '.....g......'],
  crack: ['..k.........', '..kk........', '...k..k.....', '....kk......', '.....k......', '.....kk.....'],
  gem: ['......c.....', '..c..cC.....', '.cC..cCc....', '.cCC.cCCcC..', '..C...C.C...'],
  banner: ['.oooooooo...', '..rrRRrr....', '..ryRRyr....', '..rryyrr....', '..rrRRrr....', '..rrRRrr....', '..rR..Rr....', '..R....R....'],
  chain: ['..i.....i...', '..s.....s...', '..i.....i...', '..s.....s...', '..i....sis..', '..s....i.i..', '.sis........'],
  bars: ['..kkkkkkk...', '..kskskSk...', '..kskskSk...', '..kskskSk...', '..kkkkkkk...'],
  eye: ['...PPPPP....', '..PffffpP...', '.PffpkpffP..', '..PffffpP...', '...PPPPP....'],
};

function dgPicture(c, px, py, name) {
  const rows = DG_PICTURES[name];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const key = row[x];
      if (key === '.') continue;
      let run = 1;
      while (row[x + run] === key) run++;
      tsRect(c, px + x, py + y, run, 1, DG_COLORS[key]);
      x += run - 1;
    }
  });
}

// ---- what a tile looks like, from its neighbors ----

const isRock = (map, x, y) => map.getTile(x, y) === TILE.WALL;

// 'face' shows its front to the player, 'top' borders open ground, 'solid' is deep rock
export function wallShape(map, x, y) {
  if (!isRock(map, x, y + 1)) return 'face';
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) if (!isRock(map, x + dx, y + dy)) return 'top';
  }
  return 'solid';
}

export function doorIsSideOn(map, x, y) {
  return isRock(map, x, y - 1) && isRock(map, x, y + 1);
}

const DG_KEEP_CLEAR = [TILE.DOOR, TILE.DOOR_OPEN, TILE.STAIRS_DOWN];

// scenery hugs the walls; the middle of a room stays mostly open
export function propAt(map, x, y, biome) {
  if (map.getTile(x, y) !== TILE.FLOOR) return null;
  const around = [[0, -1], [1, 0], [-1, 0], [0, 1]].map(([dx, dy]) => map.getTile(x + dx, y + dy));
  if (around.some(t => DG_KEEP_CLEAR.includes(t))) return null;
  const chance = around.includes(TILE.WALL) ? 0.24 : 0.05;
  if (tsHash(x, y, 21) > chance) return null;
  const props = dungeonArt(biome).props;
  return props[Math.floor(tsHash(x, y, 22) * props.length)];
}

export function findTorches(map, biome) {
  const torches = [];
  for (let y = 0; y < map.height; y++) {
    let last = -9;
    for (let x = 0; x < map.width; x++) {
      if (!isRock(map, x, y) || map.getTile(x, y + 1) !== TILE.FLOOR) continue;
      if (x - last < 5 || tsHash(x, y, 31) > 0.34) continue;
      last = x;
      torches.push({ x, y, flame: dungeonArt(biome).flame });
    }
  }
  return torches;
}

function onBossRing(map, x, y) {
  return (map.rooms || []).some(r => r.type === 'boss' &&
    x > r.x && y > r.y && x < r.x + r.width - 1 && y < r.y + r.height - 1 &&
    (x === r.x + 1 || y === r.y + 1 || x === r.x + r.width - 2 || y === r.y + r.height - 2));
}

// ---- painters: px, py is the top left pixel of the tile ----

function dgSpeckle(c, px, py, x, y, seed, count, color, w = 2, h = 1) {
  for (let i = 0; i < count; i++) {
    tsRect(c, px + Math.floor(tsHash(x, y, seed + i) * (17 - w)), py + Math.floor(tsHash(y, x, seed + i + 50) * (17 - h)), w, h, color);
  }
}

// smooth noise, about three tiles across
function dgNoise(x, y) {
  const gx = x / 2.6;
  const gy = y / 2.6;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const ease = t => t * t * (3 - 2 * t);
  const fx = ease(gx - ix);
  const fy = ease(gy - iy);
  const row = j => tsHash(ix, iy + j, 7) * (1 - fx) + tsHash(ix + 1, iy + j, 7) * fx;
  return row(0) * (1 - fy) + row(1) * fy;
}

function dgSlab(c, px, py, w, h, tone, shades) {
  const [, , light, dark] = shades;
  tsRect(c, px, py, w, h, tone);
  tsRect(c, px, py, w, 1, light);
  tsRect(c, px, py + h - 1, w, 1, dark);
  tsRect(c, px + w - 1, py, 1, h, dark);
}

function dgFloor(c, map, x, y, art, shades) {
  const px = x * 16;
  const py = y * 16;
  const [base, alt, light, dark] = shades;
  const roll = tsHash(x, y, 1);
  tsRect(c, px, py, 16, 16, base);
  if (art.style === 'slab') {
    const tone = i => (tsHash(x, y, 40 + i) > 0.5 ? base : alt);
    if (roll < 0.45) dgSlab(c, px, py, 16, 16, tone(0), shades);
    else if (roll < 0.75) for (let i = 0; i < 2; i++) dgSlab(c, px, py + i * 8, 16, 8, tone(i), shades);
    else for (let i = 0; i < 4; i++) dgSlab(c, px + (i % 2) * 8, py + (i >> 1) * 8, 8, 8, tone(i), shades);
    if (tsHash(x, y, 2) > 0.86) for (let i = 0; i < 5; i++) tsRect(c, px + 4 + i, py + 3 + i * 2 - (i % 2), 1, 2, dark);
    dgSpeckle(c, px, py, x, y, 3, 2, alt);
  } else {
    // broad soft patches run across tiles so the ground does not read as a grid
    const earth = art.style === 'earth';
    for (let qy = 0; qy < 4; qy++) {
      for (let qx = 0; qx < 4; qx++) {
        const n = dgNoise(x + qx / 4, y + qy / 4);
        if (n > 0.6) tsRect(c, px + qx * 4, py + qy * 4, 4, 4, alt);
        else if (n < 0.27) tsRect(c, px + qx * 4, py + qy * 4, 4, 4, earth ? '#5c5a3d' : light);
      }
    }
    dgSpeckle(c, px, py, x, y, 14, 2, dark, 2, 1);
    dgSpeckle(c, px, py, x, y, 24, 3, light, earth ? 1 : 2, earth ? 2 : 1);
  }
}

function dgGroundShade(c, map, x, y) {
  const px = x * 16;
  const py = y * 16;
  if (isRock(map, x, y - 1)) {
    tsRect(c, px, py, 16, 2, 'rgba(12,8,20,0.42)');
    tsRect(c, px, py + 2, 16, 3, 'rgba(12,8,20,0.2)');
  }
  if (isRock(map, x - 1, y)) tsRect(c, px, py, 2, 16, 'rgba(12,8,20,0.24)');
  if (isRock(map, x + 1, y)) tsRect(c, px + 15, py, 1, 16, 'rgba(12,8,20,0.16)');
}

function dgCap(c, map, x, y, art, h) {
  const px = x * 16;
  const py = y * 16;
  const [deep, mid, light] = art.cap;
  tsRect(c, px, py, 16, h, mid);
  if (h > 4) {
    dgSpeckle(c, px, py, x, y, 60, 3, deep, 5, 3);
    if (art.style === 'earth') dgSpeckle(c, px, py, x, y, 70, 4, light, 2, 1);
    if (art.style === 'slab') tsRect(c, px, py + 8, 16, 1, deep);
  }
  const open = (dx, dy) => !isRock(map, x + dx, y + dy);
  if (open(0, -1)) tsRect(c, px, py, 16, 2, light);
  if (open(-1, 0)) tsRect(c, px, py, 2, h, light);
  if (open(1, 0)) tsRect(c, px + 14, py, 2, h, light);
  // inner corners: the rim turns with the room
  if (open(-1, -1)) tsRect(c, px, py, 2, 2, light);
  if (open(1, -1)) tsRect(c, px + 14, py, 2, 2, light);
  if (h > 4 && open(-1, 1)) tsRect(c, px, py + 14, 2, 2, light);
  if (h > 4 && open(1, 1)) tsRect(c, px + 14, py + 14, 2, 2, light);
}

function dgFace(c, map, x, y, art) {
  const px = x * 16;
  const py = y * 16;
  const [base, alt, light, dark] = art.face;
  dgCap(c, map, x, y, art, 4);
  tsRect(c, px, py + 4, 16, 12, base);
  if (art.style === 'rock') {
    for (let i = 0; i < 4; i++) {
      const bx = i * 4;
      const drop = Math.floor(tsHash(x, i, y + 80) * 5);
      tsRect(c, px + bx, py + 5 + drop, 3, 9 - drop, i % 2 ? alt : base);
      tsRect(c, px + bx, py + 5 + drop, 1, 7 - drop, light);
      tsRect(c, px + bx + 3, py + 6, 1, 9, dark);
    }
  } else {
    for (let row = 0; row < 3; row++) {
      const by = py + 5 + row * 4 - (row ? 1 : 0);
      const shift = (row + y) % 2 ? 4 : 0;
      tsRect(c, px, by + 3, 16, 1, dark);
      for (const bx of [shift, shift + 8]) {
        if (tsHash(x * 3 + bx, y, row + 90) > 0.6) tsRect(c, px + bx, by, Math.min(7, 16 - bx), 3, alt);
        tsRect(c, px + bx, by, Math.min(6, 16 - bx), 1, light);
        tsRect(c, px + ((bx + 7) % 16), by, 1, 3, dark);
      }
    }
  }
  tsRect(c, px, py + 4, 16, 1, art.cap[2]);
  tsRect(c, px, py + 5, 16, 1, 'rgba(12,8,20,0.35)');
  tsRect(c, px, py + 14, 16, 2, 'rgba(12,8,20,0.4)');
  if (!isRock(map, x - 1, y)) tsRect(c, px, py + 4, 1, 12, light);
  if (!isRock(map, x + 1, y)) tsRect(c, px + 15, py + 4, 1, 12, dark);
  if (tsHash(x, y, 32) < (art.style === 'earth' ? 0.65 : 0.3) && map.getTile(x, y + 1) === TILE.FLOOR) {
    const name = art.decor[Math.floor(tsHash(x, y, 33) * art.decor.length)];
    dgPicture(c, px + 2, py + 5, name);
  }
}

function dgBracket(c, px, py) {
  tsRect(c, px + 7, py + 8, 2, 5, '#5d3d29');
  tsRect(c, px + 6, py + 7, 4, 2, '#4a4a58');
  tsRect(c, px + 6, py + 7, 4, 1, '#96939c');
}

function dgDoor(c, map, x, y, art, open) {
  const px = x * 16;
  const py = y * 16;
  const [wood, woodDark, woodLight] = art.wood;
  dgFloor(c, map, x, y, art, art.path);
  if (doorIsSideOn(map, x, y)) {
    dgGroundShade(c, map, x, y);
    if (open) {
      tsRect(c, px + 2, py, 12, 4, '#1f1822');
      tsRect(c, px + 3, py, 10, 3, wood);
      tsRect(c, px + 3, py, 10, 1, woodLight);
      return;
    }
    tsRect(c, px + 4, py, 8, 16, '#1f1822');
    tsRect(c, px + 5, py, 6, 15, wood);
    tsRect(c, px + 5, py, 2, 15, woodLight);
    tsRect(c, px + 9, py, 2, 15, woodDark);
    for (const by of [3, 11]) tsRect(c, px + 5, py + by, 6, 1, '#4a4a58');
    tsRect(c, px + 7, py + 7, 2, 2, art.trim);
    return;
  }
  tsRect(c, px, py, 16, 4, art.cap[1]);
  tsRect(c, px, py + 3, 16, 1, art.cap[2]);
  tsRect(c, px, py + 4, 16, 12, '#1f1822');
  for (const bx of [0, 14]) {
    tsRect(c, px + bx, py + 4, 2, 12, art.face[2]);
    tsRect(c, px + bx + 1, py + 4, 1, 12, art.face[3]);
  }
  if (open) {
    tsRect(c, px + 3, py + 6, 10, 10, art.path[3]);
    tsRect(c, px + 3, py + 11, 10, 5, art.path[1]);
    tsRect(c, px + 2, py + 5, 3, 11, woodDark);
    tsRect(c, px + 2, py + 5, 1, 11, woodLight);
    return;
  }
  tsRect(c, px + 3, py + 5, 10, 10, wood);
  for (const bx of [3, 7, 11]) tsRect(c, px + bx, py + 5, 1, 10, woodLight);
  for (const bx of [6, 10]) tsRect(c, px + bx, py + 5, 1, 10, woodDark);
  for (const by of [7, 12]) tsRect(c, px + 3, py + by, 10, 1, '#4a4a58');
  tsRect(c, px + 10, py + 9, 2, 2, art.trim);
}

function dgStairs(c, map, x, y, art) {
  const px = x * 16;
  const py = y * 16;
  dgFloor(c, map, x, y, art, art.floor);
  tsRect(c, px + 1, py + 1, 14, 14, '#1f1822');
  // each step is narrower and darker than the last, so it reads as going down
  ['#e9dfc4', '#b9ae98', '#857d78', '#514c56'].forEach((tone, i) => {
    tsRect(c, px + 2 + i, py + 11 - i * 3, 12 - i * 2, 3, tone);
    tsRect(c, px + 2 + i, py + 13 - i * 3, 12 - i * 2, 1, 'rgba(20,12,28,0.45)');
  });
  for (const [bx, by] of [[1, 1], [13, 1], [1, 13], [13, 13]]) tsRect(c, px + bx, py + by, 2, 2, art.trim);
}

function dgWater(c, map, x, y, art) {
  const px = x * 16;
  const py = y * 16;
  const [base, deep, light, foam] = art.water;
  const dry = (dx, dy) => map.getTile(x + dx, y + dy) !== TILE.WATER;
  tsRect(c, px, py, 16, 16, base);
  dgSpeckle(c, px, py, x, y, 100, 3, deep, 7, 3);
  dgSpeckle(c, px, py, x, y, 110, 2, light, 4, 1);
  if (dry(0, -1)) {
    tsRect(c, px, py, 16, 3, art.floor[3]);
    tsRect(c, px, py + 3, 16, 1, deep);
  }
  if (dry(0, 1)) tsRect(c, px, py + 14, 16, 1, foam);
  if (dry(0, 1)) tsRect(c, px, py + 15, 16, 1, art.floor[2]);
  if (dry(-1, 0)) tsRect(c, px, py, 1, 16, art.floor[3]);
  if (dry(1, 0)) tsRect(c, px + 15, py, 1, 16, art.floor[2]);
}

function dgTrap(c, map, x, y, art) {
  const px = x * 16;
  const py = y * 16;
  dgFloor(c, map, x, y, art, art.floor);
  tsRect(c, px + 2, py + 2, 12, 12, '#1f1822');
  tsRect(c, px + 3, py + 3, 10, 10, '#4b4450');
  tsRect(c, px + 3, py + 3, 10, 1, '#6d6573');
  for (const [bx, by] of [[4, 5], [7, 4], [10, 5], [5, 9], [9, 9]]) {
    tsRect(c, px + bx, py + by, 2, 3, '#1f1822');
    tsRect(c, px + bx, py + by, 1, 2, '#e4dfe4');
    tsRect(c, px + bx, py + by + 2, 1, 1, '#c2483c');
  }
}

export function paintDungeonTile(c, map, x, y, biome) {
  const art = dungeonArt(biome);
  const px = x * 16;
  const py = y * 16;
  const tile = map.getTile(x, y);
  if (tile === TILE.WALL) {
    const shape = wallShape(map, x, y);
    if (shape === 'solid') tsRect(c, px, py, 16, 16, art.cap[0]);
    else if (shape === 'top') dgCap(c, map, x, y, art, 16);
    else dgFace(c, map, x, y, art);
    return;
  }
  if (tile === TILE.DOOR || tile === TILE.DOOR_OPEN) {
    dgDoor(c, map, x, y, art, tile === TILE.DOOR_OPEN);
    return;
  }
  if (tile === TILE.WATER) {
    dgWater(c, map, x, y, art);
    return;
  }
  if (tile === TILE.STAIRS_DOWN) dgStairs(c, map, x, y, art);
  else if (tile === TILE.TRAP) dgTrap(c, map, x, y, art);
  else dgFloor(c, map, x, y, art, tile === TILE.CORRIDOR ? art.path : art.floor);
  if (tile === TILE.FLOOR && onBossRing(map, x, y)) {
    // a worn inlaid border, joined up tile to tile
    const inlay = 'rgba(128,34,46,0.62)';
    tsRect(c, px + 6, py + 6, 4, 4, inlay);
    if (onBossRing(map, x - 1, y)) tsRect(c, px, py + 6, 6, 4, inlay);
    if (onBossRing(map, x + 1, y)) tsRect(c, px + 10, py + 6, 6, 4, inlay);
    if (onBossRing(map, x, y - 1)) tsRect(c, px + 6, py, 4, 6, inlay);
    if (onBossRing(map, x, y + 1)) tsRect(c, px + 6, py + 10, 4, 6, inlay);
    if ((x + y) % 3 === 0) {
      tsRect(c, px + 7, py + 6, 2, 4, art.trim);
      tsRect(c, px + 6, py + 7, 4, 2, art.trim);
    }
  }
  dgGroundShade(c, map, x, y);
  const prop = propAt(map.real || map, x, y, biome);
  if (prop) dgPicture(c, px + 2 + Math.floor(tsHash(x, y, 23) * 3), py + 6 + Math.floor(tsHash(x, y, 24) * 3), prop);
}

// a 64 px repeating picture of what lies past the walls: canopy, rock or masonry
export function paintBeyond(c, biome) {
  const art = dungeonArt(biome);
  const [deep, mid, light] = art.beyond;
  tsRect(c, 0, 0, 64, 64, deep);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const roll = tsHash(x, y, 120);
      const px = x * 8;
      const py = y * 8;
      if (art.style === 'slab') {
        if (roll > 0.4) tsRect(c, px, py, 7, 7, mid);
        if (roll > 0.8) tsRect(c, px, py, 7, 1, light);
      } else if (roll > 0.35) {
        tsRect(c, px + 1, py, 6, 8, mid);
        tsRect(c, px, py + 2, 8, 4, mid);
        if (roll > 0.6) tsRect(c, px + 2, py + 1, 3, 2, light);
      }
    }
  }
}

// the floor, painted once per tile as the player finds it. walking costs one image copy.
export class DungeonGround {
  constructor(createCanvas) {
    this.createCanvas = createCanvas;
    this.map = null;
    this.biome = '';
    this.canvas = null;
    this.beyond = null;
    this.torches = [];
  }

  reset(map, biome) {
    this.map = map;
    this.biome = biome;
    this.canvas = this.createCanvas(map.width * 16, map.height * 16);
    this.ctx = this.canvas.getContext('2d');
    this.beyond = this.createCanvas(64, 64);
    paintBeyond(this.beyond.getContext('2d'), biome);
    // unexplored ground is part of the picture, so the screen needs one pass, not two
    for (let y = 0; y < map.height * 16; y += 64) {
      for (let x = 0; x < map.width * 16; x += 64) this.ctx.drawImage(this.beyond, x, y);
    }
    this.painted = new Int32Array(map.width * map.height).fill(-1);
    this.allTorches = findTorches(map, biome);
    this.torches = [];
    // what the player knows: unexplored ground counts as rock, so art never hints at hidden rooms
    this.known = {
      real: map, width: map.width, height: map.height, rooms: map.rooms,
      getTile: (x, y) => (map.isExplored(x, y) ? map.getTile(x, y) : TILE.WALL),
    };
  }

  // a tile's art depends on itself and its eight neighbors
  signature(x, y) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum = sum * 8 + this.known.getTile(x + dx, y + dy);
    return sum;
  }

  // a new array whenever a torch is found, so the light map knows to update
  findKnownTorches() {
    const found = this.allTorches.filter(t => this.map.isExplored(t.x, t.y) && this.map.isExplored(t.x, t.y + 1));
    if (found.length !== this.torches.length) this.torches = found;
  }

  paint(x, y) {
    paintDungeonTile(this.ctx, this.known, x, y, this.biome);
    if (this.torches.some(t => t.x === x && t.y === y)) dgBracket(this.ctx, x * 16, y * 16);
  }

  // view is an inclusive tile range
  update(map, biome, view) {
    if (map !== this.map || biome !== this.biome) this.reset(map, biome);
    this.findKnownTorches();
    for (let y = Math.max(0, view.y0); y <= Math.min(map.height - 1, view.y1); y++) {
      for (let x = Math.max(0, view.x0); x <= Math.min(map.width - 1, view.x1); x++) {
        if (!map.isExplored(x, y)) continue;
        const look = this.signature(x, y);
        if (this.painted[y * map.width + x] === look) continue;
        this.painted[y * map.width + x] = look;
        this.paint(x, y);
      }
    }
  }
}
