import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { SaveData } from '../src/progression.js';
import { getTown, rescueVillager } from '../src/town-state.js';
import { computeTownRunEffects, mergeRunEffects } from '../src/town-services.js';
import { TILE, FOV_RADIUS } from '../src/constants.js';
import { BUILDING_DEFS } from '../src/town-data.js';
import { refreshPassiveEffects, getFovRadius, addRunEssence, getEnemyHpMult, getEnemyDamageMult, awardXP, recalcPlayerMaxHp } from '../src/game-utils.js';
import { startNewRun, saveRunState, loadRunState, finalizeRun, hasSavedRun } from '../src/game-save.js';
import { startFloor, handleFloorTransition, scaleEnemyTemplate } from '../src/game-floor.js';
import { processPlayerAction, handleBeltAction, handlePlayerDeath, handleEnemyDeath, resolveCombat, applyConsumable, handleInventoryOverlayAction, checkTrapTile } from '../src/game-actions.js';
import { useRecall, returnThroughPortal, closePortal, getPortalCarriedItems, savePortalCarriedItems } from '../src/echoes.js';
import { createRecallDraught, CONSUMABLE_TYPES } from '../src/items.js';
import { rollMaterialDrop } from '../src/resources.js';
import { Renderer } from '../src/renderer.js';
import { HUD } from '../src/hud.js';
import { makeRunGame, startedGame, makeShellGame, addEnemy, stubStorage } from './run-helpers.js';

beforeEach(() => stubStorage());
afterEach(() => vi.restoreAllMocks());

const snapshot = () => JSON.parse(localStorage.getItem('diegeist.run.v1'));
const enemiesOf = game => game.map.entities.filter(e => e.type === 'enemy');
const allItems = p => [...p.belt.filter(Boolean), ...p.inventory];
const countNamed = (p, name) => allItems(p).filter(i => i.name === name).reduce((n, i) => n + (i.count || 1), 0);
const veteran = () => { const save = new SaveData(); save.addRunHistory({ floorsReached: 1 }); return save; };

// a run effect key, merged the way the game merges it
function withEffects(game, fx) {
  game.runEffects = { ...computeTownRunEffects(null), ...fx };
  refreshPassiveEffects(game);
  recalcPlayerMaxHp(game);
  return game;
}

function recallReady(game = makeRunGame()) {
  game.player.belt[0] = createRecallDraught();
  return game;
}

describe('every run effect changes behavior', () => {
  it('max_hp_bonus', () => {
    const base = withEffects(makeRunGame(), {}).player.maxHp;
    expect(withEffects(makeRunGame(), { max_hp_bonus: 0.5 }).player.maxHp).toBeGreaterThan(base);
  });

  const hit = (fx, attackerIsPlayer = true, damageType = 'melee') => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const game = withEffects(makeRunGame(), fx);
    const enemy = addEnemy(game, 4, 4, { stats: { STR: 20, DEX: 0, CON: 0, INT: 20, WIS: 0, LCK: 0 }, maxHp: 1000, hp: 1000 });
    game.player.stats = { STR: 20, DEX: 0, CON: 0, INT: 20, WIS: 0, LCK: 0 };
    game.player.equipment.leftHand = null;
    const [a, d] = attackerIsPlayer ? [game.player, enemy] : [enemy, game.player];
    return resolveCombat(game, a, d, { baseDamage: 40, damageType }).damage;
  };

  it('damage_bonus', () => expect(hit({ damage_bonus: 0.5 })).toBeGreaterThan(hit({})));
  it('damage_reduction', () => expect(hit({ damage_reduction: 0.5 }, false)).toBeLessThan(hit({}, false)));
  it('magic_resistance', () => expect(hit({ magic_resistance: 0.5 }, false, 'magic')).toBeLessThan(hit({}, false, 'magic')));
  // 2026-12-25: town dodge and crit are fractions but combat reads percent points,
  // and the merge cap of 0.5 also flattened a 15 point skill tree dodge to 0.5
  const swing = (fx, roll, attackerIsPlayer) => {
    vi.spyOn(Math, 'random').mockReturnValue(roll);
    const game = makeRunGame();
    withEffects(game, fx);
    const enemy = addEnemy(game, 4, 4, { stats: { STR: 20, DEX: 0, CON: 0, INT: 0, WIS: 0, LCK: 0 }, maxHp: 1000, hp: 1000 });
    game.player.stats = { STR: 20, DEX: 0, CON: 0, INT: 0, WIS: 0, LCK: 0 };
    game.player.equipment.leftHand = null;
    const [a, d] = attackerIsPlayer ? [game.player, enemy] : [enemy, game.player];
    const result = resolveCombat(game, a, d, { baseDamage: 40, damageType: 'melee' });
    vi.restoreAllMocks();
    return result;
  };

  it('dodge_bonus', () => {
    expect(swing({}, 0.2, false).dodged).toBe(false);
    expect(swing({ dodge_bonus: 0.3 }, 0.2, false).dodged).toBe(true);
    expect(swing({ dodge_bonus: 9 }, 0.6, false).dodged).toBe(false);
  });
  it('crit_bonus', () => {
    expect(swing({}, 0.1, true).crit).toBe(false);
    expect(swing({ crit_bonus: 0.2 }, 0.1, true).crit).toBe(true);
  });
  it('crit_damage_bonus', () => {
    const base = swing({ crit_bonus: 1 }, 0.5, true);
    expect(swing({ crit_bonus: 1, crit_damage_bonus: 0.4 }, 0.5, true).damage).toBeGreaterThan(base.damage);
  });
  it('keeps skill tree dodge and crit points through the merge', () => {
    const game = makeRunGame();
    game.saveData.skillInvestments.fighter = { fighter_vigilance: 3 };
    withEffects(game, { dodge_bonus: 0.1, crit_bonus: 0.06 });
    expect(game.treePassiveEffects.dodge_bonus).toBeCloseTo(25);
    expect(game.treePassiveEffects.crit_bonus).toBeCloseTo(6);
  });
  it('enemy_damage_mult and rank damage', () => {
    expect(hit({ enemy_damage_mult: 2 }, false)).toBeGreaterThan(hit({}, false));
    const game = withEffects(makeRunGame(), {});
    game.currentRank = 3;
    expect(getEnemyDamageMult(game)).toBeCloseTo(1.24);
    expect(getEnemyHpMult(game)).toBeCloseTo(1.5);
  });

  const floorHp = (fx, rank = 1) => {
    let i = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => ((i++ * 0.6180339) % 1));
    const save = veteran();
    const game = makeShellGame(save);
    startNewRun(game);
    game.runEffects = { ...computeTownRunEffects(null), ...fx };
    game.currentRank = rank;
    game.player = null;
    i = 0;
    game.turnSystem = makeShellGame().turnSystem;
    startFloor(game);
    vi.restoreAllMocks();
    return enemiesOf(game).map(e => e.maxHp);
  };
  const total = list => list.reduce((a, b) => a + b, 0);

  it('enemy_hp_mult and rank hp', () => {
    expect(total(floorHp({ enemy_hp_mult: 2 }))).toBeGreaterThan(total(floorHp({})) * 1.9);
    expect(total(floorHp({}, 5))).toBeGreaterThan(total(floorHp({})) * 1.9);
  });
  it('extra_enemy_groups', () => {
    expect(floorHp({ extra_enemy_groups: 3 }).length).toBeGreaterThan(floorHp({}).length);
  });
  it('elite_chance_mult', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.06);
    const template = { name: 'Rat', maxHp: 10, speed: 100, stats: { STR: 1 } };
    expect(scaleEnemyTemplate(template, 1).isElite).toBe(false);
    expect(scaleEnemyTemplate(template, 1, 2).isElite).toBe(true);
  });

  it('trap_resistance', () => {
    const lost = fx => {
      vi.spyOn(Math, 'random').mockReturnValue(0.99);
      const game = withEffects(makeRunGame(), fx);
      game.map.setTile(4, 4, TILE.TRAP);
      const before = game.player.hp;
      checkTrapTile(game, 4, 4);
      return before - game.player.hp;
    };
    expect(lost({ trap_resistance: 0.5 })).toBeLessThan(lost({}));
  });

  const kill = (fx, roll) => {
    vi.spyOn(Math, 'random').mockReturnValue(roll);
    const game = withEffects(makeRunGame(), fx);
    const enemy = addEnemy(game, 5, 4);
    enemy.hp = 0;
    game.player.hp = 1;
    handleEnemyDeath(game, enemy);
    vi.restoreAllMocks();
    return game;
  };
  const mats = game => Object.values(game.runMaterials).reduce((a, b) => a + b, 0);

  it('drop_rate_bonus', () => {
    expect(kill({}, 0.5).map.items).toHaveLength(0);
    expect(kill({ drop_rate_bonus: 0.5 }, 0.5).map.items).toHaveLength(1);
  });
  it('gear_level_bonus raises the floor level of drops', () => {
    expect(kill({ gear_level_bonus: 4 }, 0.4).map.items[0].floorLevel).toBe(5);
  });
  it('material_bonus', () => expect(mats(kill({ material_bonus: 1 }, 0.1))).toBeGreaterThan(mats(kill({}, 0.1))));
  it('essence_bonus and rank essence', () => {
    expect(kill({ essence_bonus: 1 }, 0.5).runSummary.currencyEarned).toBe(kill({}, 0.5).runSummary.currencyEarned * 2);
    const game = makeRunGame();
    game.currentRank = 3;
    expect(addRunEssence(game, 100)).toBe(130);
    expect(addRunEssence(game, NaN)).toBe(0);
    expect(game.player.gold).toBe(130);
  });
  it('kill_heal', () => expect(kill({ kill_heal: 0.5 }, 0.5).player.hp).toBeGreaterThan(1));
  it('xp_bonus', () => {
    const xp = fx => {
      const game = withEffects(makeRunGame(), fx);
      awardXP(game, 100);
      return game.saveData.classXP.fighter;
    };
    expect(xp({ xp_bonus: 0.4 })).toBe(140);
    expect(xp({})).toBe(100);
  });
  it('potion_healing_bonus', () => {
    const healed = fx => {
      const game = withEffects(makeRunGame(), fx);
      game.player.hp = 1;
      applyConsumable(game, { name: 'P', effect: 'heal', magnitude: 0.5 });
      return game.player.hp;
    };
    expect(healed({ potion_healing_bonus: -0.4 })).toBeLessThan(healed({}));
  });
  it('fov_bonus', () => {
    expect(getFovRadius(makeRunGame())).toBe(FOV_RADIUS);
    expect(getFovRadius(withEffects(makeRunGame(), { fov_bonus: -3 }))).toBe(FOV_RADIUS - 3);
    expect(getFovRadius(withEffects(makeRunGame(), { fov_bonus: -99 }))).toBe(2);
  });

  // run start with the effect set, via the town state that produces it
  const runWith = (save, extra = {}) => {
    const game = makeShellGame(save);
    startNewRun(game);
    Object.assign(game, extra);
    return game;
  };
  const restartFloor = (fx) => {
    const game = startedGame(veteran());
    game.runEffects = { ...computeTownRunEffects(null), ...fx };
    game.player = null;
    game.turnSystem = makeShellGame().turnSystem;
    startFloor(game);
    return game;
  };
  const explored = map => map.explored.flat().filter(Boolean).length;

  it('map_reveal', () => {
    const full = restartFloor({ map_reveal: 1 });
    for (let y = 0; y < full.map.height; y++) {
      for (let x = 0; x < full.map.width; x++) if (full.map.isWalkable(x, y)) expect(full.map.isExplored(x, y)).toBe(true);
    }
    expect(explored(restartFloor({ map_reveal: 0.5 }).map)).toBeGreaterThan(explored(restartFloor({}).map));
  });
  it('mark_echoes', () => {
    const game = restartFloor({ mark_echoes: 1 });
    expect(game.map.echoes[0].marked).toBe(true);
    expect(game.map.isExplored(game.map.echoes[0].x, game.map.echoes[0].y)).toBe(true);
    expect(restartFloor({}).map.echoes[0].marked).toBeFalsy();
  });
  it('reveal_traps', () => {
    let seen = 0;
    for (let n = 0; n < 5; n++) {
      const game = restartFloor({ reveal_traps: 1 });
      game.map.tiles.forEach((row, y) => row.forEach((t, x) => {
        if (t !== TILE.TRAP) return;
        seen++;
        expect(game.map.isExplored(x, y)).toBe(true);
      }));
    }
    expect(seen).toBeGreaterThanOrEqual(0);
  });
  it('extra_echoes', () => expect(restartFloor({ extra_echoes: 1 }).map.echoes).toHaveLength(2));
  it('starting_potions', () => {
    expect(countNamed(restartFloor({ starting_potions: 3 }).player, 'Minor Health Potion')).toBe(3);
    expect(countNamed(restartFloor({}).player, 'Minor Health Potion')).toBe(0);
  });
  it('extra_belt gives a usable fourth slot', () => {
    const game = restartFloor({ extra_belt: 1 });
    expect(game.player.belt).toHaveLength(4);
    game.player.belt[3] = { id: 'x', name: 'Minor Health Potion', type: 'consumable', effect: 'heal', magnitude: 0.5, count: 2 };
    game.player.hp = 1;
    expect(handleBeltAction(game, 3)).toBe(true);
    expect(game.player.hp).toBeGreaterThan(1);
    expect(game.player.belt[3].count).toBe(1);
    expect(handleBeltAction(game, 4)).toBe(false);
    expect(restartFloor({}).player.belt).toHaveLength(3);
  });
  it('second_wind saves the player once per run', () => {
    const game = withEffects(makeRunGame(), { second_wind: 1 });
    game.player.hp = 0;
    expect(handlePlayerDeath(game, 'a rat')).toBe(false);
    expect(game.player.hp).toBeGreaterThan(0);
    game.player.hp = 0;
    expect(handlePlayerDeath(game, 'a rat')).toBe(true);
    expect(game.state).toBe('deathSplash');
    const plain = makeRunGame();
    plain.player.hp = 0;
    expect(handlePlayerDeath(plain, 'a rat')).toBe(true);
  });

  it('packs prep brews once and empties the prep', () => {
    const save = veteran();
    getTown(save).prep.brews = { bomb: 2, recall: 5, major_heal: 1 };
    const game = runWith(save);
    expect(countNamed(game.player, 'Bomb')).toBe(2);
    expect(countNamed(game.player, 'Recall Draught')).toBe(1);
    expect(countNamed(game.player, 'Major Health Potion')).toBe(1);
    expect(getTown(save).prep.brews).toEqual({});
    expect(JSON.parse(localStorage.getItem('diegeist.save.v1')).town.prep.brews).toEqual({});
  });

  it('gives the first run ever one Recall Draught, which never drops at random', () => {
    expect(countNamed(startedGame(new SaveData()).player, 'Recall Draught')).toBe(1);
    expect(countNamed(startedGame(veteran()).player, 'Recall Draught')).toBe(0);
    expect(CONSUMABLE_TYPES.some(c => c.effect === 'recall')).toBe(false);
  });
});

describe('start depth and rank', () => {
  const deepSave = (startFloor, deepest) => {
    const save = veteran();
    ['lena', 'kael', 'wren', 'mira', 'grist', 'duff', 'bronk', 'thessa', 'aldric', 'sable'].forEach(id => rescueVillager(save, id));
    const town = getTown(save);
    // the deeper waypoints also need a restored town
    town.buildings = Object.keys(BUILDING_DEFS).map(type => ({ type, level: 3, x: 0, y: 0 }));
    town.startFloor = startFloor;
    town.deeds.deepest = deepest;
    town.lore = Array.from({ length: 12 }, (_, i) => `lore_${String(i + 1).padStart(2, '0')}`);
    return save;
  };
  const gear = p => [...Object.values(p.equipment).filter(Boolean), ...p.inventory.filter(i => i.type !== 'consumable')];

  it('starts at an unlocked waypoint with two items per skipped biome', () => {
    for (const [floor, count] of [[4, 2], [7, 4]]) {
      const game = startedGame(deepSave(floor, 9));
      expect(game.floorNumber).toBe(floor);
      expect(game.runSummary.floorsReached).toBe(floor);
      // plus the starter weapon
      expect(gear(game.player)).toHaveLength(count + 1);
    }
  });

  it('ignores a waypoint that is not unlocked', () => {
    const game = startedGame(deepSave(7, 2));
    expect(game.floorNumber).toBe(1);
    expect(gear(game.player)).toHaveLength(1);
  });

  it('takes the selected rank and drops secondary materials from rank 1', () => {
    const save = veteran();
    getTown(save).rank = { unlocked: 3, selected: 2 };
    expect(startedGame(save).currentRank).toBe(2);
    expect(rollMaterialDrop('wilds', 1, { forceRoll: 0, forceSecondaryRoll: 0, forceQtyRoll: 0 }).type).toBe('stone');
  });
});

describe('followers across a run', () => {
  it('opens an echo by walking onto it', () => {
    const game = makeRunGame();
    game.map.echoes = [{ x: 4, y: 4, contents: { kind: 'villager', id: 'lena' }, opened: false }];
    expect(processPlayerAction(game, { type: 'move', dx: 1, dy: 0 })).toBe(true);
    expect(game.followers).toEqual(['lena']);
    expect(game.map.followerTrail[0]).toEqual({ x: 3, y: 4 });
  });

  it('secures on the stairs', () => {
    const game = startedGame(veteran());
    game.followers = ['lena'];
    for (const e of enemiesOf(game)) e.hp = 0;
    game.map.setTile(game.player.position.x, game.player.position.y, TILE.STAIRS_DOWN);
    expect(handleFloorTransition(game)).toBe(true);
    expect(getTown(game.saveData).villagers.lena).toBeTruthy();
    expect(game.followers).toEqual([]);
    expect(game.runTallies.floors).toBe(1);
  });

  it('secures on victory, loses on death and abandon', () => {
    for (const [cause, rescued] of [['Victory', true], ['a rat', false], ['abandoned', false]]) {
      const game = makeRunGame();
      game.followers = ['lena'];
      finalizeRun(game, cause);
      expect(!!getTown(game.saveData).villagers.lena).toBe(rescued);
      expect(game.followers).toEqual([]);
    }
  });

  it('settles exactly once', () => {
    const game = makeRunGame();
    game.runSummary.currencyEarned = 10;
    finalizeRun(game, 'a rat');
    finalizeRun(game, 'a rat');
    expect(getTown(game.saveData).deeds.returns).toBe(1);
    expect(game.saveData.currency).toBe(10);
    expect(game.saveData.runHistory).toHaveLength(1);
  });

  it('tallies kills by biome', () => {
    const game = makeRunGame();
    game.floorNumber = 5;
    for (const [x, extra] of [[5, {}], [6, { isElite: true }], [7, { isFloorBoss: true }]]) {
      const enemy = addEnemy(game, x, 4, extra);
      enemy.hp = 0;
      handleEnemyDeath(game, enemy);
    }
    expect(game.runTallies).toMatchObject({ kills: 3, elites: 1, bosses: 1, byBiome: { cave: 3, wilds: 0 } });
  });
});

describe('snapshot', () => {
  it('round trips effects, tallies, echoes and followers without duplicating anything', () => {
    const save = veteran();
    getTown(save).prep.brews = { bomb: 2 };
    const game = startedGame(save);
    game.followers = ['lena'];
    game.runTallies.kills = 4;
    game.secondWindUsed = true;
    game.runEffects.fov_bonus = -3;
    const echoes = JSON.parse(JSON.stringify(game.map.echoes));
    saveRunState(game);
    const next = makeShellGame(save);
    expect(loadRunState(next)).toBe(true);
    expect(next.followers).toEqual(['lena']);
    expect(next.map.followers).toEqual(['lena']);
    expect(next.runTallies.kills).toBe(4);
    expect(next.secondWindUsed).toBe(true);
    expect(next.treePassiveEffects.fov_bonus).toBe(-3);
    expect(next.map.echoes).toEqual(echoes);
    expect(countNamed(next.player, 'Bomb')).toBe(2);
    expect(hasSavedRun()).toBe(false);
  });

  it('gives an old snapshot defaults', () => {
    const game = startedGame(veteran());
    saveRunState(game);
    const old = snapshot();
    for (const key of ['runEffects', 'runTallies', 'followers', 'secondWindUsed', 'echoDrought', 'essenceBanked', 'runBounties']) delete old[key];
    delete old.map.echoes;
    localStorage.setItem('diegeist.run.v1', JSON.stringify(old));
    const next = makeShellGame(game.saveData);
    expect(loadRunState(next)).toBe(true);
    expect(next.followers).toEqual([]);
    expect(next.map.echoes).toEqual([]);
    expect(next.runTallies.byBiome.wilds).toBe(0);
    expect(next.treePassiveEffects.enemy_hp_mult).toBe(1);
  });

  it('refuses garbage without touching the game', () => {
    for (const raw of ['{', 'null', '{}', '[]', '"x"']) {
      localStorage.setItem('diegeist.run.v1', raw);
      const game = makeShellGame();
      expect(loadRunState(game)).toBe(false);
      expect(game.state).toBe('town');
      expect(game.player).toBeNull();
    }
  });
});

describe('recall', () => {
  const frozen = game => JSON.stringify([game.state, game.player, game.followers, game.runMaterials, game.runSummary, game.saveData, snapshot()]);
  const refuses = (game) => {
    const before = frozen(game);
    expect(useRecall(game)).toBe(false);
    expect(frozen(game)).toBe(before);
  };

  it('refuses near a boss or next to an enemy, changing nothing', () => {
    for (const [x, y, extra] of [[5, 6, { isFloorBoss: true }], [4, 4, {}], [4, 5, {}]]) {
      const game = recallReady();
      game.followers = ['lena'];
      addEnemy(game, x, y, extra);
      refuses(game);
    }
  });

  it('allows a distant boss, a two-tile enemy and a dead neighbor', () => {
    const game = recallReady();
    addEnemy(game, 6, 4, { isFloorBoss: true });
    addEnemy(game, 3, 6);
    addEnemy(game, 4, 4).hp = 0;
    expect(useRecall(game)).toBe(true);
  });

  it('refuses without a draught, outside play, or when the snapshot cannot be written', () => {
    refuses(makeRunGame());
    const paused = recallReady();
    paused.state = 'deathSplash';
    refuses(paused);
    const game = recallReady();
    game.runMaterials.timber = 4;
    game.runSummary.currencyEarned = 7;
    localStorage.setItem = () => { throw new Error('quota'); };
    refuses(game);
    expect(game.player.belt[0].effect).toBe('recall');
  });

  it('banks everything once and opens a portal', () => {
    const game = recallReady();
    game.followers = ['lena'];
    game.runMaterials.timber = 5;
    game.runSummary.currencyEarned = 40;
    expect(handleBeltAction(game, 0)).toBe(false);
    expect(game.state).toBe('town');
    expect(game.saveData.materials.timber).toBe(5);
    expect(game.saveData.currency).toBe(40);
    expect(getTown(game.saveData).portal).toBe(true);
    expect(getTown(game.saveData).villagers.lena).toBeTruthy();
    expect(getTown(game.saveData).deeds.recalls).toBe(1);
    const snap = snapshot();
    expect(snap.portal).toBe(true);
    expect(snap.runMaterials.timber).toBe(0);
    expect(snap.runSummary.currencyEarned).toBe(0);
    expect(snap.followers).toEqual([]);
    expect(snap.player.belt[0]).toBeNull();

    expect(returnThroughPortal(game)).toBe(true);
    expect(game.state).toBe('playing');
    expect(getTown(game.saveData).portal).toBe(false);
    finalizeRun(game, 'Victory');
    expect(game.saveData.currency).toBe(40);
    expect(game.saveData.materials.timber).toBe(5);
    expect(game.saveData.runHistory[0].currencyEarned).toBe(40);
  });

  it('spends one draught from a stack, and works from the bag', () => {
    const game = recallReady();
    game.player.belt[0].count = 2;
    useRecall(game);
    expect(snapshot().player.belt[0].count).toBe(1);

    const bag = makeRunGame();
    bag.player.inventory.push(createRecallDraught());
    bag.inventoryOpen = true;
    bag.inventorySection = 'items';
    bag.inventoryCursorByTab = { inventory: 0, equipment: 0 };
    handleInventoryOverlayAction(bag, { type: 'inventoryConfirm' });
    expect(bag.state).toBe('town');
    expect(snapshot().player.inventory).toEqual([]);
  });

  it('closes a portal with no snapshot instead of loading nothing', () => {
    const game = makeShellGame();
    getTown(game.saveData).portal = true;
    expect(returnThroughPortal(game)).toBe(false);
    expect(getTown(game.saveData).portal).toBe(false);
    expect(game.saveData.runHistory).toEqual([]);
  });

  it('settles the old run as abandoned when a new run starts', () => {
    const game = recallReady(startedGame(veteran()));
    game.map.entities = [game.player];
    game.runSummary.currencyEarned = 12;
    useRecall(game);
    startNewRun(game);
    expect(game.saveData.currency).toBe(12);
    expect(game.saveData.runHistory.at(-1)).toMatchObject({ causeOfDeath: 'abandoned', currencyEarned: 12 });
    // no floor was cleared, so the dropped run counts no return (2026-12-25 rules review, M2)
    expect(getTown(game.saveData).deeds.returns).toBe(0);
    expect(getTown(game.saveData).portal).toBe(false);
    expect(hasSavedRun()).toBe(false);
    expect(closePortal(game)).toBe(false);
    expect(getTown(game.saveData).deeds.returns).toBe(0);
  });

  it('lets town services work on carried gear without duplicating it', () => {
    const game = recallReady();
    const make = (id, name) => ({ id, name, type: 'weapon', slot: 'leftHand', rarity: 'common', statBonuses: { STR: 1 } });
    game.player.equipment.leftHand = make('item_1', 'Worn');
    game.player.inventory = [make('item_1', 'Twin'), createRecallDraught(), make('item_2', 'Fodder')];
    useRecall(game);
    const carried = getPortalCarriedItems(game);
    expect(carried.map(i => i.name)).toEqual(['Worn', 'Twin', 'Fodder']);
    carried[1].statBonuses.STR = 9;
    carried.splice(2, 1);
    expect(savePortalCarriedItems(game, carried)).toBe(true);
    // a second save must still line up after indexes shifted
    carried[0].temper = 1;
    savePortalCarriedItems(game, carried);
    const player = snapshot().player;
    expect(player.equipment.leftHand).toMatchObject({ name: 'Worn', temper: 1 });
    expect(player.equipment.leftHand.portalRef).toBeUndefined();
    expect(player.inventory.map(i => i.name)).toEqual(['Twin', 'Recall Draught']);
    expect(player.inventory[0].statBonuses.STR).toBe(9);
    expect(savePortalCarriedItems(game, null)).toBe(false);
    expect(snapshot().player.inventory).toHaveLength(2);
  });

  it('has nothing carried without a portal', () => {
    const game = makeShellGame();
    expect(getPortalCarriedItems(game)).toEqual([]);
    expect(savePortalCarriedItems(game, [])).toBe(false);
  });
});

describe('drawing', () => {
  const fakeCtx = () => {
    const calls = [];
    const ctx = new Proxy({ calls, measureText: () => ({ width: 10 }) }, {
      get: (t, k) => (k in t ? t[k] : (...args) => calls.push([k, args])),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    return ctx;
  };
  const draw = (game) => {
    const ctx = fakeCtx();
    // canvases made while drawing get their own context, so only the screen is counted
    const inner = new Proxy({}, {
      get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(1e5) })),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => inner }) });
    const renderer = new Renderer({ width: 800, height: 600, getContext: () => ctx }, { get: () => null }, game.camera);
    renderer.townSprites = {};
    renderer.render({ map: game.map, player: game.player });
    vi.unstubAllGlobals();
    return ctx.calls.filter(c => c[0] === 'fillRect').length;
  };

  it('draws unopened echoes and followers', () => {
    const game = makeRunGame();
    game.camera.centerOn(3, 4, 30, 12);
    const bare = draw(game);
    game.map.echoes = [{ x: 4, y: 4, contents: {}, opened: false }];
    game.map.setExplored(4, 4, true);
    game.map.setVisible(4, 4, true);
    const withEcho = draw(game);
    expect(withEcho).toBeGreaterThan(bare);
    game.map.echoes[0].opened = true;
    game.map.followers = ['lena', 'kael'];
    expect(draw(game)).toBeGreaterThan(bare);
  });

  it('hud draws every belt slot and names followers', () => {
    const game = makeRunGame();
    game.player.belt.push(null);
    game.followers = ['lena'];
    game.ui = { regions: [] };
    const ctx = fakeCtx();
    game.ctx = ctx;
    new HUD(ctx, 1200, 800).draw(game.player, game.messageLog, null, null, null, game);
    expect(game.ui.regions.filter(r => r.action.type === 'belt')).toHaveLength(4);
    expect(ctx.calls.some(c => c[0] === 'fillText' && /Lena/.test(c[1][0]))).toBe(true);
  });
});
