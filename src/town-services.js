// pure service rules for the town buildings. no drawing, no input.
import { EQUIPMENT_SLOTS } from './constants.js';
import { MATERIALS, createEmptyMaterials } from './resources.js';
import { readStoredRun } from './run-snapshot.js';
import { getAchievementBonuses, getStashLimit, packLoadout } from './progression.js';
import { generateItem, generateConsumable, CONSUMABLE_TYPES } from './items.js';
import { VILLAGER_DEFS, BUILDING_DEFS, DECOR_DEFS, VILLAGER_GIFTS, BREW_DEFS, TOME_DEFS, BLESSING_DEFS, RUMOR_DEFS, BOUNTY_DEFS, BEACON_MATERIAL_VALUE, BEACON_BASE_COST, BEACON_COST_GROWTH, BEACON_ESSENCE_PER_LEVEL } from './town-data.js';
import { getTown, getEffectiveLevel, getOutputMultiplier, addDeed, setDeedMax, unlockDesign, claimGifts, getRestoration } from './town-state.js';

// numbers behind BUILDING_DEFS levelText, index = level - 1. a test keeps them equal.
export const BUILDING_OUTPUT = {
  farm: [
    { maxHp: 0.04, income: { timber: 2 } },
    { maxHp: 0.07, income: { timber: 3, stone: 2 } },
    { maxHp: 0.10, income: { timber: 5, stone: 3 } },
  ],
  forge: [{ temperCap: 3 }, { temperCap: 6 }, { temperCap: 9 }],
  watchtower: [{ mapReveal: 0.2 }, { mapReveal: 0.35 }, { mapReveal: 0.5 }],
  apothecary: [{ brews: 3 }, { brews: 5 }, { brews: 8 }],
  mine: [
    { income: { stone: 2, iron: 1 } },
    { income: { stone: 3, iron: 2, crystal: 1 } },
    { income: { stone: 5, iron: 3, crystal: 2 } },
  ],
  tavern: [{ rumors: 2, reward: 1 }, { rumors: 3, reward: 1 }, { rumors: 4, reward: 1.25 }],
  barracks: [{ damage: 0.03, bounties: 1 }, { damage: 0.06, bounties: 2 }, { damage: 0.10, bounties: 3 }],
  market: [{ wares: 3, tradeRate: 4 }, { wares: 5, tradeRate: 3 }, { wares: 7, tradeRate: 2 }],
  library: [{ tomeSlots: 1 }, { tomeSlots: 2 }, { tomeSlots: 3 }],
  shrine: [{ blessings: 1, strength: 1 }, { blessings: 1, strength: 1.5 }, { blessings: 2, strength: 1.5 }],
};

const SERVICE_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const BEACON_ESSENCE_PER_POINT = 10;
const TEMPER_MAX = 9;
const TEMPER_BASE_ESSENCE = 10;
const TEMPER_ESSENCE_GROWTH = 1.35;
// price of leaving each rarity. epic is the ceiling.
const ASCEND_COSTS = {
  common: { cost: { iron: 6, crystal: 2 }, essence: 40 },
  uncommon: { cost: { iron: 10, crystal: 5 }, essence: 90 },
  rare: { cost: { iron: 15, crystal: 10, aether: 1 }, essence: 200 },
};
// all well above the essence that selling the same item pays
const MARKET_GEAR_PRICES = { common: 30, uncommon: 60, rare: 140, epic: 320, legendary: 800 };
const MARKET_CONSUMABLE_PRICES = { common: 15, uncommon: 35, rare: 80 };
const MARKET_DESIGN_PRICE = 60;
const MARKET_DESIGN_CHANCE = 0.35;
const MARKET_CONSUMABLE_CHANCE = 0.35;
const SERVICE_MAX_RANK = 10;
const INCOME_FULL_FLOORS = 3;

// run effect keys that simply add on top of the skill tree
const ADDED_EFFECT_KEYS = ['damage_reduction', 'dodge_bonus', 'crit_bonus', 'crit_damage_bonus', 'trap_resistance', 'drop_rate_bonus', 'xp_bonus', 'material_bonus', 'gear_level_bonus', 'kill_heal', 'magic_resistance'];
const TOWN_ONLY_EFFECT_KEYS = ['essence_bonus', 'fov_bonus', 'map_reveal', 'mark_echoes', 'reveal_traps', 'second_wind', 'starting_potions', 'extra_enemy_groups', 'extra_echoes', 'extra_belt'];
const TOWN_FACTOR_KEYS = ['enemy_hp_mult', 'enemy_damage_mult', 'elite_chance_mult'];
const WHOLE_EFFECT_KEYS = ['gear_level_bonus', 'extra_echoes'];
const EFFECT_CAPS = { damage_reduction: 0.5, dodge_bonus: 0.5, magic_resistance: 0.6 };

let marketSerial = 0;

const serviceFail = reason => ({ ok: false, reason });
const serviceDone = extra => ({ ok: true, reason: '', ...extra });
const serviceFinite = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const serviceCount = value => Math.max(0, Math.floor(serviceFinite(value, 0)));
// own keys only, so ids like '__proto__' are unknown
const serviceDef = (defs, id) => (typeof id === 'string' && Object.hasOwn(defs, id) ? defs[id] : null);
const serviceList = value => (Array.isArray(value) ? value : []);
// the epsilon keeps 5 * 1.1 style float error from deciding a tie
const roundHalfUp = value => Math.floor(value + 0.5 + 1e-9);

function serviceOutput(save, type) {
  const level = getEffectiveLevel(save, type);
  return level >= 1 ? BUILDING_OUTPUT[type][Math.min(level, 3) - 1] : null;
}

function giftTotal(save, key) {
  const villagers = getTown(save).villagers || {};
  let total = 0;
  for (const [id, gift] of Object.entries(VILLAGER_GIFTS)) {
    if (villagers[id]?.gift) total += gift.effects[key] || 0;
  }
  return total;
}

function serviceCanPay(save, cost, essence = 0) {
  if (essence > 0 && !(save.currency >= essence)) return 'Not enough essence.';
  for (const [mat, qty] of Object.entries(cost)) {
    if (!(save.materials?.[mat] >= qty)) return `Not enough ${mat}.`;
  }
  return null;
}

function servicePay(save, cost, essence = 0) {
  for (const [mat, qty] of Object.entries(cost)) save.materials[mat] -= qty;
  if (essence > 0) save.currency -= essence;
}

// Duff's share of essence earned in town. runs apply it through their own effects
export function withGiftEssence(save, amount) {
  return roundHalfUp(amount * (1 + giftTotal(save, 'essence_bonus')));
}

// ---- run effects ----

function emptyRunEffects() {
  const fx = {};
  for (const key of ['max_hp_bonus', 'damage_bonus', 'potion_healing_bonus', ...ADDED_EFFECT_KEYS, ...TOWN_ONLY_EFFECT_KEYS]) fx[key] = 0;
  for (const key of TOWN_FACTOR_KEYS) fx[key] = 1;
  return fx;
}

function addEffects(fx, effects, scale = 1) {
  for (const [key, value] of Object.entries(effects)) {
    if (!(key in fx)) continue; // discounts are not run effects
    if (TOWN_FACTOR_KEYS.includes(key)) fx[key] *= value;
    else if (WHOLE_EFFECT_KEYS.includes(key)) fx[key] += roundHalfUp(value * scale);
    else fx[key] += value * scale;
  }
}

export function computeTownRunEffects(save, outputMults = {}) {
  const fx = emptyRunEffects();
  if (!save) return fx;
  const town = getTown(save);

  const farm = serviceOutput(save, 'farm');
  if (farm) fx.max_hp_bonus += farm.maxHp * getOutputMultiplier(save, 'farm');
  const barracks = serviceOutput(save, 'barracks');
  if (barracks) fx.damage_bonus += barracks.damage * getOutputMultiplier(save, 'barracks');
  const tower = serviceOutput(save, 'watchtower');
  if (tower) {
    const level = getEffectiveLevel(save, 'watchtower');
    fx.map_reveal = Math.min(1, tower.mapReveal * getOutputMultiplier(save, 'watchtower'));
    if (level >= 2) fx.mark_echoes = 1;
    if (level >= 3) fx.reveal_traps = 1;
  }

  const villagers = town.villagers || {};
  for (const [id, gift] of Object.entries(VILLAGER_GIFTS)) {
    if (villagers[id]?.gift) addEffects(fx, gift.effects);
  }

  const known = serviceList(town.tomes?.known);
  const slotted = [...new Set(serviceList(town.tomes?.slotted))]
    .filter(id => serviceDef(TOME_DEFS, id) && known.includes(id))
    .slice(0, getTomeSlots(save));
  const lore = outputMults.library ?? getOutputMultiplier(save, 'library');
  for (const id of slotted) addEffects(fx, TOME_DEFS[id].effects, lore);
  if (getEffectiveLevel(save, 'apothecary') > 0) fx.potion_healing_bonus += (outputMults.apothecary ?? getOutputMultiplier(save, 'apothecary')) - 1;

  const shrine = serviceOutput(save, 'shrine');
  if (shrine) {
    const strength = shrine.strength * getOutputMultiplier(save, 'shrine');
    const chosen = [...new Set(serviceList(town.prep?.blessings))]
      .filter(id => serviceDef(BLESSING_DEFS, id))
      .slice(0, shrine.blessings);
    for (const id of chosen) addEffects(fx, BLESSING_DEFS[id].effects, strength);
  }

  const tavern = serviceOutput(save, 'tavern');
  const rumor = serviceDef(RUMOR_DEFS, town.prep?.rumor);
  if (tavern && rumor) {
    addEffects(fx, rumor.effects);
    addEffects(fx, rumor.rewards, tavern.reward * getOutputMultiplier(save, 'tavern'));
    // for rewards that come in whole numbers, where +25% would round away
    if (getEffectiveLevel(save, 'tavern') >= 3 && rumor.level3) addEffects(fx, rumor.level3);
  }

  fx.essence_bonus += BEACON_ESSENCE_PER_LEVEL * serviceCount(town.beacon?.level);

  const perks = serviceList(save.permanentPerks);
  if (perks.includes('potion_boost')) fx.potion_healing_bonus += 0.2;
  if (perks.includes('show_traps')) fx.reveal_traps = 1;
  if (perks.includes('extra_belt')) fx.extra_belt = 1;
  return fx;
}

export function mergeRunEffects(treeEffects, townEffects) {
  const town = townEffects || {};
  const out = { ...(treeEffects || {}) };
  for (const key of ADDED_EFFECT_KEYS) {
    const sum = serviceFinite(out[key], 0) + serviceFinite(town[key], 0);
    out[key] = Object.hasOwn(EFFECT_CAPS, key) ? Math.min(EFFECT_CAPS[key], sum) : sum;
  }
  // the tree (and combat) use percent points for dodge and crit, the town uses fractions
  for (const [key, cap] of [['dodge_bonus', 0.5], ['crit_bonus', 1]]) {
    out[key] = serviceFinite(treeEffects?.[key], 0) + Math.min(cap, serviceFinite(town[key], 0)) * 100;
  }
  const damage = 1 + serviceFinite(town.damage_bonus, 0);
  for (const key of ['melee_damage_mult', 'ranged_damage_mult', 'magic_damage_mult']) {
    out[key] = serviceFinite(out[key], 1) * damage;
  }
  out.max_hp_mult = serviceFinite(out.max_hp_mult, 1) * (1 + serviceFinite(town.max_hp_bonus, 0));
  out.potion_healing_mult = Math.max(0.1, serviceFinite(out.potion_healing_mult, 1) * (1 + serviceFinite(town.potion_healing_bonus, 0)));
  for (const key of TOWN_ONLY_EFFECT_KEYS) out[key] = serviceFinite(town[key], 0);
  for (const key of TOWN_FACTOR_KEYS) out[key] = serviceFinite(town[key], 1);
  return out;
}

// ---- forge ----

function isForgeGear(item) {
  if (!item || typeof item !== 'object' || item.type === 'consumable') return false;
  if (!EQUIPMENT_SLOTS.includes(item.slot)) return false;
  return Object.values(item.statBonuses || {}).some(v => Number.isFinite(v) && v > 0);
}

export function getServiceItems(save, carriedItems = []) {
  const carried = getTown(save).portal ? serviceList(carriedItems) : [];
  const all = [...serviceList(save.stash), ...serviceList(save.pendingLoadout), ...carried];
  return [...new Set(all)].filter(isForgeGear);
}

// accepts an item or its id. reference wins because ids repeat across sessions.
function findServiceItem(save, ref, carriedItems) {
  const items = getServiceItems(save, carriedItems);
  const id = typeof ref === 'string' ? ref : ref?.id;
  return items.find(i => i === ref) || (id !== undefined && items.find(i => i.id === id)) || null;
}

function primaryStatOf(item) {
  let best = null;
  for (const [stat, value] of Object.entries(item.statBonuses)) {
    if (Number.isFinite(value) && value > 0 && (best === null || value > item.statBonuses[best])) best = stat;
  }
  return best;
}

export function getTemperCost(save, item, mult = getOutputMultiplier(save, 'forge')) {
  if (!isForgeGear(item)) return null;
  const step = serviceCount(item.temper);
  if (step >= TEMPER_MAX) return null;
  // the first band only uses what floors 1-3 drop
  let cost;
  if (step < 3) cost = { timber: 2 + step, stone: 1 + step };
  else if (step < 6) cost = { stone: step + 1, iron: step - 1 };
  else cost = { iron: step, crystal: step - 4 };
  const keep = 1 - giftTotal(save, 'temper_discount');
  for (const mat of Object.keys(cost)) cost[mat] = Math.max(1, roundHalfUp(cost[mat] * keep));
  const essence = roundHalfUp(TEMPER_BASE_ESSENCE * Math.pow(TEMPER_ESSENCE_GROWTH, step) * keep * (2 - mult));
  return { cost, essence };
}

export function temperItem(save, item, carriedItems = []) {
  const forge = serviceOutput(save, 'forge');
  if (!forge) return serviceFail('Build the forge first.');
  const target = findServiceItem(save, item, carriedItems);
  if (!target) return serviceFail('The forge cannot work that.');
  const step = serviceCount(target.temper);
  if (step >= TEMPER_MAX) return serviceFail('It can take no more tempering.');
  if (step >= forge.temperCap) return serviceFail('Upgrade the forge to temper further.');
  const price = getTemperCost(save, target);
  const short = serviceCanPay(save, price.cost, price.essence);
  if (short) return serviceFail(short);

  servicePay(save, price.cost, price.essence);
  target.temper = step + 1;
  target.statBonuses[primaryStatOf(target)] += 1;
  target.name = `${String(target.name).replace(/\s\+\d+$/, '')} +${target.temper}`;
  addDeed(save, 'tempers', 1);
  return serviceDone({ item: target });
}

export function getMeldPreview(save, target, fodder, carriedItems = []) {
  if (getEffectiveLevel(save, 'forge') < 2) return serviceFail('Melding needs a level 2 forge.');
  const item = findServiceItem(save, target, carriedItems);
  const food = findServiceItem(save, fodder, carriedItems);
  if (!item || !food) return serviceFail('The forge cannot work that.');
  if (item === food) return serviceFail('An item cannot be melded into itself.');
  if (item.waypoint || food.waypoint) return serviceFail('Borrowed gear cannot be melded.');
  const step = SERVICE_RARITIES.indexOf(item.rarity);
  if (step < 0) return serviceFail('The forge does not know that make.');
  if (serviceCount(item.melds) >= step + 1) return serviceFail('It cannot hold another meld.');

  const best = primaryStatOf(food);
  const gains = {};
  for (const [stat, value] of Object.entries(food.statBonuses)) {
    if (!Number.isFinite(value)) continue;
    const gain = Math.max(stat === best ? 1 : 0, Math.floor(value * 0.5));
    if (gain > 0) gains[stat] = gain;
  }
  const statBonuses = { ...item.statBonuses };
  for (const [stat, gain] of Object.entries(gains)) statBonuses[stat] = (statBonuses[stat] || 0) + gain;
  return serviceDone({ item, fodder: food, gains, statBonuses });
}

export function meldItems(save, target, fodder, carriedItems = []) {
  const preview = getMeldPreview(save, target, fodder, carriedItems);
  if (!preview.ok) return preview;
  const { item, fodder: food, statBonuses } = preview;
  item.statBonuses = statBonuses;
  item.melds = serviceCount(item.melds) + 1;
  for (const list of [save.stash, save.pendingLoadout, carriedItems]) {
    const index = serviceList(list).indexOf(food);
    if (index >= 0) list.splice(index, 1);
  }
  return serviceDone({ item, removed: food });
}

export function getAscendCost(save, item, mult = getOutputMultiplier(save, 'forge')) {
  if (!isForgeGear(item)) return null;
  const price = serviceDef(ASCEND_COSTS, item.rarity);
  return price ? { cost: { ...price.cost }, essence: roundHalfUp(price.essence * (2 - mult)) } : null;
}

export function ascendItem(save, item, carriedItems = []) {
  if (getEffectiveLevel(save, 'forge') < 3) return serviceFail('Ascending needs a level 3 forge.');
  const target = findServiceItem(save, item, carriedItems);
  if (!target) return serviceFail('The forge cannot work that.');
  const price = getAscendCost(save, target);
  if (!price) return serviceFail('It cannot be raised any higher.');
  const short = serviceCanPay(save, price.cost, price.essence);
  if (short) return serviceFail(short);

  servicePay(save, price.cost, price.essence);
  target.rarity = SERVICE_RARITIES[SERVICE_RARITIES.indexOf(target.rarity) + 1];
  for (const [stat, value] of Object.entries(target.statBonuses)) {
    if (value > 0) target.statBonuses[stat] = Math.ceil(value * 1.25);
  }
  return serviceDone({ item: target });
}

// ---- apothecary, library, shrine, tavern, barracks ----

// prep belongs to the run in progress: a portal or a save-and-quit holds one
const runUnderway = town => town.portal || readStoredRun() !== null;
const UNDERWAY_REASON = 'Your descent is still underway.';

export function getBrewLimit(save) {
  return serviceOutput(save, 'apothecary')?.brews || 0;
}

export function brewPotion(save, brewId) {
  const brew = serviceDef(BREW_DEFS, brewId);
  if (!brew) return serviceFail('No such recipe.');
  const town = getTown(save);
  if (runUnderway(town)) return serviceFail(UNDERWAY_REASON);
  const level = getEffectiveLevel(save, 'apothecary');
  if (level < 1) return serviceFail('Build the apothecary first.');
  if (level < brew.unlock) return serviceFail('Upgrade the apothecary to learn that recipe.');
  const have = serviceCount(town.prep.brews[brewId]);
  const packed = Object.values(town.prep.brews).reduce((sum, n) => sum + serviceCount(n), 0);
  if (packed >= getBrewLimit(save)) return serviceFail('Your pack is full.');
  if (brew.maxPerRun && have >= brew.maxPerRun) return serviceFail('You can only carry one of those.');
  const short = serviceCanPay(save, brew.cost, brew.essence);
  if (short) return serviceFail(short);

  servicePay(save, brew.cost, brew.essence);
  town.prep.brews[brewId] = have + 1;
  return serviceDone({ count: have + 1 });
}

export function unbrewPotion(save, brewId) {
  const brew = serviceDef(BREW_DEFS, brewId);
  if (!brew) return serviceFail('No such recipe.');
  const town = getTown(save);
  if (runUnderway(town)) return serviceFail(UNDERWAY_REASON);
  const have = serviceCount(town.prep.brews[brewId]);
  if (have < 1) return serviceFail('None packed.');

  if (have === 1) delete town.prep.brews[brewId];
  else town.prep.brews[brewId] = have - 1;
  for (const [mat, qty] of Object.entries(brew.cost)) save.materials[mat] = (save.materials[mat] || 0) + qty;
  save.currency = (save.currency || 0) + brew.essence;
  return serviceDone({ count: have - 1 });
}

export function getTomeSlots(save) {
  return serviceOutput(save, 'library')?.tomeSlots || 0;
}

export function learnTome(save, id) {
  const tome = serviceDef(TOME_DEFS, id);
  if (!tome) return serviceFail('No such tome.');
  const town = getTown(save);
  if (town.tomes.known.includes(id)) return serviceFail('Already studied.');
  const level = getEffectiveLevel(save, 'library');
  if (level < 1) return serviceFail('Build the library first.');
  if (level < tome.unlock) return serviceFail('Upgrade the library to study that.');
  const short = serviceCanPay(save, tome.cost);
  if (short) return serviceFail(short);

  servicePay(save, tome.cost);
  town.tomes.known.push(id);
  return serviceDone({ id });
}

// removing is always allowed; adding needs a free slot
function toggleInList(list, id, slots, fullReason) {
  const index = list.indexOf(id);
  if (index >= 0) {
    list.splice(index, 1);
    return serviceDone({ id, active: false });
  }
  if (list.length >= slots) return serviceFail(fullReason);
  list.push(id);
  return serviceDone({ id, active: true });
}

export function toggleTome(save, id) {
  const tomes = getTown(save).tomes;
  if (!serviceDef(TOME_DEFS, id) || !tomes.known.includes(id)) return serviceFail('You have not studied that.');
  return toggleInList(tomes.slotted, id, getTomeSlots(save), 'No free tome slot.');
}

export function getBlessingSlots(save) {
  return serviceOutput(save, 'shrine')?.blessings || 0;
}

export function toggleBlessing(save, id) {
  if (!serviceDef(BLESSING_DEFS, id)) return serviceFail('No such blessing.');
  const town = getTown(save);
  if (runUnderway(town)) return serviceFail(UNDERWAY_REASON);
  const slots = getBlessingSlots(save);
  if (slots < 1) return serviceFail('Build the shrine first.');
  return toggleInList(town.prep.blessings, id, slots, 'No free blessing slot.');
}

export function chooseRumor(save, id) {
  const town = getTown(save);
  if (runUnderway(town)) return serviceFail(UNDERWAY_REASON);
  if (id !== null) {
    if (!serviceOutput(save, 'tavern')) return serviceFail('Build the tavern first.');
    if (!serviceDef(RUMOR_DEFS, id) || !town.offers.rumors.includes(id)) return serviceFail('Nobody is telling that one.');
  }
  town.prep.rumor = id;
  return serviceDone({ id });
}

export function toggleBounty(save, id) {
  const town = getTown(save);
  if (runUnderway(town)) return serviceFail(UNDERWAY_REASON);
  const slots = serviceOutput(save, 'barracks')?.bounties || 0;
  if (slots < 1) return serviceFail('Build the barracks first.');
  if (!serviceDef(BOUNTY_DEFS, id) || !town.offers.bounties.includes(id)) return serviceFail('That bounty is not posted.');
  return toggleInList(town.prep.bounties, id, slots, 'You cannot take on more bounties.');
}

// ---- market ----

// clamped so a bad rng can never index out of range
function rollUnit(rng) {
  return Math.min(0.999999, Math.max(0, serviceFinite(rng(), 0)));
}

function drawFrom(pool, count, rng) {
  const left = [...pool];
  const out = [];
  while (out.length < count && left.length > 0) {
    out.push(left.splice(Math.floor(rollUnit(rng) * left.length), 1)[0]);
  }
  return out;
}

// deeper delvers attract better stock
function rollWareRarity(floor, rng) {
  const roll = rollUnit(rng);
  if (floor >= 10 && roll < 0.03) return 'legendary';
  if (floor >= 7 && roll < 0.15) return 'epic';
  if (floor >= 4 && roll < 0.40) return 'rare';
  return roll < 0.70 ? 'uncommon' : 'common';
}

export function rollMarketStock(save, rng = Math.random, mult = getOutputMultiplier(save, 'market')) {
  const town = getTown(save);
  const market = serviceOutput(save, 'market');
  const wares = market ? market.wares + (getAchievementBonuses(save).unlocks.includes('shop_tier_2') ? 1 : 0) : 0;
  const floor = Math.min(10, Math.max(1, serviceCount(town.deeds.deepest)));
  const keep = (1 - giftTotal(save, 'market_discount')) * (2 - mult);
  const price = base => Math.max(1, roundHalfUp(base * keep));
  const stock = [];
  for (let i = 0; i < wares; i++) {
    let item;
    let kind = 'gear';
    if (rollUnit(rng) < MARKET_CONSUMABLE_CHANCE) {
      kind = 'consumable';
      const template = CONSUMABLE_TYPES[Math.floor(rollUnit(rng) * CONSUMABLE_TYPES.length)];
      item = { ...generateConsumable(floor), name: template.name, effect: template.effect, magnitude: template.magnitudeBase, rarity: template.rarity, description: `${template.name}.` };
    } else {
      item = generateItem({ floorLevel: floor, forceRarity: rollWareRarity(floor, rng) });
    }
    // item counters restart each session, so wares need ids that cannot collide with the stash
    item.id = `market_${Date.now()}_${++marketSerial}`;
    const table = kind === 'gear' ? MARKET_GEAR_PRICES : MARKET_CONSUMABLE_PRICES;
    stock.push({ kind, item, price: price(table[item.rarity]), sold: false });
  }
  const unknown = Object.keys(DECOR_DEFS).filter(t => !DECOR_DEFS[t].starter && !town.designs.includes(t));
  if (stock.length > 0 && unknown.length > 0 && rollUnit(rng) < MARKET_DESIGN_CHANCE) {
    const designType = drawFrom(unknown, 1, rng)[0];
    stock[stock.length - 1] = { kind: 'design', designType, price: price(MARKET_DESIGN_PRICE), sold: false };
  }
  town.offers.market = stock;
  return stock;
}

export function buyMarketItem(save, index) {
  if (!serviceOutput(save, 'market')) return serviceFail('Build the market first.');
  const town = getTown(save);
  const entry = Number.isInteger(index) ? town.offers.market[index] : null;
  if (!entry || !Number.isFinite(entry.price) || entry.price <= 0) return serviceFail('Nothing there to buy.');
  if (entry.sold) return serviceFail('Already sold.');
  const isDesign = entry.kind === 'design';
  if (isDesign) {
    if (!serviceDef(DECOR_DEFS, entry.designType)) return serviceFail('Nothing there to buy.');
    if (town.designs.includes(entry.designType)) return serviceFail('You already know that design.');
  } else {
    if (!entry.item) return serviceFail('Nothing there to buy.');
    if (!Array.isArray(save.stash) || save.stash.length >= getStashLimit(save)) return serviceFail('Your stash is full.');
  }
  const short = serviceCanPay(save, {}, entry.price);
  if (short) return serviceFail(short);

  servicePay(save, {}, entry.price);
  entry.sold = true;
  if (isDesign) unlockDesign(save, entry.designType);
  else save.stash.push(entry.item);
  addDeed(save, 'purchases', 1);
  return serviceDone({ entry, item: entry.item });
}

export function getTradeRate(save) {
  return serviceOutput(save, 'market')?.tradeRate || 0;
}

export function tradeMaterials(save, from, to, lots) {
  const rate = getTradeRate(save);
  if (!rate) return serviceFail('Build the market first.');
  if (!MATERIALS.includes(from) || !MATERIALS.includes(to) || from === to) return serviceFail('Pick two different materials.');
  if (to === 'aether') return serviceFail('Nobody sells aether.');
  if (!Number.isInteger(lots) || lots < 1) return serviceFail('Trade at least one lot.');
  const cost = { [from]: rate * lots };
  const short = serviceCanPay(save, cost);
  if (short) return serviceFail(short);

  servicePay(save, cost);
  save.materials[to] = (save.materials[to] || 0) + lots;
  return serviceDone({ spent: rate * lots, gained: lots });
}

// ---- beacon ----

export function getBeaconCost(level) {
  return Math.round(BEACON_BASE_COST * Math.pow(BEACON_COST_GROWTH, serviceCount(level)));
}

export function feedBeacon(save, material, amount) {
  const isEssence = material === 'essence';
  if (!isEssence && !MATERIALS.includes(material)) return serviceFail('The beacon will not take that.');
  if (!Number.isInteger(amount) || amount < 1) return serviceFail('Offer at least one.');
  const points = isEssence ? Math.floor(amount / BEACON_ESSENCE_PER_POINT) : amount * BEACON_MATERIAL_VALUE[material];
  if (points < 1) return serviceFail(`Offer at least ${BEACON_ESSENCE_PER_POINT} essence.`);
  // essence is taken in whole points, the change stays in the purse
  const cost = isEssence ? {} : { [material]: amount };
  const essence = isEssence ? points * BEACON_ESSENCE_PER_POINT : 0;
  const short = serviceCanPay(save, cost, essence);
  if (short) return serviceFail(short);

  const beacon = getTown(save).beacon;
  servicePay(save, cost, essence);
  let level = serviceCount(beacon.level);
  let progress = serviceCount(beacon.progress) + points;
  let gained = 0;
  while (progress >= getBeaconCost(level)) {
    progress -= getBeaconCost(level);
    level++;
    gained++;
  }
  beacon.level = level;
  beacon.progress = progress;
  return serviceDone({ level, progress, gained });
}

// ---- returning home ----

export function rollTownOffers(save, rng = Math.random) {
  const town = getTown(save);
  const rumors = serviceOutput(save, 'tavern')?.rumors || 0;
  const slots = serviceOutput(save, 'barracks')?.bounties || 0;
  town.offers.rumors = drawFrom(Object.keys(RUMOR_DEFS), rumors, rng);
  // one more posting than you can take, so there is a choice
  town.offers.bounties = drawFrom(Object.keys(BOUNTY_DEFS), slots ? slots + 1 : 0, rng);
  rollMarketStock(save, rng);
  return town.offers;
}

// short runs earn a share, so dying on purpose does not farm the fields
export function getTownIncome(save, floorsReached) {
  const share = Math.min(1, Math.max(0, serviceFinite(floorsReached, 0)) / INCOME_FULL_FLOORS);
  const income = createEmptyMaterials();
  for (const type of ['farm', 'mine']) {
    const output = serviceOutput(save, type);
    if (!output) continue;
    const mult = getOutputMultiplier(save, type);
    for (const [mat, qty] of Object.entries(output.income)) income[mat] += roundHalfUp(qty * mult * share);
  }
  return income;
}

function payBounties(save, tallies) {
  const slots = serviceOutput(save, 'barracks')?.bounties || 0;
  const mult = getOutputMultiplier(save, 'barracks');
  const paid = [];
  const taken = [...new Set(serviceList(getTown(save).prep?.bounties))]
    .filter(id => serviceDef(BOUNTY_DEFS, id))
    .slice(0, slots);
  for (const id of taken) {
    const bounty = BOUNTY_DEFS[id];
    if (serviceCount(tallies[bounty.stat]) < bounty.count) continue;
    const reward = {};
    for (const [key, qty] of Object.entries(bounty.reward)) {
      reward[key] = roundHalfUp(qty * mult);
      if (key === 'essence') reward[key] = withGiftEssence(save, reward[key]);
      if (key === 'essence') save.currency = (save.currency || 0) + reward[key];
      else save.materials[key] = (save.materials[key] || 0) + reward[key];
    }
    paid.push({ id, name: bounty.name, reward });
  }
  return paid;
}

// brews still in the prep never fit in the pack: give back what they cost
function refundBrews(save) {
  let count = 0;
  for (const [id, n] of Object.entries(getTown(save).prep.brews || {})) {
    const brew = serviceDef(BREW_DEFS, id);
    for (let i = 0; brew && i < serviceCount(n); i++) {
      for (const [mat, qty] of Object.entries(brew.cost)) save.materials[mat] = (save.materials[mat] || 0) + qty;
      save.currency = (save.currency || 0) + brew.essence;
      count++;
    }
  }
  return count;
}

// a run lost to a page reload never happened: hand back everything it took, once
export function restoreLostRun(save) {
  const town = getTown(save);
  const launch = town.launch;
  if (!launch) return false;
  town.launch = null;
  if (readStoredRun() !== null) return false;
  town.prep = {
    brews: { ...(launch.brews || {}) },
    blessings: [...serviceList(launch.blessings)],
    rumor: launch.rumor || null,
    bounties: [...serviceList(launch.bounties)],
  };
  if (launch.draughtOwed) town.draughtOwed = true;
  if (launch.loadout) {
    // other items may have been queued while the run was saved. older saves packed a single item
    const queued = serviceList(save.pendingLoadout);
    save.pendingLoadout = [];
    packLoadout(save, [].concat(launch.loadout, queued).filter(Boolean));
  }
  save.pendingRunPurchases = [...serviceList(launch.purchases), ...serviceList(save.pendingRunPurchases)];
  return true;
}

export function settleReturn(save, runSummary, runTallies, rng = Math.random) {
  if (!save) return null;
  const town = getTown(save);
  const tallies = runTallies || {};
  const floors = serviceCount(runSummary?.floorsReached);
  const cause = runSummary?.causeOfDeath ?? null;
  const restorationBefore = getRestoration(save).percent;

  // a waypoint start skips floors, and skipped floors earn nothing
  const startedAt = Number.isInteger(runSummary?.startFloor) && runSummary.startFloor > 1 ? runSummary.startFloor : 1;
  const walked = Math.max(Math.min(1, floors), floors - (startedAt - 1));
  // started and dropped: no floor cleared, so no income, return or fresh offers.
  // a floor 1 death still counts, a waypoint death needs a kill
  const idle = floors <= startedAt && (cause === 'abandoned' || (startedAt > 1 && serviceCount(runSummary?.enemiesKilled) === 0));
  const income = idle ? createEmptyMaterials() : getTownIncome(save, walked);
  for (const mat of MATERIALS) save.materials[mat] = (save.materials[mat] || 0) + income[mat];
  const bounties = payBounties(save, tallies);

  for (const biome of ['wilds', 'cave', 'dungeon']) addDeed(save, `kills_${biome}`, serviceCount(tallies.byBiome?.[biome]));
  addDeed(save, 'bosses', serviceCount(tallies.bosses));
  if (!idle) addDeed(save, 'returns', 1);
  town.lastReturn = { cause, bosses: serviceCount(tallies.bosses), newDeepest: floors > (town.deeds.deepest || 0) };
  setDeedMax(save, 'deepest', floors);

  // the rank the run started on, never the gate row, which can move meanwhile
  if (cause === 'Victory' && runSummary.rank === town.rank.unlocked && town.rank.unlocked < SERVICE_MAX_RANK) {
    town.rank.unlocked += 1;
  }

  // an unread report must not swallow who is still missing
  const lost = [...new Set([...(Array.isArray(town.homecoming?.lost) ? town.homecoming.lost : []), ...(Array.isArray(runSummary?.lost) ? runSummary.lost : [])])]
    .filter(id => Object.prototype.hasOwnProperty.call(VILLAGER_DEFS, id) && !town.villagers[id]);

  const refunded = refundBrews(save);
  town.prep = { brews: {}, blessings: [], rumor: null, bounties: [] };
  town.launch = null;
  town.portal = false;
  const arrivals = Object.keys(town.villagers).filter(id => !town.villagers[id].met);
  const gifts = claimGifts(save);
  if (!idle) rollTownOffers(save, rng); // after gifts so a new discount shows at once

  town.homecoming = {
    cause, floors, income, bounties, arrivals, gifts, lost, refunded,
    restorationBefore,
    restorationAfter: getRestoration(save).percent,
  };
  return town.homecoming;
}
