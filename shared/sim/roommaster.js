// Keen the Guard is also the ROOM MASTER. When somebody new wants to sign on and the ship has no slot left
// for their room, Keen decides which room gets torn out to make space (a bot Keen picks the least useful one).
// At a port Keen can also tear rooms out to reorganize the ship, but only once it's FULL (no slot left to
// build on), and the rooms the ship leans on (water, power, engines...) come with a warning first.
// Anyone standing in a room when it goes is moved to the room next door.
import { CLASSES, ROOMS, TILE, T, roomSize } from './data.js';
import { roomPoint, roomCenter } from './grid.js';

/** Rooms the ship leans on: tearing one out asks twice (what we'd lose). */
export const CRITICAL_ROOMS = {
  vat: 'the Water Vat feeds the fire hose in every room',
  power: 'the Power Core holds power cells for the guns and systems',
  engine: 'engines move the ship (fewer = slower, and easier to catch)',
  shield: 'the Bubble Generator is the bubble defense against enemy guns',
  weapons: 'the D-Weapons Bay fires our guns and missiles',
  hall: 'the Feeder Hall pulls in gems, ore and food while we drill',
  lab: 'the Laboratory routes power cells',
  quarters: 'Crew Quarters are where the crew gets back up when they go down',
  vault: 'the Vault holds the gems and gold',
  kitchen: 'the Galley is where the food comes from',
};
/** Is the ship full (not even a corridor's slot left to build on)? Keen only tears rooms out then. */
export const shipFull = (g) => g.freeSlots('corridor').length === 0;

/** Rooms can't go if the ship can't run without them: the bridge, the last engine, any crew member's only room. */
export function removableRooms(g) {
  const keep = new Set(['bridge', 'reactor']);
  const count = (t) => g.ourRooms.filter((r) => r.type === t).length;
  return g.ourRooms.map((r, i) => i).filter((i) => {
    const r = g.ourRooms[i];
    if (keep.has(r.type)) return false;
    if (r.type === 'engine' && count('engine') <= 1) return false;
    if (count(r.type) <= 1 && g.crew.some((c) => CLASSES[c.cls]?.room === r.type)) return false;   // (somebody's station)
    return true;
  });
}
/** The roomMaster: Keen, alive and aboard. */
export const roomMaster = (g) => g.crew.find((c) => c.cls === 'guard' && c.alive) || null;

/** How little we'd miss a room (lower goes first when a bot Keen picks). */
function worth(g, r) {
  const n = g.ourRooms.filter((x) => x.type === r.type).length;
  const base = { corridor: 0, storage: 1, quarters: 2, armory: 3, closet: 3, kennel: 4, lab: 6, kitchen: 6, farm: 5, power: 7, engine: 8, weapons: 9, shield: 9 }[r.type] ?? 5;
  return base - (n - 1) * 2;
}

/** Tear out one of our rooms (index into ourRooms) and, if asked, put a class's room in where it fits. */
export function swapRoom(g, i, cls) {
  const old = g.ourRooms[i];
  if (!old || !removableRooms(g).includes(i)) return { error: "Keen won't tear that one out: the ship needs it" };
  const before = g.ourRooms.slice();
  const gone = g.rooms.find((r) => r.owner === 'us' && r.sx === old.sx && r.sy === old.sy && r.type === old.type);
  g.ourRooms.splice(i, 1);
  if (cls) {
    const type = CLASSES[cls].room;
    const slot = g.freeSlots(type).find((s) => s.sx === old.sx && s.sy === old.sy) || g.freeSlotNear(type);
    if (!slot) { g.ourRooms = before; return { error: `The ${ROOMS[type].name} won't fit there` }; }
    g.ourRooms.push({ type, sx: slot.sx, sy: slot.sy });
  }
  // furniture in the old room goes with it
  if (g.ship.furniture) g.ship.furniture = g.ship.furniture.filter((f) => !(f.sx === old.sx && f.sy === old.sy));
  g.layoutShip();
  g.recalcShip();
  if (gone) rehome(g, gone);
  return { removed: old };
}

/** Whoever was standing in a room that's gone goes to the nearest room still there (the one next door). */
function rehome(g, gone) {
  const x0 = gone.x0 * TILE, y0 = gone.y0 * TILE, x1 = (gone.x0 + gone.w) * TILE, y1 = (gone.y0 + gone.h) * TILE;
  const was = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const ours = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  const floorAt = (a) => g.grid.get(Math.floor(a.x / TILE), Math.floor(a.y / TILE)) === T.FLOOR;
  const near = ours.slice().sort((a, b) => Math.hypot(roomCenter(a).x - was.x, roomCenter(a).y - was.y) - Math.hypot(roomCenter(b).x - was.x, roomCenter(b).y - was.y));
  for (const a of [...g.crew, ...g.mobs.filter((m) => m.alive), ...(g.pickups || [])]) {
    if (a.x < x0 || a.x > x1 || a.y < y0 || a.y > y1) continue;
    if (floorAt(a)) continue;                          // (a new room went in right here: they're standing in it)
    const r = near[0]; if (!r) continue;
    const p = roomPoint(r, g.rng); a.x = p.x; a.y = p.y;
    if (a.team === 'crew' && a.cls) g.fx({ t: 'text', x: a.x, y: a.y - 20, text: `moved to the ${r.name}`, color: '#ccc' });
  }
}

/** Somebody wants to sign on but there's no room. Keen gets the call (a bot Keen just decides). */
export function askRoomMaster(g, cls) {
  const keen = roomMaster(g);
  const type = CLASSES[cls].room;
  if (!keen) { g.log('crew', `🦊 A ${CLASSES[cls].name} wanted to sign on, but the ship is full (and there's no Guard aboard to make room: Keen is the room master).`); return false; }
  const opts = removableRooms(g).filter((i) => fitsAfter(g, i, type));
  if (!opts.length) { g.log('crew', `🔑 ${keen.name} looks at every room: there's nothing that can go to make room for a ${ROOMS[type].name}. The ${CLASSES[cls].name} stays behind.`); return false; }
  if (!keen.human) {
    const i = opts.reduce((b, k) => (worth(g, g.ourRooms[k]) < worth(g, g.ourRooms[b]) ? k : b), opts[0]);
    return finishSwap(g, keen, i, cls);
  }
  g.roomAsk = { cls, by: keen.id };
  g.log('crew', `🔑 ${CLASSES[cls].name} wants to sign on, but the ship is full! ${keen.player || keen.name} (the room master) picks which room comes out for their ${ROOMS[type].name}.`);
  g.fx({ t: 'roomask', crew: keen.id, cls });
  return false;
}
/** Would the class's room fit if this room came out? */
export function fitsAfter(g, i, type) {
  const old = g.ourRooms.splice(i, 1)[0];
  const ok = g.freeSlots(type).length > 0;
  g.ourRooms.splice(i, 0, old);
  return ok;
}
export function finishSwap(g, keen, i, cls) {
  const old = g.ourRooms[i];
  const r = swapRoom(g, i, cls);
  if (r.error) return r;
  g.roomAsk = null;
  const c = g.addCrew(cls);
  g.port?.recruits.push(cls);
  g.log('loot', `🔑 ${keen.name} tears out the ${ROOMS[old.type].name} to make room. 🦊 ${c.name} the ${CLASSES[cls].name} signs on! (${ROOMS[CLASSES[cls].room].name} installed)`);
  g.fx({ t: 'recruit', cls, name: c.name });
  return { ok: true };
}

export const ROOM_COMMANDS = {
  /** Keen picks the room that comes out for the new arrival (or turns them away: room = null). */
  roomSwap(g, c, cmd) {
    const ask = g.roomAsk;
    if (!ask) return { error: 'Nobody is waiting for a room' };
    if (c.cls !== 'guard' && roomMaster(g)?.human) return { error: 'Only Keen (the room master) decides' };
    const pick = g.ourRooms[cmd.room | 0];
    if (cmd.room != null && pick && CRITICAL_ROOMS[pick.type] && !cmd.sure) return { error: `Are you sure? ${CRITICAL_ROOMS[pick.type]}` };
    if (cmd.room == null) { g.roomAsk = null; g.log('crew', `🔑 ${c.name} keeps the ship as it is. The ${CLASSES[ask.cls].name} stays behind.`); return; }
    return finishSwap(g, c, cmd.room | 0, ask.cls);
  },
  /** At a port, Keen can tear a room out to reorganize (it frees the slot to build something else). */
  demolish(g, c, cmd) {
    if (c.cls !== 'guard') return { error: 'Only Keen (the room master) tears rooms out' };
    if (g.phase !== 'port') return { error: 'Only in port' };
    if (!shipFull(g)) return { error: 'Keen only tears rooms out once the ship is full' };
    const old = g.ourRooms[cmd.room | 0];
    if (old && CRITICAL_ROOMS[old.type] && !cmd.sure) return { error: `Are you sure? ${CRITICAL_ROOMS[old.type]}` };
    const r = swapRoom(g, cmd.room | 0, null);
    if (r.error) return r;
    g.log('ship', `🔑 ${c.name} tears out the ${ROOMS[old.type].name}. The slot is free to build on.`);
  },
};
export { roomSize };
