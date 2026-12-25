#!/usr/bin/env node
// Town economy simulation: how Hollowmere grows over a player's first N runs.
//
//   node scripts/town-sim.mjs [--seed 1] [--runs 50] [--players 200]
//
//
// REAL (imported from src/): floor generation and enemy/item spawns (startFloor),
// material drops, floor clear and boss rewards, echo contents and pickup, rescue,
// building/decor placement, costs, wishes, gifts, restoration, waypoints, town
// income, bounties, brews, tomes, temper, market, trade, beacon, settleReturn.
//
// ASSUMPTIONS (change them here):
//  1. Profiles. Each run draws a death floor uniformly:
//       new: 1-3. regular: 3-6. strong: 6-10 or a win (each 1/6).
//       improving: a regular who gets better: 3-6 to run 10, 4-8 to run 25,
//       then 6-10 or a win. Judge the 35-45 run completion target on this one.
//  2. Loot share (chance each enemy dies and each floor item is taken):
//       new 45%, regular 65%, strong 85%. Echo found: new 75%, regular 85%,
//       strong 95% (100% once the watchtower marks echoes). On the death floor
//       the player gets half of that. The boss dies only if the floor is cleared.
//  3. At death the player picks "keep all materials" (no halving) this often:
//       new 50%, regular 75%, strong 90%. Otherwise materials are halved.
//  4. Every run starts on floor 1 (waypoints are reported, not used). Rank 1.
//     Recall Draughts are not modeled. Fighter, no skill tree.
//  5. Each floor is sampled from a pool of 60 really generated floors.
//  6. Spending, in this order, after each return: deliver wishes; build every
//     known blueprint (on a layout that satisfies all placement wishes); place
//     wish decor; repair the bridge (after 3 buildings); upgrade, cheapest
//     first; study tomes; temper once; buy one market ware if essence > 150;
//     trade surplus 2:1 and better toward the next purchase; buy permanent
//     hub shop upgrades; pack up to 2 brews, a blessing, bounties, and a
//     rumor half the time; feed the beacon with materials beyond everything
//     the town still needs.
//  7. Gear: a win or an item-keeping death adds one found item to the stash.
//     Dropped gear is never sold (item essence is reported as not counted).
//  8. A "visible change" is a new villager, building, level, decor design,
//     lore page, bridge or beacon level.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { SaveData, SHOP_ITEMS } from '../src/progression.js';
import { TurnSystem } from '../src/turn-system.js';
import { MessageLog } from '../src/message-log.js';
import { Camera } from '../src/camera.js';
import { createEmptyMaterials, MATERIALS, rollMaterialDrop, getFloorClearMaterials, getFloorClearScrap, getBossKillMaterials } from '../src/resources.js';
import { getBiome } from '../src/constants.js';
import { startFloor } from '../src/game-floor.js';
import { addRunEssence, applyMaterialBonus, createRunTallies } from '../src/game-utils.js';
import { generateItem } from '../src/items.js';
import { resolvePassiveEffects } from '../src/skill-tree.js';
import { computePlayerMaxHp, createPlayer } from '../src/player.js';
import { rollEchoContents, openEcho, secureFollowers, loseFollowers } from '../src/echoes.js';
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS, BRIDGE_COST, TOME_DEFS, BEACON_MATERIAL_VALUE, LORE_PAGES, ECHO_POOLS } from '../src/town-data.js';
import {
  getTown, placeBuilding, canPlaceBuilding, upgradeBuilding, placeDecor, repairBridge,
  deliverWish, claimGifts, getRestoration, getUnlockedWaypoints, getEffectiveLevel,
} from '../src/town-state.js';
import {
  BUILDING_OUTPUT, computeTownRunEffects, mergeRunEffects, getTownIncome, settleReturn,
  brewPotion, learnTome, toggleTome, toggleBlessing, chooseRumor, toggleBounty,
  temperItem, buyMarketItem, tradeMaterials, getTradeRate, feedBeacon,
} from '../src/town-services.js';

// ---- arguments ----
const usage = 'usage: town-sim.mjs [--seed 0..2147483647] [--runs 1..500] [--players 1..2000]';
function parseArgs(argv) {
  const opts = { seed: 1, runs: 50, players: 200 };
  const limits = { seed: [0, 2147483647], runs: [1, 500], players: [1, 2000] };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    const raw = argv[++i];
    if (!argv[i - 1].startsWith('--') || !Object.hasOwn(limits, key) || !/^\d+$/.test(raw ?? '')
      || +raw < limits[key][0] || +raw > limits[key][1]) {
      console.error(`bad argument: ${argv[i - 1]} ${raw ?? ''}\n${usage}`);
      process.exit(2);
    }
    opts[key] = +raw;
  }
  return opts;
}
const OPTS = parseArgs(isMainThread ? process.argv.slice(2) : workerData.argv);

// the game modules call Math.random, so seed it globally
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const reseed = (n) => { Math.random = mulberry32(n >>> 0); };

const PROFILES = {
  new: { depths: [1, 2, 3], loot: 0.45, echo: 0.75, keep: 0.5 },
  regular: { depths: [3, 4, 5, 6], loot: 0.65, echo: 0.85, keep: 0.75 },
  strong: { depths: [6, 7, 8, 9, 10, 11], loot: 0.85, echo: 0.95, keep: 0.9 }, // 11 = win
  improving: {
    loot: 0.65, echo: 0.85, keep: 0.75, depths: [3, 4, 5, 6],
    stages: [[10, [3, 4, 5, 6]], [25, [4, 5, 6, 7, 8]], [Infinity, [6, 7, 8, 9, 10, 11]]],
  },
};

const LAYOUT = {
  farm: [16, 9], mine: [8, 4], forge: [8, 9], apothecary: [12, 9], watchtower: [5, 21],
  tavern: [10, 13], market: [8, 17], barracks: [3, 11], library: [17, 3], shrine: [18, 23],
};
const WISH_DECOR = {
  lena: ['well', [[19, 9]]],
  mira: ['flowers', [[11, 9], [11, 10], [14, 9]]],
  duff: ['lamp', [[9, 13], [9, 14]]],
  thessa: ['path', [[8, 19], [10, 19], [7, 17], [7, 18], [11, 17], [11, 18]]],
  aldric: ['tree', [[16, 3], [16, 4], [16, 5], [20, 3]]],
};

// ---- real floors, sampled ----
const floorPool = new Map();
function makeFloor(floorNumber, extraGroups, eliteMult) {
  const game = {
    state: 'playing', player: null, selectedClass: 'fighter', turnSystem: new TurnSystem(),
    messageLog: new MessageLog(), turnCount: 5, floorNumber, currentRank: 1,
    runMaterials: createEmptyMaterials(), runSummary: { classKey: 'fighter' }, followers: [],
    saveData: new SaveData(), audio: null, sprites: null, camera: new Camera(800, 600),
    runEffects: { extra_enemy_groups: extraGroups, elite_chance_mult: eliteMult },
    captureRunItemsForHub() {}, syncMilestoneAchievements() {},
  };
  // refreshPassiveEffects inside startFloor merges runEffects for a new player
  startFloor(game);
  const enemies = game.map.entities.filter(e => e.type === 'enemy' && !e.isFloorBoss);
  return {
    enemies: enemies.map(e => !!e.isElite),
    boss: game.map.entities.some(e => e.isFloorBoss),
    items: game.map.items.length,
  };
}
function sampleFloor(floorNumber, fx) {
  const groups = fx.extra_enemy_groups || 0;
  const elite = fx.elite_chance_mult || 1;
  const key = `${floorNumber}|${groups}|${elite}`;
  if (!floorPool.has(key)) {
    // pool generation has its own stream so it does not depend on call order
    const saved = Math.random;
    reseed(OPTS.seed * 7919 + floorNumber * 131 + groups * 17 + elite);
    floorPool.set(key, Array.from({ length: 60 }, () => makeFloor(floorNumber, groups, elite)));
    Math.random = saved;
  }
  const pool = floorPool.get(key);
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---- ledger of what was earned and spent ----
function newLedger() {
  return {
    earned: { run: createEmptyMaterials(), town: createEmptyMaterials(), other: createEmptyMaterials() },
    spent: createEmptyMaterials(),
    essence: { earned: 0, town: 0, hub: 0 },
  };
}
const snapshot = save => ({ ...save.materials, essence: save.currency });
function book(ledger, save, before, sink = 'town') {
  for (const m of MATERIALS) {
    const d = save.materials[m] - before[m];
    if (d < 0) ledger.spent[m] -= d; else ledger.earned.other[m] += d;
  }
  const e = save.currency - before.essence;
  if (e < 0) ledger.essence[sink] -= e; else ledger.essence.earned += e;
}

// ---- one descent ----
function playRun(save, profile, ledger, run) {
  const runEffects = computeTownRunEffects(save);
  const fx = mergeRunEffects(resolvePassiveEffects('fighter', {}), runEffects);
  const depths = profile.stages ? profile.stages.find(([until]) => run <= until)[1] : profile.depths;
  const depth = depths[Math.floor(Math.random() * depths.length)];
  const won = depth > 10;
  const game = {
    saveData: save, floorNumber: 1, followers: [], echoDrought: 0, turnCount: 1,
    messageLog: { add() {} }, treePassiveEffects: fx, currentRank: 1, player: { gold: 0 },
    runMaterials: createEmptyMaterials(), runSummary: { currencyEarned: 0, startFloor: 1 },
    runTallies: createRunTallies(), map: null,
  };
  const give = (type, qty) => { game.runMaterials[type] += applyMaterialBonus(game, qty); };
  // the start of a run unpacks the brews into the pack, so none are left to refund
  getTown(save).prep.brews = [];
  const before = snapshot(save);
  let items = 0;
  const last = Math.min(10, depth);

  for (let floor = 1; floor <= last; floor++) {
    game.floorNumber = floor;
    const dies = !won && floor === depth;
    const share = dies ? profile.loot / 2 : profile.loot;
    const data = sampleFloor(floor, fx);
    const biome = getBiome(floor);

    for (const elite of data.enemies) {
      if (Math.random() >= share) continue;
      addRunEssence(game, (elite ? 6 : 3) + Math.floor(Math.random() * (elite ? 6 : 3)));
      const drop = rollMaterialDrop(biome, 1);
      if (drop) give(drop.type, drop.quantity);
      game.runTallies.kills++;
      if (elite) game.runTallies.elites++;
      game.runTallies.byBiome[biome]++;
      if (Math.random() < 0.45 * (1 + (fx.drop_rate_bonus || 0)) * profile.loot) items++;
    }
    for (let i = 0; i < data.items; i++) if (Math.random() < share) items++;
    if (data.boss && !dies) {
      addRunEssence(game, 3 + Math.floor(Math.random() * 3));
      for (const d of getBossKillMaterials(biome, 1)) give(d.type, d.quantity);
      game.runTallies.kills++;
      game.runTallies.bosses++;
      game.runTallies.byBiome[biome]++;
      if (floor === 10) addRunEssence(game, 120);
    }
    const echoes = 1 + Math.max(0, fx.extra_echoes || 0);
    for (let i = 0; i < echoes; i++) {
      const chance = (fx.mark_echoes ? 1 : profile.echo) * (dies ? 0.5 : 1);
      if (Math.random() >= chance) continue;
      const contents = rollEchoContents(save, floor, [...game.followers], Math.random, game.echoDrought);
      openEcho(game, { contents, opened: false });
    }
    if (dies) break;
    addRunEssence(game, 10 + floor * 2);
    game.runTallies.floors++;
    give(getFloorClearMaterials(biome, 1).type, getFloorClearMaterials(biome, 1).quantity);
    for (const [type, qty] of Object.entries(getFloorClearScrap(biome))) give(type, qty);
    if (floor < 10) secureFollowers(game);
  }

  if (won) secureFollowers(game);
  else loseFollowers(game);
  const keepsMaterials = won || Math.random() < profile.keep;
  // cache materials went straight into the save
  for (const m of MATERIALS) ledger.earned.other[m] += save.materials[m] - before[m];
  const committed = createEmptyMaterials();
  for (const m of MATERIALS) committed[m] = keepsMaterials ? game.runMaterials[m] : Math.ceil(game.runMaterials[m] * 0.5);
  save.addMaterials(committed);
  save.addCurrency(game.runSummary.currencyEarned);
  for (const m of MATERIALS) ledger.earned.run[m] += committed[m];
  ledger.essence.earned += game.runSummary.currencyEarned;

  if ((won || !keepsMaterials) && save.stash.length < 6) {
    save.stash.push(generateItem({ floorLevel: last }));
  }
  const floorsReached = won ? 10 : depth;
  save.addRunHistory({ floorsReached });
  const income = getTownIncome(save, floorsReached);
  const atHome = snapshot(save);
  settleReturn(save, { floorsReached, startFloor: 1, causeOfDeath: won ? 'Victory' : 'slain', rank: 1, enemiesKilled: game.runTallies.kills }, game.runTallies, Math.random);
  for (const m of MATERIALS) {
    ledger.earned.town[m] += income[m];
    ledger.earned.other[m] += save.materials[m] - atHome[m] - income[m];
  }
  ledger.essence.earned += save.currency - atHome.essence;
  return { committed, income };
}

// ---- spending ----
function buildSite(save, type) {
  const [x, y] = LAYOUT[type];
  if (canPlaceBuilding(save, type, x, y).ok) return [x, y];
  for (let ty = 2; ty < 30; ty++) for (let tx = 2; tx < 30; tx++) {
    if (canPlaceBuilding(save, type, tx, ty).ok) return [tx, ty];
  }
  return null;
}
const affordable = (save, cost) => Object.entries(cost).every(([m, n]) => save.materials[m] >= n);

// purchases waiting on materials, cheapest first
function targets(save) {
  const town = getTown(save);
  const list = [];
  for (const [type, def] of Object.entries(BUILDING_DEFS)) {
    const b = town.buildings.find(o => o.type === type);
    if (!b && town.villagers[def.villager]) list.push({ kind: 'build', type, cost: def.costs[0] });
    if (b && b.level < 3) list.push({ kind: 'upgrade', type, id: b.id, cost: def.costs[b.level] });
  }
  const weigh = c => Object.entries(c).reduce((s, [m, n]) => s + n * BEACON_MATERIAL_VALUE[m], 0);
  return list.sort((a, b) => (a.kind === 'build' ? 0 : 1) - (b.kind === 'build' ? 0 : 1) || weigh(a.cost) - weigh(b.cost));
}

// everything the town will still ever cost, so the beacon only eats surplus
function stillNeeded(save) {
  const town = getTown(save);
  const need = createEmptyMaterials();
  const add = cost => { for (const [m, n] of Object.entries(cost)) need[m] += n; };
  for (const [type, def] of Object.entries(BUILDING_DEFS)) {
    const level = town.buildings.find(o => o.type === type)?.level || 0;
    def.costs.slice(level).forEach(add);
  }
  for (const [id, tome] of Object.entries(TOME_DEFS)) if (!town.tomes.known.includes(id)) add(tome.cost);
  if (!town.bridgeRepaired) add(BRIDGE_COST);
  if (!town.villagers.mira?.given.includes('mira_iron')) add({ iron: 6 });
  return need;
}

function spend(save, ledger) {
  const before = snapshot(save);
  const town = getTown(save);
  if (town.villagers.mira) deliverWish(save, 'mira', 'mira_iron');
  for (const t of targets(save).filter(t => t.kind === 'build')) {
    if (!affordable(save, t.cost)) continue;
    const site = buildSite(save, t.type);
    if (site) placeBuilding(save, t.type, ...site);
  }
  for (const [villager, [design, spots]] of Object.entries(WISH_DECOR)) {
    const home = VILLAGER_DEFS[villager].building;
    if (!town.buildings.some(b => b.type === home) || !town.designs.includes(design)) continue;
    for (const [x, y] of spots) placeDecor(save, design, x, y);
  }
  if (town.buildings.length >= 3 && !town.bridgeRepaired) repairBridge(save);
  for (const t of targets(save)) {
    if (t.kind === 'upgrade') upgradeBuilding(save, t.id);
  }
  claimGifts(save);
  for (const id of Object.keys(TOME_DEFS)) learnTome(save, id);
  for (const id of town.tomes.known) if (!town.tomes.slotted.includes(id)) toggleTome(save, id);
  const gear = save.stash.find(i => temperItem(save, i).ok);
  if (!gear && save.stash.length >= 6) save.stash.shift();
  if (save.currency > 150 && getEffectiveLevel(save, 'market')) {
    town.offers.market.findIndex((_, i) => buyMarketItem(save, i).ok);
  }
  const rate = getTradeRate(save);
  const next = targets(save)[0];
  if (rate && rate <= 3 && next) {
    const need = stillNeeded(save);
    for (const [to, qty] of Object.entries(next.cost)) {
      for (const from of MATERIALS) {
        while (save.materials[to] < qty && save.materials[from] - rate >= Math.max(need[from], 30)) {
          if (!tradeMaterials(save, from, to, 1).ok) break;
        }
      }
    }
  }
  book(ledger, save, before, 'town');

  const atShop = snapshot(save);
  for (const item of SHOP_ITEMS) {
    if (item.category !== 'permanent_stat' && item.category !== 'permanent_perk') continue;
    if (save.shopPurchases.includes(item.id) || !save.spendCurrency(item.cost)) continue;
    save.shopPurchases.push(item.id);
  }
  book(ledger, save, atShop, 'hub');

  const atPrep = snapshot(save);
  if (brewPotion(save, 'major_heal').ok === false) brewPotion(save, 'minor_heal');
  brewPotion(save, 'minor_heal');
  for (const id of ['marrow', 'magpie']) if (!town.prep.blessings.includes(id)) toggleBlessing(save, id);
  for (const id of town.offers.bounties) if (!town.prep.bounties.includes(id)) toggleBounty(save, id);
  if (town.offers.rumors.length && Math.random() < 0.5) chooseRumor(save, town.offers.rumors[0]);
  const need = stillNeeded(save);
  for (const m of MATERIALS) {
    const surplus = save.materials[m] - need[m];
    if (surplus > 0) feedBeacon(save, m, surplus);
  }
  // keep a float for brews and tempering; the rest lights the beacon
  if (save.currency > 200) feedBeacon(save, 'essence', save.currency - 200);
  book(ledger, save, atPrep, 'town');
}

// ---- metrics ----
const MILESTONES = ['villager 1', 'building 1', 'bridge', 'villager 5', 'villager 10',
  'waypoint 4 (20%)', 'waypoint 7 (45%)', '50% restored', '75% restored', '100% restored'];
const CHECKS = [10, 25, 50];

function signature(save) {
  const t = getTown(save);
  return [Object.keys(t.villagers).length, t.buildings.length, t.buildings.reduce((s, b) => s + b.level, 0),
    t.designs.length, t.lore.length, +t.bridgeRepaired, t.beacon.level].join(',');
}

function playPlayer(profile, seed) {
  reseed(seed);
  const save = new SaveData();
  const ledger = newLedger();
  const out = { first: {}, at: {}, changes: 0, counted: 0, dry: 0, block: createEmptyMaterials(), loot: 0, townLoot: 0 };
  const streak = createEmptyMaterials();
  let dry = 0;
  for (let run = 1; run <= OPTS.runs; run++) {
    const sigBefore = signature(save);
    const { committed, income } = playRun(save, profile, ledger, run);
    spend(save, ledger);

    const town = getTown(save);
    const { percent } = getRestoration(save);
    const people = Object.keys(town.villagers).length;
    const points = getUnlockedWaypoints(save);
    const reached = [people >= 1, town.buildings.length >= 1, town.bridgeRepaired, people >= 5, people >= 10,
      points.includes(4), points.includes(7), percent >= 50, percent >= 75, percent >= 100];
    MILESTONES.forEach((name, i) => { if (reached[i] && !out.first[name]) out.first[name] = run; });

    // counted only until the town is finished
    if (!out.first['100% restored'] || out.first['100% restored'] === run) {
      out.counted++;
      if (signature(save) !== sigBefore) { out.changes++; dry = 0; } else out.dry = Math.max(out.dry, ++dry);
    }
    // a material blocks when nothing is affordable and the cheapest purchase lacks it
    const next = targets(save)[0];
    for (const m of MATERIALS) {
      streak[m] = next && (next.cost[m] || 0) > save.materials[m] ? streak[m] + 1 : 0;
      out.block[m] = Math.max(out.block[m], streak[m]);
    }
    for (const m of MATERIALS) {
      out.loot += committed[m] * BEACON_MATERIAL_VALUE[m];
      out.townLoot += income[m] * BEACON_MATERIAL_VALUE[m];
    }
    if (CHECKS.includes(run) || run === OPTS.runs) {
      out.at[run] = {
        percent, beacon: town.beacon.level, essence: save.currency, stock: { ...save.materials },
        need: stillNeeded(save), ledger: structuredClone(ledger),
      };
    }
  }
  return out;
}

const quantile = (values, q) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
function spread(values) {
  const show = v => (Number.isFinite(v) ? String(Math.round(v)) : `>${OPTS.runs}`);
  return `${show(quantile(values, 0.5))} (${show(quantile(values, 0.1))}-${show(quantile(values, 0.9))})`;
}

// ---- strength of a fully prepared town against none ----
function strength() {
  const save = new SaveData();
  const town = getTown(save);
  for (const [type, def] of Object.entries(BUILDING_DEFS)) {
    town.villagers[def.villager] = { rescuedAt: 0, met: true, revealed: [], given: [], gift: true, seen: [] };
    town.buildings.push({ id: `bld_${type}`, type, x: LAYOUT[type][0], y: LAYOUT[type][1], level: 3 });
  }
  town.tomes = { known: ['keen_eye', 'executioner', 'warded'], slotted: ['keen_eye', 'executioner', 'warded'] };
  town.prep.blessings = ['ember', 'marrow'];
  const rows = [];
  for (const [label, level] of [['floor 1, class level 1', 1], ['late floors, class level 12', 12]]) {
    const player = createPlayer('fighter', 0, 0, {}, level);
    for (const [who, fx] of [['none', mergeRunEffects({}, computeTownRunEffects(new SaveData()))], ['full', mergeRunEffects({}, computeTownRunEffects(save))]]) {
      rows.push(`  ${label.padEnd(28)} ${who}: HP ${computePlayerMaxHp('fighter', player.stats, level, fx)}, damage x${fx.melee_damage_mult.toFixed(2)}, `
        + `taken x${(1 - fx.damage_reduction).toFixed(2)}, crit +${fx.crit_bonus.toFixed(0)}, brews ${who === 'full' ? 8 : 0}, free potions ${fx.starting_potions}`);
    }
  }
  return rows.join('\n');
}

// ---- report ----
function reportProfile(name) {
  const lines = [];
  const profile = PROFILES[name];
  const players = Array.from({ length: OPTS.players }, (_, i) =>
    playPlayer(profile, OPTS.seed * 100003 + i * 97 + Object.keys(PROFILES).indexOf(name)));
  const col = fn => spread(players.map(fn));
  lines.push(`\n== ${name}: median (p10-p90)`);
  for (const m of MILESTONES) lines.push(`  run of ${m.padEnd(18)} ${col(p => p.first[m] ?? Infinity)}`);
  lines.push(`  runs with a visible change % ${col(p => (100 * p.changes) / p.counted)}; longest dry streak ${col(p => p.dry)}`);
  lines.push(`  longest blocked streak (runs): ${MATERIALS.map(m => `${m} ${col(p => p.block[m])}`).join(', ')}`);
  lines.push(`  town income as % of run loot (weighted) ${col(p => (100 * p.townLoot) / Math.max(1, p.loot))}`);
  for (const run of Object.keys(players[0].at)) {
    lines.push(`  at run ${run}: restored% ${col(p => p.at[run].percent)}, beacon ${col(p => p.at[run].beacon)}, essence held ${col(p => p.at[run].essence)}`);
    lines.push(`    essence earned ${col(p => p.at[run].ledger.essence.earned)}, town sinks ${col(p => p.at[run].ledger.essence.town)}, hub shop ${col(p => p.at[run].ledger.essence.hub)}`);
    for (const m of MATERIALS) {
      const g = fn => quantile(players.map(p => fn(p.at[run])), 0.5);
      lines.push(`    ${m.padEnd(7)} in: run ${g(a => a.ledger.earned.run[m])} town ${g(a => a.ledger.earned.town[m])} other ${g(a => a.ledger.earned.other[m])}`
        + ` | spent ${g(a => a.ledger.spent[m])} | held ${g(a => a.stock[m])} | still needed ${g(a => a.need[m])}`);
    }
  }
  return lines.join('\n');
}

if (isMainThread) {
  const started = Date.now();
  console.log(`town-sim seed=${OPTS.seed} runs=${OPTS.runs} players=${OPTS.players}${OPTS.proposed ? ' PROPOSED' : ''}`);
  // one worker per profile; printed in a fixed order so output is repeatable
  const reports = await Promise.all(Object.keys(PROFILES).map(name => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { name, argv: process.argv.slice(2) } });
    worker.on('message', resolve);
    worker.on('error', reject);
    worker.on('exit', code => { if (code) reject(new Error(`${name} worker exited ${code}`)); });
  })));
  reports.forEach(text => console.log(text));
  console.log('\nprepared vs unprepared (fighter, no tree)');
  console.log(strength());
  console.log(`\nlifetime material cost of the town: ${JSON.stringify(stillNeeded(new SaveData()))}; lore pages ${LORE_PAGES.length}; decor ${Object.keys(DECOR_DEFS).length}`);
  console.error(`elapsed ${((Date.now() - started) / 1000).toFixed(1)}s`);
} else {
  parentPort.postMessage(reportProfile(workerData.name));
}
