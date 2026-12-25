// saves written by the September 2026 town (PR #2) keep buildings, blueprints, brews and gear
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { SaveData } from '../src/progression.js';
import { getTown, isBlueprintKnown, normalizeTownState, getDoorstep, getEffectiveLevel } from '../src/town-state.js';
import { BUILDING_DEFS } from '../src/town-data.js';
import { buildTownMap, floodTown, SHELTER_ENTRANCE_POS } from '../src/town.js';
import { computeTownRunEffects } from '../src/town-services.js';
import { readOldBlessing } from '../src/game-save.js';
import { stubStorage } from './run-helpers.js';

beforeEach(() => { stubStorage(); });
afterEach(() => vi.unstubAllGlobals());

// the fields that version wrote, and no `town`
function septemberSave(patch = {}) {
  const raw = JSON.parse(new SaveData().serialize());
  delete raw.town;
  return {
    ...raw, materials: { timber: 7, stone: 0, iron: 0, crystal: 0, aether: 0 },
    buildings: [], blueprints: [], brewedPotions: [], preRunBlessing: null, runCarryover: null, pendingLoadout: [],
    runHistory: [{ floorsReached: 6 }], ...patch,
  };
}
const load = patch => SaveData.deserialize(JSON.stringify(septemberSave(patch)));
const TYPES = ['farm', 'mine', 'watchtower', 'library', 'forge', 'apothecary', 'shrine'];
const all = TYPES.map((type, i) => ({ id: `${type}_1`, type, x: 2 + (i % 4) * 4, y: 14 + Math.floor(i / 4) * 5, level: 1 + (i % 3) }));

describe('September buildings', () => {
  it('all seven keep their level, can be entered, and work', () => {
    const save = load({ buildings: all });
    const town = getTown(save);
    expect(Object.fromEntries(town.buildings.map(b => [b.type, b.level]))).toEqual(Object.fromEntries(all.map(b => [b.type, b.level])));
    const reach = floodTown(buildTownMap(town), SHELTER_ENTRANCE_POS);
    for (const b of town.buildings) {
      const door = getDoorstep(b);
      expect(reach.has(`${door.x},${door.y}`), b.type).toBe(true);
      expect(getEffectiveLevel(save, b.type), b.type).toBe(b.level);
      expect(town.villagers[BUILDING_DEFS[b.type].villager]).toBeTruthy();
    }
    expect(() => computeTownRunEffects(save)).not.toThrow();
    expect(save.materials.timber).toBe(7);
  });

  it('converts once: saving and loading again changes nothing', () => {
    const save = load({ buildings: all, brewedPotions: [{ name: 'Minor Health Potion' }] });
    const again = SaveData.deserialize(save.serialize());
    expect(again.town).toEqual(save.town);
    expect(again.materials).toEqual(save.materials);
    expect(save.serialize()).not.toContain('brewedPotions');
  });

  it('a building with nowhere to stand is paid back, and one that was half off the map moves', () => {
    const save = load({ buildings: [{ type: 'farm', x: 31, y: 31, level: 2 }, { type: 'farm', x: 4, y: 16, level: 3 }] });
    expect(getTown(save).buildings).toHaveLength(1);
    expect(getTown(save).buildings[0].level).toBe(2);
    // the second farm: 20 timber, then 30 timber + 10 stone, then 20 stone + 10 iron
    expect(save.materials).toMatchObject({ timber: 7 + 50, stone: 30, iron: 10 });
  });

  it.each([[null], ['x'], [[null, 3, {}]], [[{ type: 'castle', x: 1, y: 1, level: 1 }]], [[{ type: '__proto__', x: 5, y: 15, level: 1 }]]])('damaged buildings %j load as none', bad => {
    const save = load({ buildings: bad });
    expect(getTown(save).buildings).toEqual([]);
    expect(save.materials.timber).toBe(7);
  });

  it.each([[0, 1], [9, 3], ['2', 1], [null, 1], [-1, 1]])('level %j becomes %i, missing spot or not', (level, want) => {
    expect(getTown(load({ buildings: [{ type: 'mine', level }] })).buildings).toMatchObject([{ type: 'mine', level: want }]);
  });
});

describe('September blueprints, brews and blessings', () => {
  it('a blueprint is knowing the villager who builds it', () => {
    const save = load({ blueprints: ['forge', 'shrine', 'forge', 'farm', null, 'nope'] });
    expect(['forge', 'shrine', 'apothecary', 'farm'].map(t => isBlueprintKnown(save, t))).toEqual([true, true, false, false]);
  });

  it('brews and a chosen blessing are paid back in materials', () => {
    const save = load({
      brewedPotions: ['Minor Health Potion', 'Minor Health Potion', 'Major Health Potion', 'Speed Potion', 'Invisibility Potion', 'Soup'].map(name => ({ name })),
      preRunBlessing: { id: 'might', level: 2 },
    });
    expect(save.materials).toEqual({ timber: 7 + 6, stone: 4, iron: 6, crystal: 0, aether: 2 });
    expect(load({ brewedPotions: 'x', preRunBlessing: 'x' }).materials.aether).toBe(0);
  });

  it('gear in the stash, the queue and the run pane all arrive', () => {
    const it = (id, slot) => ({ id, name: id, type: 'armor', slot, rarity: 'rare', statBonuses: { CON: 2 } });
    const save = load({ stash: [it('s', 'head')], pendingLoadout: [it('q', 'head'), it('r', 'legs')], runCarryover: { items: [it('c', 'torso')], victory: true, stashedCount: 0 } });
    expect(save.stash.map(i => i.id)).toEqual(['s']);
    expect(save.pendingLoadout.map(i => i.id)).toEqual(['q', 'r']);
    expect(save.runCarryover).toMatchObject({ victory: true, items: [{ id: 'c' }] });
  });

  it('a save that already has the new town ignores the old fields', () => {
    const raw = { ...septemberSave({ buildings: all, blueprints: ['forge'] }), town: normalizeTownState(null) };
    const save = SaveData.deserialize(JSON.stringify(raw));
    expect(getTown(save).buildings).toEqual([]);
    expect(isBlueprintKnown(save, 'forge')).toBe(false);
  });

  it('a stored run keeps the blessing it started with', () => {
    expect(readOldBlessing({ id: 'vigor', level: 1 })).toEqual({ max_hp_bonus: 0.15 });
    expect(readOldBlessing({ id: 'might', level: 2 }).damage_bonus).toBeCloseTo(0.15);
    expect(readOldBlessing({ id: 'fortune', level: 3 }).crit_bonus).toBeCloseTo(0.2);
    // haste is already in the stored speed
    for (const none of [null, 'x', {}, { id: 'haste', level: 1 }, { id: 'constructor' }]) expect(readOldBlessing(none)).toEqual({});
  });
});
