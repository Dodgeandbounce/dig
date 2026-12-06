// THE HOT VANITY SHOP. Never mentioned anywhere in the game until you've earned it.
//
// Max every class star AND every secret star of a class, and that class's vanity tree unlocks on your
// ACCOUNT, for good: every run you ever play as that class can wear it. Each tree is pure looks (hats,
// outfits, particles, trails, auras), bought with Style, which every finished run pays into your account.
// Own every item of every class and the grand super secret ultimate galaxy secret of all secrets opens:
// golden particle halos, rainbow-fading styles, a name in pure shiny gold or rainbow, and your name in the
// credits: "[you], [class], [score], 'I did go!'".
//
// Pure data and pure functions on an account object, shared by the browser (solo, kept in localStorage)
// and the server (online, kept with the player).
import { CLASSES, CLASS_ORDER, CLASS_UP_MAX, SECRET_UPGRADES, SECRET_MAX } from './sim/data.js';

// Every class gets its own six-piece tree: tier 1 (a hat and an outfit), tier 2 (a particle and a trail),
// tier 3 (an aura and its legendary headgear). Names and colours are the class's own.
const THEMES = {
  pilot:       ['Aviator Cap', 'aviator', 'Sky Ace Jacket', '#6a8cff', 'Contrail Sparks', 'spark', 'Jet Wash', 'smoke', 'Afterburner Aura', '#ff8a30', 'Ace of the Deep Crown', 'crown'],
  engineer:    ['Hard Hat', 'hardhat', 'Grease Monkey Overalls', '#3a6ad0', 'Flying Bolts', 'bolt', 'Oil Slick', 'ink', 'Overclocked Aura', '#ffd040', 'Golden Gearhead', 'gearcrown'],
  urchid:      ['Fancy Fez', 'fez', 'Lounge Robe', '#9a3ac0', 'Coconut Drops', 'coconut', 'Lazy Bubbles', 'bubble', 'Smug Aura', '#e060ff', 'The Urchid Supreme', 'crown'],
  guard:       ['Plumed Helm', 'plume', 'Vault Plate', '#8a8a9a', 'Gem Glints', 'gem', 'Shield Echo', 'glitter', 'Bulwark Aura', '#60c0ff', 'Warden\'s Great Helm', 'greathelm'],
  chef:        ['Toque Blanche', 'toque', 'Head Chef Whites', '#f0f0f0', 'Spice Puffs', 'spice', 'Sizzle Trail', 'fire', 'Five-Star Aura', '#ffb040', 'The Golden Ladle', 'goldtoque'],
  mrclean:     ['Squeaky Bandana', 'bandana', 'Spotless Jumpsuit', '#40c0a0', 'Soap Bubbles', 'bubble', 'Shine Trail', 'glitter', 'Pristine Aura', '#80ffff', 'Halo of Hygiene', 'halo'],
  missiletech: ['Blast Goggles', 'goggles', 'Ordnance Vest', '#a04030', 'Ember Shower', 'ember', 'Exhaust Plume', 'smoke', 'Warhead Aura', '#ff4020', 'Nuclear Crown', 'nukecrown'],
  commando:    ['Red Headband', 'headband', 'Jungle Camo', '#4a6a2a', 'Shell Casings', 'casing', 'War Paint Smear', 'ink', 'Rambo Aura', '#ff6040', 'Beret of Legend', 'beret'],
  farmer:      ['Straw Hat', 'straw', 'Prize Overalls', '#6a8a30', 'Falling Leaves', 'leaf', 'Pollen Trail', 'glitter', 'Harvest Aura', '#c0e040', 'Corn King Crown', 'corncrown'],
  scientist:   ['Wild Hair Wig', 'wildhair', 'Lab Coat Deluxe', '#e0f0ff', 'Atom Orbits', 'atom', 'Chemical Drip', 'slime', 'Eureka Aura', '#60ffb0', 'Brain in a Jar', 'brainjar'],
  dog:         ['Party Bandana', 'bandana', 'Golden Coat', '#e0b040', 'Paw Prints', 'paw', 'Wagging Sparkles', 'glitter', 'Good Boy Aura', '#ffe080', 'Crown of the Goodest Boy', 'crown'],
  chameleon:   ['Shadow Hood', 'hood', 'Prism Scales', '#40e0a0', 'Color Shimmer', 'shimmer', 'Vanish Trail', 'ghost', 'Ghost Aura', '#a0ffe0', 'Mask of a Thousand Faces', 'mask'],
  trainer:     ['Trainer Cap', 'cap', 'Champion Jacket', '#d04040', 'Cube Sparkles', 'cube', 'Pawprint Trail', 'paw', 'Champion Aura', '#ffd040', 'League Master Crown', 'crown'],
  jorbal:      ['Bubble Helmet', 'bubblehelm', 'Tide Suit', '#40a0e0', 'Rising Bubbles', 'bubble', 'Current Trail', 'wave', 'Deep Sea Aura', '#40e0ff', 'Coral Crown', 'coralcrown'],
  vaelift:     ['Rune Hood', 'hood', 'Starweave Robe', '#5040a0', 'Rune Sparks', 'rune', 'Arcane Trail', 'glitter', 'Phase Aura', '#a080ff', 'Astral Diadem', 'diadem'],
  agent:       ['Fedora', 'fedora', 'Midnight Tux', '#202030', 'Gold Coins', 'coin', 'Shadow Trail', 'ghost', 'License Aura', '#ffd040', 'Crown Jewels', 'crown'],
  slots:       ['Lucky Visor', 'visor', 'Jackpot Suit', '#c02060', 'Coin Fountain', 'coin', 'Neon Trail', 'neon', 'Jackpot Aura', '#ff40c0', 'Triple-Seven Crown', 'sevencrown'],
};
const COSTS = [40, 40, 90, 90, 160, 160];
/** Every class's tree: [{ id, cls, slot, name, cost, tier, shape | color | kind }] (six of them, in order). */
export const VANITY = Object.fromEntries(CLASS_ORDER.map((cls) => {
  const T = THEMES[cls] || THEMES.pilot;
  return [cls, [
    { id: `${cls}-hat`, slot: 'hat', name: T[0], shape: T[1], tier: 1 },
    { id: `${cls}-outfit`, slot: 'outfit', name: T[2], color: T[3], tier: 1 },
    { id: `${cls}-particle`, slot: 'particle', name: T[4], kind: T[5], tier: 2 },
    { id: `${cls}-trail`, slot: 'trail', name: T[6], kind: T[7], tier: 2 },
    { id: `${cls}-aura`, slot: 'aura', name: T[8], color: T[9], tier: 3 },
    { id: `${cls}-crown`, slot: 'hat', name: T[10], shape: T[11], tier: 3, legendary: true },
  ].map((it, k) => ({ ...it, cls, cost: COSTS[k] }))];
}));
export const VANITY_SLOTS = ['hat', 'outfit', 'particle', 'trail', 'aura'];
export const itemOf = (id) => { for (const cls in VANITY) { const it = VANITY[cls].find((x) => x.id === id); if (it) return it; } return null; };
const ALL_ITEMS = Object.values(VANITY).flat();

/** A fresh account (nothing unlocked: the shop doesn't even exist yet). */
export const newAccount = () => ({ style: 0, classes: [], owned: [], equip: {}, god: null, runs: [] });
/** Fill in an old/partial account. */
export function norm(a) {
  a ||= {};
  return { style: Math.max(0, a.style | 0), classes: [...new Set((a.classes || []).filter((c) => VANITY[c]))], owned: [...new Set((a.owned || []).filter((id) => itemOf(id)))],
    equip: a.equip && typeof a.equip === 'object' ? a.equip : {}, god: a.god && typeof a.god === 'object' ? a.god : null, runs: Array.isArray(a.runs) ? a.runs.slice(-40) : [] };
}
/** Two copies of the same account (say, this browser's and the server's): everything either one has. */
export function merge(a, b) {
  a = norm(a); b = norm(b);
  const m = { style: Math.max(a.style, b.style), classes: [...new Set([...a.classes, ...b.classes])], owned: [...new Set([...a.owned, ...b.owned])], equip: { ...a.equip, ...b.equip }, god: b.god || a.god, runs: [...new Set([...a.runs, ...b.runs])].slice(-40) };
  if (isGod(m) && !m.god) m.god = { name: 'gold', halo: true, rainbow: false };
  return m;
}

/** Has this crew member maxed every class star and every secret star? (That's what opens a class's tree.) */
export function allMaxed(c) {
  if (!c?.upgrades) return false;
  const B = c.bless || 0;
  if (!c.upgrades.every((u) => u - B >= CLASS_UP_MAX)) return false;
  const defs = SECRET_UPGRADES[c.cls] || [];
  return defs.length > 0 && defs.every((d) => (c.secret?.[d.id] || 0) >= SECRET_MAX);
}
/** Open a class's tree on the account (and a little Style to get started). */
export function unlockClass(a, cls) {
  a = norm(a);
  if (!VANITY[cls] || a.classes.includes(cls)) return a;
  a.classes.push(cls); a.style += 200;
  return a;
}
/** Can this item be bought now (its class is open, the tier below is complete, enough Style)? */
export function canBuy(a, id) {
  const it = itemOf(id); if (!it) return 'No such thing';
  if (!a.classes.includes(it.cls)) return 'Locked';
  if (a.owned.includes(id)) return 'Owned';
  const below = VANITY[it.cls].filter((x) => x.tier < it.tier);
  if (below.some((x) => !a.owned.includes(x.id))) return `Finish tier ${it.tier - 1} first`;
  if (a.style < it.cost) return `Needs ${it.cost} Style`;
  return null;
}
export function buy(a, id) {
  a = norm(a);
  const why = canBuy(a, id); if (why) return { a, error: why };
  const it = itemOf(id);
  a.style -= it.cost; a.owned.push(id);
  a.equip[it.cls] = { ...(a.equip[it.cls] || {}), [it.slot]: id };   // (wear it straight away)
  if (isGod(a) && !a.god) a.god = { name: 'gold', halo: true, rainbow: false };
  return { a };
}
/** Put something on (or take it off: id null). */
export function equip(a, cls, slot, id) {
  a = norm(a);
  if (!VANITY_SLOTS.includes(slot)) return a;
  if (id != null) { const it = itemOf(id); if (!it || it.cls !== cls || it.slot !== slot || !a.owned.includes(id)) return a; }
  a.equip[cls] = { ...(a.equip[cls] || {}), [slot]: id ?? null };
  return a;
}
/** The god tier: every single item owned. */
export const isGod = (a) => ALL_ITEMS.every((it) => a.owned.includes(it.id));
export function setGod(a, opts) {
  a = norm(a);
  if (!isGod(a)) return a;
  a.god = { name: opts.name === 'rainbow' ? 'rainbow' : 'gold', halo: opts.halo !== false, rainbow: !!opts.rainbow };
  return a;
}
/** A finished run pays Style into the account (once per run). */
export function addRun(a, key, score, won) {
  a = norm(a);
  if (!key || a.runs.includes(key)) return a;
  a.runs.push(key); if (a.runs.length > 40) a.runs.shift();
  a.style += Math.max(5, Math.floor((score || 0) / 300)) + (won ? 40 : 0);
  return a;
}
/** What a crew member of this class looks like on this account: the pieces worn, and the god-tier extras. */
export function lookFor(a, cls) {
  a = norm(a);
  const e = a.equip[cls] || {}, look = {};
  if (a.classes.includes(cls)) for (const slot of VANITY_SLOTS) { const it = e[slot] && itemOf(e[slot]); if (it && a.owned.includes(it.id) && it.cls === cls) look[slot] = it.id; }
  if (isGod(a) && a.god) { look.god = true; look.name = a.god.name; if (a.god.halo) look.halo = true; if (a.god.rainbow) look.rainbow = true; }
  return look;
}
/** Keep only what's real in a look sent to the game (ids that exist and belong to the class; flags as flags). */
export function cleanLook(look, cls) {
  const out = {};
  if (!look || typeof look !== 'object') return out;
  for (const slot of VANITY_SLOTS) { const it = look[slot] && itemOf(look[slot]); if (it && it.cls === cls && it.slot === slot) out[slot] = it.id; }
  if (look.god) { out.god = true; out.name = look.name === 'rainbow' ? 'rainbow' : 'gold'; if (look.halo) out.halo = true; if (look.rainbow) out.rainbow = true; }
  return out;
}
export { CLASSES };
