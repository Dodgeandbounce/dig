// What the hot vanity shop puts on you: hats, outfits, auras, particles and trails, and (for whoever owns
// every last piece) golden halos and rainbow fades. A crew member's `look` is { hat, outfit, particle,
// trail, aura, god, name, halo, rainbow } (item ids from shared/vanity.js).
import { itemOf } from '../shared/vanity.js';

const hue = (t, off = 0) => `hsl(${((t * 90 + off) % 360 + 360) % 360},95%,62%)`;
const item = (id) => (id ? itemOf(id) : null);

/** Behind the fox: the aura's glow, the rainbow shimmer, the golden halo's light. (World coordinates.) */
export function drawLookBack(ctx, a, t) {
  const L = a.look; if (!L) return;
  const r = a.r, aura = item(L.aura);
  if (aura || L.rainbow) {
    const pulse = 1 + 0.12 * Math.sin(t * 3 + a.id);
    const R = r * 2.3 * pulse;
    const col = L.rainbow ? hue(t, a.id * 40) : aura.color;
    const gr = ctx.createRadialGradient(a.x, a.y, r * 0.4, a.x, a.y, R);
    gr.addColorStop(0, withAlpha(col, 0.55)); gr.addColorStop(0.6, withAlpha(col, 0.18)); gr.addColorStop(1, withAlpha(col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(a.x, a.y, R, 0, 7); ctx.fill();
    // a slow ring of light turning round them
    ctx.save(); ctx.strokeStyle = withAlpha(col, 0.6); ctx.lineWidth = 2; ctx.setLineDash([r * 0.5, r * 0.35]); ctx.lineDashOffset = -t * 30;
    ctx.beginPath(); ctx.arc(a.x, a.y, r * 1.55, 0, 7); ctx.stroke(); ctx.restore();
  }
}

/** Over the body, in the fox's own turned frame (+x is where they face): the outfit, then the hat. */
export function drawLookOn(ctx, a, t) {
  const L = a.look; if (!L) return;
  const r = a.r, fit = item(L.outfit), hat = item(L.hat);
  if (fit || L.rainbow) {
    const col = L.rainbow ? hue(t, 120) : fit.color;
    ctx.save(); ctx.globalAlpha *= 0.78;
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.32, 0, r * 0.5, r * 0.7, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.beginPath(); ctx.moveTo(-r * 0.75, 0); ctx.lineTo(-r * 0.05, 0); ctx.stroke();   // (the seam / zip)
    ctx.fillStyle = 'rgba(255,230,120,.9)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(-r * 0.25, s * r * 0.34, r * 0.07, 0, 7); ctx.fill(); }  // buttons
    ctx.restore();
  }
  if (hat) drawHat(ctx, hat.shape, r * 0.55, 0, r, t, hat.legendary);
}

/** In front of everything (world coordinates): the god tier's golden halo floating over their head. */
export function drawLookTop(ctx, a, t) {
  const L = a.look; if (!L?.halo) return;
  const r = a.r, y = a.y - r * 1.35 + Math.sin(t * 2 + a.id) * 1.5;
  ctx.save();
  ctx.shadowColor = '#ffd84a'; ctx.shadowBlur = 12;
  ctx.strokeStyle = L.rainbow ? hue(t, 200) : '#ffd84a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(a.x, y, r * 0.75, r * 0.26, 0, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}

/** A name over the god tier's head: pure shiny gold, or a rainbow running through it. */
export function nameStyle(ctx, c, t, x, w) {
  const L = c.look; if (!L?.god) return null;
  if (L.name === 'rainbow') {
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, hue(t, k * 55));
    return g;
  }
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  const s = (t * 0.6) % 1;
  g.addColorStop(0, '#b8860b'); g.addColorStop(Math.max(0, s - 0.15), '#ffd84a'); g.addColorStop(s, '#fffbe0'); g.addColorStop(Math.min(1, s + 0.15), '#ffd84a'); g.addColorStop(1, '#b8860b');
  return g;
}

// ---- particles and trails
const P = {
  // particle kinds (floating off you all the time)
  spark: { cols: ['#ffd060', '#ffffff', '#ff9a30'], up: 1 },
  bolt: { glyph: '🔩' }, coconut: { glyph: '🥥' }, gem: { glyph: '💎' }, leaf: { glyph: '🍂', down: 1 }, atom: { glyph: '⚛', col: '#60ffb0' },
  paw: { glyph: '🐾', still: 1 }, cube: { glyph: '🧊' }, coin: { glyph: '🪙' }, rune: { glyphs: 'ᚠᚢᚦᚨᚱᚲᚷᚹ', col: '#b090ff' },
  spice: { smoke: ['rgba(230,120,40,.6)', 'rgba(200,60,30,.5)'] }, bubble: { bub: 1 }, ember: { cols: ['#ff6020', '#ffb040', '#ff3010'], up: 1 },
  casing: { cols: ['#d8a840', '#b88828'], down: 1 }, shimmer: { rainbow: 1 },
  // trail kinds (left behind you as you move)
  smoke: { smoke: ['rgba(150,150,160,.5)', 'rgba(200,200,210,.4)'] }, ink: { smoke: ['rgba(20,20,30,.6)', 'rgba(60,40,80,.5)'] },
  glitter: { rainbow: 1, tiny: 1 }, fire: { smoke: ['rgba(255,140,40,.7)', 'rgba(255,210,80,.6)', 'rgba(255,70,20,.6)'] },
  slime: { cols: ['#70e040', '#a0ff60'], still: 1 }, ghost: { smoke: ['rgba(170,255,240,.35)', 'rgba(220,255,255,.3)'] },
  wave: { ring: '90,200,255' }, neon: { cols: ['#ff40c0', '#40e0ff', '#ffe040'], tiny: 1 },
};
const pick = (l) => l[(Math.random() * l.length) | 0];

/** One look's particles for this frame, into the renderer's particle list. */
export function emitLook(parts, a, dt, t) {
  const L = a.look; if (!L || !a.alive || a.cloaked || a.phased) return;
  if (parts.length > 760) return;
  const par = item(L.particle), tr = item(L.trail);
  if (par && Math.random() < dt * 5) spawn(parts, P[par.kind] || P.spark, a, false, t);
  if (tr && a.moving && Math.random() < dt * 22) spawn(parts, P[tr.kind] || P.smoke, a, true, t);
  // the god tier: golden motes rising off the halo, and rainbow sparkles everywhere they go
  if (L.halo && Math.random() < dt * 9) { const an = Math.random() * 7; parts.push({ x: a.x + Math.cos(an) * a.r * 0.75, y: a.y - a.r * 1.35 + Math.sin(an) * a.r * 0.26, vx: (Math.random() - 0.5) * 12, vy: -20 - Math.random() * 20, life: 0.9, max: 0.9, color: Math.random() < 0.7 ? '#ffd84a' : '#fffbe0', size: 2 }); }
  if (L.rainbow && Math.random() < dt * 10) parts.push({ x: a.x + (Math.random() - 0.5) * a.r * 2, y: a.y + (Math.random() - 0.5) * a.r * 2, vx: 0, vy: -14, life: 0.8, max: 0.8, color: hue(t, Math.random() * 360), size: 2.2 });
}
function spawn(parts, K, a, trail, t) {
  const back = (a.facing || 0) + Math.PI;
  const x = trail ? a.x + Math.cos(back) * a.r * 0.9 + (Math.random() - 0.5) * 6 : a.x + (Math.random() - 0.5) * a.r * 1.8;
  const y = trail ? a.y + Math.sin(back) * a.r * 0.9 + (Math.random() - 0.5) * 6 : a.y + (Math.random() - 0.5) * a.r * 1.6;
  const vx = K.still ? 0 : (Math.random() - 0.5) * 30, vy = K.still ? 0 : K.down ? 25 + Math.random() * 15 : K.up ? -35 - Math.random() * 25 : -15 + (Math.random() - 0.5) * 20;
  const life = trail ? 0.9 + Math.random() * 0.5 : 1.1 + Math.random() * 0.6;
  if (K.glyph || K.glyphs) return void parts.push({ glyph: K.glyph || pick([...K.glyphs]), col: K.col, x, y, vx, vy, life, max: life, size: trail ? 9 : 10, rot: K.still ? back + Math.PI / 2 : 0 });
  if (K.bub) return void parts.push({ bub: true, x, y, vx: vx * 0.5, vy: -20 - Math.random() * 15, life, max: life, size: 2 + Math.random() * 3 });
  if (K.ring) return void parts.push({ ring: true, x, y, r: 2, R: 14, life: 0.6, max: 0.6, color: K.ring });
  if (K.smoke) return void parts.push({ smoke: true, x, y, vx: vx * 0.4, vy: vy * 0.4, life: life * 0.8, max: life * 0.8, color: pick(K.smoke), size: 3 + Math.random() * 3 });
  const color = K.rainbow ? hue(t, Math.random() * 360) : pick(K.cols);
  parts.push({ x, y, vx, vy, life, max: life, color, size: K.tiny ? 1.6 : 2.4 });
}
/** The particle kinds the renderer doesn't already know how to draw. Returns true if it drew this one. */
export function drawLookParticle(c, q, dt) {
  if (q.glyph) {
    q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.95; q.vy *= 0.95;
    c.save(); c.globalAlpha = Math.max(0, Math.min(1, q.life / q.max * 1.6)); c.translate(q.x, q.y); if (q.rot) c.rotate(q.rot);
    c.font = `${q.size}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (q.col) c.fillStyle = q.col; c.fillText(q.glyph, 0, 0); c.restore();
    return true;
  }
  if (q.bub) {
    q.x += q.vx * dt + Math.sin(q.life * 9) * 0.3; q.y += q.vy * dt;
    c.globalAlpha = Math.max(0, q.life / q.max); c.strokeStyle = 'rgba(200,240,255,.9)'; c.lineWidth = 1; c.beginPath(); c.arc(q.x, q.y, q.size, 0, 7); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(q.x - q.size * 0.4, q.y - q.size * 0.5, 1, 1); c.globalAlpha = 1;
    return true;
  }
  return false;
}

// ---- hats, seen from above (the fox's head is at (hx, hy) in its own frame, facing +x)
function drawHat(ctx, shape, hx, hy, r, t, legendary) {
  const h = r * 0.6;    // about the head's radius
  ctx.save(); ctx.translate(hx, hy);
  if (legendary) { ctx.shadowColor = '#fff0a0'; ctx.shadowBlur = 10; }
  const disc = (x, y, rad, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); };
  const ell = (x, y, rx, ry, col, rot = 0) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, 7); ctx.fill(); };
  const crown = (col, gem, n = 5) => {
    ctx.fillStyle = col; ctx.beginPath();
    for (let k = 0; k < n * 2; k++) { const an = (k / (n * 2)) * Math.PI * 2 + t * 0.4, rad = k % 2 ? h * 0.62 : h * 1.05; ctx.lineTo(Math.cos(an) * rad, Math.sin(an) * rad); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
    disc(0, 0, h * 0.3, gem); disc(-h * 0.08, -h * 0.08, h * 0.1, 'rgba(255,255,255,.8)');
  };
  switch (shape) {
    case 'aviator': ell(0, 0, h * 1.0, h * 0.9, '#6a4428'); ctx.fillStyle = '#9ad0ff'; for (const s of [-1, 1]) disc(h * 0.55, s * h * 0.38, h * 0.26, '#9ad0ff'); ell(-h * 0.5, 0, h * 0.35, h * 0.9, '#4a2c18'); break;
    case 'hardhat': ell(0, 0, h * 1.15, h * 1.0, '#ffd020'); ctx.fillStyle = '#e0a800'; ctx.fillRect(-h, -h * 0.12, h * 2, h * 0.24); break;
    case 'fez': disc(0, 0, h * 0.8, '#c02028'); ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-h * 0.9, h * 0.5 + Math.sin(t * 4) * 3); ctx.stroke(); disc(-h * 0.9, h * 0.5 + Math.sin(t * 4) * 3, h * 0.16, '#ffd040'); break;
    case 'plume': ell(0, 0, h * 1.05, h * 0.95, '#9aa0b0'); ell(-h * 0.5, 0, h * 1.1, h * 0.28, '#e03040', Math.sin(t * 3) * 0.15); break;
    case 'toque': case 'goldtoque': { const col = shape === 'goldtoque' ? '#ffd84a' : '#ffffff'; for (const [x, y] of [[0, 0], [h * 0.4, h * 0.4], [-h * 0.4, h * 0.4], [h * 0.4, -h * 0.4], [-h * 0.4, -h * 0.4]]) disc(x, y, h * 0.55, col); ctx.strokeStyle = 'rgba(0,0,0,.15)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, h * 0.9, 0, 7); ctx.stroke(); break; }
    case 'bandana': ell(0, 0, h * 0.95, h * 0.95, '#e04040'); for (const [x, y] of [[0.2, 0.2], [-0.3, -0.4], [0.4, -0.3]]) disc(x * h, y * h, h * 0.1, '#fff'); ell(-h * 1.1, h * 0.2, h * 0.45, h * 0.15, '#e04040', 0.5 + Math.sin(t * 6) * 0.2); break;
    case 'goggles': ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-h * 0.2, -h * 1.0, h * 0.35, h * 2.0); for (const s of [-1, 1]) { disc(h * 0.1, s * h * 0.45, h * 0.38, '#2a2a2a'); disc(h * 0.1, s * h * 0.45, h * 0.27, `rgba(255,140,40,${0.7 + 0.3 * Math.sin(t * 5)})`); } break;
    case 'headband': ctx.fillStyle = '#d02020'; ctx.fillRect(-h * 0.15, -h, h * 0.3, h * 2); for (const s of [-1, 1]) ell(-h * 1.0, s * h * 0.25, h * 0.6, h * 0.1, '#d02020', s * 0.3 + Math.sin(t * 7 + s) * 0.25); break;
    case 'straw': disc(0, 0, h * 1.7, '#e0c070'); ctx.strokeStyle = '#b89040'; ctx.lineWidth = 1; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.arc(0, 0, h * 0.4 * k, 0, 7); ctx.stroke(); } disc(0, 0, h * 0.7, '#d8b060'); ctx.strokeStyle = '#c03030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, h * 0.7, 0, 7); ctx.stroke(); break;
    case 'wildhair': ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); for (let k = 0; k < 18; k++) { const an = (k / 18) * Math.PI * 2, rad = k % 2 ? h * 0.8 : h * (1.3 + 0.15 * Math.sin(t * 8 + k)); ctx.lineTo(Math.cos(an) * rad, Math.sin(an) * rad); } ctx.closePath(); ctx.fill(); break;
    case 'hood': ell(-h * 0.25, 0, h * 1.25, h * 1.1, '#2a2440'); ell(h * 0.45, 0, h * 0.5, h * 0.7, 'rgba(0,0,0,.6)'); break;
    case 'cap': ell(-h * 0.1, 0, h * 0.95, h * 0.9, '#d03030'); ell(h * 0.8, 0, h * 0.55, h * 0.75, '#f0f0f0'); disc(-h * 0.1, 0, h * 0.25, '#fff'); break;
    case 'bubblehelm': ctx.fillStyle = 'rgba(170,230,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, h * 1.5, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(220,250,255,.9)'; ctx.lineWidth = 1.5; ctx.stroke(); disc(-h * 0.5, -h * 0.6, h * 0.2, 'rgba(255,255,255,.8)'); break;
    case 'fedora': disc(0, 0, h * 1.35, '#1a1a22'); ell(0, 0, h * 0.8, h * 0.65, '#2a2a34'); ctx.strokeStyle = '#a02030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, h * 0.8, h * 0.65, 0, 0, 7); ctx.stroke(); break;
    case 'visor': ctx.fillStyle = 'rgba(40,220,120,.75)'; ctx.beginPath(); ctx.arc(h * 0.2, 0, h * 1.2, -1.2, 1.2); ctx.lineTo(h * 0.2, 0); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.fillRect(-h * 0.6, -h * 0.9, h * 0.2, h * 1.8); break;
    case 'beret': ell(-h * 0.1, h * 0.15, h * 1.1, h * 0.95, '#3a5a2a', 0.3); disc(-h * 0.1, h * 0.15, h * 0.15, '#2a4a1a'); ctx.fillStyle = '#ffd040'; ctx.font = `${h * 0.8}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', h * 0.4, -h * 0.3); break;
    case 'greathelm': ell(0, 0, h * 1.3, h * 1.15, '#b0b8c8'); ctx.fillStyle = '#20242c'; ctx.fillRect(h * 0.4, -h * 0.7, h * 0.18, h * 1.4); ctx.fillStyle = '#ffd040'; ctx.fillRect(-h * 1.0, -h * 0.1, h * 2.0, h * 0.2); break;
    case 'halo': ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.shadowColor = '#80ffff'; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(0, 0, h * 1.2, 0, 7); ctx.stroke(); break;
    case 'brainjar': ctx.fillStyle = 'rgba(180,255,220,.3)'; ctx.beginPath(); ctx.arc(0, 0, h * 1.3, 0, 7); ctx.fill(); ctx.strokeStyle = '#d0fff0'; ctx.lineWidth = 1.5; ctx.stroke(); disc(0, 0, h * 0.8, '#ff9ab0'); ctx.strokeStyle = '#d06080'; ctx.lineWidth = 1; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.arc(k * h * 0.25, 0, h * 0.35, 0.5, 2.6); ctx.stroke(); } disc(h * 1.0, 0, h * 0.12, `hsl(${(t * 200) % 360},90%,60%)`); break;
    case 'mask': ell(h * 0.35, 0, h * 0.7, h * 0.95, ['#ffffff', '#ff60a0', '#60e0ff', '#ffd040'][Math.floor(t * 1.5) % 4]); disc(h * 0.6, -h * 0.35, h * 0.14, '#111'); disc(h * 0.6, h * 0.35, h * 0.14, '#111'); break;
    case 'crown': crown('#ffd040', '#e02040'); break;
    case 'gearcrown': { ctx.save(); ctx.rotate(t); crown('#e0b030', '#40a0ff', 8); ctx.restore(); break; }
    case 'nukecrown': crown('#40e040', `rgba(120,255,80,${0.6 + 0.4 * Math.sin(t * 6)})`); break;
    case 'corncrown': crown('#f0d040', '#70c030', 6); break;
    case 'coralcrown': crown('#ff7a70', '#40e0ff', 7); break;
    case 'sevencrown': crown('#ff40c0', '#ffd040'); ctx.fillStyle = '#ffffff'; ctx.font = `bold ${h * 0.5}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('7', 0, 0); break;
    case 'diadem': ctx.strokeStyle = '#c0b0ff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, h * 0.95, 0, 7); ctx.stroke(); for (let k = 0; k < 5; k++) { const an = k / 5 * 7 + t; disc(Math.cos(an) * h * 0.95, Math.sin(an) * h * 0.95, h * 0.16, '#ffffff'); } break;
    default: disc(0, 0, h, '#888');
  }
  ctx.restore();
}

/** '#rrggbb' or 'hsl(...)' with an alpha. */
function withAlpha(col, a) {
  if (col.startsWith('hsl(')) return col.replace('hsl(', 'hsla(').replace(')', `,${a})`);
  const n = parseInt(col.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
