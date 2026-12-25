// src/ui.js
// hit regions: every draw function registers the rectangles a finger or mouse
// can act on. regions are cleared at the start of each frame and resolved by
// the input translation step in game.js. later registrations win, so overlays
// drawn on top of the map naturally take precedence.

import { MATERIAL_COLORS } from './resources.js';

// the town panels' palette (town-screens.js) plus what the dungeon needs
export const UI_THEME = {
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
  magic: '#8cc4dc',
  primary: '#6b4a1e',
  well: '#140f0a',
  night: '#0e0a07',
  outline: '#1f1822',
  shade: 'rgba(8, 5, 3, 0.66)',
  hpHigh: '#3f6e2e',
  hpMid: '#855a10',
  hpLow: '#98301f',
  hpBack: '#2c1511',
};

// the town's material glyphs in a 12px box: rects as [color, x, y, w, h]
// and polygons as [color, points]. a test keeps them matching town-screens.js
const THEME_ICONS = {
  timber: [['#8a6434', 0, 3, 12, 7], [MATERIAL_COLORS.timber, 8, 3, 4, 7], ['#8a6434', 9, 5, 2, 3]],
  stone: [[MATERIAL_COLORS.stone, '1,11 0,6 4,2 9,3 12,8 10,11']],
  iron: [[MATERIAL_COLORS.iron, '0,10 3,4 9,4 12,10'], ['#d3e2ea', 4, 5, 4, 1]],
  crystal: [[MATERIAL_COLORS.crystal, '6,0 11,5 6,12 1,5']],
  aether: [[MATERIAL_COLORS.aether, '6,0 8,4 12,6 8,8 6,12 4,8 0,6 4,4']],
  essence: [['#6fd3c4', '6,0 10,6 9,10 6,12 3,10 2,6']],
};

export function themeIcon(ctx, kind, x, y) {
  const px = Math.round(x);
  const py = Math.round(y);
  for (const [color, a, b, w, h] of THEME_ICONS[kind] || []) {
    ctx.fillStyle = color;
    if (typeof a === 'number') {
      ctx.fillRect(px + a, py + b, w, h);
      continue;
    }
    ctx.beginPath();
    a.split(' ').forEach((point, i) => {
      const [dx, dy] = point.split(',').map(Number);
      if (i) ctx.lineTo(px + dx, py + dy);
      else ctx.moveTo(px + dx, py + dy);
    });
    ctx.closePath();
    ctx.fill();
  }
}

// 1px pixel frame with notched corners, as the town draws them
export function themeFrame(ctx, x, y, w, h, fill, edge) {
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

export function themePanel(ctx, x, y, w, h) {
  themeFrame(ctx, x, y, w, h, UI_THEME.panel, UI_THEME.frame);
}

export function themeRow(ctx, x, y, w, h, selected) {
  themeFrame(ctx, x, y, w, h, selected ? UI_THEME.rowSelected : UI_THEME.row, selected ? UI_THEME.amber : UI_THEME.frameDim);
}

// dims whatever is behind an overlay
export function themeShade(ctx, w, h, color = UI_THEME.backdrop) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
}

// a section header strip; the active one is lit
export function themeTab(ctx, x, y, w, h, active) {
  themeFrame(ctx, x, y, w, h, active ? UI_THEME.rowSelected : UI_THEME.well, active ? UI_THEME.amber : UI_THEME.frameDim);
}

export function themeTitle(ctx, text, x, y, size, color = UI_THEME.amber) {
  ctx.font = `bold ${size}px monospace`;
  ctx.fillStyle = UI_THEME.outline;
  ctx.fillText(text, x, y + Math.max(2, Math.round(size / 14)));
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// share of a bar to fill: 0 for anything that is not a sane number
export function themeRatio(value, max) {
  return max > 0 && value > 0 ? Math.min(1, value / max) : 0;
}

export function themeBar(ctx, x, y, w, h, frac, color, back = UI_THEME.well) {
  ctx.fillStyle = UI_THEME.outline;
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = back;
  ctx.fillRect(x, y, w, h);
  const fill = Math.round(w * themeRatio(frac, 1));
  if (fill <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, fill, h);
  // light from the top
  ctx.fillStyle = 'rgba(255, 240, 200, 0.18)';
  ctx.fillRect(x, y, fill, Math.max(1, Math.round(h * 0.2)));
}

export function clearRegions(game) {
  if (!game.ui) game.ui = { regions: [] };
  game.ui.regions.length = 0;
}

// action is either an action object (fed to the same handlers as key presses)
// or a function(game) that may return an action object or null.
export function registerRegion(game, x, y, w, h, action, meta = null) {
  if (!game.ui) game.ui = { regions: [] };
  game.ui.regions.push({ x, y, w, h, action, meta });
}

export function findRegion(regions, px, py) {
  for (let i = regions.length - 1; i >= 0; i--) {
    const r = regions[i];
    if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) return r;
  }
  return null;
}

// draws a small labelled button and registers its region in one call
export function drawButton(game, x, y, w, h, label, action, opts = {}) {
  const ctx = game.ctx;
  const fontSize = opts.fontSize || Math.max(10, Math.round(h * 0.5));
  themeFrame(ctx, x, y, w, h, opts.active ? UI_THEME.primary : (opts.fill || UI_THEME.row), opts.stroke || (opts.active ? UI_THEME.amber : opts.dim ? UI_THEME.frameDim : UI_THEME.frame));
  ctx.fillStyle = opts.color || (opts.dim ? UI_THEME.faint : UI_THEME.text);
  ctx.font = `${opts.active ? 'bold ' : ''}${fontSize}px monospace`;
  const savedAlign = ctx.textAlign;
  const savedBaseline = ctx.textBaseline;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textAlign = savedAlign;
  ctx.textBaseline = savedBaseline;
  if (action !== null && action !== undefined) registerRegion(game, x, y, w, h, action, { label });
}

// menus: tapping a row selects it; tapping the selected row confirms.
// `indexProp` is the game field holding the cursor. `onSelect` may adjust
// extra state (e.g. the selected class) when the cursor moves.
export function rowSelectAction(indexProp, idx, confirmAction = { type: 'inventoryConfirm' }, onSelect = null) {
  return (game) => {
    if (game[indexProp] === idx) return confirmAction;
    game[indexProp] = idx;
    if (onSelect) onSelect(game, idx);
    if (game.audio) game.audio.uiClick();
    return null;
  };
}

// single-purpose menus (pause, hub, post-death): one tap selects and confirms
export function rowConfirmAction(indexProp, idx, confirmAction = { type: 'inventoryConfirm' }) {
  return (game) => {
    game[indexProp] = idx;
    return confirmAction;
  };
}
