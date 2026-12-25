import { describe, it, expect } from 'vitest';
import {
  pickVillagerLine, hasNewLine, markLineSeen, getVillagerScript,
  getArrivalScene, getGiftScene, getRestorationScene,
} from '../src/town-dialogue.js';
import { VILLAGER_DEFS } from '../src/town-data.js';
import { createTownState, rescueVillager, getVillagerStatus, getTown } from '../src/town-state.js';

const IDS = Object.keys(VILLAGER_DEFS);
const MOODS = ['camping', 'settled', 'content', 'delighted'];
const NAMES = [...IDS.map(id => VILLAGER_DEFS[id].name), 'Narrator'];
const clone = v => JSON.parse(JSON.stringify(v));

function saveWith(...ids) {
  const save = { town: createTownState() };
  for (const id of ids) rescueVillager(save, id);
  return save;
}
const allScenes = () => [
  ...IDS.flatMap(id => [getArrivalScene(id), getGiftScene(id)]),
  ...[25, 50, 75, 100].map(getRestorationScene),
];
// pick and mark until only filler is left
function drain(save, id, ctx) {
  const got = [];
  for (let i = 0; i < 100; i++) {
    const line = pickVillagerLine(save, id, ctx);
    if (!line || line.kind === 'filler') return got;
    got.push(line);
    markLineSeen(save, id, line.id);
  }
  throw new Error('never reached filler');
}

describe('script content', () => {
  it('has unique ids, short text, no dashes of the long kind', () => {
    const lines = IDS.flatMap(getVillagerScript);
    const ids = lines.map(l => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    // the gift line repeats the first beat of its scene on purpose
    const texts = [...lines.filter(l => l.kind !== 'gift').map(l => l.text), ...allScenes().flat().map(b => b.text)];
    for (const t of texts) {
      expect(t.length).toBeGreaterThan(0);
      expect(t.length, t).toBeLessThanOrEqual(140);
      expect(t).not.toMatch(/\u2014|\u2013| -- /);
    }
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('covers every villager with enough of each kind and every mood', () => {
    for (const id of IDS) {
      const s = getVillagerScript(id);
      const of = kind => s.filter(l => l.kind === kind);
      expect(of('first').length).toBe(1);
      expect(of('story').length).toBeGreaterThanOrEqual(6);
      expect(of('reactive').length).toBeGreaterThanOrEqual(5);
      for (const m of MOODS) expect(of('filler').filter(l => l.when.mood === m).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('story gates name real villagers and earlier lines', () => {
    for (const id of IDS) {
      const s = getVillagerScript(id);
      s.forEach((l, i) => {
        if (l.when.rescued) {
          expect(IDS).toContain(l.when.rescued);
          expect(l.when.rescued).not.toBe(id);
        }
        if (l.when.after) expect(s.slice(0, i).map(x => x.id)).toContain(l.when.after);
      });
    }
  });

  it('scenes have 2 to 4 beats and known speakers', () => {
    for (const id of IDS) {
      for (const scene of [getArrivalScene(id), getGiftScene(id)]) {
        expect(scene.length).toBeGreaterThanOrEqual(2);
        expect(scene.length).toBeLessThanOrEqual(4);
      }
    }
    for (const beat of allScenes().flat()) expect(NAMES).toContain(beat.speaker);
  });

  it('returns copies and empties for unknown input', () => {
    getArrivalScene('lena')[0].text = 'x';
    expect(getArrivalScene('lena')[0].text).not.toBe('x');
    for (const bad of [null, undefined, 'nobody', 3, '__proto__', 'toString']) {
      expect(getArrivalScene(bad)).toEqual([]);
      expect(getGiftScene(bad)).toEqual([]);
      expect(getVillagerScript(bad)).toEqual([]);
    }
  });

  it('restoration scene uses the highest threshold reached', () => {
    expect(getRestorationScene(24)).toEqual([]);
    expect(getRestorationScene(25).length).toBeGreaterThan(1);
    expect(getRestorationScene(49)).toEqual(getRestorationScene(25));
    expect(getRestorationScene(99)).toEqual(getRestorationScene(75));
    expect(getRestorationScene(100)).not.toEqual(getRestorationScene(75));
    for (const bad of [null, undefined, NaN, '100', -1, Infinity]) expect(getRestorationScene(bad)).toEqual([]);
  });
});

describe('line selection', () => {
  it('returns null for unknown or unrescued villagers and bad saves', () => {
    const save = saveWith('lena');
    for (const bad of ['kael', 'nobody', null, undefined, '__proto__', 'constructor']) {
      expect(pickVillagerLine(save, bad)).toBeNull();
      expect(hasNewLine(save, bad)).toBe(false);
    }
    expect(pickVillagerLine(null, 'lena')).toBeNull();
    expect(pickVillagerLine(undefined, 'lena')).toBeNull();
    expect(markLineSeen(null, 'lena', 'lena_first')).toBe(false);
  });

  it('meets first, then story in order, without mutating on pick', () => {
    const save = saveWith('lena');
    pickVillagerLine(save, 'lena', {});
    const before = clone(save);
    const first = pickVillagerLine(save, 'lena', {});
    expect(save).toEqual(before);
    expect(first).toMatchObject({ id: 'lena_first', kind: 'first' });
    expect(markLineSeen(save, 'lena', first.id)).toBe(true);
    expect(getTown(save).villagers.lena.met).toBe(true);
    expect(pickVillagerLine(save, 'lena', {}).id).toBe('lena_s1');
  });

  it('puts the gift scene ahead of story, once', () => {
    const save = saveWith('lena');
    markLineSeen(save, 'lena', 'lena_first');
    getTown(save).villagers.lena.gift = true;
    const line = pickVillagerLine(save, 'lena', {});
    expect(line).toMatchObject({ id: 'lena_gift', kind: 'gift' });
    markLineSeen(save, 'lena', line.id);
    expect(pickVillagerLine(save, 'lena', {}).kind).toBe('story');
  });

  // the player just came back: villagers talk about that before their own story
  it('puts reactive lines ahead of story lines right after a return', () => {
    const save = saveWith('lena');
    markLineSeen(save, 'lena', 'lena_first');
    expect(pickVillagerLine(save, 'lena', { lastCause: 'Goblin' }).kind).toBe('reactive');
    expect(pickVillagerLine(save, 'lena', { victory: true, lastCause: 'Victory' }).kind).toBe('reactive');
    expect(pickVillagerLine(save, 'lena', {}).kind).toBe('story');
  });

  it('holds gated story lines until their condition is true', () => {
    const save = saveWith('lena');
    const early = drain(save, 'lena', {}).map(l => l.id);
    const gated = getVillagerScript('lena').filter(l => l.kind === 'story' && l.when.rescued === 'mira');
    expect(gated.length).toBeGreaterThan(0);
    expect(early).not.toContain(gated[0].id);
    rescueVillager(save, 'mira');
    expect(drain(save, 'lena', {}).map(l => l.id)).toContain(gated[0].id);
  });

  it('gates on returns at the exact boundary', () => {
    for (const id of IDS) {
      const line = getVillagerScript(id).find(l => l.kind === 'story' && l.when.returns && !l.when.after);
      if (!line) continue;
      const others = IDS.filter(x => x !== id);
      const n = line.when.returns;
      expect(drain(saveWith(id, ...others), id, { returns: n - 1 }).map(l => l.id)).not.toContain(line.id);
      expect(drain(saveWith(id, ...others), id, { returns: n }).map(l => l.id)).toContain(line.id);
    }
  });

  it('matches the reaction to how the run ended', () => {
    const cases = [
      [{ lastCause: 'a trap' }, 'die_trap'],
      [{ lastCause: 'Trap' }, 'die_trap'],
      [{ lastCause: 'Elite Rat' }, 'die_monster'],
      [{ lastCause: 'Slain by Elite Rat' }, 'die_monster'],
      [{ lastCause: 'Rat King' }, 'die_boss'],
      [{ lastCause: 'Victory' }, 'victory'],
      [{ victory: true }, 'victory'],
      [{ newDeepest: true }, 'deepest'],
      [{ bossKilled: true }, 'boss'],
      [{ viaRecall: true }, 'recall'],
      [{ portalOpen: true }, 'portal'],
    ];
    for (const [ctx, trigger] of cases) {
      const save = saveWith('kael');
      drain(save, 'kael', {});
      expect(pickVillagerLine(save, 'kael', ctx).id, JSON.stringify(ctx)).toBe(`kael_r_${trigger}`);
    }
  });

  it('ranks death over deepest over boss, and uses each once', () => {
    const save = saveWith('kael');
    drain(save, 'kael', {});
    const ctx = { lastCause: 'a trap', newDeepest: true, bossKilled: true };
    expect(drain(save, 'kael', ctx).map(l => l.id)).toEqual(['kael_r_die_trap', 'kael_r_deepest', 'kael_r_boss']);
    expect(pickVillagerLine(save, 'kael', ctx).kind).toBe('filler');
    expect(hasNewLine(save, 'kael', ctx)).toBe(false);
  });

  it('does not treat abandoning or recalling as a death', () => {
    const save = saveWith('kael');
    drain(save, 'kael', {});
    expect(pickVillagerLine(save, 'kael', { lastCause: 'abandoned' }).kind).toBe('filler');
    expect(pickVillagerLine(save, 'kael', { lastCause: 'a trap', viaRecall: true }).id).toBe('kael_r_recall');
  });

  it('reacts only to the neighbor it cares about', () => {
    const line = getVillagerScript('kael').find(l => l.when.trigger === 'neighbor');
    const save = saveWith('kael');
    drain(save, 'kael', {});
    expect(pickVillagerLine(save, 'kael', { newlyBuilt: ['forge'] }).kind).toBe('filler');
    expect(pickVillagerLine(save, 'kael', { newlyBuilt: [] }).kind).toBe('filler');
    expect(pickVillagerLine(save, 'kael', { newlyBuilt: [line.when.built] }).id).toBe(line.id);
    expect(pickVillagerLine(save, 'kael', { newlyBuilt: ['farm', line.when.built] }).id).toBe(line.id);
  });

  it('survives garbage context', () => {
    const save = saveWith('lena');
    const bad = [null, undefined, 5, 'x', [], { lastCause: 42, newlyBuilt: 7, returns: NaN, deepest: 'deep' },
      { lastCause: {}, rng: 'no' }, { rng: () => NaN }, { rng: () => 1 }, { rng: () => -5 }, { rng: () => 99 }];
    for (const ctx of bad) {
      expect(pickVillagerLine(save, 'lena', ctx)?.text).toBeTruthy();
      expect(() => hasNewLine(save, 'lena', ctx)).not.toThrow();
    }
    drain(save, 'lena', {});
    for (const ctx of bad) expect(pickVillagerLine(save, 'lena', ctx).kind).toBe('filler');
  });

  it('picks filler for the current mood without repeating the last one', () => {
    const save = saveWith(...IDS);
    for (const id of IDS) {
      drain(save, id, {});
      const mood = getVillagerStatus(save, id).mood;
      const pool = getVillagerScript(id).filter(l => l.kind === 'filler' && l.when.mood === mood);
      let last = null;
      for (const r of [0, 0, 0.5, 0.999, 0.999, 1]) {
        const line = pickVillagerLine(save, id, { lastFillerId: last, rng: () => r });
        expect(pool.map(l => l.id)).toContain(line.id);
        expect(line.id).not.toBe(last);
        last = line.id;
      }
    }
  });

  it('refuses to mark bad ids and changes nothing', () => {
    const save = saveWith('lena');
    markLineSeen(save, 'lena', 'lena_first');
    const before = clone(save);
    for (const bad of [null, undefined, 7, 'kael_s1', 'lena_nope', 'lena_f_camping_1']) {
      expect(markLineSeen(save, 'lena', bad)).toBe(false);
    }
    expect(markLineSeen(save, 'kael', 'kael_first')).toBe(false);
    expect(markLineSeen(save, 'nobody', 'x')).toBe(false);
    expect(save).toEqual(before);
    markLineSeen(save, 'lena', 'lena_s1');
    markLineSeen(save, 'lena', 'lena_s1');
    expect(getTown(save).villagers.lena.seen.filter(x => x === 'lena_s1').length).toBe(1);
  });
});
