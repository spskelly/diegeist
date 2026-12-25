// every panel and dialogue box of the town, canvas-drawn for keyboard and touch.
// a panel is a list of entries rebuilt from the save on each draw and action, so
// nothing on screen can go stale. rules live in town-state and town-services.
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS, VILLAGER_GIFTS, BREW_DEFS, TOME_DEFS, BLESSING_DEFS, RUMOR_DEFS, BOUNTY_DEFS, LORE_PAGES, BRIDGE_COST, WAYPOINT_DEFS, BEACON_ESSENCE_PER_LEVEL, BEACON_MATERIAL_VALUE, MAX_BUILDING_LEVEL, TOWN_NAME, WISH_OUTPUT_TEXT } from './town-data.js';
import { getTown, isBlueprintKnown, upgradeBuilding, repairBridge, getVillagerStatus, deliverWish, getRestoration, getUnlockedWaypoints, getEffectiveLevel, getOutputMultiplier } from './town-state.js';
import { computeTownRunEffects, getTemperCost, temperItem, getMeldPreview, meldItems, getAscendCost, ascendItem, getBrewLimit, brewPotion, unbrewPotion, learnTome, toggleTome, getTomeSlots, toggleBlessing, getBlessingSlots, chooseRumor, toggleBounty, buyMarketItem, tradeMaterials, getBeaconCost, BEACON_ESSENCE_PER_POINT, feedBeacon, getServiceItems, getTradeRate } from './town-services.js';
import { buildTownSceneSprites } from './town-sprites.js';
import { registerRegion } from './ui.js';
import { MATERIALS, MATERIAL_COLORS } from './resources.js';
import { describeRunCause, describeLostFollowers } from './game-utils.js';
import { getRarityColor, formatSlotName } from './game-utils.js';

const TOWN_UI = {
  backdrop: 'rgba(8, 5, 3, 0.72)',
  panel: '#1f1710',
  row: '#2a2016',
  rowSelected: '#473420',
  frame: '#8a6a42',
  frameDim: '#4d3b27',
  text: '#eadfc6',
  muted: '#a8977a',
  faint: '#776852',
  amber: '#f0b044',
  met: '#94b776',
  unmet: '#cb7d5c',
};

const TOWN_UI_PAD = 8;
const TOWN_ROW_MIN = 44;
const TOWN_BUTTON_H = 44;
const TOWN_FILL_MS = 1400;
const TOWN_AMOUNTS = [1, 5, 10, 25, 100];
const TOWN_PART_NAMES = { residents: 'Residents', buildings: 'Buildings', levels: 'Upgrades', wishes: 'Wishes', lore: 'Memories' };
const TOWN_MOODS = {
  camping: 'camping by the shelter',
  settled: 'settled',
  content: 'content',
  delighted: 'delighted',
};
const TOWN_EFFECT_TEXT = {
  max_hp_bonus: ['max HP', 'pct'],
  damage_bonus: ['damage', 'pct'],
  damage_reduction: ['damage resisted', 'pct'],
  dodge_bonus: ['dodge', 'pct'],
  crit_bonus: ['crit chance', 'pct'],
  crit_damage_bonus: ['crit damage', 'pct'],
  magic_resistance: ['magic resist', 'pct'],
  trap_resistance: ['trap resist', 'pct'],
  drop_rate_bonus: ['item drops', 'pct'],
  xp_bonus: ['XP', 'pct'],
  material_bonus: ['materials', 'pct'],
  essence_bonus: ['essence', 'pct'],
  potion_healing_bonus: ['potion healing', 'pct'],
  kill_heal: ['HP healed per kill', 'pct'],
  map_reveal: ['of each floor mapped', 'pct'],
  gear_level_bonus: ['floors better gear', 'num'],
  fov_bonus: ['sight', 'num'],
  starting_potions: ['extra potions', 'num'],
  second_wind: ['second wind', 'num'],
  extra_enemy_groups: ['extra enemy groups', 'num'],
  extra_echoes: ['extra echoes', 'num'],
};

// ---------- text ----------

function townFontSize(ctx) {
  const match = /(\d+(\.\d+)?)px/.exec(ctx.font || '');
  return match ? Number(match[1]) : 12;
}

function townTextWidth(ctx, text) {
  const measured = ctx.measureText ? ctx.measureText(text) : null;
  return measured && measured.width >= 0 ? measured.width : text.length * townFontSize(ctx) * 0.6;
}

// cuts text to the width, marking the cut with ".."
export function fitTownText(ctx, text, maxWidth) {
  let out = String(text ?? '');
  if (!(maxWidth > 0)) return '';
  if (townTextWidth(ctx, out) <= maxWidth) return out;
  while (out.length > 0 && townTextWidth(ctx, `${out}..`) > maxWidth) out = out.slice(0, -1);
  return out ? `${out.trimEnd()}..` : '';
}

// word wraps by measured width; words longer than a line are split
export function wrapTownText(ctx, text, maxWidth) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0 || !(maxWidth > 0)) return [];
  const lines = [];
  let current = '';
  for (let word of words) {
    const joined = current ? `${current} ${word}` : word;
    if (townTextWidth(ctx, joined) <= maxWidth) {
      current = joined;
      continue;
    }
    if (current) lines.push(current);
    while (word.length > 1 && townTextWidth(ctx, word) > maxWidth) {
      let cut = word.length - 1;
      while (cut > 1 && townTextWidth(ctx, word.slice(0, cut)) > maxWidth) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    current = word;
  }
  if (current) lines.push(current);
  return lines;
}

function townFont(ctx, size, bold = false) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px monospace`;
}

function townText(ctx, text, x, y, maxWidth, size, color, align = 'left', bold = false) {
  townFont(ctx, size, bold);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(fitTownText(ctx, text, maxWidth), Math.round(x), Math.round(y));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function townNumber(n) {
  const v = Math.floor(Number(n) || 0);
  return Math.abs(v) >= 10000 ? `${Math.floor(v / 1000)}k` : String(v);
}

// ---------- shapes ----------

// 1px pixel frame with notched corners
function townFrame(ctx, x, y, w, h, fill, edge) {
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = edge;
  ctx.fillRect(x + 3, y, w - 6, 1);
  ctx.fillRect(x + 3, y + h - 1, w - 6, 1);
  ctx.fillRect(x, y + 3, 1, h - 6);
  ctx.fillRect(x + w - 1, y + 3, 1, h - 6);
  for (const [cx, cy] of [[x + 1, y + 1], [x + w - 3, y + 1], [x + 1, y + h - 3], [x + w - 3, y + h - 3]]) {
    ctx.fillRect(cx, cy, 2, 2);
  }
}

// code-drawn material glyphs inside a 12px box, so costs need no abbreviations
function townGlyph(ctx, kind, x, y) {
  const px = Math.round(x);
  const py = Math.round(y);
  const poly = (color, points) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([dx, dy], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy)));
    ctx.closePath();
    ctx.fill();
  };
  if (kind === 'timber') {
    ctx.fillStyle = '#8a6434';
    ctx.fillRect(px, py + 3, 12, 7);
    ctx.fillStyle = MATERIAL_COLORS.timber;
    ctx.fillRect(px + 8, py + 3, 4, 7);
    ctx.fillStyle = '#8a6434';
    ctx.fillRect(px + 9, py + 5, 2, 3);
  } else if (kind === 'stone') {
    poly(MATERIAL_COLORS.stone, [[1, 11], [0, 6], [4, 2], [9, 3], [12, 8], [10, 11]]);
  } else if (kind === 'iron') {
    poly(MATERIAL_COLORS.iron, [[0, 10], [3, 4], [9, 4], [12, 10]]);
    ctx.fillStyle = '#d3e2ea';
    ctx.fillRect(px + 4, py + 5, 4, 1);
  } else if (kind === 'crystal') {
    poly(MATERIAL_COLORS.crystal, [[6, 0], [11, 5], [6, 12], [1, 5]]);
  } else if (kind === 'aether') {
    poly(MATERIAL_COLORS.aether, [[6, 0], [8, 4], [12, 6], [8, 8], [6, 12], [4, 8], [0, 6], [4, 4]]);
  } else {
    // essence: a small flame
    poly('#6fd3c4', [[6, 0], [10, 6], [9, 10], [6, 12], [3, 10], [2, 6]]);
  }
}

// draws "glyph value" chips, wrapping inside maxWidth. returns the height used.
// with draw false it only measures.
function townChips(ctx, chips, x, y, maxWidth, draw = true) {
  if (chips.length === 0) return 0;
  townFont(ctx, 12);
  let cx = 0;
  let line = 0;
  for (const chip of chips) {
    const w = 16 + townTextWidth(ctx, chip.value) + 10;
    if (cx > 0 && cx + w - 10 > maxWidth) {
      cx = 0;
      line++;
    }
    if (draw) {
      townGlyph(ctx, chip.kind, x + cx, y + line * 18 + 2);
      townText(ctx, chip.value, x + cx + 16, y + line * 18 + 9, maxWidth - cx - 16, 12, chip.color);
    }
    cx += w;
  }
  return (line + 1) * 18;
}

function townCostChips(save, cost, essence) {
  const chips = [];
  for (const mat of MATERIALS) {
    const need = cost?.[mat];
    if (!(need > 0)) continue;
    const have = save.materials?.[mat] || 0;
    chips.push({ kind: mat, value: `${need} (have ${townNumber(have)})`, color: have >= need ? TOWN_UI.met : TOWN_UI.unmet });
  }
  if (essence > 0) {
    const have = save.currency || 0;
    chips.push({ kind: 'essence', value: `${essence} (have ${townNumber(have)})`, color: have >= essence ? TOWN_UI.met : TOWN_UI.unmet });
  }
  return chips;
}

function townAmountChips(amounts) {
  const chips = [];
  for (const kind of [...MATERIALS, 'essence']) {
    if (amounts?.[kind] > 0) chips.push({ kind, value: `+${townNumber(amounts[kind])}`, color: TOWN_UI.text });
  }
  return chips;
}

function townCanAfford(save, cost, essence = 0) {
  return MATERIALS.every(m => (save.materials?.[m] || 0) >= (cost?.[m] || 0)) && (save.currency || 0) >= essence;
}

// an unaffordable price says where the missing materials come from
function townShortLines(save, cost) {
  const short = MATERIALS.filter(m => (save.materials?.[m] || 0) < (cost?.[m] || 0));
  if (short.length === 0) return [];
  return [{ text: `Monsters and cleared floors below drop ${short.join(', ')}.`, color: TOWN_UI.amber }];
}

// cost helpers in services may return a bare material map or { cost, essence }
function townPrice(raw) {
  if (raw === null || raw === undefined) return { cost: null, essence: 0 };
  if (typeof raw === 'number') return { cost: null, essence: raw };
  const cost = raw.cost && typeof raw.cost === 'object' ? raw.cost : raw;
  return { cost, essence: raw.essence || 0 };
}

// ---------- shared actions ----------

function townSucceeded(result) {
  return result === true || result?.ok === true;
}

// a refusal only sets the notice; a change asks the controller to persist
function townApply(game, result, message) {
  const panel = game.townPanel;
  if (!townSucceeded(result)) {
    if (panel) panel.notice = result?.reason || 'That cannot be done right now.';
    return false;
  }
  game.townDirty = true;
  if (panel) panel.notice = message || '';
  return true;
}

function townIntentAndClose(game, intent) {
  game.townIntent = intent;
  game.townPanel = null;
}

function townRefuse(game, reason) {
  if (game.townPanel) game.townPanel.notice = reason;
}

function townEnterSub(game, sub, cursor = 0) {
  const panel = game.townPanel;
  panel.sub = sub;
  panel.cursor = cursor;
  panel.scroll = 0;
}

function townBack(game) {
  const panel = game.townPanel;
  panel.notice = '';
  if (panel.sub.stage === 'actions') panel.sub = null;
  else panel.sub = { stage: 'actions', target: panel.sub.target };
  panel.cursor = 0;
  panel.scroll = 0;
}

// ---------- wishes ----------

function townWishEntries(game, villagerId) {
  const save = game.saveData;
  const town = getTown(save);
  const status = getVillagerStatus(save, villagerId);
  const def = VILLAGER_DEFS[villagerId];
  if (!status || !def) return [];
  return (status.wishes || []).map((w, i) => {
    if (!w.revealed) {
      return { title: '???', muted: true, lines: [{ text: `Talk to ${def.name} to learn this wish.` }] };
    }
    const check = w.wish.check || {};
    const entry = {
      title: w.wish.text,
      wrapTitle: true,
      right: w.met ? 'Met' : 'Unmet',
      rightColor: w.met ? TOWN_UI.met : TOWN_UI.unmet,
      lines: [],
      key: `wish${i}`,
    };
    if (check.kind === 'deed' && !w.met) {
      entry.lines.push({ text: `So far: ${Math.min(town.deeds?.[check.stat] || 0, check.count)} of ${check.count}` });
    }
    if (check.kind === 'give' && !w.met) {
      entry.cost = check.cost;
      entry.confirmLabel = 'Deliver';
      entry.confirm = (g) => townApply(g, deliverWish(g.saveData, villagerId, w.wish.id), `Delivered to ${def.name}.`);
    }
    return entry;
  });
}

function townGiftEntry(town, villagerId) {
  const gift = VILLAGER_GIFTS[villagerId];
  const earned = town.villagers?.[villagerId]?.gift === true;
  return {
    title: earned ? `Gift: ${gift.name}` : 'A gift',
    muted: !earned,
    right: earned ? 'Earned' : '',
    rightColor: TOWN_UI.met,
    lines: [{ text: earned ? gift.text : 'Grant all three wishes at once to earn it.' }],
  };
}

// ---------- build ----------

function townBuildEntries(game, panel, town) {
  const save = game.saveData;
  if (panel.tab === 0) {
    return Object.entries(BUILDING_DEFS).map(([type, def]) => {
      const built = town.buildings.find(b => b.type === type);
      if (built) {
        return {
          title: def.name, right: `Built, level ${built.level}`, rightColor: TOWN_UI.met, muted: true,
          confirm: (g) => townRefuse(g, `The ${def.name} is already standing.`),
        };
      }
      if (!isBlueprintKnown(save, type)) {
        return {
          title: '???', muted: true,
          lines: [{ text: 'Someone below remembers how to build this.' }],
          confirm: (g) => townRefuse(g, 'No one here remembers how to build that yet.'),
        };
      }
      return {
        title: def.name, cost: def.costs[0], lines: [{ text: def.blurb }, ...townShortLines(save, def.costs[0])],
        confirmLabel: 'Place',
        confirm: (g) => {
          if (!townCanAfford(g.saveData, def.costs[0])) return townRefuse(g, `Not enough materials for the ${def.name}.`);
          return townIntentAndClose(g, { type: 'build', kind: 'building', buildingType: type });
        },
      };
    });
  }

  if (panel.tab === 1) {
    const known = new Set(town.designs || []);
    const entries = [];
    let locked = 0;
    for (const [type, def] of Object.entries(DECOR_DEFS)) {
      if (!def.starter && !known.has(type)) {
        locked++;
        continue;
      }
      const free = Object.keys(def.cost).length === 0;
      entries.push({
        title: def.name, cost: def.cost, lines: townShortLines(save, def.cost),
        right: free ? 'Free' : '', rightColor: TOWN_UI.met,
        confirmLabel: 'Place',
        confirm: (g) => {
          if (!townCanAfford(g.saveData, def.cost)) return townRefuse(g, `Not enough materials for a ${def.name}.`);
          return townIntentAndClose(g, { type: 'build', kind: 'decor', decorType: type });
        },
      });
    }
    if (locked > 0) {
      entries.push({ title: `${locked} more design${locked === 1 ? '' : 's'}`, muted: true, lines: [{ text: 'Still held in echoes below.' }] });
    }
    return entries;
  }

  const entries = town.buildings.filter(b => BUILDING_DEFS[b.type]).map(b => ({
    title: `Move ${BUILDING_DEFS[b.type].name}`, right: 'Free', rightColor: TOWN_UI.met,
    confirmLabel: 'Move',
    confirm: (g) => townIntentAndClose(g, { type: 'move', buildingId: b.id }),
  }));
  if (entries.length === 0) entries.push({ title: 'No buildings to move yet', muted: true });
  entries.push({
    title: 'Remove decor', lines: [{ text: 'Refunded in full.' }],
    confirmLabel: 'Remove',
    confirm: (g) => {
      if (getTown(g.saveData).decor.length === 0) return townRefuse(g, 'There is no decor to remove.');
      return townIntentAndClose(g, { type: 'removeDecor' });
    },
  });
  return entries;
}

// ---------- building services ----------

function townStatLines(item) {
  const stats = Object.entries(item?.statBonuses || {}).map(([k, v]) => `${v >= 0 ? '+' : ''}${v} ${k}`);
  return stats.length ? stats.join('  ') : 'No bonuses';
}

function townForgeEntries(game, panel, town, level) {
  const save = game.saveData;
  const items = (getServiceItems(save, game.townCarried || []) || []).filter(Boolean);
  // a melded or vanished item must not stay selected
  if (panel.sub && !items.includes(panel.sub.target)) panel.sub = null;

  if (!panel.sub) {
    if (items.length === 0) return [{ title: 'No gear to work on', muted: true, lines: [{ text: 'Bring gear back from below, or stash it.' }] }];
    return items.map(item => ({
      title: item.name, titleColor: getRarityColor(item.rarity),
      lines: [{ text: `${formatSlotName(item.slot || 'item')}: ${townStatLines(item)}` }],
      confirmLabel: 'Work on',
      confirm: (g) => townEnterSub(g, { stage: 'actions', target: item }),
    }));
  }

  const target = panel.sub.target;
  const header = {
    heading: true, title: target.name, titleColor: getRarityColor(target.rarity),
    lines: [{ text: townStatLines(target) }],
  };

  if (panel.sub.stage === 'fodder') {
    const others = items.filter(i => i !== target);
    const list = others.map(item => ({
      title: item.name, titleColor: getRarityColor(item.rarity),
      lines: [{ text: townStatLines(item) }],
      confirmLabel: 'Preview',
      confirm: (g) => townEnterSub(g, { stage: 'confirm', target, fodder: item }),
    }));
    if (list.length === 0) list.push({ title: 'Nothing else to meld in', muted: true });
    return [{ heading: true, title: 'Choose what to break down', lines: [{ text: `Into ${target.name}` }] }, ...list];
  }

  if (panel.sub.stage === 'confirm') {
    const fodder = panel.sub.fodder;
    if (!items.includes(fodder)) {
      panel.sub = { stage: 'actions', target };
      return townForgeEntries(game, panel, town, level);
    }
    const preview = getMeldPreview(save, target, fodder, game.townCarried || []);
    const lines = preview?.ok
      ? [
        { text: `Now:   ${townStatLines(target)}` },
        { text: `After: ${townStatLines(preview)}`, color: TOWN_UI.met },
        { text: `${fodder.name} is destroyed for good.`, color: TOWN_UI.unmet },
      ]
      : [{ text: preview?.reason || 'These cannot be melded.', color: TOWN_UI.unmet }];
    const rows = [
      { heading: true, title: target.name, titleColor: getRarityColor(target.rarity), lines },
      { title: 'Cancel', confirmLabel: 'Cancel', confirm: (g) => townEnterSub(g, { stage: 'actions', target }) },
    ];
    if (preview?.ok) {
      rows.push({
        title: `Yes, destroy ${fodder.name}`, titleColor: TOWN_UI.unmet, wrapTitle: true,
        confirmLabel: 'Meld',
        confirm: (g) => {
          // the services splice carried items out of the list they are handed
          const done = townApply(g, meldItems(g.saveData, target, fodder, g.townCarried || []), `Melded into ${target.name}.`);
          if (done) townEnterSub(g, { stage: 'actions', target });
        },
      });
    }
    return rows;
  }

  const carried = game.townCarried || [];
  const temper = getTemperCost(save, target);
  const rows = [header];
  if (temper) {
    rows.push({
      title: `Temper to +${(target.temper || 0) + 1}`, cost: temper.cost, essence: temper.essence,
      lines: [{ text: 'Raises the main stat by 1.' }],
      confirmLabel: 'Temper',
      confirm: (g) => townApply(g, temperItem(g.saveData, target, carried), 'Tempered.'),
    });
  } else {
    rows.push({ title: 'Fully tempered', muted: true });
  }
  if (level >= 2) {
    rows.push({
      title: 'Meld another item into it', lines: [{ text: 'Half its bonuses carry over. It is destroyed.' }],
      confirmLabel: 'Choose',
      confirm: (g) => townEnterSub(g, { stage: 'fodder', target }),
    });
  } else {
    rows.push({ title: 'Meld', muted: true, lines: [{ text: 'Needs a level 2 Forge.' }] });
  }
  if (level >= 3) {
    const ascend = getAscendCost(save, target);
    if (ascend) {
      rows.push({
        title: 'Ascend rarity', cost: ascend.cost, essence: ascend.essence,
        lines: [{ text: 'Next rarity, all stats x1.25. Epic is the limit.' }],
        confirmLabel: 'Ascend',
        confirm: (g) => townApply(g, ascendItem(g.saveData, target, carried), 'Ascended.'),
      });
    } else {
      rows.push({ title: 'Cannot rise any higher', muted: true });
    }
  } else {
    rows.push({ title: 'Ascend', muted: true, lines: [{ text: 'Needs a level 3 Forge.' }] });
  }
  return rows;
}

function townBrewEntries(game, town, level) {
  const limit = getBrewLimit(game.saveData);
  const brews = town.prep?.brews || {};
  const packed = Object.values(brews).reduce((a, b) => a + (b || 0), 0);
  const rows = Object.entries(BREW_DEFS).map(([id, def]) => {
    if (def.unlock > level) return { title: def.name, muted: true, lines: [{ text: `Needs a level ${def.unlock} Apothecary.` }] };
    const count = brews[id] || 0;
    return {
      title: def.name, right: count > 0 ? `x${count} packed` : '', rightColor: TOWN_UI.amber,
      cost: def.cost, essence: def.essence,
      confirmLabel: 'Brew',
      confirm: (g) => townApply(g, brewPotion(g.saveData, id), `Packed ${def.name}.`),
      secondaryLabel: count > 0 ? 'Unbrew' : '',
      secondary: (g) => townApply(g, unbrewPotion(g.saveData, id), `Unpacked ${def.name}.`),
    };
  });
  return [{ heading: true, title: `Packed for the next run: ${packed} of ${limit}` }, ...rows];
}

function townTomeEntries(game, town, level) {
  const known = new Set(town.tomes?.known || []);
  const slotted = new Set(town.tomes?.slotted || []);
  const rows = [{ heading: true, title: `Studying ${slotted.size} of ${getTomeSlots(game.saveData)}` }];
  for (const [id, def] of Object.entries(TOME_DEFS)) {
    if (known.has(id)) {
      const on = slotted.has(id);
      rows.push({
        title: def.name, right: on ? 'Studying' : 'Shelved', rightColor: on ? TOWN_UI.met : TOWN_UI.muted,
        lines: [{ text: def.text }],
        confirmLabel: on ? 'Shelve' : 'Study',
        confirm: (g) => townApply(g, toggleTome(g.saveData, id), on ? `Shelved ${def.name}.` : `Studying ${def.name}.`),
      });
    } else if (def.unlock > level) {
      rows.push({ title: def.name, muted: true, lines: [{ text: `Needs a level ${def.unlock} Library.` }] });
    } else {
      rows.push({
        title: def.name, cost: def.cost, lines: [{ text: def.text }],
        confirmLabel: 'Learn',
        confirm: (g) => townApply(g, learnTome(g.saveData, id), `Learned ${def.name}.`),
      });
    }
  }
  const pages = LORE_PAGES.filter(p => (town.lore || []).includes(p.id));
  rows.push({ heading: true, title: `Memories recovered: ${pages.length} of ${LORE_PAGES.length}` });
  for (const page of pages) rows.push({ title: page.title, lines: [{ text: page.text }] });
  return rows;
}

function townToggleEntries(defs, ids, chosen, describe, labels, toggle) {
  return ids.filter(id => defs[id]).map(id => {
    const def = defs[id];
    const on = chosen.includes(id);
    return {
      title: def.name, right: on ? labels.on : '', rightColor: TOWN_UI.met,
      lines: describe(def),
      confirmLabel: on ? labels.undo : labels.pick,
      confirm: (g) => townApply(g, toggle(g.saveData, id), on ? `Dropped ${def.name}.` : `Took ${def.name}.`),
    };
  });
}

function townRewardText(reward) {
  return Object.entries(reward || {}).map(([k, v]) => `${v} ${k}`).join(', ');
}

function townMarketEntries(game, panel, town) {
  const save = game.saveData;
  const stock = town.offers?.market || [];
  const rows = [{ heading: true, title: 'Wares' }];
  stock.forEach((ware, index) => {
    const isDesign = ware?.kind === 'design';
    const item = ware?.item;
    const name = isDesign ? `${DECOR_DEFS[ware.designType]?.name} design` : item?.name;
    if (!ware || (isDesign ? !DECOR_DEFS[ware.designType] : !item)) return;
    if (ware.sold) {
      rows.push({ title: name, muted: true, right: 'Sold', confirm: (g) => townRefuse(g, 'Already sold.') });
      return;
    }
    rows.push({
      title: name, titleColor: isDesign ? TOWN_UI.amber : getRarityColor(item.rarity),
      lines: [{ text: isDesign ? 'A new decoration for the town.' : item.type === 'consumable' ? 'Goes to your stash.' : townStatLines(item) }],
      essence: ware.price,
      confirmLabel: 'Buy',
      confirm: (g) => townApply(g, buyMarketItem(g.saveData, index), isDesign ? `Learned the ${name}.` : `Bought ${name}. It is in your stash.`),
    });
  });
  if (rows.length === 1) rows.push({ title: 'Sold out', muted: true, lines: [{ text: 'New stock arrives after your next run.' }] });

  const sources = MATERIALS;
  const targets = MATERIALS.filter(m => m !== 'aether');
  const trade = panel.trade;
  const rate = getTradeRate(save);
  const cycle = (list, value, dx) => list[(list.indexOf(value) + dx + list.length) % list.length];
  rows.push({ heading: true, title: `Trade materials, ${rate} for 1` });
  rows.push({
    title: `Give: ${trade.from}`, chips: [{ kind: trade.from, value: townNumber(save.materials?.[trade.from]), color: TOWN_UI.text }],
    adjust: (g, dx) => { trade.from = cycle(sources, trade.from, dx); },
  });
  rows.push({
    title: `Get: ${trade.to}`, chips: [{ kind: trade.to, value: townNumber(save.materials?.[trade.to]), color: TOWN_UI.text }],
    adjust: (g, dx) => { trade.to = cycle(targets, trade.to, dx); },
  });
  rows.push({
    title: `Lots: ${trade.lots}`,
    adjust: (g, dx) => { trade.lots = Math.max(1, Math.min(99, trade.lots + dx)); },
  });
  rows.push({
    title: `Trade ${trade.lots * rate} ${trade.from} for ${trade.lots} ${trade.to}`, wrapTitle: true,
    confirmLabel: 'Trade',
    confirm: (g) => townApply(g, tradeMaterials(g.saveData, trade.from, trade.to, trade.lots), 'Traded.'),
  });
  return rows;
}

function townServiceEntries(game, panel, town, type) {
  const rows = townWorkRows(game, panel, town, type);
  const text = WISH_OUTPUT_TEXT[type];
  if (!text || !town.buildings.some(b => b.type === type)) return rows;
  const mult = getOutputMultiplier(game.saveData, type);
  return [...rows, { title: `Output x${mult.toFixed(1)}`, lines: [{ text }] }];
}

function townWorkRows(game, panel, town, type) {
  const save = game.saveData;
  const def = BUILDING_DEFS[type];
  const building = town.buildings.find(b => b.type === type);
  if (!building) return [{ title: `The ${def.name} is not built yet`, muted: true, lines: [{ text: def.blurb }] }];
  const level = getEffectiveLevel(save, type);

  if (type === 'forge') return townForgeEntries(game, panel, town, level);
  if (type === 'apothecary') return townBrewEntries(game, town, level);
  if (type === 'library') return townTomeEntries(game, town, level);
  if (type === 'shrine') {
    const chosen = town.prep?.blessings || [];
    const rows = townToggleEntries(BLESSING_DEFS, Object.keys(BLESSING_DEFS), chosen,
      d => [{ text: d.text }], { on: 'Carried', pick: 'Accept', undo: 'Return' }, toggleBlessing);
    const power = level >= 2 ? ', 50% stronger' : '';
    return [{ heading: true, title: `Carrying ${chosen.length} of ${getBlessingSlots(save)}${power}` }, ...rows];
  }
  if (type === 'tavern') {
    const offers = town.offers?.rumors || [];
    const current = town.prep?.rumor || null;
    const rows = townToggleEntries(RUMOR_DEFS, offers, current ? [current] : [],
      d => [{ text: `Risk: ${d.risk}`, color: TOWN_UI.unmet }, { text: `Reward: ${d.reward}`, color: TOWN_UI.met }],
      { on: 'Chosen', pick: 'Follow', undo: 'Forget' },
      (s, id) => chooseRumor(s, getTown(s).prep.rumor === id ? null : id));
    if (rows.length === 0) rows.push({ title: 'No rumors tonight', muted: true, lines: [{ text: 'Come back after your next run.' }] });
    return [{ heading: true, title: 'One rumor per run. Both halves apply.' }, ...rows];
  }
  if (type === 'barracks') {
    const offers = town.offers?.bounties || [];
    const rows = townToggleEntries(BOUNTY_DEFS, offers, town.prep?.bounties || [],
      d => [{ text: d.text }, { text: `Pays ${townRewardText(d.reward)}`, color: TOWN_UI.amber }],
      { on: 'Taken', pick: 'Take', undo: 'Drop' }, toggleBounty);
    if (rows.length === 0) rows.push({ title: 'No bounties posted', muted: true, lines: [{ text: 'Come back after your next run.' }] });
    return [{ heading: true, title: `Next run. Drills: ${def.levelText[level - 1].split('.')[0]}.` }, ...rows];
  }
  if (type === 'market') return townMarketEntries(game, panel, town);

  // farm, mine and watchtower work on their own
  const mult = getOutputMultiplier(save, type);
  return [
    { title: `Working at level ${level}`, lines: [{ text: def.levelText[level - 1] || '' }] },
    { title: `Output x${mult.toFixed(1)}`, lines: [{ text: 'Works on its own. Each wish that holds adds 10%.' }] },
  ];
}

function townUpgradeEntries(game, town, type) {
  const def = BUILDING_DEFS[type];
  const building = town.buildings.find(b => b.type === type);
  if (!building) return [{ title: 'Build it first', muted: true, lines: [{ text: def.blurb }] }];
  const rows = [{ heading: true, title: `Now: level ${building.level}`, lines: [{ text: def.levelText[building.level - 1] || '' }] }];
  if (building.level >= MAX_BUILDING_LEVEL) {
    rows.push({ title: 'Fully upgraded', muted: true, confirm: (g) => townRefuse(g, `The ${def.name} cannot go higher.`) });
  } else {
    rows.push({
      title: `Upgrade to level ${building.level + 1}`,
      cost: def.costs[building.level],
      lines: [{ text: def.levelText[building.level], color: TOWN_UI.met }, ...townShortLines(game.saveData, def.costs[building.level])],
      confirmLabel: 'Upgrade',
      confirm: (g) => townApply(g, upgradeBuilding(g.saveData, building.id), `${def.name} upgraded.`),
    });
  }
  return rows;
}

function townWishTabEntries(game, town, type) {
  const villagerId = BUILDING_DEFS[type].villager;
  const status = getVillagerStatus(game.saveData, villagerId);
  const name = VILLAGER_DEFS[villagerId].name;
  if (!status?.rescued) return [{ title: `${name} is still below`, muted: true, lines: [{ text: 'Find their echo to hear their wishes.' }] }];
  return [
    { heading: true, title: `${name}: ${TOWN_MOODS[status.mood] || status.mood}` },
    ...townWishEntries(game, villagerId),
    townGiftEntry(town, villagerId),
  ];
}

// ---------- ledger, beacon, gate, bridge, shelter, homecoming ----------

function townLedgerEntries(game, panel, town) {
  const save = game.saveData;
  if (panel.tab === 0) {
    const r = getRestoration(save);
    const rows = [{ title: `${TOWN_NAME} is ${r.percent}% restored`, lines: [{ text: 'Homes and granted wishes raise it.' }], bar: { frac: r.percent / 100 } }];
    for (const [key, label] of Object.entries(TOWN_PART_NAMES)) {
      const part = r[key] || { have: 0, total: 0 };
      rows.push({ title: label, right: `${part.have} of ${part.total}`, rightColor: part.have >= part.total ? TOWN_UI.met : TOWN_UI.muted, bar: { frac: part.total ? part.have / part.total : 0 } });
    }
    return rows;
  }
  const rows = [];
  let missing = 0;
  for (const [id, def] of Object.entries(VILLAGER_DEFS)) {
    const status = getVillagerStatus(save, id);
    if (!status?.rescued) {
      missing++;
      continue;
    }
    rows.push({ heading: true, title: `${def.name}, ${def.role}`, lines: [{ text: TOWN_MOODS[status.mood] || status.mood, color: TOWN_UI.amber }] });
    rows.push(...townWishEntries(game, id));
  }
  if (rows.length === 0) rows.push({ title: 'No one has come home yet', muted: true, lines: [{ text: 'Echoes below hold the people of the town.' }] });
  else if (missing > 0) rows.push({ title: `${missing} still below`, muted: true, lines: [{ text: 'Echoes below hold them.' }] });
  return rows;
}

function townBeaconEntries(game, panel, town) {
  const save = game.saveData;
  const level = town.beacon?.level || 0;
  const progress = town.beacon?.progress || 0;
  const need = getBeaconCost(level);
  const bonus = (n) => `+${Math.round(n * BEACON_ESSENCE_PER_LEVEL * 100)}% essence`;
  const amount = TOWN_AMOUNTS[panel.amount];
  const rows = [{
    heading: true, title: `Beacon level ${level}: ${bonus(level)}`,
    lines: [{ text: `Next level gives ${bonus(level + 1)}. Fuel: ${progress} of ${need}.` }],
    bar: { frac: need ? progress / need : 0 },
  }];
  for (const mat of MATERIALS) {
    const have = save.materials?.[mat] || 0;
    rows.push({
      title: `Feed ${amount} ${mat}`, right: `+${BEACON_MATERIAL_VALUE[mat] * amount} fuel`, rightColor: TOWN_UI.amber,
      chips: [{ kind: mat, value: townNumber(have), color: have > 0 ? TOWN_UI.text : TOWN_UI.faint }],
      confirmLabel: 'Feed',
      adjust: (g, dx) => { panel.amount = Math.max(0, Math.min(TOWN_AMOUNTS.length - 1, panel.amount + dx)); },
      confirm: (g) => {
        const n = Math.min(amount, g.saveData.materials?.[mat] || 0);
        if (n <= 0) return townRefuse(g, `You have no ${mat} to feed.`);
        return townApply(g, feedBeacon(g.saveData, mat, n), `The beacon takes ${n} ${mat}.`);
      },
    });
  }
  const purse = save.currency || 0;
  const essence = amount * BEACON_ESSENCE_PER_POINT;
  rows.push({
    title: `Feed ${essence} essence`, right: `+${amount} fuel`, rightColor: TOWN_UI.amber,
    lines: [{ text: `You hold ${townNumber(purse)} essence.` }],
    confirmLabel: 'Feed',
    adjust: (g, dx) => { panel.amount = Math.max(0, Math.min(TOWN_AMOUNTS.length - 1, panel.amount + dx)); },
    confirm: (g) => {
      const whole = Math.floor(Math.min(essence, g.saveData.currency || 0) / BEACON_ESSENCE_PER_POINT) * BEACON_ESSENCE_PER_POINT;
      if (whole <= 0) return townRefuse(g, `The beacon takes essence ${BEACON_ESSENCE_PER_POINT} at a time.`);
      return townApply(g, feedBeacon(g.saveData, 'essence', whole), `The beacon takes ${whole} essence.`);
    },
  });
  return rows;
}

function townEffectSummary(effects) {
  const parts = [];
  for (const [key, [label, unit]] of Object.entries(TOWN_EFFECT_TEXT)) {
    const v = effects?.[key];
    if (!v) continue;
    const shown = unit === 'pct' ? `${Math.round(v * 100)}%` : `${v}`;
    parts.push(`${v > 0 ? '+' : ''}${shown} ${label}`);
  }
  if (effects?.enemy_hp_mult > 1) parts.push(`enemy HP x${effects.enemy_hp_mult}`);
  if (effects?.enemy_damage_mult > 1) parts.push(`enemy damage x${effects.enemy_damage_mult}`);
  if (effects?.mark_echoes) parts.push('echoes marked');
  if (effects?.reveal_traps) parts.push('traps revealed');
  return parts.join(', ');
}

function townGateEntries(game, panel, town) {
  const unlocked = getUnlockedWaypoints(game.saveData) || [1];
  const floor = unlocked.includes(town.startFloor) ? town.startFloor : unlocked[0] || 1;
  const maxRank = Math.max(1, town.rank?.unlocked || 1);
  const rank = Math.max(1, Math.min(maxRank, town.rank?.selected || 1));
  const rows = [];
  if (town.portal) {
    rows.push({
      title: 'Return through the portal', titleColor: TOWN_UI.amber, lines: [{ text: 'Back to where you left off.' }],
      confirmLabel: 'Return',
      confirm: (g) => townIntentAndClose(g, { type: 'returnPortal' }),
    });
    rows.push({ heading: true, title: 'A new descent closes the portal.', titleColor: TOWN_UI.unmet });
  } else if (game.townSavedRun) {
    rows.push({ heading: true, title: 'A new descent abandons your saved run.', titleColor: TOWN_UI.unmet });
  }
  const locked = WAYPOINT_DEFS.filter(w => !unlocked.includes(w.floor))
    .map(w => ({ text: `Floor ${w.floor} locked: reach it and restore ${w.restoration}%.`, color: TOWN_UI.faint }));
  rows.push({
    title: 'Descend', titleColor: TOWN_UI.amber, right: `Floor ${floor}, rank ${rank}`, rightColor: TOWN_UI.text,
    lines: panel.armed ? [{ text: 'Confirm again to give that up and descend.', color: TOWN_UI.unmet }] : [],
    confirmLabel: panel.armed ? 'Yes, go' : 'Descend',
    confirm: (g) => {
      const waiting = g.hubRunCarryover?.length || 0;
      const losses = [
        town.portal && 'This closes your portal.',
        !town.portal && g.townSavedRun && 'This abandons your saved run.',
        waiting > 0 && `${waiting} run item${waiting === 1 ? '' : 's'} not stashed will be lost.`,
      ].filter(Boolean);
      if (losses.length > 0 && !panel.armed) {
        panel.armed = true;
        return townRefuse(g, `${losses.join(' ')} Confirm again.`);
      }
      return townIntentAndClose(g, { type: 'descend', floor, rank });
    },
  });
  rows.push({
    title: `Start floor: ${floor}`, lines: locked,
    adjust: (g, dx) => {
      const next = unlocked[Math.max(0, Math.min(unlocked.length - 1, unlocked.indexOf(floor) + dx))];
      if (next === undefined || next === town.startFloor) return;
      town.startFloor = next;
      g.townDirty = true;
    },
  });
  rows.push({
    title: `Rank: ${rank}`,
    lines: [{ text: maxRank === 1 ? 'Win a run to unlock rank 2.' : 'Tougher enemies, more essence.', color: TOWN_UI.faint }],
    adjust: (g, dx) => {
      const next = Math.max(1, Math.min(maxRank, rank + dx));
      if (!town.rank || next === town.rank.selected) return;
      town.rank.selected = next;
      g.townDirty = true;
    },
  });

  const prep = town.prep || {};
  const brews = Object.entries(prep.brews || {}).filter(([id, n]) => BREW_DEFS[id] && n > 0).map(([id, n]) => `${n} ${BREW_DEFS[id].name}`);
  const names = (ids, defs) => (ids || []).filter(id => defs[id]).map(id => defs[id].name).join(', ');
  const packed = [
    ['Brews', brews.join(', ')],
    ['Blessings', names(prep.blessings, BLESSING_DEFS)],
    ['Tomes', names(town.tomes?.slotted, TOME_DEFS)],
    ['Rumor', names(prep.rumor ? [prep.rumor] : [], RUMOR_DEFS)],
    ['Bounties', names(prep.bounties, BOUNTY_DEFS)],
  ];
  rows.push({ heading: true, title: 'Prepared for this run' });
  for (const [label, value] of packed) rows.push({ title: label, lines: [{ text: value || 'None', color: value ? TOWN_UI.text : TOWN_UI.faint }] });
  const summary = townEffectSummary(computeTownRunEffects(game.saveData));
  rows.push({ title: 'From the town', lines: [{ text: summary || 'Nothing yet.', color: summary ? TOWN_UI.met : TOWN_UI.faint }] });
  return rows;
}

function townBridgeEntries(game, town) {
  if (town.bridgeRepaired) return [{ title: 'The bridge holds', muted: true, lines: [{ text: 'Both banks are open.' }] }];
  return [{
    title: 'Repair the bridge', cost: BRIDGE_COST,
    lines: [{ text: 'The far bank is good building land.' }],
    confirmLabel: 'Repair',
    confirm: (g) => {
      if (!townApply(g, repairBridge(g.saveData), '')) return;
      townIntentAndClose(g, { type: 'saved' });
    },
  }];
}

function townShelterEntries() {
  const hub = (title, text, screen) => ({
    title, lines: [{ text }], oneTap: true, confirmLabel: 'Open',
    confirm: (g) => townIntentAndClose(g, { type: 'hub', screen }),
  });
  return [
    hub('Stash', 'Gear kept between runs.', 'hubStash'),
    hub('Supplies', 'Spend essence on permanent upgrades.', 'hubShop'),
    hub('Skill Tree', 'Spend skill points.', 'skillTree'),
    hub('Achievements', 'What you have done.', 'hubAchievements'),
    hub('Change class', 'Back to class select.', 'startMenu'),
    { title: 'Ledger', lines: [{ text: 'Restoration and wishes.' }], oneTap: true, confirmLabel: 'Open', confirm: (g) => openTownPanel(g, 'ledger') },
  ];
}

function townFinishHomecoming(game) {
  const town = getTown(game.saveData);
  if (town.homecoming) {
    town.homecoming = null;
    townIntentAndClose(game, { type: 'saved' });
  } else {
    game.townPanel = null;
  }
}

function townHomecomingEntries(game, panel, town) {
  const report = town.homecoming;
  const done = { confirmLabel: 'Continue', confirm: townFinishHomecoming };
  if (!report) return [{ title: 'All is quiet', ...done }];
  const list = (v) => (Array.isArray(v) ? v : []);
  const rows = [{
    title: describeRunCause(report.cause) || 'You made it back',
    wrapTitle: true,
    lines: report.floors ? [{ text: `Floors reached: ${report.floors}` }] : [],
  }];
  const lost = describeLostFollowers(report.lost);
  if (lost) rows.push({ title: lost, titleColor: TOWN_UI.unmet, wrapTitle: true });
  const before = Number(report.restorationBefore) || 0;
  const after = Number(report.restorationAfter) || 0;
  const t = panel.openedAt === null ? 0 : Math.max(0, Math.min(1, (panel.now - panel.openedAt) / TOWN_FILL_MS));
  const shown = Math.round(before + (after - before) * t);
  rows.push({ title: 'Restoration', right: after > before ? `${shown}% (+${after - before})` : `${shown}%`, rightColor: TOWN_UI.amber, bar: { frac: shown / 100, ghost: before / 100 } });
  const chips = townAmountChips(report.income);
  rows.push({ title: 'The town gathered', chips, lines: chips.length ? [] : [{ text: 'Nothing this time.' }] });
  if (report.refunded > 0) rows.push({ title: `Unpacked brews refunded: ${report.refunded}`, lines: [{ text: 'They did not fit in your pack.' }] });
  for (const bounty of list(report.bounties)) {
    const def = BOUNTY_DEFS[typeof bounty === 'string' ? bounty : bounty?.id];
    if (def) rows.push({ title: `Bounty paid: ${def.name}`, chips: townAmountChips(bounty?.reward || def.reward) });
  }
  for (const arrival of list(report.arrivals)) {
    const def = VILLAGER_DEFS[typeof arrival === 'string' ? arrival : arrival?.id];
    if (def) rows.push({ title: `${def.name} came home`, titleColor: TOWN_UI.met, lines: [{ text: `${def.role}. Remembers the ${BUILDING_DEFS[def.building].name}.` }] });
  }
  for (const gift of list(report.gifts)) {
    const id = typeof gift === 'string' ? gift : gift?.id;
    const def = VILLAGER_GIFTS[id];
    if (def) rows.push({ title: `${VILLAGER_DEFS[id].name}'s gift: ${def.name}`, titleColor: TOWN_UI.amber, wrapTitle: true, lines: [{ text: def.text }] });
  }
  return rows.map(row => ({ ...row, ...done }));
}

// ---------- panel table ----------

function townBuildingSubtitle(game, town, type) {
  const def = BUILDING_DEFS[type];
  const villager = VILLAGER_DEFS[def.villager];
  const building = town.buildings.find(b => b.type === type);
  if (!building) return `${villager.name}, ${villager.role}`;
  const capped = getEffectiveLevel(game.saveData, type) < building.level ? `, idle without ${villager.name}` : '';
  return `Level ${building.level}, ${villager.name}${capped}`;
}

function townPanelSpec(id) {
  if (Object.prototype.hasOwnProperty.call(BUILDING_DEFS, id)) {
    return {
      title: () => BUILDING_DEFS[id].name,
      subtitle: (game, town) => townBuildingSubtitle(game, town, id),
      tabs: ['Service', 'Upgrade', 'Wishes'],
      entries: (game, panel, town) => {
        if (panel.tab === 1) return townUpgradeEntries(game, town, id);
        if (panel.tab === 2) return townWishTabEntries(game, town, id);
        return townServiceEntries(game, panel, town, id);
      },
    };
  }
  const specs = {
    build: { title: () => 'Build', tabs: ['Buildings', 'Decor', 'Tools'], entries: townBuildEntries },
    ledger: { title: () => 'Ledger', tabs: ['Town', 'People'], entries: townLedgerEntries },
    shelter: { title: () => 'Shelter', tabs: [], entries: townShelterEntries },
    beacon: { title: () => 'Beacon', tabs: [], entries: townBeaconEntries },
    gate: { title: () => 'The Gate', tabs: [], entries: townGateEntries },
    bridge: { title: () => 'Broken Bridge', tabs: [], entries: (game, panel, town) => townBridgeEntries(game, town) },
    homecoming: { title: () => 'Homecoming', tabs: [], entries: townHomecomingEntries },
    dialogue: { title: () => '', tabs: [], entries: () => [] },
  };
  return Object.prototype.hasOwnProperty.call(specs, id) ? specs[id] : null;
}

export const TOWN_PANEL_IDS = ['build', 'forge', 'apothecary', 'library', 'shrine', 'tavern', 'barracks', 'market', 'farm', 'mine', 'watchtower', 'ledger', 'shelter', 'beacon', 'gate', 'bridge', 'dialogue', 'homecoming'];

export function openTownPanel(game, panelId, args) {
  if (!TOWN_PANEL_IDS.includes(panelId)) return false;
  const spec = townPanelSpec(panelId);
  const safeArgs = args && typeof args === 'object' ? args : {};
  const tab = Number.isInteger(safeArgs.tab) && safeArgs.tab >= 0 && safeArgs.tab < spec.tabs.length ? safeArgs.tab : 0;
  game.townPanel = {
    id: panelId, tab, tabCount: Math.max(1, spec.tabs.length), cursor: 0, scroll: 0,
    args: safeArgs, notice: '', selected: '', sub: null, armed: false,
    amount: 2, trade: { from: 'timber', to: 'stone', lots: 1 },
    beat: 0, page: 0, pageCount: 1, choosing: false, openedAt: null, now: 0,
  };
  if (panelId === 'dialogue' && townBeats(game.townPanel).length === 0) game.townPanel.choosing = townChoices(game.townPanel).length > 0;
  return true;
}

export function closeTownPanel(game) {
  game.townPanel = null;
}

// entries plus the cursor clamped onto a selectable one
function townBuildList(game) {
  const panel = game.townPanel;
  const spec = townPanelSpec(panel.id);
  const entries = spec.entries(game, panel, getTown(game.saveData));
  const selectable = entries.map((e, i) => (e.heading ? -1 : i)).filter(i => i >= 0);
  panel.cursor = Math.max(0, Math.min(selectable.length - 1, Math.floor(panel.cursor) || 0));
  const index = selectable.length ? selectable[panel.cursor] : -1;
  const entry = index >= 0 ? entries[index] : null;
  panel.selected = entry ? [entry.title, ...(entry.lines || []).map(l => l.text)].join(' ') : '';
  return { spec, entries, selectable, index, entry };
}

// ---------- dialogue ----------

// drops this scene and every one queued behind it
function townSkipStory(game) {
  game.townPanel = null;
  game.townIntent = { type: 'skipStory' };
  return null;
}

function townBeats(panel) {
  return Array.isArray(panel.args.beats) ? panel.args.beats.filter(b => b && b.text) : [];
}

function townChoices(panel) {
  return Array.isArray(panel.args.choices) ? panel.args.choices.filter(c => c && c.label) : [];
}

// ends the beats once; onDone may replace the panel, which then wins
function townFinishBeats(game) {
  const panel = game.townPanel;
  if (!panel.done) {
    panel.done = true;
    if (typeof panel.args.onDone === 'function') panel.args.onDone(game);
  }
  if (game.townPanel !== panel) return;
  if (townChoices(panel).length > 0) {
    panel.choosing = true;
    panel.cursor = 0;
  } else {
    game.townPanel = null;
  }
}

function townPickChoice(game, choice) {
  game.townPanel = null;
  if (!choice) return;
  if (typeof choice.onSelect === 'function') choice.onSelect(game);
  else if (choice.panel) openTownPanel(game, choice.panel, choice.args);
  else if (choice.intent) game.townIntent = choice.intent;
}

function townDialogueAction(game, action) {
  const panel = game.townPanel;
  const choices = townChoices(panel);
  const confirm = action.type === 'inventoryConfirm' || action.type === 'wait';
  if (panel.choosing) {
    if (action.type === 'close') game.townPanel = null;
    else if (action.type === 'move' && Number.isFinite(action.dy)) panel.cursor = Math.max(0, Math.min(choices.length - 1, panel.cursor + Math.sign(action.dy)));
    else if (confirm) townPickChoice(game, choices[panel.cursor]);
    return;
  }
  if (action.type === 'inventoryDrop' && panel.args.skippable) {
    townSkipStory(game);
  } else if (action.type === 'close') {
    townFinishBeats(game);
  } else if (confirm) {
    if (panel.page < panel.pageCount - 1) panel.page++;
    else if (panel.beat < townBeats(panel).length - 1) {
      panel.beat++;
      panel.page = 0;
      panel.pageCount = 1;
    } else townFinishBeats(game);
  }
}

// painted on first use for hosts that have not registered the town art
let townPortraitCache = null;

function townPortraitSprite(game, id) {
  const key = `villager_${id}_0`;
  const known = game.sprites?.get?.(key);
  if (known) return known;
  if (typeof document === 'undefined') return null;
  if (!townPortraitCache) {
    townPortraitCache = buildTownSceneSprites((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }));
  }
  return townPortraitCache[key] || null;
}

function townPortrait(game, ctx, id, x, y, size) {
  townFrame(ctx, x, y, size, size, '#140f0a', TOWN_UI.frame);
  const sprite = id ? townPortraitSprite(game, id) : null;
  if (sprite) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sprite, x + 4, y + 4, size - 8, size - 8);
    return;
  }
  const u = Math.floor(size / 8);
  ctx.fillStyle = TOWN_UI.muted;
  ctx.fillRect(x + u * 3, y + u * 2, u * 2, u * 2);
  ctx.fillRect(x + u * 2, y + u * 5, u * 4, u * 2);
}

function townDrawDialogue(game) {
  const ctx = game.ctx;
  const panel = game.townPanel;
  const { width: cw, height: ch } = game.canvas;
  const beats = townBeats(panel);
  const choices = townChoices(panel);
  const w = Math.min(640, cw - 12);
  const x = Math.floor((cw - w) / 2);
  const beat = beats[Math.min(panel.beat, beats.length - 1)] || null;
  const speakerId = String(beat?.speaker || panel.args.speaker || '').toLowerCase();
  const villager = Object.prototype.hasOwnProperty.call(VILLAGER_DEFS, speakerId) ? VILLAGER_DEFS[speakerId] : null;
  const name = villager ? villager.name : String(beat?.speaker || panel.args.speaker || '');
  const portrait = 56;
  const lineH = 20;
  const textW = w - 24;

  townFont(ctx, 14);
  const lines = wrapTownText(ctx, beat?.text || '', textW);
  const perPage = Math.max(2, Math.min(5, Math.floor((ch * 0.35) / lineH)));
  panel.pageCount = Math.max(1, Math.ceil(lines.length / perPage));
  panel.page = Math.min(panel.page, panel.pageCount - 1);
  // at the choices the last page read stays up
  const shown = lines.slice(panel.page * perPage, (panel.page + 1) * perPage);
  const textH = shown.length * lineH;
  const head = portrait + 20;
  const choiceH = TOWN_BUTTON_H + 6;
  const room = ch - 12 - head - textH - 16;
  const visible = panel.choosing ? Math.max(1, Math.min(choices.length, Math.floor(room / choiceH))) : 0;
  const h = Math.min(ch - 12, head + textH + (panel.choosing ? visible * choiceH + 12 : 34));
  const y = ch - h - 6;

  ctx.fillStyle = 'rgba(8, 5, 3, 0.4)';
  ctx.fillRect(0, 0, cw, ch);
  registerRegion(game, 0, 0, cw, ch, panel.choosing ? { type: 'close' } : { type: 'inventoryConfirm' });
  townFrame(ctx, x, y, w, h, TOWN_UI.panel, TOWN_UI.frame);
  if (panel.choosing) registerRegion(game, x, y, w, h, () => null);
  townPortrait(game, ctx, villager ? speakerId : null, x + 12, y + 10, portrait);
  townText(ctx, name, x + portrait + 24, y + 28, w - portrait - 36, 17, TOWN_UI.amber, 'left', true);
  if (villager) townText(ctx, villager.role, x + portrait + 24, y + 50, w - portrait - 36, 12, TOWN_UI.muted);
  if (panel.args.skippable && !panel.choosing) townButton(game, x + w - 84, y + 8, 76, 'Skip', townSkipStory);
  shown.forEach((line, i) => townText(ctx, line, x + 12, y + head + i * lineH + 4, textW, 14, TOWN_UI.text));

  if (!panel.choosing) {
    const more = panel.page < panel.pageCount - 1 || panel.beat < beats.length - 1;
    const verb = game.input?.hasTouch ? 'Tap' : 'Enter or click';
    townText(ctx, `${verb} to ${more ? 'continue' : 'finish'}`, x + w - 12, y + h - 18, textW, 12, TOWN_UI.faint, 'right');
    return;
  }

  panel.cursor = Math.max(0, Math.min(choices.length - 1, panel.cursor));
  panel.scroll = Math.max(0, Math.min(choices.length - visible, panel.scroll));
  if (panel.cursor < panel.scroll) panel.scroll = panel.cursor;
  if (panel.cursor >= panel.scroll + visible) panel.scroll = panel.cursor - visible + 1;
  panel.selected = choices[panel.cursor]?.label || '';
  const overflow = choices.length > visible;
  const bw = w - 24 - (overflow ? 46 : 0);
  const top = y + head + textH + 6;
  for (let i = 0; i < visible; i++) {
    const idx = panel.scroll + i;
    const by = top + i * choiceH;
    const on = idx === panel.cursor;
    townFrame(ctx, x + 12, by, bw, TOWN_BUTTON_H, on ? TOWN_UI.rowSelected : TOWN_UI.row, on ? TOWN_UI.amber : TOWN_UI.frameDim);
    townText(ctx, choices[idx].label, x + 24, by + TOWN_BUTTON_H / 2, bw - 24, 14, on ? TOWN_UI.text : TOWN_UI.muted);
    registerRegion(game, x + 12, by, bw, TOWN_BUTTON_H, (g) => { g.townPanel.cursor = idx; return { type: 'inventoryConfirm' }; });
  }
  if (overflow) {
    const ax = x + w - 12 - TOWN_BUTTON_H;
    const step = (dy) => () => ({ type: 'move', dx: 0, dy });
    townArrow(game, ax, top, -1, panel.scroll > 0, step(-1));
    if (visible > 1) townArrow(game, ax, top + (visible - 1) * choiceH, 1, panel.scroll + visible < choices.length, step(1));
  }
}

// ---------- list drawing ----------

function townArrow(game, x, y, dir, enabled, action) {
  const ctx = game.ctx;
  townFrame(ctx, x, y, TOWN_BUTTON_H, TOWN_BUTTON_H, TOWN_UI.row, enabled ? TOWN_UI.frame : TOWN_UI.frameDim);
  ctx.fillStyle = enabled ? TOWN_UI.amber : TOWN_UI.faint;
  const cx = x + TOWN_BUTTON_H / 2;
  const cy = y + TOWN_BUTTON_H / 2;
  ctx.beginPath();
  ctx.moveTo(cx - 7, cy - dir * 4);
  ctx.lineTo(cx + 7, cy - dir * 4);
  ctx.lineTo(cx, cy + dir * 5);
  ctx.closePath();
  ctx.fill();
  registerRegion(game, x, y, TOWN_BUTTON_H, TOWN_BUTTON_H, action);
}

function townButton(game, x, y, w, label, action, primary) {
  townFrame(game.ctx, x, y, w, TOWN_BUTTON_H, primary ? '#6b4a1e' : TOWN_UI.row, primary ? TOWN_UI.amber : TOWN_UI.frame);
  townText(game.ctx, label, x + w / 2, y + TOWN_BUTTON_H / 2, w - 8, 14, TOWN_UI.text, 'center', primary);
  registerRegion(game, x, y, w, TOWN_BUTTON_H, action, { label });
}

// wraps everything in an entry for a given width and totals its height
function townMeasureEntry(game, entry, width) {
  const ctx = game.ctx;
  const stepper = entry.adjust ? (TOWN_BUTTON_H + 4) * 2 : 0;
  const textW = width - 20 - stepper;
  townFont(ctx, 12);
  const rightW = entry.right ? Math.min(textW * 0.55, townTextWidth(ctx, entry.right)) : 0;
  const titleW = textW - (rightW ? rightW + 10 : 0);
  townFont(ctx, 14, true);
  let title = entry.wrapTitle || entry.heading ? wrapTownText(ctx, entry.title, titleW) : [String(entry.title ?? '')];
  // a long name moves its label to its own line before it gets cut
  let rightBelow = false;
  if (rightW && !entry.wrapTitle && townTextWidth(ctx, title[0] || '') > titleW) rightBelow = true;
  const lines = [];
  townFont(ctx, 12);
  for (const line of entry.lines || []) {
    for (const part of wrapTownText(ctx, line.text, textW)) lines.push({ text: part, color: line.color });
  }
  const chips = entry.chips || townCostChips(game.saveData, entry.cost, entry.essence);
  const titleH = Math.max(1, title.length) * 18;
  let height = 8 + titleH + (rightBelow ? 16 : 0) + lines.length * 16 + townChips(ctx, chips, 0, 0, textW, false) + (entry.bar ? 14 : 0) + 8;
  height = Math.max(entry.heading ? 26 : TOWN_ROW_MIN, height);
  if (entry.adjust) height = Math.max(TOWN_ROW_MIN + 6, height);
  return { title, lines, chips, textW, titleW: rightBelow ? textW : titleW, rightBelow, height };
}

function townDrawEntry(game, entry, m, x, y, width, selected) {
  const ctx = game.ctx;
  if (!entry.heading) {
    townFrame(ctx, x, y, width, m.height, selected ? TOWN_UI.rowSelected : TOWN_UI.row, selected ? TOWN_UI.amber : TOWN_UI.frameDim);
  }
  const tx = x + 10;
  let cy = y + 8;
  const titleColor = entry.muted ? TOWN_UI.faint : entry.titleColor || (entry.heading ? TOWN_UI.amber : TOWN_UI.text);
  // a row that is only a title sits in the middle
  const bare = !m.rightBelow && m.lines.length === 0 && m.chips.length === 0 && !entry.bar && m.title.length <= 1;
  if (bare) cy = y + (m.height - 18) / 2;
  const titleY = cy + 9;
  for (const line of m.title) {
    townText(ctx, line, tx, cy + 9, m.titleW, entry.heading ? 13 : 14, titleColor, 'left', true);
    cy += 18;
  }
  if (entry.right) {
    const color = entry.rightColor || TOWN_UI.muted;
    if (m.rightBelow) {
      townText(ctx, entry.right, tx, cy + 7, m.textW, 12, color);
      cy += 16;
    } else {
      townText(ctx, entry.right, tx + m.textW, titleY, m.textW * 0.55, 12, color, 'right');
    }
  }
  for (const line of m.lines) {
    townText(ctx, line.text, tx, cy + 8, m.textW, 12, line.color || (entry.muted ? TOWN_UI.faint : TOWN_UI.muted));
    cy += 16;
  }
  cy += townChips(ctx, m.chips, tx, cy, m.textW);
  if (entry.bar) {
    const frac = (v) => Math.max(0, Math.min(1, Number(v) || 0));
    ctx.fillStyle = '#120d08';
    ctx.fillRect(tx, cy + 4, m.textW, 8);
    ctx.fillStyle = TOWN_UI.amber;
    ctx.fillRect(tx, cy + 4, Math.round(m.textW * frac(entry.bar.frac)), 8);
    if (entry.bar.ghost !== undefined) {
      ctx.fillStyle = TOWN_UI.met;
      ctx.fillRect(tx, cy + 4, Math.round(m.textW * frac(Math.min(entry.bar.ghost, entry.bar.frac))), 8);
    }
  }
}

export function townDrawMaterials(game, x, y, width) {
  const save = game.saveData;
  const kinds = [...MATERIALS, 'essence'];
  const slot = width / kinds.length;
  kinds.forEach((kind, i) => {
    const value = kind === 'essence' ? save.currency : save.materials?.[kind];
    townGlyph(game.ctx, kind, x + i * slot, y - 6);
    townText(game.ctx, townNumber(value), x + i * slot + 15, y, slot - 17, 12, value > 0 ? TOWN_UI.text : TOWN_UI.faint);
  });
}

function townDrawList(game) {
  const ctx = game.ctx;
  const panel = game.townPanel;
  const { width: cw, height: ch } = game.canvas;
  const { spec, entries, selectable, index, entry } = townBuildList(game);
  const town = getTown(game.saveData);
  const w = Math.min(620, cw - 12);
  const h = Math.min(720, ch - 12);
  const x = Math.floor((cw - w) / 2);
  const y = Math.floor((ch - h) / 2);

  ctx.fillStyle = TOWN_UI.backdrop;
  ctx.fillRect(0, 0, cw, ch);
  registerRegion(game, 0, 0, cw, ch, { type: 'close' });
  townFrame(ctx, x, y, w, h, TOWN_UI.panel, TOWN_UI.frame);
  registerRegion(game, x, y, w, h, () => null);

  // header: title, subtitle, materials and the close box
  const subtitle = spec.subtitle ? spec.subtitle(game, town) : '';
  const wide = w >= 560;
  const headW = wide ? w - 360 : w - 64;
  townText(ctx, spec.title(), x + 12, y + (subtitle ? 17 : 24), headW, 18, TOWN_UI.amber, 'left', true);
  if (subtitle) townText(ctx, subtitle, x + 12, y + 37, headW, 12, TOWN_UI.muted);
  const closeX = x + w - TOWN_BUTTON_H - 6;
  townButton(game, closeX, y + 6, TOWN_BUTTON_H, 'X', { type: 'close' });
  let top = y + 50;
  if (wide) townDrawMaterials(game, closeX - 300, y + 26, 294);
  else {
    townDrawMaterials(game, x + 12, top + 6, w - 20);
    top += 20;
  }

  if (spec.tabs.length > 1) {
    const tw = Math.floor((w - 2 * TOWN_UI_PAD) / spec.tabs.length);
    spec.tabs.forEach((label, i) => {
      const tx = x + TOWN_UI_PAD + i * tw;
      const on = i === panel.tab;
      townFrame(ctx, tx, top, tw - 4, TOWN_BUTTON_H, on ? TOWN_UI.rowSelected : TOWN_UI.panel, on ? TOWN_UI.amber : TOWN_UI.frameDim);
      townText(ctx, label, tx + (tw - 4) / 2, top + TOWN_BUTTON_H / 2, tw - 12, 13, on ? TOWN_UI.text : TOWN_UI.muted, 'center', on);
      registerRegion(game, tx, top, tw - 4, TOWN_BUTTON_H, (g) => {
        townSwitchTab(g, i);
        return null;
      }, { tab: i });
    });
    top += TOWN_BUTTON_H + 6;
  }

  // footer, with the notice stacked above it
  const footY = y + h - TOWN_BUTTON_H - 8;
  let bottom = footY - 6;
  if (panel.notice) {
    townFont(ctx, 12);
    const notice = wrapTownText(ctx, panel.notice, w - 24).slice(0, 3);
    bottom -= notice.length * 16;
    notice.forEach((line, i) => townText(ctx, line, x + 12, bottom + 8 + i * 16, w - 24, 12, TOWN_UI.amber));
    bottom -= 4;
  }

  let bx = x + w - TOWN_UI_PAD;
  const bw = Math.min(112, Math.floor((w - 40) / 3));
  if (entry?.confirm && entry.confirmLabel) {
    bx -= bw;
    townButton(game, bx, footY, bw, entry.confirmLabel, { type: 'inventoryConfirm' }, true);
    bx -= 6;
  }
  if (entry?.secondary && entry.secondaryLabel) {
    bx -= bw;
    townButton(game, bx, footY, bw, entry.secondaryLabel, { type: 'inventoryDrop' });
    bx -= 6;
  }
  if (panel.sub) townButton(game, x + TOWN_UI_PAD, footY, bw, 'Back', { type: 'close' });
  else if (cw >= 700) townText(ctx, entry?.confirm ? 'Arrows move   Enter select   Esc close' : 'Arrows move   Esc close', x + 12, footY + TOWN_BUTTON_H / 2, bx - x - 18, 11, TOWN_UI.faint);

  // the scrolling list
  const viewH = Math.max(TOWN_ROW_MIN, bottom - top);
  const gap = 4;
  let listW = w - 2 * TOWN_UI_PAD;
  let measured = entries.map(e => townMeasureEntry(game, e, listW));
  const total = () => measured.reduce((sum, m) => sum + m.height + gap, -gap);
  const overflow = total() > viewH;
  if (overflow) {
    listW -= TOWN_BUTTON_H + 4;
    measured = entries.map(e => townMeasureEntry(game, e, listW));
  }
  const span = (from, to) => {
    let sum = -gap;
    for (let i = from; i <= to; i++) sum += measured[i].height + gap;
    return sum;
  };
  let scroll = overflow ? Math.max(0, Math.min(entries.length - 1, panel.scroll)) : 0;
  if (overflow && index >= 0) {
    // headings above the selection travel with it when there is room
    let lead = index;
    while (lead > 0 && entries[lead - 1].heading && span(lead - 1, index) <= viewH) lead--;
    if (lead < scroll) scroll = lead;
    while (scroll < index && span(scroll, index) > viewH) scroll++;
    while (scroll > 0 && span(scroll - 1, entries.length - 1) <= viewH) scroll--;
  }
  panel.scroll = scroll;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, top, w - 2, viewH);
  ctx.clip();
  let ry = top;
  for (let i = scroll; i < entries.length; i++) {
    const e = entries[i];
    const m = measured[i];
    if (i > scroll && ry + m.height > top + viewH) break;
    // an entry taller than the view is cut at its bottom edge
    const visibleH = Math.min(m.height, top + viewH - ry);
    const clipped = { ...m, height: visibleH };
    const fits = m.height <= viewH;
    townDrawEntry(game, fits ? e : { ...e, bar: null }, fits ? m : townTrimEntry(clipped, visibleH), x + TOWN_UI_PAD, ry, listW, i === index);
    const row = selectable.indexOf(i);
    if (row >= 0) {
      registerRegion(game, x + TOWN_UI_PAD, ry, listW, visibleH, (g) => {
        const p = g.townPanel;
        const again = p.cursor === row;
        p.cursor = row;
        if (again || e.oneTap) return { type: 'inventoryConfirm' };
        p.notice = '';
        p.armed = false;
        if (g.audio) g.audio.uiClick();
        return null;
      }, { row });
      if (e.adjust) {
        const ay = ry + Math.floor((m.height - TOWN_BUTTON_H) / 2);
        const right = x + TOWN_UI_PAD + listW - 4;
        for (const [dx, ax] of [[-1, right - TOWN_BUTTON_H * 2 - 4], [1, right - TOWN_BUTTON_H]]) {
          townFrame(ctx, ax, ay, TOWN_BUTTON_H, TOWN_BUTTON_H, TOWN_UI.panel, TOWN_UI.frame);
          townText(ctx, dx < 0 ? '<' : '>', ax + TOWN_BUTTON_H / 2, ay + TOWN_BUTTON_H / 2, TOWN_BUTTON_H, 18, TOWN_UI.amber, 'center', true);
          registerRegion(game, ax, ay, TOWN_BUTTON_H, TOWN_BUTTON_H, (g) => {
            g.townPanel.cursor = row;
            return { type: 'move', dx, dy: 0 };
          }, { adjust: dx });
        }
      }
    }
    ry += m.height + gap;
  }
  ctx.restore();

  if (overflow) {
    const ax = x + w - TOWN_UI_PAD - TOWN_BUTTON_H;
    const page = (dy) => (g) => {
      // move a screenful of rows, keeping the cursor as the scroll anchor
      g.townPanel.cursor = Math.max(0, Math.min(selectable.length - 1, g.townPanel.cursor + dy * 3));
      return null;
    };
    townArrow(game, ax, top, -1, panel.cursor > 0, page(-1));
    townArrow(game, ax, top + viewH - TOWN_BUTTON_H, 1, panel.cursor < selectable.length - 1, page(1));
  }
}

// drops whole text lines that would spill past a cut entry
function townTrimEntry(m, height) {
  const room = Math.max(0, Math.floor((height - 8 - Math.max(1, m.title.length) * 18 - 22) / 16));
  return { ...m, lines: m.lines.slice(0, room), height };
}

export function drawTownPanel(game, nowMs) {
  const panel = game.townPanel;
  if (!panel || !game.saveData || !game.ctx) return;
  panel.now = Number.isFinite(nowMs) ? nowMs : 0;
  if (panel.openedAt === null) panel.openedAt = panel.now;
  if (panel.id === 'dialogue') townDrawDialogue(game);
  else townDrawList(game);
}

function townSwitchTab(game, tab) {
  const panel = game.townPanel;
  panel.tab = ((tab % panel.tabCount) + panel.tabCount) % panel.tabCount;
  panel.cursor = 0;
  panel.scroll = 0;
  panel.sub = null;
  panel.notice = '';
}

export function handleTownPanelAction(game, action) {
  const panel = game.townPanel;
  if (!panel || !game.saveData || !action || typeof action !== 'object') return false;
  if (panel.id === 'dialogue') {
    townDialogueAction(game, action);
    return true;
  }
  if (action.type === 'close') {
    if (panel.id === 'homecoming') townFinishHomecoming(game);
    else if (panel.sub) townBack(game);
    else closeTownPanel(game);
    return true;
  }
  if (action.type === 'inventoryTab') {
    townSwitchTab(game, panel.tab + 1);
    return true;
  }

  const { entry } = townBuildList(game);
  if (action.type === 'move' || action.type === 'attack') {
    const dx = Math.sign(action.dx) || 0;
    const dy = Math.sign(action.dy) || 0;
    if (dy) {
      panel.cursor += dy;
      panel.notice = '';
      panel.armed = false;
      if (game.audio) game.audio.uiClick();
      townBuildList(game);
    } else if (dx) {
      if (entry?.adjust) entry.adjust(game, dx);
      else if (panel.tabCount > 1) townSwitchTab(game, panel.tab + dx);
    }
    return true;
  }
  if (action.type === 'inventoryConfirm' || action.type === 'wait') {
    panel.notice = '';
    if (entry?.confirm) entry.confirm(game);
    return true;
  }
  if (action.type === 'inventoryDrop') {
    panel.notice = '';
    if (entry?.secondary && entry.secondaryLabel) entry.secondary(game);
    else if (panel.sub) townBack(game);
    return true;
  }
  return false;
}
