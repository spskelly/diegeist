// how things move between turns: gliding, lunges, hit flashes and death puffs.
// it only reads game state. nothing here can change a turn.
export const GLIDE_MS = 95;
const LUNGE_MS = 150;
const FLASH_MS = 110;
const PUFF_MS = 420;
const SNAP_TILES = 2.5;

export function prefersStillness() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      track = { fromX: x, fromY: y, toX: x, toY: y, start: now, flip: false, phase: (this.count++ * 0.37) % 1, hp: entity.hp, hitAt: -Infinity, lunge: null };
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

  lunge(entity, dx, dy, now) {
    if (this.still || !entity) return;
    const track = this.track(entity, now);
    if (dx) track.flip = dx < 0;
    track.lunge = { dx: Math.sign(dx), dy: Math.sign(dy), start: now };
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
