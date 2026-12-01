// Game feel: particles, debris, trail, landing indicator, camera, death and finish sequences.
import * as THREE from 'three';
import { sound } from '../audio.js';
import { settings } from '../settings.js';
import { WALK_SPEED, RUN_SPEED } from './constants.js';

// [normal, boosted] colours of the single-colour trail cosmetics (rainbow is computed)
const TRAIL_COLORS = {
  fire: ['#fb923c', '#fef08a'],
  neon: ['#22d3ee', '#e879f9'],
  ice: ['#7dd3fc', '#e0f2fe'],
  toxic: ['#84cc16', '#d9f99d'],
  galaxy: ['#a78bfa', '#f0abfc'],
  shadow: ['#475569', '#cbd5e1'],
  gold: ['#facc15', '#fef9c3'],
};

export class EffectMethods {
  buildEffectAssets() {
    // Shared resources: created once, never per spawn (avoids leaking GPU buffers)
    this.burstGeo = new THREE.SphereGeometry(0.09, 6, 6);
    this.burstMats = new Map();
    this.debrisGeos = new Map();
    this.trailMatCache = new Map();
    this.studTexCache = new Map();
    // Speed-streak trail
    this.trailGeo = new THREE.BoxGeometry(0.9, 0.07, 0.07);
    this.trailMats = {
      sprint: new THREE.MeshBasicMaterial({ color: '#bae6fd' }),
      boost: new THREE.MeshBasicMaterial({ color: '#fde047' }),
      flow1: new THREE.MeshBasicMaterial({ color: '#38bdf8' }),
      flow2: new THREE.MeshBasicMaterial({ color: '#22d3ee' }),
      flow3: new THREE.MeshBasicMaterial({ color: '#a855f7' }),
      flow4: new THREE.MeshBasicMaterial({ color: '#facc15' }),
    };

    // Landing indicator: drop beam + target ring + ground disc
    const mk = (opacity) => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity, depthWrite: false });
    this.landMats = { beam: mk(0.18), ring: mk(0.7), disc: mk(0.35) };
    this.landBeam = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 1), this.landMats.beam);
    this.landRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24), this.landMats.ring);
    this.landRing.position.y = 0.35;
    this.landDisc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), this.landMats.disc);
    this.landDisc.rotation.x = -Math.PI / 2;
    this.landGroup = new THREE.Group();
    this.landGroup.add(this.landBeam, this.landRing, this.landDisc);
    this.landGroup.visible = false;
    this.scene.add(this.landGroup);
  }

  spawnBurst(x, y, color, count = 8) {
    count = settings.effects > 0 ? Math.max(1, Math.round(count * settings.effects)) : 0;
    if (count === 0) return;
    let mat = this.burstMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.burstMats.set(color, mat);
    }
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.burstGeo, mat);
      m.position.set(x, y, (Math.random() - 0.5) * 0.6);
      this.particleGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 5 + 1,
        life: 0.45 + Math.random() * 0.25,
      });
    }
  }

  spawnDebris() {
    if (settings.effects <= 0) return;
    const cfg = this.charConfig || {};
    const skin = cfg.skinColor || '#fcd34d';
    const hair = cfg.hairColor || '#3b2a1a';
    const shirt = cfg.shirtColor || '#ef4444';
    const pants = cfg.pantsColor || '#1d4ed8';
    const DARK = '#1e293b';
    const parts = [
      { c: skin, s: [0.5, 0.5, 0.5], y: 1.55, head: true }, // head (shows the headshot photo, if set)
      { c: shirt, s: [0.7, 0.75, 0.4], y: 1.0 }, // torso
      { c: skin, s: [0.25, 0.7, 0.25], y: 1.0, ox: -0.5 }, // arms
      { c: skin, s: [0.25, 0.7, 0.25], y: 1.0, ox: 0.5 },
      { c: pants, s: [0.3, 0.65, 0.3], y: 0.35, ox: -0.17 }, // legs
      { c: pants, s: [0.3, 0.65, 0.3], y: 0.35, ox: 0.17 },
    ];

    // Hair
    const style = cfg.hairStyle || 'spiky';
    if (style === 'mohawk') parts.push({ c: hair, s: [0.12, 0.35, 0.5], y: 1.9 });
    else if (style === 'curly') parts.push({ c: hair, s: [0.62, 0.3, 0.62], y: 1.85 });
    else if (style === 'ponytail') {
      parts.push({ c: hair, s: [0.54, 0.2, 0.54], y: 1.85 });
      parts.push({ c: hair, s: [0.16, 0.5, 0.16], y: 1.5, oz: -0.3 });
    } else if (style !== 'bald') {
      parts.push({ c: hair, s: [0.54, 0.2, 0.54], y: 1.85 });
      if (style === 'spiky') parts.push({ c: hair, s: [0.15, 0.3, 0.15], y: 2.05 });
    }

    // Headgear / glasses
    if (cfg.accessory === 'cap') {
      parts.push({ c: '#ef4444', s: [0.6, 0.2, 0.6], y: 1.95 });
      parts.push({ c: '#ef4444', s: [0.55, 0.05, 0.3], y: 1.82, oz: 0.3 });
    } else if (cfg.accessory === 'shades') {
      parts.push({ c: DARK, s: [0.5, 0.12, 0.08], y: 1.58, oz: 0.26 });
    } else if (cfg.accessory === 'headphones') {
      parts.push({ c: DARK, s: [0.64, 0.07, 0.07], y: 1.9 });
      parts.push({ c: '#f59e0b', s: [0.14, 0.2, 0.2], y: 1.55, ox: -0.32 });
      parts.push({ c: '#f59e0b', s: [0.14, 0.2, 0.2], y: 1.55, ox: 0.32 });
    }

    // Back gear
    if (cfg.backGear === 'backpack') {
      parts.push({ c: '#f59e0b', s: [0.45, 0.5, 0.24], y: 1.0, oz: -0.3 });
    } else if (cfg.backGear === 'jetpack') {
      parts.push({ c: '#94a3b8', s: [0.18, 0.5, 0.18], y: 1.0, ox: -0.13, oz: -0.3 });
      parts.push({ c: '#94a3b8', s: [0.18, 0.5, 0.18], y: 1.0, ox: 0.13, oz: -0.3 });
    } else if (cfg.backGear === 'cape') {
      parts.push({ c: '#ef4444', s: [0.55, 0.8, 0.05], y: 0.95, oz: -0.3 });
    }

    this.debrisMats = this.debrisMats || new Map();
    const matFor = (color) => {
      let mat = this.debrisMats.get(color);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
        this.debrisMats.set(color, mat);
      }
      return mat;
    };

    // Head with the uploaded photo on its front face
    let headMaterials = null;
    if (cfg.headshotDataUrl) {
      if (!this.headTex || this.headTexUrl !== cfg.headshotDataUrl) {
        this.headTex?.dispose();
        this.photoMat?.dispose();
        this.headTex = new THREE.TextureLoader().load(cfg.headshotDataUrl);
        this.headTex.colorSpace = THREE.SRGBColorSpace;
        this.headTexUrl = cfg.headshotDataUrl;
        this.photoMat = new THREE.MeshStandardMaterial({ map: this.headTex, roughness: 0.6 });
      }
      const skinMat = matFor(skin);
      headMaterials = [skinMat, skinMat, skinMat, skinMat, this.photoMat, skinMat]; // +z face = photo
    }

    for (const part of parts) {
      const ox = part.ox || 0;
      const oz = part.oz || 0;
      const gkey = part.s.join(',');
      let geo = this.debrisGeos.get(gkey);
      if (!geo) {
        geo = new THREE.BoxGeometry(...part.s);
        this.debrisGeos.set(gkey, geo);
      }
      const m = new THREE.Mesh(geo, part.head && headMaterials ? headMaterials : matFor(part.c));
      m.position.set(this.px + ox, this.py + part.y, oz);
      this.particleGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: ox * 7 + (Math.random() - 0.5) * 5,
        vy: 4 + Math.random() * 7,
        vz: (Math.random() - 0.5) * 4 + oz * 3,
        grav: 26,
        spin: [(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14],
        life: 1.5,
      });
    }
  }

  spawnTrail(boost) {
    // Colour comes from the equipped trail cosmetic
    const kind = (this.charConfig && this.charConfig.trail) || 'default';
    const flowTier = this.flowTier || 0;
    let mat;
    if (kind === 'default') {
      if (flowTier >= 1 && flowTier <= 4) mat = this.trailMats[`flow${flowTier}`];
      else if (boost) mat = this.trailMats.boost;
      else mat = this.trailMats.sprint;
    } else {
      let color;
      const pair = TRAIL_COLORS[kind];
      if (pair) color = boost ? pair[1] : pair[0];
      else {
        const hue = Math.floor(((this.levelTime * 0.9) % 1) * 24) / 24; // rainbow: 24 cached steps
        color = '#' + new THREE.Color().setHSL(hue, 0.9, 0.6).getHexString();
      }
      mat = this.trailMatCache.get(color);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ color });
        this.trailMatCache.set(color, mat);
      }
    }
    const m = new THREE.Mesh(this.trailGeo, mat);
    const dir = Math.sign(this.vx) || this.facing;
    m.position.set(this.px - dir * 0.5, this.py + 0.25 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6);
    this.particleGroup.add(m);
    this.particles.push({ mesh: m, vx: -dir * 1.5, vy: 0, grav: 0, life: 0.5 });
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.vy -= (pt.grav ?? 14) * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      if (pt.vz) pt.mesh.position.z += pt.vz * dt;
      if (pt.spin) {
        pt.mesh.rotation.x += pt.spin[0] * dt;
        pt.mesh.rotation.y += pt.spin[1] * dt;
        pt.mesh.rotation.z += pt.spin[2] * dt;
        pt.mesh.scale.setScalar(Math.max(0.01, Math.min(1, pt.life * 2.5)));
      } else {
        pt.mesh.scale.setScalar(Math.max(0.01, pt.life * 2));
      }
      if (pt.life <= 0) {
        this.particleGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }
  }

  updateLandingIndicator() {
    const show =
      settings.landing !== 'off' && !this.onGround && !this.onLadder && this.wallSlideDir === 0 && !this.dead && !this.finished;
    let best = -Infinity;
    let hazard = false;
    if (show) {
      for (const c of this.colliders) {
        if (!c.solid) continue;
        if (this.px + 0.3 > c.x - c.w / 2 + 0.04 && this.px - 0.3 < c.x + c.w / 2 - 0.04) {
          const top = c.y + c.h / 2;
          if (top <= this.py + 0.3 && top > best) {
            best = top;
            hazard = c.type === 'hazard';
          }
        }
      }
    }
    const h = this.py - best;
    if (!show || best === -Infinity || h < 1.0) {
      this.landGroup.visible = false;
      return;
    }
    this.landGroup.visible = true;
    this.landBeam.visible = settings.landing === 'full';
    this.landGroup.position.set(this.px, best + 0.03, 0);
    this.landBeam.scale.y = Math.max(0.01, h - 0.1);
    this.landBeam.position.y = h / 2;
    const sc = 0.8 + Math.min(h, 8) * 0.06; // shrinks as you get closer
    this.landRing.scale.setScalar(sc);
    this.landDisc.scale.setScalar(sc);
    const col = hazard ? '#ef4444' : '#ffffff';
    for (const m of Object.values(this.landMats)) m.color.set(col);
  }

  updateMotionFeedback(dt) {
    // Landing impact, footsteps
    if (this.onGround && !this.wasGround && this.preVy < -6 && !this.onLadder) {
      const impact = -this.preVy;
      if (!this.rolling && !this.rollJustLanded) {
        this.squash = Math.min(1, impact / 22);
      } else {
        this.squash = 0;
      }
      this.spawnBurst(this.px - 0.3, this.py + 0.05, '#e2e8f0', Math.min(8, 2 + Math.floor(impact / 5)));
      this.spawnBurst(this.px + 0.3, this.py + 0.05, '#e2e8f0', Math.min(8, 2 + Math.floor(impact / 5)));
      sound.land(impact);
      if (impact > 20) this.shake = Math.max(this.shake, 0.07);
    }
    this.wasGround = this.onGround;

    const slippery = this.standingPlatform && this.standingPlatform.type === 'ice';
    if (this.onGround && !this.onLadder && !slippery && Math.abs(this.vx) > 1.5) {
      this.footTimer -= dt * (this.sprinting || this.boostTimer > 0 ? 1.6 : 1);
      if (this.footTimer <= 0) {
        sound.footstep();
        this.footTimer = 0.32;
      }
    } else {
      this.footTimer = Math.min(this.footTimer, 0.08);
    }

    // Speed trail
    this.trailTimer -= dt;
    if (settings.effects > 0 && Math.abs(this.vx) > 9 && !this.onLadder && this.trailTimer <= 0) {
      this.trailTimer = 0.04 / Math.max(0.3, settings.effects);
      this.spawnTrail(this.boostTimer > 0);
    }
  }

  updatePresentation(dt) {
    // Update character transform & animation
    this.character.root.position.set(this.px, this.py, 0);
    let animState = 'idle';
    if (this.activeGrapple) animState = 'swing';
    else if (this.activeZipline) animState = 'zipline';
    else if (this.activeMonkeyBars) animState = 'hang';
    else if (this.activeWallRun) animState = 'wallRun';
    else if (this.rolling) animState = 'roll';
    else if (this.vaulting) animState = 'vault';
    else if (this.sliding) animState = 'slide';
    else if (this.airDashing) animState = 'airDash';
    else if (this.onLadder) animState = Math.abs(this.vy) > 0.2 ? 'climb' : 'idle';
    else if (this.wallSlideDir !== 0) animState = 'wallSlide';
    else if (!this.onGround) animState = this.vy > 0 ? 'jump' : 'fall';
    else if (Math.abs(this.vx) > 0.6) animState = this.sprinting ? 'run' : 'walk';

    this.character.updateAnimation(dt, animState, this.facing);
    this.squash += (0 - this.squash) * (1 - Math.exp(-dt * 14));
    const sq = this.squash * settings.effects;
    this.character.root.scale.set(1 + sq * 0.22, 1 - sq * 0.28, 1 + sq * 0.22);

    this.updateParticles(dt);

    this.updateCamera(dt);

    // Move sun with player for crisp shadows everywhere
    this.sunLight.position.set(this.px + 12, this.py + 22, 16);
    this.sunLight.target.position.set(this.px, this.py, 0);

    this.updateLandingIndicator();
    this.animState = animState;
  }

  updateCamera(dt) {
    // Smooth 3D follow camera with speed-reactive lookahead, FOV, and wall-run lean
    const vxAbs = Math.abs(this.vx || 0);
    const speedLead = Math.max(-3.6, Math.min(3.6, (this.vx || 0) * 0.24));
    let camTargetX = this.px + this.facing * 2.4 + speedLead;
    const camTargetY = this.py + 3.4;

    // Dramatic zoom as the finish portal approaches
    let zoomT = 0;
    if (this.finishMesh) {
      const d = Math.hypot(this.finishMesh.x - this.px, (this.finishMesh.y - this.py) * 0.7);
      zoomT = Math.max(0, Math.min(1, 1 - d / 16));
      zoomT = zoomT * zoomT * (3 - 2 * zoomT);
      camTargetX += (this.finishMesh.x - camTargetX) * 0.3 * zoomT;
    }
    const speedRatio = Math.max(0, Math.min(1, (vxAbs - WALK_SPEED) / (RUN_SPEED * 1.35 - WALK_SPEED)));
    const flowBonus = Math.min(2.5, (this.flowTier || 0) * 0.6);
    const fxScale = Math.min(1.5, settings.effects);
    const speedFov = (speedRatio * 6.5 + flowBonus * speedRatio) * fxScale;
    const targetFov = Math.min(58, 48 + speedFov - 10 * zoomT * fxScale);
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 4));
      this.camera.updateProjectionMatrix();
    }
    const targetLean = this.activeWallRun ? this.activeWallRun.dir * 0.055 * fxScale : 0;
    this.camLean = this.camLean || 0;
    if (this.snapCamera) {
      this.camLean = targetLean;
    } else {
      const leanRate = targetLean === 0 ? 16 : 10;
      this.camLean += (targetLean - this.camLean) * (1 - Math.exp(-dt * leanRate));
    }
    if (this.finishMesh) this.finishMesh.portal.scale.setScalar(1 + 0.12 * zoomT);
    this.camera.position.x -= this.camOffX;
    this.camera.position.y -= this.camOffY;
    if (this.snapCamera) {
      this.camera.position.x = camTargetX;
      this.camera.position.y = camTargetY;
      this.snapCamera = false;
    }
    this.camera.position.x += (camTargetX - this.camera.position.x) * (1 - Math.exp(-dt * 6));
    this.camera.position.y += (camTargetY - this.camera.position.y) * (1 - Math.exp(-dt * 5));
    this.shake *= Math.exp(-dt * 9);
    if (this.shake > 0.003) {
      this.camOffX = (Math.random() - 0.5) * 2 * this.shake * settings.effects;
      this.camOffY = (Math.random() - 0.5) * 2 * this.shake * settings.effects;
    } else {
      this.camOffX = this.camOffY = 0;
    }
    this.camera.position.x += this.camOffX;
    this.camera.position.y += this.camOffY;
    this.camera.position.z = 16.5 * settings.camera;
    this.camera.lookAt(this.camera.position.x * 0.98 + this.px * 0.02, this.py + 1.5, 0);
    this.camera.rotation.z = this.camLean || 0;
  }

  updateDead(dt) {
    this.elapsed += dt;
    this.deathTimer -= dt;
    this.updateParticles(dt * 0.35); // slow-motion debris
    this.updateCamera(dt * 0.35);
    this.landGroup.visible = false;
    if (this.deathTimer <= 0) this.respawn(true);
  }

  celebrate(dt) {
    this.celebrateTimer -= dt;
    this.landGroup.visible = false;
    const sdt = this.celebrateTimer > 0.75 ? dt * 0.35 : dt; // slow-motion beat
    this.updateParticles(sdt);
    this.camera.fov += (38 - this.camera.fov) * (1 - Math.exp(-dt * 3));
    this.camera.updateProjectionMatrix();
    this.confettiTimer -= dt;
    if (this.confettiTimer <= 0 && this.finishMesh) {
      this.confettiTimer = 0.07;
      const colors = ['#f87171', '#facc15', '#4ade80', '#38bdf8', '#c084fc'];
      this.spawnBurst(
        this.finishMesh.x + (Math.random() - 0.5) * 3,
        this.finishMesh.y + 3,
        colors[Math.floor(Math.random() * colors.length)],
        5
      );
    }
    this.character.updateAnimation(sdt, 'jump', this.facing);
    this.squash += (0 - this.squash) * (1 - Math.exp(-dt * 14));
    if (this.celebrateTimer <= 0 && this.pendingVictory) {
      const v = this.pendingVictory;
      this.pendingVictory = null;
      this.callbacks.onVictory?.(v);
    }
  }
}
