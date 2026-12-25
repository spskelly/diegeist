import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/town-sim.mjs', import.meta.url));
const sim = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', timeout: 60000 });

describe('town-sim arguments are refused before any work', () => {
  it.each([
    ['--seed', 'x'], ['--seed', '-1'], ['--runs', '0'], ['--runs', '501'], ['--players', '1.5'],
    ['--players'], ['--nope', '1'], ['seed', '1'], ['--runs', ''], ['--proposed'],
  ])('%s %s', (...args) => {
    const out = sim(...args);
    expect(out.status).toBe(2);
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain('usage:');
  });
});

describe('town-sim runs', () => {
  const tiny = seed => sim('--seed', seed, '--runs', '1', '--players', '1');
  it('the same seed gives the same table, another seed need not', () => {
    const a = tiny('7');
    expect(a.status).toBe(0);
    expect(a.stdout).toMatch(/town-sim seed=7 runs=1 players=1/);
    for (const name of ['new', 'regular', 'strong', 'improving']) expect(a.stdout).toContain(`== ${name}:`);
    expect(tiny('7').stdout).toBe(a.stdout);
    expect(tiny('8').stdout).not.toBe(a.stdout);
  }, 120000);
});
