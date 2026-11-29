// Water and milk.
//  - The water vat (its own room) feeds a fire hose on the wall of every one of our rooms. Grab one
//    (E), hold the mouse to spray: it knocks fires out fast, shoves boarders back, washes spilt milk
//    away, and kicks back hard. It drains the vat; ports sell more, but only up to two-thirds full.
//  - Milkshake monsters tip over and slosh ice cream everywhere: it puts fires out, hurts whoever
//    stands in it, and evaporates after a while.
import { T, TILE, WATER, MILK } from './data.js';
import { damage, moveActor, gainXp } from './combat.js';
import { dist, dist2, uid } from './util.js';

// ---------------------------------------------------------------------------
// the vat
export const waterMax = (s) => WATER.base + WATER.perVat * (s.up?.vat || 0);
export const hoseFlow = (s) => WATER.flow + WATER.flowPer * (s.up?.pump || 0);
export const hoseRange = (s) => WATER.range + WATER.rangePer * (s.up?.pump || 0);
/** Is there pressure in the hoses (we have a working vat room with water in it)? */
export function hosePressure(g) {
  const vat = g.rooms.find((r) => r.owner === 'us' && r.type === 'vat' && !r.gone);
  return !!vat && vat.sys.hp > 0 && (g.ship.water || 0) > 0;
}

/**
 * Where the hose reel hangs in a room: on the back (top) wall, toward the right, on a stretch of
 * plain wall (not a door, not next to one). Returns a pixel point just inside the wall, or null.
 */
export function placeHose(grid, room) {
  if (room.type === 'corridor' || room.w < 4) return null;
  const y = room.y0;
  for (let x = room.x0 + room.w - 2; x >= room.x0 + 3; x--) {
    const ok = [x - 1, x, x + 1].every((xx) => grid.get(xx, y) === T.WALL || grid.get(xx, y) === T.HULL);
    if (ok && grid.get(x, y + 1) === T.FLOOR) return { x: (x + 0.5) * TILE, y: (y + 1) * TILE + 5 };
  }
  // (no room on the back wall: the side walls)
  for (const [wx, side] of [[room.x0 + room.w, -1], [room.x0, 1]]) for (let yy = room.y0 + room.h - 2; yy >= room.y0 + 2; yy--) {
    const ok = [yy - 1, yy, yy + 1].every((y2) => grid.get(wx, y2) === T.WALL || grid.get(wx, y2) === T.HULL);
    if (ok && grid.get(wx + side, yy) === T.FLOOR) return { x: (wx + (side > 0 ? 1 : 0)) * TILE + 5 * side, y: (yy + 0.5) * TILE, side };
  }
  return null;
}

/** Grab (or hang back up) the hose in this room. */
export function toggleHose(g, c, room) {
  if (c.hose != null) { dropHose(g, c); return; }
  const ri = g.rooms.indexOf(room);
  if (ri < 0 || !room.hose) return;
  const other = g.crew.find((o) => o.hose === ri && o !== c);
  if (other) { g.fx({ t: 'text', x: c.x, y: c.y - 20, text: `${other.name} has it`, color: '#ccc' }); return; }
  c.hose = ri;
  g.fx({ t: 'text', x: c.x, y: c.y - 20, text: hosePressure(g) ? 'fire hose! (hold the mouse to spray)' : 'no water in the vat!', color: '#80c8ff' });
  g.fx({ t: 'hosegrab', crew: c.id });
}
export function dropHose(g, c) {
  if (c.hose == null) return;
  c.hose = null; c.hosing = 0;
  g.fx({ t: 'hosedrop', crew: c.id });
}

/** Holding the hose: spray where you aim (instead of your weapon). */
export function hoseTick(g, c, inp, dt) {
  const room = g.rooms[c.hose];
  if (!room || room.gone || !room.hose || !c.alive || room.owner !== 'us') { dropHose(g, c); return; }
  // the hose only reaches so far: walk past that and it pulls you up short
  const a0 = room.hose, d0 = dist(c, a0);
  if (d0 > WATER.hoseLen) {
    const k = (d0 - WATER.hoseLen) / d0;
    moveActor(g, c, (a0.x - c.x) * k, (a0.y - c.y) * k);
    if (dist(c, a0) > WATER.hoseLen + 40) { dropHose(g, c); g.fx({ t: 'text', x: c.x, y: c.y - 20, text: 'the hose snaps back to its reel', color: '#ccc' }); return; }
  }
  if (c.hosing > 0) c.hosing -= dt;
  if (!inp.fire) return;
  const s = g.ship;
  if (!hosePressure(g)) {
    if (g.rng.chance(dt * 2)) g.fx({ t: 'text', x: c.x, y: c.y - 20, text: (s.water || 0) <= 0 ? 'the vat is dry!' : 'the vat is broken!', color: '#ccc' });
    c.hosing = 0; return;
  }
  s.water = Math.max(0, s.water - hoseFlow(s) * dt);
  const a = c.facing, R = hoseRange(s);
  // the stream stops at the first wall
  let reach = R;
  for (let d = 16; d <= R; d += 12) { const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d; if (g.grid.blocksShot(Math.floor(x / TILE), Math.floor(y / TILE), g.doors)) { reach = d; break; } }
  c.hosing = 0.15; c.hoseA = a; c.hoseR = reach;
  const inStream = (o, pad = 0) => {
    const dx = o.x - c.x, dy = o.y - c.y, along = dx * Math.cos(a) + dy * Math.sin(a);
    if (along < 0 || along > reach + pad) return false;
    const across = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a));
    return across < 14 + along * 0.22 + pad;     // the spray fans out a bit
  };
  // fires go out, milk washes away
  let doused = 0;
  for (const o of g.objs) {
    if (o.kind === 'fire' && inStream(o, 10)) { o.f -= WATER.douse * dt; if (o.f <= 0) { o.dead = true; doused++; } }
    else if (o.kind === 'milk' && inStream(o, o.r * 0.5)) o.t += dt * 6;
  }
  if (doused) {
    g.objs = g.objs.filter((o) => !(o.kind === 'fire' && o.dead));
    g.fx({ t: 'text', x: c.x + Math.cos(a) * reach * 0.7, y: c.y + Math.sin(a) * reach * 0.7 - 10, text: doused > 1 ? `${doused} out!` : 'out!', color: '#a0e0ff' });
    gainXp(g, c, 2 * doused);
  }
  // it shoves boarders back
  for (const m of g.mobs) if (m.alive && m.team !== 'crew' && !m.boss && inStream(m, m.r)) {
    const push = 520 * dt * 10 / Math.max(1, m.r / 12);
    m.kx = (m.kx || 0) + Math.cos(a) * push * dt * 3; m.ky = (m.ky || 0) + Math.sin(a) * push * dt * 3;
    if (m.burning) m.burning = 0;
  }
  // and kicks back (it's a firehose)
  const kick = WATER.kick + WATER.kickPer * (s.up?.pump || 0);
  moveActor(g, c, -Math.cos(a) * kick * dt, -Math.sin(a) * kick * dt);
}

// ---------------------------------------------------------------------------
// spilt milk
const MILK_MAX = 70;
export function spillMilk(g, x, y, r = MILK.r) {
  const pools = g.objs.filter((o) => o.kind === 'milk');
  for (const o of pools) if (dist2(o, { x, y }) < (o.r * 0.5) ** 2) { o.t = Math.max(0, o.t - 4); o.r = Math.min(58, o.r + 3); return o; }
  if (pools.length >= MILK_MAX) { const old = pools[0]; old.x = x; old.y = y; old.t = 0; old.r = r; return old; }
  const o = { id: uid(), kind: 'milk', x, y, r, t: 0, life: MILK.life * (0.8 + g.rng() * 0.4), seed: g.rng.int(0, 999) };
  g.objs.push(o);
  return o;
}
/** How big a puddle is right now (it shrinks as it dries). */
export const milkR = (o) => o.r * (0.35 + 0.65 * Math.max(0, 1 - o.t / o.life));

export function updateMilk(g, dt) {
  const pools = g.objs.filter((o) => o.kind === 'milk');
  if (!pools.length) return;
  let gone = false;
  const dps = MILK.dps * (1 + 0.25 * g.tier);
  for (const o of pools) {
    o.t += dt;
    if (o.t >= o.life) { o.dead = true; gone = true; continue; }
    const r = milkR(o), r2 = r * r;
    // ice cream puts fires out
    for (const f of g.objs) if (f.kind === 'fire' && !f.dead && dist2(f, o) < r2) { f.dead = true; gone = true; g.fx({ t: 'hiss', x: f.x, y: f.y }); }
    // and it's freezing, sticky and sour: standing in it hurts
    for (const c of g.crew) if (c.alive && !c.invuln && !c.phased && dist2(c, o) < r2) {
      damage(g, c, dps * dt, { team: 'enemy', kind: 'milk' });
      c.slowT = Math.max(c.slowT || 0, 0.2);
      c.milkyT = 0.3;
    }
  }
  if (gone) g.objs = g.objs.filter((o) => !((o.kind === 'milk' || o.kind === 'fire') && o.dead));
}
