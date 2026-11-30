// Keyboard / touch input, pausing and stage skipping.
import { sound } from '../audio.js';
import { DOUBLE_TAP_MS } from './constants.js';

export class InputMethods {
  bindEvents() {
    window.addEventListener('resize', () => this.handleResize());

    window.addEventListener('keydown', (e) => {
      if (!this.running) return;
      if (e.target && e.target.tagName === 'INPUT') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.pressKey(e.code);
    });
    window.addEventListener('keyup', (e) => this.releaseKey(e.code));
    window.addEventListener('blur', () => {
      if (this.running && !this.finished && !this.paused) this.setPaused(true);
    });
  }

  pressKey(code) {
    if (!this.running) return;
    if (code === 'KeyP') {
      if (!this.finished) this.setPaused(!this.paused);
      return;
    }
    if (this.paused || this.finished) return;

    if (!this.keys[code]) {
      const now = performance.now();
      if (code === 'ArrowLeft' || code === 'KeyA') {
        if (now - this.lastTap.left < DOUBLE_TAP_MS) {
          this.sprinting = true;
          this.sprintDir = -1;
          sound.sprint();
        }
        this.lastTap.left = now;
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        if (now - this.lastTap.right < DOUBLE_TAP_MS) {
          this.sprinting = true;
          this.sprintDir = 1;
          sound.sprint();
        }
        this.lastTap.right = now;
      }

      if (code === 'ArrowUp' || code === 'KeyW' || code === 'Space') {
        this.jumpBuffer = 0.15;
      }
    }

    this.keys[code] = true;

    if (code === 'KeyR') this.respawn(true); // manual restart from checkpoint: no fall, no effects
    if (code === 'KeyK') this.skipStage();
  }

  releaseKey(code) {
    this.keys[code] = false;
    if (['ArrowUp', 'KeyW', 'Space'].includes(code) && this.canCutJump && this.vy > 5) {
      this.vy *= 0.5; // short tap = short hop
      this.canCutJump = false;
    }
    if ((code === 'ArrowLeft' || code === 'KeyA') && this.sprintDir === -1) this.sprinting = false;
    if ((code === 'ArrowRight' || code === 'KeyD') && this.sprintDir === 1) this.sprinting = false;
  }

  setPaused(v) {
    if (this.paused === v) return;
    this.paused = v;
    if (v) {
      for (const k of Object.keys(this.keys)) this.keys[k] = false;
      this.sprinting = false;
    }
    this.callbacks.onPause?.(v);
  }

  skipStage() {
    if (this.dead) return;
    const next = this.checkpointMeshes
      .filter((c) => !this.activatedCheckpoints.has(c.id))
      .sort((p, q) => p.x - q.x)[0];
    if (!next) {
      this.callbacks.onBanner?.('No more stages to skip', 'danger');
      return;
    }
    this.checkpointMeshes.forEach((c) => {
      if (c.x <= next.x) this.activatedCheckpoints.add(c.id);
    });
    this.skips++;
    this.spawnPos = { x: next.x, y: next.y + 0.6 };
    next.flagMat.color.set('#22c55e');
    next.flagMat.emissive.set('#15803d');
    this.px = this.spawnPos.x;
    this.py = this.spawnPos.y;
    this.vx = 0;
    this.vy = 0;
    this.onLadder = false;
    this.resetCrumbles();
    sound.checkpoint();
    this.spawnBurst(this.px, this.py + 1, '#60a5fa', 14);
    this.callbacks.onBanner?.('⏭ Stage skipped', 'good');
  }
}
