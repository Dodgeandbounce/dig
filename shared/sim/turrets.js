// Ship guns you can see: every gun in a ship's rack is a turret bolted to the outside of its hull. They
// swing round onto the room they're shooting at, kick back when they fire, and go dark (and smoke) when
// they lose power or their weapons bay is wrecked. Shared, so the server, the browser and the tests agree
// on where each one sits.
//
// A ship isn't a rectangle (ours grows a room at a time; theirs come in L, T and snake shapes), so every
// turret is snapped onto the real hull: from the edge of the ship's bounding box we look inward along its
// column (or row) for the first tile of ship, and bolt it to that. A column with no ship in it at all is
// skipped for the next one along, so no turret ever floats in the dirt.
import { TILE, T } from './data.js';

const solid = (g, x, y) => { const t = g.grid?.get(x, y); return t != null && t !== T.VOID && t !== T.TUNNEL && t !== T.SAND && t !== T.SEA; };

/**
 * Find hull for a turret wanted at tile column `tx`, coming in from edge row `y0` toward `y1` (dir = ±1).
 * Tries the columns next to it too. Returns world px { x, y } on the hull's outer face, or null.
 */
function snapV(g, tx, y0, y1, dir, x0, x1) {
  for (let off = 0; off <= 6; off++) for (const sgn of off ? [1, -1] : [1]) {
    const x = tx + off * sgn;
    if (x < x0 || x > x1) continue;
    for (let y = y0; dir > 0 ? y <= y1 : y >= y1; y += dir) {
      if (solid(g, x, y)) return { x: (x + 0.5) * TILE, y: dir > 0 ? y * TILE + 5 : (y + 1) * TILE - 5 };
    }
  }
  return null;
}
function snapH(g, ty, x0, x1, dir, y0, y1) {
  for (let off = 0; off <= 6; off++) for (const sgn of off ? [1, -1] : [1]) {
    const y = ty + off * sgn;
    if (y < y0 || y > y1) continue;
    for (let x = x0; dir > 0 ? x <= x1 : x >= x1; x += dir) {
      if (solid(g, x, y)) return { x: dir > 0 ? x * TILE + 5 : (x + 1) * TILE - 5, y: (y + 0.5) * TILE };
    }
  }
  return null;
}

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
    const tx = Math.round(B.x0 + 4 + (B.x1 - B.x0 - 7) * (k + 1) / (n + 1));
    const p = up ? snapV(g, tx, B.y0, B.y1, 1, B.x0, B.x1) : snapV(g, tx, B.y1, B.y0, -1, B.x0, B.x1);
    if (p) list.push({ ...p, up, id: gun.id, on: bayOk && gun.on !== false, i });
  });
  const m = snapH(g, Math.round((B.y0 + B.y1) / 2), B.x1, B.x0, -1, B.y0, B.y1);
  if (m) list.m = { ...m, up: false, id: 'missile', on: bayOk && (s.missiles || 0) > 0, i: 'm', launcher: true };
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
  const x0 = R.x0, x1 = R.x0 + R.w - 1, top = R.y0, bot = R.y0 + R.h - 1;
  // the hull that faces us: a ship above us shows its underside, one below its top
  const snap = (tx) => (es.side === 'top' ? snapV(g, tx, bot, top, -1, x0, x1) : snapV(g, tx, top, bot, 1, x0, x1));
  const guns = [{ id: 'dgun', on: bayOk }, ...(es.guns || []).map((x) => ({ id: x.id, on: bayOk && x.on !== false }))];
  guns.forEach((gun, i) => { const p = snap(Math.round(R.x0 + 3 + (R.w - 6) * (i + 1) / (guns.length + 1))); if (p) list.push({ ...p, up, ...gun, i }); });
  const m = snap(R.x0 + 2);
  if (m) list.m = { ...m, up, id: 'missile', on: bayOk, i: 'm', launcher: true };
  return list;
}

/** The turret a shot came from (its `mi`: a rack index, or 'm' for the missile launcher). */
export function mountFor(list, mi) { return mi === 'm' ? list.m : list.find((m) => m.i === mi); }
