import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildDungeonSprites, getItemSpriteKey } from '../src/dungeon-sprites.js';
import {
  ITEM_TEMPLATES, CONSUMABLE_TYPES, generateItem, generateConsumable,
  createRecallDraught, createStarterWeapon,
} from '../src/items.js';
import { BREW_DEFS } from '../src/town-data.js';

// just enough canvas: fillRect, drawImage at an offset, source-in
function fakeCanvas(w, h) {
  const px = new Map();
  const clipped = [];
  const ctx = {
    fillStyle: '',
    globalCompositeOperation: 'source-over',
    fillRect(x, y, rw, rh) {
      if (this.globalCompositeOperation === 'source-in') {
        for (const k of px.keys()) px.set(k, this.fillStyle);
        return;
      }
      for (let j = y; j < y + rh; j++) {
        for (let i = x; i < x + rw; i++) {
          if (i < 0 || j < 0 || i >= w || j >= h) clipped.push([i, j]);
          else px.set(`${i},${j}`, this.fillStyle);
        }
      }
    },
    drawImage(src, dx, dy) {
      for (const [k, color] of src.px) {
        const [x, y] = k.split(',').map(Number);
        if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) px.set(`${x + dx},${y + dy}`, color);
      }
    },
  };
  return { width: w, height: h, px, clipped, getContext: () => ctx };
}

const made = [];
const sprites = buildDungeonSprites((w, h) => {
  const c = fakeCanvas(w, h);
  made.push(c);
  return c;
});

const OUTLINE = '#1f1822';
const dump = c => [...c.px].sort().join(';');
const floorSource = readFileSync(new URL('../src/game-floor.js', import.meta.url), 'utf8');
const used = [...new Set([...floorSource.matchAll(/spriteKey: '([a-z_]+)'/g)].map(m => m[1]))];
const enemies = ['rat', 'bat', 'leech', 'slime', 'skeleton', 'skeleton_archer', 'zombie', 'demon', 'cultist'];
const bosses = ['boss_tyrant', 'boss_brood_mother', 'boss_rat_king', 'boss_bone_lord'];
const heroes = ['player_fighter', 'player_archer', 'player_mage'];

describe('buildDungeonSprites', () => {
  it('finds the enemy keys the floor builder uses', () => {
    expect(used.length).toBeGreaterThanOrEqual(12);
  });

  it('has two differing frames at the right size for every character', () => {
    for (const key of new Set([...heroes, ...enemies, ...bosses, ...used])) {
      const size = key.startsWith('boss_') ? 32 : 16;
      for (const f of [0, 1]) {
        const s = sprites[`${key}_${f}`];
        expect(s, `${key}_${f}`).toBeDefined();
        expect([s.width, s.height]).toEqual([size, size]);
      }
      expect(dump(sprites[`${key}_0`]), key).not.toBe(dump(sprites[`${key}_1`]));
    }
  });

  it('draws no blank art and never paints outside a canvas', () => {
    for (const [key, s] of Object.entries(sprites)) {
      expect(s.px.size, key).toBeGreaterThan(20);
    }
    for (const c of made) expect(c.clipped).toEqual([]);
  });

  it('leaves room for the outline: only outline pixels on the border', () => {
    for (const [key, s] of Object.entries(sprites)) {
      for (const [k, color] of s.px) {
        const [x, y] = k.split(',').map(Number);
        const edge = x === 0 || y === 0 || x === s.width - 1 || y === s.height - 1;
        if (edge) expect(color, `${key} ${k}`).toBe(OUTLINE);
      }
    }
  });

  it('rings the art with the town outline', () => {
    for (const key of ['rat_0', 'item_sword', 'boss_tyrant_0']) {
      expect([...sprites[key].px.values()]).toContain(OUTLINE);
    }
  });

  it('gives every character, boss and icon distinct art', () => {
    const keys = Object.keys(sprites).filter(k => !k.endsWith('_1'));
    expect(new Set(keys.map(k => dump(sprites[k]))).size).toBe(keys.length);
  });

  it('has the projectiles, pointing right', () => {
    for (const key of ['arrow_projectile', 'arcbolt_projectile']) {
      expect(sprites[key].width).toBe(16);
      expect(sprites[key].px.size).toBeGreaterThan(8);
    }
  });

  it('only paints valid colors', () => {
    for (const [key, s] of Object.entries(sprites)) {
      for (const color of s.px.values()) expect(color, key).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('returns nothing without a canvas factory', () => {
    for (const bad of [undefined, null, 5, {}]) expect(buildDungeonSprites(bad)).toEqual({});
  });
});

describe('getItemSpriteKey', () => {
  const resolves = item => {
    const key = getItemSpriteKey(item);
    expect(key, JSON.stringify(item)).toMatch(/^item_/);
    expect(sprites[key], key).toBeDefined();
    return key;
  };

  it('resolves every gear base name, by sprite and by name alone', () => {
    for (const t of ITEM_TEMPLATES) {
      const base = `item_${t.baseName.toLowerCase().replace(/ /g, '_')}`;
      expect(resolves({ type: t.baseType, slot: t.slot, sprite: base.slice(5) })).toBe(base);
      expect(resolves({ type: t.baseType, name: `Mighty ${t.baseName} of the Aegis` })).toBe(base);
    }
  });

  it('resolves whatever the generators produce', () => {
    for (let i = 0; i < 1000; i++) {
      resolves(generateItem({ floorLevel: 1 + (i % 12) }));
      expect(resolves(generateConsumable(3))).not.toBe('item_potion_unknown');
    }
    for (const c of ['fighter', 'archer', 'mage']) {
      const w = createStarterWeapon(c);
      expect(resolves(w)).toBe(`item_${w.sprite}`);
    }
  });

  it('gives each consumable and brew its own icon', () => {
    const items = CONSUMABLE_TYPES.map(c => ({ type: 'consumable', sprite: 'consumable', name: c.name, effect: c.effect, magnitude: c.magnitudeBase }));
    items.push(createRecallDraught());
    expect(new Set(items.map(resolves)).size).toBe(items.length);
    for (const def of Object.values(BREW_DEFS)) {
      expect(items.some(i => i.name === def.name), def.name).toBe(true);
    }
  });

  it('splits heal potions at half health', () => {
    expect(resolves({ type: 'consumable', effect: 'heal', magnitude: 0.49 })).toBe('item_potion_minor');
    expect(resolves({ type: 'consumable', effect: 'heal', magnitude: 0.5 })).toBe('item_potion_major');
    expect(resolves({ type: 'consumable', effect: 'heal' })).toBe('item_potion_minor');
    expect(resolves({ type: 'consumable', effect: 'heal', magnitude: NaN })).toBe('item_potion_minor');
  });

  it('handles the hub shop items', () => {
    expect(resolves({ name: 'Common Sword', type: 'weapon', slot: 'leftHand', sprite: 'sword' })).toBe('item_sword');
  });

  it('falls back sensibly for damaged or unknown items', () => {
    expect(resolves({ type: 'consumable' })).toBe('item_potion_unknown');
    expect(resolves({ type: 'consumable', effect: 'constructor' })).toBe('item_potion_unknown');
    expect(resolves({ type: 'consumable', effect: 7, name: null })).toBe('item_potion_unknown');
    expect(resolves({ type: 'weapon' })).toBe('item_sword');
    expect(resolves({ type: 'armor', slot: 'head', sprite: 'toString' })).toBe('item_helmet');
    expect(resolves({ type: 'armor', slot: '__proto__', name: 42 })).toBe('item_leather_armor');
    expect(resolves({ type: 'accessory' })).toBe('item_ring');
    expect(resolves({ slot: 'accessory2' })).toBe('item_amulet');
    expect(resolves({ slot: 'rightHand', sprite: 'constructor' })).toBe('item_shield');
    expect(resolves({ sprite: 'orb' })).toBe('item_orb');
    // a word that only contains a base name is not that base
    expect(resolves({ type: 'armor', slot: 'legs', name: 'Swordsman Wraps' })).toBe('item_boots');
  });

  it('returns null for a non-item', () => {
    for (const bad of [null, undefined, 0, NaN, '', 'Sword', true, [], [{ sprite: 'sword' }], {},
      { sprite: 'zzz' }, { name: 'Rat', type: 'enemy' }, { sprite: 5, type: 9 }]) {
      expect(getItemSpriteKey(bad), String(JSON.stringify(bad))).toBeNull();
    }
  });
});
