import { describe, it, expect } from 'vitest';
import { GameMap } from '../src/game-map.js';
import { TILE, BIOME_THEMES } from '../src/constants.js';
import { generateDungeon } from '../src/dungeon-gen.js';
import {
  DUNGEON_ART, DungeonGround, paintDungeonTile, wallShape, doorIsSideOn, propAt, findTorches,
} from '../src/dungeon-tiles.js';

const BIOMES = ['wilds', 'cave', 'dungeon', 'eldritch'];

function recorder() {
  const rects = [];
  const ctx = {
    fillStyle: '', rects,
    fillRect(x, y, w, h) { rects.push({ x, y, w, h, color: this.fillStyle }); },
    clearRect() {}, drawImage() {}, save() {}, restore() {},
  };
  return ctx;
}

// a 7x7 map: walls all round, open floor inside
function room(w = 7, h = 7) {
  const map = new GameMap(w, h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) map.setTile(x, y, TILE.FLOOR);
  return map;
}

describe('wall shapes', () => {
  it('walls with open ground to the south show a front face', () => {
    expect(wallShape(room(), 3, 0)).toBe('face');
  });
  it('walls beside or below open ground show their top, corners included', () => {
    const map = room();
    expect(wallShape(map, 0, 3)).toBe('top');
    expect(wallShape(map, 3, 6)).toBe('top');
    expect(wallShape(map, 0, 6)).toBe('top');
  });
  it('walls deep in the rock are solid, and so is anything outside the map', () => {
    const map = new GameMap(5, 5);
    expect(wallShape(map, 2, 2)).toBe('solid');
    expect(wallShape(map, -4, 99)).toBe('solid');
  });
});

describe('doors', () => {
  it('a door in a side wall is drawn side-on, one in a top wall is not', () => {
    const map = room();
    map.setTile(0, 3, TILE.DOOR);
    map.setTile(3, 0, TILE.DOOR);
    expect(doorIsSideOn(map, 0, 3)).toBe(true);
    expect(doorIsSideOn(map, 3, 0)).toBe(false);
  });
});

describe('painting', () => {
  const kinds = [TILE.WALL, TILE.FLOOR, TILE.CORRIDOR, TILE.DOOR, TILE.DOOR_OPEN, TILE.STAIRS_DOWN, TILE.WATER, TILE.TRAP];
  it.each(BIOMES)('%s: every tile fills its square and never paints outside it', (biome) => {
    for (const kind of kinds) {
      for (const [x, y] of [[3, 3], [1, 1], [3, 0], [0, 3], [5, 5]]) {
        const map = room();
        map.setTile(x, y, kind);
        const c = recorder();
        paintDungeonTile(c, map, x, y, biome);
        const covered = new Set();
        for (const r of c.rects) {
          expect(r.x).toBeGreaterThanOrEqual(x * 16);
          expect(r.y).toBeGreaterThanOrEqual(y * 16);
          expect(r.x + r.w).toBeLessThanOrEqual(x * 16 + 16);
          expect(r.y + r.h).toBeLessThanOrEqual(y * 16 + 16);
          expect(r.color).toMatch(/^(#|rgba\()/);
          expect(`${r.color}`).not.toMatch(/undefined|NaN/);
          for (let i = r.x; i < r.x + r.w; i++) for (let j = r.y; j < r.y + r.h; j++) covered.add(`${i},${j}`);
        }
        expect(covered.size).toBe(256);
      }
    }
  });
  it('the same tile paints the same way every time', () => {
    const paint = () => { const c = recorder(); paintDungeonTile(c, room(), 2, 3, 'cave'); return c.rects; };
    expect(paint()).toEqual(paint());
  });
  it('an unknown biome falls back instead of throwing', () => {
    const c = recorder();
    paintDungeonTile(c, room(), 2, 2, 'nope');
    expect(c.rects.length).toBeGreaterThan(0);
  });
  it('every dungeon biome has art', () => {
    for (const key of Object.keys(BIOME_THEMES).filter(k => k !== 'town')) expect(DUNGEON_ART[key]).toBeDefined();
  });
});

describe('scenery stays out of the way', () => {
  it.each(BIOMES)('%s: props only sit on plain floor, away from doors and stairs', (biome) => {
    let props = 0;
    for (let run = 0; run < 6; run++) {
      const map = generateDungeon(60, 50, 'hybrid', 3, BIOME_THEMES[biome]);
      for (let y = 0; y < 50; y++) for (let x = 0; x < 60; x++) {
        if (!propAt(map, x, y, biome)) continue;
        props++;
        expect(map.getTile(x, y)).toBe(TILE.FLOOR);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          expect([TILE.DOOR, TILE.DOOR_OPEN, TILE.STAIRS_DOWN]).not.toContain(map.getTile(x + dx, y + dy));
        }
      }
    }
    expect(props).toBeGreaterThan(20);
  });
  it('torches hang on wall faces only and never crowd each other', () => {
    for (let run = 0; run < 6; run++) {
      const map = generateDungeon(60, 50, 'cavernous', 8, BIOME_THEMES.dungeon);
      const torches = findTorches(map, 'dungeon');
      expect(torches.length).toBeGreaterThan(0);
      for (const t of torches) expect(wallShape(map, t.x, t.y)).toBe('face');
      for (const a of torches) for (const b of torches) {
        if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThan(2);
      }
    }
  });
  it('a map with no open ground has no torches', () => {
    expect(findTorches(new GameMap(8, 8), 'cave')).toEqual([]);
  });
});

describe('DungeonGround', () => {
  const make = () => {
    const made = [];
    const ground = new DungeonGround((w, h) => {
      const ctx = recorder();
      const canvas = { width: w, height: h, ctx, getContext: () => ctx };
      if (w === 112) made.push(canvas); // the floor itself, not the small backdrop picture
      return canvas;
    });
    return { ground, made };
  };
  const all = { x0: 0, y0: 0, x1: 6, y1: 6 };

  it('paints nothing the player has not explored', () => {
    const { ground, made } = make();
    ground.update(room(), 'wilds', all);
    expect(made[0].ctx.rects).toEqual([]);
  });
  it('lays the unexplored backdrop over the whole floor, once', () => {
    const { ground, made } = make();
    const covered = new Set();
    const map = room();
    const real = ground.createCanvas;
    ground.createCanvas = (w, h) => {
      const canvas = real(w, h);
      canvas.ctx.drawImage = (image, x, y) => {
        for (let i = 0; i < 64; i += 16) for (let j = 0; j < 64; j += 16) covered.add(`${x + i},${y + j}`);
        canvas.ctx.count = (canvas.ctx.count || 0) + 1;
      };
      return canvas;
    };
    ground.update(map, 'wilds', all);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) expect(covered.has(`${x * 16},${y * 16}`)).toBe(true);
    const n = made[0].ctx.count;
    ground.update(map, 'wilds', all);
    expect(made[0].ctx.count).toBe(n);
  });
  it('paints an explored tile once, not again on the next frame', () => {
    const { ground, made } = make();
    const map = room();
    map.setExplored(3, 3, true);
    ground.update(map, 'wilds', all);
    const n = made[0].ctx.rects.length;
    expect(n).toBeGreaterThan(0);
    ground.update(map, 'wilds', all);
    expect(made[0].ctx.rects.length).toBe(n);
  });
  it('repaints a door when it opens', () => {
    const { ground, made } = make();
    const map = room();
    map.setTile(3, 0, TILE.DOOR);
    map.setExplored(3, 0, true);
    ground.update(map, 'cave', all);
    const n = made[0].ctx.rects.length;
    map.setTile(3, 0, TILE.DOOR_OPEN);
    ground.update(map, 'cave', all);
    expect(made[0].ctx.rects.length).toBeGreaterThan(n);
  });
  it('starts over on a new map or biome', () => {
    const { ground, made } = make();
    ground.update(room(), 'wilds', all);
    ground.update(room(), 'wilds', all);
    expect(made.length).toBe(2);
    const map = room();
    ground.update(map, 'wilds', all);
    ground.update(map, 'cave', all);
    expect(made.length).toBe(4);
  });
  it('ignores a view that hangs off the map', () => {
    const { ground } = make();
    expect(() => ground.update(room(), 'wilds', { x0: -9, y0: -9, x1: 40, y1: 40 })).not.toThrow();
  });
});

// found in review 2026-12-25: rims, wall faces and torches gave away rooms not yet found
describe('unexplored rooms stay secret', () => {
  const shot = (map) => {
    let floor;
    const ground = new DungeonGround((w, h) => {
      const ctx = recorder();
      if (w === map.width * 16) floor = ctx;
      return { width: w, height: h, getContext: () => ctx };
    });
    const view = { x0: 0, y0: 0, x1: map.width - 1, y1: map.height - 1 };
    ground.update(map, 'dungeon', view);
    return { ground, view, rects: floor.rects };
  };
  // the wall row y=4 is known; whatever lies below it is not
  const half = (below) => {
    const map = new GameMap(24, 9);
    for (let x = 1; x < 23; x++) for (let y = 1; y < 4; y++) map.setTile(x, y, TILE.FLOOR);
    if (below) for (let x = 1; x < 23; x++) for (let y = 5; y < 8; y++) map.setTile(x, y, TILE.FLOOR);
    for (let x = 0; x < 24; x++) for (let y = 0; y < 5; y++) map.setExplored(x, y, true);
    return map;
  };
  it('a wall looks the same whether or not a room is hidden behind it', () => {
    expect(shot(half(true)).rects).toEqual(shot(half(false)).rects);
  });
  it('a torch over unseen ground is not lit until that ground is explored', () => {
    const map = half(true);
    const hidden = findTorches(map, 'dungeon').filter(t => t.y === 4);
    expect(hidden.length).toBeGreaterThan(0);
    const { ground, view } = shot(map);
    expect(ground.torches.filter(t => t.y === 4)).toEqual([]);
    expect(ground.torches.some(t => t.y === 0)).toBe(true);
    for (let x = 0; x < 24; x++) map.setExplored(x, 5, true);
    ground.update(map, 'dungeon', view);
    expect(ground.torches.filter(t => t.y === 4)).toEqual(hidden);
  });
  it('the wall is painted again once the room behind it is found', () => {
    const map = half(true);
    const { ground, view, rects } = shot(map);
    const n = rects.length;
    map.setExplored(8, 5, true);
    ground.update(map, 'dungeon', view);
    expect(rects.length).toBeGreaterThan(n);
    expect(rects.slice(n).some(r => r.y >= 64 && r.y < 80)).toBe(true);
  });
});
