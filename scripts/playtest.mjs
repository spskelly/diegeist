#!/usr/bin/env node
// headless playtest: builds dist/, serves it, and drives the real game in
// chromium with keyboard, mouse and touch. a bot explores floors with god-mode
// hp so deep floors, bosses and the victory flow get exercised. the run fails
// on any page error, console error, or if the bot cannot make progress.
//
//   npm run playtest                 # default: 900 turns, fighter
//   npm run playtest -- archer 2500  # class and turn budget
//   PLAYTEST_CHROMIUM=/path/to/chrome npm run playtest
//
// requires the playwright package; install a browser with
//   npx playwright install --with-deps chromium

import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const classKey = process.argv[2] || 'fighter';
const maxTurns = parseInt(process.argv[3] || '900', 10);
const shotDir = process.env.PLAYTEST_SHOTS || '';
const problems = [];
const say = (s) => console.log(s);

// --- build ---
const build = spawnSync(process.execPath, [join(root, 'build.js')], { stdio: 'inherit' });
if (build.status !== 0) { console.error('build failed'); process.exit(1); }

// --- serve dist/ with window.__game exposed on the debug copy ---
const dist = join(root, 'dist');
const indexHtml = readFileSync(join(dist, 'index.html'), 'utf-8').replace('game.init();', 'window.__game = game; game.init();');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/' || url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(indexHtml); return; }
  const file = join(dist, url);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const { chromium } = await import('playwright');
const launchOpts = process.env.PLAYTEST_CHROMIUM ? { executablePath: process.env.PLAYTEST_CHROMIUM } : {};
const browser = await chromium.launch(launchOpts);
if (shotDir) mkdirSync(shotDir, { recursive: true });

function watch(page, label) {
  page.on('pageerror', e => problems.push(`[${label}] pageerror: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (/Failed to load resource/.test(m.text())) return; // favicon and similar
    problems.push(`[${label}] console.error: ${m.text()}`);
  });
}

async function frames(page, n = 2) {
  await page.evaluate((n) => new Promise(r => { let i = 0; const step = () => (++i >= n ? r() : requestAnimationFrame(step)); requestAnimationFrame(step); }), n);
}
async function press(page, key) { await page.keyboard.press(key); await frames(page, 2); }
async function shot(page, name) { if (shotDir) await page.screenshot({ path: join(shotDir, `${name}.png`) }); }
const state = (page) => page.evaluate(() => window.__game.state);
function check(cond, msg) { if (!cond) problems.push(msg); return cond; }

// one bot decision per turn, computed against the live game object
const decide = (page) => page.evaluate(() => {
  const g = window.__game;
  if (g.state !== 'playing') return { key: null, state: g.state };
  const p = g.player, m = g.map;
  const px = p.position.x, py = p.position.y;
  const enemies = m.entities.filter(e => e.type === 'enemy' && e.isAlive());
  const visible = enemies.filter(e => m.isVisible(e.position.x, e.position.y));
  const dirs = [{ dx: 0, dy: -1, k: 'w', mk: 'ArrowUp' }, { dx: 0, dy: 1, k: 's', mk: 'ArrowDown' }, { dx: -1, dy: 0, k: 'a', mk: 'ArrowLeft' }, { dx: 1, dy: 0, k: 'd', mk: 'ArrowRight' }];
  const info = { hp: p.hp, maxHp: p.maxHp, floor: g.floorNumber, turn: g.turnCount, visible: visible.length };
  window.__skip = window.__skip || new Set();
  const here = `${g.floorNumber}:${px},${py}`;
  if (p.hp <= p.maxHp * 0.4) { const slot = p.belt.findIndex(b => b && b.effect === 'heal'); if (slot !== -1) return { key: String(slot + 1), info }; }
  if (m.items.some(i => i.position.x === px && i.position.y === py) && !window.__skip.has(here)) { window.__lastPickup = here; return { key: 'g', info }; }
  const attackType = p.equipment.leftHand?.attackType || 'melee';
  const keys = ['q', 'e', 'r', 'f'];
  // prefer tree skills so they get exercised, then gear skills, then class skill
  window.__skillBlock = window.__skillBlock || {};
  const ready = (p.activeSkills || []).map((s, i) => ({ s, i })).filter(x => x.s && x.s.currentCooldown === 0 && (window.__skillBlock[x.i] || 0) <= g.turnCount);
  const pick = ready.find(x => x.s.skillType === 'tree' && x.s.treeEffect.type !== 'gear_enchant') || ready.find(x => x.s.skillType !== 'self' && !x.s.isClassSkill) || ready.find(x => x.s.isClassSkill);
  if (pick && visible.length > 0) {
    const range = pick.s.range > 0 ? pick.s.range : 1;
    if (visible.some(e => Math.abs(e.position.x - px) + Math.abs(e.position.y - py) <= range)) return { key: keys[pick.i], info };
  }
  const selfSkill = ready.find(x => x.s.skillType === 'self');
  if (selfSkill && visible.some(e => Math.abs(e.position.x - px) + Math.abs(e.position.y - py) <= 2)) return { key: keys[selfSkill.i], info };
  for (const d of dirs) { if (visible.find(e => e.position.x === px + d.dx && e.position.y === py + d.dy)) return { key: d.k, info }; }
  if (attackType !== 'melee') {
    for (const d of dirs) for (let s = 1; s <= 6; s++) {
      const x = px + d.dx * s, y = py + d.dy * s;
      if (m.blocksLOS(x, y)) break;
      if (visible.find(e => e.position.x === x && e.position.y === y)) return { key: d.k, info };
    }
  }
  const passable = (x, y) => m.isWalkable(x, y) || m.getTile(x, y) === TILE.DOOR;
  const bfs = (goalFn, avoidEnemies = true) => {
    const key = (x, y) => y * m.width + x;
    const prev = new Map(); prev.set(key(px, py), null);
    const q = [[px, py]];
    const enemySet = new Set(enemies.map(e => key(e.position.x, e.position.y)));
    while (q.length) {
      const [x, y] = q.shift();
      if ((x !== px || y !== py) && goalFn(x, y)) {
        let k = key(x, y), pk = prev.get(k);
        while (pk !== null && pk !== key(px, py)) { k = pk; pk = prev.get(k); }
        return { x: k % m.width, y: Math.floor(k / m.width) };
      }
      for (const d of dirs) {
        const nx = x + d.dx, ny = y + d.dy;
        if (!m.inBounds(nx, ny) || !passable(nx, ny)) continue;
        const nk = key(nx, ny);
        if (prev.has(nk)) continue;
        if (avoidEnemies && enemySet.has(nk) && !goalFn(nx, ny)) continue;
        prev.set(nk, key(x, y)); q.push([nx, ny]);
      }
    }
    return null;
  };
  const stepKey = (step) => dirs.find(d => step.x === px + d.dx && step.y === py + d.dy).mk;
  if (visible.length > 0) {
    const set = new Set(visible.map(e => `${e.position.x},${e.position.y}`));
    const step = bfs((x, y) => set.has(`${x},${y}`));
    if (step) return set.has(`${step.x},${step.y}`) ? { key: ' ', info } : { key: stepKey(step), info };
  }
  const itemSet = new Set(m.items.filter(i => m.isExplored(i.position.x, i.position.y) && !window.__skip.has(`${g.floorNumber}:${i.position.x},${i.position.y}`)).map(i => `${i.position.x},${i.position.y}`));
  if (itemSet.size) { const step = bfs((x, y) => itemSet.has(`${x},${y}`)); if (step) return { key: stepKey(step), info }; }
  let stairs = null;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.isExplored(x, y) && m.getTile(x, y) === TILE.STAIRS_DOWN) stairs = { x, y };
  const bossRoom = m.rooms.find(r => r.type === 'boss');
  const bossAlive = bossRoom && enemies.some(e => e.position.x >= bossRoom.x && e.position.x < bossRoom.x + bossRoom.width && e.position.y >= bossRoom.y && e.position.y < bossRoom.y + bossRoom.height);
  if (stairs && px === stairs.x && py === stairs.y && !bossAlive) return { key: '>', info };
  if (stairs && !bossAlive) { const step = bfs((x, y) => x === stairs.x && y === stairs.y); if (step) return { key: stepKey(step), info }; }
  const frontier = (x, y) => passable(x, y) && m.isExplored(x, y) && dirs.some(d => m.inBounds(x + d.dx, y + d.dy) && !m.isExplored(x + d.dx, y + d.dy) && m.getTile(x + d.dx, y + d.dy) !== TILE.WALL);
  let step = bfs(frontier) || bfs((x, y) => passable(x, y) && m.isExplored(x, y) && dirs.some(d => m.inBounds(x + d.dx, y + d.dy) && !m.isExplored(x + d.dx, y + d.dy)));
  if (step) return { key: stepKey(step), info };
  if (stairs) { const s2 = bfs((x, y) => x === stairs.x && y === stairs.y, false); if (s2) return { key: stepKey(s2), info }; }
  return { key: ' ', info };
});

// --- town driver: the same flow for keyboard and touch ---
function townDriver(page, label, touch) {
  const g = (fn, arg) => page.evaluate(fn, arg);
  const tag = (name) => `${label}-${name}`;
  const d = {};
  const wait = async (fn, arg, msg, ms = 6000) => {
    try { await page.waitForFunction(fn, arg, { timeout: ms, polling: 50 }); return true; } catch { problems.push(`${label}: ${msg}`); return false; }
  };
  const tapXY = async (x, y) => { await page.touchscreen.tap(x, y); await frames(page, 4); };
  const region = (match) => g((m) => {
    const r = [...window.__game.ui.regions].reverse().find(r => r.meta && Object.entries(m).every(([k, v]) => r.meta[k] === v));
    return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
  }, match);
  d.tapLabel = async (text) => {
    const r = await region({ label: text });
    if (!check(!!r, `${label}: button "${text}" should exist`)) return;
    await tapXY(r.x, r.y);
  };
  const tile = (x, y) => g(([x, y]) => { const c = window.__game.camera; const p = c.tileToScreen(x, y); return { x: p.sx + c.tileSize / 2, y: p.sy + c.tileSize / 2 }; }, [x, y]);
  d.tapTile = async (x, y) => { const p = await tile(x, y); await tapXY(p.x, p.y); };
  const panelId = () => g(() => window.__game.townPanel?.id || null);
  d.panelId = panelId;
  // closes every queued story scene and panel
  d.drain = async () => {
    for (let i = 0; i < 60; i++) {
      await frames(page, 3);
      const open = await g(() => ({ panel: !!window.__game.townPanel, queue: window.__game.townQueue.length, build: !!window.__game.townBuild }));
      if (!open.panel && (open.build || !open.queue)) return;
      if (open.panel) await press(page, 'Escape');
    }
    problems.push(`${label}: story scenes never ran out`);
  };
  d.openBar = async (name, key) => { if (touch) await d.tapLabel(name); else await press(page, key); };
  // moves the cursor to a row by title on the given tab and confirms it
  d.choose = async (title, tab = 0) => {
    await frames(page, 2);
    const count = await g(() => window.__game.townPanel?.tabCount || 1);
    if (tab > 0 && tab < count) {
      if (touch) { const r = await region({ tab }); if (r) await tapXY(r.x, r.y); }
      else for (let i = 0; i < tab; i++) await press(page, 'Tab');
    }
    const found = await g((title) => {
      const game = window.__game; const p = game.townPanel;
      if (!p) return null;
      const entries = townPanelSpec(p.id).entries(game, p, getTown(game.saveData));
      const rows = entries.filter(e => !e.heading);
      const i = rows.findIndex(e => e.title === title);
      if (i < 0) return { missing: rows.map(e => e.title).join(', ') };
      p.cursor = i;
      return { row: i, confirm: rows[i].confirmLabel || null, oneTap: !!rows[i].oneTap };
    }, title);
    if (!check(found && !found.missing, `${label}: row "${title}" missing (${found?.missing ?? 'no panel'})`)) return false;
    await frames(page, 3);
    if (!touch) await press(page, 'Enter');
    else if (found.confirm && !found.oneTap) await d.tapLabel(found.confirm);
    else { const r = await region({ row: found.row }); if (check(!!r, `${label}: row "${title}" should be tappable`)) await tapXY(r.x, r.y); }
    await frames(page, 3);
    return true;
  };
  // stands the player near something, then walks the last stretch for real
  const standNear = (spot) => g((spot) => {
    const game = window.__game; const map = game.townMap;
    const free = (x, y) => map.inBounds(x, y) && map.isWalkable(x, y) && !game.townVillagers.some(v => v.x === x && v.y === y);
    for (const [dx, dy] of spot.offsets) {
      if (free(spot.x + dx, spot.y + dy)) { game.townPlayerPos = { x: spot.x + dx, y: spot.y + dy }; return { dx, dy }; }
    }
    return null;
  }, spot);
  const KEY = { '0,1': 'ArrowUp', '0,-1': 'ArrowDown', '1,0': 'ArrowLeft', '-1,0': 'ArrowRight' };
  const around = [[0, 1], [-1, 0], [1, 0], [0, -1]];
  d.visit = async (type) => {
    const t = await g((type) => { const b = getTown(window.__game.saveData).buildings.find(b => b.type === type); return b ? { door: getDoorstep(b), x: b.x, y: b.y, def: BUILDING_DEFS[type] } : null; }, type);
    if (!check(!!t, `${label}: ${type} should be built`)) return;
    const near = await standNear({ ...t.door, offsets: touch ? [[0, 2], [0, 1], [-2, 0], [2, 0], [0, 0]] : [[0, 1], [0, 0]] });
    await frames(page, 4);
    if (touch) await d.tapTile(t.x + Math.floor(t.def.w / 2), t.y + t.def.h - 1);
    else {
      if (near && (near.dx || near.dy)) await press(page, 'ArrowUp');
      await press(page, 'Enter');
    }
    await wait((type) => window.__game.townPanel?.id === type, type, `${type} panel should open`);
  };
  d.fixture = async (id, spot) => {
    await standNear({ ...spot, offsets: [[0, 2], [0, 1], [-1, 1], [1, 1], [-2, 0], [2, 0]] });
    await frames(page, 4);
    if (touch) await d.tapTile(spot.x, spot.y);
    else {
      await g((spot) => { const game = window.__game; const ok = [[0, 0], [0, 1], [-1, 0], [1, 0], [0, -1]].find(([dx, dy]) => game.townMap.isWalkable(spot.x + dx, spot.y + dy)); game.townPlayerPos = { x: spot.x + ok[0], y: spot.y + ok[1] }; }, spot);
      await press(page, 'Enter');
    }
    await wait((id) => window.__game.townPanel?.id === id, id, `${id} panel should open`);
  };
  d.talk = async (id) => {
    const v = await g((id) => { const v = window.__game.townVillagers.find(v => v.id === id); return v ? { x: v.x, y: v.y } : null; }, id);
    if (!check(!!v, `${label}: ${id} should be in town`)) return;
    const near = await standNear({ ...v, offsets: around });
    await frames(page, 2);
    if (touch) { const now = await g((id) => { const v = window.__game.townVillagers.find(v => v.id === id); return { x: v.x, y: v.y }; }, id); await d.tapTile(now.x, now.y); }
    else if (check(!!near, `${label}: should be able to stand next to ${id}`)) await press(page, 'Enter');
    await wait(() => window.__game.townPanel?.id === 'dialogue', null, `talking to ${id} should open dialogue`);
    await frames(page, 4);
    await shot(page, tag('talk'));
    for (let i = 0; i < 12 && !(await g(() => window.__game.townPanel?.choosing)); i++) {
      if (touch) await tapXY((page.viewportSize().width) / 2, page.viewportSize().height - 90); else await press(page, 'Enter');
    }
    await frames(page, 3);
    await shot(page, tag('talk-choices'));
    await press(page, 'Escape');
  };
  d.place = async (name) => {
    await d.openBar('Build', 'b');
    await d.choose(name, 0);
    if (!check(await g(() => !!window.__game.townBuild), `${label}: placing ${name} should start build mode`)) return;
    await shot(page, tag(`ghost-${name.toLowerCase()}`));
    check(await g(() => window.__game.townBuild.ghost.ok), `${label}: first ${name} ghost should be valid`);
    if (touch) await d.tapLabel('Place'); else await press(page, 'Enter');
    check(await g(() => !window.__game.townBuild), `${label}: ${name} should be placed`);
    await d.drain();
  };
  d.wait = wait;
  d.g = g;
  d.tag = tag;
  return d;
}

async function townFlow(page, label, touch) {
  const d = townDriver(page, label, touch);
  const { g, tag } = d;
  // stock the save as if several villagers had been carried home
  await g(() => {
    const game = window.__game; const save = game.saveData;
    for (const id of ['lena', 'kael', 'mira', 'duff', 'sable']) rescueVillager(save, id);
    for (const key of Object.keys(save.materials)) save.materials[key] = 400;
    save.currency = 900;
    persistSaveData(save);
    game.enterTown();
  });
  await frames(page, 6);
  await shot(page, tag('arrival'));
  await d.drain();
  for (const name of ['Farm', 'Forge', 'Apothecary', 'Tavern', 'Shrine']) await d.place(name);
  await shot(page, tag('built'));

  // decor: painting stays active
  await d.openBar('Build', 'b');
  await d.choose('Tree', 1);
  await shot(page, tag('ghost-decor'));
  for (let i = 0; i < 3; i++) {
    if (touch) await d.tapLabel('Place'); else await press(page, 'Enter');
    if (touch) {
      const at = await g(() => ({ x: window.__game.townBuild.ghost.x, y: window.__game.townBuild.ghost.y }));
      await d.tapTile(at.x + 1, at.y);
    } else await press(page, 'ArrowRight');
  }
  check(await g(() => getTown(window.__game.saveData).decor.length) >= 2, `${label}: decor should be painted`);
  await shot(page, tag('decor'));
  if (touch) await d.tapLabel('Done'); else await press(page, 'Escape');

  // move the forge
  const before = await g(() => { const b = getTown(window.__game.saveData).buildings.find(b => b.type === 'forge'); return { x: b.x, y: b.y }; });
  await d.openBar('Build', 'b');
  await d.choose('Move Forge', 2);
  if (touch) {
    // drag the outline with a finger
    const size = await g(() => window.__game.camera.tileSize);
    await page.mouse.move(195, 420); await page.mouse.down(); await page.mouse.move(195 - size * 3, 420, { steps: 6 }); await page.mouse.up();
    await frames(page, 4);
    check(await g((x) => window.__game.townBuild.ghost.x !== x, before.x), `${label}: dragging should move the ghost`);
  } else for (let i = 0; i < 2; i++) await press(page, 'ArrowLeft');
  // search outward for a legal spot, aiming like a player would
  for (let i = 0; i < 14 && !(await g(() => window.__game.townBuild.ghost.ok)); i++) {
    if (touch) { const at = await g(() => ({ x: window.__game.townBuild.ghost.x, y: window.__game.townBuild.ghost.y })); await d.tapTile(at.x, at.y - 1); }
    else await press(page, 'ArrowLeft');
  }
  await shot(page, tag('move'));
  if (touch) await d.tapLabel('Move here'); else await press(page, 'Enter');
  const after = await g(() => { const b = getTown(window.__game.saveData).buildings.find(b => b.type === 'forge'); return { x: b.x, y: b.y }; });
  check(before.x !== after.x || before.y !== after.y, `${label}: forge should have moved`);
  await d.drain();

  await d.talk('lena');
  await d.drain();

  await d.visit('farm');
  await shot(page, tag('farm'));
  await d.choose('Upgrade to level 2', 1);
  check(await g(() => getTown(window.__game.saveData).buildings.find(b => b.type === 'farm').level) === 2, `${label}: farm should be level 2`);
  await press(page, 'Escape');
  await d.drain();

  for (const [type, pickRow, key] of [['apothecary', 'brews', 'brews'], ['shrine', 'blessing', 'blessings'], ['tavern', 'rumor', 'rumor']]) {
    await d.visit(type);
    const title = await g((type) => {
      const game = window.__game; const p = game.townPanel;
      const rows = townPanelSpec(type).entries(game, p, getTown(game.saveData)).filter(e => !e.heading && e.confirm && !e.muted);
      return rows[0]?.title;
    }, type);
    await shot(page, tag(type));
    await d.choose(title, 0);
    const done = await g((key) => { const v = getTown(window.__game.saveData).prep[key]; return Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? true : !!v && Object.keys(v).length > 0; }, key);
    check(done, `${label}: ${pickRow} should be packed for the run`);
    await press(page, 'Escape');
    await d.drain();
  }

  await d.openBar('Ledger', 'l');
  check((await d.panelId()) === 'ledger', `${label}: ledger should open`);
  await frames(page, 3);
  await shot(page, tag('ledger'));
  await press(page, 'Escape');

  // descend
  await d.fixture('gate', { x: 15, y: 1 });
  await shot(page, tag('gate'));
  await d.choose('Descend', 0);
  await d.wait(() => window.__game.state === 'playing', null, 'the gate should start a run');
  check(await g(() => window.__game.player.belt.concat(window.__game.player.inventory).some(i => i?.effect === 'recall')), `${label}: first run should carry a recall draught`);

  // open an echo
  const echo = await g(() => {
    const game = window.__game; game.player.maxHp = 900; game.player.hp = 900;
    game.map.entities = game.map.entities.filter(e => e.type !== 'enemy');
    const echo = (game.map.echoes || [])[0];
    if (!echo) return null;
    for (const [dx, dy, key] of [[0, 1, 'ArrowUp'], [0, -1, 'ArrowDown'], [1, 0, 'ArrowLeft'], [-1, 0, 'ArrowRight']]) {
      if (game.map.isWalkable(echo.x + dx, echo.y + dy)) {
        game.player.position = { x: echo.x + dx, y: echo.y + dy };
        computeFOV(game.map, game.player.position.x, game.player.position.y, getFovRadius(game));
        game.camera.centerOn(echo.x, echo.y, game.map.width, game.map.height);
        return { key };
      }
    }
    return null;
  });
  if (check(!!echo, `${label}: floor 1 of a first run should hold an echo`)) {
    await frames(page, 3);
    await shot(page, tag('echo'));
    await press(page, echo.key);
    check(await g(() => window.__game.map.echoes.some(e => e.opened)), `${label}: walking onto the echo should open it`);
  }

  // recall, then come back through the portal
  const slot = await g(() => window.__game.player.belt.findIndex(i => i?.effect === 'recall'));
  await g(() => { window.__game.map.entities = window.__game.map.entities.filter(e => e.type !== 'enemy'); });
  if (slot >= 0) await press(page, String(slot + 1)); else await g(() => useRecall(window.__game));
  await d.wait(() => window.__game.state === 'town', null, 'recall should return to town');
  await frames(page, 6);
  await shot(page, tag('recalled'));
  await d.drain();
  // a reload with the portal open lands in town with it intact
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.state !== 'init');
  check(await g(() => window.__game.state === 'town' && getTown(window.__game.saveData).portal && !!readRunSnapshot()?.portal), `${label}: reload keeps the portal`);
  await d.drain();
  await d.fixture('gate', { x: 15, y: 1 });
  await shot(page, tag('gate-portal'));
  await d.choose('Return through the portal', 0);
  await d.wait(() => window.__game.state === 'playing', null, 'the portal should resume the run');

  // die and come home
  await g(() => { window.__game.treePassiveEffects.death_save = false; window.__game.treePassiveEffects.second_wind = 0; handlePlayerDeath(window.__game, 'Goblin'); });
  for (let i = 0; i < 80 && (await state(page)) === 'deathSplash'; i++) await press(page, 'Enter');
  await press(page, 'Enter');
  check((await state(page)) === 'postDeathMenu', `${label}: death should reach the post death menu, got ${await state(page)}`);
  await shot(page, tag('postdeath'));
  await press(page, 'Enter');
  await d.wait(() => window.__game.state === 'town' && window.__game.townPanel, null, 'coming home should show a scene');
  for (let i = 0; i < 8 && (await d.panelId()) !== 'homecoming'; i++) await press(page, 'Escape');
  await frames(page, 6);
  check((await d.panelId()) === 'homecoming', `${label}: homecoming panel should show`);
  await shot(page, tag('homecoming'));
  await d.drain();
  await shot(page, tag('town-after'));
}

// --- 1. keyboard flow through every screen, then the bot ---
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page, 'keyboard');
  await page.goto(base);
  await page.waitForFunction(() => window.__game && window.__game.state !== 'init');
  check((await state(page)) === 'startMenu', 'fresh profile should open on the start menu');
  const idx = await page.evaluate((c) => window.__game.classOrder.indexOf(c), classKey);
  for (let i = 0; i < idx; i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  check((await state(page)) === 'town', `enter should go to town, got ${await state(page)}`);
  await frames(page, 6);
  check(await page.evaluate(() => window.__game.townPanel?.id === 'dialogue'), 'first visit should open the narrator scene');
  await shot(page, 'intro');
  await press(page, 'Escape');
  await shot(page, 'town');
  const openShelter = async () => {
    await page.evaluate(() => { window.__game.townPlayerPos = { x: 16, y: 18 }; });
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
    check(await page.evaluate(() => window.__game.townPanel?.id === 'shelter'), 'shelter should open its panel');
  };
  const driver = townDriver(page, 'keyboard', false);
  for (const [title, expected] of [['Supplies', 'hubShop'], ['Skill Tree', 'skillTree'], ['Stash', 'hubStash'], ['Achievements', 'hubAchievements']]) {
    await openShelter();
    if (expected === 'hubShop') await shot(page, 'shelter');
    await driver.choose(title);
    check((await state(page)) === expected, `shelter ${title} should open ${expected}`);
    await shot(page, expected);
    await press(page, 'Escape');
    check((await state(page)) === 'town', `${expected} should close back to town`);
  }
  await press(page, 'k');
  check((await state(page)) === 'skillTree', 'k should open the skill tree in town');
  await press(page, 'Escape');
  check((await state(page)) === 'town', 'the skill tree should close back to town');
  await driver.fixture('gate', { x: 15, y: 1 });
  await driver.choose('Descend');
  check((await state(page)) === 'playing', 'start run should enter the dungeon');
  for (const [key, prop] of [['i', 'inventoryOpen'], ['p', 'statsOpen'], ['m', 'mapOpen']]) {
    await press(page, key);
    check(await page.evaluate((p) => window.__game[p], prop), `${key} should open ${prop}`);
    await shot(page, prop);
    await press(page, 'Escape');
  }
  await press(page, 'k');
  check((await state(page)) === 'skillTree', 'k should open the skill tree');
  await press(page, 'k');
  check((await state(page)) === 'playing', 'k again should return to the run');
  await press(page, 'Escape');
  check((await state(page)) === 'pauseMenu', 'escape should pause');
  await press(page, 'ArrowDown'); await press(page, 'ArrowDown'); await press(page, 'Enter');
  check((await state(page)) === 'settings', 'pause > settings');
  await press(page, 'Escape'); await press(page, 'Escape');
  check((await state(page)) === 'playing', 'resume from pause');

  // god mode hp so the bot can tour floors; skill points auto-invested so tree code runs
  await page.evaluate(() => { const p = window.__game.player; p.maxHp = 600; p.hp = 600; });
  let maxFloor = 1;
  let skillUses = 0;
  let lastFloor = 1;
  for (let t = 0; t < maxTurns; t++) {
    const d = await decide(page);
    if (!d.key) { say(`bot stopped: state ${d.state}`); break; }
    const isSkill = ['q', 'e', 'r', 'f'].includes(d.key);
    if (isSkill) skillUses++;
    await page.keyboard.press(d.key === ' ' ? 'Space' : d.key);
    await frames(page, 2);
    // a skill that could not fire (no target in line, nothing to enchant) does not spend a
    // turn; block that slot for a while so the bot does not spam it
    if (isSkill && d.info) await page.evaluate(([slot, turn]) => { const g = window.__game; if (g.turnCount === turn) window.__skillBlock[slot] = turn + 8; }, [['q', 'e', 'r', 'f'].indexOf(d.key), d.info.turn]);
    if (d.key === 'g') await page.evaluate(() => { const g = window.__game; if (!g.player) return; const k = window.__lastPickup; const [x, y] = k.split(':')[1].split(',').map(Number); if (g.map.items.some(i => i.position.x === x && i.position.y === y)) window.__skip.add(k); });
    if (t % 10 === 0) await page.evaluate(() => {
      const g = window.__game; if (!g.player) return;
      if (g.player.hp < 300) g.player.hp = 600;
      const ck = g.player.playerClass;
      if ((g.saveData.skillPoints[ck] || 0) > 0) {
        const inv = g.saveData.skillInvestments[ck] || {};
        // spend on actives first so they get exercised
        const nodes = getSkillTreeNodes(g).slice().sort((a, b) => (b.skillType === 'active') - (a.skillType === 'active'));
        for (const n of nodes) {
          if (canInvestSkill(ck, n.id, inv)) {
            investSkill(ck, n.id, inv); g.saveData.skillInvestments[ck] = inv; g.saveData.skillPoints[ck]--;
            refreshPassiveEffects(g);
            const saved = Object.fromEntries((g.player.treeActiveSkills || []).map(s => [s.id, s.currentCooldown || 0]));
            g.player.treeActiveSkills = createTreeActiveSkills(ck, inv, saved);
            updateActiveSkills(g.player);
            recalcPlayerMaxHp(g);
            break;
          }
        }
      }
    });
    if (d.info && d.info.floor !== lastFloor) { lastFloor = d.info.floor; maxFloor = Math.max(maxFloor, lastFloor); say(`floor ${lastFloor} at turn ${d.info.turn}`); await shot(page, `floor-${lastFloor}`); }
  }
  const final = await page.evaluate(() => ({ state: window.__game.state, floor: window.__game.floorNumber, level: window.__game.saveData.classLevels[window.__game.player?.playerClass || 'fighter'], kills: window.__game.runSummary.enemiesKilled }));
  say(`bot: ${JSON.stringify(final)}, skill uses ${skillUses}`);
  const minFloor = maxTurns >= 800 ? 3 : 2;
  check(maxFloor >= minFloor || final.state === 'victory', `bot should reach floor ${minFloor} in ${maxTurns} turns (reached ${maxFloor})`);
  if (final.state === 'victory') { await shot(page, 'victory'); await press(page, 'Enter'); check((await state(page)) === 'town', 'victory returns to town'); }
  await page.close();
}

// --- 2. touch-only flow on a phone viewport ---
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  watch(page, 'touch');
  await page.goto(base);
  await page.waitForFunction(() => window.__game && window.__game.state !== 'init');
  const tap = async (x, y) => { await page.touchscreen.tap(x, y); await frames(page, 3); };
  const tapLabel = async (label) => {
    const r = await page.evaluate((label) => { const r = window.__game.ui.regions.find(r => r.meta && r.meta.label === label); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; }, label);
    if (!check(!!r, `touch: button "${label}" should exist`)) return;
    await tap(r.x, r.y);
  };
  const rowsAt = () => page.evaluate(() => window.__game.ui.regions.filter(r => typeof r.action === 'function').map(r => ({ x: r.x + 10, y: r.y + r.h / 2 })));
  await tapLabel('Enter Town');
  check((await state(page)) === 'town', 'touch: start run reaches town');
  await frames(page, 6);
  await shot(page, 'phone-intro');
  for (let i = 0; i < 8 && (await page.evaluate(() => !!window.__game.townPanel)); i++) await tap(195, 754);
  check(await page.evaluate(() => !window.__game.townPanel), 'touch: the intro can be tapped through');
  await shot(page, 'phone-town');
  const driver = townDriver(page, 'touch', true);
  await tap(...await page.evaluate(() => { const c = window.__game.camera; const p = c.tileToScreen(15, 15); return [p.sx + c.tileSize / 2, p.sy + c.tileSize / 2]; }));
  await driver.wait(() => window.__game.townPanel?.id === 'shelter', null, 'tapping the shelter walks in and opens it');
  await shot(page, 'phone-shelter');
  await press(page, 'Escape');
  await driver.fixture('gate', { x: 15, y: 1 });
  await driver.choose('Descend');
  check((await state(page)) === 'playing', 'touch: the gate starts a run');
  await shot(page, 'phone-floor1');
  const target = await page.evaluate(() => { const g = window.__game; const room = g.map.rooms.find(r => r.type === 'start'); const { sx, sy } = g.camera.tileToScreen(room.x, room.y); return { tx: room.x, ty: room.y, x: sx + 8, y: sy + 8 }; });
  const startTurn = await page.evaluate(() => window.__game.turnCount);
  await tap(target.x, target.y);
  for (let i = 0; i < 60 && (await page.evaluate(() => !!window.__game.travel)); i++) await page.waitForTimeout(40);
  const pos = await page.evaluate(() => ({ ...window.__game.player.position, turn: window.__game.turnCount }));
  check(pos.turn > startTurn, 'touch: tapping a tile should travel (turns advanced)');
  await tapLabel('Skills');
  check((await state(page)) === 'skillTree', 'touch: Skills opens the skill tree');
  await shot(page, 'phone-skills');
  await press(page, 'Escape');
  for (const [label, prop] of [['Bag', 'inventoryOpen'], ['Stats', 'statsOpen'], ['Map', 'mapOpen']]) {
    await tapLabel(label);
    check(await page.evaluate((p) => window.__game[p], prop), `touch: ${label} opens ${prop}`);
    await shot(page, `phone-${prop}`);
    await tap(4, 4);
    if (prop === 'inventoryOpen') await tapLabel('Close');
    check(!(await page.evaluate((p) => window.__game[p], prop)), `touch: ${label} overlay closes`);
  }
  await tapLabel('Menu');
  check((await state(page)) === 'pauseMenu', 'touch: menu button pauses');
  await shot(page, 'phone-pause');
  const pauseRows = await rowsAt();
  await tap(pauseRows[0].x, pauseRows[0].y);
  check((await state(page)) === 'playing', 'touch: resume');
  await ctx.close();
}

// --- 3. the town, by keyboard and by touch on a phone ---
for (const [label, options, touch] of [
  ['keyboard', { viewport: { width: 1280, height: 800 } }, false],
  ['touch', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, true],
]) {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  watch(page, `town-${label}`);
  await page.goto(base);
  await page.waitForFunction(() => window.__game && window.__game.state !== 'init');
  await page.evaluate(() => window.__game.enterTown());
  await frames(page, 6);
  if (await page.evaluate(() => !!window.__game.townPanel)) await press(page, 'Escape');
  await townFlow(page, `town-${label}`, touch);
  await ctx.close();
}

await browser.close();
server.close();

if (problems.length) {
  console.error(`\nplaytest FAILED with ${problems.length} problem(s):`);
  for (const p of problems) console.error(' - ' + p);
  process.exit(1);
}
say('\nplaytest passed');
