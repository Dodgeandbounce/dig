// Fourteenth round: the slot machine you actually play, heckling pays, one-click power, the squid holds
// the ship, tougher enemies whose ships match ours, a full rack can always be powered, and the lag fixes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS, ENEMY_HP_MUL } from '../shared/sim/game.js';
import { WATER, powerMax, SHIP_GUNS } from '../shared/sim/data.js';
import { startSquid } from '../shared/sim/squid.js';
import { reelAt } from '../shared/sim/classes.js';
import { updatePickups } from '../shared/sim/combat.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const toDescent = (g) => { for (let i = 0; i < 30 * 20 && g.phase !== 'descent'; i++) g.update(1 / 30); return g; };

test('the slot machine: bet, pull, stop each reel yourself; what is in the window is what you get', () => {
  const g = start(3); g.addCrew('slots');
  const c = g.crew.find((x) => x.cls === 'slots'); c.wallet = 500;
  COMMANDS.slotsPull(g, c, { bet: 50 });
  assert.equal(c.wallet, 450);
  assert.equal(c.slot.reels.length, 3);
  // rig it: every reel is all 7s, so whatever we stop on is a jackpot
  for (const r of c.slot.reels) r.strip = r.strip.map(() => '7');
  const t = g.time - 0.2;   // (what the player saw a moment ago, allowing for lag)
  const want = reelAt(c.slot.reels[0], c.slot.t0, t);
  COMMANDS.slotsStop(g, c, { i: 0, at: t });
  assert.equal(c.slot.reels[0].stop, want, 'stopped where the player saw it');
  COMMANDS.slotsStop(g, c, { i: 1 }); COMMANDS.slotsStop(g, c, { i: 2 });
  assert.equal(c.slot, null);
  assert.equal(c.lastSpin.win, 50 * 50, 'three 7s: 50x');
  assert.equal(c.wallet, 450 + 2500);
  // the bet is capped by your stars (and your wallet)
  COMMANDS.slotsPull(g, c, { bet: 99999 });
  assert.ok(c.slot.bet <= 100 + 100 * (c.upgrades[0] + c.upgrades[2]));
});

test("the Urchid's heckling (left mouse) pays XP, and it's short jabs, not the full roasts", () => {
  const g = start(4);
  const u = g.crew.find((c) => c.cls === 'urchid'); u.human = true; u.cd = { fire: 0 };
  const xp = u.xp || 0;
  g.drainFx();
  g.inputs.set(u.id, { fire: true, ax: u.x + 50, ay: u.y, pressed: {} }); g.update(1 / 30);
  assert.ok((u.xp || 0) > xp);
  const said = g.drainFx().find((e) => e.t === 'say' && e.id === u.id);
  assert.ok(said && said.text.length < 30, said?.text);
});

test('the scientist can set a whole power line in one click', () => {
  const g = start(5); g.addCrew('scientist');
  const sci = g.crew.find((c) => c.cls === 'scientist'); sci.human = true;
  for (const k of Object.keys(g.ship.power.alloc)) g.ship.power.alloc[k] = 0;
  COMMANDS.power(g, sci, { sys: 'engine', set: 3 }, g.ship);
  assert.equal(g.ship.power.alloc.engine, 3);
  COMMANDS.power(g, sci, { sys: 'engine', set: 1 }, g.ship);
  assert.equal(g.ship.power.alloc.engine, 1);
});

test('a full rack of the best guns can always be powered (every gun brings its cells)', () => {
  const g = start(6); const s = g.ship;
  s.guns = Array.from({ length: s.gunSlots }, () => ({ id: 'plasma', t: 0 }));
  g.recalcShip();
  const need = s.guns.reduce((a, x) => a + SHIP_GUNS[x.id].power, 0);
  assert.ok(powerMax(s, 'weapons') >= need);
  assert.ok(s.power.cells >= need);
});

test('enemy ships match ours (guns, bubbles, hull), and get bigger deeper down', () => {
  const g = start(7); g.level = 20;
  g.ship.guns.push({ id: 'pea', t: 0 }, { id: 'rail', t: 0 }, { id: 'tesla', t: 0 }); g.ship.up.bubble = 4; g.recalcShip();
  g.startEncounter('ship');
  for (const es of g.enemyShips) {
    if (es.layout.swarm) continue;
    assert.ok(es.guns.length >= g.ship.guns.length, `${es.guns.length} guns vs our ${g.ship.guns.length}`);
    assert.ok(es.bubbleMax >= g.ship.bubbleMax);
  }
  let shallow = 0, deep = 0;
  for (let seed = 1; seed <= 12; seed++) for (const L of [4, 32]) { const h = start(seed); h.level = L; h.startEncounter('ship'); const n = h.enemyShips.reduce((a, es) => a + es.layout.rooms.length, 0) / Math.max(1, h.enemyShips.length); if (L === 4) shallow += n; else deep += n; }
  assert.ok(deep > shallow * 1.8, `rooms per ship: ${(shallow / 12).toFixed(1)} -> ${(deep / 12).toFixed(1)}`);
  assert.ok(ENEMY_HP_MUL > 1);
});

test('the Giant Squid has the ship: we can not reach the next stop until it is dead', () => {
  const g = toDescent(start(8)); g.level = 22;
  startSquid(g);
  g.descent.progress = 0.95;
  for (let i = 0; i < 30 * 30; i++) g.update(1 / 30);
  assert.equal(g.phase, 'descent');
  assert.ok(g.descent.progress <= 0.96);
  g.squid.hp = 0; g.update(1 / 30);
  assert.equal(g.squid, null);
});

test('water: ports fill the vat right up', () => {
  assert.equal(WATER.ration, 1);
  const g = start(9); g.startPort('port'); g.player.wallet = 9999; g.ship.water = 10;
  COMMANDS.buyWater(g, g.player, {}, g.ship);
  assert.equal(Math.round(g.ship.water), g.ship.waterMax);
});

test('loose gems past a cap are swept into the stores (they were the late-game lag)', () => {
  const g = start(10);
  for (let k = 0; k < 400; k++) g.pickups.push({ id: 1e6 + k, kind: 'gem', sub: 'quartz', amt: 1, x: -9999, y: -9999, z: 0, vz: 0, t: k * 0.01 });
  const gems = g.ship.gems;
  updatePickups(g, 1 / 30);
  assert.ok(g.pickups.length <= 120);
  assert.ok(g.ship.gems > gems);
});
