// Sixteenth round: recorded voices, sneaky enemy chameleons and agents, allies that stay, critters,
// the -4444km birthday, Keen the room master, reactor cores (and the fling), tougher deep ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { HOARDER } from '../shared/sim/data.js';
import { damage, nearestHostile, melee } from '../shared/sim/combat.js';
import { readTime } from '../shared/sim/util.js';
import { ventsFor, officerTick } from '../shared/sim/officers.js';
import { removableRooms } from '../shared/sim/roommaster.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const toDescent = (g) => { for (let i = 0; i < 30 * 20 && g.phase !== 'descent'; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); } return g; };
const officer = (g, es, cls) => { const ti = g.roster.findIndex((x) => x.officer === cls); const r = g.rooms[es.rooms[0]]; return g.spawnMob(ti, r.station.x, r.station.y + 30, { esId: es.id, markable: false }); };

test("the pilot's recordings are in, every file matches a line, and the manifest says which is which", () => {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'client/assets/voice/manifest.json'), 'utf8'));
  const csv = fs.readFileSync(path.join(ROOT, 'voice/voice-lines.csv'), 'utf8');
  const pilot = Object.entries(man.lines).filter(([, L]) => L.voice === 'pilot');
  assert.ok(pilot.length >= 41, 'the 41 pilot recordings are in');
  for (const [id, L] of Object.entries(man.lines)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'client', L.url)), `${L.url} is there`);
    assert.ok(csv.includes(`"${id}"`), `${id} is a line in the transcript`);
  }
});

test("their chameleon crawls through the vents and comes out behind one of us, cloaked", () => {
  const g = start(6); g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  ventsFor(g, es);
  assert.ok(g.objs.some((o) => o.kind === 'vent' && o.owner === 'us') && g.objs.some((o) => o.kind === 'vent' && o.owner === 'them'), 'vents on both ships');
  const m = officer(g, es, 'chameleon'); m.ventT = 0; m.target = null;
  g.drainFx();
  assert.ok(officerTick(g, m, 1 / 30, m.speed));
  assert.ok(m.cloaked && m.stalk != null, 'out of a vent, cloaked, stalking someone');
  assert.ok(g.drainFx().some((e) => e.t === 'vent'));
  const c = g.crew.find((x) => x.id === m.stalk);
  assert.notEqual(nearestHostile(g, c, 'crew', 9999)?.id, m.id, "we can't see it coming");
});

test("their agent wears one of our uniforms: we don't shoot it, it sabotages a station, a hit gives it away", () => {
  const g = start(7); g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  for (const x of g.mobs) if (x.team === 'enemy') x.alive = false;
  const m = officer(g, es, 'agent'); m.disguiseT = 0;
  officerTick(g, m, 1 / 30, m.speed);
  assert.ok(m.disguised && g.crew.some((c) => c.cls === m.disguised.cls), 'dressed as one of us');
  assert.equal(nearestHostile(g, g.player, 'crew', 99999), null, 'nobody targets it');
  const r = g.rooms.find((x) => x.owner === 'us' && x.type === 'bridge'); m.x = r.station.x; m.y = r.station.y + 20;
  const hp = r.sys.hp; officerTick(g, m, 1 / 30, m.speed);
  assert.ok(r.sys.hp < hp && !m.disguised, 'blew up the station and dropped the act');
  const m2 = officer(g, es, 'agent'); m2.disguiseT = 0; officerTick(g, m2, 1 / 30, m2.speed);
  damage(g, m2, 5, { team: 'crew' });
  assert.ok(!m2.disguised, 'a hit gives it away');
});

test("an ally that docks before the enemy waits for them instead of leaving", () => {
  const g = start(8); g.level = 8; g.startEncounter('ship');
  const enemy = g.enemyShips[0]; enemy.approachT = 30;
  const es = g.planEnemyShip({ ...g.enemyShips[0].layout, ally: true, name: 'The Backup', rooms: g.enemyShips[0].layout.rooms }, 'ship', 0.1);
  assert.ok(es, 'the ally has somewhere to dock');
  es.friendly = true;
  for (let i = 0; i < 30 * 4; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, { choice: 'no' }); }
  assert.ok(es.docked && !es.done, 'still here, waiting for the fight');
});

test("Joe's stash gold turns up somewhere real (no stray glow), the Ship-Eater doubled, text stays up longer", () => {
  const g = start(9); g.drainFx();
  g.gotGold(null, 2);
  const e = g.drainFx().find((x) => x.t === 'gold');
  assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
  assert.equal(HOARDER.hp, 6000); assert.equal(HOARDER.dmgMul, 6.8);
  assert.ok(readTime('Hi') >= 3); assert.ok(readTime('x'.repeat(140)) > readTime('x'.repeat(40)) + 5);
});

test("the chameleon's backstab kills outright, armour or not", () => {
  const g = start(10, { playerClass: 'chameleon' }); g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  const c = g.player, m = officer(g, es, 'guard'); m.armor = 0.6; m.hp = m.maxHp = 900;
  m.facing = 0; c.x = m.x - 20; c.y = m.y; c.facing = 0;   // (right behind it)
  melee(g, c, { kind: 'melee', dmg: 18, range: 34, arc: 1.2, backstab: true }, 0, 'crew');
  assert.equal(m.alive, false);
});

test('critters: rabbits bounce, koalas cling, lizards blow up', () => {
  for (const [id, check] of [['rabbit', (g, ms) => ms.some((m) => m.roll)], ['koala', (g, ms) => ms.some((m) => m.cling) || ms.some((m) => m.goal)], ['lizard', (g, ms, fx) => fx.some((e) => e.t === 'boom')]]) {
    const g = toDescent(start(11)); g.player.human = false;
    const ti = g.roster.findIndex((x) => x.event === id), r = g.rooms.find((x) => x.owner === 'us' && x.type === 'quarters') || g.rooms[0];
    const ms = [0, 1, 2].map((k) => g.spawnMob(ti, (r.x0 + 3 + k) * 32, (r.y0 + 3) * 32, { markable: false, wild: true }));
    const fx = [];
    for (let i = 0; i < 30 * 12; i++) { g.update(1 / 30); fx.push(...g.drainFx()); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); }
    assert.ok(check(g, ms, fx), id);
  }
});

test('-4444km: the birthday, once, with a party ship, cake and gold', () => {
  const g = toDescent(start(9));
  const L = (g.bdayKm - 4) / g.kmPerLevel; g.level = Math.floor(L) + 1; g.descent.progress = L - Math.floor(L); g.eventAt = null;
  const fx = [];
  for (let i = 0; i < 30 * 40; i++) { g.update(1 / 30); g.eventAt = null; fx.push(...g.drainFx()); if (g.storyOpen) COMMANDS.storyOk(g, g.player, { choice: 'no' }); if (g.enemyShips.some((s) => s.birthday && s.docked)) break; }
  const es = g.enemyShips.find((s) => s.birthday);
  assert.equal(fx.filter((e) => e.t === 'birthday').length, 1);
  assert.ok(es?.docked && es.name === 'The Birthday Bash');
  assert.ok(g.ship.goldBars > 0 && g.objs.some((o) => o.kind === 'partyfood' && o.sub === 'cake'));
});

test('Keen is the room master: a full ship makes room for a new arrival (a bot Keen decides himself)', () => {
  for (const human of [false, true]) {
    const g = start(4); const keen = g.addCrew('guard'); keen.human = human;
    for (;;) { const s = g.freeSlots('corridor'); if (!s.length) break; g.ourRooms.push({ type: 'corridor', sx: s[0].sx, sy: s[0].sy }); }
    g.layoutShip();
    const n = g.crew.length; g.level = 30; g.recruit(1);
    if (human) {
      assert.ok(g.roomAsk, 'Keen gets asked');
      assert.ok(removableRooms(g).every((i) => g.ourRooms[i].type !== 'bridge'), "the bridge isn't on the list");
      COMMANDS.roomSwap(g, keen, { room: removableRooms(g).find((i) => g.ourRooms[i].type === 'corridor') });
    }
    assert.equal(g.crew.length, n + 1, human ? 'they sign on once Keen picks' : 'a bot Keen just decides');
    assert.equal(g.roomAsk ?? null, null);
  }
});

test('power cores: untouchable while the ship holds, critical once it is destroyed, then the countdown and the fling', () => {
  for (const low of [false, true]) {
    const g = start(12); g.level = 8; g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
    const core = g.mobs.find((m) => m.reactorFor === es.id);
    assert.ok(core && core.invuln);
    damage(g, core, 1e6, { team: 'crew' }); assert.ok(core.alive, "can't touch it while the hull is up");
    es.hull = 0; g.update(1 / 30);
    assert.ok(es.crippled && core.overload && es.coreT > 0, 'destroyed: the core goes critical on its own');
    const c = g.player; c.x = core.x + 40; c.y = core.y; c.hp = low ? c.maxHp * 0.3 : c.maxHp;
    for (const m of g.mobs) if (m.team === 'enemy') m.alive = false; es.crewLeft = 0;
    assert.ok(es.coreT >= 10 && es.coreT <= 30, 'a 10-30s countdown');
    let flung = false;
    for (let i = 0; i < 30 * 40 && !(flung && !c.fling); i++) { g.update(1 / 30); if (c.fling) flung = true; if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); }
    assert.ok(flung, 'flung back home');
    if (low) assert.ok(!c.alive && c.bones, 'under half health: burning bones');
    else assert.ok(c.alive && Math.abs(c.hp - c.maxHp / 2) < 2 && c.burnT > 0, 'half health, on fire');
    assert.ok(g.rooms[g.grid.room[Math.floor(c.y / 32) * g.W + Math.floor(c.x / 32)]]?.owner === 'us', 'landed in one of our rooms');
    assert.ok(g.objs.some((o) => o.kind === 'chunk') || g.pickups.some((p) => p.kind === 'chunk'), 'bits of the ship flew off');
  }
});

test('deep ships put up a fight: bubbles stacked toward 30, thicker hulls, double and triple walls', () => {
  const shallow = start(3); shallow.level = 10; shallow.startEncounter('ship');
  const deep = start(3); deep.level = 36; deep.startEncounter('ship');
  const a = shallow.enemyShips[0], b = deep.enemyShips[0];
  assert.ok(b.bubbleMax >= 20 && b.bubbleMax <= 30, `deep bubbles: ${b.bubbleMax}`);
  assert.equal(a.armor, 1); assert.equal(b.armor, 3);
  assert.ok(b.hullMax > a.hullMax * 1.5);
});
