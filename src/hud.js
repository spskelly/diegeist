import { STAT_NAMES, SKILL_SLOT_COUNT } from './constants.js';
import { VILLAGER_DEFS } from './town-data.js';
import { SKILL_SLOT_KEYS } from './skills.js';
import { registerRegion, drawButton, UI_THEME, themeFrame, themeBar, themeRatio, themeIcon } from './ui.js';
import { getItemSpriteKey } from './dungeon-sprites.js';
import { MATERIALS } from './resources.js';
import { fitTownText } from './town-screens.js';

const STATUS_EFFECT_LABELS = {
  thorns: 'Thorns',
  fortify: 'Fortify',
  iron_skin: 'Iron Skin',
  war_cry: 'War Cry',
  regeneration: 'Regen',
  lucky_strike: 'Lucky',
  mana_shield: 'Shield',
  berserk: 'Berserk',
  deadeye: 'Deadeye',
  invisible: 'Hidden',
  tactical: 'Tactical',
  slowed: 'Slowed',
  stunned: 'Stunned',
};

// flows the newest messages into rows of differing width, dropping the oldest
// until they fit. rows beside the belt panel are shorter than rows below it
export function layoutHudLog(ctx, messages, widths) {
  if (widths.length === 0) return [];
  for (let start = 0; start < messages.length; start++) {
    const rows = [];
    let fits = true;
    for (let i = start; i < messages.length && fits; i++) {
      let line = '';
      for (const word of String(messages[i].text).split(/\s+/).filter(Boolean)) {
        const joined = line ? `${line} ${word}` : word;
        if (!line || ctx.measureText(joined).width <= widths[rows.length]) {
          line = joined;
          continue;
        }
        rows.push({ text: line, message: i });
        line = word;
        if (rows.length >= widths.length) {
          fits = false;
          break;
        }
      }
      if (fits) rows.push({ text: line, message: i });
      if (rows.length > widths.length) fits = false;
      else if (rows.length === widths.length && i < messages.length - 1) fits = false;
    }
    // the newest message is shown even when it alone is too long
    if (!fits && start < messages.length - 1) continue;
    return rows.slice(0, widths.length).map((r, i) => ({ ...r, text: fitTownText(ctx, r.text, widths[i]) }));
  }
  return [];
}

export class HUD {
  constructor(ctx, canvasWidth, canvasHeight) {
    this.ctx = ctx;
    this.canvasWidth = canvasWidth;
    this.canvasHeight = canvasHeight;
    this.baseHudHeight = 172;
    this.uiScale = 1;
    this.hudHeight = this.baseHudHeight;
    this.resize(canvasWidth, canvasHeight);
  }

  resize(canvasWidth, canvasHeight) {
    this.canvasWidth = canvasWidth;
    this.canvasHeight = canvasHeight;
    const minDim = Math.min(canvasWidth, canvasHeight);
    this.uiScale = Math.max(1, Math.min(1.8, minDim / 900));
    this.hudHeight = Math.round(this.baseHudHeight * this.uiScale);
  }

  drawBeltIcon(ctx, item, x, y, size, sprites = null) {
    ctx.fillStyle = UI_THEME.well;
    ctx.fillRect(x, y, size, size);
    if (!item) return;
    const sprite = sprites?.get(getItemSpriteKey(item));
    if (sprite) {
      ctx.drawImage(sprite, x + 1, y + 1, size - 2, size - 2);
      return;
    }

    const effect = item.effect || '';
    if (effect === 'heal') {
      ctx.fillStyle = '#56d26d';
      ctx.fillRect(x + Math.floor(size * 0.4), y + Math.floor(size * 0.2), Math.max(2, Math.floor(size * 0.2)), Math.floor(size * 0.6));
      ctx.fillRect(x + Math.floor(size * 0.2), y + Math.floor(size * 0.4), Math.floor(size * 0.6), Math.max(2, Math.floor(size * 0.2)));
      return;
    }
    if (effect === 'aoe_damage') {
      ctx.fillStyle = '#ff8840';
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, Math.floor(size * 0.28), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(x + Math.floor(size * 0.45), y + Math.floor(size * 0.12), Math.max(2, Math.floor(size * 0.1)), Math.floor(size * 0.2));
      return;
    }
    if (effect === 'reveal_map') {
      ctx.fillStyle = '#70b7ff';
      ctx.fillRect(x + Math.floor(size * 0.2), y + Math.floor(size * 0.2), Math.floor(size * 0.6), Math.floor(size * 0.6));
      ctx.fillStyle = '#cde8ff';
      ctx.fillRect(x + Math.floor(size * 0.32), y + Math.floor(size * 0.32), Math.floor(size * 0.12), Math.floor(size * 0.12));
      ctx.fillRect(x + Math.floor(size * 0.56), y + Math.floor(size * 0.5), Math.floor(size * 0.12), Math.floor(size * 0.12));
      return;
    }
    if (effect === 'teleport') {
      ctx.fillStyle = '#d090ff';
      ctx.fillRect(x + Math.floor(size * 0.45), y + Math.floor(size * 0.15), Math.max(2, Math.floor(size * 0.1)), Math.floor(size * 0.7));
      ctx.fillRect(x + Math.floor(size * 0.25), y + Math.floor(size * 0.35), Math.floor(size * 0.5), Math.max(2, Math.floor(size * 0.1)));
      return;
    }
    if (effect === 'speed_boost') {
      ctx.fillStyle = '#ffd24a';
      ctx.fillRect(x + Math.floor(size * 0.3), y + Math.floor(size * 0.2), Math.floor(size * 0.4), Math.floor(size * 0.22));
      ctx.fillRect(x + Math.floor(size * 0.45), y + Math.floor(size * 0.38), Math.floor(size * 0.15), Math.floor(size * 0.42));
      return;
    }
    if (effect === 'invisibility') {
      ctx.fillStyle = '#9aa3b2';
      ctx.fillRect(x + Math.floor(size * 0.2), y + Math.floor(size * 0.45), Math.floor(size * 0.6), Math.floor(size * 0.2));
      ctx.fillStyle = '#c8cfdb';
      ctx.fillRect(x + Math.floor(size * 0.5), y + Math.floor(size * 0.3), Math.floor(size * 0.16), Math.floor(size * 0.16));
      return;
    }

    if (effect === 'recall') {
      // a flask with a little lit door in it: the way home
      const px = (fx, fy, fw, fh, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(x + Math.floor(size * fx), y + Math.floor(size * fy), Math.max(1, Math.floor(size * fw)), Math.max(1, Math.floor(size * fh)));
      };
      px(0.38, 0.1, 0.24, 0.14, '#8a6434');
      px(0.4, 0.22, 0.2, 0.16, '#bfe9ff');
      px(0.18, 0.36, 0.64, 0.54, '#3aa6c9');
      px(0.24, 0.4, 0.1, 0.4, '#bfe9ff');
      px(0.4, 0.52, 0.28, 0.38, '#ffe39a');
      px(0.45, 0.46, 0.18, 0.08, '#ffe39a');
      return;
    }

    ctx.fillStyle = '#7ad1d1';
    ctx.fillRect(x + Math.floor(size * 0.25), y + Math.floor(size * 0.25), Math.floor(size * 0.5), Math.floor(size * 0.5));
  }

  drawSkillIcon(ctx, skill, x, y, size) {
    ctx.fillStyle = UI_THEME.well;
    ctx.fillRect(x, y, size, size);
    if (!skill) return;

    const scaling = skill.statScaling || 'STR';
    if (scaling === 'DEX') {
      ctx.fillStyle = '#d6b35c';
      ctx.fillRect(x + Math.floor(size * 0.18), y + Math.floor(size * 0.45), Math.floor(size * 0.56), Math.max(2, Math.floor(size * 0.1)));
      ctx.fillRect(x + Math.floor(size * 0.65), y + Math.floor(size * 0.34), Math.floor(size * 0.2), Math.floor(size * 0.3));
      ctx.fillStyle = '#8b6b3b';
      ctx.fillRect(x + Math.floor(size * 0.12), y + Math.floor(size * 0.34), Math.floor(size * 0.08), Math.floor(size * 0.3));
    } else if (scaling === 'INT') {
      ctx.fillStyle = '#4ed6ff';
      ctx.fillRect(x + Math.floor(size * 0.42), y + Math.floor(size * 0.12), Math.floor(size * 0.16), Math.floor(size * 0.72));
      ctx.fillRect(x + Math.floor(size * 0.2), y + Math.floor(size * 0.42), Math.floor(size * 0.6), Math.floor(size * 0.16));
      ctx.fillStyle = '#b8f4ff';
      ctx.fillRect(x + Math.floor(size * 0.45), y + Math.floor(size * 0.2), Math.floor(size * 0.1), Math.floor(size * 0.1));
    } else {
      ctx.fillStyle = '#ef6666';
      ctx.fillRect(x + Math.floor(size * 0.28), y + Math.floor(size * 0.15), Math.floor(size * 0.14), Math.floor(size * 0.66));
      ctx.fillRect(x + Math.floor(size * 0.42), y + Math.floor(size * 0.56), Math.floor(size * 0.36), Math.floor(size * 0.14));
      ctx.fillStyle = '#f4bfbf';
      ctx.fillRect(x + Math.floor(size * 0.3), y + Math.floor(size * 0.2), Math.floor(size * 0.1), Math.floor(size * 0.1));
    }
  }

  draw(player, messageLog, derivedStats = null, runMaterials = null, xpData = null, game = null) {
    const ctx = this.ctx;
    const s = this.uiScale;
    const y = this.canvasHeight - this.hudHeight;
    const stats = derivedStats || player.stats;

    ctx.fillStyle = UI_THEME.panel;
    ctx.fillRect(0, y, this.canvasWidth, this.hudHeight);
    // carved top edge, lit from above
    [UI_THEME.outline, UI_THEME.frame, UI_THEME.frameDim].forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, y + i, this.canvasWidth, 1);
    });

    const slotSize = Math.round(26 * s);
    const slotGap = Math.round(7 * s);
    const slotCount = SKILL_SLOT_COUNT;
    const slotAreaW = slotCount * slotSize + (slotCount - 1) * slotGap;
    const rightInset = Math.round(10 * s);
    const rightPanelPad = Math.round(8 * s);
    const rightPanelW = slotAreaW + rightPanelPad * 2;
    const rightPanelH = slotSize * 2 + Math.round(38 * s);
    const rightPanelX = this.canvasWidth - rightPanelW - rightInset;
    const rightPanelY = y + Math.round(6 * s);
    const beltX = rightPanelX + rightPanelPad;
    const beltY = rightPanelY + Math.round(18 * s);
    const skillY = beltY + slotSize + Math.round(18 * s);
    const skillX = beltX;
    // everything left of the belt/skill panel is clipped so narrow screens never overlap
    const leftAreaW = rightPanelX - Math.round(10 * s);
    const narrow = leftAreaW < Math.round(420 * s);

    const hpBarX = Math.round(12 * s);
    const hpBarY = y + Math.round(10 * s);
    const hpBarW = Math.min(Math.round(200 * s), Math.round(leftAreaW * 0.55));
    const hpBarH = Math.round(18 * s);
    const hpRatio = themeRatio(player.hp, player.maxHp);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, leftAreaW, this.hudHeight);
    ctx.clip();

    const hpColor = hpRatio > 0.5 ? UI_THEME.hpHigh : hpRatio > 0.25 ? UI_THEME.hpMid : UI_THEME.hpLow;
    themeBar(ctx, hpBarX, hpBarY, hpBarW, hpBarH, hpRatio, hpColor, UI_THEME.hpBack);
    ctx.font = `bold ${Math.round(12 * s)}px monospace`;
    const hpText = `HP: ${player.hp}/${player.maxHp}`;
    ctx.fillStyle = UI_THEME.outline;
    ctx.fillText(hpText, hpBarX + Math.round(5 * s) + 1, hpBarY + Math.round(14 * s) + 1);
    ctx.fillStyle = UI_THEME.text;
    ctx.fillText(hpText, hpBarX + Math.round(5 * s), hpBarY + Math.round(14 * s));

    const infoX = hpBarX + hpBarW + Math.round(12 * s);
    ctx.font = `${Math.round(12 * s)}px monospace`;
    if (narrow) {
      ctx.fillText(`F${player.floorNumber} ${player.gold}e`, infoX, hpBarY + Math.round(14 * s));
    } else {
      ctx.fillText(`Floor ${player.floorNumber}`, infoX, hpBarY + Math.round(14 * s));
      ctx.fillStyle = UI_THEME.amber;
      ctx.fillText(`Essence ${player.gold}`, infoX + Math.round(90 * s), hpBarY + Math.round(14 * s));
    }

    // XP bar: beside the level, or under the health bar where width is tight
    const rowY = hpBarY + Math.round(31 * s);
    let rowX = infoX;
    if (xpData) {
      ctx.fillStyle = UI_THEME.text;
      ctx.font = `${Math.round(11 * s)}px monospace`;
      ctx.fillText(`Lv${xpData.level}`, hpBarX, rowY);
      if (narrow) rowX = hpBarX + Math.round(34 * s);
      const xpX = narrow ? hpBarX : hpBarX + Math.round(40 * s);
      const xpY = narrow ? hpBarY + hpBarH + Math.round(2 * s) : rowY - Math.round(8 * s);
      const xpW = narrow ? hpBarW : Math.max(20, Math.min(Math.round(100 * s), hpBarW - Math.round(40 * s)));
      themeBar(ctx, xpX, xpY, xpW, Math.round((narrow ? 3 : 6) * s), xpData.progress === null ? 1 : xpData.progress, UI_THEME.amber);
    }

    // run materials, with the town's icons
    if (runMaterials) {
      ctx.font = `bold ${Math.round(10 * s)}px monospace`;
      for (const key of MATERIALS) {
        const val = runMaterials[key] || 0;
        if (val === 0) continue;
        themeIcon(ctx, key, rowX, rowY - 10);
        ctx.fillStyle = UI_THEME.text;
        ctx.fillText(`${val}`, rowX + 13, rowY);
        rowX += 13 + ctx.measureText(`${val}`).width + Math.round(4 * s);
      }
    }

    // end of the clipped left column; the panel and buttons draw unclipped
    ctx.restore();

    themeFrame(ctx, rightPanelX, rightPanelY, rightPanelW, rightPanelH, UI_THEME.row, UI_THEME.frame);

    ctx.fillStyle = UI_THEME.amber;
    ctx.font = `${Math.round(10 * s)}px monospace`;
    const draught = player.belt.findIndex(i => i?.effect === 'recall');
    ctx.fillText(draught === -1 ? 'BELT' : `BELT  ${draught + 1}: Recall`, beltX, beltY - Math.round(5 * s));
    ctx.fillText('SKILLS', skillX, skillY - Math.round(5 * s));

    for (let i = 0; i < player.belt.length; i++) {
      const slotX = beltX + i * (slotSize + slotGap);
      themeFrame(ctx, slotX, beltY, slotSize, slotSize, UI_THEME.well, player.belt[i] ? UI_THEME.frame : UI_THEME.frameDim);
      this.drawBeltIcon(ctx, player.belt[i], slotX + 2, beltY + 2, slotSize - 4, game?.sprites);
      ctx.fillStyle = UI_THEME.muted;
      ctx.font = `${Math.round(10 * s)}px monospace`;
      ctx.fillText(`${i + 1}`, slotX + Math.round(3 * s), beltY + slotSize - Math.round(3 * s));
      if (game) registerRegion(game, slotX, beltY, slotSize, slotSize, { type: 'belt', slot: i });
      // stack size in the top-right corner
      const count = player.belt[i]?.count || 0;
      if (count > 1) {
        const label = `x${count}`;
        ctx.fillStyle = UI_THEME.text;
        ctx.fillText(label, slotX + slotSize - ctx.measureText(label).width - Math.round(2 * s), beltY + Math.round(10 * s));
      }
    }

    const skills = player.activeSkills || [];
    for (let i = 0; i < SKILL_SLOT_COUNT; i++) {
      const slotX = skillX + i * (slotSize + slotGap);
      const skill = skills[i] || null;
      themeFrame(ctx, slotX, skillY, slotSize, slotSize, UI_THEME.well, skill?.isTreeSkill ? UI_THEME.amber : skill ? UI_THEME.frame : UI_THEME.frameDim);
      this.drawSkillIcon(ctx, skill, slotX + 2, skillY + 2, slotSize - 4);
      ctx.fillStyle = UI_THEME.muted;
      ctx.font = `${Math.round(10 * s)}px monospace`;
      ctx.fillText(SKILL_SLOT_KEYS[i], slotX + Math.round(3 * s), skillY + slotSize - Math.round(3 * s));
      if (game) registerRegion(game, slotX, skillY, slotSize, slotSize, { type: 'skill', slot: i });
      if (skill && skill.currentCooldown > 0) {
        // the shade drains as the skill comes back
        const left = themeRatio(skill.currentCooldown, skill.cooldown) || 1;
        ctx.fillStyle = UI_THEME.shade;
        ctx.fillRect(slotX + 1, skillY + 1, slotSize - 2, Math.round((slotSize - 2) * left));
        ctx.fillStyle = UI_THEME.text;
        ctx.font = `bold ${Math.round(11 * s)}px monospace`;
        ctx.fillText(`${skill.currentCooldown}`, slotX + Math.round(8 * s), skillY + Math.round(16 * s));
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, rightPanelY + rightPanelH, this.canvasWidth, this.hudHeight);
    ctx.rect(0, y, leftAreaW, rightPanelY + rightPanelH - y);
    ctx.clip();

    const statLine = STAT_NAMES.map(stat => `${stat}:${stats[stat] || 0}`).join(narrow ? ' ' : '  ');
    ctx.fillStyle = UI_THEME.muted;
    ctx.font = `${Math.round((narrow ? 10 : 11) * s)}px monospace`;
    ctx.fillText(statLine, Math.round(12 * s), y + Math.round(55 * s));

    // followers and active status effects get their own row
    const followers = game?.followers || [];
    if (followers.length > 0 || player.statusEffects?.length > 0) {
      ctx.font = `${Math.round(10 * s)}px monospace`;
      const buffStrs = (player.statusEffects || []).map(e => {
        const label = STATUS_EFFECT_LABELS[e.type] || e.type;
        return e.turnsRemaining < 900 ? `${label}(${e.turnsRemaining})` : label;
      });
      if (followers.length > 0) buffStrs.unshift(`With you: ${followers.map(id => VILLAGER_DEFS[id]?.name || id).join(', ')}`);
      ctx.fillStyle = UI_THEME.met;
      ctx.fillText(fitTownText(ctx, buffStrs.join('  '), leftAreaW - Math.round(12 * s)), Math.round(12 * s), y + Math.round(69 * s));
    }

    const messages = messageLog.getRecent(4);
    ctx.font = `${Math.round(11 * s)}px monospace`;
    const messageStartY = y + Math.round((followers.length > 0 || player.statusEffects?.length > 0 ? 84 : 72) * s);
    const messageLineH = Math.round(16 * s);
    const widths = [];
    for (let rowY = messageStartY; rowY <= y + Math.round(138 * s); rowY += messageLineH) {
      const beside = rowY - Math.round(11 * s) < rightPanelY + rightPanelH;
      widths.push((beside ? leftAreaW : this.canvasWidth - Math.round(12 * s)) - Math.round(12 * s));
    }
    const rows = layoutHudLog(ctx, messages, widths);
    for (let i = 0; i < rows.length; i++) {
      const { color } = messages[rows[i].message];
      const alpha = rows[i].message === messages.length - 1 ? 1.0 : 0.65 + (rows[i].message / messages.length) * 0.2;
      if (color) {
        const r = parseInt(color.slice(1, 3), 16);
        const g = parseInt(color.slice(3, 5), 16);
        const b = parseInt(color.slice(5, 7), 16);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      } else {
        ctx.fillStyle = `rgba(234, 223, 198, ${alpha})`;
      }
      ctx.fillText(rows[i].text, Math.round(12 * s), messageStartY + i * messageLineH);
    }

    ctx.restore();

    // tappable command strip along the bottom edge (works with mouse and touch)
    if (game) {
      const btnH = Math.round(24 * s);
      const btnY = y + this.hudHeight - btnH - Math.round(5 * s);
      const buttons = [
        ['Wait', 'Space', { type: 'wait' }],
        ['Pick up', 'G', { type: 'pickup' }],
        ['Stairs', '>', { type: 'descend' }],
        ['Bag', 'I', { type: 'inventory' }],
        ['Skills', 'K', { type: 'skillTree' }],
        ['Map', 'M', { type: 'map' }],
        ['Stats', 'P', { type: 'stats' }],
        ['Menu', 'Esc', { type: 'close' }],
      ];
      const gap = Math.round(5 * s);
      const avail = this.canvasWidth - Math.round(24 * s);
      const btnW = Math.min(Math.round(96 * s), Math.floor((avail - gap * (buttons.length - 1)) / buttons.length));
      let bx = Math.round(12 * s);
      for (const [name, key, action] of buttons) {
        // key names only where they fit, which also leaves them off phones
        const label = btnW >= 80 * s ? `${name} [${key}]` : btnW < 36 * s && name === 'Pick up' ? 'Take' : name;
        const fontSize = Math.min(Math.round((btnW < 50 ? 9 : 11) * s), Math.floor(btnW / label.length / 0.6));
        drawButton(game, bx, btnY, btnW, btnH, label, action, { fontSize });
        bx += btnW + gap;
      }
    } else {
      ctx.fillStyle = UI_THEME.muted;
      ctx.font = `${Math.round(11 * s)}px monospace`;
      ctx.fillText('Move: Arrows  Attack: WASD  Wait: Space  Pickup: G  Skills: Q/E/R/F  Belt: ' + player.belt.map((_, i) => i + 1).join('/'), Math.round(12 * s), y + this.hudHeight - Math.round(10 * s));
    }
  }
}
