// Thirteenth round: the Giant Squid, a tougher Ship-Eater, the fork waits for players, the pilot can dash
// after the descent, and the Urchid stalks people for longer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { HOARDER } from '../shared/sim/data.js';
import { startSquid, SQUID } from '../shared/sim/squid.js';
import { damage } from '../shared/sim/combat.js';

const start = (seed = 5) => { const g = new Game({ seed, playerName: 'Ada' }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const toDescent = (g) => { for (let i = 0; i < 30 * 20 && g.phase !== 'descent'; i++) g.update(1 / 30); return g; };

test('the Giant Squid: tentacles slam down into our rooms and smash things; killing them hurts it', () => {
  const g = toDescent(start(3)); g.level = 22;
  startSquid(g);
  assert.ok(g.squid);
  const hull = g.ship.hull;
  for (let i = 0; i < 30 * 8; i++) g.update(1 / 30);
  const arms = g.mobs.filter((m) => m.alive && m.squidArm);
  assert.ok(arms.length >= 2, `${arms.length} tentacles in`);
  assert.ok(g.ship.hull < hull, 'they hurt the ship');
  const hp = g.squid.hp;
  g.squid.invulnT = 0;
  const arm = arms[0]; arm.invuln = false;
  damage(g, arm, 99999, { owner: g.player, team: 'crew' });
  assert.ok(g.squid.hp < hp, 'a tentacle down hurts the squid');
});

test('the Giant Squid flashes gold (invincible) now and then; the guns can be turned on it', () => {
  const g = toDescent(start(4)); g.level = 22;
  startSquid(g);
  g.squid.invulnNext = 0.01;
  g.update(1 / 30);
  assert.ok(g.squid.invulnT > 0);
  for (const m of g.mobs) if (m.squidArm && m.alive) assert.ok(m.invuln, 'its tentacles too');
  const hp = g.squid.hp;
  g.squid.hp = hp;
  // the guns (no missile tech aboard: they go for it on their own)
  g.squid.invulnT = 0; g.squid.invulnNext = 999;
  for (const gun of g.ship.guns) gun.t = 99;
  g.update(1 / 30);
  assert.ok(g.squid.hp < hp, 'our guns hit it');
  // with a missile tech aboard, only once they turn the guns on it
  g.addCrew('missiletech');
  const tech = g.crew.find((c) => c.cls === 'missiletech');
  const hp2 = g.squid.hp; for (const gun of g.ship.guns) gun.t = 99; g.update(1 / 30);
  assert.equal(g.squid.hp, hp2);
  COMMANDS.aimSquid(g, tech, { on: true }, g.ship);
  for (const gun of g.ship.guns) gun.t = 99; g.update(1 / 30);
  assert.ok(g.squid.hp < hp2);
  assert.ok(SQUID.drag < 1);
});

test('the squid dies (gems, xp) or lets go at the next stop', () => {
  const g = toDescent(start(5)); g.level = 22;
  startSquid(g); g.squid.hp = 0; g.drainFx();
  g.update(1 / 30);
  assert.equal(g.squid, null);
  assert.ok(g.drainFx().some((e) => e.t === 'squiddie'));
  startSquid(g);
  g.setPhase('route');
  assert.equal(g.squid, null, 'it let go');
});

test('the Ship-Eater is a bit tougher, faster and meaner', () => {
  assert.ok(HOARDER.hp >= 1900 && HOARDER.speed >= 60 && HOARDER.dmgMul >= 2.9);
});

test('the pilot left "at the helm" after the descent can still dash', () => {
  const g = start(6);
  const p = g.crew.find((c) => c.cls === 'pilot'); p.human = true;
  p.atHelm = true; g.phase = 'aftermath';
  const x = p.x;
  g.inputs.set(p.id, { shift: true, mx: 1, my: 0, ax: p.x + 100, ay: p.y, pressed: {} });
  g.update(1 / 30);
  assert.ok(!p.atHelm && (p.dashT > 0 || p.x !== x), 'dashing');
});

test('the Urchid follows somebody for a good while before it sits back down', () => {
  const g = start(7);
  const u = g.crew.find((c) => c.cls === 'urchid'); u.human = false;
  let began = null, ended = null;
  for (let k = 0; k < 30 * 200 && ended == null; k++) {
    g.update(1 / 30);
    if (g.phase === 'route') g.route.t = 0;
    if (g.storyOpen) COMMANDS.storyOk(g, g.player, {});
    const st = u.bot.ur;
    if (st?.mode === 'follow' && began == null) began = g.time;
    if (began != null && st?.mode === 'sit') ended = g.time;
  }
  assert.ok(began != null && ended != null);
  assert.ok(ended - began >= 40, `followed for ${(ended - began).toFixed(0)}s`);
});
