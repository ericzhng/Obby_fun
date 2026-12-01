// Structural checks for the 20-level campaign (data only, no physics).
// Usage: node --import ./tools/register.mjs tools/levels-test.mjs
const { LEVELS } = await import('../src/levels.js');
const { ORDER, RECIPES } = await import('../src/levels/recipes.js');
const { LevelBuilder } = await import('../src/levels/builder.js');

let failures = 0;
const check = (cond, msg) => {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
};

check(Object.keys(LEVELS).length === 20, `the campaign has 20 levels, found ${Object.keys(LEVELS).length}`);
check(JSON.stringify(Object.keys(LEVELS)) === JSON.stringify(ORDER), 'levels are in campaign order');
check(new Set(ORDER).size === ORDER.length, 'level ids are unique');

let totalLength = 0;
for (const [id, l] of Object.entries(LEVELS)) {
  const where = `level "${id}"`;
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);

  // every number in every platform is a real number
  for (const p of l.platforms) {
    for (const [k, v] of Object.entries(p)) {
      if (typeof v === 'number') check(finite(v), `${where}: ${p.type}.${k} is ${v}`);
    }
  }

  const finishes = l.platforms.filter((p) => p.type === 'finish');
  check(finishes.length === 1, `${where}: needs exactly one finish, has ${finishes.length}`);

  const cps = l.platforms.filter((p) => p.type === 'checkpoint').map((p) => p.id);
  check(cps.length >= 4, `${where}: needs at least 4 checkpoints (stages), has ${cps.length}`);
  check(JSON.stringify([...cps].sort((a, b) => a - b)) === JSON.stringify(cps.map((_, i) => i + 1)), `${where}: checkpoint ids must be 1..n, got ${cps}`);

  check(l.clues.length >= 3, `${where}: needs at least 3 clues, has ${l.clues.length}`);
  check(new Set(l.clues.map((c) => c.id)).size === l.clues.length, `${where}: clue ids must be unique`);
  for (const c of l.clues) check(c.title && c.desc && finite(c.x) && finite(c.y), `${where}: clue ${c.id} is incomplete`);

  // the start: a solid platform under the spawn point
  const under = l.platforms.find((p) => p.type === 'platform' && Math.abs(p.x - l.spawn.x) < p.w / 2 && p.y + p.h / 2 <= l.spawn.y);
  check(!!under, `${where}: nothing solid under the spawn point`);

  // the finish is the last thing on the course
  const finishX = finishes[0].x;
  const furthest = Math.max(...l.platforms.filter((p) => p.type === 'platform').map((p) => p.x + p.w / 2));
  check(furthest - finishX < 8, `${where}: platforms continue ${(furthest - finishX).toFixed(1)} units past the finish`);

  // the void sits well below the lowest surface and altitude stays sane
  const bottoms = l.platforms.filter((p) => finite(p.y) && finite(p.h)).map((p) => p.y - p.h / 2);
  const tops = l.platforms.filter((p) => finite(p.y) && finite(p.h)).map((p) => p.y + p.h / 2);
  check(l.voidY <= Math.min(...bottoms) - 8, `${where}: void (${l.voidY}) is too close to the lowest platform (${Math.min(...bottoms)})`);
  check(Math.max(...tops) <= 80, `${where}: climbs too high (${Math.max(...tops).toFixed(1)})`);

  // medals: ordered, and plausible for the length (about 2.5 to 7 units per second for gold)
  const pace = l.length / l.medals.gold;
  check(pace > 2.5 && pace < 7, `${where}: gold medal pace ${pace.toFixed(1)} u/s is unrealistic`);
  check(l.medals.gold < l.medals.silver && l.medals.silver < l.medals.bronze, `${where}: medals out of order`);

  check(l.length >= 240, `${where}: only ${Math.round(l.length)} units long (levels should be at least 240)`);
  totalLength += l.length;
}

// every recipe builds, is deterministic (same seed, same level), and the level ids match
for (const [id, r] of Object.entries(RECIPES)) {
  const a = JSON.stringify(LEVELS[id].platforms);
  check(!!LEVELS[id] && LEVELS[id].name === r.name, `recipe "${id}" is not in the campaign`);
  const theme = (await import('../src/levels/themes.js')).THEMES[r.theme];
  const again = new LevelBuilder({ theme, seed: r.seed, levelId: id, ceiling: r.ceiling }).run(r.script);
  check(JSON.stringify(again.platforms) === a, `recipe "${id}" is not deterministic`);
}

if (failures) {
  console.error(`\n${failures} campaign check(s) failed`);
  process.exit(1);
}
console.log(`ok: 20 levels, ${Math.round(totalLength)} units in total (average ${Math.round(totalLength / 20)}), structure and determinism verified`);
