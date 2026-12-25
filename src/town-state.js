// pure rules over saveData.town. every operation that refuses changes nothing.

import { TILE, TOWN_SIZE } from './constants.js';
import {
  TOWN_STATE_VERSION, MAX_BUILDING_LEVEL, BUILDING_DEFS, DECOR_DEFS, BRIDGE_COST,
  VILLAGER_DEFS, LORE_PAGES, TOME_DEFS, BREW_DEFS, BLESSING_DEFS, RUMOR_DEFS,
  BOUNTY_DEFS, WAYPOINT_DEFS,
} from './town-data.js';
import { buildTownMap, floodTown, SHELTER_POS, SHELTER_ENTRANCE_POS, GATE_POS } from './town.js';

const DEED_STATS = [
  'kills_wilds', 'kills_cave', 'kills_dungeon', 'bosses', 'deepest', 'returns',
  'tempers', 'purchases', 'lore', 'echoes', 'recalls',
];
const RESTORATION_WEIGHTS = { residents: 20, buildings: 20, levels: 20, wishes: 30, lore: 10 };
const PLACEMENT_KINDS = ['near', 'far', 'decor', 'central', 'isolated'];

// own-property lookup so ids like "toString" never match
function stateDef(defs, id) {
  return typeof id === 'string' && Object.hasOwn(defs, id) ? defs[id] : null;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

function toCount(value, fallback = 0) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function uniqueKnown(list, isKnown) {
  return [...new Set(asList(list).filter(v => typeof v === 'string' && isKnown(v)))];
}

export function createTownState() {
  return {
    version: TOWN_STATE_VERSION,
    buildings: [],
    decor: [],
    designs: Object.keys(DECOR_DEFS).filter(type => DECOR_DEFS[type].starter),
    villagers: {},
    deeds: Object.fromEntries(DEED_STATS.map(stat => [stat, 0])),
    lore: [],
    bridgeRepaired: false,
    beacon: { level: 0, progress: 0 },
    rank: { unlocked: 1, selected: 1 },
    startFloor: 1,
    tomes: { known: [], slotted: [] },
    prep: { brews: {}, blessings: [], rumor: null, bounties: [] },
    offers: { rumors: [], bounties: [], market: [] },
    homecoming: null,
    portal: false,
    launch: null,
    draughtOwed: false,
    // story beats already played, and how the last run ended (villagers react to it)
    shown: { intro: false, milestones: [] },
    hints: [],
    lastReturn: null,
  };
}

const TOWN_HINTS = ['recall', 'build', 'wish'];

export function getFootprint(type, x, y) {
  const def = stateDef(BUILDING_DEFS, type);
  return def ? { x, y, w: def.w, h: def.h } : null;
}

export function getDoorstep(building) {
  const def = stateDef(BUILDING_DEFS, building?.type);
  return def ? { x: building.x + def.doorDx, y: building.y + def.h } : null;
}

// chebyshev gap between rects: 0 overlap, 1 touching
export function rectGap(a, b) {
  const dx = Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1));
  const dy = Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1));
  return Math.max(dx, dy);
}

// --- geometry ---

// why these buildings and decor would strand a door or the gate, or null
function findCutOff(town) {
  const reach = floodTown(buildTownMap(town), SHELTER_ENTRANCE_POS);
  const has = (p) => reach.has(`${p.x},${p.y}`);
  if (!has(GATE_POS)) return 'That would block the way to the dungeon gate.';
  if (!town.buildings.every(b => has(getDoorstep(b)))) return 'That would leave a door with no way to reach it.';
  return null;
}

// `town` holds the other buildings only. returns a reason or null.
function findBuildingBlocker(town, building) {
  const rect = getFootprint(building.type, building.x, building.y);
  const map = buildTownMap(town);
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (!map.inBounds(x, y)) return 'That would hang off the edge of town.';
      const tile = map.getTile(x, y);
      if (tile === TILE.DOORSTEP) return 'That would cover another door.';
      if (tile !== TILE.GRASS) return 'It needs clear, open grass.';
    }
  }
  const door = getDoorstep(building);
  if (!map.isWalkable(door.x, door.y)) return 'The door would have nowhere to open.';
  return findCutOff({ ...town, buildings: [...town.buildings, building] });
}

function findDecorBlocker(town, type, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'That is not a spot in town.';
  if (town.decor.some(d => d.x === x && d.y === y)) return 'Something is already there.';
  const map = buildTownMap(town);
  if (map.getTile(x, y) !== TILE.GRASS) return 'Decorations need clear, open grass.';
  if (DECOR_DEFS[type].walkable) return null;
  return findCutOff({ ...town, decor: [...town.decor, { type, x, y }] });
}

// --- normalizing ---

function normalizeBuildings(raw, town) {
  for (const b of asList(raw)) {
    if (!isRecord(b) || !stateDef(BUILDING_DEFS, b.type)) continue;
    if (!Number.isInteger(b.x) || !Number.isInteger(b.y)) continue;
    if (town.buildings.some(o => o.type === b.type)) continue;
    const taken = town.buildings.some(o => o.id === b.id);
    const building = {
      id: typeof b.id === 'string' && b.id && !taken ? b.id : newBuildingId(town, b.type),
      type: b.type,
      x: b.x,
      y: b.y,
      level: Math.min(MAX_BUILDING_LEVEL, Math.max(1, toCount(b.level, 1))),
    };
    if (!findBuildingBlocker(town, building)) town.buildings.push(building);
  }
}

// a path or flowerbed may sit under a doorstep, so doorsteps accept walkable decor
function normalizeDecor(raw, town) {
  for (const d of asList(raw)) {
    if (!isRecord(d) || !stateDef(DECOR_DEFS, d.type)) continue;
    const underDoor = DECOR_DEFS[d.type].walkable
      && town.buildings.some(b => getDoorstep(b).x === d.x && getDoorstep(b).y === d.y)
      && !town.decor.some(o => o.x === d.x && o.y === d.y)
      && buildTownMap({ bridgeRepaired: town.bridgeRepaired }).getTile(d.x, d.y) === TILE.GRASS;
    if (underDoor || !findDecorBlocker(town, d.type, d.x, d.y)) town.decor.push({ type: d.type, x: d.x, y: d.y });
  }
}

function normalizeVillagers(raw, town) {
  if (!isRecord(raw)) return;
  for (const [id, def] of Object.entries(VILLAGER_DEFS)) {
    const v = Object.hasOwn(raw, id) ? raw[id] : null;
    if (!isRecord(v)) continue;
    town.villagers[id] = {
      rescuedAt: toCount(v.rescuedAt),
      met: v.met === true,
      revealed: uniqueKnown(v.revealed, w => def.wishes.some(wish => wish.id === w)),
      given: uniqueKnown(v.given, w => def.wishes.some(wish => wish.id === w && wish.check.kind === 'give')),
      gift: v.gift === true,
      seen: uniqueKnown(v.seen, () => true),
    };
  }
}

function normalizeChoices(raw, town) {
  const tomes = isRecord(raw.tomes) ? raw.tomes : {};
  town.tomes.known = uniqueKnown(tomes.known, id => stateDef(TOME_DEFS, id));
  town.tomes.slotted = uniqueKnown(tomes.slotted, id => town.tomes.known.includes(id));

  const prep = isRecord(raw.prep) ? raw.prep : {};
  for (const [id, count] of Object.entries(isRecord(prep.brews) ? prep.brews : {})) {
    if (stateDef(BREW_DEFS, id) && toCount(count) > 0) town.prep.brews[id] = toCount(count);
  }
  town.prep.blessings = uniqueKnown(prep.blessings, id => stateDef(BLESSING_DEFS, id));
  town.prep.rumor = stateDef(RUMOR_DEFS, prep.rumor) ? prep.rumor : null;
  town.prep.bounties = uniqueKnown(prep.bounties, id => stateDef(BOUNTY_DEFS, id));

  const offers = isRecord(raw.offers) ? raw.offers : {};
  town.offers.rumors = uniqueKnown(offers.rumors, id => stateDef(RUMOR_DEFS, id));
  town.offers.bounties = uniqueKnown(offers.bounties, id => stateDef(BOUNTY_DEFS, id));
  town.offers.market = asList(offers.market).filter(isRecord);
}

// total: any input gives a valid state
export function normalizeTownState(raw) {
  const town = createTownState();
  if (!isRecord(raw)) return town;
  // the bridge first, since it decides what is reachable
  town.bridgeRepaired = raw.bridgeRepaired === true;
  normalizeBuildings(raw.buildings, town);
  normalizeDecor(raw.decor, town);
  town.designs = uniqueKnown([...town.designs, ...asList(raw.designs)], type => stateDef(DECOR_DEFS, type));
  normalizeVillagers(raw.villagers, town);
  for (const stat of DEED_STATS) town.deeds[stat] = toCount(raw.deeds?.[stat]);
  town.lore = uniqueKnown(raw.lore, id => LORE_PAGES.some(page => page.id === id));
  town.beacon = { level: toCount(raw.beacon?.level), progress: toCount(raw.beacon?.progress) };
  const unlocked = Math.max(1, toCount(raw.rank?.unlocked, 1));
  town.rank = { unlocked, selected: Math.min(unlocked, Math.max(1, toCount(raw.rank?.selected, 1))) };
  if (WAYPOINT_DEFS.some(w => w.floor === raw.startFloor)) town.startFloor = raw.startFloor;
  normalizeChoices(raw, town);
  town.homecoming = isRecord(raw.homecoming) ? raw.homecoming : null;
  town.portal = raw.portal === true;
  town.launch = isRecord(raw.launch) ? raw.launch : null;
  town.draughtOwed = raw.draughtOwed === true;
  town.shown.intro = raw.shown?.intro === true;
  town.shown.milestones = [25, 50, 75, 100].filter(step => asList(raw.shown?.milestones).includes(step));
  town.hints = TOWN_HINTS.filter(id => asList(raw.hints).includes(id));
  const last = raw.lastReturn;
  if (isRecord(last)) {
    town.lastReturn = { cause: typeof last.cause === 'string' ? last.cause : null, bosses: toCount(last.bosses), newDeepest: last.newDeepest === true };
  }
  return town;
}

// --- saves from the September 2026 town ---

// what that town charged, for paying back what has no place here
const SEPTEMBER_COSTS = {
  farm: [{ timber: 20 }, { timber: 30, stone: 10 }, { stone: 20, iron: 10 }],
  mine: [{ timber: 20 }, { timber: 15, stone: 15 }, { stone: 20, iron: 10 }],
  watchtower: [{ timber: 15 }, { timber: 20, stone: 10 }, { stone: 15, iron: 10 }],
  library: [{ stone: 20, iron: 10 }, { iron: 15, crystal: 5 }, { crystal: 15, aether: 5 }],
  forge: [{ timber: 20, stone: 15 }, { stone: 20, iron: 15 }, { iron: 20, crystal: 10 }],
  apothecary: [{ timber: 15, stone: 10 }, { stone: 20, iron: 10 }, { iron: 15, crystal: 10 }],
  shrine: [{ stone: 15, iron: 10 }, { iron: 15, crystal: 10 }, { crystal: 10, aether: 5 }],
};
const SEPTEMBER_BLUEPRINTS = ['forge', 'apothecary', 'shrine'];
const SEPTEMBER_BREWS = {
  'Minor Health Potion': { timber: 3 }, 'Major Health Potion': { stone: 4 }, 'Speed Potion': { iron: 3 }, 'Invisibility Potion': { iron: 3 },
};

// the closest spot to where the building stood, since footprints and terrain differ
function findNearestSpot(town, type, x, y) {
  const spots = [];
  for (let sy = 0; sy < TOWN_SIZE; sy++) for (let sx = 0; sx < TOWN_SIZE; sx++) spots.push({ x: sx, y: sy, d: (sx - x) ** 2 + (sy - y) ** 2 });
  spots.sort((a, b) => a.d - b.d);
  return spots.find(spot => !findBuildingBlocker(town, { type, x: spot.x, y: spot.y })) || null;
}

// runs once, when a save has no town of the new kind yet
export function adoptSeptemberTown(save, old) {
  const town = getTown(save);
  const payBack = cost => { for (const [key, n] of Object.entries(cost)) save.materials[key] += n; };
  for (const b of asList(old.buildings)) {
    const costs = isRecord(b) ? stateDef(SEPTEMBER_COSTS, b.type) : null;
    if (!costs) continue;
    const level = Math.min(MAX_BUILDING_LEVEL, Math.max(1, toCount(b.level, 1)));
    rescueVillager(save, BUILDING_DEFS[b.type].villager);
    const middle = TOWN_SIZE / 2;
    const spot = town.buildings.some(o => o.type === b.type) ? null
      : findNearestSpot(town, b.type, Number.isInteger(b.x) ? b.x : middle, Number.isInteger(b.y) ? b.y : middle);
    if (spot) town.buildings.push({ id: newBuildingId(town, b.type), type: b.type, x: spot.x, y: spot.y, level });
    else costs.slice(0, level).forEach(payBack);
  }
  // here a building is learned by finding the villager who runs it
  for (const type of asList(old.blueprints)) {
    if (SEPTEMBER_BLUEPRINTS.includes(type)) rescueVillager(save, BUILDING_DEFS[type].villager);
  }
  for (const potion of asList(old.brewedPotions)) payBack((isRecord(potion) && stateDef(SEPTEMBER_BREWS, potion.name)) || {});
  if (isRecord(old.preRunBlessing)) payBack({ aether: 2 });
}

export function getTown(save) {
  const town = save.town;
  const usable = isRecord(town) && town.version === TOWN_STATE_VERSION
    && Array.isArray(town.buildings) && Array.isArray(town.decor) && isRecord(town.villagers) && isRecord(town.deeds);
  if (!usable) save.town = normalizeTownState(town);
  return save.town;
}

// --- one-time hints ---

export function isTownHintSeen(save, id) {
  return asList(getTown(save).hints).includes(id);
}

// true only the first time, so the caller can show the hint right then
export function markTownHint(save, id) {
  if (!TOWN_HINTS.includes(id) || isTownHintSeen(save, id)) return false;
  const town = getTown(save);
  town.hints = [...asList(town.hints), id];
  return true;
}

// --- materials ---

function townCanPay(save, cost) {
  return Object.entries(cost).every(([key, n]) => Number.isFinite(save.materials?.[key]) && save.materials[key] >= n);
}

function townPay(save, cost) {
  for (const [key, n] of Object.entries(cost)) save.materials[key] -= n;
}

// --- buildings ---

function newBuildingId(town, type) {
  let id = `bld_${type}`;
  while (town.buildings.some(b => b.id === id)) id += '_';
  return id;
}

export function canPlaceBuilding(save, type, x, y, { ignoreId } = {}) {
  const town = getTown(save);
  const no = (reason) => ({ ok: false, reason });
  const def = stateDef(BUILDING_DEFS, type);
  if (!def) return no('No one knows how to build that.');
  if (!Number.isInteger(x) || !Number.isInteger(y)) return no('That is not a spot in town.');
  const moving = town.buildings.find(b => b.id === ignoreId && b.type === type);
  if (ignoreId !== undefined && !moving) return no('There is no such building to move.');
  if (!moving) {
    if (town.buildings.some(b => b.type === type)) return no(`The town already has a ${def.name}.`);
    if (!isBlueprintKnown(save, type)) return no(`Nobody here knows how to build a ${def.name} yet.`);
    if (!townCanPay(save, def.costs[0])) return no('You do not have the materials.');
  }
  const others = { ...town, buildings: town.buildings.filter(b => b !== moving) };
  const reason = findBuildingBlocker(others, { type, x, y });
  return reason ? no(reason) : { ok: true, reason: '' };
}

export function placeBuilding(save, type, x, y) {
  const check = canPlaceBuilding(save, type, x, y);
  if (!check.ok) return { ...check, building: null };
  const town = getTown(save);
  townPay(save, BUILDING_DEFS[type].costs[0]);
  const building = { id: newBuildingId(town, type), type, x, y, level: 1 };
  town.buildings.push(building);
  return { ...check, building };
}

export function moveBuilding(save, id, x, y) {
  const building = getTown(save).buildings.find(b => b.id === id);
  if (!building) return { ok: false, reason: 'There is no such building to move.', building: null };
  const check = canPlaceBuilding(save, building.type, x, y, { ignoreId: id });
  if (!check.ok) return { ...check, building: null };
  building.x = x;
  building.y = y;
  return { ...check, building };
}

export function upgradeBuilding(save, id) {
  const building = getTown(save).buildings.find(b => b.id === id);
  const no = (reason) => ({ ok: false, reason, building: null });
  if (!building) return no('There is no such building.');
  if (building.level >= MAX_BUILDING_LEVEL) return no('It is already as fine as it can be.');
  if (!isBlueprintKnown(save, building.type)) return no('Nobody here knows how to improve it yet.');
  const cost = BUILDING_DEFS[building.type].costs[building.level];
  if (!townCanPay(save, cost)) return no('You do not have the materials.');
  townPay(save, cost);
  building.level += 1;
  return { ok: true, reason: '', building };
}

// --- decor and bridge ---

export function canPlaceDecor(save, type, x, y) {
  const town = getTown(save);
  const def = stateDef(DECOR_DEFS, type);
  let reason = null;
  if (!def) reason = 'There is no such decoration.';
  else if (!town.designs.includes(type)) reason = `You have not found the design for a ${def.name} yet.`;
  else if (!townCanPay(save, def.cost)) reason = 'You do not have the materials.';
  else reason = findDecorBlocker(town, type, x, y);
  return reason ? { ok: false, reason } : { ok: true, reason: '' };
}

export function placeDecor(save, type, x, y) {
  const check = canPlaceDecor(save, type, x, y);
  if (!check.ok) return { ...check, decor: null };
  townPay(save, DECOR_DEFS[type].cost);
  const decor = { type, x, y };
  getTown(save).decor.push(decor);
  return { ...check, decor };
}

export function removeDecorAt(save, x, y) {
  const town = getTown(save);
  const index = town.decor.findIndex(d => d.x === x && d.y === y);
  if (index < 0) return { ok: false, reason: 'There is nothing there to take up.', decor: null };
  const [decor] = town.decor.splice(index, 1);
  for (const [key, n] of Object.entries(stateDef(DECOR_DEFS, decor.type)?.cost || {})) {
    save.materials[key] = (save.materials[key] || 0) + n;
  }
  return { ok: true, reason: '', decor };
}

export function repairBridge(save) {
  const town = getTown(save);
  if (town.bridgeRepaired) return { ok: false, reason: 'The bridge already stands.' };
  if (!townCanPay(save, BRIDGE_COST)) return { ok: false, reason: 'You do not have the materials.' };
  townPay(save, BRIDGE_COST);
  town.bridgeRepaired = true;
  return { ok: true, reason: '' };
}

// --- villagers, designs, lore, deeds ---

function villagerState(save, id) {
  return stateDef(VILLAGER_DEFS, id) ? getTown(save).villagers[id] || null : null;
}

export function rescueVillager(save, id) {
  if (!stateDef(VILLAGER_DEFS, id) || villagerState(save, id)) return false;
  getTown(save).villagers[id] = {
    rescuedAt: asList(save.runHistory).length, met: false, revealed: [], given: [], gift: false, seen: [],
  };
  return true;
}

export function isBlueprintKnown(save, type) {
  const def = stateDef(BUILDING_DEFS, type);
  return !!def && !!villagerState(save, def.villager);
}

export function unlockDesign(save, type) {
  const town = getTown(save);
  if (!stateDef(DECOR_DEFS, type) || town.designs.includes(type)) return false;
  town.designs.push(type);
  return true;
}

export function addLore(save, id) {
  const town = getTown(save);
  if (!LORE_PAGES.some(page => page.id === id) || town.lore.includes(id)) return false;
  town.lore.push(id);
  // the lore deed tracks pages held, so it never needs a separate tally
  setDeedMax(save, 'lore', town.lore.length);
  return true;
}

export function addDeed(save, stat, n = 1) {
  const deeds = getTown(save).deeds;
  if (!DEED_STATS.includes(stat)) return 0;
  deeds[stat] = toCount(deeds[stat]) + toCount(n);
  return deeds[stat];
}

export function setDeedMax(save, stat, n) {
  const deeds = getTown(save).deeds;
  if (!DEED_STATS.includes(stat)) return 0;
  deeds[stat] = Math.max(toCount(deeds[stat]), toCount(n));
  return deeds[stat];
}

// --- wishes ---

function terrainRects(map, tile) {
  const out = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.getTile(x, y) === tile) out.push({ x, y, w: 1, h: 1 });
    }
  }
  return out;
}

function targetRects(target, buildings, decor) {
  if (stateDef(BUILDING_DEFS, target)) {
    return buildings.filter(b => b.type === target).map(b => getFootprint(b.type, b.x, b.y));
  }
  if (stateDef(DECOR_DEFS, target)) {
    return decor.filter(d => d.type === target).map(d => ({ x: d.x, y: d.y, w: 1, h: 1 }));
  }
  const tiles = { water: TILE.TOWN_WATER, rock: TILE.TOWN_ROCK, hill: TILE.TOWN_HILL };
  return terrainRects(buildTownMap(), tiles[target]);
}

function isPlacementMet(check, home, buildings, decor) {
  const rect = getFootprint(home.type, home.x, home.y);
  const within = (other) => rectGap(rect, other) <= check.dist;
  if (check.kind === 'near') return targetRects(check.target, buildings, decor).some(within);
  if (check.kind === 'far') return targetRects(check.target, buildings, decor).every(o => rectGap(rect, o) >= check.dist);
  if (check.kind === 'decor') return targetRects(check.target, buildings, decor).filter(within).length >= check.count;
  // the shelter counts as a neighbor
  const neighbors = [
    { ...SHELTER_POS, w: 2, h: 2 },
    ...buildings.filter(b => b.type !== home.type).map(b => getFootprint(b.type, b.x, b.y)),
  ].filter(within).length;
  return check.kind === 'central' ? neighbors >= check.count : neighbors <= check.max;
}

// `wish` may be a wish object or its id
export function isWishMet(save, villagerId, wish, opts = {}) {
  const state = villagerState(save, villagerId);
  const wishId = typeof wish === 'string' ? wish : wish?.id;
  const found = state && VILLAGER_DEFS[villagerId].wishes.find(w => w.id === wishId);
  if (!found) return false;
  const town = getTown(save);
  const check = found.check;
  if (check.kind === 'deed') return toCount(town.deeds[check.stat]) >= check.count;
  if (check.kind === 'give') return state.given.includes(found.id);
  const buildings = opts.buildings || town.buildings;
  const home = buildings.find(b => b.type === VILLAGER_DEFS[villagerId].building);
  return !!home && isPlacementMet(check, home, buildings, opts.decor || town.decor);
}

export function revealWish(save, villagerId) {
  const state = villagerState(save, villagerId);
  if (!state) return null;
  const wish = VILLAGER_DEFS[villagerId].wishes.find(w => !state.revealed.includes(w.id));
  if (!wish) return null;
  state.revealed.push(wish.id);
  return wish;
}

export function deliverWish(save, villagerId, wishId) {
  const state = villagerState(save, villagerId);
  const wish = state && VILLAGER_DEFS[villagerId].wishes.find(w => w.id === wishId && w.check.kind === 'give');
  if (!wish) return { ok: false, reason: 'There is nothing to hand over.' };
  if (state.given.includes(wish.id)) return { ok: false, reason: 'You already delivered that.' };
  if (!townCanPay(save, wish.check.cost)) return { ok: false, reason: 'You do not have the materials.' };
  townPay(save, wish.check.cost);
  state.given.push(wish.id);
  return { ok: true, reason: '' };
}

export function getVillagerStatus(save, id) {
  const def = stateDef(VILLAGER_DEFS, id);
  if (!def) return null;
  const state = villagerState(save, id);
  const home = getTown(save).buildings.find(b => b.type === def.building);
  const wishes = def.wishes.map(wish => ({
    wish,
    revealed: !!state && state.revealed.includes(wish.id),
    met: isWishMet(save, id, wish),
  }));
  const metCount = wishes.filter(w => w.met).length;
  let mood = 'camping';
  if (state && home) mood = metCount >= 3 ? 'delighted' : metCount === 2 ? 'content' : 'settled';
  return { id, rescued: !!state, housed: !!state && !!home, level: home ? home.level : 0, wishes, metCount, mood };
}

export function claimGifts(save) {
  const earned = Object.keys(VILLAGER_DEFS).filter(id => {
    const state = villagerState(save, id);
    return state && !state.gift && getVillagerStatus(save, id).metCount === VILLAGER_DEFS[id].wishes.length;
  });
  for (const id of earned) villagerState(save, id).gift = true;
  return earned;
}

export function previewPlacement(save, type, x, y, { ignoreId } = {}) {
  const def = stateDef(BUILDING_DEFS, type);
  if (!def || !Number.isInteger(x) || !Number.isInteger(y)) return [];
  const town = getTown(save);
  const buildings = [...town.buildings.filter(b => b.id !== ignoreId && b.type !== type), { type, x, y, level: 1 }];
  const out = [];
  for (const [villagerId, villager] of Object.entries(VILLAGER_DEFS)) {
    if (!villagerState(save, villagerId)) continue;
    for (const wish of villager.wishes) {
      if (!PLACEMENT_KINDS.includes(wish.check.kind)) continue;
      const before = isWishMet(save, villagerId, wish);
      const after = isWishMet(save, villagerId, wish, { buildings });
      if (before !== after || villager.building === type) out.push({ villagerId, wish, before, after });
    }
  }
  return out;
}

// --- output and restoration ---

export function getEffectiveLevel(save, type) {
  const building = getTown(save).buildings.find(b => b.type === type);
  if (!building) return 0;
  return isBlueprintKnown(save, type) ? building.level : Math.min(building.level, 1);
}

export function getOutputMultiplier(save, type) {
  const def = stateDef(BUILDING_DEFS, type);
  return def ? 1 + 0.1 * getVillagerStatus(save, def.villager).metCount : 1;
}

export function getRestoration(save) {
  const town = getTown(save);
  const ids = Object.keys(VILLAGER_DEFS);
  const total = Object.keys(BUILDING_DEFS).length;
  const parts = {
    residents: { have: ids.filter(id => villagerState(save, id)).length, total: ids.length },
    buildings: { have: town.buildings.length, total },
    levels: { have: town.buildings.reduce((sum, b) => sum + b.level, 0), total: total * MAX_BUILDING_LEVEL },
    wishes: {
      have: ids.reduce((sum, id) => sum + getVillagerStatus(save, id).metCount, 0),
      total: ids.reduce((sum, id) => sum + VILLAGER_DEFS[id].wishes.length, 0),
    },
    lore: { have: town.lore.length, total: LORE_PAGES.length },
  };
  const score = Object.entries(parts)
    .reduce((sum, [key, p]) => sum + RESTORATION_WEIGHTS[key] * p.have / p.total, 0);
  // the epsilon absorbs float error so a full town reads 100
  return { percent: Math.floor(score + 1e-9), ...parts };
}

export function getUnlockedWaypoints(save) {
  const deepest = getTown(save).deeds.deepest;
  const { percent } = getRestoration(save);
  return WAYPOINT_DEFS
    .filter(w => w.floor === 1 || (deepest >= w.floor && percent >= w.restoration))
    .map(w => w.floor);
}
