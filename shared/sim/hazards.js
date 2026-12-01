// The tunnel never lets up. Every few seconds (never much more than ten, and less the deeper we are)
// something happens to the ship, without asking anybody: a dirt storm, a water leak, a fire dropping out of
// the roof, critters digging in, sparks, a power surge... Some of it is aimed at one job (a leak for the
// engineer, dirt for the janitor, dazed monsters for the trainer), so every class gets swamped now and then.
// And sometimes it's good: a gold vein, an amethyst vein, a diamond motherload, showering the ship with
// gems that sink into the dirt if nobody grabs them (fanfare, and a scramble).
import { TILE, T, GEMS } from './data.js';
import { roomPoint, roomCenter } from './grid.js';
import { addMess, igniteRoom, damageSystem, rainPickup, hitTile, roomAt } from './combat.js';
import { clamp, uid, dist } from './util.js';

/**
 * Seconds until the next thing happens: shorter the deeper we are, longer with a small crew (a big crew can
 * take more), and a fight is busy enough already.
 */
export function crewFactor(g) {
  const n = g.crew.filter((c) => c.alive && c.cls !== 'urchid').length;
  return clamp(1.75 - 0.08 * n, 0.9, 1.5);
}
export function hazardGap(g) {
  const base = clamp(11.5 - 0.17 * (g.level || 1), 4.2, 11.5);
  return base * crewFactor(g) * g.rng.range(0.7, 1.15) * (g.phase === 'encounter' ? 1.6 : 1);
}
/** How many burst pipes can be going at once (one per three crew, at least one). */
const leakCap = (g) => Math.max(1, Math.floor(g.crew.filter((c) => c.alive && c.cls !== 'urchid').length / 3));

const has = (g, cls) => g.crew.some((c) => c.cls === cls && c.alive);
const ourRooms = (g) => g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.sys);

/** What can happen now, and how likely (the class-specific ones only when that class is aboard). */
function pool(g) {
  const t = g.tier, deep = 1 + 0.25 * t;
  return {
    dirtstorm: 3 * (has(g, 'mrclean') ? 1.6 : 1) * (has(g, 'farmer') ? 1.3 : 1),
    firedrop: 2.2 * deep,
    leak: g.objs.filter((o) => o.kind === 'leak').length >= leakCap(g) ? 0 : has(g, 'engineer') ? 2 : 0.8,
    sparks: (has(g, 'engineer') ? 2.4 : 1.2) * deep,
    critters: 2.6 * deep,
    rockfall: 1.6 * deep,
    surge: has(g, 'scientist') ? 1.8 : 0.5,
    dazed: has(g, 'trainer') ? 2.2 : 0,
    spoil: has(g, 'chef') ? 1.4 : 0,
    blight: has(g, 'farmer') ? 1.4 : 0,
    sneak: has(g, 'guard') && g.ship.gems + (g.ship.goldBars || 0) > 0 ? 1.4 : 0,
    // the good ones
    goldvein: 1.5,
    amethyst: t >= 1 ? 1.1 : 0.3,
    motherload: t >= 2 ? 0.5 + 0.15 * t : 0.08,
  };
}

/** Run the hazard clock (descent and fights; never in port, a briefing, a story beat or the tutorial). */
export function hazardTick(g, dt) {
  if (g.tutorial || g.storyOpen || g.storyMode || !(g.phase === 'descent' || g.phase === 'encounter')) return;
  if (g.phase === 'descent' && g.descent?.stranded) return;
  g.hazT = (g.hazT ?? hazardGap(g)) - dt;
  if (g.hazT > 0) return;
  g.hazT = hazardGap(g);
  hazard(g, g.rng.weighted(pool(g)));
}

/** One thing happens. (Exported so tests and events can set one off.) */
export function hazard(g, id) {
  const rooms = ourRooms(g);
  if (!rooms.length) return;
  const t = g.tier, rng = g.rng;
  const say = (kind, text) => g.log(kind, text);
  g.lastHazard = { id, at: g.time };
  switch (id) {
    case 'dirtstorm': {
      const n = 2 + (t >= 2 ? 1 : 0) + (rng.chance(0.4) ? 1 : 0);
      for (let k = 0; k < n; k++) { const r = rng.pick(rooms); for (let j = 0; j < 4 + t; j++) { const p = roomPoint(r, rng); addMess(g, p.x, p.y, 'dirt', 1 + (rng.chance(0.3) ? 1 : 0)); } }
      say('alert', '🌪 A dirt storm blasts in through the vents! Dirt all over the ship.');
      g.fx({ t: 'hazard', id, x: roomCenter(rooms[0]).x, y: roomCenter(rooms[0]).y });
      break;
    }
    case 'firedrop': {
      const n = 1 + (t >= 2 ? 1 : 0) + (t >= 4 && rng.chance(0.5) ? 1 : 0);
      for (let k = 0; k < n; k++) igniteRoom(g, rng.pick(rooms), 1 + (t >= 3 ? 1 : 0));
      say('alert', '🔥 Burning slag drips through the roof!');
      break;
    }
    case 'leak': {
      const r = rng.pick(rooms), p = roomPoint(r, rng);
      g.objs.push({ id: uid(), kind: 'leak', x: p.x, y: p.y, fix: 0, t: 0 });
      say('alert', `💦 A pipe bursts in the ${r.name}! It's draining the vat and shorting the system. Hold R next to it to patch it.`);
      g.fx({ t: 'hazard', id, x: p.x, y: p.y });
      break;
    }
    case 'sparks': {
      const n = 2 + (t >= 2 ? 1 : 0);
      for (let k = 0; k < n; k++) { const r = rng.pick(rooms); damageSystem(g, r, r.sys.max * rng.range(0.2, 0.4)); g.fx({ t: 'spark', x: r.station.x, y: r.station.y }); }
      say('alert', '⚡ A short circuit sparks through the ship! Systems damaged.');
      break;
    }
    case 'critters': case 'dazed': {
      const types = g.roster.map((x, i) => [x, i]).filter(([x]) => x.creature && x.tier <= t);
      if (!types.length) return;
      const r = rng.pick(rooms), n = (id === 'dazed' ? 3 : 2) + Math.round(t * 0.8) + (rng.chance(0.4) ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const p = roomPoint(r, rng);
        const m = g.spawnMob(rng.pick(types)[1], p.x, p.y, { wild: true, markable: false });
        if (id === 'dazed' && m) { m.hp = m.maxHp * 0.3; m.stunT = 3; }   // (half-beaten already: perfect for a capture cube)
      }
      say('alert', id === 'dazed' ? `🐾 A pack of dazed wild creatures tumbles into the ${r.name}: weak, and ripe for catching!` : `🐛 Critters dig in through the ${r.name} wall!`);
      g.fx({ t: 'hazard', id, x: roomCenter(r).x, y: roomCenter(r).y });
      break;
    }
    case 'rockfall': {
      const hull = (g.hullTiles || []).filter((i) => g.grid.tiles[i] === T.HULL);
      for (let k = 0; k < 2 + Math.min(3, t); k++) { if (!hull.length) break; const i = rng.pick(hull); hitTile(g, i % g.W, (i / g.W) | 0, 50 + 25 * t, { hull: true }); }
      if (!g.storyMode) g.ship.hull = Math.max(1, g.ship.hull - (3 + 3 * t));
      say('alert', '🪨 Rocks hammer the hull!');
      g.fx({ t: 'hazard', id });
      break;
    }
    case 'surge': {
      g.ship.bubble = 0; g.ship.bubbleT = 0;
      const lab = rooms.find((r) => r.type === 'lab' || r.type === 'shield');
      if (lab) damageSystem(g, lab, lab.sys.max * 0.35);
      say('alert', '⚡ A power surge! The bubbles pop and the lab fizzes.');
      g.fx({ t: 'hazard', id });
      break;
    }
    case 'spoil': {
      const s = g.ship; let lost = 0;
      for (const k of Object.keys(s.food)) if (k !== 'crops' && s.food[k] > 0 && rng.chance(0.5)) { s.food[k]--; lost++; }
      const r = rooms.find((x) => x.type === 'kitchen') || rng.pick(rooms);
      for (let j = 0; j < 3; j++) { const p = roomPoint(r, rng); addMess(g, p.x, p.y, 'gore', 1); }
      say('alert', `🤢 The galley cooler conks out: ${lost ? `${lost} food spoiled and ` : ''}there's a stink everywhere.`);
      break;
    }
    case 'blight': {
      let n = 0;
      for (const p of g.ship.farm.plots) if (p.stage >= 2 && rng.chance(0.6)) { p.stage = 1; p.t = 0; n++; }
      const r = rooms.find((x) => x.type === 'farm') || rng.pick(rooms);
      for (let j = 0; j < 4; j++) { const p = roomPoint(r, rng); addMess(g, p.x, p.y, 'dirt', 1); }
      say('alert', `🦗 Blight in the dirt farm!${n ? ` ${n} crops wilt back to sprouts.` : ''} And dirt everywhere.`);
      break;
    }
    case 'sneak': {
      const ti = g.roster.findIndex((x) => x.thiefId === 'thief');
      const v = rooms.find((x) => x.type === 'vault') || rng.pick(rooms);
      if (ti < 0) return;
      for (let k = 0; k < 2 + (t >= 2 ? 1 : 0); k++) { const p = roomPoint(v, rng); g.spawnMob(ti, p.x, p.y, { wild: false }); }
      say('alert', `🥷 Thieves tunnel up right into the ${v.name}!`);
      break;
    }
    case 'goldvein': case 'amethyst': case 'motherload': {
      const sub = id === 'goldvein' ? 'gold' : id === 'amethyst' ? 'amethyst' : 'diamond';
      const n = (id === 'motherload' ? 12 : 14) + t * 3;
      for (let k = 0; k < n; k++) {
        const r = rng.pick(rooms), p = roomPoint(r, rng);
        const q = rainPickup(g, p.x, p.y, 'gem', 1, sub);
        q.ttl = 28;   // (they sink back into the dirt: grab them!)
      }
      // a gold vein now and then coughs up a real bar
      if (id === 'goldvein' && t >= 1 && rng.chance(0.3)) { const r = rng.pick(rooms), p = roomPoint(r, rng); g.objs.push({ id: uid(), kind: 'crate', gold: true, bars: 1 + (rng.chance(0.3) ? 1 : 0), x: p.x, y: p.y, owner: 'us' }); }
      const name = { goldvein: 'A GOLD VEIN', amethyst: 'AN AMETHYST VEIN', motherload: 'THE DIAMOND MOTHERLOAD' }[id];
      say('loot', `🎺 ${name}! ${GEMS[sub].name[0].toUpperCase() + GEMS[sub].name.slice(1)} is pouring into the ship. Grab it before it sinks back into the dirt (28s)!`);
      g.fx({ t: 'motherload', id, name, sub });
      break;
    }
  }
}

/** Burst pipes: they drain the vat (gently: several at once don't add up fully) and wear down their room's system until patched. */
export function leakTick(g, dt) {
  const leaks = g.objs.filter((o) => o.kind === 'leak');
  if (!leaks.length) return;
  g.ship.water = Math.max(0, (g.ship.water || 0) - LEAK_DRAIN * Math.sqrt(leaks.length) * dt);
  for (const o of leaks) {
    o.t += dt;
    const r = g.rooms[roomAt(g, o)];
    if (r?.sys && r.owner === 'us') damageSystem(g, r, 1.4 * dt);
    if (g.rng.chance(dt * 0.8)) addMess(g, o.x + g.rng.range(-20, 20), o.y + g.rng.range(-20, 20), 'dirt', 1);
  }
}
export const LEAK_DRAIN = 0.75;   // water a second (it was 2.5 a leak)
/**
 * Holding the repair key (or E) next to a burst pipe patches it: the engineer (or anyone helping the engineer)
 * in under 2 seconds, anyone else in about 4. Returns true when there was a leak to work on.
 */
export function patchLeak(g, c, dt) {
  let o = null, bd = 50 * 50;
  for (const x of g.objs) if (x.kind === 'leak') { const d = (x.x - c.x) ** 2 + (x.y - c.y) ** 2; if (d < bd) { bd = d; o = x; } }
  if (!o) return false;
  o.fix += dt * (c.cls === 'engineer' || helpingAs(g, c, 'engineer') ? 0.6 : 0.25);
  c.repairing = 0.2;
  if (o.fix >= 1) {
    g.objs.splice(g.objs.indexOf(o), 1);
    g.fx({ t: 'text', x: o.x, y: o.y - 20, text: 'patched!', color: '#a0e0ff' }); g.fx({ t: 'hiss', x: o.x, y: o.y });
    g.stats.repairs = (g.stats.repairs || 0) + 1;
  }
  return true;
}

// ---------------------------------------------------------------------------
// HELP! A swamped crew member calls for help: for a while everybody else gets their powers.
export const HELP = { time: 90, cooldown: 30 };   // (a toggle: on until you switch it off, or 90 seconds; then a short cooldown)
/** The job each class shouts for help with. */
export const HELP_TASKS = {
  pilot: 'flying', engineer: 'repairs', urchid: 'insults', guard: 'the vault', chef: 'cooking', mrclean: 'cleaning and fires', missiletech: 'the guns',
  commando: 'the fighting', farmer: 'the farm', scientist: 'the lab', dog: 'sniffing out trouble', chameleon: 'sneaking', trainer: 'catching monsters',
  jorbal: 'the bubbles', vaelift: 'guarding', agent: 'the mission', slots: 'the luck',
};
/** Is `c` lending a hand with this class's job right now (someone of that class called for help)? */
export function helpingAs(g, c, cls) {
  const h = g?.help;
  return !!h && h.cls === cls && g.time < h.until && c.id !== h.by;
}
