// Static check: every element id the UI code looks up exists in index.html,
// and the level cards match the level list. (There is no browser in CI, so typos would otherwise go unnoticed.)
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// every UI module that looks elements up by id
const main = ['main.js', 'shop-ui.js'].map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');

const htmlIds = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const wanted = new Set([...main.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]));
// ids built from templates in main.js
for (const k of ['master', 'music', 'sfx', 'camera']) {
  wanted.add(`set-${k}`);
  wanted.add(`val-${k}`);
}
for (const id of ['easy', 'medium', 'hard', 'classic']) wanted.add(`best-${id}`);
// ids passed to renderPills / renderSwatches / renderSettingPills
for (const m of main.matchAll(/render(?:Pills|Swatches|SettingPills)\(\s*'([^']+)'/g)) wanted.add(m[1]);

const missing = [...wanted].filter((id) => !htmlIds.has(id));
let failed = false;
if (missing.length) {
  console.error('FAIL: ids used in main.js but missing from index.html:', missing.join(', '));
  failed = true;
}

const { LEVELS } = await import('../src/levels.js');
const { LEVEL_ORDER } = await import('../src/shop.js');
const cards = [...html.matchAll(/class="level-card[^"]*"\s+data-level="([^"]+)"/g)].map((m) => m[1]);
if (JSON.stringify(cards) !== JSON.stringify(LEVEL_ORDER) || JSON.stringify(Object.keys(LEVELS)) !== JSON.stringify(LEVEL_ORDER)) {
  console.error('FAIL: level cards', cards, 'levels', Object.keys(LEVELS), 'order', LEVEL_ORDER, 'must all match');
  failed = true;
}
if (failed) process.exit(1);
console.log(`ok: ${wanted.size} element ids resolve; ${cards.length} level cards match the level order`);
