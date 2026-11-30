// The runner's movement: input to velocity, jumping, ladders and collisions.
import { sound } from '../audio.js';
import { WALK_SPEED, RUN_SPEED, GRAVITY, JUMP_VEL, BOUNCE_VEL, WALL_SLIDE_MAX_FALL, WALL_JUMP_VX, WALL_JUMP_VY, CLIMB_SPEED, PLAYER_HALF_W, PLAYER_HEIGHT } from './constants.js';

export class PhysicsMethods {
  updateMovement(dt) {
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

    let moveDir = 0;
    if (left && !right) moveDir = -1;
    if (right && !left) moveDir = 1;
    if (moveDir === 0) this.sprinting = false;
    if (moveDir !== 0 && moveDir !== this.sprintDir) this.sprinting = false;
    if (this.touchRun && moveDir !== 0) {
      this.sprinting = true;
      this.sprintDir = moveDir;
    }
    if (moveDir !== 0 && this.wallJumpLock <= 0) this.facing = moveDir;

    // Check ladder overlap (including slightly below feet so ArrowDown can climb down!)
    const activeLadder = this.findLadder(down);
    if (activeLadder && (up || down || this.onLadder)) {
      if (!this.onLadder && (up || down)) {
        this.onLadder = true;
        this.vx = 0;
        this.vy = 0;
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

      // Jump off ladder sideways if pressing jump + direction
      if (this.jumpBuffer > 0 && moveDir !== 0) {
        this.onLadder = false;
        this.vy = JUMP_VEL * 0.85;
        this.vx = moveDir * WALK_SPEED;
        this.jumpBuffer = 0;
        sound.jump();
      }
    } else {
      // Normal / Sprint / Parkour physics
      if (this.wallJumpLock > 0) this.wallJumpLock -= dt;
      let targetSpeed = this.sprinting ? RUN_SPEED : WALK_SPEED;
      if (this.boostTimer > 0) {
        targetSpeed = RUN_SPEED * 1.35;
        if (moveDir === 0) moveDir = this.facing;
      }
      const onIce = this.onGround && this.standingPlatform && this.standingPlatform.type === 'ice';

      if (this.wallJumpLock <= 0) {
        const accel = this.onGround ? (onIce ? 3.2 : 55) : 32;
        const targetVx = moveDir * targetSpeed;
        this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
      }

      if (this.sprinting && this.onGround && Math.random() < 0.35 * dt * 60) {
        this.spawnBurst(this.px, this.py + 0.1, '#bae6fd', 1);
      }

      // Gravity & Wall Slide
      let grav = GRAVITY;
      if (down && !this.onGround && this.vy < 0) grav *= 1.45;
      this.vy += grav * dt;

      if (this.wallSlideDir !== 0 && this.vy < WALL_SLIDE_MAX_FALL) {
        this.vy = WALL_SLIDE_MAX_FALL;
        if (Math.random() < 0.25 * dt * 60) {
          this.spawnBurst(this.px + this.wallSlideDir * PLAYER_HALF_W, this.py + 1.0, '#fde047', 1);
        }
      }

      // Timers
      if (this.onGround) this.coyoteTimer = 0.14;
      else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

      if (this.jumpBuffer > 0) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

      // Jump or Wall Jump
      if (this.jumpBuffer > 0) {
        if (this.coyoteTimer > 0) {
          this.vy = JUMP_VEL;
          this.canCutJump = true;
          this.onGround = false;
          this.coyoteTimer = 0;
          this.jumpBuffer = 0;
          sound.jump();
          this.squash = -0.7;
          this.spawnBurst(this.px, this.py + 0.05, '#e2e8f0', 5);
        } else if (this.wallSlideDir !== 0) {
          this.vx = -this.wallSlideDir * WALL_JUMP_VX;
          this.vy = WALL_JUMP_VY;
          this.facing = -this.wallSlideDir;
          this.wallJumpLock = 0.18;
          this.wallSlideDir = 0;
          this.jumpBuffer = 0;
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

      // Move & Resolve X
      this.px += this.vx * dt;
      this.wallSlideDir = 0;
      this.resolveHorizontal(moveDir);

      // Move & Resolve Y
      this.preVy = this.vy;
      this.py += this.vy * dt;
      this.resolveVertical();
    }
  }

  findLadder(wantDown) {
    for (const l of this.ladders) {
      const halfW = l.w * 0.75;
      const top = l.y + l.h / 2;
      const bottom = l.y - l.h / 2;
      const reachTop = wantDown ? top + 0.6 : top;
      if (Math.abs(this.px - l.x) < halfW && this.py + PLAYER_HEIGHT > bottom && this.py <= reachTop) {
        return l;
      }
    }
    return null;
  }

  resolveHorizontal(moveDir) {
    for (const c of this.colliders) {
      if (!c.solid) continue;
      const left = c.x - c.w / 2;
      const right = c.x + c.w / 2;
      const bottom = c.y - c.h / 2;
      const top = c.y + c.h / 2;

      if (
        this.px + PLAYER_HALF_W > left &&
        this.px - PLAYER_HALF_W < right &&
        this.py + PLAYER_HEIGHT > bottom + 0.08 &&
        this.py < top - 0.08
      ) {
        if (c.type === 'hazard') {
          this.respawn(false);
          return;
        }
        // Step-up assist for stairs (if top is <= 0.55 above feet)
        if (top - this.py <= 0.56 && this.vy <= 0.5) {
          this.py = top;
          this.onGround = true;
          continue;
        }

        if (this.vx > 0) {
          this.px = left - PLAYER_HALF_W;
          this.vx = 0;
          if (!this.onGround && c.type === 'walljump' && moveDir > 0) this.wallSlideDir = 1;
        } else if (this.vx < 0) {
          this.px = right + PLAYER_HALF_W;
          this.vx = 0;
          if (!this.onGround && c.type === 'walljump' && moveDir < 0) this.wallSlideDir = -1;
        }
      }
    }
  }

  resolveVertical() {
    this.onGround = false;
    this.standingPlatform = null;

    for (const c of this.colliders) {
      if (!c.solid) continue;
      const left = c.x - c.w / 2;
      const right = c.x + c.w / 2;
      const bottom = c.y - c.h / 2;
      const top = c.y + c.h / 2;

      if (this.px + PLAYER_HALF_W > left + 0.04 && this.px - PLAYER_HALF_W < right - 0.04) {
        if (this.py <= top && this.py + PLAYER_HEIGHT >= bottom) {
          if (c.type === 'hazard') {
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
          } else if (this.vy > 0 && this.py + PLAYER_HEIGHT - 0.5 <= bottom) {
            this.py = bottom - PLAYER_HEIGHT;
            this.vy = 0;
          }
        }
      }
    }
  }
}
