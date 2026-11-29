// The old games, on the client: their sprite sheets, their flags, their sounds and their music.
// Everything comes from assets/themes/manifest.json (written by tools/build-themes.mjs) and loads
// lazily: a sheet is fetched the first time one of its crew is on screen.
import { THEME_BY_ID } from '../shared/sim/themes.js';
import { playSample, at } from './audio.js';

let manifest = null;
const images = new Map();      // url -> HTMLImageElement (once it starts loading)
export function loadThemes() {
  if (manifest) return Promise.resolve(manifest);
  return fetch('assets/themes/manifest.json').then((r) => (r.ok ? r.json() : null)).then((m) => { manifest = m; return m; }).catch(() => null);
}
loadThemes();

function image(url) {
  let im = images.get(url);
  if (!im) { im = new Image(); im.src = url; images.set(url, im); }
  return im.complete && im.naturalWidth ? im : null;
}
const spriteOf = (themeId, spriteId) => manifest?.themes?.[themeId]?.mobs?.[spriteId] || null;

// ---------------------------------------------------------------------------
// recoloured copies of a sheet. A sheet that's all greys (shadow birds, polar bears, agents in black,
// furballs...) gets a random colour for every enemy that spawns from it, keeping its whites white
// (eyes, teeth, shine) and its blacks black (outlines). Every sheet also has a red copy for the
// hurt / panic flash.
const variants = new Map();    // url|key -> canvas
const greyness = new Map();    // url -> true when the sheet is greyscale
function pixelsOf(im) {
  const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
  return { cv, c, data: c.getImageData(0, 0, cv.width, cv.height) };
}
/** Is every painted pixel of this sheet grey (allowing a few stray coloured ones)? */
export function isGreyscale(url, im) {
  if (greyness.has(url)) return greyness.get(url);
  let grey = false;
  try {
    const { data } = pixelsOf(im), d = data.data;
    let painted = 0, colour = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) continue;
      painted++;
      if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 14) colour++;
    }
    grey = painted > 0 && colour / painted < 0.02;
  } catch { /* (a sheet we can't read back: leave it as it is) */ }
  greyness.set(url, grey);
  return grey;
}
function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
}
/**
 * A copy of the sheet, recoloured. `hue` 0..360: greys become that colour (dark greys a deep shade,
 * light greys a bright one), whites and near-blacks stay as they are. 'red': a solid red silhouette.
 */
export function variant(url, im, hue, { sat = 0.62 } = {}) {
  const key = `${url}|${hue}|${sat}`;
  if (variants.has(key)) return variants.get(key);
  let out = null;
  try {
    const { cv, c, data } = pixelsOf(im), d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue;
      if (hue === 'red') { d[i] = 255; d[i + 1] = 60; d[i + 2] = 50; continue; }
      const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
      if (v >= 222 || v <= 28) continue;                      // (eyes and teeth stay white, outlines stay black)
      const [r, g, b] = hsl(hue, sat, 0.1 + (v / 255) * 0.7);
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    c.putImageData(data, 0, 0);
    out = cv;
  } catch { out = null; }
  variants.set(key, out);
  return out;
}
/** A steady random colour for one spawned enemy (from its id): 18 hues, so the copies stay few. */
export function hueFor(id) {
  let h = 2166136261;
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 18) * 20;
}

// which way each one last moved (sprites face left or right, they don't spin)
const lastPos = new Map();
/**
 * A boarder from one of the old games: its own sheet, walking through its frames, facing the way it
 * goes. Drawn with crisp pixels and sized to the mob's hit circle. (ctx is already at the mob.)
 */
export function drawThemedMob(ctx, m, type, t) {
  const S = spriteOf(type.theme, type.sprite);
  const im = S && image(S.url);
  const r = m.r;
  if (!im) { // (still loading) a coloured blob in the theme's colours
    ctx.fillStyle = type.color; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    return;
  }
  const lp = lastPos.get(m.id) || { x: m.x, y: m.y, moving: 0, dir: 1 };
  const dx = m.x - lp.x, dy = m.y - lp.y;
  lp.moving = Math.abs(dx) + Math.abs(dy) > 0.3 ? 0.25 : Math.max(0, lp.moving - 0.016);
  if (Math.abs(dx) > 0.3) lp.dir = dx < 0 ? -1 : 1;
  else if (lp.moving <= 0 && Math.cos(m.facing || 0) !== 0) lp.dir = Math.cos(m.facing || 0) < 0 ? -1 : 1;   // (standing still: face what it's aiming at)
  lp.x = m.x; lp.y = m.y; lastPos.set(m.id, lp);
  if (lastPos.size > 600) for (const k of [...lastPos.keys()].slice(0, 200)) lastPos.delete(k);
  const frame = S.n > 1 && lp.moving > 0 ? Math.floor(t * 9 + (m.id % 7)) % S.n : 0;
  const [cx, cy, cw, ch] = S.crop;
  // as tall as the hit circle is wide (and a bit), but never absurdly wide
  let H = r * 2.9, W = H * cw / ch;
  if (W > r * 4) { W = r * 4; H = W * ch / cw; }
  const flip = (lp.dir < 0) !== !!S.left;
  ctx.save();
  if (flip) ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = false;
  const bob = lp.moving > 0 ? Math.abs(Math.sin(t * 12 + m.id)) * r * 0.08 : 0;
  // an all-grey sheet: this one gets its own colour (whites and outlines left alone)
  const src = isGreyscale(S.url, im) ? variant(S.url, im, hueFor(m.id)) || im : im;
  const sx = frame * S.fw + cx, sy = S.row * S.fh + cy, top = r * 0.9 - H - bob;
  ctx.drawImage(src, sx, sy, cw, ch, -W / 2, top, W, H);
  // panic in a bubble / fury / just got hit: a red flash over the sprite (its shape, not a box)
  if (m.angryT > 0 || m.trapped || m.hurtT > 0) {
    const red = variant(S.url, im, 'red');
    if (red) { ctx.globalAlpha = m.hurtT > 0 ? 0.55 : 0.35; ctx.drawImage(red, sx, sy, cw, ch, -W / 2, top, W, H); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// flags: every enemy ship flies one in its display room
const FLAG_W = 64, FLAG_H = 40;
/** A flag on a pole, waving. `flag` is the ship's: { theme, colors } or { colors, symbol, stripes }. */
export function drawFlag(ctx, x, y, flag, t, down = false) {
  if (!flag) return;
  ctx.save(); ctx.translate(x, y);
  // the pole and its base
  ctx.fillStyle = '#3a3030'; ctx.fillRect(-6, 54, 16, 6);
  ctx.fillStyle = '#b8b0a0'; ctx.fillRect(0, down ? 30 : -18, 3, down ? 26 : 74);
  ctx.fillStyle = '#f4c542'; ctx.beginPath(); ctx.arc(1.5, down ? 30 : -19, 3, 0, 7); ctx.fill();
  if (down) { // torn down: crumpled on the floor
    ctx.translate(14, 46); ctx.rotate(0.15);
    flagCloth(ctx, flag, 0, 0, FLAG_W * 0.7, FLAG_H * 0.5, t, 0);
    ctx.restore(); return;
  }
  flagCloth(ctx, flag, 3, -16, FLAG_W, FLAG_H, t, 1);
  ctx.restore();
}
function flagCloth(ctx, flag, x0, y0, W, H, t, wave) {
  const cols = flag.colors || ['#444', '#888', '#ccc'];
  // the cloth, drawn as vertical strips so it can ripple
  const STRIPS = 16;
  for (let k = 0; k < STRIPS; k++) {
    const u = k / STRIPS, sx = x0 + u * W, sw = W / STRIPS + 0.6;
    const off = wave * Math.sin(t * 4 - u * 5) * 3 * u;
    ctx.save();
    ctx.beginPath(); ctx.rect(sx, y0 + off, sw, H); ctx.clip();
    ctx.translate(0, off);
    paintFlag(ctx, flag, cols, x0, y0, W, H);
    // light and shade with the ripple
    ctx.fillStyle = `rgba(${Math.cos(t * 4 - u * 5) > 0 ? '255,255,255' : '0,0,0'},${0.08 * wave})`; ctx.fillRect(sx, y0, sw, H);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, W, H);
}
function paintFlag(ctx, flag, cols, x0, y0, W, H) {
  if (flag.theme) {
    // the game's colours in three bands, and its crew's face in the middle
    for (let k = 0; k < 3; k++) { ctx.fillStyle = cols[k % cols.length]; ctx.fillRect(x0, y0 + (H / 3) * k, W, H / 3 + 0.5); }
    const T = THEME_BY_ID[flag.theme];
    const S = T && spriteOf(T.id, T.mobs[0].id);
    const im = S && image(S.url);
    if (im) {
      const [cx, cy, cw, ch] = S.crop;
      const h = H * 0.8, w = Math.min(W * 0.6, h * cw / ch), hh = w * ch / cw;
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(x0 + W / 2, y0 + H / 2, w * 0.62, Math.min(hh, h) * 0.62, 0, 0, 7); ctx.fill();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(im, cx, S.row * S.fh + cy, cw, ch, x0 + W / 2 - w / 2, y0 + H / 2 - hh / 2, w, hh);
    }
    return;
  }
  // a random digger's banner: stripes and a symbol
  ctx.fillStyle = cols[0]; ctx.fillRect(x0, y0, W, H);
  ctx.fillStyle = cols[1];
  switch (flag.stripes) {
    case 'h': ctx.fillRect(x0, y0 + H / 3, W, H / 3); break;
    case 'v': ctx.fillRect(x0 + W / 3, y0, W / 3, H); break;
    case 'diag': ctx.beginPath(); ctx.moveTo(x0, y0 + H); ctx.lineTo(x0 + W * 0.25, y0 + H); ctx.lineTo(x0 + W, y0); ctx.lineTo(x0 + W * 0.75, y0); ctx.closePath(); ctx.fill(); break;
    default: ctx.fillRect(x0 + W * 0.28, y0, W * 0.14, H); ctx.fillRect(x0, y0 + H * 0.42, W, H * 0.16);
  }
  symbol(ctx, flag.symbol, x0 + W * 0.66, y0 + H / 2, H * 0.3, cols[2]);
}
function symbol(ctx, s, x, y, r, col) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = r * 0.25;
  switch (s) {
    case 'skull': ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.75, 0, 7); ctx.fill(); ctx.fillRect(-r * 0.4, r * 0.3, r * 0.8, r * 0.45); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.2, r * 0.2, 0, 7); ctx.arc(r * 0.3, -r * 0.2, r * 0.2, 0, 7); ctx.fill(); break;
    case 'drill': ctx.beginPath(); ctx.moveTo(-r, -r * 0.5); ctx.lineTo(r, 0); ctx.lineTo(-r, r * 0.5); ctx.closePath(); ctx.fill(); break;
    case 'pick': ctx.beginPath(); ctx.moveTo(-r, r); ctx.lineTo(r * 0.6, -r * 0.6); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 0.5, -r * 0.5, r * 0.8, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke(); break;
    case 'star': ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d); } ctx.closePath(); ctx.fill(); break;
    case 'eye': ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.55, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 7); ctx.fill(); break;
    case 'mole': ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, 7); ctx.fill(); ctx.fillStyle = '#f0a0a0'; ctx.beginPath(); ctx.arc(r * 0.7, 0, r * 0.25, 0, 7); ctx.fill(); break;
    case 'gem': ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.8, 0); ctx.closePath(); ctx.fill(); break;
    default: ctx.beginPath(); ctx.moveTo(r * 0.2, -r); ctx.lineTo(-r * 0.5, r * 0.1); ctx.lineTo(0, r * 0.1); ctx.lineTo(-r * 0.2, r); ctx.lineTo(r * 0.5, -r * 0.1); ctx.lineTo(0, -r * 0.1); ctx.closePath(); ctx.fill();   // bolt
  }
  ctx.restore();
}

/** The display room: the flag on its pole, a little rope barrier, and a plaque with the ship's game. */
export function drawDisplayRoom(ctx, room, es, t, TILE) {
  const cx = (room.x0 + (room.w ?? 10) / 2) * TILE, cy = (room.y0 + (room.h ?? 7) / 2) * TILE;
  ctx.save();
  // a red carpet under it
  ctx.fillStyle = 'rgba(140,30,40,.45)'; ctx.fillRect(cx - 54, cy - 40, 108, 96);
  ctx.strokeStyle = 'rgba(240,200,90,.35)'; ctx.lineWidth = 2; ctx.strokeRect(cx - 54, cy - 40, 108, 96);
  // rope posts
  for (const sx of [-44, 44]) { ctx.fillStyle = '#c8a040'; ctx.fillRect(cx + sx - 2, cy + 30, 4, 22); ctx.beginPath(); ctx.arc(cx + sx, cy + 29, 3.5, 0, 7); ctx.fill(); }
  ctx.strokeStyle = '#a02030'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(cx - 44, cy + 33); ctx.quadraticCurveTo(cx, cy + 46, cx + 44, cy + 33); ctx.stroke();
  drawFlag(ctx, cx - 32, cy - 26, room.flagTaken ? null : es?.flag, t, !!room.flagDown);
  if (es?.theme) {
    const T = THEME_BY_ID[es.theme];
    ctx.fillStyle = 'rgba(20,14,10,.8)'; ctx.fillRect(cx - 52, cy + 58, 104, 13);
    ctx.fillStyle = '#f4c542'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center';
    ctx.fillText((T?.game || '').toUpperCase().slice(0, 26), cx, cy + 67);
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// sounds and music
const lastSound = new Map();
/** Play one of a theme's sounds ('die', 'hurt', 'shoot', 'taunt') from (x, y). False if it has none. */
export function themeSound(themeId, kind, x, y, { gap = 120, vol = 0.8 } = {}) {
  const list = manifest?.themes?.[themeId]?.sfx?.[kind];
  if (!list?.length) return false;
  const key = themeId + kind, now = performance.now();
  if (now - (lastSound.get(key) || 0) < gap) return true;   // (it has some: just not this often)
  lastSound.set(key, now);
  at(x, y);
  playSample(list[(Math.random() * list.length) | 0], vol);
  at(null);
  return true;
}
/** The track for a themed ship: its game's own, or (for the games that never had music) a random one from the others. */
const chosen = new Map();
export function themeMusic(themeId, shipId) {
  if (!manifest) return null;
  const own = manifest.themes?.[themeId]?.music;
  if (own) return own;
  if (!chosen.has(shipId)) { const pool = manifest.pool || []; chosen.set(shipId, pool.length ? pool[(Math.random() * pool.length) | 0] : null); }
  return chosen.get(shipId);
}
export const themeName = (id) => THEME_BY_ID[id]?.game || id;
