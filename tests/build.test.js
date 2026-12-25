import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE_ORDER, checkSourceOrder, findDuplicateNames, bundleSources } from '../build.js';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = readdirSync(src).filter(f => f.endsWith('.js'));
const sources = () => SOURCE_ORDER.map(file => ({ file, code: readFileSync(join(src, file), 'utf-8') }));

describe('checkSourceOrder', () => {
  it('lists every source file exactly once', () => {
    expect(checkSourceOrder(files, SOURCE_ORDER)).toEqual([]);
  });
  it('reports unlisted, unknown and repeated entries', () => {
    expect(checkSourceOrder(['a.js', 'b.js'], ['a.js'])).toEqual(['b.js is not in SOURCE_ORDER']);
    expect(checkSourceOrder(['a.js'], ['a.js', 'gone.js'])).toEqual(['gone.js is listed but missing']);
    expect(checkSourceOrder(['a.js'], ['a.js', 'a.js'])).toEqual(['a.js is listed twice']);
  });
  it('handles empty sets', () => {
    expect(checkSourceOrder([], [])).toEqual([]);
  });
});

describe('findDuplicateNames', () => {
  const dup = (a, b) => findDuplicateNames([{ file: 'a.js', code: a }, { file: 'b.js', code: b }]);
  it('catches every top level declaration form across modules', () => {
    for (const decl of ['const x = 1;', 'let x;', 'var x;', 'function x() {}', 'async function x() {}', 'function* x() {}', 'class x {}', 'export const x = 2;', 'export async function x() {}']) {
      expect(dup('export function x() {}', decl), decl).toHaveLength(1);
    }
  });
  it('catches a repeat inside one module', () => {
    expect(findDuplicateNames([{ file: 'a.js', code: 'const y = 1;\nconst y = 2;' }])).toHaveLength(1);
  });
  it('ignores indented locals, imports and comments', () => {
    expect(dup('function f() {\n  const x = 1;\n}', 'import { x } from "./a.js";\n  const x = 2;\n// const f = 3;')).toEqual([]);
    expect(findDuplicateNames([])).toEqual([]);
  });
  it('the real sources have none', () => {
    expect(findDuplicateNames(sources())).toEqual([]);
  });
});

describe('bundleSources', () => {
  it('strips modules syntax and parses as one script', () => {
    const code = bundleSources(sources());
    expect(code).not.toMatch(/^\s*(import|export)\b/m);
    expect(() => new Function(code)).not.toThrow();
  });
  it('a broken module does not parse', () => {
    expect(() => new Function(bundleSources([{ file: 'a.js', code: 'const = ;' }]))).toThrow();
  });
});
