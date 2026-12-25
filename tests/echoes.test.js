import { describe, it, expect, beforeEach } from 'vitest';
import { SaveData } from '../src/progression.js';
import { getTown, rescueVillager, unlockDesign, addLore } from '../src/town-state.js';
import { ECHO_POOLS, LORE_PAGES } from '../src/town-data.js';
import { TILE } from '../src/constants.js';
import { rollEchoContents, placeEchoes, openEcho, secureFollowers, loseFollowers } from '../src/echoes.js';
import { makeRunGame, stubStorage } from './run-helpers.js';

const seq = (...values) => { let i = 0; return () => values[Math.min(i++, values.length - 1)]; };
const allVillagers = Object.values(ECHO_POOLS).flatMap(p => p.villagers);
const allDecor = Object.values(ECHO_POOLS).flatMap(p => p.decor);

beforeEach(() => stubStorage());

describe('rollEchoContents', () => {
  it('gives lena first and kael second, whatever the rng says', () => {
    const save = new SaveData();
    expect(rollEchoContents(save, 1, [], () => 0.99)).toEqual({ kind: 'villager', id: 'lena' });
    expect(rollEchoContents(save, 1, ['lena'], () => 0.99)).toEqual({ kind: 'villager', id: 'kael' });
    rescueVillager(save, 'lena');
    expect(rollEchoContents(save, 9, [], () => 0.99)).toEqual({ kind: 'villager', id: 'kael' });
  });

  it('offers a villager below the chance, decor above it, and only from reachable biomes', () => {
    const save = new SaveData();
    ['lena', 'kael'].forEach(id => rescueVillager(save, id));
    expect(rollEchoContents(save, 1, [], seq(0.44, 0)).kind).toBe('villager');
    expect(rollEchoContents(save, 1, [], seq(0.46, 0)).kind).toBe('decor');
    for (let i = 0; i < 20; i++) {
      const roll = rollEchoContents(save, 1, [], seq(0, i / 20));
      expect(ECHO_POOLS.wilds.villagers).toContain(roll.id);
    }
    // deeper floors still hold shallower leftovers
    expect(ECHO_POOLS.wilds.villagers).toContain(rollEchoContents(save, 4, [], seq(0, 0)).id);
  });

  it('guarantees a villager after three echoes without one', () => {
    const save = new SaveData();
    ['lena', 'kael'].forEach(id => rescueVillager(save, id));
    expect(rollEchoContents(save, 1, [], () => 0.9, 2).kind).not.toBe('villager');
    expect(rollEchoContents(save, 1, [], () => 0.9, 3).kind).toBe('villager');
  });

  it('never offers a rescued or pending villager, and falls to lore then materials', () => {
    const save = new SaveData();
    for (const id of allVillagers.slice(1)) rescueVillager(save, id);
    for (const type of allDecor) unlockDesign(save, type);
    const last = allVillagers[0];
    const roll = rollEchoContents(save, 10, [last], () => 0);
    expect(roll.kind).toBe('lore');
    for (const page of LORE_PAGES) addLore(save, page.id);
    const cache = rollEchoContents(save, 10, [last], () => 0, 9);
    expect(cache.kind).toBe('materials');
    expect(Object.values(cache.materials).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(8);
  });

  it('survives garbage arguments', () => {
    const save = new SaveData();
    for (const floor of [NaN, -3, 0, undefined, 999]) {
      expect(rollEchoContents(save, floor, null, () => 0).kind).toBeTruthy();
    }
  });
});

describe('placeEchoes', () => {
  const inRoom = (r, p) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

  it('places one echo on a floor tile in a special room, never start or boss', () => {
    const game = makeRunGame();
    placeEchoes(game, () => 0.3);
    expect(game.map.echoes).toHaveLength(1);
    const [echo] = game.map.echoes;
    expect(inRoom(game.map.rooms.find(r => r.type === 'shrine'), echo)).toBe(true);
    expect(game.map.getTile(echo.x, echo.y)).toBe(TILE.FLOOR);
    expect(echo.opened).toBe(false);
  });

  it('adds extra echoes without repeating a tile or a villager', () => {
    const game = makeRunGame();
    game.treePassiveEffects = { extra_echoes: 2 };
    placeEchoes(game, () => 0.01);
    expect(game.map.echoes).toHaveLength(3);
    expect(new Set(game.map.echoes.map(e => `${e.x},${e.y}`)).size).toBe(3);
    const ids = game.map.echoes.map(e => e.contents.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.slice(0, 2)).toEqual(['lena', 'kael']);
  });

  it('skips rooms that cannot be reached', () => {
    const game = makeRunGame();
    const shrine = game.map.rooms.find(r => r.type === 'shrine');
    for (let y = shrine.y - 1; y <= shrine.y + shrine.height; y++) {
      for (let x = shrine.x - 1; x <= shrine.x + shrine.width; x++) {
        const inside = inRoom(shrine, { x, y });
        if (!inside) game.map.setTile(x, y, TILE.WALL);
      }
    }
    placeEchoes(game, () => 0.3);
    expect(game.map.echoes).toHaveLength(1);
    expect(inRoom(shrine, game.map.echoes[0])).toBe(false);
  });

  it('places nothing when there is no side room and no free floor', () => {
    const game = makeRunGame();
    game.map.rooms = [];
    for (let y = 0; y < game.map.height; y++) for (let x = 0; x < game.map.width; x++) game.map.setTile(x, y, TILE.WALL);
    placeEchoes(game, () => 0.3);
    expect(game.map.echoes).toEqual([]);
  });
});

describe('openEcho', () => {
  const echoWith = (contents) => ({ x: 3, y: 3, contents, opened: false });

  it('makes a villager follow without rescuing them, only once', () => {
    const game = makeRunGame();
    const echo = echoWith({ kind: 'villager', id: 'lena' });
    expect(openEcho(game, echo)).toBe(true);
    expect(openEcho(game, echo)).toBe(false);
    expect(game.followers).toEqual(['lena']);
    expect(game.map.followers).toEqual(['lena']);
    expect(getTown(game.saveData).villagers.lena).toBeUndefined();
    expect(game.runTallies.echoes).toBe(1);
    expect(getTown(game.saveData).deeds.echoes).toBe(1);
  });

  it('keeps decor, lore and materials immediately and persists them', () => {
    const game = makeRunGame();
    openEcho(game, echoWith({ kind: 'decor', id: 'well' }));
    openEcho(game, echoWith({ kind: 'lore', id: 'lore_01' }));
    openEcho(game, echoWith({ kind: 'materials', materials: { timber: 9 } }));
    const stored = JSON.parse(localStorage.getItem('diegeist.save.v1'));
    expect(stored.town.designs).toContain('well');
    expect(stored.town.lore).toEqual(['lore_01']);
    expect(stored.materials.timber).toBe(9);
    expect(game.echoDrought).toBe(3);
  });

  it('turns a stale or unknown find into materials instead of duplicating', () => {
    const game = makeRunGame();
    rescueVillager(game.saveData, 'lena');
    openEcho(game, echoWith({ kind: 'villager', id: 'lena' }));
    openEcho(game, echoWith({ kind: 'villager', id: 'nobody' }));
    openEcho(game, echoWith({ kind: 'decor', id: 'path' }));
    openEcho(game, echoWith(null));
    expect(game.followers).toEqual([]);
    expect(game.saveData.materials.timber).toBeGreaterThan(0);
  });

  it('refuses a missing echo or a game with no save', () => {
    const game = makeRunGame();
    expect(openEcho(game, null)).toBe(false);
    game.saveData = null;
    expect(openEcho(game, echoWith({ kind: 'lore', id: 'lore_01' }))).toBe(false);
  });
});

describe('followers', () => {
  it('secureFollowers rescues 0, 1 and many and logs each', () => {
    const game = makeRunGame();
    expect(secureFollowers(game)).toEqual([]);
    game.followers = ['lena', 'kael', 'lena', 'bogus'];
    expect(secureFollowers(game)).toEqual(['lena', 'kael']);
    expect(game.followers).toEqual([]);
    expect(Object.keys(getTown(game.saveData).villagers)).toEqual(['lena', 'kael']);
    expect(game.messageLog.messages.filter(m => /safe/.test(m.text))).toHaveLength(2);
  });

  it('loseFollowers clears them without rescuing', () => {
    const game = makeRunGame();
    game.followers = ['lena', 'kael'];
    loseFollowers(game);
    expect(game.followers).toEqual([]);
    expect(getTown(game.saveData).villagers).toEqual({});
    expect(game.messageLog.messages.filter(m => /lost/.test(m.text))).toHaveLength(2);
  });
});
