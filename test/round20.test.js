// Twentieth round: selling loot (yours only, at ports, cities and traders), bots that loot, store and sell,
// mythics assembled from your own chest, the 15-second drop lock, shooting an exposed core, the crew
// quarters cap, Sarge's bigger makeshift guns, neutral ships that pick a side, rammers that shove, and
// stale ships leaving the lobby.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { makeWeapon, makePart, chestItems, INV_MAX, CHEST_MAX } from '../shared/sim/items.js';
import { sellable, sellRate, stashTarget, botStash, botLootChest, botSellTick, lockerOf, DROP_LOCK, buildVaultBox } from '../shared/sim/stash.js';
import { updatePickups, updateProjectiles, crewTarget } from '../shared/sim/combat.js';
import { ramForces, RAM_BREAK } from '../shared/sim/rammer.js';
import { neutralDecides } from '../shared/sim/party.js';
import { MAKESHIFT_UP, weaponOf } from '../shared/sim/classes.js';
import { lastBoarded, STALE_MS } from '../server/world.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; g.bday = true; return g; };
const docked = (g) => { g.level = 6; g.startEncounter('ship'); for (const es of g.enemyShips) es.approachT = 0.05; g.update(1 / 30); g.update(1 / 30); return g.enemyShips.find((es) => es.docked); };
const atPort = (g, kind = 'port') => { g.startPort(kind); while (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); };

test('you sell your own loot (pockets and your own chest) at a port, a Deep City or a trader, and nowhere else', () => {
  const g = start(3); const me = g.player;
  const a = makeWeapon(g, { r: 2 }), b = makeWeapon(g, { r: 5 }), p = makePart(me.cls, 1);
  me.inv = [a, p];
  chestItems(g, lockerOf(g, me)).push(b);
  assert.equal(sellRate(g), 0, 'not out in the dirt');
  assert.ok(COMMANDS.sellItem(g, me, { item: a.id })?.error);
  atPort(g);
  assert.ok(sellRate(g) > 0);
  assert.deepEqual(sellable(g, me).all.map((x) => x.id).sort(), [a.id, b.id, p.id].sort(), 'inventory and own chest');
  const w0 = me.wallet;
  COMMANDS.sellItem(g, me, { all: 'weapons' });
  assert.ok(me.wallet > w0, 'paid');
  assert.deepEqual(sellable(g, me).all.map((x) => x.id), [p.id], 'every weapon gone, the mythic part kept');
  // someone else's things never show up on your stall
  const other = g.crew.find((c) => c !== me && c.cls);
  other.inv = [makeWeapon(g, { r: 1 })];
  assert.ok(!sellable(g, me).all.some((x) => x.id === other.inv[0].id));
  // a fuel depot doesn't buy loot
  const g2 = start(4); atPort(g2, 'fuel'); assert.equal(sellRate(g2), 0);
});

test('drop something and you cannot pick it back up for 15 seconds (anyone else can)', () => {
  const g = start(5); const me = g.player;
  const w = makeWeapon(g, { r: 1 }); me.inv = [w];
  COMMANDS.dropItem(g, me, { item: w.id });
  const p = g.pickups.find((x) => x.item === w);
  p.z = 0; p.x = me.x; p.y = me.y;
  for (const c of g.crew) if (c !== me) c.alive = false;
  updatePickups(g, 1 / 30);
  assert.ok(!me.inv.includes(w), 'not straight back into your pockets');
  g.time += DROP_LOCK + 0.1; updatePickups(g, 1 / 30);
  assert.ok(me.inv.includes(w), 'after 15 seconds it is yours again');
});

test('bots empty a beaten ship\'s chests, carry it home, and build another vault chest when they run out', () => {
  const g = start(7);
  const bot = g.crew.find((c) => !c.human && c.cls === 'guard') || g.crew.find((c) => !c.human && c.cls && c.cls !== 'pilot');
  const chest = { id: 'x1', kind: 'chest', owner: 'them', x: bot.x, y: bot.y, items: [makeWeapon(g, { r: 4 }), makeWeapon(g, { r: 0 })] };
  g.objs.push(chest);
  bot.inv = []; bot.equip = null;
  assert.equal(botLootChest(g, bot, chest), 2);
  assert.equal(chest.items.length, 0);
  // no vault yet: it goes in their own chest
  bot.inv = [makeWeapon(g, { r: 3 })];
  if (!g.rooms.some((r) => r.owner === 'us' && r.type === 'vault')) {
    assert.equal(stashTarget(g, bot)?.o, lockerOf(g, bot), 'own chest');
    const slot = g.freeSlotNear('vault'); g.ourRooms.push({ type: 'vault', sx: slot.sx, sy: slot.sy }); g.layoutShip();
  }
  // the vault chests are full: the bot builds another one (scrap) and puts it there
  for (const o of g.objs) if (o.kind === 'chest' && o.vault != null) { const it = chestItems(g, o); while (it.length < CHEST_MAX) it.push(makeWeapon(g, { r: 0 })); }
  bot.inv = [makeWeapon(g, { r: 3 })];
  g.ship.scrap = 100;
  const boxes = g.objs.filter((o) => o.kind === 'chest' && o.vault != null).length;
  const goal = stashTarget(g, bot);
  assert.ok(goal.build, 'off to build a chest');
  botStash(g, bot, goal);
  assert.equal(g.objs.filter((o) => o.kind === 'chest' && o.vault != null).length, boxes + 1);
  assert.equal(bot.inv.length, 0, 'put away');
  // no room for more chests and no scrap: on the floor of their own room, commonest first
  g.ship.scrap = 0;
  const own = lockerOf(g, bot); if (own) { const it = chestItems(g, own); while (it.length < CHEST_MAX) it.push(makeWeapon(g, { r: 0 })); }
  for (const o of g.objs) if (o.kind === 'chest' && o.vault != null) { const it = chestItems(g, o); while (it.length < CHEST_MAX) it.push(makeWeapon(g, { r: 0 })); }
  bot.inv = [makeWeapon(g, { r: 6 }), makeWeapon(g, { r: 1 })];
  const g2 = stashTarget(g, bot);
  assert.ok(g2.floor, 'nowhere left but the floor');
  const before = g.pickups.length;
  botStash(g, bot, g2);
  const dropped = g.pickups.slice(before);
  assert.equal(dropped.length, 2);
  assert.ok(dropped[0].item.r < dropped[1].item.r, 'commonest first, rarest on top');
  assert.ok(dropped.every((p) => p.botSkip), 'and the bots leave them there');
});

test('bots keep mythic parts in their own chest until all six are there, then carry the mythic', () => {
  const g = start(9);
  const bot = g.crew.find((c) => !c.human && c.cls && lockerOf(g, c));
  const L = chestItems(g, lockerOf(g, bot));
  for (let n = 1; n <= 5; n++) L.push(makePart(bot.cls, n));
  bot.inv = [makePart(bot.cls, 6)];
  const goal = stashTarget(g, bot);
  assert.equal(goal.o, lockerOf(g, bot), 'parts go in their own chest');
  botStash(g, bot, goal);
  assert.ok(bot.equip?.mythic, 'assembled and in hand');
  assert.ok(!L.some((x) => x.kind === 'part'), 'the parts are used up');
});

test('at a port the bots sell what they do not need: Ridiculous and plainer', () => {
  const g = start(11);
  const bot = g.crew.find((c) => !c.human && c.cls);
  bot.equip = null;
  const junk = makeWeapon(g, { r: 3 }); junk.tags = ['nobody']; junk.base = 'jar';
  const good = makeWeapon(g, { r: 6 }); good.tags = ['nobody'];
  bot.inv = [junk, good];
  atPort(g);
  const w0 = bot.wallet;
  g.botSellT = 0; botSellTick(g, 1 / 30);
  assert.ok(!bot.inv.includes(junk) && bot.inv.includes(good), 'sold the junk, kept the Hair-Raising one');
  assert.ok(bot.wallet > w0);
});

test('an exposed core can be shot (and missiles into its room hit it); a covered one cannot', () => {
  const g = start(13); const es = docked(g);
  const core = g.mobs.find((m) => m.alive && m.reactorFor === es.id);
  assert.ok(core && core.invuln);
  assert.ok(!crewTarget(core), 'covered: our shots go past it');
  core.invuln = false;
  assert.ok(crewTarget(core), 'exposed: it is a target');
  const hp = core.hp;
  g.projs.push({ id: 'r1', kind: 'rocket', x: core.x - 40, y: core.y, vx: 400, vy: 0, dmg: 40, radius: 60, team: 'crew', owner: g.player, life: 1, r: 5, t: 0 });
  for (let i = 0; i < 10; i++) updateProjectiles(g, 1 / 30);
  assert.ok(core.hp < hp, 'a rocket hurts it');
});

test('the crew quarters: two at most', () => {
  const g = start(15); atPort(g);
  g.player.wallet = 1e6;
  const n = () => g.ourRooms.filter((r) => r.type === 'quarters').length;
  for (let k = 0; k < 4; k++) COMMANDS.buyRoom(g, g.player, { type: 'quarters' });
  assert.ok(n() <= 2, `${n()} quarters`);
});

test("Sarge's makeshift guns grow into cannons, miniguns and tanks", () => {
  const g = start(17);
  const me = g.player; me.cls = 'commando';
  g.ship.scrap = 1000;
  for (let k = 0; k < 3; k++) COMMANDS.upMakeshift(g, me, {}, g.ship);
  assert.equal(g.ship.makeshiftUp, 3);
  COMMANDS.craftGun(g, me, {}, g.ship);
  const p = g.pickups.find((x) => x.kind === 'gun');
  assert.equal(p.up, 3, 'a tank');
  const c = g.crew.find((x) => x.cls && x.cls !== 'urchid' && x !== me);
  p.z = 0; p.x = c.x; p.y = c.y; c.makeshift = null;
  updatePickups(g, 1 / 30);
  assert.equal(c.makeshift?.up, 3);
  assert.equal(weaponOf(c), MAKESHIFT_UP[3].w);
});

test('a neutral ship is neither: it helps (turns friendly) or betrays us (turns on us)', () => {
  const mk = (seed) => { const g = start(seed); g.level = 6; g.startEncounter('ship', { neutral: true }); for (const es of g.enemyShips) es.approachT = 0.05; for (let i = 0; i < 4; i++) g.update(1 / 30); return [g, g.enemyShips.find((es) => es.neutral)]; };
  let [g, es] = mk(21);
  assert.ok(es && es.friendly, 'neutral: not shooting at us (yet)');
  neutralDecides(g, es, true);
  assert.ok(es.friendly && !es.neutral && es.sided === 'us');
  [g, es] = mk(22);
  neutralDecides(g, es, false);
  assert.ok(!es.friendly && es.betrayed, 'betrayed: an enemy now');
  assert.ok(g.fightingShips.includes(es));
});

test('rammers shove: both hulls take it every crunch, the shove goes to whoever pushes harder, first to a quarter is broken into', () => {
  const g = start(3); g.level = 6; g.storyMode = false;
  g.startEncounter('ship', { rammer: true });
  const es = g.enemyShips[0]; const pilot = g.crew.find((c) => c.cls === 'pilot'); pilot.human = true;
  es.approachT = 0.05; g.update(1 / 30); g.update(1 / 30);
  assert.ok(es.ramming);
  g.ship.ramStance = 'ram';
  const F = ramForces(g, es, 'ram'), F2 = ramForces(g, es, 'hold');
  assert.ok(F.ours > F2.ours, 'driving into them pushes harder than holding on');
  const h0 = g.ship.hull, t0 = es.hull;
  es.ramT = 0; g.update(1 / 30);
  assert.ok(g.ship.hull < h0 && es.hull < t0, 'both hulls took it');
  // the crunch throws the crew about
  const c = g.crew.find((x) => x.alive && !x.atHelm);
  c.ky = 0; es.ramT = 0; g.update(1 / 30);
  assert.ok(Math.abs(c.ky || 0) > 20, 'shoved');
  for (let i = 0; i < 30 * 60 && !es.docked; i++) { g.ship.hull = Math.max(g.ship.hull, g.ship.hullMax * 0.5); g.update(1 / 30); }
  assert.ok(es.docked, 'broken into, one way or the other');
  assert.ok((es.ramLoss / es.hullMax) >= RAM_BREAK - 0.001 || (es.ramLossUs / g.ship.hullMax) >= RAM_BREAK - 0.001, 'at a quarter');
});

test('a ship nobody has boarded in 30 days is stale', () => {
  const now = Date.now();
  const w = { createdAt: now - 40 * 864e5, lastPlayedAt: now - 35 * 864e5, members: { a: { lastSeenAt: now - 31 * 864e5 } } };
  assert.ok(now - lastBoarded(w) > STALE_MS);
  w.members.b = { lastSeenAt: now - 2 * 864e5 };
  assert.ok(now - lastBoarded(w) < STALE_MS);
});
