// the stored suspended run: reading, checking and removing it. no game state here.

const RUN_SNAPSHOT_KEY = 'diegeist.run.v1';

const runRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const runList = (v, each) => v === undefined || v === null || (Array.isArray(v) && v.every(each));
const runGrid = (rows, width, height) => Array.isArray(rows) && rows.length === height
  && rows.every(row => Array.isArray(row) && row.length === width);

function runEntityIsWhole(e) {
  return runRecord(e) && runRecord(e.position) && Number.isFinite(e.position.x) && Number.isFinite(e.position.y)
    && runRecord(e.stats) && runRecord(e.equipment)
    && runList(e.inventory, runRecord) && runList(e.belt, i => i === null || runRecord(i))
    && runList(e.statusEffects, runRecord);
}

// everything the loader reads without a fallback, so a load never fails halfway
function runIsWhole(run) {
  const map = run?.map;
  return runRecord(run) && runRecord(map) && runEntityIsWhole(run.player)
    && Number.isInteger(map.width) && map.width > 0 && Number.isInteger(map.height) && map.height > 0
    && runGrid(map.tiles, map.width, map.height) && runGrid(map.explored, map.width, map.height)
    && Array.isArray(map.entities) && map.entities.every(runEntityIsWhole)
    && runList(map.items, i => runRecord(i) && runRecord(i.position))
    && runList(map.rooms, runRecord) && runList(run.messageLog, runRecord)
    && Number.isInteger(run.floorNumber) && run.floorNumber >= 1;
}

export function readStoredRun() {
  const raw = globalThis.localStorage?.getItem(RUN_SNAPSHOT_KEY);
  if (!raw) return null;
  // a damaged snapshot is treated as no snapshot
  try {
    const run = JSON.parse(raw);
    if (!runIsWhole(run)) return null;
    // runs saved before the rank was recorded with them
    if (run.runSummary && !Number.isInteger(run.runSummary.rank)) run.runSummary.rank = run.currentRank || 1;
    return run;
  } catch (_e) {
    return null;
  }
}

export function writeStoredRun(run) {
  globalThis.localStorage.setItem(RUN_SNAPSHOT_KEY, JSON.stringify(run));
}

export function removeStoredRun() {
  globalThis.localStorage.removeItem(RUN_SNAPSHOT_KEY);
}
