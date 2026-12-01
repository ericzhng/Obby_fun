// Opaque-box headless simulation harness & level traversal controller for Obby Fun E2E tests.
// IMPORTANT: Stubs browser globals BEFORE dynamic import of src/ modules.
import assert from 'node:assert/strict';

const createStub = () =>
  new Proxy(function () {}, {
    get: (_t, k) => {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'length') return 0;
      return createStub();
    },
    apply: () => createStub(),
    set: () => true,
  });

const storageMap = new Map();

globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
  AudioContext: undefined,
};

globalThis.document = {
  createElement: () => ({
    getContext: () => createStub(),
    width: 0,
    height: 0,
    addEventListener() {},
    removeEventListener() {},
    classList: createStub(),
    style: {},
  }),
  getElementById: () => createStub(),
  querySelector: () => createStub(),
  querySelectorAll: () => [],
  addEventListener() {},
};

globalThis.requestAnimationFrame = () => 0;
globalThis.Image = class {};

globalThis.localStorage = {
  getItem: (k) => (storageMap.has(String(k)) ? storageMap.get(String(k)) : null),
  setItem: (k, v) => {
    storageMap.set(String(k), String(v));
  },
  removeItem: (k) => {
    storageMap.delete(String(k));
  },
  clear: () => {
    storageMap.clear();
  },
  key: (i) => [...storageMap.keys()][i] ?? null,
  get length() {
    return storageMap.size;
  },
};

// Dynamic imports AFTER globalThis stubs are installed
const settingsMod = await import('../../src/settings.js');
const gameMod = await import('../../src/game.js');
const levelsMod = await import('../../src/levels.js');
const characterMod = await import('../../src/character.js');
const constantsMod = await import('../../src/game/constants.js');

export const { settings, DEFAULTS, sanitizeSettings, saveSettings, resetSettings } = settingsMod;
export const { ObbyGame, PHYSICS_STEP } = gameMod;
export const { LEVELS } = levelsMod;
export const { ObbyCharacter, DEFAULT_CHARACTER } = characterMod;
export const constants = constantsMod;

export function getContractConstant(name) {
  const val = constants[name];
  assert.ok(
    typeof val === 'number' && Number.isFinite(val),
    `Contract missing: src/game/constants.js must export finite numeric constant ${name}`
  );
  return val;
}

export function getStorageMap() {
  return storageMap;
}

export async function resolveEvaluateMedal() {
  const candidates = [
    '../../src/game/ghost.js',
    '../../src/progress.js',
    '../../src/main.js',
  ];
  for (const path of candidates) {
    try {
      const mod = await import(path);
      if (typeof mod.evaluateMedal === 'function') {
        return mod.evaluateMedal;
      }
    } catch {
      // Module may not exist yet in pre-M3/M4 builds; try next candidate
    }
  }
  assert.fail(
    'Contract missing: evaluateMedal(time, medals) not exported by src/game/ghost.js, src/progress.js, or src/main.js'
  );
}

export function createTestGame(callbacks = {}) {
  const hudLog = [];
  const victoryLog = [];
  const bannerLog = [];
  const game = new ObbyGame(
    {},
    {
      onBanner(text, kind) {
        bannerLog.push({ text, kind });
        callbacks.onBanner?.(text, kind);
      },
      onPause(paused) {
        callbacks.onPause?.(paused);
      },
      onHudUpdate(info) {
        hudLog.push(info);
        callbacks.onHudUpdate?.(info);
      },
      onVictory(stats) {
        victoryLog.push(stats);
        callbacks.onVictory?.(stats);
      },
      onDamage() {
        callbacks.onDamage?.();
      },
      onClueFound(c) {
        callbacks.onClueFound?.(c);
      },
    }
  );
  game._e2eHudLog = hudLog;
  game._e2eVictoryLog = victoryLog;
  game._e2eBannerLog = bannerLog;
  return game;
}

export function releaseAllKeys(game) {
  for (const code of Object.keys(game.keys || {})) {
    if (game.keys[code]) game.releaseKey(code);
  }
}

export function resetTestEnv(game) {
  storageMap.clear();
  resetSettings();
  if (game) {
    releaseAllKeys(game);
    game.lastTap = { left: 0, right: 0 };
    game.sprinting = false;
    game.sprintDir = 0;
    game.touchRun = false;
    game.charConfig = null;
    if (game._e2eHudLog) game._e2eHudLog.length = 0;
    if (game._e2eVictoryLog) game._e2eVictoryLog.length = 0;
    if (game._e2eBannerLog) game._e2eBannerLog.length = 0;
  }
}

export async function withSyntheticLevel(game, id, def, fn) {
  LEVELS[id] = {
    id,
    name: id,
    difficulty: 'easy',
    skyTop: '#38bdf8',
    skyBottom: '#bae6fd',
    fogColor: '#bae6fd',
    voidY: -20,
    spawn: { x: 0, y: 1.0 },
    medals: { gold: 5, silver: 10, bronze: 20 },
    platforms: [],
    clues: [],
    coins: [],
    ...def,
  };
  try {
    game.loadLevel(id);
    if (game._e2eHudLog) game._e2eHudLog.length = 0;
    if (game._e2eVictoryLog) game._e2eVictoryLog.length = 0;
    if (game._e2eBannerLog) game._e2eBannerLog.length = 0;
    return await fn(game, LEVELS[id]);
  } finally {
    releaseAllKeys(game);
    delete LEVELS[id];
  }
}

export function holdKeys(game, codes) {
  for (const code of codes) {
    if (!game.keys[code]) game.pressKey(code);
  }
}

export function releaseKeys(game, codes) {
  for (const code of codes) {
    if (game.keys[code]) game.releaseKey(code);
  }
}

export function stepTicks(game, ticks, onTick) {
  for (let i = 0; i < ticks; i++) {
    game.update(PHYSICS_STEP);
    if (onTick) onTick(game, i);
  }
}

export function stepSeconds(game, seconds, onTick) {
  const ticks = Math.round(seconds / PHYSICS_STEP);
  stepTicks(game, ticks, onTick);
}

export function stepUntil(game, maxSeconds, predicate, onTick) {
  const maxTicks = Math.round(maxSeconds / PHYSICS_STEP);
  for (let i = 0; i < maxTicks; i++) {
    game.update(PHYSICS_STEP);
    if (onTick) onTick(i, game);
    if (predicate(game, i)) return true;
  }
  return false;
}

export function settleOnGround(game, maxSeconds = 1.5) {
  const ok = stepUntil(game, maxSeconds, (g) => g.onGround && !g.dead);
  assert.ok(ok, `Runner failed to land on ground within ${maxSeconds}s (px=${game.px}, py=${game.py})`);
}

export function assertFinitePhysics(game, label = '') {
  const prefix = label ? `${label}: ` : '';
  assert.ok(Number.isFinite(game.px), `${prefix}px is not finite: ${game.px}`);
  assert.ok(Number.isFinite(game.py), `${prefix}py is not finite: ${game.py}`);
  assert.ok(Number.isFinite(game.vx), `${prefix}vx is not finite: ${game.vx}`);
  assert.ok(Number.isFinite(game.vy), `${prefix}vy is not finite: ${game.vy}`);
}

export function collectGroupResources(group) {
  const resources = new Set();
  group.traverse((o) => {
    if (o.geometry) resources.add(o.geometry);
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => x && resources.add(x));
    else if (m) resources.add(m);
  });
  return resources;
}

// ============================================================================
// Opaque-Box Parkour-Aware Level Traversal Controller (for T4-01..T4-04)
// Uses ONLY LEVELS[id] geometry, game public state, and pressKey/releaseKey.
// ============================================================================

function groundTopAt(colliders, x, maxTop) {
  let best = -Infinity;
  for (const c of colliders) {
    if (!c.solid || c.type === 'hazard') continue;
    if (x > c.x - c.w / 2 && x < c.x + c.w / 2) {
      const top = c.y + c.h / 2;
      if (top <= maxTop && top > best) best = top;
    }
  }
  return best;
}

function predictBallisticLanding(game, holdDir, speed) {
  const dt = 0.04;
  const grav = Math.abs(constants.GRAVITY ?? -32);
  let x = game.px;
  let y = game.py;
  let vx = game.vx;
  let vy = game.vy;
  const target = holdDir * speed;
  const voidY = game.currentLevel?.voidY ?? -20;
  for (let i = 0; i < 45; i++) {
    vx += (target - vx) * Math.min(1, 32 * dt);
    vy -= grav * dt;
    const nx = x + vx * dt;
    const ny = y + vy * dt;
    if (vy <= 0) {
      let best = null;
      for (const c of game.colliders) {
        if (!c.solid) continue;
        if (nx + 0.3 > c.x - c.w / 2 + 0.04 && nx - 0.3 < c.x + c.w / 2 - 0.04) {
          const top = c.y + c.h / 2;
          if (y >= top - 0.1 && ny <= top && (!best || top > best.top)) {
            best = { c, top };
          }
        }
      }
      if (best) return { kind: best.c.type === 'hazard' ? 'hazard' : 'ok', x: nx, y: best.top };
    }
    x = nx;
    y = ny;
    if (y < voidY) return { kind: 'void', x, y };
  }
  return { kind: 'void', x, y };
}

function findWallTarget(game, lockedWall) {
  let best = null;
  for (const c of game.colliders) {
    if (!c.solid) continue;
    if (c.type !== 'walljump' && !(c.type === 'platform' && c.h >= 3.5 && c.w <= 2.2)) continue;
    const top = c.y + c.h / 2;
    const bottom = c.y - c.h / 2;
    const left = c.x - c.w / 2;
    const right = c.x + c.w / 2;
    if (right < game.px - 0.2) continue;
    const need = top - game.py;
    const locked = lockedWall === c;
    if (need < 0.5) continue;
    if (!locked && need < 1.2) continue;
    if (bottom > game.py + 3.5) continue;
    const d = left - game.px;
    if (d > 12) continue;
    if (!best || d < best.d) best = { c, d, left };
  }
  return best;
}

export function driveLevelToFinish(game, levelId, maxSeconds = 240) {
  game.loadLevel(levelId);
  const lvl = LEVELS[levelId];
  assert.ok(lvl, `Unknown level: ${levelId}`);

  const WALK = constants.WALK_SPEED ?? 7.0;
  const RUN = constants.RUN_SPEED ?? 12.2;
  const HALF = constants.PLAYER_HALF_W ?? 0.36;

  let t = 0;
  let maxX = -Infinity;
  let lastProgressT = 0;
  let lastFalls = 0;
  let lockedWall = null;
  let ladderState = null;
  const ladderDone = new Set();
  let grappleCooldown = 0;
  let wallRunReleaseCooldown = 0;
  let wantSprint = true;
  let lifeTime = 0;

  const setDir = (dir) => {
    if (dir > 0) {
      if (game.keys.ArrowLeft) game.releaseKey('ArrowLeft');
      if (!game.keys.ArrowRight) game.pressKey('ArrowRight');
    } else if (dir < 0) {
      if (game.keys.ArrowRight) game.releaseKey('ArrowRight');
      if (!game.keys.ArrowLeft) game.pressKey('ArrowLeft');
    } else {
      if (game.keys.ArrowLeft) game.releaseKey('ArrowLeft');
      if (game.keys.ArrowRight) game.releaseKey('ArrowRight');
    }
  };

  const tapJump = () => {
    if (game.keys.Space) game.releaseKey('Space');
    game.pressKey('Space');
  };

  const resetLife = () => {
    lifeTime = 0;
    maxX = -Infinity;
    lastProgressT = 0;
    lockedWall = null;
    ladderState = null;
    ladderDone.clear();
    grappleCooldown = 0;
    wallRunReleaseCooldown = 0;
    wantSprint = true;
    releaseAllKeys(game);
  };

  const maxTicks = Math.round(maxSeconds / PHYSICS_STEP);
  for (let tick = 0; tick < maxTicks; tick++) {
    t += PHYSICS_STEP;
    lifeTime += PHYSICS_STEP;
    if (grappleCooldown > 0) grappleCooldown -= PHYSICS_STEP;
    if (wallRunReleaseCooldown > 0) wallRunReleaseCooldown -= PHYSICS_STEP;

    if (game.falls !== lastFalls) {
      lastFalls = game.falls;
      resetLife();
    }

    if (game.dead) {
      releaseAllKeys(game);
      game.update(PHYSICS_STEP);
      continue;
    }

    if (game.px > maxX + 0.5) {
      maxX = game.px;
      lastProgressT = lifeTime;
    }

    // Recovery if stuck too long on a pocket/obstacle
    if (lifeTime - lastProgressT > 30) {
      game.pressKey('KeyR');
      game.releaseKey('KeyR');
      resetLife();
      game.update(PHYSICS_STEP);
      continue;
    }

    // Release edge-triggered keys cleanly
    if (game.keys.Space && game.vy < 0 && !game.activeWallRun) {
      game.releaseKey('Space');
    }
    if (game.keys.KeyE) game.releaseKey('KeyE');
    if (game.keys.ArrowUp) game.releaseKey('ArrowUp');

    // Only keep ArrowDown pressed if sliding under a low spinner or climbing down
    const lowSpinnerAhead = (game.spinners || []).some(
      (sp) =>
        sp.x + sp.radius > game.px - 0.5 &&
        sp.x - sp.radius - game.px < 2.6 &&
        sp.y - 0.25 > game.py + 0.92 &&
        sp.y - 0.25 < game.py + 1.88
    );
    if (game.keys.ArrowDown && !lowSpinnerAhead && !ladderState) {
      game.releaseKey('ArrowDown');
    }

    // 1. Active Parkour Traversals (M2/M3)
    if (game.activeZipline) {
      setDir(1);
      const z = game.activeZipline;
      const zEnd = Math.max(z.x1 ?? -Infinity, z.x2 ?? -Infinity);
      if (game.px >= zEnd - 1.2) {
        const wallAhead = findWallTarget(game, lockedWall);
        if (wallAhead && wallAhead.left - game.px < 5.5) tapJump();
      }
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    if (game.activeMonkeyBars) {
      setDir(1);
      const b = game.activeMonkeyBars;
      const barRight = b.x + (b.w || 6) / 2;
      if (game.px >= barRight - 0.65) tapJump();
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    if (game.activeWallRun) {
      setDir(1);
      if (!game.keys.Space) game.pressKey('Space');
      const p = game.activeWallRun;
      const panelRight = p.x + (p.w || 8) / 2;
      if (game.px >= panelRight - 0.9 || (game.wallRunTimer ?? 0) > 1.1) {
        game.releaseKey('Space');
        game.pressKey('Space');
        wallRunReleaseCooldown = 0.25;
      }
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    if (game.activeGrapple) {
      setDir(1);
      const gAnchor = game.activeGrapple;
      if (game.px > gAnchor.x + 0.5 && game.vx > 2.0) {
        game.pressKey('KeyE');
        grappleCooldown = 0.35;
      }
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    // 2. Ladder recovery if stuck in a lower pocket
    const stuckDur = lifeTime - lastProgressT;
    if (!ladderState && game.onGround && !game.onLadder && stuckDur > 10) {
      for (const L of game.ladders || []) {
        if (ladderDone.has(L)) continue;
        const top = L.y + L.h / 2;
        const bottom = L.y - L.h / 2;
        if (Math.abs(L.x - game.px) < 9 && bottom <= game.py + 1.0 && top > game.py + 3) {
          ladderState = { L, mode: 'up', entered: false, t0: lifeTime };
          break;
        }
      }
    }
    if (ladderState) {
      const { L } = ladderState;
      const top = L.y + L.h / 2;
      if (!game.onLadder) {
        if (ladderState.entered) {
          if (game.onGround) {
            ladderDone.add(L);
            ladderState = null;
            lastProgressT = lifeTime;
          } else {
            setDir(1);
          }
        } else {
          const dx = L.x - game.px;
          if (Math.abs(dx) > 0.6) setDir(Math.sign(dx));
          else {
            setDir(0);
            game.pressKey('ArrowUp');
          }
          if (lifeTime - ladderState.t0 > 18) ladderState = null;
        }
      } else {
        ladderState.entered = true;
        if (game.py < top + 0.3) game.pressKey('ArrowUp');
        else setDir(1);
      }
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    if (game.onGround) lockedWall = null;

    // 3. Spinner ducking or timing wait
    if (lowSpinnerAhead && game.onGround && !game.sliding) {
      setDir(1);
      if (!game.keys.ShiftLeft) game.pressKey('ShiftLeft');
      game.pressKey('ArrowDown');
      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    const highSpinnersAhead = (game.spinners || []).filter(
      (sp) => sp.x + sp.radius > game.px && !(sp.y - 0.25 > game.py + 0.92 && sp.y - 0.25 < game.py + 1.88)
    );
    let waitSpinner = false;
    if (highSpinnersAhead.length > 0 && game.onGround) {
      const zoneStart = Math.min(...highSpinnersAhead.map((sp) => sp.x - sp.radius - 0.5));
      if (game.px < zoneStart && zoneStart - game.px < 2.5) {
        for (let tt = 0; tt < 2.2; tt += 0.05) {
          const ppx = game.px + 7 * tt;
          for (const sp of highSpinnersAhead) {
            if (ppx < sp.x - sp.radius - 0.5 || ppx > sp.x + sp.radius + 0.5) continue;
            if (Math.abs(Math.sin(sp.angle + sp.speed * tt)) < 0.3) {
              waitSpinner = true;
              break;
            }
          }
          if (waitSpinner) break;
        }
      }
    }
    if (waitSpinner) {
      setDir(0);
      if (game.keys.ShiftLeft) game.releaseKey('ShiftLeft');
      game.update(PHYSICS_STEP);
      continue;
    }

    // 4. Default forward movement & Sprint
    setDir(1);
    if (wantSprint && game.onGround && !game.keys.ShiftLeft) {
      game.pressKey('ShiftLeft');
    }
    // Check if an upcoming walljump / tight platforming wants walk vs sprint
    const W = findWallTarget(game, lockedWall);
    const speed = game.boostTimer > 0 ? RUN * 1.35 : (game.sprinting ? RUN : WALK);

    // 5. Airborne control (wall-kicks, grapple, wallrun, air dash, double jump, air brake)
    if (!game.onGround) {
      // Grapple anchor check
      if (grappleCooldown <= 0 && game.wallSlideDir === 0) {
        for (const gr of game.grapples || []) {
          const dist = Math.hypot(gr.x - game.px, gr.y - (game.py + 0.9));
          if (dist < (gr.radius || 5.5) - 0.35 && game.px < gr.x + 0.6 && game.vy < 4) {
            game.pressKey('KeyE');
            break;
          }
        }
      }

      // Wallrun panel check
      if (wallRunReleaseCooldown <= 0) {
        for (const wr of game.wallRunPanels || []) {
          if (
            game.px >= wr.x - wr.w / 2 - 0.5 &&
            game.px <= wr.x + wr.w / 2 - 1.0 &&
            game.py + 0.9 >= wr.y - wr.h / 2 &&
            game.py <= wr.y + wr.h / 2
          ) {
            if (!game.keys.Space) game.pressKey('Space');
            break;
          }
        }
      }

      // Wall climb
      if (W && (lockedWall === W.c || W.left - game.px < 4.5)) {
        lockedWall = W.c;
        const dir = Math.sign(W.c.x - game.px) || 1;
        if (game.keys.ShiftLeft) game.releaseKey('ShiftLeft');
        setDir(dir);
        if (game.wallSlideDir !== 0 && game.vy < 1.5 && game.jumpBuffer <= 0) {
          tapJump();
        }
        game.update(PHYSICS_STEP);
        assertFinitePhysics(game, levelId);
        if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
        continue;
      }

      const holdPred = predictBallisticLanding(game, 1, speed);
      if (holdPred.kind !== 'ok') {
        if (game.airJumps > 0 && game.vy < 0) {
          tapJump();
        } else if (game.airDashAvailable && game.vy < -1.0 && game.vy > -10.0) {
          game.pressKey('KeyE');
        } else {
          const releasePred = predictBallisticLanding(game, 0, speed);
          if (releasePred.kind === 'ok') setDir(0);
        }
      }

      game.update(PHYSICS_STEP);
      assertFinitePhysics(game, levelId);
      if (game.finished) return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
      continue;
    }

    // 6. Grounded jump decisions
    const front = game.px + HALF;
    if (game.jumpBuffer <= 0) {
      if (W && W.left - front < 3.0 && W.c.y + W.c.h / 2 - game.py > 1.2) {
        lockedWall = W.c;
        if (game.keys.ShiftLeft) game.releaseKey('ShiftLeft');
        tapJump();
      } else {
        let doJump = groundTopAt(game.colliders, front + 0.15, game.py + 0.6) < game.py - 0.6;
        for (const c of game.colliders) {
          if (!c.solid || c.type === 'walljump') continue;
          if ((c.type === 'vaultbox' || c.type === 'springboard') && (game.sprinting || game.keys.ShiftLeft)) continue;
          const gap = c.x - c.w / 2 - front;
          if (gap < 0 || gap > 2.2) continue;
          if (c.type === 'hazard' && gap < 1.4) doJump = true;
          if (c.type !== 'hazard' && c.y - c.h / 2 < game.py + 1 && c.y + c.h / 2 > game.py + 0.6 && gap < 0.9) {
            doJump = true;
          }
        }
        if (doJump) tapJump();
      }
    }

    game.update(PHYSICS_STEP);
    assertFinitePhysics(game, levelId);
    if (game.finished) {
      return { finished: true, elapsed: game.elapsed, falls: game.falls, skips: game.skips };
    }
  }

  return {
    finished: game.finished,
    elapsed: game.elapsed,
    falls: game.falls,
    skips: game.skips,
    maxX,
    px: game.px,
    py: game.py,
  };
}
