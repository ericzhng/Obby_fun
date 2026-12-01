// Deterministic headless verification for Milestone M1 parkour movement & forgiving wall-kicks.
// Usage: node --import ./tools/register.mjs tools/parkour-m1-test.mjs
const stub = () =>
  new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()),
    apply: () => stub(),
    set: () => true,
  });

globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  devicePixelRatio: 1,
  addEventListener() {},
};
globalThis.document = {
  createElement: () => ({ getContext: () => stub() }),
};
globalThis.requestAnimationFrame = () => 0;
globalThis.localStorage = {
  getItem: () => null,
  setItem() {},
};

const assert = (cond, msg) => {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
};

const C = await import('../src/game/constants.js');
const { settings, DEFAULTS, sanitizeSettings } = await import('../src/settings.js');
const { ObbyGame } = await import('../src/game.js');

const STEP = C.PHYSICS_STEP;

function createGame() {
  const g = new ObbyGame({}, { onBanner() {}, onPause() {}, onHudUpdate() {} });
  g.loadLevel('easy');
  return g;
}

function setupSandbox(g, { colliders, spinners = [], djOrbs = [], spawn = { x: 0, y: 0 } }) {
  g.loadLevel('easy');
  g.colliders = colliders.map((c) => ({ solid: true, dx: 0, dy: 0, type: 'platform', ...c }));
  g.spinners = spinners.map((s) => ({
    angle: 0,
    speed: 0,
    group: { rotation: { y: 0 } },
    ...s,
  }));
  g.ladders = [];
  g.djOrbs = djOrbs.map((o) => ({
    cooldown: 0,
    core: { rotation: { x: 0, y: 0 } },
    group: { visible: true, position: { y: o.y } },
    ...o,
  }));
  g.checkpointMeshes = [];
  g.clueMeshes = [];
  g.coinMeshes = [];
  g.finishMesh = null;
  g.spawnPos = { ...spawn };
  g.px = spawn.x;
  g.py = spawn.y;
  g.vx = 0;
  g.vy = 0;
  g.facing = 1;
  g.onGround = false;
  g.onLadder = false;
  g.sprinting = false;
  g.sprintDir = 0;
  g.airJumps = 0;
  g.boostTimer = 0;
  g.falls = 0;
  g.dead = false;
  g.keys = {};
  g.resetParkourState(true);
}

function step(g, seconds) {
  const ticks = Math.round(seconds / STEP);
  for (let i = 0; i < ticks; i++) {
    g.update(STEP);
  }
}

// ============================================================================
// 1. Constants & Settings Validation
// ============================================================================
assert(C.WALK_SPEED === 7.0 && C.RUN_SPEED === 12.2 && C.PLAYER_HEIGHT === 1.85, 'existing constants unchanged');
assert(C.SLIDE_HEIGHT === 0.92 && C.SLIDE_DURATION === 0.55 && C.SLIDE_BURST_SPEED === 16.0, 'slide constants');
assert(C.VAULT_MIN_H === 0.56 && C.VAULT_MAX_H === 1.6 && C.VAULT_BOOST_SPEED === 15.2, 'vault constants');
assert(C.AIR_DASH_SPEED === 17.5 && C.AIR_DASH_DURATION === 0.16, 'air dash constants');
assert(C.ROLL_FALL_THRESHOLD === -14.0 && C.HEAVY_FALL_THRESHOLD === -18.5, 'roll/heavy fall constants');
assert(C.STD_WALL_SLIDE_MAX_FALL === -6.8 && C.WALL_COYOTE_TIME === 0.15, 'wall constants');
assert(C.WALL_RUN_MAX_TIME === 1.35 && C.WALL_RUN_SPEED === 13.5 && C.FLOW_DECAY_TIME === 2.8 && C.GHOST_SAMPLE_HZ === 20, 'M2/M3 shared constants');

assert(DEFAULTS.autoSprint === false, 'DEFAULTS.autoSprint should be false');
assert(sanitizeSettings({ autoSprint: true }).autoSprint === true, 'sanitizeSettings preserves boolean true');
assert(sanitizeSettings({ autoSprint: 'yes' }).autoSprint === false, 'sanitizeSettings falls back on non-boolean');
console.log('ok: 1. constants & settings validated');

const g = createGame();

// ============================================================================
// 2. Shift-to-Sprint, Auto-Sprint, Bot Compatibility & Momentum Preservation
// ============================================================================
{
  const savedAuto = settings.autoSprint;
  try {
    settings.autoSprint = false;
    setupSandbox(g, { colliders: [{ x: 20, y: -0.5, w: 60, h: 1 }] });
    step(g, 0.1);

    // Input predicates
    g.pressKey('ShiftLeft');
    g.pressKey('ArrowRight');
    assert(g.isShiftHeld() === true, 'isShiftHeld true');
    step(g, 0.45);
    assert(g.sprinting === true, 'Shift + Right activates sprint');
    assert(g.vx > 11.8 && g.vx <= 12.25, `Shift sprint reaches RUN_SPEED (got ${g.vx.toFixed(2)})`);

    // Releasing Shift drops back to WALK_SPEED
    g.releaseKey('ShiftLeft');
    assert(g.isShiftHeld() === false, 'isShiftHeld false after release');
    assert(g.sprinting === false, 'releasing Shift clears hold-sprint');
    step(g, 0.35);
    assert(g.vx < 7.6 && g.vx > 6.8, `releasing Shift settles to WALK_SPEED (got ${g.vx.toFixed(2)})`);
    g.releaseKey('ArrowRight');

    // Auto-Sprint toggle
    setupSandbox(g, { colliders: [{ x: 20, y: -0.5, w: 60, h: 1 }] });
    step(g, 0.05);
    settings.autoSprint = true;
    g.pressKey('ArrowRight');
    step(g, 0.45);
    assert(g.sprinting === true && g.vx > 11.8, `autoSprint sprints without Shift (got ${g.vx.toFixed(2)})`);
    g.releaseKey('ArrowRight');
    settings.autoSprint = false;

    // Double-tap sprint works and is preserved even if Shift is pressed & released
    setupSandbox(g, { colliders: [{ x: 20, y: -0.5, w: 60, h: 1 }] });
    step(g, 0.05);
    g.pressKey('ArrowRight');
    g.releaseKey('ArrowRight');
    g.pressKey('ArrowRight');
    step(g, 0.45);
    assert(g.sprinting === true && g.vx > 11.8, `double-tap sprint reaches RUN_SPEED (got ${g.vx.toFixed(2)})`);
    g.pressKey('ShiftLeft');
    g.releaseKey('ShiftLeft');
    assert(g.sprinting === true, 'releasing Shift does not cancel active double-tap sprint');
    g.releaseKey('ArrowRight');

    // Bot compatibility: direct g.sprinting = true without Shift is preserved
    g.vx = 0;
    g.keys.ArrowRight = true;
    g.sprinting = true;
    g.sprintDir = 1;
    step(g, 0.4);
    assert(g.sprinting === true && g.vx > 11.8, `bot direct sprinting preserved (got ${g.vx.toFixed(2)})`);
    g.keys.ArrowRight = false;

    // Momentum preservation across jumps & landings when holding direction
    setupSandbox(g, { colliders: [{ x: 20, y: -0.5, w: 60, h: 1 }] });
    step(g, 0.1);
    g.pressKey('ShiftLeft');
    g.pressKey('ArrowRight');
    g.vx = 16.0;
    g.pressKey('Space');
    step(g, 0.45); // mid-air
    assert(!g.onGround, 'runner should be airborne during jump');
    assert(g.vx > 13.5, `overspeed horizontal momentum preserved mid-air (got ${g.vx.toFixed(2)})`);
    // Holding Shift on ground before jumping must NOT trigger Air Dash
    assert(g.airDashTimer === 0 && g.airDashAvailable === true, 'held Shift before jump did not trigger Air Dash');
    // Step until landing
    let landed = false;
    for (let i = 0; i < 120; i++) {
      g.update(STEP);
      if (g.onGround) {
        landed = true;
        break;
      }
    }
    assert(landed, 'runner should land');
    assert(g.vx > 12.6, `overspeed momentum preserved across landing (got ${g.vx.toFixed(2)})`);
    g.releaseKey('Space');
    g.releaseKey('ArrowRight');
    g.releaseKey('ShiftLeft');
  } finally {
    settings.autoSprint = savedAuto;
  }
}
console.log('ok: 2. Shift/Auto-Sprint, bot compatibility & momentum preservation');

// ============================================================================
// 3. Ledge Vault / Mantle, Headroom Check & Vault-Jump Speed Burst
// ============================================================================
{
  // Clean ledge vault (top = 1.2 -> top - py = 1.2 in (0.56, 1.6])
  setupSandbox(g, {
    colliders: [
      { x: 0, y: -0.5, w: 20, h: 1 },
      { x: 6, y: 0.6, w: 4, h: 1.2 }, // left=4, top=1.2
    ],
    spawn: { x: 1.5, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ShiftLeft');
  g.pressKey('ArrowRight');
  g.vx = 10.5;
  let vaulted = false;
  for (let i = 0; i < 60; i++) {
    g.update(STEP);
    if (g.vaulting) {
      vaulted = true;
      break;
    }
  }
  assert(vaulted, 'runner should trigger Ledge Vault on top - py = 1.2');
  assert(Math.abs(g.py - 1.2) < 0.01 && g.onGround, `vault places runner on ledge top=1.2 (got py=${g.py})`);
  assert(g.vx >= 9.0, `vault must not stall vx (got ${g.vx.toFixed(2)})`);
  assert(g.vaultJumpWindow > 0, 'vaultJumpWindow should be active');

  // Vault-Jump grants VAULT_BOOST_SPEED
  g.pressKey('Space');
  g.update(STEP);
  assert(g.vy > 10, `vault-jump launches upward (vy=${g.vy.toFixed(2)})`);
  assert(g.vx >= C.VAULT_BOOST_SPEED - 0.1, `vault-jump grants boost >= ${C.VAULT_BOOST_SPEED} (got ${g.vx.toFixed(2)})`);
  g.releaseKey('Space');
  g.releaseKey('ArrowRight');
  g.releaseKey('ShiftLeft');

  // Blocked headroom prevents vault (clearance = 1.3 < 1.85)
  setupSandbox(g, {
    colliders: [
      { x: 0, y: -0.5, w: 20, h: 1 },
      { x: 6, y: 0.6, w: 4, h: 1.2 }, // top=1.2
      { x: 6, y: 3.0, w: 4, h: 1.0 }, // bottom=2.5 -> clearance=1.3 < 1.85
    ],
    spawn: { x: 2.5, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ArrowRight');
  step(g, 0.4);
  assert(g.py < 0.5 && !g.vaulting, `vault blocked when headroom < PLAYER_HEIGHT (got py=${g.py})`);
  g.releaseKey('ArrowRight');

  // Wall taller than VAULT_MAX_H (top = 2.0 > 1.6) does NOT vault
  setupSandbox(g, {
    colliders: [
      { x: 0, y: -0.5, w: 20, h: 1 },
      { x: 6, y: 1.0, w: 4, h: 2.0 }, // top=2.0
    ],
    spawn: { x: 2.5, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ArrowRight');
  step(g, 0.4);
  assert(g.py < 0.5 && !g.vaulting, `wall > VAULT_MAX_H must not vault (got py=${g.py})`);
  g.releaseKey('ArrowRight');
}
console.log('ok: 3. Ledge Vault, headroom check & Vault-Jump burst');

// ============================================================================
// 4. Ground Slide, Headroom Retention, Spinner Duck & Slide-Jump
// ============================================================================
{
  // Slide burst, reduced height, particle emission, tunnel headroom retention, auto-stand
  setupSandbox(g, {
    colliders: [
      { x: 10, y: -0.5, w: 30, h: 1 },
      { x: 7, y: 1.7, w: 8, h: 1.0 }, // tunnel x=3..11, bottom=1.2
    ],
    spawn: { x: -2, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ShiftLeft');
  g.pressKey('ArrowRight');
  step(g, 0.35);
  g.pressKey('ArrowDown');
  g.update(STEP);
  assert(g.sliding === true, 'ArrowDown while running initiates Ground Slide');
  assert(g.getPlayerHeight() === C.SLIDE_HEIGHT, `sliding hitbox height should be ${C.SLIDE_HEIGHT}`);
  assert(g.vx >= C.SLIDE_BURST_SPEED - 0.2, `slide applies forward burst (got ${g.vx.toFixed(2)})`);
  assert(g.particles.length > 0, 'slide emits dust/spark particles');
  g.releaseKey('ArrowDown');

  // Slide into and past SLIDE_DURATION inside low tunnel (x=3..11)
  step(g, 0.56); // total > 0.55s; runner should still be inside tunnel
  assert(g.px > 3 && g.px < 11, `runner expected inside tunnel (got px=${g.px.toFixed(2)})`);
  assert(g.sliding === true, 'slide persists under low ceiling past SLIDE_DURATION');
  // Jumping inside low tunnel should not clip through ceiling
  g.pressKey('Space');
  g.update(STEP);
  assert(g.sliding === true && g.vy === 0, 'cannot stand/jump inside low tunnel');
  g.releaseKey('Space');

  // Exit tunnel -> auto-stands
  step(g, 0.9);
  assert(g.px > 11.4, `runner should have exited tunnel (got px=${g.px.toFixed(2)})`);
  assert(g.sliding === false && g.getPlayerHeight() === C.PLAYER_HEIGHT, 'runner stands up after clearing tunnel');
  g.releaseKey('ArrowRight');
  g.releaseKey('ShiftLeft');

  // Chest-height stationary spinner: kills standing runner, cleared by sliding runner
  setupSandbox(g, {
    colliders: [{ x: 5, y: -0.5, w: 20, h: 1 }],
    spinners: [{ x: 5, y: 1.35, radius: 2.0, speed: 0 }],
    spawn: { x: 1, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ArrowRight');
  step(g, 0.9);
  assert(g.falls === 1, `standing runner should hit chest-height spinner (falls=${g.falls})`);
  g.releaseKey('ArrowRight');

  setupSandbox(g, {
    colliders: [{ x: 5, y: -0.5, w: 20, h: 1 }],
    spinners: [{ x: 5, y: 1.35, radius: 2.0, speed: 0 }],
    spawn: { x: 0, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ShiftLeft');
  g.pressKey('ArrowRight');
  step(g, 0.15); // px ~ 1.1, well before spinner minX=3.0
  g.pressKey('ArrowDown');
  step(g, 0.5); // slides past x=3..7
  assert(g.falls === 0 && g.px > 7.2, `sliding runner ducks under spinner (px=${g.px.toFixed(2)}, falls=${g.falls})`);
  g.releaseKey('ArrowDown');
  g.releaseKey('ArrowRight');
  g.releaseKey('ShiftLeft');

  // Slide-Jump into long leap
  setupSandbox(g, { colliders: [{ x: 15, y: -0.5, w: 40, h: 1 }], spawn: { x: 0, y: 0 } });
  step(g, 0.05);
  g.pressKey('ShiftLeft');
  g.pressKey('ArrowRight');
  step(g, 0.35);
  g.pressKey('ArrowDown');
  g.update(STEP);
  g.releaseKey('ArrowDown');
  const leapStartX = g.px;
  g.pressKey('Space');
  g.update(STEP);
  assert(g.sliding === false && g.vy > 10 && g.vx >= 15.0, `slide-jump launches fast (vx=${g.vx.toFixed(2)}, vy=${g.vy.toFixed(2)})`);
  step(g, 0.95);
  const leapDist = g.px - leapStartX;
  assert(leapDist > 12.0, `slide-jump covers long horizontal distance (dist=${leapDist.toFixed(2)})`);
  g.releaseKey('Space');
  g.releaseKey('ArrowRight');
  g.releaseKey('ShiftLeft');
}
console.log('ok: 4. Ground Slide, headroom, spinner ducking & Slide-Jump');

// ============================================================================
// 5. Air Dash (KeyE/KeyC + fresh Shift in air), 1-Charge Limit & Refreshes
// ============================================================================
{
  setupSandbox(g, {
    colliders: [{ x: 10, y: -0.5, w: 30, h: 1 }],
    djOrbs: [{ x: 14, y: 3.5 }],
    spawn: { x: 0, y: 0 },
  });
  step(g, 0.05);
  g.pressKey('ArrowRight');
  g.pressKey('Space');
  step(g, 0.2); // airborne, coyoteTimer expired
  g.releaseKey('Space');

  // Air Dash via KeyE
  g.pressKey('KeyE');
  g.update(STEP);
  assert(g.airDashing === true && g.airDashTimer > 0, 'KeyE triggers Air Dash in air');
  assert(Math.abs(g.vx - C.AIR_DASH_SPEED) < 0.01 && g.vy === 0, `Air Dash sets vx=${C.AIR_DASH_SPEED}, vy=0`);
  assert(g.airDashAvailable === false, 'Air Dash consumes 1 airborne charge');
  g.releaseKey('KeyE');

  // Second Air Dash in same airborne phase is rejected
  step(g, 0.2);
  assert(g.airDashing === false, 'Air Dash ends after AIR_DASH_DURATION');
  g.pressKey('KeyC');
  g.update(STEP);
  assert(g.airDashing === false && g.airDashTimer === 0, 'second Air Dash in same jump rejected');
  g.releaseKey('KeyC');

  // Land -> refreshes airDashAvailable
  step(g, 0.8);
  assert(g.onGround && g.airDashAvailable === true, 'landing refreshes airDashAvailable');

  // Fresh ShiftLeft while airborne triggers Air Dash
  g.pressKey('Space');
  step(g, 0.2);
  g.releaseKey('Space');
  g.pressKey('ShiftLeft');
  g.update(STEP);
  assert(g.airDashing === true && g.vx >= C.AIR_DASH_SPEED - 0.01, 'fresh Shift in air triggers Air Dash');
  g.releaseKey('ShiftLeft');
  g.releaseKey('ArrowRight');

  // djump orb refreshes airDashAvailable
  setupSandbox(g, {
    colliders: [{ x: 0, y: -0.5, w: 10, h: 1 }],
    djOrbs: [{ x: 0, y: 3.5 }],
    spawn: { x: 0, y: 3.0 },
  });
  g.airDashAvailable = false;
  g.update(STEP);
  assert(g.airJumps === 1 && g.airDashAvailable === true, 'djump orb refreshes both airJumps and airDashAvailable');
}
console.log('ok: 5. Air Dash, 1-charge limit, fresh Shift & refreshes');

// ============================================================================
// 6. Precision Landing Roll vs Unrolled Heavy Landing Stun
// ============================================================================
{
  // Unrolled heavy fall (y=8 -> y=0 gives preVy ~ -22.6 <= -18.5)
  setupSandbox(g, { colliders: [{ x: 0, y: -0.5, w: 20, h: 1 }], spawn: { x: 0, y: 8.0 } });
  g.vx = 10.0;
  let landed = false;
  for (let i = 0; i < 150; i++) {
    g.update(STEP);
    if (g.onGround) {
      landed = true;
      break;
    }
  }
  assert(landed, 'heavy fall should land');
  assert(g.preVy <= C.HEAVY_FALL_THRESHOLD, `expected preVy <= ${C.HEAVY_FALL_THRESHOLD} (got ${g.preVy.toFixed(2)})`);
  assert(g.heavyLandingStun > 0 && !g.rolling && !g.rollJustLanded, 'unrolled heavy fall applies heavyLandingStun');
  assert(g.vx < 3.0, `unrolled heavy fall damps vx (got ${g.vx.toFixed(2)})`);

  // Precision Landing Roll (press ArrowDown right before landing)
  setupSandbox(g, { colliders: [{ x: 5, y: -0.5, w: 30, h: 1 }], spawn: { x: 0, y: 8.0 } });
  g.pressKey('ArrowRight');
  let rolledTick = false;
  for (let i = 0; i < 150; i++) {
    if (g.py < 1.8 && !g.keys['ArrowDown']) g.pressKey('ArrowDown');
    g.update(STEP);
    if (g.onGround) {
      rolledTick = true;
      break;
    }
  }
  assert(rolledTick, 'precision roll fall should land');
  assert(g.rolling === true && g.rollJustLanded === true, 'Precision Landing Roll activates rolling & rollJustLanded');
  assert(g.heavyLandingStun === 0, 'Precision Landing Roll cancels heavyLandingStun');
  assert(g.vx > C.RUN_SPEED, `Landing Roll converts fall speed to forward burst > RUN_SPEED (got ${g.vx.toFixed(2)})`);
  // On next tick, rollJustLanded clears and squash is 0 while rolling
  g.update(STEP);
  assert(g.rollJustLanded === false && g.squash === 0, 'next tick clears rollJustLanded and keeps squash === 0');
  g.releaseKey('ArrowDown');
  g.releaseKey('ArrowRight');
}
console.log('ok: 6. Precision Landing Roll vs Heavy Landing Stun');

// ============================================================================
// 7. Standard & walljump Wall-Kicks, WALL_COYOTE_TIME & Jump Priority
// ============================================================================
{
  // Standard vertical wall vs walljump vertical wall
  setupSandbox(g, {
    colliders: [
      { x: 0, y: -0.5, w: 10, h: 1 },
      { x: 3.5, y: 6.0, w: 1.0, h: 12.0, type: 'platform' }, // left = 3.0
    ],
    spawn: { x: 2.5, y: 8.0 },
  });
  g.pressKey('ArrowRight');
  step(g, 0.45);
  assert(g.wallSlideDir === 1 && g.wallSlideType === 'standard', `standard wall slide active (dir=${g.wallSlideDir}, type=${g.wallSlideType})`);
  assert(g.vy >= C.STD_WALL_SLIDE_MAX_FALL - 0.05, `standard wall slide cap >= ${C.STD_WALL_SLIDE_MAX_FALL} (got ${g.vy.toFixed(2)})`);

  // Wall-coyote window: release ArrowRight for 0.08s (< 0.15s), then jump
  g.releaseKey('ArrowRight');
  step(g, 0.08);
  assert(g.wallSlideDir === 0 && g.wallCoyoteTimer > 0, 'wallCoyoteTimer active 0.08s after releasing wall');
  // Priority check: even with airJumps === 1, wall-coyote kick takes priority over air jump
  g.airJumps = 1;
  g.pressKey('Space');
  g.update(STEP);
  assert(g.vx <= -C.WALL_JUMP_VX + 0.1 && g.vy >= C.WALL_JUMP_VY - 0.3, `wall-coyote kick succeeds (vx=${g.vx.toFixed(2)}, vy=${g.vy.toFixed(2)})`);
  assert(g.wallCoyoteTimer === 0, 'wallCoyoteTimer cleared on wall-kick');
  assert(g.airJumps === 1, 'wall-coyote kick takes priority over airJumps');
  assert(g.airDashAvailable === true, 'wall-kick refreshes airDashAvailable');
  g.releaseKey('Space');

  // Wall-coyote expiry (> 0.15s)
  setupSandbox(g, {
    colliders: [
      { x: 0, y: -0.5, w: 10, h: 1 },
      { x: 3.5, y: 6.0, w: 1.0, h: 12.0, type: 'walljump' },
    ],
    spawn: { x: 2.5, y: 8.0 },
  });
  g.pressKey('ArrowRight');
  step(g, 0.45);
  assert(g.wallSlideType === 'walljump', 'walljump block sets wallSlideType=walljump');
  assert(g.vy >= C.WALL_SLIDE_MAX_FALL - 0.05, `walljump high-grip cap >= ${C.WALL_SLIDE_MAX_FALL} (got ${g.vy.toFixed(2)})`);
  g.releaseKey('ArrowRight');
  step(g, 0.2); // > WALL_COYOTE_TIME (0.15s)
  assert(g.wallCoyoteTimer === 0, 'wallCoyoteTimer expires after 0.20s');
  g.pressKey('Space');
  g.update(STEP);
  assert(g.vx > -1.0, 'expired wall-coyote must not wall-kick');
  g.releaseKey('Space');
}
console.log('ok: 7. Standard/walljump wall-kicks, wall-coyote & jump priority');

// ============================================================================
// 8. Reset Safety (KeyR, Death Respawn, Pause, & loadLevel Buffer Preservation)
// ============================================================================
{
  setupSandbox(g, { colliders: [{ x: 0, y: -0.5, w: 20, h: 1 }], spawn: { x: 0, y: 0 } });
  g.sliding = true;
  g.rolling = true;
  g.heavyLandingStun = 0.2;
  g.airDashAvailable = false;
  g.dashBuffer = 0.1;
  g.pressKey('KeyR');
  assert(!g.sliding && !g.rolling && g.heavyLandingStun === 0 && g.airDashAvailable === true && g.dashBuffer === 0, 'KeyR resets parkour state & buffers');

  // Death ignores buffered inputs and resets state on respawn
  g.sliding = true;
  g.airDashAvailable = false;
  g.respawn(false);
  assert(g.dead === true, 'respawn(false) enters dead state');
  g.pressKey('KeyE');
  assert(g.dashBuffer === 0, 'pressKey while dead does not buffer dash');
  step(g, settings.deathBeat + 0.1);
  assert(g.dead === false && !g.sliding && g.airDashAvailable === true, 'post-death respawn resets parkour state');

  // Pause clears keys & buffers
  g.pressKey('ShiftLeft');
  g.pressKey('KeyE');
  g.setPaused(true);
  assert(!g.isShiftHeld() && g.dashBuffer === 0, 'setPaused(true) clears keys & buffers');
  g.setPaused(false);

  // loadLevel preserves caller-buffered inputs on tick 1
  g.loadLevel('easy');
  g.pressKey('ArrowDown');
  g.pressKey('KeyE');
  assert(g.slideBuffer > 0 && g.dashBuffer > 0, 'buffers set after loadLevel');
  g.update(STEP);
  assert(g.slideBuffer > 0 && g.airDashing === true, 'loadLevel reset detection preserves caller-buffered inputs on tick 1');
  g.releaseKey('ArrowDown');
  g.releaseKey('KeyE');
}
console.log('ok: 8. Reset safety (KeyR, death, pause, loadLevel)');

console.log('ALL M1 PARKOUR TESTS PASSED');
process.exit(0);
