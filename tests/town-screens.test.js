import { describe, it, expect } from 'vitest';
import { openTownPanel, closeTownPanel, drawTownPanel, handleTownPanelAction, fitTownText, wrapTownText, TOWN_PANEL_IDS } from '../src/town-screens.js';
import { getTown, canPlaceBuilding, placeBuilding, placeDecor, canPlaceDecor } from '../src/town-state.js';
import { BUILDING_DEFS, DECOR_DEFS, VILLAGER_DEFS, LORE_PAGES } from '../src/town-data.js';
import { SaveData } from '../src/progression.js';
import { generateItem } from '../src/items.js';

const SIZES = [[390, 844], [844, 390], [1280, 800]];
const BUILDING_TYPES = Object.keys(BUILDING_DEFS);
const LIST_PANELS = ['build', ...BUILDING_TYPES, 'ledger', 'shelter', 'beacon', 'gate', 'bridge'];

// recording stub. text is measured like a monospace font so overflow is detectable
function makeCtx() {
  const texts = [];
  const ctx = {
    font: '10px monospace', textAlign: 'left', textBaseline: 'alphabetic', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    texts,
    measureText(t) { return { width: String(t).length * parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)[1]) * 0.6 }; },
    fillText(t, x, y) {
      const width = this.measureText(t).width;
      const left = this.textAlign === 'center' ? x - width / 2 : this.textAlign === 'right' ? x - width : x;
      texts.push({ text: String(t), left, right: left + width, y });
    },
  };
  for (const name of ['fillRect', 'strokeRect', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'fill', 'stroke', 'save', 'restore', 'rect', 'clip', 'drawImage']) ctx[name] = () => {};
  return ctx;
}

function makeGame(save = new SaveData(), [w, h] = SIZES[0]) {
  return { canvas: { width: w, height: h }, ctx: makeCtx(), saveData: save, ui: { regions: [] }, townPanel: null, townIntent: null, townDirty: false, townCarried: null, sprites: { get: () => null } };
}

function draw(game, now = 1000) {
  game.ui.regions.length = 0;
  game.ctx.texts.length = 0;
  drawTownPanel(game, now);
  return game.ctx.texts.map(t => t.text).join(' | ');
}

function richSave() {
  const save = new SaveData();
  for (const k of Object.keys(save.materials)) save.materials[k] = 5000;
  save.currency = 99999;
  return save;
}

function rescueAll(town) {
  for (const id of Object.keys(VILLAGER_DEFS)) town.villagers[id] = { rescuedAt: 1, met: true, revealed: [], given: [], gift: false, seen: [] };
}

function buildOne(save, type) {
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      if (canPlaceBuilding(save, type, x, y).ok) return placeBuilding(save, type, x, y);
    }
  }
  throw new Error(`no room for ${type}`);
}

function fullSave() {
  const save = richSave();
  const town = getTown(save);
  rescueAll(town);
  for (const type of BUILDING_TYPES) buildOne(save, type);
  for (const b of town.buildings) b.level = 3;
  town.designs = Object.keys(DECOR_DEFS);
  town.lore = LORE_PAGES.map(p => p.id);
  for (let i = 0; i < 30; i++) save.stash.push(generateItem({ floorLevel: 5, forceRarity: 'rare' }));
  town.offers = { rumors: ['restless', 'sharp', 'dim', 'crowded'], bounties: ['cull', 'elites', 'delver'], market: [] };
  for (let i = 0; i < 6; i++) town.offers.market.push({ kind: 'gear', item: generateItem({ floorLevel: 5, forceRarity: 'epic' }), price: 120, sold: i === 1 });
  town.offers.market.push({ kind: 'design', designType: 'statue', price: 150, sold: false });
  return save;
}

function hostileSave() {
  const save = new SaveData();
  save.stash = [];
  save.materials = {};
  save.town = { villagers: 'no', buildings: [null, { type: 'castle' }], offers: undefined, prep: null, homecoming: { arrivals: ['nobody'], gifts: null, income: 'x' }, beacon: { level: NaN } };
  return save;
}

function checkFrame(game, label) {
  const { width, height } = game.canvas;
  for (const r of game.ui.regions) {
    expect(r.x, label).toBeGreaterThanOrEqual(0);
    expect(r.y, label).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w, label).toBeLessThanOrEqual(width + 0.001);
    expect(r.y + r.h, label).toBeLessThanOrEqual(height + 0.001);
    expect(r.h, `${label} region height`).toBeGreaterThanOrEqual(40);
  }
  for (const t of game.ctx.texts) {
    expect(t.left, `${label}: ${t.text}`).toBeGreaterThanOrEqual(0);
    expect(t.right, `${label}: ${t.text}`).toBeLessThanOrEqual(width);
    expect(t.y, `${label}: ${t.text}`).toBeLessThanOrEqual(height);
    expect(t.text).not.toMatch(/undefined|NaN|\[object/);
  }
}

// every tab, every cursor position
function walk(game, panelId, label) {
  openTownPanel(game, panelId);
  const tabs = draw(game) && game.townPanel.tabCount;
  for (let tab = 0; tab < tabs; tab++) {
    for (let i = 0; i < 80; i++) {
      draw(game);
      checkFrame(game, `${label} ${panelId} tab ${tab} row ${i}`);
      const before = game.townPanel.cursor;
      handleTownPanelAction(game, { type: 'move', dx: 0, dy: 1 });
      if (game.townPanel.cursor === before) break;
    }
    handleTownPanelAction(game, { type: 'inventoryTab' });
  }
  closeTownPanel(game);
}

const confirm = { type: 'inventoryConfirm' };
const snapshot = save => JSON.stringify(save);

// put the cursor on the first entry whose title matches, via the same path keys use
function select(game, re) {
  draw(game);
  for (let i = 0; i < 80; i++) handleTownPanelAction(game, { type: 'move', dx: 0, dy: -1 });
  for (let i = 0; i < 80; i++) {
    draw(game);
    if (re.test(game.townPanel.selected || '')) return;
    handleTownPanelAction(game, { type: 'move', dx: 0, dy: 1 });
  }
  throw new Error(`no row matching ${re} in ${game.townPanel.id} (last: ${game.townPanel.selected})`);
}

describe('text helpers', () => {
  it('fits and wraps inside the width, including unbroken words and junk', () => {
    const ctx = makeCtx();
    for (const text of ['', null, undefined, 'short', 'x'.repeat(200), 'many words '.repeat(30)]) {
      for (const max of [0, 12, 60, 300]) {
        const fitted = fitTownText(ctx, text, max);
        expect(ctx.measureText(fitted).width).toBeLessThanOrEqual(Math.max(max, 0));
        for (const line of wrapTownText(ctx, text, max)) {
          if (max >= 6) expect(ctx.measureText(line).width).toBeLessThanOrEqual(max);
        }
      }
    }
    expect(wrapTownText(ctx, 'x'.repeat(50), 60).join('')).toBe('x'.repeat(50));
  });
});

describe('open, close and junk input', () => {
  it('ignores unknown panel ids and leaves state alone', () => {
    const game = makeGame();
    for (const id of ['castle', '', null, undefined, 7, '__proto__', 'toString']) {
      openTownPanel(game, id);
      expect(game.townPanel).toBeNull();
    }
    expect(game.townIntent).toBeNull();
  });

  it('does nothing without a panel or a save', () => {
    const game = makeGame();
    expect(() => { drawTownPanel(game, 0); handleTownPanelAction(game, confirm); closeTownPanel(game); }).not.toThrow();
    game.saveData = null;
    openTownPanel(game, 'ledger');
    expect(() => { drawTownPanel(game, 0); handleTownPanelAction(game, confirm); }).not.toThrow();
  });

  it('survives malformed actions', () => {
    for (const panelId of TOWN_PANEL_IDS) {
      const game = makeGame(fullSave());
      openTownPanel(game, panelId, panelId === 'dialogue' ? { beats: [{ speaker: 'kael', text: 'hi' }] } : undefined);
      draw(game);
      for (const action of [null, undefined, {}, { type: 'dance' }, { type: 'move' }, { type: 'move', dx: NaN, dy: NaN }, 'move']) {
        expect(() => handleTownPanelAction(game, action), panelId).not.toThrow();
      }
      draw(game);
      checkFrame(game, panelId);
    }
  });

  it('close, escape and the backdrop all dismiss a list panel', () => {
    const game = makeGame();
    openTownPanel(game, 'shelter');
    draw(game);
    handleTownPanelAction(game, { type: 'close' });
    expect(game.townPanel).toBeNull();
  });

  it('tapping a row selects it, tapping again confirms', () => {
    const game = makeGame();
    openTownPanel(game, 'shelter');
    draw(game);
    const rows = game.ui.regions.filter(r => r.meta?.row !== undefined);
    expect(rows.length).toBeGreaterThan(2);
    // build rows need the second tap, shelter rows act on the first
    expect(rows[1].action(game)).toEqual({ type: 'inventoryConfirm' });
    expect(game.townPanel.cursor).toBe(1);

    const build = makeGame(richSave());
    openTownPanel(build, 'build', { tab: 1 });
    draw(build);
    const row = build.ui.regions.filter(r => r.meta?.row !== undefined)[0];
    const other = makeGame(richSave());
    openTownPanel(other, 'beacon');
    draw(other);
    const second = other.ui.regions.filter(r => r.meta?.row !== undefined)[1];
    expect(second.action(other)).toBeNull();
    expect(second.action(other)).toEqual({ type: 'inventoryConfirm' });
    expect(row.action(build)).toEqual({ type: 'inventoryConfirm' });
  });
});

describe('every panel draws on any save at every size', () => {
  const saves = { fresh: () => new SaveData(), full: fullSave, hostile: hostileSave };
  for (const [name, make] of Object.entries(saves)) {
    for (const size of SIZES) {
      it(`${name} ${size.join('x')}`, () => {
        for (const panelId of LIST_PANELS) walk(makeGame(make(), size), panelId, name);
        const game = makeGame(make(), size);
        openTownPanel(game, 'homecoming');
        draw(game, 0);
        draw(game, 100000);
        checkFrame(game, `${name} homecoming`);
      });
    }
  }
});

describe('build', () => {
  it('building a known, affordable blueprint hands an intent to the controller', () => {
    const save = richSave();
    rescueAll(getTown(save));
    const game = makeGame(save);
    openTownPanel(game, 'build');
    select(game, /^Forge/);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent).toEqual({ type: 'build', kind: 'building', buildingType: 'forge' });
    expect(game.townPanel).toBeNull();
  });

  it('refuses when unaffordable, locked or already built', () => {
    const poor = new SaveData();
    rescueAll(getTown(poor));
    const locked = richSave();
    const built = richSave();
    rescueAll(getTown(built));
    buildOne(built, 'forge');
    for (const save of [poor, locked, built]) {
      const game = makeGame(save);
      openTownPanel(game, 'build');
      select(game, save === locked ? /remembers/ : /^Forge/);
      const before = snapshot(save);
      handleTownPanelAction(game, confirm);
      expect(game.townIntent).toBeNull();
      expect(game.townPanel.notice).toBeTruthy();
      expect(snapshot(save)).toBe(before);
    }
  });

  it('decor and tools tabs emit their intents, and tools refuse on an empty town', () => {
    const game = makeGame(richSave());
    openTownPanel(game, 'build');
    handleTownPanelAction(game, { type: 'inventoryTab' });
    select(game, /^Tree/);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent).toEqual({ type: 'build', kind: 'decor', decorType: 'tree' });

    const empty = makeGame(richSave());
    openTownPanel(empty, 'build', { tab: 2 });
    select(empty, /Remove/);
    handleTownPanelAction(empty, confirm);
    expect(empty.townIntent).toBeNull();
    expect(empty.townPanel.notice).toBeTruthy();

    const save = richSave();
    rescueAll(getTown(save));
    const id = buildOne(save, 'farm').building.id;
    let spot = null;
    for (let y = 0; y < 40 && !spot; y++) for (let x = 0; x < 40 && !spot; x++) if (canPlaceDecor(save, 'tree', x, y).ok) spot = [x, y];
    placeDecor(save, 'tree', ...spot);
    const move = makeGame(save);
    openTownPanel(move, 'build', { tab: 2 });
    select(move, /Move/);
    handleTownPanelAction(move, confirm);
    expect(move.townIntent).toEqual({ type: 'move', buildingId: id });
    const remove = makeGame(save);
    openTownPanel(remove, 'build', { tab: 2 });
    select(remove, /Remove/);
    handleTownPanelAction(remove, confirm);
    expect(remove.townIntent).toEqual({ type: 'removeDecor' });
  });
});

describe('building panels', () => {
  function withBuilding(type, level = 1) {
    const save = richSave();
    rescueAll(getTown(save));
    buildOne(save, type).building.level = level;
    return save;
  }

  it('upgrade spends and marks dirty, max level and poverty refuse', () => {
    const save = withBuilding('forge');
    const game = makeGame(save);
    openTownPanel(game, 'forge', { tab: 1 });
    select(game, /^Upgrade/);
    handleTownPanelAction(game, confirm);
    expect(getTown(save).buildings[0].level).toBe(2);
    expect(game.townDirty).toBe(true);
    expect(game.townPanel).not.toBeNull();

    for (const refused of [withBuilding('forge', 3), withBuilding('forge')]) {
      if (refused.town.buildings[0].level === 1) for (const k of Object.keys(refused.materials)) refused.materials[k] = 0;
      const g = makeGame(refused);
      openTownPanel(g, 'forge', { tab: 1 });
      draw(g);
      const before = snapshot(refused);
      handleTownPanelAction(g, confirm);
      expect(snapshot(refused)).toBe(before);
      expect(g.townDirty).toBe(false);
    }
  });

  it('forge tempers a stash item, and an empty stash has nothing to confirm', () => {
    const save = withBuilding('forge');
    const item = generateItem({ floorLevel: 3, forceRarity: 'common' });
    save.stash.push(item);
    const game = makeGame(save);
    openTownPanel(game, 'forge');
    draw(game);
    handleTownPanelAction(game, confirm);
    select(game, /^Temper/);
    handleTownPanelAction(game, confirm);
    expect(item.temper).toBe(1);
    expect(game.townDirty).toBe(true);

    const empty = withBuilding('forge');
    const g = makeGame(empty);
    openTownPanel(g, 'forge');
    draw(g);
    const before = snapshot(empty);
    handleTownPanelAction(g, confirm);
    handleTownPanelAction(g, confirm);
    expect(snapshot(empty)).toBe(before);
  });

  it('forge lists carried items only when the portal hands them over', () => {
    const save = withBuilding('forge');
    const item = generateItem({ floorLevel: 3, forceRarity: 'rare' });
    item.name = 'Carried Thing';
    const game = makeGame(save);
    openTownPanel(game, 'forge');
    game.townCarried = [item];
    expect(draw(game)).not.toMatch(/Carried Thing/);
    getTown(save).portal = true;
    expect(draw(game)).toMatch(/Carried Thing/);
  });

  it('meld needs target, fodder and an explicit yes; cancel is the default', () => {
    const save = withBuilding('forge', 2);
    const target = generateItem({ floorLevel: 3, forceRarity: 'rare' });
    const fodder = generateItem({ floorLevel: 3, forceRarity: 'rare' });
    target.name = 'Keeper';
    fodder.name = 'Goner';
    save.stash.push(target, fodder);
    const game = makeGame(save);
    openTownPanel(game, 'forge');
    select(game, /^Keeper/);
    handleTownPanelAction(game, confirm);
    select(game, /^Meld/);
    handleTownPanelAction(game, confirm);
    select(game, /^Goner/);
    handleTownPanelAction(game, confirm);
    draw(game);
    // hammering confirm must not destroy anything
    const before = snapshot(save);
    handleTownPanelAction(game, confirm);
    expect(snapshot(save)).toBe(before);

    draw(game);
    select(game, /^Meld/);
    handleTownPanelAction(game, confirm);
    select(game, /^Goner/);
    handleTownPanelAction(game, confirm);
    select(game, /^Yes/);
    handleTownPanelAction(game, confirm);
    expect(save.stash).toEqual([target]);
    expect(game.townDirty).toBe(true);
  });

  it('escape steps back out of the forge before closing', () => {
    const save = withBuilding('forge');
    save.stash.push(generateItem({ floorLevel: 3 }));
    const game = makeGame(save);
    openTownPanel(game, 'forge');
    draw(game);
    handleTownPanelAction(game, confirm);
    handleTownPanelAction(game, { type: 'close' });
    expect(game.townPanel).not.toBeNull();
    handleTownPanelAction(game, { type: 'close' });
    expect(game.townPanel).toBeNull();
  });

  it('apothecary brews, unbrews on the secondary action and refuses past the limit', () => {
    const save = withBuilding('apothecary');
    const game = makeGame(save);
    openTownPanel(game, 'apothecary');
    select(game, /^Minor Health/);
    handleTownPanelAction(game, confirm);
    expect(getTown(save).prep.brews.minor_heal).toBe(1);
    handleTownPanelAction(game, { type: 'inventoryDrop' });
    expect(getTown(save).prep.brews.minor_heal || 0).toBe(0);
    for (let i = 0; i < 3; i++) handleTownPanelAction(game, confirm);
    const before = snapshot(save);
    handleTownPanelAction(game, confirm);
    expect(snapshot(save)).toBe(before);
    expect(game.townPanel.notice).toBeTruthy();
  });

  it('library learns then slots, shrine blesses, tavern and barracks toggle', () => {
    const lib = withBuilding('library');
    const g1 = makeGame(lib);
    openTownPanel(g1, 'library');
    select(g1, /Weak Points/);
    handleTownPanelAction(g1, confirm);
    expect(getTown(lib).tomes.known).toContain('keen_eye');
    handleTownPanelAction(g1, confirm);
    const slotted = getTown(lib).tomes.slotted.length;
    handleTownPanelAction(g1, confirm);
    expect(getTown(lib).tomes.slotted.length).not.toBe(slotted);

    const shrine = withBuilding('shrine');
    const g2 = makeGame(shrine);
    openTownPanel(g2, 'shrine');
    select(g2, /Ember/);
    handleTownPanelAction(g2, confirm);
    expect(getTown(shrine).prep.blessings).toContain('ember');

    const tavern = withBuilding('tavern');
    getTown(tavern).offers.rumors = ['restless'];
    const g3 = makeGame(tavern);
    openTownPanel(g3, 'tavern');
    select(g3, /Restless/);
    handleTownPanelAction(g3, confirm);
    expect(getTown(tavern).prep.rumor).toBe('restless');
    handleTownPanelAction(g3, confirm);
    expect(getTown(tavern).prep.rumor).toBeNull();

    const barracks = withBuilding('barracks');
    getTown(barracks).offers.bounties = ['cull'];
    const g4 = makeGame(barracks);
    openTownPanel(g4, 'barracks');
    select(g4, /^Cull/);
    handleTownPanelAction(g4, confirm);
    expect(getTown(barracks).prep.bounties).toContain('cull');
  });

  it('market buys a ware and trades materials', () => {
    const save = withBuilding('market');
    const ware = generateItem({ floorLevel: 2, forceRarity: 'common' });
    getTown(save).offers.market = [{ kind: 'gear', item: ware, price: 20, sold: false }];
    const name = ware.name;
    const game = makeGame(save);
    openTownPanel(game, 'market');
    draw(game);
    handleTownPanelAction(game, confirm);
    expect(save.stash.map(i => i.name)).toContain(name);
    select(game, /^Trade \d/);
    const timber = save.materials.timber;
    const stone = save.materials.stone;
    handleTownPanelAction(game, confirm);
    expect(save.materials.timber).toBeLessThan(timber);
    expect(save.materials.stone).toBeGreaterThan(stone);
  });

  it('delivering a give wish works once and refuses when poor', () => {
    const save = withBuilding('apothecary');
    getTown(save).villagers.mira.revealed = VILLAGER_DEFS.mira.wishes.map(w => w.id);
    const game = makeGame(save);
    openTownPanel(game, 'apothecary', { tab: 2 });
    select(game, /6 iron/);
    save.materials.iron = 0;
    const before = snapshot(save);
    handleTownPanelAction(game, confirm);
    expect(snapshot(save)).toBe(before);
    save.materials.iron = 6;
    draw(game);
    handleTownPanelAction(game, confirm);
    expect(save.materials.iron).toBe(0);
    expect(getTown(save).villagers.mira.given).toContain('mira_iron');
  });

  it('hidden wishes stay hidden', () => {
    const save = richSave();
    rescueAll(getTown(save));
    const game = makeGame(save, SIZES[2]);
    openTownPanel(game, 'ledger', { tab: 1 });
    const text = draw(game);
    expect(text).toMatch(/\?\?\?/);
    expect(text).not.toMatch(/within 3 tiles of water/);
  });
});

describe('beacon, gate, shelter, bridge', () => {
  it('feeds the beacon and refuses with nothing to give', () => {
    const save = richSave();
    const game = makeGame(save);
    openTownPanel(game, 'beacon');
    select(game, /timber/i);
    handleTownPanelAction(game, { type: 'move', dx: 1, dy: 0 });
    handleTownPanelAction(game, confirm);
    expect(save.materials.timber).toBeLessThan(5000);
    expect(game.townDirty).toBe(true);
    const poor = new SaveData();
    const g = makeGame(poor);
    openTownPanel(g, 'beacon');
    select(g, /timber/i);
    const before = snapshot(poor);
    handleTownPanelAction(g, confirm);
    expect(snapshot(poor)).toBe(before);
    expect(g.townPanel.notice).toBeTruthy();
  });

  it('gate descends from an unlocked floor only', () => {
    const save = new SaveData();
    getTown(save).startFloor = 7;
    const game = makeGame(save);
    openTownPanel(game, 'gate');
    select(game, /^Start floor/);
    handleTownPanelAction(game, { type: 'move', dx: 1, dy: 0 });
    select(game, /^Descend/);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent).toEqual({ type: 'descend', floor: 1, rank: 1 });
  });

  it('gate offers the portal first and asks twice before closing it', () => {
    const save = new SaveData();
    getTown(save).portal = true;
    const game = makeGame(save);
    openTownPanel(game, 'gate');
    const text = draw(game);
    expect(text).toMatch(/closes/i);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent).toEqual({ type: 'returnPortal' });

    game.townIntent = null;
    openTownPanel(game, 'gate');
    select(game, /^Descend/);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent).toBeNull();
    draw(game);
    handleTownPanelAction(game, confirm);
    expect(game.townIntent.type).toBe('descend');
  });

  it('shelter leads to hub screens and the ledger', () => {
    for (const [re, screen] of [[/^Stash/, 'hubStash'], [/^Skill/, 'skillTree'], [/^Achiev/, 'hubAchievements'], [/class/i, 'startMenu']]) {
      const game = makeGame();
      openTownPanel(game, 'shelter');
      select(game, re);
      handleTownPanelAction(game, confirm);
      expect(game.townIntent).toEqual({ type: 'hub', screen });
    }
    const game = makeGame();
    openTownPanel(game, 'shelter');
    select(game, /^Ledger/);
    handleTownPanelAction(game, confirm);
    expect(game.townPanel.id).toBe('ledger');
  });

  it('bridge repairs when affordable and changes nothing when not', () => {
    const poor = new SaveData();
    const g = makeGame(poor);
    openTownPanel(g, 'bridge');
    draw(g);
    const before = snapshot(poor);
    handleTownPanelAction(g, confirm);
    expect(snapshot(poor)).toBe(before);
    expect(g.townPanel.notice).toBeTruthy();

    const save = richSave();
    const game = makeGame(save);
    openTownPanel(game, 'bridge');
    draw(game);
    handleTownPanelAction(game, confirm);
    expect(getTown(save).bridgeRepaired).toBe(true);
    expect(game.townIntent).toEqual({ type: 'saved' });
    expect(game.townPanel).toBeNull();
  });
});

describe('dialogue', () => {
  it('walks beats, calls onDone once, then offers choices', () => {
    let done = 0;
    let picked = null;
    const game = makeGame();
    openTownPanel(game, 'dialogue', {
      beats: [{ speaker: 'kael', text: 'one' }, { speaker: 'Narrator', text: 'two' }],
      onDone: () => { done++; },
      choices: [{ label: 'Talk', onSelect: () => { picked = 'talk'; } }, { label: 'Services', panel: 'shelter' }],
    });
    expect(draw(game)).toMatch(/Kael/);
    handleTownPanelAction(game, confirm);
    expect(done).toBe(0);
    handleTownPanelAction(game, { type: 'wait' });
    expect(done).toBe(1);
    expect(draw(game)).toMatch(/Talk/);
    checkFrame(game, 'choices');
    handleTownPanelAction(game, { type: 'move', dx: 0, dy: 1 });
    handleTownPanelAction(game, confirm);
    expect(game.townPanel.id).toBe('shelter');
    expect(done).toBe(1);
    expect(picked).toBeNull();
  });

  it('empty, missing and huge beats at every size', () => {
    for (const size of SIZES) {
      let done = 0;
      const game = makeGame(new SaveData(), size);
      for (const args of [undefined, null, {}, { beats: [] }, { beats: [null, {}] }]) {
        openTownPanel(game, 'dialogue', args);
        draw(game);
        checkFrame(game, 'empty');
        for (let i = 0; i < 5; i++) handleTownPanelAction(game, confirm);
        expect(game.townPanel).toBeNull();
      }
      openTownPanel(game, 'dialogue', { beats: [{ speaker: 'mira', text: 'word '.repeat(400) }], onDone: () => { done++; } });
      let pages = 0;
      while (game.townPanel && pages < 100) { draw(game); checkFrame(game, 'huge'); handleTownPanelAction(game, confirm); pages++; }
      expect(pages).toBeGreaterThan(1);
      expect(done).toBe(1);
      openTownPanel(game, 'dialogue', { beats: [], choices: Array.from({ length: 12 }, (_, i) => ({ label: `Choice ${i}` })) });
      for (let i = 0; i < 12; i++) { draw(game); checkFrame(game, 'many choices'); handleTownPanelAction(game, { type: 'move', dx: 0, dy: 1 }); }
    }
  });

  it('escape still runs onDone, and onDone may open another panel', () => {
    const game = makeGame();
    openTownPanel(game, 'dialogue', { beats: [{ speaker: 'kael', text: 'x' }], onDone: g => openTownPanel(g, 'ledger') });
    handleTownPanelAction(game, { type: 'close' });
    expect(game.townPanel.id).toBe('ledger');
  });
});

describe('homecoming', () => {
  it('clears the report once and tells the controller to save', () => {
    const save = new SaveData();
    getTown(save).homecoming = { cause: 'Slain by a rat', floors: 3, income: { timber: 3 }, bounties: ['cull'], arrivals: ['lena'], gifts: ['kael'], restorationBefore: 0, restorationAfter: 12 };
    const game = makeGame(save);
    openTownPanel(game, 'homecoming');
    expect(draw(game, 0)).toMatch(/rat/);
    handleTownPanelAction(game, confirm);
    expect(save.town.homecoming).toBeNull();
    expect(game.townIntent).toEqual({ type: 'saved' });
    expect(game.townPanel).toBeNull();
  });
});
