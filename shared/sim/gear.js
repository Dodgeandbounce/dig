// Things you buy at a port that are just for your class (the engineer's Fix-It Finder, the janitor's
// Speeeeedy Cleaning Kart, the farmer's extra scarecrows and shotguns), and the ship's Teleport Network.
import { TILE, T, TILE_HP } from './data.js';
import { roomCenter, roomPoint, rw, rh, idx } from './grid.js';
import { roomAt } from './combat.js';
import { uid } from './util.js';

/** Port shop items for one class each. level items can be bought up to `max` times. */
export const CLASS_GEAR = [
  { id: 'fixfinder', cls: 'engineer', name: 'Fix-It Finder', cost: 120, icon: '🧭', desc: 'Little green arrows point you at everything on the ship that needs fixing: systems, walls, doors, holes in the hull.' },
  { id: 'kart', cls: 'mrclean', name: 'Speeeeedy Cleaning Kart', cost: 220, icon: '🛒', desc: "When you just don't want to walk anymore! Big ship got you down? Get one of these today! (G: hop on, pick a dirty room, and it zooms you there.)" },
  { id: 'catapult', cls: 'engineer', name: 'Catapult Plans', cost: 160, max: 3, icon: '🏹', desc: 'Build a crew catapult in an engine room with 40 scrap (one per engine room, at the engine console). Anyone steps up to it and gets thrown into any room of a docked ship (not their vault). Lv 2 and 3: less wait between throws (30s, 20s, 12s).' },
  { id: 'scarecrows', cls: 'farmer', name: 'Scarecrow Kit', cost: 90, max: 3, icon: '🎃', desc: '+1 scarecrow you can have standing at once, per kit.' },
  { id: 'shotgun', cls: 'farmer', name: 'Shotgun Upgrade', cost: 110, max: 4, icon: '🔫', desc: 'Lv 1 Double Barrel (more pellets) · Lv 2 Rock Salt (stuns) · Lv 3 Corn Cannon (longer reach, harder hits) · Lv 4 The Combine (all of it, faster).' },
  { id: 'seeds', cls: 'farmer', name: 'Seed Catalogue', cost: 80, max: 4, icon: '🌱', desc: 'Better seeds: each level makes rarer, bigger crops more likely (and every harvest yields more).' },
];
export const SHOTGUN_NAMES = ['Shotgun', 'Double Barrel', 'Rock Salt', 'Corn Cannon', 'The Combine'];
export const gearLevel = (c, id) => (c?.gear?.[id] === true ? 1 : c?.gear?.[id] || 0);

export const TELEPORT_COST = 400, TELEPORT_ROOMS = 10;

/** Where the Teleport Network's pads go: the top, the middle, the far right, the bottom and the far left of the ship. */
export function placeTelepads(g) {
  g.objs = g.objs.filter((o) => o.kind !== 'telepad');
  if (!g.ship.teleports) return;
  const ours = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.type !== 'corridor');
  if (ours.length < 2) return;
  const C = (r) => roomCenter(r);
  const mid = ours.reduce((a, r) => ({ x: a.x + C(r).x / ours.length, y: a.y + C(r).y / ours.length }), { x: 0, y: 0 });
  const picks = [
    ['Top', ours.reduce((a, b) => (C(b).y < C(a).y ? b : a))],
    ['Middle', ours.reduce((a, b) => (Math.hypot(C(b).x - mid.x, C(b).y - mid.y) < Math.hypot(C(a).x - mid.x, C(a).y - mid.y) ? b : a))],
    ['Far right', ours.reduce((a, b) => (C(b).x > C(a).x ? b : a))],
    ['Bottom', ours.reduce((a, b) => (C(b).y > C(a).y ? b : a))],
    ['Far left', ours.reduce((a, b) => (C(b).x < C(a).x ? b : a))],
  ];
  const used = new Set();
  for (const [name, r] of picks) {
    if (used.has(r)) continue;
    used.add(r);
    // a corner of the room, out of the way of the station
    const x = (r.x0 + 1.6) * TILE, y = (r.y0 + rh(r) - 1.6) * TILE;
    g.objs.push({ id: uid(), kind: 'telepad', owner: 'us', name: `${name}: ${r.name}`, x, y });
  }
}

/** Step onto a pad and go to another one. */
export function teleport(g, c, from, to) {
  if (!from || !to || from === to || Math.hypot(from.x - c.x, from.y - c.y) > 40) return false;
  g.fx({ t: 'teleport', x: c.x, y: c.y, crew: c.id });
  c.x = to.x; c.y = to.y - 4;
  g.fx({ t: 'teleport', x: c.x, y: c.y, crew: c.id, arrive: true });
  return true;
}

/** How dirty each of our rooms is (the kart's menu). */
export function dirtyRooms(g) {
  const n = new Map();
  for (const o of g.objs) if (o.kind === 'mess') { const ri = roomAt(g, o); if (ri >= 0 && g.rooms[ri]?.owner === 'us') n.set(ri, (n.get(ri) || 0) + (o.amt || 1)); }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([room, mess]) => ({ room, mess, name: g.rooms[room].name }));
}

/** Where the kart is headed right now: the nearest mess in its room, or the middle of it. */
export function kartGoal(g, c) {
  const r = g.rooms[c.kart?.room]; if (!r) return null;
  let best = null, bd = Infinity;
  for (const o of g.objs) if (o.kind === 'mess' && roomAt(g, o) === c.kart.room) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < bd) { bd = d; best = o; } }
  return best || roomCenter(r);
}

const fixCache = new WeakMap();
/** Everything that needs fixing on our ship (the Fix-It Finder's arrows). Cached: the scan isn't free. */
export function fixTargets(g) {
  const F = fixCache.get(g.grid);
  if (F && Math.abs(g.time - F.at) < 0.5 && F.v === g.grid.version) return F.list;
  const out = [];
  for (const r of g.rooms) if (r.owner === 'us' && !r.gone && r.sys && r.sys.hp < r.sys.max * 0.98 && r.station) out.push({ x: r.station.x, y: r.station.y, what: r.sys.hp <= 0 ? 'broken' : 'damaged' });
  for (const d of g.doors) if (d.owner === 'us' && (d.broken || d.hp < d.maxHp * 0.95)) out.push({ x: (d.x + 0.5) * TILE, y: (d.y + 0.5) * TILE, what: 'door' });
  const B = g.box;
  if (B) for (let y = B.y0 - 2; y <= B.y1 + 2; y++) for (let x = B.x0 - 2; x <= B.x1 + 2; x++) {
    const t = g.grid.get(x, y);
    if (t === T.BREACH || ((t === T.HULL || t === T.WALL) && g.grid.hp[idx(x, y)] < (TILE_HP[t] || 0) * 0.95)) out.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, what: t === T.BREACH ? 'hole' : 'wall' });
  }
  fixCache.set(g.grid, { at: g.time, v: g.grid.version, list: out });
  return out;
}
export { roomPoint, rw };
