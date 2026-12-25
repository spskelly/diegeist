import { TILE, TOWN_SIZE } from './constants.js';
import { GameMap } from './game-map.js';
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS } from './town-data.js';

export const SHELTER_POS = { x: 15, y: 15 };
export const SHELTER_ENTRANCE_POS = { x: 16, y: 17 };
export const BEACON_POS = { x: 18, y: 14 };
export const GATE_POS = { x: 15, y: 1 };

// the road east crosses the river on this row
const BRIDGE_ROW = 18;
// river center column before the meander
const RIVER_X = 23;

export const BRIDGE_TILES = [-1, 0, 1].map(dx => ({ x: riverCenter(BRIDGE_ROW) + dx, y: BRIDGE_ROW }));

// unhoused villagers camp on the plaza, which nothing can be built over
const CAMP_SPOTS = [
  [13, 13], [15, 13], [17, 13], [13, 15], [18, 16],
  [13, 17], [18, 18], [14, 14], [17, 16], [14, 18],
];

// horizontal runs [y, firstX, lastX] so the shapes read as landforms
const ROCK_RUNS = [[2, 3, 6], [3, 2, 7], [4, 2, 6], [5, 2, 5], [6, 2, 4], [7, 3, 3]];
const HILL_RUNS = [
  [24, 8, 11], [25, 6, 13], [26, 4, 15], [27, 3, 17], [28, 3, 18], [29, 4, 17], [30, 7, 14],
];
const BORDER_TREES = [
  [1, 0], [2, 0], [3, 0], [6, 0], [7, 0], [9, 0], [19, 0], [20, 0], [27, 0], [28, 0], [30, 0],
  [0, 1], [0, 2], [0, 5], [0, 8], [0, 9], [0, 13], [0, 17], [0, 18], [0, 22], [0, 26], [0, 27],
  [0, 30], [1, 31], [2, 31], [5, 31], [12, 31], [13, 31], [19, 31], [28, 31], [29, 31],
  [31, 2], [31, 3], [31, 8], [31, 12], [31, 20], [31, 21], [31, 27], [31, 30],
];

function riverCenter(y) {
  return RIVER_X + Math.floor(Math.sin(y * 0.4) * 1.5);
}

// only paint over grass, so earlier landmarks win
function paintGrass(map, x, y, tile) {
  if (map.getTile(x, y) === TILE.GRASS) map.setTile(x, y, tile);
}

function paintTerrain(map, bridgeRepaired) {
  for (let y = 0; y < TOWN_SIZE; y++) {
    for (let x = 0; x < TOWN_SIZE; x++) {
      map.setTile(x, y, Math.abs(x - riverCenter(y)) <= 1 ? TILE.TOWN_WATER : TILE.GRASS);
      map.setExplored(x, y, true);
      map.setVisible(x, y, true);
    }
  }
  for (const b of BRIDGE_TILES) map.setTile(b.x, b.y, bridgeRepaired ? TILE.BRIDGE : TILE.BRIDGE_BROKEN);
  for (const [y, from, to] of ROCK_RUNS) {
    for (let x = from; x <= to; x++) map.setTile(x, y, TILE.TOWN_ROCK);
  }
  for (const [y, from, to] of HILL_RUNS) {
    for (let x = from; x <= to; x++) map.setTile(x, y, TILE.TOWN_HILL);
  }
  for (const [x, y] of BORDER_TREES) paintGrass(map, x, y, TILE.TOWN_TREE_FIXED);

  // gate and its wall
  for (let y = GATE_POS.y - 1; y <= GATE_POS.y; y++) {
    for (let x = GATE_POS.x - 1; x <= GATE_POS.x + 1; x++) map.setTile(x, y, TILE.GATE_WALL);
  }
  map.setTile(GATE_POS.x, GATE_POS.y, TILE.DUNGEON_GATE);

  // plaza and shelter
  for (let y = 13; y <= 18; y++) {
    for (let x = 13; x <= 18; x++) map.setTile(x, y, TILE.TOWN_PATH);
  }
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) map.setTile(SHELTER_POS.x + dx, SHELTER_POS.y + dy, TILE.SHELTER);
  }
  map.setTile(SHELTER_ENTRANCE_POS.x, SHELTER_ENTRANCE_POS.y, TILE.SHELTER_ENTRANCE);
  map.setTile(BEACON_POS.x, BEACON_POS.y, TILE.BEACON);

  // roads: north to the gate, east to the bridge, short spurs west and south
  for (let y = GATE_POS.y + 1; y < 13; y++) paintGrass(map, GATE_POS.x, y, TILE.TOWN_PATH);
  for (let x = 19; x < BRIDGE_TILES[0].x; x++) paintGrass(map, x, BRIDGE_ROW, TILE.TOWN_PATH);
  for (let x = 10; x < 13; x++) paintGrass(map, x, 16, TILE.TOWN_PATH);
  for (let y = 19; y <= 22; y++) paintGrass(map, 15, y, TILE.TOWN_PATH);
}

// own-property check so ids like "toString" never match
function townDef(defs, type) {
  return Object.hasOwn(defs, type) ? defs[type] : null;
}

function stampDecor(map, decor) {
  for (const item of decor) {
    const def = item && townDef(DECOR_DEFS, item.type);
    if (!def || !Number.isInteger(item.x) || !Number.isInteger(item.y)) continue;
    let tile = def.walkable ? TILE.DECOR_FLAT : TILE.DECOR_BLOCK;
    if (item.type === 'path') tile = TILE.TOWN_PATH;
    map.setTile(item.x, item.y, tile);
  }
}

function stampBuildings(map, buildings) {
  for (const b of buildings) {
    const def = b && townDef(BUILDING_DEFS, b.type);
    if (!def || !Number.isInteger(b.x) || !Number.isInteger(b.y)) continue;
    for (let dy = 0; dy < def.h; dy++) {
      for (let dx = 0; dx < def.w; dx++) map.setTile(b.x + dx, b.y + dy, TILE.BUILDING);
    }
    map.setTile(b.x + def.doorDx, b.y + def.h, TILE.DOORSTEP);
  }
}

export function buildTownMap(town) {
  const map = new GameMap(TOWN_SIZE, TOWN_SIZE);
  paintTerrain(map, town?.bridgeRepaired === true);
  // decor first: a doorstep laid over a path stays a doorstep
  if (Array.isArray(town?.decor)) stampDecor(map, town.decor);
  if (Array.isArray(town?.buildings)) stampBuildings(map, town.buildings);
  return map;
}

// 4-directional flood over walkable tiles, as "x,y" keys
export function floodTown(map, start) {
  const seen = new Set([`${start.x},${start.y}`]);
  const queue = [start];
  while (queue.length > 0) {
    const { x, y } = queue.pop();
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const key = `${nx},${ny}`;
      if (seen.has(key) || !map.isWalkable(nx, ny)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

export function getCampPos(villagerId) {
  const index = Object.keys(VILLAGER_DEFS).indexOf(villagerId);
  if (index < 0) return null;
  const [x, y] = CAMP_SPOTS[index];
  return { x, y };
}

export function getTownSpawnPos(saveData) {
  const pos = saveData?.townPlayerPos;
  if (Number.isInteger(pos?.x) && Number.isInteger(pos?.y)) {
    const map = buildTownMap(saveData.town);
    // reachable, so a decorated-in pocket cannot trap the player
    if (floodTown(map, SHELTER_ENTRANCE_POS).has(`${pos.x},${pos.y}`)) return { x: pos.x, y: pos.y };
  }
  return { x: SHELTER_ENTRANCE_POS.x, y: SHELTER_ENTRANCE_POS.y + 1 };
}
