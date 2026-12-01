// Eleventh feedback round: the monster trainer's team (count, recall, catalog, lineup, trees, better cubes),
// something always happening on the way down (hazards for every class, and gem veins with fanfare), the
// HELP! button, raids on ships out of our league, and ramming a dig-ship with the drill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { TILE } from '../shared/sim/data.js';
import { hazard, hazardGap, HELP } from '../shared/sim/hazards.js';
import { CUBES, monNeed } from '../shared/sim/monsters.js';
import { repairRate } from '../shared/sim/classes.js';
import { damage } from '../shared/sim/combat.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); return g; };
const toDescent = (g) => { for (let i = 0; i < 30 * 20 && g.phase !== 'descent'; i++) g.update(1 / 30); return g; };
const trainerOf = (g) => { g.addCrew('trainer'); return g.crew.find((c) => c.cls === 'trainer'); };

test('the tunnel never lets up: something happens every ~10 seconds or less, and more often deeper down', () => {
  const g = toDescent(start(3));
  assert.equal(g.phase, 'descent');
  const before = g.logs.length;
  let hit = false;
  for (let i = 0; i < 30 * 20 && !hit; i++) { g.update(1 / 30); hit = !!g.lastHazard; }
  assert.ok(hit, 'something happened within 20 seconds (a small crew gets a bit more breathing room)');
  assert.ok(g.logs.length > before);
  const shallow = start(4), deep = start(4); deep.level = 34;
  let a = 0, b = 0;
  for (let k = 0; k < 200; k++) { a += hazardGap(shallow); b += hazardGap(deep); }
  assert.ok(b < a * 0.6, `${(a / 200).toFixed(1)}s vs ${(b / 200).toFixed(1)}s`);
  // a big crew gets it about every 10 seconds even up top; a small one has more time
  for (const cls of ['guard', 'chef', 'mrclean', 'farmer', 'scientist', 'commando', 'dog', 'agent', 'jorbal', 'vaelift']) shallow.addCrew(cls);
  let big = 0; for (let k = 0; k < 200; k++) big += hazardGap(shallow);
  assert.ok(big / 200 <= 11 && big < a * 0.75, `big crew ${(big / 200).toFixed(1)}s`);
});

test('a diamond motherload showers the ship, with fanfare, and the gems sink back into the dirt if nobody grabs them', () => {
  const g = start(6); g.level = 20; g.drainFx();
  hazard(g, 'motherload');
  assert.ok(g.drainFx().some((e) => e.t === 'motherload'));
  const gems = g.pickups.filter((p) => p.sub === 'diamond' && p.ttl);
  assert.ok(gems.length >= 12);
  for (const c of g.crew) { c.x = -9999; c.y = -9999; }
  for (const p of g.pickups) { p.z = 0; p.t = 29; }
  g.phase = 'port'; g.update(1 / 30);
  assert.equal(g.pickups.filter((p) => p.sub === 'diamond').length, 0, 'gone');
});

test('a burst pipe drains the vat until somebody patches it (the engineer is quickest)', () => {
  const g = start(8);
  hazard(g, 'leak');
  const leak = g.objs.find((o) => o.kind === 'leak');
  assert.ok(leak);
  const w = g.ship.water;
  g.update(1);
  assert.ok(g.ship.water < w);
  // holding R by it patches it, even with nothing else to repair around (that was the bug)
  const pilot = g.player; pilot.human = true;
  for (const r of g.rooms) if (r.sys) r.sys.hp = r.sys.max;
  pilot.x = leak.x; pilot.y = leak.y;
  for (let i = 0; i < 30 * 6 && g.objs.includes(leak); i++) { pilot.x = leak.x; pilot.y = leak.y; g.inputs.set(pilot.id, { r: true, ax: leak.x, ay: leak.y, pressed: {} }); g.update(1 / 30); }
  assert.ok(!g.objs.includes(leak), 'patched by hand');
  // and a bot engineer goes and patches one on its own
  g.inputs.set(pilot.id, {});
  hazard(g, 'leak');
  const leak2 = g.objs.find((o) => o.kind === 'leak');
  for (let i = 0; i < 30 * 40 && g.objs.includes(leak2); i++) g.update(1 / 30);
  assert.ok(!g.objs.includes(leak2), 'the engineer patched it');
});

test('every class has trouble aimed at it (and hazards never fire in port)', () => {
  const g = start(9); trainerOf(g);
  for (const id of ['dirtstorm', 'firedrop', 'sparks', 'critters', 'rockfall', 'surge', 'dazed', 'spoil', 'blight', 'goldvein', 'amethyst']) hazard(g, id);
  const dazed = g.mobs.filter((m) => m.alive && m.team === 'enemy' && m.hp < m.maxHp * 0.5);
  assert.ok(dazed.length >= 3, 'dazed creatures: half-beaten, easy to catch');
  g.startPort('port'); delete g.lastHazard; g.hazT = 0;
  for (let i = 0; i < 30 * 15; i++) g.update(1 / 30);
  assert.equal(g.lastHazard, undefined);
});

test('HELP!: everyone else gets your powers for a while (then a cooldown)', () => {
  const g = start(10);
  const eng = g.crew.find((c) => c.cls === 'engineer'), pilot = g.crew.find((c) => c.cls === 'pilot');
  const slow = repairRate(pilot, g);
  COMMANDS.help(g, eng);
  assert.equal(g.help.cls, 'engineer');
  assert.ok(repairRate(pilot, g) > slow * 2, 'the pilot repairs like an engineer');
  // it's a toggle: press it again and it's off (then a short cooldown)
  COMMANDS.help(g, eng);
  assert.equal(g.help, null);
  assert.equal(repairRate(pilot, g), slow);
  assert.ok(COMMANDS.help(g, eng)?.error, 'cooldown');
  // left on, it runs out by itself
  for (let i = 0; i < 30 * (HELP.cooldown + 1); i++) g.update(1 / 30);
  COMMANDS.help(g, eng);
  assert.ok(g.help);
  for (let i = 0; i < 30 * (HELP.time + 1); i++) g.update(1 / 30);
  assert.equal(g.help, null);
});

test('HELP! from the trainer: B throws the trainer\'s cubes, and what they catch joins the trainer\'s team', () => {
  const g = start(11); const tr = trainerOf(g); const helper = g.player;
  COMMANDS.help(g, tr);
  const ti = g.roster.findIndex((x) => x.creature);
  const m = g.spawnMob(ti, helper.x + 40, helper.y, { wild: true }); m.hp = m.maxHp * 0.2; m.stunT = 5;
  g.inputs.set(helper.id, { ax: m.x, ay: m.y, pressed: { b: true } });
  const n0 = tr.monsters.length;
  for (let i = 0; i < 20 && tr.monsters.length === n0; i++) g.update(1 / 30);
  assert.ok(tr.monsters.some((x) => x.type === ti), 'caught for the trainer');
});

test("the trainer: duplicates are fine, the lineup is the summon order, R recalls, and monsters level up their own trees", () => {
  const g = start(12); const tr = trainerOf(g);
  tr.monsters = [];
  const ti = g.roster.findIndex((x) => x.creature);
  for (let k = 0; k < 2; k++) {
    const m = g.spawnMob(ti, tr.x + 30, tr.y, { wild: true }); m.hp = m.maxHp * 0.2; m.stunT = 5;
    // (a cube hitting it)
    g.projs.push({ kind: 'cube', x: m.x, y: m.y, vx: 40, vy: 0, team: 'crew', owner: tr, life: 0.5, r: 6, t: 0 });
    g.update(1 / 30);
  }
  assert.equal(tr.monsters.length, 2, 'two of the same kind');
  assert.notEqual(tr.monsters[0].name, tr.monsters[1].name);
  const [a, b] = tr.monsters;
  COMMANDS.monsterMove(g, tr, { mid: b.id, d: -1 });
  assert.equal(tr.monsters[0].id, b.id, 'reordered');
  tr.cd = {}; tr.upgrades[0] = 0;
  g.inputs.set(tr.id, { ax: tr.x + 50, ay: tr.y, pressed: { f: true } }); tr.human = true; g.update(1 / 30);
  const out = g.mobs.find((m) => m.alive && m.isMonster && m.ownerId === tr.id);
  assert.equal(out?.monId, b.id, 'the first in the lineup goes out');
  // the team is full: summoning again doesn't recall any more (R does)
  tr.cd = {}; g.inputs.set(tr.id, { ax: tr.x + 50, ay: tr.y, pressed: { f: true } }); g.update(1 / 30);
  assert.ok(out.alive);
  tr.cd = {}; g.inputs.set(tr.id, { ax: tr.x + 50, ay: tr.y, pressed: { r: true } }); g.update(1 / 30);
  assert.ok(!out.alive && !b.out, 'recalled');
  // its kills level it up; points go into its tree
  const lvl = b.lvl;
  for (let k = 0; k < 14; k++) { const e = g.spawnMob(ti, tr.x + 200, tr.y, { wild: true }); damage(g, e, 9999, { owner: { team: 'crew', isMonster: true, ownerId: tr.id, monId: b.id } }); }
  assert.ok(b.lvl > lvl && b.sp >= 2, `level ${b.lvl}, ${b.sp} points (needs ${monNeed(lvl)})`);
  COMMANDS.monsterUp(g, tr, { mid: b.id, stat: 'hp' });
  assert.equal(b.tree.hp, 1);
  tr.xp = 1000; const sp = b.sp;
  COMMANDS.monsterTrain(g, tr, { mid: b.id });
  assert.equal(b.sp, sp + 1, 'trained by hand with the trainer\'s XP');
  void a;
});

test('better capture cubes from ports catch healthier monsters', () => {
  const g = start(13); const tr = trainerOf(g); tr.monsters = [];
  const ti = g.roster.findIndex((x) => x.creature);
  const throwAt = (hpFrac) => { const m = g.spawnMob(ti, tr.x + 30, tr.y, { wild: true }); m.hp = m.maxHp * hpFrac; m.stunT = 5; g.projs.push({ kind: 'cube', x: m.x, y: m.y, vx: 40, vy: 0, team: 'crew', owner: tr, life: 0.5, r: 6, t: 0 }); g.update(1 / 30); return !m.alive; };
  assert.equal(throwAt(0.55), false);
  g.startPort('port'); tr.wallet = 2000;
  COMMANDS.buyCube(g, tr, { grade: 1 }); COMMANDS.buyCube(g, tr, { grade: 2 });
  assert.equal(tr.cube, 2);
  g.phase = 'descent';
  assert.ok(CUBES[2].thr > 0);
  assert.equal(throwAt(0.5), true);
});

test('raids: from layer 3 the fork offers ships out of our league, rated by difficulty, and they pay far more', () => {
  const g = start(14); g.level = 6;
  const nodes = g.makeRoute();
  const raids = nodes.filter((n) => n.type === 'raid');
  assert.ok(raids.length >= 1 && raids.every((n) => n.diff >= 1 && n.diff <= 5 && /★/.test(n.name)));
  const plain = start(14); plain.level = 6; plain.startEncounter('ship');
  const easy = plain.enemyShips[0].hullMax;
  g.arrive({ ...raids[0], diff: 3 });
  const es = g.enemyShips[0];
  assert.equal(es.raid, 3);
  assert.ok(es.hullMax > easy * 1.5, `${easy} -> ${es.hullMax}`);
  assert.ok(es.layout.vault && es.guns.length >= 3);
});

test('the pilot can ram a dig-ship crossing the tunnel: it sticks on our drill and it is a raid', () => {
  const g = toDescent(start(15)); g.level = 5;
  const d = g.descent;
  d.obstacles.push({ kind: 'ship', x: d.steer.x, y: d.steer.y, z: 0.01, r: 0.5, vx: 0, vy: 0, spin: 0 });
  g.update(1 / 30);
  assert.equal(g.phase, 'encounter');
  const es = g.enemyShips[0];
  assert.ok(es.rammed && es.raid);
  for (let i = 0; i < 30 * 3 && !es.docked; i++) g.update(1 / 30);
  assert.ok(es.docked, 'it docks right away');
  assert.equal(es.bubble, 0, 'our drill went straight through its bubble');
  assert.ok(g.resume, 'and the descent picks up again afterwards');
  void TILE;
});
