import { describe, it, expect, beforeEach } from 'vitest';
import { stubStorage, makeShellGame } from './run-helpers.js';
import {
  initTownFields, enterTownScene, updateTown, buildTownQueue, pickTownTarget, stepTownVillagers,
  talkToVillager, startTownBuild, setTownGhost, confirmTownBuild, cancelTownBuild, townEnclosureReason,
  consumeTownSignals, reconcilePortal, travelToTownTarget, tapTown, getTownShown,
} from '../src/town-controller.js';
import { SaveData, persistSaveData, loadSaveData } from '../src/progression.js';
import { getTown, rescueVillager, placeBuilding, placeDecor, getDoorstep, normalizeTownState } from '../src/town-state.js';
import { buildTownMap, SHELTER_ENTRANCE_POS, BEACON_POS, GATE_POS, BRIDGE_TILES } from '../src/town.js';
import { startNewRun, saveRunState, readRunSnapshot, hasSavedRun } from '../src/game-save.js';
import { settleReturn, getTownIncome } from '../src/town-services.js';
import { findPath } from '../src/pathfinding.js';

let clock = 0;
beforeEach(() => { stubStorage(); clock = 1000; });

function richSave() {
  const save = new SaveData();
  for (const k of Object.keys(save.materials)) save.materials[k] = 500;
  return save;
}

function townGame(save = richSave()) {
  const game = makeShellGame(save);
  game.input = { getHeldDirection: () => null, hasTouch: false };
  game.getNowMs = () => clock;
  game.syncCameraViewport = () => {};
  game.refreshHubShop = () => {};
  game.enterTown = function (notice) { enterTownScene(this, notice); };
  initTownFields(game);
  return game;
}

function entered(save) {
  const game = townGame(save);
  enterTownScene(game);
  game.townQueue = [];
  game.townPanel = null;
  return game;
}

const tick = (game, action = null, ms = 200) => { clock += ms; updateTown(game, action); };
const press = (game, type, extra) => tick(game, { type, ...extra });
const snap = (save) => JSON.stringify(save.town) + JSON.stringify(save.materials);

describe('buildTownQueue', () => {
  it('a brand new save gets only the introduction, once', () => {
    const save = new SaveData();
    expect(buildTownQueue(save)).toEqual([{ kind: 'intro' }]);
    getTownShown(save).intro = true;
    expect(buildTownQueue(save)).toEqual([]);
  });
  it('an old save with runs and no town gets nothing, not a broken homecoming', () => {
    const save = new SaveData();
    save.runHistory.push({ floorsReached: 3 });
    expect(buildTownQueue(save)).toEqual([]);
  });
  it('orders arrivals, homecoming, gifts, then milestones', () => {
    const save = richSave();
    save.runHistory.push({});
    rescueVillager(save, 'lena');
    rescueVillager(save, 'kael');
    const town = getTown(save);
    town.villagers.kael.met = true;
    town.villagers.kael.gift = true;
    town.homecoming = { floors: 1 };
    expect(buildTownQueue(save).map(q => `${q.kind}:${q.id || ''}`)).toEqual(['arrival:lena', 'homecoming:', 'gift:kael']);
  });
  it('markers survive a reload through normalize, and garbage markers are dropped', () => {
    const town = normalizeTownState({ shown: { intro: true, milestones: [25, 'x', 25, 999] } });
    expect(town.shown).toEqual({ intro: true, milestones: [25] });
    for (const bad of [null, 5, 'no', [], { milestones: 'no' }]) {
      expect(normalizeTownState({ shown: bad }).shown.milestones).toEqual([]);
    }
  });
  it('closing a queued scene skips it for good', () => {
    const save = richSave();
    save.runHistory.push({});
    rescueVillager(save, 'lena');
    const game = townGame(save);
    enterTownScene(game);
    tick(game);
    expect(game.townPanel.id).toBe('dialogue');
    press(game, 'close');
    expect(game.townPanel).toBeNull();
    enterTownScene(game);
    expect(game.townQueue).toEqual([]);
  });
});

describe('pickTownTarget', () => {
  const map = buildTownMap();
  const at = (pos, extra = {}) => pickTownTarget({ pos, map, ...extra });
  it('returns null in open ground and with nothing to pick from', () => {
    expect(at({ x: 10, y: 9 })).toBeNull();
    expect(pickTownTarget({ pos: null, map })).toBeNull();
    expect(at({ x: 10, y: 9 }, { villagers: [], buildings: [] })).toBeNull();
  });
  it('finds the fixtures', () => {
    expect(at(SHELTER_ENTRANCE_POS).kind).toBe('shelter');
    expect(at(GATE_POS).kind).toBe('gate');
    expect(at({ x: GATE_POS.x, y: GATE_POS.y + 1 }).kind).toBe('gate');
    expect(at({ x: GATE_POS.x, y: GATE_POS.y + 2 })).toBeNull();
    expect(at({ x: BEACON_POS.x, y: BEACON_POS.y + 1 }).kind).toBe('beacon');
    const bank = { x: BRIDGE_TILES[0].x - 1, y: BRIDGE_TILES[0].y };
    expect(at(bank).kind).toBe('bridge');
    expect(at(bank, { bridgeRepaired: true })).toBeNull();
  });
  it('a doorstep wins over a villager beside it, and the nearest villager wins otherwise', () => {
    const forge = { type: 'forge', x: 5, y: 9 };
    const door = getDoorstep(forge);
    const villagers = [{ id: 'kael', x: door.x + 1, y: door.y }, { id: 'lena', x: door.x, y: door.y }, { id: 'nobody', x: door.x, y: door.y }];
    expect(at(door, { villagers, buildings: [forge] })).toMatchObject({ kind: 'building', type: 'forge' });
    expect(at(door, { villagers }).id).toBe('lena');
    expect(at({ x: door.x + 3, y: door.y }, { villagers })).toBeNull();
  });
});

describe('walking and talking', () => {
  it('a single key press steps one tile even if no key is held', () => {
    const game = entered();
    const before = { ...game.townPlayerPos };
    press(game, 'move', { dx: 0, dy: 1 });
    expect(game.townPlayerPos).toEqual({ x: before.x, y: before.y + 1 });
    press(game, 'attack', { dx: 0, dy: -1 });
    expect(game.townPlayerPos).toEqual(before);
  });
  it('b opens the build panel and escape closes it without leaving town', () => {
    const game = entered();
    press(game, 'build');
    expect(game.townPanel.id).toBe('build');
    press(game, 'close');
    expect(game.townPanel).toBeNull();
    expect(game.state).toBe('town');
  });
  it('walks to a building and opens its panel', () => {
    const save = richSave();
    rescueVillager(save, 'kael');
    expect(placeBuilding(save, 'forge', 8, 12).ok).toBe(true);
    const game = entered(save);
    expect(travelToTownTarget(game, { kind: 'building', type: 'forge' })).toBe(true);
    for (let i = 0; i < 40 && !game.townPanel; i++) tick(game);
    expect(game.townPanel.id).toBe('forge');
    expect(game.townPlayerPos).toEqual(getDoorstep(getTown(save).buildings[0]));
  });
  it('an unknown or unbuilt target goes nowhere', () => {
    const game = entered();
    expect(travelToTownTarget(game, { kind: 'building', type: 'forge' })).toBe(false);
    expect(travelToTownTarget(game, { kind: 'villager', id: 'lena' })).toBe(false);
    expect(travelToTownTarget(game, { kind: 'nothing' })).toBe(false);
  });
  it('talking marks the line, offers choices and services only when housed', () => {
    const save = richSave();
    rescueVillager(save, 'lena');
    const game = entered(save);
    talkToVillager(game, 'lena');
    expect(game.townPanel.args.choices.map(c => c.label)).toEqual(['Ask about home', 'Leave']);
    press(game, 'close');
    expect(getTown(save).villagers.lena.met).toBe(true);
    expect(game.townPanel.choosing).toBe(true);
    press(game, 'inventoryConfirm');
    expect(getTown(save).villagers.lena.revealed).toHaveLength(1);
    expect(game.townPanel.id).toBe('dialogue');
    expect(placeBuilding(save, 'farm', 5, 9).ok).toBe(true);
    talkToVillager(game, 'lena');
    expect(game.townPanel.args.choices.map(c => c.label)).toContain('Services');
  });
  it('talking to a villager who is not there does nothing', () => {
    const game = entered();
    expect(talkToVillager(game, 'lena')).toBe(false);
    expect(talkToVillager(game, 'zzz')).toBe(false);
    expect(game.townPanel).toBeNull();
  });
});

describe('villagers', () => {
  it('never stand on doors, the player, each other, or stray more than 3 tiles', () => {
    const save = richSave();
    for (const id of ['lena', 'kael', 'wren', 'mira']) rescueVillager(save, id);
    placeBuilding(save, 'forge', 8, 12);
    const game = entered(save);
    let seed = 7;
    const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let moved = 0;
    for (let i = 0; i < 2000; i++) {
      clock += 500;
      const before = game.townVillagers.map(v => `${v.x},${v.y}`).join();
      stepTownVillagers(game, clock, rng);
      if (before !== game.townVillagers.map(v => `${v.x},${v.y}`).join()) moved++;
      const keys = game.townVillagers.map(v => `${v.x},${v.y}`);
      expect(new Set(keys).size).toBe(keys.length);
      for (const v of game.townVillagers) {
        expect(game.townMap.isWalkable(v.x, v.y)).toBe(true);
        expect([v.x, v.y]).not.toEqual([game.townPlayerPos.x, game.townPlayerPos.y]);
        expect([v.x, v.y]).not.toEqual([getDoorstep(getTown(save).buildings[0]).x, getDoorstep(getTown(save).buildings[0]).y]);
        expect(Math.max(Math.abs(v.x - v.home.x), Math.abs(v.y - v.home.y))).toBeLessThanOrEqual(3);
        expect(Math.abs(v.px - v.x) + Math.abs(v.py - v.y)).toBeLessThanOrEqual(2);
      }
    }
    expect(moved).toBeGreaterThan(20);
  });
  it('handles an empty town and a clock that goes backwards', () => {
    const game = entered();
    expect(() => { stepTownVillagers(game, 5000); stepTownVillagers(game, 0); }).not.toThrow();
  });
});

describe('build mode', () => {
  const build = (game, buildingType) => startTownBuild(game, { type: 'build', kind: 'building', buildingType });

  it('refuses unknown intents without changing anything', () => {
    const game = entered();
    for (const intent of [{ type: 'build' }, { type: 'build', kind: 'building', buildingType: 'castle' }, { type: 'build', kind: 'decor', decorType: '__proto__x' }, { type: 'move', buildingId: 'nope' }, { type: 'x' }]) {
      expect(startTownBuild(game, intent)).toBe(false);
    }
    expect(game.townBuild).toBeNull();
  });
  it('starts on a valid spot, places, and leaves build mode', () => {
    const save = richSave();
    rescueVillager(save, 'duff');
    const game = entered(save);
    expect(build(game, 'tavern')).toBe(true);
    expect(game.townBuild.ghost.ok).toBe(true);
    expect(confirmTownBuild(game)).toBe(true);
    expect(game.townBuild).toBeNull();
    expect(getTown(save).buildings.map(b => b.type)).toEqual(['tavern']);
    expect(getTown(save).offers.rumors.length).toBeGreaterThan(0);
    expect(loadSaveData().town.buildings).toHaveLength(1);
    expect(game.townVillagers.map(v => v.id)).toEqual(['duff']);
  });
  it('a refused spot changes nothing and keeps the reason', () => {
    const save = richSave();
    rescueVillager(save, 'kael');
    const game = entered(save);
    build(game, 'forge');
    setTownGhost(game, -50, 999);
    const before = snap(save);
    expect(confirmTownBuild(game)).toBe(false);
    expect(game.townBuild.message).toBeTruthy();
    expect(snap(save)).toBe(before);
    cancelTownBuild(game);
    expect(confirmTownBuild(game)).toBe(false);
  });
  it('never builds or paints over the player', () => {
    const save = richSave();
    rescueVillager(save, 'kael');
    const game = entered(save);
    game.townPlayerPos = { x: 9, y: 9 };
    build(game, 'forge');
    setTownGhost(game, 8, 8);
    expect(game.townBuild.ghost.ok).toBe(false);
    startTownBuild(game, { type: 'build', kind: 'decor', decorType: 'tree' });
    setTownGhost(game, 9, 9);
    const before = snap(save);
    expect(confirmTownBuild(game)).toBe(false);
    expect(snap(save)).toBe(before);
  });
  it('refuses decor that would fence the player into a pocket', () => {
    const save = richSave();
    const game = entered(save);
    game.townPlayerPos = { x: 9, y: 9 };
    for (const [x, y] of [[8, 9], [10, 9], [9, 8]]) expect(placeDecor(save, 'tree', x, y).ok).toBe(true);
    startTownBuild(game, { type: 'build', kind: 'decor', decorType: 'tree' });
    setTownGhost(game, 9, 10);
    expect(game.townBuild.ghost).toMatchObject({ ok: false, reason: 'That would shut you in.' });
    const before = snap(save);
    expect(confirmTownBuild(game)).toBe(false);
    expect(snap(save)).toBe(before);
    expect(townEnclosureReason(getTown(save), { x: 9, y: 9 })).toBeNull();
  });
  it('decor stays active for painting, and remove refunds', () => {
    const save = richSave();
    const game = entered(save);
    startTownBuild(game, { type: 'build', kind: 'decor', decorType: 'tree' });
    for (const x of [8, 9, 10]) { setTownGhost(game, x, 9); expect(confirmTownBuild(game)).toBe(true); }
    expect(getTown(save).decor).toHaveLength(3);
    expect(game.townBuild.ghost.ok).toBe(false);
    startTownBuild(game, { type: 'removeDecor' });
    expect(game.townBuild.ghost.ok).toBe(true);
    expect(confirmTownBuild(game)).toBe(true);
    expect(getTown(save).decor).toHaveLength(2);
    expect(save.materials.timber).toBe(498);
  });
  it('moves a building for free and arrows move the ghost', () => {
    const save = richSave();
    rescueVillager(save, 'kael');
    const forge = placeBuilding(save, 'forge', 8, 12).building;
    const game = entered(save);
    const timber = save.materials.timber;
    startTownBuild(game, { type: 'move', buildingId: forge.id });
    expect(game.townBuild.ghost).toMatchObject({ x: 8, y: 12, ok: true });
    press(game, 'move', { dx: -1, dy: 0 });
    expect(game.townBuild.ghost.x).toBe(7);
    press(game, 'inventoryConfirm');
    expect(getTown(save).buildings[0]).toMatchObject({ x: 7, y: 12 });
    expect(save.materials.timber).toBe(timber);
  });
  it('taps aim the ghost, a tap on the outline confirms, and no panel leaks taps', () => {
    const game = entered();
    startTownBuild(game, { type: 'build', kind: 'decor', decorType: 'tree' });
    game.camera.centerOn(12, 9, 32, 32);
    const point = (x, y) => { const p = game.camera.tileToScreen(x, y); return [p.sx + 2, p.sy + 2]; };
    expect(tapTown(game, ...point(10, 9))).toEqual({ type: 'townTravel' });
    expect(game.townBuild.ghost).toMatchObject({ x: 10, y: 9 });
    expect(tapTown(game, ...point(10, 9))).toEqual({ type: 'inventoryConfirm' });
    game.townPanel = { id: 'ledger' };
    expect(tapTown(game, ...point(11, 9))).toBeNull();
  });
});

describe('taps where figures and buildings overlap', () => {
  // 2026-12-25 phone playtest: Sable stood in front of the Shrine and Sable's head
  // covered one of its tiles, so tapping the Shrine started a conversation.
  const setup = () => {
    const save = richSave();
    rescueVillager(save, 'kael');
    expect(placeBuilding(save, 'forge', 8, 12).ok).toBe(true);
    const game = entered(save);
    const forge = getTown(save).buildings[0];
    const at = (x, y) => {
      const p = game.camera.tileToScreen(x, y);
      return [p.sx + game.camera.tileSize / 2, p.sy + game.camera.tileSize / 2];
    };
    const aim = (x, y) => { game.townTravel = null; game.townPanel = null; tapTown(game, ...at(x, y)); return game.townTravel?.then ?? null; };
    return { game, forge, door: getDoorstep(forge), aim, kael: game.townVillagers.find(v => v.id === 'kael') };
  };
  it('a building tile wins over the head of a villager standing below it', () => {
    const { forge, door, aim, kael } = setup();
    const x = door.x === forge.x ? forge.x + 1 : forge.x;
    Object.assign(kael, { x, y: door.y });
    expect(aim(x, door.y - 1)).toEqual({ kind: 'building', type: 'forge' });
    expect(aim(x, door.y)).toEqual({ kind: 'villager', id: 'kael' });
  });
  it('a doorstep and the shelter win over a head too', () => {
    const { door, aim, kael } = setup();
    Object.assign(kael, { x: door.x, y: door.y + 1 });
    expect(aim(door.x, door.y)).toEqual({ kind: 'building', type: 'forge' });
    Object.assign(kael, { x: SHELTER_ENTRANCE_POS.x, y: SHELTER_ENTRANCE_POS.y + 1 });
    expect(aim(SHELTER_ENTRANCE_POS.x, SHELTER_ENTRANCE_POS.y)).toEqual({ kind: 'shelter' });
  });
  it('a head over open ground still counts as the villager, and wins over a roof', () => {
    const { forge, aim, kael } = setup();
    Object.assign(kael, { x: 13, y: 19 });
    expect(aim(13, 18)).toEqual({ kind: 'villager', id: 'kael' });
    Object.assign(kael, { x: forge.x, y: forge.y - 1 });
    expect(aim(forge.x, forge.y - 1)).toEqual({ kind: 'villager', id: 'kael' });
  });
});

describe('signals and the gate', () => {
  it('a dirty flag saves the queued loadout', () => {
    const game = entered();
    game.saveData.pendingLoadout = [{ id: 'kept', name: 'Kept', slot: 'head' }];
    game.townDirty = true;
    consumeTownSignals(game);
    expect(loadSaveData().pendingLoadout.map(i => i.id)).toEqual(['kept']);
    expect(game.townDirty).toBe(false);
  });
  it('hub intents go to their screens and ignore unknown ones', () => {
    const game = entered();
    for (const screen of ['hubStash', 'hubShop', 'skillTree', 'hubAchievements', 'startMenu']) {
      game.state = 'town';
      game.townIntent = { type: 'hub', screen };
      consumeTownSignals(game);
      expect(game.state).toBe(screen);
    }
    game.state = 'town';
    game.townIntent = { type: 'hub', screen: 'playing' };
    consumeTownSignals(game);
    expect(game.state).toBe('town');
  });
  it('descending starts a run at the chosen floor', () => {
    const game = entered();
    game.townIntent = { type: 'descend', floor: 1, rank: 7 };
    consumeTownSignals(game);
    expect(game.state).toBe('playing');
    expect(game.currentRank).toBe(1);
    expect(game.runSummary.startFloor).toBe(1);
  });
  // 2026-12-25: a save-and-quit run stayed resumable after a new run was started
  it('starting a new run discards the saved one', () => {
    const game = entered();
    startNewRun(game);
    saveRunState(game);
    expect(hasSavedRun()).toBe(true);
    startNewRun(game);
    expect(hasSavedRun()).toBe(false);
  });
});

describe('portal reload', () => {
  it('trusts the snapshot over the flag, both ways', () => {
    const save = richSave();
    getTown(save).portal = true;
    expect(reconcilePortal(save)).toBe(false);
    expect(getTown(save).portal).toBe(false);
    const game = entered(save);
    startNewRun(game);
    saveRunState(game, { portal: true });
    expect(reconcilePortal(save)).toBe(true);
    expect(getTown(save).portal).toBe(true);
    persistSaveData(save);
    expect(loadSaveData().town.portal).toBe(true);
  });
  it('entering town with a portal keeps the snapshot and lists carried gear', () => {
    const save = richSave();
    const game = entered(save);
    startNewRun(game);
    saveRunState(game, { portal: true });
    reconcilePortal(save);
    const stored = JSON.stringify(readRunSnapshot().player);
    enterTownScene(game);
    expect(game.townCarried.length).toBeGreaterThan(0);
    game.townDirty = true;
    consumeTownSignals(game);
    expect(JSON.stringify(readRunSnapshot().player.equipment)).toBe(JSON.stringify(JSON.parse(stored).equipment));
  });
  it('a damaged snapshot reads as no portal', () => {
    const save = richSave();
    getTown(save).portal = true;
    localStorage.setItem('diegeist.run.v1', '{nope');
    expect(reconcilePortal(save)).toBe(false);
  });
});

describe('income and the last return', () => {
  const settle = (startFloor, floorsReached) => {
    const save = richSave();
    rescueVillager(save, 'grist');
    placeBuilding(save, 'mine', 8, 12);
    const before = save.materials.stone;
    const report = settleReturn(save, { startFloor, floorsReached, causeOfDeath: 'Rat', enemiesKilled: 1 }, {});
    return { save, report, stone: save.materials.stone - before };
  };
  // 2026-12-25: starting at floor 4 or 7 and abandoning at once earned full income
  it('counts only floors walked in this run', () => {
    const one = settle(1, 1).stone;
    for (const start of [4, 7]) expect(settle(start, start).stone).toBe(one);
    expect(settle(4, 6).stone).toBe(settle(1, 3).stone);
  });
  it('a floor 1 run earns what it always did, with or without a recorded start', () => {
    for (const floors of [1, 2, 3, 10]) {
      const { save, stone } = settle(1, floors);
      expect(stone).toBe(getTownIncome(save, floors).stone);
      expect(settle(undefined, floors).stone).toBe(stone);
    }
  });
  it('garbage start floors never add income', () => {
    for (const bad of [null, NaN, -5, 0, 'x']) expect(settle(bad, 1).stone).toBe(settle(1, 1).stone);
    expect(settle(9, 1).stone).toBeLessThanOrEqual(settle(1, 1).stone);
  });
  it('records what villagers react to, through a reload', () => {
    const { save } = settle(1, 5);
    expect(getTown(save).lastReturn).toEqual({ cause: 'Rat', bosses: 0, newDeepest: true });
    persistSaveData(save);
    expect(loadSaveData().town.lastReturn.newDeepest).toBe(true);
    settleReturn(save, { floorsReached: 2 }, { bosses: 1 });
    expect(getTown(save).lastReturn).toEqual({ cause: null, bosses: 1, newDeepest: false });
    for (const bad of [5, 'x', []]) expect(normalizeTownState({ lastReturn: bad }).lastReturn).toBeNull();
  });
});

describe('shelter and gate panels', () => {
  it('keeps the old hub shop reachable from the shelter', () => {
    const game = entered();
    game.townPlayerPos = { ...SHELTER_ENTRANCE_POS };
    press(game, 'inventoryConfirm');
    expect(game.townPanel.id).toBe('shelter');
    press(game, 'move', { dx: 0, dy: 1 });
    press(game, 'inventoryConfirm');
    expect(game.state).toBe('hubShop');
  });
  it('warns once before a descent that would drop a saved run', () => {
    const save = richSave();
    const game = entered(save);
    startNewRun(game);
    saveRunState(game);
    enterTownScene(game);
    game.townQueue = [];
    game.townPlayerPos = { ...GATE_POS };
    press(game, 'inventoryConfirm');
    press(game, 'inventoryConfirm');
    expect(game.state).toBe('town');
    expect(hasSavedRun()).toBe(true);
    press(game, 'inventoryConfirm');
    expect(game.state).toBe('playing');
    expect(hasSavedRun()).toBe(false);
  });
});
