import * as THREE from 'three';
import { ObbyCharacter } from './character.js';
import { LEVELS } from './levels.js';
import { sound } from './audio.js';
import { settings } from './settings.js';

const WALK_SPEED = 7.0;
const RUN_SPEED = 12.2;
const GRAVITY = -32.0;
const JUMP_VEL = 14.5;
const BOUNCE_VEL = 21.5;
const WALL_SLIDE_MAX_FALL = -3.4;
const WALL_JUMP_VX = 10.5;
const WALL_JUMP_VY = 14.2;
const CLIMB_SPEED = 6.2;
const DOUBLE_TAP_MS = 280;
export const PHYSICS_STEP = 1 / 120; // fixed physics timestep (frame-rate independent)
const MAX_STEPS_PER_FRAME = 12;

const PLAYER_HALF_W = 0.36;
const PLAYER_HEIGHT = 1.85;

export class ObbyGame {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 250);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight('#ffffff', '#334155', 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fffbeb', 1.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 90;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);

    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);
    this.particles = [];

    this.character = new ObbyCharacter();
    this.scene.add(this.character.root);

    // Input state
    this.keys = {};
    this.lastTap = { left: 0, right: 0 };
    this.sprinting = false;
    this.sprintDir = 0;

    // Runtime state
    this.running = false;
    this.finished = false;
    this.currentLevel = null;
    this.levelTime = 0;
    this.elapsed = 0;
    this.falls = 0;
    this.spawnPos = { x: 0, y: 2 };
    this.activatedCheckpoints = new Set();
    this.foundClues = new Set();

    // Player physics state
    this.px = 0;
    this.py = 2;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.onGround = false;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;
    this.wallSlideDir = 0; // -1 left wall, 1 right wall
    this.wallJumpLock = 0;
    this.onLadder = false;
    this.standingPlatform = null;

    this.colliders = [];
    this.ladders = [];
    this.spinners = [];
    this.checkpointMeshes = [];
    this.clueMeshes = [];
    this.finishMesh = null;
    this.coinMeshes = [];
    this.coins = 0;
    this.boostTimer = 0;
    this.canCutJump = false;
    this.lavaMesh = null;
    this.squash = 0;
    this.shake = 0;
    this.camOffX = 0;
    this.camOffY = 0;
    this.footTimer = 0;
    this.wasGround = false;
    this.preVy = 0;
    this.pendingVictory = null;
    this.celebrateTimer = 0;
    this.confettiTimer = 0;
    this.paused = false;
    this.accumulator = 0;
    this.animState = 'idle';
    this.snapCamera = true;
    this.airJumps = 0;
    this.djOrbs = [];
    this.touchRun = false;
    this.skips = 0;
    this.studTex = this.makeStudTexture();
    this.dead = false;
    this.deathTimer = 0;
    this.trailTimer = 0;
    this.buildEffectAssets();

    this.bindEvents();
    this.handleResize();

    this.lastFrame = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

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

  handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setCharacterConfig(config) {
    this.charConfig = config;
    this.character.setConfig(config);
  }

  loadLevel(levelId) {
    const lvl = LEVELS[levelId] || LEVELS.easy;
    this.currentLevel = lvl;
    this.running = true;
    this.finished = false;
    this.elapsed = 0;
    this.levelTime = 0;
    this.falls = 0;
    this.spawnPos = { ...lvl.spawn };
    this.activatedCheckpoints.clear();
    this.foundClues.clear();
    this.coins = 0;
    this.skips = 0;
    this.pendingVictory = null;
    this.celebrateTimer = 0;
    this.camera.fov = 48;
    this.camera.updateProjectionMatrix();
    this.paused = false;
    this.callbacks.onPause?.(false);

    this.scene.background = new THREE.Color(lvl.skyBottom);
    this.scene.fog = new THREE.Fog(lvl.fogColor, 38, 125);

    this.buildLevelGeometry(lvl);
    this.respawn(true);
    this.notifyHud();
  }

  stop() {
    this.running = false;
  }

  buildLevelGeometry(lvl) {
    this.disposeGroup(this.levelGroup);
    while (this.levelGroup.children.length > 0) {
      this.levelGroup.remove(this.levelGroup.children[0]);
    }
    // Drop leftover particles from the previous run (their geometry/materials are shared)
    while (this.particleGroup.children.length > 0) {
      this.particleGroup.remove(this.particleGroup.children[0]);
    }
    this.particles = [];
    this.colliders = [];
    this.ladders = [];
    this.spinners = [];
    this.checkpointMeshes = [];
    this.clueMeshes = [];
    this.coinMeshes = [];
    this.djOrbs = [];
    this.finishMesh = null;
    this.lavaMesh = null;

    if (lvl.lava) {
      const lava = new THREE.Mesh(
        new THREE.PlaneGeometry(600, 60),
        new THREE.MeshBasicMaterial({ color: '#f97316' })
      );
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(110, lvl.voidY + 5, 0);
      this.lavaMesh = lava;
      this.levelGroup.add(lava);
    }

    // Decorative distant clouds / mountains
    const bgMat = new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.28, roughness: 1 });
    for (let i = -10; i <= 135; i += 14) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(2.5 + (i % 3), 10, 8), bgMat);
      puff.position.set(i, 12 + (i % 5) * 2.5, -18 - (i % 4) * 3);
      puff.scale.set(1.8, 0.8, 1);
      this.levelGroup.add(puff);
    }

    lvl.platforms.forEach((p) => {
      if (p.type === 'djump') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const core = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.4, 0),
          new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#06b6d4', emissiveIntensity: 0.9, roughness: 0.2 })
        );
        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(0.72, 16, 12),
          new THREE.MeshBasicMaterial({ color: '#a5f3fc', transparent: true, opacity: 0.25 })
        );
        group.add(core, shell);
        this.levelGroup.add(group);
        this.djOrbs.push({ x: p.x, y: p.y, group, core, cooldown: 0 });
        return;
      }

      if (p.type === 'checkpoint') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.9, 1.0, 0.16, 18),
          new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.4 })
        );
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10),
          new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.4 })
        );
        pole.position.set(0.6, 1.1, -0.7);
        const flagMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#7f1d1d', emissiveIntensity: 0.35 });
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.48, 0.06), flagMat);
        flag.position.set(1.02, 1.9, -0.7);
        group.add(pad, pole, flag);
        this.levelGroup.add(group);
        this.checkpointMeshes.push({ id: p.id, x: p.x, y: p.y, pad, flagMat });
        return;
      }

      if (p.type === 'finish') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const archMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.25 });
        const leftP = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12), archMat);
        leftP.position.set(-1.3, 1.8, 0);
        const rightP = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.6, 12), archMat);
        rightP.position.set(1.3, 1.8, 0);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.5), archMat);
        topBar.position.set(0, 3.6, 0);

        const portalMat = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.45, side: THREE.DoubleSide });
        const portal = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.3), portalMat);
        portal.position.set(0, 1.75, 0);
        group.add(leftP, rightP, topBar, portal);
        this.levelGroup.add(group);
        this.finishMesh = { x: p.x, y: p.y, group, portal };
        return;
      }

      if (p.type === 'spinner') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.28, 0.6, 14),
          new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 })
        );
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, p.radius * 2, 12),
          new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#dc2626', emissiveIntensity: 0.8 })
        );
        bar.rotation.z = Math.PI / 2;
        group.add(hub, bar);
        this.levelGroup.add(group);
        this.spinners.push({ x: p.x, y: p.y, radius: p.radius, speed: p.speed, angle: 0, group });
        return;
      }

      if (p.type === 'ladder') {
        const group = new THREE.Group();
        group.position.set(p.x, p.y, 0);
        const railMat = new THREE.MeshStandardMaterial({ color: p.color || '#f59e0b', roughness: 0.45 });
        const leftRail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, p.h, 10), railMat);
        leftRail.position.set(-p.w * 0.42, 0, 0);
        const rightRail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, p.h, 10), railMat);
        rightRail.position.set(p.w * 0.42, 0, 0);
        group.add(leftRail, rightRail);

        const rungs = Math.floor(p.h / 0.75);
        for (let i = 0; i < rungs; i++) {
          const ry = -p.h / 2 + 0.4 + i * 0.75;
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, p.w * 0.85, 8), railMat);
          rung.rotation.z = Math.PI / 2;
          rung.position.set(0, ry, 0);
          group.add(rung);
        }
        this.levelGroup.add(group);
        this.ladders.push({ x: p.x, y: p.y, w: p.w, h: p.h });
        return;
      }

      // Standard / Moving / Bounce / WallJump / Hazard / Timed / Ice / Conveyor / Crumble / Speed
      const isHazard = p.type === 'hazard';
      const isBounce = p.type === 'bounce';
      const isWall = p.type === 'walljump';
      const isTimed = p.type === 'timed' || p.type === 'crumble';
      const mk = (map) =>
        new THREE.MeshStandardMaterial({
          color: isHazard ? '#ef4444' : p.color || '#38bdf8',
          roughness: isHazard ? 0.3 : p.type === 'ice' ? 0.1 : 0.55,
          metalness: isWall ? 0.2 : 0.08,
          emissive: isHazard ? '#b91c1c' : isBounce ? '#9d174d' : p.type === 'speed' ? '#ca8a04' : '#000000',
          emissiveIntensity: isHazard ? 0.7 : isBounce ? 0.4 : p.type === 'speed' ? 0.6 : 0,
          transparent: isTimed || p.type === 'ice',
          opacity: p.type === 'ice' ? 0.85 : 1,
          map: map || null,
        });
      const mat = mk(null);
      let materials = mat;
      if (!isHazard && !isWall && p.w >= 2 && p.h >= 0.8) {
        // Roblox-style studs on the top face
        const tex = this.getStudTexture(
          Math.max(1, Math.round(p.w / 1.2)),
          Math.max(1, Math.round((p.d || 3.6) / 1.2))
        );
        const top = mk(tex);
        materials = [mat, mat, top, mat, mat, mat];
        mat.userData.linked = top; // keep fading materials in sync
      }

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d || 3.6), materials);
      mesh.position.set(p.x, p.y, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.levelGroup.add(mesh);

      if (p.type === 'conveyor') {
        const arrowMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
        for (let ax = -p.w / 2 + 0.8; ax < p.w / 2 - 0.4; ax += 1.4) {
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 3), arrowMat);
          arrow.rotation.z = p.speed > 0 ? -Math.PI / 2 : Math.PI / 2;
          arrow.position.set(ax, p.h / 2 + 0.05, 0);
          arrow.scale.set(1, 1, 0.25);
          mesh.add(arrow);
        }
      }

      if (isWall) {
        // Add glowing grip chevrons on wall-jump sides
        const stripeMat = new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#ca8a04', emissiveIntensity: 0.4 });
        for (let sy = -p.h / 2 + 1; sy < p.h / 2 - 0.5; sy += 1.6) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.06, 0.22, (p.d || 3.6) * 0.75), stripeMat);
          stripe.position.set(0, sy, 0);
          mesh.add(stripe);
        }
      }

      this.colliders.push({
        ...p,
        baseX: p.x,
        baseY: p.y,
        dx: 0,
        dy: 0,
        solid: true,
        mesh,
        mat,
        crumbleState: 'idle',
        crumbleTimer: 0,
      });
    });

    // Clues
    lvl.clues.forEach((clue) => {
      const group = new THREE.Group();
      group.position.set(clue.x, clue.y, 0);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#eab308', emissiveIntensity: 0.75, roughness: 0.2 })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.62, 0.05, 8, 24),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.6 })
      );
      group.add(crystal, ring);
      this.levelGroup.add(group);
      this.clueMeshes.push({ ...clue, group, crystal, ring, found: false });
    });

    // Coins: explicit list, or auto-placed on wide static platforms
    const coinList =
      lvl.coins ||
      lvl.platforms
        .filter((p) => p.type === 'platform' && p.w >= 4)
        .map((p) => ({ x: p.x, y: p.y + p.h / 2 + 1.3 }));
    const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 18);
    const coinMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#d97706', emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.25 });
    coinList.forEach((c) => {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.rotation.x = Math.PI / 2;
      const g = new THREE.Group();
      g.position.set(c.x, c.y, 0);
      g.add(m);
      this.levelGroup.add(g);
      this.coinMeshes.push({ x: c.x, y: c.y, group: g, coin: m, taken: false });
    });
  }

  // One texture per repeat size, shared by every platform and kept across level loads.
  getStudTexture(rx, ry) {
    const key = `${rx}x${ry}`;
    let tex = this.studTexCache.get(key);
    if (!tex) {
      tex = this.studTex.clone();
      tex.needsUpdate = true;
      tex.repeat.set(rx, ry);
      this.studTexCache.set(key, tex);
    }
    return tex;
  }

  // Free GPU resources of everything in a group (textures are shared/cached, so left alone).
  disposeGroup(group) {
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else if (m) m.dispose();
    });
  }

  makeStudTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.arc(34, 35, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  buildEffectAssets() {
    // Shared resources: created once, never per spawn (avoids leaking GPU buffers)
    this.burstGeo = new THREE.SphereGeometry(0.09, 6, 6);
    this.burstMats = new Map();
    this.debrisGeos = new Map();
    this.studTexCache = new Map();
    // Speed-streak trail
    this.trailGeo = new THREE.BoxGeometry(0.9, 0.07, 0.07);
    this.trailMats = {
      sprint: new THREE.MeshBasicMaterial({ color: '#bae6fd' }),
      boost: new THREE.MeshBasicMaterial({ color: '#fde047' }),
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
    const m = new THREE.Mesh(this.trailGeo, boost ? this.trailMats.boost : this.trailMats.sprint);
    const dir = Math.sign(this.vx) || this.facing;
    m.position.set(this.px - dir * 0.5, this.py + 0.25 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6);
    this.particleGroup.add(m);
    this.particles.push({ mesh: m, vx: -dir * 1.5, vy: 0, grav: 0, life: 0.5 });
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

  updateDead(dt) {
    this.elapsed += dt;
    this.deathTimer -= dt;
    this.updateParticles(dt * 0.35); // slow-motion debris
    this.updateCamera(dt * 0.35);
    this.landGroup.visible = false;
    if (this.deathTimer <= 0) this.respawn(true);
  }

  respawn(initial = false) {
    if (!initial) {
      if (this.dead) return;
      this.lastDeathX = this.px;
      this.shake = 0.55;
      this.falls++;
      sound.hazard();
      this.spawnBurst(this.px, this.py + 0.8, '#ef4444', 26);
      this.spawnBurst(this.px, this.py + 0.8, '#fde047', 14);
      this.callbacks.onBanner?.('💥 Oof!', 'danger');
      this.spawnDebris();
      this.callbacks.onDamage?.();
      // Death beat: hide the runner, let debris play in slow motion, then respawn.
      this.dead = true;
      this.deathTimer = settings.deathBeat;
      this.character.root.visible = false;
      this.vx = 0;
      this.vy = 0;
      return;
    }
    this.dead = false;
    this.character.root.visible = true;
    this.jumpBuffer = 0;
    this.snapCamera = true;
    this.resetCrumbles();
    this.airJumps = 0;
    this.djOrbs.forEach((o) => {
      o.cooldown = 0;
      o.group.visible = true;
    });
    this.boostTimer = 0;
    this.canCutJump = false;
    this.px = this.spawnPos.x;
    this.py = this.spawnPos.y;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.onLadder = false;
    this.wallSlideDir = 0;
    this.sprinting = false;
    this.standingPlatform = null;
  }

  resetCrumbles() {
    for (const c of this.colliders) {
      if (c.type !== 'crumble') continue;
      c.crumbleState = 'idle';
      c.solid = true;
      c.mesh.visible = true;
      c.mesh.position.set(c.x, c.y, 0);
      this.setOpacity(c, 1);
    }
  }

  setOpacity(c, o) {
    c.mat.opacity = o;
    if (c.mat.userData.linked) c.mat.userData.linked.opacity = o;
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

  loop(now) {
    requestAnimationFrame(this.loop);
    const frameDt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (this.running && !this.finished && !this.paused && this.currentLevel) {
      this.accumulator += frameDt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_STEP && steps < MAX_STEPS_PER_FRAME) {
        this.update(PHYSICS_STEP);
        this.accumulator -= PHYSICS_STEP;
        steps++;
        if (this.finished || !this.running) break;
      }
      if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      this.notifyHud(this.animState);
    } else {
      this.accumulator = 0;
      if (this.running && this.finished && this.pendingVictory && !this.paused) this.celebrate(frameDt);
    }

    this.renderer.render(this.scene, this.camera);
  }

  update(dt) {
    if (this.dead) {
      this.updateDead(dt);
      return;
    }
    this.levelTime += dt;
    this.elapsed += dt;

    // Update moving & timed platforms
    for (const c of this.colliders) {
      c.dx = 0;
      c.dy = 0;
      if (c.type === 'moving') {
        const prevX = c.x;
        const prevY = c.y;
        const s = Math.sin(this.levelTime * (c.speed || 1.5));
        c.x = c.baseX + s * (c.moveX || 0);
        c.y = c.baseY + s * (c.moveY || 0);
        c.dx = c.x - prevX;
        c.dy = c.y - prevY;
        c.mesh.position.set(c.x, c.y, 0);
      } else if (c.type === 'timed') {
        const period = c.period || 3.0;
        const t = ((this.levelTime + (c.phase || 0)) % period) / period;
        if (t < 0.65) {
          c.solid = true;
          this.setOpacity(c, 1);
        } else if (t < 0.8) {
          c.solid = true;
          this.setOpacity(c, 0.4 + 0.4 * Math.sin(this.levelTime * 35));
        } else {
          c.solid = false;
          this.setOpacity(c, 0.14);
        }
      } else if (c.type === 'crumble') {
        if (c.crumbleState === 'idle') {
          if (this.standingPlatform === c) {
            c.crumbleState = 'shaking';
            c.crumbleTimer = 0.55;
          }
        } else if (c.crumbleState === 'shaking') {
          c.crumbleTimer -= dt;
          c.mesh.position.set(c.x + (Math.random() - 0.5) * 0.12, c.y + (Math.random() - 0.5) * 0.08, 0);
          if (c.crumbleTimer <= 0) {
            c.crumbleState = 'fallen';
            c.crumbleTimer = 3.2;
            c.solid = false;
            this.spawnBurst(c.x, c.y, '#fdba74', 6);
          }
        } else {
          c.crumbleTimer -= dt;
          c.mesh.position.y -= 14 * dt * Math.min(1, 3.2 - c.crumbleTimer + 0.2);
          c.mesh.visible = c.crumbleTimer > 2.4;
          if (c.crumbleTimer <= 0) {
            c.crumbleState = 'idle';
            c.solid = true;
            c.mesh.visible = true;
            c.mesh.position.set(c.x, c.y, 0);
          }
        }
      }
    }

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

    // Landing impact, footsteps
    if (this.onGround && !this.wasGround && this.preVy < -6 && !this.onLadder) {
      const impact = -this.preVy;
      this.squash = Math.min(1, impact / 22);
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

    // Spinners & Hazards
    for (const s of this.spinners) {
      s.angle += s.speed * dt;
      s.group.rotation.y = s.angle;
      const barEndX = s.x + Math.cos(s.angle) * s.radius;
      const barEndZ = Math.sin(s.angle) * s.radius;
      if (Math.abs(barEndZ) < 0.55) {
        const minX = Math.min(s.x - Math.abs(Math.cos(s.angle) * s.radius), barEndX);
        const maxX = Math.max(s.x + Math.abs(Math.cos(s.angle) * s.radius), barEndX);
        if (
          this.px + PLAYER_HALF_W > minX &&
          this.px - PLAYER_HALF_W < maxX &&
          this.py < s.y + 0.25 &&
          this.py + PLAYER_HEIGHT > s.y - 0.25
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
      if (Math.abs(this.px - this.finishMesh.x) < 1.4 && Math.abs(this.py - this.finishMesh.y) < 2.2) {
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
        };
        this.celebrateTimer = 1.6;
        this.confettiTimer = 0;
        this.shake = 0.12;
      }
    }

    // Update character transform & animation
    this.character.root.position.set(this.px, this.py, 0);
    let animState = 'idle';
    if (this.onLadder) animState = Math.abs(this.vy) > 0.2 ? 'climb' : 'idle';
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
    // Smooth 3D follow camera
    let camTargetX = this.px + this.facing * 2.4;
    const camTargetY = this.py + 3.4;

    // Dramatic zoom as the finish portal approaches
    let zoomT = 0;
    if (this.finishMesh) {
      const d = Math.hypot(this.finishMesh.x - this.px, (this.finishMesh.y - this.py) * 0.7);
      zoomT = Math.max(0, Math.min(1, 1 - d / 16));
      zoomT = zoomT * zoomT * (3 - 2 * zoomT);
      camTargetX += (this.finishMesh.x - camTargetX) * 0.3 * zoomT;
    }
    const targetFov = 48 - 10 * zoomT * Math.min(1.5, settings.effects);
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 4));
      this.camera.updateProjectionMatrix();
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

  notifyHud(animState = 'idle') {
    this.callbacks.onHudUpdate?.({
      time: this.elapsed,
      checkpoints: this.activatedCheckpoints.size,
      totalCheckpoints: this.checkpointMeshes.length,
      coins: this.coins,
      totalCoins: this.coinMeshes.length,
      airJumps: this.airJumps,
      clues: this.foundClues.size,
      totalClues: this.currentLevel.clues.length,
      sprinting: this.sprinting,
      wallSliding: animState === 'wallSlide',
      climbing: this.onLadder,
    });
  }
}
