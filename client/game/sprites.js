import { drawThemedMob } from './themes.js';
import { drawLookBack, drawLookOn, drawLookTop } from './looks.js';
// Procedural art. It's a world of foxes: every crew member is a fox (or a dog, a dinosaur,
// or a literal slot machine), dressed for the job. Top-down, facing where they aim.

const FUR = '#e8843a', FUR_DARK = '#b85e22', CREAM = '#fff1de';

export function drawCrew(ctx, a, t, opts = {}) {
  const { x, y, r } = a;
  const dressed = a.look && a.alive && !a.cloaked && !a.phased;   // (the hot vanity shop's looks)
  if (dressed) drawLookBack(ctx, a, t);
  ctx.save();
  ctx.translate(x, y);
  let alpha = 1;
  if (a.cloaked) alpha = opts.own ? 0.35 : 0.08 + (a.jitter || 0) * 0.35 * (0.5 + 0.5 * Math.sin(t * 40));
  if (a.phased) alpha = opts.own ? 0.4 : 0;
  ctx.globalAlpha = alpha;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(2, 4, r * 1.1, r * 0.8, 0, 0, 7); ctx.fill();
  if (!a.alive) { drawDead(ctx, a, t); ctx.restore(); return; }
  deadSince.delete(a.id);
  const face = a.facing || 0;
  const bob = a.moving ? Math.sin(t * 16 + a.id) * 1.2 : 0;
  ctx.rotate(face);
  if (a.cls === 'slots') drawSlotMachine(ctx, a, t);
  else if (a.cls === 'jorbal') drawDino(ctx, a, t, bob);
  else if (a.cls === 'dog') drawDog(ctx, a, t, bob);
  else drawFox(ctx, a, t, bob);
  if (dressed) drawLookOn(ctx, a, t);
  ctx.restore();
  if (dressed) drawLookTop(ctx, a, t);
  // hurt flash
  if (a.hurtT > 0) { ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#ff4030'; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 7); ctx.fill(); ctx.restore(); }
  if (a.phased && opts.own) { ctx.save(); ctx.strokeStyle = '#a0a0ff'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 5 + Math.sin(t * 6) * 2, 0, 7); ctx.stroke(); ctx.restore(); }
}

/** Landed from a reactor blast already hurt: a pile of bones, still burning. */
function drawBones(ctx, a, t) {
  const r = a.r;
  ctx.rotate(a.facing || 0);
  ctx.strokeStyle = '#f4efe0'; ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.22; ctx.beginPath(); ctx.moveTo(-r * 0.8, 0); ctx.lineTo(r * 0.3, 0); ctx.stroke();   // spine
  ctx.lineWidth = r * 0.12; for (let k = 0; k < 4; k++) { const x = -r * 0.5 + k * r * 0.22; ctx.beginPath(); ctx.arc(x, 0, r * 0.4, -1.2, 1.2); ctx.stroke(); }   // ribs
  for (const [x, y, a2] of [[-r * 0.9, r * 0.5, 0.6], [-r * 0.9, -r * 0.5, -0.6], [r * 0.1, r * 0.7, 1.2], [r * 0.2, -r * 0.65, -1.1]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(a2); ctx.beginPath(); ctx.moveTo(-r * 0.3, 0); ctx.lineTo(r * 0.3, 0); ctx.stroke(); ctx.fillStyle = '#f4efe0'; for (const e of [-1, 1]) { ctx.beginPath(); ctx.arc(e * r * 0.3, 0, r * 0.1, 0, 7); ctx.fill(); } ctx.restore(); }
  ctx.fillStyle = '#f4efe0'; ctx.beginPath(); ctx.ellipse(r * 0.75, 0, r * 0.45, r * 0.38, 0, 0, 7); ctx.fill();   // skull
  ctx.fillStyle = '#1a1010'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.85, s * r * 0.15, r * 0.1, 0, 7); ctx.fill(); }
  ctx.rotate(-(a.facing || 0));
  drawFlames(ctx, r, t, a.id);
}
/** Little flames licking up off someone (or their bones). */
export function drawFlames(ctx, r, t, id = 0) {
  for (let k = 0; k < 5; k++) {
    const ph = (t * 2.2 + k * 0.23 + id * 0.1) % 1, x = Math.sin(k * 2.1 + id) * r * 0.6, h = r * (0.7 + 0.5 * Math.sin(t * 13 + k));
    ctx.globalAlpha = 0.85 * (1 - ph * 0.6);
    ctx.fillStyle = k % 2 ? '#ffb030' : '#ff5a20';
    ctx.beginPath(); ctx.moveTo(x - r * 0.18, -ph * r * 0.6); ctx.quadraticCurveTo(x, -h - ph * r * 0.6, x + r * 0.18, -ph * r * 0.6); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Down! They flip over (a little hop and a full somersault), land belly-up with their legs in the air,
 * X-ed out eyes and their tongue hanging out.
 */
const deadSince = new Map();
function drawDead(ctx, a, t) {
  if (!deadSince.has(a.id)) deadSince.set(a.id, t);
  if (a.bones) { drawBones(ctx, a, t); return; }
  const k = Math.min(1, (t - deadSince.get(a.id)) / 0.55);
  const r = a.r;
  const hop = Math.sin(k * Math.PI) * r * 1.6;
  ctx.translate(0, -hop);
  ctx.rotate((a.facing || 0) + k * Math.PI * 2 * (a.id % 2 ? 1 : -1) + (k >= 1 ? Math.sin(t * 2 + a.id) * 0.04 : 0));
  if (k < 1) { // still tumbling: draw them normally, spinning
    if (a.cls === 'slots') drawSlotMachine(ctx, a, t); else if (a.cls === 'jorbal') drawDino(ctx, a, t, 0); else if (a.cls === 'dog') drawDog(ctx, a, t, 0); else drawFox(ctx, a, t, 0);
    return;
  }
  // belly-up: a pale tummy, four legs sticking up (wiggling feebly), tail flopped out
  const body = a.cls === 'jorbal' ? '#4cc050' : a.cls === 'dog' ? '#a87850' : a.cls === 'slots' ? '#c0a020' : OUTFIT[a.cls] || FUR;
  ctx.fillStyle = a.cls === 'slots' ? '#c0a020' : FUR; ctx.beginPath(); ctx.ellipse(-r * 1.1, r * 0.2, r * 0.8, r * 0.3, 0.4, 0, 7); ctx.fill();   // tail
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.95, r * 0.85, 0, 0, 7); ctx.fill();
  ctx.fillStyle = a.cls === 'slots' ? '#fff' : CREAM; ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.55, r * 0.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = a.cls === 'jorbal' ? '#3aa040' : FUR_DARK; ctx.lineWidth = Math.max(2, r * 0.22); ctx.lineCap = 'round';
  for (const [x, s] of [[-r * 0.5, -1], [-r * 0.5, 1], [r * 0.3, -1], [r * 0.3, 1]]) { const w = Math.sin(t * 9 + x) * r * 0.12; ctx.beginPath(); ctx.moveTo(x, s * r * 0.6); ctx.lineTo(x + w, s * r * 1.25); ctx.stroke(); }
  // head, upside down: X eyes, tongue lolling out the side
  const hx = r * 0.85;
  ctx.fillStyle = a.cls === 'jorbal' ? '#4cc050' : a.cls === 'dog' ? '#b08458' : a.cls === 'slots' ? '#d02040' : FUR;
  ctx.beginPath(); ctx.arc(hx, 0, r * 0.6, 0, 7); ctx.fill();
  ctx.strokeStyle = '#1a1010'; ctx.lineWidth = 1.6;
  for (const s of [-1, 1]) { const ex = hx + r * 0.1, ey = s * r * 0.25, q = r * 0.12; ctx.beginPath(); ctx.moveTo(ex - q, ey - q); ctx.lineTo(ex + q, ey + q); ctx.moveTo(ex + q, ey - q); ctx.lineTo(ex - q, ey + q); ctx.stroke(); }
  const lick = Math.sin(t * 3 + a.id) * r * 0.08;
  ctx.fillStyle = '#ff7a9a'; ctx.beginPath(); ctx.ellipse(hx + r * 0.6, r * 0.3 + lick, r * 0.3, r * 0.16, 0.6, 0, 7); ctx.fill();
  ctx.strokeStyle = '#d04a6a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx + r * 0.45, r * 0.2); ctx.lineTo(hx + r * 0.75, r * 0.42 + lick); ctx.stroke();
  // little stars circling
  ctx.rotate(-((a.facing || 0)));
  ctx.fillStyle = '#ffe680'; ctx.font = `${Math.max(8, r * 0.7)}px system-ui`; ctx.textAlign = 'center';
  for (let k2 = 0; k2 < 3; k2++) { const an = t * 3 + k2 * 2.1; ctx.fillText('✦', Math.cos(an) * r * 1.2, -r * 1.1 + Math.sin(an) * r * 0.4); }
}

function drawFox(ctx, a, t, bob) {
  const r = a.r;
  const cls = a.cls;
  // tail (behind)
  const wag = Math.sin(t * 6 + a.id) * 0.4;
  ctx.save(); ctx.rotate(Math.PI + wag * 0.5);
  ctx.fillStyle = FUR; ctx.beginPath(); ctx.ellipse(r * 1.0, 0, r * 0.9, r * 0.38, 0, 0, 7); ctx.fill();
  ctx.fillStyle = CREAM; ctx.beginPath(); ctx.ellipse(r * 1.65, 0, r * 0.32, r * 0.24, 0, 0, 7); ctx.fill();
  ctx.restore();
  // Bendin's black velvet vest has tails that sweep all the way down to his feet
  if (cls === 'vaelift') {
    const sway = Math.sin(t * 4 + a.id) * r * 0.12;
    ctx.fillStyle = '#141018';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-r * 0.3, s * r * 0.25); ctx.quadraticCurveTo(-r * 1.2, s * r * 0.55 + sway, -r * 2.0, s * r * 0.45 + sway * 1.6); ctx.lineTo(-r * 1.85, s * r * 0.1 + sway); ctx.quadraticCurveTo(-r * 1.0, s * r * 0.15, -r * 0.3, s * r * 0.02); ctx.fill(); }
    ctx.fillStyle = 'rgba(120,90,160,.25)'; ctx.beginPath(); ctx.ellipse(-r * 1.2, sway, r * 0.5, r * 0.1, 0, 0, 7); ctx.fill();   // velvet sheen
  }
  // body (outfit colour)
  const outfit = OUTFIT[cls] || '#888';
  ctx.fillStyle = outfit;
  ctx.beginPath(); ctx.ellipse(-r * 0.15, 0, r * 0.85, r * 0.95, 0, 0, 7); ctx.fill();
  if (cls === 'mrclean') { // MUSCLES
    ctx.fillStyle = FUR; ctx.beginPath(); ctx.arc(0, -r * 0.95, r * 0.42, 0, 7); ctx.arc(0, r * 0.95, r * 0.42, 0, 7); ctx.fill();
  }
  if (cls === 'scientist') { ctx.fillStyle = '#f4f4f4'; ctx.fillRect(-r * 0.9, -r * 0.75, r * 0.9, r * 1.5); }
  if (cls === 'agent') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-r * 0.5, -r * 0.2); ctx.lineTo(-r * 0.5, r * 0.2); ctx.fill(); ctx.fillStyle = '#c02020'; ctx.fillRect(-r * 0.4, -1.5, r * 0.35, 3); }
  if (cls === 'vaelift') { // khaki undergarment, a black velvet vest laced up the front
    ctx.fillStyle = '#141018'; ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 0.72, r * 0.88, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,110,180,.22)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.35, r * 0.35, r * 0.18, -0.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#c8b48a'; ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.12); ctx.lineTo(r * 0.35, -r * 0.2); ctx.lineTo(r * 0.35, r * 0.2); ctx.lineTo(-r * 0.7, r * 0.12); ctx.fill();   // the khaki showing between the laces
    ctx.strokeStyle = '#e8e0d0'; ctx.lineWidth = 1;
    ctx.beginPath(); for (let k = 0; k < 4; k++) { const x = -r * 0.6 + k * r * 0.25; ctx.moveTo(x, -r * 0.18); ctx.lineTo(x + r * 0.22, r * 0.18); ctx.moveTo(x, r * 0.18); ctx.lineTo(x + r * 0.22, -r * 0.18); } ctx.stroke();
  }
  // weapon / tool in hand
  drawTool(ctx, a, t);
  // head
  const hx = r * 0.55 + bob * 0.3;
  ctx.fillStyle = cls === 'chameleon' ? '#4fa06a' : FUR;
  ctx.beginPath(); ctx.arc(hx, 0, r * 0.62, 0, 7); ctx.fill();
  // ears
  ctx.fillStyle = cls === 'chameleon' ? '#3a8050' : FUR_DARK;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(hx - r * 0.25, s * r * 0.2); ctx.lineTo(hx - r * 0.55, s * r * 0.75); ctx.lineTo(hx + r * 0.05, s * r * 0.5); ctx.fill(); }
  // snout
  ctx.fillStyle = CREAM; ctx.beginPath(); ctx.ellipse(hx + r * 0.45, 0, r * 0.32, r * 0.24, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + r * 0.75, 0, r * 0.1, 0, 7); ctx.fill();
  // eyes
  ctx.fillStyle = '#1a1010';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.18, s * r * 0.24, r * 0.09, 0, 7); ctx.fill(); }
  drawHat(ctx, a, hx, r, t);
}

const OUTFIT = {
  pilot: '#3d6f96', engineer: '#c97a1e', urchid: '#c070d0', guard: '#4a58c0', chef: '#f0f0f0', mrclean: '#3a9060',
  missiletech: '#c0502a', commando: '#5a6a3a', farmer: '#4a6aa0', scientist: '#d8e8f0', chameleon: '#3a7050', trainer: '#a04040',
  vaelift: '#c8b48a', agent: '#1c1c22',
};

function drawHat(ctx, a, hx, r, t) {
  switch (a.cls) {
    case 'pilot': // goggles + scarf
      ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, 0, r * 0.6, -1.2, 1.2); ctx.stroke();
      ctx.fillStyle = '#9ee6ff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.15, s * r * 0.26, r * 0.15, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#e04040'; ctx.fillRect(-r * 0.2, -r * 0.6, r * 0.25, r * 1.2); break;
    case 'engineer': ctx.fillStyle = '#f4c542'; ctx.beginPath(); ctx.arc(hx - r * 0.1, 0, r * 0.55, Math.PI / 2, -Math.PI / 2); ctx.fill(); ctx.fillRect(hx - r * 0.15, -r * 0.6, r * 0.12, r * 1.2); break;
    case 'urchid': ctx.fillStyle = '#111'; for (const s of [-1, 1]) ctx.fillRect(hx + r * 0.08, s * r * 0.24 - r * 0.12, r * 0.22, r * 0.24); break;
    case 'guard': ctx.fillStyle = '#2a3480'; ctx.beginPath(); ctx.arc(hx - r * 0.05, 0, r * 0.55, Math.PI / 2, -Math.PI / 2); ctx.fill(); ctx.fillStyle = '#f4c542'; ctx.fillRect(-r * 0.3, -r * 0.5, r * 0.18, r * 0.18); break;
    case 'chef': ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx - r * 0.25, 0, r * 0.55, 0, 7); ctx.fill(); ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1; ctx.stroke(); break;
    case 'mrclean': ctx.fillStyle = '#e04040'; ctx.fillRect(hx - r * 0.2, -r * 0.62, r * 0.14, r * 1.24); break;
    case 'missiletech': ctx.fillStyle = '#ff8a3a'; ctx.beginPath(); ctx.arc(hx - r * 0.1, 0, r * 0.56, Math.PI / 2, -Math.PI / 2); ctx.fill(); ctx.fillStyle = '#333'; ctx.fillRect(hx + r * 0.05, -r * 0.4, r * 0.1, r * 0.8); break;
    case 'commando': ctx.fillStyle = '#d02828'; ctx.fillRect(hx - r * 0.2, -r * 0.62, r * 0.16, r * 1.24); ctx.beginPath(); ctx.moveTo(hx - r * 0.3, r * 0.5); ctx.lineTo(hx - r * 0.9, r * 0.8); ctx.lineTo(hx - r * 0.25, r * 0.65); ctx.fill(); break;
    case 'farmer': ctx.fillStyle = '#e8c860'; ctx.beginPath(); ctx.arc(hx - r * 0.1, 0, r * 0.85, 0, 7); ctx.fill(); ctx.fillStyle = '#c8a040'; ctx.beginPath(); ctx.arc(hx - r * 0.1, 0, r * 0.45, 0, 7); ctx.fill(); break;
    case 'scientist': ctx.fillStyle = 'rgba(140,220,255,.85)'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.2, s * r * 0.25, r * 0.16, 0, 7); ctx.fill(); } ctx.fillStyle = '#aaa'; ctx.beginPath(); ctx.arc(hx - r * 0.35, 0, r * 0.3, 0, 7); ctx.fill(); break;
    case 'chameleon': ctx.fillStyle = '#2a5a3a'; ctx.beginPath(); ctx.arc(hx - r * 0.2, 0, r * 0.58, Math.PI / 2, -Math.PI / 2); ctx.fill(); break;
    case 'trainer': ctx.fillStyle = '#d03030'; ctx.beginPath(); ctx.arc(hx - r * 0.05, 0, r * 0.55, Math.PI / 2, -Math.PI / 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(hx - r * 0.15, -r * 0.1, r * 0.2, r * 0.2); break;
    case 'vaelift': ctx.fillStyle = '#4a3ab0'; ctx.beginPath(); ctx.arc(hx - r * 0.15, 0, r * 0.62, Math.PI / 2, -Math.PI / 2); ctx.fill(); break;
    case 'agent': ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(hx - r * 0.15, 0, r * 0.52, Math.PI / 2, -Math.PI / 2); ctx.fill(); break;
  }
}

function drawTool(ctx, a, t) {
  const r = a.r;
  const swing = a.swingT > 0 ? (a.swingT / 0.2) * 1.6 - 0.8 : 0;
  ctx.save();
  ctx.translate(r * 0.2, r * 0.75);
  ctx.rotate(swing);
  const cls = a.cls;
  ctx.lineCap = 'round';
  const gun = (len, col = '#333', w = 3) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke(); };
  switch (cls) {
    case 'pilot': gun(r * 0.9); break;
    case 'engineer': ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.1, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(r * 1.2, 0, 3, 0, 7); ctx.stroke(); break;
    case 'urchid': ctx.fillStyle = '#7a5a30'; ctx.beginPath(); ctx.arc(r * 0.4, 0, r * 0.35, 0, 7); ctx.fill(); ctx.strokeStyle = '#f0f'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(r * 0.4, 0); ctx.lineTo(r * 0.8, -r * 0.4); ctx.stroke(); break;
    case 'guard': gun(r * 0.8); ctx.translate(0, -r * 1.5); gun(r * 0.8); break;
    case 'chef': ctx.fillStyle = '#ccc'; ctx.fillRect(0, -3, r * 1.0, 7); ctx.fillStyle = '#5a3a1a'; ctx.fillRect(-4, -2, 5, 5); break;
    case 'mrclean': ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.4, 0); ctx.stroke(); ctx.fillStyle = '#ccd'; ctx.beginPath(); ctx.moveTo(r * 1.1, -2); ctx.lineTo(r * 1.5, -8); ctx.lineTo(r * 1.6, 6); ctx.fill(); break;
    case 'missiletech': gun(r * 1.3, '#556', 6); if (a.chainsawOn) {
      ctx.translate((Math.random() - 0.5) * 1.6, -r * 1.5 + (Math.random() - 0.5) * 1.6);   // (it shakes)
      const L = r * 3.4;
      ctx.fillStyle = '#e0a020'; ctx.fillRect(-2, -5, 10, 10); ctx.fillStyle = '#3a3a3a'; ctx.fillRect(-1, -3, 6, 6);   // the engine housing
      ctx.fillStyle = '#9aa0a8'; ctx.beginPath(); ctx.moveTo(8, -3.5); ctx.lineTo(L, -3.5); ctx.arc(L, 0, 3.5, -Math.PI / 2, Math.PI / 2); ctx.lineTo(8, 3.5); ctx.fill();   // the bar
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2.2; ctx.setLineDash([2.4, 2]); ctx.lineDashOffset = -t * 140;   // the chain, racing round
      ctx.beginPath(); ctx.moveTo(8, -4.4); ctx.lineTo(L, -4.4); ctx.arc(L, 0, 4.4, -Math.PI / 2, Math.PI / 2); ctx.lineTo(8, 4.4); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ddd'; for (let k = 0; k < 8; k++) { const xx = 10 + ((k * (L - 10) / 8 + t * 140) % (L - 10)); ctx.fillRect(xx, -6, 1.6, 2); ctx.fillRect(xx, 4, 1.6, 2); }   // teeth
    } break;
    case 'commando': gun(r * 1.3, '#2a2a2a', 4); break;
    case 'farmer': gun(r * 1.2, '#5a4030', 4); break;
    case 'scientist': ctx.fillStyle = a.jar === 'acid' ? '#c0f040' : a.jar === 'explosive' ? '#ff6020' : a.jar === 'buff' ? '#f4c542' : '#a050e0'; ctx.fillRect(0, -4, 7, 9); break;
    case 'chameleon': ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.8, 0); ctx.stroke(); break;
    case 'trainer': ctx.fillStyle = '#e0e0e0'; ctx.fillRect(0, -4, 8, 8); ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r, r * 0.6, r * 1.6, 0); ctx.stroke(); break;
    case 'vaelift': { const f = a.form || 'staff'; ctx.strokeStyle = '#d0d0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-r * 0.4, 0); ctx.lineTo(r * (f === 'blade' ? 1.5 : 1.3), 0); ctx.stroke(); ctx.fillStyle = '#80f0ff'; ctx.beginPath(); ctx.arc(r * 1.3, 0, f === 'staff' ? 4 : 2, 0, 7); ctx.fill(); break; }
    case 'agent': gun(r * 0.7, '#111', 3); break;
  }
  ctx.restore();
}

function drawDog(ctx, a, t, bob) {
  const r = a.r;
  const wag = Math.sin(t * 14) * 0.5;
  ctx.save(); ctx.rotate(Math.PI + wag); ctx.strokeStyle = '#8a6040'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(r * 0.8, 0); ctx.lineTo(r * 1.5, 0); ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#a87850'; ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 1.05, r * 0.7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7a5030'; ctx.beginPath(); ctx.arc(-r * 0.4, r * 0.2, r * 0.3, 0, 7); ctx.fill();
  const hx = r * 0.85;
  ctx.fillStyle = '#b08458'; ctx.beginPath(); ctx.arc(hx, 0, r * 0.55, 0, 7); ctx.fill();
  ctx.fillStyle = '#6a4428'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx - r * 0.2, s * r * 0.55, r * 0.35, r * 0.18, s * 0.4, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(hx + r * 0.55, 0, r * 0.13, 0, 7); ctx.fill();
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.15, s * r * 0.22, r * 0.08, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#e04040'; ctx.fillRect(hx - r * 0.55, -r * 0.45, r * 0.15, r * 0.9); // collar
}

function drawDino(ctx, a, t, bob) {
  const r = a.r;
  ctx.fillStyle = '#3aa040'; ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.3); ctx.lineTo(-r * 1.6, 0); ctx.lineTo(-r * 0.6, r * 0.3); ctx.fill();
  ctx.fillStyle = '#4cc050'; ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.9, r * 0.85, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e8f0a0'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.5, r * 0.55, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#e05050'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.arc(-r * 0.4 + k * r * 0.35, 0, r * 0.14, 0, 7); ctx.fill(); }
  const hx = r * 0.7;
  ctx.fillStyle = '#4cc050'; ctx.beginPath(); ctx.arc(hx, 0, r * 0.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.15, s * r * 0.3, r * 0.2, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#111'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hx + r * 0.22, s * r * 0.3, r * 0.1, 0, 7); ctx.fill(); }
  if (a.cd && a.cd.fire > 0.2) { ctx.fillStyle = 'rgba(160,230,255,.7)'; ctx.beginPath(); ctx.arc(hx + r * 0.85, 0, r * 0.25, 0, 7); ctx.fill(); }
}

function drawSlotMachine(ctx, a, t) {
  const r = a.r;
  ctx.rotate(-(a.facing || 0)); // the slot machine doesn't turn, it rolls
  if (a.dashT > 0) ctx.rotate(t * 25);
  ctx.fillStyle = '#c0a020'; roundRect(ctx, -r, -r * 1.1, r * 2, r * 2.2, 4); ctx.fill();
  ctx.fillStyle = '#d02040'; ctx.fillRect(-r * 0.9, -r * 1.05, r * 1.8, r * 0.45);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r * 0.8, -r * 0.45, r * 1.6, r * 0.8);
  const syms = a.lastSpin?.reels?.slice(0, 3) || ['7', '7', '7'];
  ctx.fillStyle = '#c00'; ctx.font = `bold ${r * 0.6}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  syms.forEach((s, k) => ctx.fillText(s === '7' ? '7' : s === '💎' ? '◆' : s === '🍒' ? '●' : s === '🦊' ? 'F' : '⚒', -r * 0.53 + k * r * 0.53, -r * 0.05));
  ctx.fillStyle = '#333'; ctx.fillRect(r * 0.9, -r * 0.5, r * 0.25, r * 0.15);
  ctx.fillStyle = '#e02020'; ctx.beginPath(); ctx.arc(r * 1.15, -r * 0.8, r * 0.18, 0, 7); ctx.fill();
}

// ---------------------------------------------------------------------------
// enemies (random races and builds), creatures and the boss
export function drawMob(ctx, m, type, t, opts = {}) {
  const r = m.r;
  ctx.save();
  ctx.translate(m.x, m.y);
  if (m.trapped) ctx.globalAlpha = 0.8;
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(2, 4, r * 1.1, r * 0.8, 0, 0, 7); ctx.fill();
  if (m.marked) { ctx.strokeStyle = '#f4c542'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.lineDashOffset = -t * 20; ctx.beginPath(); ctx.arc(0, 0, r + 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
  if (m.team === 'crew' && !m.isJoe) { ctx.strokeStyle = '#7cc46a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, 7); ctx.stroke(); }
  // stuck in a bubble: they go red with panic and their eyes go wide (and they wobble)
  const trapped = !!m.trapped;
  if (trapped) ctx.rotate(Math.sin(t * 9 + m.id) * 0.25);
  // the old games' crews are their own sprites: upright, facing left or right
  if (type.body === 'sprite') { drawThemedMob(ctx, m, type, t); ctx.restore(); return; }
  if (type.body === 'shake') { drawShake(ctx, m, type, t); ctx.restore(); drawMobAfter(ctx, m, r, t); return; }
  if (type.body === 'arm') { drawArm(ctx, m, r, t); ctx.restore(); drawMobAfter(ctx, m, r, t); return; }
  if (type.body === 'reactor') { drawReactor(ctx, m, r, t); ctx.restore(); drawMobAfter(ctx, m, r, t); return; }
  if (type.body === 'plasmagen') { drawPlasmaGen(ctx, m, r, t); ctx.restore(); drawMobAfter(ctx, m, r, t); return; }
  ctx.rotate(m.facing || 0);
  const col = m.angryT > 0 ? '#e03030' : trapped ? mix(type.color, '#ff2a2a', 0.55) : type.color;
  const walk = Math.sin(t * 12 + m.id) * 0.25;
  ctx.fillStyle = col;
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.5;
  if (m.isJoe) { ctx.restore(); drawCrew(ctx, { ...m, cls: 'engineer', id: m.id, facing: m.facing }, t); ctx.save(); ctx.translate(m.x, m.y); ctx.fillStyle = '#fff'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('JOE', 0, -r - 12); ctx.restore(); return; }
  switch (type.body) {
    case 'human': { // other diggers: helmet, shoulders, a lamp
      ctx.fillStyle = shade(col, -20); ctx.beginPath(); ctx.ellipse(-r * 0.1, 0, r * 0.75, r * 1.05, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e0b090'; ctx.beginPath(); ctx.arc(r * 0.3, 0, r * 0.5, 0, 7); ctx.fill();
      ctx.fillStyle = type.race === 'mantle' ? '#3a2020' : '#c8a040'; ctx.beginPath(); ctx.arc(r * 0.2, 0, r * 0.52, Math.PI / 2, -Math.PI / 2); ctx.fill();
      ctx.fillStyle = '#fff6a0'; ctx.beginPath(); ctx.arc(r * 0.05, 0, r * 0.14, 0, 7); ctx.fill();
      for (const s of [-1, 1]) { ctx.fillStyle = shade(col, -40); ctx.beginPath(); ctx.arc(r * 0.1, s * r * 0.95, r * 0.28, 0, 7); ctx.fill(); }
      // thieving crews dress the part
      switch (type.hat) {
        case 'pirate': ctx.fillStyle = '#141414'; ctx.beginPath(); ctx.moveTo(r * 0.05, -r * 0.75); ctx.lineTo(r * 0.6, 0); ctx.lineTo(r * 0.05, r * 0.75); ctx.lineTo(-r * 0.15, 0); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(r * 0.15, -r * 0.08, r * 0.12, r * 0.16); ctx.fillStyle = '#111'; ctx.fillRect(r * 0.55, -r * 0.4, r * 0.2, r * 0.18); break;   // tricorn + eyepatch
        case 'hood': ctx.fillStyle = '#2a2a34'; ctx.beginPath(); ctx.arc(r * 0.25, 0, r * 0.6, Math.PI * 0.35, -Math.PI * 0.35); ctx.fill(); break;
        case 'mask': ctx.fillStyle = '#111'; ctx.fillRect(r * 0.45, -r * 0.42, r * 0.2, r * 0.84); break;   // robber's eye mask
        case 'bandana': ctx.fillStyle = '#c02828'; ctx.beginPath(); ctx.moveTo(r * 0.55, -r * 0.45); ctx.lineTo(r * 0.85, 0); ctx.lineTo(r * 0.55, r * 0.45); ctx.fill(); ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.ellipse(r * 0.1, 0, r * 0.5, r * 0.9, 0, 0, 7); ctx.fill(); break;   // bandana + wide hat
        case 'visor': ctx.fillStyle = 'rgba(80,255,140,.85)'; ctx.fillRect(r * 0.5, -r * 0.45, r * 0.15, r * 0.9); break;
      }
      break;
    }
    case 'stork': { // long legs running, long beak
      const run = Math.sin(t * 22 + m.id) * r * 0.5;
      ctx.strokeStyle = '#e08030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.3); ctx.lineTo(-r * 0.2 + run, -r * 1.1); ctx.moveTo(-r * 0.2, r * 0.3); ctx.lineTo(-r * 0.2 - run, r * 1.1); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 0.9, r * 0.6, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.ellipse(-r * 0.7, 0, r * 0.4, r * 0.55, 0, 0, 7); ctx.fill();   // black wingtips
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(r * 0.7, 0, r * 0.35, 0, 7); ctx.fill();
      ctx.fillStyle = '#f08030'; ctx.beginPath(); ctx.moveTo(r * 0.95, -r * 0.1); ctx.lineTo(r * 2.0, 0); ctx.lineTo(r * 0.95, r * 0.1); ctx.fill();
      break;
    }
    case 'rock': { // a walking boulder
      ctx.fillStyle = col; ctx.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; const v = 0.82 + 0.18 * Math.sin(k * 2.7 + m.id); ctx.lineTo(Math.cos(a) * r * v, Math.sin(a) * r * v); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(col, -25); for (const [x, y, s] of [[-0.3, -0.3, 0.25], [0.2, 0.35, 0.2], [-0.4, 0.3, 0.15]]) { ctx.beginPath(); ctx.arc(x * r, y * r, s * r, 0, 7); ctx.fill(); }
      ctx.fillStyle = shade(col, -10); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.35, s * r * 1.0, r * 0.38, 0, 7); ctx.fill(); }   // fists
      break;
    }
    case 'berry': { // a giant strawberry, rolling
      ctx.rotate(m.spin || t * 6);
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(r * 1.1, 0); ctx.quadraticCurveTo(r * 0.6, r * 1.1, -r * 0.7, r * 0.75); ctx.quadraticCurveTo(-r * 1.1, 0, -r * 0.7, -r * 0.75); ctx.quadraticCurveTo(r * 0.6, -r * 1.1, r * 1.1, 0); ctx.fill();
      ctx.fillStyle = '#fff4a0'; for (let k = 0; k < 10; k++) { const a = k * 2.4, d = (k % 3 + 1) * r * 0.22; ctx.fillRect(Math.cos(a) * d - 1, Math.sin(a) * d - 1.5, 2, 3); }
      ctx.fillStyle = '#3aa040'; for (let k = 0; k < 5; k++) { const a = Math.PI + (k - 2) * 0.45; ctx.beginPath(); ctx.moveTo(-r * 0.65, 0); ctx.lineTo(-r * 0.65 + Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); ctx.lineTo(-r * 0.6, 0); ctx.fill(); }
      break;
    }
    case 'rabbit': { // a rabbit mid-tumble: a fluffy ball, ears flapping, spinning end over end
      ctx.rotate(Math.sin(m.hop || t * 14) * 0.9);
      const sq = 1 + Math.sin((m.hop || t * 14) * 2) * 0.12;
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, r * sq, r / sq, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-r * 0.95, 0, r * 0.35, 0, 7); ctx.fill();   // tail
      for (const s of [-1, 1]) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(r * 0.55, s * r * 0.55, r * 0.75, r * 0.22, s * (0.5 + Math.sin(t * 20 + m.id) * 0.3), 0, 7); ctx.fill(); ctx.fillStyle = '#f0a0b0'; ctx.beginPath(); ctx.ellipse(r * 0.6, s * r * 0.55, r * 0.5, r * 0.1, s * (0.5 + Math.sin(t * 20 + m.id) * 0.3), 0, 7); ctx.fill(); }
      ctx.fillStyle = type.eye; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.6, s * r * 0.22, r * 0.12, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.fillRect(r * 0.85, -r * 0.1, r * 0.14, r * 0.2);   // buck teeth
      break;
    }
    case 'koala': { // a koala hauling itself along on its claws, glaring
      const heave = Math.max(0, Math.sin(m.drag || t * 5));
      ctx.fillStyle = shade(col, -15); ctx.beginPath(); ctx.ellipse(-r * 0.25, 0, r * 0.9, r * 0.75, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      for (const s of [-1, 1]) { const reach = r * (0.7 + 0.5 * heave); ctx.beginPath(); ctx.moveTo(r * 0.1, s * r * 0.5); ctx.lineTo(r * 0.1 + reach, s * r * (0.75 - 0.2 * heave)); ctx.stroke(); for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(r * 0.1 + reach, s * r * (0.75 - 0.2 * heave)); ctx.lineTo(r * 0.3 + reach, s * r * (0.75 - 0.2 * heave) + k * 3); ctx.stroke(); } }
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(r * 0.45, 0, r * 0.6, 0, 7); ctx.fill();
      for (const s of [-1, 1]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(r * 0.35, s * r * 0.62, r * 0.36, 0, 7); ctx.fill(); ctx.fillStyle = '#e8e8ec'; ctx.beginPath(); ctx.arc(r * 0.35, s * r * 0.62, r * 0.2, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#2a2a30'; ctx.beginPath(); ctx.ellipse(r * 0.82, 0, r * 0.2, r * 0.15, 0, 0, 7); ctx.fill();   // big nose
      ctx.fillStyle = type.eye; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.6, s * r * 0.2, r * 0.09, 0, 7); ctx.fill(); }
      ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 1.5; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(r * 0.5, s * r * 0.08); ctx.lineTo(r * 0.68, s * r * 0.32); ctx.stroke(); }   // angry brows
      if (m.cling) { ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = `bold ${Math.max(8, r * 0.7)}px system-ui`; ctx.textAlign = 'center'; ctx.fillText('!', 0, -r * 1.1); }
      break;
    }
    case 'lizard': { // a lizard with dynamite strapped on; once the fuse is lit, it sparks and it SPRINTS
      const lit = m.fuse != null, wig = Math.sin(t * (lit ? 40 : 18) + m.id) * 0.3;
      ctx.fillStyle = shade(col, -20); ctx.beginPath(); ctx.moveTo(-r * 0.6, 0); ctx.quadraticCurveTo(-r * 1.4, wig * r * 2, -r * 2.0, wig * r); ctx.lineTo(-r * 0.6, r * 0.15); ctx.fill();   // tail
      ctx.strokeStyle = shade(col, -35); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      for (const [x, s] of [[0.4, 1], [0.4, -1], [-0.4, 1], [-0.4, -1]]) { const k = Math.sin(t * (lit ? 40 : 18) + x * 5 + s) * 0.35; ctx.beginPath(); ctx.moveTo(x * r, s * r * 0.35); ctx.lineTo(x * r + k * r, s * r * 0.85); ctx.stroke(); }
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.8, r * 0.42, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(r * 0.85, 0, r * 0.38, r * 0.3, 0, 0, 7); ctx.fill();
      ctx.fillStyle = type.eye; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.95, s * r * 0.2, r * 0.1, 0, 7); ctx.fill(); }
      // the dynamite: three red sticks taped across its back, and a fuse
      const big = m.blast && m.blast.r > 90;
      for (let k = -1; k <= 1; k++) { ctx.fillStyle = '#d02020'; ctx.fillRect(-r * 0.45, k * r * 0.17 - r * 0.07, r * (big ? 1.0 : 0.8), r * 0.14); }
      ctx.fillStyle = '#e8d8a0'; ctx.fillRect(-r * 0.1, -r * 0.3, r * 0.12, r * 0.6);   // the tape
      ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-r * 0.45, 0); ctx.quadraticCurveTo(-r * 0.8, -r * 0.4, -r * 0.7, -r * 0.7); ctx.stroke();
      if (lit) { ctx.fillStyle = Math.random() < 0.5 ? '#fff080' : '#ff8020'; ctx.beginPath(); ctx.arc(-r * 0.7, -r * 0.7, 2 + Math.random() * 3, 0, 7); ctx.fill(); }
      break;
    }
    case 'virus': { // a spiky green ball with a screaming mouth
      const pul = 1 + Math.sin(t * 14 + m.id) * 0.1;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r * pul, 0, 7); ctx.fill();
      ctx.strokeStyle = shade(col, -30); ctx.lineWidth = 2; for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + t; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5); ctx.stroke(); ctx.fillStyle = '#e0ff60'; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5, 1.6, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#300'; ctx.beginPath(); ctx.ellipse(r * 0.35, 0, r * 0.25, r * 0.35 * (0.6 + 0.4 * Math.abs(Math.sin(t * 9 + m.id))), 0, 0, 7); ctx.fill();
      break;
    }
    case 'leviathan': { // the Leviathan: a vast armoured thing with a ring of tusks, walking through walls
      const pulse = 1 + Math.sin(t * 2.5) * 0.03;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = shade(col, -30);
      for (let k = 0; k < 6; k++) { const a = (k - 2.5) * 0.5 + Math.PI, w2 = Math.sin(t * 3 + k) * 0.15; ctx.save(); ctx.rotate(a + w2); ctx.beginPath(); ctx.ellipse(r * 1.0, 0, r * 0.7, r * 0.22, 0, 0, 7); ctx.fill(); ctx.restore(); }   // legs / tentacles behind
      const gr = ctx.createRadialGradient(-r * 0.2, -r * 0.2, 4, 0, 0, r);
      gr.addColorStop(0, shade(col, 50)); gr.addColorStop(0.6, col); gr.addColorStop(1, shade(col, -40));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.85, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 3; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(-r * 0.2, 0, r * (0.35 + k * 0.15), -1, 1); ctx.stroke(); }   // armour plates
      ctx.fillStyle = '#f0e8d0'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(r * 0.75, k * r * 0.18 - 4); ctx.lineTo(r * 1.35, k * r * 0.24); ctx.lineTo(r * 0.75, k * r * 0.18 + 4); ctx.fill(); }   // tusks
      ctx.fillStyle = type.eye; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.45, s * r * 0.4, r * 0.11, 0, 7); ctx.fill(); }
      ctx.restore(); drawMobAfter(ctx, m, r, t); return;
    }
    case 'spider': {
      ctx.strokeStyle = shade(col, 20); ctx.lineWidth = Math.max(1.5, r * 0.12);
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const a = (k - 1.5) * 0.45 + walk * (k % 2 ? 1 : -1); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(Math.cos(a) * r * 1.1, s * r * 1.3, Math.cos(a) * r * 1.5 - r * 0.2, s * r * 1.7); ctx.stroke(); }
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-r * 0.45, 0, r * 0.85, r * 0.7, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(r * 0.45, 0, r * 0.45, 0, 7); ctx.fill();
      ctx.fillStyle = '#a02020'; ctx.beginPath(); ctx.moveTo(-r * 0.8, 0); ctx.lineTo(-r * 0.45, -r * 0.25); ctx.lineTo(-r * 0.1, 0); ctx.lineTo(-r * 0.45, r * 0.25); ctx.fill();
      break;
    }
    case 'blob': {
      const wob = 1 + Math.sin(t * 5 + m.id) * 0.08;
      ctx.globalAlpha *= 0.9; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15 * wob, r / wob, 0, 0, 7); ctx.fill(); ctx.globalAlpha = trapped ? 0.8 : 1;
      ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.35, r * 0.25, 0, 7); ctx.fill();
      ctx.fillStyle = shade(col, -35); for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-r * 0.4 + k * r * 0.35, r * 0.2, r * 0.1, 0, 7); ctx.fill(); }
      break;
    }
    case 'squid': {
      ctx.strokeStyle = shade(col, -25); ctx.lineWidth = Math.max(2, r * 0.18); ctx.lineCap = 'round';
      for (let k = 0; k < 6; k++) { const s = (k - 2.5) * 0.28, w2 = Math.sin(t * 6 + k + m.id) * r * 0.4; ctx.beginPath(); ctx.moveTo(-r * 0.4, s * r * 1.4); ctx.quadraticCurveTo(-r * 1.2, s * r * 1.8 + w2, -r * 1.9, s * r * 2 - w2); ctx.stroke(); }
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(r * 0.1, 0, r * 0.95, r * 0.8, 0, 0, 7); ctx.fill(); ctx.stroke();
      break;
    }
    case 'crystal': {
      ctx.fillStyle = col;
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); ctx.lineTo(Math.cos(a + 0.25) * r * 1.3, Math.sin(a + 0.25) * r * 1.3); ctx.lineTo(Math.cos(a + 0.5) * r * 0.5, Math.sin(a + 0.5) * r * 0.5); ctx.fill(); }
      ctx.fillStyle = shade(col, 40); ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-r * 0.3, -r * 0.4, r * 0.18, r * 0.5);
      break;
    }
    case 'eye': { // a floating eyeball with a nerve tail
      ctx.strokeStyle = '#a04040'; ctx.lineWidth = Math.max(2, r * 0.15); ctx.beginPath(); ctx.moveTo(-r * 0.8, 0); ctx.quadraticCurveTo(-r * 1.6, walk * 20, -r * 2.2, -walk * 10); ctx.stroke();
      ctx.fillStyle = '#f0e8e0'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(160,40,40,.6)'; ctx.lineWidth = 1; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-r * 0.9, (k - 1.5) * r * 0.4); ctx.lineTo(-r * 0.2, (k - 1.5) * r * 0.15); ctx.stroke(); }
      ctx.fillStyle = type.eye; ctx.beginPath(); ctx.arc(r * 0.45, 0, r * (trapped ? 0.55 : 0.4), 0, 7); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(r * 0.55, 0, r * (trapped ? 0.12 : 0.2), 0, 7); ctx.fill();
      ctx.restore(); drawMobAfter(ctx, m, r, t); return;
    }
    case 'hoarder': { // a hulking scrap-golem with a sack of stolen metal on its back
      ctx.fillStyle = '#6a5a40'; ctx.beginPath(); ctx.arc(-r * 0.75, 0, r * 0.7, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9a9aa0'; for (let k = 0; k < 5; k++) ctx.fillRect(-r * 1.1 + k * r * 0.15, -r * 0.4 + (k % 3) * r * 0.2, r * 0.2, r * 0.12);
      ctx.fillStyle = col; roundRect(ctx, -r * 0.6, -r * 0.85, r * 1.5, r * 1.7, r * 0.3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(col, -30); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.3, s * r * 1.0, r * 0.45, 0, 7); ctx.fill(); }
      ctx.fillStyle = shade(col, 25); ctx.fillRect(r * 0.2, -r * 0.35, r * 0.55, r * 0.7);
      break;
    }
    case 'round': ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shade(col, -30); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.5, s * r * 0.8, r * 0.35, 0, 7); ctx.fill(); } break;
    case 'long': ctx.beginPath(); ctx.ellipse(0, 0, r * 1.3, r * 0.7, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = shade(col, -40); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r * 1.2, 0); ctx.quadraticCurveTo(-r * 2, walk * 20, -r * 2.4, 0); ctx.stroke();
      ctx.fillStyle = shade(col, 30); for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(r * 0.7, s * r * 0.55, r * 0.25, 0, 7); ctx.fill(); } break;
    case 'shell': ctx.beginPath(); ctx.ellipse(0, 0, r * 1.1, r, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = shade(col, -40); ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r * 0.6, 0); ctx.stroke();
      ctx.strokeStyle = shade(col, -20); ctx.lineWidth = 2; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-r * 0.4 + k * r * 0.4, s * r * 0.8); ctx.lineTo(-r * 0.5 + k * r * 0.4 + walk * 6, s * r * 1.35); ctx.stroke(); } break;
    case 'worm': for (let k = 3; k >= 0; k--) { ctx.fillStyle = shade(col, -k * 8); ctx.beginPath(); ctx.arc(-k * r * 0.55, Math.sin(t * 6 + k + m.id) * r * 0.25, r * (1 - k * 0.12), 0, 7); ctx.fill(); } break;
    case 'square': ctx.fillRect(-r, -r, r * 2, r * 2); ctx.strokeRect(-r, -r, r * 2, r * 2); ctx.fillStyle = shade(col, -25); ctx.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2); break;
    case 'wing': ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, 7); ctx.fill(); ctx.fillStyle = shade(col, -20);
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, s * r * 0.3); ctx.lineTo(-r * 0.6, s * r * (1.6 + walk)); ctx.lineTo(r * 0.4, s * r * 0.9); ctx.fill(); } break;
    case 'boss': {
      const pulse = 1 + Math.sin(t * 3) * 0.04;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#5a1a08'; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + t * 0.4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); ctx.lineTo(Math.cos(a + 0.2) * r * 1.5, Math.sin(a + 0.2) * r * 1.5); ctx.lineTo(Math.cos(a + 0.4) * r * 0.8, Math.sin(a + 0.4) * r * 0.8); ctx.fill(); }
      const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
      gr.addColorStop(0, '#ffe060'); gr.addColorStop(0.4, '#e05010'); gr.addColorStop(1, '#601808');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff07a'; for (const s of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(r * 0.5, s * r * 0.35, r * 0.12, 0, 7); ctx.fill(); }
      break;
    }
    default: ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  }
  // eyes (wide and white with tiny pupils when they're stuck in a bubble)
  if (type.body !== 'boss') {
    const ex = type.body === 'human' ? r * 0.55 : r * 0.6;
    if (trapped) {
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(ex, s * r * 0.33, Math.max(3, r * 0.3), 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(ex + Math.sin(t * 13 + s) * r * 0.06, s * r * 0.33 + Math.cos(t * 11) * r * 0.05, Math.max(1, r * 0.08), 0, 7); ctx.fill();
      }
    } else {
      ctx.fillStyle = type.eye;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(ex, s * r * 0.3, Math.max(1.5, r * 0.14), 0, 7); ctx.fill(); }
    }
    drawEnemyWeapon(ctx, type.weapon, r, m);
  }
  ctx.restore();
  drawMobAfter(ctx, m, r, t);
}
/**
 * A giant milkshake, standing up (it's a tall glass): pink glass with stripes, a dome of whipped
 * cream, a cherry and a bendy straw, googly eyes, little waddling feet. It cracks as it gets hurt,
 * and when it tips over it swings down flat on its side toward where it's spilling.
 */
function drawShake(ctx, m, type, t) {
  const r = m.r, col = type.color;
  const hp = m.maxHp ? m.hp / m.maxHp : 1;
  // tipping: down in 0.45s, lie there sloshing, wobble back up from 1.4s to 2s
  let tip = 0, side = 1;
  if (m.tip) {
    const k = m.tip.t;
    side = Math.cos(m.tip.a) >= 0 ? 1 : -1;
    tip = k < 0.45 ? (k / 0.45) ** 2 : k < 1.4 ? 1 : Math.max(0, 1 - (k - 1.4) / 0.6);
  }
  const wob = m.tip ? 0 : Math.sin(t * 7 + m.id) * 0.06;
  ctx.save();
  ctx.translate(0, r * 0.9);                                 // pivot on the bottom of the glass
  ctx.rotate(side * tip * Math.PI * 0.5 + wob);
  ctx.translate(0, -r * 0.9);
  // feet (tucked in when it's down)
  if (tip < 0.5) { ctx.fillStyle = '#c87890'; const step = Math.sin(t * 10 + m.id) * r * 0.12; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.32, r * 0.95 + (s > 0 ? step : -step) * 0.4, r * 0.2, r * 0.11, 0, 0, 7); ctx.fill(); } }
  // the glass
  const top = -r * 0.55, bot = r * 0.9, wt = r * 0.72, wb = r * 0.5;
  const glass = new Path2D();
  glass.moveTo(-wt, top); glass.lineTo(wt, top); glass.lineTo(wb, bot); glass.quadraticCurveTo(0, bot + r * 0.1, -wb, bot); glass.closePath();
  ctx.fillStyle = col; ctx.fill(glass);
  ctx.save(); ctx.clip(glass);
  ctx.fillStyle = 'rgba(255,255,255,.28)'; for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.34 - r * 0.1, top); ctx.lineTo(k * r * 0.34 + r * 0.06, top); ctx.lineTo(k * r * 0.26 + r * 0.04, bot); ctx.lineTo(k * r * 0.26 - r * 0.08, bot); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(-wt * 0.8, top + r * 0.1, r * 0.12, r * 1.1);   // shine
  if (m.hurtT > 0) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-r * 2, -r * 2, r * 4, r * 4); }
  // cracks as it takes damage (always the same cracks for the same milkshake)
  const crack = (seed, len) => {
    let x = Math.sin(seed * 12.9 + m.id) * r * 0.5, y = top + r * 0.2 + ((seed * 0.37 + m.id * 0.13) % 1) * r * 0.9;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 1; k <= len; k++) { x += Math.sin(seed * 7 + k * 2.3 + m.id) * r * 0.22; y += r * 0.16; ctx.lineTo(x, y); if (k === 2) { ctx.moveTo(x, y); ctx.lineTo(x + r * 0.2, y - r * 0.1); ctx.moveTo(x, y); } }
    ctx.stroke();
  };
  ctx.strokeStyle = 'rgba(40,20,30,.75)'; ctx.lineWidth = 1.6;
  if (hp < 0.75) crack(1, 4);
  if (hp < 0.5) crack(2, 5);
  if (hp < 0.28) { crack(3, 6); crack(4, 4); ctx.fillStyle = 'rgba(255,250,240,.8)'; for (let k = 0; k < 3; k++) { const yy = (t * 30 + k * 23 + m.id * 7) % (r * 1.2); ctx.beginPath(); ctx.arc(Math.sin(k * 3 + m.id) * r * 0.3, top + r * 0.4 + yy, 2, 0, 7); ctx.fill(); } }
  ctx.restore();
  ctx.strokeStyle = 'rgba(60,20,30,.5)'; ctx.lineWidth = 1.5; ctx.stroke(glass);
  // whipped cream (sloshing out the top when it's tipped), cherry, straw
  ctx.fillStyle = '#fff8f0';
  for (const [x, y, s] of [[-0.45, 0, 0.32], [0, -0.12, 0.38], [0.45, 0, 0.32], [-0.2, -0.32, 0.28], [0.22, -0.3, 0.27], [0, -0.5, 0.22]]) { ctx.beginPath(); ctx.arc(x * r, top + y * r, s * r, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#e8dccc'; ctx.beginPath(); ctx.arc(r * 0.15, top - r * 0.05, r * 0.1, 0, 7); ctx.fill();
  if (tip < 0.6) { ctx.fillStyle = '#d01830'; ctx.beginPath(); ctx.arc(r * 0.05, top - r * 0.72, r * 0.16, 0, 7); ctx.fill(); ctx.strokeStyle = '#3a6020'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(r * 0.05, top - r * 0.86); ctx.quadraticCurveTo(r * 0.15, top - r * 1.1, r * 0.3, top - r * 1.1); ctx.stroke(); }
  ctx.strokeStyle = '#f0f0f0'; ctx.lineWidth = r * 0.13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-r * 0.3, top + r * 0.1); ctx.lineTo(-r * 0.45, top - r * 0.9); ctx.lineTo(-r * 0.75, top - r * 1.1); ctx.stroke();
  ctx.strokeStyle = '#e04050'; ctx.lineWidth = r * 0.05; ctx.setLineDash([r * 0.12, r * 0.12]); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
  // the face: googly eyes that look where it's going, an O of a mouth (wider when it's going over)
  const lx = Math.cos(m.facing || 0) * r * 0.06, ly = Math.sin(m.facing || 0) * r * 0.06;
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * r * 0.24, top + r * 0.45, r * 0.17, 0, 7); ctx.fill();
    ctx.fillStyle = type.eye; ctx.beginPath(); ctx.arc(s * r * 0.24 + lx, top + r * 0.47 + ly, r * 0.08, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#5a1a2a'; ctx.beginPath(); ctx.ellipse(0, top + r * 0.82, r * 0.12 + tip * r * 0.08, r * 0.08 + tip * r * 0.12, 0, 0, 7); ctx.fill();
  ctx.restore();
}

/** A Giant Squid tentacle, punched down through the roof: a hole, and a thick arm rearing up out of it. */
function drawArm(ctx, m, r, t) {
  const gold = m.invuln && Math.sin(t * 18) > -0.3;
  const col = gold ? '#e8b830' : '#8a2a5a', dark = gold ? '#a07010' : '#4a1230', spot = gold ? '#fff0a0' : '#e080b0';
  ctx.rotate(-(m.facing || 0));   // (it doesn't turn: it sways)
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.beginPath(); ctx.ellipse(0, r * 0.4, r * 1.3, r * 0.55, 0, 0, 7); ctx.fill();   // the hole
  const swing = (m.atkT ?? 1) < 0.35 ? 1 : 0;   // (winding up to slam)
  const sway = Math.sin(t * 2.4 + m.id) * 0.35 + swing * 0.9;
  ctx.lineCap = 'round';
  let x = 0, y = r * 0.3;
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + sway * (k / 6) + Math.sin(t * 3 + k + m.id) * 0.12, len = r * 0.55, w = r * (0.75 - k * 0.1);
    const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
    ctx.strokeStyle = dark; ctx.lineWidth = w + 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    ctx.fillStyle = spot; ctx.beginPath(); ctx.arc((x + nx) / 2 + 2, (y + ny) / 2, Math.max(1.5, w * 0.16), 0, 7); ctx.fill();
    x = nx; y = ny;
  }
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, 7); ctx.fill();
}
/**
 * A ship's power core. A hole is cut through the deck near the bottom of its room, a walkway (grating and
 * a rail) built round it, and the core stands in the pit and goes down through the floor below: a crystal
 * spire, a nuclear pile, a column of tar, a tank of slime, a box of pure light or a golden ark. Every one
 * is different (its seed picks its shape, colours and how it turns). It turns while it's alive, cracks as
 * it's hurt, smokes near the end, shakes when it's going, and when the ship is destroyed it overloads.
 */
export const CORE_GLOW = { crystal: '170,120,255', nuke: '80,255,150', tar: '255,140,40', slime: '120,255,80', lightbox: '255,255,230', ark: '255,210,90' };
export function drawCore(ctx, m, t) { ctx.save(); ctx.translate(m.x, m.y); drawReactor(ctx, m, m.r || 34, t); ctx.restore(); }
function drawReactor(ctx, m, r, t) {
  const W = m.coreW || r * 2.4, H = m.coreH || r * 4, kind = m.coreKind || 'nuke', seed = m.seed || m.id || 1;
  const sr = (k) => { const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  const hpK = m.maxHp ? Math.max(0, m.hp / m.maxHp) : 1, dead = m.hp <= 0 && m.maxHp;
  const hot = !!m.overload, pulse = 0.5 + 0.5 * Math.sin(t * (hot ? 12 : 2.5) + seed);
  const spin = dead ? 0 : (hot ? 3 : 0.35 + sr(1) * 0.55) * (sr(2) < 0.5 ? -1 : 1), rot = t * spin + sr(3) * 6;
  // shaking: going critical, or nearly dead
  const quake = hot ? 4 : hpK < 0.15 && !dead ? 2.5 : 0;
  if (quake) ctx.translate((Math.random() - 0.5) * quake, (Math.random() - 0.5) * quake);
  const glow = hot ? `255,${Math.round(60 + 60 * pulse)},40` : dead ? '90,90,100' : (CORE_GLOW[kind] || '80,255,150');
  const pw = W * 1.05, ph = W * 0.42;   // the pit
  // the walkway round the pit: grating, bolts, a rail along the front
  ctx.fillStyle = '#262a30'; ctx.fillRect(-W * 1.35, -ph * 1.55, W * 2.7, ph * 3.1);
  ctx.strokeStyle = '#3c424a'; ctx.lineWidth = 1;
  for (let x = -W * 1.35 + 6; x < W * 1.35; x += 9) { ctx.beginPath(); ctx.moveTo(x, -ph * 1.55); ctx.lineTo(x, ph * 1.55); ctx.stroke(); }
  ctx.strokeStyle = '#555c66'; ctx.lineWidth = 3; ctx.strokeRect(-W * 1.35, -ph * 1.55, W * 2.7, ph * 3.1);
  ctx.fillStyle = '#8a9098'; for (const [bx, by] of [[-1.28, -1.42], [1.28, -1.42], [-1.28, 1.42], [1.28, 1.42]]) { ctx.beginPath(); ctx.arc(bx * W, by * ph, 2.5, 0, 7); ctx.fill(); }
  // the pit itself: rings stepping down into the dark, lit from below by the core
  for (let k = 0; k < 5; k++) {
    const s = 1 - k * 0.13;
    ctx.fillStyle = k === 0 ? '#4a5058' : `rgb(${Math.round(30 - k * 5)},${Math.round(28 - k * 5)},${Math.round(34 - k * 5)})`;
    ctx.beginPath(); ctx.ellipse(0, k * ph * 0.12, pw * s, ph * s, 0, 0, 7); ctx.fill();
  }
  const pg = ctx.createRadialGradient(0, ph * 0.4, 2, 0, ph * 0.4, pw);
  pg.addColorStop(0, `rgba(${glow},${dead ? 0.1 : 0.55 + 0.25 * pulse})`); pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pg; ctx.beginPath(); ctx.ellipse(0, ph * 0.3, pw * 0.85, ph * 0.85, 0, 0, 7); ctx.fill();
  // the glow all round it
  if (!dead) {
    const gl = ctx.createRadialGradient(0, -H * 0.4, W * 0.2, 0, -H * 0.4, H);
    gl.addColorStop(0, `rgba(${glow},${0.22 + 0.18 * pulse})`); gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, -H * 0.4, H, 0, 7); ctx.fill();
  }
  // the core, standing in the pit (its foot goes on down through the floor)
  const w = W / 2, base = ph * 0.35, top = -H;
  ctx.save();
  ctx.beginPath(); ctx.rect(-W * 2, top * 1.4 - W, W * 4, base - top * 1.4 + W); ctx.clip();   // (nothing of it shows below the pit's lip)
  const hue = Math.floor(sr(4) * 4);
  switch (kind) {
    case 'crystal': { // a faceted spire, turning: its facets slide round
      const cols = [['#3a1a7a', '#d2b4ff'], ['#123a7a', '#a8d8ff'], ['#6a1a4a', '#ffb4e0'], ['#145a3a', '#b4ffd8']][hue];
      const tall = 0.85 + sr(5) * 0.3, tip = top * tall, n = 5 + Math.floor(sr(6) * 4);
      const sil = () => { ctx.beginPath(); ctx.moveTo(0, tip - W * 0.35); ctx.lineTo(w, tip + W * 0.25); ctx.lineTo(w * 0.82, base); ctx.lineTo(-w * 0.82, base); ctx.lineTo(-w, tip + W * 0.25); ctx.closePath(); };
      sil(); ctx.fillStyle = cols[0]; ctx.fill();
      for (let k = 0; k < n; k++) {   // each facet: brighter as it turns to face us
        const a0 = rot + k / n * Math.PI * 2, a1 = a0 + Math.PI * 2 / n;
        if (Math.sin((a0 + a1) / 2) < 0) continue;
        const x0 = Math.cos(a0) * w, x1 = Math.cos(a1) * w, lum = Math.sin((a0 + a1) / 2);
        ctx.fillStyle = `rgba(255,255,255,${0.08 + 0.3 * lum * (0.7 + 0.3 * pulse)})`;
        ctx.beginPath(); ctx.moveTo(0, tip - W * 0.35); ctx.lineTo(x0, tip + W * 0.25); ctx.lineTo(x0 * 0.82, base); ctx.lineTo(x1 * 0.82, base); ctx.lineTo(x1, tip + W * 0.25); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = cols[1]; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, tip - W * 0.35); ctx.lineTo(x0, tip + W * 0.25); ctx.lineTo(x0 * 0.82, base); ctx.stroke();
      }
      sil(); ctx.strokeStyle = cols[1]; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = `rgba(255,255,255,${0.6 + 0.4 * pulse})`; ctx.beginPath(); ctx.arc(Math.cos(rot) * w * 0.2, top * 0.45, W * 0.06, 0, 7); ctx.fill();
      break;
    }
    case 'tar': { // a column of black tar, burning cracks running round it as it turns
      const wide = 0.7 + sr(5) * 0.25;
      ctx.fillStyle = '#0c0a08'; ctx.beginPath(); ctx.moveTo(-w * wide, base);
      for (let y = base; y >= top; y -= 8) ctx.lineTo(-w * wide + Math.sin(y * 0.08 + t * 2 + seed) * 4, y);
      for (let y = top; y <= base; y += 8) ctx.lineTo(w * wide + Math.sin(y * 0.07 - t * 2) * 4, y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(255,${Math.round(120 + 60 * pulse)},30,.9)`; ctx.lineWidth = 2;
      for (let k = 0; k < 7; k++) { const y0 = top + (k + 0.5) * (base - top) / 7, a = rot + k * 1.7; if (Math.sin(a) < -0.2) continue; const x = Math.cos(a) * w * wide * 0.7; ctx.beginPath(); ctx.moveTo(x - 10, y0); ctx.lineTo(x - 2, y0 + 6); ctx.lineTo(x + 6, y0 - 4); ctx.lineTo(x + 12, y0 + 3); ctx.stroke(); }
      for (let k = 0; k < 3; k++) { const by = base - ((t * 30 + k * 40) % (base - top)); ctx.fillStyle = '#1a1410'; ctx.beginPath(); ctx.arc(Math.sin(k * 2 + t) * w * 0.4, by, 5, 0, 7); ctx.fill(); }
      break;
    }
    case 'slime': { // a tank of reactive slime: a swirl turning inside, bubbles rising
      const g3 = ctx.createLinearGradient(0, top, 0, base);
      g3.addColorStop(0, [`rgba(160,255,90,${0.7 + 0.2 * pulse})`, `rgba(90,255,220,${0.7 + 0.2 * pulse})`, `rgba(255,120,220,${0.7 + 0.2 * pulse})`, `rgba(230,255,90,${0.7 + 0.2 * pulse})`][hue]); g3.addColorStop(1, 'rgba(20,80,30,.95)');
      ctx.fillStyle = 'rgba(40,60,50,.9)'; ctx.fillRect(-w, top, W, base - top);
      ctx.fillStyle = g3; ctx.fillRect(-w * 0.86, top + 8, W * 0.86, base - top - 8);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3;
      for (let k = 0; k < 3; k++) { ctx.beginPath(); for (let y = top + 10; y < base; y += 6) { const x = Math.sin(y * 0.05 + rot * 2 + k * 2.1) * w * 0.6; y === top + 10 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.fillStyle = 'rgba(230,255,200,.7)'; for (let k = 0; k < 8; k++) { const by = base - ((t * 40 + k * 31) % (base - top - 10)); ctx.beginPath(); ctx.arc(-w * 0.6 + ((k * 37) % (W * 0.8)), by, 2 + (k % 3), 0, 7); ctx.fill(); }
      ctx.strokeStyle = '#8a9098'; ctx.lineWidth = 4; ctx.strokeRect(-w, top, W, base - top);
      for (let k = 1; k < 4; k++) { const y = top + k * (base - top) / 4; ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(w, y); ctx.stroke(); }
      break;
    }
    case 'lightbox': { // a box of pure light, turning on its axis (don't look straight at it)
      ctx.save(); ctx.translate(0, top * 0.5); ctx.rotate(t * 0.3); ctx.strokeStyle = `rgba(255,255,220,${0.2 + 0.2 * pulse})`; ctx.lineWidth = 3;
      for (let k = 0; k < 12; k++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -H * 0.8); ctx.stroke(); } ctx.restore();
      const c1 = Math.cos(rot), s1 = Math.sin(rot), fw = Math.abs(c1) * W * 0.8, sw = Math.abs(s1) * W * 0.8, x0 = -(fw + sw) / 2;
      ctx.fillStyle = '#fffdf0'; ctx.fillRect(x0, top + 10, fw, base - top - 10);
      ctx.fillStyle = '#e8e2c0'; ctx.fillRect(x0 + fw, top + 10, sw, base - top - 10);
      ctx.strokeStyle = '#c8c0a0'; ctx.lineWidth = 2; ctx.strokeRect(x0, top + 10, fw + sw, base - top - 10); ctx.beginPath(); ctx.moveTo(x0 + fw, top + 10); ctx.lineTo(x0 + fw, base); ctx.stroke();
      break;
    }
    case 'ark': { // a golden ark on a turntable, a ring of glowing glyphs going round it
      const ah = (base - top) * (0.45 + sr(5) * 0.15), ay = base - ah;
      ctx.fillStyle = '#b8902a'; ctx.fillRect(-w, ay, W, ah); ctx.fillStyle = '#e8c050'; ctx.fillRect(-w * 1.05, ay - 8, W * 1.1, 10);
      ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 2; ctx.strokeRect(-w, ay, W, ah);
      ctx.fillStyle = '#e8c050'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * w * 0.1, ay - 8); ctx.quadraticCurveTo(s * w * 1.2, ay - ah * 0.9, s * w * 0.25, ay - ah * 0.6); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = `rgba(255,250,200,${0.5 + 0.4 * pulse})`; ctx.fillRect(-w, ay - 1, W, 3);
      ctx.fillStyle = `rgba(255,240,170,${0.6 + 0.3 * pulse})`; ctx.font = `bold ${Math.round(W * 0.12)}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const glyphs = '✶✷✹✺✻✼';
      for (let k = 0; k < 8; k++) { const a = rot + k / 8 * Math.PI * 2; if (Math.sin(a) < 0) continue; ctx.fillText(glyphs[k % glyphs.length], Math.cos(a) * W * 0.75, top * 0.55 + Math.sin(a) * 6); }
      break;
    }
    default: { // nuke: a stack of armoured drums, a band of green windows running round them as they turn
      const drums = 3 + Math.floor(sr(5) * 3), dh = (base - top) / drums;
      for (let k = 0; k < drums; k++) {
        const y0 = top + k * dh, dw = w * (0.85 + 0.15 * Math.sin(k * 1.7 + seed));
        ctx.fillStyle = k % 2 ? '#4a4e56' : '#3e4248'; ctx.fillRect(-dw, y0, dw * 2, dh - 2);
        for (let n = 0; n < 6; n++) { const a = rot + n / 6 * Math.PI * 2; if (Math.sin(a) < 0.15) continue; const x = Math.cos(a) * dw * 0.75; ctx.fillStyle = `rgba(80,255,150,${(0.4 + 0.5 * pulse) * Math.sin(a)})`; ctx.fillRect(x - 4, y0 + dh * 0.25, 8, dh * 0.3); }
        ctx.fillStyle = '#e8c030'; const sh = ((rot * 12) % 12 + 12) % 12; for (let x = -dw + sh - 12; x < dw - 6; x += 12) if (x > -dw) ctx.fillRect(x, y0 + dh - 7, 6, 4);
        ctx.strokeStyle = '#2a2c32'; ctx.lineWidth = 2; ctx.strokeRect(-dw, y0, dw * 2, dh - 2);
      }
    }
  }
  // cracks: more of them the more it's hurt, glowing from inside
  const cracks = dead ? 12 : Math.floor((1 - hpK) * 11);
  for (let k = 0; k < cracks; k++) {
    let x = (sr(20 + k) - 0.5) * W * 0.8, y = top + sr(40 + k) * (base - top);
    ctx.strokeStyle = dead ? '#111' : `rgba(${glow},${0.7 + 0.3 * pulse})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) { x += (sr(60 + k * 4 + s) - 0.5) * W * 0.3; y += (sr(90 + k * 4 + s) - 0.3) * 16; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  if (dead) { ctx.fillStyle = 'rgba(10,8,8,.55)'; ctx.fillRect(-W, top - W, W * 2, base - top + W); }
  if (hot) { ctx.fillStyle = `rgba(255,40,20,${0.3 * pulse})`; ctx.fillRect(-W, top - W, W * 2, base - top + W); }
  ctx.restore();
  // the pit's front lip and the rail, in front of the core's foot
  ctx.strokeStyle = '#6a7078'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, pw, ph, 0, 0, Math.PI); ctx.stroke();
  ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-W * 1.3, ph * 1.25); ctx.lineTo(W * 1.3, ph * 1.25); ctx.stroke();
  for (let x = -W * 1.3; x <= W * 1.3 + 1; x += W * 0.43) { ctx.beginPath(); ctx.moveTo(x, ph * 1.25); ctx.lineTo(x, ph * 1.55); ctx.stroke(); }
  // smoke when it's close to the end
  if (!dead && (hpK < 0.3 || hot)) for (let k = 0; k < 7; k++) {
    const f = ((t * 0.5 + k / 7) % 1), sx = Math.sin(k * 2.3 + t) * W * 0.3 + f * W * 0.4 * (k % 2 ? 1 : -1);
    ctx.fillStyle = `rgba(${hot ? '90,50,40' : '70,70,74'},${0.45 * (1 - f)})`; ctx.beginPath(); ctx.arc(sx, top - f * H * 0.6, 8 + f * 22, 0, 7); ctx.fill();
  }
}
/** The plasma generator (thieves' ships): a squat pylon, coils, and an orb of green-violet plasma crackling on top. */
function drawPlasmaGen(ctx, m, r, t) {
  const k = m.hp / (m.maxHp || 1);
  ctx.fillStyle = '#2a2f36'; ctx.beginPath(); ctx.moveTo(-r, r * 0.9); ctx.lineTo(r, r * 0.9); ctx.lineTo(r * 0.55, -r * 0.2); ctx.lineTo(-r * 0.55, -r * 0.2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d0a040'; ctx.lineWidth = 2; for (let n = 0; n < 3; n++) { ctx.beginPath(); ctx.ellipse(0, r * 0.55 - n * r * 0.28, r * (0.8 - n * 0.12), r * 0.12, 0, 0, 7); ctx.stroke(); }
  const pulse = 0.7 + 0.3 * Math.sin(t * 8 + m.id);
  const gr = ctx.createRadialGradient(0, -r * 0.5, 2, 0, -r * 0.5, r * 0.9);
  gr.addColorStop(0, `rgba(230,255,240,${pulse})`); gr.addColorStop(0.4, `rgba(120,255,180,${0.7 * k + 0.2})`); gr.addColorStop(1, 'rgba(170,90,255,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -r * 0.5, r * 0.9, 0, 7); ctx.fill();
  ctx.strokeStyle = `rgba(200,140,255,${pulse})`; ctx.lineWidth = 1.5;
  for (let n = 0; n < 3; n++) { const a = t * 5 + n * 2.1; ctx.beginPath(); ctx.moveTo(0, -r * 0.5); for (let s = 1; s <= 4; s++) ctx.lineTo(Math.cos(a) * r * 0.25 * s + Math.sin(t * 40 + s) * 3, -r * 0.5 + Math.sin(a) * r * 0.2 * s); ctx.stroke(); }
}
function drawMobAfter(ctx, m, r, t) {
  if (m.trapped) { ctx.save(); ctx.strokeStyle = 'rgba(160,230,255,.9)'; ctx.fillStyle = 'rgba(255,90,90,.14)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(m.x, m.y, m.trapped.r || r + 6, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ffdddd'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center'; if (Math.sin(t * 7 + m.id) > 0) ctx.fillText('!?', m.x, m.y - r - 8); ctx.restore(); }
  if (m.stunT > 0) { ctx.save(); ctx.fillStyle = '#fff'; ctx.font = '10px system-ui'; ctx.textAlign = 'center'; ctx.fillText('✦ ✦', m.x + Math.sin(t * 8) * 4, m.y - r - 6); ctx.restore(); }
  if (m.fearT > 0) { ctx.save(); ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.fillText('!!', m.x, m.y - r - 6); ctx.restore(); }
  if (m.wild && m.team === 'enemy') { ctx.save(); ctx.strokeStyle = 'rgba(200,255,80,.35)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(m.x, m.y, r + 3, 0, 7); ctx.stroke(); ctx.restore(); }
}
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - k) + ((pb >> s) & 255) * k));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

function drawEnemyWeapon(ctx, w, r, m) {
  ctx.save(); ctx.translate(r * 0.6, r * 0.75);
  ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  switch (w) {
    case 'pistol': case 'rifle': ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w === 'rifle' ? r * 1.3 : r * 0.8, 0); ctx.stroke(); break;
    case 'shotgun': ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.1, 0); ctx.stroke(); break;
    case 'club': ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.2, -r * 0.2); ctx.stroke(); break;
    case 'flamer': ctx.strokeStyle = '#a04020'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, 0); ctx.stroke(); break;
    case 'bomb': ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(r * 0.4, 0, r * 0.35, 0, 7); ctx.fill(); ctx.fillStyle = '#f80'; ctx.fillRect(r * 0.6, -r * 0.4, 2, 4); break;
    case 'drill': ctx.fillStyle = '#999'; ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(r * 1.3, 0); ctx.lineTo(0, 4); ctx.fill(); break;
    case 'maul': ctx.strokeStyle = '#5a4a3a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.1, 0); ctx.stroke(); ctx.fillStyle = '#6a6a70'; ctx.fillRect(r * 0.9, -r * 0.35, r * 0.5, r * 0.7); break;
    case 'harpoon': ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.4, 0); ctx.stroke(); ctx.fillStyle = '#bbb'; ctx.beginPath(); ctx.moveTo(r * 1.4, -3); ctx.lineTo(r * 1.8, 0); ctx.lineTo(r * 1.4, 3); ctx.fill(); break;
    case 'spit': ctx.fillStyle = 'rgba(160,240,60,.7)'; ctx.beginPath(); ctx.arc(r * 0.2, -r * 0.75, r * 0.25, 0, 7); ctx.fill(); break;
    case 'laser': ctx.strokeStyle = '#4a4a5a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.1, 0); ctx.stroke(); ctx.fillStyle = '#ff4040'; ctx.beginPath(); ctx.arc(r * 1.1, 0, 2, 0, 7); ctx.fill(); break;
    case 'sack': ctx.fillStyle = '#a08050'; ctx.beginPath(); ctx.arc(-r * 0.9, -r * 0.4, r * 0.5, 0, 7); ctx.fill(); break;
  }
  ctx.restore();
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, v + amt)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------------------------------------------------------------------
// station icons (top-down furniture)
export function drawStation(ctx, room, t, active, lux) {
  if (room.type === 'lounge') return drawLounge(ctx, room, t, active, lux || [0, 0, 0]);
  const { x, y } = room.station;
  const icon = room.type === 'core' ? 'core' : room.type === 'pod' ? 'pod' : ICONS[room.type] || room.type;
  const broken = room.sys && room.sys.hp <= 0;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = broken ? '#2a2020' : '#2e3438';
  roundRect(ctx, -24, -10, 48, 22, 4); ctx.fill();
  ctx.strokeStyle = broken ? '#802020' : active ? '#f4a340' : '#55606a'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.translate(0, 1);
  const glow = broken ? 0 : 0.6 + 0.4 * Math.sin(t * 3 + x);
  switch (icon) {
    case 'helm': ctx.strokeStyle = '#c8a060'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.stroke(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + t * 0.3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); ctx.stroke(); } ctx.fillStyle = `rgba(90,200,255,${glow})`; ctx.fillRect(-20, -7, 6, 12); ctx.fillRect(14, -7, 6, 12); break;
    case 'engine': { // the engine console: two meshing gears turning against each other, and a rev gauge that bounces
      const sp = broken ? 0 : t * 6;
      for (const [gx, dir] of [[-12, 1], [3, -1]]) {
        ctx.save(); ctx.translate(gx, 0); ctx.rotate(sp * dir + (dir < 0 ? 0.3 : 0));
        ctx.fillStyle = dir > 0 ? '#8a7048' : '#a08a58';
        ctx.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, rr = k % 2 ? 6 : 8.5; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a2018'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, 7); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(16, 0, 6.5, 0, 7); ctx.fill();
      ctx.strokeStyle = broken ? '#555' : '#ff9a3a'; ctx.lineWidth = 1.5; const nd = Math.PI * (0.8 + (broken ? 0 : 0.5 + 0.25 * Math.sin(t * 9) + 0.1 * Math.sin(t * 23)));
      ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(16 + Math.cos(nd) * 5.5, Math.sin(nd) * 5.5); ctx.stroke();
      ctx.fillStyle = `rgba(255,140,40,${glow})`; ctx.fillRect(-23, -8, 3, 16);
      break;
    }
    case 'locker': ctx.fillStyle = '#4a5a6a'; for (let k = -1; k <= 1; k++) { ctx.fillRect(k * 13 - 5.5, -8, 11, 16); ctx.fillStyle = '#2a3440'; ctx.fillRect(k * 13 - 1, -5, 2, 3); ctx.fillStyle = '#4a5a6a'; } break;
    case 'missile': ctx.fillStyle = '#c04020'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(-14, k * 6 - 2); ctx.lineTo(10, k * 6 - 2); ctx.lineTo(16, k * 6); ctx.lineTo(10, k * 6 + 2); ctx.lineTo(-14, k * 6 + 2); ctx.fill(); } break;
    case 'bubble': ctx.strokeStyle = `rgba(120,220,255,${glow})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 9 + Math.sin(t * 4) * 1.5, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.stroke(); break;
    case 'feeder': ctx.fillStyle = '#6a6050'; ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(14, -8); ctx.lineTo(5, 8); ctx.lineTo(-5, 8); ctx.fill(); ctx.fillStyle = '#5ec8e8'; ctx.beginPath(); ctx.arc(0, -2 + ((t * 20) % 8), 2, 0, 7); ctx.fill(); break;
    case 'chair': ctx.fillStyle = '#e080c0'; roundRect(ctx, -12, -8, 24, 16, 6); ctx.fill(); ctx.fillStyle = '#7a5030'; ctx.beginPath(); ctx.arc(16, -4, 4, 0, 7); ctx.fill(); ctx.strokeStyle = '#f0f'; ctx.beginPath(); ctx.moveTo(16, -4); ctx.lineTo(19, -10); ctx.stroke(); break;
    case 'vault': ctx.fillStyle = '#8a8a50'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill(); ctx.strokeStyle = '#3a3a20'; ctx.lineWidth = 2; for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + t * 0.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.stroke(); } if (room.reinforced > 0) { ctx.strokeStyle = '#7c8cff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.stroke(); } break;
    case 'pot': ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(-8, 0, 7, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(9, 0, 7, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(255,120,40,${glow})`; ctx.beginPath(); ctx.arc(-8, 0, 4, 0, 7); ctx.fill(); break;
    case 'broom': ctx.strokeStyle = '#a07a40'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-14, 6); ctx.lineTo(10, -6); ctx.stroke(); ctx.fillStyle = '#d0b060'; ctx.fillRect(8, -9, 8, 8); ctx.fillStyle = '#40a0d0'; ctx.fillRect(-18, -4, 8, 10); break;
    case 'crate': ctx.fillStyle = '#8a6a3a'; ctx.fillRect(-12, -8, 24, 16); ctx.strokeStyle = '#5a4020'; ctx.strokeRect(-12, -8, 24, 16); ctx.beginPath(); ctx.moveTo(-12, -8); ctx.lineTo(12, 8); ctx.stroke(); break;
    case 'crop': ctx.fillStyle = '#5a4020'; ctx.fillRect(-18, -7, 36, 14); ctx.fillStyle = '#6ac040'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(k * 7, 0, 3, 0, 7); ctx.fill(); } break;
    case 'flask': for (let k = -1; k <= 1; k++) { ctx.fillStyle = ['#a050e0', '#c0f040', '#ff6020'][k + 1]; ctx.beginPath(); ctx.arc(k * 10, 2, 5, 0, 7); ctx.fill(); ctx.fillRect(k * 10 - 2, -8, 4, 8); } break;
    case 'bone': ctx.fillStyle = '#a06040'; roundRect(ctx, -16, -8, 32, 16, 7); ctx.fill(); ctx.fillStyle = '#eee'; ctx.fillRect(-6, -2, 12, 4); break;
    case 'cube': ctx.fillStyle = '#e0e0e0'; for (let k = -1; k <= 1; k++) ctx.fillRect(k * 10 - 4, -4, 8, 8); ctx.strokeStyle = '#7cc46a'; ctx.strokeRect(-18, -8, 36, 16); break;
    case 'vent': ctx.strokeStyle = '#7a8a80'; ctx.lineWidth = 2; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 5, -7); ctx.lineTo(k * 5, 7); ctx.stroke(); } break;
    case 'watch': ctx.strokeStyle = '#ccc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(t) * 6, Math.sin(t) * 6); ctx.stroke(); break;
    case 'slot': ctx.fillStyle = '#c0a020'; ctx.fillRect(-10, -9, 20, 18); ctx.fillStyle = '#fff'; ctx.fillRect(-8, -4, 16, 8); ctx.fillStyle = '#c00'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('777', 0, 0); break;
    case 'staff': ctx.strokeStyle = '#a0a0ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-14, 6); ctx.lineTo(14, -6); ctx.stroke(); ctx.fillStyle = '#80f0ff'; ctx.beginPath(); ctx.arc(14, -6, 4, 0, 7); ctx.fill(); break;
    case 'bed': ctx.fillStyle = '#5a4a6a'; ctx.fillRect(-18, -7, 15, 14); ctx.fillRect(3, -7, 15, 14); ctx.fillStyle = '#eee'; ctx.fillRect(-17, -6, 5, 5); ctx.fillRect(4, -6, 5, 5); break;
    case 'core': { const gr = ctx.createRadialGradient(0, 0, 1, 0, 0, 14); gr.addColorStop(0, '#fff07a'); gr.addColorStop(1, 'rgba(200,60,10,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill(); break; }
    case 'pod': ctx.fillStyle = '#5a6a7a'; ctx.beginPath(); ctx.ellipse(0, 0, 16, 8, 0, 0, 7); ctx.fill(); break;
    case 'quarters': ctx.fillStyle = '#5a4a6a'; ctx.fillRect(-18, -7, 15, 14); ctx.fillRect(3, -7, 15, 14); break;
    case 'power': { // a humming power core
      ctx.fillStyle = '#2a3a24'; ctx.fillRect(-16, -8, 32, 16);
      for (let k = 0; k < 3; k++) { ctx.fillStyle = `rgba(140,255,90,${broken ? 0.1 : 0.4 + 0.5 * Math.abs(Math.sin(t * 4 + k))})`; ctx.fillRect(-13 + k * 9, -6, 7, 12); }
      ctx.strokeStyle = `rgba(200,255,140,${glow})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-14, 0); for (let k = 0; k < 8; k++) ctx.lineTo(-14 + k * 4, (k % 2 ? -4 : 4) * Math.sin(t * 20 + k)); ctx.stroke();
      break;
    }
    case 'flag': ctx.fillStyle = '#b8b0a0'; ctx.fillRect(-9, -9, 2, 18); ctx.fillStyle = `rgba(240,90,70,${0.5 + glow * 0.5})`; ctx.beginPath(); ctx.moveTo(-7, -9); ctx.lineTo(9, -5); ctx.lineTo(-7, -1); ctx.closePath(); ctx.fill(); break;
      default: break;
  }
  ctx.restore();
}
/**
 * The Urchid's lounge: a beanbag until the lounge chair is unlocked, then an ever more ridiculous chair
 * (cushions, footrest, a parasol, a massage function), and the coconut juice gets fancier too.
 */
function drawLounge(ctx, room, t, active, lux) {
  const { x, y } = room.station;
  const chair = lux[0] || 0, drink = lux[2] || 0;
  ctx.save(); ctx.translate(x, y + 4);
  if (chair >= 7) ctx.translate(Math.sin(t * 40) * 0.8, 0);   // massage mode: bzzzzz
  if (chair === 0) { // a sad beanbag
    ctx.fillStyle = '#7a5a8a'; ctx.beginPath(); ctx.ellipse(0, 2, 15, 11, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a6a9a'; ctx.beginPath(); ctx.ellipse(-3, -1, 8, 5, 0, 0, 7); ctx.fill();
  } else {
    if (chair >= 5) { ctx.fillStyle = `hsl(${(t * 20) % 360},70%,60%)`; ctx.beginPath(); ctx.arc(-6, -14, 22, Math.PI, 0); ctx.fill(); ctx.strokeStyle = '#ddd'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(-6, 6); ctx.stroke(); }   // parasol
    ctx.fillStyle = '#e080c0'; roundRect(ctx, -18, -9, 34, 18, 7); ctx.fill();          // the chair
    ctx.fillStyle = '#c060a0'; roundRect(ctx, -20, -11, 9, 22, 4); ctx.fill();           // backrest
    if (chair >= 2) { ctx.fillStyle = '#ffe0f0'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(-12, s * 5, 5, 4, 0, 0, 7); ctx.fill(); } }   // cushions
    if (chair >= 3) { ctx.fillStyle = '#d070b0'; roundRect(ctx, 16, -6, 10, 12, 3); ctx.fill(); }   // footrest
    if (chair >= 4) { ctx.strokeStyle = '#f4c542'; ctx.lineWidth = 1.5; roundRect(ctx, -20, -11, 46, 22, 7); ctx.stroke(); }   // gold trim
  }
  // the drink, on a little table
  const s = 1 + drink * 0.12;
  ctx.translate(26, -10); ctx.scale(s, s);
  ctx.fillStyle = '#5a3a1a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
  if (drink === 0) { ctx.fillStyle = '#ddd'; ctx.fillRect(-2.5, -3, 5, 6); }
  else {
    ctx.fillStyle = '#8a5a2a'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, 7); ctx.fill(); ctx.fillStyle = '#f8f0e0'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();   // a coconut
    ctx.strokeStyle = '#f0f'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4, -7); ctx.stroke();   // straw
    if (drink >= 3) { ctx.fillStyle = '#40c0f0'; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-1, -9); ctx.lineTo(1, -4); ctx.fill(); }   // umbrella
    if (drink >= 5) for (let k = 0; k < 3; k++) { const a = t * 9 + k * 2; ctx.fillStyle = '#fff6a0'; ctx.fillRect(-1 + Math.cos(a) * 5, -10 + Math.sin(a) * 3, 1.5, 1.5); }   // sparkler
  }
  ctx.restore();
  if (active) { ctx.strokeStyle = '#f4a340'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y + 4, 30, 0, 7); ctx.stroke(); }
}
// ---------------------------------------------------------------------------
// room furniture: drawn on the floor before the station. Rooms are 10x7 tiles wall to wall: doors sit
// in the middle of each wall and the console in the top-left corner, so the furniture keeps to the
// other corners. (Purely looks: nothing here blocks anyone.)
const DT = 32;
export function drawRoomDecor(ctx, room, t, opts = {}) {
  const X = (room.x0 + 1) * DT, Y = (room.y0 + 1) * DT, W = ((room.w ?? 10) - 1) * DT, H = ((room.h ?? 7) - 1) * DT;
  if (W < 6 * DT || H < 4 * DT) return;   // (crawlways and odd shapes stay bare)
  const broken = room.sys && room.sys.hp <= 0;
  ctx.save();
  switch (room.type) {
    case 'engine': engineDecor(ctx, X, Y, W, H, t, broken); break;
    case 'vat': vatDecor(ctx, X, Y, W, H, t, broken, opts.water ?? 1, opts.amount); break;
    case 'closet': closetDecor(ctx, X, Y, W, H, t); break;
    case 'quarters': bunksDecor(ctx, X, Y, W, H, opts.colors || []); break;
    case 'lounge': loungeDecor(ctx, X, Y, W, H, t); break;
    case 'shield': bubbleGenDecor(ctx, X, Y, W, H, t, broken, opts.bubbles ?? 1, opts.bubbleMax ?? 1); break;
  }
  ctx.restore();
}

/** A bed or the jukebox from a Deep City (a bed is 1 tile wide, 2 long; the jukebox lights up with the music). */
export function drawFurniture(c, f, t, song) {
  c.save(); c.translate(f.x, f.y);
  if (f.type === 'bed') {
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(-12, -26, 28, 56);
    c.fillStyle = '#6a4a2a'; c.fillRect(-15, -30, 30, 60);                 // frame
    c.fillStyle = '#e8e0d0'; c.fillRect(-12, -27, 24, 54);                 // sheet
    c.fillStyle = '#5a7ab0'; c.fillRect(-12, -6, 24, 33);                  // quilt
    c.fillStyle = 'rgba(255,255,255,.2)'; for (let k = 0; k < 3; k++) c.fillRect(-12, -2 + k * 10, 24, 2);
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, -19, 9, 5, 0, 0, 7); c.fill();   // pillow
  } else if (f.type === 'jukebox') {
    const on = song > 0;
    c.fillStyle = '#5a2a1a'; c.beginPath(); c.moveTo(-15, 14); c.lineTo(-15, -6); c.arc(0, -6, 15, Math.PI, 0); c.lineTo(15, 14); c.closePath(); c.fill();
    const hue = (t * 90) % 360;
    c.strokeStyle = on ? `hsl(${hue},90%,65%)` : '#7a5a40'; c.lineWidth = 3; c.beginPath(); c.arc(0, -6, 11, Math.PI, 0); c.stroke();
    c.fillStyle = on ? `hsl(${(hue + 120) % 360},80%,60%)` : '#3a2a20'; c.fillRect(-9, 0, 18, 8);
    c.fillStyle = '#d0a050'; for (let k = -1; k <= 1; k++) c.fillRect(k * 6 - 1.5, 10, 3, 3);
    if (on) { c.fillStyle = `hsla(${hue},90%,70%,.9)`; c.font = 'bold 11px system-ui'; c.textAlign = 'center'; c.fillText('♪', Math.sin(t * 3) * 10, -26 - ((t * 20) % 12)); c.fillText('♫', -Math.sin(t * 2.4) * 12, -30 - ((t * 16 + 6) % 12)); }
  }
  c.restore();
}

/**
 * The bubble shield generator: a big machine in the corner. A riveted base, a ring of emitter coils
 * spinning round a glass dome, and inside it a swirling ball of shield. One little bubble per charge
 * floats round it; it goes dark and sparks when it's wrecked.
 */
function bubbleGenDecor(c, X, Y, W, H, t, broken, n, max) {
  const cx = X + W - 2.5 * DT, cy = Y + H - 2.3 * DT, R = Math.min(1.7 * DT, H * 0.3);
  const on = !broken, spin = on ? t * 1.6 : 0, full = max ? n / max : 0;
  // cables off along the floor to the wall (power in)
  c.strokeStyle = '#2a3a44'; c.lineWidth = 5; c.beginPath(); c.moveTo(cx - R, cy + R * 0.9); c.quadraticCurveTo(cx - R * 2, cy + R * 1.2, X + W * 0.35, Y + H - 4); c.stroke();
  c.strokeStyle = on ? 'rgba(120,220,255,.5)' : '#3a4a54'; c.lineWidth = 1.5; c.stroke();
  // the base
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(cx + 5, cy + R * 1.05, R * 1.25, R * 0.32, 0, 0, 7); c.fill();
  c.fillStyle = '#4a5e6a'; c.beginPath(); c.moveTo(cx - R * 1.15, cy + R * 0.95); c.lineTo(cx - R * 0.8, cy + R * 0.35); c.lineTo(cx + R * 0.8, cy + R * 0.35); c.lineTo(cx + R * 1.15, cy + R * 0.95); c.closePath(); c.fill();
  c.strokeStyle = '#1a242a'; c.lineWidth = 2; c.stroke();
  c.fillStyle = '#9ab0c0'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(cx - R * 0.8 + k * R * 0.4, cy + R * 0.75, 1.6, 0, 7); c.fill(); }
  // status lights on the base: one per charge
  for (let k = 0; k < Math.max(1, max); k++) { c.fillStyle = k < n && on ? '#7ae8ff' : '#2a3a40'; c.fillRect(cx - (max * 7) / 2 + k * 7, cy + R * 0.5, 5, 4); }
  // the glow and the swirling shield inside the dome
  if (on) {
    const gr = c.createRadialGradient(cx, cy - R * 0.2, 2, cx, cy - R * 0.2, R * 1.6);
    gr.addColorStop(0, `rgba(140,230,255,${0.35 + 0.25 * full})`); gr.addColorStop(1, 'rgba(60,160,220,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(cx, cy - R * 0.2, R * 1.6, 0, 7); c.fill();
  }
  c.save(); c.beginPath(); c.arc(cx, cy - R * 0.2, R * 0.72, 0, 7); c.clip();
  c.fillStyle = on ? '#123a4e' : '#1a2228'; c.fillRect(cx - R, cy - R, R * 2, R * 2);
  if (on) for (let k = 0; k < 3; k++) {
    c.strokeStyle = `rgba(150,235,255,${0.35 + 0.15 * k})`; c.lineWidth = 2.5 - k * 0.5;
    c.beginPath(); c.ellipse(cx, cy - R * 0.2, R * (0.62 - k * 0.12), R * (0.25 + 0.1 * k), spin * (1 + k * 0.6) + k, 0, 7); c.stroke();
  }
  c.restore();
  // the glass dome
  c.strokeStyle = on ? 'rgba(200,245,255,.8)' : '#55666e'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy - R * 0.2, R * 0.72, 0, 7); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.ellipse(cx - R * 0.28, cy - R * 0.5, R * 0.16, R * 0.08, -0.6, 0, 7); c.fill();
  // the emitter ring: coils that orbit the dome
  for (let k = 0; k < 4; k++) {
    const a = spin + k * Math.PI / 2, ex = cx + Math.cos(a) * R * 0.98, ey = cy - R * 0.2 + Math.sin(a) * R * 0.34, front = Math.sin(a) > 0;
    c.fillStyle = front ? '#6a8494' : '#3a4c58'; c.fillRect(ex - 4, ey - 6, 8, 12);
    c.fillStyle = on ? (front ? '#a8f0ff' : '#4a90a8') : '#30383c'; c.fillRect(ex - 2, ey - 3, 4, 6);
  }
  // charges: little bubbles drifting round it
  if (on) for (let k = 0; k < n; k++) {
    const a = t * 0.9 + k * (Math.PI * 2 / Math.max(1, n)), bx = cx + Math.cos(a) * R * 1.25, by = cy - R * 0.55 + Math.sin(a * 1.3) * R * 0.5;
    c.strokeStyle = 'rgba(170,235,255,.85)'; c.lineWidth = 1.2; c.beginPath(); c.arc(bx, by, 5 + Math.sin(t * 3 + k) * 0.8, 0, 7); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(bx - 1.5, by - 1.5, 1.2, 0, 7); c.fill();
  }
  // wrecked: sparks
  if (broken && Math.sin(t * 13) > 0.85) { c.strokeStyle = '#fff8a0'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx - 6, cy - R * 0.9); c.lineTo(cx + 2, cy - R * 0.7); c.lineTo(cx - 3, cy - R * 0.5); c.stroke(); }
  c.fillStyle = broken ? '#ff6a50' : '#bfefff'; c.font = 'bold 9px system-ui'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(broken ? 'GENERATOR DOWN' : `🫧 ${n}/${max}`, cx, cy + R * 1.35);
}

/** A turbine in the far corner, pipes along the wall, a flywheel and a bank of pumping pistons. */
/** The water vat: a big riveted tank with a sight glass showing how full it is, and pipes off to every room. */
function vatDecor(c, X, Y, W, H, t, broken, level, amount) {
  const tx = X + W * 0.4, ty = Y + H * 0.14, tw = W * 0.38, th = H * 0.7;
  // pipes running off along the walls (to the hoses)
  c.strokeStyle = '#4a5a68'; c.lineWidth = 6;
  c.beginPath(); c.moveTo(tx + tw, ty + th * 0.3); c.lineTo(X + W, ty + th * 0.3); c.moveTo(tx, ty + th * 0.75); c.lineTo(X, ty + th * 0.75); c.moveTo(tx + tw * 0.5, ty); c.lineTo(tx + tw * 0.5, Y); c.stroke();
  c.strokeStyle = '#7a8a98'; c.lineWidth = 2; c.stroke();
  // the tank
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(tx + tw / 2 + 4, ty + th + 4, tw * 0.55, 10, 0, 0, 7); c.fill();
  c.fillStyle = '#56687a'; c.beginPath(); c.roundRect(tx, ty, tw, th, 14); c.fill();
  c.strokeStyle = '#2a3440'; c.lineWidth = 2; c.stroke();
  c.fillStyle = '#c0c8d0'; for (let k = 0; k < 4; k++) for (const yy of [ty + 6, ty + th - 6]) { c.beginPath(); c.arc(tx + 10 + k * (tw - 20) / 3, yy, 1.6, 0, 7); c.fill(); }   // rivets
  // the sight glass, and the water in it
  const gx = tx + tw * 0.3, gw = tw * 0.4, gy = ty + 12, gh = th - 24;
  c.fillStyle = '#16202a'; c.fillRect(gx, gy, gw, gh);
  const lv = Math.max(0, Math.min(1, level)), wy = gy + gh * (1 - lv);
  if (lv > 0) {
    const gr = c.createLinearGradient(0, wy, 0, gy + gh); gr.addColorStop(0, '#5ab4ff'); gr.addColorStop(1, '#1a5aa8');
    c.fillStyle = gr; c.beginPath(); c.moveTo(gx, gy + gh); c.lineTo(gx, wy);
    for (let k = 0; k <= 6; k++) c.lineTo(gx + gw * k / 6, wy + Math.sin(t * 3 + k) * 1.5);
    c.lineTo(gx + gw, gy + gh); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,.5)'; for (let k = 0; k < 3; k++) { const by = gy + gh - ((t * 18 + k * 23) % Math.max(1, gh * lv)); c.beginPath(); c.arc(gx + gw * (0.3 + 0.2 * k), by, 1.5, 0, 7); c.fill(); }
  }
  // the 2/3 line (as full as the ports will fill it)
  c.strokeStyle = 'rgba(255,220,120,.7)'; c.lineWidth = 1; c.setLineDash([3, 2]); c.beginPath(); c.moveTo(gx - 3, gy + gh / 3); c.lineTo(gx + gw + 3, gy + gh / 3); c.stroke(); c.setLineDash([]);
  c.strokeStyle = 'rgba(200,230,255,.5)'; c.lineWidth = 1.5; c.strokeRect(gx, gy, gw, gh);
  c.fillStyle = broken ? '#ff6a50' : lv < 0.2 ? '#ffb070' : '#d0e8ff'; c.font = 'bold 9px system-ui'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(broken ? 'NO PRESSURE' : `💧 ${Math.round(amount ?? lv * 100)}`, tx + tw / 2, ty + th + 14);
}

function engineDecor(c, X, Y, W, H, t, broken) {
  const spin = broken ? 0 : t;
  // pipes along the top wall, from the console to the turbine
  // (from just past the top door to the corner, then down to the turbine below the side door's height)
  c.fillStyle = '#4a4036'; c.fillRect(X + 5.2 * DT, Y + 6, W - 5.2 * DT - 8, 9); c.fillRect(X + W - 18, Y + 6, 9, 1.6 * DT);
  c.fillStyle = '#6a5c4c'; c.fillRect(X + 5.2 * DT, Y + 6, W - 5.2 * DT - 8, 3);
  for (let k = 0; k < 3; k++) { c.fillStyle = '#2a241e'; c.fillRect(X + 5.6 * DT + k * 1.1 * DT, Y + 4, 4, 13); }
  // the turbine (bottom right): a housing, spinning blades, a hot core
  const tx = X + W - 2.0 * DT, ty = Y + H - 1.75 * DT, R = 1.35 * DT;
  c.fillStyle = '#2c2824'; c.beginPath(); c.arc(tx, ty, R + 7, 0, 7); c.fill();
  c.strokeStyle = '#5a5044'; c.lineWidth = 3; c.stroke();
  const hot = broken ? 0 : 0.55 + 0.25 * Math.sin(t * 7);
  const gr = c.createRadialGradient(tx, ty, 2, tx, ty, R);
  gr.addColorStop(0, `rgba(255,190,90,${hot})`); gr.addColorStop(1, 'rgba(120,40,10,0)');
  c.fillStyle = gr; c.beginPath(); c.arc(tx, ty, R, 0, 7); c.fill();
  c.save(); c.translate(tx, ty); c.rotate(spin * 9);
  for (let k = 0; k < 9; k++) {
    c.rotate(Math.PI * 2 / 9);
    c.fillStyle = k % 2 ? '#8a8072' : '#a49886';
    c.beginPath(); c.moveTo(5, -3); c.quadraticCurveTo(R * 0.6, -R * 0.35, R - 2, -2); c.lineTo(R - 2, 4); c.quadraticCurveTo(R * 0.5, 0, 5, 3); c.fill();
  }
  c.restore();
  c.fillStyle = '#3a342c'; c.beginPath(); c.arc(tx, ty, 7, 0, 7); c.fill();
  c.fillStyle = broken ? '#444' : '#f4c542'; c.beginPath(); c.arc(tx, ty, 3, 0, 7); c.fill();
  // flywheel + pistons (bottom left)
  const fx = X + 1.3 * DT, fy = Y + H - 1.3 * DT;
  c.fillStyle = '#3a342c'; c.beginPath(); c.arc(fx, fy, 22, 0, 7); c.fill();
  c.strokeStyle = '#7a6e60'; c.lineWidth = 4; c.beginPath(); c.arc(fx, fy, 18, 0, 7); c.stroke();
  c.save(); c.translate(fx, fy); c.rotate(spin * 5); c.lineWidth = 3; c.strokeStyle = '#9a8c7a';
  for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, 0); c.lineTo(17, 0); c.stroke(); }
  c.restore();
  for (let k = 0; k < 3; k++) {
    const px = fx + 32 + k * 15, stroke = broken ? 0 : Math.sin(spin * 10 + k * 2.1) * 7;
    c.fillStyle = '#2a2622'; c.fillRect(px - 5, fy - 24, 10, 40);
    c.fillStyle = '#b0a898'; c.fillRect(px - 3.5, fy - 16 + stroke, 7, 14);
    c.fillStyle = '#6a6052'; c.fillRect(px - 5, fy - 24, 10, 4);
  }
  // exhaust flicker
  if (!broken) { c.fillStyle = `rgba(255,140,40,${0.2 + 0.2 * Math.abs(Math.sin(t * 13))})`; c.fillRect(X + W - 14, Y + H - 0.6 * DT, 10, 13); }
}

/** An actual janitor's closet: shelves of cleaning bottles, a mop in a bucket, brooms on a rack, a sink. */
function closetDecor(c, X, Y, W, H, t) {
  // shelves along the top right wall
  const sx = X + W - 3.6 * DT, sy = Y + 4;
  for (let row = 0; row < 2; row++) {
    c.fillStyle = '#5a4430'; c.fillRect(sx, sy + row * 18 + 13, 3.3 * DT, 4);
    for (let k = 0; k < 9; k++) {
      const col = ['#40a0d0', '#e0d040', '#d04040', '#60c060', '#c070d0'][(k + row * 2) % 5];
      const bx = sx + 4 + k * 11.5, h = 9 + ((k * 7 + row * 3) % 4);
      c.fillStyle = col; c.fillRect(bx, sy + row * 18 + 13 - h, 7, h);
      c.fillStyle = '#eee'; c.fillRect(bx + 2, sy + row * 18 + 13 - h - 3, 3, 3);
    }
  }
  // mop bucket (bottom right), the water sloshing a little
  const bx = X + W - 1.6 * DT, by = Y + H - 1.3 * DT;
  c.fillStyle = '#e0c020'; c.beginPath(); c.ellipse(bx, by, 17, 14, 0, 0, 7); c.fill();
  c.fillStyle = '#6a8a90'; c.beginPath(); c.ellipse(bx, by, 12 + Math.sin(t * 2) * 0.8, 9, 0, 0, 7); c.fill();
  c.fillStyle = '#3a3a3a'; c.fillRect(bx - 20, by - 3, 6, 6);
  c.strokeStyle = '#a07a40'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - 30, by - 36); c.stroke();   // mop handle
  c.fillStyle = '#ddd8c8'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(bx - 3 + (k % 3) * 3, by - 2 + (k >> 1) * 2, 3, 0, 7); c.fill(); }
  // broom rack (bottom left wall)
  const rx = X + 6, ry = Y + H - 2.4 * DT;
  c.fillStyle = '#4a3a2a'; c.fillRect(rx, ry, 6, 2 * DT);
  for (let k = 0; k < 3; k++) {
    const yy = ry + 8 + k * 20;
    c.strokeStyle = '#a07a40'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(rx + 4, yy); c.lineTo(rx + 40, yy + 4); c.stroke();
    c.fillStyle = '#d0b060'; c.fillRect(rx + 38, yy - 3, 10, 12);
  }
  // a little sink with a dripping tap
  const kx = X + W - 3.1 * DT, ky = Y + H - 0.9 * DT;
  c.fillStyle = '#c8ccd0'; c.fillRect(kx - 14, ky - 10, 28, 20); c.fillStyle = '#8a9aa0'; c.fillRect(kx - 10, ky - 6, 20, 13);
  c.fillStyle = '#9aa0a8'; c.fillRect(kx - 2, ky - 13, 4, 6);
  const drip = (t * 1.3) % 1; if (drip < 0.7) { c.fillStyle = '#80c8ff'; c.fillRect(kx - 1, ky - 7 + drip * 10, 2, 3); }
}

/** Bunk beds: two mattresses each (the top bunk offset with its shadow), a ladder, pillows, blankets in crew colours. */
function bunksDecor(c, X, Y, W, H, colors) {
  const spots = [   // [x, y, vertical] in tiles from the inside corner
    [0.1, 3.05, true], [1.05, 3.05, true], [W / DT - 1.95, 3.05, true], [W / DT - 0.95, 3.05, true],
    [W / DT - 3.85, 0.1, false], [W / DT - 1.9, 0.1, false],
  ];
  // the big (two-slot) bunk room: more bunks between its doors
  if (W > 12 * DT) spots.push([6.0, 3.05, true], [7.0, 3.05, true], [11.2, 3.05, true], [12.2, 3.05, true], [6.3, 0.1, false], [9.4, 0.1, false]);
  spots.forEach(([sx, sy, vert], k) => {
    const x = X + sx * DT, y = Y + sy * DT, w = vert ? 0.85 * DT : 1.8 * DT, h = vert ? 1.9 * DT : 0.8 * DT;
    const blanket = colors[k * 2] || '#5a4a6a', top = colors[k * 2 + 1] || '#6a5a7a';
    c.fillStyle = '#3a2c22'; c.fillRect(x - 2, y - 2, w + 4, h + 4);                      // frame
    c.fillStyle = blanket; c.fillRect(x, y, w, h);                                       // bottom bunk
    c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x + 4, y + 4, w, h);                     // the top bunk's shadow
    const ox = vert ? -3 : 0, oy = vert ? 0 : -3;
    c.fillStyle = top; c.fillRect(x + ox, y + oy, w, h);                                 // top bunk
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x + ox, y + oy, w, 3);
    c.fillStyle = '#f2ece0';                                                             // pillows
    if (vert) c.fillRect(x + ox + 3, y + 3, w - 6, 8); else c.fillRect(x + 3, y + oy + 3, 9, h - 6);
    c.strokeStyle = '#8a6a4a'; c.lineWidth = 2;                                          // ladder
    if (vert) { c.beginPath(); c.moveTo(x + w + 3, y + 8); c.lineTo(x + w + 3, y + h - 6); c.stroke(); for (let r = 0; r < 4; r++) { c.beginPath(); c.moveTo(x + w, y + 14 + r * 11); c.lineTo(x + w + 5, y + 14 + r * 11); c.stroke(); } }
    else { c.beginPath(); c.moveTo(x + w - 8, y + h + 3); c.lineTo(x + 10, y + h + 3); c.stroke(); for (let r = 0; r < 4; r++) { c.beginPath(); c.moveTo(x + 14 + r * 12, y + h); c.lineTo(x + 14 + r * 12, y + h + 5); c.stroke(); } }
  });
}

/** The Urchid's palm trees, swaying over a little reflecting pool. */
function loungeDecor(c, X, Y, W, H, t) {
  // the pool (bottom left), stone rim, rippling water, a palm's reflection in it
  const px = X + 2.2 * DT, py = Y + H - 1.35 * DT;
  c.fillStyle = '#b8a890'; c.beginPath(); c.ellipse(px, py, 58, 26, 0, 0, 7); c.fill();
  const gr = c.createLinearGradient(px, py - 22, px, py + 22); gr.addColorStop(0, '#3aa8d8'); gr.addColorStop(1, '#1a6aa0');
  c.fillStyle = gr; c.beginPath(); c.ellipse(px, py, 52, 21, 0, 0, 7); c.fill();
  c.save(); c.beginPath(); c.ellipse(px, py, 52, 21, 0, 0, 7); c.clip();
  c.globalAlpha = 0.35; palm(c, px - 30, py - 4 + Math.sin(t * 2) * 1.5, t, 0.8, true); c.globalAlpha = 1;   // its reflection
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
  for (let k = 0; k < 3; k++) { const ph = (t * 0.4 + k / 3) % 1; c.globalAlpha = 1 - ph; c.beginPath(); c.ellipse(px + 14 - k * 18, py + 2, 4 + ph * 18, 2 + ph * 7, 0, 0, 7); c.stroke(); }
  c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,.5)'; for (let k = 0; k < 4; k++) c.fillRect(px - 30 + k * 17 + Math.sin(t * 3 + k) * 3, py - 9 + (k % 2) * 6, 7, 1.5);
  c.restore();
  // palms in the corners (clear of the doors), and one by the pool
  palm(c, X + W - 1.2 * DT, Y + 1.0 * DT, t, 1.0);
  palm(c, X + W - 1.1 * DT, Y + H - 1.0 * DT, t + 1.7, 1.1);
  palm(c, X + 1.0 * DT, Y + 1.1 * DT, t + 3.1, 0.85);
  palm(c, px - 46, py - 18, t + 0.6, 0.75);
}
function palm(c, x, y, t, s = 1, flat = false) {
  c.save(); c.translate(x, y); c.scale(s, flat ? s * 0.5 : s);
  if (!flat) { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(6, 8, 26, 12, 0.3, 0, 7); c.fill(); }   // shadow
  c.fillStyle = '#7a5a34'; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill();                                       // trunk top
  const sway = Math.sin(t * 1.3) * 0.08;
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2 + sway + k * 0.2;
    c.save(); c.rotate(a);
    c.fillStyle = k % 2 ? '#3a9a40' : '#4cb050';
    c.beginPath(); c.moveTo(2, 0); c.quadraticCurveTo(14, -9, 30, -2); c.quadraticCurveTo(16, 4, 2, 2); c.fill();
    c.strokeStyle = 'rgba(20,60,20,.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(3, 1); c.quadraticCurveTo(15, -3, 29, -2); c.stroke();
    c.restore();
  }
  c.fillStyle = '#6a4a20'; for (const [cx, cy] of [[-3, -2], [3, -3], [0, 3]]) { c.beginPath(); c.arc(cx, cy, 3, 0, 7); c.fill(); }   // coconuts
  c.restore();
}

const ICONS = { bridge: 'helm', engine: 'engine', weapons: 'missile', shield: 'bubble', hall: 'feeder', lounge: 'chair', vault: 'vault', kitchen: 'pot',
  closet: 'broom', armory: 'crate', farm: 'crop', lab: 'flask', kennel: 'bone', pen: 'cube', den: 'vent', bubbler: 'bubble', office: 'watch',
  casino: 'slot', guardpost: 'staff', storage: 'crate', quarters: 'locker', corridor: null, power: 'power', display: 'flag' };
