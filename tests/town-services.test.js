import { describe, it, expect } from 'vitest';
import { SaveData } from '../src/progression.js';
import { MATERIALS } from '../src/resources.js';
import { generateItem } from '../src/items.js';
import {
  BUILDING_DEFS, BREW_DEFS, TOME_DEFS, BLESSING_DEFS, RUMOR_DEFS, BOUNTY_DEFS, DECOR_DEFS,
  BRIDGE_COST, VILLAGER_DEFS,
} from '../src/town-data.js';
import { getTown, getOutputMultiplier } from '../src/town-state.js';
import {
  BUILDING_OUTPUT, computeTownRunEffects, mergeRunEffects, getServiceItems, getTemperCost, temperItem,
  getMeldPreview, meldItems, getAscendCost, ascendItem, getBrewLimit, brewPotion, unbrewPotion,
  learnTome, toggleTome, getTomeSlots, toggleBlessing, getBlessingSlots, chooseRumor, toggleBounty,
  rollMarketStock, buyMarketItem, tradeMaterials, getTradeRate, getBeaconCost, feedBeacon,
  rollTownOffers, getTownIncome, settleReturn,
} from '../src/town-services.js';

// deterministic rng
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeSave(levels = {}, opts = {}) {
  const save = new SaveData();
  const town = getTown(save);
  let n = 0;
  for (const [type, level] of Object.entries(levels)) {
    town.buildings.push({ id: `b_${type}`, type, x: 2 + (n % 5) * 5, y: 2 + Math.floor(n / 5) * 5, level });
    town.villagers[BUILDING_DEFS[type].villager] = { rescuedAt: 0, met: true, revealed: [], given: [], gift: false, seen: [] };
    n++;
  }
  save.currency = opts.essence ?? 10000;
  for (const mat of MATERIALS) save.materials[mat] = opts.mats ?? 500;
  return save;
}

function sword(extra = {}) {
  return { id: 'sw1', name: 'Iron Sword', type: 'weapon', slot: 'leftHand', rarity: 'common', statBonuses: { STR: 4, DEX: 1 }, ...extra };
}

const snap = (...things) => JSON.stringify(things);

// runs fn, asserts it was refused and changed nothing
function refused(save, fn, ...extra) {
  const before = snap(save, ...extra);
  const result = fn();
  expect(result.ok).toBe(false);
  expect(typeof result.reason).toBe('string');
  expect(result.reason.length).toBeGreaterThan(0);
  expect(snap(save, ...extra)).toBe(before);
  return result;
}

describe('building output table', () => {
  const nums = text => (text.match(/\d+/g) || []).map(Number);

  it('matches the levelText numbers for every level', () => {
    for (let i = 0; i < 3; i++) {
      const at = (type) => BUILDING_OUTPUT[type][i];
      const text = type => BUILDING_DEFS[type].levelText[i];
      const farm = at('farm');
      expect(nums(text('farm'))).toEqual([Math.round(farm.maxHp * 100), farm.income.timber, ...(farm.income.stone ? [farm.income.stone] : [])]);
      expect(nums(text('mine'))).toEqual(Object.values(at('mine').income));
      expect(nums(text('barracks'))).toEqual([Math.round(at('barracks').damage * 100), at('barracks').bounties]);
      expect(nums(text('watchtower'))[0]).toBe(Math.round(at('watchtower').mapReveal * 100));
      expect(nums(text('apothecary'))[0]).toBe(at('apothecary').brews);
      expect(nums(text('market'))).toEqual([at('market').wares, at('market').tradeRate, 1]);
      expect(nums(text('tavern'))[0]).toBe(at('tavern').rumors);
      expect(nums(text('library'))[0]).toBe(at('library').tomeSlots);
      expect(nums(text('forge'))[0]).toBe(at('forge').temperCap);
    }
    expect(BUILDING_OUTPUT.shrine.map(o => o.blessings)).toEqual([1, 1, 2]);
    expect(BUILDING_OUTPUT.shrine.map(o => o.strength)).toEqual([1, 1.5, 1.5]);
    expect(BUILDING_OUTPUT.tavern.map(o => o.reward)).toEqual([1, 1, 1.25]);
  });
});

describe('computeTownRunEffects', () => {
  it('is neutral for a fresh save and survives garbage', () => {
    const fx = computeTownRunEffects(new SaveData());
    expect(fx.enemy_hp_mult).toBe(1);
    expect(fx.enemy_damage_mult).toBe(1);
    expect(fx.elite_chance_mult).toBe(1);
    for (const [key, value] of Object.entries(fx)) {
      if (!['enemy_hp_mult', 'enemy_damage_mult', 'elite_chance_mult'].includes(key)) expect(value).toBe(0);
    }
    const save = new SaveData();
    save.permanentPerks = null;
    const town = getTown(save);
    town.prep = null;
    town.tomes = null;
    town.beacon = { level: NaN, progress: 0 };
    expect(computeTownRunEffects(save)).toEqual(fx);
    expect(computeTownRunEffects(null)).toEqual(fx);
  });

  it('applies building levels times the output multiplier', () => {
    const save = makeSave({ farm: 3, barracks: 2, watchtower: 3 });
    getTown(save).deeds.kills_wilds = 25;
    const fx = computeTownRunEffects(save);
    expect(getOutputMultiplier(save, 'farm')).toBeGreaterThan(1);
    expect(fx.max_hp_bonus).toBeCloseTo(0.10 * getOutputMultiplier(save, 'farm'), 10);
    expect(fx.damage_bonus).toBeCloseTo(0.06 * getOutputMultiplier(save, 'barracks'), 10);
    expect(fx.map_reveal).toBeCloseTo(Math.min(1, 0.5 * getOutputMultiplier(save, 'watchtower')), 10);
    expect(fx.mark_echoes).toBe(1);
    expect(fx.reveal_traps).toBe(1);
  });

  it('gates watchtower extras by level and merges perks', () => {
    expect(computeTownRunEffects(makeSave({ watchtower: 1 })).mark_echoes).toBe(0);
    expect(computeTownRunEffects(makeSave({ watchtower: 2 })).reveal_traps).toBe(0);
    const save = makeSave();
    save.permanentPerks = ['potion_boost', 'show_traps', 'extra_belt', 'extra_belt', 'bogus'];
    const fx = computeTownRunEffects(save);
    expect(fx.potion_healing_bonus).toBeCloseTo(0.2);
    expect(fx.reveal_traps).toBe(1);
    expect(fx.extra_belt).toBe(1);
  });

  it('adds latched gifts, not unearned ones, and no temper or market discount keys', () => {
    const save = makeSave();
    const town = getTown(save);
    town.villagers.lena = { gift: true };
    town.villagers.kael = { gift: true };
    town.villagers.wren = { gift: false };
    town.villagers.sable = { gift: true };
    const fx = computeTownRunEffects(save);
    expect(fx.starting_potions).toBe(2);
    expect(fx.second_wind).toBe(1);
    expect(fx.fov_bonus).toBe(0);
    expect(fx.temper_discount).toBeUndefined();
    expect(fx.market_discount).toBeUndefined();
  });

  it('applies only as many tomes and blessings as there are slots, and only known tomes', () => {
    const save = makeSave({ library: 1, shrine: 2 });
    const town = getTown(save);
    town.tomes = { known: ['keen_eye', 'light_step'], slotted: ['warded', 'keen_eye', 'light_step', 'junk'] };
    town.prep.blessings = ['ember', 'bark', 'junk'];
    const fx = computeTownRunEffects(save);
    expect(fx.crit_bonus).toBeCloseTo(0.06 * getOutputMultiplier(save, 'library'));
    expect(fx.dodge_bonus).toBe(0);
    expect(fx.magic_resistance).toBe(0);
    expect(fx.damage_bonus).toBeCloseTo(0.1 * 1.5 * getOutputMultiplier(save, 'shrine'));
    expect(fx.damage_reduction).toBe(0);
  });

  it('applies both halves of a rumor, boosting only the reward at tavern 3', () => {
    const save = makeSave({ tavern: 3 });
    getTown(save).prep.rumor = 'restless';
    const fx = computeTownRunEffects(save);
    expect(fx.enemy_hp_mult).toBe(1.25);
    expect(fx.material_bonus).toBeCloseTo(0.5 * 1.25 * getOutputMultiplier(save, 'tavern'));
    getTown(save).prep.rumor = 'dry';
    const dry = computeTownRunEffects(save);
    expect(dry.potion_healing_bonus).toBeCloseTo(-0.4);
    expect(Number.isInteger(dry.gear_level_bonus)).toBe(true);
    getTown(save).prep.rumor = '__proto__';
    expect(computeTownRunEffects(save).enemy_hp_mult).toBe(1);
  });

  it('adds beacon essence per level', () => {
    const save = makeSave();
    getTown(save).beacon.level = 5;
    expect(computeTownRunEffects(save).essence_bonus).toBeCloseTo(0.1);
  });
});

describe('mergeRunEffects', () => {
  const tree = () => ({ melee_damage_mult: 1.1, ranged_damage_mult: 1, magic_damage_mult: 1, max_hp_mult: 1.2, potion_healing_mult: 1, damage_reduction: 0.45, dodge_bonus: 45, magic_resistance: 0.55, crit_bonus: 10, death_save: false });

  it('multiplies, adds, caps and never mutates inputs', () => {
    const town = { ...computeTownRunEffects(null), damage_bonus: 0.1, max_hp_bonus: 0.5, damage_reduction: 0.3, dodge_bonus: 0.3, magic_resistance: 0.3, crit_bonus: 0.05, enemy_hp_mult: 1.25, starting_potions: 2, extra_belt: 1 };
    const t = tree();
    const before = snap(t, town);
    const out = mergeRunEffects(t, town);
    expect(snap(t, town)).toBe(before);
    expect(out.melee_damage_mult).toBeCloseTo(1.21);
    expect(out.magic_damage_mult).toBeCloseTo(1.1);
    expect(out.max_hp_mult).toBeCloseTo(1.8);
    expect(out.damage_reduction).toBe(0.5);
    expect(out.dodge_bonus).toBeCloseTo(75);
    expect(out.magic_resistance).toBe(0.6);
    expect(out.crit_bonus).toBeCloseTo(15);
    expect(out.enemy_hp_mult).toBe(1.25);
    expect(out.starting_potions).toBe(2);
    expect(out.extra_belt).toBe(1);
    expect(out.death_save).toBe(false);
  });

  // 2026-12-25: a mixed-unit cap of 0.5 erased tree dodge (25 points became 0.5)
  it('keeps tree dodge in points and caps only the town share', () => {
    expect(mergeRunEffects({ dodge_bonus: 25 }, null).dodge_bonus).toBe(25);
    expect(mergeRunEffects({ dodge_bonus: 25 }, { dodge_bonus: 0.9 }).dodge_bonus).toBe(75);
    expect(mergeRunEffects({ crit_bonus: 12 }, { crit_bonus: 0.05 }).crit_bonus).toBeCloseTo(17);
    expect(mergeRunEffects(null, { dodge_bonus: NaN }).dodge_bonus).toBe(0);
  });

  it('floors potion healing and handles null inputs and NaN', () => {
    expect(mergeRunEffects(tree(), { potion_healing_bonus: -5 }).potion_healing_mult).toBe(0.1);
    const out = mergeRunEffects(null, null);
    expect(out.max_hp_mult).toBe(1);
    expect(out.enemy_hp_mult).toBe(1);
    const nan = mergeRunEffects(tree(), { crit_bonus: NaN, damage_bonus: 'x', enemy_damage_mult: NaN });
    expect(nan.crit_bonus).toBeCloseTo(10);
    expect(nan.melee_damage_mult).toBeCloseTo(1.1);
    expect(nan.enemy_damage_mult).toBe(1);
  });
});

describe('getServiceItems', () => {
  it('lists gear only, from stash and pending, and carried only with a portal', () => {
    const save = makeSave();
    const pending = sword({ id: 'p' });
    const carried = [sword({ id: 'c' })];
    save.stash = [sword(), { id: 'pot', type: 'consumable', slot: null, statBonuses: {} }, null, { id: 'x', slot: 'head' }];
    save.pendingLoadoutItem = pending;
    expect(getServiceItems(save, carried).map(i => i.id)).toEqual(['sw1', 'p']);
    getTown(save).portal = true;
    expect(getServiceItems(save, carried).map(i => i.id)).toEqual(['sw1', 'p', 'c']);
    expect(getServiceItems(save, 'nope').map(i => i.id)).toEqual(['sw1', 'p']);
    expect(getServiceItems(makeSave())).toEqual([]);
  });
});

describe('temper', () => {
  it('raises the primary stat, replaces the suffix and counts the deed', () => {
    const save = makeSave({ forge: 1 });
    save.stash = [sword()];
    const item = save.stash[0];
    expect(temperItem(save, item).ok).toBe(true);
    expect(temperItem(save, 'sw1').ok).toBe(true);
    expect(item.temper).toBe(2);
    expect(item.name).toBe('Iron Sword +2');
    expect(item.statBonuses).toEqual({ STR: 6, DEX: 1 });
    expect(getTown(save).deeds.tempers).toBe(2);
  });

  it('charges exactly the quoted price', () => {
    const save = makeSave({ forge: 1 });
    save.stash = [sword()];
    const price = getTemperCost(save, save.stash[0]);
    temperItem(save, save.stash[0]);
    expect(save.currency).toBe(10000 - price.essence);
    for (const mat of MATERIALS) expect(save.materials[mat]).toBe(500 - (price.cost[mat] || 0));
  });

  it('caps at +3, +6, +9 by forge level', () => {
    for (const [level, cap] of [[1, 3], [2, 6], [3, 9]]) {
      const save = makeSave({ forge: level });
      save.stash = [sword()];
      for (let i = 0; i < cap; i++) expect(temperItem(save, save.stash[0]).ok).toBe(true);
      refused(save, () => temperItem(save, save.stash[0]));
    }
  });

  it('keeps the first three tempers payable from floors 1-3 and needs iron then crystal', () => {
    const save = makeSave({ forge: 3 });
    const costAt = t => getTemperCost(save, sword({ temper: t }));
    for (let t = 0; t < 3; t++) expect(Object.keys(costAt(t).cost).every(m => m === 'timber' || m === 'stone')).toBe(true);
    for (let t = 3; t < 9; t++) expect(costAt(t).cost.iron).toBeGreaterThan(0);
    for (let t = 6; t < 9; t++) expect(costAt(t).cost.crystal).toBeGreaterThan(0);
    for (let t = 1; t < 9; t++) expect(costAt(t).essence).toBeGreaterThan(costAt(t - 1).essence);
    expect(costAt(9)).toBeNull();
    expect(getTemperCost(save, null)).toBeNull();
  });

  it('applies the Masterwork discount', () => {
    const save = makeSave({ forge: 3 });
    const full = getTemperCost(save, sword({ temper: 5 }));
    getTown(save).villagers.kael.gift = true;
    const cheap = getTemperCost(save, sword({ temper: 5 }));
    expect(cheap.essence).toBe(Math.round(full.essence * 0.75));
    expect(cheap.cost.iron).toBeLessThan(full.cost.iron);
  });

  it('refuses without forge, poor, consumables, strangers and junk', () => {
    const none = makeSave();
    none.stash = [sword()];
    refused(none, () => temperItem(none, none.stash[0]));
    const poor = makeSave({ forge: 1 }, { essence: 0 });
    poor.stash = [sword()];
    refused(poor, () => temperItem(poor, poor.stash[0]));
    const bare = makeSave({ forge: 1 }, { mats: 0 });
    bare.stash = [sword()];
    refused(bare, () => temperItem(bare, bare.stash[0]));
    const save = makeSave({ forge: 1 });
    save.stash = [{ id: 'pot', name: 'Bomb', type: 'consumable', slot: null, statBonuses: {} }];
    for (const bad of [save.stash[0], null, undefined, 7, 'missing', {}, sword({ id: 'stranger' })]) {
      refused(save, () => temperItem(save, bad));
    }
  });

  it('works on the pending loadout and on carried items only with a portal', () => {
    const save = makeSave({ forge: 1 });
    save.pendingLoadoutItem = sword({ id: 'p' });
    expect(temperItem(save, save.pendingLoadoutItem).ok).toBe(true);
    const carried = [sword({ id: 'c' })];
    refused(save, () => temperItem(save, carried[0], carried), carried);
    getTown(save).portal = true;
    expect(temperItem(save, carried[0], carried).ok).toBe(true);
    expect(carried[0].temper).toBe(1);
  });
});

describe('meld', () => {
  const fodder = (extra = {}) => sword({ id: 'f', name: 'Fodder', statBonuses: { STR: 1, CON: 5, WIS: 1 }, ...extra });

  it('previews without changing anything, then matches the preview', () => {
    const save = makeSave({ forge: 2 });
    save.stash = [sword(), fodder()];
    const [target, food] = save.stash;
    const before = snap(save);
    const preview = getMeldPreview(save, target, food);
    expect(snap(save)).toBe(before);
    expect(preview.ok).toBe(true);
    expect(preview.gains).toEqual({ CON: 2 });
    expect(meldItems(save, target, food).ok).toBe(true);
    expect(target.statBonuses).toEqual(preview.statBonuses);
    expect(save.stash).toEqual([target]);
    expect(target.melds).toBe(1);
  });

  it('always gives at least 1 on the best stat', () => {
    const save = makeSave({ forge: 2 });
    save.stash = [sword(), fodder({ statBonuses: { LCK: 1 } })];
    meldItems(save, save.stash[0], save.stash[1]);
    expect(save.stash[0].statBonuses.LCK).toBe(1);
  });

  it('allows one meld per rarity step', () => {
    const save = makeSave({ forge: 2 });
    save.stash = [sword({ rarity: 'uncommon' }), fodder(), fodder({ id: 'g' }), fodder({ id: 'h' })];
    const target = save.stash[0];
    expect(meldItems(save, target, save.stash[1]).ok).toBe(true);
    expect(meldItems(save, target, save.stash[1]).ok).toBe(true);
    refused(save, () => meldItems(save, target, save.stash[1]));
  });

  it('refuses self, clones of self, low forge, strangers and consumables', () => {
    const save = makeSave({ forge: 2 });
    save.stash = [sword(), fodder(), { id: 'pot', type: 'consumable', slot: null, statBonuses: {} }];
    const [target, food, potion] = save.stash;
    refused(save, () => meldItems(save, target, target));
    refused(save, () => meldItems(save, target, { ...target }));
    refused(save, () => meldItems(save, target, potion));
    refused(save, () => meldItems(save, potion, food));
    refused(save, () => meldItems(save, target, sword({ id: 'zzz' })));
    refused(save, () => meldItems(save, null, food));
    const low = makeSave({ forge: 1 });
    low.stash = [sword(), fodder()];
    refused(low, () => meldItems(low, low.stash[0], low.stash[1]));
  });

  it('removes fodder from whichever list holds it, even with duplicate ids', () => {
    const save = makeSave({ forge: 2 });
    getTown(save).portal = true;
    save.stash = [sword({ rarity: 'rare' }), fodder({ id: 'sw1' })];
    const [target, twin] = save.stash;
    expect(meldItems(save, target, twin).ok).toBe(true);
    expect(save.stash).toEqual([target]);
    save.pendingLoadoutItem = fodder();
    expect(meldItems(save, target, save.pendingLoadoutItem).ok).toBe(true);
    expect(save.pendingLoadoutItem).toBeNull();
    const carried = [fodder({ id: 'c' })];
    const res = meldItems(save, target, carried[0], carried);
    expect(res.ok).toBe(true);
    expect(res.removed.id).toBe('c');
    expect(carried).toEqual([]);
  });
});

describe('ascend', () => {
  it('steps rarity, rounds stats up, and stops at epic', () => {
    const save = makeSave({ forge: 3 });
    save.stash = [sword({ temper: 2, name: 'Iron Sword +2' })];
    const item = save.stash[0];
    expect(ascendItem(save, item).ok).toBe(true);
    expect(item.rarity).toBe('uncommon');
    expect(item.statBonuses).toEqual({ STR: 5, DEX: 2 });
    expect(item.temper).toBe(2);
    expect(item.name).toBe('Iron Sword +2');
    ascendItem(save, item);
    ascendItem(save, item);
    expect(item.rarity).toBe('epic');
    expect(getAscendCost(save, item)).toBeNull();
    refused(save, () => ascendItem(save, item));
  });

  it('refuses legendary, unknown rarity, low forge and poor', () => {
    const save = makeSave({ forge: 3 });
    save.stash = [sword({ rarity: 'legendary' }), sword({ id: 'w', rarity: 'mythic' })];
    refused(save, () => ascendItem(save, save.stash[0]));
    refused(save, () => ascendItem(save, save.stash[1]));
    const low = makeSave({ forge: 2 });
    low.stash = [sword()];
    refused(low, () => ascendItem(low, low.stash[0]));
    const poor = makeSave({ forge: 3 }, { mats: 0 });
    poor.stash = [sword()];
    refused(poor, () => ascendItem(poor, poor.stash[0]));
  });
});

describe('apothecary', () => {
  it('limits brews, honors maxPerRun and unlocks, and refunds exactly', () => {
    const save = makeSave({ apothecary: 1 });
    expect(getBrewLimit(save)).toBe(3);
    const before = snap(save);
    expect(brewPotion(save, 'recall').ok).toBe(true);
    refused(save, () => brewPotion(save, 'recall'));
    expect(unbrewPotion(save, 'recall').ok).toBe(true);
    expect(snap(save)).toBe(before);
    refused(save, () => unbrewPotion(save, 'recall'));
    refused(save, () => brewPotion(save, 'major_heal'));
    brewPotion(save, 'bomb');
    brewPotion(save, 'bomb');
    brewPotion(save, 'minor_heal');
    refused(save, () => brewPotion(save, 'minor_heal'));
  });

  it('refuses unknown ids, no building, poverty and an open portal', () => {
    const save = makeSave({ apothecary: 3 });
    for (const bad of ['nope', '__proto__', 'toString', null, 3]) {
      refused(save, () => brewPotion(save, bad));
      refused(save, () => unbrewPotion(save, bad));
    }
    brewPotion(save, 'bomb');
    getTown(save).portal = true;
    refused(save, () => brewPotion(save, 'bomb'));
    refused(save, () => unbrewPotion(save, 'bomb'));
    const none = makeSave();
    expect(getBrewLimit(none)).toBe(0);
    refused(none, () => brewPotion(none, 'bomb'));
    const poor = makeSave({ apothecary: 1 }, { essence: 0 });
    refused(poor, () => brewPotion(poor, 'bomb'));
  });
});

describe('library and shrine', () => {
  it('learns once, respects unlock and slots', () => {
    const save = makeSave({ library: 1 });
    expect(getTomeSlots(save)).toBe(1);
    expect(learnTome(save, 'keen_eye').ok).toBe(true);
    refused(save, () => learnTome(save, 'keen_eye'));
    refused(save, () => learnTome(save, 'warded'));
    refused(save, () => learnTome(save, 'constructor'));
    refused(save, () => toggleTome(save, 'scavenger'));
    learnTome(save, 'light_step');
    expect(toggleTome(save, 'keen_eye').ok).toBe(true);
    refused(save, () => toggleTome(save, 'light_step'));
    expect(toggleTome(save, 'keen_eye').ok).toBe(true);
    expect(getTown(save).tomes.slotted).toEqual([]);
    const poor = makeSave({ library: 1 }, { mats: 0 });
    refused(poor, () => learnTome(poor, 'keen_eye'));
  });

  it('toggles blessings within slots', () => {
    expect([1, 2, 3].map(l => getBlessingSlots(makeSave({ shrine: l })))).toEqual([1, 1, 2]);
    const save = makeSave({ shrine: 1 });
    expect(toggleBlessing(save, 'ember').ok).toBe(true);
    refused(save, () => toggleBlessing(save, 'bark'));
    refused(save, () => toggleBlessing(save, 'nope'));
    expect(toggleBlessing(save, 'ember').ok).toBe(true);
    expect(getTown(save).prep.blessings).toEqual([]);
    const none = makeSave();
    refused(none, () => toggleBlessing(none, 'ember'));
  });
});

describe('rumors and bounties', () => {
  it('only takes current offers; null clears', () => {
    const save = makeSave({ tavern: 1, barracks: 1 });
    const town = getTown(save);
    town.offers.rumors = ['dim'];
    town.offers.bounties = ['cull', 'delver'];
    refused(save, () => chooseRumor(save, 'sharp'));
    refused(save, () => chooseRumor(save, undefined));
    expect(chooseRumor(save, 'dim').ok).toBe(true);
    expect(chooseRumor(save, null).ok).toBe(true);
    expect(town.prep.rumor).toBeNull();
    refused(save, () => toggleBounty(save, 'elites'));
    refused(save, () => toggleBounty(save, null));
    expect(toggleBounty(save, 'cull').ok).toBe(true);
    refused(save, () => toggleBounty(save, 'delver'));
    expect(toggleBounty(save, 'cull').ok).toBe(true);
    town.portal = true;
    refused(save, () => chooseRumor(save, 'dim'));
    refused(save, () => toggleBounty(save, 'cull'));
  });

  it('rolls distinct offers sized by level', () => {
    for (const level of [0, 1, 2, 3]) {
      const save = makeSave(level ? { tavern: level, barracks: level, market: level } : {});
      rollTownOffers(save, seeded(5));
      const { rumors, bounties, market } = getTown(save).offers;
      expect(rumors.length).toBe(level ? level + 1 : 0);
      expect(bounties.length).toBe(level ? level + 1 : 0);
      expect(market.length).toBe([0, 3, 5, 7][level]);
      expect(new Set(rumors).size).toBe(rumors.length);
      expect(new Set(bounties).size).toBe(bounties.length);
    }
  });

  it('survives a broken rng', () => {
    for (const rng of [() => 1, () => -1, () => NaN, () => 0]) {
      const save = makeSave({ tavern: 3, barracks: 3, market: 3 });
      rollTownOffers(save, rng);
      const { rumors, market } = getTown(save).offers;
      expect(rumors.every(id => RUMOR_DEFS[id])).toBe(true);
      expect(market.every(e => e.kind === 'design' ? DECOR_DEFS[e.designType] : e.item.name)).toBe(true);
    }
  });
});

describe('market', () => {
  const stock = (save, ...entries) => { getTown(save).offers.market = entries; };
  const gear = (price = 30) => ({ kind: 'gear', item: sword({ id: 'm' }), price, sold: false });

  it('prices everything above what selling it back pays', () => {
    // copied from getItemSellValue in game-utils.js
    const sell = { common: 5, uncommon: 15, rare: 40, epic: 100, legendary: 250 };
    const rng = seeded(11);
    for (let i = 0; i < 200; i++) {
      const save = makeSave({ market: 3 });
      getTown(save).deeds.deepest = i % 11;
      getTown(save).villagers.thessa.gift = true;
      for (const entry of rollMarketStock(save, rng)) {
        expect(entry.sold).toBe(false);
        if (entry.kind !== 'design') expect(entry.price).toBeGreaterThan(sell[entry.item.rarity]);
        else expect(entry.price).toBeGreaterThan(0);
      }
    }
  });

  it('only offers undiscovered designs and discounts with Friend Price', () => {
    const rng = seeded(3);
    const seen = new Set();
    for (let i = 0; i < 100; i++) {
      const save = makeSave({ market: 3 });
      getTown(save).designs = ['path', 'tree', 'well'];
      for (const e of rollMarketStock(save, rng)) if (e.kind === 'design') seen.add(e.designType);
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(['path', 'tree', 'well'].some(t => seen.has(t))).toBe(false);
    const full = rollMarketStock(makeSave({ market: 1 }), () => 0.5);
    const save = makeSave({ market: 1 });
    getTown(save).villagers.thessa.gift = true;
    const cheap = rollMarketStock(save, () => 0.5);
    expect(cheap[0].price).toBeLessThan(full[0].price);
  });

  it('buys into the stash once and counts the purchase', () => {
    const save = makeSave({ market: 1 });
    stock(save, gear(), { kind: 'design', designType: 'statue', price: 60, sold: false });
    expect(buyMarketItem(save, 0).ok).toBe(true);
    expect(save.stash.length).toBe(1);
    expect(save.currency).toBe(10000 - 30);
    refused(save, () => buyMarketItem(save, 0));
    expect(buyMarketItem(save, 1).ok).toBe(true);
    expect(getTown(save).designs).toContain('statue');
    expect(getTown(save).deeds.purchases).toBe(2);
  });

  it('refuses bad index, poverty, full stash, no market and broken entries', () => {
    const save = makeSave({ market: 1 });
    stock(save, gear());
    for (const bad of [-1, 1, 0.5, NaN, '0', null]) refused(save, () => buyMarketItem(save, bad));
    stock(save, null, { kind: 'gear', price: 5, sold: false }, gear(NaN), gear(-5));
    for (let i = 0; i < 4; i++) refused(save, () => buyMarketItem(save, i));
    stock(save, gear());
    save.stash = Array.from({ length: 30 }, (_, i) => sword({ id: `s${i}` }));
    refused(save, () => buyMarketItem(save, 0));
    const poor = makeSave({ market: 1 }, { essence: 29 });
    stock(poor, gear());
    refused(poor, () => buyMarketItem(poor, 0));
    const none = makeSave();
    stock(none, gear());
    refused(none, () => buyMarketItem(none, 0));
  });

  it('trades at 4, 3, 2 to 1 and never yields aether', () => {
    expect([1, 2, 3].map(l => getTradeRate(makeSave({ market: l })))).toEqual([4, 3, 2]);
    const save = makeSave({ market: 1 });
    expect(tradeMaterials(save, 'timber', 'iron', 3).ok).toBe(true);
    expect(save.materials.timber).toBe(488);
    expect(save.materials.iron).toBe(503);
    expect(tradeMaterials(save, 'aether', 'timber', 1).ok).toBe(true);
    refused(save, () => tradeMaterials(save, 'timber', 'aether', 1));
    refused(save, () => tradeMaterials(save, 'timber', 'timber', 1));
    refused(save, () => tradeMaterials(save, 'gold', 'timber', 1));
    refused(save, () => tradeMaterials(save, 'timber', '__proto__', 1));
    for (const lots of [0, -1, 1.5, NaN, Infinity, '2', 1e9]) refused(save, () => tradeMaterials(save, 'timber', 'stone', lots));
    const none = makeSave();
    expect(getTradeRate(none)).toBe(0);
    refused(none, () => tradeMaterials(none, 'timber', 'stone', 1));
  });
});

describe('beacon', () => {
  it('costs grow and feeding levels across several thresholds', () => {
    expect(getBeaconCost(0)).toBe(20);
    expect(getBeaconCost(1)).toBe(27);
    for (const bad of [-3, NaN, null]) expect(getBeaconCost(bad)).toBe(20);
    const save = makeSave();
    expect(feedBeacon(save, 'timber', 19).ok).toBe(true);
    expect(getTown(save).beacon).toEqual({ level: 0, progress: 19 });
    feedBeacon(save, 'timber', 1);
    expect(getTown(save).beacon).toEqual({ level: 1, progress: 0 });
    feedBeacon(save, 'aether', 7);
    expect(getTown(save).beacon).toEqual({ level: 3, progress: 70 - 27 - 36 });
    expect(save.materials.aether).toBe(493);
  });

  it('refuses junk', () => {
    const save = makeSave();
    refused(save, () => feedBeacon(save, 'gold', 1));
    for (const n of [0, -1, 1.5, NaN, Infinity, 501, '1']) refused(save, () => feedBeacon(save, 'stone', n));
  });
});

describe('economy', () => {
  const costs = [
    ...Object.values(BUILDING_DEFS).flatMap(d => d.costs),
    ...Object.values(BREW_DEFS).map(d => d.cost),
    ...Object.values(TOME_DEFS).map(d => d.cost),
    ...Object.values(DECOR_DEFS).map(d => d.cost),
    BRIDGE_COST,
    ...Object.values(VILLAGER_DEFS).flatMap(v => v.wishes).filter(w => w.check.kind === 'give').map(w => w.check.cost),
  ];

  it('uses only known materials and positive whole amounts', () => {
    for (const cost of costs) {
      for (const [mat, n] of Object.entries(cost)) {
        expect(MATERIALS).toContain(mat);
        expect(Number.isInteger(n) && n > 0).toBe(true);
      }
    }
    for (const brew of Object.values(BREW_DEFS)) expect(brew.essence).toBeGreaterThan(0);
    for (const b of Object.values(BOUNTY_DEFS)) {
      for (const key of Object.keys(b.reward)) expect([...MATERIALS, 'essence']).toContain(key);
    }
    for (const b of Object.values(BLESSING_DEFS)) expect(Object.keys(b.effects).length).toBeGreaterThan(0);
  });

  it('no trade cycle returns more than it took', () => {
    for (const level of [1, 2, 3]) {
      const save = makeSave({ market: level }, { mats: 64 });
      const total = () => MATERIALS.reduce((sum, m) => sum + save.materials[m], 0);
      for (const from of MATERIALS) {
        for (const to of MATERIALS) {
          const before = total();
          const had = save.materials[from];
          if (!tradeMaterials(save, from, to, 1).ok) continue;
          expect(total()).toBeLessThan(before);
          tradeMaterials(save, to, from, 1);
          expect(save.materials[from]).toBeLessThan(had);
        }
      }
    }
  });

  it('brew and unbrew round trips are exactly neutral', () => {
    const save = makeSave({ apothecary: 3 });
    const before = snap(save);
    for (const id of Object.keys(BREW_DEFS)) {
      brewPotion(save, id);
      unbrewPotion(save, id);
    }
    expect(snap(save)).toBe(before);
  });
});

describe('income and settleReturn', () => {
  const summary = (extra = {}) => ({ classKey: 'fighter', floorsReached: 3, causeOfDeath: 'Rat', ...extra });
  const tallies = () => ({ kills: 25, elites: 3, bosses: 1, floors: 4, echoes: 3, byBiome: { wilds: 10, cave: 8, dungeon: 7, eldritch: 2 } });

  it('scales income with floors reached and rounds half up', () => {
    const save = makeSave({ farm: 1, mine: 3 });
    const farm = getOutputMultiplier(save, 'farm');
    const mine = getOutputMultiplier(save, 'mine');
    expect(getTownIncome(save, 0).timber).toBe(0);
    expect(getTownIncome(save, -2).timber).toBe(0);
    expect(getTownIncome(save, NaN).stone).toBe(0);
    expect(getTownIncome(save, 1).timber).toBe(Math.round(2 * farm / 3));
    expect(getTownIncome(save, 3).stone).toBe(Math.round(5 * mine));
    expect(getTownIncome(save, 99)).toEqual(getTownIncome(save, 3));
    // 3 stone at half output is 1.5, which must round up
    expect(getTownIncome(makeSave({ mine: 2 }), 1.5).stone).toBeGreaterThanOrEqual(2);
  });

  it('pays, records deeds, clears prep, rerolls and reports', () => {
    const save = makeSave({ mine: 1, barracks: 3, apothecary: 1 }, { essence: 0, mats: 0 });
    const town = getTown(save);
    town.prep = { brews: { bomb: 1 }, blessings: ['ember'], rumor: 'dim', bounties: ['cull', 'big_game', 'nope'] };
    town.tomes = { known: ['keen_eye'], slotted: ['keen_eye'] };
    town.portal = true;
    town.villagers.grist.met = false;
    // multipliers as they stood when the run ended
    const stone = getTownIncome(save, 3).stone;
    const mult = getOutputMultiplier(save, 'barracks');
    const report = settleReturn(save, summary(), tallies(), seeded(2));
    expect(report.cause).toBe('Rat');
    expect(report.floors).toBe(3);
    expect(report.income.stone).toBe(stone);
    expect(report.bounties.map(b => b.id)).toEqual(['cull', 'big_game']);
    // the unpacked bomb is paid back on top (2026-12-25 rules review, L5)
    expect(save.currency).toBe(Math.round(40 * mult) + Math.round(50 * mult) + BREW_DEFS.bomb.essence);
    expect(save.materials.stone).toBe(stone + Math.round(6 * mult) + BREW_DEFS.bomb.cost.stone);
    expect(report.arrivals).toEqual(['grist']);
    expect(Array.isArray(report.gifts)).toBe(true);
    expect(report.restorationAfter).toBeGreaterThanOrEqual(0);
    expect(typeof report.restorationBefore).toBe('number');
    expect(town.homecoming).toEqual(report);
    expect(town.deeds).toMatchObject({ kills_wilds: 10, kills_cave: 8, kills_dungeon: 7, bosses: 1, deepest: 3, returns: 1 });
    expect(town.prep).toEqual({ brews: {}, blessings: [], rumor: null, bounties: [] });
    expect(town.tomes.slotted).toEqual(['keen_eye']);
    expect(town.portal).toBe(false);
    expect(town.offers.bounties.length).toBe(4);
  });

  it('keeps the deepest floor and is safe with missing or junk tallies', () => {
    for (const bad of [undefined, null, {}, { byBiome: null, bosses: NaN, kills: 'x' }, { bosses: -4, byBiome: { wilds: -9 } }]) {
      const save = makeSave({ barracks: 1 });
      const town = getTown(save);
      town.deeds.deepest = 7;
      town.prep.bounties = ['cull'];
      const report = settleReturn(save, summary(), bad, seeded(4));
      expect(report.bounties).toEqual([]);
      expect(town.deeds).toMatchObject({ kills_wilds: 0, bosses: 0, deepest: 7, returns: 1 });
    }
    const save = makeSave();
    expect(settleReturn(save, null, null).floors).toBe(0);
    expect(settleReturn(null, summary(), tallies())).toBeNull();
  });

  it('unlocks the next rank only on a victory at the top rank, capped at 10', () => {
    const run = (unlocked, selected, cause) => {
      const save = makeSave();
      getTown(save).rank = { unlocked, selected };
      settleReturn(save, summary({ rank: selected, causeOfDeath: cause, floorsReached: 10 }), null, seeded(9));
      return getTown(save).rank.unlocked;
    };
    expect(run(1, 1, 'Victory')).toBe(2);
    expect(run(3, 2, 'Victory')).toBe(3);
    expect(run(3, 3, 'Rat')).toBe(3);
    expect(run(9, 9, 'Victory')).toBe(10);
    expect(run(10, 10, 'Victory')).toBe(10);
  });

  it('keeps generated gear temperable', () => {
    const save = makeSave({ forge: 3 });
    for (let i = 0; i < 50; i++) {
      const item = generateItem({ floorLevel: 1 + (i % 10) });
      save.stash = [item];
      expect(temperItem(save, item).ok).toBe(true);
    }
  });
});
