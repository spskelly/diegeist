// src/progression.js

import { repairItemIds } from './items.js';
import { LOADOUT_SLOT_COUNT } from './constants.js';
import { createTownState, normalizeTownState, adoptSeptemberTown } from './town-state.js';

export const ACHIEVEMENTS = [
  { id: 'rat_slayer', name: 'Rat Slayer', description: 'Kill 50 rats across all runs', condition: { type: 'kill', target: 'Rat', count: 50 }, bonus: { type: 'damage_mult', value: 1.05, scope: 'floor_1_2' } },
  { id: 'sharpshooter', name: 'Sharpshooter', description: 'Land 100 critical hits as Archer', condition: { type: 'crits', class: 'archer', count: 100 }, bonus: { type: 'crit_chance', value: 0.02, scope: 'archer' } },
  { id: 'arcane_mastery', name: 'Arcane Mastery', description: 'Deal 1000 total magic damage', condition: { type: 'magic_damage', count: 1000 }, bonus: { type: 'stat', stat: 'INT', value: 1, scope: 'mage' } },
  { id: 'ironclad', name: 'Ironclad', description: 'As Fighter, walk from floor 1 to floor 4 taking under 50 damage', condition: { type: 'low_damage_run', class: 'fighter', count: 50, floor: 4 }, bonus: { type: 'stat', stat: 'CON', value: 1, scope: 'fighter' } },
  { id: 'descent', name: 'Descent', description: 'Reach floor 5 for the first time', condition: { type: 'reach_floor', count: 5 }, bonus: { type: 'unlock', item: 'scroll_mapping' } },
  { id: 'deep_dweller', name: 'Deep Dweller', description: 'Reach floor 10 for the first time', condition: { type: 'reach_floor', count: 10 }, bonus: { type: 'unlock', item: 'rare_starting_gear' } },
  { id: 'vanquisher', name: 'Vanquisher', description: 'Defeat the floor 10 boss', condition: { type: 'beat_boss', floor: 10, count: 1 }, bonus: { type: 'unlock', item: 'shop_tier_2' } },
  { id: 'collector', name: 'Collector', description: 'Have 15 items in stash simultaneously', condition: { type: 'stash_count', count: 15 }, bonus: { type: 'stash_slot', value: 1 } },
];

// what unlocked achievements give this class. read at use, so class scope holds
export function getAchievementBonuses(save, classKey = null) {
  const out = { stats: {}, critChance: 0, earlyDamage: 1, unlocks: [], stashSlots: 0 };
  for (const { id, bonus } of ACHIEVEMENTS) {
    if (!save?.achievements?.[id]?.unlocked) continue;
    if (bonus.type === 'unlock') out.unlocks.push(bonus.item);
    else if (bonus.type === 'stash_slot') out.stashSlots += bonus.value;
    else if (bonus.type === 'damage_mult') out.earlyDamage *= bonus.value;
    else if (bonus.scope !== classKey) continue;
    else if (bonus.type === 'stat') out.stats[bonus.stat] = (out.stats[bonus.stat] || 0) + bonus.value;
    else if (bonus.type === 'crit_chance') out.critChance += bonus.value;
  }
  return out;
}

export function getStashLimit(save) {
  return 30 + getAchievementBonuses(save).stashSlots;
}

export const SHOP_ITEMS = [
  { id: 'stat_str_1', name: '+1 STR', cost: 50, category: 'permanent_stat', stat: 'STR', value: 1 },
  { id: 'stat_str_2', name: '+1 STR (II)', cost: 100, category: 'permanent_stat', stat: 'STR', value: 1 },
  { id: 'stat_dex_1', name: '+1 DEX', cost: 50, category: 'permanent_stat', stat: 'DEX', value: 1 },
  { id: 'stat_dex_2', name: '+1 DEX (II)', cost: 100, category: 'permanent_stat', stat: 'DEX', value: 1 },
  { id: 'stat_con_1', name: '+1 CON', cost: 50, category: 'permanent_stat', stat: 'CON', value: 1 },
  { id: 'stat_int_1', name: '+1 INT', cost: 50, category: 'permanent_stat', stat: 'INT', value: 1 },
  { id: 'stat_wis_1', name: '+1 WIS', cost: 50, category: 'permanent_stat', stat: 'WIS', value: 1 },
  { id: 'stat_lck_1', name: '+1 LCK', cost: 50, category: 'permanent_stat', stat: 'LCK', value: 1 },
  { id: 'perk_potion_boost', name: 'Potions heal 20% more', cost: 150, category: 'permanent_perk', perkId: 'potion_boost' },
  { id: 'perk_show_traps', name: 'Show traps on minimap', cost: 120, category: 'permanent_perk', perkId: 'show_traps' },
  { id: 'perk_extra_belt', name: '+1 Belt slot', cost: 200, category: 'permanent_perk', perkId: 'extra_belt' },
  { id: 'starting_sword', name: 'Start with Common Sword', cost: 30, category: 'starting_gear', oneTime: false },
  { id: 'starting_potions', name: 'Start with 3x Health Potions', cost: 40, category: 'consumable_pack', oneTime: false },
];

export class SaveData {
  constructor() {
    this.currency = 0;
    this.stash = [];
    this.achievements = {};
    this.shopPurchases = [];
    this.pendingRunPurchases = [];
    this.permanentStats = {};
    this.permanentPerks = [];
    this.runHistory = [];
    this.settings = { sfxVolume: 0.7, ambientVolume: 0.7 };
    // stash items packed for the next run
    this.pendingLoadout = [];
    // gear from the last run still waiting to be stashed: { items, victory, stashedCount }
    this.runCarryover = null;
    this.materials = { timber: 0, stone: 0, iron: 0, crystal: 0, aether: 0 };
    this.classXP = { fighter: 0, archer: 0, mage: 0 };
    this.classLevels = { fighter: 1, archer: 1, mage: 1 };
    this.skillPoints = { fighter: 0, archer: 0, mage: 0 };
    this.skillInvestments = { fighter: {}, archer: {}, mage: {} };
    this.townPlayerPos = null;
    this.town = createTownState();
  }

  addCurrency(amount) {
    this.currency += amount;
  }

  spendCurrency(amount) {
    if (this.currency < amount) return false;
    this.currency -= amount;
    return true;
  }

  addToStash(item) {
    if (this.stash.length >= getStashLimit(this)) return false;
    this.stash.push(item);
    return true;
  }

  // takes the row itself or an id
  removeFromStash(ref) {
    const idx = typeof ref === 'string' ? this.stash.findIndex(i => i.id === ref) : this.stash.indexOf(ref);
    if (idx === -1) return null;
    return this.stash.splice(idx, 1)[0];
  }

  addRunHistory(summary) {
    this.runHistory.push({ ...summary, timestamp: Date.now() });
  }

  addPermanentStat(stat, value) {
    this.permanentStats[stat] = (this.permanentStats[stat] || 0) + value;
  }

  addPerk(perkId) {
    if (!this.permanentPerks.includes(perkId)) {
      this.permanentPerks.push(perkId);
    }
  }

  addMaterials(mats) {
    for (const [key, val] of Object.entries(mats)) {
      if (key in this.materials && val > 0) {
        this.materials[key] += val;
      }
    }
  }

  canAfford(cost) {
    for (const [key, val] of Object.entries(cost)) {
      if ((this.materials[key] || 0) < val) return false;
    }
    return true;
  }

  spendMaterials(cost) {
    if (!this.canAfford(cost)) return false;
    for (const [key, val] of Object.entries(cost)) {
      this.materials[key] -= val;
    }
    return true;
  }

  updateAchievementProgress(achievementId, newProgress) {
    if (!this.achievements[achievementId]) {
      this.achievements[achievementId] = { progress: 0, unlocked: false };
    }
    this.achievements[achievementId].progress = newProgress;
  }

  serialize() {
    return JSON.stringify({
      currency: this.currency,
      stash: this.stash,
      achievements: this.achievements,
      shopPurchases: this.shopPurchases,
      pendingRunPurchases: this.pendingRunPurchases,
      permanentStats: this.permanentStats,
      permanentPerks: this.permanentPerks,
      runHistory: this.runHistory,
      settings: this.settings,
      pendingLoadout: this.pendingLoadout,
      runCarryover: this.runCarryover,
      materials: this.materials,
      classXP: this.classXP,
      classLevels: this.classLevels,
      skillPoints: this.skillPoints,
      skillInvestments: this.skillInvestments,
      townPlayerPos: this.townPlayerPos,
      town: this.town,
    });
  }

  static deserialize(json) {
    const data = JSON.parse(json);
    const save = new SaveData();
    Object.assign(save, data);
    const preTown = data.town === undefined;
    repairSaveFields(save);
    // also covers saves from before the town existed
    save.town = normalizeTownState(save.town);
    if (preTown && save.runHistory.length > 0) {
      // credit the floors already walked, and hand out the first Recall Draught once
      save.town.deeds.deepest = save.runHistory.reduce((best, run) => Math.max(best, Number.isFinite(run.floorsReached) ? run.floorsReached : 0), 0);
      save.town.draughtOwed = true;
    }
    if (preTown) adoptSeptemberTown(save, data);
    for (const key of ['buildings', 'blueprints', 'brewedPotions', 'preRunBlessing']) delete save[key];
    // the INT bonus used to be written into every class's stats: take it back once
    const arcane = save.achievements?.arcane_mastery;
    if (arcane?.unlocked && !arcane.scoped) {
      if (save.permanentStats?.INT > 0) save.permanentStats.INT -= 1;
      arcane.scoped = true;
    }
    return save;
  }
}

const saveRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const saveNumber = (v, fallback, min = 0) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.max(min, Number(v)) : fallback);

// queues items in order, one per slot. what does not fit goes to the stash, past its limit rather than lost
export function packLoadout(save, items) {
  for (const item of items) {
    const taken = item.slot && save.pendingLoadout.some(q => q.slot === item.slot);
    if (taken || save.pendingLoadout.length >= LOADOUT_SLOT_COUNT) save.stash.push(item);
    else save.pendingLoadout.push(item);
  }
}

// each damaged field falls back on its own, so one bad value never costs the save
function repairSaveFields(save) {
  const clean = new SaveData();
  save.currency = saveNumber(save.currency, 0);
  for (const key of ['stash', 'runHistory']) save[key] = Array.isArray(save[key]) ? save[key].filter(saveRecord) : [];
  for (const key of ['shopPurchases', 'pendingRunPurchases', 'permanentPerks']) {
    save[key] = Array.isArray(save[key]) ? save[key].filter(v => typeof v === 'string') : [];
  }
  for (const key of ['materials', 'classXP', 'classLevels', 'skillPoints']) {
    const stored = saveRecord(save[key]) ? save[key] : {};
    const min = key === 'classLevels' ? 1 : 0;
    save[key] = Object.fromEntries(Object.entries(clean[key]).map(([k, v]) => [k, saveNumber(stored[k], v, min)]));
  }
  for (const key of ['achievements', 'permanentStats', 'settings', 'skillInvestments']) {
    save[key] = { ...clean[key], ...(saveRecord(save[key]) ? save[key] : {}) };
  }
  for (const key of Object.keys(clean.skillInvestments)) {
    if (!saveRecord(save.skillInvestments[key])) save.skillInvestments[key] = {};
  }
  for (const [stat, value] of Object.entries(save.permanentStats)) save.permanentStats[stat] = saveNumber(value, 0);
  // one item could be queued before the loadout had slots
  const queued = [save.pendingLoadoutItem, ...(Array.isArray(save.pendingLoadout) ? save.pendingLoadout : [])].filter(saveRecord);
  delete save.pendingLoadoutItem;
  save.pendingLoadout = [];
  packLoadout(save, queued);
  const waiting = saveRecord(save.runCarryover) && Array.isArray(save.runCarryover.items) ? save.runCarryover.items.filter(saveRecord) : [];
  save.runCarryover = waiting.length === 0 ? null
    : { items: waiting, victory: save.runCarryover.victory === true, stashedCount: saveNumber(save.runCarryover.stashedCount, 0) };
  if (!saveRecord(save.townPlayerPos)) save.townPlayerPos = null;
  if (!saveRecord(save.town)) save.town = null;
}

export class HubShop {
  constructor() {
    this.items = [];
  }

  generate(purchasedIds, save = null) {
    const available = SHOP_ITEMS.filter(item => {
      if (item.category === 'permanent_stat' || item.category === 'permanent_perk') {
        return !purchasedIds.includes(item.id);
      }
      return true;
    });

    const extra = getAchievementBonuses(save).unlocks.includes('shop_tier_2') ? 2 : 0;
    const count = 4 + Math.floor(Math.random() * 3) + extra; // 4-6, 6-8 with tier 2
    const shuffled = available.sort(() => Math.random() - 0.5);
    this.items = shuffled.slice(0, Math.min(count, shuffled.length));
  }

  purchase(save, itemId) {
    const item = this.items.find(i => i.id === itemId);
    if (!item) return false;
    if (!save.spendCurrency(item.cost)) return false;

    if (item.category === 'permanent_stat') {
      save.addPermanentStat(item.stat, item.value);
      save.shopPurchases.push(item.id);
    } else if (item.category === 'permanent_perk') {
      save.addPerk(item.perkId);
      save.shopPurchases.push(item.id);
    } else if (item.category === 'starting_gear' || item.category === 'consumable_pack') {
      if (!Array.isArray(save.pendingRunPurchases)) save.pendingRunPurchases = [];
      save.pendingRunPurchases.push(item.id);
    }

    this.items = this.items.filter(i => i.id !== itemId);
    return true;
  }
}

const SAVE_KEY = 'diegeist.save.v1';
const RUN_KEY = 'diegeist.run.v1';

function getStorage(storage) {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function loadSaveData(storage = null) {
  const store = getStorage(storage);
  if (!store) return new SaveData();

  const raw = store.getItem(SAVE_KEY);
  if (!raw) return new SaveData();

  try {
    const save = SaveData.deserialize(raw);
    repairSavedItemIds(save, store);
    return save;
  } catch (_err) {
    return new SaveData();
  }
}

// older saves numbered items per page load, so ids repeat. stored copies are rewritten
function repairSavedItemIds(save, store) {
  const seen = new Set();
  const stored = [...save.stash, ...save.pendingLoadout, ...(save.runCarryover?.items || [])];
  if (repairItemIds(stored, seen)) persistSaveData(save, store);
  let snapshot;
  try {
    snapshot = JSON.parse(store.getItem(RUN_KEY));
  } catch (_err) {
    return; // a damaged run is left for the run loader to judge
  }
  const player = snapshot?.player;
  const list = value => (Array.isArray(value) ? value : []);
  const carried = [...Object.values(player?.equipment || {}), ...list(player?.inventory), ...list(player?.belt), ...list(snapshot?.map?.items)];
  if (repairItemIds(carried, seen)) store.setItem(RUN_KEY, JSON.stringify(snapshot));
}

export function persistSaveData(saveData, storage = null) {
  const store = getStorage(storage);
  if (!store) return false;
  store.setItem(SAVE_KEY, saveData.serialize());
  return true;
}
