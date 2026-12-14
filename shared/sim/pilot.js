// The descent: the pilot steers through a brown tunnel toward the light at the core.
// Rocks and creatures come at you; gem veins and fuel pockets are worth flying through.
import { TILE, T, SLOT_W, SLOT_H } from './data.js';
import { idx, roomCenter, roomPoint } from './grid.js';
import { hitTile, rainPickup, addMess, gainXp, gemType, damageSystem } from './combat.js';
import { sec } from './secrets.js';
import { clamp } from './util.js';

export function newDescent(resume) {
  return resume || { progress: 0, steer: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, obstacles: [], spawnT: 0, boost: false, stranded: false, hits: 0, collected: 0, ambushT: 0 };
}

export function speedFactor(g) {
  const s = g.ship;
  const engines = g.rooms.filter((r) => r.owner === 'us' && r.type === 'engine');
  let eng = 0;
  engines.forEach((r, k) => { eng += (k === 0 ? 1 : 0.35) * (0.25 + 0.75 * r.sys.hp / r.sys.max) * (1 + (r.boost || 0)); });
  eng *= 1 + (s.yankBoost > 0 ? 0.5 : 0);   // (loot left behind on a ship we got yanked off: traded for speed)
  const p = s.power?.alloc?.engine ?? 1;
  let f = eng * (s.research.has('drillbits') ? 1.2 : 1) * [0.55, 1, 1.15, 1.3][Math.min(3, p)];
  const helm = g.rooms.find((r) => r.owner === 'us' && r.type === 'bridge');
  if (!helm || helm.sys.hp <= 0) f *= 0.4;
  return f;
}

/** Overcharged engines (the engineer's wrench) wear back down to normal, slowly. */
export function engineTick(g, dt) {
  for (const r of g.rooms) if (r.owner === 'us' && r.type === 'engine' && r.sys) {
    if (r.boost > 0) r.boost = Math.max(0, r.boost - dt * 0.006);
    if (r.sys.extra > 0) r.sys.extra = Math.max(0, r.sys.extra - dt * r.sys.max * 0.006);
  }
  if (g.ship.yankBoost > 0) g.ship.yankBoost -= dt;
}

export function descentTick(g, dt, pilotInput) {
  const d = g.descent, s = g.ship;
  landChunks(g, d);
  const engines = g.rooms.filter((r) => r.owner === 'us' && r.type === 'engine').length;
  const pilot = g.crew.find((c) => c.cls === 'pilot');
  d.boost = !!pilotInput?.shift && s.fuel > 0;
  // fuel
  // (deeper rock is harder going: it drinks more fuel the further down we are)
  const burn = 0.6 * (1 + 0.3 * (engines - 1)) * (1 + 0.012 * g.level) * (d.boost ? 2 : 1);
  s.fuel = Math.max(0, s.fuel - burn * dt);
  if (s.fuel <= 0) {
    if (!d.stranded) { d.stranded = true; g.log('alert', 'Out of fuel! We\'re stranded. Call for a fuel drop (60 money) — every ship nearby will hear it.'); g.fx({ t: 'alarm' }); }
    return;
  }
  const spd = speedFactor(g) * (d.boost ? 1.6 : 1) * g.speed;
  d.progress += dt * spd / 86 * (g.squid ? 0.5 : 1);   // (the Giant Squid drags on us while it's holding on)
  // it has the ship: nobody gets anywhere until it's dead
  if ((g.squid || g.mobs.some((m) => m.alive && m.boss && m.team === 'enemy')) && d.progress > 0.96) {
    d.progress = 0.96;
    if (!g.heldWarned) { g.heldWarned = true; g.log('alert', "🦑 It's got the ship! We can't reach the stop until it's dead."); }
  } else g.heldWarned = false;   // ~1.5 minutes a level at normal speed (30 levels down)
  if (pilot?.atHelm || !pilotInput) gainXp(g, pilot, dt * 0.3);   // flying is the pilot's job
  // the tunnel bends now and then: the pilot banks into it (the view outside follows)
  d.turnT = (d.turnT ?? g.rng.range(4, 10)) - dt;
  if (d.turnT <= 0) { d.turnT = g.rng.range(5, 14); d.heading = clamp(g.rng.range(-0.75, 0.75), -0.8, 0.8); }
  d.bank = (d.bank || 0) + ((d.heading || 0) - (d.bank || 0)) * Math.min(1, dt * 0.6);

  // steering (pilot input or bot)
  const helm = g.rooms.find((r) => r.owner === 'us' && r.type === 'bridge');
  const wobble = helm && helm.sys.hp > 0 ? 0 : 0.6;
  let ix = 0, iy = 0;
  if (pilotInput && (pilotInput.mx || pilotInput.my)) { ix = pilotInput.mx; iy = pilotInput.my; }
  else if (!pilotInput) { const a = botSteer(g, d); ix = a.x; iy = a.y; }
  // (a gentler, more responsive ship: lower top speed, snappier response)
  const acc = 5.5;
  d.vel.x += (ix * 1.15 - d.vel.x) * Math.min(1, dt * acc) + (g.rng() - 0.5) * wobble * dt;
  d.vel.y += (iy * 1.15 - d.vel.y) * Math.min(1, dt * acc) + (g.rng() - 0.5) * wobble * dt;
  d.steer.x = clamp(d.steer.x + d.vel.x * dt, -1, 1);
  d.steer.y = clamp(d.steer.y + d.vel.y * dt, -1, 1);

  // obstacles
  d.spawnT -= dt * spd;
  if (d.spawnT <= 0) {
    d.spawnT = Math.max(0.34, 1.05 - g.tier * 0.13) * g.rng.range(0.6, 1.3);
    const r = g.rng();
    let kind = r < 0.55 ? 'rock' : r < 0.7 ? 'boulder' : r < 0.82 ? 'creature' : r < 0.95 ? 'gems' : 'fuel';
    if (g.tier === 0 && kind === 'creature') kind = 'rock';
    // now and then a whole dig-ship lumbers across the tunnel ahead: ram it and it's a raid
    if (!d.shipSeen && g.level >= 3 && !g.enemyShips?.length && g.rng.chance(0.007)) { kind = 'ship'; d.shipSeen = true; g.fx({ t: 'shipahead' }); g.log('alert', '☠ A dig-ship is crossing the tunnel ahead! Pilot: ram it to raid it, or steer clear.'); }
    // they appear further out (z 1.5) so the pilot sees them coming
    d.obstacles.push({ kind, x: g.rng.range(kind === 'ship' ? -0.6 : -1, kind === 'ship' ? 0.6 : 1), y: g.rng.range(kind === 'ship' ? -0.5 : -1, kind === 'ship' ? 0.5 : 1), z: 1.5, r: kind === 'ship' ? 0.5 : kind === 'boulder' ? 0.42 : kind === 'rock' ? 0.24 : kind === 'creature' ? 0.22 : 0.2,
      vx: kind === 'creature' ? g.rng.range(-0.4, 0.4) : 0, vy: kind === 'creature' ? g.rng.range(-0.3, 0.3) : 0, spin: g.rng() * 6 });
  }
  // dig-ships prowling the dark round the tunnel: the ones you can see are really there. Most drift past;
  // a rammer turns in at us. Hit one and you've hit a ship.
  d.prowlT = (d.prowlT ?? g.rng.range(8, 16)) - dt;
  if (d.prowlT <= 0) {
    d.prowlT = g.rng.range(10, 22);
    if (g.level >= 2 && !g.enemyShips?.length && d.obstacles.filter((o) => o.kind === 'prowler').length < 2) {
      const a = g.rng() * Math.PI * 2, rad = g.rng.range(0.75, 1.15), rammer = g.level >= 3 && g.rng.chance(0.3);
      d.obstacles.push({ kind: 'prowler', rammer, x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.8, z: 1.5, zs: 0.55, r: 0.34, spin: g.rng() * 6,
        vx: -Math.sin(a) * g.rng.range(0.04, 0.1) * (g.rng.chance(0.5) ? 1 : -1), vy: Math.cos(a) * 0.05, face: g.rng.chance(0.5) ? 1 : -1, blink: g.rng() * 6 });
    }
  }
  const dz = dt * 0.42 * spd;   // (slower than it was: room to dodge)
  for (const o of d.obstacles) {
    o.z -= dz * (o.zs || 1); o.x += o.vx * dt; o.y += o.vy * dt;
    if (o.kind === 'prowler' && o.rammer && o.z < 1.1) { o.vx += (d.steer.x - o.x) * dt * 0.9; o.vy += (d.steer.y - o.y) * dt * 0.9; o.vx *= 1 - dt * 0.6; o.vy *= 1 - dt * 0.6; }
    if (o.kind === 'creature') { // creatures home in a little
      o.vx += (d.steer.x - o.x) * dt * 0.6; o.vy += (d.steer.y - o.y) * dt * 0.6;
    }
    if (o.z <= 0 && !o.done) {
      o.done = true;
      const near = Math.hypot(o.x - d.steer.x, o.y - d.steer.y) < o.r + 0.13;
      if (!near) { if (o.kind === 'ship' || o.kind === 'prowler') g.log('ship', 'A dig-ship rumbles past into the dark.'); continue; }
      if (o.kind === 'ship') { ram(g, pilot); return; }
      if (o.kind === 'prowler') { collide(g, o, pilot); return; }
      if (o.kind === 'gems') { collectVein(g, 'gem', 3 + g.tier * 2); d.collected++; g.fx({ t: 'vein', kind: 'gem' }); gainXp(g, pilot, 3); }
      else if (o.kind === 'fuel') { s.fuel = Math.min(s.fuelMax, s.fuel + 12); g.fx({ t: 'vein', kind: 'fuel' }); g.log('ship', '+12 fuel from a fuel pocket.'); }
      else impact(g, o.kind);
    }
  }
  d.obstacles = d.obstacles.filter((o) => o.z > -0.15);

  feeders(g, dt);
}

/** We flew our drill straight into a dig-ship: it's stuck on our nose, and it's a raid. */
function ram(g, pilot) {
  if (g.phase !== 'descent') return;
  g.fx({ t: 'impact', kind: 'ship', dmg: 0 });
  if (pilot) gainXp(g, pilot, 25);
  g.resume = g.descent;
  g.startEncounter('ship', { rammed: true, raid: 2 });
}

/** We hit one of the ships out in the dark. A rammer wanted that: it turns into a ramming fight. Anything
 *  else: we've rammed it (the same as ramming a crossing dig-ship: a raid), and the knock costs us hull too. */
function collide(g, o, pilot) {
  if (g.phase !== 'descent') return;
  const s = g.ship;
  if (!g.storyMode) s.hull = Math.max(1, s.hull - s.hullMax * 0.06);
  g.fx({ t: 'impact', kind: 'ship', dmg: Math.round(s.hullMax * 0.06) });
  g.log('alert', o.rammer ? '💢 A RAMMER slammed into us out of the dark! It\'s coming round again!' : '💥 We ploughed straight into a dig-ship in the dark!');
  g.resume = g.descent;
  if (o.rammer) g.startEncounter('ship', { rammer: true });
  else { if (pilot) gainXp(g, pilot, 15); g.startEncounter('ship', { rammed: true, raid: 1 }); }
}

function botSteer(g, d) {
  // avoid the nearest threats, drift toward gem veins
  let ax = -d.steer.x * 0.3, ay = -d.steer.y * 0.3;
  const skill = 0.75 + 0.05 * g.tier;
  for (const o of d.obstacles) {
    if (o.z > 0.55 || o.z < 0) continue;
    const dx = d.steer.x - o.x, dy = d.steer.y - o.y; const dd = Math.hypot(dx, dy) + 0.01;
    if (o.kind === 'gems' || o.kind === 'fuel') { if (dd < 0.8) { ax -= dx / dd * 0.9; ay -= dy / dd * 0.9; } continue; }
    if (dd < o.r + 0.4) { ax += dx / dd * (1.6 - o.z) * skill * 1.6; ay += dy / dd * (1.6 - o.z) * skill * 1.6; }
  }
  const l = Math.hypot(ax, ay);
  return l > 1 ? { x: ax / l, y: ay / l } : { x: ax, y: ay };
}

/** Where a big chunk of earth slams into us: a hull tile on the side we're digging toward (the bottom and the right). */
function leadingHull(g) {
  const B = g.box, tiles = (g.hullTiles || []).filter((i) => g.grid.tiles[i] === T.HULL);
  if (!tiles.length) return null;
  const front = tiles.filter((i) => { const x = i % g.W, y = (i / g.W) | 0; return y >= B.y1 - 1 || x >= B.x1 - 1; });
  const i = g.rng.pick(front.length ? front : tiles);
  return { x: i % g.W, y: (i / g.W) | 0 };
}
/** Chunks in flight hit the ship when they arrive. */
function landChunks(g, d) {
  if (!d.incoming?.length) return;
  for (const c of d.incoming) {
    if (g.time < c.at) continue;
    c.done = true;
    const s = g.ship;
    s.hull = Math.max(0, s.hull - (g.storyMode ? 0 : c.dmg));
    d.hits++;
    const px = (c.x + 0.5) * TILE, py = (c.y + 0.5) * TILE;
    g.fx({ t: 'impact', kind: c.kind, dmg: Math.round(c.dmg) });
    g.fx({ t: 'boom', x: px, y: py, r: 46 });
    g.fx({ t: 'dust', x: px, y: py });
    if (g.storyMode) continue;
    // it punches a hole where it lands (or at least cracks the plating), and rattles the room behind it
    hitTile(g, c.x, c.y, c.hole ? 999 : 140, { hull: true });
    const ri = g.grid.room[idx(c.x - Math.sign(c.x - (g.box.x0 + g.box.x1) / 2), c.y - Math.sign(c.y - (g.box.y0 + g.box.y1) / 2))];
    const room = g.rooms[ri];
    if (room?.owner === 'us' && room.sys) damageSystem(g, room, c.dmg * 1.5);
  }
  d.incoming = d.incoming.filter((c) => !c.done);
}

function impact(g, kind) {
  const s = g.ship, d = g.descent;
  const pilot = g.crew.find((c) => c.cls === 'pilot');
  const dmg = (kind === 'boulder' ? 9 : kind === 'creature' ? 7 : 4) * (1 + g.tier * 0.35);
  // a boulder doesn't hit the whole ship at once: the pilot rams it, and a moment later the big chunk
  // comes tumbling out of the dirt and slams into one spot on the hull (you can see it coming)
  if (kind === 'boulder') {
    // (the pilot's Ram Plating: the drill nose shatters it before it ever reaches the hull)
    const ram = sec(pilot, 'ramjet');
    if (ram && g.rng.chance([0, 0.35, 0.65, 1][ram])) { g.fx({ t: 'text', x: g.ship ? (g.box.x1 + 0.5) * TILE : 0, y: (g.box.y1 - 1) * TILE, text: 'SHATTERED!', color: '#f0c070' }); g.fx({ t: 'shake', amt: 3 }); return; }
    const at = leadingHull(g);
    if (at) {
      const delay = 1.1;
      (d.incoming ||= []).push({ at: g.time + delay, x: at.x, y: at.y, dmg, kind, hole: g.rng.chance(0.5) });
      g.fx({ t: 'chunk', x: (at.x + 0.5) * TILE, y: (at.y + 0.5) * TILE, delay, size: g.rng.range(34, 52) });
      g.fx({ t: 'shake', amt: 5 });
      return;
    }
  }
  s.hull = Math.max(0, s.hull - (g.storyMode ? 0 : dmg));
  d.hits++;
  g.fx({ t: 'impact', kind, dmg: Math.round(dmg) });
  if (kind !== 'rock' && g.rng.chance(0.35) && !g.storyMode) {
    // knock a hole in a random room's hull
    const rooms = g.rooms.filter((r) => r.owner === 'us');
    const r = g.rng.pick(rooms);
    const walls = g.hullNear(r);
    if (walls.length) { const w = g.rng.pick(walls); hitTile(g, w.x, w.y, 999, { hull: true }); }
  }
  if (kind === 'creature' && g.rng.chance(0.3 + g.tier * 0.1)) {
    // it got inside
    const rooms = g.rooms.filter((r) => r.owner === 'us');
    const r = g.rng.pick(rooms);
    const type = g.rng.pick(g.roster.filter((x) => x.creature && x.tier <= g.tier));
    if (type) { const p = roomCenter(r); for (let k = 0; k < 1 + (g.rng.chance(0.2 * g.tier) ? 1 : 0); k++) g.spawnMob(type.idx, p.x + k * 20, p.y, {}); g.log('alert', `A ${type.name} burrowed in through the ${r.name}!`); }
  }
}

/** Somewhere to drop a gem: anywhere on the ship, a bit more often in a feeder hall. */
function dropSpot(g) {
  const halls = g.rooms.filter((r) => r.owner === 'us' && r.type === 'hall' && r.sys.hp > 0);
  const all = g.rooms.filter((r) => r.owner === 'us');
  const r = halls.length && g.rng.chance(0.3) ? g.rng.pick(halls) : g.rng.pick(all);
  if (g.rng.chance(0.12) && g.hullTiles?.length) { // now and then it lands out in the walkway
    const i = g.rng.pick(g.hullTiles); const x = i % g.W, y = (i / g.W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (g.grid.get(x + dx, y + dy) === T.FLOOR) return { x: (x + dx + .5) * TILE, y: (y + dy + .5) * TILE };
  }
  return roomPoint(r, g.rng);
}

function collectVein(g, kind, n) {
  for (let k = 0; k < n; k++) { const p = dropSpot(g); rainPickup(g, p.x, p.y, kind, 1, kind === 'gem' ? gemType(g) : undefined); }
}

/** How many things the feeders drop per level: once the seam is mined out, it's mined out. */
export const dropLimit = (g) => 70 + 12 * g.tier + 10 * (g.ship.up.feeders || 0);

/** Auto-feeders: gems, ore and food rain down into the ship as we drill. */
export function feeders(g, dt) {
  const s = g.ship;
  if ((g.drops || 0) >= dropLimit(g)) return;
  const sysP = s.power?.alloc?.systems ?? 1;
  g.feedT = (g.feedT || 0) - dt * (1 + 0.25 * s.up.feeders) * [0.4, 1, 1.25, 1.5][Math.min(3, sysP)];
  if (g.feedT > 0) return;
  g.feedT = g.rng.range(0.9, 1.8);
  g.drops = (g.drops || 0) + 1;
  const roll = g.rng();
  const { x, y } = dropSpot(g);
  if (roll < 0.5) rainPickup(g, x, y, 'gem', 1, gemType(g));
  else if (roll < 0.75) rainPickup(g, x, y, 'ore', 1);
  else if (roll < 0.93) rainPickup(g, x, y, 'food', 1, g.rng.pick(['grub', 'shroom', 'fish', 'spice']));
  else addMess(g, x, y, 'dirt', 1); // dirt filters in through the roof
}
