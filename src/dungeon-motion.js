import { getItemSpriteKey } from './dungeon-sprites.js';

// how things move between turns: gliding, lunges, hit flashes and death puffs.
// it only reads game state. nothing here can change a turn.
export const GLIDE_MS = 95;
const LUNGE_MS = 150;
const FLASH_MS = 110;
const PUFF_MS = 420;
export const SWING_MS = 260;
const SNAP_TILES = 2.5;

export function prefersStillness() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// how each held item moves in an attack. `points` is where its icon aims, in quarter turns
// (0 right, -1 up), and `grip` the pixel it turns around
const SWING_GEAR = {
  item_sword: { style: 'slash', points: -0.5, grip: [3, 13] },
  item_rusty_sword: { style: 'slash', points: -0.5, grip: [3, 13] },
  item_dagger: { style: 'thrust', points: -0.5, grip: [4, 12] },
  item_greataxe: { style: 'chop', points: -0.5, grip: [3, 13] },
  item_longbow: { style: 'shoot', points: 0, grip: [8, 8] },
  item_training_bow: { style: 'shoot', points: 0, grip: [8, 8] },
  item_crossbow: { style: 'shoot', points: -1, grip: [8, 8] },
  item_staff: { style: 'cast', points: -0.5, grip: [6, 10], glow: '190,120,255' },
  item_wand: { style: 'cast', points: -0.5, grip: [4, 12], glow: '110,215,255' },
  item_apprentice_wand: { style: 'cast', points: -0.5, grip: [4, 12], glow: '110,215,255' },
  item_orb: { style: 'cast', points: 0, grip: [8, 8], glow: '225,200,255' },
  item_shield: { style: 'bash', points: 0, grip: [8, 8] },
};
const ARMED_FOES = { skeleton: 'item_rusty_sword', skeleton_archer: 'item_longbow', boss_bone_lord: 'item_staff', boss_tyrant: 'item_greataxe' };
const SWING_ARC = { slash: [-1.3, 1.1], chop: [-1.9, 0.7], claw: [-0.9, 0.9] };

// what an attacker swings: its own weapon, or bare fists and claws
export function getSwing(entity, damageType = 'melee') {
  const isPlayer = !!entity && entity.type === 'player';
  const foe = entity && Object.hasOwn(ARMED_FOES, entity.spriteKey) ? ARMED_FOES[entity.spriteKey] : null;
  const held = isPlayer ? getItemSpriteKey(entity.equipment?.leftHand) : foe;
  if (held && Object.hasOwn(SWING_GEAR, held)) return { key: held, ...SWING_GEAR[held] };
  if (damageType === 'ranged') return { key: 'item_longbow', ...SWING_GEAR.item_longbow };
  if (damageType === 'magic') return { key: null, style: 'cast', points: 0, grip: [8, 8], glow: '110,215,255' };
  return { key: null, style: isPlayer ? 'punch' : 'claw', points: 0, grip: [8, 8] };
}

// turn (radians from the target line), reach (tiles from the attacker) and opacity at t from 0 to 1
export function getSwingPose(style, t) {
  const at = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 1));
  const eased = 1 - (1 - at) ** 3;
  const push = Math.sin(at * Math.PI);
  const alpha = Math.min(1, (1 - at) / 0.3);
  const arc = Object.hasOwn(SWING_ARC, style) ? SWING_ARC[style] : null;
  if (arc) return { turn: arc[0] + (arc[1] - arc[0]) * eased, reach: 0.3 + push * 0.15, alpha };
  if (style === 'shoot') return { turn: 0, reach: 0.45 - (1 - eased) * 0.15, alpha };
  if (style === 'cast') return { turn: -0.45 * push, reach: 0.4 + push * 0.1, alpha };
  return { turn: 0, reach: 0.25 + push * 0.45, alpha };
}

export class DungeonMotion {
  constructor(still = false) {
    this.still = still;
    this.count = 0;
    this.forget();
  }

  forget() {
    this.tracks = new WeakMap();
    this.seen = [];
    this.puffs = [];
    this.map = null;
  }

  glide(track, now) {
    const t = Math.max(0, Math.min(1, (now - track.start) / GLIDE_MS));
    return { x: track.fromX + (track.toX - track.fromX) * t, y: track.fromY + (track.toY - track.fromY) * t };
  }

  track(entity, now) {
    const { x, y } = entity.position;
    let track = this.tracks.get(entity);
    if (!track) {
      track = { fromX: x, fromY: y, toX: x, toY: y, start: now, flip: false, phase: (this.count++ * 0.37) % 1, hp: entity.hp, hitAt: -Infinity, lunge: null, swing: null };
      this.tracks.set(entity, track);
      return track;
    }
    if (track.toX !== x || track.toY !== y) {
      const at = this.glide(track, now);
      const far = Math.abs(x - at.x) > SNAP_TILES || Math.abs(y - at.y) > SNAP_TILES;
      if (x !== track.toX) track.flip = x < track.toX;
      track.fromX = far || this.still ? x : at.x;
      track.fromY = far || this.still ? y : at.y;
      track.toX = x;
      track.toY = y;
      track.start = now;
    }
    if (entity.hp < track.hp) track.hitAt = now;
    track.hp = entity.hp;
    return track;
  }

  // where to draw an entity, in tiles, and how
  place(entity, now) {
    const track = this.track(entity, now);
    const at = this.glide(track, now);
    if (track.lunge) {
      const t = (now - track.lunge.start) / LUNGE_MS;
      if (t >= 1) track.lunge = null;
      else if (t > 0) {
        const reach = Math.sin(t * Math.PI) * 0.38;
        at.x += track.lunge.dx * reach;
        at.y += track.lunge.dy * reach;
      }
    }
    return { x: at.x, y: at.y, flip: track.flip, flash: now - track.hitAt < FLASH_MS };
  }

  lunge(entity, dx, dy, now, damageType = 'melee') {
    if (this.still || !entity) return;
    const track = this.track(entity, now);
    // one blow that hits several enemies is one swing, at the first of them
    if (track.swing?.start === now) return;
    if (dx || dy) track.swing = { ...getSwing(entity, damageType), angle: Math.atan2(dy, dx), start: now };
    if (dx) track.flip = dx < 0;
    track.lunge = { dx: Math.sign(dx), dy: Math.sign(dy), start: now };
  }

  // the swing in progress with its pose, or null
  swing(entity, now) {
    const swing = this.tracks.get(entity)?.swing;
    if (!swing) return null;
    const t = (now - swing.start) / SWING_MS;
    return t >= 0 && t < 1 ? { ...swing, ...getSwingPose(swing.style, t), t } : null;
  }

  // call once a frame with everything drawn; whatever left the list by dying leaves a puff
  sync(map, shown, now) {
    if (map !== this.map) {
      this.forget();
      this.map = map;
    }
    for (const entity of this.seen) {
      if (entity.hp > 0 || shown.includes(entity)) continue;
      const at = this.glide(this.track(entity, now), now);
      this.puffs.push({ x: at.x, y: at.y, big: (entity.renderScale || 1) > 1, start: now });
    }
    this.seen = shown.slice();
    this.puffs = this.livePuffs(now);
  }

  livePuffs(now) {
    return this.puffs.filter(p => now - p.start < PUFF_MS).map(p => ({ ...p, t: Math.max(0, (now - p.start) / PUFF_MS) }));
  }
}
