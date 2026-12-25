import { describe, it, expect } from 'vitest';
import { GameMap } from '../src/game-map.js';
import { DungeonLight, darknessAt, DARK_UNSEEN, DARK_REMEMBERED } from '../src/dungeon-light.js';

const map = () => new GameMap(9, 9);

describe('darkness', () => {
  it('unseen is darkest, remembered is dimmer than anything in sight', () => {
    const m = map();
    m.setExplored(1, 1, true);
    m.setExplored(4, 5, true);
    m.setVisible(4, 5, true);
    const hero = { x: 4, y: 4 };
    expect(darknessAt(m, 0, 0, hero, 8)).toBe(DARK_UNSEEN);
    expect(darknessAt(m, 1, 1, hero, 8)).toBe(DARK_REMEMBERED);
    expect(darknessAt(m, 4, 5, hero, 8)).toBeLessThan(DARK_REMEMBERED);
  });
  it('sight falls off with distance but its edge still beats memory', () => {
    const m = map();
    for (const x of [1, 8]) { m.setExplored(x, 0, true); m.setVisible(x, 0, true); }
    const near = darknessAt(m, 1, 0, { x: 0, y: 0 }, 8);
    const far = darknessAt(m, 8, 0, { x: 0, y: 0 }, 8);
    expect(far).toBeGreaterThan(near);
    expect(far).toBeLessThan(DARK_REMEMBERED);
  });
  it('torchlight never lights what has not been explored', () => {
    const m = map();
    expect(darknessAt(m, 2, 2, { x: 4, y: 4 }, 8, 1)).toBe(DARK_UNSEEN);
  });
  it('stays in range when the sight radius is zero or missing', () => {
    const m = map();
    m.setExplored(4, 4, true);
    m.setVisible(4, 4, true);
    for (const r of [0, undefined, NaN, -3]) {
      const d = darknessAt(m, 4, 4, { x: 4, y: 4 }, r);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1);
    }
  });
});

describe('fading', () => {
  it('snaps on the first frame, then eases, then settles', () => {
    const light = new DungeonLight();
    const m = map();
    const hero = { x: 4, y: 4 };
    light.step(m, hero, 8, [], 0);
    expect(light.at(4, 5)).toBeCloseTo(DARK_UNSEEN);
    m.setExplored(4, 5, true);
    m.setVisible(4, 5, true);
    light.step(m, hero, 8, [], 16);
    const target = darknessAt(m, 4, 5, hero, 8);
    expect(light.at(4, 5)).toBeLessThan(DARK_UNSEEN);
    expect(light.at(4, 5)).toBeGreaterThan(target);
    for (let t = 32; t < 3000; t += 16) light.step(m, hero, 8, [], t);
    expect(light.at(4, 5)).toBeCloseTo(target, 2);
  });
  it('a new map snaps again', () => {
    const light = new DungeonLight();
    light.step(map(), { x: 4, y: 4 }, 8, [], 0);
    const m = map();
    m.setExplored(4, 4, true);
    m.setVisible(4, 4, true);
    light.step(m, { x: 4, y: 4 }, 8, [], 16);
    expect(light.at(4, 4)).toBeCloseTo(darknessAt(m, 4, 4, { x: 4, y: 4 }, 8), 5);
  });
});

it('a torch found later lights the floor it stands over, on the same map', () => {
  const map = { width: 9, height: 9, isExplored: () => true, isVisible: () => true };
  const light = new DungeonLight();
  const hero = { x: 0, y: 0 };
  light.step(map, hero, 8, [], 0);
  const dark = light.at(5, 5);
  light.step(map, hero, 8, [{ x: 5, y: 4 }], 5000);
  expect(light.at(5, 5)).toBeLessThan(dark - 0.05);
});
