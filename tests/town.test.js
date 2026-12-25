import { describe, it, expect } from 'vitest';
import {
  buildTownMap, getTownSpawnPos, getCampPos, SHELTER_POS, SHELTER_ENTRANCE_POS,
  BEACON_POS, GATE_POS, BRIDGE_TILES,
} from '../src/town.js';
import { TILE, TOWN_SIZE } from '../src/constants.js';
import { BUILDING_DEFS, VILLAGER_DEFS } from '../src/town-data.js';

const DEFAULT_SPAWN = { x: SHELTER_ENTRANCE_POS.x, y: SHELTER_ENTRANCE_POS.y + 1 };

function tiles(map) {
  const out = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) out.push({ x, y, t: map.getTile(x, y) });
  }
  return out;
}

function flood(map, start) {
  const seen = new Set([`${start.x},${start.y}`]);
  const queue = [start];
  while (queue.length) {
    const { x, y } = queue.pop();
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const k = `${nx},${ny}`;
      if (!seen.has(k) && map.isWalkable(nx, ny)) { seen.add(k); queue.push({ x: nx, y: ny }); }
    }
  }
  return seen;
}

describe('buildTownMap terrain', () => {
  it('is a deterministic 32x32 map, with or without a town', () => {
    const a = buildTownMap();
    expect([a.width, a.height]).toEqual([TOWN_SIZE, TOWN_SIZE]);
    for (const town of [undefined, null, {}, { buildings: [], decor: [] }, { buildings: 5, decor: 'x' }]) {
      expect(buildTownMap(town).tiles).toEqual(a.tiles);
    }
  });

  it('places the shelter, its entrance, the beacon and the walled gate', () => {
    const map = buildTownMap();
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) expect(map.getTile(SHELTER_POS.x + dx, SHELTER_POS.y + dy)).toBe(TILE.SHELTER);
    }
    expect(map.getTile(SHELTER_ENTRANCE_POS.x, SHELTER_ENTRANCE_POS.y)).toBe(TILE.SHELTER_ENTRANCE);
    expect(map.getTile(BEACON_POS.x, BEACON_POS.y)).toBe(TILE.BEACON);
    const gap = Math.max(Math.abs(BEACON_POS.x - SHELTER_ENTRANCE_POS.x), Math.abs(BEACON_POS.y - SHELTER_ENTRANCE_POS.y));
    expect(gap).toBeGreaterThan(1);
    expect(map.getTile(GATE_POS.x, GATE_POS.y)).toBe(TILE.DUNGEON_GATE);
    expect(GATE_POS.y).toBeLessThanOrEqual(2);
    for (const [x, y] of [[GATE_POS.x - 1, GATE_POS.y], [GATE_POS.x + 1, GATE_POS.y], [GATE_POS.x, GATE_POS.y - 1]]) {
      expect(map.getTile(x, y)).toBe(TILE.GATE_WALL);
    }
  });

  it('can reach the gate, the entrance and the default spawn from each other', () => {
    const map = buildTownMap();
    const seen = flood(map, SHELTER_ENTRANCE_POS);
    expect(seen.has(`${GATE_POS.x},${GATE_POS.y}`)).toBe(true);
    expect(seen.has(`${DEFAULT_SPAWN.x},${DEFAULT_SPAWN.y}`)).toBe(true);
  });

  it('has a river that splits the east bank off until the bridge is repaired', () => {
    const broken = buildTownMap();
    const fixed = buildTownMap({ bridgeRepaired: true });
    expect(BRIDGE_TILES.length).toBeGreaterThan(0);
    for (const b of BRIDGE_TILES) {
      expect(b.x).toBeGreaterThan(TOWN_SIZE / 2);
      expect(broken.getTile(b.x, b.y)).toBe(TILE.BRIDGE_BROKEN);
      expect(fixed.getTile(b.x, b.y)).toBe(TILE.BRIDGE);
    }
    const east = (seen) => [...seen].filter(k => Number(k.split(',')[0]) >= 27).length;
    expect(east(flood(broken, SHELTER_ENTRANCE_POS))).toBe(0);
    expect(east(flood(fixed, SHELTER_ENTRANCE_POS))).toBeGreaterThan(60);
  });

  it('leaves at least 60% of the west side as open grass', () => {
    const map = buildTownMap();
    let west = 0;
    let grass = 0;
    for (let y = 0; y < TOWN_SIZE; y++) {
      for (let x = 0; x < TOWN_SIZE && map.getTile(x, y) !== TILE.TOWN_WATER && map.getTile(x, y) !== TILE.BRIDGE_BROKEN; x++) {
        west++;
        if (map.getTile(x, y) === TILE.GRASS) grass++;
      }
    }
    expect(grass / west).toBeGreaterThanOrEqual(0.6);
  });

  it('has rock in the northwest, one contiguous hill mass in the south and border trees', () => {
    const all = tiles(buildTownMap());
    expect(all.some(c => c.t === TILE.TOWN_ROCK && c.x < 16 && c.y < 16)).toBe(true);
    const hills = all.filter(c => c.t === TILE.TOWN_HILL);
    expect(hills.length).toBeGreaterThan(30);
    const set = new Set(hills.map(c => `${c.x},${c.y}`));
    const queue = [hills[0]];
    const seen = new Set([`${hills[0].x},${hills[0].y}`]);
    while (queue.length) {
      const c = queue.pop();
      for (const [x, y] of [[c.x + 1, c.y], [c.x - 1, c.y], [c.x, c.y + 1], [c.x, c.y - 1]]) {
        const k = `${x},${y}`;
        if (set.has(k) && !seen.has(k)) { seen.add(k); queue.push({ x, y }); }
      }
    }
    expect(seen.size).toBe(hills.length);
    expect(hills.every(c => c.y > 16)).toBe(true);
    expect(all.some(c => c.t === TILE.TOWN_TREE_FIXED)).toBe(true);
  });

  it('marks everything explored and visible', () => {
    const map = buildTownMap();
    expect(tiles(map).every(c => map.isExplored(c.x, c.y) && map.isVisible(c.x, c.y))).toBe(true);
  });
});

describe('buildTownMap stamping', () => {
  it('stamps buildings, doorsteps and decor', () => {
    const map = buildTownMap({
      buildings: [{ id: 'a', type: 'forge', x: 5, y: 9, level: 1 }],
      decor: [{ type: 'path', x: 2, y: 9 }, { type: 'tree', x: 3, y: 9 }, { type: 'flowers', x: 4, y: 9 }],
    });
    const def = BUILDING_DEFS.forge;
    for (let dy = 0; dy < def.h; dy++) {
      for (let dx = 0; dx < def.w; dx++) expect(map.getTile(5 + dx, 9 + dy)).toBe(TILE.BUILDING);
    }
    expect(map.getTile(5 + def.doorDx, 9 + def.h)).toBe(TILE.DOORSTEP);
    expect(map.getTile(2, 9)).toBe(TILE.TOWN_PATH);
    expect(map.getTile(3, 9)).toBe(TILE.DECOR_BLOCK);
    expect(map.getTile(4, 9)).toBe(TILE.DECOR_FLAT);
  });

  it('ignores unknown or malformed entries', () => {
    const base = buildTownMap();
    const map = buildTownMap({
      buildings: [null, 4, { type: 'toString', x: 1, y: 1 }, { type: 'castle', x: 2, y: 2 }, { type: 'farm', x: NaN, y: 2 }],
      decor: [null, 'x', { type: 'constructor', x: 5, y: 9 }, { type: 'tree', x: 1.5, y: 9 }, { type: 'tree', x: 99, y: -1 }],
    });
    expect(map.tiles).toEqual(base.tiles);
  });

  it('gives each new tile the right walkability', () => {
    const walk = ['BRIDGE', 'DUNGEON_GATE', 'DOORSTEP', 'DECOR_FLAT'];
    const solid = ['BRIDGE_BROKEN', 'BEACON', 'GATE_WALL', 'TOWN_TREE_FIXED', 'BUILDING', 'DECOR_BLOCK'];
    for (const n of walk) expect(TILE.properties[TILE[n]].walkable).toBe(true);
    for (const n of solid) expect(TILE.properties[TILE[n]].walkable).toBe(false);
    const ids = Object.entries(TILE).filter(([k]) => k !== 'properties').map(([, v]) => v);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('getCampPos', () => {
  it('gives each villager a distinct, stable, reachable tile near the shelter', () => {
    const map = buildTownMap();
    const seen = flood(map, SHELTER_ENTRANCE_POS);
    const keys = Object.keys(VILLAGER_DEFS).map(id => {
      const p = getCampPos(id);
      expect(getCampPos(id)).toEqual(p);
      expect(seen.has(`${p.x},${p.y}`)).toBe(true);
      expect(Math.max(Math.abs(p.x - SHELTER_POS.x), Math.abs(p.y - SHELTER_POS.y))).toBeLessThanOrEqual(4);
      expect(map.getTile(p.x, p.y)).not.toBe(TILE.GRASS);
      expect(p).not.toEqual(SHELTER_ENTRANCE_POS);
      expect(p).not.toEqual(DEFAULT_SPAWN);
      return `${p.x},${p.y}`;
    });
    expect(new Set(keys).size).toBe(10);
  });

  it('returns a copy and null for unknown ids', () => {
    getCampPos('lena').x = 99;
    expect(getCampPos('lena').x).not.toBe(99);
    for (const bad of ['nobody', '', null, undefined, 'toString']) expect(getCampPos(bad)).toBeNull();
  });
});

describe('getTownSpawnPos', () => {
  it('returns a copy of a valid saved position', () => {
    const save = { townPlayerPos: { x: 10, y: 12 } };
    const pos = getTownSpawnPos(save);
    expect(pos).toEqual({ x: 10, y: 12 });
    pos.x = 99;
    expect(save.townPlayerPos.x).toBe(10);
  });

  it('falls back to the default for missing or unusable positions', () => {
    const bad = [null, undefined, {}, 'x', { x: NaN, y: 1 }, { x: '10', y: '12' }, { x: -1, y: 0 },
      { x: 32, y: 5 }, { x: 10.5, y: 12 }, { x: SHELTER_POS.x, y: SHELTER_POS.y }, { x: 29, y: 10 }];
    for (const townPlayerPos of bad) expect(getTownSpawnPos({ townPlayerPos })).toEqual(DEFAULT_SPAWN);
    expect(getTownSpawnPos(null)).toEqual(DEFAULT_SPAWN);
  });

  it('respects the saved town: built over is rejected, repaired bridge is allowed', () => {
    const townPlayerPos = { x: 10, y: 12 };
    const town = { buildings: [{ id: 'a', type: 'forge', x: 9, y: 11, level: 1 }], decor: [] };
    expect(getTownSpawnPos({ townPlayerPos, town })).toEqual(DEFAULT_SPAWN);
    const east = { x: 29, y: 10 };
    expect(getTownSpawnPos({ townPlayerPos: east, town: { bridgeRepaired: true } })).toEqual(east);
  });
});
