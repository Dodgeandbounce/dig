// Tenth feedback round: a hidden distance to the core, ship guns you can see (and their rarities, targets
// and specialities), gold bars and the thieves who want them, plasma shields, the janitor's spotless-ship
// blessing, the chef's market, crew-room power racks, stolen flags, swimming at the island, harder hoses,
// lobbed grenades, a "rested" moment in bed, and ship passwords.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Game, COMMANDS, goldRaid, enemyTarget } from '../shared/sim/game.js';
import { LEVELS, MIN_KM, SHIP_GUNS, GUN_RARITY, rollGun, goldBarValue, BLESSING, RECIPES, T, TILE, POWER_SYS, powerMax } from '../shared/sim/data.js';
import { makeRng } from '../shared/sim/rng.js';
import { ourMounts, theirMounts } from '../shared/sim/turrets.js';
import { crewSpeed } from '../shared/sim/classes.js';
import { createGameServer } from '../server/game-server.js';
import * as combat from '../shared/sim/combat.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); return g; };
const fxOf = (g, t) => g.drainFx().filter((e) => e.t === t);

test('the core is at least 6,000 km down, and every run it is somewhere different', () => {
  const goals = new Set(), lasts = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const g = new Game({ seed });
    assert.ok(g.goalKm >= MIN_KM, `${g.goalKm} km`);
    assert.ok(g.lastLevel >= LEVELS);
    assert.ok(Math.abs(g.kmPerLevel * g.lastLevel - g.goalKm) < 1);
    goals.add(g.goalKm); lasts.add(g.lastLevel);
  }
  assert.ok(goals.size > 6 && lasts.size > 1, 'it varies');
  // the core is waiting at the last stop, whichever one that is
  const g = start(3); g.level = g.lastLevel;
  assert.ok(g.makeRoute().some((n) => n.boss));
});

test('ship guns: lots of plain ones, now and then a rare one; turrets sit on the hulls and go dark with the weapons bay', () => {
  const rng = makeRng(9), n = {};
  for (let k = 0; k < 4000; k++) { const r = SHIP_GUNS[rollGun(rng, 0)].rarity; n[r] = (n[r] || 0) + 1; }
  assert.ok(n.common > n.uncommon && n.uncommon > n.rare && n.rare > (n.epic || 0) && (n.epic || 0) > (n.legendary || 0), JSON.stringify(n));
  assert.ok(Object.keys(SHIP_GUNS).length >= 14 && Object.values(SHIP_GUNS).every((G) => GUN_RARITY[G.rarity] && G.look));
  const g = start();
  g.ship.guns.push({ id: 'pea', t: 0 }, { id: 'tesla', t: 0 });
  let m = ourMounts(g);
  assert.equal(m.length, 3);
  assert.ok(m.every((x) => x.on) && m.some((x) => x.up) && m.some((x) => !x.up), 'on both hulls');
  g.rooms.find((r) => r.owner === 'us' && r.type === 'weapons').sys.hp = 0;
  m = ourMounts(g);
  assert.ok(m.every((x) => !x.on) && !m.m.on, 'dark without the weapons bay');
  g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  const tm = theirMounts(g, es);
  assert.equal(tm.length, 1 + es.guns.length);
  // every turret is bolted onto real hull (never floating in the dirt), whatever shape the ship is
  for (let seed = 1; seed <= 25; seed++) {
    const h = start(seed); h.level = 20; h.ship.guns.push({ id: 'pea', t: 0 }, { id: 'tesla', t: 0 }, { id: 'rail', t: 0 });
    h.startEncounter('ship');
    for (const e of h.enemyShips) h.dockShip(e);
    const onHull = (m) => h.grid.get(Math.floor(m.x / TILE), Math.floor(m.y / TILE)) !== T.VOID;
    const all = [...ourMounts(h), ourMounts(h).m, ...h.enemyShips.flatMap((e) => { const l = theirMounts(h, e); return [...l, l.m]; })].filter(Boolean);
    assert.ok(all.length && all.every(onHull), `seed ${seed}: a turret off the hull`);
  }
});

test('their gunners go for our weapons, bubbles and bridge first (in their own order), then anywhere', () => {
  const g = start();
  g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  const first = enemyTarget(g, es);
  assert.ok(['weapons', 'shield', 'bridge'].includes(first.type));
  assert.equal(enemyTarget(g, es), first, 'it keeps at it');
  for (const t of ['weapons', 'shield', 'bridge']) for (const r of g.rooms) if (r.owner === 'us' && r.type === t) r.sys.hp = 0;
  const next = enemyTarget(g, es);
  assert.ok(!['weapons', 'shield', 'bridge'].includes(next.type), `then anything (${next.type})`);
  // a bubble buster always goes for the bubbles first
  const g2 = start(8); g2.startEncounter('ship'); const e2 = g2.enemyShips[0]; e2.spec = 'bubblebust'; g2.dockShip(e2);
  assert.equal(enemyTarget(g2, e2).type, 'shield');
});

test('deeper ships carry more bubbles; some specialise (fortresses, bubble busters, fire ships...)', () => {
  const specs = new Set(); let shallow = 0, deep = 0, fort = 0, forts = 0;
  for (let seed = 1; seed <= 40; seed++) {
    for (const level of [3, 30]) {
      const g = start(seed); g.level = level;
      g.startEncounter('ship');
      for (const es of g.enemyShips) {
        if (es.spec) specs.add(es.spec);
        if (es.spec === 'fortress') { fort += es.bubbleMax; forts++; }
        if (level === 3) shallow += es.bubbleMax; else deep += es.bubbleMax;
      }
    }
  }
  assert.ok(deep > shallow * 2, `${shallow} -> ${deep}`);
  assert.ok(specs.size >= 4, [...specs].join(','));
  assert.ok(forts && fort / forts >= 4, 'fortresses carry big bubbles');
});

test('gold bars: a chest of them in their vault, and every thief and hacker in the dirt comes for it behind a plasma shield', () => {
  const g = start(7); g.level = 14;
  // gold is worth 10 gems of the local kind
  assert.ok(goldBarValue(2) >= 10 * 5 - 1);
  const chest = { id: 1, kind: 'crate', gold: true, bars: 6, x: g.player.x, y: g.player.y, owner: 'them' };
  g.objs.push(chest); g.lootCrate(g.player, chest);
  assert.equal(g.ship.goldBars, 6);
  assert.ok(g.goldRaid);
  goldRaid(g);
  assert.ok(g.trader?.gold, 'a trader comes to buy it');
  const es = g.enemyShips[0];
  assert.ok(es.plasma > 0 && es.layout.boardTypes.length === 2, 'thieves and hackers, plasma shielded');
  const types = es.layout.boardTypes.map((i) => g.roster[i].thiefId).sort();
  assert.deepEqual(types, ['hacker', 'thief']);
  g.dockShip(es);
  const gen = g.mobs.find((m) => m.alive && m.plasmaFor === es.id);
  assert.ok(gen, 'its generator stands aboard');
  // our guns and missiles do nothing to it
  g.ship.guns[0].t = 99; const hull = es.hull;
  g.update(1 / 30);
  assert.equal(es.hull, hull, 'the plasma shield eats the shot');
  // smash the generator in person: the shield's down
  gen.hp = 1; g.drainFx();
  COMMANDS.trade(g, g.player, { what: 'sellGold' }, g.ship);
  assert.equal(g.ship.goldBars, 5, 'sold one bar to the trader');
  combat.damage(g, gen, 999, { owner: g.player, team: 'crew' });
  g.update(1 / 30);
  assert.equal(es.plasma, 0);
  assert.ok(fxOf(g, 'plasmadown').length || !gen.alive);
});

test('a thief carrying our gold drops it when it goes down', () => {
  const g = start(4); g.ship.goldBars = 4;
  const ti = g.roster.findIndex((x) => x.thiefId === 'thief');
  const m = g.spawnMob(ti, g.player.x + 60, g.player.y, {});
  m.carryGold = 2;
  combat.damage(g, m, 9999, { owner: g.player, team: 'crew' });
  const box = g.objs.find((o) => o.kind === 'crate' && o.gold);
  assert.ok(box && box.bars === 2);
});

test('the spotless ship: after it got filthy, clean every last bit and everyone gets +2 stars for 8 stops (then it can happen again)', () => {
  const g = start(6); g.drops = 1e9;   // (no feeders dropping fresh dirt in mid-test)
  const c = g.crew.find((x) => x.cls === 'engineer');
  const before = [...c.upgrades];
  const B = g.box;
  for (let k = 0; k < BLESSING.minMess + 2; k++) g.objs.push({ id: 7000 + k, kind: 'mess', sub: 'dirt', amt: 1, x: (B.x0 + 5 + k * 2) * TILE, y: (B.y0 + 5) * TILE });
  for (let i = 0; i < 40; i++) g.update(1 / 30);
  assert.ok(g.cleanPct < 1);
  g.objs = g.objs.filter((o) => o.kind !== 'mess');
  g.drainFx();
  for (let i = 0; i < 40; i++) g.update(1 / 30);
  assert.equal(g.blessing?.left, BLESSING.stops);
  assert.deepEqual(c.upgrades, before.map((u) => u + BLESSING.stars));
  // its stars don't count toward the price of the next real one
  c.xp = 1e6; const lvl0 = c.upgrades[0] - c.bless;
  COMMANDS.classUpgrade(g, c, { track: 0 });
  assert.equal(c.upgrades[0] - c.bless, lvl0 + 1);
  for (let k = 0; k < BLESSING.stops; k++) g.nextLevel();
  assert.ok(!(g.blessing?.left > 0));
  assert.equal(c.bless, 0);
  assert.equal(c.upgrades[0], before[0] + 1);
});

test("the chef's market: a cart of ingredients, an oven, and the baked recipes it unlocks", () => {
  const g = start(2);
  g.startPort('port');
  const me = g.player; me.wallet = 1000;
  COMMANDS.buyChefFood(g, me, { items: { flour: 2, honey: 1, egg: 1 } }, g.ship);
  assert.equal(g.ship.food.flour, 2);
  const cake = RECIPES.find((r) => r.id === 'honeycake');
  assert.equal(cake.gear, 'oven');
  g.addCrew('chef'); const chef = g.crew.find((c) => c.cls === 'chef');
  if (!g.rooms.some((r) => r.owner === 'us' && r.type === 'kitchen')) { g.ourRooms.push({ type: 'kitchen', ...g.freeSlots('kitchen')[0] }); g.layoutShip(); }
  g.ship.power.alloc.kitchen = 3;
  COMMANDS.cook(g, chef, { recipe: 'honeycake' }, g.ship);
  assert.ok(!chef.cooking, 'no oven yet');
  COMMANDS.buyGear(g, me, { id: 'oven' }, g.ship);
  assert.ok(g.ship.gear.oven);
  COMMANDS.cook(g, chef, { recipe: 'honeycake' }, g.ship);
  assert.equal(chef.cooking?.recipe, 'honeycake');
  COMMANDS.lockRecipe(g, chef, { id: 'steak' });
  assert.deepEqual(chef.locked, ['steak']);
});

test('crew-room power racks: they need their room, and Power Racks make them bigger', () => {
  const g = start();
  const s = g.ship;
  assert.ok(POWER_SYS.farm.room === 'farm' && POWER_SYS.armory.room === 'armory');
  s.power.alloc.farm = 2;
  assert.equal(g.pw('farm'), g.rooms.some((r) => r.owner === 'us' && r.type === 'farm') ? 2 : 0);
  const cells = s.power.cells;
  s.up.racks = 4; g.recalcShip();
  assert.equal(s.power.cells, cells + 4);
  assert.equal(powerMax(s, 'crew'), POWER_SYS.crew.max + 2);
  assert.equal(powerMax(s, 'engine'), POWER_SYS.engine.max);
});

test("tear down their display room and the flag is ours: it goes home with us", () => {
  const g = start(11);
  g.startEncounter('ship'); const es = g.enemyShips[0]; g.dockShip(es);
  const room = es.rooms.map((i) => g.rooms[i]).find((r) => r.type === 'display');
  room.sys.hp = 0; g.onSystemDestroyed(room);
  g.takeFlag(g.player, room);
  assert.equal(g.ship.flags.length, 1);
  assert.ok(room.flagTaken);
  g.takeFlag(g.player, room);
  assert.equal(g.ship.flags.length, 1, 'only once');
});

test('the island has warm shallows to swim in (slowly, giggling)', () => {
  const g = start(12); g.endGame();
  const i = g.grid.tiles.findIndex((t) => t === T.SEA);
  assert.ok(i > 0);
  const c = g.player;
  c.x = ((i % g.W) + 0.5) * TILE; c.y = (Math.floor(i / g.W) + 0.5) * TILE;
  const dry = crewSpeed(g, c, {});
  g.update(1 / 30);
  assert.ok(c.swimming);
  assert.ok(crewSpeed(g, c, {}) < dry);
});

test('the fire hose kicks hard, and less with a friend holding on; grenades are lobbed over walls; a full rest in bed says so', () => {
  const g = start(3);
  const room = g.rooms.find((r) => r.owner === 'us' && r.hose && r.type !== 'bridge');
  const a = g.player, b = g.crew.find((c) => c.cls === 'engineer');
  const run = (helper) => {
    a.x = room.hose.x; a.y = room.hose.y + 60; a.hose = null; b.hose = null; b.hoseHelp = null;
    COMMANDS.interact?.(g, a, {});
    a.hose = g.rooms.indexOf(room); a.hoseHelp = null;
    if (helper) { b.x = a.x; b.y = a.y + 20; b.hose = a.hose; b.hoseHelp = a.id; b.human = true; g.inputs.set(b.id, {}); }
    const x0 = a.x, y0 = a.y;
    g.inputs.set(a.id, { fire: true, ax: a.x, ay: a.y - 300, mx: 0, my: 0, pressed: {} });
    for (let i = 0; i < 15; i++) g.update(1 / 30);
    return Math.hypot(a.x - x0, a.y - y0);
  };
  a.human = true;
  const alone = run(false), together = run(true);
  assert.ok(alone > together * 1.5, `${alone.toFixed(1)} vs ${together.toFixed(1)}`);
  // grenades fly in an arc to where you aim
  g.inputs.set(a.id, {});
  a.cls = 'commando'; a.cd = {}; a.aim = { x: a.x + 200, y: a.y };
  g.projs.length = 0;
  // (the ability, through a key press)
  g.inputs.set(a.id, { ax: a.x + 200, ay: a.y, pressed: { q: true } });
  g.update(1 / 30);
  const lob = g.projs.find((p) => p.sub === 'grenade');
  assert.ok(lob && lob.kind === 'lob' && Math.abs(lob.tx - (a.x + 200)) < 30, 'lobbed to the aim point');
  // rested
  const c = g.crew.find((x) => x.cls === 'engineer');
  c.hp = c.maxHp - 5; c.resting = { x: c.x, y: c.y }; c.moving = false; g.drainFx();
  for (let i = 0; i < 30; i++) { c.x = c.resting.x; c.y = c.resting.y; g.update(1 / 30); }
  assert.ok(g.drainFx().some((e) => e.t === 'rested' && e.crew === c.id));
});

test('a hosted ship can have a password: strangers need it, crew walk straight back in', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'doigo-pw-'));
  const game = createGameServer({ dataDir, speed: 20, rng: () => 0.5 });
  const socks = [];
  t.after(async () => { for (const s of socks) s.close(); await game.close().catch(() => {}); });
  const port = await game.listen(0);
  const client = async (name) => {
    const ws = new WebSocket(`ws://localhost:${port}/ws`); socks.push(ws);
    const inbox = []; ws.onmessage = (e) => inbox.push(JSON.parse(e.data));
    await new Promise((r) => { ws.onopen = r; });
    const send = (m) => ws.send(JSON.stringify(m));
    const wait = async (pred) => { for (let k = 0; k < 150; k++) { const i = inbox.findIndex(pred); if (i >= 0) return inbox.splice(0, i + 1).at(-1); await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout'); };
    send({ t: 'hello', name });
    await wait((m) => m.t === 'welcome');
    return { send, wait, inbox };
  };
  const host = await client('Ada');
  host.send({ t: 'create', name: 'Locked Box', maxPlayers: 4, lobby: true, password: 'mole' });
  const w = await host.wait((m) => m.t === 'world');
  const guest = await client('Bo');
  const lob = await guest.wait((m) => m.t === 'lobby' && m.worlds.length);
  assert.equal(lob.worlds[0].locked, true);
  guest.send({ t: 'join', worldId: w.world.id });
  assert.equal((await guest.wait((m) => m.t === 'error')).code, 'password');
  guest.send({ t: 'join', worldId: w.world.id, password: 'nope' });
  assert.match((await guest.wait((m) => m.t === 'error')).message, /Wrong password/);
  guest.send({ t: 'join', worldId: w.world.id, password: 'mole' });
  await guest.wait((m) => m.t === 'world' && m.world.id === w.world.id);
  // once aboard, they're crew: no password next time
  guest.send({ t: 'leave' });
  await guest.wait((m) => m.t === 'lobby');
  guest.send({ t: 'join', worldId: w.world.id });
  await guest.wait((m) => m.t === 'world' && m.world.id === w.world.id);
});
