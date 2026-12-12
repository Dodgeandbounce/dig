// Themed ships (the old games), display rooms and flags, the longer run, and the Urchid aboard every ship.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game } from '../shared/sim/game.js';
import { LEVELS } from '../shared/sim/data.js';
import { tierFor } from '../shared/sim/roster.js';
import { THEMES } from '../shared/sim/themes.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every themed crew member has its sprite shipped, and the manifest knows its frames', () => {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'client/assets/themes/manifest.json'), 'utf8'));
  for (const T of THEMES) {
    assert.ok(man.themes[T.id], `${T.id} is in the manifest`);
    for (const m of T.mobs) {
      const S = man.themes[T.id].mobs[m.id];
      assert.ok(S, `${T.id}/${m.id} has frames`);
      assert.ok(fs.existsSync(path.join(ROOT, 'client', S.url)), `${S.url} exists`);
      assert.ok(S.crop[2] > 0 && S.crop[3] > 0);
    }
    for (const list of Object.values(man.themes[T.id].sfx)) for (const u of list) assert.ok(fs.existsSync(path.join(ROOT, 'client', u)), `${u} exists`);
    if (man.themes[T.id].music) assert.ok(fs.existsSync(path.join(ROOT, 'client', man.themes[T.id].music)));
  }
  assert.ok(man.pool.length >= 5, 'there are songs to hand out to the games that never had any');
});

test('the Urchid is aboard every ship from the start (a bot unless you play it)', () => {
  for (const cls of ['pilot', 'engineer']) {
    const g = new Game({ seed: 3, playerClass: cls });
    const u = g.crew.find((c) => c.cls === 'urchid');
    assert.ok(u, `the urchid is aboard when you start as the ${cls}`);
    assert.equal(u.human, false);
    assert.ok(g.rooms.some((r) => r.owner === 'us' && r.type === 'lounge'), 'with its lounge');
    assert.equal(g.storyMode, false);
  }
  const g = new Game({ seed: 3, playerClass: 'urchid' });
  assert.equal(g.crew.filter((c) => c.cls === 'urchid').length, 1);
  assert.equal(g.player.cls, 'urchid');
});

test('the run is longer, and the depth tiers stretch to fit it', () => {
  assert.equal(LEVELS, 36);
  assert.equal(tierFor(1, 'main'), 0);
  assert.equal(tierFor(LEVELS, 'main'), 4);
  // each tier lasts about as many levels as before, scaled up
  const firstDeep = Array.from({ length: LEVELS }, (_, k) => k + 1).find((l) => tierFor(l, 'main') === 4);
  assert.ok(firstDeep > 28 && firstDeep < LEVELS, `tier 4 starts near the end (level ${firstDeep})`);
});

test('every enemy dig-ship has a display room, and every one flies a flag', () => {
  const g = new Game({ seed: 11 });
  for (let k = 0; k < 40; k++) {
    g.level = 1 + (k % LEVELS);
    g.startEncounter('ship');
    for (const es of g.enemyShips) {
      assert.ok(es.layout.rooms.some((r) => r.type === 'display'), `${es.name} has a display room`);
      assert.ok(es.flag && es.flag.colors?.length === 3, `${es.name} has a flag`);
    }
  }
});

test('a themed ship docks with its game\'s crew, its flag, and its flag pays out when torn down', () => {
  const g = new Game({ seed: 5 });
  g.level = 20;   // (tier 2: well below the surface)
  const ch = g.rng.chance; g.rng.chance = () => true;
  try { g.startEncounter('ship'); } finally { g.rng.chance = ch; }
  if (g.storyOpen?.kind === 'hail') g.command(g.player, { t: 'storyOk', choice: 'no' });   // (an ally hailing us: not this time)
  const es = g.enemyShips.find((s) => s.theme);
  assert.ok(es, 'a themed ship is on its way');
  assert.equal(es.flag.theme, es.theme);
  assert.ok(THEMES.find((t) => t.id === es.theme).ships.includes(es.name));
  for (let k = 0; k < 30 * 20 && !es.docked; k++) g.update(1 / 30);
  assert.ok(es.docked, 'it docked');
  for (let k = 0; k < 30 * 12; k++) g.update(1 / 30);
  const boarders = g.mobs.filter((m) => m.esId === es.id && m.team === 'enemy' && !m.officer && m.reactorFor == null);   // (the reactor core isn't crew)
  assert.ok(boarders.length > 0, 'it sent boarders');
  assert.ok(boarders.every((m) => m.theme === es.theme), 'every boarder is one of that game\'s crew');
  // they scale with the depth like everyone else
  const ty = g.roster[boarders[0].type];
  assert.ok(boarders[0].maxHp > ty.hp * 1.4, 'deeper down they are tougher than their surface stats');
  // tear down the flag: scrap for us, and it only pays once
  const disp = es.rooms.map((i) => g.rooms[i]).find((r) => r.type === 'display');
  const scrap = g.ship.scrap;
  disp.sys.hp = 0; g.onSystemDestroyed(disp); g.onSystemDestroyed(disp);
  assert.ok(disp.flagDown);
  assert.equal(g.ship.scrap, scrap + 8 + g.tier * 6);
});

test('half the ships are themed, and the run works through the games we have not met yet first', () => {
  const g = new Game({ seed: 21 });
  let themed = 0, total = 0;
  for (let k = 0; k < 60; k++) {
    g.level = 1 + (k % 12);
    g.startEncounter('ship');
    for (const es of g.enemyShips) { total++; if (es.theme) themed++; }
  }
  assert.ok(themed / total > 0.3 && themed / total < 0.7, `about half are themed (${themed}/${total})`);
  assert.equal(new Set(g.themesSeen).size, g.themesSeen.length, 'no game is repeated before they have all been seen');
});

test('missiles go for the systems that matter, not the flag room', async () => {
  const { pickMissileTarget } = await import('../shared/sim/ai.js');
  const g = new Game({ seed: 8 });
  g.level = 4;
  g.startEncounter('ship');
  const es = g.enemyShips[0];
  for (let k = 0; k < 30 * 20 && !es.docked; k++) g.update(1 / 30);
  const target = g.rooms[pickMissileTarget(g)];
  assert.ok(target && ['weapons', 'shield', 'bridge', 'engine', 'quarters'].includes(target.type), `targets ${target?.type}`);
});
