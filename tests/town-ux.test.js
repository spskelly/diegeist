// regressions and behavior for the town ux review of 2026-12-25
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { stubStorage, makeRunGame, startedGame, makeShellGame } from './run-helpers.js';
import { describeRunCause, describeLostFollowers } from '../src/game-utils.js';
import { loseFollowers, setFollowers } from '../src/echoes.js';
import { settleReturn } from '../src/town-services.js';
import { getTown, rescueVillager, normalizeTownState, isTownHintSeen, markTownHint, getDoorstep, canPlaceBuilding, placeBuilding } from '../src/town-state.js';
import { SaveData } from '../src/progression.js';
import { MessageLog } from '../src/message-log.js';
import { Renderer } from '../src/renderer.js';
import { Camera } from '../src/camera.js';
import { HUD } from '../src/hud.js';
import { getOnboardingScene } from '../src/town-dialogue.js';
import { drawTownScene } from '../src/town-scene.js';
import { buildTownMap } from '../src/town.js';
import { getTownHint, initTownFields, enterTownScene, drawTownOverlay, talkToVillager, startTownBuild, updateTown, stepTownVillagers, buildTownQueue, glideToward, TOWN_BAR_HEIGHT } from '../src/town-controller.js';
import { SHELTER_ENTRANCE_POS } from '../src/town.js';
import { drawStartMenu, drawDeathSplash, drawHubStash } from '../src/game-screens.js';
import { Game } from '../src/game.js';
import { saveRunState, hasSavedRun } from '../src/game-save.js';
import { openTownPanel, drawTownPanel, handleTownPanelAction } from '../src/town-screens.js';
import { VILLAGER_DEFS, BUILDING_DEFS } from '../src/town-data.js';

const VILLAGER_BY_BUILDING = { shrine: 'sable' };

beforeEach(() => { stubStorage(); });

function placeAnywhere(save, type) {
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) if (canPlaceBuilding(save, type, x, y).ok) return placeBuilding(save, type, x, y);
  }
  throw new Error(`no room for ${type}`);
}

const panelGame = (save, [w, h] = [390, 844]) => ({ canvas: { width: w, height: h }, ctx: hudCtx(), saveData: save, ui: { regions: [] }, townPanel: null, townIntent: null, townDirty: false, townCarried: null, sprites: { get: () => null } });

function drawPanel(game) {
  game.ui.regions.length = 0;
  game.ctx.texts.length = 0;
  drawTownPanel(game, 1000);
  return game.ctx.texts.map(t => t.text).join(' ');
}

describe('cause of a run in words', () => {
  // review 2026-12-25: homecoming titled the report just "Goblin"
  it.each([
    ['Goblin', 'Slain by a Goblin'],
    ['Elite Rat', 'Slain by an Elite Rat'],
    ['Imp', 'Slain by an Imp'],
    ['Rat King', 'Slain by the Rat King'],
    ['Brood Mother', 'Slain by the Brood Mother'],
    ['Bone Lord', 'Slain by the Bone Lord'],
    ['Void Tyrant', 'Slain by the Void Tyrant'],
    ['a trap', 'Slain by a trap'],
    ['the dark', 'Slain by the dark'],
    ['Victory', 'Victory!'],
    ['abandoned', 'You abandoned the descent'],
    ['recall', 'Recalled to Hollowmere'],
  ])('%s', (cause, text) => expect(describeRunCause(cause)).toBe(text));

  it('says nothing for garbage', () => {
    for (const bad of [null, undefined, '', '   ', 'Unknown', 7, NaN, {}, []]) expect(describeRunCause(bad)).toBe(null);
  });
});

describe('lost companions are announced', () => {
  it('names 0, 1 and many, and skips unknown ids', () => {
    for (const none of [[], null, 'lena', ['nobody', '__proto__', 'constructor']]) expect(describeLostFollowers(none)).toBe('');
    expect(describeLostFollowers(['lena'])).toBe('Lost: Lena. Their echo will return.');
    expect(describeLostFollowers(['lena', 'kael', 'lena'])).toBe('Lost: Lena, Kael. Their echoes will return.');
  });

  it('death records them on the run summary and the homecoming', () => {
    const game = makeRunGame();
    setFollowers(game, ['lena', 'kael']);
    loseFollowers(game);
    expect(game.runSummary.lost).toEqual(['lena', 'kael']);
    const report = settleReturn(game.saveData, { ...game.runSummary, causeOfDeath: 'Goblin' }, game.runTallies);
    expect(report.lost).toEqual(['lena', 'kael']);
  });

  it('losing nobody records an empty list, and no summary is not a crash', () => {
    const game = makeRunGame();
    loseFollowers(game);
    expect(game.runSummary.lost).toEqual([]);
    game.runSummary = null;
    setFollowers(game, ['lena']);
    expect(() => loseFollowers(game)).not.toThrow();
  });

  it('an unread homecoming keeps the lost until they are found, ignoring junk', () => {
    const save = new SaveData();
    settleReturn(save, { floorsReached: 1, causeOfDeath: 'Rat', lost: ['lena', 'kael', 'junk'] }, null);
    rescueVillager(save, 'kael');
    const report = settleReturn(save, { floorsReached: 2, causeOfDeath: 'Rat', lost: 'oops' }, null);
    expect(report.lost).toEqual(['lena']);
  });

  it('survives a reload', () => {
    const save = new SaveData();
    settleReturn(save, { floorsReached: 1, causeOfDeath: 'Rat', lost: ['lena'] }, null);
    const town = normalizeTownState(JSON.parse(JSON.stringify(getTown(save))));
    expect(town.homecoming.lost).toEqual(['lena']);
  });
});

describe('one-time hints live in the save', () => {
  it('marks once, refuses unknown ids, and survives a reload', () => {
    const save = new SaveData();
    expect(isTownHintSeen(save, 'recall')).toBe(false);
    expect(markTownHint(save, 'recall')).toBe(true);
    expect(markTownHint(save, 'recall')).toBe(false);
    for (const bad of [null, undefined, 3, 'nope', '__proto__']) expect(markTownHint(save, bad)).toBe(false);
    expect(normalizeTownState(JSON.parse(JSON.stringify(getTown(save)))).hints).toEqual(['recall']);
    for (const junk of [null, 5, 'recall', { recall: true }, ['x', 'recall', 'recall']]) {
      const hints = normalizeTownState({ hints: junk }).hints;
      expect(hints).toEqual(Array.isArray(junk) ? ['recall'] : []);
    }
  });

  it('a save from before hints existed is not broken', () => {
    const save = new SaveData();
    delete getTown(save).hints;
    expect(isTownHintSeen(save, 'build')).toBe(false);
    expect(markTownHint(save, 'build')).toBe(true);
  });
});

describe('the recall draught explains itself', () => {
  // review 2026-12-25: an unlabeled cyan square that nothing ever named
  const logged = game => game.messageLog.getRecent(20).map(m => m.text).filter(t => t.includes('Recall Draught'));

  it('says what it is and which key, the first time only', () => {
    const game = startedGame(new SaveData());
    expect(logged(game)).toHaveLength(1);
    const slot = game.player.belt.findIndex(i => i?.effect === 'recall');
    expect(logged(game)[0]).toContain(`slot ${slot + 1}`);
    const again = startedGame(game.saveData);
    expect(logged(again)).toHaveLength(0);
  });
});

function hudCtx() {
  const texts = [];
  const ctx = {
    font: '10px monospace', textAlign: 'left', textBaseline: 'alphabetic', fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, texts,
    measureText(t) { return { width: String(t).length * parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)[1]) * 0.6 }; },
    fillText(t, x, y) {
      const size = parseFloat(/(\d+(\.\d+)?)px/.exec(this.font)[1]);
      const width = this.measureText(t).width;
      const left = this.textAlign === 'center' ? x - width / 2 : this.textAlign === 'right' ? x - width : x;
      texts.push({ text: String(t), x: left, y, size, right: left + width, top: y - size * 0.8, bottom: y + size * 0.2 });
    },
  };
  for (const n of ['fillRect', 'strokeRect', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'fill', 'stroke', 'save', 'restore', 'rect', 'clip']) ctx[n] = () => {};
  return ctx;
}

const SIZES = [[390, 844], [844, 390], [1280, 800]];
const overlaps = (a, b) => a.x < b.right && b.x < a.right && a.top < b.bottom && b.top < a.bottom;

function drawHud([w, h], followers, messages) {
  const game = startedGame(new SaveData());
  game.followers = followers;
  game.messageLog = new MessageLog();
  messages.forEach(m => game.messageLog.add(m, 1));
  game.ui = { regions: [] };
  const ctx = hudCtx();
  game.ctx = ctx;
  const hud = new HUD(ctx, w, h);
  hud.draw(game.player, game.messageLog, null, { timber: 12, stone: 3 }, { level: 1, progress: 0.5 }, game);
  const buttons = game.ui.regions.filter(r => r.meta?.label && !['belt', 'skill'].includes(r.action.type));
  return { texts: ctx.texts, hud, buttons };
}

// 2026-12-25: the stash pane had an empty title, its text was given no width and shrank to nothing
describe('stash screen labels', () => {
  it.each([[390, 844, 0], [390, 844, 2], [1280, 800, 0], [1280, 800, 3]])('%ix%i with %i queued shows both counts', (w, h, n) => {
    const game = startedGame(new SaveData());
    const gear = i => ({ id: `g${i}`, name: `Sword ${i}`, type: 'weapon', slot: ['leftHand', 'head', 'torso'][i], rarity: 'COMMON', statBonuses: {} });
    game.saveData.pendingLoadout = [0, 1, 2].slice(0, n).map(gear);
    game.saveData.stash = [];
    Object.assign(game, { ui: { regions: [] }, canvas: { width: w, height: h }, hubStashPane: 'stash', hubStashCursor: 0, hubRunItemsCursor: 0, hubStashScrollOffset: 0, hubRunScrollOffset: 0, hubRunCarryover: [], hubNotice: '' });
    game.ctx = hudCtx();
    drawHubStash(game);
    const shown = game.ctx.texts.map(t => t.text);
    expect(shown).toContain('Stash (0)');
    expect(shown.some(t => t.startsWith(`Loadout ${n}/3`))).toBe(true);
    expect(shown.filter(t => t === '')).toEqual([]);
  });
});

describe('dungeon command buttons', () => {
  it.each([[320, 568], [390, 844], [844, 390], [768, 1024], [1280, 800], [1920, 1080]])('%ix%i: all eight fit, side by side', (w, h) => {
    const { buttons, texts } = drawHud([w, h], [], ['hello']);
    expect(buttons.map(b => b.action.type)).toEqual(['wait', 'pickup', 'descend', 'inventory', 'skillTree', 'map', 'stats', 'close']);
    buttons.forEach((b, i) => {
      expect(b.x + b.w).toBeLessThanOrEqual(buttons[i + 1]?.x ?? w);
      const label = texts.find(t => t.text === b.meta.label);
      expect(label.x).toBeGreaterThanOrEqual(b.x);
      expect(label.right).toBeLessThanOrEqual(b.x + b.w);
    });
  });
  it('names the keys on a desktop but not on a phone', () => {
    expect(drawHud([1280, 800], [], ['x']).buttons.map(b => b.meta.label)).toContain('Skills [K]');
    expect(drawHud([390, 844], [], ['x']).buttons.map(b => b.meta.label)).toContain('Skills');
  });
  it('K opens the skill tree from the dungeon and closes it to the same place', () => {
    const game = Object.create(Game.prototype);
    Object.assign(game, { skillTreeCursor: 5, skillTreeScrollOffset: 9, state: 'playing' });
    for (const from of ['playing', 'town', 'pauseMenu']) {
      game.openSkillTree(from);
      expect(game).toMatchObject({ state: 'skillTree', skillTreeCursor: 0, skillTreeScrollOffset: 0 });
      game.handleSkillTreeAction({ type: 'skillTree' });
      expect(game.state).toBe(from);
    }
  });
});

describe('dungeon HUD rows', () => {
  const long = 'An echo stirs: Lena follows you. Get them out alive, however long this line has to run.';

  it.each(SIZES)('%ix%i: level, stats, followers and log never collide', (w, h) => {
    const { texts, hud } = drawHud([w, h], ['lena', 'kael', 'thessa', 'bronk'], [long, long, long, long]);
    const find = re => texts.find(t => re.test(t.text));
    const level = find(/^Lv1$/);
    const stats = find(/^STR:/);
    const followers = find(/^With you:/);
    const log = texts.filter(t => long.includes(t.text) && t.text.length > 3);
    expect(overlaps(level, stats)).toBe(false);
    expect(followers).toBeTruthy();
    expect(log.length).toBeGreaterThan(0);
    for (const line of log) {
      expect(overlaps(line, followers)).toBe(false);
      expect(overlaps(line, stats)).toBe(false);
      expect(line.right).toBeLessThanOrEqual(w);
      expect(line.bottom).toBeLessThanOrEqual(h - hud.hudHeight * 0 - 29);
    }
    // a line beside the belt panel stops short of it
    const panel = find(/^BELT/);
    for (const line of log.filter(l => l.top < panel.y + 70)) expect(line.right).toBeLessThanOrEqual(panel.x);
    expect(followers.right).toBeLessThanOrEqual(panel.x);
  });

  it('the newest message is always shown, with 0, 1 and many', () => {
    expect(() => drawHud(SIZES[0], [], [])).not.toThrow();
    for (const messages of [['one'], ['a', 'b', 'c', 'd', 'newest'], ['x'.repeat(900), 'newest']]) {
      expect(drawHud(SIZES[0], [], messages).texts.some(t => t.text === messages.at(-1))).toBe(true);
    }
  });

  it('labels the slot that holds the recall draught', () => {
    expect(drawHud(SIZES[0], [], []).texts.some(t => /BELT .*Recall/.test(t.text))).toBe(true);
  });
});

describe('after the first rescue', () => {
  const rescued = (...ids) => {
    const save = new SaveData();
    save.runHistory.push({});
    ids.forEach(id => rescueVillager(save, id));
    return save;
  };

  // review 2026-12-25: 0 of 8 timber and nothing said where timber comes from
  it('the arrival scene says where materials come from, names Build and wishes, in character', () => {
    for (const id of ['lena', 'kael', 'duff']) {
      const beats = getOnboardingScene(id);
      const text = beats.map(b => b.text).join(' ');
      expect(beats.every(b => b.speaker === VILLAGER_DEFS[id].name)).toBe(true);
      expect(text).toContain(Object.keys(BUILDING_DEFS[VILLAGER_DEFS[id].building].costs[0])[0]);
      expect(text).toMatch(/below/i);
      expect(text).toContain('Build');
      expect(text).toMatch(/ask me about home/i);
    }
    for (const bad of [null, 'nobody', '__proto__', 5]) expect(getOnboardingScene(bad)).toEqual([]);
  });

  it('one hint at a time, each gone for good once acted on', () => {
    expect(getTownHint(new SaveData())).toBe(null);
    const save = rescued('lena', 'kael');
    expect(getTownHint(save).text).toMatch(/Farm needs 6 timber.*monsters and cleared floors/i);
    save.materials.timber = 8;
    expect(getTownHint(save).text).toMatch(/Build.*Farm/);
    markTownHint(save, 'build');
    expect(getTownHint(save)).toBe(null);
    placeAnywhere(save, 'farm');
    expect(getTownHint(save).text).toMatch(/Ask Lena about home.*restoration/i);
    markTownHint(save, 'wish');
    expect(getTownHint(save)).toBe(null);
  });

  it('a housed town with build never opened does not ask to build', () => {
    const save = rescued('lena');
    save.materials.timber = 50;
    placeAnywhere(save, 'farm');
    expect(getTownHint(save).id).toBe('wish');
  });

  it('unaffordable costs say where the material drops', () => {
    const game = panelGame(rescued('lena'));
    openTownPanel(game, 'build');
    expect(drawPanel(game)).toMatch(/drop/);
    const rich = rescued('lena');
    rich.materials.timber = 99;
    const other = panelGame(rich);
    openTownPanel(other, 'build');
    expect(drawPanel(other)).not.toMatch(/drop timber/i);
  });
});

describe('echoes and followers in the dungeon', () => {
  function scene(sprites = {}) {
    const calls = [];
    const ctx = { fillStyle: '', imageSmoothingEnabled: true };
    for (const n of ['fillRect', 'beginPath', 'arc', 'fill', 'ellipse']) ctx[n] = (...a) => calls.push([n, ...a]);
    ctx.drawImage = (img, ...a) => calls.push(['drawImage', img, ...a]);
    const camera = new Camera(320, 320, 2);
    const renderer = new Renderer({ getContext: () => ctx, width: 320, height: 320 }, { get: k => sprites[k] || null }, camera);
    return { renderer, calls };
  }
  const map = (echoes, visible = true) => ({ echoes, isVisible: () => visible, isExplored: () => true, followers: [], followerTrail: [] });

  it('a memory light drifts and glows instead of standing still', () => {
    const { renderer, calls } = scene();
    const draw = (now) => {
      calls.length = 0;
      renderer.drawEchoes(map([{ x: 2, y: 2, opened: false }]), now);
      return JSON.stringify(calls);
    };
    const first = draw(0);
    expect(calls.filter(c => c[0] === 'arc').length).toBeGreaterThan(1);
    expect(draw(700)).not.toBe(first);
    for (const bad of [NaN, undefined, -5]) expect(draw(bad)).not.toContain('null');
  });

  it('opened and unseen echoes are not drawn, unless marked', () => {
    const { renderer, calls } = scene();
    renderer.drawEchoes(map([{ x: 2, y: 2, opened: true }]), 0);
    renderer.drawEchoes(map([{ x: 2, y: 2, opened: false }], false), 0);
    renderer.drawEchoes(map([]), 0);
    renderer.drawEchoes({}, 0);
    expect(calls).toEqual([]);
    renderer.drawEchoes(map([{ x: 2, y: 2, opened: false, marked: true }], false), 0);
    expect(calls.length).toBeGreaterThan(0);
  });

  // review 2026-12-25: followers were a tan block because the dungeon sprite set has no villagers
  it('followers borrow the town villager sprites', () => {
    const { renderer, calls } = scene();
    renderer.townSprites = { villager_lena_0: 'art0', villager_lena_1: 'art1', villager_kael_0: 'k0', villager_kael_1: 'k1' };
    renderer.drawFollowers({ followers: ['lena', 'kael'], followerTrail: [{ x: 1, y: 1 }] }, { position: { x: 2, y: 2 } }, 0);
    expect(calls.filter(c => c[0] === 'drawImage').map(c => c[1])).toEqual(['art0', 'k1']);
    expect(calls.some(c => c[0] === 'fillRect')).toBe(false);
  });

  it('still draws something with no art at all', () => {
    const { renderer, calls } = scene();
    renderer.drawFollowers({ followers: ['nobody'] }, { position: { x: 2, y: 2 } }, 0);
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe('town bars, toasts and prompts', () => {
  function overlayGame([w, h], save = new SaveData()) {
    save.runHistory.push({});
    const game = makeShellGame(save);
    game.ctx = hudCtx();
    game.canvas = { width: w, height: h };
    game.camera = new Camera(w, h - TOWN_BAR_HEIGHT * 2, 2);
    game.ui = { regions: [] };
    game.input = { hasTouch: false, getHeldDirection: () => null };
    game.getNowMs = () => 1000;
    game.syncCameraViewport = () => {};
    game.refreshHubShop = () => {};
    initTownFields(game);
    enterTownScene(game);
    game.townQueue = [];
    return game;
  }
  const texts = game => game.ctx.texts.map(t => t.text);
  const long = 'You step through to Hollowmere. The way back stays open.';

  // review 2026-12-25: buttons were 24 px tall on a phone
  it.each(SIZES)('%ix%i: every bar button is at least 44 px', (w, h) => {
    const game = overlayGame([w, h]);
    drawTownOverlay(game);
    const buttons = game.ui.regions.filter(r => r.meta?.label);
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const r of buttons) expect(r.h).toBeGreaterThanOrEqual(44);
  });

  // review 2026-12-25: the toast lost its end at 390 px and sat on the prompt
  it.each(SIZES)('%ix%i: a long toast wraps whole and clears the prompt', (w, h) => {
    const game = overlayGame([w, h]);
    game.townPlayerPos = { ...SHELTER_ENTRANCE_POS };
    game.camera.centerOn(game.townPlayerPos.x, 3, game.townMap.width, game.townMap.height);
    game.townNotice = { text: long, until: 9999 };
    drawTownOverlay(game);
    expect(texts(game).join(' ')).toContain('stays open.');
    const prompt = game.ctx.texts.find(t => t.text.startsWith('Enter:'));
    const toast = game.ctx.texts.filter(t => long.includes(t.text));
    for (const line of toast) expect(Math.abs(line.y - prompt.y)).toBeGreaterThanOrEqual(20);
  });

  it('the top bar draws material glyphs, not colored squares, and fits', () => {
    const save = new SaveData();
    for (const k of Object.keys(save.materials)) save.materials[k] = 12345;
    const game = overlayGame([390, 844], save);
    const squares = [];
    game.ctx.fillRect = (x, y, w, h) => { if (w === 7 && h === 7) squares.push(x); };
    drawTownOverlay(game);
    expect(squares).toEqual([]);
    expect(texts(game).filter(t => t === '12k')).toHaveLength(5);
    for (const t of game.ctx.texts) expect(t.right).toBeLessThanOrEqual(390);
  });

  it('the shrine prompt does not say Enter twice', () => {
    const save = new SaveData();
    rescueVillager(save, VILLAGER_BY_BUILDING.shrine);
    for (const k of Object.keys(save.materials)) save.materials[k] = 500;
    save.currency = 9999;
    placeAnywhere(save, 'shrine');
    const game = overlayGame([1280, 800], save);
    game.townVillagers = [];
    game.townPlayerPos = getDoorstep(getTown(save).buildings[0]);
    drawTownOverlay(game);
    expect(texts(game)).toContain('Enter: Shrine');
  });
});

describe('wish feedback', () => {
  function townWith(save) {
    const game = makeShellGame(save);
    game.input = { hasTouch: false, getHeldDirection: () => null };
    game.getNowMs = () => 1000;
    game.syncCameraViewport = () => {};
    game.refreshHubShop = () => {};
    initTownFields(game);
    enterTownScene(game);
    game.townQueue = [];
    return game;
  }

  it('revealing a wish says it went into the ledger, with its exact text', () => {
    const save = new SaveData();
    save.runHistory.push({});
    rescueVillager(save, 'lena');
    getTown(save).villagers.lena.met = true;
    const game = townWith(save);
    const ask = () => {
      talkToVillager(game, 'lena');
      game.townPanel.args.choices.find(c => c.label === 'Ask about home').onSelect(game);
    };
    ask();
    expect(game.townNotice.text).toBe(`Wish noted in the Ledger: ${VILLAGER_DEFS.lena.wishes[0].text}`);
    ask();
    ask();
    game.townNotice = null;
    ask();
    expect(game.townNotice).toBe(null);
  });

  it('keeps "!" for gifts and payable deliveries, a dot for new talk', () => {
    const save = new SaveData();
    save.runHistory.push({});
    ['lena', 'mira'].forEach(id => rescueVillager(save, id));
    const badges = () => Object.fromEntries(townWith(save).townVillagers.map(v => [v.id, v.badge]));
    expect(badges()).toEqual({ lena: 'talk', mira: 'talk' });
    getTown(save).villagers.mira.revealed = ['mira_iron'];
    save.materials.iron = 5;
    expect(badges().mira).toBe('talk');
    save.materials.iron = 6;
    expect(badges().mira).toBe('gift');
    getTown(save).villagers.mira.given = ['mira_iron'];
    expect(badges().mira).toBe('talk');
    getTown(save).villagers.lena.gift = true;
    getTown(save).villagers.lena.met = true;
    expect(badges().lena).toBe('gift');
  });

  it('the build preview says its marks are wishes and what they mean', () => {
    const save = new SaveData();
    save.runHistory.push({});
    rescueVillager(save, 'lena');
    save.materials.timber = 50;
    const game = townWith(save);
    game.ctx = hudCtx();
    game.canvas = { width: 390, height: 844 };
    game.ui = { regions: [] };
    startTownBuild(game, { type: 'build', kind: 'building', buildingType: 'farm' });
    drawTownOverlay(game);
    const all = game.ctx.texts.map(t => t.text).join(' ');
    expect(all).toMatch(/Wishes/);
    expect(all).toMatch(/green.*met.*orange/i);
    expect(all).toContain('Lena wishes');
  });
});

describe('small wording and flow fixes', () => {
  const chips = (have, need) => {
    const save = new SaveData();
    rescueVillager(save, 'lena');
    save.materials.timber = have;
    const game = panelGame(save);
    openTownPanel(game, 'build');
    drawPanel(game);
    return game.ctx.texts.map(t => t.text);
  };

  // review 2026-12-25: "400/10" read as progress
  it('cost chips state the price and what you hold', () => {
    expect(chips(400, 6)).toContain('6 (have 400)');
    expect(chips(0, 6)).toContain('6 (have 0)');
    expect(chips(400, 6).some(t => /\d\/\d/.test(t))).toBe(false);
  });

  it('dialogue names the key on a keyboard and the tap on touch', () => {
    for (const [hasTouch, want, not] of [[false, /Enter or click/, /Tap/], [true, /Tap to/, /Enter/]]) {
      const game = panelGame(new SaveData(), [1280, 800]);
      game.input = { hasTouch };
      openTownPanel(game, 'dialogue', { beats: [{ speaker: 'Narrator', text: 'a' }, { speaker: 'Narrator', text: 'b' }] });
      const all = drawPanel(game);
      expect(all).toMatch(want);
      expect(all).not.toMatch(not);
    }
  });

  it('the footer offers Enter only when the row does something', () => {
    const save = new SaveData();
    rescueVillager(save, 'lena');
    const game = panelGame(save, [1280, 800]);
    openTownPanel(game, 'ledger');
    expect(drawPanel(game)).not.toMatch(/Enter select/);
    openTownPanel(game, 'build');
    expect(drawPanel(game)).toMatch(/Enter select/);
  });

  it('story scenes can all be skipped at once, and stay skipped', () => {
    const save = new SaveData();
    save.runHistory.push({});
    ['lena', 'kael', 'duff'].forEach(id => rescueVillager(save, id));
    getTown(save).homecoming = { floors: 1, cause: 'Rat' };
    const game = makeShellGame(save);
    game.ctx = hudCtx();
    game.canvas = { width: 390, height: 844 };
    game.ui = { regions: [] };
    game.input = { hasTouch: true, getHeldDirection: () => null };
    let now = 1000;
    game.getNowMs = () => now;
    game.syncCameraViewport = () => {};
    game.refreshHubShop = () => {};
    initTownFields(game);
    enterTownScene(game);
    updateTown(game, null);
    drawPanel(game);
    const skip = game.ui.regions.find(r => r.meta?.label === 'Skip');
    expect(skip.h).toBeGreaterThanOrEqual(44);
    skip.action(game);
    updateTown(game, null);
    // the report is information, so it is the one thing left
    expect(game.townPanel.id).toBe('homecoming');
    handleTownPanelAction(game, { type: 'inventoryConfirm' });
    updateTown(game, null);
    expect(game.townPanel).toBe(null);
    expect(buildTownQueue(save)).toEqual([]);
  });

  it('a villager conversation has no Skip', () => {
    const game = panelGame(new SaveData());
    openTownPanel(game, 'dialogue', { beats: [{ speaker: 'Narrator', text: 'a' }, { speaker: 'Narrator', text: 'b' }] });
    drawPanel(game);
    expect(game.ui.regions.some(r => r.meta?.label === 'Skip')).toBe(false);
  });

  it('the start menu says what it does', () => {
    const game = makeShellGame();
    game.ctx = hudCtx();
    game.ctx.createLinearGradient = game.ctx.createRadialGradient = () => ({ addColorStop() {} });
    game.canvas = { width: 390, height: 844 };
    game.ui = { regions: [] };
    game.classOrder = ['fighter', 'archer', 'mage'];
    game.startMenuIndex = 0;
    drawStartMenu(game);
    const all = game.ctx.texts.map(t => t.text).join(' ');
    expect(all).toContain('Enter Town');
    expect(all).not.toContain('Start Run');
  });
});

describe('after a death', () => {
  // review 2026-12-25: the summary defaulted to Retry, which skips the homecoming
  it('the summary points at the town', () => {
    const game = { state: 'deathSaveChoice', deathSaveIndex: 0, saveData: new SaveData() };
    Game.prototype.handleDeathSaveChoiceAction.call(game, { type: 'inventoryConfirm' });
    expect(game.state).toBe('postDeathMenu');
    expect(game.postDeathMenuIndex).toBe(1);
  });
});

describe('walking the town', () => {
  it('the hero and camera slide between tiles instead of jumping', () => {
    expect(glideToward({ x: 0, y: 0 }, { x: 1, y: 0 }, 0.25)).toEqual({ x: 0.25, y: 0 });
    expect(glideToward({ x: 0.9, y: 0 }, { x: 1, y: 0 }, 0.25)).toEqual({ x: 1, y: 0 });
    // a teleport or a first frame snaps
    expect(glideToward(null, { x: 5, y: 5 }, 0.25)).toEqual({ x: 5, y: 5 });
    expect(glideToward({ x: 0, y: 0 }, { x: 5, y: 5 }, 0.25)).toEqual({ x: 5, y: 5 });
    expect(glideToward({ x: NaN, y: 0 }, { x: 5, y: 5 }, 0.25)).toEqual({ x: 5, y: 5 });
  });

  it('a tap still lands on the right tile while the camera is between tiles', () => {
    const camera = new Camera(320, 320, 2);
    camera.centerOn(10.4, 10.6, 40, 40);
    const { sx, sy } = camera.tileToScreen(12, 9);
    expect(camera.screenToTile(sx + 1, sy + 1)).toEqual({ x: 12, y: 9 });
  });
});

describe('smoother villagers', () => {
  it('villagers step one tile and are drawn between tiles on the way', () => {
    const save = new SaveData();
    save.runHistory.push({});
    rescueVillager(save, 'lena');
    const game = makeShellGame(save);
    game.input = { hasTouch: false, getHeldDirection: () => null };
    game.getNowMs = () => 0;
    game.syncCameraViewport = () => {};
    game.refreshHubShop = () => {};
    initTownFields(game);
    enterTownScene(game);
    const v = game.townVillagers[0];
    v.x = v.px + 1;
    v.nextAt = 1e9;
    stepTownVillagers(game, 0);
    stepTownVillagers(game, 100);
    expect(v.px).toBeGreaterThan(v.x - 1);
    expect(v.px).toBeLessThan(v.x);
  });
});

// found by playtest 2026-12-25: a camera resting between tiles indexed tiles[10.4]
describe('a camera between tiles', () => {
  // review 2026-12-25: things at the edge vanished while still partly on screen
  it('keeps a tile that is still partly on screen when given a margin', () => {
    const camera = new Camera(320, 320, 2);
    camera.centerOn(10.4, 20.6, 60, 60);
    const x = Math.floor(camera.x);
    expect(camera.isInView(x, 20)).toBe(false);
    expect(camera.isInView(x, 20, 1)).toBe(true);
    expect(camera.isInView(x - 1, 20, 1)).toBe(false);
  });
  it('turns smoothing off again after a resize, which resets it', () => {
    const ctx = { imageSmoothingEnabled: true };
    vi.stubGlobal('window', { innerWidth: 300, innerHeight: 200 });
    const game = { canvas: {}, ctx, syncCameraViewport() {} };
    Game.prototype.resizeCanvas.call(game);
    expect(game.canvas).toEqual({ width: 300, height: 200 });
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('draws the town and the dungeon', () => {
    const ctx = new Proxy({ measureText: () => ({ width: 10 }) }, {
      get: (t, k) => k in t ? t[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(6400) }),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const map = buildTownMap(getTown(new SaveData()));
    const camera = new Camera(320, 320, 2);
    camera.centerOn(10.4, 20.6, map.width, map.height);
    const game = { ctx, camera, townMap: map, canvas: { width: 320, height: 320 }, townPlayerPos: { x: 10, y: 20 }, townVillagers: [], saveData: new SaveData() };
    expect(() => drawTownScene(game, 0)).not.toThrow();
    const renderer = new Renderer({ getContext: () => ctx, width: 320, height: 320 }, { get: () => null }, camera);
    const tiles = { width: 40, height: 40, isVisible: () => true, isExplored: () => true, entities: [], items: [], getTile: (x, y) => { expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true); return 0; } };
    expect(() => renderer.render({ map: tiles, player: null })).not.toThrow();
    const hero = { position: { x: 10, y: 20 }, hp: 5, playerClass: 'mage' };
    renderer.render({ map: tiles, player: hero, now: 0 });
    hero.position = { x: 11, y: 20 };
    renderer.render({ map: tiles, player: hero, now: 40 });
    renderer.render({ map: tiles, player: hero, now: 70 });
    expect(Number.isInteger(camera.x)).toBe(false);
  });
});

// found while exercising delivery 2026-12-25: "!" over Mira, but talking offered nothing to give
describe('handing over a wish in person', () => {
  function atMira(iron, revealed = ['mira_iron']) {
    const save = new SaveData();
    save.runHistory.push({});
    rescueVillager(save, 'mira');
    getTown(save).villagers.mira.revealed = revealed;
    save.materials.iron = iron;
    const game = makeShellGame(save);
    game.input = { hasTouch: false, getHeldDirection: () => null };
    game.getNowMs = () => 0;
    game.syncCameraViewport = () => {};
    game.refreshHubShop = () => {};
    initTownFields(game);
    enterTownScene(game);
    game.townQueue = [];
    talkToVillager(game, 'mira');
    return game;
  }
  const give = game => game.townPanel.args.choices.find(c => /^Give/.test(c.label));

  it('offers exactly what is asked, takes it once and says so', () => {
    const game = atMira(8);
    expect(give(game).label).toBe('Give 6 iron');
    const choice = give(game);
    choice.onSelect(game);
    expect(game.saveData.materials.iron).toBe(2);
    expect(getTown(game.saveData).villagers.mira.given).toEqual(['mira_iron']);
    expect(game.townNotice.text).toContain('Bring Mira 6 iron');
    choice.onSelect(game);
    expect(game.saveData.materials.iron).toBe(2);
    talkToVillager(game, 'mira');
    expect(give(game)).toBeUndefined();
  });

  it('offers nothing when short or not yet asked for', () => {
    expect(give(atMira(5))).toBeUndefined();
    expect(give(atMira(50, []))).toBeUndefined();
  });
});

// seen in phone screenshots 2026-12-25
describe('start menu and death splash layout', () => {
  function screen([w, h], save = false) {
    const game = makeShellGame();
    game.ctx = hudCtx();
    game.ctx.createLinearGradient = game.ctx.createRadialGradient = () => ({ addColorStop() {} });
    game.canvas = { width: w, height: h };
    game.ui = { regions: [] };
    game.classOrder = ['fighter', 'archer', 'mage'];
    game.startMenuIndex = 0;
    if (save) {
      saveRunState(makeRunGame());
      expect(hasSavedRun()).toBe(true); // a damaged run is ignored, which would make these tests pass for nothing
    }
    return game;
  }

  it('offers one way into town on a fresh profile', () => {
    const game = screen([390, 844]);
    drawStartMenu(game);
    expect(game.ui.regions.map(r => r.meta?.label).filter(Boolean)).toEqual(['Enter Town']);
    expect(game.ctx.texts.map(t => t.text)).not.toContain('H: Town');
  });

  // review 2026-12-25: with a saved run the class stats ran into the essence line at 375x553
  it.each([[375, 553], [390, 844], [375, 667], [360, 640]])('start menu stats stay above the essence line at %ix%i with a saved run', (w, h) => {
    const game = screen([w, h], true);
    drawStartMenu(game);
    const line = (start) => game.ctx.texts.find(t => t.text.startsWith(start));
    expect(line('Stored Essence').y - line('HP:').y).toBeGreaterThanOrEqual(14);
  });

  it('centers YOU DIED on a phone', () => {
    const game = screen([390, 844]);
    game.runSummary = { causeOfDeath: 'Goblin' };
    drawDeathSplash(game);
    const title = game.ctx.texts.find(t => t.text === 'YOU DIED');
    expect((title.x + title.right) / 2).toBeCloseTo(195, 0);
  });
});
