// What happens to loot: selling it, and what the bots do with theirs.
// - Anyone can sell what's in their own inventory or their own personal chest, at a port, a Deep City
//   or a trader (nobody else sees your stall).
// - Bots loot: dropped items, and the chests on a beaten ship. When their pockets fill up they carry it
//   home: mythic parts into their own chest (six of one mythic and it's assembled and carried), the
//   rest into the vault's chests. Vault full? They knock together another chest (scrap) if there's floor
//   left in the vault; if not, it goes on the floor of their own room, commonest first.
// - At a port (or with a trader alongside) bots sell anything Ridiculous or plainer they don't need.
import { TILE, CLASSES } from './data.js';
import { rw, rh } from './grid.js';
import { uid } from './util.js';
import { chestItems, canEquip, itemMul, itemValue, makeMythic, CHEST_MAX, INV_MAX, MYTHICS, VAULT_BOXES, vaultBoxMax, vaultChestSpot } from './items.js';

export const BOT_SELL_MAX = 3;      // (rarity index: common, uncommon, rare, ridiculous)
export const BOX_COST = 12;         // scrap for another vault chest
export const DROP_LOCK = 15;        // seconds before you can pick up what you dropped

/** Where can you sell loot right now (and at what fraction of its value)? */
export function sellRate(g) {
  if (g.phase === 'port' && g.port?.shop) return g.port.kind === 'city' ? 1.1 : 1;   // (ports and Deep Cities: not the fuel depots)
  if (g.trader && !g.trader.party) return 0.9;
  if (g.trader) return 0.8;
  return 0;
}
export const sellPrice = (g, it) => Math.max(1, Math.round(itemValue(it) * (sellRate(g) || 1)));

/** Your own chest (the personal one in your room). */
export const lockerOf = (g, c) => g.objs.find((o) => o.kind === 'chest' && o.locker === c.id);

/** What you could sell: your inventory and your own chest (crops go to the farmers' market instead). */
export function sellable(g, c) {
  const L = lockerOf(g, c);
  const inv = (c.inv || []).filter((it) => it.kind !== 'crop');
  const box = L ? chestItems(g, L).filter((it) => it.kind !== 'crop') : [];
  return { inv, box, all: [...inv, ...box] };
}
/** Take an item (by id) out of someone's inventory or their own chest. */
function takeOwn(g, c, id) {
  const i = (c.inv || []).findIndex((x) => x.id === id);
  if (i >= 0) return c.inv.splice(i, 1)[0];
  const L = lockerOf(g, c); if (!L) return null;
  const items = chestItems(g, L), j = items.findIndex((x) => x.id === id);
  return j >= 0 ? items.splice(j, 1)[0] : null;
}
/** Sell items for money (into the seller's wallet). ids: which ones. Returns [count, money]. */
export function sellItems(g, c, ids, quiet = false) {
  if (!sellRate(g)) return [0, 0];
  let n = 0, money = 0;
  for (const id of ids) {
    const it = takeOwn(g, c, id); if (!it) continue;
    const p = sellPrice(g, it);
    c.wallet += p; money += p; n++;
  }
  if (n && !quiet) {
    g.log('loot', `💰 ${c.player || c.name} sold ${n} item${n > 1 ? 's' : ''} for ${money}.`);
    g.fx({ t: 'text', x: c.x, y: c.y - 26, text: `+${money} 💰`, color: '#ffe080', crew: c.id });
  }
  return [n, money];
}
export const isPlainWeapon = (it) => it?.kind === 'weapon' && !it.mythic;

// ---------------------------------------------------------------------------
// the vault's chests (it starts with four; the bots add more when it fills up)
export function vaultRoom(g) { return g.rooms.find((r) => r.owner === 'us' && !r.gone && r.type === 'vault'); }
/** Knock together another chest in the vault (scrap). Returns the new chest, or null. */
export function buildVaultBox(g, c) {
  const s = g.ship, vault = vaultRoom(g);
  const n = s.vaultBoxes || VAULT_BOXES;
  if (!vault || n >= vaultBoxMax(vault) || s.scrap < BOX_COST) return null;
  s.scrap -= BOX_COST; s.vaultBoxes = n + 1;
  (s.vaultChests ||= []); while (s.vaultChests.length <= n) s.vaultChests.push([]);
  const o = { id: uid(), kind: 'chest', owner: 'us', vault: n, ...vaultChestSpot(vault, n) };
  g.objs.push(o);
  g.log('ship', `📦 ${c.name} hammered together another chest for the vault (${BOX_COST} scrap). ${n + 1} now.`);
  g.fx({ t: 'text', x: o.x, y: o.y - 20, text: '📦 new chest', color: '#e0c080' });
  return o;
}

// ---------------------------------------------------------------------------
// mythics: six parts of one, anywhere in your pockets or your own chest, and it's put together
export function assembleOwn(g, c) {
  if (!c.cls) return false;
  const L = lockerOf(g, c), box = L ? chestItems(g, L) : [];
  const pool = [...(c.inv || []), ...box];
  const parts = [1, 2, 3, 4, 5, 6].map((n) => pool.find((x) => x.kind === 'part' && x.cls === c.cls && x.n === n));
  if (parts.some((p) => !p)) return false;
  c.inv = (c.inv || []).filter((x) => !parts.includes(x));
  if (L) { const keep = box.filter((x) => !parts.includes(x)); box.length = 0; box.push(...keep); }
  const w = makeMythic(c.cls);
  // (a bot carries it from now on; a player finds it in their pockets, or their chest if those are full)
  if (!c.human) { if (c.equip && c.inv.length < INV_MAX) c.inv.push(c.equip); c.equip = w; }
  else if (c.inv.length < INV_MAX) c.inv.push(w); else box.push(w);
  g.log('loot', `✦✦✦ ${c.player || c.name} ASSEMBLED A MYTHIC WEAPON: ${w.name.toUpperCase()}! ✦✦✦`);
  g.fx({ t: 'mythic', x: c.x, y: c.y, crew: c.id, name: w.name, who: c.player || c.name, cls: c.cls });
  if (!c.human) g.fx({ t: 'mythicEquip', x: c.x, y: c.y - 26, text: `⚔ ${w.name}`, color: '#ffe080', crew: c.id });
  return true;
}

// ---------------------------------------------------------------------------
// bots and their loot
/** Something a bot should hang on to in its pockets (the thing it's holding is never in there). */
const keepOnBot = (c, it) => it.kind === 'crop';
/** Has this bot got something to put away? */
export function botHasStash(c) { return (c.inv || []).some((it) => !keepOnBot(c, it)); }

/**
 * Where a bot takes what it's carrying: its own chest for mythic parts, a vault chest with room for the
 * rest, the vault to build another chest, or (nowhere left) the floor of its own room.
 */
export function stashTarget(g, c) {
  const inv = (c.inv || []).filter((it) => !keepOnBot(c, it));
  if (!inv.length) return null;
  const L = lockerOf(g, c);
  if (inv.some((it) => it.kind === 'part') && L && chestItems(g, L).length < CHEST_MAX) return { kind: 'stash', o: L };
  const rest = inv.filter((it) => it.kind !== 'part' || !L);
  if (!rest.length) return null;
  const vaultChests = g.objs.filter((o) => o.kind === 'chest' && o.owner === 'us' && o.vault != null);
  let best = null, bd = Infinity;
  for (const o of vaultChests) if (chestItems(g, o).length < CHEST_MAX) { const d = (o.x - c.x) ** 2 + (o.y - c.y) ** 2; if (d < bd) { bd = d; best = o; } }
  if (best) return { kind: 'stash', o: best };
  const vault = vaultRoom(g);
  if (vault && (g.ship.vaultBoxes || VAULT_BOXES) < vaultBoxMax(vault) && g.ship.scrap >= BOX_COST) return { kind: 'stash', build: true, p: vaultChestSpot(vault, g.ship.vaultBoxes || VAULT_BOXES) };
  // no vault (or it's full and there's no building more): their own chest
  if (L && chestItems(g, L).length < CHEST_MAX) return { kind: 'stash', o: L };
  // nowhere at all: the floor of their own room (personal chest full too)
  const home = g.rooms.find((r) => r.owner === 'us' && !r.gone && r.type === CLASSES[c.cls]?.room) || g.rooms.find((r) => r.owner === 'us' && !r.gone && r.type === 'quarters');
  if (!home) return null;
  return { kind: 'stash', floor: true, p: { x: (home.x0 + 1.8 + ((c.id * 1.7) % Math.max(1, rw(home) - 4))) * TILE, y: (home.y0 + rh(home) - 1.8) * TILE } };
}

/** The bot got there: put it all away. */
export function botStash(g, c, goal) {
  const inv = c.inv || [];
  if (goal.build) { const o = buildVaultBox(g, c); if (o) return botStash(g, c, { o }); goal = stashTarget(g, c); if (!goal || goal.build) return; if (!goal.o) return botStash(g, c, goal); }
  if (goal.floor) {
    // commonest first, rarest last (on top)
    const out = inv.filter((it) => !keepOnBot(c, it)).sort((a, b) => itemValue(a) - itemValue(b));
    c.inv = inv.filter((it) => keepOnBot(c, it));
    out.forEach((it, k) => g.pickups.push({ id: uid(), kind: 'item', item: it, amt: 1, x: goal.p.x + (k % 6) * 10 - 25, y: goal.p.y - Math.floor(k / 6) * 8, z: 0, vz: 0, t: 0, ttl: 1e9, botSkip: true }));
    if (out.length) g.log('ship', `🧺 Every chest is full: ${c.name} left ${out.length} item${out.length > 1 ? 's' : ''} on the floor of the ${g.rooms[g.grid.room[Math.floor(goal.p.y / TILE) * g.W + Math.floor(goal.p.x / TILE)]]?.name || 'their room'}.`);
    return;
  }
  const o = goal.o; if (!o) return;
  const items = chestItems(g, o), mine = o.locker === c.id;
  for (const it of [...inv]) {
    if (keepOnBot(c, it) || items.length >= CHEST_MAX) continue;
    if (!mine && it.kind === 'part' && lockerOf(g, c)) continue;   // (parts go in their own chest)
    if (mine && it.kind !== 'part' && o.locker != null && g.objs.some((x) => x.kind === 'chest' && x.vault != null && chestItems(g, x).length < CHEST_MAX)) continue;
    inv.splice(inv.indexOf(it), 1); it.by = c.id; items.push(it);
  }
  if (mine) assembleOwn(g, c);
}

/** On a beaten ship: take the best things out of their chest (as much as fits). */
export function botLootChest(g, c, o) {
  const items = chestItems(g, o); if (!items.length) return 0;
  items.sort((a, b) => itemValue(b) - itemValue(a));
  let n = 0;
  while (items.length && (c.inv ||= []).length < INV_MAX) {
    const it = items.shift(); c.inv.push(it); n++;
    g.fx({ t: 'itemget', x: c.x, y: c.y, crew: c.id, name: it.name, r: it.r ?? 0, mythic: !!it.mythic, kind: it.kind });
  }
  // the best thing they can use, they hold
  for (const w of c.inv) if (canEquip(c, w) && (!c.equip || itemMul(w) > itemMul(c.equip))) { c.inv.splice(c.inv.indexOf(w), 1); if (c.equip) c.inv.push(c.equip); c.equip = w; break; }
  return n;
}

/** Would a bot sell this? Plain weapons up to Ridiculous that aren't better than what it holds. */
export function botWouldSell(c, it) {
  if (!isPlainWeapon(it) || (it.r || 0) > BOT_SELL_MAX) return false;
  if (canEquip(c, it) && (!c.equip || itemMul(it) > itemMul(c.equip))) return false;
  return true;
}
/** At a port (or a trader): every bot sells what it doesn't need, a few at a time. */
export function botSellTick(g, dt) {
  if (!sellRate(g)) return;
  g.botSellT = (g.botSellT || 0) - dt;
  if (g.botSellT > 0) return;
  g.botSellT = 2.5;
  for (const c of g.crew) {
    if (c.human || !c.cls) continue;
    const { all } = sellable(g, c);
    const ids = all.filter((it) => botWouldSell(c, it)).map((it) => it.id);
    // and what they put in the vault themselves
    for (const o of g.objs) if (o.kind === 'chest' && o.owner === 'us' && o.vault != null) {
      const items = chestItems(g, o);
      for (let i = items.length - 1; i >= 0; i--) if (items[i].by === c.id && botWouldSell(c, items[i])) { const [it] = items.splice(i, 1); (c.inv ||= []).push(it); ids.push(it.id); }
    }
    if (ids.length) sellItems(g, c, ids);
  }
}
export { MYTHICS, VAULT_BOXES, vaultBoxMax };
