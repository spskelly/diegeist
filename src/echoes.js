// src/echoes.js
// the dungeon side of the town: echoes, the villagers who follow you out of
// them, and the recall portal
import { TILE, getBiome } from './constants.js';
import { ECHO_POOLS, LORE_PAGES, VILLAGER_DEFS } from './town-data.js';
import { getTown, rescueVillager, unlockDesign, addLore, addDeed } from './town-state.js';
import { settleReturn } from './town-services.js';
import { BIOME_MATERIALS, createEmptyMaterials, scaleMaterials } from './resources.js';
import { persistSaveData } from './progression.js';
import { applyMaterialBonus } from './game-utils.js';
import { saveRunState, loadRunState, readRunSnapshot, writeRunSnapshot, removeRunSnapshot } from './game-save.js';

const ECHO_BIOMES = ['wilds', 'cave', 'dungeon', 'eldritch'];
const ECHO_VILLAGER_CHANCE = 0.45;
const ECHO_PITY = 3;

function echoFloor(floorNumber) {
  return Number.isFinite(floorNumber) ? Math.max(1, floorNumber) : 1;
}

function echoPool(floorNumber, key) {
  const depth = ECHO_BIOMES.indexOf(getBiome(echoFloor(floorNumber)));
  return ECHO_BIOMES.slice(0, depth + 1).flatMap(biome => ECHO_POOLS[biome][key]);
}

function echoPick(list, rng) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

function echoCache(floorNumber) {
  const floor = echoFloor(floorNumber);
  const { primary, secondary } = BIOME_MATERIALS[getBiome(floor)] || BIOME_MATERIALS.wilds;
  const materials = { [primary]: 8 + floor };
  if (secondary) materials[secondary] = (materials[secondary] || 0) + 4 + Math.floor(floor / 2);
  return { kind: 'materials', materials };
}

// drought counts the echoes opened since the last villager
export function rollEchoContents(save, floorNumber, pendingVillagerIds, rng = Math.random, drought = 0) {
  const town = getTown(save);
  const pending = new Set(pendingVillagerIds || []);
  const missing = id => !town.villagers[id] && !pending.has(id);
  for (const id of ['lena', 'kael']) {
    if (missing(id)) return { kind: 'villager', id };
  }

  const villagers = echoPool(floorNumber, 'villagers').filter(missing);
  if (villagers.length > 0 && (drought >= ECHO_PITY || rng() < ECHO_VILLAGER_CHANCE)) {
    return { kind: 'villager', id: echoPick(villagers, rng) };
  }
  const decor = echoPool(floorNumber, 'decor').filter(id => !town.designs.includes(id) && !pending.has(id));
  if (decor.length > 0) return { kind: 'decor', id: echoPick(decor, rng) };
  const pages = LORE_PAGES.filter(p => !town.lore.includes(p.id) && !pending.has(p.id));
  if (pages.length > 0) return { kind: 'lore', id: pages[0].id };
  return echoCache(floorNumber);
}

function reachableFloorTiles(map, start) {
  const seen = new Set([`${start.x},${start.y}`]);
  const queue = [{ x: start.x, y: start.y }];
  const tiles = [];
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (map.getTile(x, y) === TILE.FLOOR) tiles.push({ x, y });
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || !(map.isWalkable(nx, ny) || map.getTile(nx, ny) === TILE.DOOR)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return tiles;
}

export function placeEchoes(game, rng = Math.random) {
  const map = game.map;
  map.echoes = [];
  map.followerTrail = [];
  setFollowers(game, game.followers || []);
  if (!game.saveData) return;

  const occupied = p => map.items.some(i => i.position.x === p.x && i.position.y === p.y)
    || map.entities.some(e => e.position.x === p.x && e.position.y === p.y);
  const inRoom = (r, p) => p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;
  const barred = map.rooms.filter(r => r.type === 'start' || r.type === 'boss');
  const open = reachableFloorTiles(map, game.player.position)
    .filter(p => !occupied(p) && !barred.some(r => inRoom(r, p)));

  const shuffled = list => list.map(v => [rng(), v]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
  const sideRooms = map.rooms.filter(r => !barred.includes(r) && open.some(p => inRoom(r, p)));
  const rooms = [
    ...shuffled(sideRooms.filter(r => r.type !== 'standard')),
    ...shuffled(sideRooms.filter(r => r.type === 'standard')),
  ];

  const pending = [...game.followers];
  const count = 1 + Math.max(0, game.treePassiveEffects?.extra_echoes || 0);
  for (let i = 0; i < count; i++) {
    const free = open.filter(p => !map.echoes.some(e => e.x === p.x && e.y === p.y));
    if (free.length === 0) break;
    const room = rooms[i % rooms.length];
    const inChosen = room ? free.filter(p => inRoom(room, p)) : [];
    const spot = echoPick(inChosen.length > 0 ? inChosen : free, rng);
    const contents = rollEchoContents(game.saveData, game.floorNumber, pending, rng, game.echoDrought || 0);
    if (contents.id) pending.push(contents.id);
    const echo = { x: spot.x, y: spot.y, contents, opened: false };
    if (game.treePassiveEffects?.mark_echoes) {
      echo.marked = true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) map.setExplored(spot.x + dx, spot.y + dy, true);
      }
    }
    map.echoes.push(echo);
  }
}

// the map carries the list so the renderer can draw them
export function setFollowers(game, ids) {
  game.followers = ids;
  if (game.map) game.map.followers = ids;
}

// contents were rolled when the floor was built and may have gone stale since
function echoStillGood(game, contents) {
  const town = getTown(game.saveData);
  const { kind, id } = contents || {};
  if (kind === 'villager') return !!VILLAGER_DEFS[id] && !town.villagers[id] && !(game.followers || []).includes(id);
  if (kind === 'decor') return Object.values(ECHO_POOLS).some(p => p.decor.includes(id)) && !town.designs.includes(id);
  if (kind === 'lore') return LORE_PAGES.some(p => p.id === id) && !town.lore.includes(id);
  return kind === 'materials' && !!contents.materials;
}

export function openEcho(game, echo) {
  const save = game.saveData;
  if (!save || !echo || echo.opened) return false;
  echo.opened = true;
  const contents = echoStillGood(game, echo.contents) ? echo.contents : echoCache(game.floorNumber);
  const say = text => game.messageLog.add(text, game.turnCount, '#9fe4ff');
  game.echoDrought = contents.kind === 'villager' ? 0 : (game.echoDrought || 0) + 1;

  if (contents.kind === 'villager') {
    setFollowers(game, [...(game.followers || []), contents.id]);
    say(`An echo stirs: ${VILLAGER_DEFS[contents.id].name} follows you. Get them out alive.`);
  } else if (contents.kind === 'decor') {
    unlockDesign(save, contents.id);
    say(`The echo holds a design: ${contents.id}.`);
  } else if (contents.kind === 'lore') {
    addLore(save, contents.id);
    say(`The echo holds a page: ${LORE_PAGES.find(p => p.id === contents.id).title}.`);
  } else {
    const found = {};
    for (const [type, qty] of Object.entries(contents.materials)) found[type] = applyMaterialBonus(game, qty);
    save.addMaterials(found);
    say(`The echo holds a cache: ${Object.entries(found).map(([t, q]) => `+${q} ${t}`).join(', ')}.`);
  }

  if (game.runTallies) game.runTallies.echoes++;
  addDeed(save, 'echoes', 1);
  persistSaveData(save);
  return true;
}

export function onPlayerMoved(game, from) {
  const map = game.map;
  const { x, y } = game.player.position;
  if (!map || (from.x === x && from.y === y)) return;
  map.followerTrail = [{ x: from.x, y: from.y }, ...(map.followerTrail || [])].slice(0, 12);
  const echo = (map.echoes || []).find(e => !e.opened && e.x === x && e.y === y);
  if (echo) openEcho(game, echo);
}

function rescueFollowers(game) {
  const rescued = (game.followers || []).filter(id => VILLAGER_DEFS[id] && rescueVillager(game.saveData, id));
  for (const id of rescued) game.messageLog.add(`${VILLAGER_DEFS[id].name} is safe in Hollowmere.`, game.turnCount, '#9fe4ff');
  setFollowers(game, []);
  return rescued;
}

export function secureFollowers(game) {
  if (!game.saveData || !game.followers?.length) return [];
  const rescued = rescueFollowers(game);
  persistSaveData(game.saveData);
  return rescued;
}

export function loseFollowers(game) {
  // the log is hidden by the death screens, so the summary carries the names too
  if (game.runSummary) game.runSummary.lost = [...(game.followers || [])];
  for (const id of game.followers || []) {
    game.messageLog.add(`${VILLAGER_DEFS[id]?.name || id} was lost in the dark. Their echo will return.`, game.turnCount, '#ff9a9a');
  }
  setFollowers(game, []);
}

// ---- recall ----

function findDraught(player) {
  return [...player.belt, ...player.inventory].find(i => i?.effect === 'recall') || null;
}

export function getRecallRefusal(game) {
  if (game.state !== 'playing' || !game.saveData || !game.player?.isAlive()) return 'You cannot recall now.';
  if (!findDraught(game.player)) return 'You have no Recall Draught.';
  const { x, y } = game.player.position;
  for (const enemy of game.map.entities) {
    if (enemy.type !== 'enemy' || !enemy.isAlive()) continue;
    const reach = Math.max(Math.abs(enemy.position.x - x), Math.abs(enemy.position.y - y));
    if (reach <= (enemy.isFloorBoss ? 2 : 1)) return 'Something is too close. The draught will not take hold.';
  }
  return null;
}

// removes one draught and hands back a way to undo that
function takeDraught(player, item) {
  const list = player.belt.includes(item) ? player.belt : player.inventory;
  const index = list.indexOf(item);
  if ((item.count || 1) > 1) {
    item.count--;
    return () => { item.count++; };
  }
  if (list === player.belt) {
    list[index] = null;
    return () => { list[index] = item; };
  }
  list.splice(index, 1);
  return () => { list.splice(index, 0, item); };
}

export function useRecall(game, item = null) {
  const refusal = getRecallRefusal(game);
  if (refusal) {
    game.messageLog.add(refusal, game.turnCount);
    return false;
  }

  const { followers = [], runMaterials, runSummary } = game;
  const undo = takeDraught(game.player, item || findDraught(game.player));
  setFollowers(game, []);
  game.runMaterials = createEmptyMaterials();
  game.runSummary = {
    ...runSummary,
    currencyEarned: 0,
    essenceBanked: (runSummary.essenceBanked || 0) + runSummary.currencyEarned,
    // the run has paid out, so a later reload no longer hands its prep back
    launch: null,
  };

  // the snapshot is written first: a reload in between can lose loot but never copy it
  try {
    saveRunState(game, { portal: true });
  } catch (_e) {
    undo();
    setFollowers(game, followers);
    Object.assign(game, { runMaterials, runSummary });
    game.messageLog.add('The portal will not hold. The draught stays corked.', game.turnCount);
    return false;
  }

  const save = game.saveData;
  save.addMaterials(runMaterials);
  save.addCurrency(runSummary.currencyEarned);
  setFollowers(game, followers);
  rescueFollowers(game);
  getTown(save).portal = true;
  addDeed(save, 'recalls', 1);
  persistSaveData(save);

  game.inventoryOpen = false;
  game.audio?.stopAmbient?.();
  game.enterTown('You step through to Hollowmere. The way back stays open.');
  return true;
}

function clearPortalFlag(save) {
  if (!getTown(save).portal) return;
  getTown(save).portal = false;
  persistSaveData(save);
}

export function returnThroughPortal(game) {
  if (readRunSnapshot()?.portal && loadRunState(game)) return true;
  if (game.saveData) clearPortalFlag(game.saveData);
  return false;
}

// gives up a stored run: its progress pays once and it can never be resumed
function settleAbandoned(game, snapshot) {
  const save = game.saveData;
  removeRunSnapshot();
  const summary = { ...snapshot.runSummary, causeOfDeath: 'abandoned' };
  summary.floorsReached = Math.max(summary.floorsReached || 1, snapshot.floorNumber || 1);
  // companions still following never made it out
  if (Array.isArray(snapshot.followers) && snapshot.followers.length) summary.lost = [...snapshot.followers];
  // zero after a recall, which banks its loot on the way out
  save.addCurrency(summary.currencyEarned || 0);
  if (snapshot.runMaterials) save.addMaterials(scaleMaterials(snapshot.runMaterials, 0.5));
  save.addRunHistory({
    classKey: summary.classKey,
    floorsReached: summary.floorsReached,
    enemiesKilled: summary.enemiesKilled,
    currencyEarned: (summary.currencyEarned || 0) + (summary.essenceBanked || 0),
    causeOfDeath: summary.causeOfDeath,
    materialsGained: snapshot.runMaterials ? { ...snapshot.runMaterials } : null,
  });
  settleReturn(save, summary, snapshot.runTallies);
  getTown(save).portal = false;
  persistSaveData(save);
}

// giving up a recalled run
export function closePortal(game) {
  if (!game.saveData) return false;
  const snapshot = readRunSnapshot();
  if (!snapshot?.portal) {
    clearPortalFlag(game.saveData);
    return false;
  }
  settleAbandoned(game, snapshot);
  return true;
}

// giving up a save-and-quit run
export function abandonStoredRun(game) {
  const snapshot = game.saveData ? readRunSnapshot() : null;
  if (!snapshot) return false;
  settleAbandoned(game, snapshot);
  return true;
}

// ---- carried gear while the portal is open ----

function carriedRefs(player) {
  const equipped = Object.entries(player.equipment || {}).map(([slot, item]) => [`eq:${slot}`, item]);
  const bagged = (player.inventory || []).map((item, i) => [`inv:${i}`, item]);
  return [...equipped, ...bagged].filter(([, item]) => item && item.type !== 'consumable');
}

export function getPortalCarriedItems(game) {
  const snapshot = readRunSnapshot();
  if (!snapshot?.portal) return [];
  return carriedRefs(snapshot.player).map(([portalRef, item]) => ({ ...item, portalRef }));
}

// writes the list a town service worked on back into the snapshot
export function savePortalCarriedItems(game, items = game.townCarried) {
  const snapshot = readRunSnapshot();
  if (!snapshot?.portal || !Array.isArray(items)) return false;
  const kept = new Map(items.filter(i => i?.portalRef).map(i => [i.portalRef, i]));
  const strip = ({ portalRef, ...item }) => item;
  const player = snapshot.player;
  const moved = [];

  for (const [slot, item] of Object.entries(player.equipment)) {
    if (!item) continue;
    const next = kept.get(`eq:${slot}`);
    player.equipment[slot] = next ? strip(next) : null;
  }
  const bag = [];
  (player.inventory || []).forEach((item, i) => {
    if (item.type === 'consumable') {
      bag.push(item);
      return;
    }
    const next = kept.get(`inv:${i}`);
    if (!next) return;
    moved.push([next, `inv:${bag.length}`]);
    bag.push(strip(next));
  });
  player.inventory = bag;
  writeRunSnapshot(snapshot);
  // positions shift when something is melded away
  for (const [item, portalRef] of moved) item.portalRef = portalRef;
  return true;
}
