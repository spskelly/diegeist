import { describe, it, expect, vi, afterEach } from 'vitest';
import { FramePacer, FRAME_ACTIVE_MS, IDLE_FRAME_MS, STROLL_FRAME_MS } from '../src/frame-pacer.js';
import { Game } from '../src/game.js';

afterEach(() => vi.unstubAllGlobals());

const quiet = () => ({
  state: 'playing', travel: null, townTravel: null, townPanel: null, townVillagers: [],
  input: { pendingAction: null, heldKeys: new Set(), pointerStart: null },
  combatVfx: { floatingTexts: [], lunges: [], projectiles: [] },
});
// the real loop with update and draw counted; hz is the screen's own rate
function runLoop(game, ms, hz = 60, from = 0) {
  const frames = [];
  vi.stubGlobal('requestAnimationFrame', () => {});
  Object.setPrototypeOf(game, Game.prototype);
  game.pacer ||= new FramePacer();
  game.updates = 0;
  game.update = () => { game.updates++; game.input.pendingAction = null; game.onUpdate?.(); };
  game.draw = (now) => frames.push(now);
  for (let i = 0; i * 1000 / hz < ms; i++) game.loop(from + i * 1000 / hz);
  return frames;
}
const settled = () => {
  const game = quiet();
  runLoop(game, FRAME_ACTIVE_MS + 200);
  return game;
};
const LATER = 10000;

describe('drawing less while nothing moves', () => {
  it.each([60, 90, 120, 144])('an idle second at %i Hz draws 17 to 24 frames but still reads input every frame', (hz) => {
    const game = settled();
    const n = runLoop(game, 1000, hz, LATER).length;
    expect(n).toBeGreaterThanOrEqual(17);
    expect(n).toBeLessThanOrEqual(24);
    expect(game.updates).toBeGreaterThanOrEqual(hz);
  });
  it('a screen slower than the idle rate draws every frame', () => {
    expect(runLoop(settled(), 1000, 15, LATER)).toHaveLength(15);
  });
  it('a key press or tap is drawn on that same frame, then stays smooth', () => {
    const game = settled();
    runLoop(game, 17, 60, LATER);
    game.input.pendingAction = { type: 'wait' };
    const from = LATER + 17;
    expect(runLoop(game, FRAME_ACTIVE_MS - 20, 60, from)[0]).toBe(from);
    expect(runLoop(game, 100, 60, from + 100)).toHaveLength(6);
  });
  it.each([
    ['a held key', g => g.input.heldKeys.add('ArrowUp')],
    ['a finger down', g => { g.input.pointerStart = { x: 1, y: 1 }; }],
    ['an automatic walk', g => { g.travel = {}; }],
    ['a walk in town', g => { g.townTravel = {}; }],
    ['floating numbers', g => g.combatVfx.floatingTexts.push({ startMs: 0, durationMs: 1e9 })],
    ['a lunge', g => g.combatVfx.lunges.push({ startMs: 0, durationMs: 1e9 })],
    ['a projectile', g => g.combatVfx.projectiles.push({ startMs: 0, durationMs: 1e9 })],
  ])('%s keeps the full rate', (_name, start) => {
    const game = settled();
    start(game);
    expect(runLoop(game, 1000, 60, LATER)).toHaveLength(60);
  });
  it.each([
    ['screen', g => { g.state = 'deathSplash'; }],
    ['town panel', g => { g.townPanel = {}; }],
  ])('a %s that changes by itself is drawn at once', (_name, change) => {
    const game = settled();
    runLoop(game, 10, 60, LATER);
    game.onUpdate = () => change(game);
    expect(runLoop(game, 10, 60, LATER + 17)).toHaveLength(1);
  });
  it('strolling villagers get a rate in between', () => {
    const game = settled();
    game.state = 'town';
    game.pacer.scene = 'town';
    game.pacer.panel = null;
    game.townVillagers = [{ x: 2, y: 2, px: 1.5, py: 2 }];
    const n = runLoop(game, 1000, 60, LATER).length;
    expect(n).toBeGreaterThanOrEqual(28);
    expect(n).toBeLessThanOrEqual(31);
    expect(STROLL_FRAME_MS).toBeLessThan(IDLE_FRAME_MS);
  });
  it('a resize, which blanks the canvas, is drawn at once', () => {
    const game = settled();
    runLoop(game, 10, 60, LATER);
    vi.stubGlobal('window', { innerWidth: 300, innerHeight: 200 });
    Object.assign(game, { canvas: {}, ctx: {}, hud: null, camera: null });
    game.resizeCanvas();
    expect(runLoop(game, 10, 60, LATER + 17)).toHaveLength(1);
  });
  it('a clock that jumps backwards does not freeze the picture', () => {
    const game = settled();
    runLoop(game, 10, 60, LATER);
    expect(runLoop(game, 1000, 60, 0).length).toBeGreaterThanOrEqual(17);
  });
});
