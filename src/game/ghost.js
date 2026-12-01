// Ghost Runner recording/playback (20Hz) and Time Trial Medal evaluation.
import * as THREE from 'three';
import { GHOST_SAMPLE_HZ } from './constants.js';

const GHOST_STORAGE_KEY = 'obby_fun_ghost_v1';

/**
 * Evaluate Time Trial Medal ('gold' | 'silver' | 'bronze' | null) for a run time.
 * @param {number} time
 * @param {{ gold?: number, silver?: number, bronze?: number } | null | undefined} medals
 */
export function evaluateMedal(time, medals) {
  if (!medals || typeof medals !== 'object') return null;
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) return null;
  if (typeof medals.gold === 'number' && time <= medals.gold) return 'gold';
  if (typeof medals.silver === 'number' && time <= medals.silver) return 'silver';
  if (typeof medals.bronze === 'number' && time <= medals.bronze) return 'bronze';
  return null;
}

export function loadGhostStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(GHOST_STORAGE_KEY));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function saveGhostRun(levelId, time, samples) {
  if (!levelId || typeof time !== 'number' || !Number.isFinite(time) || !Array.isArray(samples) || samples.length === 0) {
    return false;
  }
  const store = loadGhostStore();
  const prev = store[levelId];
  if (prev && typeof prev.time === 'number' && prev.time <= time) {
    return false;
  }
  store[levelId] = {
    time,
    samples: samples.map((s) => ({
      t: Math.round(s.t * 100) / 100,
      x: Math.round(s.x * 100) / 100,
      y: Math.round(s.y * 100) / 100,
      f: s.f || 1,
      s: s.s || 'idle',
    })),
  };
  try {
    localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function createGhostMesh() {
  const root = new THREE.Group();
  root.name = 'ghostRunner';
  const mat = new THREE.MeshStandardMaterial({
    color: '#67e8f9',
    emissive: '#06b6d4',
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.05, 0.38), mat);
  body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), mat);
  head.position.y = 1.7;
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.55, 0.32), mat);
  legs.position.y = 0.28;
  root.add(legs, body, head);
  return root;
}

export class GhostMethods {
  initGhostRun(levelId) {
    this.ghostSamples = [];
    this._ghostTickCounter = 0;
    this._ghostPlayback = null;
    this.ghostRunner = null;
    this.ghostGroup = null;

    const store = loadGhostStore();
    const saved = store[levelId];
    if (saved && Array.isArray(saved.samples) && saved.samples.length > 0) {
      this._ghostPlayback = saved.samples;
      this.ghostRunner = createGhostMesh();
      this.ghostGroup = this.ghostRunner;
      const first = saved.samples[0];
      this.ghostRunner.position.set(first.x, first.y, -0.15);
      this.levelGroup.add(this.ghostRunner);
    }
  }

  updateGhost() {
    if (!this.ghostSamples) this.ghostSamples = [];
    const intervalTicks = Math.max(1, Math.round(120 / GHOST_SAMPLE_HZ));
    if (this._ghostTickCounter % intervalTicks === 0) {
      this.ghostSamples.push({
        t: this.levelTime,
        x: this.px,
        y: this.py,
        f: this.facing || 1,
        s: this.animState || 'idle',
      });
    }
    this._ghostTickCounter++;

    if (!this.ghostRunner || !this._ghostPlayback || this._ghostPlayback.length === 0) return;
    const samples = this._ghostPlayback;
    const t = this.levelTime;
    const last = samples[samples.length - 1];
    if (t >= last.t) {
      this.ghostRunner.position.set(last.x, last.y, -0.15);
      this.ghostRunner.rotation.y = (last.f || 1) > 0 ? Math.PI / 2 : -Math.PI / 2;
      return;
    }

    let idx = 0;
    while (idx < samples.length - 2 && samples[idx + 1].t < t) {
      idx++;
    }
    const a = samples[idx];
    const b = samples[idx + 1];
    const span = Math.max(0.0001, b.t - a.t);
    const alpha = Math.max(0, Math.min(1, (t - a.t) / span));
    const gx = a.x + (b.x - a.x) * alpha;
    const gy = a.y + (b.y - a.y) * alpha;
    this.ghostRunner.position.set(gx, gy, -0.15);
    this.ghostRunner.rotation.y = (b.f || a.f || 1) > 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  finalizeGhostAndMedal(pendingVictory) {
    if (!pendingVictory) return;
    if (pendingVictory.skips > 0) {
      pendingVictory.medal = null;
      return;
    }
    pendingVictory.medal = evaluateMedal(pendingVictory.time, this.currentLevel?.medals);
    saveGhostRun(pendingVictory.levelId, pendingVictory.time, this.ghostSamples);
  }
}
