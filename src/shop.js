// Economy tuning: level order and unlock prices, rewards, and cosmetic prices.
// Coin sources: every coin / clue pays once per level (no farming), a first-clear bonus, and a small
// flat reward for each later clean clear. Cosmetics total 160 coins, less than everything a player can earn.
export const LEVEL_ORDER = ['easy', 'medium', 'hard', 'classic'];

// Levels unlock by finishing the previous one, or early by paying this many coins. Easy is always open.
export const LEVEL_UNLOCK_PRICE = { medium: 20, hard: 40, classic: 60 };

export const COIN_REWARD = 1; // per newly collected coin
export const CLUE_REWARD = 3; // per newly discovered clue
export const COMPLETION_BONUS = { easy: 10, medium: 15, hard: 25, classic: 30 }; // first clear, no skips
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
};

export const priceOf = (key, id) => PRICES[`${key}:${id}`] || 0;
