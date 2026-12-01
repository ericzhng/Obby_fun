import { settings } from './settings.js';

const MUTE_KEY = 'obby_fun_muted_v1';

// Per-level procedural music: root note (Hz), tempo, scale (semitones above root).
const MUSIC = {
  easy: { root: 261.63, bpm: 112, scale: [0, 2, 4, 7, 9] },
  medium: { root: 220.0, bpm: 122, scale: [0, 3, 5, 7, 10] },
  hard: { root: 174.61, bpm: 134, scale: [0, 3, 5, 6, 7, 10] },
  classic: { root: 293.66, bpm: 126, scale: [0, 2, 4, 7, 9] },
  frost: { root: 329.63, bpm: 100, scale: [0, 3, 5, 7, 10] },
  ruins: { root: 196.0, bpm: 116, scale: [0, 1, 4, 5, 7, 8] },
  space: { root: 233.08, bpm: 120, scale: [0, 2, 3, 7, 9] },
  summit: { root: 261.63, bpm: 140, scale: [0, 2, 4, 5, 7, 9] },
};
const ARP = [0, 2, 4, 2, 1, 3, 4, 3, 0, 2, 4, 5, 3, 2, 1, 2];
const PROGRESSION = [0, 5, 3, 7]; // semitone shift per bar

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.musicGain = null;
    this.track = null;
    this.musicTimer = null;
    this.step = 0;
    this.nextTime = 0;
    this.ducked = false;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      // ignore storage errors
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    return this.muted;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.connect(this.master);
        this.musicGain = this.ctx.createGain();
        this.musicGain.connect(this.master);
        this.applySettings(true);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  tone(freq, endFreq, duration, type = 'sine', gainVal = 0.14, delay = 0, music = false) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect((music ? this.musicGain : this.sfxGain) || ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  // ---- Music ----
  startMusic(levelId) {
    this.stopMusic();
    this.track = MUSIC[levelId] || MUSIC.easy;
    this.step = 0;
    this.nextTime = 0;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 90);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.track = null;
  }

  duck(on) {
    this.ducked = on;
    this.applySettings();
  }

  // Push the current volume settings to the audio graph.
  applySettings(immediate = false) {
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const music = settings.music * 0.6 * (this.ducked ? 0.25 : 1);
    if (immediate) {
      this.master.gain.value = settings.master;
      this.sfxGain.gain.value = settings.sfx;
      this.musicGain.gain.value = music;
    } else {
      this.master.gain.setTargetAtTime(settings.master, t, 0.03);
      this.sfxGain.gain.setTargetAtTime(settings.sfx, t, 0.03);
      this.musicGain.gain.setTargetAtTime(music, t, 0.1);
    }
  }

  scheduleMusic() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.track) {
      this.nextTime = 0;
      return;
    }
    if (!this.nextTime || this.nextTime < ctx.currentTime) this.nextTime = ctx.currentTime + 0.05;
    const stepLen = 60 / this.track.bpm / 2;
    while (this.nextTime < ctx.currentTime + 0.3) {
      this.playStep(this.nextTime - ctx.currentTime);
      this.nextTime += stepLen;
      this.step++;
    }
  }

  playStep(delay) {
    const { root, scale } = this.track;
    const s = this.step % 16;
    const bar = Math.floor(this.step / 16) % PROGRESSION.length;
    const base = root * Math.pow(2, PROGRESSION[bar] / 12);
    const idx = ARP[s];
    const semis = scale[idx % scale.length] + (idx >= scale.length ? 12 : 0);
    const f = base * Math.pow(2, semis / 12);
    this.tone(f * 2, f * 2, 0.16, 'triangle', 0.05, delay, true);
    if (s % 4 === 0) this.tone(base / 2, base / 2, 0.34, 'sine', 0.11, delay, true);
    if (s % 8 === 4) this.tone(base * 1.5, base * 1.5, 0.12, 'square', 0.02, delay, true);
  }

  // ---- Effects ----
  footstep() {
    this.tone(130 + Math.random() * 40, 70, 0.05, 'triangle', 0.04);
  }

  land(impact) {
    this.tone(120, 45, 0.13, 'sine', Math.min(0.28, 0.06 + impact * 0.01));
  }

  jump() {
    this.tone(260, 560, 0.14, 'triangle', 0.16);
  }

  wallJump() {
    this.tone(320, 720, 0.15, 'triangle', 0.17);
  }

  sprint() {
    this.tone(180, 380, 0.11, 'sawtooth', 0.08);
  }

  bounce() {
    this.tone(220, 880, 0.24, 'sine', 0.18);
  }

  checkpoint() {
    this.tone(523.25, 523.25, 0.1, 'triangle', 0.15, 0);
    this.tone(659.25, 659.25, 0.12, 'triangle', 0.15, 0.08);
    this.tone(783.99, 783.99, 0.2, 'triangle', 0.16, 0.16);
  }

  clue() {
    this.tone(587.33, 587.33, 0.1, 'sine', 0.16, 0);
    this.tone(739.99, 739.99, 0.1, 'sine', 0.16, 0.09);
    this.tone(880, 880, 0.12, 'sine', 0.16, 0.18);
    this.tone(1174.66, 1174.66, 0.28, 'sine', 0.18, 0.27);
  }

  coin() {
    this.tone(988, 988, 0.06, 'square', 0.08, 0);
    this.tone(1319, 1319, 0.14, 'square', 0.08, 0.05);
  }

  hazard() {
    this.tone(220, 70, 0.26, 'sawtooth', 0.18);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, n, 0.22, 'triangle', 0.18, i * 0.11));
  }
}

export const sound = new SoundEngine();
