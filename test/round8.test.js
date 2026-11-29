// Eighth feedback round: the water vat and fire hoses, milkshake monsters, and the secret menu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim/game.js';
import { TILE, WATER, MILK, CLASS_UP_MAX, SECRET_UPGRADES, CLASSES, secretCost } from '../shared/sim/data.js';
import { ignite, damage, killMob } from '../shared/sim/combat.js';
import { spillMilk } from '../shared/sim/water.js';
import { secretOpen } from '../shared/sim/secrets.js';

const step = (g, s, inp) => { for (let i = 0; i < s * 30; i++) { if (inp) g.setInput(g.player.id, { mx: 0, my: 0, pressed: {}, ...inp() }); g.update(1 / 30); } };
const start = (seed = 5, cls) => { const g = new Game({ seed, playerClass: cls }); g.phaseT = 99; g.update(1 / 30); return g; };
const fires = (g) => g.objs.filter((o) => o.kind === 'fire');

test('every ship has a water vat room and a hose reel in its rooms, and the vat starts full', () => {
  const g = start();
  const ours = g.rooms.filter((r) => r.owner === 'us');
  assert.ok(ours.some((r) => r.type === 'vat'), 'a Water Vat room');
  assert.ok(ours.filter((r) => r.type !== 'corridor').every((r) => r.hose), 'a hose on the wall of every room');
  assert.equal(g.ship.water, g.ship.waterMax);
  assert.equal(g.ship.waterMax, WATER.base);
});

test('grab the hose, spray a fire out (it drains the vat and kicks you back), hang it up', () => {
  const g = start();
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'engine');
  const me = g.player;
  me.x = room.hose.x; me.y = room.hose.y + 20;
  g.setInput(me.id, { mx: 0, my: 0, ax: me.x, ay: me.y + 100, pressed: { e: true } }); g.update(1 / 30);
  assert.equal(me.hose, g.rooms.indexOf(room), 'holding the hose');
  // a fire a few tiles in front of us
  const tx = Math.floor(me.x / TILE), ty = Math.floor(me.y / TILE) + 3;
  const f = ignite(g, tx, ty, 1);
  assert.ok(f);
  const w0 = g.ship.water, y0 = me.y;
  step(g, 1.5, () => ({ ax: (tx + 0.5) * TILE, ay: (ty + 0.5) * TILE, fire: true }));
  assert.ok(!g.objs.includes(f), 'the fire is out');
  assert.ok(g.ship.water < w0, `the vat drained (${w0} -> ${g.ship.water.toFixed(0)})`);
  assert.ok(me.y < y0, 'the kickback shoved us back from where we sprayed');
  g.setInput(me.id, { mx: 0, my: 0, ax: me.x, ay: me.y, pressed: { e: true } }); g.update(1 / 30);
  assert.equal(me.hose, null, 'hung back up');
});

test('no water, no spray', () => {
  const g = start();
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'engine');
  const me = g.player;
  me.x = room.hose.x; me.y = room.hose.y + 20;
  g.ship.water = 0;
  g.setInput(me.id, { mx: 0, my: 0, ax: me.x, ay: me.y + 100, pressed: { e: true } }); g.update(1 / 30);
  const tx = Math.floor(me.x / TILE), ty = Math.floor(me.y / TILE) + 3;
  const f = ignite(g, tx, ty, 1);
  step(g, 1, () => ({ ax: (tx + 0.5) * TILE, ay: (ty + 0.5) * TILE, fire: true }));
  assert.ok(g.objs.includes(f), 'still burning');
});

test('ports ration water to two-thirds of the vat; a bigger vat holds more', () => {
  const g = start();
  g.startPort?.('port') ?? null;
  if (g.phase !== 'port') { g.port = { kind: 'port', waterPrice: WATER.price, upgrades: true }; g.phase = 'port'; }
  const me = g.player;
  me.wallet = 1000;
  g.ship.water = 0;
  g.command(me.id, { t: 'buyWater' });
  assert.equal(g.ship.water, Math.floor(g.ship.waterMax * WATER.ration), 'filled to two-thirds');
  assert.ok(me.wallet < 1000, 'and it cost money');
  const r = g.command(me.id, { t: 'buyWater' });
  assert.equal(g.ship.water, Math.floor(g.ship.waterMax * WATER.ration), 'never more');
  g.command(me.id, { t: 'buyUpgrade', id: 'vat' });
  assert.equal(g.ship.waterMax, WATER.base + WATER.perVat);
  g.command(me.id, { t: 'buyWater' });
  assert.equal(g.ship.water, Math.floor(g.ship.waterMax * WATER.ration));
});

test('milkshakes tip over, slosh milk, and shatter into more of it when they die', () => {
  const g = start(7);
  const ti = g.roster.findIndex((x) => x.event === 'milkshake');
  assert.ok(ti >= 0);
  const me = g.player;
  const m = g.spawnMob(ti, me.x + 90, me.y, { wild: true, markable: false });
  m.tipT = 0;
  g.drainFx();
  step(g, 1.5);
  const fx = g.drainFx();
  assert.ok(fx.some((e) => e.t === 'sploosh'), 'SPLOOSH');
  assert.ok(g.objs.some((o) => o.kind === 'milk'), 'milk on the floor');
  const before = g.objs.filter((o) => o.kind === 'milk').length;
  damage(g, m, 1e6, { owner: me, team: 'crew' });
  assert.equal(m.alive, false);
  assert.ok(g.drainFx().some((e) => e.t === 'shatter'), 'it shatters');
  assert.ok(g.objs.filter((o) => o.kind === 'milk').length > before, 'and spills the rest');
});

test('spilt milk puts fires out, hurts whoever stands in it, and dries up', () => {
  const g = start();
  const me = g.player;
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'hall');
  const f = ignite(g, room.x0 + 4, room.y0 + 3, 1);
  spillMilk(g, f.x, f.y);
  step(g, 0.2);
  assert.ok(!g.objs.includes(f), 'the fire is out');
  spillMilk(g, me.x, me.y);
  const hp = me.hp;
  step(g, 1);
  assert.ok(me.hp < hp, 'standing in it hurts');
  me.x += 400;
  step(g, MILK.life * 1.3 + 1);
  assert.ok(!g.objs.some((o) => o.kind === 'milk'), 'it all evaporated');
});

test('a bot fighting a fire grabs the hose when the vat has water', () => {
  const g = start(9);
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'weapons');
  for (const [dx, dy] of [[1, 2], [3, 3], [5, 2]]) ignite(g, room.x0 + dx, room.y0 + dy, 1);
  let grabbed = false;
  assert.equal(fires(g).length, 3);
  for (let i = 0; i < 30 * 30 && fires(g).length; i++) { g.update(1 / 30); if (g.crew.some((c) => c.hose != null && !c.human)) grabbed = true; }
  assert.ok(grabbed, 'somebody used the hose');
  assert.equal(fires(g).length, 0, 'the fires are out');
  step(g, 2);
  assert.ok(!g.crew.some((c) => !c.human && c.hose != null), 'and it went back on its reel');
});

test('the secret menu opens at max stars, and every class has two secret powers', () => {
  for (const cls of Object.keys(CLASSES)) assert.equal(SECRET_UPGRADES[cls]?.length, 2, cls);
  const g = start(4, 'guard');
  g.ensureRoomFor('guard');
  const me = g.crew.find((c) => c.cls === 'guard') || g.addCrew('guard');
  me.xp = 10000;
  assert.equal(g.command(me.id, { t: 'secretUpgrade', id: 'deadeye' })?.error ? 'refused' : 'bought', 'refused', 'closed until maxed');
  me.upgrades = [CLASS_UP_MAX, CLASS_UP_MAX, CLASS_UP_MAX];
  assert.ok(secretOpen(me));
  g.command(me.id, { t: 'secretUpgrade', id: 'deadeye' });
  assert.equal(me.secret.deadeye, 1);
  assert.equal(me.xp, 10000 - secretCost(0));
});

test('secret powers do what they say (a sample)', () => {
  // Deadeye: every 5th shot crits
  const g = start(4);
  const pilot = g.crew.find((c) => c.cls === 'pilot');
  pilot.secret = { topgun: 3 };
  const n0 = g.projs.length;
  pilot.cd.fire = 0;
  g.setInput(pilot.id, { mx: 0, my: 0, ax: pilot.x + 100, ay: pilot.y, fire: true, pressed: {} }); g.update(1 / 30);
  assert.equal(g.projs.length - n0, 4, 'Top Gun 3: four bullets at once');
  // Nanobots: systems mend themselves
  const eng = g.crew.find((c) => c.cls === 'engineer');
  eng.secret = { nanobots: 3 };
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'shield');
  room.sys.hp = room.sys.max * 0.5;
  const hp0 = room.sys.hp;
  g.update(1);
  assert.ok(room.sys.hp > hp0, 'the nanobots patched it');
  // Bubble Ward eats a hit
  const j = g.addCrew('jorbal');
  j.secret = { ward: 3 };
  pilot.ward = 1;
  const php = pilot.hp;
  damage(g, pilot, 30, { team: 'enemy' });
  assert.equal(pilot.hp, php, 'warded');
  assert.equal(pilot.ward, 0);
});

test('bots who are maxed out buy secret stars', () => {
  const g = start(4);
  const eng = g.crew.find((c) => c.cls === 'engineer');
  eng.upgrades = [CLASS_UP_MAX, CLASS_UP_MAX, CLASS_UP_MAX];
  eng.xp = 2000;
  g.phaseT = 99;
  step(g, 3);
  assert.ok(Object.values(eng.secret || {}).reduce((a, b) => a + b, 0) >= 2, JSON.stringify(eng.secret));
});
