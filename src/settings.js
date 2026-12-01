// User settings (volume, effects intensity, landing indicator), persisted in localStorage.
const KEY = 'obby_fun_settings_v1';

export const DEFAULTS = {
  master: 1, // 0..1
  music: 1, // 0..1
  sfx: 1, // 0..1
  effects: 1, // 0 (off) .. 1.5 (high): shake, squash, particles, trail, damage tint, finish zoom
  landing: 'full', // 'off' | 'subtle' | 'full'
  camera: 1, // camera distance multiplier, 0.7 (close) .. 1.3 (far)
  deathBeat: 0.45, // seconds of slow-motion debris before respawning
  touch: 'auto', // on-screen controls: 'auto' (touch devices only) | 'on' | 'off'
  autoSprint: false, // automatically sprint when moving horizontally
};

const LANDING_MODES = ['off', 'subtle', 'full'];
const TOUCH_MODES = ['auto', 'on', 'off'];

const num = (v, min, max, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

// Validate whatever was stored: unknown keys are dropped, bad values fall back to defaults.
export function sanitizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    master: num(r.master, 0, 1, DEFAULTS.master),
    music: num(r.music, 0, 1, DEFAULTS.music),
    sfx: num(r.sfx, 0, 1, DEFAULTS.sfx),
    effects: num(r.effects, 0, 1.5, DEFAULTS.effects),
    landing: LANDING_MODES.includes(r.landing) ? r.landing : DEFAULTS.landing,
    camera: num(r.camera, 0.7, 1.3, DEFAULTS.camera),
    deathBeat: num(r.deathBeat, 0.05, 2, DEFAULTS.deathBeat),
    touch: TOUCH_MODES.includes(r.touch) ? r.touch : DEFAULTS.touch,
    autoSprint: typeof r.autoSprint === 'boolean' ? r.autoSprint : DEFAULTS.autoSprint,
  };
}

function load() {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings = load();

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function resetSettings() {
  Object.assign(settings, DEFAULTS);
  saveSettings();
}
