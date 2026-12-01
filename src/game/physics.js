// The runner's movement: input to velocity, jumping, ladders, parkour maneuvers and collisions.
import { sound } from '../audio.js';
import { settings } from '../settings.js';
import {
  WALK_SPEED,
  RUN_SPEED,
  GRAVITY,
  JUMP_VEL,
  BOUNCE_VEL,
  WALL_SLIDE_MAX_FALL,
  STD_WALL_SLIDE_MAX_FALL,
  WALL_JUMP_VX,
  WALL_JUMP_VY,
  WALL_COYOTE_TIME,
  WALL_RUN_MAX_TIME,
  WALL_RUN_SPEED,
  FLOW_DECAY_TIME,
  CLIMB_SPEED,
  PLAYER_HALF_W,
  PLAYER_HEIGHT,
  SLIDE_HEIGHT,
  SLIDE_DURATION,
  SLIDE_BURST_SPEED,
  VAULT_MIN_H,
  VAULT_MAX_H,
  VAULT_BOOST_SPEED,
  AIR_DASH_SPEED,
  AIR_DASH_DURATION,
  ROLL_FALL_THRESHOLD,
  HEAVY_FALL_THRESHOLD,
} from './constants.js';

export class PhysicsMethods {
  ensureParkourState() {
    if (this._parkourInitialized) return;
    this._parkourInitialized = true;

    this.sliding = false;
    this.slideTimer = 0;
    this.slideDir = 1;

    this.vaulting = false;
    this.vaultTimer = 0;
    this.vaultJumpWindow = 0;
    this.vaultDir = 1;

    this.airDashAvailable = true;
    this.airDashTimer = 0;
    this.airDashing = false;
    this.airDashDir = 1;

    this.rolling = false;
    this.rollTimer = 0;
    this.rollJustLanded = false;

    this.heavyLandingStun = 0;

    this.wallCoyoteTimer = 0;
    this.lastWallDir = 0;
    this.wallSlideType = 'none';
    this.lastWallType = 'none';

    this._doubleTapSprinting = false;
    this._sprintFromHold = false;

    this.jumpBuffer ??= 0;
    this.slideBuffer ??= 0;
    this.dashBuffer ??= 0;
    this.grappleBuffer ??= 0;
    this.rollBuffer ??= 0;

    // Guarded M2/M3 parkour defaults
    if (this.activeWallRun === undefined) this.activeWallRun = null;
    if (this.activeZipline === undefined) this.activeZipline = null;
    if (this.activeMonkeyBars === undefined) this.activeMonkeyBars = null;
    if (this.activeGrapple === undefined) this.activeGrapple = null;
    this.wallRunCooldown ??= 0;
    this.ziplineCooldown ??= 0;
    this.monkeyCooldown ??= 0;
    this.grappleCooldown ??= 0;
    if (this.flowCombo === undefined) this.flowCombo = 0;
    if (this.flowTimer === undefined) this.flowTimer = 0;
    if (this.flowTier === undefined) this.flowTier = 0;
    if (this.lastFlowMove === undefined) this.lastFlowMove = null;

    this._lastFalls = this.falls || 0;
    this._lastLevel = this.currentLevel || null;
    this._lastLevelTime = this.levelTime || 0;
    this._sawSnapCamera = !!this.snapCamera;
  }

  resetParkourState(clearBuffers = false) {
    this._parkourInitialized = true;

    this.sliding = false;
    this.slideTimer = 0;
    this.slideDir = 1;

    this.vaulting = false;
    this.vaultTimer = 0;
    this.vaultJumpWindow = 0;
    this.vaultDir = 1;

    this.airDashAvailable = true;
    this.airDashTimer = 0;
    this.airDashing = false;
    this.airDashDir = 1;

    this.rolling = false;
    this.rollTimer = 0;
    this.rollJustLanded = false;

    this.heavyLandingStun = 0;

    this.wallCoyoteTimer = 0;
    this.lastWallDir = 0;
    this.wallSlideType = 'none';
    this.lastWallType = 'none';

    this._doubleTapSprinting = false;
    this._sprintFromHold = false;

    this.coyoteTimer = 0;
    this.wallJumpLock = 0;
    this.squash = 0;
    this.wasGround = false;
    this.preVy = 0;

    this.activeWallRun = null;
    this.activeZipline = null;
    this.activeMonkeyBars = null;
    this.activeGrapple = null;
    this.wallRunCooldown = 0;
    this.ziplineCooldown = 0;
    this.monkeyCooldown = 0;
    this.grappleCooldown = 0;
    if (this.grappleRope) this.grappleRope.visible = false;
    this.flowCombo = 0;
    this.flowTimer = 0;
    this.flowTier = 0;
    this.lastFlowMove = null;
    this._flowIdleTimer = 0;

    if (clearBuffers) {
      this.jumpBuffer = 0;
      this.slideBuffer = 0;
      this.dashBuffer = 0;
      this.grappleBuffer = 0;
      this.rollBuffer = 0;
      if (this.lastTap) {
        this.lastTap.left = 0;
        this.lastTap.right = 0;
      }
    }

    this._lastFalls = this.falls || 0;
    this._lastLevel = this.currentLevel || null;
    this._lastLevelTime = this.levelTime || 0;
    this._sawSnapCamera = !!this.snapCamera;
  }

  isTraversingParkour() {
    return !!(this.activeWallRun || this.activeZipline || this.activeMonkeyBars || this.activeGrapple);
  }

  awardFlowMove(moveTag) {
    this.ensureParkourState();
    if (!moveTag) return;
    if (moveTag !== this.lastFlowMove) {
      this.flowCombo = (this.flowCombo || 0) + 1;
      this.lastFlowMove = moveTag;
    }
    this.flowTimer = FLOW_DECAY_TIME;
    this._flowIdleTimer = 0;
    this.flowTier =
      this.flowCombo >= 9 ? 4 : this.flowCombo >= 6 ? 3 : this.flowCombo >= 4 ? 2 : this.flowCombo >= 2 ? 1 : 0;
  }

  getFlowSpeedMultiplier() {
    return 1 + Math.min(0.18, (this.flowCombo || 0) * 0.025);
  }

  updateGrappleRopeVisual() {
    if (!this.grappleRope) return;
    if (!this.activeGrapple) {
      this.grappleRope.visible = false;
      return;
    }
    const ax = this.activeGrapple.anchor.x;
    const ay = this.activeGrapple.anchor.y;
    const hx = this.px;
    const hy = this.py + 1.25;
    const dx = ax - hx;
    const dy = ay - hy;
    const len = Math.max(0.1, Math.hypot(dx, dy));
    this.grappleRope.visible = true;
    this.grappleRope.position.set((ax + hx) / 2, (ay + hy) / 2, 0);
    this.grappleRope.scale.set(1, len, 1);
    this.grappleRope.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
  }

  trySprintVaultBox(c, moveDir) {
    if (c.type !== 'vaultbox') return false;
    const top = c.y + c.h / 2;
    const sprintingNow = this.sprinting || this.boostTimer > 0 || Math.abs(this.vx) >= RUN_SPEED * 0.9;
    const hitDir = this.vx > 0 ? 1 : this.vx < 0 ? -1 : moveDir;
    if (!sprintingNow || hitDir === 0 || top - this.py > 1.75) return false;

    this.py = top + 0.04;
    this.vy = Math.max(this.vy, 7.2);
    this.vx = hitDir * Math.max(Math.abs(this.vx), VAULT_BOOST_SPEED);
    this.facing = hitDir;
    this.onGround = false;
    this.sliding = false;
    this.slideTimer = 0;
    this.vaulting = true;
    this.vaultTimer = 0.24;
    this.vaultJumpWindow = 0.22;
    this.vaultDir = hitDir;
    this.boostTimer = Math.max(this.boostTimer, 0.75);
    this.airDashAvailable = true;
    sound.jump();
    this.awardFlowMove?.('vaultBox');
    this.spawnBurst?.(this.px, top + 0.1, '#facc15', 8);
    return true;
  }

  updateParkourTraversal(dt) {
    if (this.wallRunCooldown > 0) this.wallRunCooldown = Math.max(0, this.wallRunCooldown - dt);
    if (this.ziplineCooldown > 0) this.ziplineCooldown = Math.max(0, this.ziplineCooldown - dt);
    if (this.monkeyCooldown > 0) this.monkeyCooldown = Math.max(0, this.monkeyCooldown - dt);
    if (this.grappleCooldown > 0) this.grappleCooldown = Math.max(0, this.grappleCooldown - dt);

    const left = !!(this.keys['ArrowLeft'] || this.keys['KeyA']);
    const right = !!(this.keys['ArrowRight'] || this.keys['KeyD']);
    const moveDir = left && !right ? -1 : right && !left ? 1 : 0;
    const down = !!(this.keys['ArrowDown'] || this.keys['KeyS']);
    const jumpHeld = !!(this.keys['ArrowUp'] || this.keys['KeyW'] || this.keys['Space']);

    // 1. Active Grapple Swing
    if (this.activeGrapple) {
      const gState = this.activeGrapple;
      gState.elapsed += dt;
      const g = -GRAVITY; // 32
      const L = gState.ropeLen;
      gState.omega += -(g / L) * Math.sin(gState.angle) * dt;
      if (moveDir !== 0) {
        gState.omega += (moveDir * 4.5 / L) * dt;
      }
      gState.omega = Math.max(-6.5, Math.min(6.5, gState.omega));
      gState.angle += gState.omega * dt;

      const ax = gState.anchor.x;
      const ay = gState.anchor.y;
      this.px = ax + Math.sin(gState.angle) * L;
      this.py = ay - Math.cos(gState.angle) * L - 1.2;
      this.vx = Math.cos(gState.angle) * gState.omega * L;
      this.vy = Math.sin(gState.angle) * gState.omega * L;
      if (Math.abs(this.vx) > 0.5) this.facing = Math.sign(this.vx);
      this.onGround = false;
      this.airDashAvailable = true;
      this.updateGrappleRopeVisual();

      const wantRelease =
        this.jumpBuffer > 0 ||
        down ||
        (gState.elapsed > 0.02 && this.grappleBuffer > 0);
      if (wantRelease) {
        const boostDir = moveDir !== 0 ? moveDir : Math.abs(this.vx) > 0.5 ? Math.sign(this.vx) : this.facing;
        if (this.jumpBuffer > 0) {
          this.vy = Math.max(this.vy + 4.5, JUMP_VEL * 0.85);
          this.vx = boostDir * Math.max(Math.abs(this.vx) * 1.08, RUN_SPEED);
          this.jumpBuffer = 0;
          sound.jump();
        } else if (down) {
          this.vy = Math.min(this.vy, -2);
        } else {
          this.vy = Math.max(this.vy, 6.5);
          this.grappleBuffer = 0;
        }
        this.dashBuffer = 0;
        this.activeGrapple = null;
        this.grappleCooldown = 0.28;
        this.updateGrappleRopeVisual();
        this.awardFlowMove?.('grapple');
      }
      return;
    }

    // 2. Active Zipline / Grind Rail
    if (this.activeZipline) {
      const zState = this.activeZipline;
      const zip = zState.zip;
      const slopeSign = zState.dir > 0 ? -zip.dy / zip.len : zip.dy / zip.len;
      const targetSpeed = Math.max(RUN_SPEED * 1.15, zState.speed + slopeSign * 14 * dt);
      zState.speed = Math.min(20, targetSpeed);
      const dtParam = (zState.dir * zState.speed * dt) / zip.len;
      zState.t += dtParam;

      const clampedT = Math.max(0, Math.min(1, zState.t));
      const rx = zip.x1 + zip.dx * clampedT;
      const ry = zip.y1 + zip.dy * clampedT;
      this.px = rx;
      this.py = ry - PLAYER_HEIGHT * 0.88;
      this.vx = zState.dir * zState.speed;
      this.vy = (zState.dir * zState.speed * zip.dy) / zip.len;
      this.facing = zState.dir;
      this.onGround = false;
      this.airDashAvailable = true;

      if (Math.random() < 0.45 * dt * 60) {
        this.spawnBurst?.(rx, ry, '#fde047', 1);
      }

      if (down) {
        this.activeZipline = null;
        this.ziplineCooldown = 0.3;
        this.vy = -2.5;
        return;
      }
      if (this.jumpBuffer > 0) {
        this.activeZipline = null;
        this.ziplineCooldown = 0.25;
        this.vy = JUMP_VEL * 0.96;
        this.vx = zState.dir * Math.max(RUN_SPEED, zState.speed);
        this.jumpBuffer = 0;
        sound.jump();
        this.awardFlowMove?.('zipline');
        return;
      }
      if (zState.t >= 1 || zState.t <= 0) {
        this.activeZipline = null;
        this.ziplineCooldown = 0.25;
        this.vy = Math.max(5.0, this.vy + 4.5);
        this.awardFlowMove?.('zipline');
      }
      return;
    }

    // 3. Active Monkey Bars
    if (this.activeMonkeyBars) {
      const bar = this.activeMonkeyBars.bar;
      const climbSpeed = this.sprinting ? RUN_SPEED * 0.85 : WALK_SPEED * 1.15;
      this.vx = moveDir * climbSpeed;
      this.vy = 0;
      this.px += this.vx * dt;
      this.py = bar.y - PLAYER_HEIGHT;
      this.onGround = false;
      this.airDashAvailable = true;

      if (down) {
        this.activeMonkeyBars = null;
        this.monkeyCooldown = 0.3;
        this.vy = -2.5;
        return;
      }
      if (this.jumpBuffer > 0) {
        this.activeMonkeyBars = null;
        this.monkeyCooldown = 0.25;
        this.vy = JUMP_VEL * 0.92;
        this.vx = (moveDir !== 0 ? moveDir : this.facing) * Math.max(WALK_SPEED, Math.abs(this.vx));
        this.jumpBuffer = 0;
        sound.jump();
        this.awardFlowMove?.('monkeyBars');
        return;
      }
      if (this.px < bar.left - 0.25 || this.px > bar.right + 0.25) {
        this.activeMonkeyBars = null;
        this.monkeyCooldown = 0.22;
        this.vy = 2.0;
        this.awardFlowMove?.('monkeyBars');
      }
      return;
    }

    // 4. Active 2.5D Wall-Run
    if (this.activeWallRun) {
      const wr = this.activeWallRun;
      wr.timer -= dt;
      const progress = 1 - wr.timer / WALL_RUN_MAX_TIME;
      this.vx = wr.dir * Math.max(WALL_RUN_SPEED, Math.abs(this.vx));
      this.vy = progress < 0.65 ? 0.6 : -2.2 * ((progress - 0.65) / 0.35);
      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.facing = wr.dir;
      this.sprinting = true;
      this.onGround = false;
      this.airDashAvailable = true;

      this.resolveHorizontal(wr.dir);
      if (Math.random() < 0.35 * dt * 60) {
        this.spawnBurst?.(this.px, this.py + 0.3, '#38bdf8', 1);
      }

      if (this.jumpBuffer > 0) {
        this.activeWallRun = null;
        this.wallRunCooldown = 0.28;
        this.vy = JUMP_VEL * 1.02;
        this.vx = wr.dir * Math.max(RUN_SPEED, Math.abs(this.vx));
        this.jumpBuffer = 0;
        sound.wallJump();
        this.squash = -0.5;
        this.spawnBurst?.(this.px, this.py + 0.8, '#38bdf8', 8);
        this.awardFlowMove?.('wallRun');
        return;
      }

      const p = wr.panel;
      const inX = this.px >= p.x - p.w / 2 && this.px <= p.x + p.w / 2;
      const inY = this.py + 0.9 >= p.y - p.h / 2 && this.py + 0.9 <= p.y + p.h / 2;
      if (wr.timer <= 0 || !inX || !inY || down || moveDir !== wr.dir) {
        this.activeWallRun = null;
        this.wallRunCooldown = 0.25;
      }
      return;
    }

    // --- Entry checks (when airborne & not already traversing) ---
    if (this.onGround) return;

    // Try Grapple Anchor (KeyE/F or airborne Space when no coyote/wall-kick/airJump)
    const anchors = this.grappleAnchors || [];
    const wantGrapple =
      this.grappleCooldown <= 0 &&
      anchors.length > 0 &&
      (this.grappleBuffer > 0 ||
        (this.jumpBuffer > 0 &&
          this.coyoteTimer <= 0 &&
          this.wallSlideDir === 0 &&
          this.wallCoyoteTimer <= 0 &&
          this.airJumps <= 0));
    if (wantGrapple) {
      let best = null;
      let bestDist = Infinity;
      for (const a of anchors) {
        if (a.y <= this.py + 0.4) continue;
        const d = Math.hypot(this.px - a.x, this.py + 1.2 - a.y);
        if (d <= a.radius && d < bestDist) {
          best = a;
          bestDist = d;
        }
      }
      if (best) {
        const ropeLen = Math.max(2.2, Math.min(best.radius, bestDist));
        const angle = Math.atan2(this.px - best.x, -(this.py + 1.2 - best.y));
        const tanVel = this.vx * Math.cos(angle) + this.vy * Math.sin(angle);
        const minSwing = (moveDir !== 0 ? moveDir : this.facing) * Math.max(9.0, Math.abs(this.vx));
        const omega = (Math.abs(tanVel) > 4 ? tanVel : minSwing) / ropeLen;
        this.activeGrapple = { anchor: best, ropeLen, angle, omega, elapsed: 0 };
        this.grappleBuffer = 0;
        this.jumpBuffer = 0;
        this.dashBuffer = 0;
        this.airDashing = false;
        this.airDashTimer = 0;
        this.updateGrappleRopeVisual();
        sound.jump();
        return;
      }
    }

    // Try Zipline / Grind Rail
    const zips = this.ziplines || [];
    if (this.ziplineCooldown <= 0 && zips.length > 0 && this.vy <= 8) {
      for (const zip of zips) {
        if (this.px < zip.minX - 0.3 || this.px > zip.maxX + 0.3) continue;
        const t = Math.max(0, Math.min(1, (this.px - zip.x1) / (zip.dx || 0.0001)));
        const ry = zip.y1 + zip.dy * t;
        const handY = this.py + PLAYER_HEIGHT * 0.88;
        if (Math.abs(handY - ry) <= 0.85) {
          const dir = moveDir !== 0 ? moveDir : Math.abs(this.vx) > 0.5 ? Math.sign(this.vx) : this.facing;
          this.activeZipline = {
            zip,
            t,
            dir,
            speed: Math.max(RUN_SPEED * 1.15, Math.abs(this.vx)),
          };
          this.airDashing = false;
          this.airDashTimer = 0;
          sound.checkpoint();
          this.spawnBurst?.(this.px, ry, '#fde047', 6);
          return;
        }
      }
    }

    // Try Monkey Bars
    const bars = this.monkeyBars || [];
    if (this.monkeyCooldown <= 0 && bars.length > 0 && this.vy <= 4.5 && !down) {
      for (const bar of bars) {
        if (this.px >= bar.left && this.px <= bar.right) {
          const topY = this.py + PLAYER_HEIGHT;
          if (Math.abs(topY - bar.y) <= 0.6) {
            this.activeMonkeyBars = { bar };
            this.py = bar.y - PLAYER_HEIGHT;
            this.vy = 0;
            this.airDashing = false;
            this.airDashTimer = 0;
            sound.checkpoint();
            return;
          }
        }
      }
    }

    // Try 2.5D Wall-Run Panel
    const panels = this.wallRunPanels || [];
    if (
      this.wallRunCooldown <= 0 &&
      panels.length > 0 &&
      moveDir !== 0 &&
      (jumpHeld || this.sprinting || Math.abs(this.vx) >= WALK_SPEED * 0.85) &&
      this.vy > -10
    ) {
      for (const p of panels) {
        const inX = this.px >= p.x - p.w / 2 && this.px <= p.x + p.w / 2;
        const inY = this.py + 0.9 >= p.y - p.h / 2 && this.py + 0.9 <= p.y + p.h / 2;
        if (inX && inY) {
          this.activeWallRun = { panel: p, dir: moveDir, timer: WALL_RUN_MAX_TIME };
          this.vy = Math.max(0, this.vy * 0.25);
          this.airDashing = false;
          this.airDashTimer = 0;
          this.awardFlowMove?.('wallRun');
          sound.sprint();
          return;
        }
      }
    }
  }

  getPlayerHeight() {
    return this.sliding ? SLIDE_HEIGHT : PLAYER_HEIGHT;
  }

  hasHeadroom(x, y, targetH) {
    const leftP = x - PLAYER_HALF_W + 0.04;
    const rightP = x + PLAYER_HALF_W - 0.04;
    const botP = y + 0.06;
    const topP = y + targetH - 0.04;
    for (const c of this.colliders) {
      if (!c.solid || c.type === 'hazard') continue;
      const left = c.x - c.w / 2;
      const right = c.x + c.w / 2;
      const bottom = c.y - c.h / 2;
      const top = c.y + c.h / 2;
      if (rightP > left && leftP < right && topP > bottom && botP < top) return false;
    }
    return true;
  }

  updateMovement(dt) {
    this.ensureParkourState();

    // Detect death-respawn (falls incremented), level reload, or direct respawn(true) without touching src/game.js
    const curFalls = this.falls || 0;
    if (curFalls > this._lastFalls) {
      this.resetParkourState(true);
    } else if (
      curFalls < this._lastFalls ||
      this._lastLevel !== this.currentLevel ||
      (this.levelTime || 0) < this._lastLevelTime ||
      (this.snapCamera && !this._sawSnapCamera)
    ) {
      this.resetParkourState(false);
    }

    this.rollJustLanded = false;
    if (this.rolling) this.squash = 0;

    // Carry player on moving platform
    if (this.onGround && this.standingPlatform) {
      this.px += this.standingPlatform.dx;
      this.py += this.standingPlatform.dy;
      if (this.standingPlatform.type === 'conveyor') this.px += (this.standingPlatform.speed || 0) * dt;
    }
    if (this.boostTimer > 0) this.boostTimer -= dt;

    // Read directional input
    const left = this.keys['ArrowLeft'] || this.keys['KeyA'];
    const right = this.keys['ArrowRight'] || this.keys['KeyD'];
    const up = this.keys['ArrowUp'] || this.keys['KeyW'] || this.keys['Space'];
    const down = this.keys['ArrowDown'] || this.keys['KeyS'];
    const shiftHeld = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight']);

    let moveDir = 0;
    if (left && !right) moveDir = -1;
    if (right && !left) moveDir = 1;

    if (moveDir === 0) {
      this.sprinting = false;
      this._doubleTapSprinting = false;
      this._sprintFromHold = false;
    }
    if (moveDir !== 0 && moveDir !== this.sprintDir) {
      this.sprinting = false;
      this._doubleTapSprinting = false;
      this._sprintFromHold = false;
    }
    if ((shiftHeld || settings.autoSprint || this.touchRun) && moveDir !== 0) {
      this.sprinting = true;
      this.sprintDir = moveDir;
      if (shiftHeld && !this._doubleTapSprinting) this._sprintFromHold = true;
    }
    if (moveDir !== 0 && this.wallJumpLock <= 0 && this.airDashTimer <= 0) this.facing = moveDir;

    // Check ladder overlap (including slightly below feet so ArrowDown can climb down!)
    const activeLadder = this.findLadder(down);
    if (activeLadder && (up || down || this.onLadder)) {
      if (!this.onLadder && (up || down)) {
        this.onLadder = true;
        this.vx = 0;
        this.vy = 0;
        this.sliding = false;
        this.slideTimer = 0;
        this.rolling = false;
        this.rollTimer = 0;
        this.vaulting = false;
        this.vaultTimer = 0;
        this.airDashTimer = 0;
        this.airDashing = false;
        this.airDashAvailable = true;
        // Gently center on ladder
        this.px += (activeLadder.x - this.px) * 0.35;
      }
    } else if (!activeLadder) {
      this.onLadder = false;
    }

    if (this.onLadder) {
      this.vx = moveDir * 3.8;
      this.vy = 0;
      if (up) this.vy = CLIMB_SPEED;
      if (down) this.vy = -CLIMB_SPEED;

      this.px += this.vx * dt;
      this.py += this.vy * dt;
      this.onGround = false;
      this.airDashAvailable = true;

      // Jump off ladder sideways if pressing jump + direction
      if (this.jumpBuffer > 0 && moveDir !== 0) {
        this.onLadder = false;
        this.vy = JUMP_VEL * 0.85;
        this.vx = moveDir * WALK_SPEED;
        this.jumpBuffer = 0;
        sound.jump();
      }
    } else {
      // M2/M3 Parkour Traversal Hook (wallrun, zipline, monkeybars, grapple)
      if (typeof this.updateParkourTraversal === 'function') {
        this.updateParkourTraversal(dt);
      }
      const traversing = typeof this.isTraversingParkour === 'function' && this.isTraversingParkour();

      if (!traversing) {
        // Decay timers
        if (this.wallJumpLock > 0) this.wallJumpLock = Math.max(0, this.wallJumpLock - dt);
        if (this.vaultTimer > 0) {
          this.vaultTimer = Math.max(0, this.vaultTimer - dt);
          if (this.vaultTimer <= 0) this.vaulting = false;
        }
        if (this.vaultJumpWindow > 0) this.vaultJumpWindow = Math.max(0, this.vaultJumpWindow - dt);
        if (this.heavyLandingStun > 0) this.heavyLandingStun = Math.max(0, this.heavyLandingStun - dt);
        if (this.rollTimer > 0) {
          this.rollTimer = Math.max(0, this.rollTimer - dt);
          if (this.rollTimer <= 0) this.rolling = false;
        }

        if (this.onGround) {
          this.coyoteTimer = 0.14;
          this.wallCoyoteTimer = 0;
          this.lastWallDir = 0;
          this.airDashAvailable = true;
        } else {
          this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
          if (this.wallSlideDir !== 0) {
            this.wallCoyoteTimer = WALL_COYOTE_TIME;
            this.lastWallDir = this.wallSlideDir;
            this.lastWallType = this.wallSlideType;
          } else {
            this.wallCoyoteTimer = Math.max(0, this.wallCoyoteTimer - dt);
          }
        }

        // Ground Slide initiation & maintenance
        if (
          this.onGround &&
          !this.sliding &&
          !this.rolling &&
          this.heavyLandingStun <= 0 &&
          this.slideBuffer > 0 &&
          (this.sprinting || this.boostTimer > 0 || Math.abs(this.vx) >= WALK_SPEED * 0.85)
        ) {
          const slideDir = moveDir !== 0 ? moveDir : (Math.abs(this.vx) > 0.5 ? Math.sign(this.vx) : this.facing);
          this.sliding = true;
          this.slideTimer = SLIDE_DURATION;
          this.slideDir = slideDir;
          this.facing = slideDir;
          this.vx = slideDir * Math.max(Math.abs(this.vx), SLIDE_BURST_SPEED);
          this.slideBuffer = 0;
          if (typeof this.awardFlowMove === 'function') this.awardFlowMove('slide');
          if (typeof this.spawnBurst === 'function') {
            this.spawnBurst(this.px - slideDir * 0.3, this.py + 0.12, '#fde047', 6);
            this.spawnBurst(this.px, this.py + 0.08, '#e2e8f0', 6);
          }
          sound.sprint?.();
        }

        if (this.sliding) {
          this.slideTimer = Math.max(0, this.slideTimer - dt);
          const wantEnd = !this.onGround || this.slideTimer <= 0 || (moveDir !== 0 && moveDir === -this.slideDir);
          if (wantEnd && this.hasHeadroom(this.px, this.py, PLAYER_HEIGHT)) {
            this.sliding = false;
            this.slideTimer = 0;
          } else if (this.onGround && Math.random() < 0.35 * dt * 60 && typeof this.spawnBurst === 'function') {
            this.spawnBurst(this.px - this.slideDir * 0.25, this.py + 0.08, '#fde047', 1);
          }
        }

        // Air Dash initiation
        if (
          !this.onGround &&
          this.dashBuffer > 0 &&
          this.airDashAvailable &&
          this.airDashTimer <= 0 &&
          (this.wallSlideDir === 0 || (moveDir !== 0 && moveDir === -this.wallSlideDir))
        ) {
          this.airDashAvailable = false;
          this.dashBuffer = 0;
          this.airDashTimer = AIR_DASH_DURATION;
          this.airDashing = true;
          this.airDashDir = moveDir !== 0 ? moveDir : (this.wallSlideDir !== 0 ? -this.wallSlideDir : this.facing);
          this.facing = this.airDashDir;
          this.vx = this.airDashDir * AIR_DASH_SPEED;
          this.vy = 0;
          this.canCutJump = false;
          this.wallSlideDir = 0;
          this.wallSlideType = 'none';
          this.wallJumpLock = 0;
          if (typeof this.awardFlowMove === 'function') this.awardFlowMove('airDash');
          if (typeof this.spawnBurst === 'function') this.spawnBurst(this.px, this.py + 0.9, '#38bdf8', 10);
          sound.sprint?.();
        }

        const onIce = this.onGround && this.standingPlatform && this.standingPlatform.type === 'ice';

        // Horizontal velocity & momentum preservation
        if (this.airDashTimer > 0) {
          this.airDashTimer = Math.max(0, this.airDashTimer - dt);
          this.airDashing = this.airDashTimer > 0;
          this.vx = this.airDashDir * AIR_DASH_SPEED;
          this.vy = 0;
        } else {
          this.airDashing = false;
          if (this.wallJumpLock <= 0) {
            const flowMult = typeof this.getFlowSpeedMultiplier === 'function' ? this.getFlowSpeedMultiplier() : 1;
            let targetSpeed = (this.sprinting ? RUN_SPEED : WALK_SPEED) * flowMult;
            let effDir = moveDir;
            if (this.boostTimer > 0) {
              targetSpeed = Math.max(targetSpeed, RUN_SPEED * 1.35 * flowMult);
              if (effDir === 0) effDir = this.facing;
            }
            if (this.heavyLandingStun > 0) targetSpeed *= 0.35;

            const crouchedWait = this.sliding && this.slideTimer <= 0 && !this.hasHeadroom(this.px, this.py, PLAYER_HEIGHT);
            const targetVx = crouchedWait ? effDir * WALK_SPEED * 0.75 : effDir * targetSpeed;
            const overspeedSameDir = effDir !== 0 && Math.sign(this.vx) === effDir && Math.abs(this.vx) > Math.abs(targetVx);

            let accel;
            if (this.sliding) {
              accel = effDir === this.slideDir ? 4.0 : 12.0;
            } else if (this.rolling) {
              accel = effDir === Math.sign(this.vx) ? 4.5 : 16.0;
            } else if (overspeedSameDir) {
              accel = this.onGround ? (onIce ? 1.5 : 6.5) : 1.1;
            } else {
              accel = this.onGround ? (onIce ? 3.2 : 55) : 32;
            }
            this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
          }
        }

        if (this.sprinting && this.onGround && !this.sliding && Math.random() < 0.35 * dt * 60) {
          this.spawnBurst(this.px, this.py + 0.1, '#bae6fd', 1);
        }

        // Gravity & Wall Slide (skip gravity during active Air Dash)
        if (this.airDashTimer <= 0) {
          let grav = GRAVITY;
          if (down && !this.onGround && this.vy < 0) grav *= 1.45;
          this.vy += grav * dt;

          const maxWallFall = this.wallSlideType === 'walljump' ? WALL_SLIDE_MAX_FALL : STD_WALL_SLIDE_MAX_FALL;
          if (this.wallSlideDir !== 0 && this.vy < maxWallFall) {
            this.vy = maxWallFall;
            if (Math.random() < 0.25 * dt * 60) {
              this.spawnBurst(this.px + this.wallSlideDir * PLAYER_HALF_W, this.py + 1.0, '#fde047', 1);
            }
          }
        }

        // Jump Priority: Ground/Coyote -> Wall/Wall-Coyote -> Air Jump
        if (this.jumpBuffer > 0) {
          if (this.coyoteTimer > 0) {
            if (!this.sliding || this.hasHeadroom(this.px, this.py, PLAYER_HEIGHT)) {
              if (this.sliding) {
                this.sliding = false;
                this.slideTimer = 0;
                const leapDir = moveDir !== 0 ? moveDir : (this.slideDir || this.facing);
                if (Math.abs(this.vx) < SLIDE_BURST_SPEED * 0.95) {
                  this.vx = leapDir * SLIDE_BURST_SPEED * 0.95;
                }
                if (typeof this.awardFlowMove === 'function') this.awardFlowMove('slideJump');
              } else if (this.vaultJumpWindow > 0) {
                const boostDir = moveDir !== 0 ? moveDir : this.facing;
                if (Math.abs(this.vx) < VAULT_BOOST_SPEED) {
                  this.vx = boostDir * VAULT_BOOST_SPEED;
                }
                this.vaultJumpWindow = 0;
                if (typeof this.awardFlowMove === 'function') this.awardFlowMove('vaultJump');
              }
              this.vy = JUMP_VEL;
              this.canCutJump = true;
              this.onGround = false;
              this.coyoteTimer = 0;
              this.wallCoyoteTimer = 0;
              this.lastWallDir = 0;
              this.jumpBuffer = 0;
              sound.jump();
              this.squash = -0.7;
              this.spawnBurst(this.px, this.py + 0.05, '#e2e8f0', 5);
            }
          } else if (this.wallSlideDir !== 0 || (this.wallCoyoteTimer > 0 && this.lastWallDir !== 0)) {
            const wDir = this.wallSlideDir !== 0 ? this.wallSlideDir : this.lastWallDir;
            this.vx = -wDir * WALL_JUMP_VX;
            this.vy = WALL_JUMP_VY;
            this.facing = -wDir;
            this.wallJumpLock = 0.18;
            this.wallSlideDir = 0;
            this.wallSlideType = 'none';
            this.wallCoyoteTimer = 0;
            this.lastWallDir = 0;
            this.jumpBuffer = 0;
            this.airDashAvailable = true;
            this.airDashTimer = 0;
            this.airDashing = false;
            if (typeof this.awardFlowMove === 'function') this.awardFlowMove('wallKick');
            sound.wallJump();
            this.squash = -0.5;
            this.spawnBurst(this.px, this.py + 0.9, '#fde047', 7);
          } else if (this.airJumps > 0) {
            this.airJumps--;
            this.vy = JUMP_VEL * 0.95;
            this.canCutJump = false;
            this.jumpBuffer = 0;
            sound.wallJump();
            this.squash = -0.6;
            this.spawnBurst(this.px, this.py + 0.1, '#67e8f9', 10);
          }
        }

        const wasOnGround = this.onGround;

        // Move & Resolve X
        this.px += this.vx * dt;
        this.wallSlideDir = 0;
        this.wallSlideType = 'none';
        this.resolveHorizontal(moveDir);

        // Move & Resolve Y
        this.preVy = this.vy;
        this.py += this.vy * dt;
        this.resolveVertical();

        // Precision Landing Roll vs Unrolled Heavy Landing Stun
        const justLanded =
          !wasOnGround &&
          this.onGround &&
          !this.onLadder &&
          this.standingPlatform?.type !== 'bounce';

        if (justLanded && this.preVy <= ROLL_FALL_THRESHOLD && (this.rollBuffer > 0 || down)) {
          this.rolling = true;
          this.rollTimer = 0.35;
          this.rollJustLanded = true;
          this.heavyLandingStun = 0;
          this.squash = 0;
          const rollDir = moveDir !== 0 ? moveDir : (Math.abs(this.vx) > 0.5 ? Math.sign(this.vx) : this.facing);
          const rollSpeed = Math.min(18.0, RUN_SPEED + Math.abs(this.preVy + 10) * 0.35);
          this.vx = rollDir * Math.max(Math.abs(this.vx), rollSpeed);
          this.facing = rollDir;
          this.rollBuffer = 0;
          this.slideBuffer = 0;
          if (typeof this.awardFlowMove === 'function') this.awardFlowMove('roll');
          if (typeof this.spawnBurst === 'function') this.spawnBurst(this.px, this.py + 0.1, '#fde047', 10);
        } else if (justLanded && this.preVy <= HEAVY_FALL_THRESHOLD) {
          this.heavyLandingStun = 0.22;
          this.vx *= 0.25;
        }
      }
    }

    // Decay flow combo & reset if momentum stops
    if (this.flowTimer > 0) {
      this.flowTimer = Math.max(0, this.flowTimer - dt);
      if (this.onGround && Math.abs(this.vx) < 0.5 && !this.sliding && !this.rolling && !this.vaulting) {
        this._flowIdleTimer = (this._flowIdleTimer || 0) + dt;
        if (this._flowIdleTimer >= 0.35) this.flowTimer = 0;
      } else {
        this._flowIdleTimer = 0;
      }
      if (this.flowTimer <= 0) {
        this.flowCombo = 0;
        this.flowTier = 0;
        this.lastFlowMove = null;
        this._flowIdleTimer = 0;
      }
    }

    // Decay action buffers at end of tick
    if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.slideBuffer > 0) this.slideBuffer = Math.max(0, this.slideBuffer - dt);
    if (this.dashBuffer > 0) this.dashBuffer = Math.max(0, this.dashBuffer - dt);
    if (this.grappleBuffer > 0) this.grappleBuffer = Math.max(0, this.grappleBuffer - dt);
    if (this.rollBuffer > 0) this.rollBuffer = Math.max(0, this.rollBuffer - dt);

    // Update reset trackers
    this._lastFalls = this.falls || 0;
    this._lastLevel = this.currentLevel || null;
    this._lastLevelTime = this.levelTime || 0;
    this._sawSnapCamera = !!this.snapCamera;
  }

  findLadder(wantDown) {
    const ph = this.getPlayerHeight();
    for (const l of this.ladders) {
      const halfW = l.w * 0.75;
      const top = l.y + l.h / 2;
      const bottom = l.y - l.h / 2;
      const reachTop = wantDown ? top + 0.6 : top;
      if (Math.abs(this.px - l.x) < halfW && this.py + ph > bottom && this.py <= reachTop) {
        return l;
      }
    }
    return null;
  }

  resolveHorizontal(moveDir) {
    const ph = this.getPlayerHeight();
    for (const c of this.colliders) {
      if (!c.solid) continue;
      const left = c.x - c.w / 2;
      const right = c.x + c.w / 2;
      const bottom = c.y - c.h / 2;
      const top = c.y + c.h / 2;

      if (
        this.px + PLAYER_HALF_W > left &&
        this.px - PLAYER_HALF_W < right &&
        this.py + ph > bottom + 0.08 &&
        this.py < top - 0.08
      ) {
        if (c.type === 'hazard') {
          this.resetParkourState(true);
          this.respawn(false);
          return;
        }
        // M2 sprint vaultbox / springboard hook
        if (typeof this.trySprintVaultBox === 'function' && this.trySprintVaultBox(c, moveDir)) {
          continue;
        }
        // Step-up assist for stairs (if top is <= 0.56 above feet)
        if (top - this.py <= VAULT_MIN_H && this.vy <= 0.5) {
          this.py = top;
          this.onGround = true;
          continue;
        }
        // Ledge Vault / Mantle for upper edge in (VAULT_MIN_H, VAULT_MAX_H]
        const ledgeDiff = top - this.py;
        const hitDir = this.vx > 0 ? 1 : this.vx < 0 ? -1 : 0;
        if (
          c.type !== 'vaultbox' &&
          ledgeDiff > VAULT_MIN_H &&
          ledgeDiff <= VAULT_MAX_H &&
          hitDir !== 0 &&
          (moveDir === hitDir || Math.abs(this.vx) >= 1.5) &&
          !this.onLadder
        ) {
          const ledgeX = hitDir > 0 ? Math.min(c.x, left + 0.25) : Math.max(c.x, right - 0.25);
          if (this.hasHeadroom(ledgeX, top, PLAYER_HEIGHT)) {
            this.px = hitDir > 0 ? Math.max(this.px, ledgeX) : Math.min(this.px, ledgeX);
            this.py = top;
            this.vy = 0;
            this.vx = hitDir * Math.max(Math.abs(this.vx), WALK_SPEED * 0.9);
            this.onGround = true;
            this.standingPlatform = c;
            this.sliding = false;
            this.slideTimer = 0;
            this.vaulting = true;
            this.vaultTimer = 0.22;
            this.vaultJumpWindow = 0.22;
            this.vaultDir = hitDir;
            this.airDashAvailable = true;
            this.airDashTimer = 0;
            this.airDashing = false;
            this.coyoteTimer = 0.14;
            if (typeof this.awardFlowMove === 'function') this.awardFlowMove('vault');
            if (typeof this.spawnBurst === 'function') this.spawnBurst(this.px, top + 0.05, '#bae6fd', 6);
            continue;
          }
        }

        const isWallJump = c.type === 'walljump';
        if (this.vx > 0) {
          this.px = left - PLAYER_HALF_W;
          this.vx = 0;
          this.airDashTimer = 0;
          this.airDashing = false;
          if (!this.onGround && moveDir > 0) {
            this.wallSlideDir = 1;
            if (this.wallSlideType !== 'walljump') {
              this.wallSlideType = isWallJump ? 'walljump' : 'standard';
            }
          }
        } else if (this.vx < 0) {
          this.px = right + PLAYER_HALF_W;
          this.vx = 0;
          this.airDashTimer = 0;
          this.airDashing = false;
          if (!this.onGround && moveDir < 0) {
            this.wallSlideDir = -1;
            if (this.wallSlideType !== 'walljump') {
              this.wallSlideType = isWallJump ? 'walljump' : 'standard';
            }
          }
        }
      }
    }
  }

  resolveVertical() {
    this.onGround = false;
    this.standingPlatform = null;
    const ph = this.getPlayerHeight();

    for (const c of this.colliders) {
      if (!c.solid) continue;
      const left = c.x - c.w / 2;
      const right = c.x + c.w / 2;
      const bottom = c.y - c.h / 2;
      const top = c.y + c.h / 2;

      if (this.px + PLAYER_HALF_W > left + 0.04 && this.px - PLAYER_HALF_W < right - 0.04) {
        if (this.py <= top && this.py + ph >= bottom) {
          if (c.type === 'hazard') {
            this.resetParkourState(true);
            this.respawn(false);
            return;
          }
          if (this.vy <= 0 && this.py + 0.6 >= top) {
            this.py = top;
            if (c.type === 'bounce') {
              this.vy = BOUNCE_VEL;
              this.onGround = false;
              sound.bounce();
              this.squash = -1;
              this.spawnBurst(this.px, top + 0.1, '#ec4899', 10);
            } else if (c.type === 'springboard') {
              const fast = this.sprinting || this.boostTimer > 0 || Math.abs(this.vx) >= RUN_SPEED * 0.85;
              const dir = Math.abs(this.vx) > 0.5 ? Math.sign(this.vx) : this.facing;
              this.vy = JUMP_VEL * 1.28;
              if (fast || Math.abs(this.vx) > 0.5) {
                this.vx = dir * Math.max(Math.abs(this.vx), fast ? VAULT_BOOST_SPEED * 1.08 : RUN_SPEED);
              }
              this.facing = dir;
              this.onGround = false;
              this.airDashAvailable = true;
              this.boostTimer = Math.max(this.boostTimer, fast ? 0.8 : 0.4);
              sound.bounce();
              this.squash = -0.9;
              this.spawnBurst(this.px, top + 0.1, '#22d3ee', 10);
              this.awardFlowMove?.('springboard');
            } else {
              this.vy = 0;
              this.onGround = true;
              this.canCutJump = false;
              this.standingPlatform = c;
              if (c.type === 'speed' && this.boostTimer <= 0.9) {
                this.boostTimer = 1.6;
                sound.sprint();
                this.spawnBurst(this.px, top + 0.1, '#facc15', 10);
                this.callbacks.onBanner?.('⚡ Speed Boost!', 'good');
              }
            }
          } else if (this.vy > 0 && this.py + ph - 0.5 <= bottom) {
            this.py = bottom - ph;
            this.vy = 0;
          }
        }
      }
    }
  }
}
