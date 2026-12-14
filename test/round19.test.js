// Nineteenth round: our own main reactor (its own room, wired along the walls, only hurt once every other
// console is down), the enemy cores in rooms of their own, rammers, ships in the helm view that are really
// there, the pilot's door seal and the crew's vote, sand streaming in before they drop from above, chests
// off the fire hose, Sarge's tunnels and Angie's catapult, the docking march.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS, sealNeed } from '../shared/sim/game.js';
import { damageSystem } from '../shared/sim/combat.js';
import { coreExposed, OUR_CORE_T } from '../shared/sim/reactor.js';
import { breakThrough } from '../shared/sim/rammer.js';
import { queueDigIn, DIG_WARN } from '../shared/sim/digin.js';
import { tunnelTargets, catapultTargets, TUNNEL_COST } from '../shared/sim/siege.js';
import { TILE } from '../shared/sim/data.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; g.bday = true; return g; };
const run = (g, s) => { for (let i = 0; i < s * 30; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); } };
const docked = (g, seed) => { g.level = 6; g.startEncounter('ship'); for (const es of g.enemyShips) es.approachT = 0.05; g.update(1 / 30); g.update(1 / 30); return g.enemyShips.find((es) => es.docked); };

test('our ship has a main reactor in a room of its own, and nothing hurts it while another console runs', () => {
  const g = start(3);
  const core = g.rooms.find((r) => r.owner === 'us' && r.type === 'reactor');
  assert.ok(core && g.ship.core?.kind, 'a reactor room, with a core in it');
  const hp = core.sys.hp;
  damageSystem(g, core, 500);
  assert.equal(core.sys.hp, hp, 'shrugged off');
  assert.ok(!coreExposed(g, 'us'));
  for (const r of g.rooms) if (r.owner === 'us' && r.sys && r.type !== 'reactor') r.sys.hp = 0;
  assert.ok(coreExposed(g, 'us'), 'every other console down: exposed');
  damageSystem(g, core, core.sys.max + 10);
  assert.equal(core.sys.hp, 0);
  assert.equal(g.ship.coreT, OUR_CORE_T, 'it goes critical');
  // patched above a quarter: the countdown stops
  core.sys.hp = core.sys.max * 0.3; g.update(1 / 30);
  assert.equal(g.ship.coreT, null);
  // and left alone, the whole ship goes up
  core.sys.hp = 0; g.ship.coreT = 0.05; g.update(1 / 30); g.update(1 / 30);
  assert.equal(g.phase, 'gameover');
});

test('old ships get a reactor fitted, and Keen will never tear it out', async () => {
  const g = start(4);
  g.ourRooms = g.ourRooms.filter((r) => r.type !== 'reactor'); g.layoutShip();
  assert.ok(g.ourRooms.some((r) => r.type === 'reactor'));
  const { removableRooms } = await import('../shared/sim/roommaster.js');
  assert.ok(!removableRooms(g).some((i) => g.ourRooms[i].type === 'reactor'));
});

test('their core sits in a reactor room of its own and is only exposed once every console of theirs is down', () => {
  const g = start(6); const es = docked(g);
  const core = g.mobs.find((m) => m.id === es.reactor);
  assert.ok(core?.alive && core.invuln && core.seed);
  assert.equal(g.rooms[core.coreRoom].type, 'reactor');
  for (const ri of es.rooms) { const r = g.rooms[ri]; if (r.sys) r.sys.hp = 0; }
  run(g, 1);
  assert.ok(!core.invuln, 'exposed');
});

test('a rammer charges instead of docking; driving into it breaks through at half its hull', () => {
  const g = start(3); g.level = 6;
  g.startEncounter('ship', { rammer: true });
  const es = g.enemyShips[0];
  assert.ok(es.rammer);
  const pilot = g.crew.find((c) => c.cls === 'pilot'); pilot.human = true;
  es.approachT = 0.05; g.update(1 / 30); g.update(1 / 30);
  assert.ok(es.ramming && !es.docked, 'ramming, not docking');
  COMMANDS.ramStance(g, pilot, { mode: 'ram' });
  es.hull = es.hullMax * 0.52; g.ship.hull = g.ship.hullMax;
  for (let i = 0; i < 30 * 15 && !es.docked; i++) g.update(1 / 30);
  assert.ok(es.docked && es.rammed, 'we smashed through and it turned into a boarding fight');
});

test('steering away takes less than sitting there; whoever loses half their hull first gets broken into', () => {
  const hits = (mode) => {
    const g = start(3); g.level = 6; g.storyMode = false;
    g.startEncounter('ship', { rammer: true });
    const es = g.enemyShips[0]; const pilot = g.crew.find((c) => c.cls === 'pilot'); pilot.human = true;
    es.approachT = 0.05; g.update(1 / 30);
    g.ship.ramStance = mode; es.hull = es.hullMax = 1e6;
    let lost = 0;
    for (let k = 0; k < 8; k++) { es.ramT = 0; const h = g.ship.hull; g.update(1 / 30); lost += Math.max(0, h - g.ship.hull); g.ship.hull = g.ship.hullMax; es.ramLossUs = 0; }
    return lost;
  };
  assert.ok(hits('evade') < hits(null) * 0.6, 'steering clear saves the hull');
  const g = start(3); g.level = 6; g.startEncounter('ship', { rammer: true }); const es = g.enemyShips[0];
  es.approachT = 0.05; g.update(1 / 30);
  breakThrough(g, es, 'them');
  assert.ok(es.docked && es.rammedUs);
});

test('ships out in the dark of the helm view are really there: fly into one and you hit it', () => {
  const g = start(5); g.level = 4;
  assert.equal(g.phase, 'descent');
  const d = g.descent;
  d.obstacles.push({ kind: 'prowler', rammer: true, x: d.steer.x, y: d.steer.y, z: 0.01, zs: 0.55, r: 0.34, vx: 0, vy: 0 });
  for (let i = 0; i < 30 && g.phase === 'descent'; i++) { const o = d.obstacles.find((x) => x.kind === 'prowler'); if (o) { o.x = d.steer.x; o.y = d.steer.y; } g.update(1 / 30); }
  assert.equal(g.phase, 'encounter');
  assert.ok(g.enemyShips[0]?.rammer, 'a rammer: it comes round again');
});

test("sealing the doors is the pilot's call, the crew can vote it off, and sealed doors still let the crew by", () => {
  const g = start(7); const es = docked(g);
  assert.ok(es);
  const pilot = g.crew.find((c) => c.cls === 'pilot'); pilot.human = true;
  const eng = g.crew.find((c) => c.cls === 'engineer'); eng.human = true;
  COMMANDS.seal(g, eng, {});
  assert.ok(!g.doorsSealed, 'not the engineer');
  COMMANDS.seal(g, pilot, {});
  assert.ok(g.doorsSealed);
  // a sealed door opens for one of us standing at it, never for a boarder
  const d = g.doors.find((x) => x.owner === 'us' && !x.blast && x.sealed);
  for (const c of g.crew) { c.x = -9999; c.y = -9999; }
  g.mobs.forEach((m) => { m.alive = false; });
  eng.x = (d.x + 0.5) * TILE; eng.y = (d.y + 0.5) * TILE + 20;
  g.updateDoors(0.5);
  assert.ok(d.open > 0, 'opens for the crew');
  assert.ok(d.sealed, 'and stays sealed');
  // the vote: more than half the players aboard
  assert.equal(sealNeed(g), 2);
  COMMANDS.seal(g, eng, {});
  assert.ok(g.doorsSealed && g.sealVotes.length === 1);
  COMMANDS.unsealVote(g, pilot);
  assert.ok(!g.doorsSealed, 'outvoted');
});

test('from above, sand streams out of the ceiling for longer before they drop in', () => {
  const g = start(8);
  const ti = g.roster.findIndex((x) => x.creature);
  let top = null;
  for (let k = 0; k < 40 && !top; k++) { const d = queueDigIn(g, [{ type: ti }]); if (d.side === 'top') top = d; }
  assert.ok(top);
  assert.ok(top.max > DIG_WARN * 1.5, 'more warning from above');
});

test("a personal chest is never on top of its room's fire hose", () => {
  const g = start(4); g.addCrew('chef'); g.addCrew('commando'); g.addCrew('guard'); g.layoutShip();
  for (const o of g.objs.filter((x) => x.kind === 'chest' && x.owner === 'us')) {
    const r = g.rooms.find((q) => q.owner === 'us' && q.hose && o.x > q.x0 * TILE && o.x < (q.x0 + q.w) * TILE && o.y > q.y0 * TILE && o.y < (q.y0 + q.h) * TILE);
    if (r) assert.ok(Math.hypot(r.hose.x - o.x, r.hose.y - o.y) > TILE * 1.3, `${o.who}'s chest in the ${r.name}`);
  }
});

test("Sarge digs tunnels into their rooms with scrap; Angie's catapult throws crew into any room but the vault", () => {
  const g = start(3); const es = docked(g);
  const sarge = g.addCrew('commando'); g.ship.scrap = 500;
  const ts = tunnelTargets(g);
  assert.ok(ts.length);
  const n0 = es.tunnel.length;
  COMMANDS.digTunnel(g, sarge, { room: ts[0].room });
  assert.ok(es.tunnel.length > n0 && es.holes.length === 1 && g.ship.scrap === 500 - TUNNEL_COST);
  COMMANDS.digTunnel(g, sarge, { room: ts[ts.length - 1].room });
  assert.ok(es.holes.length >= 1);
  const angie = g.crew.find((c) => c.cls === 'engineer'); angie.gear = { catapult: 1 };
  const eng = g.rooms.find((r) => r.owner === 'us' && r.type === 'engine');
  COMMANDS.buildCatapult(g, angie, { room: g.rooms.indexOf(eng) });
  COMMANDS.buildCatapult(g, angie, { room: g.rooms.indexOf(eng) });
  assert.equal(g.ship.catapults.length, 1, 'one per engine room');
  const cat = g.objs.find((o) => o.kind === 'catapult');
  assert.ok(!catapultTargets(g).some((x) => g.rooms[x.room].type === 'vault'));
  angie.x = cat.x; angie.y = cat.y;
  const to = catapultTargets(g)[0].room;
  COMMANDS.catapult(g, angie, { cat: cat.id, room: to });
  assert.ok(angie.fling?.soft);
  run(g, 2);
  assert.ok(g.onEnemyShip(es, angie) && angie.hp === angie.maxHp, 'over there, on their feet');
  angie.x = cat.x; angie.y = cat.y;
  COMMANDS.catapult(g, angie, { cat: cat.id, room: to });
  assert.ok(!angie.fling, 'still winding up');
  // when the ship goes, so do the tunnels: the holes in our hull stay as breaches
  g.detachShip(es);
  assert.ok(es.holes.every((i) => g.grid.tiles[i] !== 0));
});

test('ships coming in to dock play the march', () => {
  const g = start(9); g.level = 6; g.drainFx();
  g.startEncounter('ship');
  assert.ok(g.drainFx().some((e) => e.t === 'dockmarch'));
});
