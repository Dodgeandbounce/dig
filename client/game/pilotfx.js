// The pilot's view, done like the title screen: the dirt comes AT you out of the light ahead (soil,
// rock, the odd gem and ember, streaking as they pass), dig-ships prowl the dark around the tunnel
// trailing dirt, and the core glows and pulses. Everything is pooled: a fixed set of chunks recycled
// as they fly past, so a lot of them costs nothing extra.
const R = Math.random;
const pick = (a) => a[(R() * a.length) | 0];
const SOILS = [['#5a3a22', '#6e4528', '#7a5030', '#8a5a2e', '#4a2e1a', '#9a6a3a'], ['#6a2a16', '#7a3018', '#8a3a1e', '#5a2212'], ['#701c10', '#8a2a14', '#5a140a', '#9a3418'], ['#7a3a10', '#904a14', '#6a2c0a', '#a85a1a'], ['#8a6a20', '#a07a28', '#6a5018', '#b08a30']];
const ROCKS = ['#6a6058', '#585048', '#7a7068', '#4a423c'];
const GEMS = ['#a060e0', '#e02040', '#f4c542', '#5ec8e8', '#40d080', '#ff70c0'];
const EMBERS = ['#ff7a20', '#ffb030', '#ff4a10', '#ffd060'];
const N = 900;

export function createPilotFx() {
  const chunks = [];
  let tier = -1;
  const make = (fresh) => {
    const r = R();
    const kind = r < 0.05 ? 'gem' : r < 0.14 + 0.04 * Math.max(0, tier) ? 'ember' : r < 0.32 ? 'rock' : 'soil';
    return {
      a: R() * Math.PI * 2, off: 0.03 + R() * 0.6, z: fresh ? 0.05 + R() * 0.95 : 0.9 + R() * 0.1, v: 0.11 + R() * 0.16,
      s: kind === 'rock' ? 3 + R() * 6 : kind === 'gem' ? 1.6 + R() * 2 : kind === 'ember' ? 0.9 + R() * 1.4 : 1.6 + R() * 5,
      spin: R() * 6, vs: (R() - 0.5) * 6, sides: 5 + ((R() * 4) | 0), wob: R() * 10,
      kind, col: kind === 'gem' ? pick(GEMS) : kind === 'ember' ? pick(EMBERS) : kind === 'rock' ? pick(ROCKS) : pick(SOILS[Math.max(0, tier)]),
    };
  };
  const ships = Array.from({ length: 4 }, (_, k) => ({ a: (k / 4) * Math.PI * 2 + R() * 0.8, d: 0.3 + R() * 0.35, z: 0.55 + R() * 0.4, sp: (R() < 0.5 ? -1 : 1) * (0.03 + R() * 0.05), bob: R() * 6, size: 0.7 + R() * 0.6, blink: R() * 6 }));

  /** Draw it all. cx, cy: where the light ahead is; speed: how fast we're going (0 when stranded). */
  function draw(c, W, H, dpr, t, dt, cx, cy, speed, tierNow, foes) {
    if (tierNow !== tier) { tier = Math.min(4, Math.max(0, tierNow)); chunks.length = 0; for (let k = 0; k < N; k++) chunks.push(make(true)); }
    const proj = (x, y, z) => { const k = 1 / Math.max(0.02, z); return { x: cx + x * W * 0.5 * k * 0.35, y: cy + y * H * 0.5 * k * 0.35, k }; };
    // ships prowling the dark round the tunnel (real ones closing in show up red-lit, bigger, nearer)
    const list = [...ships.map((s) => ({ ...s, foe: false })), ...(foes || []).map((f, k) => ({ a: k * 2.3 + 0.6, d: 0.35, z: Math.max(0.3, Math.min(0.95, f)), sp: 0, bob: k, size: 1.4, blink: k, foe: true }))];
    for (const sh of ships) { sh.a += sh.sp * dt; sh.z -= dt * 0.006 * (0.5 + speed); if (sh.z < 0.35) sh.z = 0.95; }
    list.sort((a, b) => b.z - a.z);
    for (const sh of list) drawShip(c, sh, proj, dpr, t);
    // the dirt, far to near
    const mv = Math.max(0.15, speed);
    for (const q of chunks) { q.z -= q.v * dt * mv; q.spin += q.vs * dt; }
    chunks.sort((a, b) => b.z - a.z);
    for (let i = 0; i < chunks.length; i++) {
      const q = chunks[i];
      const x0 = Math.cos(q.a) * q.off, y0 = Math.sin(q.a) * q.off;
      const p = proj(x0, y0, q.z);
      if (q.z <= 0.02 || p.x < -80 * dpr || p.x > W + 80 * dpr || p.y < -80 * dpr || p.y > H + 80 * dpr) { chunks[i] = make(false); continue; }
      const size = q.s * dpr * p.k * 0.22, alpha = Math.min(1, (1 - q.z) * 3);
      if (q.z < 0.3 && q.kind !== 'ember') {
        const b = proj(x0, y0, q.z + q.v * 0.025 * mv);
        c.globalAlpha = alpha * 0.25; c.strokeStyle = q.col; c.lineWidth = size * 0.6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(p.x, p.y); c.stroke();
      }
      drawChunk(c, q, p.x, p.y, size, alpha);
    }
    c.globalAlpha = 1;
  }
  function drawChunk(c, q, x, y, size, alpha) {
    c.globalAlpha = alpha;
    if (q.kind === 'ember') { c.fillStyle = q.col; c.beginPath(); c.arc(x, y, size * 1.4, 0, 7); c.fill(); c.fillStyle = '#fff2c0'; c.beginPath(); c.arc(x, y, size * 0.6, 0, 7); c.fill(); return; }
    c.save(); c.translate(x, y); c.rotate(q.spin);
    c.fillStyle = q.col; c.beginPath();
    for (let k = 0; k < q.sides; k++) { const an = k / q.sides * Math.PI * 2, rr = size * (0.7 + 0.3 * Math.sin(k * 2.7 + q.wob)); c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
    c.closePath(); c.fill();
    if (q.kind === 'gem') { c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(-size * 0.3, -size * 0.5, size * 0.35, size * 0.35); }
    c.restore();
  }
  function drawShip(c, sh, proj, dpr, t) {
    const p = proj(Math.cos(sh.a) * sh.d, Math.sin(sh.a) * sh.d * 0.7 + Math.sin(t * 0.6 + sh.bob) * 0.02, sh.z);
    const s = p.k * 7 * dpr * sh.size, face = sh.sp >= 0 ? 1 : -1;
    c.save(); c.translate(p.x, p.y); c.scale(face, 1); c.rotate(Math.sin(t * 0.8 + sh.bob) * 0.05);
    c.globalAlpha = Math.min(1, (1 - sh.z) * 2.2);
    for (let k = 0; k < 7; k++) { c.fillStyle = `rgba(110,70,40,${0.25 - k * 0.03})`; c.beginPath(); c.arc(-s * (2.4 + k * 0.7) + Math.sin(t * 9 + k) * s * 0.15, Math.cos(t * 7 + k) * s * 0.25, s * (0.5 + k * 0.12), 0, 7); c.fill(); }
    c.fillStyle = sh.foe ? '#2a0c08' : '#120a06'; c.fillRect(-s * 2, -s * 0.7, s * 3.2, s * 1.4);
    c.fillRect(-s * 1.6, -s * 1.1, s * 1.4, s * 0.5);
    c.beginPath(); c.moveTo(s * 1.2, -s * 0.7); c.lineTo(s * 2.4, 0); c.lineTo(s * 1.2, s * 0.7); c.fill();
    c.fillStyle = sh.foe ? 'rgba(255,90,60,.9)' : 'rgba(255,190,90,.85)'; for (let k = 0; k < 4; k++) c.fillRect(-s * 1.7 + k * s * 0.7, -s * 0.15, s * 0.22, s * 0.22);
    if (Math.sin(t * 3 + sh.blink) > 0.6) { c.fillStyle = '#ff3020'; c.beginPath(); c.arc(-s * 1.95, -s * 0.75, s * 0.14, 0, 7); c.fill(); }
    c.restore(); c.globalAlpha = 1;
  }
  return { draw };
}
