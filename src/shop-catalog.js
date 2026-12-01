// What the shop sells, grouped into tabs. Pure data (no DOM) so it can be tested.
import { HAIR_STYLES, ACCESSORIES, OUTFIT_STYLES, BACK_GEARS, TRAILS } from './character.js';

// One tab per character setting. `key` is the character-config field the option id is stored in.
export const CATEGORIES = [
  { id: 'hair', label: 'Hair', key: 'hairStyle', options: HAIR_STYLES },
  { id: 'headgear', label: 'Headgear', key: 'accessory', options: ACCESSORIES },
  { id: 'outfit', label: 'Outfits', key: 'outfitStyle', options: OUTFIT_STYLES },
  { id: 'gear', label: 'Back gear', key: 'backGear', options: BACK_GEARS },
  { id: 'trail', label: 'Trails', key: 'trail', options: TRAILS },
];

export const LEVELS_TAB = { id: 'levels', label: 'Levels' };

export const ICONS = {
  'hairStyle:spiky': '🔺',
  'hairStyle:bob': '👤',
  'hairStyle:ponytail': '🎀',
  'hairStyle:curly': '🌀',
  'hairStyle:mohawk': '🦜',
  'hairStyle:bald': '🥚',
  'accessory:none': '🚫',
  'accessory:cap': '🧢',
  'accessory:shades': '🕶️',
  'accessory:headphones': '🎧',
  'outfitStyle:hoodie': '🧥',
  'outfitStyle:sporty': '🎽',
  'outfitStyle:explorer': '🧭',
  'outfitStyle:casual': '👕',
  'backGear:none': '🚫',
  'backGear:backpack': '🎒',
  'backGear:jetpack': '🚀',
  'backGear:cape': '🦸',
  'trail:default': '💨',
  'trail:fire': '🔥',
  'trail:neon': '💡',
  'trail:rainbow': '🌈',
  'trail:ice': '🧊',
  'trail:toxic': '☣️',
  'trail:galaxy': '🌌',
  'trail:shadow': '🌑',
  'trail:gold': '🏅',
};

// One icon per world (levels carry a `world` number)
export const WORLD_ICONS = { 1: '🌼', 2: '🏙️', 3: '❄️', 4: '🏜️', 5: '🌋' };

export const iconFor = (key, id) => ICONS[`${key}:${id}`] || '✨';
export const categoryForKey = (key) => CATEGORIES.find((c) => c.key === key) || null;
export const tabIds = () => [...CATEGORIES.map((c) => c.id), LEVELS_TAB.id];
