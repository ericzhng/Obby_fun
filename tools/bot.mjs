// Level-playing bot for the headless checker.
// Skills: edge/hazard jumps, air steering with a landing predictor, double jump,
// wall-jump climbing, ladder descent/ascent, and waiting for sweeper bars.
const WALK = 7;
const RUN = 12.2;
const GRAV = 32;
const JUMP = 14.5;
const HALF = 0.36;

const rand = (a, b) => a + Math.random() * (b - a);

export function newParams() {
  return {
    sprint: Math.random() < 0.5,
    edgeLead: rand(-0.1, 0.5),
    hazLead: rand(0.6, 2.6),
    delay: rand(0, 4),
    useDJ: Math.random() < 0.8,
    useLadder: Math.random() < 0.5,
  };
}

function groundTop(g, x, maxTop) {
  let best = -Infinity;
  for (const c of g.colliders) {
    if (!c.solid || c.type === 'hazard') continue;
    if (x > c.x - c.w / 2 && x < c.x + c.w / 2) {
      const top = c.y + c.h / 2;
      if (top <= maxTop && top > best) best = top;
    }
  }
  return best;
}

// Ballistic landing prediction. hold: -1/0/1 horizontal input, speed: target speed while held.
function predict(g, x, y, vx, vy, hold, speed) {
  const dt = 0.04;
  const tgt = hold * speed;
  for (let i = 0; i < 45; i++) {
    vx += (tgt - vx) * Math.min(1, 32 * dt);
    vy -= GRAV * dt;
    const nx = x + vx * dt;
    const ny = y + vy * dt;
    if (vy <= 0) {
      let best = null;
      for (const c of g.colliders) {
        if (!c.solid) continue;
        if (nx + 0.3 > c.x - c.w / 2 + 0.04 && nx - 0.3 < c.x + c.w / 2 - 0.04) {
          const top = c.y + c.h / 2;
          if (y >= top - 0.1 && ny <= top && (!best || top > best.top)) best = { c, top };
        }
      }
      if (best) return { kind: best.c.type === 'hazard' ? 'hazard' : 'ok', x: nx };
    }
    x = nx;
    y = ny;
    if (y < g.currentLevel.voidY) return { kind: 'void', x };
  }
  return { kind: 'void', x };
}

// The wall the bot should climb next (null if none).
function wallTarget(g, st) {
  let best = null;
  for (const c of g.colliders) {
    if (c.type !== 'walljump') continue;
    const top = c.y + c.h / 2;
    const bottom = c.y - c.h / 2;
    const left = c.x - c.w / 2;
    const right = c.x + c.w / 2;
    if (right < g.px - 0.2) continue; // already behind us
    const need = top - g.py;
    const locked = st.wall === c;
    if (need < 0.5) continue; // above the top: just walk over
    if (!locked && need < 1.2) continue; // low enough to jump onto
    if (bottom > g.py + 3.5) continue; // not reachable yet
    const d = left - g.px;
    if (d > 12) continue;
    if (!best || d < best.d) best = { c, d, left };
  }
  return best;
}

export function createBot() {
  const st = {
    p: newParams(),
    t: 0,
    maxX: -Infinity,
    lastProgress: 0,
    wall: null,
    ladder: null, // { L, mode: 'down' | 'up' }
    ladderDone: new Set(),
  };
  const stats = { wallKicks: 0, ladderDown: 0, ladderUp: 0 };

  function newLife() {
    st.p = newParams();
    st.t = 0;
    st.maxX = -Infinity;
    st.lastProgress = 0;
    st.wall = null;
    st.ladder = null;
    st.ladderDone = new Set();
  }

  function jump(g) {
    g.keys.Space = true;
    g.jumpBuffer = 0.15;
  }

  function setDir(g, dir) {
    g.keys.ArrowRight = dir > 0;
    g.keys.ArrowLeft = dir < 0;
  }

  // Ladders: climb down into pockets (optional), climb back up when stuck.
  function ladderControl(g) {
    const k = g.keys;
    const p = st.p;
    const stuck = st.t - st.lastProgress;

    if (!st.ladder && g.onGround && !g.onLadder) {
      for (const L of g.ladders) {
        if (st.ladderDone.has(L)) continue;
        const top = L.y + L.h / 2;
        const bottom = L.y - L.h / 2;
        if (p.useLadder && Math.abs(L.x - g.px) < 5 && g.px <= L.x + 0.5 && top <= g.py + 0.9 && top >= g.py - 0.9 && bottom < g.py - 3) {
          st.ladder = { L, mode: 'down', startY: g.py };
          break;
        }
        if (stuck > 12 && Math.abs(L.x - g.px) < 9 && bottom <= g.py + 1.0 && top > g.py + 3) {
          st.ladder = { L, mode: 'up' };
          break;
        }
      }
    }
    if (!st.ladder) return false;

    const { L, mode } = st.ladder;
    const top = L.y + L.h / 2;
    k.ArrowUp = false;
    k.ArrowDown = false;
    k.ArrowLeft = false;
    k.ArrowRight = false;
    g.sprinting = false;
    const dx = L.x - g.px;

    if (!g.onLadder) {
      if (st.ladder.entered) {
        // we left the ladder: finished once we are standing again
        if (g.onGround) {
          if (mode === 'down') {
            st.ladder = { L, mode: 'up' }; // visited the pocket: now climb back out
          } else {
            st.ladderDone.add(L);
            st.ladder = null;
          }
          st.lastProgress = st.t;
        } else if (mode === 'down') {
          setDir(g, 1);
        }
        return true;
      }
      if (Math.abs(dx) > (mode === 'up' ? 0.7 : 0.25)) {
        setDir(g, Math.sign(dx));
      } else {
        if (mode === 'down') k.ArrowDown = true;
        else k.ArrowUp = true;
      }
      if (st.t - (st.ladder.t0 ??= st.t) > 20) {
        st.ladder = null; // give up
      }
      return true;
    }

    if (!st.ladder.entered) stats[mode === 'down' ? 'ladderDown' : 'ladderUp']++;
    st.ladder.entered = true;
    if (mode === 'down') {
      const exitHere = g.py < st.ladder.startY - 1.5 && groundTop(g, L.x + 1.2, g.py + 0.4) >= g.py - 0.6;
      if (exitHere) setDir(g, 1);
      else k.ArrowDown = true;
    } else if (g.py < top + 0.3) {
      k.ArrowUp = true;
    }
    return true;
  }

  // Wait (outside the danger zone) for a safe moment to cross the next sweeper bar. Bars whose zones touch
  // are crossed as one group; bars with a safe island between them are crossed one at a time.
  function spinnerWait(g) {
    if (!g.onGround || st.t >= st.p.delay + 8) return false;
    const ahead = g.spinners.filter((sp) => sp.x + sp.radius > g.px).sort((p, q) => p.x - q.x);
    if (!ahead.length) return false;
    const group = [ahead[0]];
    for (let i = 1; i < ahead.length; i++) {
      const last = group[group.length - 1];
      if (ahead[i].x - ahead[i].radius - (last.x + last.radius) < 1.2) group.push(ahead[i]);
      else break;
    }
    // never stop while still inside a bar's reach (body is 0.36 wide): keep moving to the safe island first
    if (g.spinners.some((sp) => g.px + 0.45 > sp.x - sp.radius && g.px - 0.45 < sp.x + sp.radius)) return false;
    const zoneStart = group[0].x - group[0].radius - 0.5;
    const zoneEnd = group[group.length - 1].x + group[group.length - 1].radius + 0.5;
    if (g.px >= zoneStart || zoneStart - g.px > 2.5) return false;
    for (let tt = 0; tt < (zoneEnd - g.px) / 7 + 0.1; tt += 0.05) {
      const ppx = g.px + 7 * tt;
      for (const sp of group) {
        if (ppx < sp.x - sp.radius - 0.5 || ppx > sp.x + sp.radius + 0.5) continue;
        if (Math.abs(Math.sin(sp.angle + sp.speed * tt)) < 0.27) return true;
      }
    }
    return false;
  }

  function control(g, dt) {
    const k = g.keys;
    const p = st.p;
    st.t += dt;
    if (g.px > st.maxX + 0.5) {
      st.maxX = g.px;
      st.lastProgress = st.t;
    }
    if (st.t - st.lastProgress > 40 && !g.dead) {
      g.respawn(false); // hopelessly stuck: give up this life
      return;
    }
    if (k.Space && g.vy < 0) g.releaseKey('Space');
    k.ArrowUp = false;
    k.ArrowDown = false;

    if (st.t < p.delay) {
      setDir(g, 0);
      return;
    }
    if (ladderControl(g)) return;
    if (g.onGround) st.wall = null;

    if (spinnerWait(g)) {
      setDir(g, 0);
      return;
    }

    setDir(g, 1);
    const speed = g.boostTimer > 0 ? RUN * 1.35 : p.sprint ? RUN : WALK;
    if (p.sprint) {
      g.sprinting = true;
      g.sprintDir = 1;
    }

    const front = g.px + HALF;
    const W = wallTarget(g, st);

    // ---- airborne ----
    if (!g.onGround) {
      // Only commit to a wall once it is close (or we are already climbing it); a far-off wall
      // must not cancel a sprint jump.
      if (W && (st.wall === W.c || W.left - g.px < 4.5)) {
        st.wall = W.c;
        const dir = Math.sign(W.c.x - g.px) || 1;
        g.sprinting = false;
        setDir(g, dir);
        if (g.wallSlideDir !== 0 && g.vy < 1.5 && g.jumpBuffer <= 0) {
          stats.wallKicks++;
          jump(g);
        }
        return;
      }
      const hold = predict(g, g.px, g.py, g.vx, g.vy, 1, speed);
      if (hold.kind === 'ok') return; // keep holding right
      if (p.useDJ && g.airJumps > 0 && g.vy < 0) {
        jump(g);
        return;
      }
      const release = predict(g, g.px, g.py, g.vx, g.vy, 0, speed);
      if (release.kind === 'ok') setDir(g, 0);
      return;
    }

    // ---- on the ground ----
    if (g.jumpBuffer > 0) return;
    if (W && W.left - front < 3.0 && W.c.y + W.c.h / 2 - g.py > 1.2) {
      st.wall = W.c;
      g.sprinting = false;
      jump(g);
      return;
    }

    let doJump = groundTop(g, front + p.edgeLead, g.py + 0.6) < g.py - 0.6;
    for (const c of g.colliders) {
      if (!c.solid || c.type === 'walljump') continue;
      const gap = c.x - c.w / 2 - front;
      if (gap < 0 || gap > p.hazLead + 0.4) continue;
      if (c.type === 'hazard' && gap < p.hazLead) doJump = true;
      if (c.type !== 'hazard' && c.y - c.h / 2 < g.py + 1 && c.y + c.h / 2 > g.py + 0.6 && gap < 0.9) doJump = true;
    }
    if (doJump) jump(g);
  }

  return { control, newLife, state: st, stats };
}
