// Seventh feedback round: boulders the pilot hits land on the hull a moment later, and bots finish
// the repairs they start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../shared/sim/game.js';
import { T } from '../shared/sim/data.js';
import { descentTick } from '../shared/sim/pilot.js';

const step = (g, s) => { for (let i = 0; i < s * 30; i++) g.update(1 / 30); };

test('a boulder the pilot rams lands on the front of the hull a moment later, where it does its damage', () => {
  const g = new Game({ seed: 12 });
  g.phaseT = 99; g.update(1 / 30);
  assert.equal(g.phase, 'descent');
  const d = g.descent;
  const hull0 = g.ship.hull;
  // a boulder right in our face
  d.obstacles = [{ kind: 'boulder', x: d.steer.x, y: d.steer.y, z: 0.01, r: 0.42, vx: 0, vy: 0, spin: 0 }];
  d.spawnT = 99;
  g.drainFx();
  descentTick(g, 1 / 30, null);
  const fx = g.drainFx();
  const chunk = fx.find((e) => e.t === 'chunk');
  assert.ok(chunk, 'the client is told a chunk is on its way (and where)');
  assert.equal(g.ship.hull, hull0, 'nothing has hit us yet');
  assert.equal(d.incoming.length, 1);
  const { x, y } = d.incoming[0];
  assert.equal(g.grid.tiles[y * g.W + x], T.HULL, 'it is aimed at a hull tile');
  assert.ok(y >= g.box.y1 - 1 || x >= g.box.x1 - 1, 'on the side we are digging toward');
  // it lands after its delay
  for (let i = 0; i < 40; i++) { d.spawnT = 99; descentTick(g, 1 / 30, null); g.time += 1 / 30; }
  assert.ok(g.ship.hull < hull0, `the hull took the hit (${hull0} -> ${g.ship.hull})`);
  assert.equal(d.incoming.length, 0);
  assert.notEqual(g.grid.tiles[y * g.W + x], T.HULL, 'and the spot where it landed is cracked or holed');
});

test('a bot that starts a repair stays on it until it is done', () => {
  const g = new Game({ seed: 3 });
  g.phaseT = 99; g.update(1 / 30);
  // a quiet ship: a damaged room with nobody else to see to it
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'shield');
  // (a console at 90% is above every 'it needs fixing' line the bots used to have: it just sat there)
  room.sys.hp = Math.round(room.sys.max * 0.9);
  g.hazT = 1e9;   // (no hazards: just this one repair)
  step(g, 60);
  assert.equal(Math.round(room.sys.hp), room.sys.max, `fixed all the way up (${Math.round(room.sys.hp)}/${room.sys.max})`);
});

test('every browser file parses (the sim tests never load them, so a typo there would slip through)', async () => {
  const { readdirSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const { join } = await import('node:path');
  const files = ['client/main.js', 'client/net.js', ...readdirSync('client/game').filter((f) => f.endsWith('.js')).map((f) => join('client/game', f))];
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr}`);
  }
});
