import { PLAYER_CLASSES, STAT_NAMES, STAT_DESCRIPTIONS, TILE, SKILL_SLOT_COUNT } from './constants.js';
import { SKILL_SLOT_KEYS } from './skills.js';
import { getEquippedStats } from './inventory.js';
import { ACHIEVEMENTS } from './progression.js';
import { getXPForNextLevel, XP_TABLE, canInvestSkill, SKILL_TREES } from './skill-tree.js';
import { MATERIAL_COLORS } from './resources.js';
import {
  getRarityColor,
  formatSlotName,
  getClassLabel,
  truncateLabel,
  getEquipmentRows,
  getInventoryCapacity,
  getInventoryGridColumns,
  getScrollView,
  drawScrollIndicators,
  getItemSellValue,
  getSelectedAchievement,
  getSkillTreeNodes,
  getStashPaneItems,
  getLoadoutLabel,
  getEntityStatsWithEquipment,
  getNaturalRegenInterval,
  getRegenAmount,
  wrapTextLines,
  describeRunCause,
  describeLostFollowers,
} from './game-utils.js';
import { wrapTownText, fitTownText } from './town-screens.js';
import { getSceneSprites } from './town-scene.js';
import { tsHash } from './town-sprites.js';
import { getItemSpriteKey } from './dungeon-sprites.js';
import { hasSavedRun } from './game-save.js';
import { withGiftEssence } from './town-services.js';
import { BIOME_KEYS } from './audio.js';
import { registerRegion, drawButton, rowSelectAction, rowConfirmAction, UI_THEME, themeFrame, themePanel, themeRow, themeShade, themeTab, themeTitle, themeBar, themeRatio, themeIcon } from './ui.js';

export const MAP_COLORS = {
  back: '#140f0a', floor: '#6e5c3f', floorDim: '#3d3324', corridor: '#5f5038', corridorDim: '#362d20',
  wall: '#3a2c1e', wallDim: '#271d14', door: '#d08a34', doorDim: '#7c5524', doorOpen: '#957447', doorOpenDim: '#574226', water: '#3f7fae', waterDim: '#254761',
  trap: '#c65a3c', trapDim: '#6c3324', stairs: '#f4ecd4', stairsDim: '#a89c7c', player: '#9cf06a', enemy: '#ff6a55', boss: '#ff70d8', item: '#ffd040',
};

// one line that stops at the right limit instead of running off the screen
function drawFitText(ctx, text, x, y, right) {
  ctx.fillText(fitTownText(ctx, text, right - x), x, y);
}

// the ruined gate and the dark woods behind the start menu, from the town art
function drawMenuBackdrop(ctx, w, h, panelTop) {
  themeShade(ctx, w, h, UI_THEME.night);
  if (typeof document === 'undefined') return;
  const art = getSceneSprites();
  const k = Math.max(2, Math.round(Math.min(w, h) / 240));
  const horizon = Math.max(panelTop + 8 * k, 46 * k);
  const gateW = 56 * k;
  ctx.imageSmoothingEnabled = false;
  themeShade(ctx, w, horizon, '#1b1626');
  ctx.fillStyle = UI_THEME.muted;
  for (let i = 0; i < 40; i++) ctx.fillRect(Math.floor(tsHash(i, 1) * w), Math.floor(tsHash(i, 2) * horizon * 0.7), 2, 2);
  const tree = (i, row, x, baseY) => {
    const sprite = tsHash(i, row, 4) < 0.75 ? art.tree_pine : art.tree_oak;
    ctx.drawImage(sprite, Math.round(x), Math.round(baseY - 32 * k), 16 * k, 32 * k);
  };
  // the far treeline, dimmed into the night
  for (let row = 0; row < 2; row++) {
    for (let i = 0, x = -6 * k * row; x < w; i++, x += 10 * k) tree(i, row, x, horizon + (row * 6 - tsHash(i, row, 5) * 8) * k);
    themeShade(ctx, w, horizon + 6 * k, 'rgba(20, 15, 26, 0.35)');
  }
  themeFrame(ctx, -4, horizon + 4 * k, w + 8, h, '#17130d', UI_THEME.outline);
  ctx.drawImage(art.gate, Math.round((w - gateW) / 2), horizon + 8 * k - gateW, gateW, gateW);
  // scattered growth in front, leaving the approach to the gate open
  for (let row = 0, y = horizon + 30 * k; y < h + 32 * k; row++, y += 18 * k) {
    for (let i = 0, x = -8 * k; x < w; i++, x += 22 * k) {
      const jx = x + tsHash(i, row, 3) * 14 * k;
      if (Math.abs(jx + 8 * k - w / 2) > gateW * 0.7 && tsHash(i, row, 6) < 0.6) tree(i, row + 2, jx, y);
    }
  }
  themeShade(ctx, w, h, 'rgba(14, 10, 7, 0.3)');
}

export function drawInventoryItemIcon(game, ctx, item, x, y, size) {
  if (!item) return;

  const sprite = game.sprites?.get(getItemSpriteKey(item)) || (item.sprite ? game.sprites?.get(item.sprite) : null);
  if (sprite) {
    ctx.drawImage(sprite, x, y, size, size);
    return;
  }

  const px = Math.floor(x);
  const py = Math.floor(y);
  const s = Math.floor(size);
  const inner = Math.max(2, Math.floor(s * 0.2));
  const w = s - inner * 2;
  const h = s - inner * 2;

  if (item.type === 'weapon') {
    ctx.fillStyle = '#e4c580';
    ctx.fillRect(px + inner + Math.floor(w * 0.52), py + inner, Math.max(2, Math.floor(w * 0.16)), h);
    ctx.fillStyle = '#7d5b3f';
    ctx.fillRect(px + inner + Math.floor(w * 0.45), py + inner + Math.floor(h * 0.58), Math.max(2, Math.floor(w * 0.3)), Math.max(2, Math.floor(h * 0.18)));
    return;
  }

  if (item.type === 'armor') {
    ctx.fillStyle = '#95b0c9';
    if (item.slot === 'head') {
      ctx.fillRect(px + inner + Math.floor(w * 0.2), py + inner + Math.floor(h * 0.2), Math.floor(w * 0.6), Math.floor(h * 0.45));
      ctx.fillRect(px + inner + Math.floor(w * 0.3), py + inner + Math.floor(h * 0.62), Math.floor(w * 0.4), Math.floor(h * 0.18));
    } else if (item.slot === 'legs') {
      ctx.fillRect(px + inner + Math.floor(w * 0.25), py + inner + Math.floor(h * 0.15), Math.floor(w * 0.2), Math.floor(h * 0.7));
      ctx.fillRect(px + inner + Math.floor(w * 0.55), py + inner + Math.floor(h * 0.15), Math.floor(w * 0.2), Math.floor(h * 0.7));
    } else {
      ctx.fillRect(px + inner + Math.floor(w * 0.18), py + inner + Math.floor(h * 0.12), Math.floor(w * 0.64), Math.floor(h * 0.76));
    }
    return;
  }

  if (item.type === 'accessory') {
    ctx.strokeStyle = '#e9d48e';
    ctx.lineWidth = Math.max(2, Math.floor(s * 0.09));
    ctx.beginPath();
    ctx.arc(px + Math.floor(s / 2), py + Math.floor(s / 2), Math.floor(w * 0.32), 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  if (item.type === 'consumable') {
    const effectColor = item.effect === 'heal'
      ? '#63d676'
      : item.effect === 'aoe_damage'
        ? '#ff9152'
        : item.effect === 'teleport'
          ? '#c092ff'
          : item.effect === 'speed_boost'
            ? '#ffd45a'
            : '#7dc9ff';
    ctx.fillStyle = effectColor;
    ctx.fillRect(px + inner + Math.floor(w * 0.3), py + inner + Math.floor(h * 0.15), Math.floor(w * 0.4), Math.floor(h * 0.62));
    ctx.fillStyle = '#d9e3ef';
    ctx.fillRect(px + inner + Math.floor(w * 0.38), py + inner, Math.floor(w * 0.24), Math.floor(h * 0.16));
    return;
  }

  ctx.fillStyle = '#8da1b5';
  ctx.fillRect(px + inner, py + inner, w, h);
}

export function getSelectedInspectTarget(game) {
  if (!game.player) return { item: null, slotLabel: null };
  if (game.inventorySection === 'items') {
    const idx = game.inventoryCursorByTab.inventory || 0;
    return { item: game.player.inventory[idx] || null, slotLabel: null };
  }
  const rows = getEquipmentRows(game.player);
  const idx = game.inventoryCursorByTab.equipment || 0;
  const row = rows[idx] || null;
  if (!row) return { item: null, slotLabel: null };
  return { item: row.item || null, slotLabel: formatSlotName(row.slot) };
}

export function getItemInspectLines(game, item, slotLabel = null) {
  if (!item) {
    return slotLabel ? [`Slot: ${slotLabel}`, 'No item equipped.'] : ['No item selected.'];
  }

  const lines = [
    item.name,
    `Type: ${item.type}`,
  ];
  if (item.rarity) lines.push(`Rarity: ${String(item.rarity).toUpperCase()}`);
  if (item.slot) lines.push(`Slot: ${formatSlotName(item.slot)}`);

  const bonuses = Object.entries(item.statBonuses || {})
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => a.localeCompare(b));
  if (bonuses.length > 0) {
    lines.push('Bonuses:');
    for (const [stat, value] of bonuses) {
      const sign = value > 0 ? '+' : '';
      lines.push(`${sign}${value} ${stat}`);
    }
  }

  if (item.skill) {
    lines.push(`Skill: ${item.skill.name}`);
    lines.push(`CD: ${item.skill.cooldown}  Dmg: ${item.skill.damage}`);
    if (item.skill.description) {
      lines.push(...wrapTextLines(item.skill.description, 30));
    }
    if (game.player) {
      const bindings = game.player.skillSlotBindings || [];
      const slotLabels = SKILL_SLOT_KEYS;
      let boundLabel = null;
      for (const [eqSlot, equipped] of Object.entries(game.player.equipment)) {
        if (equipped === item) {
          const bIdx = bindings.indexOf(eqSlot);
          if (bIdx !== -1) boundLabel = slotLabels[bIdx];
          break;
        }
      }
      lines.push(boundLabel ? `Bound to: ${boundLabel}` : 'Q/E/R/F to assign slot');
    }
  }

  if (item.effect) {
    lines.push(`Effect: ${item.effect.replaceAll('_', ' ')}`);
  }

  if (item.description) {
    lines.push(...wrapTextLines(item.description, 30));
  }

  const compareLines = getItemComparisonLines(game, item);
  if (compareLines.length > 0) {
    lines.push('');
    lines.push(...compareLines);
  }

  return lines;
}

export function getItemComparisonLines(game, item) {
  if (!game.player || !item || !item.slot) return [];

  const equipped = game.player.equipment[item.slot] || null;
  const slotName = formatSlotName(item.slot);

  if (!equipped) {
    return [`Compare (${slotName}): slot empty`];
  }

  const lines = [`Compare (${slotName}): ${equipped.name}`];
  const candidateBonuses = item.statBonuses || {};
  const equippedBonuses = equipped.statBonuses || {};
  const statSet = new Set([
    ...Object.keys(candidateBonuses),
    ...Object.keys(equippedBonuses),
  ]);

  if (statSet.size === 0) {
    lines.push('Stats: no bonus changes');
  } else {
    const sortedStats = Array.from(statSet).sort((a, b) => a.localeCompare(b));
    for (const stat of sortedStats) {
      const nextValue = candidateBonuses[stat] || 0;
      const currentValue = equippedBonuses[stat] || 0;
      const delta = nextValue - currentValue;
      const deltaPrefix = delta > 0 ? '+' : '';
      const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
      lines.push(`${stat}: ${deltaPrefix}${delta} (${direction})`);
    }
  }

  const rarityOrder = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
  const candidateRank = rarityOrder[item.rarity] ?? -1;
  const equippedRank = rarityOrder[equipped.rarity] ?? -1;
  if (candidateRank >= 0 && equippedRank >= 0) {
    const rarityDelta = candidateRank - equippedRank;
    if (rarityDelta > 0) {
      lines.push(`Rarity: +${rarityDelta} tier`);
    } else if (rarityDelta < 0) {
      lines.push(`Rarity: ${rarityDelta} tier`);
    } else {
      lines.push('Rarity: same tier');
    }
  }

  const nextSkill = item.skill?.name || null;
  const currentSkill = equipped.skill?.name || null;
  if (nextSkill && !currentSkill) {
    lines.push(`Skill: gain ${nextSkill}`);
  } else if (!nextSkill && currentSkill) {
    lines.push(`Skill: lose ${currentSkill}`);
  } else if (nextSkill && currentSkill && nextSkill !== currentSkill) {
    lines.push(`Skill: ${currentSkill} -> ${nextSkill}`);
  } else if (nextSkill && currentSkill && nextSkill === currentSkill) {
    lines.push(`Skill: keep ${nextSkill}`);
  }

  return lines;
}

export function getStashItemSummaryLines(game, item) {
  if (!item) return [];
  const lines = [];
  const rarityStr = item.rarity ? ` (${String(item.rarity).toUpperCase()})` : '';
  lines.push(`${item.name}${rarityStr}  -  ${item.type || 'item'}`);
  const bonuses = Object.entries(item.statBonuses || {}).filter(([, v]) => v !== 0);
  if (bonuses.length > 0) {
    lines.push(bonuses.map(([s, v]) => `${v > 0 ? '+' : ''}${v} ${s}`).join('  '));
  }
  if (item.skill) {
    lines.push(`Skill: ${item.skill.name}  CD:${item.skill.cooldown}  Dmg:${item.skill.damage}`);
  }
  if (item.effect) {
    lines.push(`Effect: ${item.effect.replaceAll('_', ' ')}`);
  }
  return lines;
}

export function drawCombatVfx(game, nowMs) {
  const ctx = game.ctx;
  const cam = game.camera;

  for (const vfx of game.combatVfx.projectiles) {
    const t = Math.max(0, Math.min(1, (nowMs - vfx.startMs) / vfx.durationMs));
    const px = vfx.fromX + (vfx.toX - vfx.fromX) * t;
    const py = vfx.fromY + (vfx.toY - vfx.fromY) * t;
    const sprite = game.sprites.get(vfx.spriteKey);
    const size = Math.max(6, Math.floor(cam.tileSize * 0.75));
    const { sx, sy } = cam.tileToScreen(px, py);
    const drawX = sx + Math.floor(cam.tileSize / 2) - Math.floor(size / 2);
    const drawY = sy + Math.floor(cam.tileSize / 2) - Math.floor(size / 2);
    if (sprite) {
      // the art points right; turn it to fly tip first, with a short fading trail
      ctx.save();
      ctx.translate(drawX + size / 2, drawY + size / 2);
      ctx.rotate(Math.atan2(vfx.toY - vfx.fromY, vfx.toX - vfx.fromX));
      const streak = vfx.spriteKey === 'arcbolt_projectile' ? '170,220,255' : '255,235,200';
      for (let i = 1; i <= 4; i++) {
        ctx.fillStyle = `rgba(${streak},${0.4 - i * 0.08})`;
        ctx.fillRect(-size / 2 - i * size * 0.3, -Math.ceil(size / 16), Math.ceil(size * 0.3), Math.ceil(size / 8));
      }
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    } else {
      ctx.fillStyle = '#ffd47a';
      ctx.fillRect(drawX, drawY, size, size);
    }
  }

  const savedAlign = ctx.textAlign;
  const savedBaseline = ctx.textBaseline;
  const savedAlpha = ctx.globalAlpha;
  const fontSize = Math.max(10, Math.floor(cam.tileSize * 0.45));
  ctx.font = `${fontSize}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const vfx of game.combatVfx.floatingTexts) {
    const t = Math.max(0, Math.min(1, (nowMs - vfx.startMs) / vfx.durationMs));
    const alpha = 1 - t;
    const rise = t * cam.tileSize * 0.9;
    const { sx, sy } = cam.tileToScreen(vfx.tileX, vfx.tileY);
    const textX = sx + cam.tileSize / 2;
    // stacked texts on the same tile start one line higher each
    const textY = sy + cam.tileSize * 0.2 - rise - (vfx.stackIndex || 0) * (fontSize + 2);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000000';
    ctx.fillText(vfx.text, textX + 1, textY + 1);
    ctx.fillStyle = vfx.color;
    ctx.fillText(vfx.text, textX, textY);
  }

  ctx.globalAlpha = savedAlpha;
  ctx.textAlign = savedAlign;
  ctx.textBaseline = savedBaseline;
}

export function drawInventoryOverlay(game) {
  const ctx = game.ctx;
  const uiScale = Math.max(1, Math.min(1.6, Math.min(game.canvas.width, game.canvas.height) / 900));
  const panelW = Math.min(Math.round(860 * uiScale), game.canvas.width - 40);
  const panelH = Math.min(Math.round(520 * uiScale), game.canvas.height - 40);
  const x = Math.floor((game.canvas.width - panelW) / 2);
  const y = Math.floor((game.canvas.height - panelH) / 2);
  const listW = Math.round(panelW * 0.54);
  const detailX = x + listW + Math.round(14 * uiScale);

  themeShade(ctx, game.canvas.width, game.canvas.height);
  themePanel(ctx, x, y, panelW, panelH);

  // Vertical divider between left column and inspect panel
  ctx.strokeStyle = UI_THEME.frameDim;
  ctx.beginPath();
  ctx.moveTo(x + listW, y + Math.round(40 * uiScale));
  ctx.lineTo(x + listW, y + panelH - Math.round(56 * uiScale));
  ctx.stroke();

  themeTitle(ctx, 'Inventory', x + Math.round(16 * uiScale), y + Math.round(26 * uiScale), Math.round(16 * uiScale));

  // --- Equipment section ---
  const eqLabel = 'Equipment:';
  const eqStartY = y + Math.round(50 * uiScale);
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  ctx.fillText(eqLabel, x + Math.round(20 * uiScale), eqStartY);

  const eqRows = getEquipmentRows(game.player);
  const eqCursor = game.inventoryCursorByTab.equipment || 0;
  const eqLineH = Math.round(19 * uiScale);
  const eqItemStartY = eqStartY + Math.round(16 * uiScale);

  ctx.font = `${Math.round(13 * uiScale)}px monospace`;
  for (let i = 0; i < eqRows.length; i++) {
    const rowY = eqItemStartY + i * eqLineH;
    const selected = game.inventorySection === 'equipment' && i === eqCursor;
    if (selected) {
      themeRow(ctx, x + Math.round(14 * uiScale), rowY - Math.round(13 * uiScale), listW - Math.round(20 * uiScale), Math.round(17 * uiScale), true);
    }

    const row = eqRows[i];
    registerRegion(game, x + Math.round(14 * uiScale), rowY - Math.round(13 * uiScale), listW - Math.round(20 * uiScale), eqLineH, (g) => {
      if (g.inventorySection === 'equipment' && g.inventoryCursorByTab.equipment === i) return { type: 'inventoryConfirm' };
      g.inventorySection = 'equipment';
      g.inventoryCursorByTab.equipment = i;
      if (g.audio) g.audio.uiClick();
      return null;
    });
    const baseX = x + Math.round(20 * uiScale);
    const label = `${formatSlotName(row.slot)}: `;
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.text;
    ctx.fillText(label, baseX, rowY);
    const itemX = baseX + ctx.measureText(label).width;
    if (row.item) {
      ctx.fillStyle = getRarityColor(row.item.rarity, selected ? UI_THEME.text : UI_THEME.text);
      ctx.fillText(truncateLabel(row.item.name, 18), itemX, rowY);
      if (row.item.skill) {
        const bindings = game.player.skillSlotBindings || [];
        const slotLabels = SKILL_SLOT_KEYS;
        for (let si = 0; si < SKILL_SLOT_COUNT; si++) {
          if (bindings[si] === row.slot) {
            const nameEndX = itemX + ctx.measureText(truncateLabel(row.item.name, 18)).width + Math.round(6 * uiScale);
            ctx.fillStyle = UI_THEME.magic;
            ctx.fillText(`[${slotLabels[si]}]`, nameEndX, rowY);
            break;
          }
        }
      }
    } else {
      ctx.fillStyle = UI_THEME.muted;
      ctx.fillText('(empty)', itemX, rowY);
    }
  }

  // --- Divider between equipment and items ---
  const dividerY = eqItemStartY + eqRows.length * eqLineH + Math.round(4 * uiScale);
  ctx.strokeStyle = UI_THEME.frameDim;
  ctx.beginPath();
  ctx.moveTo(x + Math.round(14 * uiScale), dividerY);
  ctx.lineTo(x + listW - Math.round(14 * uiScale), dividerY);
  ctx.stroke();

  // --- Items section ---
  const itemsLabelY = dividerY + Math.round(16 * uiScale);
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  ctx.fillText('Items:', x + Math.round(20 * uiScale), itemsLabelY);

  const capacity = getInventoryCapacity();
  const cols = getInventoryGridColumns();
  const gridRows = Math.ceil(capacity / cols);
  const invCursor = game.inventoryCursorByTab.inventory || 0;
  const gridX = x + Math.round(20 * uiScale);
  const gridY = itemsLabelY + Math.round(12 * uiScale);
  const gridW = listW - Math.round(32 * uiScale);
  const availH = y + panelH - Math.round(56 * uiScale) - gridY;
  const gap = Math.max(4, Math.round(6 * uiScale));
  const cellW = Math.floor((gridW - gap * (cols - 1)) / cols);
  const cellH = Math.floor((availH - gap * (gridRows - 1)) / gridRows);
  const cellSize = Math.max(22, Math.min(cellW, cellH, Math.round(72 * uiScale)));
  const iconSize = Math.max(12, Math.floor(cellSize * 0.42));

  for (let slotIndex = 0; slotIndex < capacity; slotIndex++) {
    const col = slotIndex % cols;
    const row = Math.floor(slotIndex / cols);
    const cellX = gridX + col * (cellSize + gap);
    const cellY = gridY + row * (cellSize + gap);
    const item = game.player.inventory[slotIndex] || null;
    const selected = game.inventorySection === 'items' && slotIndex === invCursor;

    ctx.fillStyle = UI_THEME.well;
    ctx.fillRect(cellX, cellY, cellSize, cellSize);
    registerRegion(game, cellX, cellY, cellSize, cellSize, (g) => {
      if (g.inventorySection === 'items' && g.inventoryCursorByTab.inventory === slotIndex) return item ? { type: 'inventoryConfirm' } : null;
      g.inventorySection = 'items';
      g.inventoryCursorByTab.inventory = slotIndex;
      if (g.audio) g.audio.uiClick();
      return null;
    });
    ctx.strokeStyle = selected ? UI_THEME.amber : UI_THEME.frameDim;
    ctx.lineWidth = selected ? Math.max(2, Math.floor(uiScale * 2)) : 1;
    ctx.strokeRect(cellX, cellY, cellSize, cellSize);

    if (item) {
      const rarityColor = getRarityColor(item.rarity, UI_THEME.frame);
      const savedAlpha = ctx.globalAlpha;
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = rarityColor;
      ctx.fillRect(cellX + 1, cellY + 1, cellSize - 2, cellSize - 2);
      ctx.globalAlpha = savedAlpha;

      const iconX = cellX + Math.floor((cellSize - iconSize) / 2);
      const iconY = cellY + Math.round(6 * uiScale);
      drawInventoryItemIcon(game, ctx, item, iconX, iconY, iconSize);

      ctx.fillStyle = selected ? UI_THEME.text : getRarityColor(item.rarity, UI_THEME.text);
      ctx.font = `${Math.max(8, Math.round(9 * uiScale))}px monospace`;
      const label = truncateLabel(item.name, 12);
      drawFitText(ctx, label, cellX + 3, cellY + cellSize - Math.round(6 * uiScale), cellX + cellSize - 2);
      if ((item.count || 1) > 1) {
        const countLabel = `x${item.count}`;
        ctx.fillStyle = UI_THEME.text;
        ctx.fillText(countLabel, cellX + cellSize - ctx.measureText(countLabel).width - Math.round(4 * uiScale), cellY + Math.round(12 * uiScale));
      }
    }
  }

  // Reset lineWidth
  ctx.lineWidth = 1;

  // --- Inspect panel (right side) ---
  const inspectTarget = getSelectedInspectTarget(game);
  const details = getItemInspectLines(game, inspectTarget.item, inspectTarget.slotLabel);
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(13 * uiScale)}px monospace`;
  ctx.fillText('Inspect', detailX, y + Math.round(50 * uiScale));
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  const detailLineH = Math.round(16 * uiScale);
  const maxDetailRows = Math.max(1, Math.floor((panelH - Math.round(130 * uiScale)) / detailLineH));
  const detailW = x + panelW - detailX - 8;
  let detailRow = 0;
  for (let i = 0; i < details.length && detailRow < maxDetailRows; i++) {
    const isTitle = i === 0;
    if (isTitle && inspectTarget.item) {
      ctx.fillStyle = getRarityColor(inspectTarget.item.rarity, UI_THEME.text);
    } else {
      ctx.fillStyle = isTitle ? UI_THEME.text : UI_THEME.muted;
    }
    const wrapped = details[i] ? wrapTownText(ctx, details[i], detailW) : [''];
    for (const line of wrapped.slice(0, maxDetailRows - detailRow)) {
      ctx.fillText(line, detailX, y + Math.round(72 * uiScale) + detailRow * detailLineH);
      detailRow++;
    }
  }

  // --- Action buttons (inspect column) ---
  const btnH = Math.round(24 * uiScale);
  const btnGap = Math.round(6 * uiScale);
  const btnRowY = y + panelH - Math.round(96 * uiScale);
  const colW = x + panelW - detailX - Math.round(16 * uiScale);
  const isEquipmentSel = game.inventorySection === 'equipment';
  const selItem = inspectTarget.item;
  const primaryLabel = isEquipmentSel ? 'Unequip' : (selItem?.slot ? 'Equip' : 'Use/Equip');
  const actions = [
    [primaryLabel, { type: 'inventoryConfirm' }, { dim: !selItem }],
    ['Drop', { type: 'inventoryDrop' }, { dim: !selItem }],
    ['Belt', { type: 'inventoryBelt' }, { dim: !(selItem && selItem.type === 'consumable') }],
    ['Close', { type: 'close' }, {}],
  ];
  // narrow columns (phones) get two rows of two buttons
  const perRow = colW < Math.round(260 * uiScale) ? 2 : 4;
  const bw = Math.floor((colW - btnGap * (perRow - 1)) / perRow);
  const firstRowY = perRow === 2 ? btnRowY - btnH - btnGap : btnRowY;
  actions.forEach(([label, action, opts], i) => {
    const col = i % perRow;
    const row = Math.floor(i / perRow);
    drawButton(game, detailX + col * (bw + btnGap), firstRowY + row * (btnH + btnGap), bw, btnH, label, action, opts);
  });
  if (isEquipmentSel && selItem?.skill) {
    const slotRowY = firstRowY - btnH - btnGap * 2;
    ctx.fillStyle = UI_THEME.muted;
    ctx.font = `${Math.round(10 * uiScale)}px monospace`;
    ctx.fillText('Bind to slot:', detailX, slotRowY - Math.round(4 * uiScale));
    const sw = Math.floor((colW - btnGap * (SKILL_SLOT_COUNT - 1)) / SKILL_SLOT_COUNT);
    for (let si = 0; si < SKILL_SLOT_COUNT; si++) {
      const active = game.player.skillSlotBindings?.[si] === eqRows[game.inventoryCursorByTab.equipment || 0]?.slot;
      drawButton(game, detailX + si * (sw + btnGap), slotRowY, sw, btnH, SKILL_SLOT_KEYS[si], { type: 'skill', slot: si }, { active });
    }
  }

  // --- Control hints (wide panels only; phones use the buttons) ---
  if (panelW >= Math.round(600 * uiScale)) {
    ctx.fillStyle = UI_THEME.muted;
    ctx.font = `${Math.round(11 * uiScale)}px monospace`;
    ctx.fillText(
      'Arrows: navigate  Z/Enter: equip/unequip  X: drop  U: unequip',
      x + Math.round(16 * uiScale),
      y + panelH - Math.round(36 * uiScale)
    );
    ctx.fillText(
      '1-4: belt  Q/E/R/F: skill slot  C: auto belt  Tab/I/ESC: close',
      x + Math.round(16 * uiScale),
      y + panelH - Math.round(18 * uiScale)
    );
  }
}

export function drawStatsOverlay(game) {
  if (!game.player) return;
  const ctx = game.ctx;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(game.canvas.width, game.canvas.height) / 900));
  const panelW = Math.min(Math.round(520 * uiScale), game.canvas.width - 40);
  const panelH = Math.min(Math.round(420 * uiScale), game.canvas.height - 40);
  const x = Math.floor((game.canvas.width - panelW) / 2);
  const y = Math.floor((game.canvas.height - panelH) / 2);

  const totalStats = getEntityStatsWithEquipment(game.player);
  const equippedBonuses = getEquippedStats(game.player);

  themeShade(ctx, game.canvas.width, game.canvas.height);
  themePanel(ctx, x, y, panelW, panelH);
  themeTitle(ctx, 'Character Stats', x + Math.round(16 * uiScale), y + Math.round(28 * uiScale), Math.round(16 * uiScale));

  ctx.font = `${Math.round(13 * uiScale)}px monospace`;
  ctx.fillStyle = UI_THEME.text;
  ctx.fillText(`Class: ${getClassLabel(game.player.playerClass)} Lv${game.player.level || 1}`, x + Math.round(16 * uiScale), y + Math.round(58 * uiScale));
  ctx.fillText(`HP: ${game.player.hp}/${game.player.maxHp}`, x + Math.round(16 * uiScale), y + Math.round(78 * uiScale));
  ctx.fillText(`Floor: ${game.floorNumber}`, x + Math.round(180 * uiScale), y + Math.round(58 * uiScale));
  ctx.fillText(`Essence: ${game.player.gold}`, x + Math.round(180 * uiScale), y + Math.round(78 * uiScale));
  drawFitText(ctx, `Natural Regen: ${getRegenAmount(game.player)} HP every ${getNaturalRegenInterval(game.player)} turns`, x + Math.round(16 * uiScale), y + Math.round(98 * uiScale), x + panelW - 8);

  const classDef = PLAYER_CLASSES[game.player.playerClass];
  const affinitySet = classDef ? classDef.affinityStats : [];
  ctx.fillStyle = UI_THEME.magic;
  ctx.fillText(`Affinity: ${affinitySet.join(', ')} (full scaling)`, x + Math.round(16 * uiScale), y + Math.round(118 * uiScale));

  const narrowStats = panelW < Math.round(420 * uiScale);
  const baseColX = x + Math.round((narrowStats ? 140 : 190) * uiScale);
  const descColX = x + Math.round((narrowStats ? 204 : 260) * uiScale);
  const statStartY = y + Math.round(140 * uiScale);
  const rowH = Math.round(20 * uiScale);
  for (let i = 0; i < STAT_NAMES.length; i++) {
    const stat = STAT_NAMES[i];
    const total = totalStats[stat] || 0;
    const base = game.player.stats[stat] || 0;
    const bonus = equippedBonuses[stat] || 0;
    const isAffinity = affinitySet.includes(stat);
    const bonusText = bonus === 0 ? '' : ` (${bonus > 0 ? '+' : ''}${bonus} gear)`;
    ctx.fillStyle = isAffinity ? UI_THEME.magic : UI_THEME.text;
    ctx.fillText(`${stat}: ${total}${bonusText}`, x + Math.round(16 * uiScale), statStartY + i * rowH);
    ctx.fillStyle = UI_THEME.muted;
    ctx.fillText(`Base ${base}`, baseColX, statStartY + i * rowH);
    ctx.fillStyle = UI_THEME.muted;
    drawFitText(ctx, STAT_DESCRIPTIONS[stat] || '', descColX, statStartY + i * rowH, x + panelW - 4);
  }

  const skillStartY = statStartY + STAT_NAMES.length * rowH + Math.round(14 * uiScale);
  ctx.fillStyle = UI_THEME.amber;
  ctx.fillText('Active Skills:', x + Math.round(16 * uiScale), skillStartY);
  const skills = game.player.activeSkills || [];
  const slotLabels = SKILL_SLOT_KEYS;
  let drawnCount = 0;
  for (let i = 0; i < Math.min(SKILL_SLOT_COUNT, skills.length); i++) {
    const skill = skills[i];
    if (!skill) continue;
    ctx.fillStyle = UI_THEME.text;
    drawFitText(ctx, `${slotLabels[i]}. ${skill.name} (CD ${skill.currentCooldown}/${skill.cooldown})`, x + Math.round(28 * uiScale), skillStartY + Math.round((drawnCount + 1) * 18 * uiScale), x + panelW - 8);
    drawnCount++;
  }
  if (drawnCount === 0) {
    ctx.fillStyle = UI_THEME.muted;
    wrapTownText(ctx, 'No active skills. Gear with skills and skill tree actives fill Q/E/R/F.', panelW - Math.round(40 * uiScale))
      .forEach((line, i) => ctx.fillText(line, x + Math.round(28 * uiScale), skillStartY + Math.round((i + 1) * 18 * uiScale)));
  }

  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  ctx.fillText('P or ESC: close', x + Math.round(16 * uiScale), y + panelH - Math.round(18 * uiScale));
  registerRegion(game, 0, 0, game.canvas.width, game.canvas.height, { type: 'close' });
  drawButton(game, x + panelW - Math.round(76 * uiScale), y + panelH - Math.round(34 * uiScale), Math.round(60 * uiScale), Math.round(24 * uiScale), 'Close', { type: 'close' });
}

export function drawMapOverlay(game) {
  if (!game.map || !game.player) return;
  const ctx = game.ctx;
  const map = game.map;
  const cw = game.canvas.width;
  const ch = game.canvas.height;

  themeShade(ctx, cw, ch, 'rgba(8, 5, 3, 0.86)');

  // Compute pixel size per tile to fit map in the available space
  const pad = 40;
  const maxW = cw - pad * 2;
  const maxH = ch - pad * 2 - 30; // room for title + hint
  const tilePixel = Math.max(1, Math.min(Math.floor(maxW / map.width), Math.floor(maxH / map.height)));
  const mapPixelW = map.width * tilePixel;
  const mapPixelH = map.height * tilePixel;
  const ox = Math.floor((cw - mapPixelW) / 2);
  const oy = Math.floor((ch - mapPixelH) / 2) + 10;

  const uiScale = Math.max(1, Math.min(1.5, Math.min(cw, ch) / 900));
  themeFrame(ctx, ox - 8, oy - 30, mapPixelW + 16, mapPixelH + 56, MAP_COLORS.back, UI_THEME.frame);
  themeTitle(ctx, 'Dungeon Map', ox, oy - 8, Math.round(14 * uiScale));

  // legend beside the title
  let legendX = ox + mapPixelW;
  ctx.font = `${Math.round(10 * uiScale)}px monospace`;
  for (const [label, key] of [['Stairs', 'stairs'], ['Item', 'item'], ['Foe', 'enemy'], ['You', 'player']]) {
    legendX -= ctx.measureText(label).width;
    ctx.fillStyle = UI_THEME.muted;
    ctx.fillText(label, legendX, oy - 8);
    legendX -= 12;
    ctx.fillStyle = MAP_COLORS[key];
    ctx.fillRect(legendX, oy - 16, 8, 8);
    legendX -= 8;
  }

  // Draw tiles
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      const px = ox + tx * tilePixel;
      const py = oy + ty * tilePixel;

      if (!map.isExplored(tx, ty)) {
        // Unexplored = dark
        continue;
      }

      const tile = map.getTile(tx, ty);
      const visible = map.isVisible(tx, ty);

      const name = tile === TILE.WALL ? 'wall' : tile === TILE.CORRIDOR ? 'corridor'
        : tile === TILE.DOOR ? 'door' : tile === TILE.DOOR_OPEN ? 'doorOpen' : tile === TILE.WATER ? 'water' : tile === TILE.TRAP ? 'trap'
          : tile === TILE.STAIRS_DOWN ? 'stairs' : 'floor';
      ctx.fillStyle = MAP_COLORS[visible ? name : `${name}Dim`];
      ctx.fillRect(px, py, tilePixel, tilePixel);
    }
  }

  // markers stay at least 4px so they read on a phone
  const size = Math.max(4, tilePixel);
  const mark = (pos, color) => {
    const px = ox + pos.x * tilePixel - Math.floor((size - tilePixel) / 2);
    const py = oy + pos.y * tilePixel - Math.floor((size - tilePixel) / 2);
    ctx.fillStyle = UI_THEME.outline;
    ctx.fillRect(px - 1, py - 1, size + 2, size + 2);
    ctx.fillStyle = color;
    ctx.fillRect(px, py, size, size);
  };
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      if (map.isExplored(tx, ty) && map.getTile(tx, ty) === TILE.STAIRS_DOWN) mark({ x: tx, y: ty }, MAP_COLORS.stairs);
    }
  }
  for (const item of map.items) {
    if (map.isVisible(item.position.x, item.position.y)) mark(item.position, MAP_COLORS.item);
  }
  for (const entity of map.entities) {
    if (entity.type !== 'enemy' || !entity.isAlive()) continue;
    if (map.isVisible(entity.position.x, entity.position.y)) mark(entity.position, entity.isBoss ? MAP_COLORS.boss : MAP_COLORS.enemy);
  }
  mark(game.player.position, MAP_COLORS.player);

  // Hint
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  drawFitText(ctx, 'M or ESC: close (or tap anywhere)', ox, oy + mapPixelH + Math.round(16 * uiScale), cw - 4);
  registerRegion(game, 0, 0, cw, ch, { type: 'close' });
}

export function drawStartMenu(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.6, Math.min(w, h) / 900));
  const classKey = game.selectedClass;
  const classDef = PLAYER_CLASSES[classKey];

  const panelW = Math.min(Math.round(720 * uiScale), w - 50);
  const panelH = Math.min(panelW < Math.round(560 * uiScale) ? Math.round(600 * uiScale) : Math.round(460 * uiScale), h - 50);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  drawMenuBackdrop(ctx, w, h, y);
  themeFrame(ctx, x, y, panelW, panelH, 'rgba(31, 23, 16, 0.93)', UI_THEME.frame);

  const titleSize = Math.round(46 * uiScale);
  const titleX = x + Math.round(26 * uiScale);
  const titleY = y + Math.round(68 * uiScale);
  themeTitle(ctx, 'DIEGEIST', titleX, titleY + 3, titleSize, '#9c6a24');
  themeTitle(ctx, 'DIEGEIST', titleX, titleY, titleSize);
  const titleW = ctx.measureText('DIEGEIST').width;
  ctx.fillStyle = UI_THEME.frame;
  ctx.fillRect(titleX, titleY + 12, titleW, 2);
  ctx.fillStyle = UI_THEME.amber;
  ctx.fillRect(Math.round(titleX + titleW / 2) - 3, titleY + 10, 6, 6);

  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  drawFitText(ctx, panelW < Math.round(560 * uiScale) ? 'Pick a class, then Enter Town.' : 'Select class with arrows, then press Enter to begin.', titleX, y + Math.round(104 * uiScale), x + panelW - 8);

  const hasSave = hasSavedRun();
  const baseY = y + Math.round(146 * uiScale);
  // cards shrink on short screens so they clear the essence line
  const stacked = panelW < Math.round(560 * uiScale);
  const rows = game.classOrder.length + (hasSave ? 1 : 0);
  // when the stats sit under the cards, both have to fit above it
  const spare = stacked ? (panelH - Math.round(370 * uiScale)) / rows : Infinity;
  const rowH = Math.max(24, Math.floor(Math.min((panelH < 400 * uiScale ? 34 : 40) * uiScale, spare)));
  const cardX = x + Math.round(24 * uiScale);
  const cardW = Math.round(250 * uiScale);
  const top = baseY - Math.round(19 * uiScale);
  const card = (menuIdx, label, color, heroKey, action) => {
    const selected = menuIdx === game.startMenuIndex;
    const cardY = top + menuIdx * rowH;
    registerRegion(game, cardX, cardY, cardW, rowH, action);
    themeRow(ctx, cardX, cardY, cardW, rowH - 4, selected);
    const hero = heroKey && game.sprites?.get(heroKey);
    if (hero) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(hero, cardX + 6, cardY + 2, rowH - 8, rowH - 8);
    }
    ctx.fillStyle = selected ? UI_THEME.text : color;
    ctx.font = `${selected ? 'bold ' : ''}${Math.round(18 * uiScale)}px monospace`;
    ctx.fillText(label, cardX + (heroKey ? rowH + 8 : Math.round(10 * uiScale)), cardY + Math.round((rowH - 4) / 2 + 6 * uiScale));
  };
  let rowIndex = 0;

  // Continue Run option (if saved run exists)
  if (hasSave) {
    card(0, 'Continue Run', UI_THEME.magic, null, rowSelectAction('startMenuIndex', 0));
    rowIndex = 1;
  }

  for (let i = 0; i < game.classOrder.length; i++) {
    const key = game.classOrder[i];
    const menuIdx = i + rowIndex;
    card(menuIdx, getClassLabel(key), UI_THEME.muted, `player_${key}`,
      rowSelectAction('startMenuIndex', menuIdx, { type: 'inventoryConfirm' }, (g) => { g.selectedClass = key; }));
  }

  const statX = stacked ? x + Math.round(26 * uiScale) : x + Math.round(320 * uiScale);
  const statY = stacked ? baseY + (game.classOrder.length + rowIndex) * rowH + Math.round(4 * uiScale) : y + Math.round(132 * uiScale);
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(16 * uiScale)}px monospace`;
  ctx.fillText(`${classDef.name}`, statX, statY);
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  drawFitText(ctx, classDef.description || '', statX, statY + Math.round(18 * uiScale), x + panelW - 8);
  ctx.fillStyle = UI_THEME.magic;
  ctx.fillText(`Affinity: ${classDef.affinity || ''}`, statX, statY + Math.round(34 * uiScale));

  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  const statStartY = statY + Math.round(56 * uiScale);
  for (let i = 0; i < STAT_NAMES.length; i++) {
    const stat = STAT_NAMES[i];
    const isAffinity = classDef.affinityStats.includes(stat);
    const rowY = statStartY + i * Math.round(17 * uiScale);
    ctx.fillStyle = isAffinity ? UI_THEME.magic : UI_THEME.text;
    ctx.fillText(`${stat}: ${classDef.baseStats[stat]}`, statX, rowY);
    ctx.fillStyle = UI_THEME.muted;
    drawFitText(ctx, STAT_DESCRIPTIONS[stat] || '', statX + Math.round(60 * uiScale), rowY, x + panelW - 8);
  }
  ctx.fillStyle = UI_THEME.text;
  ctx.fillText(`HP: ${classDef.baseHp}`, statX, statStartY + STAT_NAMES.length * Math.round(17 * uiScale));

  const essence = game.saveData?.currency || 0;
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  ctx.fillText(`Stored Essence: ${essence}`, x + Math.round(26 * uiScale), y + panelH - Math.round(46 * uiScale));
  ctx.fillStyle = UI_THEME.muted;
  const startLabel = hasSave && game.startMenuIndex === 0 ? 'Continue' : 'Enter Town';
  // a second way to town only matters when the first button is Continue
  const townToo = startLabel === 'Continue';
  const roomForHints = panelW >= Math.round(520 * uiScale);
  if (!townToo || roomForHints) ctx.fillText(`Enter/Z: ${startLabel}`, x + Math.round(26 * uiScale), y + panelH - Math.round(22 * uiScale));
  if (townToo && roomForHints) ctx.fillText('H: Town', x + Math.round(210 * uiScale), y + panelH - Math.round(22 * uiScale));
  const sbW = Math.round(120 * uiScale);
  const sbH = Math.round(30 * uiScale);
  if (townToo) drawButton(game, x + panelW - sbW * 2 - Math.round(36 * uiScale), y + panelH - sbH - Math.round(16 * uiScale), sbW, sbH, 'Town', { type: 'hub' });
  drawButton(game, x + panelW - sbW - Math.round(24 * uiScale), y + panelH - sbH - Math.round(16 * uiScale), sbW, sbH, startLabel, { type: 'inventoryConfirm' }, { active: true });
}

export function drawDeathSplash(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.6, Math.min(w, h) / 900));

  ctx.fillStyle = 'rgba(75, 10, 10, 0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8, 5, 3, 0.6)';
  ctx.fillRect(0, 0, w, h);

  const titleSize = Math.round(58 * uiScale);
  ctx.font = `bold ${titleSize}px monospace`;
  themeTitle(ctx, 'YOU DIED', Math.round((w - ctx.measureText('YOU DIED').width) / 2), Math.round(h * 0.45), titleSize, '#e0604a');

  ctx.fillStyle = UI_THEME.text;
  ctx.font = `${Math.round(15 * uiScale)}px monospace`;
  const cause = describeRunCause(game.runSummary?.causeOfDeath) || 'The dark took you';
  let y = Math.round(h * 0.45) + Math.round(40 * uiScale);
  const center = (text) => {
    for (const line of wrapTownText(ctx, text, w - 24)) {
      ctx.fillText(line, Math.round((w - ctx.measureText(line).width) / 2), y);
      y += Math.round(20 * uiScale);
    }
  };
  center(cause);
  const lost = describeLostFollowers(game.runSummary?.lost);
  if (lost) {
    ctx.fillStyle = UI_THEME.unmet;
    center(lost);
  }
  if (game.deathSplashFrames >= 25) {
    ctx.fillStyle = UI_THEME.amber;
    y += Math.round(18 * uiScale);
    center('Press Enter or tap to continue');
  }
  registerRegion(game, 0, 0, w, h, { type: 'inventoryConfirm' });
}

export function drawDeathSaveChoice(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(440 * uiScale), w - 40);
  const panelH = Math.min(Math.round(230 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);
  themeTitle(ctx, 'Death Save', x + Math.round(20 * uiScale), y + Math.round(38 * uiScale), Math.round(22 * uiScale));

  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  wrapTownText(ctx, 'Death halves your material haul. Choose what to protect:', panelW - Math.round(28 * uiScale))
    .forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round((54 + i * 11) * uiScale)));

  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(13 * uiScale)}px monospace`;
  ctx.fillText('Choose one to keep:', x + Math.round(20 * uiScale), y + Math.round(84 * uiScale));

  const options = ['Keep 1 item (materials halved)', 'Keep all materials (lose all items)'];
  for (let i = 0; i < options.length; i++) {
    const selected = i === game.deathSaveIndex;
    registerRegion(game, x + Math.round(18 * uiScale), y + Math.round(96 * uiScale) + i * Math.round(36 * uiScale), panelW - Math.round(36 * uiScale), Math.round(32 * uiScale), rowConfirmAction('deathSaveIndex', i));
    themeRow(ctx, x + Math.round(18 * uiScale), y + Math.round(96 * uiScale) + i * Math.round(36 * uiScale), panelW - Math.round(36 * uiScale), Math.round(30 * uiScale), selected);
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.muted;
    ctx.font = `${Math.round(14 * uiScale)}px monospace`;
    drawFitText(ctx, options[i], x + Math.round(28 * uiScale), y + Math.round(116 * uiScale) + i * Math.round(36 * uiScale), x + panelW - Math.round(22 * uiScale));
  }
}

export function drawPostDeathMenu(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(520 * uiScale), w - 40);
  const lost = describeLostFollowers(game.runSummary?.lost);
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  const lostLines = lost ? wrapTownText(ctx, lost, panelW - Math.round(40 * uiScale)) : [];
  const lostH = lostLines.length * Math.round(18 * uiScale);
  // the material line wraps on narrow screens
  const matParts = Object.entries({ timber: 'Timber', stone: 'Stone', iron: 'Iron', crystal: 'Crystal', aether: 'Aether' })
    .filter(([key]) => game.rawRunMaterials?.[key] > 0)
    .map(([key, label]) => `${label}:${game.committedMaterials?.[key] || 0}/${game.rawRunMaterials[key]}`);
  const matLines = matParts.length ? wrapTownText(ctx, `Materials: ${matParts.join(' ')}`, panelW - Math.round(40 * uiScale)) : [];
  const matExtra = Math.max(0, matLines.length - 1) * Math.round(18 * uiScale);
  const panelH = Math.min(Math.round(360 * uiScale) + lostH + matExtra + (matLines.length ? Math.round(24 * uiScale) : 0), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);
  themeTitle(ctx, 'Run Summary', x + Math.round(20 * uiScale), y + Math.round(44 * uiScale), Math.round(28 * uiScale));

  ctx.fillStyle = UI_THEME.text;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  ctx.fillText(`Class: ${getClassLabel(game.runSummary?.classKey || game.selectedClass)}`, x + Math.round(20 * uiScale), y + Math.round(78 * uiScale));
  ctx.fillText(`Floors Reached: ${game.runSummary?.floorsReached || 1}`, x + Math.round(20 * uiScale), y + Math.round(100 * uiScale));
  ctx.fillText(`Enemies Killed: ${game.runSummary?.enemiesKilled || 0}`, x + Math.round(20 * uiScale), y + Math.round(122 * uiScale));
  ctx.fillText(`Essence Earned: ${game.runSummary?.currencyEarned || 0}`, x + Math.round(20 * uiScale), y + Math.round(144 * uiScale));

  // Material summary
  let matOffset = 0;
  if (matLines.length) {
    matLines.forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round(166 * uiScale) + i * Math.round(18 * uiScale)));
    ctx.fillStyle = UI_THEME.unmet;
    ctx.fillText('(50% kept on death)', x + Math.round(20 * uiScale), y + Math.round(184 * uiScale) + matExtra);
    matOffset = Math.round(48 * uiScale) + matExtra;
  }

  ctx.fillStyle = UI_THEME.unmet;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  lostLines.forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round(188 * uiScale) + matOffset + i * Math.round(18 * uiScale)));
  matOffset += lostH;

  const options = ['Retry', 'Town', 'Main Menu'];
  // short screens pack the choices tighter so all three stay inside the panel
  const optTop = y + Math.round(186 * uiScale) + matOffset;
  const step = Math.min(Math.round(36 * uiScale), Math.floor((y + panelH - 4 - optTop) / options.length));
  for (let i = 0; i < options.length; i++) {
    const selected = i === game.postDeathMenuIndex;
    registerRegion(game, x + Math.round(18 * uiScale), optTop + i * step, Math.round(170 * uiScale), step - 2, rowConfirmAction('postDeathMenuIndex', i));
    themeRow(ctx, x + Math.round(18 * uiScale), optTop + i * step, Math.round(170 * uiScale), step - 4, selected);
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.muted;
    ctx.font = `${Math.round(18 * uiScale)}px monospace`;
    ctx.fillText(options[i], x + Math.round(28 * uiScale), optTop + i * step + Math.round(step / 2 + 4 * uiScale));
  }
  if (game.startRunConfirmPending) {
    ctx.fillStyle = UI_THEME.unmet;
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    const warnX = x + Math.round(200 * uiScale);
    wrapTownText(ctx, game.hubNotice, x + panelW - Math.round(12 * uiScale) - warnX)
      .forEach((line, i) => ctx.fillText(line, warnX, optTop + Math.round((14 + i * 15) * uiScale)));
  }

  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  if (optTop + options.length * step <= y + panelH - Math.round(34 * uiScale)) ctx.fillText('Up/Down: Select  Enter/Z: Confirm', x + Math.round(20 * uiScale), y + panelH - Math.round(20 * uiScale));
}

export function drawVictoryScreen(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(620 * uiScale), w - 40);
  const panelH = Math.min(Math.round(360 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  themeShade(ctx, w, h, UI_THEME.night);
  themeFrame(ctx, x, y, panelW, panelH, UI_THEME.panel, UI_THEME.amber);
  themeTitle(ctx, 'VICTORY', x + Math.round(20 * uiScale), y + Math.round(48 * uiScale), Math.round(34 * uiScale));

  ctx.fillStyle = UI_THEME.text;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  wrapTownText(ctx, 'The Void Tyrant is slain. Diegeist is conquered.', panelW - Math.round(32 * uiScale))
    .forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round((78 + i * 15) * uiScale)));
  ctx.fillText(`Class: ${getClassLabel(game.runSummary?.classKey || game.selectedClass)}`, x + Math.round(20 * uiScale), y + Math.round(112 * uiScale));
  ctx.fillText(`Floors Reached: ${game.runSummary?.floorsReached || game.floorNumber}`, x + Math.round(20 * uiScale), y + Math.round(134 * uiScale));
  ctx.fillText(`Enemies Killed: ${game.runSummary?.enemiesKilled || 0}`, x + Math.round(20 * uiScale), y + Math.round(156 * uiScale));
  ctx.fillText(`Essence Earned: ${game.runSummary?.currencyEarned || 0}`, x + Math.round(20 * uiScale), y + Math.round(178 * uiScale));

  // Material summary (100% kept on victory)
  if (game.rawRunMaterials) {
    const matNames = { timber: 'Timber', stone: 'Stone', iron: 'Iron', crystal: 'Crystal', aether: 'Aether' };
    let matLine = 'Materials: ';
    let hasMats = false;
    for (const [key, label] of Object.entries(matNames)) {
      const val = game.rawRunMaterials[key] || 0;
      if (val > 0) {
        matLine += `${label}:${val} `;
        hasMats = true;
      }
    }
    if (hasMats) {
      const lines = wrapTownText(ctx, matLine.trim(), panelW - Math.round(40 * uiScale));
      lines.forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round((200 + i * 18) * uiScale)));
      ctx.fillStyle = UI_THEME.met;
      ctx.fillText('(100% kept on victory)', x + Math.round(20 * uiScale), y + Math.round((200 + lines.length * 18) * uiScale));
    }
  }

  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  drawFitText(ctx, 'Press Enter to return to town', x + Math.round(20 * uiScale), y + panelH - Math.round(20 * uiScale), x + panelW - Math.round(114 * uiScale));
  registerRegion(game, 0, 0, w, h, { type: 'inventoryConfirm' });
  drawButton(game, x + panelW - Math.round(108 * uiScale), y + panelH - Math.round(44 * uiScale), Math.round(88 * uiScale), Math.round(26 * uiScale), 'Town', { type: 'inventoryConfirm' }, { active: true });
}

export function drawHubShop(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(760 * uiScale), w - 40);
  const panelH = Math.min(Math.round(450 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);
  themeTitle(ctx, 'Hub Shop', x + Math.round(20 * uiScale), y + Math.round(42 * uiScale), Math.round(28 * uiScale));
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  ctx.fillText(`Essence: ${game.saveData?.currency || 0}`, x + Math.round(20 * uiScale), y + Math.round(68 * uiScale));

  // Material totals
  const mats = game.saveData?.materials || {};
  ctx.font = `bold ${Math.round(12 * uiScale)}px monospace`;
  let shopMatX = x + Math.round(20 * uiScale);
  const shopMatY = y + Math.round(88 * uiScale);
  for (const key of ['timber', 'stone', 'iron', 'crystal', 'aether']) {
    const label = `${mats[key] || 0}`;
    themeIcon(ctx, key, shopMatX, shopMatY - 10);
    ctx.fillStyle = UI_THEME.text;
    ctx.fillText(label, shopMatX + 16, shopMatY);
    shopMatX += 16 + ctx.measureText(label).width + Math.round(12 * uiScale);
  }

  const startY = y + Math.round(110 * uiScale);
  const lineH = Math.round(32 * uiScale);
  const shopBottomY = y + panelH - Math.round(56 * uiScale);
  const shopMaxVisible = Math.max(1, Math.floor((shopBottomY - startY) / lineH));
  const shopSv = getScrollView(game.hubShopCursor, game.hubShopScrollOffset, game.hubShop.items.length, shopMaxVisible);
  game.hubShopScrollOffset = shopSv.scrollOffset;

  for (let i = shopSv.startIdx; i < shopSv.endIdx; i++) {
    const row = i - shopSv.startIdx;
    const item = game.hubShop.items[i];
    const selected = i === game.hubShopCursor;
    registerRegion(game, x + Math.round(18 * uiScale), startY - Math.round(18 * uiScale) + row * lineH, panelW - Math.round(36 * uiScale), lineH, rowSelectAction('hubShopCursor', i));
    themeRow(ctx, x + Math.round(18 * uiScale), startY - Math.round(18 * uiScale) + row * lineH, panelW - Math.round(36 * uiScale), Math.round(28 * uiScale), selected);
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.text;
    ctx.font = `${Math.round(15 * uiScale)}px monospace`;
    // phones show only the price, so it never runs into the name
    const roomy = panelW >= Math.round(560 * uiScale);
    const costX = roomy ? x + Math.round(320 * uiScale) : x + panelW - Math.round(96 * uiScale);
    drawFitText(ctx, item.name, x + Math.round(28 * uiScale), startY + row * lineH, costX - 6);
    ctx.fillStyle = UI_THEME.muted;
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    drawFitText(ctx, roomy ? `${item.category}  |  cost ${item.cost}` : `cost ${item.cost}`, costX, startY + row * lineH, x + panelW - 22);
  }
  drawScrollIndicators(ctx, x + Math.round(28 * uiScale),
    startY - Math.round(28 * uiScale), shopBottomY,
    shopSv.showUpArrow, shopSv.showDownArrow, uiScale);
  if (game.hubShop.items.length === 0) {
    ctx.fillStyle = UI_THEME.muted;
    drawFitText(ctx, 'No items available. Return to hub and refresh later.', x + Math.round(24 * uiScale), startY, x + panelW - 8);
  }
  if (game.hubNotice) {
    ctx.fillStyle = UI_THEME.amber;
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    drawFitText(ctx, game.hubNotice, x + Math.round(20 * uiScale), y + panelH - Math.round(48 * uiScale), x + panelW - 8);
  }
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  if (panelW >= Math.round(520 * uiScale)) ctx.fillText('Up/Down: Select  Enter/Z: Buy  ESC: Back', x + Math.round(20 * uiScale), y + panelH - Math.round(20 * uiScale));
  drawButton(game, x + panelW - Math.round(150 * uiScale), y + panelH - Math.round(34 * uiScale), Math.round(64 * uiScale), Math.round(24 * uiScale), 'Buy', { type: 'inventoryConfirm' }, { active: true });
  drawButton(game, x + panelW - Math.round(78 * uiScale), y + panelH - Math.round(34 * uiScale), Math.round(64 * uiScale), Math.round(24 * uiScale), 'Back', { type: 'close' });
}

export function drawHubStash(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(860 * uiScale), w - 40);
  const panelH = Math.min(Math.round(520 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);
  const paneW = Math.floor((panelW - Math.round(56 * uiScale)) / 2);
  const leftX = x + Math.round(20 * uiScale);
  const rightX = leftX + paneW + Math.round(16 * uiScale);
  const paneTop = y + Math.round(78 * uiScale);
  const paneHeight = panelH - Math.round(190 * uiScale);
  const startY = paneTop + Math.round(38 * uiScale);
  const lineH = Math.round(24 * uiScale);
  const maxVisible = Math.max(1, Math.floor((paneHeight - Math.round(30 * uiScale)) / lineH));

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);
  themeTitle(ctx, 'Stash', x + Math.round(20 * uiScale), y + Math.round(42 * uiScale), Math.round(28 * uiScale));
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  wrapTownText(ctx, 'Left pane: persistent stash  |  Right pane: last run items', panelW - Math.round(28 * uiScale))
    .forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), y + Math.round((60 + i * 13) * uiScale)));

  for (const [pane, paneX] of [['stash', leftX], ['run', rightX]]) {
    const active = game.hubStashPane === pane;
    themeFrame(ctx, paneX, paneTop, paneW, paneHeight, UI_THEME.well, active ? UI_THEME.amber : UI_THEME.frameDim);
    themeTab(ctx, paneX + 2, paneTop + 2, paneW - 4, Math.round(20 * uiScale), active);
  }

  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;
  ctx.fillText(`Stash (${game.saveData.stash.length})`, leftX + Math.round(8 * uiScale), paneTop + Math.round(17 * uiScale));
  ctx.fillText(`Run Items (${game.hubRunCarryover.length})`, rightX + Math.round(8 * uiScale), paneTop + Math.round(17 * uiScale));

  // Scroll views for both panes
  const queuedCount = game.saveData.pendingLoadout.length;
  const stashItems = getStashPaneItems({ hubStashPane: 'stash', saveData: game.saveData });
  const stashSv = getScrollView(game.hubStashCursor, game.hubStashScrollOffset, stashItems.length, maxVisible);
  game.hubStashScrollOffset = stashSv.scrollOffset;
  const runSv = getScrollView(game.hubRunItemsCursor, game.hubRunScrollOffset, game.hubRunCarryover.length, maxVisible);
  game.hubRunScrollOffset = runSv.scrollOffset;

  // Draw left pane (persistent stash) with scrolling
  for (let i = stashSv.startIdx; i < stashSv.endIdx; i++) {
    const row = i - stashSv.startIdx;
    const selected = game.hubStashPane === 'stash' && i === game.hubStashCursor;
    registerRegion(game, leftX + Math.round(6 * uiScale), startY - Math.round(16 * uiScale) + row * lineH, paneW - Math.round(12 * uiScale), lineH, (g) => {
      if (g.hubStashPane === 'stash' && g.hubStashCursor === i) return { type: 'inventoryConfirm' };
      g.hubStashPane = 'stash';
      g.hubStashCursor = i;
      if (g.audio) g.audio.uiClick();
      return null;
    });
    if (selected) {
      themeRow(ctx, leftX + Math.round(6 * uiScale), startY - Math.round(16 * uiScale) + row * lineH, paneW - Math.round(12 * uiScale), Math.round(22 * uiScale), true);
    }
    ctx.fillStyle = selected ? UI_THEME.text : getRarityColor(stashItems[i].rarity, UI_THEME.text);
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    drawFitText(ctx, `${i < queuedCount ? '> ' : ''}${truncateLabel(stashItems[i].name, 24)}`, leftX + Math.round(10 * uiScale), startY + row * lineH, leftX + paneW - 4);
  }
  drawScrollIndicators(ctx, leftX + Math.round(8 * uiScale),
    paneTop + Math.round(28 * uiScale), paneTop + paneHeight - Math.round(6 * uiScale),
    stashSv.showUpArrow, stashSv.showDownArrow, uiScale);

  // Draw right pane (run items) with scrolling
  for (let i = runSv.startIdx; i < runSv.endIdx; i++) {
    const row = i - runSv.startIdx;
    const selected = game.hubStashPane === 'run' && i === game.hubRunItemsCursor;
    registerRegion(game, rightX + Math.round(6 * uiScale), startY - Math.round(16 * uiScale) + row * lineH, paneW - Math.round(12 * uiScale), lineH, (g) => {
      if (g.hubStashPane === 'run' && g.hubRunItemsCursor === i) return { type: 'inventoryConfirm' };
      g.hubStashPane = 'run';
      g.hubRunItemsCursor = i;
      if (g.audio) g.audio.uiClick();
      return null;
    });
    if (selected) {
      themeRow(ctx, rightX + Math.round(6 * uiScale), startY - Math.round(16 * uiScale) + row * lineH, paneW - Math.round(12 * uiScale), Math.round(22 * uiScale), true);
    }
    const item = game.hubRunCarryover[i];
    ctx.fillStyle = selected ? UI_THEME.text : getRarityColor(item.rarity, UI_THEME.text);
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    drawFitText(ctx, truncateLabel(item.name, 24), rightX + Math.round(10 * uiScale), startY + row * lineH, rightX + paneW - 4);
  }
  drawScrollIndicators(ctx, rightX + Math.round(8 * uiScale),
    paneTop + Math.round(28 * uiScale), paneTop + paneHeight - Math.round(6 * uiScale),
    runSv.showUpArrow, runSv.showDownArrow, uiScale);

  // Bottom section: item inspect + status
  const bottomY = paneTop + paneHeight + Math.round(10 * uiScale);
  const selectedItem = game.hubStashPane === 'stash'
    ? (stashItems[game.hubStashCursor] || null)
    : (game.hubRunCarryover[game.hubRunItemsCursor] || null);
  const summaryLines = getStashItemSummaryLines(game, selectedItem);
  const selectedQueued = game.hubStashPane === 'stash' && game.hubStashCursor < queuedCount;
  if (selectedItem && game.hubStashPane === 'stash' && !selectedQueued) {
    summaryLines.push(`Sell value: ${withGiftEssence(game.saveData, getItemSellValue(selectedItem))} essence`);
  }
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  for (let i = 0; i < Math.min(4, summaryLines.length); i++) {
    ctx.fillStyle = i === 0 && selectedItem ? getRarityColor(selectedItem.rarity, UI_THEME.text) : UI_THEME.muted;
    drawFitText(ctx, summaryLines[i], x + Math.round(20 * uiScale), bottomY + i * Math.round(15 * uiScale), x + panelW - 8);
  }

  const statusY = bottomY + Math.round(50 * uiScale);
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  if (!game.hubNotice || queuedCount > 0) {
    ctx.fillStyle = queuedCount > 0 ? UI_THEME.magic : UI_THEME.muted;
    drawFitText(ctx, `Loadout ${getLoadoutLabel(game.saveData)}: ${game.saveData.pendingLoadout.map(i => i.name).join(', ') || 'choose Move to pack gear'}`, x + Math.round(20 * uiScale), statusY, x + panelW - 8);
  }
  if (game.hubNotice) {
    ctx.fillStyle = UI_THEME.amber;
    drawFitText(ctx, game.hubNotice, x + Math.round(20 * uiScale), statusY + Math.round(16 * uiScale), x + panelW - 8);
  }

  ctx.fillStyle = UI_THEME.muted;
  let controls;
  if (selectedQueued) {
    controls = 'Arrows: navigate  Enter/Z or X: take out of loadout  ESC: Back';
  } else {
    controls = 'Arrows: navigate  Enter/Z: move  X: sell item  ESC: Back';
  }
  // phones use the buttons instead
  if (panelW >= Math.round(640 * uiScale)) ctx.fillText(controls, x + Math.round(20 * uiScale), y + panelH - Math.round(12 * uiScale));
  const sbw = Math.round(72 * uiScale);
  const sby = y + panelH - Math.round(38 * uiScale);
  drawButton(game, x + panelW - sbw * 3 - Math.round(36 * uiScale), sby, sbw, Math.round(24 * uiScale), 'Move', { type: 'inventoryConfirm' }, { active: true });
  drawButton(game, x + panelW - sbw * 2 - Math.round(28 * uiScale), sby, sbw, Math.round(24 * uiScale), selectedQueued ? 'Unqueue' : 'Sell', { type: 'inventoryDrop' });
  drawButton(game, x + panelW - sbw - Math.round(20 * uiScale), sby, sbw, Math.round(24 * uiScale), 'Back', { type: 'close' });
}

export function drawHubAchievements(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));
  const panelW = Math.min(Math.round(860 * uiScale), w - 40);
  const panelH = Math.min(Math.round(460 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);
  const listW = Math.round(panelW * 0.48);
  const detailX = x + listW + Math.round(20 * uiScale);
  const startY = y + Math.round(90 * uiScale);
  const lineH = Math.round(26 * uiScale);

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);
  ctx.strokeStyle = UI_THEME.frameDim;
  ctx.beginPath();
  ctx.moveTo(x + listW, y + Math.round(70 * uiScale));
  ctx.lineTo(x + listW, y + panelH - Math.round(20 * uiScale));
  ctx.stroke();

  themeTitle(ctx, 'Achievements', x + Math.round(20 * uiScale), y + Math.round(42 * uiScale), Math.round(28 * uiScale));

  const bottomY = y + panelH - Math.round(40 * uiScale);
  const maxVisible = Math.max(1, Math.floor((bottomY - startY) / lineH));
  const sv = getScrollView(game.hubAchievementsCursor, game.hubAchievementsScrollOffset, ACHIEVEMENTS.length, maxVisible);
  game.hubAchievementsScrollOffset = sv.scrollOffset;

  for (let i = sv.startIdx; i < sv.endIdx; i++) {
    const row = i - sv.startIdx;
    const ach = ACHIEVEMENTS[i];
    const record = game.saveData.achievements[ach.id] || { progress: 0, unlocked: false };
    const selected = i === game.hubAchievementsCursor;
    registerRegion(game, x + Math.round(16 * uiScale), startY - Math.round(17 * uiScale) + row * lineH, listW - Math.round(28 * uiScale), lineH, (g) => { g.hubAchievementsCursor = i; return null; });
    if (selected) themeRow(ctx, x + Math.round(16 * uiScale), startY - Math.round(17 * uiScale) + row * lineH, listW - Math.round(28 * uiScale), Math.round(24 * uiScale), true);
    ctx.fillStyle = record.unlocked ? UI_THEME.met : (selected ? UI_THEME.text : UI_THEME.muted);
    ctx.font = `${Math.round(13 * uiScale)}px monospace`;
    drawFitText(ctx, ach.name, x + Math.round(22 * uiScale), startY + row * lineH, x + listW - 14);
  }
  drawScrollIndicators(ctx, x + Math.round(22 * uiScale),
    startY - Math.round(28 * uiScale), bottomY,
    sv.showUpArrow, sv.showDownArrow, uiScale);

  const selectedAchievement = getSelectedAchievement(game);
  if (selectedAchievement) {
    const record = game.saveData.achievements[selectedAchievement.id] || { progress: 0, unlocked: false };
    const target = selectedAchievement.condition?.count || 1;
    ctx.fillStyle = UI_THEME.amber;
    ctx.font = `${Math.round(16 * uiScale)}px monospace`;
    const detailW = x + panelW - detailX - 8;
    let detailY = y + Math.round(96 * uiScale);
    const detail = (text, step) => {
      for (const line of wrapTownText(ctx, text, detailW)) {
        ctx.fillText(line, detailX, detailY);
        detailY += Math.round(step * uiScale);
      }
      detailY += Math.round(8 * uiScale);
    };
    detail(selectedAchievement.name, 20);
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    ctx.fillStyle = UI_THEME.text;
    detail(selectedAchievement.description, 16);
    detail(`Progress: ${Math.min(record.progress || 0, target)} / ${target}`, 16);
    ctx.fillStyle = record.unlocked ? UI_THEME.met : UI_THEME.muted;
    detail(record.unlocked ? 'Unlocked' : 'Locked', 16);
  }

  if (game.hubNotice) {
    ctx.fillStyle = UI_THEME.amber;
    ctx.font = `${Math.round(12 * uiScale)}px monospace`;
    drawFitText(ctx, game.hubNotice, x + Math.round(20 * uiScale), y + panelH - Math.round(34 * uiScale), x + panelW - 8);
  }
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  ctx.fillText('Up/Down: Select  ESC: Back', x + Math.round(20 * uiScale), y + panelH - Math.round(14 * uiScale));
  drawButton(game, x + panelW - Math.round(78 * uiScale), y + panelH - Math.round(34 * uiScale), Math.round(64 * uiScale), Math.round(24 * uiScale), 'Back', { type: 'close' });
}

export function drawPauseMenu(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));

  themeShade(ctx, w, h);

  const panelW = Math.min(Math.round(300 * uiScale), w - 24);
  const panelH = Math.round(240 * uiScale);
  const px = Math.floor((w - panelW) / 2);
  const py = Math.floor((h - panelH) / 2) - Math.round(24 * uiScale);

  themePanel(ctx, px, py, panelW, panelH);
  themeTitle(ctx, 'Paused', px + Math.round(20 * uiScale), py + Math.round(36 * uiScale), Math.round(22 * uiScale));

  const options = ['Resume', 'Skill Tree', 'Settings', 'Save & Quit', 'Abandon Run'];
  const lineH = Math.round(28 * uiScale);
  const startY = py + Math.round(70 * uiScale);
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;

  for (let i = 0; i < options.length; i++) {
    const selected = i === game.pauseMenuIndex;
    registerRegion(game, px + Math.round(10 * uiScale), startY + i * lineH - Math.round(16 * uiScale), panelW - Math.round(20 * uiScale), lineH, rowConfirmAction('pauseMenuIndex', i));
    themeRow(ctx, px + Math.round(10 * uiScale), startY + i * lineH - Math.round(17 * uiScale), panelW - Math.round(20 * uiScale), Math.round(25 * uiScale), selected);
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.muted;
    ctx.fillText(options[i], px + Math.round(20 * uiScale), startY + i * lineH);
  }

  // keyboard reference lives here now that the hud shows buttons instead
  const helpY = py + panelH + Math.round(14 * uiScale);
  const helpLines = w < 640 ? [
    'Move: Arrows / tap a tile',
    'Attack: WASD / tap an enemy',
    'Wait: Space  Pick up: G  Stairs: >',
    `Skills: Q/E/R/F  Belt: ${game.player?.belt?.length > 3 ? '1-4' : '1/2/3'}`,
    'Bag: I  Stats: P  Map: M  Menu: Esc',
  ] : [
    'Move: Arrows / tap a tile   Attack: WASD / tap an enemy',
    `Wait: Space   Pick up: G   Stairs: >   Skills: Q/E/R/F   Belt: ${game.player?.belt?.length > 3 ? '1-4' : '1/2/3'}`,
    'Inventory: I   Stats: P   Map: M   Menu: Esc',
  ];
  themePanel(ctx, 6, helpY - Math.round(14 * uiScale), w - 12, helpLines.length * Math.round(16 * uiScale) + 8);
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  ctx.textAlign = 'center';
  for (let i = 0; i < helpLines.length; i++) {
    ctx.fillText(helpLines[i], Math.floor(w / 2), helpY + i * Math.round(16 * uiScale));
  }
  ctx.textAlign = 'left';
}

export function drawSettingsMenu(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));

  themeShade(ctx, w, h);

  // Panel
  const panelW = Math.round(380 * uiScale);
  const panelH = Math.round(260 * uiScale);
  const px = Math.floor((w - panelW) / 2);
  const py = Math.floor((h - panelH) / 2);

  themePanel(ctx, px, py, panelW, panelH);

  // Title
  ctx.textBaseline = 'middle';
  themeTitle(ctx, 'Settings', px + Math.round(20 * uiScale), py + Math.round(32 * uiScale), Math.round(20 * uiScale));

  // Rows
  const lineH = Math.round(36 * uiScale);
  const startY = py + Math.round(75 * uiScale);
  ctx.font = `${Math.round(14 * uiScale)}px monospace`;

  const rows = [
    { label: 'SFX Volume', type: 'volume', value: game.audio ? game.audio.sfxVolume : 0.7 },
    { label: 'Ambient Volume', type: 'volume', value: game.audio ? game.audio.ambientVolume : 0.7 },
    { label: 'Preview Music', type: 'biome' },
    { label: 'Back', type: 'action' },
  ];

  const labelX = px + Math.round(20 * uiScale);
  const barX = px + Math.round(200 * uiScale);
  const barW = Math.round(120 * uiScale);
  const barH = Math.round(10 * uiScale);

  for (let i = 0; i < rows.length; i++) {
    const selected = i === game.settingsMenuIndex;
    const rowY = startY + i * lineH;
    const rowTop = rowY - Math.round(14 * uiScale);
    if (rows[i].type === 'action') {
      registerRegion(game, px + Math.round(8 * uiScale), rowTop, panelW - Math.round(16 * uiScale), lineH, { type: 'close' });
    } else {
      // left half of the control nudges left, right half nudges right
      const mid = barX + barW / 2;
      registerRegion(game, px + Math.round(8 * uiScale), rowTop, mid - px - Math.round(8 * uiScale), lineH, (g) => { g.settingsMenuIndex = i; return { type: 'move', dx: -1, dy: 0 }; });
      registerRegion(game, mid, rowTop, px + panelW - mid - Math.round(8 * uiScale), lineH, (g) => { g.settingsMenuIndex = i; return { type: 'move', dx: 1, dy: 0 }; });
      if (rows[i].type === 'biome') {
        registerRegion(game, barX, rowTop, barW, lineH, (g) => { g.settingsMenuIndex = i; return { type: 'inventoryConfirm' }; });
      }
    }

    // Selection highlight
    if (selected) {
      themeRow(ctx, px + Math.round(8 * uiScale), rowY - Math.round(14 * uiScale),
               panelW - Math.round(16 * uiScale), Math.round(28 * uiScale), true);
    }

    // Label
    ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.muted;
    ctx.fillText(rows[i].label, labelX, rowY);

    if (rows[i].type === 'volume') {
      themeBar(ctx, barX, rowY - Math.round(4 * uiScale), barW, barH, rows[i].value, selected ? UI_THEME.amber : UI_THEME.frame);
      // Percentage
      ctx.fillStyle = selected ? UI_THEME.text : UI_THEME.muted;
      ctx.fillText(`${Math.round(rows[i].value * 100)}%`, barX + barW + Math.round(10 * uiScale), rowY);
    }

    if (rows[i].type === 'biome') {
      const biomeLabel = game.settingsPreviewBiome
        ? game.settingsPreviewBiome.replace(/_/g, ' ')
        : '< select >';
      ctx.fillStyle = selected ? UI_THEME.amber : UI_THEME.muted;
      ctx.fillText('\u25C0 ' + biomeLabel + ' \u25B6', barX, rowY);
    }
  }

  // Footer hint
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  ctx.fillText('\u2190\u2192 adjust   Enter: play   Esc: back',
               px + Math.round(20 * uiScale), py + panelH - Math.round(18 * uiScale));
}

export function drawSkillTree(game) {
  const ctx = game.ctx;
  const w = game.canvas.width;
  const h = game.canvas.height;
  const uiScale = Math.max(1, Math.min(1.5, Math.min(w, h) / 900));

  if (!game.saveData) return;

  const classKey = game.player?.playerClass || game.selectedClass;
  const nodes = getSkillTreeNodes(game);
  const investments = game.saveData.skillInvestments[classKey] || {};
  const level = game.saveData.classLevels[classKey] || 1;
  const xp = game.saveData.classXP[classKey] || 0;
  const available = game.saveData.skillPoints[classKey] || 0;
  const nextLevelXP = getXPForNextLevel(level);

  const panelW = Math.min(Math.round(600 * uiScale), w - 40);
  const panelH = Math.min(Math.round(500 * uiScale), h - 40);
  const x = Math.floor((w - panelW) / 2);
  const y = Math.floor((h - panelH) / 2);

  themeShade(ctx, w, h, UI_THEME.night);
  themePanel(ctx, x, y, panelW, panelH);

  // Header
  const className = classKey.charAt(0).toUpperCase() + classKey.slice(1);
  ctx.fillStyle = UI_THEME.amber;
  ctx.font = `bold ${Math.round(18 * uiScale)}px monospace`;
  const canSwitchClass = game.skillTreeReturnState === 'town';
  const headerText = canSwitchClass ? `< ${className} Skill Tree >` : `${className} Skill Tree`;
  ctx.fillText(headerText, x + Math.round(20 * uiScale), y + Math.round(30 * uiScale));
  if (canSwitchClass) {
    const headerW = ctx.measureText(headerText).width;
    registerRegion(game, x + Math.round(10 * uiScale), y + Math.round(10 * uiScale), Math.round(40 * uiScale), Math.round(30 * uiScale), { type: 'move', dx: -1, dy: 0 });
    registerRegion(game, x + Math.round(20 * uiScale) + headerW - Math.round(30 * uiScale), y + Math.round(10 * uiScale), Math.round(40 * uiScale), Math.round(30 * uiScale), { type: 'move', dx: 1, dy: 0 });
  }

  // Level and XP
  ctx.fillStyle = UI_THEME.text;
  ctx.font = `${Math.round(12 * uiScale)}px monospace`;
  const xpText = nextLevelXP ? `XP: ${xp}/${nextLevelXP}` : `XP: ${xp} (MAX)`;
  ctx.fillText(`Level ${level}  ${xpText}  Points: ${available}`, x + Math.round(20 * uiScale), y + Math.round(50 * uiScale));

  // XP bar
  const barX = x + Math.round(20 * uiScale);
  const barY = y + Math.round(56 * uiScale);
  const barW = panelW - Math.round(40 * uiScale);
  const barH = Math.round(6 * uiScale);
  const prevXP = XP_TABLE[level - 1] || 0;
  themeBar(ctx, barX, barY, barW, barH, nextLevelXP ? themeRatio(xp - prevXP, nextLevelXP - prevXP) : 1, UI_THEME.amber);

  // Skill nodes — build flat display rows (branch headers + nodes)
  const nodeStartY = y + Math.round(74 * uiScale);
  const lineH = Math.round(24 * uiScale);
  const detailY = y + panelH - Math.round(112 * uiScale);
  const listAreaH = detailY - nodeStartY - Math.round(8 * uiScale);
  const maxVisible = Math.max(1, Math.floor(listAreaH / lineH));

  const branches = [...new Set(nodes.map(n => n.branch))];
  const displayRows = [];
  for (const branch of branches) {
    const branchNodes = nodes.filter(n => n.branch === branch);
    const branchLabel = branch.charAt(0).toUpperCase() + branch.slice(1);
    displayRows.push({ type: 'branch', label: branchLabel });
    for (const node of branchNodes) {
      displayRows.push({ type: 'node', nodeIdx: nodes.indexOf(node), node });
    }
  }

  // Clamp scroll to keep cursor visible (using display-row index)
  const cursorDisplayIdx = displayRows.findIndex(r => r.type === 'node' && r.nodeIdx === game.skillTreeCursor);
  if (cursorDisplayIdx >= 0) {
    if (cursorDisplayIdx < game.skillTreeScrollOffset) game.skillTreeScrollOffset = cursorDisplayIdx;
    if (cursorDisplayIdx >= game.skillTreeScrollOffset + maxVisible) game.skillTreeScrollOffset = cursorDisplayIdx - maxVisible + 1;
  }
  if (game.skillTreeScrollOffset > displayRows.length - maxVisible) game.skillTreeScrollOffset = Math.max(0, displayRows.length - maxVisible);

  const startRow = game.skillTreeScrollOffset;
  const endRow = Math.min(displayRows.length, startRow + maxVisible);

  for (let i = startRow; i < endRow; i++) {
    const row = displayRows[i];
    const rowY = nodeStartY + (i - startRow) * lineH;

    if (row.type === 'branch') {
      ctx.fillStyle = UI_THEME.amber;
      ctx.font = `bold ${Math.round(11 * uiScale)}px monospace`;
      ctx.fillText(`── ${row.label} ──`, x + Math.round(20 * uiScale), rowY);
    } else {
      const { node, nodeIdx } = row;
      const rank = investments[node.id] || 0;
      const canInv = canInvestSkill(classKey, node.id, investments) && available > 0;
      const isMaxed = rank >= node.maxRank;

      registerRegion(game, x + Math.round(10 * uiScale), rowY - Math.round(14 * uiScale), panelW - Math.round(20 * uiScale), lineH, rowSelectAction('skillTreeCursor', nodeIdx));
      if (nodeIdx === game.skillTreeCursor) {
        themeRow(ctx, x + Math.round(10 * uiScale), rowY - Math.round(14 * uiScale), panelW - Math.round(20 * uiScale), Math.round(20 * uiScale), true);
      }

      ctx.fillStyle = UI_THEME.muted;
      ctx.font = `${Math.round(10 * uiScale)}px monospace`;
      ctx.fillText(`T${node.tier}`, x + Math.round(20 * uiScale), rowY);

      ctx.fillStyle = isMaxed ? UI_THEME.met : (rank > 0 ? UI_THEME.text : (canInv ? UI_THEME.text : UI_THEME.faint));
      ctx.font = `${Math.round(12 * uiScale)}px monospace`;
      drawFitText(ctx, node.name, x + Math.round(50 * uiScale), rowY, x + Math.min(Math.round(274 * uiScale), panelW - 90));

      ctx.fillStyle = isMaxed ? UI_THEME.met : UI_THEME.text;
      ctx.fillText(`${rank}/${node.maxRank}`, x + Math.min(Math.round(280 * uiScale), panelW - 84), rowY);

      ctx.fillStyle = node.skillType === 'active' ? UI_THEME.amber : UI_THEME.magic;
      ctx.font = `${Math.round(9 * uiScale)}px monospace`;
      ctx.fillText(node.skillType === 'active' ? 'ACT' : 'PAS', x + Math.min(Math.round(330 * uiScale), panelW - 44), rowY);
    }
  }
  drawScrollIndicators(ctx, x + Math.round(20 * uiScale),
    nodeStartY - Math.round(12 * uiScale), detailY - Math.round(6 * uiScale),
    startRow > 0, endRow < displayRows.length, uiScale);

  // Selected node detail
  if (game.skillTreeCursor < nodes.length) {
    const selected = nodes[game.skillTreeCursor];
    const rank = investments[selected.id] || 0;

    themeFrame(ctx, x + Math.round(10 * uiScale), detailY, panelW - Math.round(20 * uiScale), Math.round(76 * uiScale), UI_THEME.well, UI_THEME.frameDim);

    ctx.fillStyle = UI_THEME.text;
    ctx.font = `${Math.round(13 * uiScale)}px monospace`;
    const typeLabel = selected.skillType === 'active' ? `Active (CD ${selected.cooldown})` : 'Passive';
    drawFitText(ctx, `${selected.name}  [${typeLabel}]  Rank ${rank}/${selected.maxRank}`, x + Math.round(20 * uiScale), detailY + Math.round(16 * uiScale), x + panelW - 14);

    ctx.fillStyle = UI_THEME.text;
    ctx.font = `${Math.round(11 * uiScale)}px monospace`;
    const described = wrapTownText(ctx, selected.description, panelW - Math.round(36 * uiScale)).slice(0, 2);
    described.forEach((line, i) => ctx.fillText(line, x + Math.round(20 * uiScale), detailY + Math.round((31 + i * 13) * uiScale)));

    let infoY = detailY + Math.round((34 + described.length * 13) * uiScale);
    if (selected.prerequisites.length > 0) {
      const prereqNames = selected.prerequisites.map(p => {
        const pNode = nodes.find(n => n.id === p.skillId);
        return `${pNode?.name || p.skillId} ${p.minRank}+`;
      }).join(', ');
      ctx.fillStyle = UI_THEME.muted;
      drawFitText(ctx, `Requires: ${prereqNames}`, x + Math.round(20 * uiScale), infoY, x + panelW - 14);
      infoY += Math.round(14 * uiScale);
    }
    if (rank > 0 && rank < selected.maxRank) {
      ctx.fillStyle = UI_THEME.met;
      ctx.fillText(`Next rank: ${rank + 1}/${selected.maxRank}`, x + Math.round(20 * uiScale), infoY);
    } else if (rank >= selected.maxRank) {
      ctx.fillStyle = UI_THEME.met;
      ctx.fillText('MAX RANK', x + Math.round(20 * uiScale), infoY);
    }
  }

  // Controls
  ctx.fillStyle = UI_THEME.muted;
  ctx.font = `${Math.round(11 * uiScale)}px monospace`;
  const controlsText = canSwitchClass
    ? 'L/R: Class  Up/Down: Select  Enter: Invest  ESC: Close'
    : 'Up/Down: Select  Enter/Space: Invest  ESC: Close';
  if (panelW >= Math.round(560 * uiScale)) ctx.fillText(controlsText, x + Math.round(20 * uiScale), y + panelH - Math.round(12 * uiScale));
  const tbY = y + panelH - Math.round(30 * uiScale);
  drawButton(game, x + panelW - Math.round(156 * uiScale), tbY, Math.round(70 * uiScale), Math.round(22 * uiScale), 'Invest', { type: 'inventoryConfirm' }, { active: available > 0 });
  drawButton(game, x + panelW - Math.round(78 * uiScale), tbY, Math.round(64 * uiScale), Math.round(22 * uiScale), 'Close', { type: 'close' });
}
