# Town tuning

Every town constant, where it lives, and why it has that value. Change a number here when you change
it in code. "Placeholder" means no simulation or playtest set it: it was picked by judgment.

## Rerun the simulation

    node scripts/town-sim.mjs --seed 1 --players 200 --runs 50

About 20 seconds. Same seed, same table (timing goes to stderr). Bad arguments exit 2.
`tests/town-sim.test.js` covers that. Rerun after changing any number below, resources.js drops,
floor generation, or echo odds.

## Targets and results (seed 1, 200 players, 50 runs, 2026-12-25)

"new" dies on floors 1-3. "improving" starts at floors 3-6 and ends at 6-10 or a win.
Medians. "Block" is the longest run of runs where the cheapest next purchase lacked that material.

| measure | new before | new after | improving before | improving after | target |
|---|---|---|---|---|---|
| run of 50% restored | never (39% at run 50) | 26 | 7 | 5 | new: 25-30 |
| run of 100% restored | never | never | 29 | 27 | improving: 35-45 |
| timber block | 4 | 15 | 4 | 5 | 8 or less |
| stone block | 25 | 13 | 7 | 5 | 8 or less |
| iron block | 26 | 7 | 6 | 0 | 8 or less |
| crystal block | 0 | 11 | 6 | 1 | 8 or less |
| town income / run loot | 84% | 77% | 17% | 11% | about 100% or less |

Before tables: seed 1 on the numbers as of the 2026-12-25 economy review.

**Targets not met**
- New profile: timber, stone and crystal can still block for more than 8 runs. The timber block grew
  because stone and iron no longer stop upgrades, so the expensive timber prices are now reached.
  A floor scrap of 5 timber, 5 stone, 4 iron got timber and stone to 11 and put 50% at run 21, which
  was judged too much loot and too fast.
- Improving profile: 100% comes at run 27, before the 35-45 goal. Scaling building costs moved this
  by only 0-5 runs in the economy review, so it was left alone.

## Known optimism in the simulation

Perfect wish layout, no skill tree, fighter only, rank 1, no Recall, always starts on floor 1, spends
well. Real players will be slower. The "improving" pace depends mostly on its assumed depth schedule.

## Income and drops

| constant | value | where | evidence |
|---|---|---|---|
| Farm income per level | 2 timber / 3 timber 2 stone / 5 timber 3 stone | town-services.js `BUILDING_OUTPUT` | sim above; trimmed so new-player town income stays under run loot |
| Mine income per level | 2 stone 1 iron / 3 stone 2 iron 1 crystal / 5 stone 3 iron 2 crystal | same | sim; level 2 crystal gives floors 3-6 players a source |
| `INCOME_FULL_FLOORS` | 3 floors | town-services.js | placeholder; stops instant deaths farming |
| `FLOOR_CLEAR_SCRAP` | wilds: 3 timber, 3 stone, 3 iron per floor cleared | resources.js | sim; new-player iron block 26 -> 7 |
| `SCRAP_CHANCE` | wilds drop turns into stone 22%, iron 12% | resources.js | sim; replaces the 15% secondary roll there |
| `BASE_DROP_CHANCE`, qty | 40%, 1-2, +35% per rank | resources.js | placeholder |

## Buildings, bridge, echoes

| constant | value | where | evidence |
|---|---|---|---|
| Building costs L1/L2/L3 | see table in code; farm L1 is 6 timber | town-data.js `BUILDING_DEFS` | farm L1 lowered from 8 so one short run can pay it; the rest are placeholders the sim did not argue against |
| `BRIDGE_COST` | 12 timber | town-data.js | placeholder; median bridge run 12 (new) before the review |
| Decor costs | 1 to 10 units | town-data.js `DECOR_DEFS` | placeholder |
| `ECHO_POOLS` | wilds: lena kael wren mira grist; cave: duff bronk thessa; dungeon: aldric sable | town-data.js | floors 1-3 players met only 4 villagers before |
| `ECHO_VILLAGER_CHANCE`, `ECHO_PITY` | 45%, guaranteed after 3 misses | echoes.js | placeholder |
| Building output | hp, damage, reveal, slots per level | town-services.js `BUILDING_OUTPUT` | placeholder |

## Wishes and restoration

| constant | value | where | evidence |
|---|---|---|---|
| Output multiplier | 1 + 0.1 per wish that holds | town-state.js `getOutputMultiplier` | placeholder |
| `RESTORATION_WEIGHTS` | residents 20, buildings 20, levels 20, wishes 30, lore 10 | town-state.js | placeholder, not simulated |
| Waypoints | floor 4 at 20%, floor 7 at 45%, see table | town-data.js `WAYPOINT_DEFS` | placeholder |

What a granted wish raises: farm and mine income, watchtower mapping, barracks damage and bounty pay,
tavern rumor rewards, shrine blessings, forge (10% off temper and ascend essence), apothecary (+10%
potion healing), library (+10% tome effects), market (10% off stock rolled after the wish).

## Beacon, essence sinks, services

| constant | value | where | evidence |
|---|---|---|---|
| `BEACON_MATERIAL_VALUE` | timber 1, stone 1, iron 2, crystal 2, aether 10 | town-data.js | no trade may beat feeding directly (test) |
| `BEACON_ESSENCE_PER_POINT` | 10 essence per fuel | town-services.js | economy review: regular players held 9742 essence at run 50, 205 after |
| `BEACON_BASE_COST`, `BEACON_COST_GROWTH` | 20, x1.35 per level | town-data.js | sim: level 17-22 by run 50 for experienced players |
| `BEACON_ESSENCE_PER_LEVEL` | +2% essence | town-data.js | placeholder |
| Temper | max 9; essence 10 x1.35 per step | town-services.js | placeholder |
| `ASCEND_COSTS` | per rarity | town-services.js | placeholder |
| Market prices and odds | gear 30-800, consumables 15-80, design 60, 35% / 35% | town-services.js | above sale value by design; placeholder |
| Trade rate by market level | 4, 3, 2 | `BUILDING_OUTPUT.market` | placeholder |
| Brews, tomes, blessings, rumors, bounties, gifts | per entry | town-data.js | placeholder; Loud rumor gets +20% materials at tavern 3 so level 3 is never a no-op |
| `EFFECT_CAPS` | 50% mitigation, 50% dodge, 60% magic resist | town-services.js | placeholder |
| Restored run, enemies per room | 8 | game-floor.js `MAX_ENEMIES_PER_ROOM` | keeps "A Full House" floors playable; placeholder |
