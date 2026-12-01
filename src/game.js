// The game: owns the Three.js scene and the runner state, and runs the fixed-step loop.
// Behaviour is split across ./game/*.js (input, world, physics, interactions, effects).
import * as THREE from 'three';
import { ObbyCharacter } from './character.js';
import { LEVELS } from './levels.js';
import { sound } from './audio.js';
import { settings } from './settings.js';
import { mixin } from './game/mixin.js';
import { InputMethods } from './game/input.js';
import { WorldMethods } from './game/world.js';
import { PhysicsMethods } from './game/physics.js';
import { InteractionMethods } from './game/interactions.js';
import { EffectMethods } from './game/effects.js';
import { GhostMethods } from './game/ghost.js';
import { PHYSICS_STEP, MAX_STEPS_PER_FRAME } from './game/constants.js';

export { PHYSICS_STEP };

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
    this.initGhostRun(lvl.id);
    this.respawn(true);
    this.notifyHud();
  }

  stop() {
    this.running = false;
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
      this.resetParkourState?.(true);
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
    this.resetParkourState?.(true);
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

    this.updatePlatforms(dt); // moving / timed / crumbling platforms
    this.updateMovement(dt); // input, ladders, jumping, gravity, collisions
    this.updateMotionFeedback(dt); // landing dust, footsteps, speed trail
    this.updateHazards(dt); // sweeper bars, void
    this.updatePickups(dt); // checkpoints, clues, orbs, coins, finish
    this.updateGhost(); // 20Hz ghost recording & playback
    this.updatePresentation(dt); // character pose, particles, camera, lights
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
      flowCombo: this.flowCombo || 0,
      flowTier: this.flowTier || 0,
      flowTimer: this.flowTimer || 0,
      flowProgress: Math.max(0, Math.min(1, (this.flowTimer || 0) / 2.8)),
      parkourState: {
        sliding: !!this.sliding,
        vaulting: !!this.vaulting,
        airDashing: !!this.airDashing,
        rolling: !!this.rolling,
        wallRunning: !!this.activeWallRun,
        ziplining: !!this.activeZipline,
        monkeyBars: !!this.activeMonkeyBars,
        hanging: !!this.activeMonkeyBars,
        grappling: !!this.activeGrapple,
        wallCoyote: (this.wallCoyoteTimer || 0) > 0,
        heavyLandingStun: (this.heavyLandingStun || 0) > 0,
      },
    });
  }
}

mixin(ObbyGame, InputMethods, WorldMethods, PhysicsMethods, InteractionMethods, EffectMethods, GhostMethods);
