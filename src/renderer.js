import { TILE } from './constants.js';
import { makeCanvas } from './sprites.js';
import { getItemSpriteKey } from './dungeon-sprites.js';
import { DungeonGround, dungeonArt } from './dungeon-tiles.js';
import { DungeonLight } from './dungeon-light.js';
import { DungeonMotion, prefersStillness } from './dungeon-motion.js';
import { tsHash } from './town-sprites.js';
import { getSceneSprites } from './town-scene.js';
import { getRarityColor } from './game-utils.js';

const IDLE_MS = 460;

export class Renderer {
  constructor(canvas, spriteRegistry, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = spriteRegistry;
    this.camera = camera;
    this.ctx.imageSmoothingEnabled = false;
    this.still = prefersStillness();
    this.motion = new DungeonMotion(this.still);
    this.ground = new DungeonGround(makeCanvas);
    this.light = new DungeonLight();
    this.followerMarks = {};
  }

  // the whole map as one box on screen, whole pixels only so nothing swims
  mapBox(map) {
    const { sx, sy } = this.camera.tileToScreen(0, 0);
    const ts = this.camera.tileSize;
    return { x: Math.round(sx), y: Math.round(sy), w: map.width * ts, h: map.height * ts };
  }

  drawGround(map, biome) {
    const cam = this.camera;
    const ctx = this.ctx;
    const box = this.mapBox(map);
    const x0 = Math.floor(cam.x) - 2;
    const y0 = Math.floor(cam.y) - 2;
    this.ground.update(map, biome, { x0, y0, x1: x0 + cam.viewportWidth + 4, y1: y0 + cam.viewportHeight + 4 });
    if (this.beyondFor !== this.ground.beyond) {
      this.beyondFor = this.ground.beyond;
      this.beyondFill = ctx.createPattern(this.ground.beyond, 'repeat');
    }
    // the ground picture is opaque, so the backdrop is only needed past its edges
    if (box.x > 0 || box.y > 0 || box.x + box.w < this.canvas.width || box.y + box.h < this.canvas.height) {
      const unit = cam.zoom;
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.scale(unit, unit);
      ctx.fillStyle = this.beyondFill;
      const left = -box.x / unit;
      const top = -box.y / unit;
      const right = left + this.canvas.width / unit;
      const bottom = top + this.canvas.height / unit;
      const w = map.width * 16;
      const h = map.height * 16;
      if (top < 0) ctx.fillRect(left, top, right - left, -top);
      if (bottom > h) ctx.fillRect(left, h, right - left, bottom - h);
      if (left < 0) ctx.fillRect(left, 0, -left, h);
      if (right > w) ctx.fillRect(w, 0, right - w, h);
      ctx.restore();
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.ground.canvas, box.x, box.y, box.w, box.h);
  }

  eachInView(map, visit) {
    const cam = this.camera;
    for (let y = Math.max(0, Math.floor(cam.y) - 1); y <= Math.min(map.height - 1, cam.y + cam.viewportHeight + 1); y++) {
      for (let x = Math.max(0, Math.floor(cam.x) - 1); x <= Math.min(map.width - 1, cam.x + cam.viewportWidth + 1); x++) {
        if (map.isVisible(x, y)) visit(x, y, map.getTile(x, y));
      }
    }
  }

  // light moving on water, and a slow shine on the stairs so the way down is easy to find
  drawShimmer(map, now) {
    const cam = this.camera;
    const unit = cam.zoom;
    this.eachInView(map, (x, y, tile) => {
      if (tile !== TILE.WATER && tile !== TILE.STAIRS_DOWN) return;
      const { sx, sy } = cam.tileToScreen(x, y);
      if (tile === TILE.STAIRS_DOWN) {
        const pulse = this.still ? 0.5 : 0.5 + Math.sin(now / 600) * 0.5;
        this.glowAt('255,225,160', sx + cam.tileSize / 2, sy + cam.tileSize / 2, cam.tileSize * 1.7, 0.45 + pulse * 0.3);
        return;
      }
      const phase = (Math.floor((this.still ? 0 : now) / 240) + Math.floor(tsHash(x, y, 3) * 9)) % 9;
      if (phase > 3) return;
      this.ctx.fillStyle = `rgba(215,240,245,${phase % 3 ? 0.55 : 0.25})`;
      this.ctx.fillRect(Math.round(sx + (3 + tsHash(x, y, 4) * 6 + phase) * unit), Math.round(sy + (5 + tsHash(x, y, 5) * 7) * unit), Math.round(4 * unit), Math.max(1, Math.round(unit)));
    });
  }

  glowAt(rgb, cx, cy, radius, alpha) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(this.light.glow(makeCanvas, rgb), cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  drawTorches(map, now) {
    const cam = this.camera;
    const unit = cam.zoom;
    for (const t of this.ground.torches) {
      if (!map.isExplored(t.x, t.y) || !cam.isInView(t.x, t.y, 3)) continue;
      const { sx, sy } = cam.tileToScreen(t.x, t.y);
      const beat = this.still ? 0 : Math.floor(now / 110) + t.x * 7 + t.y * 3;
      const tall = 4 + (beat % 3 === 0 ? 1 : 0);
      const lean = beat % 4 === 1 ? 1 : 0;
      const px = (x, y, w, h, color) => {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(Math.round(sx + x * unit), Math.round(sy + y * unit), Math.ceil(w * unit), Math.ceil(h * unit));
      };
      const lit = map.isVisible(t.x, t.y) || map.isVisible(t.x, t.y + 1);
      this.glowAt(t.flame[0], sx + 8 * unit, sy + 9 * unit, cam.tileSize * (2.6 + (beat % 5) * 0.04), lit ? 0.75 : 0.22);
      if (!lit) this.ctx.globalAlpha = 0.45;
      px(6, 7 - tall + 1, 4, tall, t.flame[1]);
      px(7 + lean, 7 - tall, 1, 2, t.flame[1]);
      px(7, 7 - tall + 2, 2, tall - 1, t.flame[2]);
      this.ctx.globalAlpha = 1;
    }
  }

  // art stands on its tile: centered, feet near the bottom, larger art spilling up and sideways
  drawFigure(sprite, at) {
    const ctx = this.ctx;
    const cam = this.camera;
    const unit = cam.zoom;
    const { sx, sy } = cam.tileToScreen(at.x, at.y);
    const w = sprite.width * unit;
    const h = sprite.height * unit;
    const left = Math.round(sx + (cam.tileSize - w) / 2);
    const top = Math.round(sy + cam.tileSize - h - 2 * unit);
    ctx.fillStyle = 'rgba(10,6,18,0.38)';
    const shade = w * 0.62;
    ctx.fillRect(Math.round(left + (w - shade) / 2), Math.round(top + h - 2 * unit), Math.round(shade), Math.round(3 * unit));
    ctx.fillRect(Math.round(left + (w - shade) / 2 + unit), Math.round(top + h - 3 * unit), Math.round(shade - 2 * unit), Math.round(5 * unit));
    const art = at.flash ? this.sprites.silhouette(sprite) : sprite;
    if (at.flip) {
      ctx.save();
      ctx.translate(left + w, top);
      ctx.scale(-1, 1);
      ctx.drawImage(art, 0, 0, w, h);
      ctx.restore();
    } else ctx.drawImage(art, left, top, w, h);
  }

  idleFrame(entity, now) {
    // each creature keeps its own rhythm so a pack never bobs in step
    if (this.still) return 0;
    return Math.floor(now / IDLE_MS + this.motion.track(entity, now).phase) % 2;
  }

  drawEntity(entity, map, now = 0) {
    const at = this.motion.place(entity, now);
    if (!map.isVisible(entity.position.x, entity.position.y)) return;
    const sprite = this.sprites.get(entity.spriteKey || 'rat', this.idleFrame(entity, now)) || this.sprites.get('rat');
    if (!sprite) return;
    if ((entity.renderScale || 1) > 1) {
      const { sx, sy } = this.camera.tileToScreen(at.x, at.y);
      const ts = this.camera.tileSize;
      const rgb = /(\d+), *(\d+), *(\d+)/.exec(entity.auraColor || '')?.slice(1, 4).join(',') || '200,40,40';
      this.glowAt(rgb, sx + ts / 2, sy + ts / 4, ts * 1.9, 0.8);
    }
    this.drawFigure(sprite, at);
  }

  drawPlayer(player, now = 0) {
    const sprite = this.sprites.get(`player_${player.playerClass}`, this.idleFrame(player, now));
    if (sprite) this.drawFigure(sprite, this.motion.place(player, now));
  }

  // the weapon in use, turned toward its target and riding along with the attacker
  drawSwing(entity, now) {
    const swing = this.motion.swing(entity, now);
    if (!swing) return;
    const ts = this.camera.tileSize;
    const size = (entity.renderScale || 1) > 1 ? 1.5 : 1;
    const at = this.motion.place(entity, now);
    const { sx, sy } = this.camera.tileToScreen(at.x, at.y);
    const cx = sx + ts / 2 + Math.cos(swing.angle) * swing.reach * ts * size;
    const cy = sy + ts / 2 + Math.sin(swing.angle) * swing.reach * ts * size;
    if (swing.glow) this.glowAt(swing.glow, cx, cy, ts * 0.9, swing.alpha * 0.8);
    const ctx = this.ctx;
    const unit = ts / 16 * size;
    ctx.save();
    ctx.globalAlpha = swing.alpha;
    ctx.translate(cx, cy);
    ctx.rotate(swing.angle);
    // mirrored when aiming left, so a blow always falls from above
    if (Math.cos(swing.angle) < -0.01) ctx.scale(1, -1);
    ctx.rotate(swing.turn);
    const px = (x, y, w, h, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x * unit, y * unit, w * unit, h * unit);
    };
    if (swing.style === 'claw') {
      for (const y of [-4, 0, 4]) {
        px(1, y, 8, 1.5, '#fff3e0');
        px(-2, y, 3, 1, '#e08a7a');
      }
    } else if (swing.style === 'punch') {
      px(-3, -2, 6, 4, '#3a2230'); px(-2, -3, 4, 6, '#3a2230');
      px(-2, -2, 4, 4, '#e8b48a');
    }
    const sprite = swing.key && this.sprites.get(swing.key);
    if (sprite) {
      ctx.rotate(-swing.points * Math.PI / 2);
      ctx.drawImage(sprite, -swing.grip[0] * unit, -swing.grip[1] * unit, 16 * unit, 16 * unit);
    }
    ctx.restore();
  }

  drawItems(map, now) {
    const cam = this.camera;
    const ctx = this.ctx;
    const unit = cam.zoom;
    const size = Math.round(cam.tileSize * 0.75);
    for (const item of map.items) {
      const { position } = item;
      if (!map.isVisible(position.x, position.y) || !cam.isInView(position.x, position.y, 1)) continue;
      const { sx, sy } = cam.tileToScreen(position.x, position.y);
      const hover = this.still ? 0 : Math.round(Math.sin(now / 420 + position.x * 2 + position.y) * unit);
      const cx = sx + cam.tileSize / 2;
      ctx.fillStyle = 'rgba(10,6,18,0.38)';
      ctx.fillRect(Math.round(cx - 5 * unit), Math.round(sy + 13 * unit), Math.round(10 * unit), Math.round(2 * unit));
      const [r, g, b] = [1, 3, 5].map(i => parseInt((getRarityColor(item?.rarity) || '').slice(i, i + 2), 16));
      this.glowAt([r, g, b].every(Number.isFinite) ? `${r},${g},${b}` : '255,220,120', cx, sy + 8 * unit, cam.tileSize * 0.85, 0.7);
      const sprite = this.sprites.get(getItemSpriteKey(item));
      if (sprite) ctx.drawImage(sprite, Math.round(cx - size / 2), Math.round(sy + unit + hover), size, size);
      else {
        ctx.fillStyle = '#ffd06a';
        ctx.fillRect(Math.round(cx - 3 * unit), Math.round(sy + 5 * unit + hover), Math.round(6 * unit), Math.round(6 * unit));
      }
    }
  }

  drawPuffs(map, now) {
    const cam = this.camera;
    for (const p of this.motion.livePuffs(now)) {
      if (!map.isVisible(Math.round(p.x), Math.round(p.y))) continue;
      const { sx, sy } = cam.tileToScreen(p.x + 0.5, p.y + 0.4);
      const count = p.big ? 14 : 7;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + tsHash(i, count, 9);
        const out = cam.tileSize * (p.big ? 1.3 : 0.65) * Math.sqrt(p.t) * (0.6 + tsHash(i, 3, 8) * 0.5);
        const size = Math.max(1, Math.round((p.big ? 6 : 4) * (1 - p.t) * cam.zoom));
        this.ctx.fillStyle = `rgba(232,222,205,${(0.8 * (1 - p.t)).toFixed(2)})`;
        this.ctx.fillRect(Math.round(sx + Math.cos(angle) * out - size / 2), Math.round(sy + Math.sin(angle) * out * 0.7 - p.t * cam.tileSize * 0.3), size, size);
      }
    }
  }

  // a drifting memory light: soft rings, a bright shard and two motes circling it
  drawEchoes(map, now = Date.now()) {
    const ts = this.camera.tileSize;
    const unit = ts / 16;
    const time = Number.isFinite(now) ? now : 0;
    const ctx = this.ctx;
    const disc = (x, y, r, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const echo of map.echoes || []) {
      if (echo.opened || !this.camera.isInView(echo.x, echo.y, 1)) continue;
      // the watchtower marks echoes through the dark
      if (!map.isVisible(echo.x, echo.y) && !(echo.marked && map.isExplored(echo.x, echo.y))) continue;
      const { sx, sy } = this.camera.tileToScreen(echo.x, echo.y);
      // two echoes never bob in step
      const phase = time / 520 + echo.x * 1.7 + echo.y * 2.3;
      const cx = sx + ts / 2 + Math.sin(phase * 0.6) * unit;
      const cy = sy + ts * 0.45 + Math.sin(phase) * unit * 1.5;
      const pulse = 1 + Math.sin(phase * 1.4) * 0.08;
      disc(cx, sy + ts * 0.88, unit * 3, 'rgba(120, 220, 255, 0.22)');
      disc(cx, cy, unit * 11 * pulse, 'rgba(110, 200, 255, 0.10)');
      disc(cx, cy, unit * 7 * pulse, 'rgba(140, 225, 255, 0.20)');
      disc(cx, cy, unit * 4 * pulse, 'rgba(255, 228, 160, 0.45)');
      const px = (dx, dy, w, h, color) => {
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(cx + dx * unit), Math.round(cy + dy * unit), Math.ceil(w * unit), Math.ceil(h * unit));
      };
      px(-1, -4, 2, 8, '#bdf2ff');
      px(-3, -1, 6, 2, '#bdf2ff');
      px(-2, -2, 4, 4, '#e9fbff');
      px(-1, -1, 2, 2, '#fff6cf');
      for (const offset of [0, Math.PI]) {
        px(Math.cos(phase * 1.3 + offset) * 6, Math.sin(phase * 1.3 + offset) * 3, 1, 1, '#ffe39a');
      }
    }
  }

  // the town's own villager art; the dungeon sprite set has none
  villagerSprite(key) {
    if (!this.townSprites && typeof document !== 'undefined') this.townSprites = getSceneSprites();
    return this.sprites.get(key) || this.townSprites?.[key] || null;
  }

  // rescued villagers trail behind; they take no tile and no turns
  drawFollowers(map, player, now = Date.now()) {
    const ts = this.camera.tileSize;
    const trail = map.followerTrail || [];
    (map.followers || []).forEach((id, i) => {
      const mark = (this.followerMarks[id] ||= { hp: 1 });
      mark.position = trail[i] || player.position;
      const spot = this.motion.place(mark, now);
      const { sx, sy } = this.camera.tileToScreen(spot.x, spot.y);
      const shift = trail[i] ? 0 : Math.floor(ts * 0.3) * (i + 1);
      const frame = this.still ? 0 : (Math.floor(now / 320) + i) % 2;
      const sprite = this.villagerSprite(`villager_${id}_${frame}`);
      if (sprite) {
        this.ctx.drawImage(sprite, sx - shift, sy, ts, ts);
        return;
      }
      this.ctx.fillStyle = '#e8c48a';
      this.ctx.fillRect(sx - shift + Math.floor(ts * 0.3), sy + Math.floor(ts * 0.15), Math.floor(ts * 0.4), Math.floor(ts * 0.7));
    });
  }

  render({ map, player, biome = 'dungeon', fov = 8, lunges = [], now = 0 }) {
    const enemies = map.entities.filter(e => e.type === 'enemy' && e.isAlive());
    this.motion.sync(map, enemies.filter(e => map.isVisible(e.position.x, e.position.y)), now);
    for (const l of lunges) {
      if (!l.drawn) this.motion.lunge(l.entity, l.dx, l.dy, now, l.damageType);
      l.drawn = true;
    }
    const hero = player ? this.motion.glide(this.motion.track(player, now), now) : null;
    if (hero) this.camera.centerOn(hero.x, hero.y, map.width, map.height);
    // nothing is drawn where the bottom panel will cover it
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(0, 0, this.canvas.width, this.camera.offsetY * 2 + this.camera.viewportHeight * this.camera.tileSize + 1);
    this.ctx.clip();
    this.drawGround(map, biome);
    this.light.step(map, hero || { x: 0, y: 0 }, fov, this.ground.torches, now);
    const deep = dungeonArt(biome).beyond[0];
    const rgb = [1, 3, 5].map(i => parseInt(deep.slice(i, i + 2), 16));
    this.light.draw(this.ctx, makeCanvas, rgb, this.mapBox(map), { w: this.canvas.width, h: this.canvas.height });
    this.drawShimmer(map, now);
    this.drawTorches(map, now);
    this.drawItems(map, now);
    this.drawEchoes(map, now);
    // nearer things overlap farther ones
    for (const enemy of enemies.sort((a, b) => a.position.y - b.position.y)) this.drawEntity(enemy, map, now);
    this.drawPuffs(map, now);
    if (player) {
      this.drawFollowers(map, player, now);
      this.drawPlayer(player, now);
    }
    for (const enemy of enemies) if (map.isVisible(enemy.position.x, enemy.position.y)) this.drawSwing(enemy, now);
    if (player) this.drawSwing(player, now);
    this.ctx.restore();
  }
}
