import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DungeonMotion, getSwing, getSwingPose, SWING_MS } from '../src/dungeon-motion.js';
import { addProjectileForDamageType, addShot, updateCombatVfx } from '../src/game-utils.js';
import { processPlayerAction, processEnemyTurn, runBossMechanic } from '../src/game-actions.js';
import { PLAYER_CLASSES } from '../src/constants.js';
import { makeShellGame, stubStorage } from './run-helpers.js';
import { startNewRun } from '../src/game-save.js';
import { computeFOV } from '../src/fov.js';
import { Entity } from '../src/entity.js';
import { TILE } from '../src/constants.js';

const holding = item => ({ type: 'player', equipment: { leftHand: item }, position: { x: 1, y: 1 }, hp: 5 });
const weapon = name => ({ type: 'weapon', slot: 'leftHand', name });

describe('what is swung', () => {
  it.each([
    ['Fine Sword of Ash', 'item_sword', 'slash'], ['Rusty Sword', 'item_rusty_sword', 'slash'],
    ['Greataxe', 'item_greataxe', 'chop'], ['Dagger', 'item_dagger', 'thrust'],
    ['Longbow', 'item_longbow', 'shoot'], ['Crossbow', 'item_crossbow', 'shoot'],
    ['Staff', 'item_staff', 'cast'], ['Apprentice Wand', 'item_apprentice_wand', 'cast'],
  ])('%s', (name, key, style) => {
    expect(getSwing(holding(weapon(name)))).toMatchObject({ key, style });
  });
  it('every class starts with a weapon that has a swing of its own', () => {
    for (const cls of Object.keys(PLAYER_CLASSES)) {
      stubStorage();
      const game = makeShellGame();
      game.selectedClass = cls;
      startNewRun(game);
      expect(game.player.playerClass).toBe(cls);
      expect(getSwing(game.player).style, cls).not.toBe('punch');
    }
    vi.unstubAllGlobals();
  });
  it('bare hands punch, beasts claw, armed foes use their weapon', () => {
    expect(getSwing(holding(null)).style).toBe('punch');
    expect(getSwing({ type: 'enemy', spriteKey: 'rat' }).style).toBe('claw');
    expect(getSwing({ type: 'enemy', spriteKey: 'skeleton_archer' }, 'ranged').key).toBe('item_longbow');
    expect(getSwing({ type: 'enemy', spriteKey: 'demon' }, 'magic').style).toBe('cast');
  });
  it.each([null, undefined, {}, { type: 'player' }, { type: 'player', equipment: { leftHand: 'sword' } },
    { type: 'enemy', spriteKey: 'toString' }, { type: 'enemy', spriteKey: null }])('damaged attacker %j still has a style', e => {
    expect(['punch', 'claw']).toContain(getSwing(e).style);
  });
});

describe('poses', () => {
  const styles = ['slash', 'chop', 'claw', 'thrust', 'shoot', 'cast', 'bash', 'punch', 'toString', undefined];
  it.each(styles)('%s is finite and ends invisible, also out of range', style => {
    for (const t of [-5, 0, 0.3, 0.7, 1, 9, NaN, undefined]) {
      const p = getSwingPose(style, t);
      expect(Object.values(p).every(Number.isFinite)).toBe(true);
      expect(p.alpha).toBeGreaterThanOrEqual(0);
      expect(p.alpha).toBeLessThanOrEqual(1);
    }
    expect(getSwingPose(style, 1).alpha).toBe(0);
  });
  it('a slash crosses the target line, a thrust stays on it and reaches out', () => {
    expect(getSwingPose('slash', 0).turn).toBeLessThan(0);
    expect(getSwingPose('slash', 1).turn).toBeGreaterThan(0);
    expect(getSwingPose('thrust', 0.5).turn).toBe(0);
    expect(getSwingPose('thrust', 0.5).reach).toBeGreaterThan(getSwingPose('thrust', 0).reach);
  });
});

describe('a swing in progress', () => {
  const hero = () => holding(weapon('Sword'));
  it('runs for its time, then ends', () => {
    const m = new DungeonMotion(); const e = hero();
    expect(m.swing(e, 0)).toBeNull();
    m.lunge(e, 0, 1, 100);
    expect(m.swing(e, 100)).toMatchObject({ t: 0, angle: Math.PI / 2 });
    expect(m.swing(e, 99 + SWING_MS)).not.toBeNull();
    expect(m.swing(e, 100 + SWING_MS)).toBeNull();
    expect(m.swing(e, 50)).toBeNull();
  });
  it('one blow at several enemies is one swing, at the first', () => {
    const m = new DungeonMotion(); const e = hero();
    m.lunge(e, 1, 0, 5);
    m.lunge(e, -1, 0, 5);
    expect(m.swing(e, 5).angle).toBe(0);
    m.lunge(e, -1, 0, 6);
    expect(m.swing(e, 6).angle).toBeCloseTo(Math.PI);
  });
  it('none with reduced motion or without a direction', () => {
    const still = new DungeonMotion(true); const e = hero();
    still.track(e, 0); still.lunge(e, 1, 0, 0);
    expect(still.swing(e, 0)).toBeNull();
    const m = new DungeonMotion(); m.lunge(e, 0, 0, 0);
    expect(m.swing(e, 0)).toBeNull();
  });
  it('the request outlives the swing by nothing and is then dropped', () => {
    const game = { combatVfx: { floatingTexts: [], projectiles: [] } }; const e = hero();
    addProjectileForDamageType(game, e, { position: { x: 2, y: 1 } }, 'magic');
    const [l] = game.combatVfx.lunges;
    expect(l).toMatchObject({ damageType: 'magic', durationMs: SWING_MS });
    l.startMs = 1000; // a real clock reading can round (start + 260) - start to just under 260
    updateCombatVfx(game, l.startMs + SWING_MS);
    expect(game.combatVfx.lunges).toEqual([]);
  });
});

describe('who swings', () => {
  let game;
  beforeEach(() => {
    stubStorage();
    game = makeShellGame();
    startNewRun(game);
    game.map.entities = [];
    game.player.position = { x: 10, y: 10 };
    for (let y = 8; y < 13; y++) for (let x = 5; x < 16; x++) game.map.setTile(x, y, TILE.FLOOR);
    game.combatVfx.lunges = [];
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const foe = (x, y) => {
    const e = new Entity({ x, y, name: 'Rat', type: 'enemy', stats: { STR: 1, DEX: 1, CON: 1, INT: 1, WIS: 1, LCK: 1 }, maxHp: 500 });
    e.spriteKey = 'rat';
    game.map.entities.push(e);
    return e;
  };

  // 2026-12-25, found while adding swings: only bows and wands asked for the lunge, so sword hits had no movement
  it('a plain melee attack', () => {
    foe(11, 10);
    processPlayerAction(game, { type: 'attack', dx: 1, dy: 0 });
    expect(game.combatVfx.lunges).toHaveLength(1);
    expect(game.combatVfx.lunges[0]).toMatchObject({ entity: game.player, dx: 1, dy: 0, damageType: 'melee' });
    expect(game.combatVfx.projectiles).toEqual([]);
  });
  // 2026-12-25: the enemy an arrow passed through leaned as if it had shot it
  it('an arrow flying on from a hit creature is not that creature attacking', () => {
    addShot(game, foe(11, 10), foe(12, 10), 'ranged');
    expect(game.combatVfx.lunges).toEqual([]);
    expect(game.combatVfx.projectiles).toHaveLength(1);
  });
  it('the Void Tyrant when it charges', () => {
    const boss = foe(13, 10);
    boss.bossKey = 'void_tyrant';
    game.player.maxHp = game.player.hp = 900;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    runBossMechanic(game, boss);
    expect(boss.position).toEqual({ x: 11, y: 10 });
    expect(game.combatVfx.lunges).toHaveLength(1);
    expect(game.combatVfx.lunges[0]).toMatchObject({ entity: boss, dx: -1, dy: 0 });
  });
  it('nobody, when there is nobody to hit', () => {
    processPlayerAction(game, { type: 'attack', dx: 1, dy: 0 });
    expect(game.combatVfx.lunges).toEqual([]);
  });
  it('an enemy, and the player who retaliates', () => {
    const e = foe(11, 10);
    e.behavior = 'rushdown';
    computeFOV(game.map, 10, 10, 8);
    game.player.maxHp = game.player.hp = 900;
    game.treePassiveEffects = { ...game.treePassiveEffects, retaliation_chance: 1 };
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    for (let i = 0; i < 5 && !game.combatVfx.lunges.length; i++) processEnemyTurn(game, e);
    expect(game.combatVfx.lunges.map(l => l.entity)).toEqual([e, game.player]);
  });
});
