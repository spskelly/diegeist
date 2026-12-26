// src/town-controller.js
// the living town: walking, villagers, talk, build mode, the story queue and the
// bars. rules live in town-state and town-services, panels in town-screens.
// every function takes the game, like the other game-* modules.
import { TILE, TOWN_SIZE, TOWN_MOVE_DELAY, PLAYER_CLASSES } from './constants.js';
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS, TOWN_NAME } from './town-data.js';
import { getTown, getFootprint, getDoorstep, canPlaceBuilding, placeBuilding, moveBuilding, canPlaceDecor, placeDecor, removeDecorAt, previewPlacement, isWishMet, revealWish, deliverWish, claimGifts, getVillagerStatus, getRestoration, isTownHintSeen, markTownHint } from './town-state.js';
import { rollTownOffers, restoreLostRun } from './town-services.js';
import { pickVillagerLine, hasNewLine, markLineSeen, getArrivalScene, getOnboardingScene, getGiftScene, getRestorationScene } from './town-dialogue.js';
import { buildTownMap, getTownSpawnPos, getCampPos, floodTown, SHELTER_POS, SHELTER_ENTRANCE_POS, BEACON_POS, GATE_POS, BRIDGE_TILES } from './town.js';
import { drawTownScene } from './town-scene.js';
import { openTownPanel, handleTownPanelAction, drawTownPanel, fitTownText, wrapTownText, townDrawMaterials } from './town-screens.js';
import { findPath } from './pathfinding.js';
import { persistSaveData } from './progression.js';
import { startNewRun, readRunSnapshot, hasSavedRun } from './game-save.js';
import { returnThroughPortal, getPortalCarriedItems, savePortalCarriedItems } from './echoes.js';
import { registerRegion, drawButton } from './ui.js';

// height of the status bars above and below the town view (the scene leaves this free)
// px. 48 leaves 44px tap targets after a 2px margin
export const TOWN_BAR_HEIGHT = 48;
const TOWN_WANDER_RANGE = 3;
// tiles per second a villager walks
const TOWN_VILLAGER_SPEED = 2.5;
const TOWN_NOTICE_MS = 5000;
const TOWN_FRAME_MAX_MS = 50; // a longer gap between frames is a pause, not walking
const TOWN_MILESTONES = [25, 50, 75, 100];
const TOWN_OFFER_BUILDINGS = ['tavern', 'barracks', 'market'];
const TOWN_STEPS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const TOWN_INTRO = [
  { speaker: 'Narrator', text: `${TOWN_NAME} sank, person by person and house by house. What is left is a shelter, a cold beacon and you.` },
  { speaker: 'Narrator', text: 'The people are held in echoes below. Find one, bring them up alive, and they will remember how to build.' },
  { speaker: 'Narrator', text: 'The gate stands at the north end of the road. Walk up to it, or tap it, and descend.' },
];

// ---------- entering ----------

export function initTownFields(game) {
  game.townMap = null;
  game.townPlayerPos = { x: 0, y: 0 };
  game.townDraw = null;
  game.townMoveTimer = 0;
  game.townTravel = null;
  game.townPanel = null;
  game.townBuild = null;
  game.townIntent = null;
  game.townDirty = false;
  game.townNotice = null;
  game.townRevision = 0;
  game.townVillagers = [];
  game.townQueue = [];
  game.townCarried = [];
  game.townNewlyBuilt = [];
  game.townLastFiller = {};
}

export function getTownShown(save) {
  const town = getTown(save);
  if (!town.shown || typeof town.shown !== 'object') town.shown = {};
  if (!Array.isArray(town.shown.milestones)) town.shown.milestones = [];
  return town.shown;
}

// the snapshot is the truth about a portal: a reload can fall between it and the flag
export function reconcilePortal(save) {
  // boot only: a run that was live when the page closed gives back what it took
  if (getTown(save).launch) {
    restoreLostRun(save);
    persistSaveData(save);
  }
  const open = !!readRunSnapshot()?.portal;
  const town = getTown(save);
  if (town.portal !== open) {
    town.portal = open;
    persistSaveData(save);
  }
  return open;
}

export function enterTownScene(game, notice = '') {
  game.state = 'town';
  game.player = null;
  game.map = null;
  game.inventoryOpen = false;
  game.statsOpen = false;
  game.mapOpen = false;
  game.townMap = buildTownMap(getTown(game.saveData));
  game.townRevision = (game.townRevision || 0) + 1;
  game.townPlayerPos = getTownSpawnPos(game.saveData);
  game.townDraw = null;
  game.townMoveTimer = 0;
  game.townTravel = null;
  game.townPanel = null;
  game.townBuild = null;
  game.townIntent = null;
  game.townDirty = false;
  game.townSavedRun = hasSavedRun() && !getTown(game.saveData).portal;
  game.townCarried = getPortalCarriedItems(game);
  game.townNotice = notice ? { text: notice, until: game.getNowMs() + TOWN_NOTICE_MS } : null;
  game.townVillagers = [];
  syncTownVillagers(game);
  game.townQueue = buildTownQueue(game.saveData);
  game.syncCameraViewport();
  game.audio?.startAmbientBiome('town');
  game._currentAmbientBiome = 'town';
  game.refreshHubShop();
}

// story beats waiting for the player, in the order they play
export function buildTownQueue(save) {
  const town = getTown(save);
  const shown = getTownShown(save);
  const queue = [];
  const runs = save.runHistory?.length || 0;
  if (runs === 0 && !shown.intro) queue.push({ kind: 'intro' });
  for (const [id, v] of Object.entries(town.villagers)) {
    if (VILLAGER_DEFS[id] && !v.met && !v.seen?.includes(`${id}_arrival`)) queue.push({ kind: 'arrival', id });
  }
  if (town.homecoming) queue.push({ kind: 'homecoming' });
  queue.push(...townGiftItems(save));
  const percent = getRestoration(save).percent;
  if (TOWN_MILESTONES.some(step => percent >= step && !shown.milestones.includes(step))) queue.push({ kind: 'milestone', percent });
  return queue;
}

function townGiftItems(save) {
  return Object.entries(getTown(save).villagers)
    .filter(([id, v]) => VILLAGER_DEFS[id] && v.gift && !v.seen?.includes(`${id}_gift`))
    .map(([id]) => ({ kind: 'gift', id }));
}

// opens one queued scene. it is marked as shown at once, so closing it skips it for good
function openTownQueued(game, item) {
  const save = game.saveData;
  const town = getTown(save);
  const shown = getTownShown(save);
  const scene = (beats) => beats.length > 0 && openTownPanel(game, 'dialogue', { beats, skippable: beats.length > 1 || game.townQueue.length > 0 });
  const remember = (id, line) => {
    const v = town.villagers[id];
    if (!v) return;
    if (!Array.isArray(v.seen)) v.seen = [];
    if (!v.seen.includes(line)) v.seen.push(line);
  };
  if (item.kind === 'intro') {
    shown.intro = true;
    scene(TOWN_INTRO);
  } else if (item.kind === 'arrival') {
    // the first one home also says what to do next
    const first = town.buildings.length === 0 && !Object.entries(town.villagers)
      .some(([id, v]) => id !== item.id && v.seen?.includes(`${id}_arrival`));
    remember(item.id, `${item.id}_arrival`);
    scene([...getArrivalScene(item.id), ...(first ? getOnboardingScene(item.id) : [])]);
  } else if (item.kind === 'homecoming') {
    if (town.homecoming) openTownPanel(game, 'homecoming');
    return;
  } else if (item.kind === 'gift') {
    remember(item.id, `${item.id}_gift`);
    scene(getGiftScene(item.id));
  } else if (item.kind === 'milestone') {
    for (const step of TOWN_MILESTONES) if (item.percent >= step && !shown.milestones.includes(step)) shown.milestones.push(step);
    scene(getRestorationScene(item.percent));
  }
  persistSaveData(save);
}

// ---------- hints ----------

// the one thing worth pointing at right now. each goes for good once acted on
export function getTownHint(save) {
  const town = getTown(save);
  const id = Object.keys(VILLAGER_DEFS).find(v => town.villagers[v]);
  if (!id) return null;
  const def = VILLAGER_DEFS[id];
  if (town.buildings.length === 0) {
    if (isTownHintSeen(save, 'build')) return null;
    const building = BUILDING_DEFS[def.building];
    const short = Object.entries(building.costs[0]).filter(([mat, n]) => (save.materials?.[mat] || 0) < n);
    const text = short.length
      ? `${building.name} needs ${short.map(([mat, n]) => `${n} ${mat}`).join(', ')}: monsters and cleared floors drop it.`
      : `Open Build to place ${def.name}'s ${building.name}.`;
    return { id: 'build', text };
  }
  if (isTownHintSeen(save, 'wish')) return null;
  // nothing to ask about once their wishes all hold
  const housed = Object.keys(VILLAGER_DEFS).find(v => town.villagers[v] && town.buildings.some(b => b.type === VILLAGER_DEFS[v].building)
    && getVillagerStatus(save, v).metCount < VILLAGER_DEFS[v].wishes.length);
  if (!housed) return null;
  return { id: 'wish', text: `Ask ${VILLAGER_DEFS[housed].name} about home: wishes raise restoration.` };
}

// marks the waiting scenes as played. the homecoming report is news, so it stays
function skipTownStory(game) {
  const waiting = game.townQueue;
  game.townQueue = waiting.filter(q => q.kind === 'homecoming');
  for (const item of waiting) {
    if (item.kind !== 'homecoming') openTownQueued(game, item);
  }
  game.townPanel = null;
}

// ---------- villagers ----------

function townWalkable(map, x, y) {
  return map.inBounds(x, y) && !!TILE.properties[map.getTile(x, y)]?.walkable;
}

// villagers keep off doors so they never hide an entrance
function townStandable(map, x, y) {
  if (!townWalkable(map, x, y)) return false;
  const tile = map.getTile(x, y);
  return tile !== TILE.DOORSTEP && tile !== TILE.SHELTER_ENTRANCE && tile !== TILE.DUNGEON_GATE;
}

function townReach(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function getVillagerHome(town, id) {
  const type = VILLAGER_DEFS[id]?.building;
  const building = town.buildings.find(b => b.type === type);
  return building ? getDoorstep(building) : getCampPos(id);
}

// nearest free tile to home, ring by ring
function townSpotNear(map, home, taken) {
  // decor can close off a pocket, and nobody could talk to someone inside it
  const reachable = floodTown(map, SHELTER_ENTRANCE_POS);
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = home.x + dx;
        const y = home.y + dy;
        if (townReach({ x, y }, home) !== r || !townStandable(map, x, y) || !reachable.has(`${x},${y}`)) continue;
        if (!taken.some(p => p.x === x && p.y === y)) return { x, y };
      }
    }
  }
  return { ...home };
}

// adds the newly rescued and moves anyone whose home changed or whose tile filled up
export function syncTownVillagers(game) {
  const town = getTown(game.saveData);
  const before = new Map((game.townVillagers || []).map(v => [v.id, v]));
  const list = [];
  const taken = [game.townPlayerPos];
  for (const id of Object.keys(VILLAGER_DEFS)) {
    if (!town.villagers[id]) continue;
    const home = getVillagerHome(town, id);
    let v = before.get(id);
    const settled = v && v.home.x === home.x && v.home.y === home.y && townStandable(game.townMap, v.x, v.y)
      && !taken.some(p => p.x === v.x && p.y === v.y);
    if (!settled) {
      const spot = townSpotNear(game.townMap, home, taken);
      v = { id, x: spot.x, y: spot.y, px: spot.x, py: spot.y, home, frame: 0, badge: false, nextAt: 0 };
    }
    taken.push(v);
    list.push(v);
  }
  game.townVillagers = list;
  refreshTownBadges(game);
}

function townContext(game, id) {
  const town = getTown(game.saveData);
  const last = town.lastReturn || {};
  return {
    lastCause: last.cause,
    victory: last.cause === 'Victory',
    viaRecall: town.portal,
    portalOpen: town.portal,
    newDeepest: !!last.newDeepest,
    bossKilled: last.bosses > 0,
    newlyBuilt: game.townNewlyBuilt || [],
    lastFillerId: game.townLastFiller?.[id],
  };
}

// asked-for wishes the player can pay for right now
function townDeliverable(save, id) {
  return getVillagerStatus(save, id).wishes.filter(w => w.revealed && !w.met && w.wish.check.kind === 'give'
    && Object.entries(w.wish.check.cost).every(([mat, n]) => (save.materials?.[mat] || 0) >= n)).map(w => w.wish);
}

// 'gift' when there is something to hand over either way, 'talk' for new words
function townBadgeFor(game, id) {
  const save = game.saveData;
  const record = getTown(save).villagers[id];
  const gift = record.gift && !record.seen?.includes(`${id}_gift`);
  if (gift || townDeliverable(save, id).length > 0) return 'gift';
  return hasNewLine(save, id, townContext(game, id)) ? 'talk' : false;
}

export function refreshTownBadges(game) {
  for (const v of game.townVillagers || []) v.badge = townBadgeFor(game, v.id);
}

// wanders within reach of home. dt drives the smooth part, now the decisions
export function stepTownVillagers(game, now, rng = Math.random) {
  const map = game.townMap;
  const dt = Math.max(0, Math.min(0.25, (now - (game.townStepAt ?? now)) / 1000));
  game.townStepAt = now;
  const player = game.townPlayerPos;
  const heading = game.townTravel?.then?.kind === 'villager' ? game.townTravel.then.id : null;
  for (const v of game.townVillagers || []) {
    const gapX = v.x - v.px;
    const gapY = v.y - v.py;
    const move = TOWN_VILLAGER_SPEED * dt;
    v.px += Math.sign(gapX) * Math.min(Math.abs(gapX), move);
    v.py += Math.sign(gapY) * Math.min(Math.abs(gapY), move);
    const walking = v.px !== v.x || v.py !== v.y;
    v.frame = walking ? Math.floor(now / 180) % 2 : 0;
    if (walking || now < v.nextAt) continue;
    const first = v.nextAt === 0;
    v.nextAt = now + 1500 + rng() * 2500;
    // the one being walked to waits, and nobody bolts the moment you arrive
    if (first || v.id === heading || townReach(v, player) <= 1) continue;
    const [dx, dy] = TOWN_STEPS[Math.min(3, Math.floor(rng() * 4))];
    const next = { x: v.x + dx, y: v.y + dy };
    if (!townStandable(map, next.x, next.y) || townReach(next, v.home) > TOWN_WANDER_RANGE) continue;
    if (next.x === player.x && next.y === player.y) continue;
    if (game.townVillagers.some(o => o !== v && o.x === next.x && o.y === next.y)) continue;
    v.x = next.x;
    v.y = next.y;
  }
}

// ---------- interaction ----------

// what Enter would do from where the player stands, or null
export function pickTownTarget({ pos, map, villagers = [], buildings = [], bridgeRepaired = false }) {
  if (!pos || !map) return null;
  if (pos.x === SHELTER_ENTRANCE_POS.x && pos.y === SHELTER_ENTRANCE_POS.y) return { kind: 'shelter', label: 'Enter the shelter', short: 'Shelter' };
  for (const b of buildings) {
    const door = getDoorstep(b);
    if (door && door.x === pos.x && door.y === pos.y) return { kind: 'building', type: b.type, label: `Enter the ${BUILDING_DEFS[b.type].name}`, short: BUILDING_DEFS[b.type].name };
  }
  const gap = (p) => Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y);
  const near = villagers.filter(v => VILLAGER_DEFS[v.id] && gap(v) <= 1).sort((a, b) => gap(a) - gap(b));
  if (near.length) return { kind: 'villager', id: near[0].id, label: `Talk to ${VILLAGER_DEFS[near[0].id].name}` };
  if (gap(GATE_POS) <= 1) return { kind: 'gate', label: 'Descend' };
  if (gap(BEACON_POS) <= 1) return { kind: 'beacon', label: 'Tend the beacon' };
  if (!bridgeRepaired && BRIDGE_TILES.some(t => gap(t) <= 1)) return { kind: 'bridge', label: 'Look at the bridge' };
  return null;
}

function currentTownTarget(game) {
  const town = getTown(game.saveData);
  return pickTownTarget({ pos: game.townPlayerPos, map: game.townMap, villagers: game.townVillagers, buildings: town.buildings, bridgeRepaired: town.bridgeRepaired });
}

function rememberTownPos(game) {
  game.saveData.townPlayerPos = { ...game.townPlayerPos };
  persistSaveData(game.saveData);
}

export function activateTownTarget(game, target) {
  if (!target) return false;
  game.townTravel = null;
  rememberTownPos(game);
  game.audio?.uiClick();
  if (target.kind === 'villager') return talkToVillager(game, target.id);
  return openTownPanel(game, target.kind === 'building' ? target.type : target.kind);
}

// ---------- talk ----------

function townChoicesFor(game, id) {
  const def = VILLAGER_DEFS[id];
  const choices = [{ label: 'Ask about home', onSelect: (g) => askAboutHome(g, id) }];
  for (const wish of townDeliverable(game.saveData, id)) {
    const price = Object.entries(wish.check.cost).map(([mat, n]) => `${n} ${mat}`).join(', ');
    choices.push({ label: `Give ${price}`, onSelect: (g) => townHandOver(g, id, wish) });
  }
  if (getVillagerStatus(game.saveData, id).housed) choices.push({ label: 'Services', panel: def.building });
  choices.push({ label: 'Leave', onSelect: () => {} });
  return choices;
}

export function talkToVillager(game, id) {
  const line = pickVillagerLine(game.saveData, id, townContext(game, id));
  if (!line) return false;
  const name = VILLAGER_DEFS[id].name;
  const beats = line.kind === 'gift' ? getGiftScene(id) : [{ speaker: name, text: line.text }];
  if (line.kind === 'filler') game.townLastFiller[id] = line.id;
  return openTownPanel(game, 'dialogue', {
    speaker: name,
    beats,
    choices: townChoicesFor(game, id),
    onDone: (g) => {
      markLineSeen(g.saveData, id, line.id);
      persistSaveData(g.saveData);
      refreshTownBadges(g);
    },
  });
}

// each ask reveals one more wish, then repeats whatever is still unmet
function townHandOver(game, id, wish) {
  if (!deliverWish(game.saveData, id, wish.id).ok) return;
  commitTownChange(game);
  game.townNotice = { text: `Wish granted: ${wish.text}`, until: game.getNowMs() + TOWN_NOTICE_MS };
}

function askAboutHome(game, id) {
  markTownHint(game.saveData, 'wish');
  const revealed = revealWish(game.saveData, id);
  const open = getVillagerStatus(game.saveData, id).wishes.find(w => !w.met);
  const wish = revealed || open?.wish;
  const text = wish ? wish.hint : 'Nothing. Honestly, nothing. This is home.';
  persistSaveData(game.saveData);
  if (revealed) game.townNotice = { text: `Wish noted in the Ledger: ${revealed.text}`, until: game.getNowMs() + TOWN_NOTICE_MS };
  const name = VILLAGER_DEFS[id].name;
  openTownPanel(game, 'dialogue', { speaker: name, beats: [{ speaker: name, text }], choices: townChoicesFor(game, id) });
}

// ---------- build mode ----------

// why this change would shut the player in, or null
export function townEnclosureReason(town, pos) {
  const map = buildTownMap(town);
  if (!map.isWalkable(pos.x, pos.y)) return 'You are standing there.';
  if (!floodTown(map, SHELTER_ENTRANCE_POS).has(`${pos.x},${pos.y}`)) return 'That would shut you in.';
  return null;
}

// decor wishes that would change, so painting shows its effect
function previewDecorWishes(save, type, x, y) {
  const town = getTown(save);
  const decor = [...town.decor, { type, x, y }];
  const out = [];
  for (const [villagerId, villager] of Object.entries(VILLAGER_DEFS)) {
    if (!town.villagers[villagerId]) continue;
    for (const wish of villager.wishes) {
      if (wish.check.target !== type) continue;
      const before = isWishMet(save, villagerId, wish);
      const after = isWishMet(save, villagerId, wish, { decor });
      out.push({ villagerId, wish, before, after });
    }
  }
  return out;
}

function evaluateTownGhost(game, x, y) {
  const save = game.saveData;
  const town = getTown(save);
  const build = game.townBuild;
  let check;
  let preview = [];
  let change = null;
  let kind = 'building';
  let type = build.type;
  let level = 1;
  if (build.tool === 'building') {
    check = canPlaceBuilding(save, type, x, y);
    preview = previewPlacement(save, type, x, y);
    change = { ...town, buildings: [...town.buildings, { id: 'ghost', type, x, y, level: 1 }] };
  } else if (build.tool === 'move') {
    const moving = town.buildings.find(b => b.id === build.buildingId);
    type = moving.type;
    level = moving.level;
    check = canPlaceBuilding(save, type, x, y, { ignoreId: moving.id });
    preview = previewPlacement(save, type, x, y, { ignoreId: moving.id });
    change = { ...town, buildings: town.buildings.map(b => (b === moving ? { ...moving, x, y } : b)) };
  } else if (build.tool === 'decor') {
    kind = 'decor';
    check = canPlaceDecor(save, type, x, y);
    preview = previewDecorWishes(save, type, x, y);
    change = { ...town, decor: [...town.decor, { type, x, y }] };
  } else {
    kind = 'decor';
    const there = town.decor.find(d => d.x === x && d.y === y);
    type = there?.type || 'path';
    check = there ? { ok: true, reason: '' } : { ok: false, reason: 'There is nothing there to take up.' };
  }
  let { ok, reason } = check;
  if (ok && change) {
    const shut = townEnclosureReason(change, game.townPlayerPos);
    if (shut) { ok = false; reason = shut; }
  }
  return { kind, type, x, y, level, ok, reason, preview };
}

function townGhostSize(build) {
  if (build.tool !== 'building' && build.tool !== 'move') return { w: 1, h: 1 };
  const def = BUILDING_DEFS[build.type];
  return { w: def.w, h: def.h };
}

export function setTownGhost(game, x, y) {
  const size = townGhostSize(game.townBuild);
  const cx = Math.max(0, Math.min(TOWN_SIZE - size.w, Math.floor(x)));
  const cy = Math.max(0, Math.min(TOWN_SIZE - size.h, Math.floor(y)));
  game.townBuild.ghost = evaluateTownGhost(game, cx, cy);
  game.townBuild.message = '';
}

// the closest spot to the player that would be accepted
function townFirstSpot(game) {
  const pos = game.townPlayerPos;
  const build = game.townBuild;
  const size = townGhostSize(build);
  for (let r = 1; r <= 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (townReach({ x: dx, y: dy }, { x: 0, y: 0 }) !== r) continue;
        const x = pos.x + dx - Math.floor(size.w / 2);
        const y = pos.y + dy - Math.floor(size.h / 2);
        if (x < 0 || y < 0 || x > TOWN_SIZE - size.w || y > TOWN_SIZE - size.h) continue;
        if (evaluateTownGhost(game, x, y).ok) return { x, y };
      }
    }
  }
  return { x: pos.x, y: pos.y - size.h };
}

export function startTownBuild(game, intent) {
  const town = getTown(game.saveData);
  let tool;
  let type = null;
  let buildingId = null;
  let start = null;
  if (intent.type === 'move') {
    const b = town.buildings.find(o => o.id === intent.buildingId);
    if (!b) return false;
    tool = 'move';
    type = b.type;
    buildingId = b.id;
    start = { x: b.x, y: b.y };
  } else if (intent.type === 'removeDecor') {
    tool = 'remove';
    const pos = game.townPlayerPos;
    const gap = (d) => Math.abs(d.x - pos.x) + Math.abs(d.y - pos.y);
    const nearest = [...town.decor].sort((a, b) => gap(a) - gap(b))[0];
    start = nearest ? { x: nearest.x, y: nearest.y } : { ...pos };
  } else if (intent.type === 'build' && intent.kind === 'building' && BUILDING_DEFS[intent.buildingType]) {
    tool = 'building';
    type = intent.buildingType;
  } else if (intent.type === 'build' && intent.kind === 'decor' && DECOR_DEFS[intent.decorType]) {
    tool = 'decor';
    type = intent.decorType;
  } else {
    return false;
  }
  game.townTravel = null;
  game.townBuild = { tool, type, buildingId, ghost: null, message: '' };
  if (!start) start = townFirstSpot(game);
  setTownGhost(game, start.x, start.y);
  return true;
}

export function cancelTownBuild(game) {
  game.townBuild = null;
  game.syncCameraViewport();
}

export function confirmTownBuild(game) {
  const build = game.townBuild;
  if (!build?.ghost) return false;
  const save = game.saveData;
  // judged again here: materials or villagers may have shifted under the ghost
  const ghost = evaluateTownGhost(game, build.ghost.x, build.ghost.y);
  build.ghost = ghost;
  if (!ghost.ok) {
    build.message = ghost.reason;
    game.audio?.uiClick();
    return false;
  }
  const { x, y } = ghost;
  if (build.tool === 'building') {
    if (!placeBuilding(save, build.type, x, y).ok) return false;
    game.townNewlyBuilt.push(build.type);
    if (TOWN_OFFER_BUILDINGS.includes(build.type)) rollTownOffers(save);
    game.townBuild = null;
    game.townNotice = { text: `The ${BUILDING_DEFS[build.type].name} is standing.`, until: game.getNowMs() + TOWN_NOTICE_MS };
  } else if (build.tool === 'move') {
    if (!moveBuilding(save, build.buildingId, x, y).ok) return false;
    game.townBuild = null;
  } else if (build.tool === 'decor') {
    if (!placeDecor(save, build.type, x, y).ok) return false;
  } else if (!removeDecorAt(save, x, y).ok) {
    return false;
  }
  game.audio?.itemPickup();
  commitTownChange(game);
  if (game.townBuild) {
    // painting stays active: the same spot now reads as taken
    setTownGhost(game, x, y);
  } else {
    game.syncCameraViewport();
  }
  return true;
}

// ---------- changes and intents ----------

// persists whatever a panel or build step altered and redraws the town from it
export function commitTownChange(game) {
  const save = game.saveData;
  for (const id of claimGifts(save)) {
    if (!game.townQueue.some(q => q.kind === 'gift' && q.id === id)) game.townQueue.push({ kind: 'gift', id });
  }
  persistSaveData(save);
  // melded or tempered gear carried through a portal lives in the run snapshot
  if (getTown(save).portal) savePortalCarriedItems(game);
  game.townMap = buildTownMap(getTown(save));
  game.townRevision = (game.townRevision || 0) + 1;
  if (!townWalkable(game.townMap, game.townPlayerPos.x, game.townPlayerPos.y)) game.townPlayerPos = getTownSpawnPos(save);
  syncTownVillagers(game);
}

function openTownHub(game, screen) {
  rememberTownPos(game);
  if (screen === 'startMenu') {
    game.state = 'startMenu';
    return;
  }
  if (!['hubStash', 'hubShop', 'hubAchievements', 'skillTree'].includes(screen)) return;
  game.hubNotice = '';
  game.hubStashPane = 'stash';
  game.hubStashCursor = 0;
  game.hubRunItemsCursor = 0;
  game.hubStashScrollOffset = 0;
  game.hubRunScrollOffset = 0;
  game.hubAchievementsCursor = 0;
  game.hubAchievementsScrollOffset = 0;
  game.hubShopScrollOffset = 0;
  game.skillTreeCursor = 0;
  game.skillTreeScrollOffset = 0;
  game.skillTreeReturnState = 'town';
  if (screen === 'hubShop') game.refreshHubShop();
  game.state = screen;
}

function runTownIntent(game, intent) {
  if (intent.type === 'build' || intent.type === 'move' || intent.type === 'removeDecor') {
    startTownBuild(game, intent);
  } else if (intent.type === 'descend') {
    const town = getTown(game.saveData);
    town.startFloor = intent.floor;
    town.rank.selected = Math.max(1, Math.min(town.rank.unlocked, intent.rank || 1));
    rememberTownPos(game);
    game.townQueue = [];
    startNewRun(game);
  } else if (intent.type === 'skipStory') {
    skipTownStory(game);
  } else if (intent.type === 'returnPortal') {
    rememberTownPos(game);
    if (!returnThroughPortal(game)) {
      game.townNotice = { text: 'The portal has gone cold.', until: game.getNowMs() + TOWN_NOTICE_MS };
      game.townCarried = [];
    }
  } else if (intent.type === 'hub') {
    openTownHub(game, intent.screen);
  }
}

// town-screens reports through two fields; read them after every call into it
export function consumeTownSignals(game) {
  if (game.townDirty) {
    game.townDirty = false;
    commitTownChange(game);
  }
  const intent = game.townIntent;
  if (!intent) return;
  game.townIntent = null;
  if (intent.type === 'saved') commitTownChange(game);
  else runTownIntent(game, intent);
}

// ---------- update ----------

// where to draw the hero this frame. steps are one tile, so anything longer snaps
export function glideToward(from, to, step) {
  const near = from && Math.abs(from.x - to.x) <= 1.5 && Math.abs(from.y - to.y) <= 1.5;
  if (!near) return { x: to.x, y: to.y };
  const move = (a, b) => a + Math.sign(b - a) * Math.min(Math.abs(b - a), step);
  return { x: move(from.x, to.x), y: move(from.y, to.y) };
}

function glideTownHero(game, now) {
  const elapsed = Math.max(0, now - (game.townGlideAt ?? now));
  game.townGlideAt = now;
  game.townDraw = glideToward(game.townDraw, game.townPlayerPos, elapsed / TOWN_MOVE_DELAY);
  return game.townDraw;
}

function townDirection(action) {
  if (!action || (action.type !== 'move' && action.type !== 'attack')) return null;
  return { dx: Math.sign(action.dx) || 0, dy: Math.sign(action.dy) || 0 };
}

// what bumping into a solid thing means
function townBumpTarget(game, x, y) {
  const tile = game.townMap.getTile(x, y);
  const town = getTown(game.saveData);
  if (tile === TILE.BUILDING) {
    const b = townBuildingAt(town, x, y);
    return b ? { kind: 'building', type: b.type } : null;
  }
  if (tile === TILE.SHELTER) return { kind: 'shelter' };
  if (tile === TILE.BEACON) return { kind: 'beacon' };
  if (tile === TILE.BRIDGE_BROKEN) return { kind: 'bridge' };
  return null;
}

function townBuildingAt(town, x, y) {
  return town.buildings.find(b => {
    const f = getFootprint(b.type, b.x, b.y);
    return f && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h;
  }) || null;
}

// tiles from which a target can be used
function townGoals(game, target) {
  const map = game.townMap;
  if (target.kind === 'shelter') return [SHELTER_ENTRANCE_POS];
  if (target.kind === 'building') {
    const b = getTown(game.saveData).buildings.find(o => o.type === target.type);
    return b ? [getDoorstep(b)] : [];
  }
  let solid;
  if (target.kind === 'villager') solid = (game.townVillagers || []).filter(v => v.id === target.id);
  else if (target.kind === 'beacon') solid = [BEACON_POS];
  else if (target.kind === 'gate') return [GATE_POS];
  else if (target.kind === 'bridge') solid = BRIDGE_TILES;
  else return [];
  return solid.flatMap(p => TOWN_STEPS.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy })))
    .filter(p => townWalkable(map, p.x, p.y) && (target.kind !== 'villager' || townStandable(map, p.x, p.y)));
}

// shortest path to any goal; [] when already there, null when unreachable
function townPathTo(game, goals) {
  const map = game.townMap;
  const from = game.townPlayerPos;
  if (goals.some(g => g.x === from.x && g.y === from.y)) return [];
  let best = null;
  for (const goal of goals) {
    const path = findPath(map, from.x, from.y, goal.x, goal.y, [], (x, y) => townWalkable(map, x, y));
    if (path?.length && (!best || path.length < best.length)) best = path;
  }
  return best;
}

// walk to a target and use it on arrival
export function travelToTownTarget(game, target) {
  const path = townPathTo(game, townGoals(game, target));
  if (!path) return false;
  if (path.length === 0) {
    activateTownTarget(game, target);
    return true;
  }
  game.townTravel = { path, then: target, tries: 0 };
  return true;
}

function stepTownPlayer(game, dir, now, bump) {
  const pos = game.townPlayerPos;
  const nx = pos.x + dir.dx;
  const ny = pos.y + dir.dy;
  if (!townWalkable(game.townMap, nx, ny)) {
    const target = game.townMap.inBounds(nx, ny) ? townBumpTarget(game, nx, ny) : null;
    // a press walks to the door from anywhere along the wall; a held key only opens a door it is at
    if (target && (bump || townPathTo(game, townGoals(game, target))?.length === 0)) {
      game.input.releaseHeld?.();
      travelToTownTarget(game, target);
    }
    return false;
  }
  // a villager in the way swaps places rather than blocking a narrow path
  const other = (game.townVillagers || []).find(v => v.x === nx && v.y === ny);
  if (other && townStandable(game.townMap, pos.x, pos.y)) {
    other.x = pos.x;
    other.y = pos.y;
  }
  game.townPlayerPos = { x: nx, y: ny };
  // steps keep the glide's clock, not the frame's, or the hero would pause a moment on every tile
  const due = game.townMoveTimer + TOWN_MOVE_DELAY;
  const fromRest = Math.max(game.townGlideAt ?? now, now - TOWN_FRAME_MAX_MS);
  if (now < due) game.townMoveTimer = now;
  else game.townMoveTimer = !bump && now - due < TOWN_FRAME_MAX_MS ? due : fromRest;
  game.audio?.footstep();
  return true;
}

function arriveTownTravel(game) {
  const travel = game.townTravel;
  const target = travel.then;
  game.townTravel = null;
  if (!target) return;
  const goals = townGoals(game, target);
  if (goals.some(g => g.x === game.townPlayerPos.x && g.y === game.townPlayerPos.y)) {
    activateTownTarget(game, target);
    return;
  }
  // a villager may have moved on; follow a few times
  const path = travel.tries < 4 ? townPathTo(game, goals) : null;
  if (path?.length) game.townTravel = { path, then: target, tries: travel.tries + 1 };
}

function updateTownWalk(game, action, now) {
  if (action) {
    if (action.type !== 'townTravel') game.townTravel = null;
    if (action.type === 'inventoryConfirm' || action.type === 'wait') {
      activateTownTarget(game, currentTownTarget(game));
      return;
    }
    if (action.type === 'build') {
      if (getTownHint(game.saveData)?.id === 'build') {
        markTownHint(game.saveData, 'build');
        persistSaveData(game.saveData);
      }
      openTownPanel(game, 'build');
      game.audio?.uiClick();
      return;
    }
    if (action.type === 'ledger') {
      openTownPanel(game, 'ledger');
      game.audio?.uiClick();
      return;
    }
    if (action.type === 'stats' || action.type === 'skillTree') {
      openTownHub(game, 'skillTree');
      game.audio?.uiClick();
      return;
    }
    if (action.type === 'close') {
      rememberTownPos(game);
      game.state = 'startMenu';
      game.audio?.uiClick();
      return;
    }
  }

  const pressed = action?.repeat ? null : townDirection(action);
  if (pressed) {
    // a fresh press always steps, however brief
    game.townTravel = null;
    stepTownPlayer(game, pressed, now, true);
    return;
  }
  if (now - game.townMoveTimer < TOWN_MOVE_DELAY) return;
  const held = game.input.getHeldDirection();
  if (held) {
    game.townTravel = null;
    stepTownPlayer(game, held, now, false);
    return;
  }
  if (!game.townTravel) return;
  const next = game.townTravel.path.shift();
  if (next) stepTownPlayer(game, { dx: next.x - game.townPlayerPos.x, dy: next.y - game.townPlayerPos.y }, now, false);
  if (game.townTravel && game.townTravel.path.length === 0) arriveTownTravel(game);
}

function updateTownBuildMode(game, action, now) {
  if (action) {
    if (action.type === 'close' || action.type === 'build') {
      cancelTownBuild(game);
      game.audio?.uiClick();
      return;
    }
    if (action.type === 'inventoryConfirm' || action.type === 'wait') {
      confirmTownBuild(game);
      return;
    }
  }
  const ghost = game.townBuild.ghost;
  let dir = townDirection(action);
  if (!dir && now - game.townMoveTimer >= TOWN_MOVE_DELAY * 2) dir = game.input.getHeldDirection();
  if (!dir) return;
  game.townMoveTimer = now;
  setTownGhost(game, ghost.x + dir.dx, ghost.y + dir.dy);
}

function followTownGhost(game) {
  const { ghost } = game.townBuild;
  const size = townGhostSize(game.townBuild);
  game.camera.centerOn(ghost.x + Math.floor(size.w / 2), ghost.y + Math.floor(size.h / 2), game.townMap.width, game.townMap.height);
}

export function updateTown(game, action) {
  // tap targets call panel code directly, so signals may already be waiting
  consumeTownSignals(game);
  if (game.state !== 'town') return;
  const now = game.getNowMs();

  if (game.townPanel) {
    game.townTravel = null;
    if (action && action.type !== 'townTravel') handleTownPanelAction(game, action);
    consumeTownSignals(game);
    if (game.state === 'town' && !game.townPanel) refreshTownBadges(game);
    return;
  }
  if (!game.townBuild && game.townQueue.length > 0) {
    openTownQueued(game, game.townQueue.shift());
    return;
  }

  if (game.townBuild) updateTownBuildMode(game, action, now);
  else updateTownWalk(game, action, now);
  consumeTownSignals(game);
  if (game.state !== 'town') return;
  stepTownVillagers(game, now);
  const hero = glideTownHero(game, now);
  if (game.townBuild) followTownGhost(game);
  else game.camera.centerOn(hero.x, hero.y, game.townMap.width, game.townMap.height);
}

// ---------- pointer ----------

export function tapTown(game, sx, sy) {
  if (!game.townMap || game.townPanel) return null;
  if (sy < TOWN_BAR_HEIGHT || sy > game.canvas.height - TOWN_BAR_HEIGHT) return null;
  const { x, y } = game.camera.screenToTile(sx, sy);
  if (!game.townMap.inBounds(x, y)) return null;

  if (game.townBuild) {
    const { ghost } = game.townBuild;
    const size = townGhostSize(game.townBuild);
    if (x >= ghost.x && x < ghost.x + size.w && y >= ghost.y && y < ghost.y + size.h) return { type: 'inventoryConfirm' };
    setTownGhost(game, x - Math.floor((size.w - 1) / 2), y - Math.floor((size.h - 1) / 2));
    return { type: 'townTravel' };
  }

  const town = getTown(game.saveData);
  const tile = game.townMap.getTile(x, y);
  const villagerAt = (vy) => (game.townVillagers || []).find(v => v.x === x && v.y === vy);
  const asVillager = (v) => (v ? { kind: 'villager', id: v.id } : null);
  const asBuilding = (b) => (b ? { kind: 'building', type: b.type } : null);
  const fixture = () => {
    if (tile === TILE.SHELTER || tile === TILE.SHELTER_ENTRANCE) return { kind: 'shelter' };
    if (x === BEACON_POS.x && y === BEACON_POS.y) return { kind: 'beacon' };
    if (tile === TILE.DUNGEON_GATE || tile === TILE.GATE_WALL) return { kind: 'gate' };
    if (tile === TILE.BRIDGE_BROKEN) return { kind: 'bridge' };
    return null;
  };
  // figures and roofs rise above their tile, so the tile below counts too, but
  // only after everything that really stands on the tapped tile
  const overhang = () => {
    if (x >= SHELTER_POS.x && x < SHELTER_POS.x + 2 && y === SHELTER_POS.y - 1) return { kind: 'shelter' };
    if (x === BEACON_POS.x && y === BEACON_POS.y - 1) return { kind: 'beacon' };
    return null;
  };
  const target = asVillager(villagerAt(y))
    || asBuilding(townBuildingAt(town, x, y) || town.buildings.find(b => getDoorstep(b).x === x && getDoorstep(b).y === y))
    || fixture()
    || asVillager(villagerAt(y + 1))
    || asBuilding(townBuildingAt(town, x, y + 1))
    || overhang();

  if (target) travelToTownTarget(game, target);
  else if (townWalkable(game.townMap, x, y)) {
    const path = townPathTo(game, [{ x, y }]);
    game.townTravel = path?.length ? { path, then: null, tries: 0 } : null;
  }
  return { type: 'townTravel' };
}

// a swipe steps the player, or drags the ghost by as many tiles as the finger moved
export function swipeTown(game, dx, dy) {
  if (game.townPanel) return { type: 'move', dx, dy };
  if (!game.townBuild) return { type: 'move', dx, dy };
  const drag = game.input.lastDrag;
  const size = game.camera.tileSize;
  const tx = drag ? Math.round(drag.dx / size) : 0;
  const ty = drag ? Math.round(drag.dy / size) : 0;
  const { ghost } = game.townBuild;
  setTownGhost(game, ghost.x + (tx || ty ? tx : dx), ghost.y + (tx || ty ? ty : dy));
  return { type: 'townTravel' };
}

// ---------- drawing ----------

function drawTownLine(game, text, x, y, maxWidth, size, color, align = 'left') {
  const ctx = game.ctx;
  ctx.font = `${size}px monospace`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(fitTownText(ctx, text, maxWidth), Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function drawTownTopBar(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const save = game.saveData;
  ctx.fillStyle = '#140f0a';
  ctx.fillRect(0, 0, w, TOWN_BAR_HEIGHT);
  const name = PLAYER_CLASSES[game.selectedClass]?.name || game.selectedClass;
  const level = save.classLevels?.[game.selectedClass] || 1;
  drawTownLine(game, `${name} Lv.${level}`, 8, 13, w * 0.55, 13, '#eadfc6');
  drawTownLine(game, `Restored ${getRestoration(save).percent}%`, w - 8, 13, w * 0.4, 12, '#94b776', 'right');
  // the same glyphs the panels price things with
  townDrawMaterials(game, 8, 34, Math.min(w - 16, 480));
  registerRegion(game, 0, 0, w, TOWN_BAR_HEIGHT, () => null);
}

function drawTownBottomBar(game, buttons) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const top = game.canvas.height - TOWN_BAR_HEIGHT;
  ctx.fillStyle = '#140f0a';
  ctx.fillRect(0, top, w, TOWN_BAR_HEIGHT);
  registerRegion(game, 0, top, w, TOWN_BAR_HEIGHT, () => null);
  const gap = 6;
  const width = Math.min(120, Math.floor((w - gap * (buttons.length + 1)) / buttons.length));
  const start = Math.floor((w - buttons.length * width - (buttons.length - 1) * gap) / 2);
  buttons.forEach(([label, action, opts], i) => {
    drawButton(game, start + i * (width + gap), top + 2, width, TOWN_BAR_HEIGHT - 4, label, action, { fontSize: 13, ...opts });
  });
}

// a centered strip of wrapped text with a backing, returns its rectangle
function drawTownStrip(game, text, y, color) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  ctx.font = '13px monospace';
  const lines = wrapTownText(ctx, text, Math.min(w - 28, 520));
  const width = Math.min(w - 8, Math.ceil(Math.max(0, ...lines.map(l => ctx.measureText(l).width))) + 20);
  const x = Math.floor((w - width) / 2);
  const height = lines.length * 17 + 9;
  ctx.fillStyle = 'rgba(14, 9, 5, 0.85)';
  ctx.fillRect(x, y, width, height);
  lines.forEach((line, i) => drawTownLine(game, line, w / 2, y + 13 + i * 17, width - 12, 13, color, 'center'));
  return { x, y, w: width, h: height };
}

// above the hero's head, or under their feet when a toast already has that row
function drawTownPrompt(game, above) {
  const target = currentTownTarget(game);
  if (!target) return;
  const text = game.input.hasTouch ? target.label : `Enter: ${target.short || target.label}`;
  const { sy } = game.camera.tileToScreen(game.townPlayerPos.x, game.townPlayerPos.y);
  const floor = above ? above.y + above.h + 4 : TOWN_BAR_HEIGHT + 4;
  let y = Math.max(floor, Math.round(sy - 36));
  if (y > sy - 26 && above) y = Math.max(floor, Math.round(sy + game.camera.tileSize + 8));
  const r = drawTownStrip(game, text, y, '#ffd700');
  registerRegion(game, r.x, r.y - 8, r.w, r.h + 16, { type: 'inventoryConfirm' });
}

function drawTownBuildBox(game) {
  const ctx = game.ctx;
  const build = game.townBuild;
  const ghost = build.ghost;
  const w = Math.min(560, game.canvas.width - 8);
  const x = Math.floor((game.canvas.width - w) / 2);
  const title = build.tool === 'remove' ? 'Remove decor'
    : build.tool === 'decor' ? `Place ${DECOR_DEFS[build.type].name}`
      : `${build.tool === 'move' ? 'Move' : 'Build'} ${BUILDING_DEFS[build.type].name}`;
  const price = build.tool === 'building' ? BUILDING_DEFS[build.type].costs[0] : build.tool === 'decor' ? DECOR_DEFS[build.type].cost : null;
  const cost = Object.entries(price || {}).map(([k, n]) => `${n} ${k}`).join(', ') || 'Free';

  const rows = [[`${title}  (${cost})`, '#f0b044', 14]];
  const status = build.message || (ghost.ok ? 'Good spot.' : ghost.reason);
  rows.push([status, ghost.ok ? '#94b776' : '#ff8a70', 12]);
  ctx.font = '11px monospace';
  // changed wishes first, they are the ones worth reading
  const sorted = [...ghost.preview].sort((a, b) => (b.before !== b.after) - (a.before !== a.after));
  if (sorted.length > 0) {
    const key = 'Wishes. Dashed box: range. [x] and green are met, orange not yet.';
    for (const line of wrapTownText(ctx, key, w - 16)) rows.push([line, '#eadfc6', 11]);
  }
  for (const p of sorted.slice(0, 5)) {
    const text = `${p.after ? '[x]' : '[ ]'} ${VILLAGER_DEFS[p.villagerId].name} wishes: ${p.wish.text}`;
    for (const line of wrapTownText(ctx, text, w - 16).slice(0, 2)) rows.push([line, p.after ? '#94b776' : '#cb7d5c', 11]);
  }
  const height = rows.length * 17 + 8;
  const y = game.canvas.height - TOWN_BAR_HEIGHT - height - 4;
  ctx.fillStyle = 'rgba(20, 15, 10, 0.92)';
  ctx.fillRect(x, y, w, height);
  registerRegion(game, x, y, w, height, () => null);
  rows.forEach(([text, color, size], i) => drawTownLine(game, text, x + 8, y + 12 + i * 17, w - 16, size, color));

  drawTownStrip(game, game.input.hasTouch ? 'Tap to aim. Tap the outline to confirm.' : 'Arrows aim. Enter confirms. Esc ends.', TOWN_BAR_HEIGHT + 4, '#eadfc6');
  const label = build.tool === 'remove' ? 'Remove' : build.tool === 'move' ? 'Move here' : 'Place';
  drawTownBottomBar(game, [['Done', { type: 'close' }], [label, { type: 'inventoryConfirm' }, { active: ghost.ok, dim: !ghost.ok }]]);
}

export function drawTownView(game, nowMs) {
  if (!game.townMap) return;
  drawTownScene(game, nowMs);
  drawTownOverlay(game, nowMs);
}

// everything drawn over the scene: bars, panels, toasts and the prompt
export function drawTownOverlay(game, nowMs) {
  const notice = game.townNotice && game.getNowMs() < game.townNotice.until ? game.townNotice.text : '';
  drawTownTopBar(game);
  if (game.townPanel) {
    drawTownPanel(game, nowMs);
    // the dialogue sits at the bottom, so a toast still has room up top
    if (notice && game.townPanel.id === 'dialogue') drawTownStrip(game, notice, TOWN_BAR_HEIGHT + 4, '#9fe4ff');
    return;
  }
  if (game.townBuild) {
    drawTownBuildBox(game);
    return;
  }
  drawTownBottomBar(game, [['Build', { type: 'build' }], ['Ledger', { type: 'ledger' }], ['Skills', { type: 'stats' }], ['Menu', { type: 'close' }]]);
  let strip = null;
  const show = (text, color) => { strip = drawTownStrip(game, text, TOWN_BAR_HEIGHT + 4, color); };
  const hint = notice ? null : getTownHint(game.saveData);
  if (notice) show(notice, '#9fe4ff');
  else if (hint) show(hint.text, '#ffd700');
  // until the first descent, always point at the way down
  else if ((game.saveData.runHistory?.length || 0) === 0) show('The gate is north. Descend when ready.', '#ffd700');
  drawTownPrompt(game, strip);
}
