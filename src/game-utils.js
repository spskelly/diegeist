import { SWING_MS } from './dungeon-motion.js';
import { PLAYER_CLASSES, REGEN_FRACTION, FOV_RADIUS, LOADOUT_SLOT_COUNT, getBiome } from './constants.js';
import { getEquippedStats } from './inventory.js';
import { computePlayerMaxHp, getLevelStatBonuses } from './player.js';
import { ACHIEVEMENTS, persistSaveData, getAchievementBonuses } from './progression.js';
import { SKILL_TREES, getLevelForXP, getSkillPointsForLevel, resolvePassiveEffects } from './skill-tree.js';
import { mergeRunEffects } from './town-services.js';
import { VILLAGER_DEFS } from './town-data.js';

// Pure utility functions

// floor bosses are titles, so they take "the" rather than "a"
const TITLED_FOES = ['Brood Mother', 'Rat King', 'Bone Lord', 'Void Tyrant'];
const RUN_ENDINGS = { Victory: 'Victory!', abandoned: 'You abandoned the descent', recall: 'Recalled to Hollowmere' };

// how a run ended, as a sentence. null when there is nothing to say
export function describeRunCause(cause) {
  const text = typeof cause === 'string' ? cause.trim() : '';
  if (!text || text === 'Unknown') return null;
  if (Object.prototype.hasOwnProperty.call(RUN_ENDINGS, text)) return RUN_ENDINGS[text];
  if (/^(a|an|the) /i.test(text)) return `Slain by ${text}`;
  if (TITLED_FOES.includes(text)) return `Slain by the ${text}`;
  return `Slain by ${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`;
}

export function describeLostFollowers(ids) {
  const list = Array.isArray(ids) ? ids : [];
  const names = [...new Set(list)]
    .filter(id => Object.prototype.hasOwnProperty.call(VILLAGER_DEFS, id))
    .map(id => VILLAGER_DEFS[id].name);
  if (names.length === 0) return '';
  return `Lost: ${names.join(', ')}. Their ${names.length === 1 ? 'echo' : 'echoes'} will return.`;
}

export function isDirectionalAction(action) {
  return action.type === 'move' || action.type === 'attack';
}

export function getRarityDamageBonus(rarity) {
  const table = {
    common: 0,
    uncommon: 0.06,
    rare: 0.14,
    epic: 0.24,
    legendary: 0.38,
  };
  return table[rarity] || 0;
}

export function getRarityColor(rarity, fallback = '#c3cbd4') {
  const colors = {
    common: '#c3cbd4',
    uncommon: '#79d27e',
    rare: '#6fb4ff',
    epic: '#ff8f5b',
    legendary: '#ffd36a',
  };
  return colors[rarity] || fallback;
}

export function cloneItem(item) {
  if (!item) return null;
  return {
    ...item,
    statBonuses: { ...(item.statBonuses || {}) },
    skill: item.skill
      ? {
        ...item.skill,
        area: item.skill.area ? { ...item.skill.area } : null,
      }
      : null,
  };
}

export function formatSlotName(slot) {
  if (slot === 'leftHand') return 'Left Hand';
  if (slot === 'rightHand') return 'Right Hand';
  if (slot === 'accessory1') return 'Accessory 1';
  if (slot === 'accessory2') return 'Accessory 2';
  return slot.charAt(0).toUpperCase() + slot.slice(1);
}

export function getClassLabel(classKey) {
  return PLAYER_CLASSES[classKey]?.name || classKey;
}

export function getInventoryCapacity() {
  return 12;
}

export function getInventoryGridColumns() {
  return 4;
}

export function truncateLabel(text, maxChars = 12) {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}.`;
}

export function wrapTextLines(text, maxChars) {
  if (!text) return [];
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (current.length === 0) {
      current = word;
      continue;
    }
    if ((current + ' ' + word).length <= maxChars) current += ' ' + word;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

export function clampScrollOffset(cursor, scrollOffset, maxVisible) {
  if (cursor < scrollOffset) return cursor;
  if (cursor >= scrollOffset + maxVisible) return cursor - maxVisible + 1;
  return scrollOffset;
}

export function getScrollView(cursor, scrollOffset, totalItems, maxVisible) {
  const clamped = clampScrollOffset(cursor, scrollOffset, maxVisible);
  return {
    scrollOffset: clamped,
    startIdx: clamped,
    endIdx: Math.min(totalItems, clamped + maxVisible),
    showUpArrow: clamped > 0,
    showDownArrow: clamped + maxVisible < totalItems,
  };
}

export function drawScrollIndicators(ctx, x, topY, bottomY, showUp, showDown, uiScale) {
  ctx.fillStyle = '#7d8e9f';
  ctx.font = `${Math.round(10 * uiScale)}px monospace`;
  if (showUp) ctx.fillText('\u25B2 more', x, topY);
  if (showDown) ctx.fillText('\u25BC more', x, bottomY);
}

export function getItemSellValue(item) {
  const prices = { common: 5, uncommon: 15, rare: 40, epic: 100, legendary: 250 };
  return prices[item?.rarity] || 5;
}

// Functions that need entity or game parameter

export function getEntityStatsWithEquipment(entity) {
  const stats = { ...entity.stats };
  const bonuses = getEquippedStats(entity);
  for (const [stat, value] of Object.entries(bonuses)) {
    stats[stat] = (stats[stat] || 0) + value;
  }
  return stats;
}

export function getPlayerWeaponMultiplier(player, damageType) {
  if (!player) return 1.0;
  const statByType = {
    melee: 'STR',
    ranged: 'DEX',
    magic: 'INT',
  };
  const relevantStat = statByType[damageType] || 'STR';
  const weapons = [player.equipment.leftHand, player.equipment.rightHand]
    .filter(item => item && item.type === 'weapon');
  if (weapons.length === 0) return 1.0;

  const bestWeapon = weapons.reduce((best, current) => {
    if (!best) return current;
    const bestScore = (best.statBonuses?.[relevantStat] || 0) + getRarityDamageBonus(best.rarity);
    const currentScore = (current.statBonuses?.[relevantStat] || 0) + getRarityDamageBonus(current.rarity);
    return currentScore > bestScore ? current : best;
  }, null);

  const statBonus = bestWeapon?.statBonuses?.[relevantStat] || 0;
  const rarityBonus = getRarityDamageBonus(bestWeapon?.rarity);
  return 1 + statBonus * 0.03 + rarityBonus;
}

export function getPlayerAttackType(player) {
  const weapon = player?.equipment?.leftHand;
  if (weapon && weapon.type === 'weapon' && weapon.attackType) {
    return weapon.attackType;
  }
  return 'melee';
}

export function getEquipmentRows(player) {
  const slotOrder = ['head', 'torso', 'legs', 'leftHand', 'rightHand', 'accessory1', 'accessory2'];
  return slotOrder.map(slot => ({
    slot,
    item: player.equipment[slot],
  }));
}

export function getNaturalRegenInterval(player) {
  const stats = getEntityStatsWithEquipment(player);
  const regenFactor = Math.floor(((stats.CON || 0) + (stats.WIS || 0)) / 4);
  return Math.max(6, 16 - regenFactor);
}

// regeneration heals a fraction of max hp so it keeps pace with hp growth
export function getRegenAmount(player, fraction = REGEN_FRACTION) {
  return Math.max(1, Math.round((player?.maxHp || 0) * fraction));
}

export function getPlayerLevel(game) {
  const classKey = game.player?.playerClass;
  return (classKey && game.saveData?.classLevels?.[classKey]) || game.player?.level || 1;
}

// recompute max hp from class, level, con (with gear) and tree passives.
// gaining max hp heals the difference; losing it just clamps current hp.
export function recalcPlayerMaxHp(game) {
  const player = game.player;
  if (!player || !player.playerClass) return;
  const level = getPlayerLevel(game);
  const stats = getEntityStatsWithEquipment(player);
  const newMax = computePlayerMaxHp(player.playerClass, stats, level, game.treePassiveEffects);
  const delta = newMax - player.maxHp;
  player.maxHp = newMax;
  player.level = level;
  if (delta > 0) player.hp = Math.min(newMax, player.hp + delta);
  else player.hp = Math.min(player.hp, newMax);
}

// called when a character level changes mid-run: grant affinity stat points and hp
export function applyLevelUpGrowth(game, oldLevel, newLevel) {
  const player = game.player;
  if (!player || !player.playerClass) return;
  const before = getLevelStatBonuses(player.playerClass, oldLevel);
  const after = getLevelStatBonuses(player.playerClass, newLevel);
  for (const stat of Object.keys(after)) {
    const gained = (after[stat] || 0) - (before[stat] || 0);
    if (gained > 0) player.stats[stat] = (player.stats[stat] || 0) + gained;
  }
  recalcPlayerMaxHp(game);
}

export function getSelectedAchievement(game) {
  if (ACHIEVEMENTS.length === 0) return null;
  const idx = Math.max(0, Math.min(game.hubAchievementsCursor, ACHIEVEMENTS.length - 1));
  return ACHIEVEMENTS[idx];
}

export function getSkillTreeNodes(game) {
  const classKey = game.player?.playerClass || game.selectedClass;
  if (!classKey) return [];
  const tree = SKILL_TREES[classKey] || [];
  const branches = [...new Set(tree.map(n => n.branch))];
  const sorted = [];
  for (const branch of branches) {
    const branchNodes = tree.filter(n => n.branch === branch).sort((a, b) => a.tier - b.tier);
    sorted.push(...branchNodes);
  }
  return sorted;
}

export function getStashPaneItems(game) {
  // queued loadout rows come first, then the stash proper
  if (game.hubStashPane === 'stash') return [...game.saveData.pendingLoadout, ...(game.saveData.stash || [])];
  return game.hubRunCarryover || [];
}

export function getLoadoutLabel(save) {
  return `${save.pendingLoadout.length}/${LOADOUT_SLOT_COUNT}`;
}

export function persistLastClassSelection(game) {
  if (!game.saveData) return;
  if (!game.saveData.settings) game.saveData.settings = { volume: 0.7 };
  game.saveData.settings.lastClass = game.selectedClass;
  persistSaveData(game.saveData);
}

// VFX functions (operate on game.combatVfx)

function getNowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function clearCombatVfx(game) {
  game.combatVfx.floatingTexts.length = 0;
  game.combatVfx.projectiles.length = 0;
  game.combatVfx.lunges = [];
}

export function addFloatingText(game, tileX, tileY, text, color = '#ffffff', durationMs = 900) {
  // texts that land on the same tile while earlier ones are still alive are
  // stacked upward instead of drawn on top of each other
  const now = getNowMs();
  const stackIndex = game.combatVfx.floatingTexts.filter(v =>
    v.tileX === tileX && v.tileY === tileY && now - v.startMs < v.durationMs
  ).length;
  game.combatVfx.floatingTexts.push({
    tileX,
    tileY,
    text,
    color,
    startMs: now,
    durationMs,
    stackIndex,
  });
}

export function addProjectile(game, fromX, fromY, toX, toY, spriteKey, durationMs = 180) {
  game.combatVfx.projectiles.push({
    fromX,
    fromY,
    toX,
    toY,
    spriteKey,
    startMs: getNowMs(),
    durationMs,
  });
}

export function addHitFeedback(game, defender, result, source = 'player') {
  if (result.dodged) {
    addFloatingText(game, defender.position.x, defender.position.y, 'DODGE', '#8fd9ff', 760);
    return;
  }
  const critSuffix = result.crit ? '!' : '';
  const color = source === 'enemy'
    ? '#ff7f7f'
    : result.crit
      ? '#ffd86b'
      : '#ffc18a';
  addFloatingText(game, defender.position.x, defender.position.y, `${result.damage}${critSuffix}`, color, 700);
}

// the attacker leans toward its target; drawn by the renderer, no effect on the turn
export function addLunge(game, entity, target, damageType = 'melee') {
  if (!game.combatVfx.lunges) game.combatVfx.lunges = [];
  game.combatVfx.lunges.push({
    entity,
    dx: target.position.x - entity.position.x,
    dy: target.position.y - entity.position.y,
    damageType,
    startMs: getNowMs(),
    durationMs: SWING_MS,
  });
}

export function addProjectileForDamageType(game, fromEntity, toEntity, damageType) {
  if (!fromEntity || !toEntity) return;
  addLunge(game, fromEntity, toEntity, damageType);
  addShot(game, fromEntity, toEntity, damageType);
}

// only the arrow or bolt, for one that flies on from a creature it already hit
export function addShot(game, fromEntity, toEntity, damageType) {
  if (damageType === 'ranged') {
    addProjectile(game,
      fromEntity.position.x,
      fromEntity.position.y,
      toEntity.position.x,
      toEntity.position.y,
      'arrow_projectile',
      170
    );
  } else if (damageType === 'magic') {
    addProjectile(game,
      fromEntity.position.x,
      fromEntity.position.y,
      toEntity.position.x,
      toEntity.position.y,
      'arcbolt_projectile',
      210
    );
  }
}

export function updateCombatVfx(game, nowMs) {
  game.combatVfx.floatingTexts = game.combatVfx.floatingTexts.filter(vfx => nowMs - vfx.startMs < vfx.durationMs);
  game.combatVfx.lunges = (game.combatVfx.lunges || []).filter(vfx => nowMs - vfx.startMs < vfx.durationMs);
  game.combatVfx.projectiles = game.combatVfx.projectiles.filter(vfx => nowMs - vfx.startMs < vfx.durationMs);
}

// Achievement & XP functions

export function ensureAchievementRecord(game, achievementId) {
  if (!game.saveData.achievements[achievementId]) {
    game.saveData.achievements[achievementId] = { progress: 0, unlocked: false };
  }
  return game.saveData.achievements[achievementId];
}

export function applyAchievementBonus(game, achievement) {
  const record = game.saveData?.achievements?.[achievement?.id];
  // bonuses are read from the unlocked record (getAchievementBonuses), nothing to copy
  if (record && achievement.bonus?.scope === 'mage') record.scoped = true;
}

export function addAchievementProgress(game, achievementId, amount = 1) {
  if (!game.saveData) return;
  const achievement = ACHIEVEMENTS.find(a => a.id === achievementId);
  if (!achievement) return;
  const record = ensureAchievementRecord(game, achievementId);
  const current = record.progress || 0;
  const next = Math.max(current, current + Math.max(0, amount));
  record.progress = next;
  if (!record.unlocked && next >= (achievement.condition?.count || 1)) {
    record.unlocked = true;
    applyAchievementBonus(game, achievement);
    if (game.state === 'playing') {
      game.messageLog.add(`Achievement unlocked: ${achievement.name}`, game.turnCount);
    } else {
      game.hubNotice = `Achievement unlocked: ${achievement.name}`;
    }
  }
}

export function setAchievementProgress(game, achievementId, value) {
  if (!game.saveData) return;
  const achievement = ACHIEVEMENTS.find(a => a.id === achievementId);
  if (!achievement) return;
  const record = ensureAchievementRecord(game, achievementId);
  const next = Math.max(record.progress || 0, Math.max(0, value));
  record.progress = next;
  if (!record.unlocked && next >= (achievement.condition?.count || 1)) {
    record.unlocked = true;
    applyAchievementBonus(game, achievement);
    game.hubNotice = `Achievement unlocked: ${achievement.name}`;
  }
}

export function syncMilestoneAchievements(game) {
  if (!game.saveData) return;
  if (game.floorNumber >= 5) {
    setAchievementProgress(game, 'descent', game.floorNumber);
  }
  if (game.floorNumber >= 10) {
    setAchievementProgress(game, 'deep_dweller', game.floorNumber);
  }
  const player = game.player;
  const ironclad = ACHIEVEMENTS.find(a => a.id === 'ironclad').condition;
  const walked = (game.runSummary?.startFloor || 1) === 1;
  if (player?.playerClass === ironclad.class && walked && game.floorNumber >= ironclad.floor && (player.damageTaken || 0) < ironclad.count) {
    setAchievementProgress(game, 'ironclad', ironclad.count);
  }
}

export function awardXP(game, amount) {
  if (!game.player || !game.saveData) return;
  const classKey = game.player.playerClass;

  const xpBonus = game.treePassiveEffects?.xp_bonus || 0;
  const finalAmount = Math.floor(amount * (1 + xpBonus));

  game.saveData.classXP[classKey] = (game.saveData.classXP[classKey] || 0) + finalAmount;

  const oldLevel = game.saveData.classLevels[classKey] || 1;
  const newLevel = getLevelForXP(game.saveData.classXP[classKey]);

  if (newLevel > oldLevel) {
    game.saveData.classLevels[classKey] = newLevel;
    const oldPoints = getSkillPointsForLevel(oldLevel);
    const newPoints = getSkillPointsForLevel(newLevel);
    const pointsGained = newPoints - oldPoints;
    game.saveData.skillPoints[classKey] = (game.saveData.skillPoints[classKey] || 0) + pointsGained;
    const hpBefore = game.player.maxHp;
    applyLevelUpGrowth(game, oldLevel, newLevel);
    const hpGained = game.player.maxHp - hpBefore;
    game.messageLog.add(`Level up! ${classKey.charAt(0).toUpperCase() + classKey.slice(1)} is now level ${newLevel}. +${pointsGained} skill point${pointsGained > 1 ? 's' : ''}, +${hpGained} max HP.`, game.turnCount, '#ffd700');
    addFloatingText(game, game.player.position.x, game.player.position.y, `LEVEL ${newLevel}!`, '#ffd700', 1200);
    if (game.audio) game.audio.uiClick();
  }
}

export function getEnemyXP(game, enemy) {
  const rank = game.currentRank || 1;
  const baseXP = enemy.isFloorBoss ? 200 : (enemy.isElite ? 40 : 20);
  return Math.floor(baseXP * (1 + (rank - 1) * 0.20));
}

// tree passives plus whatever the town packed for this run
export function refreshPassiveEffects(game) {
  const cls = game.player?.playerClass || game.selectedClass;
  const investments = game.saveData?.skillInvestments?.[cls] || {};
  const tree = resolvePassiveEffects(cls, investments);
  game.treePassiveEffects = mergeRunEffects(tree, game.runEffects);
  // percent points, like the tree
  game.treePassiveEffects.crit_bonus += getAchievementBonuses(game.saveData, cls).critChance * 100;
}

export function getFovRadius(game) {
  return Math.max(2, FOV_RADIUS + (game.treePassiveEffects?.fov_bonus || 0));
}

export function getEnemyHpMult(game) {
  return (game.treePassiveEffects?.enemy_hp_mult || 1) * (1 + 0.25 * ((game.currentRank || 1) - 1));
}

export function getEnemyDamageMult(game) {
  return (game.treePassiveEffects?.enemy_damage_mult || 1) * (1 + 0.12 * ((game.currentRank || 1) - 1));
}

export function addRunEssence(game, amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const rankMult = 1 + 0.15 * ((game.currentRank || 1) - 1);
  const total = Math.round(amount * rankMult * (1 + (game.treePassiveEffects?.essence_bonus || 0)));
  game.player.gold += total;
  game.runSummary.currencyEarned += total;
  return total;
}

export function applyMaterialBonus(game, quantity) {
  return Math.ceil(quantity * (1 + (game.treePassiveEffects?.material_bonus || 0)) - 1e-9);
}

export function createRunTallies() {
  return { kills: 0, elites: 0, bosses: 0, floors: 0, echoes: 0, byBiome: { wilds: 0, cave: 0, dungeon: 0, eldritch: 0 } };
}

export function tallyKill(game, enemy) {
  const tallies = game.runTallies;
  if (!tallies) return;
  tallies.kills++;
  if (enemy.isElite) tallies.elites++;
  if (enemy.isFloorBoss) tallies.bosses++;
  tallies.byBiome[getBiome(game.floorNumber)]++;
}

// inventory.js only knows slots 0-2: swap a bonus slot into slot 0 for the call
export function onBeltSlot(player, slot, fn) {
  if (!(slot >= 3 && slot < player.belt.length)) return fn(slot);
  const swap = () => { [player.belt[0], player.belt[slot]] = [player.belt[slot], player.belt[0]]; };
  swap();
  const result = fn(0);
  swap();
  return result;
}
