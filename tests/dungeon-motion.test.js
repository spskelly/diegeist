import { describe, it, expect } from 'vitest';
import { DungeonMotion, GLIDE_MS } from '../src/dungeon-motion.js';

const mob = (x, y, hp = 10) => ({ position: { x, y }, hp, maxHp: 10, spriteKey: 'rat', isAlive() { return this.hp > 0; } });

describe('gliding', () => {
  it('starts where the entity stands', () => {
    const m = new DungeonMotion();
    expect(m.place(mob(4, 5), 1000)).toMatchObject({ x: 4, y: 5 });
  });
  it('moves between tiles and lands exactly', () => {
    const m = new DungeonMotion();
    const e = mob(4, 5);
    m.place(e, 1000);
    e.position.x = 5;
    m.place(e, 1010);
    const mid = m.place(e, 1010 + GLIDE_MS / 2);
    expect(mid.x).toBeGreaterThan(4);
    expect(mid.x).toBeLessThan(5);
    expect(m.place(e, 1010 + GLIDE_MS).x).toBe(5);
    expect(m.place(e, 99999).x).toBe(5);
  });
  it('a step taken mid-glide continues from the drawn spot, with no jump back', () => {
    const m = new DungeonMotion();
    const e = mob(0, 0);
    m.place(e, 0);
    e.position.x = 1;
    m.place(e, 10);
    const before = m.place(e, 10 + GLIDE_MS / 2).x;
    e.position.x = 2;
    expect(m.place(e, 10 + GLIDE_MS / 2).x).toBeCloseTo(before);
  });
  it('teleports snap instead of sliding across the map', () => {
    const m = new DungeonMotion();
    const e = mob(0, 0);
    m.place(e, 0);
    e.position = { x: 9, y: 0 };
    expect(m.place(e, 5).x).toBe(9);
  });
  it('a clock that runs backwards never leaves the entity off its path', () => {
    const m = new DungeonMotion();
    const e = mob(0, 0);
    m.place(e, 1000);
    e.position.x = 1;
    m.place(e, 1000);
    const p = m.place(e, 500);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(1);
  });
  it('reduced motion never glides or lunges', () => {
    const m = new DungeonMotion(true);
    const e = mob(0, 0);
    m.place(e, 0);
    e.position.x = 1;
    expect(m.place(e, 1).x).toBe(1);
    m.lunge(e, 1, 0, 1);
    expect(m.place(e, 30)).toMatchObject({ x: 1, y: 0 });
  });
  it('never writes to the entity', () => {
    const m = new DungeonMotion();
    const e = mob(0, 0);
    Object.freeze(e.position);
    const before = JSON.stringify(e);
    m.place(e, 0);
    m.lunge(e, 1, 0, 0);
    m.place(e, 50);
    expect(JSON.stringify(e)).toBe(before);
  });
});

describe('facing', () => {
  it('turns with sideways steps and keeps facing on vertical ones', () => {
    const m = new DungeonMotion();
    const e = mob(5, 5);
    expect(m.place(e, 0).flip).toBe(false);
    e.position.x = 4;
    expect(m.place(e, 10).flip).toBe(true);
    e.position.y = 4;
    expect(m.place(e, 500).flip).toBe(true);
  });
});

describe('lunges and hits', () => {
  it('a lunge leans toward the target and returns', () => {
    const m = new DungeonMotion();
    const e = mob(5, 5);
    m.place(e, 0);
    m.lunge(e, 1, 0, 0);
    expect(m.place(e, 60).x).toBeGreaterThan(5);
    expect(m.place(e, 60).x).toBeLessThan(5.6);
    expect(m.place(e, 2000).x).toBe(5);
  });
  it('losing health flashes, healing does not', () => {
    const m = new DungeonMotion();
    const e = mob(5, 5, 6);
    expect(m.place(e, 0).flash).toBe(false);
    e.hp = 3;
    expect(m.place(e, 10).flash).toBe(true);
    expect(m.place(e, 1000).flash).toBe(false);
    e.hp = 9;
    expect(m.place(e, 1010).flash).toBe(false);
  });
});

describe('deaths', () => {
  it('something that was on screen and died leaves one puff, which fades', () => {
    const m = new DungeonMotion();
    const e = mob(3, 3);
    const map = {};
    m.sync(map, [e], 0);
    e.hp = 0;
    m.sync(map, [], 20);
    expect(m.livePuffs(20)).toHaveLength(1);
    m.sync(map, [], 40);
    expect(m.livePuffs(40)).toHaveLength(1);
    expect(m.livePuffs(5000)).toHaveLength(0);
  });
  it('walking out of sight is not a death', () => {
    const m = new DungeonMotion();
    const e = mob(3, 3);
    const map = {};
    m.sync(map, [e], 0);
    m.sync(map, [], 20);
    expect(m.livePuffs(20)).toHaveLength(0);
  });
  it('a new floor forgets everything', () => {
    const m = new DungeonMotion();
    const e = mob(3, 3);
    m.sync({}, [e], 0);
    e.hp = 0;
    m.sync({}, [], 10);
    expect(m.livePuffs(10)).toHaveLength(0);
  });
});
