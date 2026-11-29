// User settings (volume, effects intensity, landing indicator), persisted in localStorage.
const KEY = 'obby_fun_settings_v1';

export const DEFAULTS = {
  master: 1, // 0..1
  music: 1, // 0..1
  sfx: 1, // 0..1
  effects: 1, // 0 (off) .. 1.5 (high): shake, squash, particles, trail, damage tint, finish zoom
  landing: 'full', // 'off' | 'subtle' | 'full'
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export const settings = { ...DEFAULTS, ...load() };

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
