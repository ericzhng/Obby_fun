// Forces the bot to descend the Easy ladder, then checks it can climb back out.
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;
const { ObbyGame, PHYSICS_STEP } = await import('../src/game.js');
const { createBot } = await import('./bot.mjs');
const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
g.loadLevel(process.argv[2] || 'easy');
const bot = createBot();
let last = '';
for (let t = 0; t < 240; t += PHYSICS_STEP) {
  bot.state.p.useLadder = true;
  bot.state.p.delay = 0;
  bot.control(g, PHYSICS_STEP);
  g.update(PHYSICS_STEP);
  const mode = bot.state.ladder ? bot.state.ladder.mode + (bot.state.ladder.entered ? '*' : '') : '-';
  const line = `mode=${mode} ladderOn=${g.onLadder} gnd=${g.onGround}`;
  if (line !== last && g.px > 38 && g.px < 52) {
    console.log(`t=${t.toFixed(1)} x=${g.px.toFixed(1)} y=${g.py.toFixed(1)} ${line} stats=${JSON.stringify(bot.stats)}`);
    last = line;
  }
  if (g.falls) { console.log('died at', g.px.toFixed(1), g.py.toFixed(1)); bot.newLife(); g.falls = 0; }
  if (g.finished) { console.log('finished', t.toFixed(0)); break; }
}
process.exit(0);
