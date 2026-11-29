// Ship guns you can see: every gun in a ship's rack is a turret bolted to the outside of its hull. They
// swing round onto the room they're shooting at, kick back when they fire, and go dark (and smoke) when
// they lose power or their weapons bay is wrecked. Shared, so the server, the browser and the tests agree
// on where each one sits.
import { TILE } from './data.js';

/**
 * Our turrets: the rack's guns spread along the top and bottom hull (first gun on top, then the bottom,
 * and so on), plus the D-missile launcher at the nose. Each: { x, y, up, id, on, i } in world px.
 */
export function ourMounts(g) {
  const B = g.box, s = g.ship;
  const list = [];
  if (!B || !s) return list;
  const wr = g.rooms.find((r) => r.owner === 'us' && r.type === 'weapons');
  const bayOk = !!wr && wr.sys && wr.sys.hp > 0;
  const guns = s.guns || [];
  const nTop = Math.ceil(guns.length / 2), nBot = guns.length - nTop;
  guns.forEach((gun, i) => {
    const up = i % 2 === 0, k = i >> 1, n = up ? nTop : nBot;
    const x = (B.x0 + 4 + (B.x1 - B.x0 - 7) * (k + 1) / (n + 1)) * TILE;
    list.push({ x, y: up ? B.y0 * TILE + 5 : (B.y1 + 1) * TILE - 5, up, id: gun.id, on: bayOk && gun.on !== false, i });
  });
  list.m = { x: (B.x1 + 1) * TILE - 5, y: ((B.y0 + B.y1 + 1) / 2) * TILE, up: false, id: 'missile', on: bayOk && (s.missiles || 0) > 0, i: 'm', launcher: true };
  return list;
}

/**
 * A docked enemy ship's turrets, along the hull that faces us: its plain D-gun first, then its rack, and
 * its missile launcher at the end. They all go dark once its weapons bay is wrecked.
 */
export function theirMounts(g, es) {
  const R = es?.rect;
  const list = [];
  if (!R) return list;
  const mine = (es.rooms || []).map((i) => g.rooms[i]).filter(Boolean);
  const bayOk = !es.docked || mine.some((r) => r.type === 'weapons' && r.sys && r.sys.hp > 0);
  const up = es.side !== 'top';   // (a ship below us points its guns up)
  const y = es.side === 'top' ? (R.y0 + R.h) * TILE - 5 : R.y0 * TILE + 5;
  const guns = [{ id: 'dgun', on: bayOk }, ...(es.guns || []).map((x) => ({ id: x.id, on: bayOk && x.on !== false }))];
  guns.forEach((gun, i) => list.push({ x: (R.x0 + 3 + (R.w - 6) * (i + 1) / (guns.length + 1)) * TILE, y, up, ...gun, i }));
  list.m = { x: (R.x0 + 1.5) * TILE, y, up, id: 'missile', on: bayOk, i: 'm', launcher: true };
  return list;
}

/** The turret a shot came from (its `mi`: a rack index, or 'm' for the missile launcher). */
export function mountFor(list, mi) { return mi === 'm' ? list.m : list[mi]; }
