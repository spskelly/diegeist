import { GameMap } from '../src/game-map.js';
import { TurnSystem } from '../src/turn-system.js';
import { MessageLog } from '../src/message-log.js';
import { createPlayer } from '../src/player.js';
import { Camera } from '../src/camera.js';
import { Entity } from '../src/entity.js';
import { SaveData } from '../src/progression.js';
import { createEmptyMaterials } from '../src/resources.js';
import { createRunTallies } from '../src/game-utils.js';
import { startFloor } from '../src/game-floor.js';
import { startNewRun, finalizeRun } from '../src/game-save.js';
import { TILE } from '../src/constants.js';

export function stubStorage() {
  const data = new Map();
  globalThis.localStorage = {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
  };
  return data;
}

// enough of the Game class for the run modules, without a canvas or a browser
export function makeShellGame(save = new SaveData()) {
  return {
    state: 'town',
    selectedClass: 'fighter',
    saveData: save,
    player: null,
    map: null,
    messageLog: new MessageLog(),
    turnSystem: new TurnSystem(),
    combatVfx: { floatingTexts: [], projectiles: [] },
    canvas: { width: 800, height: 600, getContext: () => ({}) },
    hud: { hudHeight: 100 },
    camera: new Camera(800, 600),
    sprites: null,
    audio: null,
    pendingStashLoadoutItem: null,
    runFinalized: false,
    captureRunItemsForHub() {},
    startFloor() { startFloor(this); },
    finalizeRun(cause) { finalizeRun(this, cause); },
    getCameraZoom: () => 1,
    resizeCanvas() {},
    enterTown(notice) { this.state = 'town'; this.player = null; this.map = null; this.townNotice = notice; },
  };
}

export function startedGame(save) {
  const game = makeShellGame(save);
  startNewRun(game);
  return game;
}

function carve(map, room) {
  for (let y = room.y; y < room.y + room.height; y++) {
    for (let x = room.x; x < room.x + room.width; x++) map.setTile(x, y, TILE.FLOOR);
  }
}

// three rooms joined by a corridor: start, a shrine, a standard room
export function makeRunGame() {
  const game = makeShellGame();
  const map = new GameMap(30, 12);
  const rooms = [
    { x: 1, y: 2, width: 5, height: 5, type: 'start' },
    { x: 9, y: 2, width: 5, height: 5, type: 'standard' },
    { x: 17, y: 2, width: 5, height: 5, type: 'shrine' },
  ];
  rooms.forEach(r => { carve(map, r); map.addRoom(r); });
  for (let x = 5; x < 18; x++) map.setTile(x, 4, map.getTile(x, 4) === TILE.FLOOR ? TILE.FLOOR : TILE.CORRIDOR);
  const player = createPlayer('fighter', 3, 4);
  map.entities.push(player);
  Object.assign(game, {
    state: 'playing', map, player, floorNumber: 1, turnCount: 1, regenCounter: 0, currentRank: 1,
    runMaterials: createEmptyMaterials(), runTallies: createRunTallies(), followers: [], echoDrought: 0,
    runEffects: {}, treePassiveEffects: {},
    runSummary: { classKey: 'fighter', floorsReached: 1, enemiesKilled: 0, currencyEarned: 0, causeOfDeath: null },
  });
  game.turnSystem.addEntity(player);
  return game;
}

export function addEnemy(game, x, y, extra = {}) {
  const enemy = new Entity({ id: `e${x}_${y}`, type: 'enemy', x, y, stats: { CON: 1 }, maxHp: 10, speed: 100, name: 'Dummy' });
  Object.assign(enemy, extra);
  game.map.entities.push(enemy);
  game.turnSystem.addEntity(enemy);
  return enemy;
}
