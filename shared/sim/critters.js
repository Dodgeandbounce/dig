// Random-event critters that come in through the hull:
//  - RABBITS: tumbling balls of fur that ricochet off every wall, nipping whoever they bounce into
//  - KILLER KOALAS: drag themselves at whatever's nearest (a wall, one of us, a station) and cling on, chewing
//  - SUICIDE LIZARDS: dynamite strapped on, they run at a wall, a station or a crowd, scream, charge and blow up
import { TILE, T } from './data.js';
import { inMap } from './grid.js';
import { moveActor, damage, damageSystem, explode, hitTile, hostiles, ignite } from './combat.js';
import { norm, dist, angTo } from './util.js';

export const LIZARD_LINES = ['AAAAAAAAAH!', 'FOR THE SWAMP!', 'TELL MY EGGS I LOVED THEM!', 'NO REGRETS!', 'LIGHT ME UP!', 'HERE I GOOOO!'];

/** A lizard's dynamite: bigger and deadlier the deeper we are (and some are just bigger). */
export function armLizard(g, m) {
  const big = g.rng.chance(0.15 + 0.08 * g.tier) ? 1.6 : 1;
  m.blast = { r: (64 + 14 * g.tier) * big, dmg: (34 + 16 * g.tier) * big, fire: 0.3 + 0.1 * Math.min(4, g.tier) };
  if (big > 1) { m.r *= 1.3; m.hp = m.maxHp = m.maxHp * 1.5; }
}

// ---- rabbits: they never stop moving
export function rabbitTick(g, m, dt, spd) {
  if (!m.roll) { const a = g.rng() * Math.PI * 2; m.roll = { x: Math.cos(a), y: Math.sin(a) }; }
  const x0 = m.x, y0 = m.y;
  m.hop = (m.hop || 0) + dt * 14;
  moveActor(g, m, m.roll.x * spd * dt, m.roll.y * spd * dt);
  m.facing = Math.atan2(m.roll.y, m.roll.x);
  if (Math.abs(m.x - x0) + Math.abs(m.y - y0) < spd * dt * 0.3) {
    // boing: off the wall at a new angle (half the time, at somebody)
    const t = g.rng.chance(0.5) && nearest(g, m, hostiles(g, 'wild'), 500);
    const a = t ? angTo(m, t) + g.rng.range(-0.4, 0.4) : g.rng() * Math.PI * 2;
    m.roll = { x: Math.cos(a), y: Math.sin(a) };
    g.fx({ t: 'boing', x: m.x, y: m.y });
  }
  for (const c of hostiles(g, 'wild')) if (c.alive && dist(c, m) < m.r + c.r && m.atkT <= 0) {
    m.atkT = 0.5;
    damage(g, c, 7 * m.dmgMul, { owner: m, team: 'wild', kind: 'bite' });
    const n = norm(c.x - m.x, c.y - m.y); c.kx = (c.kx || 0) + n.x * 180; c.ky = (c.ky || 0) + n.y * 180;
    m.roll = { x: -n.x, y: -n.y };   // (and bounces off them too)
  }
}

// ---- koalas: slow, determined, and they do not let go
export function koalaTick(g, m, dt, spd) {
  const C = m.cling;
  if (C) { // hanging on to something, chewing
    C.t -= dt;
    if (C.crew) {
      const c = g.crew.find((x) => x.id === C.crew) || g.mobs.find((x) => x.id === C.crew);
      if (!c || !c.alive || C.t <= 0) { m.cling = null; m.atkT = 1.5; return; }
      m.x = c.x - Math.cos(c.facing || 0) * (c.r + 2); m.y = c.y - Math.sin(c.facing || 0) * (c.r + 2);
      c.slowT = Math.max(c.slowT || 0, 0.3);
      if (m.atkT <= 0) { m.atkT = 0.7; damage(g, c, 6 * m.dmgMul, { owner: m, team: 'wild', kind: 'claw' }); }
    } else if (C.room != null) {
      const r = g.rooms[C.room];
      if (!r || !r.sys || r.sys.hp <= 0 || C.t <= 0) { m.cling = null; return; }
      if (m.atkT <= 0) { m.atkT = 0.6; damageSystem(g, r, 3 * m.dmgMul); g.fx({ t: 'spark', x: r.station.x, y: r.station.y }); }
    } else if (C.tile) {
      if (g.grid.get(C.tile.x, C.tile.y) !== C.tile.type || C.t <= 0) { m.cling = null; return; }
      if (m.atkT <= 0) { m.atkT = 0.8; hitTile(g, C.tile.x, C.tile.y, 9 * m.dmgMul, { hull: true }); g.fx({ t: 'claw', x: m.x, y: m.y }); }
    }
    return;
  }
  // pick something to drag ourselves at: the nearest of one of us, a working station, or the hull
  m.pickT = (m.pickT || 0) - dt;
  if (m.pickT <= 0 || !m.goal) {
    m.pickT = 3;
    const people = hostiles(g, 'wild').filter((c) => c.alive).map((c) => ({ x: c.x, y: c.y, crew: c.id }));
    const stations = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.sys && r.sys.hp > 0).map((r) => ({ x: r.station.x, y: r.station.y, room: g.rooms.indexOf(r) }));
    m.goal = nearest(g, m, [...people, ...stations], 900);
  }
  const goal = m.goal;
  if (goal && dist(m, goal) < m.r + 16) {
    m.cling = goal.crew != null ? { crew: goal.crew, t: 6 } : { room: goal.room, t: 10 };
    g.fx({ t: 'text', x: m.x, y: m.y - 22, text: 'CLING!', color: '#c0c0c0' });
    m.goal = null; return;
  }
  const x0 = m.x, y0 = m.y;
  const n = goal ? norm(goal.x - m.x, goal.y - m.y) : { x: Math.cos(m.id), y: Math.sin(m.id) };
  m.drag = (m.drag || 0) + dt * 5;
  const lurch = 0.45 + 0.55 * Math.max(0, Math.sin(m.drag));   // (dragging itself along in heaves)
  moveActor(g, m, n.x * spd * lurch * dt, n.y * spd * lurch * dt);
  m.facing = Math.atan2(n.y, n.x);
  // walked into a wall on the way? that'll do: hug it and claw at it
  if (Math.abs(m.x - x0) + Math.abs(m.y - y0) < spd * lurch * dt * 0.25) {
    const tx = Math.floor((m.x + n.x * (m.r + 6)) / TILE), ty = Math.floor((m.y + n.y * (m.r + 6)) / TILE);
    const tt = inMap(tx, ty) ? g.grid.get(tx, ty) : null;
    if (tt === T.WALL || tt === T.HULL || tt === T.DOOR) m.cling = { tile: { x: tx, y: ty, type: tt }, t: 5 };
  }
}

// ---- lizards: run at it, scream, charge, BOOM
export function lizardTick(g, m, dt, spd) {
  if (!m.blast) armLizard(g, m);
  if (m.fuse != null) {
    m.fuse -= dt;
    if (m.charge) moveActor(g, m, m.charge.x * spd * 2.2 * dt, m.charge.y * spd * 2.2 * dt);
    if (m.fuse <= 0) return lizardBoom(g, m);
    return;
  }
  // the target: one of us, a boarder, a working station, or just a wall
  m.pickT = (m.pickT || 0) - dt;
  if (m.pickT <= 0 || !m.goal) {
    m.pickT = 2;
    const live = [...hostiles(g, 'wild'), ...g.mobs.filter((x) => x.alive && x.team === 'enemy' && !x.wild)].map((c) => ({ x: c.x, y: c.y }));
    const stations = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.sys && r.sys.hp > 0).map((r) => ({ x: r.station.x, y: r.station.y }));
    m.goal = nearest(g, m, [...live, ...stations], 1200);
  }
  const goal = m.goal;
  const x0 = m.x, y0 = m.y;
  if (goal) {
    const n = norm(goal.x - m.x, goal.y - m.y);
    if (dist(m, goal) < 70 + m.r) return lightFuse(g, m, n);
    moveActor(g, m, n.x * spd * dt, n.y * spd * dt); m.facing = Math.atan2(n.y, n.x);
    // stopped dead against a wall: good enough
    if (Math.abs(m.x - x0) + Math.abs(m.y - y0) < spd * dt * 0.2) { m.wallT = (m.wallT || 0) + dt; if (m.wallT > 1.2) lightFuse(g, m, n); } else m.wallT = 0;
  }
}
function lightFuse(g, m, n) {
  m.fuse = 0.9; m.charge = { x: n.x, y: n.y };
  g.fx({ t: 'say', id: m.id, text: g.rng.pick(LIZARD_LINES) });
  g.fx({ t: 'fuse', x: m.x, y: m.y });
}
function lizardBoom(g, m) {
  const B = m.blast;
  m.alive = false; m.hp = 0; m.boomed = true;
  explode(g, m.x, m.y, B.r, B.dmg, 'wild', m, { kind: 'dynamite', hull: true, wallDmg: B.dmg * 1.4 });
  // it hurts the boarders too (it isn't picky)
  for (const e of g.mobs) if (e.alive && e.team === 'enemy' && !e.wild && dist(e, m) < B.r + e.r) damage(g, e, B.dmg * 0.7, { owner: m, team: 'wild', kind: 'boom' });
  if (g.rng.chance(B.fire)) { const cx = Math.floor(m.x / TILE), cy = Math.floor(m.y / TILE); for (let k = 0; k < 3; k++) ignite(g, cx + g.rng.int(-1, 1), cy + g.rng.int(-1, 1), 0.4); }
}

function nearest(g, m, list, maxD) {
  let best = null, bd = maxD * maxD;
  for (const p of list) { const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}
