import { TILE, TOWN_SIZE } from './constants.js';
import { BUILDING_DEFS, VILLAGER_DEFS } from './town-data.js';
import { SHELTER_POS, SHELTER_ENTRANCE_POS, BEACON_POS, GATE_POS, BRIDGE_TILES } from './town.js';
import { buildTownSceneSprites, paintGrassTile, paintGrassPatch, paintGroundClutter, paintDoorstone, paintRubbleTile, paintPathTile, paintRiver, paintHill, tsHash, tsRect, TOWN_ART } from './town-sprites.js';

// forest ring painted around the map so the camera never shows black
export const TOWN_MARGIN = 20;
// height of the status bars the game draws over the top and bottom
const SCENE_BAR = 48;
const DAY_PHASES = ['morning', 'day', 'dusk', 'night'];
const TIME_TINTS = {
  morning: { color: '#ffe6d2', glow: 0.15 },
  dusk: { color: '#e79a86', glow: 0.55 },
  night: { color: '#5a66a8', glow: 1 },
};
const TS_GHOST_KINDS = ['near', 'far', 'decor', 'central', 'isolated'];

let townSceneSprites = null;
let townGroundCache = null;
let townGlowCache = null;

// ---- pure helpers ----

export function getTimeOfDay(returns) {
  if (!Number.isFinite(returns) || returns < 0) return DAY_PHASES[0];
  return DAY_PHASES[Math.floor(returns) % DAY_PHASES.length];
}

export function getTimeTint(phase) {
  return Object.hasOwn(TIME_TINTS, phase) ? TIME_TINTS[phase] : null;
}

// n=1 e=2 s=4 w=8
export function pathEdgeMask(isPath, x, y) {
  return (isPath(x, y - 1) ? 1 : 0) | (isPath(x + 1, y) ? 2 : 0)
    | (isPath(x, y + 1) ? 4 : 0) | (isPath(x - 1, y) ? 8 : 0);
}

// plazas get cobbles, one-wide roads stay dirt
export function isCobble(isPath, x, y) {
  if (!isPath(x, y)) return false;
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      if (isPath(x + dx, y) && isPath(x, y + dy) && isPath(x + dx, y + dy)) return true;
    }
  }
  return false;
}

function sortKey(value) {
  return Number.isFinite(value) ? value : -Infinity;
}

export function sortDrawables(list) {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const base = sortKey(a.base) - sortKey(b.base);
    if (base) return base;
    return (a.layer || 0) - (b.layer || 0) || (a.x || 0) - (b.x || 0);
  });
}

// tiles the wish is about: gap <= dist, or for 'far' the zone that must stay empty
export function ghostRadiusRect(foot, check) {
  if (!foot || !check || !TS_GHOST_KINDS.includes(check.kind)) return null;
  if (!Number.isFinite(check.dist) || check.dist < 0) return null;
  const r = check.kind === 'far' ? Math.max(0, check.dist - 1) : check.dist;
  return { x: foot.x - r, y: foot.y - r, w: foot.w + r * 2, h: foot.h + r * 2 };
}

export function rectCenter(r) {
  return { x: r.x + (r.w - 1) / 2, y: r.y + (r.h - 1) / 2 };
}

export function nearestPoint(from, points) {
  let best = null;
  let bestDist = Infinity;
  for (const p of points || []) {
    const d = (p.x - from.x) ** 2 + (p.y - from.y) ** 2;
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

function sceneDef(type) {
  return Object.hasOwn(BUILDING_DEFS, type) ? BUILDING_DEFS[type] : null;
}

function sceneFootprint(b) {
  const def = b && sceneDef(b.type);
  return def ? { x: b.x, y: b.y, w: def.w, h: def.h } : null;
}

function ghostFootprint(ghost) {
  if (ghost.kind === 'decor') return { x: ghost.x, y: ghost.y, w: 1, h: 1 };
  return sceneFootprint(ghost);
}

// what to draw for each previewed wish: a radius box, and the other building it concerns
export function wishOverlays(ghost, buildings) {
  if (!ghost || !Array.isArray(ghost.preview)) return [];
  const foot = ghostFootprint(ghost);
  if (!foot) return [];
  const out = [];
  for (const entry of ghost.preview) {
    const check = entry?.wish?.check;
    if (!check || !Object.hasOwn(VILLAGER_DEFS, entry.villagerId)) continue;
    const owner = VILLAGER_DEFS[entry.villagerId].building;
    const ownerFoot = sceneFootprint((buildings || []).find(b => b && b.type === owner));
    let anchor = foot;
    let link = null;
    if (ghost.kind === 'decor') anchor = ownerFoot;
    else if (owner !== ghost.type) link = ownerFoot;
    const rect = ghostRadiusRect(anchor, check);
    if (!rect) continue;
    out.push({ rect, link, met: !!entry.after, kind: check.kind, target: check.target || null });
  }
  return out;
}

export function beaconStage(level) {
  if (!Number.isFinite(level) || level < 1) return 0;
  if (level < 3) return 1;
  return level < 6 ? 2 : 3;
}

export function getTownLabel(pos, buildings) {
  if (!pos) return null;
  if (pos.x === SHELTER_ENTRANCE_POS.x && pos.y === SHELTER_ENTRANCE_POS.y) return 'Shelter';
  if (pos.x === GATE_POS.x && pos.y === GATE_POS.y) return 'Descend';
  for (const b of buildings || []) {
    const def = b && sceneDef(b.type);
    if (def && pos.x === b.x + def.doorDx && pos.y === b.y + def.h) return `${def.name} Lv.${b.level}`;
  }
  return null;
}

// ---- cached ground ----

function makeTownCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export function getSceneSprites() {
  if (!townSceneSprites) townSceneSprites = buildTownSceneSprites(makeTownCanvas);
  return townSceneSprites;
}

function buildGround(map, sprites) {
  const size = (TOWN_SIZE + TOWN_MARGIN * 2) * 16;
  const canvas = makeTownCanvas(size, size);
  const c = canvas.getContext('2d');
  c.imageSmoothingEnabled = false;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < TOWN_SIZE && y < TOWN_SIZE;
  const clamp = v => Math.max(0, Math.min(TOWN_SIZE - 1, v));
  const tile = (x, y) => (inMap(x, y) ? map.getTile(x, y) : null);
  // the river and its bridge count as water, and it runs on past the north and south edges
  const isWater = (x, y) => {
    const t = map.getTile(clamp(x), clamp(y));
    return t === TILE.TOWN_WATER || t === TILE.BRIDGE || t === TILE.BRIDGE_BROKEN;
  };
  const roadTiles = [TILE.TOWN_PATH, TILE.DOORSTEP, TILE.SHELTER_ENTRANCE, TILE.BRIDGE, TILE.DUNGEON_GATE];
  const isRoad = (x, y) => roadTiles.includes(tile(x, y))
    || (x >= SHELTER_POS.x && x <= SHELTER_POS.x + 1 && y >= SHELTER_POS.y && y <= SHELTER_POS.y + 1)
    || (x === BEACON_POS.x && y === BEACON_POS.y);
  const isHill = (x, y) => tile(x, y) === TILE.TOWN_HILL;
  const lo = -TOWN_MARGIN;
  const hi = TOWN_SIZE + TOWN_MARGIN;

  const each = (fn) => {
    for (let y = lo; y < hi; y++) {
      for (let x = lo; x < hi; x++) fn(x, y, (x - lo) * 16, (y - lo) * 16);
    }
  };
  each((x, y, px, py) => paintGrassTile(c, px, py, x, y));
  const patches = Math.floor((hi - lo) ** 2 / 9);
  for (let i = 0; i < patches; i++) {
    paintGrassPatch(c, Math.floor(tsHash(i, 1, 9) * size), Math.floor(tsHash(i, 2, 9) * size),
      14 + Math.floor(tsHash(i, 3, 9) * 34), 8 + Math.floor(tsHash(i, 4, 9) * 18), i % 2 === 0);
  }
  each((x, y, px, py) => {
    if (isWater(x, y)) return;
    const t = tile(x, y);
    if (isHill(x, y)) return;
    if (t === TILE.TOWN_ROCK) paintRubbleTile(c, px, py, x, y);
    else if (t === TILE.DOORSTEP && !pathEdgeMask(isRoad, x, y)) paintDoorstone(c, px, py);
    else if (isRoad(x, y)) paintPathTile(c, px, py, x, y, pathEdgeMask(isRoad, x, y), isCobble(isRoad, x, y));
    else if (t === TILE.GRASS || t === null) paintGroundClutter(c, px, py, x, y);
  });
  // [left, right) pixel edges of each map row holding the feature
  const rowSpan = (has, y) => {
    const cols = [];
    for (let x = 0; x < TOWN_SIZE; x++) {
      if (has(x, y)) cols.push(x);
    }
    return cols.length ? [(cols[0] - lo) * 16, (cols[cols.length - 1] + 1 - lo) * 16] : null;
  };
  const water = [];
  for (let y = lo; y < hi; y++) water.push(rowSpan(isWater, y));
  paintRiver(c, water);
  const hill = [];
  let hillTop = null;
  for (let y = 0; y < TOWN_SIZE; y++) {
    const span = rowSpan(isHill, y);
    if (!span) continue;
    if (hillTop === null) hillTop = (y - lo) * 16;
    hill.push(span);
  }
  paintHill(c, hill, hillTop, 9, '#6d9443');
  // a second tier so the heart of the hills reads as a summit
  const summit = hill.slice(2, -1).map(([l, r]) => [l + 36, r - 36]).filter(([l, r]) => r - l > 24);
  paintHill(c, summit, hillTop + 26, 6, '#779f48');
  // dusk under the trees, fading in over three tiles
  each((x, y, px, py) => {
    const out = Math.max(-x, -y, x - TOWN_SIZE + 1, y - TOWN_SIZE + 1);
    if (out > 0) tsRect(c, px, py, 16, 16, `rgba(10,30,30,${Math.min(3, out) * 0.07})`);
  });

  // forest outside the map, painted back to front
  for (let y = lo; y < hi; y++) {
    for (let x = lo; x < hi; x++) {
      if (inMap(x, y) || isWater(x, y)) continue;
      const roll = tsHash(x, y, 31);
      if (roll < 0.22) continue;
      const jx = Math.floor(tsHash(x, y, 32) * 8) - 4;
      const jy = Math.floor(tsHash(x, y, 33) * 6);
      // keep trunks and crowns off the playable ground
      if (x >= -1 && x <= TOWN_SIZE && y >= -1 && y <= TOWN_SIZE + 1) continue;
      c.drawImage(sprites[roll > 0.6 ? 'tree_pine' : 'tree_oak'], (x - lo) * 16 + jx, (y - lo) * 16 - 16 + jy);
    }
  }
  // thin treeline right at the edge
  for (let i = -1; i <= TOWN_SIZE; i++) {
    for (const [x, y] of [[i, -1], [-1, i], [TOWN_SIZE, i], [i, TOWN_SIZE + 1]]) {
      if (isWater(x, y) || tsHash(x, y, 34) < 0.25) continue;
      c.drawImage(sprites[tsHash(x, y, 35) > 0.5 ? 'tree_pine' : 'tree_oak'], (x - lo) * 16, (y - lo) * 16 - 16);
    }
  }

  // soft bank shade under the gate wall and on flat stones
  for (let y = 0; y < TOWN_SIZE; y++) {
    for (let x = 0; x < TOWN_SIZE; x++) {
      const t = map.getTile(x, y);
      if (t !== TILE.TOWN_ROCK) continue;
      const px = (x - lo) * 16;
      const py = (y - lo) * 16;
      tsRect(c, px + 3, py + 12, 14, 5, 'rgba(20,30,20,0.3)');
    }
  }
  return canvas;
}

function getGround(game, sprites) {
  const revision = game.townRevision;
  const cache = townGroundCache;
  if (!cache || cache.map !== game.townMap || cache.revision !== revision) {
    townGroundCache = { map: game.townMap, revision, canvas: buildGround(game.townMap, sprites) };
  }
  return townGroundCache.canvas;
}

// ---- drawables ----

// sprite anchored by the bottom left of its footprint, coordinates in tiles
function spriteDrawable(sprite, x, baseY, layer = 0) {
  return {
    sprite, layer, x,
    base: baseY,
    px: x * 16,
    py: (baseY + 1) * 16 - sprite.height,
  };
}

function collectDrawables(game, sprites, nowMs) {
  const list = [];
  const map = game.townMap;
  const town = game.saveData?.town || {};
  const add = (key, x, baseY, extra) => {
    if (!sprites[key]) return;
    list.push({ ...spriteDrawable(sprites[key], x, baseY), ...extra });
  };

  for (let y = 0; y < TOWN_SIZE; y++) {
    for (let x = 0; x < TOWN_SIZE; x++) {
      const t = map.getTile(x, y);
      if (t === TILE.TOWN_ROCK) {
        const roll = tsHash(x, y, 6);
        add(`rock_${roll > 0.62 ? 2 : roll > 0.3 ? 1 : 0}`, x, y,
          { px: x * 16 + Math.floor(tsHash(x, y, 7) * 7) - 3 });
      }
      else if (t === TILE.TOWN_TREE_FIXED) add(tsHash(x, y, 8) > 0.5 ? 'tree_pine' : 'tree_oak', x, y, { shadow: 12 });
    }
  }
  add('gate', GATE_POS.x - 1, GATE_POS.y, { shadow: 46 });
  const bridge = map.getTile(BRIDGE_TILES[1].x, BRIDGE_TILES[1].y) === TILE.BRIDGE ? 'bridge_whole' : 'bridge_broken';
  if (sprites[bridge]) {
    // flat: drawn before anyone who stands on it
    list.push({ sprite: sprites[bridge], base: -1, x: 0, px: BRIDGE_TILES[0].x * 16, py: BRIDGE_TILES[0].y * 16 - 8 });
  }
  add('shelter', SHELTER_POS.x, SHELTER_POS.y + 1, { shadow: 30 });
  add(`beacon_${beaconStage(town.beacon?.level)}`, BEACON_POS.x, BEACON_POS.y, { shadow: 12, flicker: true });

  // a building being moved is only drawn as its ghost
  const moving = game.townBuild?.tool === 'move' ? game.townBuild.buildingId : null;
  for (const b of town.buildings || []) {
    const def = b && sceneDef(b.type);
    if (!def || (moving && b.id === moving)) continue;
    const level = Math.max(1, Math.min(3, Math.floor(b.level) || 1));
    add(`${b.type}_${level}`, b.x, b.y + def.h - 1, { shadow: b.type === 'farm' ? 0 : def.w * 16 - 4 });
  }

  const decor = town.decor || [];
  const fences = new Set(decor.filter(d => d && d.type === 'fence').map(d => `${d.x},${d.y}`));
  const isFence = (x, y) => fences.has(`${x},${y}`);
  for (const d of decor) {
    if (!d || d.type === 'path') continue;
    if (d.type === 'fence') add(`fence_${pathEdgeMask(isFence, d.x, d.y)}`, d.x, d.y);
    else if (d.type === 'flowers') list.push({ ...spriteDrawable(sprites.decor_flowers, d.x, d.y), base: -1 });
    else add(`decor_${d.type}`, d.x, d.y, { shadow: 10 });
  }

  for (const v of game.townVillagers || []) {
    if (!v) continue;
    const x = Number.isFinite(v.px) ? v.px : v.x;
    const y = Number.isFinite(v.py) ? v.py : v.y;
    add(`villager_${v.id}_${v.frame ? 1 : 0}`, x, y, { shadow: 10, layer: 1, badge: v.badge });
  }

  const pos = game.townDraw || game.townPlayerPos;
  const hero = pos && game.sprites?.get(`player_${game.selectedClass}`);
  if (hero) {
    list.push({ sprite: hero, base: pos.y, layer: 2, x: pos.x, px: pos.x * 16, py: pos.y * 16 - 1, w: 16, h: 16, shadow: 10 });
  }
  return sortDrawables(list);
}

// ---- frame ----

function sceneView(game) {
  const cam = game.camera;
  const scale = cam.tileSize / 16;
  const origin = cam.tileToScreen(0, 0);
  return {
    ctx: game.ctx,
    scale,
    ts: cam.tileSize,
    // art pixel to screen pixel; rounding keeps every sprite on the same grid
    sx: px => Math.round(origin.sx + px * scale),
    sy: py => Math.round(origin.sy + py * scale),
  };
}

function blit(view, sprite, px, py, w = sprite.width, h = sprite.height) {
  const x = view.sx(px);
  const y = view.sy(py);
  view.ctx.drawImage(sprite, x, y, view.sx(px + w) - x, view.sy(py + h) - y);
}

function drawShadow(view, d) {
  const width = d.shadow;
  const center = d.px + (d.w || d.sprite.width) / 2;
  const foot = d.py + (d.h || d.sprite.height);
  const c = view.ctx;
  c.fillStyle = 'rgba(15,25,30,0.28)';
  c.fillRect(view.sx(center - width / 2 + 3), view.sy(foot - 3), Math.round(width * view.scale), Math.round(4 * view.scale));
}

function getGlow(color) {
  if (!townGlowCache) townGlowCache = {};
  if (!townGlowCache[color]) {
    const rgb = { warm: '255,190,90', fire: '255,120,40', magic: '150,110,255' }[color];
    const canvas = makeTownCanvas(64, 64);
    const c = canvas.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},0.85)`);
    g.addColorStop(0.35, `rgba(${rgb},0.35)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    townGlowCache[color] = canvas;
  }
  return townGlowCache[color];
}

function drawShimmer(view, game, nowMs) {
  const cam = game.camera;
  const step = Math.floor(nowMs / 220);
  for (let y = Math.floor(cam.y) - 1; y <= cam.y + cam.viewportHeight + 1; y++) {
    for (let x = Math.floor(cam.x) - 1; x <= cam.x + cam.viewportWidth + 1; x++) {
      if (x < 0 || y < 0 || x >= TOWN_SIZE || y >= TOWN_SIZE) continue;
      if (game.townMap.getTile(x, y) !== TILE.TOWN_WATER) continue;
      const phase = (step + Math.floor(tsHash(x, y, 3) * 9)) % 9;
      if (phase > 3) continue;
      const px = x * 16 + 6 + Math.floor(tsHash(x, y, 4) * 4);
      // drifts downstream
      const py = y * 16 + 5 + phase * 2;
      view.ctx.fillStyle = phase === 1 || phase === 2 ? 'rgba(210,240,250,0.75)' : 'rgba(170,215,235,0.4)';
      view.ctx.fillRect(view.sx(px), view.sy(py), Math.round(4 * view.scale), Math.max(1, Math.round(view.scale)));
    }
  }
}

function drawSmoke(view, emitters, nowMs) {
  emitters.forEach((e, n) => {
    for (let i = 0; i < 4; i++) {
      const t = ((nowMs / 2600) + i / 4 + n * 0.17) % 1;
      const size = 2 + Math.floor(t * 4);
      const x = e.x + Math.sin(t * 5 + n) * 2 + t * 7;
      const y = e.y - 2 - t * 18;
      const rgb = e.color === 'magic' ? '190,150,240' : '215,210,220';
      view.ctx.fillStyle = `rgba(${rgb},${(0.6 * (1 - t)).toFixed(2)})`;
      view.ctx.fillRect(view.sx(x - size / 2), view.sy(y - size / 2), Math.round(size * view.scale), Math.round(size * view.scale));
    }
  });
}

function drawFlicker(view, d, nowMs) {
  const lights = d.sprite.townMeta?.lights || [];
  if (!lights.length) return;
  const l = lights[0];
  for (let i = 0; i < 4; i++) {
    const t = ((nowMs / 900) + i * 0.27) % 1;
    view.ctx.fillStyle = t < 0.5 ? TOWN_ART.fireHot : TOWN_ART.fire;
    view.ctx.fillRect(view.sx(d.px + l.x - 3 + i * 2), view.sy(d.py + l.y - 4 - t * 10), Math.ceil(view.scale), Math.ceil(view.scale));
  }
}

function drawLighting(view, game, lights, nowMs) {
  const tint = getTimeTint(getTimeOfDay(game.saveData?.town?.deeds?.returns));
  const c = view.ctx;
  const { width, height } = game.canvas;
  if (tint) {
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = tint.color;
    c.fillRect(0, 0, width, height);
  }
  c.globalCompositeOperation = 'lighter';
  const strength = tint ? tint.glow : 0;
  lights.forEach((l, i) => {
    const alpha = l.always ? 0.18 + strength * 0.6 : strength * 0.75;
    if (alpha <= 0) return;
    const wobble = l.color === 'fire' ? 1 + Math.sin(nowMs / 130 + i * 2) * 0.06 : 1;
    const r = l.r * wobble;
    c.globalAlpha = Math.min(1, alpha);
    blit(view, getGlow(l.color || 'warm'), l.x - r, l.y - r, r * 2, r * 2);
  });
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  // fireflies once the light goes
  if (strength >= 0.5) {
    for (let i = 0; i < 26; i++) {
      const bx = tsHash(i, 1, 50) * TOWN_SIZE * 16 + Math.sin(nowMs / 1400 + i) * 8;
      const by = tsHash(i, 2, 50) * TOWN_SIZE * 16 + Math.cos(nowMs / 1100 + i * 3) * 6;
      if (Math.sin(nowMs / 500 + i * 1.7) < 0) continue;
      c.fillStyle = '#e8ff8a';
      c.fillRect(view.sx(bx), view.sy(by), Math.ceil(view.scale), Math.ceil(view.scale));
    }
  }
}

function drawBadge(view, d, nowMs) {
  const bounce = Math.floor(nowMs / 260) % 2;
  const x = d.px + 4;
  const y = d.py - 12 - bounce;
  const c = view.ctx;
  const box = (bx, by, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(view.sx(bx), view.sy(by), view.sx(bx + w) - view.sx(bx), view.sy(by + h) - view.sy(by));
  };
  // only gifts and deliveries shout; new talk is a small dot
  if (d.badge !== 'gift') {
    box(x + 2, y + 5, 4, 6, TOWN_ART.outline);
    box(x + 1, y + 6, 6, 4, TOWN_ART.outline);
    box(x + 2, y + 6, 4, 4, TOWN_ART.gold);
    box(x + 2, y + 6, 2, 1, '#fff1b0');
    return;
  }
  box(x, y - 1, 8, 12, TOWN_ART.outline);
  box(x - 1, y, 10, 10, TOWN_ART.outline);
  box(x, y, 8, 10, TOWN_ART.gold);
  box(x, y, 8, 1, '#fff1b0');
  box(x + 3, y + 2, 2, 4, TOWN_ART.outline);
  box(x + 3, y + 7, 2, 2, TOWN_ART.outline);
  box(x + 3, y + 11, 2, 1, TOWN_ART.outline);
}

function drawLabel(game, view, text, px, py) {
  const c = view.ctx;
  const size = Math.max(12, Math.round(view.ts * 0.42));
  c.font = `bold ${size}px monospace`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const w = Math.ceil(c.measureText(text).width) + 14;
  const h = size + 10;
  // stay on screen at the map edges
  const x = Math.max(w / 2 + 2, Math.min(game.canvas.width - w / 2 - 2, view.sx(px)));
  const y = Math.max(SCENE_BAR + h / 2 + 2, view.sy(py));
  c.fillStyle = 'rgba(24,18,32,0.88)';
  c.fillRect(Math.round(x - w / 2), Math.round(y - h / 2), w, h);
  c.fillStyle = TOWN_ART.gold;
  c.fillRect(Math.round(x - w / 2), Math.round(y + h / 2) - 2, w, 2);
  c.fillStyle = '#f6eeda';
  c.fillText(text, x, y);
  c.textAlign = 'start';
  c.textBaseline = 'alphabetic';
}

function targetPoints(game, target) {
  const town = game.saveData?.town || {};
  const terrain = { water: TILE.TOWN_WATER, rock: TILE.TOWN_ROCK, hill: TILE.TOWN_HILL };
  if (Object.hasOwn(terrain, target)) {
    const points = [];
    for (let y = 0; y < TOWN_SIZE; y++) {
      for (let x = 0; x < TOWN_SIZE; x++) {
        if (game.townMap.getTile(x, y) === terrain[target]) points.push({ x, y });
      }
    }
    return points;
  }
  const buildings = (town.buildings || []).filter(b => b && b.type === target).map(b => rectCenter(sceneFootprint(b)));
  return buildings.concat((town.decor || []).filter(d => d && d.type === target));
}

function dashedRect(view, rect, color, dash, weight = 2) {
  const c = view.ctx;
  const x = view.sx(rect.x * 16);
  const y = view.sy(rect.y * 16);
  c.setLineDash(dash);
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.strokeRect(x, y, view.sx((rect.x + rect.w) * 16) - x, view.sy((rect.y + rect.h) * 16) - y);
  c.setLineDash([]);
}

function tileLine(view, from, to, color) {
  const c = view.ctx;
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(view.sx(from.x * 16 + 8), view.sy(from.y * 16 + 8));
  c.lineTo(view.sx(to.x * 16 + 8), view.sy(to.y * 16 + 8));
  c.stroke();
  c.fillStyle = color;
  c.fillRect(view.sx(to.x * 16 + 8) - 3, view.sy(to.y * 16 + 8) - 3, 6, 6);
}

export function drawBuildGhost(game, ghost) {
  if (!ghost || !game?.ctx) return;
  const foot = ghostFootprint(ghost);
  if (!foot || !Number.isFinite(foot.x) || !Number.isFinite(foot.y)) return;
  const sprites = getSceneSprites();
  const view = sceneView(game);
  const c = view.ctx;
  c.imageSmoothingEnabled = false;
  const main = ghost.ok ? '#7dff8a' : '#ff6a5e';
  const fill = ghost.ok ? 'rgba(90,255,120,0.30)' : 'rgba(255,50,40,0.45)';
  const fillTiles = (x, y, w, h) => {
    c.fillStyle = fill;
    c.fillRect(view.sx(x * 16), view.sy(y * 16), view.sx((x + w) * 16) - view.sx(x * 16), view.sy((y + h) * 16) - view.sy(y * 16));
  };

  const center = rectCenter(foot);
  const overlays = wishOverlays(ghost, game.saveData?.town?.buildings);
  for (const o of overlays) {
    const color = o.met ? '#7dff8a' : '#ffb34d';
    dashedRect(view, o.rect, color, o.kind === 'far' || o.kind === 'isolated' ? [4, 6] : [10, 5]);
  }

  fillTiles(foot.x, foot.y, foot.w, foot.h);
  c.globalAlpha = 0.72;
  if (ghost.kind === 'decor') {
    const sprite = ghost.type === 'fence' ? sprites.fence_10 : sprites[`decor_${ghost.type}`];
    if (sprite) blit(view, sprite, foot.x * 16, (foot.y + 1) * 16 - sprite.height);
  } else {
    const sprite = sprites[`${ghost.type}_${Math.max(1, Math.min(3, ghost.level || 1))}`];
    if (sprite) blit(view, sprite, foot.x * 16, (foot.y + foot.h) * 16 - sprite.height);
  }
  c.globalAlpha = 1;
  // a refused spot washes the whole preview red
  if (!ghost.ok) fillTiles(foot.x, foot.y, foot.w, foot.h);
  // tile grid and outline over the preview
  c.strokeStyle = 'rgba(255,255,255,0.28)';
  c.lineWidth = 1;
  for (let y = 0; y < foot.h; y++) {
    for (let x = 0; x < foot.w; x++) {
      c.strokeRect(view.sx((foot.x + x) * 16) + 0.5, view.sy((foot.y + y) * 16) + 0.5, view.ts - 1, view.ts - 1);
    }
  }
  // dark keyline under the colored one so it shows on any roof
  dashedRect(view, foot, TOWN_ART.outline, [], 6);
  dashedRect(view, foot, main, [], 3);

  if (ghost.kind !== 'decor') {
    const def = BUILDING_DEFS[ghost.type];
    const step = { x: foot.x + def.doorDx, y: foot.y + def.h };
    fillTiles(step.x, step.y, 1, 1);
    dashedRect(view, { ...step, w: 1, h: 1 }, main, [3, 3]);
    // arrow pointing at the door
    const px = step.x * 16;
    const py = step.y * 16;
    c.fillStyle = '#ffffff';
    for (const [x, y, w] of [[7, 5, 2], [6, 6, 4], [5, 7, 6], [4, 8, 8], [7, 9, 2], [7, 10, 2], [7, 11, 2]]) {
      c.fillRect(view.sx(px + x), view.sy(py + y), Math.round(w * view.scale), Math.ceil(view.scale));
    }
  }

  for (const o of overlays) {
    const color = o.met ? '#7dff8a' : '#ffb34d';
    if (o.link) tileLine(view, center, rectCenter(o.link), color);
    else if (o.target && ghost.kind !== 'decor' && o.target !== ghost.type) {
      const near = nearestPoint(center, targetPoints(game, o.target));
      if (near) tileLine(view, center, near, color);
    } else if (ghost.kind === 'decor' && o.target === ghost.type) {
      tileLine(view, center, rectCenter({ ...o.rect }), color);
    }
  }
}

export function drawTownScene(game, nowMs = 0) {
  if (!game?.ctx || !game.townMap || !game.camera) return;
  const sprites = getSceneSprites();
  const view = sceneView(game);
  const c = view.ctx;
  const { width, height } = game.canvas;
  c.imageSmoothingEnabled = false;
  tsRect(c, 0, 0, width, height, '#000000');
  c.save();
  c.beginPath();
  c.rect(0, SCENE_BAR, width, Math.max(0, height - SCENE_BAR * 2));
  c.clip();

  const ground = getGround(game, sprites);
  blit(view, ground, -TOWN_MARGIN * 16, -TOWN_MARGIN * 16);
  drawShimmer(view, game, nowMs);

  const drawables = collectDrawables(game, sprites, nowMs);
  const lights = [];
  const smoke = [];
  for (const d of drawables) {
    if (d.shadow) drawShadow(view, d);
    blit(view, d.sprite, d.px, d.py, d.w, d.h);
    if (d.flicker) drawFlicker(view, d, nowMs);
    const meta = d.sprite.townMeta;
    if (!meta) continue;
    for (const l of meta.lights) lights.push({ ...l, x: d.px + l.x, y: d.py + l.y });
    for (const s of meta.smoke) smoke.push({ ...s, x: d.px + s.x, y: d.py + s.y });
  }
  drawSmoke(view, smoke, nowMs);
  drawLighting(view, game, lights, nowMs);

  // ui sits above the tint so it stays readable at night
  for (const d of drawables) {
    if (d.badge) drawBadge(view, d, nowMs);
  }
  const ghost = game.townBuild?.ghost;
  if (ghost) drawBuildGhost(game, ghost);
  else {
    const label = getTownLabel(game.townPlayerPos, game.saveData?.town?.buildings);
    if (label) drawLabel(game, view, label, game.townPlayerPos.x * 16 + 8, game.townPlayerPos.y * 16 + 25);
  }
  c.restore();
}
