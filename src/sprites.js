import { buildDungeonSprites } from './dungeon-sprites.js';

export function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

export class SpriteRegistry {
  constructor() {
    this.cache = {};
    this.shapes = new WeakMap();
  }

  init() {
    this.cache = buildDungeonSprites(makeCanvas);
  }

  // characters are stored per idle frame; the plain name gives the first one
  get(key, frame = 0) {
    return this.cache[`${key}_${frame}`] || this.cache[key] || this.cache[`${key}_0`] || null;
  }

  // the same shape in plain white, for the flash when something is hit
  silhouette(sprite) {
    let shape = this.shapes.get(sprite);
    if (!shape) {
      shape = makeCanvas(sprite.width, sprite.height);
      const c = shape.getContext('2d');
      c.drawImage(sprite, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = '#fff4e0';
      c.fillRect(0, 0, sprite.width, sprite.height);
      this.shapes.set(sprite, shape);
    }
    return shape;
  }
}
