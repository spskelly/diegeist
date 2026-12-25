import { describe, it, expect } from 'vitest';
import { addProjectileForDamageType, clearCombatVfx, updateCombatVfx } from '../src/game-utils.js';

const at = (x, y) => ({ position: { x, y } });
const makeGame = () => ({ combatVfx: { floatingTexts: [], projectiles: [] } });

describe('the attack lunge', () => {
  it.each(['melee', 'ranged', 'magic', undefined])('leans toward the target for %s damage', (type) => {
    const game = makeGame();
    const hero = at(4, 4);
    addProjectileForDamageType(game, hero, at(3, 5), type);
    expect(game.combatVfx.lunges).toHaveLength(1);
    expect(game.combatVfx.lunges[0]).toMatchObject({ entity: hero, dx: -1, dy: 1 });
  });
  it('does nothing when either side is gone', () => {
    const game = makeGame();
    addProjectileForDamageType(game, null, at(1, 1), 'melee');
    addProjectileForDamageType(game, at(1, 1), undefined, 'melee');
    expect(game.combatVfx.lunges ?? []).toEqual([]);
  });
  it('never moves the attacker itself', () => {
    const hero = at(4, 4);
    addProjectileForDamageType(makeGame(), hero, at(5, 4), 'melee');
    expect(hero.position).toEqual({ x: 4, y: 4 });
  });
  it('keeps every attack made in the same turn, then clears them', () => {
    const game = makeGame();
    for (let i = 0; i < 5; i++) addProjectileForDamageType(game, at(i, 0), at(i, 1), 'melee');
    expect(game.combatVfx.lunges).toHaveLength(5);
    clearCombatVfx(game);
    expect(game.combatVfx.lunges).toEqual([]);
  });
  it('drops old ones as time passes, and copes with a game that never had any', () => {
    const game = makeGame();
    expect(() => updateCombatVfx(game, 0)).not.toThrow();
    addProjectileForDamageType(game, at(0, 0), at(1, 0), 'melee');
    // 2026-12-25 failed deploy: on a real clock reading, (start + 260) - start can be 259.99999999999994
    game.combatVfx.lunges[0].startMs = 1000;
    const { startMs, durationMs } = game.combatVfx.lunges[0];
    updateCombatVfx(game, startMs + durationMs - 1);
    expect(game.combatVfx.lunges).toHaveLength(1);
    updateCombatVfx(game, startMs + durationMs);
    expect(game.combatVfx.lunges).toHaveLength(0);
  });
});
