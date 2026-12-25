import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { UI_THEME, themeBar, themeRatio, themeIcon, drawButton } from '../src/ui.js';
import { HUD } from '../src/hud.js';
import { townDrawMaterials } from '../src/town-screens.js';
import * as screens from '../src/game-screens.js';

import { makeRunGame } from './run-helpers.js';

function recorder() {
  const calls = [];
  const state = { font: '10px monospace', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, textAlign: 'left', textBaseline: 'alphabetic' };
  const ctx = { ...state, calls };
  for (const n of ['fillRect', 'strokeRect', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'fill', 'stroke', 'save', 'restore', 'rect', 'clip', 'drawImage']) {
    ctx[n] = (...a) => calls.push([n, ctx.fillStyle, ...a]);
  }
  ctx.fillText = (t, x, y) => calls.push(['fillText', ctx.fillStyle, String(t), x, y, ctx.font]);
  ctx.measureText = t => ({ width: String(t).length * parseFloat(/(\d+(\.\d+)?)px/.exec(ctx.font)[1]) * 0.6 });
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  return ctx;
}

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('UI_THEME', () => {
  it('has the same values as the town panels', () => {
    const source = readFileSync(new URL('../src/town-screens.js', import.meta.url), 'utf-8');
    const block = /const TOWN_UI = \{([\s\S]*?)\n\};/.exec(source)[1];
    const town = [...block.matchAll(/(\w+): '([^']+)'/g)];
    expect(town.length).toBeGreaterThan(8);
    for (const [, key, value] of town) expect(UI_THEME[key], key).toBe(value);
  });

  it.each([
    ['text', 'panel'], ['text', 'row'], ['text', 'rowSelected'], ['text', 'well'], ['text', 'primary'],
    ['muted', 'panel'], ['muted', 'row'], ['muted', 'well'], ['amber', 'panel'], ['amber', 'rowSelected'],
    ['met', 'panel'], ['met', 'row'], ['unmet', 'panel'], ['unmet', 'row'], ['magic', 'panel'], ['magic', 'rowSelected'],
    ['text', 'hpHigh'], ['text', 'hpMid'], ['text', 'hpLow'], ['text', 'hpBack'],
  ])('%s on %s reads at 4.5:1', (fg, bg) => {
    expect(contrast(UI_THEME[fg], UI_THEME[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('material icons are the town ones', () => {
    const shapes = calls => calls.filter(c => ['fillRect', 'moveTo', 'lineTo'].includes(c[0]));
    const town = recorder();
    townDrawMaterials({ ctx: town, saveData: { currency: 1, materials: {} } }, 0, 6, 600);
    const mine = recorder();
    ['timber', 'stone', 'iron', 'crystal', 'aether', 'essence'].forEach((kind, i) => themeIcon(mine, kind, i * 100, 0));
    expect(shapes(mine.calls)).toEqual(shapes(town.calls));
  });
});

describe('bars', () => {
  it.each([
    [5, 10, 0.5], [10, 10, 1], [25, 10, 1], [0, 10, 0], [-4, 10, 0],
    [5, 0, 0], [0, 0, 0], [5, -1, 0], [NaN, 10, 0], [5, NaN, 0], [undefined, undefined, 0],
  ])('themeRatio(%s, %s) is %s', (value, max, want) => {
    expect(themeRatio(value, max)).toBe(want);
  });

  it.each([2, -1, NaN, Infinity, null])('a fill of %s stays inside the bar', frac => {
    const ctx = recorder();
    themeBar(ctx, 10, 0, 100, 10, frac, UI_THEME.hpHigh);
    for (const [name, color, x, , w] of ctx.calls) {
      if (name !== 'fillRect' || color === UI_THEME.outline) continue;
      expect(w).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(110);
    }
  });
});

function hudDraw(game, [w, h], materials = { timber: 12, stone: 3, iron: 1, crystal: 2, aether: 9 }, xp = { level: 3, progress: 0.5 }) {
  const ctx = recorder();
  game.ctx = ctx;
  game.ui = { regions: [] };
  const hud = new HUD(ctx, w, h);
  hud.draw(game.player, game.messageLog, null, materials, xp, game);
  return { ctx, hud };
}

const SIZES = [[390, 844], [844, 390], [1280, 800], [1920, 1080]];

describe('dungeon HUD look', () => {
  it.each([[9999, 40], [40, 0], [-5, 40], [NaN, 40], [0, 40]])('hp %s of %s never leaves the health bar', (hp, maxHp) => {
    const game = makeRunGame();
    game.player.hp = hp;
    Object.defineProperty(game.player, 'maxHp', { value: maxHp, writable: true });
    const { ctx } = hudDraw(game, [1280, 800]);
    const wide = ctx.calls.filter(c => c[0] === 'fillRect' && [UI_THEME.hpHigh, UI_THEME.hpMid, UI_THEME.hpLow].includes(c[1]));
    for (const c of wide) {
      expect(c[4]).toBeGreaterThanOrEqual(0);
      expect(c[4]).toBeLessThanOrEqual(200);
    }
    expect(ctx.calls.some(c => c[0] === 'fillText' && c[2].startsWith('HP: '))).toBe(true);
  });

  it('keeps its height', () => {
    expect(new HUD(null, 390, 844).hudHeight).toBe(172);
    expect(new HUD(null, 1920, 1080).hudHeight).toBe(206);
  });

  it.each(SIZES)('%ix%i: material icons with numbers that fit beside the belt, no codes', (w, h) => {
    const { ctx } = hudDraw(makeRunGame(), [w, h]);
    const texts = ctx.calls.filter(c => c[0] === 'fillText');
    expect(texts.some(c => /TMB|STN|IRN|CRY|ATH/.test(c[2]))).toBe(false);
    const belt = texts.find(c => c[2].startsWith('BELT'));
    for (const n of ['12', '3', '1', '2', '9']) {
      const hit = texts.find(c => c[2] === n && c[4] < belt[4] + 40);
      expect(hit, n).toBeTruthy();
    }
    const twelve = texts.find(c => c[2] === '12');
    const nine = texts.find(c => c[2] === '9' && c[4] === twelve[4]);
    expect(nine[3] + 6).toBeLessThanOrEqual(belt[3]);
  });

  it('registers 4 belt, 4 skill and 7 command regions', () => {
    const game = makeRunGame();
    hudDraw(game, [390, 844], null, null);
    const types = game.ui.regions.map(r => r.action.type);
    expect(types.filter(t => t === 'skill')).toHaveLength(4);
    expect(types.filter(t => t === 'belt')).toHaveLength(game.player.belt.length);
    expect(types).toHaveLength(8 + 7 - (4 - game.player.belt.length));
  });

  it.each([[0, 5], [3, 0], [99, 5], [2, undefined]])('cooldown %s of %s shades inside its socket', (current, total) => {
    const game = makeRunGame();
    game.player.activeSkills = [{ currentCooldown: current, cooldown: total }];
    const { ctx } = hudDraw(game, [1280, 800]);
    const socket = game.ui.regions.find(r => r.action.type === 'skill');
    for (const c of ctx.calls.filter(c => c[0] === 'fillRect' && c[1] === UI_THEME.shade)) {
      expect(c[5]).toBeGreaterThanOrEqual(0);
      expect(c[5]).toBeLessThanOrEqual(socket.h);
    }
  });
});

describe('item icons', () => {
  const potion = { type: 'consumable', effect: 'heal', name: 'Potion' };

  it('uses the sprite when the registry has one', () => {
    const canvas = { id: 'potion' };
    const ctx = recorder();
    screens.drawInventoryItemIcon({ sprites: { get: () => canvas } }, ctx, potion, 1, 2, 20);
    expect(ctx.calls).toEqual([['drawImage', '', canvas, 1, 2, 20, 20]]);
    const hud = recorder();
    new HUD(hud, 800, 600).drawBeltIcon(hud, potion, 0, 0, 24, { get: () => canvas });
    expect(hud.calls.some(c => c[0] === 'drawImage')).toBe(true);
  });

  it.each([null, undefined, { get: () => null }])('falls back to the drawn icon with registry %s', sprites => {
    const ctx = recorder();
    screens.drawInventoryItemIcon({ sprites }, ctx, potion, 0, 0, 20);
    new HUD(ctx, 800, 600).drawBeltIcon(ctx, potion, 0, 0, 24, sprites);
    expect(ctx.calls.some(c => c[0] === 'drawImage')).toBe(false);
    expect(ctx.calls.filter(c => c[0] === 'fillRect').length).toBeGreaterThan(2);
  });

  it('draws nothing for no item', () => {
    const ctx = recorder();
    screens.drawInventoryItemIcon({ sprites: { get: () => ({}) } }, ctx, null, 0, 0, 20);
    expect(ctx.calls).toEqual([]);
  });
});

describe('screens', () => {
  const names = ['drawStartMenu', 'drawPauseMenu', 'drawSettingsMenu', 'drawInventoryOverlay', 'drawStatsOverlay', 'drawMapOverlay',
    'drawSkillTree', 'drawHubShop', 'drawHubStash', 'drawHubAchievements', 'drawDeathSplash', 'drawDeathSaveChoice', 'drawPostDeathMenu', 'drawVictoryScreen'];
  const sword = { type: 'weapon', slot: 'weapon', name: 'An Exceedingly Long Sword Name Of Doom', rarity: 'rare', statBonuses: { STR: 2 } };

  function screenGame([w, h]) {
    const game = makeRunGame();
    Object.assign(game, {
      canvas: { width: w, height: h }, ctx: recorder(), ui: { regions: [] }, sprites: null,
      selectedClass: 'fighter', classOrder: ['fighter', 'archer', 'mage'], startMenuIndex: 0,
      pauseMenuIndex: 0, settingsMenuIndex: 0, inventorySection: 'items', inventoryCursorByTab: { equipment: 0, inventory: 0 },
      skillTreeCursor: 0, skillTreeScrollOffset: 0, hubShop: { items: [{ name: 'Potion', category: 'consumable', cost: 5 }] },
      hubShopCursor: 0, hubShopScrollOffset: 0, hubStashPane: 'stash', hubStashCursor: 0, hubStashScrollOffset: 0,
      hubRunItemsCursor: 0, hubRunScrollOffset: 0, hubRunCarryover: [sword], hubAchievementsCursor: 0,
      hubAchievementsScrollOffset: 0, deathSplashFrames: 30, deathSaveIndex: 0, postDeathMenuIndex: 0,
      rawRunMaterials: { timber: 12, stone: 10, iron: 11, crystal: 10, aether: 10 }, committedMaterials: { timber: 6 },
    });
    game.saveData.stash = [sword];
    game.player.inventory.push(sword);
    return game;
  }

  for (const name of names) {
    it.each(SIZES)(`${name} at %ix%i draws with no registry and keeps long lines on screen`, (w, h) => {
      const game = screenGame([w, h]);
      screens[name](game);
      for (const c of game.ctx.calls.filter(c => c[0] === 'fillText')) {
        const width = c[2].length * parseFloat(/(\d+(\.\d+)?)px/.exec(c[5])[1]) * 0.6;
        // centered help text is measured from its middle
        const centered = name === 'drawPauseMenu' && c[3] === Math.floor(w / 2);
        expect((centered ? c[3] + width / 2 : c[3] + width), `${name}: ${c[2]}`).toBeLessThanOrEqual(w);
      }
    });
  }

  it('map markers stand out from the floor', () => {
    const map = screens.MAP_COLORS;
    // review 2026-12-25: open doors had become floor-colored, and bosses looked like any enemy
    expect(new Set([map.door, map.doorOpen, map.floor, map.corridor]).size).toBe(4);
    expect(map.doorOpenDim).toBeDefined();
    expect(map.boss).not.toBe(map.enemy);
    for (const key of ['player', 'enemy', 'boss', 'item', 'stairs']) {
      expect(map[key]).not.toBe(map.floor);
      expect(contrast(map[key], map.back), key).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('buttons register the same region and label', () => {
    const game = { ctx: recorder() };
    drawButton(game, 1, 2, 30, 20, 'Go', { type: 'wait' }, { active: true });
    drawButton(game, 1, 2, 30, 20, 'No', null);
    expect(game.ui.regions).toEqual([{ x: 1, y: 2, w: 30, h: 20, action: { type: 'wait' }, meta: { label: 'Go' } }]);
  });
});
