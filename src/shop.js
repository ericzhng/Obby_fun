// Economy tuning: level order and unlock prices, rewards, and cosmetic prices.
// Coin sources: every coin / clue pays once per level (no farming), a first-clear bonus, and a small
// flat reward for each later clean clear. The cosmetics cost less than a full playthrough earns.
// The campaign order comes from the level table, so adding a level needs no change here.
import { LEVELS } from './levels.js';

export const LEVEL_ORDER = Object.keys(LEVELS);

// Levels unlock by finishing the previous one, or early by paying this many coins. Easy is always open.
// Price grows with the level's position: 20, 25, 30 ... 115.
export const LEVEL_UNLOCK_PRICE = Object.fromEntries(LEVEL_ORDER.slice(1).map((id, i) => [id, 20 + 5 * i]));

export const COIN_REWARD = 1; // per newly collected coin
export const CLUE_REWARD = 3; // per newly discovered clue
export const COMPLETION_BONUS = Object.fromEntries(LEVEL_ORDER.map((id, i) => [id, 10 + 3 * i])); // first clear, no skips: 10 ... 67
export const REPLAY_REWARD = 3; // flat reward for every later clean clear (slow income, not coin/clue farming)

// Cosmetics: "<character setting>:<option id>" -> price. Anything not listed is free.
export const PRICES = {
  'hairStyle:ponytail': 5,
  'hairStyle:curly': 5,
  'hairStyle:mohawk': 10,
  'accessory:shades': 5,
  'accessory:cap': 5,
  'accessory:headphones': 10,
  'outfitStyle:sporty': 10,
  'outfitStyle:explorer': 15,
  'backGear:cape': 15,
  'backGear:jetpack': 20,
  'trail:fire': 15,
  'trail:neon': 15,
  'trail:rainbow': 30,
  'trail:ice': 40,
  'trail:toxic': 50,
  'trail:galaxy': 60,
  'trail:shadow': 70,
  'trail:gold': 80,
};

export const priceOf = (key, id) => PRICES[`${key}:${id}`] || 0;
