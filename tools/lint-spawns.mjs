// Static check: is every respawn point (start + checkpoints) safe?
//  - supported: a solid, non-hazard surface under the player's feet
//  - not inside a kill brick
//  - not within reach of a sweeper bar (which would kill you again on respawn)
// Usage: node --import ./tools/register.mjs tools/lint-spawns.mjs [levelId ...]
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, addEventListener() {} };
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };
globalThis.requestAnimationFrame = () => 0;

const { ObbyGame } = await import('../src/game.js');
const { LEVELS } = await import('../src/levels.js');

const HALF = 0.36;
const HEIGHT = 1.85;
const SPAWN_LIFT = 0.6; // the game respawns you this far above the checkpoint marker

function checkSpawn(g, x, y) {
  const issues = [];
  const feet = y; // marker height = where the feet end up
  let supported = false;
  for (const c of g.colliders) {
    const l = c.baseX - c.w / 2 - (c.moveX || 0);
    const r = c.baseX + c.w / 2 + (c.moveX || 0);
    const top = c.baseY + c.h / 2;
    if (c.type === 'hazard') {
      if (x + HALF > l && x - HALF < r && feet < top && feet + HEIGHT > c.baseY - c.h / 2) issues.push('inside a kill brick');
      continue;
    }
    // static support only: a respawn on a moving or vanishing platform is unreliable
    const ok = c.type !== 'moving' && c.type !== 'timed' && c.type !== 'crumble';
    if (ok && x + HALF > l + 0.04 && x - HALF < r - 0.04 && Math.abs(top - feet) <= SPAWN_LIFT + 0.2) supported = true;
  }
  if (!supported) issues.push('no solid ground under it: you would fall and respawn here again forever');

  for (const s of g.spinners) {
    const hitsHeight = feet < s.y + 0.25 && feet + HEIGHT > s.y - 0.25;
    if (hitsHeight && Math.abs(x - s.x) < s.radius + HALF) {
      issues.push(`inside the reach of a sweeper bar at x=${s.x} (radius ${s.radius}): it can hit you as you respawn`);
    }
  }
  return issues;
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LEVELS);
let total = 0;
for (const id of ids) {
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel(id);
  const lvl = LEVELS[id];
  const spawns = [{ label: 'start', x: lvl.spawn.x, y: null }];
  for (const cp of g.checkpointMeshes) spawns.push({ label: `checkpoint ${cp.id}`, x: cp.x, y: cp.y });
  let problems = 0;
  for (const s of spawns) {
    // the start spawn drops onto whatever is below it, so use that surface height
    let y = s.y;
    if (y === null) {
      y = Math.max(...g.colliders.filter((c) => c.type !== 'hazard' && Math.abs(c.baseX - s.x) < c.w / 2).map((c) => c.baseY + c.h / 2));
    }
    const issues = checkSpawn(g, s.x, y);
    if (issues.length) {
      problems++;
      console.log(`  ${id}: ${s.label} at (${s.x}, ${y}): ${issues.join('; ')}`);
    }
  }
  console.log(`${id}: ${spawns.length} respawn points checked, ${problems} problem${problems === 1 ? '' : 's'}`);
  total += problems;
}
if (total) {
  console.error(`\n${total} unsafe respawn point(s) found`);
  process.exit(1);
}
process.exit(0);
