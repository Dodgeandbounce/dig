// Eighteenth round: lighter netcode (field-by-field deltas), loot (inventories, chests, rarities, mythic
// parts, thieves who take it home), the farmer's own farm, class updates, gear, ship research, power cores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { encodeState, packState, unpackState } from '../shared/sim/netcode.js';
import { damage, killMob, downCrew, updateProjectiles } from '../shared/sim/combat.js';
import { speedFactor } from '../shared/sim/pilot.js';
import { makeWeapon, makePart, giveItem, chestItems, itemMul, INV_MAX } from '../shared/sim/items.js';
import { farmPlots } from '../shared/sim/farm.js';
import { TELEPORT_ROOMS } from '../shared/sim/gear.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; g.bday = true; return g; };
const boarder = (g, x, y) => { const ti = g.roster.findIndex((t) => !t.creature && !t.event && !t.officer && !t.hoarder && !t.boss); return g.spawnMob(ti, x, y, { markable: false }); };
const run = (g, s) => { for (let i = 0; i < s * 30; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); } };

test('frames go field by field and rebuild exactly; a missing base asks for a full frame', () => {
  const g = start(11); g.level = 12; g.startEncounter('ship'); for (const es of g.enemyShips) es.approachT = 0.1;
  const last = new Map(), cache = new Map();
  let full = 0, sent = 0;
  for (let i = 0; i < 30 * 20; i++) {
    g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {});
    if (i % 3) continue;
    const truth = JSON.stringify(encodeState(g));
    const st = encodeState(g); const keep = packState(st, last);
    const wire = JSON.stringify({ s: st, keep }); full += truth.length; sent += wire.length;
    const w = JSON.parse(wire); const got = unpackState(w.s, w.keep, cache);
    const a = JSON.parse(truth); for (const k of Object.keys(a)) assert.equal(JSON.stringify(got[k]), JSON.stringify(a[k]), `${k} rebuilt`);
  }
  assert.ok(sent < full * 0.4, `much smaller (${Math.round(sent / full * 100)}%)`);
  const st = encodeState(g); packState(st, last);
  unpackState(JSON.parse(JSON.stringify(st)), [], new Map());   // (a fresh client that never had the first frame)
  const fresh = new Map(); unpackState(JSON.parse(JSON.stringify(st)), [], fresh);
  assert.ok(fresh.stale, 'it knows it missed something');
});

test('the transponder note waits for everyone; the urchid can dash; the birthday is a player\'s, somewhere random', () => {
  const g = start(3); const b = g.crew.find((c) => c !== g.player); b.human = true;
  g.story({ title: 'note', lines: ['1234'], kind: 'note', readAll: true });
  COMMANDS.storyOk(g, g.player, {}); assert.ok(g.storyOpen, 'still open for the other player');
  COMMANDS.storyOk(g, b, {}); assert.ok(!g.storyOpen);
  const u = g.crew.find((c) => c.cls === 'urchid') || g.addCrew('urchid');
  g.inputs.set(u.id, { shift: true, mx: 1, my: 0 }); u.human = true; g.update(1 / 30);
  assert.ok(u.dashT > 0 || u.stam < 100, 'the urchid dashed');
  const h = new Game({ seed: 9, playerName: 'Ada' });
  assert.ok(h.bdayKm >= 300 && h.bdayKm < 4800);
});

test('the engineer overcharges a healthy engine (speed and health), and it wears off', () => {
  const g = start(4); const e = g.crew.find((c) => c.cls === 'engineer') || g.addCrew('engineer');
  const eng = g.rooms.find((r) => r.owner === 'us' && r.type === 'engine');
  const before = speedFactor(g);
  e.x = eng.station.x; e.y = eng.station.y + 30; e.facing = -Math.PI / 2;
  for (let k = 0; k < 10; k++) { e.cd.rmb = 0; COMMANDS.helm && 0; g.update(1 / 30); const inp = { rmb: true, pressed: { rmb: true } }; e.human = true; g.inputs.set(e.id, inp); g.update(1 / 30); }
  assert.ok(eng.boost > 0 && eng.sys.extra > 0, 'overcharged');
  assert.ok(speedFactor(g) > before, 'faster');
  const b0 = eng.boost; g.inputs.set(e.id, {}); run(g, 20);
  assert.ok(eng.boost < b0, 'wearing off');
});

test('the jorbal in a bubble takes nothing and sends shots back; the dog mauls through a line of them', () => {
  const g = start(6); const j = g.addCrew('jorbal');
  const rr = g.rooms.find((r) => r.owner === 'us' && r.type === 'quarters') || g.rooms[0]; j.x = rr.station.x; j.y = rr.station.y + 40;
  j.riding = { x: j.x, y: j.y }; const hp = j.hp;
  assert.equal(damage(g, j, 50, { team: 'enemy' }), 0); assert.equal(j.hp, hp);
  const m = boarder(g, j.x + 60, j.y);
  for (const c of g.crew) if (c !== j) { c.x = 64; c.y = 64; }   // (nobody else in the line of fire)
  g.projs.push({ id: 999, kind: 'bullet', x: j.x + 30, y: j.y, vx: -400, vy: 0, dmg: 5, team: 'enemy', owner: m, life: 2, r: 4, t: 0 });
  g.drainFx();
  for (let k = 0; k < 8; k++) updateProjectiles(g, 1 / 30);
  assert.ok(g.drainFx().some((e) => e.text === 'boing!') && m.hp < m.maxHp, 'bounced back and hit the shooter');
  const d = g.addCrew('dog'); d.x = 300 * 32 / 32; const r = g.rooms.find((x) => x.owner === 'us' && x.type === 'quarters') || g.rooms[0];
  j.x = 64; j.y = 64; j.riding = null; m.alive = false;
  d.x = rr.station.x - 30; d.y = rr.station.y + 50; d.facing = 0;
  const foes = [[45, 0], [80, 45], [20, 60]].map(([dx, dy]) => boarder(g, d.x + dx, d.y + dy));
  for (const f of foes) { f.hp = f.maxHp = 5000; f.speed = 0; }
  d.human = true; d.cd.q = 0; const aim = { ax: foes[0].x, ay: foes[0].y }; g.inputs.set(d.id, { ...aim, pressed: { q: true } }); g.update(1 / 30); g.inputs.set(d.id, aim);
  for (let k = 0; k < 20; k++) g.update(1 / 30);
  assert.ok(foes.filter((f) => f.hp < 5000).length >= 3, 'bit all three');
});

test("an agent's mark only dies to the agent (and laughs at everyone else)", () => {
  const g = start(7); const a = g.addCrew('agent');
  const m = boarder(g, g.player.x + 40, g.player.y); m.marked = true;
  g.drainFx(); damage(g, m, 1e6, { owner: g.player, team: 'crew' });
  assert.ok(m.alive && m.hp >= 1, 'still standing');
  assert.ok(g.drainFx().some((e) => e.t === 'say' && /agent/.test(e.text)));
  damage(g, m, 1e6, { owner: a, team: 'crew' }); assert.ok(!m.alive);
});

test('ship research levels: the hull gets stronger', () => {
  const g = start(8); const s = g.ship; s.scrap = 999;
  if (!g.ourRooms.some((r) => r.type === 'lab')) { const f = g.freeSlotNear('lab'); g.ourRooms.push({ type: 'lab', sx: f.sx, sy: f.sy }); g.layoutShip(); }
  const h0 = s.hullMax;
  const sci = g.crew.find((c) => c.cls === 'scientist') || g.addCrew('scientist');
  COMMANDS.research(g, sci, { lab: 'hull' }, s); assert.ok(s.researching?.lab);
  s.researching.progress = 1e9; g.researchTick(sci, 1 / 30);
  assert.equal(s.lab.hull, 1); assert.ok(s.hullMax > h0);
});

test('gear: the cleaning kart drives to a dirty room; the teleport network once the ship is big', () => {
  const g = start(9); const j = g.crew.find((c) => c.cls === 'mrclean') || g.addCrew('mrclean');
  j.gear = { kart: 1 };
  const room = g.rooms.filter((r) => r.owner === 'us' && r.type !== 'corridor').pop();
  g.objs.push({ id: 4242, kind: 'mess', amt: 3, x: room.station.x + 20, y: room.station.y + 30 });
  COMMANDS.kart(g, j, { room: g.rooms.indexOf(room) });
  assert.ok(j.kart);
  for (let i = 0; i < 12 * 30 && j.kart; i++) g.update(1 / 30);   // (until it hops off: a bot janitor wanders off again after)
  assert.ok(!j.kart && Math.hypot(j.x - (room.station.x + 20), j.y - (room.station.y + 30)) < 80, 'zoomed there and hopped off');
  for (;;) { const f = g.freeSlots('corridor'); if (!f.length || g.ourRooms.length >= TELEPORT_ROOMS) break; g.ourRooms.push({ type: 'storage', sx: f[0].sx, sy: f[0].sy }); }
  g.layoutShip(); g.setPhase('port'); g.port = { upgrades: true, recruits: [] }; g.player.wallet = 9999;
  COMMANDS.buyTeleports(g, g.player, {}, g.ship);
  const pads = g.objs.filter((o) => o.kind === 'telepad');
  assert.ok(pads.length >= 3, `pads: ${pads.length}`);
  g.player.x = pads[0].x; g.player.y = pads[0].y;
  COMMANDS.teleport(g, g.player, { from: pads[0].id, to: pads[2].id });
  assert.ok(Math.hypot(g.player.x - pads[2].x, g.player.y - pads[2].y) < 10);
});

test('loot: weapons hit harder with their element, six parts make a mythic, you drop your pack when you go down', () => {
  const g = start(10); const c = g.player;
  const w = makeWeapon(g, { cls: c.cls, r: 6 }); giveItem(g, c, w);
  COMMANDS.equip(g, c, { item: w.id }); assert.equal(c.equip, w);
  const m = boarder(g, c.x + 40, c.y); m.hp = m.maxHp = 1e6;
  const hit = damage(g, m, 10, { owner: c, team: 'crew' });
  assert.ok(Math.abs(hit - 10 * itemMul(w)) < 0.01, 'more damage');
  g.drainFx();
  for (let n = 1; n <= 6; n++) giveItem(g, c, makePart(c.cls, n));
  assert.ok(c.inv.some((x) => x.mythic), 'the mythic assembled');
  assert.ok(g.drainFx().some((e) => e.t === 'mythic'), 'and everybody heard about it');
  const n = c.inv.length; downCrew(g, c);
  assert.equal(c.inv.length, 0); assert.ok(g.pickups.filter((p) => p.kind === 'item').length >= n, 'dropped on the floor');
});

test('chests: yours is yours, the vault is everyone\'s; a looter takes the best of it home, and once they have enough their ship blasts off', () => {
  const g = start(12); g.level = 6; g.ensureRoomFor('guard'); g.layoutShip();
  const mine = g.objs.find((o) => o.kind === 'chest' && o.locker === g.player.id);
  const other = g.crew.find((c) => c !== g.player);
  assert.ok(mine, 'a personal chest');
  mine.x = g.player.x; mine.y = g.player.y; other.x = mine.x; other.y = mine.y;
  chestItems(g, mine).push(makeWeapon(g, {}));
  COMMANDS.chestTake(g, other, { chest: mine.id, item: chestItems(g, mine)[0].id });
  assert.equal(chestItems(g, mine).length, 1, "someone else can't open it");
  g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  assert.ok(g.objs.some((o) => o.kind === 'chest' && o.esId === es.id), 'their ship has chests too');
  const vault = g.objs.find((o) => o.kind === 'chest' && o.vault === 0);
  chestItems(g, vault).push(makeWeapon(g, { r: 1 }), makeWeapon(g, { r: 7 }));
  const thief = boarder(g, vault.x + 10, vault.y); thief.looter = true; thief.target = null;
  for (const o of g.mobs) if (o !== thief && o.team === 'enemy' && !o.officer) o.alive = false;   // (their officers stay home: the pilot flies)
  for (const c of g.crew) { c.x = es.dock ? g.rooms[es.dock.room].station.x : c.x; c.y = es.dock ? g.rooms[es.dock.room].station.y : c.y; }   // (nobody guarding the vault)
  for (let i = 0; i < 10 && !thief.carry?.length; i++) g.update(1 / 30);
  assert.ok(thief.carry?.length, 'grabbed something');
  assert.equal(thief.carry[0].r, 7, 'the best thing first');
  es.lootGot = es.lootWant;
  for (let i = 0; i < 30 * 20 && !es.gone; i++) g.update(1 / 30);
  assert.ok(es.lootRun && (es.fled || es.gone), 'their ship ran off with it');
});

test("the farmer works the plots by hand, keeps the crops, sells them at their market, and sends them round", () => {
  const g = start(13); const f = g.crew.find((c) => c.cls === 'farmer') || g.addCrew('farmer'); g.ensureRoomFor('farmer'); g.layoutShip();
  f.human = true; f.seed = 'carrot'; g.ship.farm.dirt = 5;
  const q = farmPlots(g)[0]; assert.ok(q, 'plots on the farm floor');
  COMMANDS.plant(g, f, { plot: q.k, plant: 'carrot' }, g.ship); assert.equal(q.p.plant, 'carrot');
  q.p.stage = 3; COMMANDS.harvest(g, f, { plot: q.k }, g.ship);
  assert.ok(f.cropBag?.length && f.cropBag[0].plant === 'carrot', 'in the farmer\'s bag');
  const to = g.player === f ? g.crew.find((c) => c !== f) : g.player;
  COMMANDS.sendCrops(g, f, { i: 0, to: to.id });
  const box = [...(to.inv || []), ...chestItems(g, g.objs.find((o) => o.kind === 'chest' && o.locker === to.id) || { items: [] })].find((x) => x.kind === 'crop');
  assert.ok(box, 'sent to them');
  g.ship.farm.plots[1].stage = 3; COMMANDS.harvest(g, f, { plot: 1 }, g.ship);
  g.setPhase('port'); const w = f.wallet; COMMANDS.sellCrop(g, f, { all: true });
  assert.ok(f.wallet > w && !f.cropBag.length, "sold at the Farmers' Market");
});

test('every ship has a power core: untouchable, and it goes critical when the ship is destroyed', () => {
  const g = start(14); g.level = 5; g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  const core = g.mobs.find((m) => m.reactorFor === es.id);
  assert.ok(core && core.coreKind && core.coreH > core.coreW, 'a huge one');
  damage(g, core, 1e9, { owner: g.player, team: 'crew' }); assert.ok(core.alive);
  es.hull = 0; g.update(1 / 30);
  assert.ok(core.overload && es.coreT > 0, 'critical, counting down');
});

test('staying to loot: rarely a ship comes, and the pilot gets a warning and time to leave first', () => {
  const g = start(15); g.startAftermath?.(true); g.setPhase('aftermath'); g.phaseT = 400; g.drainFx();
  let warned = false;
  for (let i = 0; i < 30 * 200 && !warned; i++) { g.update(1 / 30); warned = g.threatT > 0; }
  assert.ok(warned, 'a warning came');
  assert.equal(g.phase, 'aftermath', 'not attacked yet');
  assert.ok(g.drainFx().some((e) => e.t === 'threat'));
});
