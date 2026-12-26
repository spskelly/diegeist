# Dungeon visual overhaul

Status: approved by the owner 2026-12-25 ("go ahead with the visual overhaul/modernization. it's
important we keep the soul of this (vanilla lightweight pwa)").

## Goal
The dungeon, characters, HUD and menus look like they belong to the same game as the town.

## Rules that keep the soul
- No libraries, image files, font files or network requests. Art is drawn in code at load time.
- One offline HTML file, as before. Budget: the gzipped page grows by at most 25% over the
  193,045 byte baseline (764,720 bytes raw). Drawing a dungeon frame at 1280x800 takes a median of
  4 ms or less on the desktop.
- Looks only. No change to combat, balance, map generation, saves, controls or turn order.
- Readability beats decoration: enemies, items, stairs, traps, doors and echoes stand out from the
  scenery, and scenery never looks like something to interact with or something that blocks.
- `prefers-reduced-motion` turns off gliding, bobbing, flicker and lunges.

## Approach
Considered: recoloring the old tiles (cheap, still flat); WebGL lighting (a second renderer, fragile
on old phones); baked 2D canvas layers plus a small light map. Chosen: the last one. It is how the
town already works.

## Parts
| Part | File |
|---|---|
| Biome ground, walls with a lit front face, doors, stairs, water, props, torches; baked per floor, repainted per tile when a tile changes | `src/dungeon-tiles.js` |
| Light map: soft edges, remembered areas dim and cool, fades as sight changes; torch glow | `src/dungeon-light.js` |
| Smooth movement, lunges, hit flashes, death puffs, all derived from game state and never fed back | `src/dungeon-motion.js` |
| Hero, enemies, bosses, projectiles, item icons | `src/dungeon-sprites.js` |
| Palette shared by all menus and the HUD | `UI_THEME` in `src/ui.js` |

## Contracts
- `buildDungeonSprites(createCanvas)` returns canvases by key. Characters face RIGHT and have two idle
  frames, `<key>_0` and `<key>_1`: `player_fighter|archer|mage`, `rat bat leech slime skeleton
  skeleton_archer zombie demon cultist` at 16x16, `boss_tyrant boss_brood_mother boss_rat_king
  boss_bone_lord` at 32x32. Single frame, 16x16: `arrow_projectile`, `arcbolt_projectile` (pointing
  right), and `item_<name>` icons.
- `getItemSpriteKey(item)` returns the icon key for any item, with a sensible fallback, or null for
  a non-item.
- `SpriteRegistry.get('rat')` falls back to `rat_0`, so callers may use the plain key.

## Measured results (2026-12-25)

| What | Before | After | Budget |
|---|---|---|---|
| Page, gzipped (`gzip -9`) | 193,045 bytes | 213,503 bytes with the September merge (208,900 before it) | +25% |
| Median dungeon frame, 1280x800 | 0.75 ms | 2.7 ms; no change from the merge (both versions 4.2 to 5.4 ms side by side on a busy machine) | 4 ms |

Frame time is `game.draw()` plus a one-pixel read-back that forces the drawing to finish, median of 60 frames in headless Chromium on the desktop (software drawing), on floors 1, 4, 7 and 10, with nothing else running. It has not been measured on a real phone.

The first version took 4.4 ms. Baking the unexplored backdrop into the floor picture and not drawing under the bottom panel brought it to 2.7 ms. The floor picture and the smoothed light layer are most of what remains.

### Weapon swings (2026-12-25)

An attack shows the weapon in hand, using the same picture as its inventory icon. `SWING_GEAR` in `dungeon-motion.js` gives each icon a style, the direction it points and the pixel it turns around. `SWING_MS` is 260 ms, taken from the September version and judged by eye. One blow that hits several enemies is one swing, at the first of them. Bare hands punch and beasts claw. `ARMED_FOES` lists the enemies that hold a weapon.

### Drawing less when idle (2026-12-25)

`frame-pacer.js` skips drawing when nothing is moving. Input is still read on every refresh, and the frame that uses a key press or tap is always drawn.

| Value | Setting | Why |
|---|---|---|
| `IDLE_FRAME_MS` | 46 ms | every third refresh at 60 Hz, 20 frames a second |
| `STROLL_FRAME_MS` | 30 ms | 30 a second while villagers walk; judged from step size (about 3 px), not tested on a phone |
| `FRAME_ACTIVE_MS` | 1500 ms | full rate after input; longer than the longest effect without its own timer (homecoming bars, 1400 ms) |

Measured in headless Chromium at 1280x800: 60 frames drawn over 181 refreshes while idle, 61 of 61 with a key held. Battery use on a phone has not been measured.

### Held walking (2026-12-26)

Holding an arrow key stalled and jumped. The keyboard's auto-repeat set the pace (simulated here as a 500 ms pause, then a press every 33 ms), faster than the hero can glide (`GLIDE_MS`, 95 ms), so the drawn hero fell behind until it snapped (`SNAP_TILES`). The game now paces held keys itself.

| Value | Setting | Why |
|---|---|---|
| `HOLD_DELAY_MS` | 180 ms | longer than a quick tap, so a tap stays one step; judged, not measured on people |
| `TRAVEL_STEP_MS` | 70 ms | shared with tap-to-travel; slow enough for the glide to keep up. 12 tiles a second at 60 Hz |
| `TOWN_MOVE_DELAY` | 120 ms | unchanged; steps now follow the glide's clock, so there is no pause on each tile |

Measured over 0.8 s of a held key in headless Chromium, 48 frames:

| Where | Frames standing still | Jumps over one tile (whole hold) | Speed, tiles a second |
|---|---|---|---|
| Dungeon | 9, now 0 | 6, now 0 | 0 to 179, now 12 |
| Town, arrows | 12, now 0 | 12, now 0 | 0 to 104, now 7.5 to 9 |
| Town, W A S D | 15, now 0 | 14, now 0 | 0 to 111, now 7.5 to 9 |
