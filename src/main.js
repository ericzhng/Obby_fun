import * as THREE from 'three';
import {
  ObbyCharacter,
  DEFAULT_CHARACTER,
  SKIN_TONES,
  HAIR_COLORS,
  OUTFIT_COLORS,
  PANTS_COLORS,
  FACE_OPTIONS,
  HAIR_STYLES,
  ACCESSORIES,
  OUTFIT_STYLES,
  BACK_GEARS,
  TRAILS,
} from './character.js';
import { ObbyGame } from './game.js';
import { LEVELS } from './levels.js';
import { sound } from './audio.js';
import { settings, saveSettings, resetSettings } from './settings.js';
import { priceOf, LEVEL_ORDER } from './shop.js';
import { askConfirm } from './dialog.js';
import { createShop } from './shop-ui.js';
import {
  wallet,
  isUnlocked,
  unlockPrice,
  previousLevel,
  nextLevel,
  unlockWithCoins,
  awardRun,
  owns,
  buy,
  sanitizeCharacter,
  resetProgress,
  migrateFromBests,
} from './progress.js';

const STORAGE_KEY = 'obby_fun_character_v1';

function loadSavedCharacter() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // equipped cosmetics the player does not own (e.g. after a progress reset) fall back to defaults
    if (raw) return sanitizeCharacter({ ...DEFAULT_CHARACTER, ...JSON.parse(raw) });
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_CHARACTER };
}

function saveCharacter(cfg) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore quota errors if headshot is very large
  }
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

// State
let charConfig = loadSavedCharacter();
let selectedLevel = 'easy';
let toastTimer = null;
const BEST_KEY = 'obby_fun_best_v1';
function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY)) || {};
  } catch {
    return {};
  }
}
function saveBest(b) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    // ignore
  }
}
function refreshBestLabels() {
  const best = loadBest();
  Object.keys(LEVELS).forEach((id) => {
    const el = document.getElementById(`best-${id}`);
    if (!el) return;
    const b = best[id];
    el.textContent = b ? `🏅 ${formatTime(b.time)} · 🪙 ${b.coins}` : `${LEVELS[id].clues.length} Clues`;
  });
}

// DOM Refs
const menuOverlay = document.getElementById('menu-overlay');
const hud = document.getElementById('hud');
const hudDiff = document.getElementById('hud-diff');
const hudLevelName = document.getElementById('hud-level-name');
const hudTimer = document.getElementById('hud-timer');
const hudCheckpoints = document.getElementById('hud-checkpoints');
const hudClues = document.getElementById('hud-clues');
const stateBadge = document.getElementById('state-badge');
const pauseModal = document.getElementById('pause-modal');
const settingsModal = document.getElementById('settings-modal');
const hudCoins = document.getElementById('hud-coins');
const banner = document.getElementById('banner');
let bannerTimer = null;
const clueToast = document.getElementById('clue-toast');
const clueToastTitle = document.getElementById('clue-toast-title');
const clueToastDesc = document.getElementById('clue-toast-desc');
const cluesModal = document.getElementById('clues-modal');
const cluesList = document.getElementById('clues-list');
const victoryModal = document.getElementById('victory-modal');

// HUD updates arrive every frame; only touch the DOM when the text actually changed.
const lastText = new WeakMap();
function setText(el, text) {
  if (lastText.get(el) !== text) {
    lastText.set(el, text);
    el.textContent = text;
  }
}
let lastBadge = '';

// Initialize Main Game
const game = new ObbyGame(document.getElementById('game-canvas'), {
  onHudUpdate: (info) => {
    setText(hudTimer, formatTime(info.time));
    setText(hudCheckpoints, `${info.checkpoints} / ${info.totalCheckpoints}`);
    setText(hudClues, `${info.clues} / ${info.totalClues}`);
    setText(hudCoins, `${info.coins} / ${info.totalCoins}`);

    let badge = '';
    const pk = info.parkourState;
    if ((info.flowCombo || 0) >= 2) badge = `🔥 FLOW x${info.flowCombo}`;
    else if (pk?.grappling) badge = '🪝 SWINGING';
    else if (pk?.ziplining) badge = '⚡ GRINDING';
    else if (pk?.monkeyBars) badge = '🐒 MONKEY BARS';
    else if (pk?.wallRunning) badge = '🏃 WALL RUN';
    else if (pk?.airDashing) badge = '💨 AIR DASH';
    else if (pk?.rolling) badge = '🤸 LANDING ROLL';
    else if (pk?.vaulting) badge = '🏃 LEDGE VAULT';
    else if (pk?.sliding) badge = '⚡ SLIDING';
    else if (info.airJumps > 0) badge = '🌀 DOUBLE JUMP READY';
    else if (info.sprinting) badge = '⚡ SPRINTING';
    else if (info.wallSliding) badge = '🧗 WALL SLIDE';
    else if (info.climbing) badge = '🪜 CLIMBING';
    if (badge !== lastBadge) {
      lastBadge = badge;
      stateBadge.textContent = badge;
      stateBadge.classList.toggle('hidden', badge === '');
    }
  },
  onDamage: () => {
    if (settings.effects <= 0) return;
    const flash = document.getElementById('damage-flash');
    flash.style.setProperty('--fx', String(Math.min(1, settings.effects)));
    flash.classList.remove('active');
    void flash.offsetWidth; // restart the CSS animation
    flash.classList.add('active');
  },
  onPause: (v) => {
    pauseModal.classList.toggle('hidden', !v);
    sound.duck(v);
  },
  onBanner: (text, kind) => {
    banner.textContent = text;
    banner.className = `banner ${kind || ''}`;
    // restart CSS animation
    void banner.offsetWidth;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => banner.classList.add('hidden'), 1300);
  },
  onClueFound: (clue) => {
    clueToastTitle.textContent = `Clue Discovered: ${clue.title}`;
    clueToastDesc.textContent = clue.desc;
    clueToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => clueToast.classList.add('hidden'), 5200);
  },
  onVictory: (stats) => {
    sound.stopMusic();
    document.getElementById('victory-time').textContent = formatTime(stats.time);
    document.getElementById('victory-clues').textContent = `${stats.cluesFound} / ${stats.totalClues}`;
    document.getElementById('victory-coins').textContent = `${stats.coins} / ${stats.totalCoins}`;
    // Runs that used stage skips are not eligible for personal bests
    const best = loadBest();
    const prev = best[stats.levelId];
    const eligible = !stats.skips;
    const isNew = eligible && (!prev || stats.time < prev.time);
    if (isNew) best[stats.levelId] = { time: stats.time, coins: Math.max(stats.coins, prev ? prev.coins : 0) };
    else if (eligible && prev && stats.coins > prev.coins) prev.coins = stats.coins;
    if (eligible) saveBest(best);
    refreshBestLabels();
    let subtitle;
    const medalIcon = stats.medal === 'gold' ? '🥇 Gold' : stats.medal === 'silver' ? '🥈 Silver' : stats.medal === 'bronze' ? '🥉 Bronze' : '';
    const medalSuffix = medalIcon ? ` · ${medalIcon} Medal` : '';
    if (!eligible) subtitle = `⏭ ${stats.skips} skip${stats.skips > 1 ? 's' : ''} used · not eligible for a best time`;
    else if (isNew) subtitle = `🎉 New personal best!${medalSuffix}`;
    else subtitle = `Best: ${formatTime(prev.time)}${medalSuffix}`;
    document.getElementById('victory-subtitle').textContent = subtitle;

    // Pay out coins / clues / first-clear bonus (each coin and clue pays once per level)
    const reward = awardRun(stats);
    const parts = [];
    if (reward.newCoins) parts.push(`${reward.newCoins} coin${reward.newCoins > 1 ? 's' : ''}`);
    if (reward.newClues) parts.push(`${reward.newClues} new clue${reward.newClues > 1 ? 's' : ''} +${reward.clueReward}`);
    if (reward.bonus) parts.push(`first-clear bonus +${reward.bonus}`);
    if (reward.replay) parts.push(`replay +${reward.replay}`);
    let rewardText = reward.total > 0 ? `+🪙 ${reward.total} earned (${parts.join(' · ')})` : 'No coins this time: each coin and clue pays once per level, and skipped runs earn no clear rewards.';
    if (reward.unlockedNext) rewardText += `  🔓 Unlocked ${LEVELS[reward.unlockedNext].name}!`;
    document.getElementById('victory-rewards').textContent = rewardText;
    refreshWallet();
    refreshLevelCards();
    document.getElementById('victory-falls').textContent = String(stats.falls);
    const nextBtn = document.getElementById('victory-next-btn');
    const upcoming = nextLevel(stats.levelId);
    nextBtn.style.display = upcoming && isUnlocked(upcoming) ? 'inline-block' : 'none';
    victoryModal.classList.remove('hidden');
  },
});
game.setCharacterConfig(charConfig);

// 3D Character Studio Preview
const previewCanvas = document.getElementById('preview-canvas');
const previewRenderer = new THREE.WebGLRenderer({ canvas: previewCanvas, antialias: true, alpha: true });
previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const previewScene = new THREE.Scene();
const previewCam = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
previewCam.position.set(0, 1.3, 4.1);
previewCam.lookAt(0, 1.05, 0);

previewScene.add(new THREE.HemisphereLight('#ffffff', '#1e293b', 1.1));
const pLight = new THREE.DirectionalLight('#fffbeb', 1.4);
pLight.position.set(2.5, 4, 3);
previewScene.add(pLight);

const previewChar = new ObbyCharacter(charConfig);
previewScene.add(previewChar.root);

let previewYaw = 0.25;
let draggingPreview = false;
let lastMouseX = 0;

previewCanvas.addEventListener('pointerdown', (e) => {
  draggingPreview = true;
  lastMouseX = e.clientX;
});
window.addEventListener('pointerup', () => (draggingPreview = false));
window.addEventListener('pointermove', (e) => {
  if (!draggingPreview) return;
  previewYaw += (e.clientX - lastMouseX) * 0.015;
  lastMouseX = e.clientX;
});

function resizePreview() {
  const rect = previewCanvas.parentElement.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    previewRenderer.setSize(rect.width, rect.height, false);
    previewCam.aspect = rect.width / rect.height;
    previewCam.updateProjectionMatrix();
  }
}
resizePreview();
window.addEventListener('resize', resizePreview);

let lastPreviewTime = performance.now();
function animatePreview(now) {
  requestAnimationFrame(animatePreview);
  const dt = Math.min(0.05, (now - lastPreviewTime) / 1000);
  lastPreviewTime = now;
  if (!menuOverlay.classList.contains('hidden')) {
    if (!draggingPreview) previewYaw += dt * 0.45;
    previewChar.root.rotation.y = previewYaw;
    previewChar.updateAnimation(dt, 'idle', 0);
    previewRenderer.render(previewScene, previewCam);
  }
}
requestAnimationFrame(animatePreview);

function updateCharacter(partial) {
  charConfig = { ...charConfig, ...partial };
  previewChar.setConfig(charConfig);
  game.setCharacterConfig(charConfig);
  saveCharacter(charConfig);
}

// Render Swatches & Pill Controls
function renderSwatches(containerId, colors, key) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  colors.forEach((col) => {
    const btn = document.createElement('button');
    btn.className = `swatch ${charConfig[key] === col ? 'active' : ''}`;
    btn.style.background = col;
    btn.addEventListener('click', () => {
      updateCharacter({ [key]: col });
      renderAllControls();
    });
    el.appendChild(btn);
  });
}

function renderPills(containerId, options, key) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  options.forEach((opt) => {
    const price = priceOf(key, opt.id);
    const unlocked = owns(key, opt.id);
    const btn = document.createElement('button');
    btn.className = `pill-btn ${charConfig[key] === opt.id ? 'active' : ''} ${unlocked ? '' : 'locked'}`;
    btn.textContent = unlocked ? opt.label : `🔒 ${opt.label} · 🪙 ${price}`;
    btn.addEventListener('click', () => {
      if (!unlocked) {
        shop.open({ key, id: opt.id });
        return;
      }
      updateCharacter({ [key]: opt.id });
      renderAllControls();
    });
    el.appendChild(btn);
  });
}

// ----- coins: wallet, toast, purchases -----
let menuToastTimer = null;
function menuToast(text) {
  const el = document.getElementById('menu-toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(menuToastTimer);
  menuToastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

function refreshWallet() {
  document.querySelectorAll('.wallet-amount').forEach((el) => (el.textContent = String(wallet())));
}

function renderAllControls() {
  renderSwatches('skin-swatches', SKIN_TONES, 'skinColor');
  renderPills('face-options', FACE_OPTIONS, 'face');
  renderPills('hair-styles', HAIR_STYLES, 'hairStyle');
  renderSwatches('hair-colors', HAIR_COLORS, 'hairColor');
  renderPills('accessory-options', ACCESSORIES, 'accessory');
  renderPills('outfit-styles', OUTFIT_STYLES, 'outfitStyle');
  renderSwatches('shirt-colors', OUTFIT_COLORS, 'shirtColor');
  renderSwatches('pants-colors', PANTS_COLORS, 'pantsColor');
  renderPills('backgear-options', BACK_GEARS, 'backGear');
  renderPills('trail-options', TRAILS, 'trail');
}
renderAllControls();
refreshBestLabels();

// Customizer Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// Headshot Upload
document.getElementById('headshot-input').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    // Resize image down to 256x256 for crisp texture & localStorage friendliness
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      const size = Math.min(img.width, img.height);
      const sx = (img.width - size) / 2;
      const sy = (img.height - size) / 2;
      ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256);
      updateCharacter({ headshotDataUrl: c.toDataURL('image/jpeg', 0.88) });
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById('clear-headshot-btn').addEventListener('click', () => {
  updateCharacter({ headshotDataUrl: null });
});

// Randomize Character
document.getElementById('randomize-btn').addEventListener('click', () => {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pickOwned = (arr, key) => pick(arr.filter((o) => owns(key, o.id)));
  updateCharacter({
    skinColor: pick(SKIN_TONES),
    face: pick(FACE_OPTIONS).id,
    hairStyle: pickOwned(HAIR_STYLES, 'hairStyle').id,
    hairColor: pick(HAIR_COLORS),
    accessory: pickOwned(ACCESSORIES, 'accessory').id,
    outfitStyle: pickOwned(OUTFIT_STYLES, 'outfitStyle').id,
    shirtColor: pick(OUTFIT_COLORS),
    pantsColor: pick(PANTS_COLORS),
    backGear: pickOwned(BACK_GEARS, 'backGear').id,
    trail: pickOwned(TRAILS, 'trail').id,
  });
  renderAllControls();
});

// Level Selection (levels unlock by clearing the previous one, or early for coins)
function refreshLevelCards() {
  document.querySelectorAll('.level-card').forEach((card) => {
    const id = card.dataset.level;
    const locked = !isUnlocked(id);
    card.classList.toggle('locked', locked);
    let note = card.querySelector('.lock-note');
    if (locked) {
      if (!note) {
        note = document.createElement('div');
        note.className = 'lock-note';
        card.appendChild(note);
      }
      note.textContent = `🔒 Clear ${LEVELS[previousLevel(id)].name} to unlock, or unlock now for 🪙 ${unlockPrice(id)}`;
    } else if (note) {
      note.remove();
    }
  });
  if (!isUnlocked(selectedLevel)) selectedLevel = 'easy';
  document.querySelectorAll('.level-card').forEach((c) => c.classList.toggle('selected', c.dataset.level === selectedLevel));
}

function offerLevelUnlock(id) {
  shop.open({ level: id });
}

// The cards are generated from the level data, grouped by world (20 levels, so the list scrolls)
function buildLevelCards() {
  const wrap = document.getElementById('level-cards');
  wrap.innerHTML = '';
  let world = 0;
  LEVEL_ORDER.forEach((id, index) => {
    const lvl = LEVELS[id];
    if (lvl.world !== world) {
      world = lvl.world;
      const header = document.createElement('div');
      header.className = 'world-header';
      header.textContent = `World ${world} · ${lvl.worldName}`;
      wrap.appendChild(header);
    }
    const card = document.createElement('button');
    card.className = 'level-card';
    card.dataset.level = id;

    const top = document.createElement('div');
    top.className = 'level-header';
    const tag = document.createElement('span');
    tag.className = `diff-tag ${lvl.difficulty}`;
    tag.textContent = lvl.difficulty.toUpperCase();
    const best = document.createElement('span');
    best.className = 'level-clues';
    best.id = `best-${id}`;
    top.append(tag, best);

    const title = document.createElement('h3');
    title.textContent = `${index + 1}. ${lvl.name}`;
    const desc = document.createElement('p');
    desc.textContent = lvl.desc || '';
    card.append(top, title, desc);

    card.addEventListener('click', () => {
      if (!isUnlocked(id)) {
        offerLevelUnlock(id);
        return;
      }
      selectedLevel = id;
      refreshLevelCards();
    });
    wrap.appendChild(card);
  });
  refreshBestLabels();
}
buildLevelCards();

function startLevel(levelId) {
  if (!isUnlocked(levelId)) return;
  shop.close();
  selectedLevel = levelId;
  const lvl = LEVELS[levelId];
  menuOverlay.classList.add('hidden');
  victoryModal.classList.add('hidden');
  cluesModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  hud.classList.remove('hidden');

  hudDiff.textContent = lvl.difficulty.toUpperCase();
  hudDiff.className = `diff-tag ${lvl.difficulty}`;
  hudLevelName.textContent = lvl.name;

  game.loadLevel(levelId);
  sound.startMusic(lvl.music || levelId);
}

function openMenu() {
  game.stop();
  sound.stopMusic();
  pauseModal.classList.add('hidden');
  hud.classList.add('hidden');
  victoryModal.classList.add('hidden');
  cluesModal.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
  resizePreview();
}

document.getElementById('play-btn').addEventListener('click', () => startLevel(selectedLevel));
document.getElementById('restart-btn').addEventListener('click', () => startLevel(selectedLevel));
document.getElementById('menu-btn').addEventListener('click', openMenu);

document.getElementById('mute-btn').addEventListener('click', (e) => {
  sound.toggleMute();
  e.currentTarget.textContent = sound.muted ? '🔇' : '🔊';
});

// Clue Journal Modal
document.getElementById('clues-btn').addEventListener('click', () => {
  const lvl = LEVELS[selectedLevel];
  cluesList.innerHTML = '';
  lvl.clues.forEach((clue, idx) => {
    const found = game.foundClues.has(clue.id);
    const item = document.createElement('div');
    item.className = `clue-item ${found ? 'found' : 'locked'}`;
    item.innerHTML = found
      ? `<h4>✨ ${clue.title}</h4><p>${clue.desc}</p>`
      : `<h4>🔒 Clue #${idx + 1} (Undiscovered)</h4><p>Explore hidden ledges, wall-jump shafts, and lower ladders to uncover this clue!</p>`;
    cluesList.appendChild(item);
  });
  cluesModal.classList.remove('hidden');
});

document.getElementById('close-clues-btn').addEventListener('click', () => {
  cluesModal.classList.add('hidden');
});

// Victory Modal Actions
document.getElementById('victory-replay-btn').addEventListener('click', () => startLevel(selectedLevel));
document.getElementById('victory-menu-btn').addEventListener('click', openMenu);
document.getElementById('victory-next-btn').addEventListener('click', () => {
  const next = nextLevel(selectedLevel);
  if (next) startLevel(next);
});

// Global shortcuts
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (shop.isOpen()) shop.close();
    else if (!settingsModal.classList.contains('hidden')) settingsModal.classList.add('hidden');
    else if (!cluesModal.classList.contains('hidden')) cluesModal.classList.add('hidden');
    else if (menuOverlay.classList.contains('hidden') && !game.finished) game.setPaused(!game.paused);
  } else if (e.code === 'KeyM' && menuOverlay.classList.contains('hidden')) {
    sound.toggleMute();
    document.getElementById('mute-btn').textContent = sound.muted ? '🔇' : '🔊';
  }
});

// Pause menu, skip stage
document.getElementById('pause-btn').addEventListener('click', () => game.setPaused(true));
document.getElementById('skip-btn').addEventListener('click', () => game.skipStage());
document.getElementById('pause-resume-btn').addEventListener('click', () => game.setPaused(false));
document.getElementById('pause-skip-btn').addEventListener('click', () => {
  game.setPaused(false);
  game.skipStage();
});
document.getElementById('pause-restart-btn').addEventListener('click', () => startLevel(selectedLevel));
document.getElementById('pause-menu-btn').addEventListener('click', openMenu);

// Touch controls
const touchControls = document.getElementById('touch-controls');
const coarsePointer = window.matchMedia('(pointer: coarse)');
function applyTouchControls() {
  const show = settings.touch === 'on' || (settings.touch === 'auto' && coarsePointer.matches);
  touchControls.classList.toggle('hidden', !show);
  document.querySelector('.hud-bottom-hint').style.display = show ? 'none' : '';
}
coarsePointer.addEventListener?.('change', applyTouchControls);
applyTouchControls();
touchControls.querySelectorAll('[data-key]').forEach((btn) => {
  const code = btn.dataset.key;
  const down = (e) => {
    e.preventDefault();
    btn.classList.add('pressed');
    btn.setPointerCapture?.(e.pointerId);
    game.pressKey(code);
  };
  const up = (e) => {
    e.preventDefault();
    btn.classList.remove('pressed');
    game.releaseKey(code);
  };
  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
});
document.getElementById('touch-run').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  game.touchRun = !game.touchRun;
  e.currentTarget.classList.toggle('pressed', game.touchRun);
});

document.getElementById('mute-btn').textContent = sound.muted ? '🔇' : '🔊';

// Settings screen
const EFFECT_OPTIONS = [
  { v: 0, label: 'Off' },
  { v: 0.5, label: 'Low' },
  { v: 1, label: 'Normal' },
  { v: 1.5, label: 'High' },
];
const LANDING_OPTIONS = [
  { v: 'off', label: 'Off' },
  { v: 'subtle', label: 'Subtle' },
  { v: 'full', label: 'Full' },
];

const TOUCH_OPTIONS = [
  { v: 'auto', label: 'Auto' },
  { v: 'on', label: 'On' },
  { v: 'off', label: 'Off' },
];
const DEATH_OPTIONS = [
  { v: 0.1, label: 'Instant' },
  { v: 0.25, label: 'Short' },
  { v: 0.45, label: 'Normal' },
  { v: 0.8, label: 'Long' },
];
const AUTO_SPRINT_OPTIONS = [
  { v: false, label: 'Off' },
  { v: true, label: 'On' },
];

function renderSettingPills(containerId, options, key) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.className = `pill-btn ${settings[key] === opt.v ? 'active' : ''}`;
    btn.textContent = opt.label;
    btn.addEventListener('click', () => {
      settings[key] = opt.v;
      saveSettings();
      renderSettings();
    });
    el.appendChild(btn);
  });
}

function renderSettings() {
  ['master', 'music', 'sfx', 'camera'].forEach((k) => {
    const input = document.getElementById(`set-${k}`);
    input.value = String(Math.round(settings[k] * 100));
    document.getElementById(`val-${k}`).textContent = `${input.value}%`;
  });
  renderSettingPills('set-effects', EFFECT_OPTIONS, 'effects');
  renderSettingPills('set-landing', LANDING_OPTIONS, 'landing');
  renderSettingPills('set-deathbeat', DEATH_OPTIONS, 'deathBeat');
  renderSettingPills('set-autosprint', AUTO_SPRINT_OPTIONS, 'autoSprint');
  renderSettingPills('set-touch', TOUCH_OPTIONS, 'touch');
  if (typeof applyTouchControls === 'function') applyTouchControls();
}

['master', 'music', 'sfx', 'camera'].forEach((k) => {
  const input = document.getElementById(`set-${k}`);
  input.addEventListener('input', () => {
    settings[k] = Number(input.value) / 100;
    document.getElementById(`val-${k}`).textContent = `${input.value}%`;
    saveSettings();
    sound.applySettings();
  });
  // Play a sample when the slider is released so you can hear the level
  if (k === 'master' || k === 'sfx') input.addEventListener('change', () => sound.coin());
});

function openSettings() {
  // Opening from inside a run pauses it
  if (menuOverlay.classList.contains('hidden') && game.running && !game.finished) game.setPaused(true);
  renderSettings();
  settingsModal.classList.remove('hidden');
}

document.getElementById('settings-btn').addEventListener('click', openSettings);
document.getElementById('menu-settings-btn').addEventListener('click', openSettings);
document.getElementById('pause-settings-btn').addEventListener('click', openSettings);
document.getElementById('close-settings-btn').addEventListener('click', () => settingsModal.classList.add('hidden'));
document.getElementById('reset-settings-btn').addEventListener('click', () => {
  resetSettings();
  sound.applySettings();
  renderSettings();
});

// Reset coins, unlocks and purchases (best times are kept)
document.getElementById('reset-progress-btn').addEventListener('click', async () => {
  const ok = await askConfirm({
    title: 'Reset progress?',
    message: 'This clears all coins, unlocked levels and purchased items. Your best times are kept.',
    confirmLabel: 'Reset everything',
    danger: true,
  });
  if (!ok) return;
  resetProgress();
  updateCharacter(sanitizeCharacter(charConfig));
  selectedLevel = 'easy';
  renderAllControls();
  refreshWallet();
  refreshLevelCards();
  settingsModal.classList.add('hidden');
  menuToast('Progress reset.');
});

// Players who already beat levels before unlocks existed keep what they earned
migrateFromBests(loadBest());
refreshWallet();
refreshLevelCards();

// Shop drawer: try-on preview, equip, purchases
const shop = createShop({
  getConfig: () => charConfig,
  equip: (key, id) => {
    updateCharacter({ [key]: id });
    renderAllControls();
  },
  // preview an option (even a locked one) on the menu character without saving it
  tryOn: (key, id) => previewChar.setConfig(key ? { ...charConfig, [key]: id } : charConfig),
  toast: menuToast,
  onChange: () => {
    refreshWallet();
    refreshLevelCards();
    renderAllControls();
  },
});
document.getElementById('menu-shop-btn').addEventListener('click', () => shop.open());
document.getElementById('studio-shop-btn').addEventListener('click', () => shop.open());
refreshWallet();
