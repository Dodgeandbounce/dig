// RAMMERS: ships that aren't interested in docking. They just want to smash into us, over and over.
// While one's at it, the pilot picks (at the helm, or the buttons):
//  - STEER AWAY: the ship slews aside. Some charges miss outright; the rest glance off (we take a little,
//    they take less).
//  - DRIVE INTO THEM: hull against hull. The stronger hull (what's left of it, and how thick) takes less
//    and gives more.
// Nobody steering (no pilot, or the bridge is wrecked) and we just sit there and take it.
// It's a shoving match: their engines push one way, ours push back (driving into them pushes hardest),
// and whoever's winning the shove takes less from every crunch. Every crunch hurts BOTH hulls, and
// throws everything aboard (crew, boarders, loot on the floor) the way the shove is going.
// Whichever ship loses a QUARTER of its hull to the ramming first is broken into: the other one's nose
// punches through and the ships are joined, so it turns into a boarding fight (both ways).
import { TILE, T } from './data.js';
import { hitTile, moveActor } from './combat.js';
import { sec } from './secrets.js';
import { clamp } from './util.js';

export const RAM_CHANCE = 0.2;   // (a fighting ship from level 3 on is a rammer this often)
export const RAM_BREAK = 0.25;   // (lose this much of your hull to the ramming and you're broken into)
export const RAM_HIT = 0.055;    // (each crunch, as a share of the hull)

/** How hard each side hits: what's left of its hull, times how thick it is. Above 1: we're stronger. */
export function ramRatio(g, es) {
  const s = g.ship, pilot = g.crew.find((c) => c.cls === 'pilot');
  const ours = Math.max(1, s.hull) * (1 + 0.25 * (sec(pilot, 'ramjet') || 0)) * (1 + 0.1 * (s.up.plating || 0));
  const theirs = Math.max(1, es.hull) * (es.armor || 1);
  return ours / theirs;
}

/** Can the ship be steered right now (a pilot aboard, the bridge working)? */
export function canSteer(g) {
  const pilot = g.crew.find((c) => c.cls === 'pilot' && c.alive);
  const helm = g.rooms.find((r) => r.owner === 'us' && r.type === 'bridge');
  return !!(pilot && helm && helm.sys.hp > 0);
}

/** A bot pilot rams anything weaker and steers clear of anything stronger. */
export function botStance(g, es) { return ramRatio(g, es) >= 0.9 ? 'ram' : 'evade'; }

/** What we're doing about it: 'ram', 'evade', 'hold' (a human pilot who hasn't picked), or 'none' (nobody can steer). */
export function ramStanceNow(g, es) {
  if (!canSteer(g)) return 'none';
  const pilot = g.crew.find((c) => c.cls === 'pilot' && c.alive);
  return pilot.human ? g.ship.ramStance || 'hold' : botStance(g, es);
}
/** How hard each side's engines shove right now. */
export function ramForces(g, es, stance = ramStanceNow(g, es)) {
  const engines = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.type === 'engine' && r.sys?.hp > 0).length;
  const ours = { ram: 1.3, evade: 0.75, hold: 0.45, none: 0.15 }[stance] * clamp(0.6 + 0.25 * engines, 0.4, 1.5) * clamp(Math.sqrt(ramRatio(g, es)), 0.6, 1.6);
  const theirs = 0.6 + 0.6 * Math.max(0, es.hull) / (es.hullMax || 1);
  return { ours, theirs };
}

/** It's in range and charging (called every frame for a ramming ship). */
export function rammerTick(g, es, dt) {
  const s = g.ship;
  es.lunge = Math.max(0, (es.lunge || 0) - dt * 1.4);
  const stance = ramStanceNow(g, es);
  // the shoving match: + they're pushing us about, - we're pushing them
  const F = ramForces(g, es, stance);
  es.push = clamp((es.push || 0) + (F.theirs - F.ours) * dt * 0.3, -1, 1);
  es.stance = stance;
  es.ramT -= dt;
  if (es.ramT > 0) return;
  es.ramT = g.rng.range(4.5, 6.5);
  // a crunch: it hurts both hulls. Whoever's winning the shove gets the better of it.
  const q = clamp(Math.sqrt(ramRatio(g, es)), 0.6, 1.7), w = es.push;
  const glance = stance === 'evade' ? 0.55 : 1;
  let toUs = s.hullMax * RAM_HIT * (1 + 0.5 * w) / q * glance * (stance === 'none' ? 1.25 : 1);
  let toThem = es.hullMax * RAM_HIT * (1 - 0.5 * w) * q * glance * (stance === 'ram' ? 1.2 : 1);
  if (g.storyMode) toUs = 0;
  s.hull = Math.max(0, s.hull - toUs);
  es.hull = Math.max(0, es.hull - toThem);
  es.ramLossUs = (es.ramLossUs || 0) + toUs;
  es.ramLoss = (es.ramLoss || 0) + toThem;
  es.lunge = stance === 'ram' ? 1.4 : 1;
  // where they hit: a hull tile on their side of us (dented, now and then holed)
  const at = hullFacing(g, es);
  if (at && toUs > 0) hitTile(g, at.x, at.y, toUs > s.hullMax * 0.06 && g.rng.chance(0.3) ? 9999 : 160, { hull: true });
  shove(g, es, stance);
  g.fx({ t: 'shipram', es: es.id, x: at ? (at.x + 0.5) * TILE : 0, y: at ? (at.y + 0.5) * TILE : 0, stance, push: w, us: Math.round(toUs), them: Math.round(toThem) });
  g.fx({ t: 'shake', amt: 10 + 8 * Math.abs(w) });
  // the first to lose a quarter of its hull to it is broken into
  const fu = es.ramLossUs / s.hullMax, ft = es.ramLoss / es.hullMax;
  if (s.hull <= 0) breakThrough(g, es, 'them');
  else if (fu >= RAM_BREAK || ft >= RAM_BREAK) breakThrough(g, es, ft >= fu ? 'us' : 'them');
}

/** The crunch throws everything aboard the way the shove is going (and sideways, if we're swerving). */
function shove(g, es, stance) {
  const into = es.side === 'top' ? 1 : -1;               // (their nose is coming in from above: down; from below: up)
  const dir = (es.push || 0) >= 0 ? into : -into;         // (we're winning the shove: we're the ones driving in)
  const k = 240 * (0.6 + Math.abs(es.push || 0));
  const side = stance === 'evade' ? (g.rng.chance(0.5) ? 1 : -1) * k * 0.6 : 0;
  const B = g.box;
  const aboard = (a) => B && a.x >= B.x0 * TILE && a.x <= (B.x1 + 1) * TILE && a.y >= B.y0 * TILE && a.y <= (B.y1 + 1) * TILE;
  for (const c of g.crew) if (c.alive && !c.atHelm && aboard(c)) { c.kx = (c.kx || 0) + side; c.ky = (c.ky || 0) + dir * k; }
  for (const m of g.mobs) if (m.alive && !m.boss && m.speed !== 0 && aboard(m)) { m.kx = (m.kx || 0) + side; m.ky = (m.ky || 0) + dir * k; }
  // loose loot skids across the floor
  for (const p of g.pickups) if (p.z === 0 && aboard(p)) { const a = { x: p.x, y: p.y, r: 4 }; for (let s = 0; s < 4; s++) moveActor(g, a, side * 0.03, dir * k * 0.03); p.x = a.x; p.y = a.y; }
}

function hullFacing(g, es) {
  const B = g.box, top = es.side === 'top';
  const xMid = es.rect ? es.rect.x0 + es.rect.w / 2 : (B.x0 + B.x1) / 2;
  let best = null, bd = Infinity;
  for (const i of g.hullTiles || []) {
    const x = i % g.W, y = (i / g.W) | 0;
    if (g.grid.tiles[i] !== T.HULL || (top ? y > B.y0 + 1 : y < B.y1 - 1)) continue;
    const d = Math.abs(x - xMid) + g.rng() * 6;
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}

/** One of us is through: the ships lock together and it's a boarding fight. */
export function breakThrough(g, es, who) {
  es.ramming = false; es.rammer = false;
  if (who === 'us') { es.rammed = true; g.log('alert', `💥 We smashed clean through ${es.name}'s hull! Our nose is buried in it. BOARD THEM!`); }
  else { es.rammedUs = true; g.log('alert', `💥 ${es.name} has smashed through our hull! They're boarding!`); }
  g.dockShip(es);
}
