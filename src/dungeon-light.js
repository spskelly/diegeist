// darkness as a tiny picture, one pixel per tile, stretched over the floor so its
// edges come out soft. it shows what the rules already say is visible, never more.
export const DARK_UNSEEN = 0.86;
export const DARK_REMEMBERED = 0.66;
const DARK_SIGHT_EDGE = 0.5;
const LIGHT_EASE_MS = 90;
const TORCH_REACH = 4.5;

export function darknessAt(map, x, y, hero, radius, torch = 0) {
  if (!map.isExplored(x, y)) return DARK_UNSEEN;
  if (!map.isVisible(x, y)) return DARK_REMEMBERED - torch * 0.16;
  const reach = Number.isFinite(radius) && radius > 0 ? radius + 1 : 1;
  const d = Math.min(1, Math.hypot(x - hero.x, y - hero.y) / reach);
  return Math.max(0, DARK_SIGHT_EDGE * d * d - torch * 0.34);
}

export class DungeonLight {
  constructor() {
    this.map = null;
    this.glows = {};
  }

  reset(map, torches) {
    this.map = map;
    this.fresh = true;
    this.level = new Float32Array(map.width * map.height);
    this.canvas = null;
    this.kindle(torches);
  }

  // how much torchlight reaches each tile; again whenever a torch is found
  kindle(torches) {
    const map = this.map;
    this.torches = torches;
    this.torch = new Float32Array(map.width * map.height);
    for (const t of torches) {
      for (let y = Math.max(0, t.y - 1); y <= Math.min(map.height - 1, t.y + 5); y++) {
        for (let x = Math.max(0, t.x - 5); x <= Math.min(map.width - 1, t.x + 5); x++) {
          const lit = 1 - Math.hypot(x - t.x, y - t.y - 0.6) / TORCH_REACH;
          const i = y * map.width + x;
          if (lit > 0) this.torch[i] = Math.min(1, Math.max(this.torch[i], lit));
        }
      }
    }
  }

  step(map, hero, radius, torches, now) {
    if (map !== this.map) this.reset(map, torches);
    else if (torches !== this.torches) this.kindle(torches);
    const ease = this.fresh ? 1 : 1 - Math.exp(-Math.max(0, now - this.last) / LIGHT_EASE_MS);
    this.fresh = false;
    this.last = now;
    for (let y = 0, i = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++, i++) {
        const target = darknessAt(map, x, y, hero, radius, this.torch[i]);
        this.level[i] += (target - this.level[i]) * ease;
      }
    }
  }

  at(x, y) {
    return this.level[y * this.map.width + x];
  }

  // rgb is the biome's darkness; at is the screen box of the whole map
  draw(ctx, createCanvas, rgb, box, screen) {
    const { width, height } = this.map;
    if (!this.canvas) {
      this.canvas = createCanvas(width, height);
      this.pixels = this.canvas.getContext('2d').createImageData(width, height);
      for (let i = 0; i < this.level.length; i++) this.pixels.data.set(rgb, i * 4);
    }
    for (let i = 0; i < this.level.length; i++) this.pixels.data[i * 4 + 3] = this.level[i] * 255;
    this.canvas.getContext('2d').putImageData(this.pixels, 0, 0);
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, box.x, box.y, box.w, box.h);
    ctx.imageSmoothingEnabled = smooth;
    // past the edge of the map
    ctx.fillStyle = `rgba(${rgb.join(',')},${DARK_UNSEEN})`;
    const right = box.x + box.w;
    const bottom = box.y + box.h;
    if (box.y > 0) ctx.fillRect(0, 0, screen.w, box.y);
    if (bottom < screen.h) ctx.fillRect(0, bottom, screen.w, screen.h - bottom);
    if (box.x > 0) ctx.fillRect(0, box.y, box.x, box.h);
    if (right < screen.w) ctx.fillRect(right, box.y, screen.w - right, box.h);
  }

  glow(createCanvas, rgb) {
    if (!this.glows[rgb]) {
      const canvas = createCanvas(64, 64);
      const c = canvas.getContext('2d');
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${rgb},0.55)`);
      g.addColorStop(0.4, `rgba(${rgb},0.18)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
      this.glows[rgb] = canvas;
    }
    return this.glows[rgb];
  }
}
