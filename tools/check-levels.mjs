// Headless level check: a simple bot plays a level using the game's real physics.
// Usage: node --import ./tools/register.mjs tools/check-levels.mjs [levelId ...]
const stub = () =>
  new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()),
    apply: () => stub(),
    set: () => true,
  });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {}, AudioContext: undefined };
globalThis.document = { createElement: () => ({ getContext: () => stub(), width: 0, height: 0 }) };
globalThis.requestAnimationFrame = () => 0;
globalThis.Image = class {};

const { ObbyGame, PHYSICS_STEP } = await import('../src/game.js');
const { LEVELS } = await import('../src/levels.js');

const { createBot } = await import('./bot.mjs');

function playLevel(id, maxSeconds = 0) {
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel(id);
  // simulated-time budget: at least 20 minutes, and 3 seconds per unit of course for the long levels
  maxSeconds = maxSeconds || Math.max(1200, LEVELS[id].length * 3);
  const bot = createBot();
  let lastFalls = 0;
  const deaths = [];
  let maxX = 0;
  const lvl = LEVELS[id];
  const finishX = lvl.platforms.find((p) => p.type === 'finish').x;
  const pickups = () => ({ clues: g.foundClues.size, totalClues: lvl.clues.length, coins: g.coins, totalCoins: g.coinMeshes.length });
  for (let t = 0; t < maxSeconds; t += PHYSICS_STEP) {
    bot.control(g, PHYSICS_STEP);
    g.update(PHYSICS_STEP);
    maxX = Math.max(maxX, g.px);
    if (g.falls !== lastFalls) {
      lastFalls = g.falls;
      deaths.push(Math.round(g.lastDeathX ?? 0));
      if (process.env.DEBUG) console.log('death', g.lastDeathX.toFixed(1));
      bot.newLife();
    }
    if (g.finished) return { ...pickups(), id, stats: bot.stats, finished: true, time: t, falls: g.falls, deaths, finishX, maxX };
  }
  return { ...pickups(), id, stats: bot.stats, finished: false, time: maxSeconds, falls: g.falls, deaths, finishX, maxX };
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LEVELS); // default: the whole campaign
for (const id of ids) {
  const r = playLevel(id);
  const hist = {};
  r.deaths.forEach((x) => {
    const b = Math.floor(x / 5) * 5;
    hist[b] = (hist[b] || 0) + 1;
  });
  console.log(
    `${id}: ${r.finished ? 'FINISHED' : 'NOT FINISHED'} in ${r.time.toFixed(0)}s sim, ${r.falls} deaths, furthest x=${r.maxX.toFixed(1)} / ${r.finishX}`
  );
  console.log(`  picked up on the way: ${r.clues}/${r.totalClues} clues, ${r.coins}/${r.totalCoins} coins (the bot does not seek them; see npm run check:pickups)`);
  console.log(`  skills used: wall kicks ${r.stats.wallKicks}, ladder descents ${r.stats.ladderDown}, ladder climbs ${r.stats.ladderUp}`);
  console.log('  deaths by 5-unit column:', JSON.stringify(hist));
}
process.exit(0);
