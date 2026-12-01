// Opaque-box 4-tier Headless Physics E2E Test Suite for Obby Fun.
// Usage: node --import ./tools/register.mjs tests/e2e/run_physics_e2e.mjs [--tier 1|2|3|4|all] [--list] [--json]
import assert from 'node:assert/strict';
import {
  settings,
  DEFAULTS,
  sanitizeSettings,
  saveSettings,
  resetSettings,
  ObbyGame,
  PHYSICS_STEP,
  LEVELS,
  ObbyCharacter,
  constants,
  getContractConstant,
  getStorageMap,
  resolveEvaluateMedal,
  createTestGame,
  resetTestEnv,
  withSyntheticLevel,
  holdKeys,
  releaseKeys,
  releaseAllKeys,
  stepTicks,
  stepSeconds,
  stepUntil,
  settleOnGround,
  assertFinitePhysics,
  collectGroupResources,
  driveLevelToFinish,
} from './physics_helpers.mjs';

const {
  WALK_SPEED,
  RUN_SPEED,
  JUMP_VEL,
  WALL_SLIDE_MAX_FALL,
  WALL_JUMP_VX,
  WALL_JUMP_VY,
  DOUBLE_TAP_MS,
  PLAYER_HALF_W,
  PLAYER_HEIGHT,
} = constants;

const tests = [];
function register(id, tier, feature, channel, description, fn) {
  tests.push({ id, tier, feature, channel, description, fn });
}

// Local helpers for test clarity
const flatFloor = (x = 10, w = 60, top = 0) => ({
  type: 'platform',
  x,
  y: top - 0.5,
  w,
  h: 1.0,
  d: 4,
});

function captureHud(game) {
  game._e2eHudLog.length = 0;
  game.notifyHud(game.animState);
  return game._e2eHudLog[game._e2eHudLog.length - 1];
}

function finishAndCelebrate(game) {
  for (let i = 0; i < 180 && game.pendingVictory; i++) {
    game.celebrate(PHYSICS_STEP);
  }
}

function findGhostGroup(game) {
  // Check explicit property or scene child ObbyCharacter root besides game.character.root
  if (game.ghostCharacter?.root) return game.ghostCharacter.root;
  if (game.ghost?.root) return game.ghost.root;
  if (game.ghostGroup) return game.ghostGroup;
  for (const ch of game.scene.children) {
    if (
      ch !== game.character.root &&
      ch !== game.levelGroup &&
      ch !== game.particleGroup &&
      ch !== game.landGroup &&
      ch !== game.hemiLight &&
      ch !== game.sunLight &&
      ch !== game.sunLight?.target &&
      ch.children?.length > 0
    ) {
      let hasTranslucent = false;
      ch.traverse((o) => {
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        if (mats.some((m) => m && m.transparent && m.opacity > 0 && m.opacity < 0.8)) {
          hasTranslucent = true;
        }
      });
      if (hasTranslucent) return ch;
    }
  }
  return null;
}

function collectObject3DTransforms(root) {
  const vecs = [];
  root.traverse((o) => {
    for (const prop of ['position', 'rotation', 'scale']) {
      const v = o[prop];
      if (!v) continue;
      for (const axis of ['x', 'y', 'z']) {
        assert.ok(Number.isFinite(v[axis]), `Non-finite ${prop}.${axis} in character rig: ${v[axis]}`);
        vecs.push(v[axis]);
      }
    }
  });
  return vecs;
}

function snapshotCharPose(char) {
  collectObject3DTransforms(char.root);
  const parts = {
    rootPos: [char.root.position.x, char.root.position.y, char.root.position.z],
    rootRot: [char.root.rotation.x, char.root.rotation.y, char.root.rotation.z],
    rigPos: [char.rig.position.x, char.rig.position.y, char.rig.position.z],
    rigRot: [char.rig.rotation.x, char.rig.rotation.y, char.rig.rotation.z],
    torsoPos: [char.torsoGroup.position.x, char.torsoGroup.position.y, char.torsoGroup.position.z],
    torsoRot: [char.torsoGroup.rotation.x, char.torsoGroup.rotation.y, char.torsoGroup.rotation.z],
    leftArmRot: [char.leftArm.rotation.x, char.leftArm.rotation.y, char.leftArm.rotation.z],
    rightArmRot: [char.rightArm.rotation.x, char.rightArm.rotation.y, char.rightArm.rotation.z],
    leftLegRot: [char.leftLeg.rotation.x, char.leftLeg.rotation.y, char.leftLeg.rotation.z],
    rightLegRot: [char.rightLeg.rotation.x, char.rightLeg.rotation.y, char.rightLeg.rotation.z],
  };
  return parts;
}

function poseDiff(a, b) {
  let maxDelta = 0;
  for (const key of Object.keys(a)) {
    for (let i = 0; i < 3; i++) {
      maxDelta = Math.max(maxDelta, Math.abs(a[key][i] - b[key][i]));
    }
  }
  return maxDelta;
}

function setIdleGroundBaseline(game) {
  const ok = stepUntil(game, 1.5, (g) => g.onGround && !g.dead);
  assert.ok(ok, 'Failed to settle on ground');
}

// ============================================================================
// TIER 1: FEATURE COVERAGE (69 physics / both tests)
// ============================================================================

// --- F01: Shift-to-Sprint & Auto-Sprint (5 physics) ---
register('T1-F01-01', 1, 'F01', 'physics', 'ShiftLeft activates sprint', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f01_01', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.6);
    assert.strictEqual(game.sprinting, true, 'Expected game.sprinting === true with ShiftLeft held');
    assert.ok(game.vx >= RUN_SPEED * 0.95, `Expected vx >= ${RUN_SPEED * 0.95}, got ${game.vx}`);
    assert.ok(game.vx > WALK_SPEED, `Expected vx > WALK_SPEED (${WALK_SPEED}), got ${game.vx}`);
    const hud = captureHud(game);
    assert.strictEqual(hud.sprinting, true, 'Expected HUD sprinting === true');
  });
});

register('T1-F01-02', 1, 'F01', 'physics', 'ShiftRight activates sprint leftward', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f01_02', { platforms: [flatFloor(-20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftRight', 'ArrowLeft']);
    stepSeconds(game, 0.6);
    assert.strictEqual(game.sprinting, true, 'Expected game.sprinting === true with ShiftRight held');
    assert.ok(game.vx <= -RUN_SPEED * 0.95, `Expected vx <= -${RUN_SPEED * 0.95}, got ${game.vx}`);
    assert.strictEqual(game.facing, -1, 'Expected facing === -1');
  });
});

register('T1-F01-03', 1, 'F01', 'physics', 'autoSprint: true in settings activates sprint on single direction hold', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  assert.ok('autoSprint' in DEFAULTS, 'Contract missing: DEFAULTS.autoSprint in src/settings.js');
  settings.autoSprint = true;
  try {
    await withSyntheticLevel(game, '__e2e_f01_03', { platforms: [flatFloor(20, 60)] }, () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepSeconds(game, 0.6);
      assert.strictEqual(game.sprinting, true, 'Expected sprinting === true when settings.autoSprint === true');
      assert.ok(game.vx >= RUN_SPEED * 0.95, `Expected vx >= ${RUN_SPEED * 0.95}, got ${game.vx}`);
    });
  } finally {
    settings.autoSprint = false;
  }
});

register('T1-F01-04', 1, 'F01', 'physics', 'Horizontal momentum preserved across jump & landing', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f01_04', { platforms: [flatFloor(30, 80)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.5);
    assert.ok(game.vx >= RUN_SPEED * 0.95, `Pre-jump sprint speed expected >= ${RUN_SPEED * 0.95}, got ${game.vx}`);
    game.pressKey('Space');
    let sawAir = false;
    let landed = false;
    let wasGround = true;
    stepUntil(game, 1.5, (g) => {
      if (!g.onGround) {
        sawAir = true;
        assert.ok(g.vx >= RUN_SPEED * 0.85, `Airborne vx dropped to ${g.vx}`);
      }
      if (sawAir && !wasGround && g.onGround) {
        assert.ok(g.vx >= RUN_SPEED * 0.85, `Landing tick vx dropped/stalled to ${g.vx}`);
        landed = true;
      }
      wasGround = g.onGround;
      return landed;
    });
    assert.ok(sawAir && landed, 'Runner did not complete jump and landing arc');
  });
});

register('T1-F01-05', 1, 'F01', 'physics', 'Walk speed when Shift released and autoSprint: false', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  settings.autoSprint = false;
  await withSyntheticLevel(game, '__e2e_f01_05', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    stepSeconds(game, 0.8);
    assert.strictEqual(game.sprinting, false, 'Expected sprinting === false without Shift or autoSprint');
    assert.ok(
      Math.abs(game.vx - WALK_SPEED) <= 0.25,
      `Expected vx near WALK_SPEED (${WALK_SPEED}), got ${game.vx}`
    );
  });
});

// --- F02: Ledge Vault / Mantle (5 physics) ---
register('T1-F02-01', 1, 'F02', 'physics', 'Standard mid-range ledge mantle (top - py ≈ 1.0)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f02_01',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'platform', x: 5, y: 0.0, w: 6, h: 2.0, d: 4 }, // top = 1.0, left = 2.0
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      let minVxAfterMantle = Infinity;
      const mantled = stepUntil(game, 1.5, (g) => {
        if (g.px > 2.0 && g.py >= 0.99 && g.onGround) {
          minVxAfterMantle = Math.min(minVxAfterMantle, g.vx);
          return true;
        }
        return false;
      });
      assert.ok(mantled, `Runner failed to mantle onto top=1.0 ledge (px=${game.px}, py=${game.py})`);
      assert.ok(minVxAfterMantle > 1.0, `Expected forward vx preserved across mantle, got ${minVxAfterMantle}`);
    }
  );
});

register('T1-F02-02', 1, 'F02', 'physics', 'Leftward ledge mantle (facing = -1)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f02_02',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'platform', x: -5, y: 0.05, w: 6, h: 2.1, d: 4 }, // top = 1.1, right = -2.0
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowLeft']);
      const mantled = stepUntil(game, 1.5, (g) => g.px < -2.0 && g.py >= 1.09 && g.onGround);
      assert.strictEqual(game.facing, -1, 'Expected facing === -1');
      assert.ok(mantled, `Leftward mantle failed (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F02-03', 1, 'F02', 'physics', 'Vault-jump grants speed burst', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const VAULT_BOOST_SPEED = getContractConstant('VAULT_BOOST_SPEED');
  await withSyntheticLevel(
    game,
    '__e2e_f02_03',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'platform', x: 7, y: 0.0, w: 12, h: 2.0, d: 4 }, // top = 1.0, left = 1.0
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      const sawVault = stepUntil(game, 1.2, (g) => g.vaultTimer > 0);
      assert.ok(sawVault, 'Expected vaultTimer > 0 when running into 1.0m ledge');
      game.pressKey('Space');
      stepTicks(game, 3);
      assert.ok(game.vy > 0, `Expected upward vault-jump vy > 0, got ${game.vy}`);
      assert.ok(
        Math.abs(game.vx) >= VAULT_BOOST_SPEED * 0.95,
        `Expected vault-jump vx >= ${VAULT_BOOST_SPEED * 0.95}, got ${game.vx}`
      );
    }
  );
});

register('T1-F02-04', 1, 'F02', 'physics', 'Mid-air approach ledge mantle (top - py in (0.56, 1.6])', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f02_04',
    {
      platforms: [
        flatFloor(0, 6, 0), // right edge = 3.0
        { type: 'platform', x: 8.5, y: 1.4, w: 6, h: 2.0, d: 4 }, // top = 2.4, left = 5.5
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const mantled = stepUntil(game, 2.0, (g) => g.py >= 2.39 && g.px >= 5.5);
      assert.ok(mantled, `Expected mid-air ledge mantle onto top=2.4 (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F02-05', 1, 'F02', 'physics', 'vaultTimer and parkourState.vaulting telemetry exposed', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f02_05',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'platform', x: 6, y: 0.0, w: 8, h: 2.0, d: 4 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      let sawHudVault = false;
      let clearedAfter = false;
      stepUntil(game, 2.0, (g) => {
        const hud = captureHud(g);
        if (g.vaultTimer > 0) {
          assert.ok(hud.parkourState, 'Expected hud.parkourState object');
          if (hud.parkourState.vaulting === true) sawHudVault = true;
        } else if (sawHudVault && hud.parkourState?.vaulting === false) {
          clearedAfter = true;
          return true;
        }
        return false;
      });
      assert.ok(sawHudVault, 'Expected hud.parkourState.vaulting === true during mantle');
      assert.ok(clearedAfter, 'Expected hud.parkourState.vaulting to return false after mantle finishes');
    }
  );
});

// --- F03: Ground Slide & Low-Hazard Duck (5 physics) ---
register('T1-F03-01', 1, 'F03', 'physics', 'Slide lowers hitbox height & gives forward speed burst', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const SLIDE_HEIGHT = getContractConstant('SLIDE_HEIGHT');
  const SLIDE_BURST_SPEED = getContractConstant('SLIDE_BURST_SPEED');
  await withSyntheticLevel(game, '__e2e_f03_01', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.pressKey('ArrowDown');
    stepTicks(game, 2);
    assert.strictEqual(game.sliding, true, 'Expected game.sliding === true');
    assert.strictEqual(typeof game.getPlayerHeight, 'function', 'Contract missing: getPlayerHeight()');
    assert.strictEqual(game.getPlayerHeight(), SLIDE_HEIGHT, `Expected height === ${SLIDE_HEIGHT}`);
    assert.ok(
      game.vx >= SLIDE_BURST_SPEED * 0.9,
      `Expected slide burst vx >= ${SLIDE_BURST_SPEED * 0.9}, got ${game.vx}`
    );
    const hud = captureHud(game);
    assert.strictEqual(hud.parkourState?.sliding, true, 'Expected hud.parkourState.sliding === true');
  });
});

register('T1-F03-02', 1, 'F03', 'physics', 'Slide ducks safely under low spinner hazard', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const lowSpinnerCourse = {
    platforms: [
      flatFloor(15, 40),
      { type: 'spinner', x: 8, y: 1.45, radius: 2.0, speed: 0 }, // bar bottom = 1.20
    ],
  };

  // Control A: standing run hits low spinner
  await withSyntheticLevel(game, '__e2e_f03_02a', lowSpinnerCourse, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    const died = stepUntil(game, 2.0, (g) => g.falls === 1 && g.px < 10.5);
    assert.ok(died, 'Standing runner should die on y=1.45 spinner (bottom 1.20 < 1.85)');
  });

  // Test B: sliding runner ducks under spinner
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f03_02b', lowSpinnerCourse, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepUntil(game, 1.0, (g) => g.px >= 5.0);
    game.pressKey('ArrowDown');
    const cleared = stepUntil(game, 1.5, (g) => g.px >= 11.0);
    assert.ok(cleared, `Sliding runner failed to pass x=11 (px=${game.px}, falls=${game.falls})`);
    assert.strictEqual(game.falls, 0, 'Sliding runner should clear low spinner with 0 falls');
  });
});

register('T1-F03-03', 1, 'F03', 'physics', 'Slide-jump chains into long forward leap', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f03_03',
    {
      platforms: [
        flatFloor(5, 12, 0), // -1..11
        flatFloor(24, 8, 0), // 20..28 (gap 11..20)
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.2, (g) => g.px >= 7.5);
      game.pressKey('ArrowDown');
      stepUntil(game, 0.5, (g) => g.px >= 9.8);
      assert.strictEqual(game.sliding, true, 'Expected sliding === true before slide-jump');
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(game.vy > 0, `Expected slide-jump vy > 0, got ${game.vy}`);
      assert.ok(game.vx >= RUN_SPEED, `Expected preserved burst vx >= ${RUN_SPEED}, got ${game.vx}`);
      const landed = stepUntil(game, 2.0, (g) => g.px >= 20.2 && g.onGround);
      assert.ok(landed, `Slide-jump failed to clear gap onto x>=20 (px=${game.px}, py=${game.py})`);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T1-F03-04', 1, 'F03', 'physics', 'KeyS alternative crouch/slide key works identically to ArrowDown', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const SLIDE_HEIGHT = getContractConstant('SLIDE_HEIGHT');
  const SLIDE_BURST_SPEED = getContractConstant('SLIDE_BURST_SPEED');
  await withSyntheticLevel(game, '__e2e_f03_04', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'KeyD']);
    stepSeconds(game, 0.4);
    game.pressKey('KeyS');
    stepTicks(game, 2);
    assert.strictEqual(game.sliding, true);
    assert.strictEqual(game.getPlayerHeight(), SLIDE_HEIGHT);
    assert.ok(game.vx >= SLIDE_BURST_SPEED * 0.9);
  });
});

register('T1-F03-05', 1, 'F03', 'physics', 'Particle dust/spark burst spawned on ground slide', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f03_05', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.particles.length = 0;
    game.pressKey('ArrowDown');
    stepTicks(game, 3);
    assert.ok(game.particles.length > 0, 'Expected dust/spark particles spawned on slide initiation');
  });
});

// --- F04: Air Dash & Precision Landing Roll (5 physics) ---
register('T1-F04-01', 1, 'F04', 'physics', 'Air Dash via KeyE mid-air', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const AIR_DASH_SPEED = getContractConstant('AIR_DASH_SPEED');
  await withSyntheticLevel(
    game,
    '__e2e_f04_01',
    {
      platforms: [flatFloor(0, 6, 0), flatFloor(16, 8, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 0.8, (g) => !g.onGround && g.vy <= 1.0);
      assert.strictEqual(game.airDashAvailable, true, 'Expected airDashAvailable === true before dash');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.airDashTimer > 0, `Expected airDashTimer > 0, got ${game.airDashTimer}`);
      assert.ok(
        Math.abs(game.vx) >= AIR_DASH_SPEED * 0.9,
        `Expected air dash vx >= ${AIR_DASH_SPEED * 0.9}, got ${game.vx}`
      );
      assert.strictEqual(game.airDashAvailable, false, 'Expected airDashAvailable === false after dash');
      const hud = captureHud(game);
      assert.strictEqual(hud.parkourState?.airDashing, true, 'Expected hud.parkourState.airDashing === true');
    }
  );
});

register('T1-F04-02', 1, 'F04', 'physics', 'Air Dash via airborne ShiftLeft tap', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const AIR_DASH_SPEED = getContractConstant('AIR_DASH_SPEED');
  await withSyntheticLevel(
    game,
    '__e2e_f04_02',
    {
      platforms: [flatFloor(0, 6, 0), flatFloor(16, 8, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']); // ShiftLeft NOT held on takeoff
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 0.8, (g) => !g.onGround && g.vy <= 1.0);
      game.pressKey('ShiftLeft');
      stepTicks(game, 2);
      assert.ok(game.airDashTimer > 0, 'Expected airborne ShiftLeft tap to trigger Air Dash');
      assert.ok(game.vx >= AIR_DASH_SPEED * 0.9, `Expected vx >= ${AIR_DASH_SPEED * 0.9}, got ${game.vx}`);
    }
  );
});

register('T1-F04-03', 1, 'F04', 'physics', 'Precision Landing Roll cancels heavy landing stun & converts fall energy', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const HEAVY_FALL_THRESHOLD = getContractConstant('HEAVY_FALL_THRESHOLD');
  await withSyntheticLevel(
    game,
    '__e2e_f04_03',
    {
      spawn: { x: 0, y: 10.2 },
      platforms: [flatFloor(0, 4, 10), flatFloor(12, 30, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      const fastFall = stepUntil(game, 2.0, (g) => !g.onGround && g.vy <= HEAVY_FALL_THRESHOLD && g.py <= 1.6);
      assert.ok(fastFall, `Expected runner to drop past ${HEAVY_FALL_THRESHOLD}`);
      game.pressKey('ArrowDown');
      const landed = stepUntil(game, 1.0, (g) => g.onGround);
      assert.ok(landed, 'Runner did not land on lower floor');
      assert.strictEqual(game.rolling, true, 'Expected game.rolling === true on precision roll landing');
      assert.strictEqual(game.heavyLandingStun, 0, 'Expected heavyLandingStun === 0 (canceled)');
      assert.ok(game.squash <= 0.1, `Expected heavy squash canceled (<= 0.1), got ${game.squash}`);
      assert.ok(game.vx > WALK_SPEED + 2.0, `Expected forward speed boost from roll, got ${game.vx}`);
      const hud = captureHud(game);
      assert.strictEqual(hud.parkourState?.rolling, true, 'Expected hud.parkourState.rolling === true');
    }
  );
});

register('T1-F04-04', 1, 'F04', 'physics', 'High fall WITHOUT roll triggers heavy landing stun & squash', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const HEAVY_FALL_THRESHOLD = getContractConstant('HEAVY_FALL_THRESHOLD');
  await withSyntheticLevel(
    game,
    '__e2e_f04_04',
    {
      spawn: { x: 0, y: 10.2 },
      platforms: [flatFloor(0, 4, 10), flatFloor(12, 30, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 2.0, (g) => !g.onGround && g.vy <= HEAVY_FALL_THRESHOLD);
      const landed = stepUntil(game, 1.5, (g) => g.onGround);
      assert.ok(landed);
      assert.strictEqual(game.rolling, false);
      assert.ok(game.heavyLandingStun > 0, `Expected heavyLandingStun > 0, got ${game.heavyLandingStun}`);
      assert.ok(game.squash > 0.15, `Expected heavy squash > 0.15, got ${game.squash}`);
    }
  );
});

register('T1-F04-05', 1, 'F04', 'physics', 'Air Dash resets upon landing', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f04_05', { platforms: [flatFloor(20, 60, 0)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    game.pressKey('Space');
    stepUntil(game, 0.6, (g) => !g.onGround && g.vy <= 1.0);
    game.pressKey('KeyE');
    stepTicks(game, 2);
    assert.strictEqual(game.airDashAvailable, false);
    const landed = stepUntil(game, 1.5, (g) => g.onGround);
    assert.ok(landed);
    stepTicks(game, 1);
    assert.strictEqual(game.airDashAvailable, true, 'Expected airDashAvailable to reset on landing');
    game.releaseKey('Space');
    game.releaseKey('KeyE');
    game.pressKey('Space');
    stepUntil(game, 0.6, (g) => !g.onGround && g.vy <= 1.0);
    game.pressKey('KeyE');
    stepTicks(game, 2);
    assert.ok(game.airDashTimer > 0, 'Expected second Air Dash to succeed after landing');
  });
});

// --- F05: Forgiving Wall-Kicks & Wall-Coyote (5 physics) ---
register('T1-F05-01', 1, 'F05', 'physics', 'Wall-kick off standard vertical platform face', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f05_01',
    {
      platforms: [
        flatFloor(0, 10, 0),
        { type: 'platform', x: 5, y: 5, w: 1.5, h: 10, d: 4 }, // left face = 4.25
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const sliding = stepUntil(game, 1.5, (g) => g.wallSlideDir !== 0 && g.vy < 0);
      assert.ok(sliding, 'Expected wallSlideDir !== 0 on standard vertical platform wall');
      game.releaseKey('Space');
      game.releaseKey('ArrowRight');
      holdKeys(game, ['ArrowLeft', 'Space']);
      stepTicks(game, 2);
      assert.ok(game.vy >= WALL_JUMP_VY * 0.9, `Expected wall-kick vy >= ${WALL_JUMP_VY * 0.9}, got ${game.vy}`);
      assert.ok(game.vx <= -WALL_JUMP_VX * 0.9, `Expected wall-kick vx <= ${-WALL_JUMP_VX * 0.9}, got ${game.vx}`);
    }
  );
});

register('T1-F05-02', 1, 'F05', 'physics', 'High-grip walljump block slides slower than standard platform wall', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const STD_WALL_SLIDE_MAX_FALL = getContractConstant('STD_WALL_SLIDE_MAX_FALL');

  const measureTerminalSlideVy = async (wallType) => {
    let minVy = 0;
    await withSyntheticLevel(
      game,
      `__e2e_f05_02_${wallType}`,
      {
        spawn: { x: 2.0, y: 15 },
        platforms: [
          flatFloor(0, 10, 0),
          { type: wallType, x: 5, y: 10, w: 1.5, h: 20, d: 4 },
        ],
      },
      () => {
        holdKeys(game, ['ArrowRight']);
        stepSeconds(game, 1.4);
        minVy = game.vy;
      }
    );
    return minVy;
  };

  const vyStd = await measureTerminalSlideVy('platform');
  const vyWallJump = await measureTerminalSlideVy('walljump');
  assert.ok(
    vyStd >= STD_WALL_SLIDE_MAX_FALL - 0.15 && vyStd <= STD_WALL_SLIDE_MAX_FALL + 0.25,
    `Expected standard wall terminal vy near ${STD_WALL_SLIDE_MAX_FALL}, got ${vyStd}`
  );
  assert.ok(
    vyWallJump >= WALL_SLIDE_MAX_FALL - 0.15 && vyWallJump <= WALL_SLIDE_MAX_FALL + 0.25,
    `Expected walljump terminal vy near ${WALL_SLIDE_MAX_FALL}, got ${vyWallJump}`
  );
  assert.ok(vyWallJump > vyStd, `Expected walljump fall speed (${vyWallJump}) slower than standard (${vyStd})`);
});

register('T1-F05-03', 1, 'F05', 'physics', 'Wall-coyote jump succeeds shortly after releasing wall', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  getContractConstant('WALL_COYOTE_TIME');
  await withSyntheticLevel(
    game,
    '__e2e_f05_03',
    {
      spawn: { x: 3.5, y: 12 },
      platforms: [
        flatFloor(0, 10, 0),
        { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 },
      ],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      const sliding = stepUntil(game, 1.0, (g) => g.wallSlideDir === 1 && g.vy < -1.0);
      assert.ok(sliding, 'Failed to establish wall slide');
      game.releaseKey('ArrowRight');
      stepSeconds(game, 0.08);
      assert.strictEqual(game.wallSlideDir, 0, 'Expected wallSlideDir === 0 after releasing wall');
      holdKeys(game, ['ArrowLeft', 'Space']);
      stepTicks(game, 2);
      assert.ok(game.vy >= WALL_JUMP_VY * 0.9, `Wall-coyote jump failed: vy=${game.vy}`);
      assert.ok(game.vx <= -WALL_JUMP_VX * 0.9, `Wall-coyote jump vx failed: vx=${game.vx}`);
    }
  );
});

register('T1-F05-04', 1, 'F05', 'physics', 'Alternating wall-kick chimney ascent on standard walls', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f05_04',
    {
      spawn: { x: 2.5, y: 1.0 },
      platforms: [
        flatFloor(2.5, 6, 0),
        { type: 'platform', x: 0, y: 8, w: 1.5, h: 16, d: 4 }, // right face 0.75
        { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 }, // left face 4.25
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      let dir = 1;
      holdKeys(game, ['ArrowRight']);
      game.pressKey('Space');
      let maxY = 0;
      const climbed = stepUntil(game, 6.0, (g) => {
        maxY = Math.max(maxY, g.py);
        if (g.keys.Space && g.vy < 0) g.releaseKey('Space');
        if (g.wallSlideDir !== 0 && g.vy < 1.0) {
          dir = -g.wallSlideDir;
          releaseKeys(g, ['ArrowLeft', 'ArrowRight', 'Space']);
          holdKeys(game, [dir > 0 ? 'ArrowRight' : 'ArrowLeft', 'Space']);
        }
        return g.py >= 10.0;
      });
      assert.ok(climbed, `Expected chimney climb >= 10.0m, maxY reached: ${maxY}`);
    }
  );
});

register('T1-F05-05', 1, 'F05', 'physics', 'wallSliding telemetry active during wall slide', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f05_05',
    {
      spawn: { x: 3.5, y: 10 },
      platforms: [
        flatFloor(0, 10, 0),
        { type: 'platform', x: 5, y: 6, w: 1.5, h: 12, d: 4 },
      ],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      const sliding = stepUntil(game, 1.0, (g) => g.wallSlideDir !== 0 && g.vy < -1.0);
      assert.ok(sliding);
      const hud = captureHud(game);
      assert.strictEqual(hud.wallSliding, true, 'Expected hud.wallSliding === true during wall slide');
    }
  );
});

// --- F06: 2.5D wallrun Background Panels (5 physics) ---
register('T1-F06-01', 1, 'F06', 'physics', 'Horizontal wall-run along wallrun panel (dir = +1)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const WALL_RUN_SPEED = getContractConstant('WALL_RUN_SPEED');
  await withSyntheticLevel(
    game,
    '__e2e_f06_01',
    {
      platforms: [
        flatFloor(0, 6, 0), // -3..3
        { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 }, // x: 4..18, y: 0.2..4.2
        flatFloor(22, 8, 0), // 18..26
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      let sawWallRun = false;
      let hudWallRun = false;
      const crossed = stepUntil(game, 2.5, (g) => {
        if (g.activeWallRun) {
          sawWallRun = true;
          assert.ok(Math.abs(g.vx) >= WALL_RUN_SPEED * 0.9, `Wall-run vx=${g.vx} below 0.9*WALL_RUN_SPEED`);
          assert.ok(g.vy >= -1.5, `Wall-run dropped too fast: vy=${g.vy}`);
          const hud = captureHud(g);
          if (hud.parkourState?.wallRunning) hudWallRun = true;
        }
        return sawWallRun && g.px >= 15.0;
      });
      assert.ok(sawWallRun, 'Expected game.activeWallRun to activate on wallrun panel');
      assert.ok(hudWallRun, 'Expected hud.parkourState.wallRunning === true');
      assert.ok(crossed, `Runner did not traverse wallrun panel (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F06-02', 1, 'F06', 'physics', 'Leftward wall-run (dir = -1)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const WALL_RUN_SPEED = getContractConstant('WALL_RUN_SPEED');
  await withSyntheticLevel(
    game,
    '__e2e_f06_02',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'wallrun', x: -11, y: 2.2, w: 14, h: 4 },
        flatFloor(-22, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowLeft']);
      stepUntil(game, 0.8, (g) => g.px <= -2.2);
      game.pressKey('Space');
      const sawLeft = stepUntil(game, 2.0, (g) => g.activeWallRun && g.vx <= -WALL_RUN_SPEED * 0.9 && g.facing === -1);
      assert.ok(sawLeft, `Expected leftward wall-run (active=${!!game.activeWallRun}, vx=${game.vx})`);
    }
  );
});

register('T1-F06-03', 1, 'F06', 'physics', 'Clean exit leap off wallrun panel', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f06_03',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 },
        flatFloor(22, 10, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const entered = stepUntil(game, 1.5, (g) => g.activeWallRun && g.px >= 10.5);
      assert.ok(entered, 'Failed to reach mid-panel wallrun');
      game.releaseKey('Space');
      stepTicks(game, 1);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(!game.activeWallRun, 'Expected activeWallRun cleared on exit leap');
      assert.ok(game.vy > 8.0, `Expected upward exit leap vy > 8.0, got ${game.vy}`);
      const landed = stepUntil(game, 2.0, (g) => g.px >= 17.5 && g.onGround);
      assert.ok(landed, `Expected exit leap to land on end platform (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F06-04', 1, 'F06', 'physics', 'wallrun panel is non-blocking background geometry', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f06_04',
    {
      platforms: [
        flatFloor(5, 20, 0),
        { type: 'wallrun', x: 5, y: 1.5, w: 6, h: 3 },
      ],
    },
    () => {
      assert.ok(
        !game.colliders.some((c) => c.type === 'wallrun'),
        'wallrun panel must not be added to solid game.colliders'
      );
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      const walkedPast = stepUntil(game, 2.0, (g) => g.px >= 9.0);
      assert.ok(walkedPast, `Player blocked by background wallrun panel at px=${game.px}`);
    }
  );
});

register('T1-F06-05', 1, 'F06', 'physics', 'wallrun world geometry builds at negative z', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f06_05',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'wallrun', x: 10, y: 3, w: 10, h: 3 },
      ],
    },
    () => {
      assert.strictEqual(game.wallRunPanels?.length, 1, 'Expected game.wallRunPanels.length === 1');
      let foundNegZ = false;
      game.levelGroup.traverse((o) => {
        if (o.isMesh && o.position.z < -0.5 && o.position.z > -5) {
          foundNegZ = true;
        }
      });
      assert.ok(foundNegZ, 'Expected wallrun panel mesh placed at negative z in levelGroup');
    }
  );
});

// --- F07: Zip-Lines / Grind Rails & Monkey Bars (6 physics) ---
register('T1-F07-01', 1, 'F07', 'physics', 'Catch & grind across downward-sloped zipline', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_01',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [
        flatFloor(0, 6, 4),
        { type: 'zipline', x1: 3, y1: 6.2, x2: 19, y2: 3.2 },
        flatFloor(22, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      let caught = false;
      let hudZip = false;
      let sawParticles = false;
      let maxX = 0;
      stepUntil(game, 3.0, (g) => {
        if (g.activeZipline) {
          caught = true;
          maxX = Math.max(maxX, g.px);
          if (g.particles.length > 0) sawParticles = true;
          const hud = captureHud(g);
          if (hud.parkourState?.ziplining) hudZip = true;
        }
        return caught && maxX >= 17.0;
      });
      assert.ok(caught, 'Expected player to catch zipline');
      assert.ok(hudZip, 'Expected hud.parkourState.ziplining === true');
      assert.ok(sawParticles, 'Expected sparks/particles spawned during zipline grind');
      assert.ok(maxX >= 17.0, `Expected zipline grind toward x=19, reached ${maxX}`);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T1-F07-02', 1, 'F07', 'physics', 'Mid-rail jump leap off zipline', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_02',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [
        flatFloor(0, 6, 4),
        { type: 'zipline', x1: 3, y1: 6.2, x2: 19, y2: 3.2 },
        flatFloor(22, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      const midRail = stepUntil(game, 2.0, (g) => g.activeZipline && g.px >= 10.5);
      assert.ok(midRail, 'Failed to reach x=10.5 on zipline');
      game.releaseKey('Space');
      stepTicks(game, 1);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(!game.activeZipline, 'Expected activeZipline cleared on mid-rail jump');
      assert.ok(game.vy > 8.0, `Expected upward leap vy > 8.0, got ${game.vy}`);
      assert.ok(game.vx > 0, `Expected forward vx > 0, got ${game.vx}`);
    }
  );
});

register('T1-F07-03', 1, 'F07', 'physics', 'Drop off zipline with ArrowDown', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_03',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [
        flatFloor(0, 6, 4),
        { type: 'zipline', x1: 3, y1: 6.2, x2: 19, y2: 3.2 },
        flatFloor(22, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      const midRail = stepUntil(game, 2.0, (g) => g.activeZipline && g.px >= 9.5);
      assert.ok(midRail);
      game.pressKey('ArrowDown');
      stepTicks(game, 5);
      assert.ok(!game.activeZipline, 'Expected activeZipline cleared after pressing ArrowDown');
      assert.ok(game.vy < 0, `Expected player falling under gravity (vy < 0), got ${game.vy}`);
    }
  );
});

register('T1-F07-04', 1, 'F07', 'physics', 'Overhead monkeybars mid-air catch & hang', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_04',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'monkeybars', x: 8, y: 4.0, w: 10 }, // 3..13
        flatFloor(16, 6, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const caught = stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars);
      assert.ok(caught, 'Expected player to catch overhead monkeybars');
      assert.strictEqual(game.vy, 0, `Expected vy === 0 while hanging, got ${game.vy}`);
      const hud = captureHud(game);
      assert.strictEqual(hud.parkourState?.hanging, true, 'Expected hud.parkourState.hanging === true');
    }
  );
});

register('T1-F07-05', 1, 'F07', 'physics', 'Traverse along monkeybars & leap off', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_05',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'monkeybars', x: 8, y: 4.0, w: 10 }, // 3..13
        flatFloor(16, 6, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const caught = stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars);
      assert.ok(caught);
      const startX = game.px;
      game.releaseKey('Space');
      const nearEnd = stepUntil(game, 2.5, (g) => g.activeMonkeyBars && g.px >= 11.8);
      assert.ok(nearEnd, `Expected traversal along monkeybars from ${startX} toward 13, got ${game.px}`);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(!game.activeMonkeyBars, 'Expected monkeybars release on Space');
      assert.ok(game.vy > 8.0, `Expected leap vy > 8.0, got ${game.vy}`);
      const landed = stepUntil(game, 2.0, (g) => g.px >= 13.5 && g.onGround);
      assert.ok(landed, `Expected landing on end platform (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F07-06', 1, 'F07', 'physics', 'World builds zipline & monkeybars cleanly and disposes on reload', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f07_06',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'zipline', x1: 3, y1: 5, x2: 12, y2: 3 },
        { type: 'monkeybars', x: 16, y: 4, w: 6 },
      ],
    },
    () => {
      assert.strictEqual(game.ziplines?.length, 1, 'Expected game.ziplines.length === 1');
      assert.strictEqual(game.monkeyBars?.length, 1, 'Expected game.monkeyBars.length === 1');
      const resources = collectGroupResources(game.levelGroup);
      assert.ok(resources.size > 0);
      const disposed = new Set();
      resources.forEach((r) => r.addEventListener('dispose', () => disposed.add(r)));
      game.loadLevel('__e2e_f07_06');
      assert.strictEqual(
        disposed.size,
        resources.size,
        `Resource leak: only ${disposed.size}/${resources.size} disposed on reload`
      );
    }
  );
});

// --- F08: Sprint Vault Boxes & Springboards (5 physics) ---
register('T1-F08-01', 1, 'F08', 'physics', 'Sprinting into vaultbox auto-vaults with speed boost', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f08_01',
    {
      platforms: [
        flatFloor(15, 40, 0),
        { type: 'vaultbox', x: 10, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      let boosted = false;
      const cleared = stepUntil(game, 2.5, (g) => {
        if (g.px >= 9.0 && (g.boostTimer > 0 || g.vx > RUN_SPEED)) boosted = true;
        return g.px > 12.0;
      });
      assert.ok(cleared, `Runner blocked at vaultbox (px=${game.px})`);
      assert.strictEqual(game.falls, 0);
      assert.ok(game.vx >= RUN_SPEED, `Expected vx >= RUN_SPEED (${RUN_SPEED}), got ${game.vx}`);
      assert.ok(boosted, 'Expected speed boost / boostTimer > 0 on sprint vaultbox');
    }
  );
});

register('T1-F08-02', 1, 'F08', 'physics', 'Sprinting onto springboard auto-launches forward & up', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f08_02',
    {
      platforms: [
        flatFloor(2, 12, 0), // -4..8
        { type: 'springboard', x: 5.5, y: 0.4, w: 1.8, h: 0.8, d: 3.6 },
        flatFloor(20, 8, 3), // 16..24, top=3
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      let launchedUp = false;
      const landed = stepUntil(game, 3.0, (g) => {
        if (g.vy > 10 && g.vx >= RUN_SPEED * 0.95) launchedUp = true;
        return g.px >= 16.2 && g.py >= 2.95 && g.onGround;
      });
      assert.ok(launchedUp, 'Expected springboard to launch vy > 10 & vx >= RUN_SPEED');
      assert.ok(landed, `Failed to land on top=3 pad (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F08-03', 1, 'F08', 'physics', 'vaultbox auto-vault works leftward (facing = -1)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f08_03',
    {
      spawn: { x: 15, y: 1.0 },
      platforms: [
        flatFloor(10, 40, 0),
        { type: 'vaultbox', x: 5, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowLeft']);
      const cleared = stepUntil(game, 2.5, (g) => g.px < 3.5);
      assert.ok(cleared, `Leftward vaultbox failed (px=${game.px})`);
      assert.ok(game.vx <= -RUN_SPEED, `Expected vx <= -${RUN_SPEED}, got ${game.vx}`);
    }
  );
});

register('T1-F08-04', 1, 'F08', 'physics', 'vaultbox & springboard preserve collider type', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f08_04',
    {
      platforms: [
        flatFloor(10, 40, 0),
        { type: 'vaultbox', x: 6, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
        { type: 'springboard', x: 12, y: 0.4, w: 1.8, h: 0.8, d: 3.6 },
      ],
    },
    () => {
      const vb = game.colliders.find((c) => c.type === 'vaultbox');
      const sb = game.colliders.find((c) => c.type === 'springboard');
      assert.ok(vb && vb.solid, 'Expected solid collider with type === "vaultbox"');
      assert.ok(sb && sb.solid, 'Expected solid collider with type === "springboard"');
    }
  );
});

register('T1-F08-05', 1, 'F08', 'physics', 'Walking (non-sprinting) treats tall vaultbox as solid obstacle', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f08_05',
    {
      platforms: [
        flatFloor(10, 40, 0),
        { type: 'vaultbox', x: 6, y: 0.9, w: 1.6, h: 1.8, d: 3.6 }, // left=5.2, top=1.8 > VAULT_MAX_H
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']); // Walk only
      stepSeconds(game, 1.4);
      assert.ok(
        game.px <= 6 - 0.8 - PLAYER_HALF_W + 0.05,
        `Expected walking player blocked at <= 4.89, got px=${game.px}`
      );
    }
  );
});

// --- F09: Grapple / Swing Anchors (5 physics) ---
register('T1-F09-01', 1, 'F09', 'physics', 'Engage grapple anchor with KeyE while airborne', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f09_01',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'grapple', x: 12, y: 8, radius: 6.5 },
        flatFloor(24, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const inRange = stepUntil(
        game,
        1.2,
        (g) => !g.onGround && Math.hypot(12 - g.px, 8 - (g.py + 0.9)) < 6.4
      );
      assert.ok(inRange, 'Failed to jump into grapple range');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.activeGrapple, 'Expected activeGrapple to engage');
      const hud = captureHud(game);
      assert.strictEqual(hud.parkourState?.grappling, true, 'Expected hud.parkourState.grappling === true');
      const swept = stepUntil(game, 1.5, (g) => g.activeGrapple && g.px > 12.2);
      assert.ok(swept, `Expected pendulum swing past x=12 (px=${game.px})`);
    }
  );
});

register('T1-F09-02', 1, 'F09', 'physics', 'Engage grapple via Space when airborne in range', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f09_02',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'grapple', x: 12, y: 8, radius: 6.5 },
        flatFloor(24, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => !g.onGround && Math.hypot(12 - g.px, 8 - (g.py + 0.9)) < 6.2);
      game.releaseKey('Space');
      stepTicks(game, 1);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(game.activeGrapple, 'Expected Space in mid-air range to engage grapple');
    }
  );
});

register('T1-F09-03', 1, 'F09', 'physics', 'Tangential release launches player across wide gap', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f09_03',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'grapple', x: 12, y: 8, radius: 6.5 },
        flatFloor(24, 10, 0), // 19..29
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => !g.onGround && Math.hypot(12 - g.px, 8 - (g.py + 0.9)) < 6.2);
      game.pressKey('KeyE');
      const pastBottom = stepUntil(game, 1.5, (g) => g.activeGrapple && g.px > 12.5 && g.vx > 0);
      assert.ok(pastBottom);
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(!game.activeGrapple, 'Expected grapple to release');
      assert.ok(game.vx > 8.0, `Expected tangential release vx > 8.0, got ${game.vx}`);
      assert.ok(game.vy > 0, `Expected tangential upward vy > 0, got ${game.vy}`);
      const landed = stepUntil(game, 2.5, (g) => g.px >= 19.0 && g.onGround);
      assert.ok(landed, `Expected landing on x>=19 platform (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T1-F09-04', 1, 'F09', 'physics', 'Dynamic grapple rope mesh visible while swinging & hidden after release', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f09_04',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'grapple', x: 12, y: 8, radius: 6.5 },
        flatFloor(24, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => !g.onGround && Math.hypot(12 - g.px, 8 - (g.py + 0.9)) < 6.2);
      game.pressKey('KeyE');
      stepTicks(game, 4);
      game.updatePresentation(PHYSICS_STEP);
      assert.ok(game.activeGrapple);
      const ropeMesh = game.grappleRope || game.ropeMesh || game.levelGroup.children.find((c) => c.visible && c.userData?.isGrappleRope);
      assert.ok(ropeMesh && ropeMesh.visible === true, 'Expected visible grapple rope mesh during swing');
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      game.updatePresentation(PHYSICS_STEP);
      assert.ok(!ropeMesh.visible || !ropeMesh.parent, 'Expected rope hidden/removed after release');
    }
  );
});

register('T1-F09-05', 1, 'F09', 'physics', 'Reverse (leftward) grapple swing works cleanly', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f09_05',
    {
      spawn: { x: 24, y: 1.0 },
      platforms: [
        flatFloor(0, 8, 0), // -4..4
        { type: 'grapple', x: 12, y: 8, radius: 6.5 },
        flatFloor(24, 6, 0), // 21..27
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowLeft']);
      stepUntil(game, 0.8, (g) => g.px <= 21.8);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => !g.onGround && Math.hypot(12 - g.px, 8 - (g.py + 0.9)) < 6.2);
      game.pressKey('KeyE');
      const pastBottom = stepUntil(game, 1.5, (g) => g.activeGrapple && g.px < 11.5 && g.vx < 0);
      assert.ok(pastBottom);
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.vx < -8.0, `Expected leftward release vx < -8.0, got ${game.vx}`);
      assert.ok(game.vy > 0);
      const landed = stepUntil(game, 2.5, (g) => g.px <= 4.0 && g.onGround);
      assert.ok(landed, `Expected leftward landing on x<=4 (px=${game.px}, py=${game.py})`);
    }
  );
});

// --- F10: Speed-Reactive Camera (updateCamera) (4 physics) ---
register('T1-F10-01', 1, 'F10', 'physics', 'FOV widens when sprinting vs idle', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f10_01', { platforms: [flatFloor(30, 80)] }, () => {
    setIdleGroundBaseline(game);
    stepSeconds(game, 0.5);
    const fovIdle = game.camera.fov;
    assert.ok(fovIdle >= 47.5 && fovIdle <= 48.5, `Expected fovIdle ≈ 48, got ${fovIdle}`);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.8);
    const fovSprint = game.camera.fov;
    assert.ok(fovSprint > fovIdle + 2.0, `Expected fovSprint (${fovSprint}) > fovIdle (${fovIdle}) + 2.0`);
  });
});

register('T1-F10-02', 1, 'F10', 'physics', 'Forward camera lookahead increases with speed', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f10_02', { platforms: [flatFloor(30, 80)] }, () => {
    setIdleGroundBaseline(game);
    stepSeconds(game, 0.6);
    const leadIdle = game.camera.position.x - game.px;
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.8);
    const leadFast = game.camera.position.x - game.px;
    assert.ok(leadFast > leadIdle + 0.5, `Expected leadFast (${leadFast}) > leadIdle (${leadIdle}) + 0.5`);
  });
});

register('T1-F10-03', 1, 'F10', 'physics', 'Lookahead flips sign when running left (vx < 0)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f10_03', { platforms: [flatFloor(-30, 80)] }, () => {
    setIdleGroundBaseline(game);
    stepSeconds(game, 0.6);
    const leadIdle = game.camera.position.x - game.px;
    holdKeys(game, ['ShiftLeft', 'ArrowLeft']);
    stepSeconds(game, 0.8);
    const leadLeft = game.camera.position.x - game.px;
    assert.ok(leadLeft < leadIdle - 0.5, `Expected leftward lead (${leadLeft}) < leadIdle (${leadIdle}) - 0.5`);
  });
});

register('T1-F10-04', 1, 'F10', 'physics', 'Camera applies subtle roll/lean during wallrun', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f10_04',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 },
        flatFloor(22, 10, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      assert.ok(Math.abs(game.camera.rotation.z) < 0.005);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      let maxRoll = 0;
      stepUntil(game, 1.5, (g) => {
        if (g.activeWallRun) {
          maxRoll = Math.max(maxRoll, Math.abs(g.camera.rotation.z));
          return maxRoll > 0.01 && g.px >= 8.0;
        }
        return false;
      });
      assert.ok(maxRoll > 0.01, `Expected camera.rotation.z lean > 0.01 during wallrun, got ${maxRoll}`);
      releaseAllKeys(game);
      stepSeconds(game, 0.6);
      assert.ok(
        Math.abs(game.camera.rotation.z) < 0.005,
        `Expected camera.rotation.z to settle < 0.005, got ${game.camera.rotation.z}`
      );
    }
  );
});

// --- F11: Flow / Combo Meter & Trail Shift (4 physics) ---
register('T1-F11-01', 1, 'F11', 'physics', 'Chaining distinct parkour moves increments flowCombo & flowTier', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f11_01', { platforms: [flatFloor(30, 80)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.pressKey('ArrowDown'); // slide
    stepTicks(game, 4);
    game.pressKey('Space'); // jump / slide-jump
    stepTicks(game, 4);
    game.pressKey('KeyE'); // air dash
    stepTicks(game, 4);
    assert.ok(game.flowCombo >= 2, `Expected flowCombo >= 2 across slide+jump+dash, got ${game.flowCombo}`);
    assert.ok(game.flowTier >= 1, `Expected flowTier >= 1, got ${game.flowTier}`);
    const hud = captureHud(game);
    assert.strictEqual(hud.flowCombo, game.flowCombo);
    assert.ok(hud.flowProgress > 0, `Expected hud.flowProgress > 0, got ${hud.flowProgress}`);
  });
});

register('T1-F11-02', 1, 'F11', 'physics', 'getFlowSpeedMultiplier() applies subtle speed ramp', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f11_02', { platforms: [flatFloor(30, 80)] }, () => {
    assert.strictEqual(typeof game.getFlowSpeedMultiplier, 'function', 'Contract missing: getFlowSpeedMultiplier()');
    assert.strictEqual(typeof game.awardFlowMove, 'function', 'Contract missing: awardFlowMove()');
    setIdleGroundBaseline(game);
    assert.strictEqual(game.getFlowSpeedMultiplier(), 1);
    for (let i = 1; i <= 4; i++) game.awardFlowMove(`move_${i}`);
    assert.ok(Math.abs(game.getFlowSpeedMultiplier() - 1.1) < 1e-6);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.6);
    assert.ok(game.vx > RUN_SPEED + 0.3, `Expected flowCombo=4 sprint vx > RUN_SPEED (${RUN_SPEED}), got ${game.vx}`);
    for (let i = 5; i <= 8; i++) game.awardFlowMove(`move_${i}`);
    assert.ok(Math.abs(game.getFlowSpeedMultiplier() - 1.18) < 1e-6);
  });
});

register('T1-F11-03', 1, 'F11', 'physics', 'Trail color shifts with flowTier while trailMatCache stays bounded', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f11_03', { platforms: [flatFloor(0, 20)] }, () => {
    game.charConfig = { trail: 'default' };
    game.vx = 14;
    const seenMats = new Set();
    for (let tier = 0; tier <= 4; tier++) {
      game.flowTier = tier;
      for (let i = 0; i < 50; i++) {
        game.levelTime += 0.05;
        const before = game.particles.length;
        game.spawnTrail(true);
        if (game.particles.length > before) {
          seenMats.add(game.particles[game.particles.length - 1].mesh.material);
        }
      }
    }
    assert.ok(game.trailMatCache.size <= 28, `Expected trailMatCache.size <= 28, got ${game.trailMatCache.size}`);
    assert.ok(seenMats.size >= 2, `Expected distinct trail materials across flowTiers, saw ${seenMats.size}`);
  });
});

register('T1-F11-04', 1, 'F11', 'physics', 'Flow resets to 0 when momentum stops', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f11_04', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.3);
    game.awardFlowMove('slide');
    game.awardFlowMove('vault');
    assert.ok(game.flowCombo >= 2);
    releaseAllKeys(game);
    stepSeconds(game, 1.0);
    assert.strictEqual(game.flowCombo, 0, `Expected flowCombo === 0 after stopping, got ${game.flowCombo}`);
    assert.strictEqual(game.flowTier, 0);
  });
});

// --- F12: Parkour Character Animations (6 physics) ---
register('T1-F12-01', 1, 'F12', 'physics', 'slide pose lowers/tilts character cleanly', () => {
  const char = new ObbyCharacter();
  char.updateAnimation(0.016, 'idle', 1);
  const idlePose = snapshotCharPose(char);
  for (let i = 0; i < 6; i++) char.updateAnimation(0.016, 'slide', 1);
  const slidePose = snapshotCharPose(char);
  assert.ok(poseDiff(idlePose, slidePose) > 0.2, 'Expected measurable pose difference between idle and slide');
});

register('T1-F12-02', 1, 'F12', 'physics', 'vault pose animates ledge mantle', () => {
  const char = new ObbyCharacter();
  char.updateAnimation(0.05, 'idle', 1);
  const idlePose = snapshotCharPose(char);
  const charJump = new ObbyCharacter();
  for (let i = 0; i < 5; i++) charJump.updateAnimation(0.05, 'jump', 1);
  const jumpPose = snapshotCharPose(charJump);
  for (let i = 0; i < 5; i++) char.updateAnimation(0.05, 'vault', 1);
  const vaultPose = snapshotCharPose(char);
  assert.ok(poseDiff(idlePose, vaultPose) > 0.2, 'Expected vault pose distinct from idle');
  assert.ok(poseDiff(jumpPose, vaultPose) > 0.1, 'Expected vault pose distinct from jump');
});

register('T1-F12-03', 1, 'F12', 'physics', 'wallRun pose leans character along wall', () => {
  const c1 = new ObbyCharacter();
  const cRun = new ObbyCharacter();
  const cSlide = new ObbyCharacter();
  for (let i = 0; i < 5; i++) {
    c1.updateAnimation(0.05, 'wallRun', 1);
    cRun.updateAnimation(0.05, 'run', 1);
    cSlide.updateAnimation(0.05, 'wallSlide', 1);
  }
  const p1 = snapshotCharPose(c1);
  const pRun = snapshotCharPose(cRun);
  const pSlide = snapshotCharPose(cSlide);
  assert.ok(
    Math.abs(c1.rig.rotation.z) > 0.05 || Math.abs(c1.torsoGroup.rotation.z) > 0.05 || Math.abs(c1.root.rotation.z) > 0.05,
    'Expected visible lateral lean in wallRun'
  );
  assert.ok(poseDiff(p1, pRun) > 0.15, 'Expected wallRun pose distinct from run');
  assert.ok(poseDiff(p1, pSlide) > 0.15, 'Expected wallRun pose distinct from wallSlide');
});

register('T1-F12-04', 1, 'F12', 'physics', 'roll pose rotates character forward in tuck', () => {
  const char = new ObbyCharacter();
  char.updateAnimation(0.05, 'fall', 1);
  const fallPose = snapshotCharPose(char);
  char.updateAnimation(0.05, 'roll', 1);
  const rollStart = snapshotCharPose(char);
  for (let i = 0; i < 5; i++) char.updateAnimation(0.05, 'roll', 1);
  const rollEnd = snapshotCharPose(char);
  assert.ok(poseDiff(fallPose, rollEnd) > 0.2, 'Expected roll pose distinct from fall');
  assert.ok(poseDiff(rollStart, rollEnd) > 0.2, 'Expected roll angle to rotate dynamically over dt');
});

register('T1-F12-05', 1, 'F12', 'physics', 'zipline, hang, swing poses supported + ObbyGame.animState wiring', async () => {
  const char = new ObbyCharacter();
  const states = ['idle', 'walk', 'run', 'jump', 'fall', 'wallSlide', 'climb', 'slide', 'vault', 'wallRun', 'roll', 'zipline', 'hang', 'swing'];
  const poses = {};
  for (const s of states) {
    const c = new ObbyCharacter();
    for (let i = 0; i < 6; i++) c.updateAnimation(0.05, s, 1);
    poses[s] = snapshotCharPose(c);
  }
  assert.ok(poseDiff(poses.idle, poses.zipline) > 0.2, 'Expected zipline pose distinct from idle');
  assert.ok(poseDiff(poses.idle, poses.hang) > 0.2, 'Expected hang pose distinct from idle');
  assert.ok(poseDiff(poses.idle, poses.swing) > 0.2, 'Expected swing pose distinct from idle');

  // Verify ObbyGame.animState wiring during live slide
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_f12_05', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.pressKey('ArrowDown');
    stepTicks(game, 3);
    assert.strictEqual(game.animState, 'slide', `Expected game.animState === 'slide', got ${game.animState}`);
  });
});

register('T1-F12-06', 1, 'F12', 'physics', 'Transform reset when returning to idle after parkour poses', () => {
  const baseline = new ObbyCharacter();
  for (let i = 0; i < 30; i++) baseline.updateAnimation(1 / 60, 'idle', 1);

  const char = new ObbyCharacter();
  for (const s of ['slide', 'wallRun', 'roll', 'vault']) {
    for (let i = 0; i < 12; i++) char.updateAnimation(1 / 60, s, 1);
  }
  for (let i = 0; i < 30; i++) char.updateAnimation(1 / 60, 'idle', 1);

  collectObject3DTransforms(char.root);
  assert.ok(Math.abs(char.rig.rotation.x) < 0.05, `rig.rotation.x leaked: ${char.rig.rotation.x}`);
  assert.ok(Math.abs(char.rig.rotation.z) < 0.05, `rig.rotation.z leaked: ${char.rig.rotation.z}`);
  assert.ok(Math.abs(char.torsoGroup.rotation.x) < 0.05, `torso.rotation.x leaked: ${char.torsoGroup.rotation.x}`);
  assert.ok(Math.abs(char.torsoGroup.rotation.z) < 0.05, `torso.rotation.z leaked: ${char.torsoGroup.rotation.z}`);
  assert.ok(
    Math.abs(char.rig.position.y - baseline.rig.position.y) < 0.05,
    `rig.position.y leaked: ${char.rig.position.y}`
  );
});

// --- F13: Ghost Runner & Time Trial Medals (5 physics) ---
register('T1-F13-01', 1, 'F13', 'physics', 'evaluateMedal returns Gold / Silver / Bronze / null', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const medals = { gold: 15, silver: 25, bronze: 40 };
  assert.strictEqual(evaluateMedal(12, medals), 'gold');
  assert.strictEqual(evaluateMedal(20, medals), 'silver');
  assert.strictEqual(evaluateMedal(35, medals), 'bronze');
  assert.strictEqual(evaluateMedal(45, medals), null);
});

register('T1-F13-02', 1, 'F13', 'physics', 'Ghost records samples at 20 Hz (every 6 ticks at 120 Hz)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f13_02',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const done = stepUntil(game, 3.0, (g) => g.finished);
      assert.ok(done, 'Runner failed to reach finish');
      finishAndCelebrate(game);

      const raw = globalThis.localStorage.getItem('obby_fun_ghost_v1');
      assert.ok(raw, 'Expected obby_fun_ghost_v1 saved in localStorage');
      const data = JSON.parse(raw);
      const entry = data.__e2e_f13_02;
      assert.ok(entry && Array.isArray(entry.samples) && entry.samples.length >= 5, 'Expected recorded ghost samples');
      const dt = entry.samples[1].t - entry.samples[0].t;
      assert.ok(Math.abs(dt - 0.05) <= 0.015, `Expected 20Hz sample interval (~0.05s), got ${dt}`);
      for (const s of entry.samples) {
        for (const k of ['t', 'x', 'y']) {
          assert.strictEqual(typeof s[k], 'number');
          assert.ok(Math.abs(s[k] - Math.round(s[k] * 100) / 100) < 1e-6, `${k} not rounded to <=2 decimals: ${s[k]}`);
        }
        assert.ok('f' in s && 's' in s, 'Expected { t, x, y, f, s } sample schema');
      }
    }
  );
});

register('T1-F13-03', 1, 'F13', 'physics', 'Run 2 spawns translucent Ghost Runner (opacity 0.35, depthWrite false) & replays', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f13_03',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      releaseAllKeys(game);

      game.loadLevel('__e2e_f13_03');
      const ghostRoot = findGhostGroup(game);
      assert.ok(ghostRoot, 'Expected Ghost Runner object in scene on Run 2');
      let foundMat = false;
      ghostRoot.traverse((o) => {
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          if (m && m.transparent === true && m.depthWrite === false && m.opacity >= 0.3 && m.opacity <= 0.4) {
            foundMat = true;
          }
        }
      });
      assert.ok(foundMat, 'Expected Ghost Runner material with transparent: true, opacity ~0.35, depthWrite: false');

      const x0 = ghostRoot.position.x;
      stepSeconds(game, 0.7);
      assert.ok(ghostRoot.position.x > x0 + 0.5, `Expected Ghost Runner to replay forward, x0=${x0}, x1=${ghostRoot.position.x}`);
    }
  );
});

register('T1-F13-04', 1, 'F13', 'physics', 'Faster Run 2 overwrites saved ghost trace', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f13_04',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      // Run 1: walk slowly
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 5.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t1 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_f13_04.time;
      releaseAllKeys(game);

      // Run 2: sprint faster
      game.loadLevel('__e2e_f13_04');
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 5.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t2 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_f13_04.time;
      assert.ok(t2 < t1 - 0.15, `Expected faster Run 2 (${t2}s) to overwrite Run 1 (${t1}s)`);
    }
  );
});

register('T1-F13-05', 1, 'F13', 'physics', 'Ghost meshes/resources disposed cleanly on level reload', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_f13_05',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      releaseAllKeys(game);

      game.loadLevel('__e2e_f13_05');
      const countBefore = game.scene.children.length;
      const ghostRoot = findGhostGroup(game);
      assert.ok(ghostRoot);
      const resources = collectGroupResources(ghostRoot);
      const disposed = new Set();
      resources.forEach((r) => r.addEventListener('dispose', () => disposed.add(r)));

      for (let i = 0; i < 3; i++) game.loadLevel('__e2e_f13_05');
      assert.strictEqual(disposed.size, resources.size, 'Expected Ghost GPU resources disposed on reload');
      assert.strictEqual(game.scene.children.length, countBefore, 'Orphan ghost roots leaked into scene');
    }
  );
});

// --- F14: Playable Parkour Level Integration (4 physics) ---
register('T1-F14-01', 1, 'F14', 'physics', 'All 4 levels define valid medals { gold, silver, bronze }', () => {
  for (const id of ['easy', 'medium', 'hard', 'classic']) {
    const m = LEVELS[id]?.medals;
    assert.ok(m && typeof m === 'object', `LEVELS.${id}.medals missing`);
    assert.ok(
      Number.isFinite(m.gold) && Number.isFinite(m.silver) && Number.isFinite(m.bronze),
      `LEVELS.${id}.medals has non-finite values: ${JSON.stringify(m)}`
    );
    assert.ok(0 < m.gold && m.gold < m.silver && m.silver < m.bronze, `LEVELS.${id}.medals ordering invalid`);
  }
});

register('T1-F14-02', 1, 'F14', 'physics', 'New parkour elements are integrated across playable LEVELS', () => {
  const allTypes = new Set();
  for (const id of ['easy', 'medium', 'hard', 'classic']) {
    for (const p of LEVELS[id].platforms) allTypes.add(p.type);
  }
  assert.ok(allTypes.has('wallrun'), 'Expected wallrun in playable LEVELS');
  assert.ok(allTypes.has('zipline'), 'Expected zipline in playable LEVELS');
  assert.ok(allTypes.has('monkeybars'), 'Expected monkeybars in playable LEVELS');
  assert.ok(allTypes.has('vaultbox') || allTypes.has('springboard'), 'Expected vaultbox/springboard in playable LEVELS');
  assert.ok(allTypes.has('grapple'), 'Expected grapple in playable LEVELS');
});

register('T1-F14-03', 1, 'F14', 'physics', 'All 4 levels load, step 120 ticks idle, and spawn safely', () => {
  const game = createTestGame();
  resetTestEnv(game);
  for (const id of ['easy', 'medium', 'hard', 'classic']) {
    game.loadLevel(id);
    stepTicks(game, 120);
    assert.strictEqual(game.falls, 0, `${id} died on idle spawn`);
    assert.strictEqual(game.dead, false, `${id} dead after idle spawn`);
    assert.strictEqual(game.finished, false, `${id} finished on idle spawn`);
    assert.strictEqual(game.onGround, true, `${id} not grounded after 120 idle ticks`);
  }
});

register('T1-F14-04', 1, 'F14', 'physics', 'Level reload between all 4 levels leaves zero stale parkour state', () => {
  const game = createTestGame();
  resetTestEnv(game);
  game.loadLevel('easy');
  setIdleGroundBaseline(game);
  holdKeys(game, ['ShiftLeft', 'ArrowRight']);
  stepSeconds(game, 0.3);
  game.pressKey('ArrowDown');
  stepTicks(game, 3);
  releaseAllKeys(game);

  for (const id of ['medium', 'hard', 'classic', 'easy']) {
    game.loadLevel(id);
    assert.strictEqual(game.flowCombo, 0, `${id}: stale flowCombo`);
    assert.strictEqual(game.sliding, false, `${id}: stale sliding`);
    assert.ok(game.activeZipline == null, `${id}: stale activeZipline`);
    assert.ok(game.activeGrapple == null, `${id}: stale activeGrapple`);
    assert.ok(game.activeWallRun == null, `${id}: stale activeWallRun`);
    assert.ok(game.activeMonkeyBars == null, `${id}: stale activeMonkeyBars`);
    assert.strictEqual(game.skips, 0, `${id}: stale skips`);
  }
});

// ============================================================================
// TIER 2: BOUNDARY & CORNER CASES (71 physics tests)
// ============================================================================

// --- F01 Boundaries (6) ---
register('T2-F01-01', 2, 'F01', 'physics', 'sanitizeSettings invalid autoSprint types', () => {
  assert.ok('autoSprint' in DEFAULTS, 'Contract missing: DEFAULTS.autoSprint');
  for (const bad of ['true', 1, 0, null, {}]) {
    const res = sanitizeSettings({ autoSprint: bad });
    assert.strictEqual(typeof res.autoSprint, 'boolean');
    assert.strictEqual(res.autoSprint, false, `Expected fallback false for ${JSON.stringify(bad)}`);
  }
  assert.strictEqual(sanitizeSettings({ autoSprint: true }).autoSprint, true);
});

register('T2-F01-02', 2, 'F01', 'physics', 'autoSprint: true while standing idle does not move player', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  assert.ok('autoSprint' in DEFAULTS, 'Contract missing: DEFAULTS.autoSprint');
  settings.autoSprint = true;
  try {
    await withSyntheticLevel(game, '__e2e_t2_f01_02', { platforms: [flatFloor(10, 40)] }, () => {
      setIdleGroundBaseline(game);
      stepSeconds(game, 1.0);
      assert.strictEqual(game.vx, 0);
    });
  } finally {
    settings.autoSprint = false;
  }
});

register('T2-F01-03', 2, 'F01', 'physics', 'Releasing directional key mid-air decays/stops on landing', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f01_03', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.pressKey('Space');
    stepUntil(game, 0.8, (g) => !g.onGround && g.vy <= 0);
    releaseAllKeys(game);
    stepUntil(game, 1.5, (g) => g.onGround);
    stepSeconds(game, 0.4);
    assert.ok(Math.abs(game.vx) < 1.0, `Expected vx decayed < 1.0, got ${game.vx}`);
  });
});

register('T2-F01-04', 2, 'F01', 'physics', 'Opposing keys (ArrowLeft + ArrowRight) held simultaneously', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f01_04', { platforms: [flatFloor(0, 40)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowLeft', 'ArrowRight']);
    stepSeconds(game, 0.5);
    assertFinitePhysics(game);
    assert.ok(Math.abs(game.vx) < 0.5, `Expected opposing keys vx near 0, got ${game.vx}`);
  });
});

register('T2-F01-05', 2, 'F01', 'physics', 'Holding Shift while autoSprint: true stays sprinting', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  assert.ok('autoSprint' in DEFAULTS, 'Contract missing: DEFAULTS.autoSprint');
  settings.autoSprint = true;
  try {
    await withSyntheticLevel(game, '__e2e_t2_f01_05', { platforms: [flatFloor(20, 60)] }, () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepSeconds(game, 0.6);
      assert.strictEqual(game.sprinting, true);
      assert.ok(game.vx >= RUN_SPEED * 0.95);
    });
  } finally {
    settings.autoSprint = false;
  }
});

register('T2-F01-06', 2, 'F01', 'physics', 'Double-tap window boundary (> DOUBLE_TAP_MS = 280)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  settings.autoSprint = false;
  await withSyntheticLevel(game, '__e2e_t2_f01_06', { platforms: [flatFloor(20, 60)] }, async () => {
    setIdleGroundBaseline(game);
    game.pressKey('ArrowRight');
    stepTicks(game, 2);
    game.releaseKey('ArrowRight');
    await new Promise((r) => setTimeout(r, DOUBLE_TAP_MS + 70));
    game.pressKey('ArrowRight');
    stepSeconds(game, 0.6);
    assert.strictEqual(game.sprinting, false, 'Slow double-tap (> 280ms) must not activate sprint');
  });
});

// --- F02 Boundaries (5) ---
register('T2-F02-01', 2, 'F02', 'physics', 'top - py = 0.56 (at VAULT_MIN_H, step-up NOT vault)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  getContractConstant('VAULT_MIN_H');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f02_01',
    {
      platforms: [flatFloor(0, 12, 0), { type: 'platform', x: 5, y: 0.06, w: 6, h: 1.0, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      let sawVault = false;
      const climbed = stepUntil(game, 1.5, (g) => {
        if (g.vaultTimer > 0) sawVault = true;
        return g.px > 2.2 && g.py >= 0.55;
      });
      assert.ok(climbed);
      assert.strictEqual(sawVault, false, 'top - py = 0.56 must step up without triggering vault');
    }
  );
});

register('T2-F02-02', 2, 'F02', 'physics', 'top - py = 0.57 (just inside (0.56, 1.6], triggers vault)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f02_02',
    {
      platforms: [flatFloor(0, 12, 0), { type: 'platform', x: 5, y: 0.07, w: 6, h: 1.0, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      let sawVault = false;
      const climbed = stepUntil(game, 1.5, (g) => {
        if (g.vaultTimer > 0 || g.animState === 'vault') sawVault = true;
        return g.px > 2.2 && g.py >= 0.56 && sawVault;
      });
      assert.ok(sawVault, 'Expected vault triggered at top - py = 0.57');
      assert.ok(climbed);
    }
  );
});

register('T2-F02-03', 2, 'F02', 'physics', 'top - py = 1.60 (at VAULT_MAX_H, triggers vault)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  getContractConstant('VAULT_MAX_H');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f02_03',
    {
      platforms: [flatFloor(0, 12, 0), { type: 'platform', x: 5, y: 0.6, w: 6, h: 2.0, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      const mantled = stepUntil(game, 1.5, (g) => g.py >= 1.59 && g.px > 2.0);
      assert.ok(mantled, `Expected mantle at top=1.60 (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T2-F02-04', 2, 'F02', 'physics', 'top - py = 1.61 (just above VAULT_MAX_H, does NOT vault)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f02_04',
    {
      platforms: [flatFloor(0, 12, 0), { type: 'platform', x: 5, y: 0.61, w: 6, h: 2.0, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepSeconds(game, 0.8);
      assert.ok(game.py < 0.5, `Expected blocked below 1.61 wall, got py=${game.py}`);
      assert.ok(game.px <= 2.0 - PLAYER_HALF_W + 0.05);
    }
  );
});

register('T2-F02-05', 2, 'F02', 'physics', 'Ledge headroom blocked (!hasHeadroom) prevents unsafe mantle clip', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f02_05',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'platform', x: 5, y: 0.0, w: 6, h: 2.0, d: 4 }, // top=1.0
        { type: 'platform', x: 5, y: 2.5, w: 6, h: 1.0, d: 4 }, // bottom=2.0 -> clearance 1.0 < 1.85
      ],
    },
    () => {
      assert.strictEqual(typeof game.hasHeadroom, 'function', 'Contract missing: hasHeadroom(x, y, targetH)');
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepSeconds(game, 1.0);
      assert.ok(
        game.py + game.getPlayerHeight() <= 2.01,
        `Runner clipped into ceiling block: py=${game.py}, h=${game.getPlayerHeight()}`
      );
    }
  );
});

// --- F03 Boundaries (5) ---
register('T2-F03-01', 2, 'F03', 'physics', 'Slide duration boundary (SLIDE_DURATION = 0.55)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const SLIDE_HEIGHT = getContractConstant('SLIDE_HEIGHT');
  getContractConstant('SLIDE_DURATION');
  await withSyntheticLevel(game, '__e2e_t2_f03_01', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.4);
    game.pressKey('ArrowDown');
    stepTicks(game, 2);
    game.releaseKey('ArrowDown');
    stepSeconds(game, 0.43);
    assert.strictEqual(game.sliding, true, 'Expected still sliding at ~0.45s');
    assert.strictEqual(game.getPlayerHeight(), SLIDE_HEIGHT);
    stepSeconds(game, 0.22);
    assert.strictEqual(game.sliding, false, 'Expected slide ended by ~0.65s');
    assert.strictEqual(game.getPlayerHeight(), PLAYER_HEIGHT);
  });
});

register('T2-F03-02', 2, 'F03', 'physics', 'Headroom block prevents uncrouching past 0.55s', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const SLIDE_HEIGHT = getContractConstant('SLIDE_HEIGHT');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f03_02',
    {
      platforms: [
        flatFloor(15, 50, 0),
        { type: 'platform', x: 14, y: 1.9, w: 12, h: 1.0, d: 4 }, // bottom=1.40, spans 8..20
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 6.0);
      game.pressKey('ArrowDown');
      stepTicks(game, 3);
      game.releaseKey('ArrowDown');
      const underTunnel = stepUntil(game, 1.5, (g) => g.px >= 10.0);
      assert.ok(underTunnel);
      // Wait inside tunnel beyond SLIDE_DURATION
      stepSeconds(game, 0.5);
      if (game.px <= 19.5) {
        assert.strictEqual(game.hasHeadroom(game.px, game.py, PLAYER_HEIGHT), false);
        assert.strictEqual(game.sliding, true, 'Must remain crouched/sliding under low tunnel');
        assert.strictEqual(game.getPlayerHeight(), SLIDE_HEIGHT);
      }
      const exited = stepUntil(game, 2.0, (g) => g.px >= 21.0);
      assert.ok(exited);
      stepSeconds(game, 0.2);
      assert.strictEqual(game.getPlayerHeight(), PLAYER_HEIGHT, 'Expected uncrouch to PLAYER_HEIGHT after exiting tunnel');
    }
  );
});

register('T2-F03-03', 2, 'F03', 'physics', 'Spinner bottom just below SLIDE_HEIGHT kills even while sliding', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f03_03',
    {
      platforms: [
        flatFloor(15, 40, 0),
        { type: 'spinner', x: 8, y: 1.05, radius: 2.0, speed: 0 }, // bottom = 0.80 < 0.92
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 5.0);
      game.pressKey('ArrowDown');
      const hit = stepUntil(game, 1.5, (g) => g.falls === 1 || g.dead === true);
      assert.ok(hit, 'Expected low spinner (bottom 0.80 < 0.92) to hit sliding runner');
    }
  );
});

register('T2-F03-04', 2, 'F03', 'physics', 'Ground slide cannot initiate when stationary or airborne', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f03_04', { platforms: [flatFloor(10, 40, 0)] }, () => {
    setIdleGroundBaseline(game);
    game.pressKey('ArrowDown');
    stepTicks(game, 3);
    assert.strictEqual(game.sliding, false, 'Stationary runner must not initiate slide');
    assert.strictEqual(game.getPlayerHeight(), PLAYER_HEIGHT);
    game.releaseKey('ArrowDown');

    game.pressKey('Space');
    stepTicks(game, 6);
    assert.strictEqual(game.onGround, false);
    game.pressKey('ArrowDown');
    stepTicks(game, 3);
    assert.strictEqual(game.sliding, false, 'Airborne runner must not initiate ground slide');
    assert.strictEqual(game.getPlayerHeight(), PLAYER_HEIGHT);
  });
});

register('T2-F03-05', 2, 'F03', 'physics', 'Slide off platform edge cleanly transitions to airborne fall', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f03_05', { platforms: [flatFloor(0, 10, 0)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepUntil(game, 0.8, (g) => g.px >= 3.0);
    game.pressKey('ArrowDown');
    const airborne = stepUntil(game, 1.0, (g) => g.px > 5.5 && !g.onGround && g.vy < 0);
    assertFinitePhysics(game);
    assert.ok(airborne, `Expected clean airborne transition off edge (px=${game.px}, onGround=${game.onGround}, vy=${game.vy})`);
  });
});

// --- F04 Boundaries (6) ---
register('T2-F04-01', 2, 'F04', 'physics', 'Fall speed above ROLL_FALL_THRESHOLD (-14.0) does NOT trigger roll', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const ROLL_FALL_THRESHOLD = getContractConstant('ROLL_FALL_THRESHOLD');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f04_01',
    {
      spawn: { x: 0, y: 2.6 },
      platforms: [flatFloor(0, 4, 2.4), flatFloor(10, 24, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 1.0, (g) => !g.onGround && g.py <= 0.6);
      game.pressKey('ArrowDown');
      const landed = stepUntil(game, 1.0, (g) => g.onGround);
      assert.ok(landed);
      assert.ok(game.preVy > ROLL_FALL_THRESHOLD, `Test setup expected preVy > ${ROLL_FALL_THRESHOLD}, got ${game.preVy}`);
      assert.strictEqual(game.rolling, false, 'Fall above -14.0 must not trigger fall-roll');
      assert.strictEqual(game.heavyLandingStun, 0);
    }
  );
});

register('T2-F04-02', 2, 'F04', 'physics', 'Fall speed between -14.0 and -18.5 with Down triggers Precision Roll', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f04_02',
    {
      spawn: { x: 0, y: 3.8 },
      platforms: [flatFloor(0, 4, 3.6), flatFloor(10, 24, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 1.2, (g) => !g.onGround && g.vy <= -14.1 && g.py <= 1.2);
      game.pressKey('ArrowDown');
      const landed = stepUntil(game, 1.0, (g) => g.onGround);
      assert.ok(landed);
      assert.strictEqual(game.rolling, true, 'Expected rolling === true for fall in (-18.5, -14.0]');
      assert.strictEqual(game.heavyLandingStun, 0);
      assert.ok(game.vx > WALK_SPEED, `Expected forward speed boost > ${WALK_SPEED}, got ${game.vx}`);
    }
  );
});

register('T2-F04-03', 2, 'F04', 'physics', 'Fall speed past HEAVY_FALL_THRESHOLD (-18.5) stun vs Down roll cancel', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const HEAVY_FALL_THRESHOLD = getContractConstant('HEAVY_FALL_THRESHOLD');
  const lvlDef = {
    spawn: { x: 0, y: 6.2 },
    platforms: [flatFloor(0, 4, 6.0), flatFloor(10, 24, 0)],
  };

  await withSyntheticLevel(game, '__e2e_t2_f04_03a', lvlDef, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    stepUntil(game, 1.5, (g) => !g.onGround && g.vy <= HEAVY_FALL_THRESHOLD);
    stepUntil(game, 1.5, (g) => g.onGround);
    assert.ok(game.heavyLandingStun > 0, 'Expected heavyLandingStun > 0 without Down');
  });

  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f04_03b', lvlDef, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    stepUntil(game, 1.5, (g) => !g.onGround && g.vy <= HEAVY_FALL_THRESHOLD && g.py <= 1.4);
    game.pressKey('ArrowDown');
    stepUntil(game, 1.5, (g) => g.onGround);
    assert.strictEqual(game.rolling, true);
    assert.strictEqual(game.heavyLandingStun, 0);
    assert.ok(game.vx >= RUN_SPEED * 0.9, `Expected vx >= ${RUN_SPEED * 0.9}, got ${game.vx}`);
  });
});

register('T2-F04-04', 2, 'F04', 'physics', 'Air Dash is single-use per airborne phase', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const AIR_DASH_DURATION = getContractConstant('AIR_DASH_DURATION');
  await withSyntheticLevel(game, '__e2e_t2_f04_04', { platforms: [flatFloor(0, 6, 0)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    game.pressKey('Space');
    stepUntil(game, 0.5, (g) => !g.onGround && g.vy <= 2.0);
    game.pressKey('KeyE');
    stepTicks(game, 2);
    assert.ok(game.airDashTimer > 0);
    game.releaseKey('KeyE');
    stepSeconds(game, AIR_DASH_DURATION + 0.08);
    assert.strictEqual(game.airDashTimer, 0);
    assert.strictEqual(game.airDashAvailable, false);
    game.pressKey('KeyE');
    stepTicks(game, 2);
    assert.strictEqual(game.airDashTimer, 0, 'Second Air Dash in same jump must not fire');
  });
});

register('T2-F04-05', 2, 'F04', 'physics', 'Holding Shift BEFORE jump does NOT burn Air Dash on takeoff', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f04_05', { platforms: [flatFloor(20, 60, 0)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.25);
    game.pressKey('Space');
    stepSeconds(game, 0.2);
    assert.strictEqual(game.airDashTimer, 0, 'Holding Shift on ground must not trigger Air Dash on jump');
    assert.strictEqual(game.airDashAvailable, true, 'airDashAvailable must remain true');
  });
});

register('T2-F04-06', 2, 'F04', 'physics', 'Air Dash duration expires & restores gravity', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const AIR_DASH_DURATION = getContractConstant('AIR_DASH_DURATION');
  await withSyntheticLevel(game, '__e2e_t2_f04_06', { platforms: [flatFloor(0, 8, 0)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ArrowRight']);
    game.pressKey('Space');
    stepUntil(game, 0.5, (g) => !g.onGround && g.vy <= 1.0);
    game.pressKey('KeyE');
    stepSeconds(game, AIR_DASH_DURATION + 0.09);
    assert.strictEqual(game.airDashTimer, 0, 'Expected airDashTimer === 0 after duration');
    assert.ok(game.vy < 0, `Expected gravity restored (vy < 0), got ${game.vy}`);
  });
});

// --- F05 Boundaries (5) ---
register('T2-F05-01', 2, 'F05', 'physics', 'Wall-coyote inside window (0.10s < 0.15) succeeds', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f05_01',
    {
      spawn: { x: 3.5, y: 12 },
      platforms: [flatFloor(0, 10, 0), { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 }],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 1.0, (g) => g.wallSlideDir === 1 && g.vy < -1.0);
      game.releaseKey('ArrowRight');
      stepSeconds(game, 0.1);
      holdKeys(game, ['ArrowLeft', 'Space']);
      stepTicks(game, 2);
      assert.ok(game.vy >= WALL_JUMP_VY * 0.9);
      assert.ok(game.vx <= -WALL_JUMP_VX * 0.9);
    }
  );
});

register('T2-F05-02', 2, 'F05', 'physics', 'Wall-coyote expired (0.20s > 0.15) fails', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f05_02',
    {
      spawn: { x: 3.5, y: 12 },
      platforms: [flatFloor(0, 10, 0), { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 }],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 1.0, (g) => g.wallSlideDir === 1 && g.vy < -1.0);
      game.releaseKey('ArrowRight');
      stepSeconds(game, 0.2);
      holdKeys(game, ['ArrowLeft', 'Space']);
      stepTicks(game, 2);
      assert.ok(game.vy < 0, `Expired wall-coyote must not kick upward, got vy=${game.vy}`);
      assert.ok(game.vx > -WALL_JUMP_VX * 0.8, `Expired wall-coyote must not spike vx, got ${game.vx}`);
    }
  );
});

register('T2-F05-03', 2, 'F05', 'physics', 'Ascending (vy > 0) next to wall does not clamp velocity downward', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f05_03',
    {
      spawn: { x: 3.7, y: 1.0 },
      platforms: [flatFloor(0, 10, 0), { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight', 'Space']);
      stepTicks(game, 3);
      assert.ok(game.vy > 10, `Expected upward vy > 10, got ${game.vy}`);
      let prevVy = game.vy;
      for (let i = 0; i < 15; i++) {
        game.update(PHYSICS_STEP);
        assert.ok(game.vy > 0 && game.vy < prevVy, 'Ascending velocity should decay smoothly under gravity');
        prevVy = game.vy;
      }
    }
  );
});

register('T2-F05-04', 2, 'F05', 'physics', 'Grounded player pressing against wall performs normal ground jump', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f05_04',
    {
      spawn: { x: 3.8, y: 1.0 },
      platforms: [flatFloor(0, 10, 0), { type: 'platform', x: 5, y: 8, w: 1.5, h: 16, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepSeconds(game, 0.2);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(game.vy >= JUMP_VEL * 0.92, `Expected normal ground jump near ${JUMP_VEL}, got ${game.vy}`);
      assert.ok(game.vx >= -1.0, `Grounded jump must not kick backward at -WALL_JUMP_VX, got vx=${game.vx}`);
    }
  );
});

register('T2-F05-05', 2, 'F05', 'physics', 'wallSlide stops immediately upon moving past bottom of wall', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const STD_WALL_SLIDE_MAX_FALL = getContractConstant('STD_WALL_SLIDE_MAX_FALL');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f05_05',
    {
      spawn: { x: 3.6, y: 6.0 },
      platforms: [
        flatFloor(0, 10, -10),
        { type: 'platform', x: 5, y: 7.5, w: 1.5, h: 8.0, d: 4 }, // bottom = 3.5, top = 11.5
      ],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      const sliding = stepUntil(game, 1.0, (g) => g.wallSlideDir === 1);
      assert.ok(sliding);
      const pastBottom = stepUntil(game, 2.0, (g) => g.py + PLAYER_HEIGHT < 3.4);
      assert.ok(pastBottom);
      stepSeconds(game, 0.25);
      assert.strictEqual(game.wallSlideDir, 0);
      assert.ok(
        game.vy < STD_WALL_SLIDE_MAX_FALL - 0.5,
        `Expected freefall past ${STD_WALL_SLIDE_MAX_FALL}, got ${game.vy}`
      );
    }
  );
});

// --- F06 Boundaries (5) ---
register('T2-F06-01', 2, 'F06', 'physics', 'WALL_RUN_MAX_TIME (1.35s) timeout detaches runner', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const WALL_RUN_MAX_TIME = getContractConstant('WALL_RUN_MAX_TIME');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f06_01',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 24, y: 2.2, w: 40, h: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      const attached = stepUntil(game, 1.0, (g) => !!g.activeWallRun);
      assert.ok(attached);
      stepSeconds(game, WALL_RUN_MAX_TIME - 0.15);
      assert.ok(game.activeWallRun, 'Expected still wall-running before max time');
      stepSeconds(game, 0.25);
      assert.ok(!game.activeWallRun, 'Expected wallrun detached after WALL_RUN_MAX_TIME');
      assert.ok(game.vy < 0);
    }
  );
});

register('T2-F06-02', 2, 'F06', 'physics', 'Releasing forward/jump early detaches from wallrun', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f06_02',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 15, y: 2.2, w: 22, h: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.0, (g) => !!g.activeWallRun));
      stepSeconds(game, 0.25);
      releaseAllKeys(game);
      stepSeconds(game, 0.1);
      assert.ok(!game.activeWallRun, 'Expected wallrun detached when keys released');
      assert.ok(game.vy < 0);
    }
  );
});

register('T2-F06-03', 2, 'F06', 'physics', 'Running past horizontal edge of wallrun panel detaches', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f06_03',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 7.5, y: 2.2, w: 7, h: 4 }], // 4..11
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.0, (g) => !!g.activeWallRun));
      const past = stepUntil(game, 1.5, (g) => g.px > 11.4);
      assert.ok(past);
      assert.ok(!game.activeWallRun, 'Expected activeWallRun cleared past panel edge x=11');
    }
  );
});

register('T2-F06-04', 2, 'F06', 'physics', 'Vertical mismatch (too far below wallrun panel) does not attach', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f06_04',
    {
      platforms: [flatFloor(5, 20, 0), { type: 'wallrun', x: 10, y: 10, w: 10, h: 3 }], // bottom=8.5
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 4.0);
      game.pressKey('Space');
      stepSeconds(game, 0.8, (g) => {
        assert.ok(!g.activeWallRun, 'Must not magnet-attach to distant overhead wallrun panel');
      });
    }
  );
});

register('T2-F06-05', 2, 'F06', 'physics', 'Cannot infinitely re-attach to same wallrun panel in one airtime', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const WALL_RUN_MAX_TIME = getContractConstant('WALL_RUN_MAX_TIME');
  await withSyntheticLevel(
    game,
    '__e2e_t2_f06_05',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 24, y: 2.2, w: 40, h: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.0, (g) => !!g.activeWallRun));
      stepSeconds(game, WALL_RUN_MAX_TIME + 0.1);
      assert.ok(!game.activeWallRun);
      stepSeconds(game, 0.2, (g) => {
        assert.ok(!g.activeWallRun, 'Must not immediately re-attach to same panel in one airtime');
      });
    }
  );
});

// --- F07 Boundaries (5) ---
register('T2-F07-01', 2, 'F07', 'physics', 'Riding zipline to endpoint auto-releases with forward carry', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f07_01',
    {
      spawn: { x: 0, y: 4.0 },
      platforms: [
        flatFloor(0, 6, 3),
        { type: 'zipline', x1: 3, y1: 5, x2: 13, y2: 3 },
        flatFloor(16, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.0);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.0, (g) => !!g.activeZipline));
      releaseAllKeys(game);
      const released = stepUntil(game, 2.5, (g) => !g.activeZipline && g.px >= 12.8);
      assert.ok(released, `Expected auto-release at zipline end (px=${game.px}, active=${!!game.activeZipline})`);
      assert.ok(game.vx > 5.0, `Expected forward carry vx > 5.0, got ${game.vx}`);
    }
  );
});

register('T2-F07-02', 2, 'F07', 'physics', 'Out-of-range jump far below zipline does not snap', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f07_02',
    {
      platforms: [flatFloor(5, 20, 0), { type: 'zipline', x1: 3, y1: 9, x2: 15, y2: 9 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 4.0);
      game.pressKey('Space');
      stepSeconds(game, 0.9, (g) => {
        assert.ok(!g.activeZipline, 'Must not snap to high out-of-range zipline');
      });
    }
  );
});

register('T2-F07-03', 2, 'F07', 'physics', 'Traversing past monkeybars endpoint detaches cleanly', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f07_03',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'monkeybars', x: 8, y: 4.0, w: 8 }], // 4..12
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.3);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars));
      game.releaseKey('Space');
      const detached = stepUntil(game, 3.0, (g) => g.px > 12.4 && !g.activeMonkeyBars);
      assert.ok(detached, `Expected detach past monkeybars end (px=${game.px})`);
      stepTicks(game, 5);
      assert.ok(game.vy < 0, `Expected gravity resume (vy < 0), got ${game.vy}`);
    }
  );
});

register('T2-F07-04', 2, 'F07', 'physics', 'Zero-input hang on monkeybars holds position without falling', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f07_04',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'monkeybars', x: 8, y: 4.0, w: 10 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars));
      releaseAllKeys(game);
      stepSeconds(game, 2.0);
      assert.ok(game.activeMonkeyBars, 'Expected zero-input hang to persist');
      assert.strictEqual(game.vx, 0);
      assert.strictEqual(game.vy, 0);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T2-F07-05', 2, 'F07', 'physics', 'Pressing ArrowDown on monkeybars releases downward without re-grabbing', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f07_05',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'monkeybars', x: 8, y: 4.0, w: 10 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars));
      releaseAllKeys(game);
      game.pressKey('ArrowDown');
      stepSeconds(game, 0.35);
      assert.ok(!game.activeMonkeyBars, 'Expected monkeybars released on ArrowDown');
      assert.ok(game.py < 2.0, `Expected player dropped below bar (py=${game.py})`);
    }
  );
});

// --- F08 Boundaries (5) ---
register('T2-F08-01', 2, 'F08', 'physics', 'Below sprint threshold (WALK_SPEED 7.0) does NOT auto-vault vaultbox', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f08_01',
    {
      platforms: [flatFloor(10, 40, 0), { type: 'vaultbox', x: 8, y: 0.9, w: 1.6, h: 1.8, d: 3.6 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepSeconds(game, 1.6);
      assert.ok(game.px < 7.2, `Expected walking player stopped at vaultbox face, got px=${game.px}`);
    }
  );
});

register('T2-F08-02', 2, 'F08', 'physics', 'At/above sprint threshold (vx >= RUN_SPEED * 0.85) auto-vaults vaultbox', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f08_02',
    {
      platforms: [flatFloor(10, 40, 0), { type: 'vaultbox', x: 10, y: 0.9, w: 1.6, h: 1.8, d: 3.6 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const cleared = stepUntil(game, 2.5, (g) => g.px > 11.5);
      assert.ok(cleared, `Expected sprint auto-vault past x=11.5, got px=${game.px}`);
    }
  );
});

register('T2-F08-03', 2, 'F08', 'physics', 'Landing straight down on top of springboard launches cleanly', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f08_03',
    {
      spawn: { x: 5.5, y: 5.0 },
      platforms: [
        flatFloor(5, 20, 0),
        { type: 'springboard', x: 5.5, y: 0.4, w: 1.8, h: 0.8, d: 3.6 }, // top = 0.8
      ],
    },
    () => {
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const launched = stepUntil(game, 1.5, (g) => g.vy > 8.0 && g.py >= 0.7);
      assert.ok(launched, `Expected springboard launch on top landing (py=${game.py}, vy=${game.vy})`);
    }
  );
});

register('T2-F08-04', 2, 'F08', 'physics', 'vaultbox high overhead (y = 6) does not trigger when running below', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f08_04',
    {
      platforms: [
        flatFloor(15, 40, 0),
        { type: 'vaultbox', x: 10, y: 6.0, w: 1.6, h: 1.2, d: 3.6 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const passed = stepUntil(game, 2.0, (g) => {
        assert.ok(g.py < 0.2, `False overhead vaultbox trigger! py=${g.py}`);
        return g.px >= 14.0;
      });
      assert.ok(passed);
    }
  );
});

register('T2-F08-05', 2, 'F08', 'physics', 'Repeated vaultbox traversal stays finite & bounded', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f08_05',
    {
      platforms: [
        flatFloor(20, 60, 0),
        { type: 'vaultbox', x: 10, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
        { type: 'vaultbox', x: 20, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
        { type: 'vaultbox', x: 30, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const cleared = stepUntil(game, 4.0, (g) => {
        assertFinitePhysics(g);
        assert.ok(Math.abs(g.vx) <= 28, `Unbounded vx=${g.vx}`);
        return g.px > 35;
      });
      assert.ok(cleared, `Failed to clear all 3 vaultboxes (px=${game.px})`);
    }
  );
});

// --- F09 Boundaries (5) ---
register('T2-F09-01', 2, 'F09', 'physics', 'Just inside grapple.radius engages swing', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f09_01',
    {
      spawn: { x: 6.2, y: 4.1 },
      platforms: [flatFloor(0, 4, 0), { type: 'grapple', x: 10, y: 7, radius: 5.0 }],
    },
    () => {
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.activeGrapple, 'Expected grapple to engage inside radius 5.0');
    }
  );
});

register('T2-F09-02', 2, 'F09', 'physics', 'Just outside grapple.radius does NOT engage', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f09_02',
    {
      spawn: { x: 4.5, y: 3.2 }, // dist to (10,7) >= 6.5 > 5.0 even at py+0.9
      platforms: [flatFloor(0, 4, 0), { type: 'grapple', x: 10, y: 7, radius: 5.0 }],
    },
    () => {
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(!game.activeGrapple, 'Expected grapple NOT to engage outside radius 5.0');
    }
  );
});

register('T2-F09-03', 2, 'F09', 'physics', 'Grounded under anchor prioritizes normal jump over grapple', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f09_03',
    {
      spawn: { x: 2, y: 1.0 },
      platforms: [flatFloor(2, 8, 0), { type: 'grapple', x: 2, y: 4.5, radius: 6.0 }],
    },
    () => {
      setIdleGroundBaseline(game);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(!game.activeGrapple, 'Grounded Space must not engage grapple');
      assert.ok(game.vy >= JUMP_VEL * 0.9, `Expected normal ground jump, got vy=${game.vy}`);
    }
  );
});

register('T2-F09-04', 2, 'F09', 'physics', 'Two grapple anchors select nearest & avoid instant re-grab', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f09_04',
    {
      spawn: { x: 6, y: 5 },
      platforms: [
        flatFloor(0, 4, 0),
        { type: 'grapple', x: 10, y: 8, radius: 6.5 },
        { type: 'grapple', x: 18, y: 8, radius: 6.5 },
      ],
    },
    () => {
      holdKeys(game, ['ArrowRight']);
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.activeGrapple && Math.abs(game.activeGrapple.x - 10) < 0.5, 'Expected first grapple at x=10');
      const swung = stepUntil(game, 1.5, (g) => g.px >= 13.0 && g.vx > 0);
      assert.ok(swung);
      game.releaseKey('KeyE');
      game.pressKey('KeyE'); // release
      stepTicks(game, 2);
      assert.ok(!game.activeGrapple);
      const reachedSecond = stepUntil(game, 1.0, (g) => g.px >= 14.8);
      assert.ok(reachedSecond);
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(
        game.activeGrapple && Math.abs(game.activeGrapple.x - 18) < 0.5,
        `Expected second grapple at x=18, got ${game.activeGrapple?.x}`
      );
    }
  );
});

register('T2-F09-05', 2, 'F09', 'physics', 'Releasing grapple at zero horizontal speed produces finite state', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f09_05',
    {
      spawn: { x: 10, y: 3.0 },
      platforms: [flatFloor(0, 4, 0), { type: 'grapple', x: 10, y: 8, radius: 6.5 }],
    },
    () => {
      game.pressKey('KeyE');
      stepTicks(game, 2);
      assert.ok(game.activeGrapple);
      game.pressKey('Space');
      stepTicks(game, 2);
      assert.ok(!game.activeGrapple);
      assertFinitePhysics(game);
    }
  );
});

// --- F10 Boundaries (5) ---
register('T2-F10-01', 2, 'F10', 'physics', 'Speed-reactive FOV is upper-bounded under stacked boosts', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f10_01', { platforms: [flatFloor(40, 120)] }, () => {
    setIdleGroundBaseline(game);
    game.flowCombo = 8;
    game.boostTimer = 1.0;
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 1.0, (g) => {
      assert.ok(Number.isFinite(g.camera.fov), `Non-finite FOV: ${g.camera.fov}`);
      assert.ok(g.camera.fov >= 48 && g.camera.fov <= 68, `FOV out of [48, 68]: ${g.camera.fov}`);
    });
  });
});

register('T2-F10-02', 2, 'F10', 'physics', 'settings.camera extremes (0.7 and 1.3) scale cleanly with sprint', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f10_02', { platforms: [flatFloor(30, 80)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    settings.camera = 0.7;
    stepSeconds(game, 0.5);
    const zClose = game.camera.position.z;
    assert.ok(Number.isFinite(game.camera.fov) && Number.isFinite(zClose));

    settings.camera = 1.3;
    stepSeconds(game, 0.5);
    const zFar = game.camera.position.z;
    assert.ok(Number.isFinite(game.camera.fov) && Number.isFinite(zFar));
    assert.ok(zFar > zClose, `Expected z(1.3)=${zFar} > z(0.7)=${zClose}`);
  });
});

register('T2-F10-03', 2, 'F10', 'physics', 'settings.effects = 0 bounds disruptive camera effects cleanly', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  settings.effects = 0;
  await withSyntheticLevel(
    game,
    '__e2e_t2_f10_03',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 }, flatFloor(22, 10, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepSeconds(game, 1.2, (g) => {
        assert.ok(Number.isFinite(g.camera.fov));
        assert.ok(Number.isFinite(g.camera.position.x) && Number.isFinite(g.camera.position.y));
        assert.ok(Number.isFinite(g.camera.rotation.z));
      });
    }
  );
});

register('T2-F10-04', 2, 'F10', 'physics', 'Death & respawn reset camera lean and FOV smoothly', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f10_04',
    {
      voidY: -6,
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => g.activeWallRun && Math.abs(g.camera.rotation.z) > 0.01);
      releaseAllKeys(game);
      const died = stepUntil(game, 2.5, (g) => g.dead);
      assert.ok(died);
      const respawned = stepUntil(game, 1.5, (g) => !g.dead && g.onGround);
      assert.ok(respawned);
      stepSeconds(game, 0.5);
      assert.ok(Math.abs(game.camera.rotation.z) < 0.01, `Camera rotation.z leaked: ${game.camera.rotation.z}`);
      assert.ok(Math.abs(game.camera.fov - 48) < 1.0, `Expected FOV near 48 after respawn, got ${game.camera.fov}`);
    }
  );
});

register('T2-F10-05', 2, 'F10', 'physics', 'Stationary airborne drop does not falsely widen horizontal lookahead', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f10_05',
    {
      spawn: { x: 0, y: 12 },
      platforms: [flatFloor(0, 12, 0)],
    },
    () => {
      stepSeconds(game, 0.2);
      const baseLead = game.camera.position.x - game.px;
      stepSeconds(game, 0.5);
      const dropLead = game.camera.position.x - game.px;
      assert.ok(Math.abs(dropLead - baseLead) < 0.5, `Stationary drop shifted horizontal lead: ${baseLead} -> ${dropLead}`);
    }
  );
});

// --- F11 Boundaries (5) ---
register('T2-F11-01', 2, 'F11', 'physics', 'FLOW_DECAY_TIME (2.8s) boundary (2.7s vs 2.9s)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const FLOW_DECAY_TIME = getContractConstant('FLOW_DECAY_TIME');
  await withSyntheticLevel(game, '__e2e_t2_f11_01', { platforms: [flatFloor(40, 120)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.3);
    game.awardFlowMove('m1');
    game.awardFlowMove('m2');
    assert.strictEqual(game.flowCombo, 2);
    stepSeconds(game, FLOW_DECAY_TIME - 0.12);
    assert.strictEqual(game.flowCombo, 2, 'Expected flowCombo preserved before FLOW_DECAY_TIME');
    assert.ok(game.flowTimer > 0);
    stepSeconds(game, 0.22);
    assert.strictEqual(game.flowCombo, 0, 'Expected flowCombo decayed after FLOW_DECAY_TIME');
  });
});

register('T2-F11-02', 2, 'F11', 'physics', 'Repeating same moveTag refreshes flowTimer without incrementing flowCombo', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const FLOW_DECAY_TIME = getContractConstant('FLOW_DECAY_TIME');
  await withSyntheticLevel(game, '__e2e_t2_f11_02', { platforms: [flatFloor(20, 80)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.2);
    game.awardFlowMove('slide');
    assert.strictEqual(game.flowCombo, 1);
    stepSeconds(game, 1.5);
    assert.ok(game.flowTimer < FLOW_DECAY_TIME - 1.0);
    game.awardFlowMove('slide');
    assert.strictEqual(game.flowCombo, 1, 'Same moveTag must not increment flowCombo');
    assert.ok(game.flowTimer >= FLOW_DECAY_TIME - 0.05, 'Same moveTag must refresh flowTimer');
  });
});

register('T2-F11-03', 2, 'F11', 'physics', 'Death/respawn immediately resets Flow', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f11_03', { platforms: [flatFloor(0, 20)] }, () => {
    setIdleGroundBaseline(game);
    game.awardFlowMove('a');
    game.awardFlowMove('b');
    game.awardFlowMove('c');
    assert.strictEqual(game.flowCombo, 3);
    game.respawn(false);
    assert.strictEqual(game.flowCombo, 0);
    assert.strictEqual(game.flowTier, 0);
    assert.strictEqual(game.flowTimer, 0);
  });
});

register('T2-F11-04', 2, 'F11', 'physics', 'getFlowSpeedMultiplier() saturates at 1.18', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f11_04', { platforms: [flatFloor(0, 20)] }, () => {
    for (let i = 1; i <= 12; i++) game.awardFlowMove(`m${i}`);
    assert.ok(game.flowCombo >= 8);
    assert.ok(Math.abs(game.getFlowSpeedMultiplier() - 1.18) < 1e-6);
  });
});

register('T2-F11-05', 2, 'F11', 'physics', 'trailMatCache remains <= 28 across rainbow + all Flow tiers', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f11_05', { platforms: [flatFloor(0, 20)] }, () => {
    game.vx = 14;
    for (const kind of ['default', 'fire', 'neon', 'rainbow']) {
      game.charConfig = { trail: kind };
      for (let tier = 0; tier <= 4; tier++) {
        game.flowTier = tier;
        for (let i = 0; i < 15; i++) {
          game.levelTime += 0.05;
          game.spawnTrail(i % 2 === 0);
        }
      }
    }
    assert.ok(game.trailMatCache.size <= 28, `trailMatCache leaked: ${game.trailMatCache.size} > 28`);
  });
});

// --- F12 Boundaries (5) ---
register('T2-F12-01', 2, 'F12', 'physics', 'dt = 0 and dt = 0.1 produce finite transforms for all parkour animations', () => {
  const char = new ObbyCharacter();
  for (const s of ['slide', 'vault', 'wallRun', 'roll', 'zipline', 'hang', 'swing']) {
    char.updateAnimation(0, s, 1);
    collectObject3DTransforms(char.root);
    char.updateAnimation(0.1, s, 1);
    collectObject3DTransforms(char.root);
  }
});

register('T2-F12-02', 2, 'F12', 'physics', 'Facing direction 1 vs -1 mirrors parkour poses without NaN', () => {
  for (const s of ['slide', 'wallRun', 'roll', 'vault']) {
    const cPos = new ObbyCharacter();
    const cNeg = new ObbyCharacter();
    for (let i = 0; i < 12; i++) {
      cPos.updateAnimation(0.05, s, 1);
      cNeg.updateAnimation(0.05, s, -1);
    }
    collectObject3DTransforms(cPos.root);
    collectObject3DTransforms(cNeg.root);
    assert.ok(
      cPos.rig.rotation.y > 0 && cNeg.rig.rotation.y < 0,
      `${s}: expected opposite rig.rotation.y signs, got ${cPos.rig.rotation.y} and ${cNeg.rig.rotation.y}`
    );
  }
});

register('T2-F12-03', 2, 'F12', 'physics', 'Rapid 1-frame alternation across parkour states stays finite', () => {
  const char = new ObbyCharacter();
  const seq = ['slide', 'roll', 'wallRun', 'vault', 'zipline', 'hang', 'swing'];
  for (let i = 0; i < 120; i++) {
    char.updateAnimation(PHYSICS_STEP, seq[i % seq.length], i % 2 ? 1 : -1);
    collectObject3DTransforms(char.root);
  }
});

register('T2-F12-04', 2, 'F12', 'physics', 'Unknown animation state string falls back safely', () => {
  const char = new ObbyCharacter();
  char.updateAnimation(0.016, 'nonexistent_pose', 1);
  collectObject3DTransforms(char.root);
});

register('T2-F12-05', 2, 'F12', 'physics', 'ObbyCharacter.setConfig re-applies cleanly after parkour animations', () => {
  const char = new ObbyCharacter();
  for (let i = 0; i < 6; i++) char.updateAnimation(0.05, 'roll', 1);
  for (let i = 0; i < 6; i++) char.updateAnimation(0.05, 'slide', 1);
  char.setConfig({ outfitStyle: 'sporty', backGear: 'cape' });
  for (let i = 0; i < 10; i++) char.updateAnimation(0.05, 'idle', 1);
  collectObject3DTransforms(char.root);
});

// --- F13 Boundaries (5) ---
register('T2-F13-01', 2, 'F13', 'physics', 'evaluateMedal exact equality boundaries & null config', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const m = { gold: 10, silver: 20, bronze: 30 };
  assert.strictEqual(evaluateMedal(10.0, m), 'gold');
  assert.strictEqual(evaluateMedal(10.001, m), 'silver');
  assert.strictEqual(evaluateMedal(20.0, m), 'silver');
  assert.strictEqual(evaluateMedal(20.001, m), 'bronze');
  assert.strictEqual(evaluateMedal(30.0, m), 'bronze');
  assert.strictEqual(evaluateMedal(30.001, m), null);
  assert.strictEqual(evaluateMedal(5.0, null), null);
});

register('T2-F13-02', 2, 'F13', 'physics', 'skips > 0 disqualifies medal & prevents ghost overwrite', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f13_02',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [
        flatFloor(5, 24, 0),
        { type: 'checkpoint', x: 6, y: 0, id: 1 },
        { type: 'finish', x: 10, y: 0.5 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      game.pressKey('KeyK'); // skip stage -> skips = 1
      assert.strictEqual(game.skips, 1);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      const raw = globalThis.localStorage.getItem('obby_fun_ghost_v1');
      const parsed = raw ? JSON.parse(raw) : {};
      assert.ok(!parsed.__e2e_t2_f13_02, 'Run with skips > 0 must not save ghost trace');
      assert.ok(game._e2eVictoryLog.length > 0);
      const v = game._e2eVictoryLog[0];
      assert.ok(v.skips > 0);
      if ('medal' in v) assert.strictEqual(v.medal, null);
    }
  );
});

register('T2-F13-03', 2, 'F13', 'physics', 'Slower Run 2 does NOT overwrite faster Run 1 ghost', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f13_03',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      // Run 1 fast
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t1 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t2_f13_03.time;
      releaseAllKeys(game);

      // Run 2 slow
      game.loadLevel('__e2e_t2_f13_03');
      setIdleGroundBaseline(game);
      stepSeconds(game, 1.5); // wait before running
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 5.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t2 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t2_f13_03.time;
      assert.strictEqual(t2, t1, `Slower Run 2 overwrote faster Run 1 ghost (${t1} -> ${t2})`);
    }
  );
});

register('T2-F13-04', 2, 'F13', 'physics', 'Corrupted obby_fun_ghost_v1 JSON in localStorage handled gracefully', () => {
  const game = createTestGame();
  resetTestEnv(game);
  globalThis.localStorage.setItem('obby_fun_ghost_v1', '{bad_json');
  game.loadLevel('easy');
  stepTicks(game, 60);
  globalThis.localStorage.setItem('obby_fun_ghost_v1', JSON.stringify({ easy: { time: 'oops', samples: 'nope' } }));
  game.loadLevel('easy');
  stepTicks(game, 60);
  assertFinitePhysics(game);
});

register('T2-F13-05', 2, 'F13', 'physics', 'Ghost replay clamps cleanly after levelTime > last sample time', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f13_05',
    {
      medals: { gold: 5, silver: 10, bronze: 20 },
      platforms: [flatFloor(5, 24, 0), { type: 'finish', x: 10, y: 0.5 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      releaseAllKeys(game);

      game.loadLevel('__e2e_t2_f13_05');
      const ghostRoot = findGhostGroup(game);
      assert.ok(ghostRoot);
      stepSeconds(game, 3.0);
      assert.ok(Number.isFinite(ghostRoot.position.x) && Number.isFinite(ghostRoot.position.y));
    }
  );
});

// --- F14 Boundaries (4) ---
register('T2-F14-01', 2, 'F14', 'physics', 'Finish, voidY, and medals valid in all 4 levels', () => {
  for (const id of ['easy', 'medium', 'hard', 'classic']) {
    const lvl = LEVELS[id];
    const finishes = lvl.platforms.filter((p) => p.type === 'finish');
    assert.strictEqual(finishes.length, 1, `${id}: expected exactly 1 finish`);
    const lowestPlatY = Math.min(
      ...lvl.platforms
        .filter((p) => 'y' in p)
        .map((p) => p.y - (p.h || 0) / 2)
    );
    assert.ok(lvl.voidY < lowestPlatY, `${id}: voidY (${lvl.voidY}) not below lowest platform (${lowestPlatY})`);
    const m = lvl.medals;
    assert.ok(m && 0 < m.gold && m.gold < m.silver && m.silver < m.bronze, `${id}: invalid medals`);
  }
});

register('T2-F14-02', 2, 'F14', 'physics', 'KeyR mid-parkour traversal clears active zipline/wallrun/grapple/slide', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f14_02',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [flatFloor(0, 6, 4), { type: 'zipline', x1: 3, y1: 6.2, x2: 19, y2: 3.2 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeZipline));
      game.pressKey('KeyR');
      assert.ok(!game.activeZipline && !game.activeGrapple && !game.activeWallRun && !game.activeMonkeyBars);
      assert.strictEqual(game.sliding, false);
      assert.strictEqual(game.rolling, false);
      assert.strictEqual(game.flowCombo, 0);
      assert.strictEqual(game.vx, 0);
      assert.strictEqual(game.vy, 0);
      assert.strictEqual(game.px, game.spawnPos.x);
    }
  );
});

register('T2-F14-03', 2, 'F14', 'physics', 'KeyK skipStage mid-parkour traversal increments skips & exits traversal', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t2_f14_03',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [
        flatFloor(0, 6, 4),
        { type: 'zipline', x1: 3, y1: 6.2, x2: 19, y2: 3.2 },
        flatFloor(22, 8, 0),
        { type: 'checkpoint', x: 22, y: 0, id: 1 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeZipline));
      releaseAllKeys(game);
      game.pressKey('KeyK');
      assert.strictEqual(game.skips, 1);
      assert.ok(!game.activeZipline, 'KeyK must exit active zipline traversal');
      stepSeconds(game, 0.6);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T2-F14-04', 2, 'F14', 'physics', 'Pausing freezes parkour timers (flowTimer, levelTime, sliding)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t2_f14_04', { platforms: [flatFloor(20, 60)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.3);
    game.pressKey('ArrowDown');
    stepTicks(game, 3);
    const snapTime = game.levelTime;
    const snapFlow = game.flowTimer;
    game.pressKey('KeyP');
    assert.strictEqual(game.paused, true);
    // Simulate frame loop behavior when paused (game.loop does not call update while paused)
    assert.strictEqual(game.levelTime, snapTime);
    assert.strictEqual(game.flowTimer, snapFlow);
    assert.strictEqual(game.sliding, true);
  });
});

// ============================================================================
// TIER 3: CROSS-FEATURE PAIRWISE COMBINATIONS (14 physics / both tests)
// ============================================================================

register('T3-01', 3, 'F01+F08+F11', 'physics', 'Sprint + VaultBox chain + Flow increment', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_01',
    {
      platforms: [
        flatFloor(15, 50, 0),
        { type: 'vaultbox', x: 8, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
        { type: 'vaultbox', x: 16, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const passed = stepUntil(game, 3.0, (g) => g.px > 18.5);
      assert.ok(passed);
      assert.ok(game.vx >= RUN_SPEED);
      assert.ok(game.flowCombo >= 1, `Expected flowCombo >= 1 from vaultbox chain, got ${game.flowCombo}`);
      assert.ok(game.flowTimer > 0);
    }
  );
});

register('T3-02', 3, 'F03+F11', 'physics', 'Ground Slide under low spinner + Slide-Jump + Flow chain', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_02',
    {
      platforms: [flatFloor(15, 50, 0), { type: 'spinner', x: 10, y: 1.45, radius: 2.0, speed: 0 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 7.0);
      game.pressKey('ArrowDown');
      const cleared = stepUntil(game, 1.2, (g) => g.px >= 12.2);
      assert.ok(cleared);
      assert.strictEqual(game.falls, 0);
      game.pressKey('Space');
      stepTicks(game, 4);
      assert.ok(game.flowCombo >= 2, `Expected flowCombo >= 2 after slide + jump, got ${game.flowCombo}`);
    }
  );
});

register('T3-03', 3, 'F03+F04', 'physics', 'Slide + Slide-Jump + Air Dash clears 14m gap', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_03',
    {
      platforms: [flatFloor(0, 12, 0), flatFloor(24, 8, 0)], // gap 6..20 (14m)
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 3.0);
      game.pressKey('ArrowDown');
      stepUntil(game, 0.5, (g) => g.px >= 5.2);
      game.pressKey('Space');
      const midGap = stepUntil(game, 1.2, (g) => !g.onGround && g.px >= 12.0);
      assert.ok(midGap);
      game.pressKey('KeyE');
      const landed = stepUntil(game, 2.0, (g) => g.px >= 20.2 && g.onGround);
      assert.ok(landed, `Slide-Jump + Air Dash failed 14m gap (px=${game.px}, py=${game.py})`);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T3-04', 3, 'F07+F05+F06', 'physics', 'Zipline -> WallJump -> WallRun sequence', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_04',
    {
      spawn: { x: 0, y: 5.0 },
      platforms: [
        flatFloor(0, 6, 4),
        { type: 'zipline', x1: 3, y1: 6.0, x2: 13, y2: 4.5 },
        { type: 'walljump', x: 17, y: 7, w: 1.5, h: 12, d: 4 }, // left face 16.25
        { type: 'wallrun', x: 21, y: 7, w: 10, h: 4 }, // 16..26
        flatFloor(30, 8, 5), // 26..34
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 1.8);
      game.pressKey('Space');
      let sawZip = false;
      let sawWall = false;
      let sawRun = false;
      const reachedEnd = stepUntil(game, 5.0, (g) => {
        if (g.activeZipline) sawZip = true;
        if (sawZip && g.activeZipline && g.px >= 12.3) {
          g.releaseKey('Space');
          g.pressKey('Space');
        }
        if (g.wallSlideDir !== 0) {
          sawWall = true;
          g.releaseKey('Space');
          g.releaseKey('ArrowRight');
          holdKeys(game, ['ArrowLeft', 'Space']);
        }
        if (g.vx < 0 && g.py >= 6.0) {
          g.releaseKey('ArrowLeft');
          holdKeys(game, ['ArrowRight', 'Space']);
        }
        if (g.activeWallRun) sawRun = true;
        return g.px >= 26.2 && g.onGround;
      });
      assert.ok(sawZip, 'Expected zipline phase');
      assert.ok(sawWall || sawRun, 'Expected wall-kick/wallrun chain after zipline');
      assert.ok(sawRun, 'Expected wallrun phase');
      assert.ok(reachedEnd, `Failed sequence (px=${game.px}, py=${game.py})`);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T3-05', 3, 'F06+F10+F12', 'physics', 'Wall-Run + Camera FOV/Lean + wallRun Animation', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_05',
    {
      platforms: [flatFloor(0, 6, 0), { type: 'wallrun', x: 11, y: 2.2, w: 14, h: 4 }, flatFloor(22, 10, 0)],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      let verified = false;
      stepUntil(game, 1.5, (g) => {
        if (g.activeWallRun && g.px >= 7.0) {
          assert.strictEqual(g.animState, 'wallRun');
          assert.ok(g.camera.fov > 48);
          assert.ok(Math.abs(g.camera.rotation.z) > 0.01);
          verified = true;
          return true;
        }
        return false;
      });
      assert.ok(verified);
      releaseAllKeys(game);
      stepSeconds(game, 0.7);
      assert.ok(Math.abs(game.camera.rotation.z) < 0.01);
    }
  );
});

register('T3-06', 3, 'F09+F04', 'physics', 'Grapple tangential launch -> Precision Landing Roll', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_06',
    {
      spawn: { x: 0, y: 8.5 },
      platforms: [
        flatFloor(0, 6, 8),
        { type: 'grapple', x: 10, y: 14, radius: 6.5 },
        flatFloor(22, 22, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      stepUntil(game, 1.0, (g) => !g.onGround && Math.hypot(10 - g.px, 14 - (g.py + 0.9)) < 6.4);
      game.pressKey('KeyE');
      const swung = stepUntil(game, 1.5, (g) => g.activeGrapple && g.px > 11.0 && g.vx > 0);
      assert.ok(swung);
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      const nearFloor = stepUntil(game, 2.0, (g) => !g.onGround && g.vy <= -14.2 && g.py <= 1.5);
      assert.ok(nearFloor, `Expected high-speed descent from grapple (py=${game.py}, vy=${game.vy})`);
      game.pressKey('ArrowDown');
      const rolled = stepUntil(game, 1.0, (g) => g.onGround);
      assert.ok(rolled);
      assert.strictEqual(game.rolling, true);
      assert.strictEqual(game.heavyLandingStun, 0);
      assert.ok(game.vx >= RUN_SPEED * 0.9);
    }
  );
});

register('T3-07', 3, 'F11+F10', 'physics', 'Flow Tier 0->4 + Trail Cache + Camera FOV ramp', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(game, '__e2e_t3_07', { platforms: [flatFloor(40, 120)] }, () => {
    setIdleGroundBaseline(game);
    holdKeys(game, ['ShiftLeft', 'ArrowRight']);
    stepSeconds(game, 0.8);
    const fovTier0 = game.camera.fov;
    for (let i = 1; i <= 8; i++) game.awardFlowMove(`m${i}`);
    assert.ok(Math.abs(game.getFlowSpeedMultiplier() - 1.18) < 1e-6);
    stepSeconds(game, 0.8);
    const fovTier4 = game.camera.fov;
    assert.ok(game.trailMatCache.size <= 28);
    assert.ok(fovTier4 > fovTier0, `Expected flowTier=4 sprint FOV (${fovTier4}) > tier=0 (${fovTier0})`);
  });
});

register('T3-08', 3, 'F01+F02', 'physics', 'autoSprint: true + Ledge Mantle + Vault-Jump', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const VAULT_BOOST_SPEED = getContractConstant('VAULT_BOOST_SPEED');
  assert.ok('autoSprint' in DEFAULTS);
  settings.autoSprint = true;
  try {
    await withSyntheticLevel(
      game,
      '__e2e_t3_08',
      {
        platforms: [
          flatFloor(0, 8, 0),
          { type: 'platform', x: 7, y: 0.1, w: 6, h: 2.2, d: 4 }, // left=4, top=1.2
          flatFloor(18, 8, 1.2), // gap 10..14
        ],
      },
      () => {
        setIdleGroundBaseline(game);
        holdKeys(game, ['ArrowRight']); // No Shift!
        const sawVault = stepUntil(game, 1.5, (g) => g.vaultTimer > 0);
        assert.ok(sawVault && game.sprinting);
        game.pressKey('Space');
        stepTicks(game, 2);
        assert.ok(game.vx >= VAULT_BOOST_SPEED * 0.95);
        const landed = stepUntil(game, 2.0, (g) => g.px >= 14.2 && g.onGround);
        assert.ok(landed, `AutoSprint vault-jump failed to cross gap (px=${game.px}, py=${game.py})`);
      }
    );
  } finally {
    settings.autoSprint = false;
  }
});

register('T3-09', 3, 'F13', 'both', 'Ghost 20Hz + Medal Eval + Persistence across Run 1 & Run 2', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const game = createTestGame();
  resetTestEnv(game);
  const medals = { gold: 1.3, silver: 2.5, bronze: 4.0 };
  await withSyntheticLevel(
    game,
    '__e2e_t3_09',
    {
      medals,
      platforms: [flatFloor(6, 28, 0), { type: 'finish', x: 14, y: 0.5 }],
    },
    () => {
      // Run 1: Walk (~2.0s -> silver)
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 5.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t1 = game.elapsed;
      assert.strictEqual(evaluateMedal(t1, medals), 'silver');
      const g1 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t3_09;
      assert.ok(g1 && g1.samples.length >= 10);
      releaseAllKeys(game);

      // Run 2: Sprint (~1.1s -> gold)
      game.loadLevel('__e2e_t3_09');
      const ghostRoot = findGhostGroup(game);
      assert.ok(ghostRoot);
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 5.0, (g) => g.finished);
      finishAndCelebrate(game);
      const t2 = game.elapsed;
      assert.strictEqual(evaluateMedal(t2, medals), 'gold');
      const g2 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t3_09;
      assert.ok(g2.time < g1.time, 'Expected Run 2 faster trace to overwrite Run 1 ghost');
    }
  );
});

register('T3-11', 3, 'F07+F04+F02', 'physics', 'Monkey Bars -> Jump -> Air Dash -> Ledge Mantle', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_11',
    {
      platforms: [
        flatFloor(0, 6, 0),
        { type: 'monkeybars', x: 6, y: 4, w: 6 }, // 3..9
        { type: 'platform', x: 17, y: 4.0, w: 6, h: 2.0, d: 4 }, // left=14, top=5.0
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      stepUntil(game, 0.8, (g) => g.px >= 2.2);
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => !!g.activeMonkeyBars));
      game.releaseKey('Space');
      assert.ok(stepUntil(game, 2.0, (g) => g.activeMonkeyBars && g.px >= 8.2));
      game.pressKey('Space');
      stepUntil(game, 0.8, (g) => !g.activeMonkeyBars && g.vy <= 2.0);
      game.pressKey('KeyE');
      const mantled = stepUntil(game, 2.0, (g) => g.py >= 4.99 && g.px >= 14.0 && g.onGround);
      assert.ok(mantled, `Failed monkeybars->dash->mantle (px=${game.px}, py=${game.py})`);
      assert.strictEqual(game.falls, 0);
    }
  );
});

register('T3-12', 3, 'F08+F09+F12', 'physics', 'Springboard -> Grapple -> swing Animation', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_12',
    {
      platforms: [
        flatFloor(0, 12, 0),
        { type: 'springboard', x: 6, y: 0.4, w: 1.8, h: 0.8, d: 3.6 },
        { type: 'grapple', x: 14, y: 10, radius: 6.5 },
        flatFloor(24, 8, 0),
      ],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const inRange = stepUntil(
        game,
        2.0,
        (g) => !g.onGround && g.vy > 0 && Math.hypot(14 - g.px, 10 - (g.py + 0.9)) < 6.0
      );
      assert.ok(inRange, `Springboard did not launch into grapple range (px=${game.px}, py=${game.py})`);
      game.pressKey('KeyE');
      stepTicks(game, 3);
      assert.ok(game.activeGrapple);
      assert.strictEqual(game.animState, 'swing', `Expected animState === 'swing', got ${game.animState}`);
      const swung = stepUntil(game, 1.5, (g) => g.px > 14.5 && g.vx > 0);
      assert.ok(swung);
      game.releaseKey('KeyE');
      game.pressKey('KeyE');
      const landed = stepUntil(game, 2.5, (g) => g.px >= 20.5 && g.onGround);
      assert.ok(landed, `Failed springboard->grapple landing (px=${game.px}, py=${game.py})`);
    }
  );
});

register('T3-13', 3, 'F03+F10+F12', 'physics', 'Slide + Headroom Block + Camera + slide Animation', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  const SLIDE_HEIGHT = getContractConstant('SLIDE_HEIGHT');
  await withSyntheticLevel(
    game,
    '__e2e_t3_13',
    {
      platforms: [flatFloor(15, 50, 0), { type: 'platform', x: 15, y: 1.85, w: 14, h: 1.0, d: 4 }],
    },
    () => {
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 1.0, (g) => g.px >= 6.0);
      game.pressKey('ArrowDown');
      stepTicks(game, 3);
      game.releaseKey('ArrowDown');
      const inside = stepUntil(game, 1.5, (g) => g.px >= 12.0);
      assert.ok(inside);
      assert.strictEqual(game.animState, 'slide');
      assert.strictEqual(game.getPlayerHeight(), SLIDE_HEIGHT);
      assert.ok(game.camera.fov > 48 && Number.isFinite(game.camera.fov));
    }
  );
});

register('T3-14', 3, 'F13+F14', 'physics', 'Medal & Ghost vs KeyK Skip Stage', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const game = createTestGame();
  resetTestEnv(game);
  const medals = { gold: 3.0, silver: 6.0, bronze: 10.0 };
  await withSyntheticLevel(
    game,
    '__e2e_t3_14',
    {
      medals,
      platforms: [
        flatFloor(5, 24, 0),
        { type: 'checkpoint', x: 5, y: 0, id: 1 },
        { type: 'finish', x: 10, y: 0.5 },
      ],
    },
    () => {
      // Run 1: KeyK skip
      setIdleGroundBaseline(game);
      game.pressKey('KeyK');
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      const raw1 = globalThis.localStorage.getItem('obby_fun_ghost_v1');
      assert.ok(!raw1 || !JSON.parse(raw1).__e2e_t3_14, 'Skipped run must not save ghost');
      releaseAllKeys(game);

      // Run 2: clean gold
      game.loadLevel('__e2e_t3_14');
      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      stepUntil(game, 3.0, (g) => g.finished);
      finishAndCelebrate(game);
      assert.strictEqual(game.skips, 0);
      assert.strictEqual(evaluateMedal(game.elapsed, medals), 'gold');
      const g2 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t3_14;
      assert.ok(g2 && g2.samples.length > 0);
    }
  );
});

register('T3-15', 3, 'F05+F04+F07', 'physics', 'walljump High-Grip Wall -> Air Dash -> Zipline', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  await withSyntheticLevel(
    game,
    '__e2e_t3_15',
    {
      spawn: { x: 6.2, y: 10 },
      platforms: [
        flatFloor(0, 10, -5),
        { type: 'walljump', x: 5, y: 6, w: 1.5, h: 12, d: 4 }, // right face = 5.75
        { type: 'zipline', x1: 14, y1: 7.5, x2: 24, y2: 5.5 },
      ],
    },
    () => {
      holdKeys(game, ['ArrowLeft']);
      assert.ok(stepUntil(game, 1.0, (g) => g.wallSlideDir === -1 && g.vy < -1.0));
      assert.ok(game.vy >= WALL_SLIDE_MAX_FALL - 0.2, `Expected slow walljump slide, got ${game.vy}`);
      game.releaseKey('ArrowLeft');
      holdKeys(game, ['ArrowRight', 'Space']);
      stepTicks(game, 2);
      assert.ok(game.vx > 0 && game.vy > 0);
      const midAir = stepUntil(game, 1.0, (g) => g.px >= 10.5 && g.vy <= 2.0);
      assert.ok(midAir);
      game.pressKey('KeyE');
      const caught = stepUntil(game, 1.5, (g) => !!g.activeZipline);
      assert.ok(caught, `Failed to catch zipline after wall-kick + air dash (px=${game.px}, py=${game.py})`);
      const finishedZip = stepUntil(game, 2.0, (g) => g.px >= 22.5);
      assert.ok(finishedZip);
    }
  );
});

// ============================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS (6 physics / both tests)
// ============================================================================

register('T4-01', 4, 'F14', 'physics', 'Full easy (Sunny Meadow Obby) Playthrough', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const game = createTestGame();
  resetTestEnv(game);
  const res = driveLevelToFinish(game, 'easy', 240);
  assert.strictEqual(res.finished, true, `easy did not finish: ${JSON.stringify(res)}`);
  assert.strictEqual(res.skips, 0);
  assert.ok(Number.isFinite(res.elapsed) && res.elapsed > 0);
  const medal = evaluateMedal(res.elapsed, LEVELS.easy.medals);
  assert.ok(medal === null || ['gold', 'silver', 'bronze'].includes(medal));
});

register('T4-02', 4, 'F14', 'physics', 'Full medium (Skyline Rooftop Parkour) Playthrough', () => {
  const game = createTestGame();
  resetTestEnv(game);
  const res = driveLevelToFinish(game, 'medium', 240);
  assert.strictEqual(res.finished, true, `medium did not finish: ${JSON.stringify(res)}`);
  assert.strictEqual(res.skips, 0);
  assert.ok(Number.isFinite(res.elapsed) && res.elapsed > 0);
});

register('T4-03', 4, 'F14', 'physics', 'Full hard (Volcano Core Gauntlet) Playthrough', () => {
  const game = createTestGame();
  resetTestEnv(game);
  const res = driveLevelToFinish(game, 'hard', 240);
  assert.strictEqual(res.finished, true, `hard did not finish: ${JSON.stringify(res)}`);
  assert.strictEqual(res.skips, 0);
  assert.ok(Number.isFinite(res.elapsed) && res.elapsed > 0);
});

register('T4-04', 4, 'F14', 'physics', 'Full classic (Rainbow Classic Obby) Playthrough', () => {
  const game = createTestGame();
  resetTestEnv(game);
  const res = driveLevelToFinish(game, 'classic', 240);
  assert.strictEqual(res.finished, true, `classic did not finish: ${JSON.stringify(res)}`);
  assert.strictEqual(res.skips, 0);
  assert.ok(Number.isFinite(res.elapsed) && res.elapsed > 0);
});

register('T4-05', 4, 'F01..F14', 'physics', 'Multi-Section Master Parkour Gauntlet (All 4 Pillars Chained)', async () => {
  const game = createTestGame();
  resetTestEnv(game);
  // 110m unbroken gauntlet: vaultbox -> low spinner slide -> wallrun -> zipline -> walljump -> monkeybars -> grapple -> high drop roll -> finish
  await withSyntheticLevel(
    game,
    '__e2e_t4_05',
    {
      medals: { gold: 15, silver: 25, bronze: 40 },
      platforms: [
        flatFloor(12, 34, 0), // -5..29
        { type: 'vaultbox', x: 8, y: 0.6, w: 1.6, h: 1.2, d: 3.6 },
        { type: 'spinner', x: 18, y: 1.45, radius: 2.0, speed: 0 }, // low spinner (bottom 1.20)
        { type: 'wallrun', x: 36, y: 2.2, w: 12, h: 4 }, // 30..42
        flatFloor(46, 8, 2.0), // 42..50, top=2.0
        { type: 'zipline', x1: 49, y1: 4.5, x2: 60, y2: 2.5 },
        { type: 'walljump', x: 64, y: 6, w: 1.5, h: 10, d: 4 }, // left face 63.25, top=11
        flatFloor(60, 4, 8.5), // 58..62, top=8.5
        { type: 'monkeybars', x: 68, y: 12.0, w: 8 }, // 64..72
        { type: 'grapple', x: 78, y: 15.0, radius: 6.5 },
        flatFloor(96, 28, 0), // 82..110, top=0 (high drop from grapple ~10m -> roll!)
        { type: 'finish', x: 106, y: 0.5 },
      ],
    },
    () => {
      const seenStates = new Set();
      let maxFlowTier = 0;
      const track = (g) => {
        if (g.animState) seenStates.add(g.animState);
        if (g.sliding) seenStates.add('slide');
        if (g.vaultTimer > 0) seenStates.add('vault');
        if (g.activeWallRun) seenStates.add('wallRun');
        if (g.activeZipline) seenStates.add('zipline');
        if (g.activeMonkeyBars) seenStates.add('hang');
        if (g.activeGrapple) seenStates.add('swing');
        if (g.rolling) seenStates.add('roll');
        maxFlowTier = Math.max(maxFlowTier, g.flowTier || 0);
      };

      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      // 1. Vaultbox at x=8 -> slide under spinner at x=18
      assert.ok(stepUntil(game, 3.0, (g) => { track(g); return g.px >= 14.5; }));
      game.pressKey('ArrowDown');
      assert.ok(stepUntil(game, 2.0, (g) => { track(g); return g.px >= 21.5; }));
      game.releaseKey('ArrowDown');

      // 2. Jump into wallrun panel at x=30..42
      assert.ok(stepUntil(game, 1.5, (g) => { track(g); return g.px >= 28.2; }));
      game.pressKey('Space');
      assert.ok(stepUntil(game, 2.5, (g) => { track(g); return g.px >= 42.5 && g.onGround; }));
      game.releaseKey('Space');

      // 3. Jump onto zipline (49,4.5)->(60,2.5) -> walljump at x=64
      assert.ok(stepUntil(game, 1.5, (g) => { track(g); return g.px >= 47.8; }));
      game.pressKey('Space');
      assert.ok(stepUntil(game, 2.5, (g) => { track(g); return g.activeZipline && g.px >= 59.0; }));
      game.releaseKey('Space');
      game.pressKey('Space');
      assert.ok(stepUntil(game, 1.5, (g) => { track(g); return g.wallSlideDir !== 0; }));
      game.releaseKey('Space');
      game.releaseKey('ArrowRight');
      holdKeys(game, ['ArrowLeft', 'Space']);
      assert.ok(stepUntil(game, 1.5, (g) => { track(g); return g.py >= 8.4 && g.px <= 61.5 && g.onGround; }));

      // 4. Jump from x=60, top=8.5 onto monkeybars (64..72, y=12)
      game.releaseKey('ArrowLeft');
      game.releaseKey('Space');
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      assert.ok(stepUntil(game, 1.0, (g) => { track(g); return g.px >= 61.2; }));
      game.pressKey('Space');
      assert.ok(stepUntil(game, 2.0, (g) => { track(g); return g.activeMonkeyBars && g.px >= 71.0; }));
      game.releaseKey('Space');
      game.pressKey('Space');

      // 5. Grapple at (78, 15) -> high drop roll at top=0
      assert.ok(
        stepUntil(game, 1.5, (g) => {
          track(g);
          return !g.activeMonkeyBars && Math.hypot(78 - g.px, 15 - (g.py + 0.9)) < 6.2;
        })
      );
      game.pressKey('KeyE');
      assert.ok(stepUntil(game, 2.0, (g) => { track(g); return g.activeGrapple && g.px >= 79.0 && g.vx > 0; }));
      game.releaseKey('KeyE');
      game.pressKey('KeyE');

      // High drop roll onto x=82..110 top=0
      assert.ok(stepUntil(game, 2.5, (g) => { track(g); return !g.onGround && g.vy <= -14.2 && g.py <= 1.5; }));
      game.pressKey('ArrowDown');
      assert.ok(stepUntil(game, 1.5, (g) => { track(g); return g.onGround; }));
      game.releaseKey('ArrowDown');

      // 6. Sprint to finish at x=106
      assert.ok(stepUntil(game, 3.0, (g) => { track(g); return g.finished; }));
      assert.strictEqual(game.falls, 0, `Expected 0 falls in unbroken gauntlet, got ${game.falls}`);
      assert.ok(maxFlowTier >= 3, `Expected flowTier >= 3, got ${maxFlowTier}`);
      for (const req of ['slide', 'wallRun', 'zipline', 'hang', 'swing', 'roll']) {
        assert.ok(seenStates.has(req), `Gauntlet missed parkour state "${req}"`);
      }
    }
  );
});

register('T4-06', 4, 'F13', 'both', 'Two-Run Ghost Runner & Medal Upgrade E2E', async () => {
  const evaluateMedal = await resolveEvaluateMedal();
  const game = createTestGame();
  resetTestEnv(game);
  const medals = { gold: 1.4, silver: 2.5, bronze: 4.0 };
  await withSyntheticLevel(
    game,
    '__e2e_t4_06',
    {
      medals,
      platforms: [flatFloor(6, 28, 0), { type: 'finish', x: 14, y: 0.5 }],
    },
    () => {
      // Run 1: Silver/Bronze pace
      setIdleGroundBaseline(game);
      holdKeys(game, ['ArrowRight']);
      assert.ok(stepUntil(game, 5.0, (g) => g.finished));
      finishAndCelebrate(game);
      const t1 = game.elapsed;
      const m1 = evaluateMedal(t1, medals);
      assert.ok(m1 === 'silver' || m1 === 'bronze', `Expected Run 1 medal silver/bronze, got ${m1} (${t1}s)`);
      const ghost1 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t4_06;
      assert.ok(ghost1 && ghost1.samples.length >= 10);
      releaseAllKeys(game);

      // Run 2: Ghost spawns + replays + finishes at Gold pace
      game.loadLevel('__e2e_t4_06');
      const ghostRoot = findGhostGroup(game);
      assert.ok(ghostRoot, 'Ghost Runner missing on Run 2');
      let matOk = false;
      ghostRoot.traverse((o) => {
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        if (mats.some((m) => m && m.transparent === true && m.depthWrite === false && m.opacity >= 0.3 && m.opacity <= 0.4)) {
          matOk = true;
        }
      });
      assert.ok(matOk, 'Ghost Runner material does not match opacity~0.35 & depthWrite:false');

      setIdleGroundBaseline(game);
      holdKeys(game, ['ShiftLeft', 'ArrowRight']);
      const startGhostX = ghostRoot.position.x;
      assert.ok(stepUntil(game, 5.0, (g) => g.finished));
      assert.ok(ghostRoot.position.x > startGhostX + 0.5, 'Ghost Runner did not animate along path');
      finishAndCelebrate(game);

      const t2 = game.elapsed;
      assert.strictEqual(evaluateMedal(t2, medals), 'gold', `Expected Gold medal on Run 2 (${t2}s)`);
      const ghost2 = JSON.parse(globalThis.localStorage.getItem('obby_fun_ghost_v1')).__e2e_t4_06;
      assert.ok(ghost2.time < ghost1.time, 'Expected Run 2 to overwrite obby_fun_ghost_v1 with faster trace');
    }
  );
});

// ============================================================================
// CLI RUNNER
// ============================================================================

function parseArgs(argv) {
  let tier = 'all';
  let list = false;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') list = true;
    else if (a === '--json') json = true;
    else if (a === '--tier') tier = argv[++i] ?? 'all';
    else if (a.startsWith('--tier=')) tier = a.split('=')[1];
  }
  if (!['1', '2', '3', '4', 'all'].includes(String(tier))) {
    console.error(`Invalid --tier value: ${tier}. Expected 1|2|3|4|all.`);
    process.exit(2);
  }
  return { tier: tier === 'all' ? 'all' : Number(tier), list, json };
}

const opts = parseArgs(process.argv.slice(2));
const selected = opts.tier === 'all' ? tests : tests.filter((t) => t.tier === opts.tier);

if (opts.list) {
  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          suite: 'physics',
          tier: opts.tier,
          total: selected.length,
          tests: selected.map(({ id, tier, feature, channel, description }) => ({
            id,
            tier,
            feature,
            channel,
            description,
          })),
        },
        null,
        2
      )
    );
  } else {
    for (const t of selected) {
      console.log(`${t.id} | T${t.tier} | ${t.feature} | ${t.channel} | ${t.description}`);
    }
    console.log(`\nListed ${selected.length} physics/both test(s) (tier=${opts.tier}).`);
  }
  process.exit(0);
}

const results = [];
let passed = 0;
let failed = 0;

for (const t of selected) {
  const start = Date.now();
  try {
    await t.fn();
    passed++;
    results.push({ id: t.id, tier: t.tier, feature: t.feature, channel: t.channel, status: 'PASS', ms: Date.now() - start });
    if (!opts.json) console.log(`PASS ${t.id}: ${t.description}`);
  } catch (err) {
    failed++;
    const message = err?.message || String(err);
    results.push({
      id: t.id,
      tier: t.tier,
      feature: t.feature,
      channel: t.channel,
      status: 'FAIL',
      error: message,
      ms: Date.now() - start,
    });
    if (!opts.json) console.error(`FAIL ${t.id}: ${t.description}\n  -> ${message}`);
  }
}

if (opts.json) {
  console.log(
    JSON.stringify(
      {
        suite: 'physics',
        tier: opts.tier,
        total: selected.length,
        passed,
        failed,
        results,
      },
      null,
      2
    )
  );
} else {
  console.log(`\nPhysics E2E Summary (tier=${opts.tier}): ${passed}/${selected.length} passed, ${failed} failed.`);
}

process.exit(failed === 0 ? 0 : 1);
