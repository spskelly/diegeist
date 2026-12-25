// regressions from the 2026-12-25 rules review, using the reviewer's cases
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { stubStorage, startedGame, makeRunGame, makeShellGame, addEnemy } from './run-helpers.js';
import { getTown, getUnlockedWaypoints, rescueVillager, setDeedMax, getVillagerStatus, markTownHint } from '../src/town-state.js';
import { settleReturn, brewPotion, unbrewPotion, toggleBlessing, chooseRumor, toggleBounty, meldItems, withGiftEssence, computeTownRunEffects, rollMarketStock, getTradeRate, feedBeacon, getTemperCost, getAscendCost } from '../src/town-services.js';
import { startFloor, handleFloorTransition } from '../src/game-floor.js';
import { TurnSystem } from '../src/turn-system.js';
import { BUILDING_DEFS, BREW_DEFS, RUMOR_DEFS, BEACON_MATERIAL_VALUE, ECHO_POOLS, VILLAGER_DEFS, WISH_OUTPUT_TEXT } from '../src/town-data.js';
import { rollMaterialDrop, SCRAP_CHANCE, getFloorClearScrap } from '../src/resources.js';
import { getCampPos, buildTownMap, floodTown, SHELTER_ENTRANCE_POS } from '../src/town.js';
import { reconcilePortal, syncTownVillagers, getTownHint } from '../src/town-controller.js';
import { MATERIALS } from '../src/resources.js';
import { handlePickupAction, trySalvage, resolveCombat, applyConsumable } from '../src/game-actions.js';
import { syncMilestoneAchievements } from '../src/game-utils.js';
import { resolvePassiveEffects, getClassSkillTree } from '../src/skill-tree.js';
import { TILE, PLAYER_CLASSES } from '../src/constants.js';
import { Game } from '../src/game.js';
import { SaveData, persistSaveData, loadSaveData, HubShop, SHOP_ITEMS } from '../src/progression.js';
import { generateItem, generateConsumable, createRecallDraught, newItemId, repairItemIds } from '../src/items.js';
import { equipItem, removeFromInventory, assignToBelt, autoEquipIfSlotEmpty } from '../src/inventory.js';
import { createPlayer } from '../src/player.js';
import { useRecall, returnThroughPortal } from '../src/echoes.js';
import { saveRunState, readRunSnapshot, loadRunState, removeRunSnapshot, hasSavedRun, startNewRun, finalizeRun } from '../src/game-save.js';

let store;
beforeEach(() => { store = stubStorage(); });

const legendary = () => ({ id: 'item_12', name: 'LEG', type: 'weapon', slot: 'leftHand', rarity: 'legendary', statBonuses: { STR: 9 } });
const common = () => ({ id: 'item_12', name: 'COM', type: 'weapon', slot: 'leftHand', rarity: 'common', statBonuses: { STR: 1 } });
const names = list => list.map(i => i.name);
const sword = id => ({ id, name: 'Iron Sword', type: 'weapon', slot: 'leftHand', rarity: 'common', statBonuses: { STR: 4 } });

function builtSave(levels) {
  const save = new SaveData();
  const town = getTown(save);
  Object.entries(levels).forEach(([type, level], n) => {
    town.buildings.push({ id: `b_${type}`, type, x: 2 + (n % 5) * 5, y: 2 + Math.floor(n / 5) * 5, level });
    town.villagers[BUILDING_DEFS[type].villager] = { rescuedAt: 0, met: true, revealed: [], given: [], gift: false, seen: [] };
  });
  save.currency = 10000;
  for (const mat of MATERIALS) save.materials[mat] = 500;
  return save;
}

describe('H2: item ids never collide', () => {
  // 2026-12-25 rules review: stash held a legendary and a common both `item_12`, selling the common removed the legendary
  it('removes the row acted on, not the first id match', () => {
    const save = new SaveData();
    save.stash = [legendary(), common()];
    const removed = save.removeFromStash(save.stash[1]);
    expect(removed.name).toBe('COM');
    expect(names(save.stash)).toEqual(['LEG']);
  });

  it('a row that is not in the stash removes nothing, even with a matching id', () => {
    const save = new SaveData();
    save.stash = [legendary()];
    expect(save.removeFromStash(common())).toBeNull();
    expect(save.removeFromStash(null)).toBeNull();
    expect(save.removeFromStash(undefined)).toBeNull();
    expect(save.stash).toHaveLength(1);
  });

  it('inventory actions take the item itself when ids are shared', () => {
    const player = createPlayer('fighter', 0, 0);
    player.equipment.leftHand = null;
    const [a, b] = [legendary(), common()];
    player.inventory = [a, b];
    expect(equipItem(player, b)).toBe(true);
    expect(player.equipment.leftHand).toBe(b);
    expect(removeFromInventory(player, a)).toBe(a);
    player.equipment.leftHand = null;
    player.inventory = [a, b];
    expect(autoEquipIfSlotEmpty(player, b)).toBe(true);
    expect(player.equipment.leftHand).toBe(b);
    const [one, two] = [createRecallDraught(), createRecallDraught()];
    two.id = one.id;
    player.inventory = [one, two];
    expect(assignToBelt(player, two, 0)).toBe(true);
    expect(player.belt[0]).toBe(two);
  });

  it('new ids do not restart like a page counter', () => {
    const ids = new Set(Array.from({ length: 500 }, () => generateItem({ floorLevel: 1 }).id));
    expect(ids.size).toBe(500);
    expect([...ids].some(id => /^item_\d+$/.test(id))).toBe(false);
    expect(newItemId()).not.toBe(newItemId());
  });

  it('repairItemIds: empty, one, many, missing and junk entries', () => {
    expect(repairItemIds([])).toBe(0);
    const one = [legendary()];
    expect(repairItemIds(one)).toBe(0);
    expect(one[0].id).toBe('item_12');
    const many = [legendary(), common(), common(), { name: 'NOID' }, { id: 5, name: 'NUM' }, null, 'junk'];
    expect(repairItemIds(many)).toBe(4);
    const ids = many.filter(i => i && typeof i === 'object').map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(many).toHaveLength(7);
  });

  it('loading repairs stash, pending loadout and run snapshot without dropping anything', () => {
    const game = startedGame(new SaveData());
    const player = game.player;
    player.inventory = [common(), common()];
    player.equipment.head = { ...common(), name: 'HAT', slot: 'head' };
    player.belt = [{ ...createRecallDraught(), id: 'item_12' }, null, null];
    game.map.items = [{ ...common(), name: 'LOOSE', position: { x: 1, y: 1 } }];
    saveRunState(game);
    const save = game.saveData;
    save.stash = [legendary(), common()];
    save.pendingLoadout = [{ ...common(), name: 'PENDING' }];
    persistSaveData(save);

    const loaded = loadSaveData();
    const snap = readRunSnapshot();
    const all = [...loaded.stash, ...loaded.pendingLoadout, ...snap.player.inventory,
      ...Object.values(snap.player.equipment), ...snap.player.belt, ...snap.map.items].filter(Boolean);
    expect(new Set(all.map(i => i.id)).size).toBe(all.length);
    expect(names(loaded.stash)).toEqual(['LEG', 'COM']);
    expect(loaded.stash[0].id).toBe('item_12');
    expect(names(snap.player.inventory)).toEqual(['COM', 'COM']);
    expect(snap.map.items[0].name).toBe('LOOSE');
    // and the repair is stored, so the next load sees the same ids
    expect(loadSaveData().stash[1].id).toBe(loaded.stash[1].id);
    expect(readRunSnapshot().player.inventory[0].id).toBe(snap.player.inventory[0].id);
  });

  it('a damaged snapshot does not stop the save from loading', () => {
    const save = new SaveData();
    save.stash = [legendary(), common()];
    persistSaveData(save);
    for (const bad of ['{not json', 'null', '{}', '{"player":5,"map":{}}']) {
      store.set('diegeist.run.v1', bad);
      expect(loadSaveData().stash).toHaveLength(2);
      expect(store.get('diegeist.run.v1')).toBe(bad);
    }
  });
});

const settleCase = (town, rank, cause = 'Victory') => ({ classKey: 'fighter', floorsReached: 10, rank, causeOfDeath: cause });

describe('H1: rank unlock reads the run, not the gate', () => {
  // 2026-12-25 rules review: unlocked 5, win a rank 1 run with the gate moved to 5, rank 6 unlocked
  it.each([[5, 1, 5, 5], [2, 2, 1, 3], [1, 1, 1, 2], [10, 10, 10, 10]])('unlocked %i, run rank %i, gate %i', (unlocked, ran, gate, after) => {
    const save = new SaveData();
    Object.assign(getTown(save).rank, { unlocked, selected: gate });
    settleReturn(save, settleCase(getTown(save), ran), {});
    expect(getTown(save).rank.unlocked).toBe(after);
  });

  it('a run with no or junk rank unlocks nothing', () => {
    for (const rank of [undefined, null, NaN, '1', 0]) {
      const save = new SaveData();
      settleReturn(save, settleCase(getTown(save), rank), {});
      expect(getTown(save).rank.unlocked).toBe(1);
    }
  });

  it('the run records its starting rank and an old snapshot is migrated', () => {
    const save = new SaveData();
    Object.assign(getTown(save).rank, { unlocked: 3, selected: 2 });
    const game = startedGame(save);
    expect(game.runSummary.rank).toBe(2);
    saveRunState(game);
    const raw = JSON.parse(localStorage.getItem('diegeist.run.v1'));
    delete raw.runSummary.rank;
    localStorage.setItem('diegeist.run.v1', JSON.stringify(raw));
    expect(readRunSnapshot().runSummary.rank).toBe(2);
    expect(loadRunState(game)).toBe(true);
    expect(game.runSummary.rank).toBe(2);
  });
});

describe('M1: a saved run is underway', () => {
  // 2026-12-25 rules review: after Save and Quit the town let bounties and brews be packed
  it('refuses every prep change and changes nothing', () => {
    const save = builtSave({ apothecary: 3, barracks: 3, shrine: 3, tavern: 3 });
    const game = startedGame(save);
    saveRunState(game);
    const town = getTown(save);
    town.offers = { rumors: ['restless'], bounties: ['cull'], market: [] };
    const before = save.serialize();
    for (const result of [brewPotion(save, 'bomb'), unbrewPotion(save, 'bomb'), toggleBlessing(save, 'magpie'), chooseRumor(save, 'restless'), toggleBounty(save, 'cull')]) {
      expect(result).toMatchObject({ ok: false, reason: 'Your descent is still underway.' });
    }
    expect(save.serialize()).toBe(before);
    removeRunSnapshot();
    expect(toggleBounty(save, 'cull').ok).toBe(true);
  });
});

describe('L1 and L2: snapshot checks', () => {
  const damage = {
    'no explored': s => { delete s.map.explored; },
    'null entity': s => { s.map.entities.push(null); },
    'empty tiles': s => { s.map.tiles = []; },
    'short row': s => { s.map.tiles[3] = []; },
    'no equipment': s => { delete s.player.equipment; },
    'no stats': s => { delete s.player.stats; },
    'items not a list': s => { s.map.items = 'x'; },
    'entity without position': s => { s.map.entities.push({ type: 'enemy', stats: {}, equipment: {} }); },
    'bad floor': s => { s.floorNumber = 'x'; },
    'null inventory entry': s => { s.player.inventory = [null]; },
  };

  // 2026-12-25 rules review: the snapshot was deleted, then rebuilding it threw and the run was gone
  it.each(Object.keys(damage))('%s: refused, kept, and not offered', kind => {
    const game = startedGame(new SaveData());
    saveRunState(game);
    const raw = JSON.parse(localStorage.getItem('diegeist.run.v1'));
    damage[kind](raw);
    const text = JSON.stringify(raw);
    localStorage.setItem('diegeist.run.v1', text);
    expect(readRunSnapshot()).toBeNull();
    expect(hasSavedRun()).toBe(false);
    expect(loadRunState(game)).toBe(false);
    expect(localStorage.getItem('diegeist.run.v1')).toBe(text);
  });

  it('a load that throws keeps the snapshot', () => {
    const game = startedGame(new SaveData());
    saveRunState(game);
    game.resizeCanvas = () => { throw new Error('boom'); };
    expect(() => loadRunState(game)).toThrow('boom');
    expect(hasSavedRun()).toBe(true);
  });

  it('a good snapshot loads once', () => {
    const game = startedGame(new SaveData());
    saveRunState(game);
    expect(loadRunState(game)).toBe(true);
    expect(hasSavedRun()).toBe(false);
  });
});

describe('L3: starting over a saved run settles it', () => {
  it('pays progress and records history and the return once', () => {
    const save = new SaveData();
    const game = startedGame(save);
    game.runSummary.currencyEarned = 40;
    game.floorNumber = 3;
    saveRunState(game);
    startNewRun(game);
    expect(save.runHistory).toHaveLength(1);
    expect(save.runHistory[0]).toMatchObject({ causeOfDeath: 'abandoned', floorsReached: 3 });
    expect(getTown(save).deeds.returns).toBe(1);
    expect(save.currency).toBe(40);
    startNewRun(game);
    expect(save.runHistory).toHaveLength(1);
  });
});

describe('M2: an empty run pays nothing', () => {
  const rich = () => builtSave({ farm: 3, mine: 3, tavern: 3, barracks: 3, market: 3 });
  const settle = (save, summary) => settleReturn(save, { classKey: 'fighter', rank: 1, enemiesKilled: 0, ...summary }, {});
  const paid = save => ({ materials: { ...save.materials }, returns: getTown(save).deeds.returns || 0, offers: JSON.stringify(getTown(save).offers) });

  // 2026-12-25 rules review: 200 floor 7 starts abandoned at once paid income every time
  it.each([[1, 1], [7, 7], [4, 4]])('abandoned at once from floor %i', (startFloor, floorsReached) => {
    const save = rich();
    const before = paid(save);
    const home = settle(save, { startFloor, floorsReached, causeOfDeath: 'abandoned' });
    expect(paid(save)).toEqual(before);
    expect(Object.values(home.income).every(n => n === 0)).toBe(true);
  });

  it('a waypoint death without a kill or a floor pays nothing', () => {
    const save = rich();
    const before = paid(save);
    settle(save, { startFloor: 7, floorsReached: 7, causeOfDeath: 'Rat' });
    expect(paid(save)).toEqual(before);
  });

  it.each([
    [{ startFloor: 1, floorsReached: 1, causeOfDeath: 'Rat' }],
    [{ startFloor: 1, floorsReached: 2, causeOfDeath: 'Rat' }],
    [{ startFloor: 1, floorsReached: 2, causeOfDeath: 'abandoned' }],
    [{ startFloor: 7, floorsReached: 7, enemiesKilled: 3, causeOfDeath: 'Rat' }],
  ])('progress still pays: %o', summary => {
    const save = rich();
    const stone = save.materials.stone;
    settle(save, summary);
    expect(save.materials.stone).toBeGreaterThan(stone);
    expect(getTown(save).deeds.returns).toBe(1);
  });

  it('waypoint gear cannot be stashed, sold, melded or salvaged', () => {
    const save = builtSave({ forge: 3, farm: 3, mine: 3, tavern: 3, barracks: 3, market: 3, shrine: 3, library: 3, apothecary: 3, watchtower: 3 });
    getTown(save).deeds.deepest = 8;
    getTown(save).startFloor = getUnlockedWaypoints(save).at(-1);
    const game = startedGame(save);
    const loaned = [...game.player.inventory, ...Object.values(game.player.equipment)].filter(i => i?.waypoint);
    expect(loaned.length).toBeGreaterThan(0);
    const kept = {};
    kept.player = game.player;
    Game.prototype.captureRunItemsForHub.call(kept, true);
    expect(kept.hubRunCarryover.some(i => i.waypoint)).toBe(false);
    save.stash = [sword('keep')];
    expect(meldItems(save, save.stash[0], loaned[0], [loaned[0]]).ok).toBe(false);
    getTown(save).portal = true;
    expect(meldItems(save, save.stash[0], loaned[0], [loaned[0]]).ok).toBe(false);
    game.treePassiveEffects = { salvage: 2 };
    expect(trySalvage(game, loaned[0])).toBe(false);
  });
});

describe('M3 and L12: belt and salvage', () => {
  // 2026-12-25 rules review: with extra_belt, a fourth Bomb logged "belt slot 4" but stayed in the bag
  it('fills the fourth slot on pickup', () => {
    const game = makeRunGame();
    game.player.belt = [createRecallDraught(), createRecallDraught(), createRecallDraught(), null];
    const bomb = { ...generateConsumable(1), name: 'Bomb', effect: 'aoe_damage', position: { x: 3, y: 4 } };
    game.map.items.push(bomb);
    handlePickupAction(game);
    expect(game.player.belt[3]?.name).toBe('Bomb');
    expect(game.player.inventory).toHaveLength(0);
  });

  it('salvage gets the material bonus', () => {
    const game = makeRunGame();
    game.treePassiveEffects = { salvage: 4, material_bonus: 0.25 };
    expect(trySalvage(game, sword('s'))).toBe(true);
    expect(game.runMaterials.timber).toBe(5);
  });
});

describe('L4: a run lost to a reload never happened', () => {
  const packed = () => {
    const save = builtSave({ apothecary: 3, shrine: 3, tavern: 3, barracks: 3 });
    const town = getTown(save);
    town.prep = { brews: { bomb: 2 }, blessings: ['magpie'], rumor: 'restless', bounties: ['cull'] };
    save.pendingRunPurchases = ['starting_potions'];
    save.pendingLoadout = [sword('loadout')];
    return save;
  };
  const start = save => {
    const game = makeShellGame(save);
    startNewRun(game);
    return game;
  };
  const reload = () => { const save = loadSaveData(); reconcilePortal(save); return save; };

  // 2026-12-25 rules review: blessings stayed for the next run but brews were gone
  it('restores all prep exactly once', () => {
    start(packed());
    const save = reload();
    expect(getTown(save).prep).toEqual({ brews: { bomb: 2 }, blessings: ['magpie'], rumor: 'restless', bounties: ['cull'] });
    expect(save.pendingRunPurchases).toEqual(['starting_potions']);
    expect(save.pendingLoadout[0].name).toBe('Iron Sword');
    getTown(save).prep.brews = {};
    persistSaveData(save);
    expect(getTown(reload()).prep.brews).toEqual({});
  });

  it('a saved run keeps its prep spent, and a resumed one is protected again', () => {
    const game = start(packed());
    saveRunState(game);
    expect(getTown(reload()).prep.brews).toEqual({});
    const resumed = makeShellGame(reload());
    loadRunState(resumed);
    expect(getTown(reload()).prep.brews).toEqual({ bomb: 2 });
  });

  it('a settled run restores nothing', () => {
    const game = start(packed());
    finalizeRun(game, 'Rat');
    expect(getTown(reload()).prep.brews).toEqual({});
    expect(getTown(reload()).launch).toBeNull();
  });

  // real boot: init() with the browser parts stubbed
  const boot = () => {
    const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 1 }) : k === 'createImageData' || k === 'getImageData' ? (w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }) : () => ({ addColorStop() {} })), set: () => true });
    const canvas = () => ({ width: 800, height: 600, style: {}, getContext: () => ctx, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
    vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600, addEventListener() {} });
    vi.stubGlobal('document', { createElement: canvas, addEventListener() {}, body: {} });
    const game = new Game(canvas());
    game.loop = () => {};
    game.init();
    return game;
  };
  const queueRow = (game, row) => {
    game.hubStashPane = 'stash';
    game.hubStashCursor = row;
    game.handleHubStashAction({ type: 'inventoryConfirm' });
  };
  const owned = save => names([...save.stash, ...save.pendingLoadout]).sort();
  const twoItems = () => {
    const save = builtSave({ apothecary: 3 });
    save.runHistory = [{}];
    save.stash = [{ ...sword('a'), name: 'A' }, { ...sword('b'), name: 'B' }];
    persistSaveData(save);
    return boot();
  };

  // 2026-12-25 re-review N1: boot read the queue before the restore, so queueing B destroyed A
  it('the restored loadout is live at boot, and queueing another item keeps both', () => {
    const game = twoItems();
    queueRow(game, 0);
    game.startNewRun();
    const next = boot();
    expect(next.saveData.pendingLoadout[0]?.name).toBe('A');
    queueRow(next, 1); // row 0 is A, already queued
    expect(owned(loadSaveData())).toEqual(['A', 'B']);
    expect(loadSaveData().pendingLoadout[0].name).toBe('B');
  });

  it('a run started right after a lost one still carries the loadout', () => {
    const game = twoItems();
    queueRow(game, 0);
    game.startNewRun();
    const next = boot();
    next.startNewRun();
    expect(names([...next.player.inventory, ...Object.values(next.player.equipment)].filter(Boolean))).toContain('A');
  });

  // 2026-12-25 re-review N2: the restore overwrote what was queued while the run was saved
  it.each([['room in the stash', 0], ['a full stash', 60]])('keeps an item and purchases queued while the run was saved: %s', (_label, filler) => {
    const game = twoItems();
    game.saveData.pendingRunPurchases = ['starting_potions'];
    queueRow(game, 0);
    game.startNewRun();
    saveRunState(game);
    const paused = boot();
    queueRow(paused, 0);
    paused.saveData.pendingRunPurchases = ['starting_sword'];
    for (let i = 0; i < filler; i++) paused.saveData.stash.push({ ...sword(`f${i}`), name: 'F' });
    persistSaveData(paused.saveData);
    expect(loadRunState(paused)).toBe(true);
    boot();
    for (const save of [loadSaveData(), boot().saveData]) {
      expect(owned(save).filter(n => n !== 'F')).toEqual(['A', 'B']);
      expect(save.pendingLoadout[0].name).toBe('A');
      expect([...save.pendingRunPurchases].sort()).toEqual(['starting_potions', 'starting_sword']);
      expect(save.stash.filter(i => i.name === 'F')).toHaveLength(filler);
    }
  });

  it('an item queued while saved stays queued when the run took none', () => {
    const game = twoItems();
    game.startNewRun();
    saveRunState(game);
    const paused = boot();
    queueRow(paused, 1);
    loadRunState(paused);
    const save = boot().saveData;
    expect(save.pendingLoadout[0].name).toBe('B');
    expect(owned(save)).toEqual(['A', 'B']);
  });

  // 2026-12-25 re-review N3: recall banked the loot, then a reload after the return refunded the prep as well
  it('a run that banked loot through a recall hands nothing back', () => {
    const game = twoItems();
    getTown(game.saveData).prep.brews = { bomb: 1 };
    queueRow(game, 0);
    game.startNewRun();
    game.map.entities = [game.player];
    game.player.inventory.push(createRecallDraught());
    game.runMaterials.timber = 40;
    const before = game.saveData.materials.timber;
    expect(useRecall(game)).toBe(true);
    expect(game.saveData.materials.timber).toBe(before + 40);
    expect(returnThroughPortal(game)).toBe(true);
    const save = boot().saveData;
    expect(getTown(save).prep.brews).toEqual({});
    expect(save.pendingLoadout).toEqual([]);
    expect(getTown(save).launch).toBeNull();
  });
});

describe('L5: brews that did not fit', () => {
  it('are refunded at settlement and the log says so', () => {
    const save = builtSave({ apothecary: 3 });
    getTown(save).prep.brews = { bomb: 8, speed: 8 };
    save.stash = [];
    const game = makeShellGame(save);
    startNewRun(game);
    game.player.inventory.push(...Array.from({ length: 12 }, (_, i) => sword(`full${i}`)));
    getTown(save).prep.brews = { bomb: 2 };
    const { stone } = save.materials;
    const essence = save.currency;
    const home = settleReturn(save, { rank: 1, floorsReached: 1, causeOfDeath: 'Rat' }, {});
    expect(home.refunded).toBe(2);
    expect(save.materials.stone).toBe(stone + 2 * BREW_DEFS.bomb.cost.stone);
    expect(save.currency).toBe(essence + 2 * BREW_DEFS.bomb.essence);
  });
});

describe('L6: Duff pays his share on town essence too', () => {
  // 2026-12-25 rules review: Cull paid 44 with or without the gift
  it('bounties and sales get +15%', () => {
    const pay = gift => {
      const save = builtSave({ barracks: 1, tavern: 1 });
      getTown(save).villagers.duff.gift = gift;
      getTown(save).prep.bounties = ['cull'];
      const report = settleReturn(save, { rank: 1, floorsReached: 3, causeOfDeath: 'Rat' }, { kills: 999 });
      return report.bounties[0].reward.essence;
    };
    expect(pay(true)).toBeGreaterThan(pay(false));
    const save = builtSave({ tavern: 1 });
    getTown(save).villagers.duff.gift = true;
    expect(withGiftEssence(save, 100)).toBe(115);
    expect(withGiftEssence(new SaveData(), 100)).toBe(100);
    expect(withGiftEssence(save, 0)).toBe(0);
  });
});

describe('M4: A Full House delivers its extra groups on deep floors', () => {
  const floor = (floorNumber, extra) => {
    const game = makeShellGame();
    game.treePassiveEffects = null;
    startNewRun(game);
    game.floorNumber = floorNumber;
    game.treePassiveEffects = { ...game.treePassiveEffects, extra_enemy_groups: extra };
    game.turnSystem = new TurnSystem();
    startFloor(game);
    return game;
  };
  const enemies = g => g.map.entities.filter(e => e.type === 'enemy');
  const inRoom = (r, e) => e.position.x >= r.x && e.position.x < r.x + r.width && e.position.y >= r.y && e.position.y < r.y + r.height;

  // 2026-12-25 rules review: floor 9 averaged 6.8 enemies without and 7.0 with the rumor
  it('adds enemies on floors 1 and 9, keeps the start room free and caps a room', () => {
    // seeded: on free random numbers the average crossed the limit in 6 of 40 runs, the true value is about 3 (2026-12-25)
    let state = 1;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    });
    for (const n of [1, 9]) {
      let plain = 0;
      let crowded = 0;
      for (let i = 0; i < 60; i++) {
        plain += enemies(floor(n, 0)).length;
        const g = floor(n, 3);
        crowded += enemies(g).length;
        const start = g.map.rooms.find(r => r.type === 'start');
        expect(enemies(g).filter(e => inRoom(start, e))).toHaveLength(0);
        for (const room of g.map.rooms.filter(r => r.type === 'standard')) {
          expect(enemies(g).filter(e => inRoom(room, e)).length).toBeLessThanOrEqual(8);
        }
      }
      // the true value on floor 9 is 3.1 and 60 floors measure it to about 0.4 (2026-12-25); the bug gave 0.2
      expect((crowded - plain) / 60).toBeGreaterThan(1.8);
    }
    vi.restoreAllMocks();
  });
});

describe('M6: level 3 tavern improves every rumor', () => {
  const fx = (rumor, level) => {
    const save = builtSave({ tavern: level });
    getTown(save).prep.rumor = rumor;
    return computeTownRunEffects(save);
  };
  // 2026-12-25 rules review: 1 extra echo x 1.25 rounded back to 1
  it.each(Object.keys(RUMOR_DEFS))('%s is better at level 3 than at level 2', rumor => {
    expect(JSON.stringify(fx(rumor, 3))).not.toBe(JSON.stringify(fx(rumor, 2)));
  });
  it('Something Is Calling adds a material bonus at level 3 only', () => {
    expect(fx('loud', 2).material_bonus).toBe(0);
    expect(fx('loud', 3).material_bonus).toBeGreaterThan(0);
    expect(fx('loud', 3).extra_echoes).toBe(1);
  });
});

describe('M5: every achievement bonus does something', () => {
  const unlocked = (...ids) => {
    const save = new SaveData();
    for (const id of ids) save.achievements[id] = { progress: 9999, unlocked: true, scoped: true };
    return save;
  };
  const start = (save, classKey = 'fighter') => {
    const game = makeShellGame(save);
    game.selectedClass = classKey;
    startNewRun(game);
    return game;
  };
  const bag = g => [...g.player.belt.filter(Boolean), ...g.player.inventory];

  it('class stats reach only their class', () => {
    expect(start(unlocked('arcane_mastery'), 'mage').player.stats.INT).toBe(start(new SaveData(), 'mage').player.stats.INT + 1);
    expect(start(unlocked('arcane_mastery'), 'fighter').player.stats.INT).toBe(start(new SaveData()).player.stats.INT);
    expect(start(unlocked('ironclad')).player.stats.CON).toBe(start(new SaveData()).player.stats.CON + 1);
  });

  it('an INT bonus once given to every class is taken back once', () => {
    const save = new SaveData();
    save.permanentStats.INT = 1;
    save.achievements.arcane_mastery = { progress: 1000, unlocked: true };
    persistSaveData(save);
    const loaded = loadSaveData();
    expect(loaded.permanentStats.INT).toBe(0);
    persistSaveData(loaded);
    expect(loadSaveData().permanentStats.INT).toBe(0);
  });

  it('sharpshooter adds archer crit, rat slayer adds damage on floors 1 and 2 only', () => {
    const crit = (save, c) => start(save, c).treePassiveEffects.crit_bonus;
    expect(crit(unlocked('sharpshooter'), 'archer')).toBe(crit(new SaveData(), 'archer') + 2);
    expect(crit(unlocked('sharpshooter'), 'fighter')).toBe(crit(new SaveData(), 'fighter'));
    const hit = (save, floorNumber) => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      const game = makeRunGame();
      game.saveData = save;
      game.floorNumber = floorNumber;
      const enemy = addEnemy(game, 4, 4, { maxHp: 1000, hp: 1000 });
      const out = resolveCombat(game, game.player, enemy, { baseDamage: 100, damageType: 'melee' });
      vi.restoreAllMocks();
      return out.damage;
    };
    expect(hit(unlocked('rat_slayer'), 2)).toBeGreaterThan(hit(new SaveData(), 2));
    expect(hit(unlocked('rat_slayer'), 3)).toBe(hit(new SaveData(), 3));
  });

  it('descent packs a mapping scroll, deep dweller lends a rare item', () => {
    expect(bag(start(new SaveData())).some(i => i.effect === 'reveal_map')).toBe(false);
    expect(bag(start(unlocked('descent'))).some(i => i.effect === 'reveal_map')).toBe(true);
    const game = start(unlocked('deep_dweller'));
    const all = [...bag(game), ...Object.values(game.player.equipment).filter(Boolean)];
    expect(all.filter(i => i.rarity === 'rare' && i.waypoint)).toHaveLength(1);
  });

  it('vanquisher widens the market and the supply shop, collector adds a stash slot', () => {
    const wares = save => { const s = builtSave({ market: 1 }); s.achievements = save.achievements; return rollMarketStock(s, () => 0.5).length; };
    expect(wares(unlocked('vanquisher'))).toBe(wares(new SaveData()) + 1);
    const shop = save => { const h = new HubShop(); h.generate([], save); return h.items.length; };
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(shop(unlocked('vanquisher'))).toBe(shop(new SaveData()) + 2);
    vi.restoreAllMocks();
    for (const [save, limit] of [[new SaveData(), 30], [unlocked('collector'), 31]]) {
      for (let i = 0; i < 40; i++) save.addToStash(sword(`s${i}`));
      expect(save.stash).toHaveLength(limit);
    }
  });

  // 2026-12-25 rules review: nothing in src ever read ironclad or its condition
  it.each([[0, true], [49, true], [50, false]])('ironclad after %i damage', (taken, earned) => {
    const game = start(new SaveData());
    game.player.takeDamage(taken);
    game.floorNumber = 4;
    syncMilestoneAchievements(game);
    expect(!!game.saveData.achievements.ironclad?.unlocked).toBe(earned);
  });

  it('ironclad needs a fighter who started on floor 1, and damage survives save and quit', () => {
    const archer = start(new SaveData(), 'archer');
    archer.floorNumber = 4;
    syncMilestoneAchievements(archer);
    const deep = start(new SaveData());
    deep.floorNumber = 4;
    deep.runSummary.startFloor = 4;
    syncMilestoneAchievements(deep);
    for (const g of [archer, deep]) expect(g.saveData.achievements.ironclad?.unlocked).toBeFalsy();
    const game = start(new SaveData());
    game.player.takeDamage(60);
    saveRunState(game);
    loadRunState(game);
    expect(game.player.damageTaken).toBe(60);
  });
});

describe('shop perks and the Warlord capstone', () => {
  const bought = perk => {
    const save = new SaveData();
    save.currency = 1000;
    const shop = new HubShop();
    shop.items = SHOP_ITEMS.filter(i => i.perkId === perk);
    expect(shop.purchase(save, shop.items[0].id)).toBe(true);
    const game = makeShellGame(save);
    startNewRun(game);
    return game;
  };

  it('potion_boost heals 20% more', () => {
    const game = bought('potion_boost');
    game.player.maxHp = 100;
    game.player.hp = 10;
    applyConsumable(game, { effect: 'heal', magnitude: 0.25 });
    expect(game.player.hp).toBe(40);
  });

  it('show_traps marks every trap on the minimap', () => {
    for (let n = 0; n < 20; n++) {
      const { map } = bought('show_traps');
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) if (map.getTile(x, y) === TILE.TRAP) expect(map.isExplored(x, y)).toBe(true);
      }
    }
  });

  // 2026-12-25 rules review: the capstone only buffed companions that do not exist
  it('Warlord raises damage and max HP, stacking with other skills', () => {
    const none = resolvePassiveEffects('fighter', {});
    const lord = resolvePassiveEffects('fighter', { fighter_warlord: 1 });
    expect(lord.melee_damage_mult).toBeCloseTo(none.melee_damage_mult * 1.1);
    expect(lord.max_hp_mult).toBeCloseTo(1.1);
    expect(getClassSkillTree('fighter').find(n => n.id === 'fighter_warlord').description).not.toMatch(/companion/i);
  });
});

describe('L7: no market trade beats feeding the beacon directly', () => {
  // 2026-12-25 rules review: at 2 to 1, 2 timber (2 fuel) bought 1 crystal (4 fuel)
  it.each([1, 2, 3])('market level %i, every material pair', level => {
    const rate = getTradeRate(builtSave({ market: level }));
    for (const from of MATERIALS) {
      for (const to of MATERIALS.filter(m => m !== from && m !== 'aether')) {
        expect(BEACON_MATERIAL_VALUE[to]).toBeLessThanOrEqual(rate * BEACON_MATERIAL_VALUE[from]);
      }
    }
  });
});

describe('L8: pre-town saves', () => {
  const old = history => {
    const data = JSON.parse(new SaveData().serialize());
    delete data.town;
    data.runHistory = history;
    store.set('diegeist.save.v1', JSON.stringify(data));
    return loadSaveData();
  };
  const draughts = game => [...game.player.belt, ...game.player.inventory].filter(i => i?.effect === 'recall').length;

  it('seeds the deepest floor and owes one draught, once', () => {
    const save = old([{ floorsReached: 3 }, { floorsReached: 8 }, { floorsReached: 'x' }, null]);
    expect(getTown(save).deeds.deepest).toBe(8);
    const first = makeShellGame(save);
    startNewRun(first);
    expect(draughts(first)).toBe(1);
    removeRunSnapshot();
    const second = makeShellGame(save);
    startNewRun(second);
    expect(draughts(second)).toBe(0);
  });

  it('empty history and town-era saves are untouched', () => {
    expect(getTown(old([])).deeds.deepest).toBe(0);
    const save = new SaveData();
    save.addRunHistory({ floorsReached: 9 });
    persistSaveData(save);
    expect(getTown(loadSaveData()).deeds.deepest).toBe(0);
  });
});

describe('L9: damaged fields load as clean defaults', () => {
  const load = patch => {
    const save = new SaveData();
    save.currency = 77;
    save.materials.stone = 5;
    save.stash = [sword('keep')];
    store.set('diegeist.save.v1', JSON.stringify({ ...JSON.parse(save.serialize()), ...patch }));
    return loadSaveData();
  };
  const junk = [null, 'x', 5, true, [null, 'x'], {}];
  const fields = ['runHistory', 'stash', 'materials', 'achievements', 'shopPurchases', 'pendingRunPurchases', 'permanentStats', 'permanentPerks', 'settings', 'pendingLoadoutItem', 'pendingLoadout', 'runCarryover', 'classXP', 'classLevels', 'skillPoints', 'skillInvestments', 'currency', 'town'];

  // 2026-12-25 rules review: runHistory null threw on every new run
  it.each(fields)('%s: a run still starts and ends, the rest survives', field => {
    for (const bad of junk) {
      const save = load({ [field]: bad });
      if (field !== 'currency') expect(save.currency).toBe(77);
      if (field !== 'materials') expect(save.materials.stone).toBe(5);
      if (field !== 'stash') expect(save.stash.map(i => i.id)).toEqual(['keep']);
      removeRunSnapshot();
      const game = makeShellGame(save);
      startNewRun(game);
      finalizeRun(game, 'Rat');
      expect(Array.isArray(save.runHistory)).toBe(true);
      expect(Number.isFinite(save.currency)).toBe(true);
    }
  });

  it('a string material count does not turn into text', () => {
    const save = load({ materials: { stone: '5', timber: 'x', iron: -3 } });
    expect(save.materials).toMatchObject({ stone: 5, timber: 0, iron: 0, crystal: 0, aether: 0 });
  });
});

describe('L10: villagers only stand where they can be reached', () => {
  it('skips a pocket closed off by decor', () => {
    const save = builtSave({});
    rescueVillager(save, 'lena');
    const camp = getCampPos('lena');
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) getTown(save).decor.push({ type: 'fence', x: camp.x + dx, y: camp.y + dy });
      }
    }
    const game = makeShellGame(save);
    game.townPlayerPos = { x: 1, y: 1 };
    game.townMap = buildTownMap(getTown(save));
    syncTownVillagers(game);
    const v = game.townVillagers.find(o => o.id === 'lena');
    expect(floodTown(game.townMap, SHELTER_ENTRANCE_POS).has(`${v.x},${v.y}`)).toBe(true);
  });
});

describe('economy rulings', () => {
  // 2026-12-25 economy review: a floors 1 to 3 player met only four villagers
  it('echo pools match where each building says its villager is from', () => {
    const seen = [];
    for (const [biome, pool] of Object.entries(ECHO_POOLS)) {
      for (const id of pool.villagers || []) {
        seen.push(id);
        expect(BUILDING_DEFS[VILLAGER_DEFS[id].building].biome).toBe(biome);
      }
    }
    expect(seen.sort()).toEqual(Object.keys(VILLAGER_DEFS).sort());
    expect(ECHO_POOLS.wilds.villagers).toContain('grist');
    expect(ECHO_POOLS.cave.villagers).toContain('thessa');
  });

  it('the upper floors give a little stone and iron from the first rank', () => {
    const drop = (biome, roll) => rollMaterialDrop(biome, 1, { forceRoll: 0, forceQtyRoll: 0, forceSecondaryRoll: roll }).type;
    expect(drop('wilds', 0)).toBe('stone');
    expect(drop('wilds', SCRAP_CHANCE.wilds.stone)).toBe('iron');
    expect(drop('wilds', SCRAP_CHANCE.wilds.stone + SCRAP_CHANCE.wilds.iron)).toBe('timber');
    expect(drop('cave', 0.99)).toBe('stone');
    expect(drop('dungeon', 0.2)).toBe('iron');
  });

  it('a first building fits one short run', () => {
    expect(BUILDING_DEFS.farm.costs[0].timber).toBeLessThanOrEqual(6);
  });

  it('the beacon takes essence at 10 a point and leaves the change', () => {
    const save = builtSave({});
    save.currency = 37;
    const out = feedBeacon(save, 'essence', 25);
    expect(out.ok).toBe(true);
    expect(save.currency).toBe(17);
    expect(getTown(save).beacon.progress).toBe(2);
  });

  it.each([0, 9, -10, 10.5, NaN, Infinity, '10', null, 40])('refuses essence amount %s and changes nothing', amount => {
    const save = builtSave({});
    save.currency = 37;
    const before = save.serialize();
    expect(feedBeacon(save, 'essence', amount).ok).toBe(false);
    expect(save.serialize()).toBe(before);
  });
});

describe('floor clear scrap on the upper floors', () => {
  it('floors 1 to 3 clear with stone and iron on top, other biomes do not', () => {
    expect(getFloorClearScrap('wilds').stone).toBeGreaterThan(0);
    expect(getFloorClearScrap('wilds').iron).toBeGreaterThan(0);
    for (const biome of ['cave', 'dungeon', 'eldritch', undefined]) expect(getFloorClearScrap(biome)).toEqual({});
    const game = makeShellGame();
    startNewRun(game);
    const { stone, iron } = game.runMaterials;
    game.map.entities.length = 0;
    game.map.setTile(game.player.position.x, game.player.position.y, TILE.STAIRS_DOWN);
    expect(handleFloorTransition(game)).toBe(true);
    expect(game.runMaterials.stone).toBe(stone + getFloorClearScrap('wilds').stone);
    expect(game.runMaterials.iron).toBe(iron + getFloorClearScrap('wilds').iron);
  });
});

describe('wishes raise the output of all ten buildings', () => {
  // 2026-12-25 rules review: forge, apothecary, library and market ignored the multiplier
  it.each(Object.keys(BUILDING_DEFS))('%s states what a wish does', type => {
    expect(WISH_OUTPUT_TEXT[type] || ['farm', 'mine', 'watchtower'].includes(type)).toBeTruthy();
  });
  it('the multiplier changes price or strength for forge, apothecary, library and market', () => {
    const at = m => {
      const save = builtSave({ forge: 3, apothecary: 3, library: 3, market: 3 });
      getTown(save).tomes = { known: ['keen_eye'], slotted: ['keen_eye'] };
      return {
        essence: getTemperCost(save, sword('s'), m).essence,
        ascend: getAscendCost(save, sword('s'), m).essence,
        heal: computeTownRunEffects(save, { apothecary: m }).potion_healing_bonus,
        crit: computeTownRunEffects(save, { library: m }).crit_bonus,
        price: rollMarketStock(save, () => 0.5, m)[0].price,
      };
    };
    const none = at(1);
    const all = at(1.3);
    expect(all.essence).toBeLessThan(none.essence);
    expect(all.ascend).toBeLessThan(none.ascend);
    expect(all.price).toBeLessThan(none.price);
    expect(all.heal).toBeCloseTo(none.heal + 0.3);
    expect(all.crit).toBeCloseTo(none.crit * 1.3);
  });
});

describe('start menu text', () => {
  // 2026-12-25: "Affinity: INT, WIS <em-dash> full magic and resist scaling" ran off a 390 px screen
  it.each(Object.values(PLAYER_CLASSES))('$name affinity line is short and has no long dash', def => {
    expect(`Affinity: ${def.affinity}`.length).toBeLessThanOrEqual(40);
    expect(JSON.stringify(def)).not.toContain('\u2014');
  });
});

describe('the wish hint', () => {
  // seen in the 2026-12-25 real-play check: a 100% town still said to ask Lena about home
  it('is not offered once every wish has been granted', () => {
    const save = builtSave({ farm: 1 });
    markTownHint(save, 'build');
    expect(getTownHint(save)?.id).toBe('wish');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    for (const wish of VILLAGER_DEFS.lena.wishes) if (wish.check.kind === 'deed') setDeedMax(save, wish.check.stat, wish.check.count);
    getTown(save).decor.push({ type: 'well', x: 19, y: 9 });
    getTown(save).buildings.find(b => b.type === 'farm').x = 16;
    getTown(save).buildings.find(b => b.type === 'farm').y = 9;
    expect(getVillagerStatus(save, 'lena').metCount).toBe(3);
    expect(getTownHint(save)).toBe(null);
    vi.restoreAllMocks();
  });
});
