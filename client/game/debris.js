// Digging past the earth, the way Dig Down Dude did it: chunks of rock swirl past the ship (each one
// orbits a point that drifts by, on an oval that keeps widening, so they spiral out as they go), grit
// bounces off the hull we're ramming into, and when the pilot hits a boulder the big chunk comes
// tumbling out of the dirt and slams into the spot on the hull where it does its damage.
import { variant } from './themes.js';

const SHEET = 'assets/fx/dirt.png', FW = 50, FH = 50, FRAMES = 10;   // (Dig Down Dude's dirt.png: ten rocks)
let sheet = null;
function img() {
  if (!sheet) { sheet = new Image(); sheet.src = SHEET; }
  return sheet.complete && sheet.naturalWidth ? sheet : null;
}
// the rock takes on the colour of the layer we're in (brown crust, red mantle, glowing core)
const LAYER_HUE = [30, 22, 12, 18, 38], LAYER_SAT = [0.32, 0.4, 0.5, 0.6, 0.65];
const R = Math.random;

export function createDebris() {
  const chunks = [];      // the swirl
  const grit = [];        // bits bouncing off our hull
  const big = [];         // boulders on their way in (timed with the sim's hit)
  let fade = 0;           // 0..1: how much of the swirl is showing (it fades out when we stop digging)
  // the flow: a big pool of small specks of earth streaming past the ship (the same ones recycled as they go
  // out the back), so the dirt reads as a thick moving medium and not empty space
  const flow = [];
  let flowDir = { x: 1, y: 0 }, flowMoving = false, flowSpd = 0;
  const FLOW_N = 750;
  const FLOW_COLS = [['#6a4a30', '#5a3e28', '#7a5838', '#4a3220'], ['#6a3420', '#7a3a22', '#5a2a18', '#8a4428'], ['#702414', '#8a3018', '#5a1a0e', '#a03c20'], ['#7a4012', '#904c18', '#6a3410', '#a85e20'], ['#8a6a24', '#a07c2c', '#6a5020', '#b08c34']];

  function spawn(c, view, dir, spread) {
    // a new orbit centre just ahead of us (where the dirt comes from), anywhere across the view
    const perp = { x: -dir.y, y: dir.x };
    const across = (R() - 0.5) * spread;
    c.ox = view.cx + dir.x * view.reach + perp.x * across;
    c.oy = view.cy + dir.y * view.reach + perp.y * across;
    c.a = R() * Math.PI * 2;
    c.av = 0.4 + R() * 0.5;                       // orbit speed (it winds up as it goes)
    c.rx = 20 + R() * 50; c.ry = 15 + R() * 40;    // the oval, which keeps widening
    c.grow = 24 + R() * 30;
    c.v = 0.55 + R() * 0.7;                       // how fast its centre drifts by (times the dig speed)
    c.size = 18 + R() * 46;
    c.depth = c.size < 30 ? 0.6 : 1;              // small ones read as further away
    c.frame = (R() * FRAMES) | 0;
    c.rot = R() * 6; c.spin = (R() - 0.5) * 3;
  }

  return {
    /** Advance everything. view: { cx, cy, w, h } in world units; dir: the way we're digging (unit). */
    update(dt, g, view, dir, spd, moving) {
      const reach = Math.hypot(view.w, view.h) / 2 + 160;
      const v = { ...view, reach };
      fade = Math.max(0, Math.min(1, fade + (moving ? dt * 1.5 : -dt * 0.8)));
      const want = moving ? 150 : 0;
      // the flow: placed all over the view, then streaming past; anything that leaves the view comes back in at the front
      const hw = view.w / 2 + 120, hh = view.h / 2 + 120, tcol = FLOW_COLS[Math.min(4, g.tier || 0)];
      while (flow.length < FLOW_N) flow.push({ x: view.cx + (R() - 0.5) * hw * 2, y: view.cy + (R() - 0.5) * hh * 2, v: 0.4 + R() * 1.3, s: 1.2 + R() * 3.2, w: R() * 6, col: tcol[(R() * tcol.length) | 0], tier: g.tier || 0 });
      const fs = (moving ? Math.max(80, spd) : 14) * dt;
      for (const p of flow) {
        if (p.tier !== (g.tier || 0)) { p.tier = g.tier || 0; p.col = tcol[(R() * tcol.length) | 0]; }
        p.w += dt * 2;
        p.x -= dir.x * fs * p.v + -dir.y * Math.sin(p.w) * 6 * dt; p.y -= dir.y * fs * p.v + dir.x * Math.sin(p.w) * 6 * dt;
        const dx = p.x - view.cx, dy = p.y - view.cy;
        if (Math.abs(dx) > hw || Math.abs(dy) > hh) {   // out the back: in again at the front edge, anywhere across it
          const across = (R() - 0.5) * 2 * Math.max(hw, hh);
          p.x = view.cx + dir.x * Math.max(hw, hh) * 0.98 - dir.y * across; p.y = view.cy + dir.y * Math.max(hw, hh) * 0.98 + dir.x * across;
          if (Math.abs(p.x - view.cx) > hw) p.x = view.cx + Math.sign(p.x - view.cx) * hw * 0.98;
          if (Math.abs(p.y - view.cy) > hh) p.y = view.cy + Math.sign(p.y - view.cy) * hh * 0.98;
        }
      }
      flowDir = dir; flowMoving = moving; flowSpd = spd;
      while (chunks.length < want) { const c = {}; spawn(c, v, dir, reach * 1.7); // the first ones start spread out along the way
        const k = R() * reach * 2; c.ox -= dir.x * k; c.oy -= dir.y * k; chunks.push(c); }
      for (const c of chunks) {
        if (!moving && fade <= 0) break;
        const s = Math.max(60, spd) * c.v * (moving ? 1 : 0.15);
        c.ox -= dir.x * s * dt; c.oy -= dir.y * s * dt;           // the dirt rushes back past us
        c.a += c.av * dt; c.av = Math.min(2.4, c.av + dt * 0.35);
        c.rx = Math.min(300, c.rx + c.grow * dt); c.ry = Math.min(230, c.ry + c.grow * 0.8 * dt);
        c.rot += c.spin * dt;
        // gone out the back: start over in front
        const along = (c.ox - v.cx) * dir.x + (c.oy - v.cy) * dir.y;
        if (along < -reach - 320) spawn(c, v, dir, reach * 1.7);
      }
      // grit: bits of earth hitting the front of the hull and bouncing off
      const B = g.box;
      if (moving && B && R() < dt * 26) {
        const T = 32, bottom = R() < 0.55;
        const x = bottom ? (B.x0 + R() * (B.x1 - B.x0 + 1)) * T : (B.x1 + 1) * T, y = bottom ? (B.y1 + 1) * T : (B.y0 + R() * (B.y1 - B.y0 + 1)) * T;
        const nx = bottom ? 0 : 1, ny = bottom ? 1 : 0;         // the hull's outward face there
        const sp = 180 + R() * 220, ix = -dir.x * sp + (R() - 0.5) * 60, iy = -dir.y * sp + (R() - 0.5) * 60;
        const fly = 0.12 + R() * 0.12;
        for (let k = 0; k < 2 + ((R() * 3) | 0); k++) {
          grit.push({ x: x - ix * fly + (R() - 0.5) * 10, y: y - iy * fly + (R() - 0.5) * 10, vx: ix, vy: iy, nx, ny, hitT: fly, life: fly + 0.5 + R() * 0.4, max: 0, size: 1.5 + R() * 2.5,
            col: R() < 0.5 ? '#7a5a40' : '#5a4030' });
        }
      }
      for (const p of grit) {
        p.life -= dt; p.max += dt;
        if (p.hitT > 0 && p.max >= p.hitT) { // it hits the hull: bounce off (lose most of the speed), skitter along
          p.hitT = 0;
          const dot = p.vx * p.nx + p.vy * p.ny;
          if (dot < 0) { p.vx = (p.vx - 2 * dot * p.nx) * 0.35 + (R() - 0.5) * 80; p.vy = (p.vy - 2 * dot * p.ny) * 0.35 + (R() - 0.5) * 80; }
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (!p.hitT) { p.vx *= 1 - dt * 2.2; p.vy *= 1 - dt * 2.2; }
      }
      for (let k = grit.length - 1; k >= 0; k--) if (grit[k].life <= 0) grit.splice(k, 1);
      if (grit.length > 400) grit.splice(0, grit.length - 400);
      for (const b of big) b.t += dt;
      for (let k = big.length - 1; k >= 0; k--) if (big[k].t > big[k].dur + 0.05) big.splice(k, 1);
    },
    /** A boulder the pilot hit, on its way to (x, y) on our hull: it gets there in `delay` seconds. */
    chunk(e, dir) {
      const perp = { x: -dir.y, y: dir.x }, off = (R() - 0.5) * 260;
      big.push({ tx: e.x, ty: e.y, fx: e.x + dir.x * 760 + perp.x * off, fy: e.y + dir.y * 760 + perp.y * off, t: 0, dur: e.delay || 1, size: e.size || 42,
        frame: (R() * FRAMES) | 0, spin: (R() - 0.5) * 8 });
    },
    /** Behind the ship: the swirl and the grit. */
    drawBack(ctx, tier) {
      // the flow first (furthest back): specks, streaked along the way they're going when we're digging fast
      const L = flowMoving ? Math.min(14, 2 + flowSpd * 0.02) : 0;
      for (const p of flow) {
        ctx.globalAlpha = 0.35 + 0.35 * (p.s / 4.4);
        if (L > 1) { ctx.strokeStyle = p.col; ctx.lineWidth = p.s * 0.8; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + flowDir.x * L * p.v, p.y + flowDir.y * L * p.v); ctx.stroke(); }
        else { ctx.fillStyle = p.col; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      }
      ctx.globalAlpha = 1;
      const im = img();
      if (im && fade > 0) {
        const tint = variant(SHEET, im, LAYER_HUE[Math.min(4, tier)], { sat: LAYER_SAT[Math.min(4, tier)] }) || im;
        ctx.save(); ctx.imageSmoothingEnabled = false;
        for (const c of chunks) {
          const x = c.ox + Math.cos(c.a) * c.rx, y = c.oy + Math.sin(c.a) * c.ry;
          ctx.globalAlpha = fade * c.depth * 0.9;
          ctx.save(); ctx.translate(x, y); ctx.rotate(c.rot);
          const fx = (c.frame % 4) * FW, fy = ((c.frame / 4) | 0) * FH;
          ctx.drawImage(tint, fx, fy, FW, FH, -c.size / 2, -c.size / 2, c.size, c.size);
          ctx.restore();
        }
        ctx.restore();
      }
      for (const p of grit) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.col; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    },
    /** In front of everything: boulders flying in, and a warning where each one is going to land. */
    drawFront(ctx, tier) {
      if (!big.length) return;
      const im = img();
      const tint = im && (variant(SHEET, im, LAYER_HUE[Math.min(4, tier)], { sat: LAYER_SAT[Math.min(4, tier)] }) || im);
      for (const b of big) {
        const k = Math.min(1, b.t / b.dur), e = k * k;            // it speeds up as it comes
        // the landing spot blinks
        ctx.save();
        ctx.strokeStyle = `rgba(255,80,50,${0.4 + 0.5 * Math.abs(Math.sin(b.t * 14))})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(b.tx, b.ty, 18 + (1 - k) * 22, 0, 7); ctx.stroke();
        ctx.restore();
        const x = b.fx + (b.tx - b.fx) * e, y = b.fy + (b.ty - b.fy) * e;
        // its shadow first, then the rock, tumbling, getting bigger as it closes in
        const s = b.size * (0.7 + 0.5 * k);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x + 8, y + 12, s * 0.45, s * 0.3, 0, 0, 7); ctx.fill();
        if (tint) {
          ctx.save(); ctx.translate(x, y); ctx.rotate(b.spin * b.t); ctx.imageSmoothingEnabled = false;
          ctx.drawImage(tint, (b.frame % 4) * FW, ((b.frame / 4) | 0) * FH, FW, FH, -s / 2, -s / 2, s, s);
          ctx.restore();
        } else { ctx.fillStyle = '#6a5040'; ctx.beginPath(); ctx.arc(x, y, s / 2, 0, 7); ctx.fill(); }
      }
    },
  };
}
