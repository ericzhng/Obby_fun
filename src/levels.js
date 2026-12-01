import { assembleLevels } from './levels/generate.js';

// Hand-built levels (the generated levels live in ./levels/). Extra stages are appended to these by assembleLevels.
// Coordinates: X = horizontal progression, Y = vertical height.

function makeStairs(startX, startY, steps, stepW = 1.4, stepH = 0.45, dir = 1, color = '#60a5fa') {
  const list = [];
  for (let i = 0; i < steps; i++) {
    list.push({
      type: 'platform',
      x: startX + dir * i * stepW,
      y: startY + i * stepH,
      w: stepW + 0.15,
      h: 0.6,
      d: 3.4,
      color,
    });
  }
  return list;
}


// Platform helper: top surface at `top`, 1.0 thick.
function P(x, top, w, color, o = {}) {
  return { type: 'platform', x, y: top - 0.5, w, h: 1, d: 4, color, ...o };
}
// Kill brick helper: sticks out 0.3 above the surrounding floor.
function K(x, top, w) {
  return { type: 'hazard', x, y: top - 0.4, w, h: 0.8, d: 4 };
}

const HANDMADE = {
  easy: {
    id: 'easy',
    name: 'Sunny Meadow Obby',
    difficulty: 'easy',
    skyTop: '#38bdf8',
    skyBottom: '#bae6fd',
    fogColor: '#bae6fd',
    voidY: -12,
    medals: { gold: 22, silver: 35, bronze: 55 },
    spawn: { x: 0, y: 2 },
    platforms: [
      // Start zone
      { type: 'platform', x: 0, y: 0, w: 8, h: 1.4, d: 4.5, color: '#22c55e' },
      // Gentle hops
      { type: 'platform', x: 7.5, y: 0.8, w: 4.2, h: 1.0, d: 3.6, color: '#4ade80' },
      { type: 'platform', x: 14, y: 1.8, w: 4.2, h: 1.0, d: 3.6, color: '#38bdf8' },

      // Stairs up
      ...makeStairs(19, 2.2, 6, 1.4, 0.5, 1, '#facc15'),
      { type: 'platform', x: 29.5, y: 4.8, w: 6.5, h: 1.2, d: 4.2, color: '#22c55e' },

      // Checkpoint 1
      { type: 'checkpoint', x: 29.5, y: 5.4, id: 1 },

      // Bounce pad & high ledge + secret clue below!
      { type: 'bounce', x: 35.5, y: 5.0, w: 2.6, h: 0.5, d: 3.2, color: '#ec4899' },
      { type: 'platform', x: 42.5, y: 9.2, w: 6.5, h: 1.2, d: 4.0, color: '#38bdf8' },

      // Ladder down to secret meadow alcove (Clue #1)
      { type: 'ladder', x: 45.5, y: 4.5, w: 1.2, h: 9.5, d: 1.4, color: '#f59e0b' },
      { type: 'platform', x: 48.5, y: 0.2, w: 5.5, h: 1.0, d: 3.6, color: '#a855f7' },

      // Continue from upper deck
      { type: 'platform', x: 51, y: 9.2, w: 4.5, h: 1.0, d: 3.6, color: '#4ade80' },
      { type: 'moving', x: 58.5, y: 9.2, w: 4.2, h: 0.9, d: 3.6, moveX: 3.2, moveY: 0, speed: 1.4, color: '#f59e0b' },
      { type: 'platform', x: 67.5, y: 9.2, w: 6.5, h: 1.2, d: 4.2, color: '#22c55e' },
      { type: 'checkpoint', x: 67.5, y: 9.8, id: 2 },

      // Easy wall-jump intro
      { type: 'walljump', x: 74, y: 12.5, w: 1.2, h: 7.5, d: 3.6, color: '#38bdf8' },
      { type: 'walljump', x: 79, y: 14.5, w: 1.2, h: 8.5, d: 3.6, color: '#38bdf8' },
      { type: 'platform', x: 83.5, y: 17.2, w: 6.5, h: 1.2, d: 4.2, color: '#22c55e' },
      { type: 'checkpoint', x: 83.5, y: 17.8, id: 3 },

      // Sprint bridge (double-tap arrow or Shift!) + Parkour Vault Box & Wall-Run
      { type: 'platform', x: 92, y: 17.2, w: 5.0, h: 1.0, d: 3.6, color: '#facc15' },
      { type: 'vaultbox', x: 92.2, y: 18.2, w: 1.0, h: 1.0, d: 3.2, color: '#fb923c' },
      { type: 'wallrun', x: 96.8, y: 19.8, w: 7.2, h: 4.2, color: '#0ea5e9' },
      { type: 'platform', x: 101.5, y: 17.4, w: 4.8, h: 1.0, d: 3.6, color: '#facc15' },

      // Finish plaza
      { type: 'platform', x: 111, y: 17.6, w: 9, h: 1.4, d: 5.0, color: '#22c55e' },
      { type: 'finish', x: 112.5, y: 18.3 },
    ],
    clues: [
      {
        id: 'easy-1',
        x: 49.5,
        y: 1.6,
        title: 'The Meadow Cellar',
        desc: 'You climbed down the hidden ladder! Tip: Press ↓ at the top of any ladder to climb down safely.',
      },
      {
        id: 'easy-2',
        x: 76.5,
        y: 18.5,
        title: 'Wall-Kick Secret',
        desc: 'High above the wall-jump shaft! Kick back and forth with ↑ while holding toward the wall.',
      },
      {
        id: 'easy-3',
        x: 92.0,
        y: 19.3,
        title: 'Sprinter’s Crest',
        desc: 'Double-tap ← or → to enter Sprint mode and clear long gaps with ease!',
      },
    ],
  },

  medium: {
    id: 'medium',
    name: 'Skyline Rooftop Parkour',
    difficulty: 'medium',
    skyTop: '#1e1b4b',
    skyBottom: '#f97316',
    fogColor: '#4338ca',
    voidY: -14,
    medals: { gold: 32, silver: 50, bronze: 75 },
    spawn: { x: 0, y: 2 },
    platforms: [
      { type: 'platform', x: 0, y: 0, w: 7, h: 1.4, d: 4.2, color: '#64748b' },
      { type: 'platform', x: 7.5, y: 1.2, w: 3.6, h: 1.0, d: 3.4, color: '#475569' },

      // Sweeping hazard bar on wide rooftop
      { type: 'platform', x: 15, y: 2.0, w: 8.0, h: 1.2, d: 4.0, color: '#334155' },
      { type: 'spinner', x: 15, y: 3.2, radius: 2.4, speed: 2.1 },

      // Stairs + Sprint gap
      ...makeStairs(21.5, 2.5, 5, 1.35, 0.55, 1, '#38bdf8'),
      { type: 'platform', x: 30, y: 5.2, w: 5.5, h: 1.2, d: 3.8, color: '#475569' },
      { type: 'checkpoint', x: 30, y: 5.8, id: 1 },

      // Double-tap / Shift run jump or Wall-Run over hazard pit
      { type: 'hazard', x: 36.5, y: 4.2, w: 5.5, h: 0.6, d: 3.8 },
      { type: 'wallrun', x: 36.8, y: 8.0, w: 7.4, h: 4.4, color: '#0ea5e9' },
      { type: 'platform', x: 43, y: 5.4, w: 4.8, h: 1.2, d: 3.8, color: '#64748b' },

      // Vertical Wall-Jump Chimney
      { type: 'walljump', x: 47.5, y: 11.5, w: 1.2, h: 12.5, d: 3.8, color: '#f59e0b' },
      { type: 'walljump', x: 52.8, y: 13.0, w: 1.2, h: 13.5, d: 3.8, color: '#f59e0b' },
      { type: 'platform', x: 57.5, y: 18.2, w: 6.5, h: 1.2, d: 4.0, color: '#334155' },
      { type: 'checkpoint', x: 57.5, y: 18.8, id: 2 },

      // Secret climb-down under rooftop
      { type: 'ladder', x: 60.5, y: 13.8, w: 1.2, h: 9.0, d: 1.4, color: '#38bdf8' },
      { type: 'platform', x: 63.5, y: 9.4, w: 5.0, h: 1.0, d: 3.4, color: '#818cf8' },

      // Moving elevator + horizontal mover (or overhead Zipline shortcut!)
      { type: 'zipline', x1: 60.0, y1: 22.0, x2: 71.5, y2: 23.4, color: '#f59e0b' },
      { type: 'moving', x: 65.5, y: 19.5, w: 3.8, h: 0.9, d: 3.4, moveX: 0, moveY: 3.2, speed: 1.7, color: '#06b6d4' },
      { type: 'moving', x: 73.5, y: 21.5, w: 3.8, h: 0.9, d: 3.4, moveX: 3.5, moveY: 0, speed: 1.8, color: '#06b6d4' },
      { type: 'platform', x: 82, y: 21.5, w: 6.5, h: 1.2, d: 4.0, color: '#475569' },
      { type: 'checkpoint', x: 82, y: 22.1, id: 3 },

      // Bounce + laser gauntlet
      { type: 'djump', x: 88, y: 24.5 },
      { type: 'bounce', x: 88, y: 21.8, w: 2.4, h: 0.5, d: 3.2, color: '#ec4899' },
      { type: 'platform', x: 96, y: 26.2, w: 9.0, h: 1.2, d: 4.0, color: '#334155' },
      { type: 'spinner', x: 94, y: 27.4, radius: 2.2, speed: 2.6 },
      { type: 'spinner', x: 98, y: 27.4, radius: 2.2, speed: -2.6 },
      { type: 'platform', x: 103.5, y: 26.2, w: 3, h: 1.2, d: 3.6, color: '#475569' },
      { type: 'checkpoint', x: 103.5, y: 26.8, id: 4 },

      // Final rooftop sprint + Grapple Anchor
      { type: 'platform', x: 109.5, y: 26.8, w: 4.0, h: 1.0, d: 3.4, color: '#64748b' },
      { type: 'grapple', x: 113.5, y: 31.8, radius: 7.5, color: '#c084fc' },
      { type: 'platform', x: 117.5, y: 27.2, w: 8.5, h: 1.4, d: 4.8, color: '#22c55e' },
      { type: 'finish', x: 119, y: 27.9 },
    ],
    clues: [
      {
        id: 'med-1',
        x: 15,
        y: 5.5,
        title: 'Rooftop Watchtower',
        desc: 'Clue #1: Timing your jump over the sweeping laser gives you momentum for the stairs ahead.',
      },
      {
        id: 'med-2',
        x: 50.1,
        y: 20.5,
        title: 'Skyline Chimney',
        desc: 'Clue #2: A secret blueprint tucked at the apex of the wall-jump chimney!',
      },
      {
        id: 'med-3',
        x: 64.5,
        y: 10.9,
        title: 'Maintenance Catwalk',
        desc: 'Clue #3: Hidden below the skyline! Only climbers who press ↓ on ladders find this stash.',
      },
      {
        id: 'med-4',
        x: 109.5,
        y: 28.8,
        title: 'Penthouse Key',
        desc: 'Clue #4: The final rooftop key—sprint across the last gap to claim victory!',
      },
    ],
  },

  hard: {
    id: 'hard',
    name: 'Volcano Core Gauntlet',
    difficulty: 'hard',
    skyTop: '#180909',
    skyBottom: '#991b1b',
    fogColor: '#450a0a',
    voidY: -16,
    lava: true,
    medals: { gold: 42, silver: 65, bronze: 95 },
    spawn: { x: 0, y: 2 },
    platforms: [
      { type: 'platform', x: 0, y: 0, w: 6.5, h: 1.4, d: 4.0, color: '#292524' },
      // Timed platforms over lava
      { type: 'hazard', x: 11, y: -1.5, w: 16, h: 0.8, d: 4.5 },
      { type: 'timed', x: 6.8, y: 0.6, w: 3.0, h: 0.8, d: 3.2, period: 3.2, phase: 0, color: '#f97316' },
      { type: 'timed', x: 12.2, y: 1.4, w: 3.0, h: 0.8, d: 3.2, period: 3.2, phase: 1.2, color: '#f97316' },
      { type: 'timed', x: 17.6, y: 2.2, w: 3.0, h: 0.8, d: 3.2, period: 3.2, phase: 2.2, color: '#f97316' },

      { type: 'platform', x: 24, y: 2.4, w: 5.5, h: 1.2, d: 3.8, color: '#44403c' },
      { type: 'checkpoint', x: 24, y: 3.0, id: 1 },

      // Steep wall-jump canyon with lava floor
      { type: 'walljump', x: 29, y: 9.5, w: 1.2, h: 14.5, d: 3.6, color: '#ef4444' },
      { type: 'walljump', x: 34.5, y: 12.0, w: 1.2, h: 16.5, d: 3.6, color: '#ef4444' },
      { type: 'walljump', x: 29, y: 21.0, w: 1.2, h: 7.0, d: 3.6, color: '#ef4444' },
      { type: 'platform', x: 39.5, y: 20.5, w: 6.0, h: 1.2, d: 3.8, color: '#44403c' },
      { type: 'checkpoint', x: 39.5, y: 21.1, id: 2 },

      // Deep climb-down shaft into magma chamber + climb back up!
      { type: 'ladder', x: 43, y: 14.5, w: 1.2, h: 12.5, d: 1.4, color: '#f59e0b' },
      { type: 'platform', x: 47, y: 8.4, w: 6.5, h: 1.2, d: 3.8, color: '#292524' },
      { type: 'spinner', x: 47, y: 9.6, radius: 2.2, speed: 3.0 },
      { type: 'checkpoint', x: 49.8, y: 9.0, id: 3 },

      // Bounce -> Timed / Monkey Bars -> Moving combo
      { type: 'bounce', x: 54.5, y: 9.0, w: 2.3, h: 0.5, d: 3.2, color: '#ec4899' },
      { type: 'monkeybars', x: 62.0, y: 17.8, w: 7.0, color: '#fb923c' },
      { type: 'timed', x: 61.5, y: 13.8, w: 3.2, h: 0.8, d: 3.2, period: 3.0, phase: 0.4, color: '#f97316' },
      { type: 'moving', x: 69, y: 14.2, w: 3.4, h: 0.9, d: 3.2, moveX: 3.4, moveY: 1.8, speed: 2.1, color: '#eab308' },

      { type: 'platform', x: 78, y: 16.2, w: 6.0, h: 1.2, d: 3.8, color: '#44403c' },
      { type: 'checkpoint', x: 78, y: 16.8, id: 4 },

      // Narrow stairs + double spinner bridge
      ...makeStairs(83, 16.8, 5, 1.3, 0.65, 1, '#dc2626'),
      { type: 'platform', x: 92.5, y: 19.8, w: 9.5, h: 1.2, d: 3.6, color: '#292524' },
      { type: 'spinner', x: 90, y: 21.0, radius: 2.1, speed: 3.2 },
      { type: 'spinner', x: 94.2, y: 21.0, radius: 2.1, speed: -3.2 },
      { type: 'checkpoint', x: 96.9, y: 20.4, id: 5 },

      // Final sprint + Springboard + wall-kick finish
      { type: 'platform', x: 103.5, y: 20.4, w: 3.2, h: 1.0, d: 3.2, color: '#f59e0b' },
      { type: 'springboard', x: 104.5, y: 21.05, w: 1.6, h: 0.35, d: 3.0, color: '#22d3ee' },
      { type: 'walljump', x: 109.5, y: 24.5, w: 1.2, h: 9.0, d: 3.6, color: '#ef4444' },
      { type: 'platform', x: 114.5, y: 26.5, w: 8.5, h: 1.4, d: 4.8, color: '#22c55e' },
      { type: 'finish', x: 116, y: 27.2 },
    ],
    clues: [
      {
        id: 'hard-1',
        x: 12.2,
        y: 3.2,
        title: 'Ember Timing',
        desc: 'Clue #1: Timed magma platforms pulse before vanishing—sprint across on the solid beat!',
      },
      {
        id: 'hard-2',
        x: 31.8,
        y: 23.5,
        title: 'Canyon Crown',
        desc: 'Clue #2: Reached the peak of the Inferno Wall-Jump Canyon!',
      },
      {
        id: 'hard-3',
        x: 45.5,
        y: 10.2,
        title: 'Core Explorer',
        desc: 'Clue #3: You descended into the volcano core and dodged the magma blade!',
      },
      {
        id: 'hard-4',
        x: 69.0,
        y: 17.8,
        title: 'Magma Lift',
        desc: 'Clue #4: Riding the diagonal elevator high above the lava pit!',
      },
      {
        id: 'hard-5',
        x: 103.5,
        y: 22.3,
        title: 'Dragon’s Tooth',
        desc: 'Clue #5: One final wall-kick off the obsidian pillar stands between you and glory!',
      },
    ],
  },

  classic: {
    id: 'classic',
    name: 'Rainbow Classic Obby',
    difficulty: 'classic',
    skyTop: '#60a5fa',
    skyBottom: '#fbcfe8',
    fogColor: '#fbcfe8',
    voidY: -14,
    lava: true,
    medals: { gold: 40, silver: 60, bronze: 90 },
    spawn: { x: 0, y: 2 },
    platforms: [
      // Stage 1: warm-up hops
      P(0, 0, 8, '#ef4444'),
      P(8.5, 0, 3, '#f97316'),
      P(13.5, 0.4, 3, '#facc15'),
      P(18.5, 0.8, 3, '#22c55e'),

      // Stage 2: slippery ice
      P(26, 1, 9, '#7dd3fc', { type: 'ice' }),
      P(36, 1, 6, '#7dd3fc', { type: 'ice' }),
      P(43, 1.2, 6, '#a855f7'),
      { type: 'checkpoint', x: 43, y: 1.2, id: 1 },

      // Stage 3: conveyor belts running against you
      P(50, 1.2, 7, '#475569', { type: 'conveyor', speed: -3.2 }),
      P(58.5, 1.2, 7, '#475569', { type: 'conveyor', speed: -3.2 }),
      P(66, 1.2, 3, '#22c55e'),

      // Stage 4: crumbling tiles
      P(71.5, 1.6, 3, '#fb923c', { type: 'crumble' }),
      P(76.5, 2.0, 3, '#fb923c', { type: 'crumble' }),
      P(81.5, 2.4, 3, '#fb923c', { type: 'crumble' }),
      P(86.5, 2.8, 3, '#fb923c', { type: 'crumble' }),
      P(93, 2.8, 6, '#a855f7'),
      { type: 'checkpoint', x: 93, y: 2.8, id: 2 },

      // Stage 5: kill bricks
      P(99.5, 3, 5, '#38bdf8'),
      K(104, 3.3, 3),
      P(108.5, 3, 5, '#38bdf8'),
      K(113, 3.3, 3),
      P(117.5, 3, 5, '#38bdf8'),
      P(125, 3, 6, '#a855f7'),
      { type: 'checkpoint', x: 125, y: 3, id: 3 },

      // Stage 6: sweeper bars
      P(135, 3, 10, '#ec4899'),
      { type: 'spinner', x: 133, y: 3.6, radius: 2.4, speed: 2.4 },
      { type: 'spinner', x: 138, y: 3.6, radius: 2.4, speed: -2.4 },

      // Stage 7: speed pad + big leap
      P(141.5, 3, 3, '#facc15', { type: 'speed' }),
      P(157, 3.4, 5, '#22c55e'),
      { type: 'checkpoint', x: 157, y: 3.4, id: 4 },

      // Stage 8: trampoline + movers
      { type: 'bounce', x: 160.7, y: 3.15, w: 2.4, h: 0.5, d: 3.2, color: '#ec4899' },
      P(170, 9, 5, '#38bdf8'),
      P(180, 9, 3.5, '#f59e0b', { type: 'moving', moveX: 3, moveY: 0, speed: 1.5 }),
      P(190, 9, 5, '#a855f7'),
      { type: 'checkpoint', x: 190, y: 9, id: 5 },

      // Stage 9: final gauntlet
      P(197, 9.4, 3, '#fb923c', { type: 'crumble' }),
      P(202, 9.8, 3, '#fb923c', { type: 'crumble' }),
      P(207, 10.2, 3, '#f97316', { type: 'timed', period: 3.0, phase: 0 }),
      P(212, 10.6, 3, '#f97316', { type: 'timed', period: 3.0, phase: 1.5 }),
      { type: 'djump', x: 216.5, y: 13.2 },
      P(226, 11, 9, '#22c55e'),
      { type: 'finish', x: 227, y: 11 },
    ],
    clues: [
      { id: 'cls-1', x: 31, y: 3.6, title: 'Ice Skater', desc: 'Ice keeps your momentum. Let go early and glide to a stop!' },
      { id: 'cls-2', x: 93, y: 6.2, title: 'Tile Trouble', desc: 'Crumbling tiles fall shortly after you land. Keep moving!' },
      { id: 'cls-3', x: 149.5, y: 7.5, title: 'Speed Demon', desc: 'Yellow speed pads give a big burst. Jump right at the edge!' },
      { id: 'cls-4', x: 176, y: 12.5, title: 'Sky High', desc: 'The trampoline sends you far above the course.' },
    ],
  },
};

// The campaign: these hand-built levels plus sixteen generated ones (see ./levels/), in play order.
export const LEVELS = assembleLevels(HANDMADE);
