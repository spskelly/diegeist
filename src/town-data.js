// static definitions for the town restoration layer. pure data, no logic.
// tuning rationale lives in docs/town-tuning.md.

export const TOWN_NAME = 'Hollowmere';
export const TOWN_STATE_VERSION = 1;
export const MAX_BUILDING_LEVEL = 3;

// w/h: footprint in tiles. doorDx: column of the door on the bottom row; the
// doorstep is the tile directly below it. costs[i] is the price of level i + 1.
export const BUILDING_DEFS = {
  farm: {
    name: 'Farm', w: 3, h: 3, doorDx: 1, villager: 'lena', biome: 'wilds',
    costs: [{ timber: 6 }, { timber: 20, stone: 8 }, { timber: 30, stone: 20, iron: 8 }],
    blurb: 'A hot meal before every descent, and timber after it.',
    levelText: ['+4% max HP. 2 timber per run.', '+7% max HP. 3 timber, 2 stone per run.', '+10% max HP. 5 timber, 3 stone per run.'],
  },
  forge: {
    name: 'Forge', w: 3, h: 2, doorDx: 1, villager: 'kael', biome: 'wilds',
    costs: [{ timber: 12, stone: 4 }, { stone: 20, iron: 10 }, { stone: 25, iron: 25, crystal: 6 }],
    blurb: 'Temper gear, then break old favorites into new ones.',
    levelText: ['Temper gear up to +3.', 'Temper up to +6. Meld one item into another.', 'Temper up to +9. Ascend rarity.'],
  },
  watchtower: {
    name: 'Watchtower', w: 2, h: 2, doorDx: 0, villager: 'wren', biome: 'wilds',
    costs: [{ timber: 14 }, { timber: 15, stone: 15 }, { stone: 20, iron: 12 }],
    blurb: 'Eyes on the depths before you walk into them.',
    levelText: ['20% of each floor starts mapped.', '35% mapped. Echoes are marked.', '50% mapped. Traps are revealed.'],
  },
  apothecary: {
    name: 'Apothecary', w: 2, h: 2, doorDx: 0, villager: 'mira', biome: 'wilds',
    costs: [{ timber: 12, stone: 6 }, { stone: 15, iron: 8 }, { iron: 15, crystal: 10 }],
    blurb: 'Potions, bombs and the draught that brings you home.',
    levelText: ['Pack 3 brews per run.', 'Pack 5 brews. Stronger recipes.', 'Pack 8 brews. Rare recipes.'],
  },
  mine: {
    name: 'Mine', w: 2, h: 2, doorDx: 0, villager: 'grist', biome: 'wilds',
    costs: [{ timber: 15, stone: 5 }, { timber: 15, stone: 20 }, { stone: 30, iron: 15 }],
    blurb: 'Stone and iron, dug while you are away.',
    levelText: ['2 stone, 1 iron per run.', '3 stone, 2 iron, 1 crystal per run.', '5 stone, 3 iron, 2 crystal per run.'],
  },
  tavern: {
    name: 'Tavern', w: 3, h: 2, doorDx: 1, villager: 'duff', biome: 'cave',
    costs: [{ timber: 18, stone: 10 }, { timber: 20, stone: 20 }, { stone: 25, iron: 15 }],
    blurb: 'Rumors that change the next descent, for better and worse.',
    levelText: ['Hear 2 rumors per run.', 'Hear 3 rumors per run.', 'Hear 4 rumors. Rumor rewards +25%.'],
  },
  barracks: {
    name: 'Barracks', w: 3, h: 2, doorDx: 1, villager: 'bronk', biome: 'cave',
    costs: [{ timber: 15, stone: 15 }, { stone: 20, iron: 12 }, { iron: 30, crystal: 6 }],
    blurb: 'Drills for the arm, bounties for the purse.',
    levelText: ['+3% damage. 1 bounty.', '+6% damage. 2 bounties.', '+10% damage. 3 bounties.'],
  },
  market: {
    name: 'Market', w: 3, h: 2, doorDx: 1, villager: 'thessa', biome: 'cave',
    costs: [{ timber: 20, stone: 15 }, { timber: 20, stone: 20, iron: 10 }, { iron: 25, crystal: 10 }],
    blurb: 'Fresh stock after every run, and a fair rate on materials.',
    levelText: ['3 wares. Trade materials 4 to 1.', '5 wares. Trade 3 to 1.', '7 wares. Trade 2 to 1.'],
  },
  library: {
    name: 'Library', w: 3, h: 2, doorDx: 1, villager: 'aldric', biome: 'dungeon',
    costs: [{ timber: 15, stone: 20 }, { stone: 20, crystal: 10 }, { iron: 15, crystal: 20, aether: 2 }],
    blurb: 'Tomes to study and the story of what happened here.',
    levelText: ['Study 1 tome at a time.', 'Study 2 tomes. Rarer tomes.', 'Study 3 tomes.'],
  },
  shrine: {
    name: 'Shrine', w: 2, h: 2, doorDx: 0, villager: 'sable', biome: 'dungeon',
    costs: [{ stone: 20, iron: 8 }, { stone: 20, crystal: 12 }, { crystal: 20, aether: 4 }],
    blurb: 'Carry a blessing into the dark.',
    levelText: ['Choose 1 blessing per run.', 'Blessings are 50% stronger.', 'Choose 2 blessings.'],
  },
};

// decor is refunded in full when removed. paths are walkable, the rest block.
export const DECOR_DEFS = {
  path: { name: 'Path', cost: {}, walkable: true, starter: true },
  tree: { name: 'Tree', cost: { timber: 1 }, walkable: false, starter: true },
  lamp: { name: 'Lamp', cost: { timber: 1, stone: 1 }, walkable: false, starter: false },
  flowers: { name: 'Flowerbed', cost: { timber: 1 }, walkable: true, starter: false },
  well: { name: 'Well', cost: { stone: 4 }, walkable: false, starter: false },
  bench: { name: 'Bench', cost: { timber: 2 }, walkable: false, starter: false },
  fence: { name: 'Fence', cost: { timber: 1 }, walkable: false, starter: false },
  statue: { name: 'Statue', cost: { stone: 8, iron: 2 }, walkable: false, starter: false },
};

export const BRIDGE_COST = { timber: 12 };

// wish check kinds (distances are chebyshev gaps between footprints: 1 = touching)
//   near {target, dist}        a target within dist. target: building type, decor type,
//                              or terrain 'water' | 'rock' | 'hill'
//   far {target, dist}         no target closer than dist (true when none exists)
//   decor {target, count, dist}  at least count decor tiles within dist
//   central {count, dist}      at least count other buildings (shelter counts) within dist
//   isolated {max, dist}       at most max other buildings (shelter counts) within dist
//   deed {stat, count}         town.deeds[stat] >= count
//   give {cost}                one-time delivery, recorded in the villager state
export const VILLAGER_DEFS = {
  lena: {
    name: 'Lena', role: 'Farmer', building: 'farm',
    wishes: [
      { id: 'lena_water', text: 'Farm within 3 tiles of water', hint: 'Barley drinks like Duff does. I would not say no to a riverbank.', check: { kind: 'near', target: 'water', dist: 3 } },
      { id: 'lena_well', text: 'A well within 3 tiles of the farm', hint: 'Hauling buckets is a young fool\'s game. A well close by would do.', check: { kind: 'near', target: 'well', dist: 3 } },
      { id: 'lena_beasts', text: 'Slay 25 creatures of the Wilds', hint: 'Whatever trampled my first field is still down there in the green.', check: { kind: 'deed', stat: 'kills_wilds', count: 25 } },
    ],
  },
  kael: {
    name: 'Kael', role: 'Blacksmith', building: 'forge',
    wishes: [
      { id: 'kael_straw', text: 'Forge at least 4 tiles from the farm', hint: 'Sparks and straw. You see the problem.', check: { kind: 'far', target: 'farm', dist: 4 } },
      { id: 'kael_mine', text: 'Mine within 6 tiles of the forge', hint: 'Iron is heavy. I would rather not carry it across the whole town.', check: { kind: 'near', target: 'mine', dist: 6 } },
      { id: 'kael_work', text: 'Temper gear 6 times', hint: 'My hands forget. Bring me work, any work.', check: { kind: 'deed', stat: 'tempers', count: 6 } },
    ],
  },
  wren: {
    name: 'Wren', role: 'Scout', building: 'watchtower',
    wishes: [
      { id: 'wren_hill', text: 'Watchtower within 2 tiles of the hills', hint: 'You put a tower where the ground already did half the work.', check: { kind: 'near', target: 'hill', dist: 2 } },
      { id: 'wren_noise', text: 'Watchtower at least 7 tiles from the tavern', hint: 'I listen for a living. Drunks sing.', check: { kind: 'far', target: 'tavern', dist: 7 } },
      { id: 'wren_depth', text: 'Reach floor 5', hint: 'My map stops where the green does. What is under it?', check: { kind: 'deed', stat: 'deepest', count: 5 } },
    ],
  },
  mira: {
    name: 'Mira', role: 'Alchemist', building: 'apothecary',
    wishes: [
      { id: 'mira_herbs', text: 'Farm within 5 tiles of the apothecary', hint: 'Lena grows feverleaf between the rows and thinks I have not noticed.', check: { kind: 'near', target: 'farm', dist: 5 } },
      { id: 'mira_flowers', text: '3 flowerbeds within 3 tiles', hint: 'Half of medicine is petals. Three beds, near the door.', check: { kind: 'decor', target: 'flowers', count: 3, dist: 3 } },
      { id: 'mira_iron', text: 'Bring Mira 6 iron', hint: 'My kettles went down with the rest of it. Six iron and I can cast new ones.', check: { kind: 'give', cost: { iron: 6 } } },
    ],
  },
  grist: {
    name: 'Grist', role: 'Miner', building: 'mine',
    wishes: [
      { id: 'grist_rock', text: 'Mine within 2 tiles of rock', hint: 'You dig where the stone is. Folk get that wrong more than you would think.', check: { kind: 'near', target: 'rock', dist: 2 } },
      { id: 'grist_dust', text: 'Mine at least 7 tiles from the farm', hint: 'Dust on the barley and Lena will bury me in my own shaft.', check: { kind: 'far', target: 'farm', dist: 7 } },
      { id: 'grist_caves', text: 'Slay 25 creatures of the Caves', hint: 'Forty years I had that dark to myself. Clear it out some.', check: { kind: 'deed', stat: 'kills_cave', count: 25 } },
    ],
  },
  duff: {
    name: 'Duff', role: 'Barkeep', building: 'tavern',
    wishes: [
      { id: 'duff_center', text: '3 buildings within 5 tiles of the tavern', hint: 'A tavern on the edge of town is just a man drinking alone.', check: { kind: 'central', count: 3, dist: 5 } },
      { id: 'duff_lamps', text: '2 lamps within 2 tiles of the tavern', hint: 'Light them a way in and, more to the point, a way out.', check: { kind: 'decor', target: 'lamp', count: 2, dist: 2 } },
      { id: 'duff_tales', text: 'Return from 8 descents', hint: 'I need stories. Go have some and bring them back.', check: { kind: 'deed', stat: 'returns', count: 8 } },
    ],
  },
  bronk: {
    name: 'Bronk', role: 'Captain', building: 'barracks',
    wishes: [
      { id: 'bronk_steel', text: 'Forge within 5 tiles of the barracks', hint: 'Soldiers drop things. Swords, mostly. Keep the smith close.', check: { kind: 'near', target: 'forge', dist: 5 } },
      { id: 'bronk_books', text: 'Barracks at least 5 tiles from the library', hint: 'Aldric asked me to drill in a whisper. Once.', check: { kind: 'far', target: 'library', dist: 5 } },
      { id: 'bronk_bosses', text: 'Defeat 5 floor bosses', hint: 'Bring down five of the big ones. Then we can talk as equals.', check: { kind: 'deed', stat: 'bosses', count: 5 } },
    ],
  },
  thessa: {
    name: 'Thessa', role: 'Merchant', building: 'market',
    wishes: [
      { id: 'thessa_tavern', text: 'Tavern within 5 tiles of the market', hint: 'People spend more after a drink. Professional observation.', check: { kind: 'near', target: 'tavern', dist: 5 } },
      { id: 'thessa_road', text: '6 path tiles within 2 tiles of the market', hint: 'Mud is bad for trade. Give me a proper road out front.', check: { kind: 'decor', target: 'path', count: 6, dist: 2 } },
      { id: 'thessa_custom', text: 'Buy 5 wares from the market', hint: 'You keep looking at the stall as if it were a painting. Buy something.', check: { kind: 'deed', stat: 'purchases', count: 5 } },
    ],
  },
  aldric: {
    name: 'Aldric', role: 'Scholar', building: 'library',
    wishes: [
      { id: 'aldric_quiet', text: 'Library at least 6 tiles from the tavern', hint: 'I have read the same sentence nine times. Duff has a very good voice.', check: { kind: 'far', target: 'tavern', dist: 6 } },
      { id: 'aldric_trees', text: '4 trees within 3 tiles of the library', hint: 'One reads better in shade. Four trees would be a grove, technically.', check: { kind: 'decor', target: 'tree', count: 4, dist: 3 } },
      { id: 'aldric_lore', text: 'Recover 6 memories of the town', hint: 'Someone wrote all of this down before it sank. Find me the pages.', check: { kind: 'deed', stat: 'lore', count: 6 } },
    ],
  },
  sable: {
    name: 'Sable', role: 'Seer', building: 'shrine',
    wishes: [
      { id: 'sable_alone', text: 'At most 1 building within 5 tiles of the shrine', hint: 'It speaks quietly. Put me somewhere I can hear it.', check: { kind: 'isolated', max: 1, dist: 5 } },
      { id: 'sable_water', text: 'Shrine within 3 tiles of water', hint: 'Still water remembers faces. The river will have to do.', check: { kind: 'near', target: 'water', dist: 3 } },
      { id: 'sable_tyrant', text: 'Reach floor 10', hint: 'There is a throne at the bottom. I would like you to see it, and come back.', check: { kind: 'deed', stat: 'deepest', count: 10 } },
    ],
  },
};

// granted once, the first time all three of a villager's wishes hold together.
// effect keys are merged into the run effects (see town-services.js).
export const VILLAGER_GIFTS = {
  lena: { name: 'Harvest Table', text: 'Start each run with 2 extra Minor Health Potions.', effects: { starting_potions: 2 } },
  kael: { name: 'Masterwork', text: 'Tempering costs 25% less.', effects: { temper_discount: 0.25 } },
  wren: { name: 'Second Sight', text: '+2 sight radius.', effects: { fov_bonus: 2 } },
  mira: { name: 'Double Measure', text: 'Potions heal 25% more.', effects: { potion_healing_bonus: 0.25 } },
  grist: { name: 'Deep Vein', text: '+25% materials from the dungeon.', effects: { material_bonus: 0.25 } },
  duff: { name: 'On the House', text: '+15% essence from every source.', effects: { essence_bonus: 0.15 } },
  bronk: { name: 'Old Guard', text: '-8% damage taken.', effects: { damage_reduction: 0.08 } },
  thessa: { name: 'Friend Price', text: 'Market prices are 20% lower.', effects: { market_discount: 0.2 } },
  aldric: { name: 'Annotated', text: '+15% XP.', effects: { xp_bonus: 0.15 } },
  sable: { name: 'Held Breath', text: 'Once per run, survive a killing blow at 30% HP.', effects: { second_wind: 1 } },
};

// what each granted wish adds where the building panel does not already say
export const WISH_OUTPUT_TEXT = {
  forge: 'Each wish that holds takes 10% off the essence for tempering and ascending.',
  apothecary: 'Each wish that holds adds 10% to potion healing.',
  library: 'Each wish that holds adds 10% to what your tomes do.',
  market: 'Each wish that holds takes 10% off new stock.',
  tavern: 'Each wish that holds adds 10% to rumor rewards.',
  barracks: 'Each wish that holds adds 10% to drill damage and bounty pay.',
  shrine: 'Each wish that holds adds 10% to blessings.',
};

// first match wins when drawing the next echo for a biome; leftovers from
// shallower biomes stay available deeper.
export const ECHO_POOLS = {
  wilds: {
    villagers: ['lena', 'kael', 'wren', 'mira', 'grist'],
    decor: ['well', 'flowers', 'fence'],
  },
  cave: {
    villagers: ['duff', 'bronk', 'thessa'],
    decor: ['lamp', 'bench'],
  },
  dungeon: {
    villagers: ['aldric', 'sable'],
    decor: ['statue'],
  },
  eldritch: { villagers: [], decor: [] },
};

export const LORE_PAGES = [
  { id: 'lore_01', title: 'Parish Register, last entry', text: 'Forty-one souls at supper. The ground hummed during grace. We laughed about it.' },
  { id: 'lore_02', title: 'Surveyor\'s Note', text: 'The well is deeper than it was on Tuesday. I have measured it twice. I will not measure it again.' },
  { id: 'lore_03', title: 'Child\'s Drawing', text: 'A town with a smiling mouth beneath it. Everyone is holding hands. The mouth has been colored in very carefully.' },
  { id: 'lore_04', title: 'Letter, unsent', text: 'It does not take the houses. It takes the remembering of them, and the houses follow.' },
  { id: 'lore_05', title: 'Mason\'s Tally', text: 'Laid ninety stones. Counted sixty. Laid ninety more. Counted sixty.' },
  { id: 'lore_06', title: 'Captain\'s Log', text: 'Posted two men at the north gate. This morning we have no north gate, and neither man can say what he was guarding.' },
  { id: 'lore_07', title: 'Recipe Card', text: 'Barley, salt, river water. Say the name of the person you are cooking for. DO NOT SKIP THIS STEP.' },
  { id: 'lore_08', title: 'Library Slip', text: 'Overdue: one map of Hollowmere. The borrower\'s name is blank. So is the map.' },
  { id: 'lore_09', title: 'Seer\'s Margin', text: 'It was a king once. It sat so long in the dark that it forgot it was not the dark.' },
  { id: 'lore_10', title: 'Carved into a Beam', text: 'IF YOU CAN READ THIS THEN SOMEONE CAME DOWN FOR US.' },
  { id: 'lore_11', title: 'Inventory of the Deep', text: 'Item: one tavern. Item: one forge, still warm. Item: laughter, assorted. All of it kept. None of it used.' },
  { id: 'lore_12', title: 'The Tyrant\'s Page', text: 'I only wanted something to stay.' },
];

// unlock: apothecary level. cost: materials plus essence. item maps to a CONSUMABLE_TYPES
// name, or 'Recall Draught' which is defined with the recall feature.
export const BREW_DEFS = {
  minor_heal: { name: 'Minor Health Potion', unlock: 1, cost: { timber: 2 }, essence: 5 },
  recall: { name: 'Recall Draught', unlock: 1, cost: { timber: 3, stone: 2 }, essence: 30, maxPerRun: 1 },
  bomb: { name: 'Bomb', unlock: 1, cost: { stone: 3 }, essence: 10 },
  major_heal: { name: 'Major Health Potion', unlock: 2, cost: { timber: 3, iron: 1 }, essence: 20 },
  mapping: { name: 'Scroll of Mapping', unlock: 2, cost: { timber: 4 }, essence: 15 },
  speed: { name: 'Speed Potion', unlock: 2, cost: { iron: 2 }, essence: 20 },
  invisibility: { name: 'Invisibility Potion', unlock: 3, cost: { crystal: 1 }, essence: 30 },
  teleport: { name: 'Scroll of Teleportation', unlock: 3, cost: { crystal: 1 }, essence: 25 },
};

// learned once for a price, then slotted freely between runs.
export const TOME_DEFS = {
  keen_eye: { name: 'On Weak Points', unlock: 1, cost: { timber: 10, stone: 10 }, text: '+6% critical chance.', effects: { crit_bonus: 0.06 } },
  light_step: { name: 'The Quiet Heel', unlock: 1, cost: { timber: 15 }, text: '+5% dodge, +25% trap resistance.', effects: { dodge_bonus: 0.05, trap_resistance: 0.25 } },
  scavenger: { name: 'Waste Not', unlock: 1, cost: { stone: 15 }, text: '+20% item drops.', effects: { drop_rate_bonus: 0.2 } },
  prodigy: { name: 'Marginalia', unlock: 2, cost: { iron: 8, crystal: 3 }, text: '+20% XP.', effects: { xp_bonus: 0.2 } },
  leech: { name: 'Red Arithmetic', unlock: 2, cost: { iron: 10, crystal: 4 }, text: 'Heal 3% max HP on kill.', effects: { kill_heal: 0.03 } },
  executioner: { name: 'The Short Lesson', unlock: 2, cost: { iron: 12, crystal: 4 }, text: '+40% critical damage.', effects: { crit_damage_bonus: 0.4 } },
  warded: { name: 'Seven Circles', unlock: 3, cost: { crystal: 12 }, text: '+20% magic resistance.', effects: { magic_resistance: 0.2 } },
  treasure: { name: 'Where Kings Slept', unlock: 3, cost: { crystal: 10, aether: 1 }, text: 'Dropped gear is 2 floors better.', effects: { gear_level_bonus: 2 } },
};

export const BLESSING_DEFS = {
  ember: { name: 'Blessing of Ember', text: '+10% damage.', effects: { damage_bonus: 0.1 } },
  bark: { name: 'Blessing of Bark', text: '-10% damage taken.', effects: { damage_reduction: 0.1 } },
  marrow: { name: 'Blessing of Marrow', text: '+15% max HP.', effects: { max_hp_bonus: 0.15 } },
  magpie: { name: 'Blessing of the Magpie', text: '+30% materials and +15% essence.', effects: { material_bonus: 0.3, essence_bonus: 0.15 } },
  wind: { name: 'Blessing of Wind', text: '+10% dodge.', effects: { dodge_bonus: 0.1 } },
};

// a rumor is a bargain: the bad half and the good half both apply for one run.
export const RUMOR_DEFS = {
  restless: { name: 'The Dead Are Restless', risk: 'Enemies have 25% more HP.', reward: '+50% materials.', effects: { enemy_hp_mult: 1.25 }, rewards: { material_bonus: 0.5 } },
  sharp: { name: 'They Have Been Sharpening', risk: 'Enemies deal 20% more damage.', reward: '+50% essence.', effects: { enemy_damage_mult: 1.2 }, rewards: { essence_bonus: 0.5 } },
  dim: { name: 'The Lamps Went Out', risk: '-3 sight radius.', reward: '+40% XP.', effects: { fov_bonus: -3 }, rewards: { xp_bonus: 0.4 } },
  crowded: { name: 'A Full House', risk: '3 extra enemy groups per floor.', reward: '+35% item drops.', effects: { extra_enemy_groups: 3 }, rewards: { drop_rate_bonus: 0.35 } },
  dry: { name: 'Dry Season', risk: 'Potions heal 40% less.', reward: 'Dropped gear is 2 floors better.', effects: { potion_healing_bonus: -0.4 }, rewards: { gear_level_bonus: 2 } },
  loud: { name: 'Something Is Calling', risk: 'Elites are twice as common.', reward: 'A second echo on every floor. Tavern 3: +20% materials.', effects: { elite_chance_mult: 2 }, rewards: { extra_echoes: 1 }, level3: { material_bonus: 0.2 } },
};

// progress is counted within one run from the same events that feed deeds.
export const BOUNTY_DEFS = {
  cull: { name: 'Cull', text: 'Slay 20 enemies in one descent.', stat: 'kills', count: 20, reward: { essence: 40 } },
  elites: { name: 'Marked Targets', text: 'Slay 3 elites in one descent.', stat: 'elites', count: 3, reward: { essence: 30, iron: 3 } },
  big_game: { name: 'Big Game', text: 'Defeat 1 floor boss in one descent.', stat: 'bosses', count: 1, reward: { essence: 50, stone: 6 } },
  delver: { name: 'Delver', text: 'Descend 4 floors in one run.', stat: 'floors', count: 4, reward: { essence: 40, timber: 8 } },
  shepherd: { name: 'Shepherd', text: 'Recover 3 echoes in one descent.', stat: 'echoes', count: 3, reward: { essence: 40, crystal: 1 } },
};

// starting deeper needs both proof (deepest floor) and a town worth returning to.
export const WAYPOINT_DEFS = [
  { floor: 1, restoration: 0 },
  { floor: 4, restoration: 20 },
  { floor: 7, restoration: 45 },
];

// the beacon is the endless sink: any material counts by weight.
// no weight may exceed the best trade rate (2) times the cheapest weight, or trading would beat giving
export const BEACON_MATERIAL_VALUE = { timber: 1, stone: 1, iron: 2, crystal: 2, aether: 10 };
export const BEACON_BASE_COST = 20;
export const BEACON_COST_GROWTH = 1.35;
export const BEACON_ESSENCE_PER_LEVEL = 0.02;
