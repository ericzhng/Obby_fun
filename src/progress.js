// Player progress: coin wallet, level unlocks, completed levels, collected coins/clues and owned cosmetics.
// Stored in localStorage and validated on load.
import { DEFAULT_CHARACTER } from './character.js';
import {
  LEVEL_ORDER,
  LEVEL_UNLOCK_PRICE,
  COIN_REWARD,
  CLUE_REWARD,
  COMPLETION_BONUS,
  REPLAY_REWARD,
  PRICES,
  priceOf,
} from './shop.js';

const KEY = 'obby_fun_progress_v1';

function fresh() {
  return {
    coins: 0, // wallet balance
    unlocked: ['easy'],
    completed: [], // levels cleared without skips
    levels: {}, // per level: coinIds / clueIds already paid out
    owned: [], // purchased cosmetics, "key:id"
  };
}

const strings = (v, allowed) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && (!allowed || allowed.includes(x))))] : []);
const ids = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' || Number.isInteger(x)))] : []);

export function sanitizeProgress(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const state = fresh();
  state.coins = Number.isFinite(r.coins) ? Math.max(0, Math.floor(r.coins)) : 0;
  state.unlocked = [...new Set(['easy', ...strings(r.unlocked, LEVEL_ORDER)])];
  state.completed = strings(r.completed, LEVEL_ORDER);
  state.owned = strings(r.owned, Object.keys(PRICES));
  if (r.levels && typeof r.levels === 'object') {
    for (const id of LEVEL_ORDER) {
      const l = r.levels[id];
      if (l && typeof l === 'object') state.levels[id] = { coinIds: ids(l.coinIds), clueIds: ids(l.clueIds) };
    }
  }
  return state;
}

function load() {
  try {
    return sanitizeProgress(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return fresh();
  }
}

let state = load();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function resetProgress() {
  state = fresh();
  save();
}

// ---------- wallet ----------
export const wallet = () => state.coins;

// ---------- levels ----------
export const isUnlocked = (id) => state.unlocked.includes(id);
export const isCompleted = (id) => state.completed.includes(id);
export const nextLevel = (id) => LEVEL_ORDER[LEVEL_ORDER.indexOf(id) + 1] || null;
export const previousLevel = (id) => LEVEL_ORDER[LEVEL_ORDER.indexOf(id) - 1] || null;
export const unlockPrice = (id) => LEVEL_UNLOCK_PRICE[id] || 0;

export function unlockWithCoins(id) {
  if (!LEVEL_ORDER.includes(id)) return { ok: false, reason: 'unknown level' };
  if (isUnlocked(id)) return { ok: false, reason: 'already unlocked' };
  const price = unlockPrice(id);
  if (state.coins < price) return { ok: false, reason: 'not enough coins', missing: price - state.coins };
  state.coins -= price;
  state.unlocked.push(id);
  save();
  return { ok: true, price };
}

// Existing players: levels they already beat (recorded best times) count as completed.
export function migrateFromBests(bests) {
  let changed = false;
  for (const id of LEVEL_ORDER) {
    if (!bests || !bests[id] || isCompleted(id)) continue;
    state.completed.push(id);
    const next = nextLevel(id);
    if (next && !isUnlocked(next)) state.unlocked.push(next);
    changed = true;
  }
  if (changed) save();
}

/**
 * Pay out a finished run. stats: { levelId, coinIds, clueIds, skips }.
 * Each coin / clue pays only the first time. The first-clear bonus, the flat replay reward and the
 * next-level unlock require a run without stage skips.
 */
export function awardRun(stats) {
  const id = stats.levelId;
  const rec = state.levels[id] || { coinIds: [], clueIds: [] };
  const newCoins = (stats.coinIds || []).filter((c) => !rec.coinIds.includes(c));
  const newClues = (stats.clueIds || []).filter((c) => !rec.clueIds.includes(c));
  rec.coinIds.push(...newCoins);
  rec.clueIds.push(...newClues);
  state.levels[id] = rec;

  const eligible = !stats.skips;
  const firstClear = eligible && !isCompleted(id);
  const bonus = firstClear ? COMPLETION_BONUS[id] || 0 : 0;
  const replay = eligible && !firstClear ? REPLAY_REWARD : 0;
  let unlockedNext = null;
  if (eligible) {
    if (firstClear) state.completed.push(id);
    const next = nextLevel(id);
    if (next && !isUnlocked(next)) {
      state.unlocked.push(next);
      unlockedNext = next;
    }
  }

  const coinReward = newCoins.length * COIN_REWARD;
  const clueReward = newClues.length * CLUE_REWARD;
  const total = coinReward + clueReward + bonus + replay;
  state.coins += total;
  save();
  return { total, coinReward, clueReward, bonus, replay, newCoins: newCoins.length, newClues: newClues.length, unlockedNext, eligible };
}

// ---------- cosmetics ----------
export const owns = (key, id) => priceOf(key, id) === 0 || state.owned.includes(`${key}:${id}`);

export function buy(key, id) {
  if (owns(key, id)) return { ok: false, reason: 'already owned' };
  const price = priceOf(key, id);
  if (state.coins < price) return { ok: false, reason: 'not enough coins', missing: price - state.coins };
  state.coins -= price;
  state.owned.push(`${key}:${id}`);
  save();
  return { ok: true, price };
}

// Replace any equipped cosmetic the player does not own with the default one.
export function sanitizeCharacter(config) {
  const out = { ...config };
  for (const k of new Set(Object.keys(PRICES).map((p) => p.split(':')[0]))) {
    if (out[k] !== undefined && !owns(k, out[k])) out[k] = DEFAULT_CHARACTER[k];
  }
  return out;
}
