// Twelfth round: Joe's notes wait for every player, bots fix damaged hull, the pilot's new stars, the fork
// says where we're going, a bot pilot's calls go to the captain (the host), and the Urchid's roasting tours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { T, TILE_HP, CLASS_UPGRADES } from '../shared/sim/data.js';
import { URCHID_CLASS_LINES } from '../shared/sim/urchid-lines.js';
import { idx } from '../shared/sim/grid.js';

const start = (seed = 5) => { const g = new Game({ seed, playerName: 'Ada' }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const two = (seed) => { const g = start(seed); const e = g.crew.find((c) => c.cls === 'engineer'); e.human = true; g.nameCrew(e, 'Bob'); return { g, a: g.player, b: e }; };

test("Joe's notes wait until every player has read them; with no players, a bot closes them", () => {
  const { g, a, b } = two(3);
  g.maybeNote({ type: 'port' });
  if (!g.storyOpen) g.story({ title: 'A note from Joe', lines: ['hi'], kind: 'note', joe: true });
  assert.ok(g.storyOpen?.joe);
  const bot = g.crew.find((c) => c.cls === 'urchid');
  COMMANDS.storyOk(g, bot, {});
  assert.ok(g.storyOpen, 'bots do not get to close it');
  COMMANDS.storyOk(g, a, {});
  assert.ok(g.storyOpen, 'Bob has not read it yet');
  COMMANDS.storyOk(g, b, {});
  assert.equal(g.storyOpen, null);
  // nobody aboard: a bot can
  const solo = start(4); for (const c of solo.crew) c.human = false;
  solo.story({ title: 'A note from Joe', lines: ['hi'], kind: 'note', joe: true });
  COMMANDS.storyOk(solo, solo.crew[1], {});
  assert.equal(solo.storyOpen, null);
});

test('bots fix walls and hull that are damaged but still standing (the glowing ones)', () => {
  const g = start(6);
  for (const c of g.crew) c.human = false;
  const B = g.box;
  const hurt = [];
  for (let x = B.x0 + 4; x < B.x1 - 4 && hurt.length < 3; x += 6) { const i = idx(x, B.y1); if (g.grid.tiles[i] === T.HULL) { g.grid.hp[i] = TILE_HP[T.HULL] * 0.4; hurt.push(i); } }
  assert.equal(hurt.length, 3);
  for (let k = 0; k < 30 * 120 && hurt.some((i) => g.grid.hp[i] < TILE_HP[T.HULL]); k++) { g.update(1 / 30); if (g.phase === 'route') g.route.t = 0; }
  assert.ok(hurt.every((i) => g.grid.hp[i] >= TILE_HP[T.HULL]), `still damaged: ${hurt.map((i) => Math.round(g.grid.hp[i])).join(', ')}`);
});

test("the pilot's stars: Rally Leader makes rallying stronger, Trigger Finger shoots faster", () => {
  assert.deepEqual(CLASS_UPGRADES.pilot.map((u) => u[0]), ['Rally Leader', 'Trigger Finger', 'Blaster']);
  const g = start(7);
  const p = g.crew.find((c) => c.cls === 'pilot'), e = g.crew.find((c) => c.cls === 'engineer');
  e.x = p.x + 100; e.y = p.y;
  p.upgrades[0] = 4; p.cd = {};
  g.inputs.set(p.id, { ax: p.x, ay: p.y, pressed: { f: true } }); g.update(1 / 30);
  const buff = p.buffs.find((b) => b.tag === 'rally');
  assert.ok(buff && buff.dmg > 0 && buff.t > 6, 'stronger and longer');
  assert.ok(e.buffs?.some((b) => b.tag === 'rally'), 'reaches crew nearby too');
  p.human = true; p.buffs = []; p.cd = { fire: 0 }; p.upgrades[1] = 0;
  g.inputs.set(p.id, { ax: p.x + 200, ay: p.y, fire: true, pressed: {} }); g.update(1 / 30);
  const slow = p.cd.fire; p.cd = { fire: 0 }; p.upgrades[1] = 5;
  g.update(1 / 30);
  assert.ok(p.cd.fire < slow * 0.7, `${slow} -> ${p.cd.fire}`);
});

test('the fork says where we are going (port, raid with its stars...)', () => {
  const g = start(8); g.level = 6; g.drainFx();
  g.arrive({ type: 'raid', diff: 2, name: 'Raid ★★☆☆☆' });
  const e = g.drainFx().find((x) => x.t === 'arrive');
  assert.equal(e.node, 'raid'); assert.equal(e.diff, 2);
});

test('a bot pilot: the captain (the host) makes its calls, and bots never vote on the route', () => {
  const { g, a, b } = two(9);
  // make the pilot a bot: Ada plays the engineer, Bob the guard
  const pilot = g.crew.find((c) => c.cls === 'pilot'); pilot.human = false;
  g.captainId = b.id;
  assert.equal(g.skipper, b, 'the host is the captain');
  // route: bots can't vote, the captain's vote is the heavy one
  g.route = { nodes: g.makeRoute(), t: 0 }; g.setPhase('route');
  COMMANDS.route(g, pilot, { i: 0 });
  assert.equal(g.route.votes?.[pilot.id], undefined);
  // aftermath: only the captain undocks, and the bot pilot doesn't go on its own after a minute
  g.startEncounter('ship'); g.endEncounter(true);
  assert.equal(g.phase, 'aftermath');
  const r = COMMANDS.continue(g, a, {});
  assert.match(r?.error || '', /captain/);
  for (let k = 0; k < 30 * 36; k++) g.update(1 / 30);
  assert.equal(g.phase, 'aftermath', 'still waiting on the captain (a bot pilot used to go after 52s; now it waits much longer)');
  COMMANDS.continue(g, b, { force: true });
  assert.notEqual(g.phase, 'aftermath');
});

test('the Urchid gets up, follows someone around roasting their class, then goes back to its chair', () => {
  for (const [cls, lines] of Object.entries(URCHID_CLASS_LINES)) assert.equal(lines.length, 20, cls);
  const g = start(10);
  const u = g.crew.find((c) => c.cls === 'urchid'); u.human = false;
  const said = [];
  let followed = null, sat = false; const all = new Set();
  for (let k = 0; k < 30 * 120; k++) {
    g.update(1 / 30);
    if (g.phase === 'route') g.route.t = 0;
    if (g.storyOpen) COMMANDS.storyOk(g, g.player, {});
    for (const e of g.drainFx()) if (e.t === 'say' && e.id === u.id) said.push(e.text);
    const st = u.bot.ur;
    if (st?.mode === 'follow') { followed = g.crew.find((c) => c.id === st.target); all.add(followed); }
    if (followed && st?.mode === 'sit') sat = true;
  }
  assert.ok(followed, 'it picked somebody');
  const pool = [...all].flatMap((f) => URCHID_CLASS_LINES[f.cls].map((s) => s.replaceAll('{name}', f.name)));   // (whoever it followed: it may have just moved on to the next)
  assert.ok(said.some((s) => pool.includes(s)), 'and roasted their class');
  assert.ok(sat, 'then went back to its chair');
});
