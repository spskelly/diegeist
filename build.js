import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const SOURCE_ORDER = [
  'constants.js',
  'resources.js',
  'town-data.js',
  'town-state.js',
  'skill-tree.js',
  'game-map.js',
  'entity.js',
  'player.js',
  'turn-system.js',
  'camera.js',
  'fov.js',
  'pathfinding.js',
  'combat.js',
  'ai.js',
  'dungeon-gen.js',
  'items.js',
  'run-snapshot.js',
  'inventory.js',
  'skills.js',
  'progression.js',
  'town-services.js',
  'town-dialogue.js',
  'message-log.js',
  'input.js',
  'ui.js',
  'hud.js',
  'audio.js',
  'town.js',
  'town-sprites.js',
  'town-scene.js',
  'dungeon-sprites.js',
  'dungeon-tiles.js',
  'dungeon-light.js',
  'dungeon-motion.js',
  'frame-pacer.js',
  'sprites.js',
  'renderer.js',
  'game-utils.js',
  'game-save.js',
  'echoes.js',
  'game-actions.js',
  'game-floor.js',
  'game-screens.js',
  'town-screens.js',
  'town-controller.js',
  'game.js',
];

function stripImportsExports(code) {
  return code
    .replace(/^\s*import[\s\S]*?;\s*$/gm, '')
    .replace(/^export\s+(default\s+)?/gm, '')
    .trim();
}

// every source file must be listed once, or it silently goes missing from the game
export function checkSourceOrder(files, order) {
  const problems = [];
  for (const file of files) if (!order.includes(file)) problems.push(`${file} is not in SOURCE_ORDER`);
  order.forEach((file, i) => {
    if (!files.includes(file)) problems.push(`${file} is listed but missing`);
    if (order.indexOf(file) !== i) problems.push(`${file} is listed twice`);
  });
  return problems;
}

// all modules share one scope, so a repeated top-level name breaks or shadows.
// top-level declarations start in column 0 in this codebase.
export function findDuplicateNames(sources) {
  const seen = new Map();
  const problems = [];
  const decl = /^(?:export\s+)?(?:async\s+)?(?:function\s*\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  for (const { file, code } of sources) {
    for (const [, name] of code.matchAll(decl)) {
      if (seen.has(name)) problems.push(`${name} is declared in ${seen.get(name)} and ${file}`);
      else seen.set(name, file);
    }
  }
  return problems;
}

export function bundleSources(sources) {
  return sources.map(({ file, code }) => `// --- ${file} ---\n` + stripImportsExports(code) + '\n\n').join('');
}

function build() {
  const template = readFileSync(join(__dirname, 'template.html'), 'utf-8');
  const srcDir = join(__dirname, 'src');
  const listed = checkSourceOrder(readdirSync(srcDir).filter(f => f.endsWith('.js')), SOURCE_ORDER);
  if (listed.length) throw new Error(listed.join('\n'));
  const sources = SOURCE_ORDER.map(file => ({ file, code: readFileSync(join(srcDir, file), 'utf-8') }));
  const repeated = findDuplicateNames(sources);
  if (repeated.length) throw new Error(repeated.join('\n'));

  // a function replacement keeps "$" sequences in the code literal
  const output = template.replace('// {{GAME_CODE}}', () => bundleSources(sources));
  const dist = join(__dirname, 'dist');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), output);
  console.log('Built dist/index.html (' + Math.round(output.length / 1024) + ' KB)');

  // PWA: icon — a die face on black
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="64" fill="#000"/>
<rect x="56" y="56" width="400" height="400" rx="48" fill="none" stroke="#888" stroke-width="12"/>
<circle cx="152" cy="152" r="32" fill="#ccc"/>
<circle cx="360" cy="152" r="32" fill="#ccc"/>
<circle cx="256" cy="256" r="32" fill="#ccc"/>
<circle cx="152" cy="360" r="32" fill="#ccc"/>
<circle cx="360" cy="360" r="32" fill="#ccc"/>
</svg>`;
  writeFileSync(join(dist, 'icon.svg'), icon);

  // PWA: manifest
  const manifest = {
    name: 'Diegeist',
    short_name: 'Diegeist',
    start_url: './',
    scope: './',
    display: 'fullscreen',
    background_color: '#000000',
    theme_color: '#000000',
    icons: [
      { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  };
  writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // PWA: service worker — version keyed to build time so updates bust the cache
  const cacheVersion = `diegeist-${Date.now()}`;
  const sw = `const CACHE = '${cacheVersion}';
const ASSETS = ['./', './index.html', './manifest.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
`;
  writeFileSync(join(dist, 'sw.js'), sw);
  console.log('Built dist/sw.js + dist/manifest.json');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
