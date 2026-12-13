// The farmer's farm, by hand: plots of dirt on the floor of the Dirt Farm that you plant, water (a can,
// or the fire hose) and harvest yourself. Different plants, and crops come in rarities (better seeds,
// better odds, bigger yields). The farmer keeps what they grow: sell it at their own Farmers' Market in
// port, give it to the chef, or send it to anyone's chest.
import { TILE } from './data.js';
import { rw, rh } from './grid.js';
import { RARITIES, rollRarity } from './items.js';
import { uid } from './util.js';

export const PLANTS = [
  { id: 'dirtberry',  name: 'Dirtberries',  icon: '🫐', value: 5,  grow: 0.8, color: '#5a4aa0' },
  { id: 'corn',       name: 'Corn',         icon: '🌽', value: 6,  grow: 1,   color: '#e8c840' },
  { id: 'carrot',     name: 'Carrots',      icon: '🥕', value: 7,  grow: 1,   color: '#f08030' },
  { id: 'tomato',     name: 'Tomatoes',     icon: '🍅', value: 8,  grow: 1.1, color: '#e03a30' },
  { id: 'pumpkin',    name: 'Pumpkins',     icon: '🎃', value: 12, grow: 1.5, color: '#f09020' },
  { id: 'glowshroom', name: 'Glowshrooms',  icon: '🍄', value: 16, grow: 1.6, color: '#60e0c0', seeds: 2 },
  { id: 'goldroot',   name: 'Goldroot',     icon: '✨', value: 28, grow: 2,   color: '#ffd84a', seeds: 4 },
];
export const plantOf = (id) => PLANTS.find((p) => p.id === id) || PLANTS[1];
/** The plants the farmer can plant (better seed catalogues open the fancy ones). */
export const seedsFor = (lvl) => PLANTS.filter((p) => (p.seeds || 0) <= lvl);

/** Where the plots are on the farm floor: rows of them along the bottom of the room. */
export function farmPlots(g) {
  const farm = g.rooms.find((r) => r.owner === 'us' && r.type === 'farm' && !r.gone);
  if (!farm) return [];
  const n = g.ship.farm.plots.length, cols = Math.min(6, Math.max(4, Math.ceil(n / 2))), rows = Math.ceil(n / cols);
  const W = rw(farm), H = rh(farm);
  const x0 = farm.x0 + 2, x1 = farm.x0 + W - 2, y1 = farm.y0 + H - 2, y0 = Math.max(farm.y0 + H * 0.45, y1 - rows * 1.6);
  return g.ship.farm.plots.map((p, k) => {
    const cx = k % cols, cy = Math.floor(k / cols);
    return { k, p, x: (x0 + (x1 - x0) * (cols === 1 ? 0.5 : cx / (cols - 1))) * TILE, y: (y0 + (rows === 1 ? 0 : (y1 - y0) * cy / (rows - 1))) * TILE };
  });
}
export function plotNear(g, a, reach = 26) {
  let best = null, bd = reach * reach;
  for (const q of farmPlots(g)) { const d = (q.x - a.x) ** 2 + (q.y - a.y) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}

/** Harvest: how many, how good. Better seeds, better crops. */
export function rollCrop(g, plant, seedLvl, extra = 0) {
  const r = Math.min(RARITIES.length - 1, rollRarity(g, 0.05 * seedLvl));
  const n = 1 + (g.rng.chance(0.3) ? 1 : 0) + Math.floor(r / 3) + Math.floor(seedLvl / 2) + extra;
  return { plant, r, n };
}
/** A farmer's crop bag: [{ plant, r, n }], one entry per plant and rarity. */
export function addCrops(c, crop) {
  c.cropBag ||= [];
  const e = c.cropBag.find((x) => x.plant === crop.plant && x.r === crop.r);
  if (e) e.n += crop.n; else c.cropBag.push({ ...crop });
}
export const cropName = (cr) => `${cr.n} ${RARITIES[cr.r]?.name || ''} ${plantOf(cr.plant).name}`;
/** What a crop is worth at a market. */
export const cropPrice = (g, cr) => Math.round(plantOf(cr.plant).value * (1 + 0.35 * cr.r) * (1 + 0.15 * (g.tier || 0)));
/** A box of crops in someone's chest or pack (the farmer sent it over). */
export function cropItem(cr) { return { id: uid(), kind: 'crop', plant: cr.plant, r: cr.r, n: cr.n, name: `${cropName(cr)}` }; }
