export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
/** How long (seconds) a piece of text should stay up so it can be read: about 14 characters a second, never under min. */
export const readTime = (text, min = 3.2, max = 12) => clamp(1.2 + String(text || '').length / 14, min, max);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const dist = (a, b) => Math.sqrt(dist2(a, b));
export const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
export function norm(x, y) { const l = Math.hypot(x, y); return l > 1e-6 ? { x: x / l, y: y / l, l } : { x: 0, y: 0, l: 0 }; }
let nextId = 1;
export const uid = () => nextId++;
export const setUidBase = (n) => { nextId = Math.max(nextId, n); };

/** Count something a crew member did (their class's headline stat on the crew list). */
export function tally(c, k, n = 1) { if (!c) return; const t = (c.tally ||= {}); t[k] = (t[k] || 0) + n; }
