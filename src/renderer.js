import { TILE_SPRITE_MAP } from './sprites.js';
import { getSceneSprites } from './town-scene.js';

export class Renderer {
  constructor(canvas, spriteRegistry, camera) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = spriteRegistry;
    this.camera = camera;
    this.ctx.imageSmoothingEnabled = false;
  }

  clear() {
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawMap(map) {
    const cam = this.camera;
    for (let ty = Math.floor(cam.y); ty < cam.y + cam.viewportHeight && ty < map.height; ty++) {
      for (let tx = Math.floor(cam.x); tx < cam.x + cam.viewportWidth && tx < map.width; tx++) {
        if (!map.isExplored(tx, ty)) continue;

        const tileId = map.getTile(tx, ty);
        const spriteKey = TILE_SPRITE_MAP[tileId];
        const sprite = this.sprites.get(spriteKey);
        const { sx, sy } = cam.tileToScreen(tx, ty);

        if (sprite) {
          this.ctx.drawImage(sprite, sx, sy, cam.tileSize, cam.tileSize);
        }

        if (!map.isVisible(tx, ty)) {
          this.ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          this.ctx.fillRect(sx, sy, cam.tileSize, cam.tileSize);
        }
      }
    }
  }

  drawEntity(entity, map) {
    if (!map.isVisible(entity.position.x, entity.position.y)) return;
    if (!this.camera.isInView(entity.position.x, entity.position.y)) return;

    const sprite = this.sprites.get(entity.spriteKey || 'trap');
    const { sx, sy } = this.camera.tileToScreen(entity.position.x, entity.position.y);
    const ts = this.camera.tileSize;

    if (entity.renderScale && entity.renderScale > 1 && sprite) {
      const scaledSize = ts * entity.renderScale;
      const offset = (scaledSize - ts) / 2;
      // Draw aura glow behind boss
      this.ctx.fillStyle = entity.auraColor || 'rgba(200, 40, 40, 0.25)';
      this.ctx.fillRect(sx - offset - 2, sy - offset - 2, scaledSize + 4, scaledSize + 4);
      // Draw scaled sprite
      this.ctx.drawImage(sprite, sx - offset, sy - offset, scaledSize, scaledSize);
    } else if (sprite) {
      this.ctx.drawImage(sprite, sx, sy, ts, ts);
    }
  }

  drawPlayer(player) {
    const spriteKey = `player_${player.playerClass}`;
    const sprite = this.sprites.get(spriteKey);
    const { sx, sy } = this.camera.tileToScreen(player.position.x, player.position.y);
    if (sprite) {
      this.ctx.drawImage(sprite, sx, sy, this.camera.tileSize, this.camera.tileSize);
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
      if (echo.opened || !this.camera.isInView(echo.x, echo.y)) continue;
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
      const spot = trail[i] || player.position;
      const { sx, sy } = this.camera.tileToScreen(spot.x, spot.y);
      const shift = trail[i] ? 0 : Math.floor(ts * 0.3) * (i + 1);
      const frame = (Math.floor(now / 320) + i) % 2;
      const sprite = this.villagerSprite(`villager_${id}_${frame}`);
      if (sprite) {
        this.ctx.drawImage(sprite, sx - shift, sy, ts, ts);
        return;
      }
      this.ctx.fillStyle = '#e8c48a';
      this.ctx.fillRect(sx - shift + Math.floor(ts * 0.3), sy + Math.floor(ts * 0.15), Math.floor(ts * 0.4), Math.floor(ts * 0.7));
    });
  }

  render(gameState) {
    this.clear();
    this.drawMap(gameState.map);
    for (const groundItem of gameState.map.items) {
      if (gameState.map.isVisible(groundItem.position.x, groundItem.position.y)) {
        const { sx, sy } = this.camera.tileToScreen(groundItem.position.x, groundItem.position.y);
        const markerSize = Math.max(4, Math.floor(this.camera.tileSize * 0.35));
        const markerOffset = Math.floor((this.camera.tileSize - markerSize) / 2);
        this.ctx.fillStyle = '#ff0';
        this.ctx.fillRect(sx + markerOffset, sy + markerOffset, markerSize, markerSize);
      }
    }
    this.drawEchoes(gameState.map);
    for (const entity of gameState.map.entities) {
      if (entity.type === 'enemy' && entity.isAlive()) {
        this.drawEntity(entity, gameState.map);
      }
    }
    if (gameState.player) {
      this.drawFollowers(gameState.map, gameState.player);
      this.drawPlayer(gameState.player);
    }
  }
}
