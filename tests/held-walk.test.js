import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { stubStorage, makeShellGame } from './run-helpers.js';
import { InputHandler } from '../src/input.js';
import { Game, TRAVEL_STEP_MS, HOLD_DELAY_MS } from '../src/game.js';
import { DungeonMotion } from '../src/dungeon-motion.js';
import { initTownFields, enterTownScene, updateTown } from '../src/town-controller.js';
import { TILE, TOWN_MOVE_DELAY } from '../src/constants.js';
import { SaveData } from '../src/progression.js';
import { getTown, rescueVillager, placeBuilding, getDoorstep } from '../src/town-state.js';

// 2026-12-26: holding an arrow key looked "skippy and not smooth". the keyboard's own
// auto-repeat (a half second pause, then about 30 presses a second) set the walking pace,
// so the hero outran its glide and jumped. held walking is now paced by the game.
const REPEAT_DELAY = 500;
const REPEAT_MS = 33;
const FRAME = 1000 / 60;

let listeners;
let input;
beforeEach(() => {
  stubStorage();
  listeners = {};
  const target = { addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: (t) => { delete listeners[t]; } };
  vi.stubGlobal('document', target);
  vi.stubGlobal('window', target);
  input = new InputHandler();
  input.start();
});
afterEach(() => vi.unstubAllGlobals());

const down = (key, repeat = false) => listeners.keydown({ key, repeat, preventDefault() {} });
const up = (key) => listeners.keyup({ key });

// holds a key for `ms` as a real keyboard would, calling frame(now) on each refresh
function hold(key, ms, frame, from = 1000) {
  let next = REPEAT_DELAY;
  down(key);
  let t = 0;
  for (; t < ms; t += FRAME) {
    while (t >= next) { down(key, true); next += REPEAT_MS; }
    frame(from + t);
  }
  up(key);
  return from + t;
}

describe('held keys', () => {
  it('marks auto-repeat, and never lets it replace a fresh press', () => {
    down('i');
    expect(input.consume()).toEqual({ type: 'inventory' });
    down('ArrowUp', true);
    expect(input.consume()).toEqual({ type: 'move', dx: 0, dy: -1, repeat: true });
    down('g');
    down('ArrowUp', true);
    expect(input.consume()).toEqual({ type: 'pickup' });
  });
  it('follows the newest direction, then falls back to the one still held', () => {
    expect(input.getHeldDirection()).toBeNull();
    down('ArrowUp');
    down('ArrowRight');
    down('ArrowUp', true);
    expect(input.getHeldDirection()).toEqual({ type: 'move', dx: 1, dy: 0 });
    up('ArrowRight');
    expect(input.getHeldDirection()).toEqual({ type: 'move', dx: 0, dy: -1 });
    up('ArrowUp');
    expect(input.getHeldDirection()).toBeNull();
  });
  it('ignores held keys that are not directions', () => {
    down('ArrowLeft');
    down('Shift');
    down('i');
    expect(input.getHeldDirection()).toEqual({ type: 'move', dx: -1, dy: 0 });
  });
  it('lets go when the window loses focus, since the key release never arrives', () => {
    down('ArrowRight');
    listeners.blur();
    expect(input.getHeldDirection()).toBeNull();
  });
});

describe('holding a direction in the dungeon', () => {
  let clock;
  const walker = () => Object.assign(Object.create(Game.prototype), { input, state: 'playing', holdStepAt: 0, getNowMs: () => clock });
  // the actions a hold turns into, with their times
  const actionsOf = (key, ms) => {
    const game = walker();
    const taken = [];
    hold(key, ms, now => { clock = now; const a = game.paceHeldAction(input.consume()); if (a) taken.push({ ...a, at: now - 1000 }); });
    return taken;
  };

  it('a quick tap is exactly one step', () => {
    expect(actionsOf('ArrowRight', 20)).toHaveLength(1);
    expect(actionsOf('ArrowRight', HOLD_DELAY_MS - 20)).toHaveLength(1);
  });
  it('walks at one even pace with no half second stall', () => {
    const steps = actionsOf('ArrowRight', 1600);
    const gaps = steps.slice(1).map((s, i) => s.at - steps[i].at);
    expect(gaps[0]).toBeLessThan(HOLD_DELAY_MS + 2 * FRAME);
    for (const gap of gaps.slice(1)) {
      expect(gap).toBeGreaterThanOrEqual(TRAVEL_STEP_MS);
      expect(gap).toBeLessThan(TRAVEL_STEP_MS + 2 * FRAME);
    }
  });
  it('the drawn hero never jumps or stops while walking', () => {
    const game = walker();
    const motion = new DungeonMotion();
    const hero = { position: { x: 0, y: 0 }, hp: 10 };
    const xs = [];
    hold('ArrowRight', 1600, now => {
      clock = now;
      const a = game.paceHeldAction(input.consume());
      if (a) hero.position = { x: hero.position.x + a.dx, y: 0 };
      if (now > 1400) xs.push(motion.place(hero, now).x); else motion.place(hero, now);
    });
    const moved = xs.slice(1).map((x, i) => x - xs[i]);
    expect(Math.max(...moved)).toBeLessThan(0.35);
    expect(Math.min(...moved)).toBeGreaterThan(0.1);
  });
  it('held attacks and waits do not walk, and are paced too', () => {
    for (const key of ['d', ' ']) {
      const taken = actionsOf(key, 1600);
      expect(taken.some(a => a.type === 'move')).toBe(false);
      expect(taken.length).toBeGreaterThan(5);
      for (let i = 1; i < taken.length; i++) expect(taken[i].at - taken[i - 1].at).toBeGreaterThanOrEqual(TRAVEL_STEP_MS);
    }
  });
  it('a fresh press is never held back', () => {
    const game = walker();
    clock = 1000;
    for (const key of ['ArrowUp', 'ArrowLeft', 'q']) {
      down(key);
      expect(game.paceHeldAction(input.consume())).not.toBeNull();
      up(key);
      clock += 1;
    }
  });
});

describe('holding a direction in town', () => {
  function town() {
    const save = new SaveData();
    const game = makeShellGame(save);
    Object.assign(game, { input, clock: 0, getNowMs: () => game.clock, syncCameraViewport() {}, refreshHubShop() {} });
    initTownFields(game);
    enterTownScene(game);
    Object.assign(game, { townQueue: [], townPanel: null, townVillagers: [] });
    const m = game.townMap;
    for (let y = 1; y < m.height - 1; y++) for (let x = 1; x < m.width - 1; x++) m.setTile(x, y, TILE.FLOOR);
    game.townPlayerPos = { x: 2, y: 10 };
    game.clock = 900;
    updateTown(game, null);
    game.clock = 1000 - FRAME;
    updateTown(game, null);
    return game;
  }
  it.each(['ArrowRight', 'd'])('%s walks at one even speed, drawn without jumps or stops', (key) => {
    const game = town();
    const xs = [];
    hold(key, 1600, now => { game.clock = now; updateTown(game, input.consume()); xs.push(game.townDraw.x); });
    const per = FRAME / TOWN_MOVE_DELAY;
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(per, 5);
  });
  it('a quick tap is one step', () => {
    const game = town();
    hold('ArrowRight', 80, now => { game.clock = now; updateTown(game, input.consume()); });
    expect(game.townPlayerPos.x).toBe(3);
  });
  it('a key held against a building opens it only at its door, and a press there is not canceled by the hold', () => {
    const save = new SaveData();
    for (const k of Object.keys(save.materials)) save.materials[k] = 500;
    rescueVillager(save, 'kael');
    getTown(save).villagers.kael.met = true;
    const spot = { x: 8, y: 12 };
    const placed = placeBuilding(save, 'forge', spot.x, spot.y);
    expect(placed.reason || '').toBe('');
    expect(placed.ok).toBe(true);
    const arrive = (x, y) => {
      const game = makeShellGame(save);
      Object.assign(game, { input, clock: 5000, getNowMs: () => game.clock, syncCameraViewport() {}, refreshHubShop() {} });
      initTownFields(game);
      enterTownScene(game);
      Object.assign(game, { townQueue: [], townPanel: null, townVillagers: [], townPlayerPos: { x, y } });
      return game;
    };
    const door = getDoorstep(placed.building);
    // held already on arrival: no fresh press reaches the town
    const atDoor = arrive(door.x, door.y);
    down('ArrowUp');
    input.consume();
    updateTown(atDoor, null);
    expect(atDoor.townPanel).toBeTruthy();
    expect(input.getHeldDirection()).toBeNull();

    const beside = arrive(door.x + 1, door.y);
    down('ArrowUp');
    input.consume();
    updateTown(beside, null);
    expect(beside.townPanel).toBeNull();
    expect(beside.townTravel).toBeNull();
    // a real press at the same spot walks to the door, even while the key stays down
    down('ArrowUp');
    for (let i = 0; i < 60 && !beside.townPanel; i++) { beside.clock += FRAME; updateTown(beside, input.consume()); }
    expect(beside.townPanel).toBeTruthy();
  });
});
