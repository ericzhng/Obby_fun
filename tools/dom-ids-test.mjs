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
// ids passed to renderPills / renderSwatches / renderSettingPills
for (const m of main.matchAll(/render(?:Pills|Swatches|SettingPills)\(\s*'([^']+)'/g)) wanted.add(m[1]);

const missing = [...wanted].filter((id) => !htmlIds.has(id));
let failed = false;
if (missing.length) {
  console.error('FAIL: ids used in main.js but missing from index.html:', missing.join(', '));
  failed = true;
}

// Level cards are generated from the level data: the data must be complete and consistent
const { LEVELS } = await import('../src/levels.js');
const { LEVEL_ORDER } = await import('../src/shop.js');
const DIFFICULTIES = ['easy', 'medium', 'hard', 'expert', 'insane'];
if (JSON.stringify(Object.keys(LEVELS)) !== JSON.stringify(LEVEL_ORDER)) {
  console.error('FAIL: the level table and the campaign order disagree');
  failed = true;
}
if (!htmlIds.has('level-cards')) {
  console.error('FAIL: index.html has no #level-cards container');
  failed = true;
}
for (const [id, l] of Object.entries(LEVELS)) {
  const problems = [];
  if (!l.name) problems.push('name');
  if (!l.desc) problems.push('desc');
  if (!DIFFICULTIES.includes(l.difficulty)) problems.push(`difficulty "${l.difficulty}"`);
  if (!(l.world >= 1 && l.worldName)) problems.push('world');
  if (!l.medals || !(l.medals.gold < l.medals.silver && l.medals.silver < l.medals.bronze)) problems.push('medals');
  if (!(l.length > 100)) problems.push('length');
  if (problems.length) {
    console.error(`FAIL: level "${id}" is missing or has bad: ${problems.join(', ')}`);
    failed = true;
  }
}
// levels of one world are contiguous (the menu groups them under a header)
const worlds = LEVEL_ORDER.map((id) => LEVELS[id].world);
if (worlds.some((w, i) => i > 0 && w < worlds[i - 1])) {
  console.error('FAIL: levels must be ordered by world');
  failed = true;
}
if (failed) process.exit(1);
console.log(`ok: ${wanted.size} element ids resolve; ${LEVEL_ORDER.length} levels have complete menu data`);
