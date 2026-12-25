import { describe, it, expect } from 'vitest';
import {
  createTownState, normalizeTownState, getTown, getFootprint, getDoorstep, rectGap,
  canPlaceBuilding, placeBuilding, moveBuilding, upgradeBuilding, canPlaceDecor, placeDecor,
  removeDecorAt, repairBridge, rescueVillager, isBlueprintKnown, unlockDesign, addLore, addDeed,
  setDeedMax, isWishMet, revealWish, deliverWish, getVillagerStatus, claimGifts, previewPlacement,
  getEffectiveLevel, getOutputMultiplier, getRestoration, getUnlockedWaypoints,
} from '../src/town-state.js';
import { SaveData } from '../src/progression.js';
import { buildTownMap, floodTown, SHELTER_ENTRANCE_POS, GATE_POS, BRIDGE_TILES } from '../src/town.js';
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS, LORE_PAGES, BRIDGE_COST } from '../src/town-data.js';

const MATERIALS = ['timber', 'stone', 'iron', 'crystal', 'aether'];
const IDS = Object.keys(VILLAGER_DEFS);
const TYPES = Object.keys(BUILDING_DEFS);
const snap = (save) => JSON.stringify(save);

function richSave(amount = 10000) {
  const save = new SaveData();
  for (const m of MATERIALS) save.materials[m] = amount;
  return save;
}

function readySave(amount) {
  const save = richSave(amount);
  for (const id of IDS) rescueVillager(save, id);
  return save;
}

const wishOf = (wishId) => IDS.flatMap(id => VILLAGER_DEFS[id].wishes).find(w => w.id === wishId);

// every placement wish of all ten villagers holds in this layout at once
const LAYOUT = [
  ['farm', 16, 9], ['mine', 8, 4], ['forge', 8, 9], ['apothecary', 12, 9], ['watchtower', 5, 21],
  ['tavern', 10, 13], ['market', 8, 17], ['barracks', 3, 11], ['library', 17, 3], ['shrine', 18, 23],
];
const LAYOUT_DECOR = [
  ['well', 19, 9],
  ['flowers', 11, 9], ['flowers', 11, 10], ['flowers', 14, 9],
  ['lamp', 9, 13], ['lamp', 9, 14],
  ['path', 8, 19], ['path', 10, 19], ['path', 7, 17], ['path', 7, 18], ['path', 11, 17], ['path', 11, 18],
  ['tree', 16, 3], ['tree', 16, 4], ['tree', 16, 5], ['tree', 20, 3],
];

function buildLayout() {
  const save = readySave();
  expect(repairBridge(save).ok).toBe(true);
  for (const type of Object.keys(DECOR_DEFS)) unlockDesign(save, type);
  for (const [type, x, y] of LAYOUT) {
    const res = placeBuilding(save, type, x, y);
    expect(res, `${type}: ${res.reason}`).toMatchObject({ ok: true });
  }
  for (const [type, x, y] of LAYOUT_DECOR) {
    const res = placeDecor(save, type, x, y);
    expect(res, `${type} ${x},${y}: ${res.reason}`).toMatchObject({ ok: true });
  }
  return save;
}

describe('state basics', () => {
  it('creates the documented shape, fresh each time', () => {
    const a = createTownState();
    expect(a).toMatchObject({ version: 1, buildings: [], decor: [], villagers: {}, lore: [], bridgeRepaired: false, startFloor: 1, portal: false, homecoming: null });
    expect(a.designs).toEqual(['path', 'tree']);
    expect(a.deeds.kills_wilds).toBe(0);
    a.buildings.push(1);
    expect(createTownState().buildings).toEqual([]);
  });

  it('getTown keeps a good town and repairs a missing or broken one', () => {
    const save = new SaveData();
    expect(getTown(save)).toBe(save.town);
    for (const bad of [undefined, null, 7, 'x', [], {}]) {
      const s = { town: bad };
      expect(getTown(s).buildings).toEqual([]);
      expect(s.town.version).toBe(1);
    }
  });

  it('computes footprints, doorsteps and gaps', () => {
    expect(getFootprint('farm', 2, 3)).toEqual({ x: 2, y: 3, w: 3, h: 3 });
    expect(getFootprint('toString', 0, 0)).toBeNull();
    expect(getDoorstep({ type: 'farm', x: 2, y: 3 })).toEqual({ x: 3, y: 6 });
    expect(getDoorstep({ type: 'nope', x: 2, y: 3 })).toBeNull();
    const a = { x: 0, y: 0, w: 2, h: 2 };
    expect(rectGap(a, a)).toBe(0);
    expect(rectGap(a, { x: 1, y: 1, w: 1, h: 1 })).toBe(0);
    expect(rectGap(a, { x: 2, y: 0, w: 1, h: 1 })).toBe(1);
    expect(rectGap(a, { x: 2, y: 2, w: 1, h: 1 })).toBe(1);
    expect(rectGap(a, { x: 5, y: 3, w: 1, h: 1 })).toBe(4);
    expect(rectGap({ x: 5, y: 3, w: 1, h: 1 }, a)).toBe(4);
  });

  it('survives a save round trip and loads old saves without a town', () => {
    const save = buildLayout();
    const back = SaveData.deserialize(save.serialize());
    expect(back.town).toEqual(save.town);
    const old = JSON.parse(new SaveData().serialize());
    delete old.town;
    expect(SaveData.deserialize(JSON.stringify(old)).town).toEqual(createTownState());
    old.town = 'garbage';
    expect(SaveData.deserialize(JSON.stringify(old)).town).toEqual(createTownState());
  });
});

describe('normalizeTownState', () => {
  const nasty = [
    undefined, null, 0, NaN, '', 'town', true, [], [1], {}, () => 1,
    { buildings: 'x', decor: {}, designs: 4, villagers: [], deeds: null, lore: 'a' },
    { buildings: [null, 1, 'farm', [], {}], decor: [null, 1, {}], villagers: { lena: null, kael: 'yes' } },
    { buildings: [{ type: 'toString', x: 1, y: 9 }, { type: 'farm', x: NaN, y: 9 }, { type: 'farm', x: '5', y: 9 }] },
    { buildings: [{ type: 'farm', x: -4, y: 9 }, { type: 'forge', x: 31, y: 31 }, { type: 'mine', x: 1e9, y: 0 }] },
    { beacon: { level: -3, progress: Infinity }, rank: { unlocked: NaN, selected: 9 }, startFloor: 5 },
    { deeds: { kills_wilds: -1, bosses: NaN, deepest: '9', returns: Infinity }, tomes: { known: 3, slotted: ['nope'] } },
    { prep: { brews: { nope: 3, bomb: -1, recall: NaN }, blessings: [null, 'x'], rumor: 'toString', bounties: 'x' }, offers: { rumors: 9, market: [null, 4] }, homecoming: 'soon', portal: 'yes' },
    JSON.parse('{"__proto__": {"portal": true}, "villagers": {"__proto__": {}, "constructor": {}}}'),
  ];

  it('always yields a stable, valid state', () => {
    for (const raw of nasty) {
      const out = normalizeTownState(raw);
      expect(out).toEqual(createTownState());
    }
  });

  it('keeps the first of two overlapping buildings and drops water, duplicates and junk', () => {
    const out = normalizeTownState({
      buildings: [
        { id: 'a', type: 'farm', x: 5, y: 9, level: 99 },
        { id: 'b', type: 'forge', x: 6, y: 10, level: 1 },
        { id: 'c', type: 'mine', x: 21, y: 8, level: 1 },
        { id: 'd', type: 'farm', x: 1, y: 13, level: 1 },
        { id: 'a', type: 'tavern', x: 10, y: 9, level: NaN },
      ],
    });
    expect(out.buildings.map(b => b.type)).toEqual(['farm', 'tavern']);
    expect(out.buildings.map(b => b.level)).toEqual([3, 1]);
    expect(new Set(out.buildings.map(b => b.id)).size).toBe(2);
  });

  it('drops decor that overlaps, duplicates a tile or walls off a door', () => {
    const out = normalizeTownState({
      buildings: [{ id: 'f', type: 'forge', x: 5, y: 9, level: 1 }],
      decor: [
        { type: 'tree', x: 5, y: 9 }, { type: 'tree', x: 2, y: 9 }, { type: 'path', x: 2, y: 9 },
        { type: 'tree', x: 6, y: 11 }, { type: 'tree', x: 22, y: 8 },
        { type: 'tree', x: 5, y: 11 }, { type: 'tree', x: 7, y: 11 }, { type: 'tree', x: 6, y: 12 },
      ],
    });
    // the doorstep is 6,11: the last tree would seal it in
    expect(out.decor).toEqual([{ type: 'tree', x: 2, y: 9 }, { type: 'tree', x: 5, y: 11 }, { type: 'tree', x: 7, y: 11 }]);
  });

  it('keeps valid fields, filtering ids, and allows an east-bank building only with the bridge', () => {
    const raw = {
      bridgeRepaired: true,
      buildings: [{ id: 's', type: 'shrine', x: 27, y: 9, level: 2 }],
      villagers: { sable: { rescuedAt: 2, met: true, revealed: ['sable_water', 'sable_water', 'lena_well'], given: ['sable_water'], gift: 1, seen: ['a', 'a', 4] }, bob: {} },
      lore: ['lore_01', 'lore_01', 'nope'],
      designs: ['well', 'nope'],
      rank: { unlocked: 3, selected: 2 },
      startFloor: 4,
      tomes: { known: ['keen_eye'], slotted: ['keen_eye', 'warded'] },
      prep: { brews: { bomb: 2 }, blessings: ['ember'], rumor: 'dim', bounties: ['cull'] },
    };
    const out = normalizeTownState(raw);
    expect(out.buildings).toHaveLength(1);
    expect(out.villagers).toEqual({ sable: { rescuedAt: 2, met: true, revealed: ['sable_water'], given: [], gift: false, seen: ['a'] } });
    expect(out.lore).toEqual(['lore_01']);
    expect(out.designs).toEqual(['path', 'tree', 'well']);
    expect(out.rank).toEqual({ unlocked: 3, selected: 2 });
    expect(out.startFloor).toBe(4);
    expect(out.tomes.slotted).toEqual(['keen_eye']);
    expect(out.prep).toEqual(raw.prep);
    expect(normalizeTownState({ ...raw, bridgeRepaired: false }).buildings).toEqual([]);
  });
});

describe('placing, moving and upgrading', () => {
  const refuse = (save, fn) => {
    const before = snap(save);
    const res = fn();
    expect(res.ok).toBe(false);
    expect(res.reason).toMatch(/\w+ /);
    expect(snap(save)).toBe(before);
    return res.reason;
  };

  it('charges level 1 and records the building', () => {
    const save = readySave(20);
    const res = placeBuilding(save, 'farm', 5, 9);
    expect(res.ok).toBe(true);
    expect(res.building).toMatchObject({ type: 'farm', x: 5, y: 9, level: 1 });
    expect(save.materials.timber).toBe(12);
  });

  it('refuses bad input and changes nothing', () => {
    const save = readySave();
    for (const [type, x, y] of [['castle', 5, 9], ['toString', 5, 9], [null, 5, 9], ['farm', NaN, 9],
      ['farm', 5.5, 9], ['farm', '5', 9], ['farm', -1, 9], ['farm', 30, 9], ['farm', 5, 29],
      ['farm', 20, 8], ['farm', 13, 13], ['farm', 14, 17], ['farm', 2, 3], ['farm', 26, 9]]) {
      refuse(save, () => placeBuilding(save, type, x, y));
    }
    refuse(save, () => moveBuilding(save, 'nope', 5, 9));
    refuse(save, () => upgradeBuilding(save, 'nope'));
  });

  it('needs the blueprint, the price and only one of each', () => {
    const save = richSave();
    expect(refuse(save, () => placeBuilding(save, 'farm', 5, 9))).toMatch(/Lena|how/i);
    rescueVillager(save, 'lena');
    save.materials.timber = 7;
    refuse(save, () => placeBuilding(save, 'farm', 5, 9));
    save.materials.timber = 8;
    expect(placeBuilding(save, 'farm', 5, 9).ok).toBe(true);
    save.materials.timber = 100;
    refuse(save, () => placeBuilding(save, 'farm', 1, 13));
  });

  it('refuses covering a doorstep or boxing one in', () => {
    const save = readySave();
    placeBuilding(save, 'forge', 5, 9);
    refuse(save, () => placeBuilding(save, 'mine', 6, 11));
    // doorstep of the second building would land on the first
    refuse(save, () => placeBuilding(save, 'mine', 5, 7));
    placeDecor(save, 'tree', 5, 11);
    placeDecor(save, 'tree', 7, 11);
    refuse(save, () => placeBuilding(save, 'mine', 6, 12));
  });

  it('will not build on the east bank before the bridge is repaired', () => {
    const save = readySave();
    refuse(save, () => placeBuilding(save, 'shrine', 27, 9));
    expect(repairBridge(save).ok).toBe(true);
    expect(placeBuilding(save, 'shrine', 27, 9).ok).toBe(true);
  });

  it('moves for free, even onto its own old ground and when broke', () => {
    const save = readySave();
    const { building } = placeBuilding(save, 'farm', 5, 9);
    for (const m of MATERIALS) save.materials[m] = 0;
    expect(canPlaceBuilding(save, 'farm', 6, 9, { ignoreId: building.id }).ok).toBe(true);
    expect(moveBuilding(save, building.id, 6, 9).ok).toBe(true);
    expect(save.town.buildings).toEqual([{ id: building.id, type: 'farm', x: 6, y: 9, level: 1 }]);
    refuse(save, () => moveBuilding(save, building.id, 21, 9));
  });

  it('upgrades through level 3 and no further', () => {
    const save = readySave(100);
    const { building } = placeBuilding(save, 'farm', 5, 9);
    expect(upgradeBuilding(save, building.id).building.level).toBe(2);
    expect(upgradeBuilding(save, building.id).building.level).toBe(3);
    expect(save.materials).toMatchObject({ timber: 42, stone: 72, iron: 92 });
    refuse(save, () => upgradeBuilding(save, building.id));
    const poor = readySave(8);
    placeBuilding(poor, 'farm', 5, 9);
    refuse(poor, () => upgradeBuilding(poor, poor.town.buildings[0].id));
  });

  it('repairs the bridge once, for a price', () => {
    const poor = richSave(BRIDGE_COST.timber - 1);
    refuse(poor, () => repairBridge(poor));
    const save = richSave(BRIDGE_COST.timber);
    expect(repairBridge(save).ok).toBe(true);
    expect(save.materials.timber).toBe(0);
    save.materials.timber = 100;
    refuse(save, () => repairBridge(save));
  });
});

describe('decor', () => {
  it('charges, refunds in full and refuses bad spots without side effects', () => {
    const save = readySave(10);
    unlockDesign(save, 'statue');
    expect(placeDecor(save, 'statue', 5, 9).ok).toBe(true);
    expect(save.materials).toMatchObject({ stone: 2, iron: 8 });
    const before = snap(save);
    for (const [type, x, y] of [['statue', 6, 9], ['tree', 5, 9], ['well', 6, 9], ['nope', 6, 9],
      ['tree', NaN, 9], ['tree', 21, 9], ['tree', 16, 17], ['tree', -1, 0]]) {
      expect(placeDecor(save, type, x, y).ok).toBe(false);
    }
    expect(canPlaceDecor(save, 'tree', 6, 9).ok).toBe(true);
    expect(removeDecorAt(save, 9, 9).ok).toBe(false);
    expect(snap(save)).toBe(before);
    expect(removeDecorAt(save, 5, 9).ok).toBe(true);
    expect(save.materials).toMatchObject({ stone: 10, iron: 10 });
    expect(save.town.decor).toEqual([]);
    expect(removeDecorAt(save, 5, 9).ok).toBe(false);
  });

  it('keeps a path that a doorstep was later laid over', () => {
    const save = readySave();
    placeDecor(save, 'path', 6, 11);
    expect(placeBuilding(save, 'forge', 5, 9).ok).toBe(true);
    expect(normalizeTownState(save.town)).toEqual(save.town);
    const tree = { ...save.town, decor: [{ type: 'tree', x: 6, y: 11 }] };
    expect(normalizeTownState(tree).decor).toEqual([]);
  });

  it('never seals the gate or a doorstep', () => {
    const save = readySave();
    placeBuilding(save, 'forge', 5, 9);
    expect(placeDecor(save, 'tree', 5, 11).ok).toBe(true);
    expect(placeDecor(save, 'tree', 7, 11).ok).toBe(true);
    expect(placeDecor(save, 'tree', 6, 12).ok).toBe(false);
    expect(placeDecor(save, 'path', 6, 12).ok).toBe(true);
    expect(placeDecor(save, 'tree', 6, 11).ok).toBe(false);
  });
});

describe('villagers, wishes and deeds', () => {
  it('rescues once and only real people', () => {
    const save = new SaveData();
    expect(isBlueprintKnown(save, 'farm')).toBe(false);
    expect(rescueVillager(save, 'lena')).toBe(true);
    expect(rescueVillager(save, 'lena')).toBe(false);
    expect(rescueVillager(save, 'toString')).toBe(false);
    expect(Object.keys(save.town.villagers)).toEqual(['lena']);
    expect(isBlueprintKnown(save, 'farm')).toBe(true);
    expect(isBlueprintKnown(save, 'nope')).toBe(false);
  });

  it('records designs, lore and deeds, ignoring garbage', () => {
    const save = new SaveData();
    expect(unlockDesign(save, 'well')).toBe(true);
    expect(unlockDesign(save, 'well')).toBe(false);
    expect(unlockDesign(save, 'moat')).toBe(false);
    expect(addLore(save, 'lore_01')).toBe(true);
    expect(addLore(save, 'lore_01')).toBe(false);
    expect(addLore(save, 'x')).toBe(false);
    expect(save.town.deeds.lore).toBe(1);
    addDeed(save, 'bosses');
    addDeed(save, 'bosses', 2);
    for (const n of [-5, NaN, Infinity, '3', 0.5]) addDeed(save, 'bosses', n);
    addDeed(save, 'made_up', 3);
    expect(save.town.deeds.bosses).toBe(3);
    expect(save.town.deeds).not.toHaveProperty('made_up');
    setDeedMax(save, 'deepest', 5);
    setDeedMax(save, 'deepest', 3);
    setDeedMax(save, 'deepest', NaN);
    expect(save.town.deeds.deepest).toBe(5);
  });

  it('judges wishes live, at their boundaries', () => {
    const save = readySave();
    expect(isWishMet(save, 'lena', 'lena_water')).toBe(false);
    const at = (buildings, decor = []) => ({ buildings, decor });
    const b = (type, x, y) => ({ id: type, type, x, y, level: 1 });
    // gap 3 to the water at x 20 passes, gap 4 does not
    expect(isWishMet(save, 'lena', 'lena_water', at([b('farm', 15, 10)]))).toBe(true);
    expect(isWishMet(save, 'lena', 'lena_water', at([b('farm', 14, 10)]))).toBe(false);
    // far: a gap equal to dist passes, one less fails, absent target passes
    expect(isWishMet(save, 'kael', 'kael_straw', at([b('forge', 1, 9)]))).toBe(true);
    expect(isWishMet(save, 'kael', 'kael_straw', at([b('forge', 1, 9), b('farm', 7, 9)]))).toBe(true);
    expect(isWishMet(save, 'kael', 'kael_straw', at([b('forge', 1, 9), b('farm', 6, 9)]))).toBe(false);
    const shrine = b('shrine', 4, 9);
    expect(isWishMet(save, 'sable', 'sable_alone', at([shrine, b('mine', 8, 9)]))).toBe(true);
    expect(isWishMet(save, 'sable', 'sable_alone', at([shrine, b('mine', 8, 9), b('forge', 4, 13)]))).toBe(false);
    addDeed(save, 'kills_wilds', 24);
    expect(isWishMet(save, 'lena', 'lena_beasts')).toBe(false);
    addDeed(save, 'kills_wilds', 1);
    expect(isWishMet(save, 'lena', wishOf('lena_beasts'))).toBe(true);
    for (const [who, wish] of [['nobody', 'lena_water'], ['lena', 'nope'], ['lena', null], ['kael', wishOf('lena_beasts')]]) {
      expect(isWishMet(save, who, wish)).toBe(false);
    }
    expect(isWishMet(new SaveData(), 'lena', 'lena_beasts')).toBe(false);
  });

  it('reveals wishes one at a time', () => {
    const save = readySave();
    expect(revealWish(save, 'lena').id).toBe('lena_water');
    expect(revealWish(save, 'lena').id).toBe('lena_well');
    expect(revealWish(save, 'lena').id).toBe('lena_beasts');
    expect(revealWish(save, 'lena')).toBeNull();
    expect(revealWish(save, 'nobody')).toBeNull();
    expect(revealWish(new SaveData(), 'lena')).toBeNull();
  });

  it('takes a delivery once and only when affordable', () => {
    const save = readySave(5);
    const before = snap(save);
    expect(deliverWish(save, 'mira', 'mira_iron').ok).toBe(false);
    expect(deliverWish(save, 'mira', 'mira_herbs').ok).toBe(false);
    expect(deliverWish(save, 'lena', 'mira_iron').ok).toBe(false);
    expect(deliverWish(save, 'nobody', 'x').ok).toBe(false);
    expect(snap(save)).toBe(before);
    save.materials.iron = 6;
    expect(deliverWish(save, 'mira', 'mira_iron').ok).toBe(true);
    expect(save.materials.iron).toBe(0);
    save.materials.iron = 6;
    expect(deliverWish(save, 'mira', 'mira_iron').ok).toBe(false);
    expect(save.materials.iron).toBe(6);
    expect(isWishMet(save, 'mira', 'mira_iron')).toBe(true);
  });

  it('reports status and mood', () => {
    const save = readySave();
    expect(getVillagerStatus(save, 'nobody')).toBeNull();
    expect(getVillagerStatus(new SaveData(), 'lena')).toMatchObject({ rescued: false, housed: false, level: 0, metCount: 0, mood: 'camping' });
    expect(getVillagerStatus(save, 'lena').mood).toBe('camping');
    placeBuilding(save, 'farm', 1, 13);
    expect(getVillagerStatus(save, 'lena')).toMatchObject({ housed: true, level: 1, metCount: 0, mood: 'settled' });
    moveBuilding(save, save.town.buildings[0].id, 16, 9);
    unlockDesign(save, 'well');
    placeDecor(save, 'well', 19, 9);
    expect(getVillagerStatus(save, 'lena')).toMatchObject({ metCount: 2, mood: 'content' });
    setDeedMax(save, 'kills_wilds', 25);
    revealWish(save, 'lena');
    const status = getVillagerStatus(save, 'lena');
    expect(status).toMatchObject({ metCount: 3, mood: 'delighted' });
    expect(status.wishes.map(w => [w.revealed, w.met])).toEqual([[true, true], [false, true], [false, true]]);
    expect(getOutputMultiplier(save, 'farm')).toBeCloseTo(1.3);
    expect(getOutputMultiplier(save, 'nope')).toBe(1);
    expect(claimGifts(save)).toEqual(['lena']);
    expect(claimGifts(save)).toEqual([]);
    removeDecorAt(save, 19, 9);
    expect(save.town.villagers.lena.gift).toBe(true);
  });

  it('previews what a placement or move would change', () => {
    const save = readySave();
    const { building } = placeBuilding(save, 'farm', 1, 13);
    const before = snap(save);
    const preview = previewPlacement(save, 'farm', 16, 9, { ignoreId: building.id });
    expect(preview.find(p => p.wish.id === 'lena_water')).toMatchObject({ villagerId: 'lena', before: false, after: true });
    expect(preview.every(p => p.wish.check.kind !== 'deed' && p.wish.check.kind !== 'give')).toBe(true);
    const forge = previewPlacement(save, 'forge', 4, 13);
    expect(forge.map(p => p.wish.id)).toEqual(expect.arrayContaining(['kael_straw', 'kael_mine']));
    expect(forge.find(p => p.wish.id === 'kael_straw')).toMatchObject({ before: false, after: false });
    expect(previewPlacement(save, 'nope', 1, 1)).toEqual([]);
    expect(previewPlacement(save, 'forge', NaN, 1)).toEqual([]);
    expect(previewPlacement(new SaveData(), 'farm', 5, 9)).toEqual([]);
    expect(snap(save)).toBe(before);
  });

  it('caps the effective level when the villager is missing', () => {
    const save = readySave();
    expect(getEffectiveLevel(save, 'farm')).toBe(0);
    const { building } = placeBuilding(save, 'farm', 5, 9);
    upgradeBuilding(save, building.id);
    expect(getEffectiveLevel(save, 'farm')).toBe(2);
    delete save.town.villagers.lena;
    expect(getEffectiveLevel(save, 'farm')).toBe(1);
    expect(getEffectiveLevel(save, 'nope')).toBe(0);
  });
});

describe('restoration', () => {
  it('starts at zero', () => {
    const r = getRestoration(new SaveData());
    expect(r).toMatchObject({ percent: 0, residents: { have: 0, total: 10 }, buildings: { have: 0, total: 10 }, levels: { have: 0, total: 30 }, wishes: { have: 0, total: 30 }, lore: { have: 0, total: LORE_PAGES.length } });
    expect(getUnlockedWaypoints(new SaveData())).toEqual([1]);
  });

  it('reaches exactly 100 with a layout that grants every wish at once', () => {
    const save = buildLayout();
    for (const id of IDS) {
      for (const wish of VILLAGER_DEFS[id].wishes) {
        if (wish.check.kind === 'deed') setDeedMax(save, wish.check.stat, wish.check.count);
        else if (wish.check.kind === 'give') expect(deliverWish(save, id, wish.id).ok).toBe(true);
        else expect(isWishMet(save, id, wish), wish.id).toBe(true);
      }
    }
    for (const page of LORE_PAGES) addLore(save, page.id);
    expect(getRestoration(save).percent).toBeLessThan(100);
    for (const b of save.town.buildings) {
      expect(upgradeBuilding(save, b.id).ok).toBe(true);
      expect(upgradeBuilding(save, b.id).ok).toBe(true);
    }
    expect(getRestoration(save)).toMatchObject({ percent: 100, wishes: { have: 30, total: 30 } });
    expect(claimGifts(save)).toHaveLength(10);
    expect(getUnlockedWaypoints(save)).toEqual([1, 4, 7]);
  });

  it('needs both depth and restoration for a waypoint', () => {
    const save = readySave();
    setDeedMax(save, 'deepest', 10);
    // deepest 10 also grants the two depth wishes: 20 residents + 2 of 30 wishes
    expect(getRestoration(save).percent).toBe(22);
    expect(getUnlockedWaypoints(save)).toEqual([1, 4]);
    save.town.deeds.deepest = 3;
    expect(getUnlockedWaypoints(save)).toEqual([1]);
  });
});

describe('random operation sequences', () => {
  function seeded(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function checkInvariants(save) {
    const town = save.town;
    const rects = town.buildings.map(b => getFootprint(b.type, b.x, b.y));
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) expect(rectGap(rects[i], rects[j])).toBeGreaterThan(0);
    }
    const reach = floodTown(buildTownMap(town), SHELTER_ENTRANCE_POS);
    expect(reach.has(`${GATE_POS.x},${GATE_POS.y}`)).toBe(true);
    for (const b of town.buildings) {
      const d = getDoorstep(b);
      expect(reach.has(`${d.x},${d.y}`)).toBe(true);
    }
    for (const m of MATERIALS) expect(save.materials[m]).toBeGreaterThanOrEqual(0);
    expect(new Set(town.decor.map(d => `${d.x},${d.y}`)).size).toBe(town.decor.length);
  }

  it('never overlaps, cuts anything off or goes negative over 200 seeds', () => {
    let placed = 0;
    let refused = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seeded(seed);
      const int = (n) => Math.floor(rng() * n);
      const save = readySave(40 + int(100));
      for (const type of Object.keys(DECOR_DEFS)) unlockDesign(save, type);
      if (seed % 2) repairBridge(save);
      // a tight window on half the seeds forces crowding
      const spot = seed % 4 < 2 ? () => [2 + int(12), 7 + int(10)] : () => [int(34) - 1, int(34) - 1];
      for (let step = 0; step < 40; step++) {
        const [x, y] = spot();
        const own = save.town.buildings[int(save.town.buildings.length || 1)];
        const before = snap(save);
        const roll = int(10);
        let res;
        if (roll < 3) res = placeBuilding(save, TYPES[int(TYPES.length)], x, y);
        else if (roll < 4) res = moveBuilding(save, own?.id, x, y);
        else if (roll < 5) res = upgradeBuilding(save, own?.id);
        else if (roll < 6) res = removeDecorAt(save, x, y);
        else res = placeDecor(save, rng() < 0.7 ? 'tree' : 'path', x, y);
        if (res.ok) placed++;
        else { refused++; expect(snap(save)).toBe(before); }
      }
      checkInvariants(save);
      expect(normalizeTownState(save.town)).toEqual(save.town);
    }
    expect(placed).toBeGreaterThan(1000);
    expect(refused).toBeGreaterThan(1000);
  }, 60000);

  it('keeps bridge tiles consistent with the flag', () => {
    const save = richSave();
    repairBridge(save);
    const map = buildTownMap(save.town);
    expect(BRIDGE_TILES.every(t => map.isWalkable(t.x, t.y))).toBe(true);
  });
});
