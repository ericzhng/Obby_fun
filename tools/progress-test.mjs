// Tests for the coin economy: rewards, no-farming, unlocks, purchases and validation.
// Usage: node --import ./tools/register.mjs tools/progress-test.mjs
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };

const P = await import('../src/progress.js');
const { priceOf, COMPLETION_BONUS, CLUE_REWARD, LEVEL_UNLOCK_PRICE, REPLAY_REWARD, LEVEL_ORDER } = await import('../src/shop.js');
// the campaign has 20 levels: refer to them by position instead of by name
const [L0, L1, L2] = LEVEL_ORDER;
const { DEFAULT_CHARACTER } = await import('../src/character.js');

let failures = 0;
function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
}

// --- fresh state
P.resetProgress();
check(P.wallet() === 0, 'fresh wallet is 0');
check(P.isUnlocked(L0) && LEVEL_ORDER.slice(1).every((id) => !P.isUnlocked(id)), 'only the first level starts unlocked');
check(LEVEL_ORDER.length === 20, `the campaign has 20 levels, got ${LEVEL_ORDER.length}`);
check(P.owns('backGear', 'backpack') && !P.owns('backGear', 'jetpack'), 'default gear owned, jetpack locked');

// --- first clear: coins + clues + bonus, unlocks next
const run = { levelId: 'easy', coinIds: [0, 1, 2, 3, 4, 5, 6, 7], clueIds: ['easy-1', 'easy-2'], skips: 0 };
let r = P.awardRun(run);
check(r.total === 8 + 2 * CLUE_REWARD + COMPLETION_BONUS.easy, `first clear pays coins+clues+bonus, got ${r.total}`);
check(r.unlockedNext === L1 && P.isUnlocked(L1), 'clearing level 1 unlocks level 2');
check(P.wallet() === r.total, 'wallet holds the reward');

// --- no farming: replaying the same run pays nothing; only new items pay
const before = P.wallet();
r = P.awardRun(run);
check(r.total === REPLAY_REWARD && P.wallet() === before + REPLAY_REWARD, 'replaying the same run pays only the flat replay reward (no coin/clue farming)');
r = P.awardRun({ ...run, coinIds: [0, 8], clueIds: ['easy-3'] });
check(r.total === 1 + CLUE_REWARD + REPLAY_REWARD, `only the new coin and clue pay (plus replay), got ${r.total}`);

// --- skips: coins still count, bonus and unlock do not
P.resetProgress();
r = P.awardRun({ levelId: 'easy', coinIds: [0, 1], clueIds: [], skips: 2 });
check(r.total === 2 && r.bonus === 0 && r.replay === 0, 'skipped run gets coins but no clear bonus or replay reward');
check(!P.isUnlocked(L1) && !P.isCompleted('easy'), 'skipped run does not unlock the next level or count as cleared');
r = P.awardRun({ levelId: 'easy', coinIds: [0, 1], clueIds: [], skips: 0 });
check(r.bonus === COMPLETION_BONUS.easy && P.isUnlocked(L1), 'a clean run afterwards still earns the first-clear bonus');

// --- unlocking with coins
P.resetProgress();
let u = P.unlockWithCoins(L2);
check(!u.ok && u.reason === 'not enough coins' && !P.isUnlocked(L2), 'cannot buy a level without enough coins');
P.awardRun({ levelId: 'easy', coinIds: Array.from({ length: 30 }, (_, i) => i), clueIds: [], skips: 0 }); // 30 + 10 = 40
check(P.wallet() === 40, `wallet is 40, got ${P.wallet()}`);
u = P.unlockWithCoins(L2);
check(u.ok && P.isUnlocked(L2) && P.wallet() === 40 - LEVEL_UNLOCK_PRICE[L2], 'buying level 3 early spends its price');
check(!P.unlockWithCoins(L2).ok, 'cannot buy a level twice');

// --- cosmetics
P.resetProgress();
check(!P.buy('trail', 'fire').ok, 'cannot buy without coins');
P.awardRun({ levelId: 'easy', coinIds: Array.from({ length: 25 }, (_, i) => i), clueIds: [], skips: 0 }); // 35 coins
const b = P.buy('trail', 'fire');
check(b.ok && b.price === priceOf('trail', 'fire') && P.owns('trail', 'fire') && P.wallet() === 35 - priceOf('trail', 'fire'), 'buying a trail spends its price');
check(!P.buy('trail', 'fire').ok, 'cannot buy an item twice');
const cfg = P.sanitizeCharacter({ ...DEFAULT_CHARACTER, trail: 'rainbow', backGear: 'jetpack', accessory: 'cap' });
check(cfg.trail === DEFAULT_CHARACTER.trail && cfg.backGear === DEFAULT_CHARACTER.backGear && cfg.accessory === DEFAULT_CHARACTER.accessory,
  'unowned equipped items fall back to defaults');
check(P.sanitizeCharacter({ ...DEFAULT_CHARACTER, trail: 'fire' }).trail === 'fire', 'owned items stay equipped');

// --- persistence validation and migration
store.set('obby_fun_progress_v1', JSON.stringify({ coins: -5, unlocked: ['hard', 'bogus'], owned: ['trail:fire', 'x:y'], levels: { easy: { coinIds: [1, 1, {}], clueIds: 'no' } } }));
const clean = P.sanitizeProgress(JSON.parse(store.get('obby_fun_progress_v1')));
check(clean.coins === 0, 'negative coins are clamped');
check(clean.unlocked.includes('easy') && clean.unlocked.includes('hard') && !clean.unlocked.includes('bogus'), 'unknown levels are dropped, Easy always unlocked');
check(clean.owned.length === 1 && clean.owned[0] === 'trail:fire', 'unknown cosmetics are dropped');
check(JSON.stringify(clean.levels.easy) === JSON.stringify({ coinIds: [1], clueIds: [] }), 'per-level records are sanitised');
check(P.sanitizeProgress('garbage').coins === 0 && P.sanitizeProgress(null).unlocked[0] === 'easy', 'garbage falls back to a fresh state');

P.resetProgress();
P.migrateFromBests({ easy: { time: 50, coins: 3 }, medium: { time: 90, coins: 2 } });
check(P.isCompleted('easy') && P.isCompleted('medium') && P.isUnlocked(L1) && P.isUnlocked(P.nextLevel('medium')) && !P.isUnlocked('summit'), 'existing best times migrate to completed + unlocked');
check(P.wallet() === 0, 'migration does not grant coins');

// --- integration: a bot clears Easy in the real engine; its run stats pay out through the economy
{
  globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
  globalThis.requestAnimationFrame = () => 0;
  const { ObbyGame, PHYSICS_STEP } = await import('../src/game.js');
  const { createBot } = await import('./bot.mjs');
  P.resetProgress();
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel('easy');
  const bot = createBot();
  let falls = 0;
  for (let t = 0; t < 600 && !g.finished; t += PHYSICS_STEP) {
    bot.control(g, PHYSICS_STEP);
    g.update(PHYSICS_STEP);
    if (g.falls !== falls) {
      falls = g.falls;
      bot.newLife();
    }
  }
  check(g.finished && g.pendingVictory, 'bot clears Easy and the engine reports run stats');
  const stats = g.pendingVictory;
  check(Array.isArray(stats.coinIds) && stats.coinIds.length === g.coins && Array.isArray(stats.clueIds), 'run stats carry coin and clue ids');
  const paid = P.awardRun(stats);
  const expected = stats.coinIds.length + stats.clueIds.length * CLUE_REWARD + COMPLETION_BONUS.easy;
  check(paid.total === expected && P.wallet() === expected, `engine run pays ${expected}, got ${paid.total}`);
  check(P.isUnlocked(L1), 'clearing level 1 in the engine unlocks level 2');
  check(P.awardRun(stats).total === REPLAY_REWARD, 'paying the same engine run twice only gives the replay reward');
}

// --- balance: a completionist can afford every cosmetic (coins/clues/bonuses pay once per level)
{
  const { PRICES, COIN_REWARD } = await import('../src/shop.js');
  const { LEVELS } = await import('../src/levels.js');
  const cosmetics = Object.values(PRICES).reduce((a, b) => a + b, 0);
  let earnable = 0;
  for (const id of Object.keys(LEVELS)) {
    const g = new (await import('../src/game.js')).ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
    g.loadLevel(id);
    earnable += g.coinMeshes.length * COIN_REWARD + LEVELS[id].clues.length * CLUE_REWARD + COMPLETION_BONUS[id];
  }
  check(earnable >= cosmetics, `everything earnable (${earnable}) must cover all cosmetics (${cosmetics})`);
  console.log(`balance: ${earnable} coins earnable from one full completion vs ${cosmetics} for every cosmetic`);
}

if (failures) {
  console.error(`\n${failures} economy check(s) failed`);
  process.exit(1);
}
console.log('ok: economy rules (rewards, no farming, skips, unlocks, purchases, validation, migration)');
process.exit(0);
