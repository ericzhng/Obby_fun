// Static check: can every clue and coin plausibly be reached?
// A pickup is "reachable" if the player could stand on a surface (platform top, ladder, wall)
// and reach it with a normal jump (3.3 high; 7.2 from a trampoline; +3.1 with a double-jump orb nearby).
// It also flags pickups buried inside solid blocks or kill bricks.
// Usage: node --import ./tools/register.mjs tools/lint-pickups.mjs [levelId ...]
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;

const { ObbyGame } = await import('../src/game.js');
const { LEVELS } = await import('../src/levels.js');

const JUMP_H = 3.3;
const BOUNCE_H = 7.2;
const DJ_H = 3.1;
const HALF = 0.36;
const BODY = 0.9; // pickups are tested against the player's centre, 0.9 above the feet

function check(g, lvl, label, p, r) {
  const issues = [];
  const near = (c) => Math.abs(c.x - p.x) <= c.w / 2 + r && Math.abs(c.y - p.y) <= c.h / 2 + r;

  for (const c of g.colliders) {
    if (c.type === 'hazard' && near(c)) issues.push('inside a kill brick');
    else if (c.type !== 'hazard' && c.type !== 'walljump' && Math.abs(c.x - p.x) < c.w / 2 - 0.2 && Math.abs(c.y - p.y) < c.h / 2 - 0.2) {
      issues.push('buried inside a platform');
    }
  }

  // Double-jump orbs close by add extra height
  const hasDJ = g.djOrbs.some((o) => Math.abs(o.x - p.x) < 14);
  let reachable = false;
  for (const c of g.colliders) {
    if (c.type === 'hazard') continue;
    const mx = c.moveX || 0;
    const my = c.moveY || 0;
    const left = c.baseX - c.w / 2 - mx;
    const right = c.baseX + c.w / 2 + mx;
    const top = c.baseY + c.h / 2;

    if (c.type === 'walljump') {
      // Wall-kicks carry you a few units sideways: anything beside the wall, up to a jump above its top
      if (p.x > left - 4.5 && p.x < right + 4.5 && p.y > c.baseY - c.h / 2 && p.y - (top + BODY) <= JUMP_H + (hasDJ ? DJ_H : 0) + r) {
        reachable = true;
      }
      continue;
    }

    // Ballistic jump from the nearest point of the platform's top, at walking / sprint / boost speed
    const vy0 = c.type === 'bounce' ? 21.5 : 14.5;
    const g2 = c.type === 'bounce' ? 32 : 32;
    const takeoff = Math.min(right, Math.max(left, p.x));
    const dx = Math.abs(p.x - takeoff);
    for (const v of [0, 7, 12.2, 16.5]) {
      const tMax = (2 * vy0) / g2;
      const t0 = v === 0 ? 0 : Math.max(0, (dx - r) / v);
      const t1 = v === 0 ? tMax : Math.min(tMax, (dx + r) / v);
      if (v === 0 && dx > r) continue;
      for (const extra of hasDJ ? [0, DJ_H] : [0]) {
        for (let t = t0; t <= t1 + 1e-9; t += 0.02) {
          const h = vy0 * t - 0.5 * g2 * t * t + extra;
          if (Math.abs(top + BODY + h - p.y) < r + my) reachable = true;
        }
      }
    }
  }
  for (const L of g.ladders) {
    if (Math.abs(p.x - L.x) < 0.9 + r && p.y > L.y - L.h / 2 - 1 && p.y < L.y + L.h / 2 + JUMP_H + r) reachable = true;
  }
  if (!reachable) issues.push('no surface close enough to reach it');
  return issues;
}

// Self-test: a pickup floating far above everything must be flagged, or the lint is useless.
{
  const g0 = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g0.loadLevel('easy');
  if (!check(g0, null, 'clue', { x: 30, y: 80 }, 1.25).length) {
    console.error('lint self-test failed: an unreachable pickup was not flagged');
    process.exit(2);
  }
  if (!check(g0, null, 'clue', { x: 0, y: 0.1 }, 1.25).includes('buried inside a platform')) {
    console.error('lint self-test failed: a buried pickup was not flagged');
    process.exit(2);
  }
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LEVELS);
let total = 0;
for (const id of ids) {
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel(id);
  const lvl = LEVELS[id];
  let problems = 0;
  for (const c of lvl.clues) {
    const issues = check(g, lvl, 'clue', c, 1.25);
    if (issues.length) {
      problems++;
      console.log(`  ${id}: clue "${c.id}" at (${c.x}, ${c.y}): ${[...new Set(issues)].join('; ')}`);
    }
  }
  for (const c of g.coinMeshes) {
    const issues = check(g, lvl, 'coin', c, 1.0);
    if (issues.length) {
      problems++;
      console.log(`  ${id}: coin at (${c.x.toFixed(1)}, ${c.y.toFixed(1)}): ${[...new Set(issues)].join('; ')}`);
    }
  }
  console.log(`${id}: ${lvl.clues.length} clues, ${g.coinMeshes.length} coins checked, ${problems} problem${problems === 1 ? '' : 's'}`);
  total += problems;
}
if (total) {
  console.error(`\n${total} pickup problem(s) found`);
  process.exit(1);
}
process.exit(0);
