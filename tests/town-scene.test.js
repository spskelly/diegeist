import { describe, it, expect } from 'vitest';
import {
  getTimeOfDay, getTimeTint, pathEdgeMask, isCobble, sortDrawables,
  ghostRadiusRect, wishOverlays, rectCenter, nearestPoint, beaconStage, getTownLabel,
  drawTownScene, drawBuildGhost,
} from '../src/town-scene.js';

const at = (cells) => (x, y) => cells.has(`${x},${y}`);
const cellsOf = (...list) => new Set(list);

describe('getTimeOfDay', () => {
  it('cycles one phase per return', () => {
    expect([0, 1, 2, 3, 4, 5].map(getTimeOfDay))
      .toEqual(['morning', 'day', 'dusk', 'night', 'morning', 'day']);
  });
  it('survives garbage', () => {
    for (const bad of [undefined, null, NaN, Infinity, -1, -7, 'x', {}, []]) {
      expect(getTimeOfDay(bad)).toBe('morning');
    }
    expect(getTimeOfDay(2.9)).toBe('dusk');
  });
  it('has a tint for every phase and none for day or unknown', () => {
    expect(getTimeTint('day')).toBeNull();
    expect(getTimeTint('bogus')).toBeNull();
    expect(getTimeTint('toString')).toBeNull();
    for (const p of ['morning', 'dusk', 'night']) expect(getTimeTint(p).color).toMatch(/^#/);
  });
});

describe('edge masks', () => {
  it('is 0 for an isolated tile and 15 when surrounded', () => {
    expect(pathEdgeMask(at(cellsOf('5,5')), 5, 5)).toBe(0);
    expect(pathEdgeMask(at(cellsOf('5,4', '6,5', '5,6', '4,5')), 5, 5)).toBe(15);
  });
  it('assigns one bit per side: n=1 e=2 s=4 w=8, ignoring diagonals', () => {
    expect(pathEdgeMask(at(cellsOf('5,4')), 5, 5)).toBe(1);
    expect(pathEdgeMask(at(cellsOf('6,5')), 5, 5)).toBe(2);
    expect(pathEdgeMask(at(cellsOf('5,6')), 5, 5)).toBe(4);
    expect(pathEdgeMask(at(cellsOf('4,5')), 5, 5)).toBe(8);
    expect(pathEdgeMask(at(cellsOf('4,4', '6,6')), 5, 5)).toBe(0);
  });
  it('cobbles only tiles inside a 2x2 block', () => {
    const line = cellsOf('1,1', '2,1', '3,1');
    expect(isCobble(at(line), 2, 1)).toBe(false);
    const block = cellsOf('1,1', '2,1', '1,2', '2,2');
    for (const k of block) {
      const [x, y] = k.split(',').map(Number);
      expect(isCobble(at(block), x, y)).toBe(true);
    }
    expect(isCobble(at(block), 9, 9)).toBe(false);
    expect(isCobble(at(cellsOf('1,1', '2,1', '1,2')), 1, 1)).toBe(false);
  });
});

describe('sortDrawables', () => {
  it('handles empty, one and non-arrays', () => {
    expect(sortDrawables([])).toEqual([]);
    expect(sortDrawables(null)).toEqual([]);
    expect(sortDrawables([{ base: 1 }])).toEqual([{ base: 1 }]);
  });
  it('orders by base row, then layer, then x, without mutating', () => {
    const list = [
      { id: 'd', base: 3, layer: 0, x: 0 },
      { id: 'c', base: 2, layer: 1, x: 0 },
      { id: 'b', base: 2, layer: 0, x: 5 },
      { id: 'a', base: 2, layer: 0, x: 1 },
    ];
    expect(sortDrawables(list).map(d => d.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(list[0].id).toBe('d');
  });
  it('keeps input order for full ties and accepts fractional walkers', () => {
    const list = [{ id: 1, base: 2 }, { id: 2, base: 2 }, { id: 3, base: 1.5 }];
    expect(sortDrawables(list).map(d => d.id)).toEqual([3, 1, 2]);
  });
  it('does not let a NaN base scramble the rest', () => {
    const out = sortDrawables([{ id: 1, base: 5 }, { id: 2, base: NaN }, { id: 3, base: 1 }]);
    expect(out.map(d => d.id)).toEqual([2, 3, 1]);
  });
});

describe('ghost radius math', () => {
  const foot = { x: 10, y: 10, w: 3, h: 2 };
  it('near/central/isolated/decor cover chebyshev gap <= dist', () => {
    for (const kind of ['near', 'central', 'isolated', 'decor']) {
      expect(ghostRadiusRect(foot, { kind, dist: 3 })).toEqual({ x: 7, y: 7, w: 9, h: 8 });
    }
  });
  it('far marks the forbidden zone: strictly closer than dist', () => {
    expect(ghostRadiusRect(foot, { kind: 'far', dist: 4 })).toEqual({ x: 7, y: 7, w: 9, h: 8 });
    expect(ghostRadiusRect(foot, { kind: 'far', dist: 1 })).toEqual(foot);
  });
  it('is null for non-placement wishes and junk', () => {
    for (const check of [null, undefined, {}, { kind: 'deed', count: 3 }, { kind: 'give' },
      { kind: 'near' }, { kind: 'near', dist: NaN }, { kind: 'near', dist: -1 }]) {
      expect(ghostRadiusRect(foot, check)).toBeNull();
    }
    expect(ghostRadiusRect(null, { kind: 'near', dist: 2 })).toBeNull();
  });
});

describe('rect helpers', () => {
  it('centers', () => {
    expect(rectCenter({ x: 2, y: 2, w: 3, h: 2 })).toEqual({ x: 3, y: 2.5 });
  });
  it('picks the nearest point, first on ties, null on empty', () => {
    expect(nearestPoint({ x: 0, y: 0 }, [])).toBeNull();
    expect(nearestPoint({ x: 0, y: 0 }, null)).toBeNull();
    const a = { x: 1, y: 0 }, b = { x: 0, y: 1 };
    expect(nearestPoint({ x: 0, y: 0 }, [{ x: 5, y: 5 }, a, b])).toBe(a);
  });
});

describe('wishOverlays', () => {
  const nearWater = { villagerId: 'lena', wish: { id: 'w', check: { kind: 'near', target: 'water', dist: 3 } }, before: false, after: true };
  const ghost = (preview, extra = {}) => ({ kind: 'building', type: 'farm', x: 10, y: 10, ok: true, preview, ...extra });

  it('returns nothing for empty, missing or malformed previews', () => {
    expect(wishOverlays(ghost([]), [])).toEqual([]);
    expect(wishOverlays(ghost(undefined), [])).toEqual([]);
    expect(wishOverlays(ghost([null, {}, { villagerId: 'nobody', wish: nearWater.wish }]), [])).toEqual([]);
    expect(wishOverlays(null, [])).toEqual([]);
    expect(wishOverlays(ghost([nearWater], { type: 'toString' }), [])).toEqual([]);
  });
  it('outlines around the ghost for its own wish', () => {
    const [o] = wishOverlays(ghost([nearWater]), []);
    expect(o.rect).toEqual({ x: 7, y: 7, w: 9, h: 9 });
    expect(o.met).toBe(true);
    expect(o.target).toBe('water');
  });
  it('outlines around the ghost and links the owner when the ghost is the target', () => {
    const straw = { villagerId: 'kael', wish: { check: { kind: 'far', target: 'farm', dist: 4 } }, after: false };
    const [o] = wishOverlays(ghost([straw]), [{ type: 'forge', x: 1, y: 1 }]);
    expect(o.rect).toEqual({ x: 7, y: 7, w: 9, h: 9 });
    expect(o.link).toEqual({ x: 1, y: 1, w: 3, h: 2 });
    expect(o.met).toBe(false);
  });
  it('outlines around the owner for decor ghosts, and skips an unbuilt owner', () => {
    const lamps = { villagerId: 'duff', wish: { check: { kind: 'decor', target: 'lamp', count: 2, dist: 2 } }, after: false };
    const lamp = { kind: 'decor', type: 'lamp', x: 4, y: 4, preview: [lamps] };
    expect(wishOverlays(lamp, [])).toEqual([]);
    const [o] = wishOverlays(lamp, [{ type: 'tavern', x: 5, y: 5 }]);
    expect(o.rect).toEqual({ x: 3, y: 3, w: 7, h: 6 });
  });
  it('ignores deed wishes', () => {
    const deed = { villagerId: 'lena', wish: { check: { kind: 'deed', stat: 'x', count: 1 } }, after: true };
    expect(wishOverlays(ghost([deed]), [])).toEqual([]);
  });
});

describe('beaconStage', () => {
  it('steps through 4 stages at the boundaries', () => {
    expect([0, 1, 2, 3, 5, 6, 99].map(beaconStage)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
  it('treats garbage as unlit', () => {
    for (const bad of [undefined, null, NaN, -3, 'x']) expect(beaconStage(bad)).toBe(0);
  });
});

describe('getTownLabel', () => {
  const buildings = [{ type: 'forge', x: 4, y: 4, level: 2 }];
  it('names a building only on its doorstep', () => {
    expect(getTownLabel({ x: 5, y: 6 }, buildings)).toBe('Forge Lv.2');
    expect(getTownLabel({ x: 4, y: 6 }, buildings)).toBeNull();
    expect(getTownLabel({ x: 5, y: 5 }, buildings)).toBeNull();
  });
  it('names the shelter and the gate', () => {
    expect(getTownLabel({ x: 16, y: 17 }, [])).toBe('Shelter');
    expect(getTownLabel({ x: 15, y: 1 }, [])).toBe('Descend');
  });
  it('survives junk', () => {
    expect(getTownLabel(null, buildings)).toBeNull();
    expect(getTownLabel({ x: 1, y: 1 }, null)).toBeNull();
    expect(getTownLabel({ x: 1, y: 1 }, [null, { type: 'constructor', x: 0, y: 0 }])).toBeNull();
  });
});

describe('drawing guards', () => {
  it('does nothing without a game, context, map or camera', () => {
    for (const game of [null, undefined, {}, { ctx: {} }, { ctx: {}, townMap: {} }]) {
      expect(() => drawTownScene(game, 0)).not.toThrow();
    }
  });
  it('ignores a missing or unplaceable ghost before touching the canvas', () => {
    const game = { ctx: {} };
    for (const ghost of [null, undefined, {}, { kind: 'building', type: 'nope', x: 1, y: 1 },
      { kind: 'building', type: 'forge', x: NaN, y: 1 }, { kind: 'decor', type: 'lamp' }]) {
      expect(() => drawBuildGhost(game, ghost)).not.toThrow();
    }
    expect(() => drawBuildGhost(null, { kind: 'decor', type: 'lamp', x: 1, y: 1 })).not.toThrow();
  });
});
