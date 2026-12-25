import { Entity } from './entity.js';
import { GameMap } from './game-map.js';
import { TurnSystem } from './turn-system.js';
import { Camera } from './camera.js';
import { Renderer } from './renderer.js';
import { MessageLog } from './message-log.js';
import { createPlayer } from './player.js';
import { computeFOV } from './fov.js';
import { SKILL_SLOT_COUNT, LOADOUT_SLOT_COUNT, getBiome } from './constants.js';
import { updateActiveSkills } from './skills.js';
import { addToInventory, autoEquipIfSlotEmpty, assignToBelt } from './inventory.js';
import { createStarterWeapon, createRecallDraught, generateItem, CONSUMABLE_TYPES } from './items.js';
import { persistSaveData, getAchievementBonuses } from './progression.js';
import { createEmptyMaterials, scaleMaterials } from './resources.js';
import { createTreeActiveSkills } from './skill-tree.js';
import { BREW_DEFS } from './town-data.js';
import { markTownHint, getTown, getUnlockedWaypoints } from './town-state.js';
import { computeTownRunEffects, settleReturn } from './town-services.js';
import { closePortal, abandonStoredRun, secureFollowers, loseFollowers, setFollowers } from './echoes.js';
import { readStoredRun, writeStoredRun, removeStoredRun } from './run-snapshot.js';
import { cloneItem, clearCombatVfx, persistLastClassSelection, syncMilestoneAchievements, recalcPlayerMaxHp, refreshPassiveEffects, getFovRadius, getEntityStatsWithEquipment, createRunTallies, onBeltSlot } from './game-utils.js';

function serializeItemSkill(skill) {
  if (!skill) return null;
  return { ...skill, area: skill.area ? { ...skill.area } : null };
}

export function serializeEntity(entity) {
  return {
    id: entity.id,
    type: entity.type,
    name: entity.name,
    position: { ...entity.position },
    stats: { ...entity.stats },
    hp: entity.hp,
    maxHp: entity.maxHp,
    speed: entity.speed,
    energy: entity.energy,
    behavior: entity.behavior,
    equipment: Object.fromEntries(
      Object.entries(entity.equipment).map(([slot, item]) => [slot, item ? { ...item, skill: serializeItemSkill(item.skill) } : null])
    ),
    inventory: entity.inventory.map(i => ({ ...i, skill: serializeItemSkill(i.skill) })),
    belt: entity.belt.map(i => i ? { ...i } : null),
    skillSlotBindings: [...(entity.skillSlotBindings || new Array(SKILL_SLOT_COUNT).fill(null))],
    treeSkillCooldowns: Object.fromEntries((entity.treeActiveSkills || []).map(s => [s.id, s.currentCooldown || 0])),
    activeBlessings: [...(entity.activeBlessings || [])],
    statusEffects: (entity.statusEffects || []).map(e => ({ ...e })),
    // Player-specific
    playerClass: entity.playerClass || null,
    affinityStats: entity.affinityStats ? [...entity.affinityStats] : null,
    gold: entity.gold || 0,
    floorNumber: entity.floorNumber || 1,
    classSkillCooldown: entity.classSkillCooldown || 0,
    // Enemy-specific
    spriteKey: entity.spriteKey || null,
    isElite: entity.isElite || false,
    summonCooldown: entity.summonCooldown ?? null,
    isFloorBoss: entity.isFloorBoss || false,
    isSummonedMinion: entity.isSummonedMinion || false,
    summonedBy: entity.summonedBy || null,
    renderScale: entity.renderScale || null,
    auraColor: entity.auraColor || null,
    summonTemplate: entity.summonTemplate || null,
    bossKey: entity.bossKey || null,
    enrageStage: entity.enrageStage || 0,
    bossTurnCounter: entity.bossTurnCounter || 0,
    alerted: entity.alerted || false,
    hidden: entity.hidden ?? null,
    damageTaken: entity.damageTaken || 0,
  };
}

export function deserializeEntity(data) {
  const entity = new Entity({
    id: data.id,
    type: data.type,
    x: data.position.x,
    y: data.position.y,
    stats: { ...data.stats },
    maxHp: data.maxHp,
    speed: data.speed,
    behavior: data.behavior,
    name: data.name,
  });
  entity.hp = data.hp;
  entity.energy = data.energy;
  entity.damageTaken = data.damageTaken || 0;
  entity.equipment = {};
  for (const [slot, item] of Object.entries(data.equipment)) {
    entity.equipment[slot] = item ? { ...item, skill: serializeItemSkill(item.skill) } : null;
  }
  entity.inventory = (data.inventory || []).map(i => ({ ...i, skill: serializeItemSkill(i.skill) }));
  entity.belt = (data.belt || [null, null, null]).map(i => i ? { ...i } : null);
  entity.skillSlotBindings = data.skillSlotBindings || new Array(SKILL_SLOT_COUNT).fill(null);
  while (entity.skillSlotBindings.length < SKILL_SLOT_COUNT) entity.skillSlotBindings.push(null);
  entity.savedTreeCooldowns = data.treeSkillCooldowns || {};
  entity.activeBlessings = data.activeBlessings || [];
  entity.statusEffects = (data.statusEffects || []).map(e => ({ ...e }));
  if (data.playerClass) {
    entity.playerClass = data.playerClass;
    entity.affinityStats = data.affinityStats || [];
    entity.gold = data.gold || 0;
    entity.floorNumber = data.floorNumber || 1;
    entity.classSkillCooldown = data.classSkillCooldown || 0;
  }
  if (data.spriteKey) entity.spriteKey = data.spriteKey;
  if (data.isElite) entity.isElite = data.isElite;
  if (data.summonCooldown != null) entity.summonCooldown = data.summonCooldown;
  if (data.isFloorBoss) entity.isFloorBoss = data.isFloorBoss;
  if (data.isSummonedMinion) entity.isSummonedMinion = data.isSummonedMinion;
  if (data.summonedBy) entity.summonedBy = data.summonedBy;
  if (data.renderScale) entity.renderScale = data.renderScale;
  if (data.auraColor) entity.auraColor = data.auraColor;
  if (data.summonTemplate) entity.summonTemplate = data.summonTemplate;
  if (data.bossKey) entity.bossKey = data.bossKey;
  if (data.enrageStage) entity.enrageStage = data.enrageStage;
  if (data.bossTurnCounter) entity.bossTurnCounter = data.bossTurnCounter;
  if (data.alerted) entity.alerted = true;
  if (data.hidden !== null && data.hidden !== undefined) entity.hidden = data.hidden;
  return entity;
}

export function readRunSnapshot() {
  return readStoredRun();
}

export function writeRunSnapshot(snapshot) {
  writeStoredRun(snapshot);
}

export function removeRunSnapshot() {
  removeStoredRun();
}

export function saveRunState(game, { portal = false } = {}) {
  const snapshot = {
    version: 1,
    player: serializeEntity(game.player),
    map: {
      width: game.map.width,
      height: game.map.height,
      tiles: game.map.tiles,
      explored: game.map.explored,
      rooms: game.map.rooms,
      entities: game.map.entities.filter(e => e.type !== 'player' && e.isAlive()).map(e => serializeEntity(e)),
      items: game.map.items.map(i => ({ ...i })),
      echoes: game.map.echoes || [],
    },
    portal,
    runEffects: game.runEffects || {},
    runTallies: game.runTallies || createRunTallies(),
    followers: game.followers || [],
    echoDrought: game.echoDrought || 0,
    secondWindUsed: game.secondWindUsed || false,
    floorNumber: game.floorNumber,
    turnCount: game.turnCount,
    regenCounter: game.regenCounter,
    runSummary: { ...game.runSummary },
    runMaterials: game.runMaterials ? { ...game.runMaterials } : createEmptyMaterials(),
    currentRank: game.currentRank || 1,
    deathSaveUsedThisFloor: game.deathSaveUsedThisFloor || false,
    corpses: (game.corpses || []).slice(),
    selectedClass: game.selectedClass,
    messageLog: game.messageLog.messages.slice(),
  };
  writeRunSnapshot(snapshot);
  // a stored run is safe from a reload, so there is nothing to hand back
  if (game.saveData && getTown(game.saveData).launch) {
    getTown(game.saveData).launch = null;
    persistSaveData(game.saveData);
  }
}

export function loadRunState(game) {
  const snapshot = readRunSnapshot();
  if (!snapshot) return false;

  // Rebuild map
  game.map = new GameMap(snapshot.map.width, snapshot.map.height);
  game.map.tiles = snapshot.map.tiles;
  game.map.explored = snapshot.map.explored;
  game.map.rooms = snapshot.map.rooms || [];
  game.map.items = snapshot.map.items || [];
  game.map.echoes = Array.isArray(snapshot.map.echoes) ? snapshot.map.echoes.filter(Boolean) : [];

  // Rebuild player
  game.player = deserializeEntity(snapshot.player);
  updateActiveSkills(game.player);

  // Rebuild enemies
  game.map.entities = [game.player];
  game.turnSystem = new TurnSystem();
  game.turnSystem.addEntity(game.player);
  for (const eData of snapshot.map.entities) {
    const enemy = deserializeEntity(eData);
    game.map.entities.push(enemy);
    game.turnSystem.addEntity(enemy);
  }

  // Restore game state
  game.floorNumber = snapshot.floorNumber;
  game.turnCount = snapshot.turnCount;
  game.regenCounter = snapshot.regenCounter || 0;
  game.runSummary = snapshot.runSummary || { classKey: game.selectedClass, floorsReached: 1, enemiesKilled: 0, currencyEarned: 0, causeOfDeath: null };
  game.selectedClass = snapshot.selectedClass;
  game.runFinalized = false;
  game.inventoryOpen = false;
  game.statsOpen = false;
  game.mapOpen = false;
  // run-scoped state that older saves did not carry
  game.runMaterials = { ...createEmptyMaterials(), ...(snapshot.runMaterials || {}) };
  game.currentRank = snapshot.currentRank || 1;
  game.treeRegenCounter = 0;
  const investments = game.saveData?.skillInvestments?.[game.player.playerClass] || {};
  const tallies = createRunTallies();
  game.runEffects = snapshot.runEffects || readOldBlessing(snapshot.runBlessing);
  game.runTallies = { ...tallies, ...snapshot.runTallies, byBiome: { ...tallies.byBiome, ...snapshot.runTallies?.byBiome } };
  setFollowers(game, Array.isArray(snapshot.followers) ? snapshot.followers : []);
  game.echoDrought = snapshot.echoDrought || 0;
  game.secondWindUsed = snapshot.secondWindUsed || false;
  refreshPassiveEffects(game);
  game.player.treeActiveSkills = createTreeActiveSkills(game.player.playerClass, investments, game.player.savedTreeCooldowns || {});
  updateActiveSkills(game.player);
  game.deathSaveUsedThisFloor = snapshot.deathSaveUsedThisFloor || false;
  game.corpses = snapshot.corpses || [];
  recalcPlayerMaxHp(game);
  clearCombatVfx(game);

  // Restore message log
  game.messageLog = new MessageLog();
  for (const msg of (snapshot.messageLog || [])) {
    game.messageLog.add(msg.text, msg.turn);
  }
  game.messageLog.add('Run resumed.', game.turnCount);

  // Rebuild visuals
  game.camera = new Camera(game.canvas.width, game.canvas.height - game.hud.hudHeight, game.getCameraZoom());
  game.renderer = new Renderer(game.canvas, game.sprites, game.camera);
  computeFOV(game.map, game.player.position.x, game.player.position.y, getFovRadius(game));
  game.audio?.startAmbient?.(game.floorNumber);
  game._currentAmbientBiome = getBiome(game.floorNumber);
  game.travel = null;
  // the way back is used up once the run is live again
  if (game.saveData) {
    const town = getTown(game.saveData);
    town.portal = false;
    town.launch = game.runSummary.launch || null;
    persistSaveData(game.saveData);
  }
  game.state = 'playing';
  game.resizeCanvas();
  // deleted only once the run is live: a failed load must not lose it
  removeRunSnapshot();
  return true;
}

// runs saved by the September 2026 version carry a shrine blessing instead of run effects
export function readOldBlessing(blessing) {
  const strength = [1, 1.5, 2][Math.max(0, Math.min(2, (Number(blessing?.level) || 1) - 1))] || 1;
  if (blessing?.id === 'vigor') return { max_hp_bonus: 0.15 * strength };
  if (blessing?.id === 'might') return { damage_bonus: 0.1 * strength };
  if (blessing?.id === 'fortune') return { crit_bonus: 0.1 * strength };
  return {};
}

export function hasSavedRun() {
  return readRunSnapshot() !== null;
}

export function startNewRun(game) {
  // an open portal holds the old run: settle it before anything else
  closePortal(game);
  // a save-and-quit run is given up once another one starts, and settles the same way
  abandonStoredRun(game);
  removeRunSnapshot();
  const town = game.saveData ? getTown(game.saveData) : null;
  const startAt = town && getUnlockedWaypoints(game.saveData).includes(town.startFloor) ? town.startFloor : 1;
  persistLastClassSelection(game);
  game.messageLog = new MessageLog();
  game.turnSystem = new TurnSystem();
  clearCombatVfx(game);
  game.player = null;
  game.map = null;
  game.turnCount = 0;
  game.floorNumber = startAt;
  game.regenCounter = 0;
  game.runFinalized = false;
  game.inventoryOpen = false;
  game.statsOpen = false;
  game.mapOpen = false;
  game.inventorySection = 'equipment';
  game.inventoryCursorByTab = { inventory: 0, equipment: 0 };
  game.deathSplashFrames = 0;
  game.postDeathMenuIndex = 0;
  clearRunCarryover(game);
  game.startRunConfirmPending = false;
  game.runSummary = {
    classKey: game.selectedClass,
    floorsReached: startAt, startFloor: startAt,
    enemiesKilled: 0,
    currencyEarned: 0,
    causeOfDeath: null,
  };
  game.runMaterials = createEmptyMaterials();
  game.currentRank = town?.rank.selected || 1;
  game.runEffects = computeTownRunEffects(game.saveData);
  game.runTallies = createRunTallies();
  game.followers = [];
  game.echoDrought = 0;
  game.secondWindUsed = false;
  game.townCarried = [];
  game.treePassiveEffects = null;
  game.treeRegenCounter = 0;
  game.runSummary.rank = game.currentRank;
  recordLaunch(game);
  game.startFloor();
  game.state = 'playing';
  if (game.audio) game.audio.uiClick();
}

// what the run takes from town, so a run lost to a reload can hand it all back
function recordLaunch(game) {
  const save = game.saveData;
  if (!save) return;
  const prep = getTown(save).prep;
  const launch = JSON.parse(JSON.stringify({
    brews: prep.brews, blessings: prep.blessings, rumor: prep.rumor, bounties: prep.bounties,
    loadout: save.pendingLoadout,
    purchases: save.pendingRunPurchases || [],
    draughtOwed: getTown(save).draughtOwed,
  }));
  game.runSummary.launch = launch;
  getTown(save).launch = launch;
  persistSaveData(save);
}

export function finalizeRun(game, causeOfDeath) {
  if (game.runFinalized || !game.saveData) return;
  game.runFinalized = true;
  game.runSummary.causeOfDeath = causeOfDeath;
  game.runSummary.floorsReached = Math.max(game.runSummary.floorsReached, game.floorNumber);
  syncMilestoneAchievements(game);
  // rescues land before settling so the homecoming can greet them
  if (causeOfDeath === 'Victory') secureFollowers(game);
  else loseFollowers(game);
  game.saveData.addCurrency(game.runSummary.currencyEarned);
  // Commit run materials: 100% on victory, 50% on death
  if (game.runMaterials) {
    const isVictory = causeOfDeath === 'Victory';
    const mats = isVictory ? game.runMaterials : scaleMaterials(game.runMaterials, 0.5);
    game.saveData.addMaterials(mats);
    game.committedMaterials = { ...mats };
    game.rawRunMaterials = { ...game.runMaterials };
  }
  game.saveData.addRunHistory({
    classKey: game.runSummary.classKey,
    floorsReached: game.runSummary.floorsReached,
    enemiesKilled: game.runSummary.enemiesKilled,
    currencyEarned: game.runSummary.currencyEarned + (game.runSummary.essenceBanked || 0),
    causeOfDeath: game.runSummary.causeOfDeath,
    materialsGained: game.runMaterials ? { ...game.runMaterials } : null,
  });
  settleReturn(game.saveData, game.runSummary, game.runTallies);
  persistSaveData(game.saveData);
}

export function applyStarterLoadout(game) {
  if (!game.player) return;
  const starterWeapon = createStarterWeapon(game.player.playerClass);
  if (!starterWeapon) return;

  game.player.equipment[starterWeapon.slot] = starterWeapon;
  game.messageLog.add(`You begin with ${starterWeapon.name}.`, game.turnCount);
}

export function applyPendingHubLoadout(game) {
  if (!game.player || !game.saveData) return;

  // packed stash items ride along; anything with a free slot is worn right away
  game.saveData.pendingLoadout.splice(0).forEach((packed, i) => {
    const stashItem = cloneItem(packed);
    stashItem.id = `stash_loadout_${Date.now()}_${i}_${Math.floor(Math.random() * 1e6)}`;
    if (!addToInventory(game.player, stashItem)) {
      game.messageLog.add(`No room for ${stashItem.name}; it stays in the stash.`, game.turnCount);
      game.saveData.stash.push(packed);
    } else if (stashItem.slot && autoEquipIfSlotEmpty(game.player, stashItem.id)) {
      updateActiveSkills(game.player);
      recalcPlayerMaxHp(game);
      game.messageLog.add(`Stash loadout equipped: ${stashItem.name}.`, game.turnCount);
    } else {
      game.messageLog.add(`Stash loadout added: ${stashItem.name}.`, game.turnCount);
    }
  });
  persistSaveData(game.saveData);

  if (!Array.isArray(game.saveData.pendingRunPurchases) || game.saveData.pendingRunPurchases.length === 0) return;

  const queued = game.saveData.pendingRunPurchases.slice();
  game.saveData.pendingRunPurchases = [];
  for (const purchaseId of queued) {
    if (purchaseId === 'starting_sword') {
      const sword = makeCommonSword();
      if (!addToInventory(game.player, sword)) continue;
      if (autoEquipIfSlotEmpty(game.player, sword.id)) {
        updateActiveSkills(game.player);
        recalcPlayerMaxHp(game);
      }
      game.messageLog.add('Shop bonus applied: Common Sword.', game.turnCount);
    } else if (purchaseId === 'starting_potions') {
      let granted = 0;
      for (let i = 0; i < 3; i++) {
        const potion = makeMinorHealthPotion();
        if (!addToInventory(game.player, potion)) break;
        granted++;
        const freeBeltSlot = game.player.belt.findIndex(s => s === null);
        if (freeBeltSlot !== -1) onBeltSlot(game.player, freeBeltSlot, s => assignToBelt(game.player, potion.id, s));
      }
      if (granted > 0) game.messageLog.add(`Shop bonus applied: ${granted}x Minor Health Potion.`, game.turnCount);
    }
  }
  persistSaveData(game.saveData);
}

// a brewed item, built from the dungeon table so both behave the same
export function makeBrewItem(key) {
  if (key === 'recall') return createRecallDraught();
  const template = CONSUMABLE_TYPES.find(c => c.name === BREW_DEFS[key]?.name);
  if (!template) return null;
  return {
    id: `brew_item_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    name: template.name,
    type: 'consumable',
    rarity: template.rarity,
    slot: null,
    statBonuses: {},
    skill: null,
    effect: template.effect,
    magnitude: template.magnitudeBase,
    floorLevel: 1,
    description: `${template.name}.`,
    sprite: 'consumable',
    stackable: true,
  };
}

function packConsumable(game, item) {
  if (!addToInventory(game.player, item)) return false;
  const free = game.player.belt.findIndex(s => s === null);
  if (free !== -1 && game.player.inventory.includes(item)) {
    onBeltSlot(game.player, free, s => assignToBelt(game.player, item.id, s));
  }
  return true;
}

// what the town sends along: deep-start gear, potions, brews and the first draught
export function applyTownPrep(game) {
  if (!game.player || !game.saveData) return;

  const skipped = game.floorNumber >= 7 ? 2 : game.floorNumber >= 4 ? 1 : 0;
  for (let biome = 1; biome <= skipped; biome++) {
    for (let n = 0; n < 2; n++) {
      const item = generateItem({
        floorLevel: biome * 3 + (game.treePassiveEffects?.gear_level_bonus || 0),
        luck: getEntityStatsWithEquipment(game.player).LCK,
        context: 'drop',
      });
      // on loan for this descent only, or starting and quitting would mint gear
      item.waypoint = true;
      if (addToInventory(game.player, item) && autoEquipIfSlotEmpty(game.player, item.id)) updateActiveSkills(game.player);
    }
  }

  if (skipped > 0) game.messageLog.add('Gear for the deep start is on loan. It cannot be stashed.', game.turnCount, '#e8c27a');

  for (let i = 0; i < (game.treePassiveEffects?.starting_potions || 0); i++) {
    packConsumable(game, makeBrewItem('minor_heal'));
  }

  const prep = getTown(game.saveData).prep;
  const left = {};
  for (const [key, count] of Object.entries(prep.brews || {})) {
    const def = BREW_DEFS[key];
    if (!def) continue;
    const wanted = Math.min(Math.floor(count) || 0, def.maxPerRun || 12);
    for (let i = 0; i < wanted; i++) {
      // whatever does not fit is paid back when the run is settled
      if (!packConsumable(game, makeBrewItem(key))) left[key] = (left[key] || 0) + 1;
    }
  }
  prep.brews = left;
  const unpacked = Object.values(left).reduce((sum, n) => sum + n, 0);
  if (unpacked > 0) game.messageLog.add(`No room for ${unpacked} of your brews. Their cost comes back when the run ends.`, game.turnCount, '#e8c27a');

  const earned = getAchievementBonuses(game.saveData, game.player.playerClass).unlocks;
  if (earned.includes('scroll_mapping')) packConsumable(game, makeBrewItem('mapping'));
  if (earned.includes('rare_starting_gear')) {
    const item = generateItem({ floorLevel: game.floorNumber, forceRarity: 'rare' });
    // lent for the descent, like deep-start gear
    item.waypoint = true;
    if (addToInventory(game.player, item) && autoEquipIfSlotEmpty(game.player, item)) updateActiveSkills(game.player);
  }

  const hasDraught = [...game.player.belt, ...game.player.inventory].some(i => i?.effect === 'recall');
  const town = getTown(game.saveData);
  if ((game.saveData.runHistory.length === 0 || town.draughtOwed) && !hasDraught) packConsumable(game, createRecallDraught());
  town.draughtOwed = false;
  explainRecall(game);
  persistSaveData(game.saveData);
}

// the draught is the way home, and nothing else on screen says so
function explainRecall(game) {
  const slot = game.player.belt.findIndex(i => i?.effect === 'recall');
  if (slot === -1 || !markTownHint(game.saveData, 'recall')) return;
  game.messageLog.add(`Recall Draught: belt slot ${slot + 1} takes you home, keeping all you carry.`, game.turnCount, '#9fe4ff');
}

export function makeCommonSword() {
  return {
    id: `shop_item_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    name: 'Common Sword',
    type: 'weapon',
    rarity: 'common',
    slot: 'leftHand',
    statBonuses: { STR: 1 },
    skill: null,
    floorLevel: 1,
    description: 'A basic sword purchased from the hub.',
    sprite: 'sword',
  };
}

export function makeMinorHealthPotion() {
  return {
    id: `shop_item_${Date.now()}_${Math.floor(Math.random() * 1e6)}`,
    name: 'Minor Health Potion',
    type: 'consumable',
    rarity: 'common',
    slot: null,
    statBonuses: {},
    skill: null,
    effect: 'heal',
    magnitude: 0.25,
    floorLevel: 1,
    description: 'Minor Health Potion.',
    sprite: 'consumable',
    stackable: true,
  };
}

// --- gear waiting between runs, and the loadout for the next one ---

export function persistRunCarryover(game) {
  if (!game.saveData) return;
  const items = game.hubRunCarryover;
  game.saveData.runCarryover = items.length > 0
    ? { items, victory: !!game.hubCanStashMultipleFromRun, stashedCount: game.hubStashedFromRunCount || 0 }
    : null;
  persistSaveData(game.saveData);
}

// the caller saves
export function clearRunCarryover(game) {
  game.hubRunCarryover = [];
  game.hubCanStashMultipleFromRun = false;
  game.hubStashedFromRunCount = 0;
  game.hubRunItemsCursor = 0;
  if (game.saveData) game.saveData.runCarryover = null;
}

// brings back gear that was still waiting when the page closed
export function restoreRunCarryover(game) {
  const saved = game.saveData?.runCarryover;
  clearRunCarryover(game);
  if (!saved) return;
  game.saveData.runCarryover = saved;
  game.hubRunCarryover = saved.items.map(cloneItem);
  game.hubCanStashMultipleFromRun = !!saved.victory;
  game.hubStashedFromRunCount = saved.stashedCount || 0;
}

// after a victory worn gear goes straight to the stash while it fits; everything else waits to be chosen
export function captureRunItemsForHub(game, victory = false) {
  // borrowed deep-start gear stays behind
  const keepable = item => item && item.type !== 'consumable' && !item.waypoint;
  const waiting = [];
  let autoStashed = 0;
  if (game.player) {
    waiting.push(...game.player.inventory.filter(keepable).map(cloneItem));
    for (const item of Object.values(game.player.equipment).filter(keepable)) {
      if (victory && game.saveData?.addToStash(cloneItem(item))) autoStashed++;
      else waiting.push(cloneItem(item));
    }
  }
  clearRunCarryover(game);
  game.hubRunCarryover = waiting;
  game.hubCanStashMultipleFromRun = !!victory;
  game.victoryNotice = '';
  if (victory) {
    const parts = [];
    if (autoStashed > 0) parts.push(`${autoStashed} equipped item${autoStashed === 1 ? '' : 's'} moved to your stash.`);
    if (waiting.length > 0) parts.push(`${waiting.length} bag item${waiting.length === 1 ? '' : 's'} waiting in Stash > Run Items.`);
    game.victoryNotice = parts.join(' ');
  }
  persistRunCarryover(game);
  return { autoStashed, carried: waiting.length };
}

// a new run gives up gear that was never stashed, so the first press only warns
export function requestStartRun(game) {
  const waiting = game.hubRunCarryover?.length || 0;
  if (waiting > 0 && !game.startRunConfirmPending) {
    game.startRunConfirmPending = true;
    game.hubNotice = `${waiting} run item${waiting === 1 ? '' : 's'} not stashed will be lost. Confirm again to start.`;
    if (game.audio) game.audio.uiClick();
    return false;
  }
  game.startRunConfirmPending = false;
  game.startNewRun();
  return true;
}

// one item per equipment slot: a second helmet sends the first one back to the stash
export function queueLoadoutItem(game, stashIndex) {
  const save = game.saveData;
  const item = save?.stash[stashIndex];
  if (!item) return null;
  const sameSlot = item.slot ? save.pendingLoadout.findIndex(q => q.slot === item.slot) : -1;
  if (sameSlot === -1 && save.pendingLoadout.length >= LOADOUT_SLOT_COUNT) {
    game.hubNotice = `Loadout is full (${LOADOUT_SLOT_COUNT} items). Unqueue something first.`;
    return null;
  }
  save.removeFromStash(item);
  const swapped = sameSlot === -1 ? null : save.pendingLoadout.splice(sameSlot, 1)[0];
  if (swapped) save.stash.push(swapped);
  save.pendingLoadout.push(item);
  game.hubNotice = `Queued ${item.name} for next run${swapped ? ` (replaces ${swapped.name})` : ''}.`;
  persistSaveData(save);
  return item;
}

export function unqueueLoadoutItem(game, loadoutIndex) {
  const save = game.saveData;
  const item = save?.pendingLoadout[loadoutIndex];
  if (!item) return null;
  if (!save.addToStash(item)) {
    game.hubNotice = 'Stash is full.';
    return null;
  }
  save.pendingLoadout.splice(loadoutIndex, 1);
  game.hubNotice = `Returned ${item.name} to stash.`;
  persistSaveData(save);
  return item;
}
