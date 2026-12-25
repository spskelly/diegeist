# Town Restoration: design and module contract

Date: 2026-12-25. Branch: `feat/town-restoration`. Status: approved by delegation (the owner's
goal said to proceed without questions; decisions marked "call" are Claude's and open to veto).

**Implementation status (2026-12-25): implemented on `feat/town-restoration`.** Deviations from the
text below are listed in [Deviations](#deviations).

## Intent

The town was a green field with one hut that opened a text menu. It becomes the persistent half of
the game: things you rescue below appear above, the people you rescue have opinions about where they
live, and each building changes the next descent. Inspirations: Dark Cloud (Georama) and Baldur's
Gate: Dark Alliance (recall, tavern hub, workshop). Research with sources: `docs/research/`.

Fiction: the town of Hollowmere sank, person by person and house by house, because the thing at the
bottom of the dungeon wanted something to stay. Its pieces are held in **echoes**.

## Core loop

1. Every floor holds at least one **echo** in a side room. An echo holds a villager, a decor
   design, a lore page, or a cache of materials.
2. A rescued villager **follows** the player. They are safe once the player takes the stairs, uses
   a Recall Draught, or wins. Dying first returns them to the pool. Everything else an echo holds
   is kept immediately.
3. Each villager remembers how to build their own building (blueprint). Until it stands they camp
   beside the shelter.
4. The player places the building. Each villager has three **wishes**: two about placement, one
   deed or delivery. Talking reveals the hint; the ledger shows exact text and live status.
5. Buildings give services and run bonuses. Wishes raise their output; three of three earns a gift.
6. Restoration percent unlocks deeper starting floors. Winning unlocks the next rank.
7. A Recall Draught returns to town mid-run, banks everything, and leaves a portal back.

## Decisions (calls) and why

- **Wishes replace both the adjacency matrix and NPC preferences** of the v2 spec. They overlapped.
- **No manual NPC assignment.** Villagers and buildings are 1:1, so assignment was a chore.
- **Blueprints come with villagers.** The v2 spec rescued Kael a tier before a forge could exist and
  could starve tier 1 of blueprints.
- **Moving buildings is free, decor refunds fully.** Placement is a puzzle, not a trap.
- **All ten sets of placement wishes hold at once in at least one layout**, proven by a test. Dark
  Cloud's 100% often forced one exact answer; ours are ranges.
- **Wishes are evaluated live, gifts are latched.** Dark Cloud's percentage updated late.
- **Rumors carry risk and reward.** Variety over flat power, per the hub research.
- **Restoration percent replaces Town Level** and dungeon tiers. The 10-floor run stays.
- **Per-item and per-building price curves, never global.** Rogue Legacy's global rise is its most
  common complaint. The **beacon** is the endless sink so materials never go dead.
- Numbers and the evidence for them live in `docs/town-tuning.md`.
- **Farm and mine income scales with floors reached** (`min(1, floorsReached / 3)`), so instant
  suicide runs do not farm it.
- **Secondary materials drop from rank 1.** Otherwise early stone is impossible and the town stalls.
- **Companions are out of scope.** The barracks gives drills and bounties instead.

## Save shape: `saveData.town`

```js
{
  version: 1,
  buildings: [{ id, type, x, y, level }],       // x,y = top-left. one per type.
  decor: [{ type, x, y }],                       // includes paths
  designs: ['path', 'tree', ...],                // unlocked decor types
  villagers: { lena: { rescuedAt: runIndex, met: false, revealed: [wishId], given: [wishId],
                       gift: false, seen: [lineId] } },   // key present = rescued
  deeds: { kills_wilds, kills_cave, kills_dungeon, bosses, deepest, returns, tempers, purchases,
           lore, echoes, recalls },              // integers
  lore: [loreId],
  bridgeRepaired: false,
  beacon: { level: 0, progress: 0 },
  rank: { unlocked: 1, selected: 1 }, startFloor: 1,
  tomes: { known: [], slotted: [] },
  prep: { brews: { brewId: count }, blessings: [], rumor: null, bounties: [] },  // next run
  offers: { rumors: [], bounties: [], market: [] },   // rolled on every return
  homecoming: null,                              // report waiting to be shown
  portal: false,                                 // a recall portal is open
}
```

## Modules

All files share ONE scope after concatenation: every top-level name must be unique across `src/`.
Imports: single `import { a, b } from './x.js';` statements ending in `;`, no aliases, no
`export { }` lists, no default exports. Randomness: accept `rng = Math.random` as last parameter.

### `town-data.js` (done): definitions only.

### `town-state.js`: pure rules on `saveData.town`
- `createTownState()`, `normalizeTownState(raw)`: total function. Any garbage (null, wrong types,
  unknown ids, NaN, out-of-bounds or overlapping buildings, duplicate types) yields a valid state.
- `getTown(save)`: returns `save.town`, creating or normalizing if missing.
- `getFootprint(type, x, y)` -> `{x, y, w, h}`; `getDoorstep(building)` -> `{x, y}`;
  `rectGap(a, b)` -> Chebyshev gap (1 = touching, 0 = overlap).
- `buildTownMap(town)` lives in `town.js` and returns a GameMap with terrain, decor, buildings.
- `canPlaceBuilding(save, type, x, y, { ignoreId })` -> `{ ok, reason }`. Reasons are player-facing
  sentences. Footprint on grass only; doorstep walkable and in bounds; must not cover any doorstep,
  the shelter entrance or the plaza; the doorstep must be reachable from the shelter entrance and
  no other building's doorstep may be cut off (BFS); one per type; blueprint known; affordable
  unless moving.
- `placeBuilding(save, type, x, y)`, `moveBuilding(save, id, x, y)`, `upgradeBuilding(save, id)`:
  `{ ok, reason, building }`. A refusal changes nothing.
- `canPlaceDecor`, `placeDecor(save, type, x, y)`, `removeDecorAt(save, x, y)` (refund). Decor must
  never block a doorstep or cut reachability.
- `repairBridge(save)`.
- `rescueVillager(save, id)`; `isBlueprintKnown(save, type)` (villager rescued);
  `unlockDesign(save, type)`; `addLore(save, id)`; `addDeed(save, stat, n)`; `setDeedMax(save, stat, n)`.
- `isWishMet(save, villagerId, wish, opts)`; `opts.buildings` / `opts.decor` override for previews.
  Placement wishes are false while the villager's building is not placed.
- `revealWish(save, villagerId)`: reveals the next hidden wish, returns it or null.
- `deliverWish(save, villagerId, wishId)`: pays a `give` wish.
- `getVillagerStatus(save, id)` -> `{ id, rescued, housed, level, wishes: [{ wish, revealed, met }],
  metCount, mood }`, mood in `'camping' | 'settled' | 'content' | 'delighted'` (0-1, 2, 3 met).
- `claimGifts(save)`: latches newly earned gifts, returns their villager ids.
- `previewPlacement(save, type, x, y, { ignoreId })` -> `[{ villagerId, wish, before, after }]` for
  every rescued villager's placement wish that is affected or belongs to `type`.
- `getEffectiveLevel(save, type)`: 0 unbuilt; capped at 1 when the villager is missing.
- `getOutputMultiplier(save, type)`: `1 + 0.1 * metCount`. What it raises:

| building | each wish that holds |
|---|---|
| farm, mine | +10% income (farm also max HP) |
| watchtower | +10% of the floor mapped share |
| barracks | +10% drill damage and bounty pay |
| tavern | +10% rumor rewards |
| shrine | +10% blessing strength |
| forge | 10% off temper and ascend essence |
| apothecary | +10% potion healing |
| library | +10% tome effects |
| market | 10% off stock rolled afterwards |
- `getRestoration(save)` -> `{ percent, residents, buildings, levels, wishes, lore }` where each part
  is `{ have, total }`. percent = floor(100 * weighted mean): residents 20, buildings 20, levels 20,
  wishes 30, lore 10.
- `getUnlockedWaypoints(save)` -> floors.

### `town-services.js`: pure service rules
- `computeTownRunEffects(save)`: merges buildings, gifts, slotted tomes, prep blessings, prep rumor
  and beacon into one additive object. Keys: `max_hp_bonus, damage_bonus, damage_reduction,
  dodge_bonus, crit_bonus, crit_damage_bonus, trap_resistance, drop_rate_bonus, xp_bonus,
  material_bonus, essence_bonus, gear_level_bonus, kill_heal, magic_resistance,
  potion_healing_bonus, fov_bonus, map_reveal (0-1), mark_echoes, reveal_traps, second_wind,
  starting_potions, enemy_hp_mult (1), enemy_damage_mult (1), extra_enemy_groups,
  elite_chance_mult (1), extra_echoes`. Also `permanentPerks`: `potion_boost` = +0.2 potion healing,
  `show_traps` = reveal_traps, `extra_belt` = `extra_belt: 1`.
- `mergeRunEffects(treeEffects, townEffects)`: returns a new tree-shaped object with the additive
  keys added, `*_damage_mult` multiplied by `1 + damage_bonus`, `max_hp_mult` by `1 + max_hp_bonus`,
  `potion_healing_mult` by `1 + potion_healing_bonus` (floor 0.1), and the town-only keys copied.
  Caps: damage_reduction 0.5, dodge_bonus 0.5, magic_resistance 0.6.
- Forge: `getTemperCost(save, item)`, `temperItem(save, item)` (item.temper += 1, primary stat +1,
  name suffix ` +N`), `getMeldPreview(save, target, fodder)`, `meldItems` (fodder destroyed, target
  gains 50% of its stat bonuses rounded down with a minimum of 1 on its best stat; one meld per
  target per rarity step: `item.melds < rarityIndex + 1`), `getAscendCost`, `ascendItem` (next
  rarity, all stats * 1.25 rounded up, max epic). All `{ ok, reason, item }`. Level gates from data.
- Apothecary: `getBrewLimit(save)`, `brewPotion(save, brewId)`, `unbrewPotion` (refund).
- Library: `learnTome`, `toggleTome(save, id)`, `getTomeSlots(save)`.
- Shrine: `toggleBlessing(save, id)`, `getBlessingSlots(save)`.
- Tavern: `chooseRumor(save, id | null)`. Barracks: `toggleBounty(save, id)`.
- Market: `rollMarketStock(save, rng)`, `buyMarketItem(save, index)`, `tradeMaterials(save, from,
  to, lots)`. Aether cannot be bought by trade. Items come from `generateItem`, floor level from
  deepest floor.
- Beacon: `getBeaconCost(level)`, `feedBeacon(save, material, amount)`.
- `rollTownOffers(save, rng)`: refills rumors, bounties, market.
- `settleReturn(save, runSummary, runTallies, rng)`: called once when a run ends. Pays income and
  finished bounties, updates deeds, clears prep, rerolls offers, claims gifts, writes
  `town.homecoming` = `{ cause, floors, income, bounties, arrivals, gifts, restorationBefore,
  restorationAfter }`, and returns it.
- `getServiceItems(save, carriedItems)`: gear eligible for the forge (stash + pending loadout +
  carried while a portal is open).

### `town-dialogue.js`: writing and selection
- `pickVillagerLine(save, id, context)` -> `{ id, text, kind }`. Priority: first meeting, gift
  scene, unseen story line, reactive (last death cause, deepest floor, boss, rank win, portal open,
  neighbor built), mood filler. Story and reactive lines are used once (`seen`).
- `hasNewLine(save, id, context)`: drives the "!" badge.
- `getArrivalScene(id)`, `getGiftScene(id)`, `getRestorationScene(percent)` -> arrays of
  `{ speaker, text }` at 25, 50, 75, 100.

### `echoes.js`: dungeon side rules
- `rollEchoContents(save, floorNumber, pendingVillagerIds, rng)`, `placeEchoes(game, rng)`,
  `openEcho(game, echo)`, `secureFollowers(game)`, `loseFollowers(game)`. Echoes live in
  `map.echoes = [{ x, y, contents, opened }]`. The first echo ever is Lena, the second Kael.
- `useRecall(game)`, `returnThroughPortal(game)`, `closePortal(game)`.

### `town-sprites.js`, `town-scene.js`: drawing. `town-screens.js`: panels.
`town-controller.js`: input and town sub-states (`walk`, `build`, `panel`, `dialogue`).

## Run integration
- `game.runEffects` = `computeTownRunEffects(save)` at run start, saved in the run snapshot.
  `game.treePassiveEffects` = `mergeRunEffects(resolvePassiveEffects(...), game.runEffects)` through
  one helper `refreshPassiveEffects(game)` used by run start, resume and skill investment.
- `game.runTallies` = `{ kills, elites, bosses, floors, echoes, byBiome: { wilds, cave, dungeon,
  eldritch } }`, also saved.
- Rank r: enemy HP * (1 + 0.25 (r-1)), damage stats * (1 + 0.12 (r-1)), essence * (1 + 0.15 (r-1)).

## Not in scope
Companions, void biome, separate dungeon tiers, procedural terrain, cloud saves.

## Deviations

- **Save shape:** `town` also holds `launch` (what a live run took, to give back if the page closes
  before a snapshot exists), `draughtOwed`, `shown` (intro and milestone scenes), `hints` and
  `lastReturn`. The `homecoming` report also carries `lost` and `refunded`.
- **Lost runs:** a run lost to a page reload hands back its prep, loadout item and shop purchases at
  the next boot. An item queued in the meantime returns to the stash, past the limit if needed. A run
  that has banked loot through a recall hands nothing back, or the prep could be reused without end.
- **Extra module:** `run-snapshot.js` holds reading, validating and removing the stored run.
- **Materials:** besides secondary drops from rank 1, the Wilds use `SCRAP_CHANCE` for stone and
  iron and give `FLOOR_CLEAR_SCRAP` per cleared floor.
- **Income:** farm and mine count floors walked, so floors skipped by a waypoint start earn nothing.
  A run dropped before clearing a floor, or a waypoint death without a kill, pays no income, counts
  no return and rerolls no offers.
- **Loadout:** up to `LOADOUT_SLOT_COUNT` (3) stashed items go along, one per equipment slot. The
  number comes from the September version and has not been tuned against this town's economy.
- **Carryover:** items from a finished run wait in `runCarryover` until stashed. Worn gear is stashed
  automatically after a victory. Starting a run with items still waiting asks for a second confirm.
- **September saves:** the September 2026 release had a simpler town. `adoptSeptemberTown()` rebuilds
  its buildings at the same level on the nearest free spot, turns blueprints into rescued villagers,
  and refunds brews, blessings and anything that does not fit.
- **Waypoint gear** is on loan and cannot be stashed.
- **Recall:** the first run packs a free Recall Draught, recall is refused with an enemy adjacent
  (two tiles for a boss), and at most one brewed draught is packed per run.
- **Abandoning:** starting a new descent with a saved or portal run settles the old one first (essence
  paid, half of unbanked materials, followers lost).
- **Ranks** stop at 10, and only a win at the highest unlocked rank unlocks the next.
- **Onboarding:** an intro scene, a first-arrival scene and one-time hints were added.

