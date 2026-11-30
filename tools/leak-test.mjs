// Regression checks for GPU-resource leaks and settings validation.
// Usage: node --import ./tools/register.mjs tools/leak-test.mjs
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;

// Bad saved settings (as if localStorage had been edited or corrupted)
globalThis.localStorage = {
  getItem: () => JSON.stringify({ camera: 0, landing: 'bogus', master: 'loud', effects: 99, junk: 1 }),
  setItem() {},
};

const fail = (msg) => {
  console.error('FAIL:', msg);
  process.exit(1);
};

const { settings } = await import('../src/settings.js');
if (settings.camera !== 0.7) fail(`camera should clamp to 0.7, got ${settings.camera}`);
if (settings.landing !== 'full') fail(`landing should fall back to full, got ${settings.landing}`);
if (settings.master !== 1) fail(`master should fall back to 1, got ${settings.master}`);
if (settings.effects !== 1.5) fail(`effects should clamp to 1.5, got ${settings.effects}`);
if ('junk' in settings) fail('unknown keys should be dropped');
console.log('ok: settings are validated');

const { ObbyGame } = await import('../src/game.js');
const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
g.loadLevel('classic');

// 1. Bursts must share one geometry
const geos = new Set();
for (let i = 0; i < 300; i++) g.spawnBurst(0, 0, i % 2 ? '#ef4444' : '#38bdf8', 8);
g.particles.forEach((p) => geos.add(p.mesh.geometry));
if (geos.size !== 1) fail(`bursts should share 1 geometry, found ${geos.size}`);
if (g.burstMats.size !== 2) fail(`expected 2 cached burst materials, found ${g.burstMats.size}`);
console.log('ok: bursts share geometry and cached materials');

// 2. Repeated deaths must not create new debris geometry each time
g.charConfig = { hairStyle: 'spiky', accessory: 'cap', backGear: 'cape' };
g.spawnDebris();
const geoCount = g.debrisGeos.size;
for (let i = 0; i < 20; i++) g.spawnDebris();
if (g.debrisGeos.size !== geoCount) fail('debris geometry grew across deaths');
console.log(`ok: debris geometry cached (${geoCount} shapes)`);

// 3. Rebuilding a level must dispose the old level's geometry and materials
const resources = new Set();
g.levelGroup.traverse((o) => {
  if (o.geometry) resources.add(o.geometry);
  const m = o.material;
  (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => resources.add(x));
});
const disposedSet = new Set();
resources.forEach((r) => r.addEventListener('dispose', () => disposedSet.add(r)));
const texturesBefore = g.studTexCache.size;
g.loadLevel('classic');
if (disposedSet.size !== resources.size) fail(`only ${disposedSet.size}/${resources.size} level resources were disposed`);
for (let i = 0; i < 5; i++) g.loadLevel('classic');
if (g.studTexCache.size !== texturesBefore) fail('stud textures were re-created on rebuild');
if (g.particles.length !== 0 || g.particleGroup.children.length !== 0) fail('particles survived a level reload');
console.log(`ok: ${resources.size} level resources disposed on rebuild; ${g.studTexCache.size} stud textures reused`);
// 4. Trail cosmetics: coloured trails reuse cached materials (rainbow is capped at 24 steps)
g.vx = 12;
for (const kind of ['fire', 'neon', 'rainbow']) {
  g.charConfig = { trail: kind };
  for (let i = 0; i < 400; i++) {
    g.levelTime = i * 0.05;
    g.spawnTrail(i % 2 === 0);
  }
}
if (g.trailMatCache.size > 4 + 24) fail(`trail materials not cached (${g.trailMatCache.size})`);
console.log(`ok: ${g.trailMatCache.size} trail materials cached across 1200 trail particles`);
process.exit(0);
