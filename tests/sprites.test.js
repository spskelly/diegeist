import { describe, it, expect, afterEach } from 'vitest';
import { SpriteRegistry } from '../src/sprites.js';

// node has no canvas; this one only remembers its size
function fakeDocument() {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  return { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

afterEach(() => { delete globalThis.document; });

describe('SpriteRegistry', () => {
  const ready = () => {
    globalThis.document = fakeDocument();
    const sprites = new SpriteRegistry();
    sprites.init();
    return sprites;
  };
  it('gives nothing, rather than throwing, before it is ready', () => {
    expect(new SpriteRegistry().get('rat')).toBeNull();
  });
  it('a plain name gives the first idle frame', () => {
    const sprites = ready();
    expect(sprites.get('rat')).toBeTruthy();
    expect(sprites.get('rat')).toBe(sprites.get('rat', 0));
    expect(sprites.get('rat', 1)).not.toBe(sprites.get('rat', 0));
  });
  it('a frame that does not exist falls back to the first', () => {
    const sprites = ready();
    expect(sprites.get('rat', 7)).toBe(sprites.get('rat', 0));
    expect(sprites.get('arrow_projectile', 1)).toBe(sprites.get('arrow_projectile'));
  });
  it('unknown and malformed names give null', () => {
    const sprites = ready();
    for (const key of ['nope', '', null, undefined, {}]) expect(sprites.get(key)).toBeNull();
  });
  it('makes each silhouette once', () => {
    const sprites = ready();
    const rat = sprites.get('rat');
    expect(sprites.silhouette(rat)).toBe(sprites.silhouette(rat));
    expect(sprites.silhouette(rat)).not.toBe(rat);
  });
});
