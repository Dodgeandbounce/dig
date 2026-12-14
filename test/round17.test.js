// Seventeenth round: the multiplayer vote picks what was voted for, burrowers warn you before they're in,
// Keen only tears out rooms on a full ship (and asks twice about the important ones, and moves anyone
// standing in them), the leak says E, only the missile tech sells weapons, and prediction walks
// through doors that will open for you.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS, sellsWeapons } from '../shared/sim/game.js';
import { TILE } from '../shared/sim/data.js';
import { queueDigIn, DIG_WARN } from '../shared/sim/digin.js';
import { removableRooms, shipFull, CRITICAL_ROOMS } from '../shared/sim/roommaster.js';
import { roomCenter } from '../shared/sim/grid.js';
import { roomAt } from '../shared/sim/combat.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const fill = (g) => { for (;;) { const s = g.freeSlots('corridor'); if (!s.length) break; g.ourRooms.push({ type: 'corridor', sx: s[0].sx, sy: s[0].sy }); } g.layoutShip(); };

test('the route vote goes where the players voted (crew ids are numbers, vote keys are strings)', () => {
  const g = start(3);
  const a = g.player, b = g.crew.find((c) => c !== a); b.human = true;
  g.route = { nodes: g.makeRoute(), t: 0 }; g.setPhase('route');
  for (const n of g.route.nodes) n.locked = false;
  const pick = g.route.nodes.length - 1;
  const arrived = [];
  g.arrive = (n) => arrived.push(n);
  COMMANDS.route(g, a, { i: pick });
  assert.equal(arrived.length, 0, 'waits for the other player');
  COMMANDS.route(g, b, { i: pick });
  assert.equal(arrived[0], g.route.nodes[pick], 'goes where both voted');
  assert.ok(!g.logs.some((l) => / \(0 of 0\)/.test(l.text)), 'no "0 of 0" tally');
});

test('switching bodies mid-vote takes your vote along', () => {
  const g = start(3);
  const a = g.player, b = g.crew.find((c) => c !== a && c.cls !== 'urchid'); b.human = true;
  g.route = { nodes: g.makeRoute(), t: 0 }; g.setPhase('route');
  for (const n of g.route.nodes) n.locked = false;
  const arrived = []; g.arrive = (n) => arrived.push(n);
  COMMANDS.route(g, a, { i: 1 });
  const other = g.crew.find((c) => !c.human && c.cls !== 'urchid' && c.cls !== a.cls) || g.addCrew('chef');
  COMMANDS.switchClass(g, a, { cls: other.cls });
  assert.equal(g.route.votes[other.id], 1, 'the vote moved with them');
  COMMANDS.route(g, b, { i: 1 });
  assert.equal(arrived[0], g.route.nodes[1]);
});

test('things digging in give a warning first (dirt above, grinding on a side panel, thumps below), then break in', () => {
  const g = start(8); g.drainFx();
  const sides = new Set();
  for (let k = 0; k < 20; k++) {
    const ti = g.roster.findIndex((x) => x.creature);
    const alive = () => g.mobs.filter((m) => m.alive && m.type === ti).length; const before = alive();   // (just these: a wild gem mite can wander in meanwhile)
    const d = queueDigIn(g, [{ type: ti, opts: { markable: false } }, { type: ti, opts: { markable: false } }], { msg: 'In by the {room}!' });
    sides.add(d.side);
    assert.equal(alive(), before, 'nobody in yet');
    const fx = g.drainFx();
    assert.ok(fx.some((e) => ['dirtfall', 'grind', 'thump'].includes(e.t)), 'a first sign straight away');
    let warned = 0;
    for (let i = 0; i < 30 * (DIG_WARN * 1.8 + 0.5); i++) { g.update(1 / 30); for (const e of g.drainFx()) if (['dirtfall', 'grind', 'thump'].includes(e.t)) warned++; else if (e.t === 'burstup' || e.t === 'panelburst' || e.t === 'burrow') warned += 100; }
    assert.ok(warned > 100 + 3, 'keeps warning, then breaks in');
    assert.equal(alive(), before + 2, 'two in');
    assert.equal(g.digIns.length, 0);
    for (const m of g.mobs) m.alive = false;
  }
  assert.ok(sides.size >= 2, `comes in from different sides (${[...sides]})`);
});

test("a nest isn't over while something's still digging in", () => {
  const g = start(9); g.level = 4; g.startEncounter('nest');
  g.nest.left = 1; g.nest.waveT = 0;
  g.update(1 / 30);
  assert.ok(g.digIns?.length, 'the last wave is on its way in');
  g.update(1 / 30);
  assert.equal(g.phase, 'encounter', 'not over yet');
});

test("Keen only tears rooms out once the ship is full, asks twice about the ones it leans on, and moves whoever's inside", () => {
  const g = start(4); const keen = g.addCrew('guard'); keen.human = true;
  g.setPhase('port');
  const i0 = removableRooms(g)[0];
  const n0 = g.ourRooms.length;
  assert.ok(!shipFull(g));
  COMMANDS.demolish(g, keen, { room: i0, sure: true });
  assert.equal(g.ourRooms.length, n0, 'not while there is still space');
  fill(g);
  assert.ok(shipFull(g));
  const crit = removableRooms(g).find((i) => CRITICAL_ROOMS[g.ourRooms[i].type]);
  if (crit != null) {
    const n = g.ourRooms.length;
    const res = COMMANDS.demolish(g, keen, { room: crit });
    assert.ok(res?.error && g.ourRooms.length === n, 'an important room needs "sure"');
  }
  // somebody standing in the room that goes ends up next door
  const i = removableRooms(g).find((k) => g.ourRooms[k].type === 'corridor');
  const old = g.ourRooms[i];
  const room = g.rooms.find((r) => r.owner === 'us' && r.sx === old.sx && r.sy === old.sy && r.type === old.type);
  const bob = g.crew.find((c) => c !== keen); const p = roomCenter(room); bob.x = p.x; bob.y = p.y;
  COMMANDS.demolish(g, keen, { room: i });
  assert.ok(roomAt(g, bob) >= 0 && g.grid.get(Math.floor(bob.x / TILE), Math.floor(bob.y / TILE)) === 1, 'standing on a floor in a real room');
});

test('only the missile tech sells missiles and guns', () => {
  const g = start(6);
  const other = g.player.cls === 'missiletech' ? g.crew.find((c) => c.cls !== 'missiletech') : g.player;
  let tech = g.crew.find((c) => c.cls === 'missiletech') || g.addCrew('missiletech');
  assert.ok(sellsWeapons(g, tech));
  assert.ok(!sellsWeapons(g, other));
  g.trader = { missileBuy: 30, missilePrice: 60, scrapBuy: 10 };
  g.ship.missiles = 3; const w = other.wallet;
  COMMANDS.trade(g, other, { what: 'sellMissile' }, g.ship);
  assert.equal(g.ship.missiles, 3); assert.equal(other.wallet, w);
  COMMANDS.trade(g, tech, { what: 'sellMissile' }, g.ship);
  assert.equal(g.ship.missiles, 2);
});
