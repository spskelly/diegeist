import { TILE_SPRITE_MAP } from './sprites.js';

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
    for (let ty = cam.y; ty < cam.y + cam.viewportHeight && ty < map.height; ty++) {
      for (let tx = cam.x; tx < cam.x + cam.viewportWidth && tx < map.width; tx++) {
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

  drawEchoes(map) {
    const ts = this.camera.tileSize;
    const px = f => Math.floor(ts * f);
    for (const echo of map.echoes || []) {
      if (echo.opened || !this.camera.isInView(echo.x, echo.y)) continue;
      // the watchtower marks echoes through the dark
      if (!map.isVisible(echo.x, echo.y) && !(echo.marked && map.isExplored(echo.x, echo.y))) continue;
      const { sx, sy } = this.camera.tileToScreen(echo.x, echo.y);
      this.ctx.fillStyle = 'rgba(120, 220, 255, 0.25)';
      this.ctx.fillRect(sx + px(0.15), sy + px(0.15), px(0.7), px(0.7));
      this.ctx.fillStyle = '#bdf2ff';
      this.ctx.fillRect(sx + px(0.42), sy + px(0.2), px(0.16), px(0.6));
      this.ctx.fillRect(sx + px(0.2), sy + px(0.42), px(0.6), px(0.16));
    }
  }

  // rescued villagers trail behind; they take no tile and no turns
  drawFollowers(map, player) {
    const ts = this.camera.tileSize;
    const trail = map.followerTrail || [];
    (map.followers || []).forEach((id, i) => {
      const spot = trail[i] || player.position;
      const { sx, sy } = this.camera.tileToScreen(spot.x, spot.y);
      const shift = trail[i] ? 0 : Math.floor(ts * 0.3) * (i + 1);
      const sprite = this.sprites.get(`villager_${id}_0`);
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
