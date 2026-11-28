// Sixth feedback round: the engineer's right-click repair, the health tree, the tutorials, and the
// lobby a ship waits in before it launches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim/game.js';
import { CLASSES, CLASS_ORDER, HEALTH_TREE, HEALTH_UP_MAX, xpCost } from '../shared/sim/data.js';
import { damage } from '../shared/sim/combat.js';
import { fixKey } from '../shared/sim/classes.js';
import { tutorialSteps } from '../shared/sim/tutorial.js';
import { World } from '../server/world.js';

const live = (seed = 7) => { const g = new Game({ seed }); g.phaseT = 99; g.update(1 / 30); return g; };

test('the engineer repairs with the right mouse button, so the keys stay free to dodge', () => {
  assert.equal(CLASSES.engineer.abilities.rmb, 'wrenchhit');
  assert.equal(CLASSES.engineer.abilities.r, undefined);
  assert.equal(fixKey({ cls: 'engineer' }), 'r', 'R is still the plain hold-to-repair everyone has');
  const g = live(6);
  const c = g.crew.find((x) => x.cls === 'engineer');
  c.human = true;
  const r = g.rooms.find((x) => x.owner === 'us' && x.type === 'engine');
  r.sys.hp = 10;
  c.x = r.station.x; c.y = r.station.y + 30;
  // walking sideways the whole time, right-click held, aimed at the console
  for (let i = 0; i < 60; i++) { g.setInput(c.id, { mx: i % 20 < 10 ? 1 : -1, my: 0, ax: r.station.x, ay: r.station.y, rmb: true, pressed: {} }); g.update(1 / 30); }
  assert.ok(r.sys.hp > 20, `the engine got whacked back into shape while moving (${r.sys.hp})`);
});

test('the health tree: Vitality, then Thick Skin and Second Wind, paid with XP on their own ladder', () => {
  const g = live(9);
  const c = g.crew.find((x) => x.cls === 'pilot');
  c.human = true; c.xp = 5000;
  const hp0 = c.maxHp, classCost = xpCost(c.upgrades[0]);
  g.command(c, { t: 'healthUpgrade', node: 1 });
  assert.equal(c.tough[1], 0, 'Thick Skin is locked until Vitality 2');
  g.command(c, { t: 'healthUpgrade', node: 0 }); g.command(c, { t: 'healthUpgrade', node: 0 });
  assert.equal(c.tough[0], 2);
  assert.ok(c.maxHp > hp0 * 1.2, `Vitality adds health (${hp0} -> ${c.maxHp})`);
  assert.equal(xpCost(c.upgrades[0]), classCost, 'health stars never make class stars dearer');
  g.command(c, { t: 'healthUpgrade', node: 1 });
  assert.equal(c.tough[1], 1, 'Thick Skin opens at Vitality 2');
  g.command(c, { t: 'healthUpgrade', node: 2 });
  assert.equal(c.tough[2], 0, 'Second Wind waits for Vitality 4');
  // Thick Skin: less damage
  const other = g.crew.find((x) => x.cls === 'engineer');
  const a = damage(g, other, 20, {}), b = damage(g, c, 20, {});
  assert.ok(b < a, `thick skin takes less (${b} vs ${a})`);
  // Second Wind: mends out of the fight
  g.command(c, { t: 'healthUpgrade', node: 0 }); g.command(c, { t: 'healthUpgrade', node: 0 }); g.command(c, { t: 'healthUpgrade', node: 2 });
  assert.equal(c.tough[2], 1);
  c.hp = c.maxHp * 0.5; c.lastHurtAt = g.time - 10;
  const before = c.hp;
  for (let i = 0; i < 60; i++) { g.setInput(c.id, { mx: 0, my: 0, ax: c.x + 1, ay: c.y, pressed: {} }); g.update(1 / 30); }
  assert.ok(c.hp > before, 'mends after a few seconds out of the fight');
  // capped
  c.tough[0] = HEALTH_UP_MAX; g.command(c, { t: 'healthUpgrade', node: 0 });
  assert.equal(c.tough[0], HEALTH_UP_MAX);
  assert.equal(HEALTH_TREE.length, 3);
});

test('bots put some of their stars into the health tree too', () => {
  const g = new Game({ seed: 2 });
  g.level = 20;
  const c = g.addCrew('guard');
  assert.ok(c.tough.reduce((a, b) => a + b, 0) > 0, `a late joiner bot has health stars (${c.tough})`);
  assert.ok(c.upgrades.reduce((a, b) => a + b, 0) > c.tough.reduce((a, b) => a + b, 0), 'but mostly class stars');
});

test('a tutorial for every class: the basics, every ability, its post, a fight; and it can be finished', () => {
  for (const cls of CLASS_ORDER) {
    const steps = tutorialSteps(cls);
    for (const key of Object.keys(CLASSES[cls].abilities)) assert.ok(steps.some((s) => s.id === `ab-${key}`), `${cls} learns its ${key}`);
    assert.ok(tutorialSteps(cls, true).length < steps.length, 'the basics can be skipped once done');
    const g = new Game({ seed: 4, tutorial: cls });
    assert.equal(g.phase, 'tutorial');
    assert.equal(g.player.cls, cls);
    assert.ok(g.crew.every((c) => c === g.player || c.tutIdle), 'the rest of the crew stands by');
    for (let guard = 0; guard < 40 && !g.tutorial.done; guard++) { for (let k = 0; k < 5; k++) g.update(1 / 30); g.command(g.player, { t: 'tutorialSkip' }); }
    assert.ok(g.tutorial.done, `${cls} tutorial finishes`);
    assert.equal(g.phase, 'tutorial', 'and the ship never started digging');
  }
});

test('tutorial steps notice what you actually do', () => {
  const g = new Game({ seed: 5, tutorial: 'engineer' });
  const me = g.player;
  const run = (inp, s = 0.5) => { for (let i = 0; i < s * 30; i++) { g.setInput(me.id, { mx: 0, my: 0, ax: me.x + 50, ay: me.y, pressed: {}, ...inp }); inp.pressed = {}; g.update(1 / 30); } };
  for (const [mx, my] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (g.tutorial.step >= 1) break; run({ mx, my }, 2.5); }
  assert.ok(g.tutorial.step >= 1, 'walking passes the first step');
  run({ shift: true, mx: 1, pressed: { } }, 0.2);
  // (dash is on Shift: the crew code dashes on a fresh press)
  for (let i = 0; i < 10 && g.tutorial.step < 2; i++) { run({ shift: false }, 0.1); run({ shift: true, mx: -1 }, 0.1); }
  assert.ok(g.tutorial.step >= 2, 'dashing passes the second');
});

test('a ship\'s lobby: distinct classes, ready up, the host launches, everyone plays what they picked', () => {
  const w = World.create({ name: 'Wait', hostId: 'h', hostName: 'Host', maxPlayers: 4, lobby: true }, { speed: 1, rng: () => 0.3 });
  w.board('h', 'Host'); w.board('p2', 'Two'); w.board('p3', 'Three');
  assert.equal(w.run.status, 'lobby');
  assert.equal(w.canTick, false, 'nothing ticks in the lobby');
  const view = w.snapshot().lobby.players;
  assert.equal(new Set(view.map((p) => p.cls)).size, 3, 'everyone starts on a different class');
  assert.ok(w.lobbyPick('p2', view.find((p) => p.id === 'h').cls).error, 'no doubling up');
  assert.ok(w.lobbyPick('p2', 'vaelift').ok);
  assert.ok(w.lobbyPick('p3', 'urchid').ok);
  assert.ok(w.launch('h').error, 'not everyone is ready');
  for (const p of ['h', 'p2', 'p3']) w.lobbyReady(p, true);
  assert.ok(w.launch('p2').error, 'only the host launches');
  assert.ok(w.launch('h').ok);
  assert.equal(w.run.status, 'active');
  assert.equal(w.crewOf('p2').cls, 'vaelift');
  assert.equal(w.crewOf('p3').cls, 'urchid');
  assert.ok(w.game.rooms.some((r) => r.owner === 'us' && r.type === CLASSES.vaelift.room), 'the vaelift brought its room');
  assert.ok(w.command('h', { t: 'seal', on: true }).ok);
  // restart: back to the lobby, everyone picks again
  w.restartRun();
  assert.equal(w.run.status, 'lobby');
  assert.ok(w.command('h', { t: 'seal' }).error, 'no commands before launch');
  assert.ok(w.snapshot().lobby.players.every((p) => !p.ready));
});
