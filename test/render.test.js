// The renderer, driven for real against a pretend canvas: every frame of every new thing gets drawn, so a
// mistake in the drawing code (a typo, a name used before it exists, a shadowed helper) fails here instead
// of freezing the game in somebody's browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// (the browser files say ../shared/..., which the web server maps to the real shared folder: do the same here)
registerHooks({
  resolve(spec, ctx, next) {
    if (ctx.parentURL && spec.startsWith('.')) {
      const u = new URL(spec, ctx.parentURL).href;
      if (u.includes('/client/shared/')) return { url: u.replace('/client/shared/', '/shared/'), format: 'module', shortCircuit: true };
    }
    return next(spec, ctx);
  },
});

// ---- a pretend browser: a 2D context that accepts anything
const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'measureText') return (s) => ({ width: String(s).length * 6 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern' || k === 'createConicGradient') return () => gradient;
    if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
    if (k === 'canvas') return canvasStub();
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});
function canvasStub() { return { width: 800, height: 600, style: {}, getContext: () => ctx, getBoundingClientRect: () => ({ width: 800, height: 600, left: 0, top: 0 }), addEventListener() {} }; }
globalThis.window ??= globalThis;
globalThis.devicePixelRatio = 1;
globalThis.document ??= { createElement: () => canvasStub(), hidden: false };
globalThis.ResizeObserver ??= class { constructor(f) { this.f = f; } observe() { this.f(); } };
globalThis.Image ??= class { constructor() { this.complete = false; this.naturalWidth = 0; } };
globalThis.fetch ??= () => Promise.resolve({ ok: false, json: () => null });
globalThis.performance ??= { now: () => Date.now() };

const { createRenderer } = await import('../client/game/render.js');
const { Game, COMMANDS } = await import('../shared/sim/game.js');
const { startSquid } = await import('../shared/sim/squid.js');
const { damage } = await import('../shared/sim/combat.js');
const { officerTick } = await import('../shared/sim/officers.js');
const { flingHome } = await import('../shared/sim/reactor.js');

/** Step the game and draw it (with every effect it throws off), for a while. */
function run(g, r, frames = 40) {
  for (let i = 0; i < frames; i++) {
    g.update(1 / 30);
    if (g.storyOpen) COMMANDS.storyOk(g, g.player, { choice: 'no' });
    for (const e of g.drainFx()) r.onFx(e, g);
    r.frame(g, g.player, 1 / 30, { pilot: false, aim: { x: g.player.x, y: g.player.y }, focus: null });
  }
}
const fresh = (seed = 5) => { const g = new Game({ seed, playerName: 'Ada' }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };

test('the renderer draws the new things without throwing: squid, reactor, critters, fling, bones, chunks, disguises, birthday', () => {
  const r = createRenderer(canvasStub());
  // the giant squid
  const g = fresh(5); for (let i = 0; i < 30 * 12 && g.phase !== 'descent'; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); }
  startSquid(g); run(g, r, 30);
  // critters
  for (const id of ['rabbit', 'koala', 'lizard']) { const ti = g.roster.findIndex((x) => x.event === id); const rm = g.rooms.find((x) => x.owner === 'us'); g.spawnMob(ti, rm.station.x, rm.station.y + 30, { wild: true, markable: false }); }
  run(g, r, 60);
  // a ship: reactor sealed, then exposed, then blown with someone aboard (flung, bones), their sneaky officers
  const h = fresh(12); h.level = 24; h.startEncounter('ship'); const es = h.enemyShips[0]; h.dockShip(es);
  run(h, r, 10);
  const core = h.mobs.find((m) => m.reactorFor === es.id);
  for (const cls of ['agent', 'chameleon']) { const ti = h.roster.findIndex((x) => x.officer === cls); const m = h.spawnMob(ti, core.x, core.y, { esId: es.id }); m.disguiseT = 0; m.ventT = 0; officerTick(h, m, 1 / 30, m.speed); }
  run(h, r, 10);
  es.hull = 0; run(h, r, 5);
  h.player.x = core.x + 40; h.player.y = core.y;
  damage(h, core, 1e6, { team: 'crew' }); run(h, r, 10);
  const bot = h.crew.find((c) => c !== h.player); bot.hp = 5; flingHome(h, bot);
  es.coreT = 0.05; run(h, r, 90);
  assert.ok(h.objs.some((o) => o.kind === 'chunk') || h.pickups.some((p) => p.kind === 'chunk'));
  // the birthday, confetti and all
  r.onFx({ t: 'birthday' }, h); r.onFx({ t: 'confetti', x: h.player.x, y: h.player.y }, h); r.onFx({ t: 'reactorbreach', x: 0, y: 0, t2: 12 }, h);
  run(h, r, 10);
  // a look from the vanity shop, on someone
  h.player.look = { hat: 'pilot-crown', outfit: 'pilot-outfit', particle: 'pilot-particle', trail: 'pilot-trail', aura: 'pilot-aura', god: true, name: 'rainbow', halo: true, rainbow: true };
  run(h, r, 10);
  // an effect with nowhere to be is skipped, not drawn into the lights
  r.onFx({ t: 'gold', x: undefined, y: undefined, n: 2 }, h); run(h, r, 3);
});

test('the renderer draws things digging in: dirt from above, grinding on a panel, a plate bursting up', async () => {
  const { queueDigIn } = await import('../shared/sim/digin.js');
  const r = createRenderer(canvasStub());
  const g = fresh(8);
  const ti = g.roster.findIndex((x) => x.creature);
  for (let k = 0; k < 8; k++) queueDigIn(g, [{ type: ti, opts: { markable: false } }]);
  run(g, r, 30 * 4);
  for (const t of ['dirtfall', 'grind', 'thump', 'burstup', 'panelburst']) r.onFx({ t, x: g.player.x, y: g.player.y, wx: g.player.x + 32, wy: g.player.y, k: 0.5, first: true }, g);
  run(g, r, 30);
  r.frame(g, g.player, 1 / 30, { pilot: false, aim: { x: 0, y: 0 }, focus: null, noShake: true });
});
