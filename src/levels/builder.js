// LevelBuilder: chains parkour "segments" into a level. Every segment is based on geometry that was
// tuned by hand and verified with the bot (gaps, rises and widths), scaled by a difficulty value d in 0..1.
// A cursor (x = right edge of the last platform, top = its surface height) is carried from segment to segment.

export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const r2 = (v) => Math.round(v * 100) / 100;

// One-line hints used for the clue texts, by segment tag
const TIPS = {
  hops: 'Keep your jumps short and steady, and use the landing indicator.',
  stairs: 'Steps up to half a block high are climbed automatically. Just keep walking.',
  ice: 'Ice keeps your momentum: let go of the key early and glide.',
  belts: 'Conveyor belts push you along or against you. Sprint across them.',
  crumble: 'Crumbling tiles fall shortly after you land. Keep moving!',
  bricks: 'Red kill bricks reset you. Jump the whole gap.',
  spin: 'Wait for the sweeper bar to swing away, then run through.',
  leap: 'Yellow speed pads give a big burst. Jump right at the edge!',
  bounce: 'Trampolines launch you high. Steer in the air.',
  movers: 'Time your jump to the moving platform.',
  wall: 'Hold toward a wall and press jump to kick off it. Zig-zag up!',
  ladder: 'Press down at the top of a ladder to climb down into hidden spots.',
  timed: 'Platforms blink before they vanish. Move on the solid beat.',
  djump: 'Cyan orbs give you one extra jump in mid-air.',
  beam: 'Narrow beams: small, careful steps.',
  down: 'Look before you drop. Falling is part of the route.',
  sprint: 'Double-tap a direction (or hold Shift) to run across long gaps.',
};

export class LevelBuilder {
  /**
   * @param {object} o
   * @param {object} o.theme    palette + texts (see themes.js)
   * @param {number} o.seed     deterministic randomness
   * @param {string} o.levelId  used for clue ids
   * @param {{x:number, top:number}} [o.cursor] continue an existing level instead of starting a new one
   * @param {number} [o.ceiling] the builder inserts drops when the path climbs above this height
   * @param {number} [o.floor]   and never goes below this one
   */
  constructor({ theme, seed, levelId, cursor = null, ceiling = 26, floor = -2 }) {
    this.theme = theme;
    this.rand = makeRng(seed);
    this.levelId = levelId;
    this.ceiling = ceiling;
    this.floor = floor;
    this.platforms = [];
    this.clues = [];
    this.cpCount = 0;
    this.segments = []; // { token, from, to } per script token, for tools and debugging
    this.colorIdx = 0;
    this.prev = null;
    this.last = null;
    this.lastTag = 'hops';
    this.x = 0;
    this.top = 0;
    if (cursor) {
      this.x = cursor.x;
      this.top = cursor.top;
      this.last = { left: cursor.x - 4, right: cursor.x, top: cursor.top, w: 4 };
    } else {
      this.start();
    }
  }

  // ---------- helpers ----------
  between(a, b) {
    return a + this.rand() * (b - a);
  }

  nextColor() {
    const c = this.theme.colors;
    return c[this.colorIdx++ % c.length];
  }

  push(obj) {
    for (const k of ['x', 'y', 'w', 'h']) if (typeof obj[k] === 'number') obj[k] = r2(obj[k]);
    this.platforms.push(obj);
  }

  /** Add a platform `gap` units after the cursor, `dy` above/below it, and move the cursor onto it. */
  plat(gap, w, dy = 0, extra = {}, color = null) {
    dy = Math.max(dy, this.floor - this.top);
    const left = this.x + gap;
    const top = this.top + dy;
    this.push({ type: 'platform', x: left + w / 2, y: top - 0.5, w, h: 1, d: 4, color: color || this.nextColor(), ...extra });
    this.prev = this.last;
    this.last = { left, right: left + w, top, w };
    this.x = left + w;
    this.top = top;
    return this.last;
  }

  start() {
    this.push({ type: 'platform', x: 0, y: -0.5, w: 8, h: 1, d: 4.5, color: this.theme.colors[0] });
    this.last = { left: -4, right: 4, top: 0, w: 8 };
    this.x = 4;
    this.top = 0;
    this.colorIdx = 1;
  }

  // ---------- segments ----------
  hops(n, d = 0.3) {
    this.lastTag = 'hops';
    for (let i = 0; i < n; i++) {
      const w = lerp(4.4, 2.6, d) + this.rand() * 0.6;
      let gap = lerp(1.8, 4.2, d) * (0.85 + 0.15 * this.rand());
      const dy = (this.rand() - 0.35) * 1.2; // -0.42 .. +0.78
      if (dy > 0) gap = Math.min(gap, 4.6 - 1.4 * dy);
      this.plat(gap, w, dy);
    }
  }

  stairs(n) {
    this.lastTag = 'stairs';
    let left = this.x + 1.8;
    let top = this.top;
    for (let i = 0; i < n; i++) {
      top += 0.5;
      this.push({ type: 'platform', x: left + 0.775, y: top - 0.3, w: 1.55, h: 0.6, d: 3.4, color: this.nextColor() });
      this.x = left + 1.55;
      this.top = top;
      left += 1.4;
    }
    this.prev = this.last;
    this.last = { left: this.x - 1.55, right: this.x, top, w: 1.55 };
    this.plat(0, 4.5, 0); // landing
  }

  stairsDown(n) {
    this.lastTag = 'stairs';
    let left = this.x;
    let top = this.top;
    for (let i = 0; i < n; i++) {
      top -= 0.5;
      if (top < this.floor) break;
      this.push({ type: 'platform', x: left + 0.775, y: top - 0.3, w: 1.55, h: 0.6, d: 3.4, color: this.nextColor() });
      this.x = left + 1.55;
      this.top = top;
      left += 1.4;
    }
    this.prev = this.last;
    this.last = { left: this.x - 1.55, right: this.x, top: this.top, w: 1.55 };
    this.plat(0, 4.5, 0);
  }

  ice(n, d = 0.3) {
    this.lastTag = 'ice';
    for (let i = 0; i < n; i++) {
      const w = lerp(8, 5, d) * (0.9 + 0.2 * this.rand());
      this.plat(i === 0 ? 1.2 : lerp(1.5, 2.8, d), w, 0, { type: 'ice' }, this.theme.iceColor || '#7dd3fc');
    }
    this.plat(lerp(1.4, 2.2, d), 4.5, 0); // solid ground after the ice
  }

  belts(n, d = 0.3) {
    this.lastTag = 'belts';
    for (let i = 0; i < n; i++) {
      const sign = d > 0.5 && i % 2 === 1 ? 1 : -1;
      this.plat(0.5, 7, 0, { type: 'conveyor', speed: sign * lerp(3.0, 4.6, d) }, '#475569');
    }
    this.plat(1.2, 4, 0);
  }

  crumble(n, d = 0.3) {
    this.lastTag = 'crumble';
    for (let i = 0; i < n; i++) {
      this.plat(lerp(1.9, 2.4, d), lerp(3.2, 2.6, d), i % 2 === 0 ? 0.4 : 0, { type: 'crumble' }, '#fb923c');
    }
    this.plat(2, 5, 0);
  }

  bricks(n, d = 0.3) {
    this.lastTag = 'bricks';
    for (let i = 0; i < n; i++) {
      const gapW = lerp(3.6, 4.6, d);
      const hw = gapW - 0.9;
      this.push({ type: 'hazard', x: this.x + gapW / 2, y: this.top - 0.1, w: hw, h: 0.8, d: 4 });
      this.plat(gapW, lerp(5, 4, d), 0);
    }
  }

  spin(count, d = 0.3) {
    this.lastTag = 'spin';
    const r = lerp(2.0, 2.4, d);
    const pitch = 2 * r + 2.0; // distance between bars: leaves a 2-unit safe island to wait on between them
    const w = 3 + pitch * (count - 1) + r + 0.6;
    const left = this.x + 2.0;
    const top = this.top;
    this.plat(2.0, w, 0);
    const speed = lerp(1.8, 2.6, d); // slower than the hand-built bars at low d: a crossing takes ~0.8 s
    for (let i = 0; i < count; i++) {
      // neighbouring bars start a third of a turn apart, so their danger windows never line up into a wall
      this.push({ type: 'spinner', x: left + 3 + pitch * i, y: top + 0.6, radius: r, speed: (i % 2 === 0 ? 1 : -1) * speed, phase: r2((i * Math.PI) / 3) });
    }
  }

  leap(d = 0.3) {
    this.lastTag = 'leap';
    this.plat(0, 3, 0, { type: 'speed' }, '#facc15'); // pad flush with the previous platform
    this.plat(lerp(10.6, 12.0, d), lerp(5, 4, d), 0.4);
  }

  bounce(d = 0.3) {
    this.lastTag = 'bounce';
    this.push({ type: 'bounce', x: this.x + 1.2, y: this.top - 0.25, w: 2.4, h: 0.5, d: 3.2, color: '#ec4899' });
    this.x += 2.4;
    this.plat(5.6, lerp(5, 4, d), lerp(5.2, 5.8, d));
  }

  movers(d = 0.3) {
    this.lastTag = 'movers';
    const E = this.x;
    this.push({
      type: 'moving',
      x: E + 7.5,
      y: this.top - 0.5,
      w: 3.5,
      h: 1,
      d: 3.6,
      moveX: r2(lerp(3, 3.4, d)),
      moveY: 0,
      speed: r2(lerp(1.4, 2.0, d)),
      color: '#f59e0b',
    });
    this.plat(15, lerp(5, 4, d), 0);
  }

  wall(kind = 'short') {
    this.lastTag = 'wall';
    const E = this.x;
    const T = this.top;
    const wallColor = this.theme.accent;
    if (kind === 'tall') {
      this.push({ type: 'walljump', x: E + 2.1, y: T + 5.5, w: 1.2, h: 12.5, d: 3.8, color: wallColor });
      this.push({ type: 'walljump', x: E + 7.4, y: T + 7.0, w: 1.2, h: 13.5, d: 3.8, color: wallColor });
      this.x = E;
      this.plat(8.85, 6.5, 12.8);
    } else {
      this.push({ type: 'walljump', x: E + 3.25, y: T + 2.7, w: 1.2, h: 7.5, d: 3.6, color: wallColor });
      this.push({ type: 'walljump', x: E + 8.25, y: T + 4.7, w: 1.2, h: 8.5, d: 3.6, color: wallColor });
      this.x = E;
      this.plat(9.5, 6.5, 8.0);
    }
  }

  ladder() {
    this.lastTag = 'ladder';
    // A deck with a ladder down into a hidden pocket (holds a clue); the main path continues over the top.
    this.plat(2.0, 6.5, 0);
    const E = this.x;
    const T = this.top;
    this.push({ type: 'ladder', x: E - 0.25, y: T - 5.3, w: 1.2, h: 9.5, d: 1.4, color: '#f59e0b' });
    this.push({ type: 'platform', x: E + 2.75, y: T - 9.6, w: 5.5, h: 1, d: 3.6, color: this.theme.accent });
    const n = this.clues.length + 1;
    const [title, desc] = this.clueText(n, 'ladder');
    this.clues.push({ id: `${this.levelId}-${n}`, x: r2(E + 3.75), y: r2(T - 8.2), title, desc });
    this.plat(3.0, 4.5, -0.1);
  }

  timed(n, d = 0.3) {
    this.lastTag = 'timed';
    const period = lerp(3.4, 3.0, d);
    for (let i = 0; i < n; i++) {
      this.plat(2.4, lerp(3.2, 2.8, d), i % 3 === 2 ? -0.4 : 0.4, { type: 'timed', period: r2(period), phase: r2((i * 1.15) % period) }, '#f97316');
    }
    this.plat(2.2, 5, 0);
  }

  djump(d = 0.3) {
    this.lastTag = 'djump';
    const gap = lerp(8.0, 9.6, d);
    this.push({ type: 'djump', x: this.x + gap / 2, y: this.top + 2.4 });
    this.plat(gap, 4, 0);
  }

  beam(n, d = 0.3) {
    this.lastTag = 'beam';
    for (let i = 0; i < n; i++) {
      this.plat(lerp(2.6, 3.4, d), lerp(2.2, 1.7, d), i % 2 === 0 ? 0.3 : -0.3);
    }
    this.plat(2.6, 4, 0);
  }

  down(n) {
    this.lastTag = 'down';
    for (let i = 0; i < n; i++) this.plat(this.between(2.4, 3.2), 4.2, -2.2);
  }

  sprint(n, d = 0.3) {
    this.lastTag = 'sprint';
    for (let i = 0; i < n; i++) this.plat(lerp(7.0, 8.6, d), 4, 0);
  }

  cp() {
    this.plat(2.0, 6, 0, {}, this.theme.checkpointColor || '#a855f7');
    this.push({ type: 'checkpoint', x: this.x - 3, y: this.top, id: ++this.cpCount });
  }

  finish() {
    this.plat(2.5, 9, 0, {}, this.theme.colors[0]);
    this.push({ type: 'finish', x: this.x - 3.5, y: this.top });
  }

  // ---------- clues ----------
  clueText(n, tag) {
    const titles = this.theme.clueTitles;
    return [titles[(n - 1) % titles.length], TIPS[tag] || TIPS.hops];
  }

  /** Place a clue in the arc of the last jump (or above the last platform when there was no real gap). */
  clue() {
    const { prev, last } = this;
    const gap = prev ? last.left - prev.right : 0;
    let x;
    let y;
    if (prev && gap >= 2.4 && gap <= 5.6) {
      x = (prev.right + last.left) / 2;
      y = Math.max(prev.top, last.top) + 2.8;
    } else {
      x = (last.left + last.right) / 2;
      y = last.top + (this.lastTag === 'spin' ? 3.2 : 1.5); // above the sweeper bars, not inside them
    }
    const n = this.clues.length + 1;
    const [title, desc] = this.clueText(n, this.lastTag);
    this.clues.push({ id: `${this.levelId}-${n}`, x: r2(x), y: r2(y), title, desc });
  }

  // ---------- running a script ----------
  /**
   * Script = whitespace separated tokens: "name" or "name:arg:arg", for example "hops:5:0.3 cp bounce:0.2 finish".
   * Numeric arguments become numbers; anything else stays a string (for example "wall:tall").
   */
  run(script) {
    for (const token of script.trim().split(/\s+/)) {
      const [name, ...raw] = token.split(':');
      const args = raw.map((a) => (/^-?[\d.]+$/.test(a) ? parseFloat(a) : a));
      if (typeof this[name] !== 'function') throw new Error(`unknown level segment "${name}" in "${token}"`);
      if (!['cp', 'clue', 'finish', 'down'].includes(name) && this.top > this.ceiling) {
        this.down(Math.ceil((this.top - this.ceiling) / 2.2)); // keep the climb bounded
      }
      const x0 = this.x;
      this[name](...args);
      this.segments.push({ token, from: r2(x0), to: r2(this.x) });
    }
    return this;
  }
}
