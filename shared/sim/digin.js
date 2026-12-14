// Things that dig into the ship give themselves away first. For a few seconds before they're through:
//  - from ABOVE: dirt trickles out of the ceiling where they're coming down,
//  - through a SIDE panel: a loud clank and grind of teeth (or drills) on metal, sparks on the wall,
//  - from BELOW: thumps under the floor, then a metal plate bursts up out of the deck like a forced door.
// Then they're in. Everything that burrows in (creature nests, boarders with nowhere to dock, event
// monsters, the Ship-Eater) goes through here.
import { TILE, T } from './data.js';
import { roomCenter } from './grid.js';
import { hitTile } from './combat.js';

export const DIG_WARN = 3.2;   // seconds of warning before they break through

/** Pick a hull tile next to one of our rooms and the floor just inside it. Nothing is broken yet. */
export function digSite(g, room) {
  const rooms = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  const r = room || g.rng.pick(rooms);
  const at = roomCenter(r);
  let side = 'side', wx = null, wy = null;
  const walls = g.storyMode ? [] : g.hullNear(r);
  // (a wall with a floor tile right inside it is best: that's where they pop out)
  const inside = (w) => [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([dx, dy]) => g.grid.get(w.x + dx, w.y + dy) === T.FLOOR);
  const good = walls.filter(inside);
  const w = good.length ? g.rng.pick(good) : walls.length ? g.rng.pick(walls) : null;
  if (w) {
    wx = w.x; wy = w.y;
    const d = inside(w);
    if (d) {
      at.x = (w.x + d[0] + 0.5) * TILE; at.y = (w.y + d[1] + 0.5) * TILE;
      side = d[1] === 1 ? 'top' : d[1] === -1 ? 'bottom' : 'side';
    }
  }
  return { x: at.x, y: at.y, wx, wy, side, room: g.rooms.indexOf(r) };
}

/**
 * Something's on its way in: `spawn` is a list of { type, opts } (roster index), `msg` the log line when
 * they break through. Returns the dig.
 */
export function queueDigIn(g, spawn, { room, msg, alarm = true, warn = DIG_WARN, boom = 0, tag } = {}) {
  const s = digSite(g, room);
  if (s.side === 'top') warn *= 1.8;   // (from above: sand streams out of the ceiling for a good while first)
  const dig = { ...s, t: warn, max: warn, spawn, msg, alarm, boom, tag, fxT: 0 };
  (g.digIns ||= []).push(dig);
  // the first sign of it
  g.fx({ t: s.side === 'top' ? 'dirtfall' : s.side === 'bottom' ? 'thump' : 'grind', x: s.x, y: s.y, wx: wallX(s), wy: wallY(s), first: true });
  return dig;
}
const wallX = (s) => (s.wx != null ? (s.wx + 0.5) * TILE : s.x);
const wallY = (s) => (s.wy != null ? (s.wy + 0.5) * TILE : s.y);

export function digInTick(g, dt) {
  if (!g.digIns?.length) return;
  for (const d of g.digIns) {
    d.t -= dt; d.fxT -= dt;
    const k = 1 - Math.max(0, d.t) / d.max;            // (it gets louder and busier as they get closer)
    if (d.t > 0 && d.fxT <= 0) {
      d.fxT = (d.side === 'side' ? 0.55 : 0.4) - 0.25 * k;
      g.fx({ t: d.side === 'top' ? 'dirtfall' : d.side === 'bottom' ? 'thump' : 'grind', x: d.x, y: d.y, wx: wallX(d), wy: wallY(d), k });
    }
    if (d.t <= 0) breakIn(g, d);
  }
  g.digIns = g.digIns.filter((d) => d.t > 0);
}

/** They're through. */
function breakIn(g, d) {
  if (d.wx != null && g.grid.get(d.wx, d.wy) === T.HULL) hitTile(g, d.wx, d.wy, 9999, { hull: true });
  if (d.side === 'bottom') g.fx({ t: 'burstup', x: d.x, y: d.y, wx: wallX(d), wy: wallY(d) });
  else if (d.side === 'top') g.fx({ t: 'burrow', x: d.x, y: d.y, top: true });
  else g.fx({ t: 'panelburst', x: d.x, y: d.y, wx: wallX(d), wy: wallY(d) });
  if (d.boom) g.fx({ t: 'boom', x: d.x, y: d.y, r: d.boom });
  const out = [];
  for (const s of d.spawn || []) {
    if (s.type == null || s.type < 0) continue;
    const m = g.spawnMob(s.type, d.x + g.rng.range(-20, 20), d.y + g.rng.range(-20, 20), s.opts || {});
    if (s.name) m.name = s.name;
    if (s.lifeT) m.lifeT = s.lifeT;
    if (s.hpMul) m.hp = m.maxHp = m.hp * s.hpMul;
    out.push(m);
  }
  if (d.tag === 'eater' && g.nest && out[0]) g.nest.eater = out[0].id;
  if (d.msg) g.log('alert', d.msg.replace('{room}', g.rooms[d.room]?.name || 'hull'));
  if (d.alarm) g.fx({ t: 'alarm' });
  return out;
}

/** Anything still digging in (the encounter isn't over while it is). */
export const digging = (g) => !!g.digIns?.length;
