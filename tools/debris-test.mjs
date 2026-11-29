// Smoke test: spawn death debris for every hair / accessory / back-gear combination.
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;
const { ObbyGame } = await import('../src/game.js');
const { HAIR_STYLES, ACCESSORIES, BACK_GEARS } = await import('../src/character.js');
const g = new ObbyGame({}, {});
g.loadLevel('easy');
let combos = 0;
for (const h of HAIR_STYLES) for (const a of ACCESSORIES) for (const b of BACK_GEARS) {
  g.charConfig = { hairStyle: h.id, accessory: a.id, backGear: b.id };
  const before = g.particles.length;
  g.spawnDebris();
  const n = g.particles.length - before;
  if (n < 6 || n > 14) throw new Error(`unexpected piece count ${n} for ${h.id}/${a.id}/${b.id}`);
  g.updateParticles(0.016);
  combos++;
}
console.log(`ok: ${combos} combinations`);
process.exit(0);
