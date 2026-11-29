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

const rand = (a, b) => a + Math.random() * (b - a);

function groundTop(g, x, maxTop) {
  let best = -Infinity;
  for (const c of g.colliders) {
    if (!c.solid || c.type === 'hazard') continue;
    if (x > c.x - c.w / 2 && x < c.x + c.w / 2) {
      const top = c.y + c.h / 2;
      if (top <= maxTop && top > best) best = top;
    }
  }
  return best;
}

function newParams() {
  return {
    sprint: Math.random() < 0.5,
    edgeLead: rand(-0.1, 0.5),
    hazLead: rand(0.6, 2.6),
    delay: rand(0, 4),
    useDJ: Math.random() < 0.8,
  };
}

function control(g, p, lifeTime) {
  const k = g.keys;
  if (lifeTime < p.delay) {
    k.ArrowRight = false;
    return;
  }
  // Wait (outside the danger zone) for a safe moment to cross sweeper bars.
  const ahead = g.spinners.filter((sp) => sp.x + sp.radius > g.px);
  if (ahead.length && g.onGround && lifeTime < p.delay + 8) {
    const zoneStart = Math.min(...ahead.map((sp) => sp.x - sp.radius - 0.5));
    if (g.px < zoneStart && zoneStart - g.px < 2.5) {
      let unsafe = false;
      for (let tt = 0; tt < 2.2 && !unsafe; tt += 0.05) {
        const ppx = g.px + (zoneStart - g.px < 0.4 ? 7 : 7) * tt;
        for (const sp of ahead) {
          if (ppx < sp.x - sp.radius - 0.5 || ppx > sp.x + sp.radius + 0.5) continue;
          if (Math.abs(Math.sin(sp.angle + sp.speed * tt)) < 0.3) unsafe = true;
        }
      }
      if (unsafe) {
        k.ArrowRight = false;
        return;
      }
    }
  }
  k.ArrowRight = true;
  if (p.sprint) {
    g.sprinting = true;
    g.sprintDir = 1;
  }
  if (k.Space && g.vy < 0) g.releaseKey('Space');

  const front = g.px + 0.36;
  if (g.onGround) {
    if (g.jumpBuffer > 0) return;
    let jump = false;
    if (groundTop(g, front + p.edgeLead, g.py + 0.6) < g.py - 0.6) jump = true;
    for (const c of g.colliders) {
      if (!c.solid) continue;
      const left = c.x - c.w / 2;
      const gap = left - front;
      if (gap < 0 || gap > p.hazLead + 0.4) continue;
      if (c.type === 'hazard' && gap < p.hazLead) jump = true;
      if (c.type !== 'hazard' && c.y - c.h / 2 < g.py + 1 && c.y + c.h / 2 > g.py + 0.6 && gap < 0.9) jump = true;
    }
    if (jump) {
      k.Space = true;
      g.jumpBuffer = 0.13;
    }
  } else if (p.useDJ && g.airJumps > 0 && g.vy < -1 && groundTop(g, front + 0.3, g.py + 0.3) < g.py - 2.5) {
    k.Space = true;
    g.jumpBuffer = 0.13;
  }
}

function playLevel(id, maxSeconds = 1200) {
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel(id);
  let params = newParams();
  let lifeTime = 0;
  let lastFalls = 0;
  const deaths = [];
  let maxX = 0;
  const lvl = LEVELS[id];
  const finishX = lvl.platforms.find((p) => p.type === 'finish').x;
  for (let t = 0; t < maxSeconds; t += PHYSICS_STEP) {
    control(g, params, lifeTime);
    g.update(PHYSICS_STEP);
    lifeTime += PHYSICS_STEP;
    maxX = Math.max(maxX, g.px);
    if (g.falls !== lastFalls) {
      lastFalls = g.falls;
      deaths.push(Math.round(g.lastDeathX ?? 0));
      if (process.env.DEBUG) console.log('death', g.lastDeathX.toFixed(1), 'sprint', params.sprint, 'lead', params.edgeLead.toFixed(2));
      params = newParams();
      lifeTime = 0;
    }
    if (g.finished) return { id, finished: true, time: t, falls: g.falls, deaths, finishX, maxX };
  }
  return { id, finished: false, time: maxSeconds, falls: g.falls, deaths, finishX, maxX };
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['classic'];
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
  console.log('  deaths by 5-unit column:', JSON.stringify(hist));
}
process.exit(0);
