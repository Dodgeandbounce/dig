// Ninth feedback round: votes are for players (and important story beats need everyone), real names
// on the crew, double doors everywhere, Repair Drones, and a docked ship's music taking over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS, MUSIC_TAKEOVER } from '../shared/sim/game.js';
import { BUYABLE_ROOMS, SHIP_UPGRADES, CLASSES } from '../shared/sim/data.js';

const start = (seed = 5) => { const g = new Game({ seed, playerName: 'Ada' }); g.phaseT = 99; g.update(1 / 30); return g; };
/** Two players aboard: the pilot (Ada) and the engineer (Bob). */
const two = (seed) => { const g = start(seed); const e = g.crew.find((c) => c.cls === 'engineer'); e.human = true; g.nameCrew(e, 'Bob'); return { g, a: g.player, b: e }; };

test("an important story beat waits for every player's vote, and the world runs once someone has voted", () => {
  const { g, a, b } = two();
  g.story({ title: 'A signal in the dirt', kind: 'distress', lines: ['...'], choices: [{ id: 'help', label: 'Help' }, { id: 'leave', label: 'Leave' }] });
  const t0 = g.time;
  g.update(1 / 30);
  assert.equal(g.time, t0, 'frozen until somebody votes');
  const bot = g.crew.find((c) => c.cls === 'urchid');
  g.command(bot.id, { t: 'storyOk', choice: 'help' });
  assert.ok(!g.storyOpen.votes?.[bot.id], 'bots get no vote');
  g.command(a.id, { t: 'storyOk', choice: 'leave' });
  assert.ok(g.storyOpen, 'still open: Bob has not voted');
  g.update(1 / 30);
  assert.ok(g.time > t0, 'the world runs while we wait (go defend the ship)');
  g.command(b.id, { t: 'storyOk', choice: 'leave' });
  assert.equal(g.storyOpen, null, 'everyone voted: it goes through');
});

test('a plain note is closed by anyone; a story vote nobody finishes closes on its own', () => {
  const { g, a, b } = two();
  g.story({ title: 'A note', kind: 'note', lines: ['hi'] });
  g.command(b.id, { t: 'storyOk' });
  assert.equal(g.storyOpen, null);
  g.story({ title: 'Do I go?', kind: 'choice', lines: ['...'], choices: [{ id: 'brother', label: 'Follow' }, { id: 'easy', label: 'Easy' }] });
  g.command(a.id, { t: 'storyOk', choice: 'easy' });
  for (let i = 0; i < 30 * 50 && g.storyOpen; i++) g.update(1 / 30);
  assert.equal(g.storyOpen, null, 'closed after the AFK timer');
  assert.equal(g.path, 'easy', "and the one vote cast won");
});

test('"Do I go?" is not a bot thing: bots never vote on the route, and every player has to', () => {
  const { g, a, b } = two();
  g.route = { nodes: g.makeRoute(), t: 0 }; g.setPhase('route');
  const bot = g.crew.find((c) => c.cls === 'urchid');
  const lvl = g.level;
  g.command(bot.id, { t: 'route', i: 0 });
  assert.equal(g.route.votes?.[bot.id], undefined);
  g.command(a.id, { t: 'route', i: 0 });
  for (let i = 0; i < 30 * 20; i++) g.update(1 / 30);
  assert.equal(g.phase, 'route', 'still waiting on Bob 20s later');
  g.command(b.id, { t: 'route', i: 0 });
  assert.notEqual(g.phase, 'route');
  assert.ok(g.level >= lvl);
});

test("a player's username is the name everyone sees; the bot goes back to its own name", () => {
  const { g, a, b } = two();
  assert.equal(a.name, 'Ada');
  assert.equal(b.name, 'Bob');
  COMMANDS.switchClass(g, b, { cls: 'urchid' });
  const u = g.crew.find((c) => c.cls === 'urchid');
  assert.equal(u.name, 'Bob', 'the name went with the player');
  assert.equal(b.name, CLASSES.engineer.def, 'the engineer bot is Angie again');
  assert.equal(b.player, null);
});

test('every doorway in our ship is a double door', () => {
  const g = start();
  const ours = g.doors.filter((d) => d.owner === 'us' && !d.blast);
  assert.ok(ours.length > 10);
  assert.deepEqual(ours.filter((d) => d.pair == null).map((d) => [d.x, d.y]), []);
});

test('the corridor is gone from the port, and Drill Bits became Repair Drones', () => {
  assert.ok(!BUYABLE_ROOMS.some((r) => r.type === 'corridor'));
  assert.ok(!SHIP_UPGRADES.drill);
  const g = start();
  g.ship.up.drones = 2; g.ship.hull = 100;
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'shield'); room.sys.hp = room.sys.max * 0.5;
  const sys0 = room.sys.hp;
  for (let i = 0; i < 30 * 10; i++) g.update(1 / 30);
  assert.ok(g.ship.hull >= 109, `the hull mended (${g.ship.hull.toFixed(1)})`);
  assert.ok(room.sys.hp > sys0, 'and so did the system');
});

test("now and then a docked ship's music takes over ours, until it's gone", () => {
  assert.ok(MUSIC_TAKEOVER > 0 && MUSIC_TAKEOVER < 1);
  let took = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const g = start(seed);
    g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
    if (g.musicShip == null) continue;
    took++;
    assert.ok(g.enemyShips.some((s) => s.id === g.musicShip));
    const loud = g.enemyShips.find((s) => s.id === g.musicShip);
    loud.destroyed = true; g.update(1 / 30);
    assert.equal(g.musicShip, null, 'quiet again once it is destroyed');
  }
  assert.ok(took > 0 && took < 12, `took over in ${took} of 12 dockings`);
});
