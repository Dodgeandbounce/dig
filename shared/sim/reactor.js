// Every enemy ship runs on a big REACTOR CORE (about half a room, in its engine room). While their hull holds,
// it's out of reach. Knock the hull down and the ship is crippled (guns dead, no more boarders) and the core
// is exposed: blow it and the ship has 10-30 seconds (bigger ships, longer) before it goes up. Anyone of ours
// still aboard when it does gets FLUNG back across to our ship, tumbling end over end, landing on fire in a
// random room (half their health gone; already under half, they land as a pile of burning bones).
import { TILE } from './data.js';
import { roomCenter, roomPoint, rw, rh } from './grid.js';

/** What a ship runs on: anything that means great power. */
export const CORE_KINDS = ['crystal', 'nuke', 'tar', 'slime', 'lightbox', 'ark'];
import { damage, downCrew, ignite, dropPickup } from './combat.js';
import { clamp, uid } from './util.js';

/** What anyone says, landing from a reactor blast as a pile of burning bones. */
export const BONES_LINES = ['...ow.', '*rattle*', 'I can see my own ribs!', 'Not again.'];

/** Put a reactor in a ship that just docked (fighting ships only). */
export function addReactor(g, es, rooms) {
  const ti = g.roster.findIndex((x) => x.event === 'reactor');
  if (ti < 0 || !rooms.length) return;
  const room = rooms.find((r) => r.type === 'engine' && !r.thin) || rooms.find((r) => r.type === 'power' && !r.thin) || rooms.find((r) => !r.thin && r.type !== 'bridge') || rooms[0];
  const c = roomCenter(room);
  const m = g.spawnMob(ti, c.x, c.y, { defender: true, esId: es.id, markable: false });
  if (!m) return;
  m.reactorFor = es.id; m.invuln = true; m.speed = 0; m.r = 34; m.team = 'core';   // (nobody fights it, and it doesn't keep a fight going)
  // huge: half the room wide, and taller than the ship (through a hole in the floor and out of the ceiling)
  m.coreKind = g.rng.pick(CORE_KINDS); m.coreW = Math.round(rw(room) * TILE * 0.5); m.coreH = Math.round(rh(room) * TILE * 1.9);
  m.dormant = !!(es.friendly || es.kind === 'party' || es.kind === 'derelict');   // (friends' and dead ships' cores never blow)
  m.hp = m.maxHp = Math.round((320 + 160 * g.tier) * (es.armor || 1));
  es.reactor = m.id;
}

/** Their hull is gone: the ship is crippled and its core is exposed. */
export function crippleShip(g, es) {
  if (es.crippled) return true;
  const m = g.mobs.find((x) => x.alive && x.reactorFor === es.id);
  if (!m || m.dormant) return false;   // (no core, or it's already gone: the ship just breaks up)
  es.crippled = true; es.hull = 0; es.bubble = 0;
  // the core can't be touched while the ship holds together. Once the ship is destroyed, it goes critical.
  m.overload = true;
  g.log('alert', `☢ ${es.name} is destroyed, and its POWER CORE is going critical!`);
  g.fx({ t: 'text', x: m.x, y: m.y - 50, text: '☢ CRITICAL', color: '#ff8060' });
  reactorDown(g, m);
  return true;
}

/** Our guns and missiles on a crippled ship: some of it gets through to the core. */
export function hitReactor(g, es, amt) {
  const m = g.mobs.find((x) => x.alive && x.reactorFor === es.id);
  if (m && !m.invuln) damage(g, m, amt, { team: 'crew', kind: 'boom' });
}

/** The core blew: the countdown starts (10 seconds on a small ship, up to 30 on a big one). */
export function reactorDown(g, m) {
  const es = g.enemyShips.find((s) => s.id === m.reactorFor);
  if (!es || es.coreT != null) return;
  es.coreMax = es.coreT = Math.round(clamp(10 + (es.rooms.length - 3) * 2.5, 10, 30));
  g.log('alert', `☢☢ ${es.name}'s REACTOR IS BREACHED! It blows in ${es.coreT} seconds. GET OFF THAT SHIP!`);
  g.fx({ t: 'reactorbreach', x: m.x, y: m.y, t2: es.coreT });
  g.fx({ t: 'boom', x: m.x, y: m.y, r: 60 });
  // the wreck of it stays, overloading, getting angrier as the seconds run out
  if (!m.alive) g.objs.push({ id: uid(), kind: 'corewreck', x: m.x, y: m.y, esId: es.id, owner: 'them' });
}

/** Ticking down (called every frame for every ship). */
export function reactorTick(g, es, dt) {
  if (es.coreT == null || es.gone) return;
  const before = Math.ceil(es.coreT);
  es.coreT -= dt;
  if (Math.ceil(es.coreT) !== before && es.coreT > 0 && (es.coreT < 6 || before % 5 === 0)) g.fx({ t: 'alarm' });
  if (es.coreT > 0) return;
  es.coreT = null;
  // everyone of ours still aboard: FLUNG home
  for (const c of g.crew) if (c.alive && !c.fling && g.onEnemyShip(es, c)) flingHome(g, c);
  for (const m of g.mobs) if (m.alive && (m.team === 'enemy' || m.reactorFor === es.id) && !m.hoarder && g.onEnemyShip(es, m)) { m.alive = false; m.hp = 0; }
  es.done = false;   // (so it can be destroyed: the big one)
  g.destroyEnemyShip(es, { reactor: true });
}

/** Up and over: a tumbling arc from where they are to a random room of ours. */
export function flingHome(g, c) {
  const rooms = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.type !== 'corridor');
  const r = g.rng.pick(rooms.length ? rooms : g.rooms.filter((x) => x.owner === 'us'));
  if (!r) return;
  const to = roomPoint(r, g.rng);
  c.fling = { x0: c.x, y0: c.y, x1: to.x, y1: to.y, t: 0, dur: 1.6, spin: g.rng.chance(0.5) ? 1 : -1, hp0: c.hp };
  c.riding = null; c.hose = null; c.hosing = 0; c.atHelm = false;
  g.fx({ t: 'fling', id: c.id, x: c.x, y: c.y });
  g.log('alert', `💥 ${c.name} is FLUNG across by the blast!`);
}
/** In the air: no controls, just a lot of spinning. Then the landing. */
export function flingTick(g, c, dt) {
  const F = c.fling;
  F.t += dt;
  const k = Math.min(1, F.t / F.dur);
  c.x = F.x0 + (F.x1 - F.x0) * k; c.y = F.y0 + (F.y1 - F.y0) * k;
  c.facing = (c.facing || 0) + F.spin * dt * 14;
  c.moving = false;
  if (k < 1) return;
  c.fling = null;
  // the landing: on fire, the floor round them too
  const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE);
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (g.rng.chance(dx || dy ? 0.5 : 1)) ignite(g, tx + dx, ty + dy, 0.35);
  g.fx({ t: 'boom', x: c.x, y: c.y, r: 30 });
  g.fx({ t: 'crashland', id: c.id, x: c.x, y: c.y });
  if (c.hp < c.maxHp / 2) {
    // already under half: they arrive as a pile of burning bones (and get back up like anyone else)
    c.bones = true;
    downCrew(g, c, g.rng.pick(BONES_LINES));
    return;
  }
  c.hp -= c.maxHp / 2;
  c.burnT = 4;
  g.fx({ t: 'text', x: c.x, y: c.y - 28, text: '🔥 ON FIRE', color: '#ff9040' });
}
/** On fire after a landing: a little damage every second until it's out. */
export function burnTick(g, c, dt) {
  c.burnT -= dt;
  c.hp -= 3 * dt;
  if (c.hp <= 0) { c.hp = 0; downCrew(g, c); }
}

/** A ship blowing apart throws chunks of itself across: some land in our ship (pick them up for scrap). */
export function throwChunks(g, es) {
  const R = es.rect; if (!R) return;
  const ours = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  const n = clamp(4 + es.rooms.length, 6, 16);
  for (let k = 0; k < n; k++) {
    const from = { x: (R.x0 + g.rng() * R.w) * TILE, y: (R.y0 + g.rng() * R.h) * TILE };
    const lands = ours.length && g.rng.chance(0.55);
    const to = lands ? roomPoint(g.rng.pick(ours), g.rng) : { x: from.x + g.rng.range(-600, 600), y: from.y + g.rng.range(-400, 400) };
    g.objs.push({ id: uid(), kind: 'chunk', x: from.x, y: from.y, x0: from.x, y0: from.y, x1: to.x, y1: to.y, t: 0, dur: g.rng.range(0.9, 1.7), spin: g.rng.range(-12, 12), size: g.rng.range(8, 18), lands, scrap: 3 + g.tier * 2 });
  }
}
/** Chunks in flight (called from the objects update). Returns true when this one should go. */
export function chunkTick(g, o, dt) {
  o.t += dt;
  const k = Math.min(1, o.t / o.dur);
  o.x = o.x0 + (o.x1 - o.x0) * k; o.y = o.y0 + (o.y1 - o.y0) * k;
  if (k < 1) return false;
  if (o.lands) { dropPickup(g, o.x, o.y, 'chunk', o.scrap); g.fx({ t: 'clang', x: o.x, y: o.y }); }
  return true;
}
