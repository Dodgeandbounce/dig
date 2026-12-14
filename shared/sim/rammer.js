// RAMMERS: ships that aren't interested in docking. They just want to smash into us, over and over.
// While one's at it, the pilot picks (at the helm, or the buttons):
//  - STEER AWAY: the ship slews aside. Some charges miss outright; the rest glance off (we take a little,
//    they take less).
//  - DRIVE INTO THEM: hull against hull. The stronger hull (what's left of it, and how thick) takes less
//    and gives more.
// Nobody steering (no pilot, or the bridge is wrecked) and we just sit there and take it.
// Whichever ship loses HALF its hull to the ramming first is broken into: the other one's nose punches
// through and the ships are joined, so it turns into a boarding fight (both ways).
import { TILE, T } from './data.js';
import { hitTile } from './combat.js';
import { sec } from './secrets.js';
import { clamp } from './util.js';

export const RAM_CHANCE = 0.2;   // (a fighting ship from level 3 on is a rammer this often)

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

/** It's in range and charging (called every frame for a ramming ship). */
export function rammerTick(g, es, dt) {
  const s = g.ship;
  es.lunge = Math.max(0, (es.lunge || 0) - dt * 1.4);
  es.ramT -= dt;
  if (es.ramT > 0) return;
  es.ramT = g.rng.range(4.5, 6.5);
  const pilot = g.crew.find((c) => c.cls === 'pilot' && c.alive);
  let stance = 'hold';
  if (canSteer(g)) stance = pilot.human ? s.ramStance || 'hold' : botStance(g, es);
  const q = clamp(Math.sqrt(ramRatio(g, es)), 0.5, 2);
  let toUs, toThem, miss = false;
  if (stance === 'evade') {
    if (g.rng.chance(0.45)) { miss = true; toUs = 0; toThem = 0; }
    else { toUs = s.hullMax * 0.03; toThem = es.hullMax * 0.02; }
  } else if (stance === 'ram') { toUs = s.hullMax * 0.08 / q; toThem = es.hullMax * 0.12 * q; }
  else { toUs = s.hullMax * 0.08; toThem = es.hullMax * 0.03; }
  if (g.storyMode) toUs = 0;
  s.hull = Math.max(0, s.hull - toUs);
  es.hull = Math.max(0, es.hull - toThem);
  es.ramLossUs = (es.ramLossUs || 0) + toUs;
  es.lunge = stance === 'ram' ? 1.4 : 1;
  // where they hit: a hull tile on their side of us (dented, now and then holed)
  const at = hullFacing(g, es);
  if (at && !miss && toUs > 0) hitTile(g, at.x, at.y, toUs > s.hullMax * 0.05 && g.rng.chance(0.3) ? 9999 : 160, { hull: true });
  g.fx({ t: 'shipram', es: es.id, x: at ? (at.x + 0.5) * TILE : 0, y: at ? (at.y + 0.5) * TILE : 0, stance, miss, us: Math.round(toUs), them: Math.round(toThem) });
  if (miss) g.log('ship', `🛞 We swerve and ${es.name} grinds past!`);
  // half a hull gone: broken into
  if (es.hull <= es.hullMax * 0.5) breakThrough(g, es, 'us');
  else if (es.ramLossUs >= s.hullMax * 0.5 || s.hull <= 0) breakThrough(g, es, 'them');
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
