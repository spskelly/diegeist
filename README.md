# Diegeist

Tile-based roguelite dungeon crawler built in vanilla JavaScript. Outputs a single HTML file that runs as an installable PWA.

## Current Status

Playable game with the v1 core loop, resources, skill trees and the town restoration layer implemented. Class select, explore procedural dungeons, fight, loot, descend, rescue people, rebuild the town, repeat. Plays with keyboard, mouse or touch, so it works as an installed PWA on a phone.

### Implemented

- Procedural dungeon generation (BSP room archetypes, corridors, start/boss/special rooms)
- Turn-based energy system
- Melee, ranged, and magic combat with crit, dodge, and floor scaling
- Six enemy AI behaviours (wander, rushdown, ambush, summoner with minion cap, kiting, patrol)
- FOV / line-of-sight with exploration fog
- Loot drops with rarity tiers, gear-bound skills, belt consumables with auto-refill
- Combined inventory UI with inspect panel, compare panel, and character stats overlay
- Walkable town between runs, with building, villagers and services (see [The Town](#the-town))
- Pack up to three stashed items, one per equipment slot, for the next run; gear worn at a victory goes to the stash by itself
- Weapons swing, thrust, shoot or cast at their target (off with reduced motion)
- Shelter in town for the stash, supplies shop, skill trees, achievements and class change
- Pause menu with save & quit and skill tree access
- Split input: arrow keys for movement, WASD for directional attacks
- Touch and mouse: tap a tile to walk there, tap an enemy to attack or close in, swipe to step, on-screen buttons for everything else
- Percentage-based defense, hp that grows with level and CON, and scaled damage numbers so gear and passives are visible
- Skill tree actives (Rush, Deadeye, Meteor, Temporal Stasis, ...) on a four-slot Q/E/R/F hotbar
- Boss signature moves: Brood Mother enrage, Rat King crown burst, Bone Lord raising corpses, Void Tyrant charge
- Adaptive camera zoom with scaled sprite rendering
- Procedural audio via Web Audio API (SFX + ambient)
- Save data persistence (meta-currency, run history, stash) via localStorage
- PWA service worker and manifest for offline play and desktop install
- Resource system with material drops (Timber, Stone, Iron, Crystal, Aether) scaled by biome
- Death-save choice between keeping one item or hauling all collected materials
- Class skill trees: 3 branches × 5 nodes per class (Fighter, Archer, Mage) with passive and active skills
- XP progression with 20-level cap, skill point investment, and HUD XP bar

### Known Gaps vs Full Spec

- Companions, a void biome, separate dungeon tiers, procedural town terrain and cloud saves are out of scope for the town layer
- Town tuning targets are only partly met (see [docs/town-tuning.md](docs/town-tuning.md))
- Later content phases (full boss roster, special room mechanics, balance pass) still in progress
- PWA install prompt requires icon assets (placeholder SVG included; Chrome may need raster PNGs)

## The Town

Hollowmere sank, person by person and house by house. Between runs you walk what is left of it and put it back.

- **Echoes:** every floor holds an echo to step on. It holds a villager, a decor design, a lore page or a cache of materials. A rescued villager follows you and is safe once you take the stairs, recall or win. Die first and they return to their echo. Everything else is kept at once.
- **Building:** each of the 10 villagers brings the blueprint for one building. Place it with materials from the dungeon, then move it for free or upgrade it to level 3. Decor is refunded in full when removed, and there is a broken bridge to repair.
- **Wishes:** each villager has three, about where their building stands, what is near it, a deed or a delivery. Talking to them reveals hints; the ledger shows the exact text and whether it holds. Each wish that holds raises that building's output, and all three earn a gift.
- **Services:** forge (temper, meld, ascend), apothecary (brews), library (tomes), shrine (blessings), tavern (rumors), barracks (bounties and drills), market (wares and material trading). Farm and mine send materials home after runs; the watchtower maps part of each floor.
- **Recall and portal:** a Recall Draught, used from the belt or bag, takes you home with everything you carry. It will not work with an enemy next to you (two tiles for a boss). The gate then offers a return through the portal; starting a new descent instead closes it. Your first run packs one for free, and the apothecary brews more.
- **Restoration:** residents, buildings, levels, wishes and lore add up to a percentage.
- **Start floors:** floor 4 opens once you have reached it and restored 20%, floor 7 at 45%. The gear you get for a deep start is on loan and cannot be stashed.
- **Ranks:** winning at your highest rank unlocks the next, up to rank 10. Enemies are tougher and essence is greater.
- **Beacon:** takes any material or essence without limit, and each level adds 2% essence gain.

## Play

[**Play Diegeist**](https://spskelly.github.io/diegeist) — hosted on GitHub Pages. No install, no build, no server required.

When served over HTTPS the game is installable as a desktop/mobile app via your browser's install prompt.

## Development

Requires Node.js 18+ and npm. Only needed if you want to modify the source or run tests.

```bash
npm install          # install dev dependencies (vitest, playwright)
npm test             # run unit tests
npm run build        # build to dist/
npm run playtest     # build, serve and play the real game headlessly (needs a chromium: npx playwright install chromium)
node scripts/town-sim.mjs --seed 1 --players 200 --runs 50   # simulate town growth over many runs
```

The playtest drives the built game with keyboard, mouse and touch, runs a bot through several floors and fails on any page error. `npm run playtest -- archer 2500` picks the class and turn budget; set `PLAYTEST_SHOTS=./shots` to keep screenshots.

The town simulation prints the same table for the same seed. Its assumptions are listed at the top of `scripts/town-sim.mjs`, and results are recorded in [docs/town-tuning.md](docs/town-tuning.md).

To test PWA features locally, serve the `dist/` folder:

```bash
npx serve dist
```

## Controls

### Touch / mouse

| Gesture | Action |
|---------|--------|
| Tap a tile | Walk there (stops when an enemy appears or you take damage) |
| Tap an enemy | Attack if in reach, otherwise close in |
| Tap yourself | Pick up, descend stairs, or wait |
| Swipe | Step (or attack) one tile in that direction |
| Bottom buttons | Wait, Pick up, Stairs, Bag, Map, Stats, Menu |
| Belt / skill boxes | Use that consumable or skill |
| Menus and overlays | Tap a row to select, tap again to confirm |

### Town (touch / mouse)

| Gesture | Action |
|---------|--------|
| Tap the ground | Walk there |
| Tap a villager, building, shelter, beacon, gate or bridge | Walk over and use it |
| Swipe | Step one tile |
| Bottom buttons | Build, Ledger, Skills, Menu |
| Build mode: tap | Aim; tap the outline to confirm |
| Build mode: drag | Move the outline |
| Build mode: buttons | Done, Place / Move here / Remove |

### Menus

| Key | Action |
|-----|--------|
| Arrow keys | Navigate |
| Enter / Z | Confirm |
| Esc | Back / close |
| H | Go to town (title and victory screens) |

### Town

| Key | Action |
|-----|--------|
| Arrows / WASD | Walk; in build mode, move the outline |
| Enter / Z / Space | Talk or use what is in reach; in build mode, place |
| B | Open the build panel; in build mode, stop building |
| L | Open the ledger |
| K / P | Skill tree |
| Esc | Title screen; in build mode, stop building |

### Town panels and dialogue

| Key | Action |
|-----|--------|
| Up / Down | Move between rows or choices |
| Left / Right | Change the value on a row, otherwise switch tabs |
| Tab | Switch tabs |
| Enter / Z / Space | Confirm or advance dialogue |
| X | The row's second action; skip waiting story scenes when offered |
| Esc | Back / close; end the current scene |

### Gameplay

| Key | Action |
|-----|--------|
| Arrow keys | Move |
| WASD | Directional attack |
| Space / . | Wait a turn |
| G | Pick up item |
| M | Map overlay |
| > (Shift + .) | Descend stairs |

### Inventory & UI

| Key | Action |
|-----|--------|
| I / Tab | Open inventory |
| P | Character stats overlay |
| K | Skill tree; again to close |
| Esc | Close any overlay / pause |
| Arrows | Navigate inventory grid |
| Left / Right | Switch inventory tabs |
| Enter / Z | Equip or unequip |
| X | Drop item |
| C | Assign consumable to belt |
| U | Unequip selected gear slot |
| Q / E / R / F | Use skill slots |
| 1 / 2 / 3 / 4 | Use belt consumables (the fourth slot has to be unlocked) |

## Project Structure

```
src/               41 modules: the game source
tests/             35 test files (Vitest)
scripts/playtest.mjs   headless playthrough (Playwright)
scripts/town-sim.mjs   seeded town economy simulation
template.html      HTML shell with PWA meta tags and SW registration
build.js           concatenates src/ into a single HTML file + PWA assets
dist/              build output (gitignored)
  index.html       the complete game
  sw.js            cache-first service worker (versioned per build)
  manifest.json    web app manifest
  icon.svg         placeholder app icon
docs/              specs, plans, research and town tuning
```

## Build System

`build.js` reads every module in `src/` in dependency order, strips ES module `import`/`export` syntax, and injects the combined code into `template.html`. It fails if a file in `src/` is not listed or two modules declare the same top-level name. It also emits `sw.js`, `manifest.json`, and `icon.svg` into `dist/`. The service worker cache key includes a `Date.now()` stamp so each build invalidates the previous cache.

No bundler, no framework, no external assets at runtime.

## License

[GPL-3.0](LICENSE)
