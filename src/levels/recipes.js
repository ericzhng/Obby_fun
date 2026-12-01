// The 20-level campaign: order, metadata, and the scripts for the generated levels.
//
// Script tokens (see LevelBuilder.run): name or name:arg:arg. The last argument of most segments is the
// difficulty d (0..1). Segments: hops:n:d  stairs:n  stairsDown:n  ice:n:d  belts:n:d  crumble:n:d
// bricks:n:d  spin:count:d  leap:d  bounce:d  movers:d  wall:short|tall  ladder  timed:n:d  djump:d
// beam:n:d  down:n  sprint:n:d  cp  clue  finish

// The campaign order. Four levels are hand-built (src/levels.js); the other sixteen are generated.
export const ORDER = [
  // World 1: Sunny Meadows
  'easy', 'hills', 'windmill', 'classic',
  // World 2: Neon City
  'medium', 'neon', 'crane', 'subway',
  // World 3: Frostbite Peaks
  'frost', 'glacier', 'blizzard', 'crystal',
  // World 4: Ancient Ruins
  'ruins', 'temple', 'jungle', 'quicksand',
  // World 5: Inferno & Beyond
  'hard', 'lablava', 'station', 'summit',
];

// Extra data for the hand-built levels
export const HANDMADE_META = {
  easy: { world: 1, difficulty: 'easy', music: 'easy', desc: 'Wide platforms, stairs, bounce pads, and gentle climbs. Great for warming up!' },
  classic: { world: 1, difficulty: 'medium', music: 'classic', desc: 'Ice, conveyor belts, crumbling tiles, kill bricks, speed pads & trampolines. Roblox-style!' },
  medium: { world: 2, difficulty: 'medium', music: 'medium', desc: 'Wall-jump towers, moving platforms, sweeping bars, and secret rooftop clues.' },
  hard: { world: 5, difficulty: 'insane', music: 'hard', desc: 'Precision wall-jumps, timed platforms, deep climb shafts, and lava hazards!' },
};

// Extra stages appended to the hand-built levels so they are longer (they continue from the old finish)
export const TAILS = {
  easy: {
    theme: 'meadow',
    seed: 11,
    script: 'cp hops:3:0.2 bounce:0.2 down:3 hops:3:0.25 clue cp stairs:4 hops:3:0.3 finish',
  },
  medium: {
    theme: 'city',
    seed: 12,
    script: 'cp belts:2:0.3 hops:3:0.35 clue bricks:2:0.3 cp leap:0.3 hops:3:0.4 finish',
  },
  classic: {
    theme: 'meadow',
    seed: 13,
    script: 'cp hops:3:0.3 ice:2:0.3 clue crumble:3:0.3 cp bricks:2:0.3 leap:0.3 hops:3:0.35 finish',
  },
  hard: {
    theme: 'inferno',
    seed: 14,
    script: 'cp hops:3:0.6 timed:3:0.6 clue cp bricks:3:0.6 spin:2:0.6 leap:0.6 hops:3:0.65 finish',
  },
};

// Generated levels. dBase is only used for the medal times (higher = slower par).
export const RECIPES = {
  // ---------------- World 1: Sunny Meadows ----------------
  hills: {
    name: 'Bouncy Hills', world: 1, difficulty: 'easy', theme: 'meadow', seed: 101, dBase: 0.2, ceiling: 24,
    desc: 'Rolling green hills full of trampolines, stairs and gentle drops.',
    script: `hops:4:0.1 cp bounce:0.1 hops:3:0.15 clue stairs:5 cp movers:0.1 bounce:0.2 down:3 hops:3:0.2 clue cp bricks:2:0.1 leap:0.1 down:2 hops:3:0.25 cp ice:2:0.1 hops:3:0.3 clue finish`,
  },
  windmill: {
    name: 'Windmill Valley', world: 1, difficulty: 'easy', theme: 'meadow', seed: 102, dBase: 0.25, ceiling: 24,
    desc: 'Climb past the windmills: your first sweeper bars, crumbling tiles and conveyor belts.',
    script: `hops:3:0.15 cp stairs:6 spin:1:0.1 hops:3:0.2 clue cp movers:0.1 spin:2:0.2 hops:3:0.2 cp belts:2:0.1 clue crumble:3:0.1 hops:3:0.25 clue cp leap:0.2 bounce:0.2 down:3 spin:2:0.3 hops:3:0.3 finish`,
  },
  // ---------------- World 2: Neon City ----------------
  neon: {
    name: 'Neon Alley', world: 2, difficulty: 'medium', theme: 'city', seed: 201, dBase: 0.4, ceiling: 26,
    desc: 'Glowing back streets: conveyor belts, kill bricks and your first long sprint gaps.',
    script: `hops:4:0.3 belts:2:0.3 cp bricks:3:0.3 hops:3:0.3 clue sprint:2:0.3 cp stairs:5 spin:2:0.3 crumble:3:0.3 hops:3:0.35 clue cp leap:0.3 belts:3:0.4 clue down:3 bricks:2:0.4 cp bounce:0.3 movers:0.3 hops:3:0.4 finish`,
  },
  crane: {
    name: 'Crane Yard', world: 2, difficulty: 'medium', theme: 'city', seed: 202, dBase: 0.45, ceiling: 30,
    desc: 'Ride swinging crane platforms and kick up the steel towers.',
    script: `hops:3:0.3 movers:0.3 movers:0.3 cp wall:short down:2 hops:3:0.35 spin:2:0.35 clue cp movers:0.4 timed:3:0.3 clue hops:3:0.4 cp wall:tall down:4 bricks:3:0.4 clue cp bounce:0.4 movers:0.4 hops:3:0.45 finish`,
  },
  subway: {
    name: 'Subway Sprint', world: 2, difficulty: 'medium', theme: 'city', seed: 203, dBase: 0.5, ceiling: 26,
    desc: 'Run the tracks! Long sprint leaps, belts that fight you, and a speed-pad finale.',
    script: `hops:3:0.3 sprint:3:0.3 belts:3:0.4 cp leap:0.3 hops:3:0.4 sprint:3:0.4 clue cp bricks:3:0.4 belts:3:0.5 clue leap:0.4 cp sprint:4:0.5 crumble:4:0.5 clue cp belts:3:0.5 leap:0.5 bricks:3:0.5 hops:3:0.5 finish`,
  },
  // ---------------- World 3: Frostbite Peaks ----------------
  frost: {
    name: 'Frost Peak', world: 3, difficulty: 'hard', theme: 'frost', seed: 301, dBase: 0.5, ceiling: 28,
    desc: 'Slippery ice ledges on the way up the mountain. Let go early and glide!',
    script: `ice:3:0.3 hops:3:0.4 cp ice:3:0.4 bounce:0.3 clue ice:2:0.4 cp stairs:5 ice:3:0.5 hops:3:0.5 cp crumble:3:0.4 clue ice:3:0.5 clue cp wall:tall down:4 ice:3:0.5 bricks:2:0.5 cp ice:3:0.55 leap:0.4 hops:3:0.5 finish`,
  },
  glacier: {
    name: 'Glacier Slide', world: 3, difficulty: 'hard', theme: 'frost', seed: 302, dBase: 0.55, ceiling: 28,
    desc: 'A very long ice run: sweepers, double-jump gaps and crumbling snow bridges.',
    script: `ice:4:0.4 cp ice:4:0.5 belts:2:0.4 clue cp ice:4:0.5 djump:0.4 ice:3:0.5 cp spin:2:0.5 ice:4:0.55 clue cp bounce:0.4 ice:3:0.55 down:4 ice:4:0.6 cp crumble:4:0.5 ice:4:0.6 bricks:2:0.5 clue cp ice:4:0.65 leap:0.5 finish`,
  },
  blizzard: {
    name: 'Blizzard Bridges', world: 3, difficulty: 'hard', theme: 'frost', seed: 303, dBase: 0.6, ceiling: 24,
    desc: 'Rope bridges of crumbling and blinking planks over a bottomless drop.',
    script: `crumble:4:0.4 timed:3:0.4 cp crumble:4:0.5 hops:3:0.5 clue timed:4:0.5 cp beam:4:0.5 crumble:4:0.5 clue cp timed:4:0.55 djump:0.5 clue crumble:5:0.55 cp beam:4:0.55 timed:4:0.6 leap:0.5 finish`,
  },
  crystal: {
    name: 'Crystal Caverns', world: 3, difficulty: 'hard', theme: 'frost', seed: 304, dBase: 0.6, ceiling: 30,
    desc: 'Kick up crystal shafts, use double-jump orbs, and climb down into glowing pockets.',
    script: `hops:3:0.4 wall:short down:3 djump:0.4 cp wall:tall down:5 hops:3:0.5 djump:0.5 clue cp ladder bricks:3:0.5 wall:short down:3 cp djump:0.5 clue spin:2:0.5 wall:tall down:5 clue cp beam:4:0.55 djump:0.6 finish`,
  },
  // ---------------- World 4: Ancient Ruins ----------------
  ruins: {
    name: 'Sand Ruins', world: 4, difficulty: 'expert', theme: 'ruins', seed: 401, dBase: 0.65, ceiling: 26,
    desc: 'Crumbling temple steps, kill bricks and tight landings in the desert sun.',
    script: `hops:4:0.5 bricks:3:0.5 cp crumble:4:0.5 beam:3:0.5 clue spin:2:0.5 cp sprint:3:0.5 bricks:3:0.55 clue cp stairs:6 crumble:4:0.55 leap:0.5 clue cp bounce:0.5 beam:4:0.55 bricks:3:0.55 down:4 hops:3:0.6 finish`,
  },
  temple: {
    name: 'Temple of Blades', world: 4, difficulty: 'expert', theme: 'ruins', seed: 402, dBase: 0.7, ceiling: 26,
    desc: 'Corridors of sweeping blades. Patience and timing win here.',
    script: `spin:2:0.5 hops:3:0.5 cp spin:3:0.5 bricks:3:0.5 clue cp movers:0.5 spin:2:0.6 stairs:5 spin:3:0.55 clue cp crumble:4:0.55 spin:2:0.6 clue cp bricks:3:0.6 spin:3:0.6 down:3 beam:3:0.6 finish`,
  },
  jungle: {
    name: 'Jungle Canopy', world: 4, difficulty: 'expert', theme: 'ruins', seed: 403, dBase: 0.7, ceiling: 32,
    desc: 'Swing between treetops: tall wall climbs, ladders and moving platforms.',
    script: `hops:3:0.5 wall:tall down:4 movers:0.5 ladder cp wall:short down:3 movers:0.55 timed:3:0.5 clue cp wall:tall down:5 beam:3:0.55 clue movers:0.55 cp djump:0.55 wall:short down:3 cp bricks:3:0.55 clue finish`,
  },
  quicksand: {
    name: 'Quicksand Run', world: 4, difficulty: 'expert', theme: 'ruins', seed: 404, dBase: 0.75, ceiling: 26,
    desc: 'Sinking sand tiles and long sprint leaps. Never stop moving.',
    script: `crumble:5:0.55 sprint:3:0.55 cp crumble:5:0.6 leap:0.55 belts:3:0.55 clue cp sprint:4:0.6 crumble:5:0.65 bricks:3:0.6 clue cp leap:0.6 crumble:5:0.65 sprint:3:0.65 clue cp belts:3:0.6 djump:0.6 crumble:5:0.7 finish`,
  },
  // ---------------- World 5: Inferno & Beyond ----------------
  lablava: {
    name: 'Magma Lab', world: 5, difficulty: 'insane', theme: 'inferno', seed: 501, dBase: 0.8, ceiling: 26,
    desc: 'A leaking reactor: conveyors over lava, kill bricks, blinking platforms and sweepers.',
    script: `belts:3:0.6 bricks:3:0.6 cp timed:4:0.6 belts:3:0.65 spin:2:0.6 clue cp bricks:4:0.65 timed:4:0.65 cp belts:3:0.7 spin:3:0.65 clue cp leap:0.65 timed:4:0.7 crumble:5:0.7 cp beam:4:0.7 bricks:3:0.7 clue finish`,
  },
  station: {
    name: 'Zero-G Station', world: 5, difficulty: 'insane', theme: 'space', seed: 502, dBase: 0.85, ceiling: 28,
    desc: 'Orbit the station on narrow beams and double-jump chains.',
    script: `beam:4:0.6 djump:0.6 cp beam:4:0.65 djump:0.65 clue sprint:3:0.65 cp djump:0.7 beam:4:0.7 spin:2:0.7 clue cp djump:0.7 beam:4:0.75 leap:0.7 clue cp djump:0.75 beam:5:0.75 timed:4:0.75 djump:0.8 finish`,
  },
  summit: {
    name: 'Obby Summit', world: 5, difficulty: 'insane', theme: 'summit', seed: 503, dBase: 0.95, ceiling: 34,
    desc: 'The final climb. Every trick you know, back to back, all the way to the top.',
    script: `hops:4:0.6 bounce:0.5 wall:tall down:4 cp ice:3:0.6 belts:3:0.6 bricks:3:0.6 clue cp crumble:5:0.7 timed:4:0.7 spin:3:0.7 cp movers:0.7 leap:0.7 djump:0.7 clue cp wall:short down:3 beam:5:0.75 bricks:4:0.75 cp ice:4:0.75 sprint:4:0.75 spin:3:0.75 clue cp timed:5:0.8 crumble:5:0.8 leap:0.8 cp belts:4:0.8 bricks:4:0.75 djump:0.75 clue cp wall:tall down:5 beam:5:0.75 spin:3:0.75 cp sprint:4:0.8 timed:5:0.8 leap:0.8 clue cp spin:3:0.85 beam:5:0.85 djump:0.85 finish`,
  },
};
