# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm test             # run all tests (vitest)
npm run test:watch   # watch mode
npx vitest run tests/combat.test.js   # run a single test file
npm run build        # build to dist/
npx serve dist       # serve locally for PWA testing
npm run playtest     # build + drive the real game headlessly with a bot (needs chromium via `npx playwright install chromium`)
node scripts/town-sim.mjs [--seed 1] [--runs 50] [--players 200]   # town economy simulation
```

## Architecture

Diegeist is a roguelite dungeon crawler. All game code lives in `src/` as ES modules, but the build concatenates them into a single HTML file (`dist/index.html`) with no runtime dependencies.

### Build system

`build.js` reads modules in a strict dependency order (`SOURCE_ORDER` array), strips `import`/`export` statements via regex, and injects the combined code into `template.html`. It also emits PWA files (`sw.js`, `manifest.json`, `icon.svg`) into `dist/`.

**When adding a new module:** add it to `SOURCE_ORDER` in `build.js`, before any module that uses it at load time. The build fails if a `src/*.js` file is not listed, a listed file is missing or listed twice, or two modules declare the same top-level name (all modules share one scope). It does not check the order itself. Write imports as `import { a, b } from './x.js';` ending in `;`, with no aliases, `export { }` lists or default exports.

### Module dependency order

`constants` → `resources` → `town-data` → `town-state` → `skill-tree` → `game-map` → `entity` → `player` → `turn-system` → `camera` → `fov` → `pathfinding` → `combat` → `ai` → `dungeon-gen` → `items` → `run-snapshot` → `inventory` → `skills` → `progression` → `town-services` → `town-dialogue` → `message-log` → `input` → `ui` → `hud` → `audio` → `town` → `town-sprites` → `town-scene` → `dungeon-sprites` → `dungeon-tiles` → `dungeon-light` → `dungeon-motion` → `frame-pacer` → `sprites` → `renderer` → `game-utils` → `game-save` → `echoes` → `game-actions` → `game-floor` → `game-screens` → `town-screens` → `town-controller` → `game`

`game.js` is the main orchestrator. It runs a state machine (`init`, `startMenu`, `playing`, `pauseMenu`, `settings`, `skillTree`, `deathSplash`, `deathSaveChoice`, `postDeathMenu`, `victory`, `town`, `hubShop`, `hubStash`, `hubAchievements`).

### Town

- `town-data.js` is pure definitions (buildings, decor, villagers and wishes, brews, waypoints, beacon).
- Rules: `town-state.js` (`saveData.town`, placement, wishes, restoration) and `town-services.js` (run effects, services, income, `settleReturn`). `town-dialogue.js` picks lines; `echoes.js` is the dungeon side (echoes, followers, recall portal).
- UI: `town.js` builds the map, `town-controller.js` handles input and sub-states, `town-screens.js` draws panels, `town-scene.js` and `town-sprites.js` draw the town.
- Panels do not change game state directly. They set `game.townIntent` (leave, build, descend) or `game.townDirty` (save changed); `consumeTownSignals()` acts on them.
- Town effects: `computeTownRunEffects(save)` is stored as `game.runEffects` at run start, and `refreshPassiveEffects(game)` merges it with the skill tree into `game.treePassiveEffects`.
- Run snapshot: `run-snapshot.js` reads, validates and removes the stored run; `saveRunState`/`loadRunState` in `game-save.js` fill it, including `runEffects` and the `portal` flag. A new run settles any stored run first.
- Loadout: `save.pendingLoadout` holds up to `LOADOUT_SLOT_COUNT` items, one per slot. `save.runCarryover` keeps items brought back from a run until they are stashed or a new run starts. `packLoadout()` sends whatever does not fit to the stash.
- Saves from the September 2026 town (`buildings`, `blueprints`, `brewedPotions`, `preRunBlessing`) are converted once by `adoptSeptemberTown()`.
- Saves are normalized by `normalizeTownState()` when save data loads (`progression.js`) and by `getTown()` when the stored shape is unusable. A new field in `createTownState()` must also be carried by `normalizeTownState()`.
- Numbers and their evidence are in `docs/town-tuning.md`; rerun `scripts/town-sim.mjs` after changing them. Design: `docs/superpowers/specs/2026-12-25-town-restoration-design.md`.

### Dungeon drawing

All art is drawn by code: no image files. Nothing here may change game state.

- `dungeon-tiles.js` bakes each floor into one opaque canvas (`DungeonGround`), painting a tile when it is explored and again when it or a neighbor changes. Unexplored neighbors count as wall (`known`), so art never hints at hidden rooms; keep it that way. Looks per area are in `DUNGEON_ART`.
- `dungeon-light.js` keeps one darkness value per tile and stretches it over the screen with smoothing. `dungeon-motion.js` derives gliding, lunges, weapon swings, hit flashes and death puffs from entity positions and hp. Every attack goes through `addProjectileForDamageType()` or `addLunge()` in `game-utils.js`, which is what makes the weapon swing; use `addShot()` for an arrow or bolt with no attacker behind it.
- `dungeon-sprites.js` draws characters (two idle frames, `<key>_0` and `<key>_1`), bosses and items; `getItemSpriteKey(item)` picks an item's icon. `sprites.js` is the registry.
- `renderer.js` puts it together: ground, darkness, water and torches, items, echoes, enemies, player. Figures are drawn after the darkness so they stay readable.
- `frame-pacer.js` skips drawing (never `update()`) while nothing is moving: about 20 frames a second idle, 30 while villagers stroll. A new timed effect with no input, travel or `combatVfx` entry behind it must finish within `FRAME_ACTIVE_MS` or mark itself active there.
- `prefers-reduced-motion` turns the movement effects off. Menu colors come from `UI_THEME` in `ui.js`.
- Size and frame-time budgets with measured results: `docs/superpowers/specs/2026-12-25-dungeon-visuals-design.md`.

### Key design patterns

- **Energy-based turns:** entities gain energy each tick equal to their `speed`; they act when energy reaches `ENERGY_THRESHOLD` (100). Faster entities get more turns.
- **Soft gate:** combat stats from non-affinity classes are multiplied by `SOFT_GATE_MULTIPLIER` (0.65). Each class has two affinity stats defined in `PLAYER_CLASSES`.
- **Factory functions** over inheritance: `createPlayer()` returns an `Entity` with class-specific config. `generateItem()` / `generateConsumable()` produce item objects.
- **BSP dungeon generation:** recursive space partitioning with room archetypes (`corridor-heavy`, `cavernous`, `hybrid`), then corridor carving, room typing (start/boss/special), enemy spawning, and loot placement.
- **Percentage mitigation:** `calculateDamage()` scales `base × stat/5 × weapon` and then removes 2% per point of CON (WIS against magic), capped at 60%. Max HP comes from `computePlayerMaxHp()` (class base + 2×CON, +8% per level, tree multiplier) and must be recomputed via `recalcPlayerMaxHp(game)` whenever gear or level changes.
- **Hit regions:** every draw function registers tap targets through `registerRegion()` / `drawButton()` in `ui.js`; `Game.translatePointerAction()` turns taps and swipes into the same action objects the keyboard produces. Regions are cleared at the start of each `draw()`.
- **Held keys:** the game paces them, not the keyboard. Auto-repeat actions carry `repeat: true`; `paceHeldAction()` (dungeon) and `updateTownWalk()` (town) step from `input.getHeldDirection()` instead. Menus still use the repeats.
- **Skill hotbar:** four slots (`SKILL_SLOT_COUNT`). Slot 0 is the class skill when a matching weapon is equipped, then bound gear skills, then skill-tree actives (`player.treeActiveSkills`, persistent objects so cooldowns survive `updateActiveSkills()`).

### Tests

Vitest, `tests/*.test.js`. Tests import directly from `src/` modules (ES module imports, not the built file). No mocking framework: tests create entities and items with factory functions and assert on return values. `tests/game-actions.test.js` and `tests/game-floor.test.js` build a small real game object (open room, player, enemies) to test the orchestration modules; `tests/run-helpers.js` holds shared helpers for run-level town tests.

`scripts/playtest.mjs` is the end-to-end check: it builds, serves `dist/`, and plays the game in headless Chromium (keyboard flow through every screen, a god-mode bot across floors, a touch-only flow on a phone viewport). It fails on page errors. CI runs it in `.github/workflows/playtest.yml`.

## Conventions

- Vanilla JS, no framework, no external runtime dependencies
- ES module syntax in source (`export class`, `export function`, `import { x } from`)
- Constants: `UPPER_SNAKE_CASE`. Classes: `PascalCase`. Functions/variables: `camelCase`
- Minimal error handling — guard clauses and clamping, not try/catch
- `dist/` is gitignored; only source and build config are committed
- `docs/gallery/` is documentation, not part of the build: `index.html` is a standalone tour (`img/`, `vid/`), and `README.md` shows the same `img/` files plus `gif/` copies of the clips, because GitHub does not play repo videos in a README
