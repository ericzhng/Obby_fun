// Debug helper: trace the bot's state around a given x range on a level.
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;
const { ObbyGame, PHYSICS_STEP } = await import('../src/game.js');
const { createBot } = await import('./bot.mjs');
const [id, x0, x1, maxDeaths = '6'] = process.argv.slice(2);
const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
g.loadLevel(id);
const bot = createBot();
let deaths = 0, lastFalls = 0, tick = 0;
for (let t = 0; t < 1200 && deaths < Number(maxDeaths); t += PHYSICS_STEP) {
  bot.control(g, PHYSICS_STEP);
  g.update(PHYSICS_STEP);
  if (g.px > Number(x0) && g.px < Number(x1) && tick++ % 3 === 0 && !g.dead)
    console.log(`x=${g.px.toFixed(2)} y=${g.py.toFixed(2)} vx=${g.vx.toFixed(1)} vy=${g.vy.toFixed(1)} gnd=${g.onGround} sprint=${bot.state.p.sprint} t=${bot.state.t.toFixed(1)}`);
  if (g.falls !== lastFalls) {
    lastFalls = g.falls; deaths++;
    console.log(`--- death at x=${g.lastDeathX.toFixed(1)} sprint=${bot.state.p.sprint} wallKicks=${bot.stats.wallKicks} t=${bot.state.t.toFixed(1)} ---`);
    bot.newLife(); tick = 0;
  }
  if (g.finished) { console.log('finished'); break; }
}
console.log("done", g.px.toFixed(1), g.falls);
process.exit(0);
