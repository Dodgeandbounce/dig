// The sneaky ones on their ships: an enemy CHAMELEON crawls through the vents and comes out behind one of us;
// an enemy AGENT puts on one of our uniforms, walks in like they belong, and sabotages a station.
import { TILE, CLASSES } from './data.js';
import { damage, damageSystem, roomAt, unstick, nearestHostile, moveActor } from './combat.js';
import { dist, angTo } from './util.js';


/** Make sure there are vents to crawl through (on both ships) once a chameleon of theirs is aboard. */
export function ventsFor(g, es) {
  const ours = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  const theirs = es.rooms.map((i) => g.rooms[i]).filter(Boolean);
  const has = (r) => g.objs.some((o) => o.kind === 'vent' && o.x === (r.x0 + 1.5) * TILE && o.y === (r.y0 + 1.5) * TILE);
  g.addVents(ours.filter((r) => !has(r)), 'us');
  g.addVents(theirs.filter((r) => !has(r)), 'them');
}

/** Their officers' special moves. Returns true if it used this tick. */
export function officerTick(g, m, dt, spd) {
  if (m.team !== 'enemy') return false;
  if (m.officer === 'chameleon') return chameleonTick(g, m, dt);
  if (m.officer === 'agent') return agentTick(g, m, dt);
  return false;
}

// ---- the chameleon: into a vent, out of another one behind somebody, and a knife in the back
function chameleonTick(g, m, dt) {
  m.ventT = (m.ventT ?? 3 + g.rng() * 4) - dt;
  if (m.cloaked) {
    m.cloakT = (m.cloakT || 0) - dt;
    const t = m.stalk && g.crew.find((c) => c.id === m.stalk && c.alive);
    if (t && dist(m, t) < t.r + m.r + 8 && m.atkT <= 0) {
      // out of nowhere: a stab in the back (triple damage), then it's seen
      m.cloaked = false; m.atkT = 1.2; m.facing = angTo(m, t);
      damage(g, t, 3 * 14 * (m.dmgMul || 1), { owner: m.id, kind: 'stab' });
      g.fx({ t: 'backstab', x: t.x, y: t.y });
      g.fx({ t: 'text', x: t.x, y: t.y - 26, text: 'BACKSTAB!', color: '#ff6060' });
      g.log('alert', `🦎 Their chameleon came out of the vents behind ${t.name}!`);
      return true;
    }
    if (t) { // creep up on them
      const n = { x: t.x - Math.cos(t.facing || 0) * 20 - m.x, y: t.y - Math.sin(t.facing || 0) * 20 - m.y }, d = Math.hypot(n.x, n.y) || 1;
      moveActor(g, m, n.x / d * m.speed * 0.9 * dt, n.y / d * m.speed * 0.9 * dt); m.facing = angTo(m, t);
      if (m.cloakT <= 0) m.cloaked = false;
      return true;
    }
    m.cloaked = false;
  }
  if (m.ventT > 0 || (m.target && dist(m, m.target) < 60)) return false;
  m.ventT = 9 + g.rng() * 8;
  // somebody on our ship (one on their own is best), and the vent closest to them
  const crew = g.crew.filter((c) => c.alive && !c.phased && g.rooms[roomAt(g, c)]?.owner === 'us');
  if (!crew.length) return false;
  const alone = crew.filter((c) => !crew.some((o) => o !== c && dist(o, c) < 160));
  const t = g.rng.pick(alone.length ? alone : crew);
  const vents = g.objs.filter((o) => o.kind === 'vent' && !o.broken);
  const near = (p, list) => list.reduce((b, o) => (!b || dist(o, p) < dist(b, p) ? o : b), null);
  const from = near(m, vents), to = near(t, vents.filter((o) => o !== from));
  if (!from || !to) return false;
  g.fx({ t: 'vent', x: from.x, y: from.y, x2: to.x, y2: to.y });
  m.x = to.x; m.y = to.y + 18; unstick(g, m);
  m.cloaked = true; m.cloakT = 6; m.stalk = t.id; m.target = null;
  return true;
}

// ---- the agent: one of our uniforms, a walk to a station, a bomb in the works, then the gun comes out
function agentTick(g, m, dt) {
  m.disguiseT = (m.disguiseT ?? 2) - dt;
  if (!m.disguised && m.disguiseT <= 0 && !(m.target && dist(m, m.target) < 140)) {
    const crew = g.crew.filter((c) => c.alive);
    if (!crew.length) return false;
    const as = g.rng.pick(crew);
    m.disguised = { cls: as.cls, name: as.name };
    m.sabotaged = false; m.target = null;
    g.fx({ t: 'poof', x: m.x, y: m.y });
    return true;
  }
  if (!m.disguised) return false;
  // the dog smells a rat
  const dog = g.crew.find((c) => c.alive && c.cls === 'dog' && dist(c, m) < 160);
  if (dog) { reveal(g, m, `🐕 ${dog.name} sniffs out a fake ${CLASSES[m.disguised.cls]?.name}! It's THEIR AGENT!`); return false; }
  // nobody shoots at one of their own: it walks the boarders' route to our stations, and the first one it
  // reaches with a working system in it, it wrecks
  m.target = null; m.retarget = 1;
  const room = g.rooms[roomAt(g, m)];
  if (room && room.owner === 'us' && room.sys && room.sys.hp > 0 && dist(m, room.station) < 50) {
    damageSystem(g, room, room.sys.max * 0.6);
    g.fx({ t: 'boom', x: room.station.x, y: room.station.y, r: 40 });
    reveal(g, m, `🕵 A "${CLASSES[m.disguised.cls]?.name}" just blew up the ${room.name}! It was THEIR AGENT in disguise!`);
    return true;
  }
  return false;   // (on its way: the usual route to our systems)
}
export function reveal(g, m, text) {
  if (!m.disguised) return;
  m.disguised = null; m.disguiseT = 30; m.sabRoomI = null;
  g.fx({ t: 'poof', x: m.x, y: m.y });
  g.fx({ t: 'text', x: m.x, y: m.y - 26, text: 'AGENT!', color: '#ff6060' });
  if (text) g.log('alert', text);
  m.target = nearestHostile(g, m, 'enemy', 400);
}
