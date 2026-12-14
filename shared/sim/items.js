// Loot: elemental weapons with class tags, ten rarities, and mythic weapons that come in six parts.
// Everybody has an inventory (you drop it when you go down). Every crew member has a personal chest in
// their own room that only they can open; the vault has chests the whole crew shares (the ship's
// storage). Enemy ships have chests too, and their boarders come over to empty ours: what they carry
// shows over their heads, they take it home, and once they have what they came for their pilot fires
// up the engines and they blast off into the dirt.
import { TILE, CLASSES, ROOMS } from './data.js';
import { roomPoint, rw, rh } from './grid.js';
import { uid } from './util.js';

export const RARITIES = [
  { id: 'common',      name: 'Common',       color: '#a0a0a0' },
  { id: 'uncommon',    name: 'Uncommon',     color: '#5ac85a' },
  { id: 'rare',        name: 'Rare',         color: '#4a66c8' },   // (navy)
  { id: 'ridiculous',  name: 'Ridiculous',   color: '#3a8aff' },
  { id: 'extreme',     name: 'Extreme',      color: '#30e0e0' },
  { id: 'epic',        name: 'Epic',         color: '#a050e0' },
  { id: 'hairraising', name: 'Hair-Raising', color: '#ff70c0' },
  { id: 'ohmy',        name: 'Oh-My',        color: '#f0e040' },
  { id: 'elite',       name: 'Elite',        color: '#ff9020' },
  { id: 'legendary',   name: 'Legendary',    color: 'rainbow' },
];
export const MYTHIC = { id: 'mythic', name: 'Mythic', color: 'mythic' };
export const rarityOf = (it) => (it?.mythic || it?.kind === 'part' ? MYTHIC : RARITIES[it?.r ?? 0]);

export const ELEMENTS = {
  fire:  { name: 'Blazing',  color: '#ff7a30', desc: 'sets them on fire' },
  ice:   { name: 'Frost',    color: '#8fe0ff', desc: 'slows them' },
  shock: { name: 'Shock',    color: '#ffe860', desc: 'arcs to the next one' },
  acid:  { name: 'Acid',     color: '#90ff60', desc: 'melts their armour' },
  void:  { name: 'Void',     color: '#b080ff', desc: 'drinks their health into yours' },
};

/** Weapon kinds, and which classes can use each (the class tags). */
export const BASES = [
  { id: 'blaster',    name: 'Blaster',       tags: ['pilot', 'guard', 'scientist', 'missiletech', 'agent'] },
  { id: 'wrench',     name: 'Wrench',        tags: ['engineer'] },
  { id: 'cleaver',    name: 'Cleaver',       tags: ['chef', 'mrclean', 'commando'] },
  { id: 'scattergun', name: 'Scattergun',    tags: ['farmer', 'commando', 'guard'] },
  { id: 'fangs',      name: 'Fang Collar',   tags: ['dog'] },
  { id: 'dagger',     name: 'Dagger',        tags: ['chameleon', 'agent'] },
  { id: 'launcher',   name: 'Cube Launcher', tags: ['trainer'] },
  { id: 'wand',       name: 'Bubble Wand',   tags: ['jorbal'] },
  { id: 'staffcore',  name: 'Staff Core',    tags: ['vaelift'] },
  { id: 'coinpurse',  name: 'Lucky Coins',   tags: ['slots'] },
  { id: 'jar',        name: 'Jar',           tags: ['urchid', 'scientist'] },
];

/** One mythic weapon per class, assembled from six parts. */
export const MYTHICS = {
  pilot: 'Starbreaker, the Last Throttle', engineer: 'The Worldwrench', urchid: 'The Throne of Infinite Disdain', guard: 'Keen\'s Aegis of the Thousand Locks',
  chef: 'The Cleaver of Ten Thousand Suppers', mrclean: 'The Mop of Absolute Spotlessness', missiletech: 'The Payload Eternal', commando: 'Headband of the Endless War',
  farmer: 'The Harvest Moon Scythegun', scientist: 'The Grand Unified Flask', dog: 'Fang of the Good Boy Ascendant', chameleon: 'The Unseen Blade',
  trainer: 'The Cube of All Creatures', jorbal: 'The Bubble That Ate the Sun', vaelift: 'The Vurfenstaff Prime', agent: 'Licence to Everything', slots: 'The Jackpot of Ages',
};
export const PART_NAMES = ['Core', 'Grip', 'Edge', 'Rune', 'Spark', 'Heart'];
export const INV_MAX = 12;

/** How hard a weapon hits (times the class's own weapon) and how strong its element is. */
export const itemMul = (it) => (it?.mythic ? 3 : 1 + 0.12 * (it?.r || 0));

/** Roll a rarity: each one rarer than the last, a bit kinder the deeper we are. */
export function rollRarity(g, luck = 0) {
  const tilt = Math.min(0.75, 0.46 + 0.025 * (g.tier || 0) + luck);
  let r = 0;
  while (r < RARITIES.length - 1 && g.rng.chance(tilt)) r++;
  return r;
}

/** A random weapon for one of the given classes (or anyone's). */
export function makeWeapon(g, { cls, r } = {}) {
  const fits = cls ? BASES.filter((b) => b.tags.includes(cls)) : BASES;
  const base = g.rng.pick(fits.length ? fits : BASES);
  const elem = g.rng.pick(Object.keys(ELEMENTS));
  const rr = r ?? rollRarity(g);
  return { id: uid(), kind: 'weapon', base: base.id, elem, r: rr, tags: base.tags.slice(), name: `${RARITIES[rr].name} ${ELEMENTS[elem].name} ${base.name}` };
}
export function makePart(cls, n) { return { id: uid(), kind: 'part', cls, n, name: `${MYTHICS[cls]}: ${PART_NAMES[n - 1]} (${n}/6)` }; }
export function makeMythic(cls) { return { id: uid(), kind: 'weapon', mythic: true, cls, base: 'mythic', elem: 'all', r: 10, tags: [cls], name: MYTHICS[cls] }; }

export const canEquip = (c, it) => it?.kind === 'weapon' && (it.mythic ? it.cls === c.cls : it.tags?.includes(c.cls));
export const itemValue = (it) => (it?.kind === 'part' ? 400 : it?.kind === 'crop' ? 6 * (it.n || 1) : it?.mythic ? 5000 : 30 * Math.pow(1.7, it?.r || 0));

/** Something worth dropping when a boarder dies (beyond whatever they were carrying)? */
export function lootDrop(g, m) {
  const out = [];
  const chance = (m.boss || m.hoarder ? 1 : m.officer ? 0.35 : 0.08) + 0.01 * (g.tier || 0);
  if (g.rng.chance(chance)) {
    const cls = g.rng.chance(0.7) ? g.rng.pick(g.crew).cls : null;   // (mostly something one of us can use)
    out.push(makeWeapon(g, { cls, r: rollRarity(g, m.boss || m.hoarder ? 0.2 : m.officer ? 0.08 : 0) }));
  }
  // mythic parts: rare, and the ones the crew is still missing come up first
  if (g.rng.chance((m.boss || m.hoarder ? 0.5 : m.officer ? 0.03 : 0.006) * (1 + 0.15 * (g.tier || 0)))) {
    const c = g.rng.pick(g.crew.filter((x) => x.cls));
    if (c) out.push(makePart(c.cls, missingPart(g, c.cls)));
  }
  return out;
}
/** The next part of a class's mythic that nobody aboard has yet (or any part). */
function missingPart(g, cls) {
  const have = new Set();
  for (const it of allItems(g)) if (it.kind === 'part' && it.cls === cls) have.add(it.n);
  const need = [1, 2, 3, 4, 5, 6].filter((n) => !have.has(n));
  return need.length ? g.rng.pick(need) : g.rng.int(1, 6);
}
/** Every item aboard: inventories and our chests. */
export function allItems(g) {
  const out = [];
  for (const c of g.crew) out.push(...(c.inv || []), ...(c.equip ? [c.equip] : []));
  for (const k of Object.keys(g.ship.lockers || {})) out.push(...g.ship.lockers[k]);
  for (const v of g.ship.vaultChests || []) out.push(...v);
  return out;
}

/** Put an item in someone's inventory: six parts of one mythic assemble on the spot. */
export function giveItem(g, c, it) {
  c.inv ||= [];
  if (c.inv.length >= INV_MAX) return false;
  c.inv.push(it);
  if (it.kind === 'part') assemble(g, c, it.cls);
  // bots just hold the best thing they can use
  if (!c.human) for (const w of c.inv) if (canEquip(c, w) && (!c.equip || itemMul(w) > itemMul(c.equip))) { c.inv.splice(c.inv.indexOf(w), 1); if (c.equip) c.inv.push(c.equip); c.equip = w; break; }
  return true;
}
function assemble(g, c, cls) {
  const parts = [1, 2, 3, 4, 5, 6].map((n) => c.inv.find((x) => x.kind === 'part' && x.cls === cls && x.n === n));
  if (parts.some((p) => !p)) return;
  c.inv = c.inv.filter((x) => !parts.includes(x));
  const w = makeMythic(cls);
  c.inv.push(w);
  g.log('loot', `✦✦✦ ${c.player || c.name} ASSEMBLED A MYTHIC WEAPON: ${w.name.toUpperCase()}! ✦✦✦`);
  g.fx({ t: 'mythic', x: c.x, y: c.y, crew: c.id, name: w.name, who: c.player || c.name, cls });
}

/** Chests store their items on the ship (so they survive the ship being rebuilt). */
export function chestItems(g, o) {
  if (o.locker != null) { const L = (g.ship.lockers ||= {}); return (L[o.locker] ||= []); }
  if (o.vault != null) { const V = (g.ship.vaultChests ||= []); return (V[o.vault] ||= []); }
  return (o.items ||= []);
}
export const CHEST_MAX = 16;
/** Who can open this chest: anyone (the vault, theirs), or only its owner (a personal chest). */
export const canOpen = (c, o) => o.locker == null || o.locker === c.id;

/** Our chests: a personal one in each crew member's own room, and a row of them in the vault. */
/** Somewhere along the back wall for the k-th chest in a room: clear of the fire hose, the console and the teleport pad. */
function chestSpot(g, r, k) {
  const busy = [r.hose, r.station, ...g.objs.filter((o) => o.kind === 'telepad' || (o.kind === 'chest' && o.owner === 'us'))].filter(Boolean);
  const free = (p) => busy.every((b) => Math.hypot(b.x - p.x, b.y - p.y) > TILE * 1.4);
  for (let i = 0; i < 16; i++) {
    const left = i % 2 === 0, n = (i >> 1) + k;
    const p = { x: (left ? r.x0 + 1.6 + n * 0.9 : r.x0 + rw(r) - 1.6 - n * 0.9) * TILE, y: (r.y0 + 1.6) * TILE };
    if (p.x > r.x0 * TILE + TILE && p.x < (r.x0 + rw(r)) * TILE - TILE && free(p)) return p;
  }
  return { x: (r.x0 + 1.6) * TILE, y: (r.y0 + rh(r) - 1.6) * TILE };
}
export function placeChests(g) {
  g.objs = g.objs.filter((o) => !(o.kind === 'chest' && o.owner === 'us'));
  const ours = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  const quarters = ours.filter((r) => r.type === 'quarters');
  const per = new Map();
  for (const c of g.crew) {
    if (!c.cls) continue;
    const home = ours.find((r) => r.type === CLASSES[c.cls]?.room) || quarters[0] || ours[0];
    if (!home) continue;
    const k = per.get(home) || 0; per.set(home, k + 1);
    g.objs.push({ id: uid(), kind: 'chest', owner: 'us', locker: c.id, who: c.name, ...chestSpot(g, home, k) });
  }
  const vault = ours.find((r) => r.type === 'vault');
  if (vault) { const n = Math.min(g.ship.vaultBoxes || VAULT_BOXES, vaultBoxMax(vault)); for (let k = 0; k < n; k++) g.objs.push({ id: uid(), kind: 'chest', owner: 'us', vault: k, ...vaultChestSpot(vault, k) }); }
}
/** An enemy ship's chests: one per room, more in their vault, with loot in them (and whatever they stole). */
export function fillEnemyChests(g, es) {
  for (const ri of es.rooms) {
    const r = g.rooms[ri]; if (!r) continue;
    const n = r.type === 'vault' ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const p = roomPoint(r, g.rng);
      const items = [];
      if (g.rng.chance(0.35 + 0.03 * (g.tier || 0))) items.push(makeWeapon(g, { cls: g.rng.chance(0.6) ? g.rng.pick(g.crew).cls : null }));
      if (g.rng.chance(0.015 * (1 + (g.tier || 0) * 0.2))) { const c = g.rng.pick(g.crew); if (c?.cls) items.push(makePart(c.cls, g.rng.int(1, 6))); }
      g.objs.push({ id: uid(), kind: 'chest', owner: 'them', esId: es.id, x: p.x, y: p.y, items });
    }
  }
}

/** Drop items on the floor (someone went down, a boarder died). by: whoever dropped them can't pick them back up for a while. */
export function dropItems(g, x, y, items, by = null, lock = 0) {
  for (const it of items) g.pickups.push({ id: uid(), kind: 'item', item: it, amt: 1, x: x + g.rng.range(-18, 18), y: y + g.rng.range(-18, 18), z: 30, vz: 120, t: 0, ttl: 1e9, ...(by != null ? { noPickId: by, noPickT: g.time + lock } : {}) });
}
// the vault's chests: four to start with, more as the bots build them (two rows along the bottom)
export const VAULT_BOXES = 4;
export function vaultBoxMax(vault) { return vault ? Math.max(VAULT_BOXES, Math.floor((rw(vault) - 2.4) / 1.1) * 2) : 0; }
export function vaultChestSpot(vault, k) {
  const per = Math.max(1, Math.floor((rw(vault) - 2.4) / 1.1));
  return { x: (vault.x0 + 1.5 + (k % per) * 1.1) * TILE, y: (vault.y0 + rh(vault) - 1.5 - Math.floor(k / per) * 1.2) * TILE };
}
export { ROOMS };
