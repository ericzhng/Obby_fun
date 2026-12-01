// What the runner touches: sweeper bars, the void, checkpoints, clues, orbs, coins and the finish.
import { sound } from '../audio.js';
import { PLAYER_HALF_W, PLAYER_HEIGHT } from './constants.js';

export class InteractionMethods {
  updateHazards(dt) {
    // Spinners & Hazards
    for (const s of this.spinners) {
      s.angle += s.speed * dt;
      s.group.rotation.y = s.angle;
      const barEndX = s.x + Math.cos(s.angle) * s.radius;
      const barEndZ = Math.sin(s.angle) * s.radius;
      if (Math.abs(barEndZ) < 0.55) {
        const minX = Math.min(s.x - Math.abs(Math.cos(s.angle) * s.radius), barEndX);
        const maxX = Math.max(s.x + Math.abs(Math.cos(s.angle) * s.radius), barEndX);
        const ph = typeof this.getPlayerHeight === 'function' ? this.getPlayerHeight() : PLAYER_HEIGHT;
        if (
          this.px + PLAYER_HALF_W > minX &&
          this.px - PLAYER_HALF_W < maxX &&
          this.py < s.y + 0.25 &&
          this.py + ph > s.y - 0.25
        ) {
          this.respawn(false);
          break;
        }
      }
    }

    // Void fall
    if (this.py < this.currentLevel.voidY) {
      this.respawn(false);
    }
  }

  updatePickups(dt) {
    // Checkpoints
    for (const cp of this.checkpointMeshes) {
      if (Math.abs(this.px - cp.x) < 1.2 && Math.abs(this.py - cp.y) < 1.8) {
        if (!this.activatedCheckpoints.has(cp.id)) {
          this.activatedCheckpoints.add(cp.id);
          this.spawnPos = { x: cp.x, y: cp.y + 0.6 };
          cp.flagMat.color.set('#22c55e');
          cp.flagMat.emissive.set('#15803d');
          sound.checkpoint();
          this.spawnBurst(cp.x, cp.y + 1.2, '#4ade80', 12);
          this.callbacks.onBanner?.(`Checkpoint ${this.activatedCheckpoints.size} / ${this.checkpointMeshes.length}`, 'good');
        }
      }
    }

    // Clues
    for (const clue of this.clueMeshes) {
      clue.crystal.rotation.y += dt * 2.2;
      clue.ring.rotation.x += dt * 1.5;
      clue.ring.rotation.y -= dt * 1.2;
      clue.group.position.y = clue.y + Math.sin(this.levelTime * 3) * 0.18;

      if (!clue.found && Math.hypot(this.px - clue.x, this.py + 0.9 - clue.y) < 1.25) {
        clue.found = true;
        clue.group.visible = false;
        this.foundClues.add(clue.id);
        sound.clue();
        this.spawnBurst(clue.x, clue.y, '#fde047', 16);
        this.callbacks.onClueFound?.(clue);
      }
    }

    // Double-jump orbs
    for (const o of this.djOrbs) {
      o.core.rotation.y += dt * 3;
      o.core.rotation.x += dt * 2;
      o.group.position.y = o.y + Math.sin(this.levelTime * 2.5 + o.x) * 0.15;
      if (o.cooldown > 0) {
        o.cooldown -= dt;
        if (o.cooldown <= 0) o.group.visible = true;
      } else if (Math.hypot(this.px - o.x, this.py + 0.9 - o.y) < 1.2) {
        this.airJumps = 1;
        this.airDashAvailable = true;
        o.cooldown = 3;
        o.group.visible = false;
        sound.checkpoint();
        this.spawnBurst(o.x, o.y, '#67e8f9', 12);
        this.callbacks.onBanner?.('🌀 Double Jump ready!', 'good');
      }
    }

    // Coins
    for (const co of this.coinMeshes) {
      if (co.taken) continue;
      co.coin.rotation.z += dt * 4;
      co.group.position.y = co.y + Math.sin(this.levelTime * 3 + co.x) * 0.1;
      if (Math.hypot(this.px - co.x, this.py + 0.9 - co.y) < 1.0) {
        co.taken = true;
        co.group.visible = false;
        this.coins++;
        sound.coin();
        this.spawnBurst(co.x, co.y, '#fbbf24', 5);
      }
    }
    if (this.lavaMesh) this.lavaMesh.position.x = this.px;

    // Finish Portal
    if (this.finishMesh) {
      this.finishMesh.portal.material.opacity = 0.35 + 0.2 * Math.sin(this.levelTime * 4);
      // The portal is ~3.6 tall: passing through it counts anywhere between a stumble below its base and the top
      // of a jump or air dash through the gate (feet up to 4 above the base), not just a walk-in.
      const portalDy = this.py - this.finishMesh.y;
      if (Math.abs(this.px - this.finishMesh.x) < 1.4 && portalDy > -2.2 && portalDy < 4.0) {
        this.finished = true;
        sound.victory();
        this.spawnBurst(this.finishMesh.x, this.finishMesh.y + 1.5, '#facc15', 28);
        this.pendingVictory = {
          levelId: this.currentLevel.id,
          time: this.elapsed,
          cluesFound: this.foundClues.size,
          totalClues: this.currentLevel.clues.length,
          falls: this.falls,
          coins: this.coins,
          totalCoins: this.coinMeshes.length,
          skips: this.skips,
          // stable ids so the economy can pay each coin / clue only once per level
          coinIds: this.coinMeshes.map((co, idx) => (co.taken ? idx : -1)).filter((idx) => idx >= 0),
          clueIds: [...this.foundClues],
        };
        this.finalizeGhostAndMedal?.(this.pendingVictory);
        this.celebrateTimer = 1.6;
        this.confettiTimer = 0;
        this.shake = 0.12;
      }
    }
  }
}
