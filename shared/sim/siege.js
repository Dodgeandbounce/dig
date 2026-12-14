// Ways into their ship that aren't the docking tunnel.
//  - SARGE'S TUNNELS: the commando spends scrap to dig a tunnel of our own straight from our hull into any
//    room of theirs that faces us. As many as he likes (and can pay for). Other routes in (and out).
//  - ANGIE'S CATAPULT: the engineer (once she has the plans) builds one in an engine room with scrap, one
//    per engine room. Anybody steps up to it and gets lobbed across into any room of a docked ship (not their
//    vault). Better plans: a shorter wait between throws.
import { TILE, T } from './data.js';
import { idx, inMap, roomPoint, rw, rh } from './grid.js';
import { gearLevel } from './gear.js';
import { uid } from './util.js';

export const TUNNEL_COST = 30;
export const CATAPULT_COST = 40;
export const CATAPULT_CD = [30, 20, 12];   // (seconds between throws, by plans level)

const fighting = (g) => (g.enemyShips || []).filter((es) => es.docked && !es.gone && !es.done && !es.friendly);

/** A room of theirs we could dig into: a proper room whose wall faces open dirt on our side. */
function tunnelEnd(g, es, r) {
  if (!r || r.gone || r.thin || r.owner !== 'them') return null;
  const dir = es.side === 'top' ? 1 : -1;
  const ty = es.side === 'top' ? r.y0 + rh(r) : r.y0;
  for (const tx of [Math.round(r.x0 + rw(r) / 2), r.x0 + 3, r.x0 + rw(r) - 3]) {
    if (g.grid.get(tx, ty + dir) === T.VOID && g.grid.get(tx, ty - dir) === T.FLOOR) return { x: tx, y: ty };
  }
  return null;
}

/** Every room of every docked enemy ship Sarge could tunnel into. */
export function tunnelTargets(g) {
  const out = [];
  for (const es of fighting(g)) for (const ri of es.rooms) { const r = g.rooms[ri]; if (tunnelEnd(g, es, r)) out.push({ room: ri, es: es.id, name: `${es.name}: ${r.name}` }); }
  return out;
}

/** Dig it: our hull to their wall, three tiles wide, both ends blown open. */
export function digTunnel(g, c, ri) {
  if (c.cls !== 'commando') return false;
  const r = g.rooms[ri], es = (g.enemyShips || []).find((s) => s.id === r?.esId);
  if (!es || !fighting(g).includes(es)) return false;
  const end = tunnelEnd(g, es, r);
  if (!end) { g.fx({ t: 'text', x: c.x, y: c.y - 24, text: "can't dig in there", color: '#ff9080' }); return false; }
  if (g.ship.scrap < TUNNEL_COST) { g.fx({ t: 'text', x: c.x, y: c.y - 24, text: `need ${TUNNEL_COST} scrap`, color: '#ff9080' }); return false; }
  const dir = es.side === 'top' ? 1 : -1;
  // our end: an outer hull tile on their side, with the walkway behind it, nearest their room (and not on top of another hole)
  const holes = [es.dock, ...(es.holes || []).map((i) => ({ x: i % g.W, y: (i / g.W) | 0 }))].filter(Boolean);
  let best = null, bd = Infinity;
  for (const i of g.hullTiles || []) {
    if (g.grid.tiles[i] !== T.HULL) continue;
    const x = i % g.W, y = (i / g.W) | 0;
    if (g.grid.get(x, y - dir) !== T.VOID || g.grid.get(x, y + dir) !== T.FLOOR) continue;
    if (holes.some((h) => Math.abs(h.x - x) < 4 && Math.abs(h.y - y) < 4)) continue;
    const d = Math.abs(x - end.x) * 1.5 + Math.abs(y - end.y);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  if (!best) { g.fx({ t: 'text', x: c.x, y: c.y - 24, text: 'no hull to dig from', color: '#ff9080' }); return false; }
  g.ship.scrap -= TUNNEL_COST;
  const tunnel = [];
  const carve = (x, y) => { if (!inMap(x, y)) return; const i = idx(x, y); if (g.grid.tiles[i] === T.VOID) { g.grid.tiles[i] = T.TUNNEL; g.grid.hp[i] = 0; tunnel.push(i); } };
  const midY = Math.round((end.y + best.y) / 2);
  for (let y = Math.min(end.y + dir, midY); y <= Math.max(end.y + dir, midY); y++) for (let k = -1; k <= 1; k++) carve(end.x + k, y);
  for (let x = Math.min(end.x, best.x) - 1; x <= Math.max(end.x, best.x) + 1; x++) for (let k = -1; k <= 1; k++) carve(x, midY + k);
  for (let y = Math.min(midY, best.y - dir); y <= Math.max(midY, best.y - dir); y++) for (let k = -1; k <= 1; k++) carve(best.x + k, y);
  for (const i of [...tunnel]) {
    const x = i % g.W, y = (i / g.W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = idx(x + dx, y + dy); if (inMap(x + dx, y + dy) && g.grid.tiles[j] === T.VOID) { g.grid.tiles[j] = T.HULL; g.grid.hp[j] = 999; tunnel.push(-j - 1); } }
  }
  const ai = idx(end.x, end.y); g.grid.tiles[ai] = T.TUNNEL; g.grid.hp[ai] = 0;
  const di = idx(best.x, best.y); g.grid.tiles[di] = T.TUNNEL; g.grid.hp[di] = 0;
  es.tunnel.push(...tunnel); es._tun = null;
  (es.holes ||= []).push(di);
  g.grid.version++;
  for (const [x, y] of [[best.x, best.y], [end.x, end.y]]) { g.fx({ t: 'boom', x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, r: 40 }); g.fx({ t: 'burrow', x: (x + 0.5) * TILE, y: (y + 0.5) * TILE }); }
  g.log('alert', `⛏ ${c.name} dug a tunnel straight into ${es.name}'s ${r.name}! (-${TUNNEL_COST} scrap)`);
  return true;
}

// ---------------------------------------------------------------------------
/** The catapults stand where they were built (one per engine room): put them back after the ship is rebuilt. */
export function placeCatapults(g) {
  g.objs = g.objs.filter((o) => o.kind !== 'catapult');
  const list = g.ship.catapults || [];
  g.ship.catapults = list.filter((k) => g.rooms.some((r) => r.owner === 'us' && r.type === 'engine' && r.sx === k.sx && r.sy === k.sy));
  for (const k of g.ship.catapults) {
    const r = g.rooms.find((x) => x.owner === 'us' && x.type === 'engine' && x.sx === k.sx && x.sy === k.sy);
    g.objs.push({ id: uid(), kind: 'catapult', owner: 'us', sx: k.sx, sy: k.sy, x: (r.x0 + rw(r) - 2.2) * TILE, y: (r.y0 + rh(r) - 2) * TILE });
  }
}
export const catapultAt = (g, o) => (g.ship.catapults || []).find((k) => k.sx === o.sx && k.sy === o.sy);

/** Angie builds one in this engine room. */
export function buildCatapult(g, c, room) {
  if (c.cls !== 'engineer' || !gearLevel(c, 'catapult') || room?.owner !== 'us' || room.type !== 'engine') return false;
  if ((g.ship.catapults || []).some((k) => k.sx === room.sx && k.sy === room.sy)) return false;
  if (g.ship.scrap < CATAPULT_COST) { g.fx({ t: 'text', x: c.x, y: c.y - 24, text: `need ${CATAPULT_COST} scrap`, color: '#ff9080' }); return false; }
  g.ship.scrap -= CATAPULT_COST;
  (g.ship.catapults ||= []).push({ sx: room.sx, sy: room.sy, cd: 0 });
  placeCatapults(g);
  g.log('ship', `🏹 ${c.name} built a crew catapult in the ${room.name}! Step up to it (E) and get thrown into their ship.`);
  g.fx({ t: 'clang', x: c.x, y: c.y });
  return true;
}

/** Where it can throw you: any room of a docked enemy ship except their vault. */
export function catapultTargets(g) {
  const out = [];
  for (const es of fighting(g)) for (const ri of es.rooms) { const r = g.rooms[ri]; if (r && !r.gone && r.type !== 'vault' && !r.vault) out.push({ room: ri, name: `${es.name}: ${r.name}` }); }
  return out;
}
/** Whoever's standing at it gets thrown into that room. */
export function launch(g, c, cat, ri) {
  const k = cat && catapultAt(g, cat), r = g.rooms[ri];
  if (!k || !r || !c.alive || c.fling || Math.hypot(cat.x - c.x, cat.y - c.y) > 44) return false;
  if (!catapultTargets(g).some((x) => x.room === ri)) return false;
  if (k.cd > 0) { g.fx({ t: 'text', x: c.x, y: c.y - 24, text: `winding up: ${Math.ceil(k.cd)}s`, color: '#ffd080' }); return false; }
  const eng = g.crew.filter((x) => x.cls === 'engineer').reduce((a, x) => Math.max(a, gearLevel(x, 'catapult')), 1);
  k.cd = CATAPULT_CD[Math.min(CATAPULT_CD.length, eng) - 1];
  const to = roomPoint(r, g.rng);
  c.fling = { x0: c.x, y0: c.y, x1: to.x, y1: to.y, t: 0, dur: 1.3, spin: g.rng.chance(0.5) ? 1 : -1, hp0: c.hp, soft: true };
  c.riding = null; c.hose = null; c.hosing = 0; c.atHelm = false; c.kart = null;
  g.fx({ t: 'catapult', x: cat.x, y: cat.y, id: c.id });
  g.log('combat', `🏹 ${c.name} is CATAPULTED into ${r.name}!`);
  return true;
}
export function catapultTick(g, dt) { for (const k of g.ship.catapults || []) if (k.cd > 0) k.cd -= dt; }
