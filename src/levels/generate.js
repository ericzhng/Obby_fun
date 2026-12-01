// Assembles the 20-level campaign: hand-built levels (with extra stages appended) + generated levels.
import { LevelBuilder } from './builder.js';
import { THEMES, WORLDS } from './themes.js';
import { ORDER, HANDMADE_META, TAILS, RECIPES } from './recipes.js';

const platformRight = (p) => (p.type === 'spinner' || p.type === 'ladder' || p.type === 'checkpoint' || p.type === 'finish' || p.type === 'djump' || p.x === undefined ? -Infinity : p.x + (p.w || 0) / 2);
const platformBottom = (p) => (p.y === undefined || p.h === undefined ? Infinity : p.y - p.h / 2);

// Level length = right edge of the furthest platform
function lengthOf(platforms) {
  return Math.max(...platforms.map(platformRight));
}

// Lowest solid surface: the void (and lava plane) sit well below it
function voidFor(platforms) {
  return Math.floor(Math.min(...platforms.map(platformBottom))) - 13;
}

// Time-trial par: slower for harder levels (the hand-built levels keep their own medals)
function medalsFor(length, dBase) {
  const gold = Math.round(length / (5.2 - 1.8 * dBase));
  return { gold, silver: Math.round(gold * 1.6), bronze: Math.round(gold * 2.4) };
}

function generated(id, r) {
  const theme = THEMES[r.theme];
  const b = new LevelBuilder({ theme, seed: r.seed, levelId: id, ceiling: r.ceiling });
  b.run(r.script);
  const length = lengthOf(b.platforms);
  return {
    id,
    name: r.name,
    difficulty: r.difficulty,
    world: r.world,
    worldName: WORLDS[r.world],
    desc: r.desc,
    music: theme.music,
    skyTop: theme.skyTop,
    skyBottom: theme.skyBottom,
    fogColor: theme.fogColor,
    voidY: voidFor(b.platforms),
    lava: theme.lava,
    medals: medalsFor(length, r.dBase),
    length,
    spawn: { x: 0, y: 2 },
    platforms: b.platforms,
    clues: b.clues,
    segments: b.segments,
  };
}

// Replace a hand-built level's finish with extra stages (and a new finish further on)
function extended(level, tail) {
  const finishIdx = level.platforms.findIndex((p) => p.type === 'finish');
  const finish = level.platforms[finishIdx];
  const body = level.platforms.filter((p) => p.type !== 'finish');
  // the plaza under the old finish is where the new stages continue from
  const plaza = body.filter((p) => p.type === 'platform' && Math.abs(p.x - finish.x) < 6).sort((a, b) => b.x - a.x)[0];
  const theme = THEMES[tail.theme];
  const b = new LevelBuilder({
    theme,
    seed: tail.seed,
    levelId: level.id,
    cursor: { x: plaza.x + plaza.w / 2, top: plaza.y + plaza.h / 2 },
    ceiling: 30,
  });
  b.cpCount = body.filter((p) => p.type === 'checkpoint').length;
  b.clues = [];
  b.run(tail.script);
  const oldLength = lengthOf(body);
  const platforms = [...body, ...b.platforms];
  const length = lengthOf(platforms);
  const extra = length - oldLength;
  const m = level.medals || { gold: 30, silver: 50, bronze: 75 };
  return {
    ...level,
    platforms,
    clues: [...level.clues, ...b.clues.map((c, i) => ({ ...c, id: `${level.id}-t${i + 1}` }))],
    voidY: Math.min(level.voidY, voidFor(b.platforms)),
    medals: {
      gold: Math.round(m.gold + extra / 4.8),
      silver: Math.round(m.silver + extra / 3.0),
      bronze: Math.round(m.bronze + extra / 2.0),
    },
    length,
  };
}

/** Build the final LEVELS table (in campaign order) from the hand-built levels. */
export function assembleLevels(handmade) {
  const out = {};
  for (const id of ORDER) {
    if (handmade[id]) {
      let level = { ...handmade[id], id, ...HANDMADE_META[id] };
      if (TAILS[id]) level = extended(level, TAILS[id]);
      level.worldName = WORLDS[level.world];
      level.length = level.length || lengthOf(level.platforms);
      out[id] = level;
    } else if (RECIPES[id]) {
      out[id] = generated(id, RECIPES[id]);
    } else {
      throw new Error(`level "${id}" is in the campaign order but has neither hand-built data nor a recipe`);
    }
  }
  return out;
}
