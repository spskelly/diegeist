export const TILE_SIZE = 16;
export const ENERGY_THRESHOLD = 100;
export const BASE_SPEED = 100;
export const FOV_RADIUS = 8;
export const SOFT_GATE_MULTIPLIER = 0.65;
// damage numbers are scaled so that a level 1 hit lands in the 8-20 range and
// percentage mitigation, crits and gear bonuses are visible in the result
export const PLAYER_BASE_ATTACK = 10;
export const ENEMY_BASE_ATTACK = 8;
// max hp = (class base hp + con * HP_PER_CON) * (1 + HP_GROWTH_PER_LEVEL * (level - 1))
export const HP_PER_CON = 2;
export const HP_GROWTH_PER_LEVEL = 0.08;
// natural and passive regeneration heal this fraction of max hp per tick
export const REGEN_FRACTION = 0.02;
// q/e/r/f skill hotbar
export const SKILL_SLOT_COUNT = 4;
// stash items that can be queued for the next run, one per equipment slot
export const LOADOUT_SLOT_COUNT = 3;
export const STAT_NAMES = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'LCK'];

export const RARITY = {
  COMMON: 'common',
  UNCOMMON: 'uncommon',
  RARE: 'rare',
  EPIC: 'epic',
  LEGENDARY: 'legendary',
};

export const EQUIPMENT_SLOTS = ['head', 'torso', 'legs', 'leftHand', 'rightHand', 'accessory1', 'accessory2'];
export const STAT_DESCRIPTIONS = {
  STR: 'Melee damage',
  DEX: 'Dodge, ranged dmg',
  CON: 'Max HP, defense',
  INT: 'Magic damage',
  WIS: 'Magic resist',
  LCK: 'Crit chance',
};

export const PLAYER_CLASSES = {
  fighter: { name: 'Fighter', description: 'Tough melee brawler. High STR and CON.', affinity: 'STR, CON (melee and health)', baseStats: { STR: 8, DEX: 5, CON: 7, INT: 2, WIS: 3, LCK: 5 }, baseHp: 50, affinityStats: ['STR', 'CON'] },
  archer: { name: 'Archer', description: 'Agile ranged striker. High DEX and LCK.', affinity: 'DEX, LCK (ranged and crits)', baseStats: { STR: 4, DEX: 8, CON: 5, INT: 3, WIS: 4, LCK: 6 }, baseHp: 36, affinityStats: ['DEX', 'LCK'] },
  mage: { name: 'Mage', description: 'Powerful spellcaster. High INT and WIS.', affinity: 'INT, WIS (magic and resist)', baseStats: { STR: 3, DEX: 4, CON: 4, INT: 8, WIS: 7, LCK: 4 }, baseHp: 34, affinityStats: ['INT', 'WIS'] },
};

export const CLASS_SKILLS = {
  archer: {
    name: 'Quick Shot',
    description: 'Basic ranged attack against the nearest visible foe.',
    cooldown: 0,
    range: 6,
    area: { type: 'single', size: 1 },
    damage: 10,
    statScaling: 'DEX',
    requiredAttackType: 'ranged',
  },
  mage: {
    name: 'Arc Bolt',
    description: 'Basic magical bolt against the nearest visible foe.',
    cooldown: 0,
    range: 6,
    area: { type: 'single', size: 1 },
    damage: 10,
    statScaling: 'INT',
    requiredAttackType: 'magic',
  },
};

export function getBiome(floorNumber) {
  if (floorNumber <= 3) return 'wilds';
  if (floorNumber <= 6) return 'cave';
  if (floorNumber <= 9) return 'dungeon';
  return 'eldritch';
}

export const BIOME_THEMES = {
  wilds: {
    name: 'Wilds',
    floors: [1, 2, 3],
    archetypeWeights: { 'corridor-heavy': 50, 'cavernous': 20, 'hybrid': 30 },
    waterChance: 0.12,
    trapChance: 0.03,
  },
  cave: {
    name: 'Cave',
    floors: [4, 5, 6],
    archetypeWeights: { 'corridor-heavy': 25, 'cavernous': 25, 'hybrid': 50 },
    waterChance: 0.04,
    trapChance: 0.06,
  },
  dungeon: {
    name: 'Dungeon',
    floors: [7, 8, 9],
    archetypeWeights: { 'corridor-heavy': 20, 'cavernous': 50, 'hybrid': 30 },
    waterChance: 0.06,
    trapChance: 0.08,
  },
  eldritch: {
    name: 'Eldritch',
    floors: [10],
    archetypeWeights: { 'corridor-heavy': 50, 'cavernous': 15, 'hybrid': 35 },
    waterChance: 0.02,
    trapChance: 0.10,
  },
};

export const TOWN_SIZE = 32;
export const TOWN_MOVE_DELAY = 120;

export const TILE = {
  WALL: 0, FLOOR: 1, CORRIDOR: 2, DOOR: 3, STAIRS_DOWN: 4, WATER: 5, TRAP: 6, DOOR_OPEN: 7,
  // Town tiles (100+ range)
  GRASS: 100, TOWN_PATH: 101, TOWN_WATER: 102, TOWN_ROCK: 103, TOWN_HILL: 104,
  SHELTER: 105, SHELTER_ENTRANCE: 106,
  BRIDGE: 107, BRIDGE_BROKEN: 108, BEACON: 109, DUNGEON_GATE: 110, GATE_WALL: 111,
  TOWN_TREE_FIXED: 112, BUILDING: 113, DOORSTEP: 114, DECOR_BLOCK: 115, DECOR_FLAT: 116,
  properties: {
    0: { name: 'Wall', walkable: false, blocksLOS: true },
    1: { name: 'Floor', walkable: true, blocksLOS: false },
    2: { name: 'Corridor', walkable: true, blocksLOS: false },
    3: { name: 'Door (Closed)', walkable: false, blocksLOS: true },
    4: { name: 'Stairs Down', walkable: true, blocksLOS: false },
    5: { name: 'Water', walkable: false, blocksLOS: false },
    6: { name: 'Trap', walkable: true, blocksLOS: false },
    7: { name: 'Door (Open)', walkable: true, blocksLOS: false },
    100: { name: 'Grass', walkable: true, blocksLOS: false },
    101: { name: 'Path', walkable: true, blocksLOS: false },
    102: { name: 'Water', walkable: false, blocksLOS: false },
    103: { name: 'Rock', walkable: false, blocksLOS: true },
    104: { name: 'Hill', walkable: true, blocksLOS: false },
    105: { name: 'Shelter', walkable: false, blocksLOS: true },
    106: { name: 'Shelter Entrance', walkable: true, blocksLOS: false },
    107: { name: 'Bridge', walkable: true, blocksLOS: false },
    108: { name: 'Broken Bridge', walkable: false, blocksLOS: false },
    109: { name: 'Beacon', walkable: false, blocksLOS: false },
    110: { name: 'Dungeon Gate', walkable: true, blocksLOS: false },
    111: { name: 'Gate Wall', walkable: false, blocksLOS: true },
    112: { name: 'Old Tree', walkable: false, blocksLOS: true },
    113: { name: 'Building', walkable: false, blocksLOS: true },
    114: { name: 'Doorstep', walkable: true, blocksLOS: false },
    115: { name: 'Decoration', walkable: false, blocksLOS: false },
    116: { name: 'Ground Decoration', walkable: true, blocksLOS: false },
  },
};
