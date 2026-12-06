// Fifteenth round: Joe's journal pages and wall writings with leads to follow, party ships, allies that
// hail us, and the hot vanity shop (account-wide looks, and the god tier on top).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, COMMANDS } from '../shared/sim/game.js';
import { JOE_PAGES, LEADS } from '../shared/sim/story.js';
import { PARTY_FOODS, eatPartyFood } from '../shared/sim/party.js';
import { interactTarget } from '../shared/sim/classes.js';
import { CLASS_UP_MAX, SECRET_UPGRADES, SECRET_MAX, CLASS_ORDER } from '../shared/sim/data.js';
import * as V from '../shared/vanity.js';
import { World } from '../server/world.js';

const start = (seed = 5, o = {}) => { const g = new Game({ seed, playerName: 'Ada', ...o }); g.phaseT = 99; g.update(1 / 30); g.hazT = 1e9; return g; };
const toDescent = (g) => { for (let i = 0; i < 30 * 20 && g.phase !== 'descent'; i++) { g.update(1 / 30); if (g.storyOpen) COMMANDS.storyOk(g, g.player, {}); } return g; };
const maxOut = (c) => { c.upgrades = c.upgrades.map(() => CLASS_UP_MAX); c.secret = Object.fromEntries((SECRET_UPGRADES[c.cls] || []).map((d) => [d.id, SECRET_MAX])); };

test("Joe's pages: journal pages and wall writings, each with a hook, and some point somewhere to follow", () => {
  assert.ok(JOE_PAGES.length >= 10);
  assert.ok(JOE_PAGES.some((p) => p.style === 'wall') && JOE_PAGES.some((p) => p.style === 'journal'));
  for (const p of JOE_PAGES) { assert.ok(p.text && p.hook, 'every page has text and a call for more'); if (p.lead) assert.ok(LEADS[p.lead]); }
  const g = start(7);
  g.noteIdx = 999; g.pageIdx = JOE_PAGES.findIndex((p) => p.lead); g.lastNoteLevel = -99;
  g.maybeNote({ type: 'port' });
  const s = g.storyOpen;
  assert.equal(s.kind, 'lead');
  assert.ok(['journal', 'wall'].includes(s.style));
  assert.ok(s.choices.some((c) => c.id === 'follow'));
  COMMANDS.storyOk(g, g.player, { choice: 'follow' });
  assert.equal(g.lead, JOE_PAGES[g.pageIdx - 1].lead, 'following it puts the lead on the map');
  g.makeRoute?.();
  if (g.route?.nodes) assert.equal(g.route.nodes[0].type, 'lead', 'it is a stop at the next fork');
});

test('following a lead pays off, and words scratched into the wall are there in the dirt to read', () => {
  const g = start(9);
  const before = g.ship.scrap;
  g.startLead('cache');
  assert.ok(g.ship.scrap > before && g.ship.goldBars > 0, "Joe's stash: scrap and gold");
  assert.equal(g.lead, null);
  g.scrawl('GO DEEPER, ZAP');
  const w = g.objs.filter((o) => o.kind === 'scrawl');
  assert.ok(w.length >= 1 && w.at(-1).text === 'GO DEEPER, ZAP');
  for (let k = 0; k < 6; k++) g.scrawl(`line ${k}`);
  assert.ok(g.objs.filter((o) => o.kind === 'scrawl').length <= 4, 'only the last few stay');
});

test('a party ship: friendlies dock, guests and food everywhere, trade with them, and the pilot calls it a night', () => {
  const g = toDescent(start(11));
  const d = g.descent;
  g.resume = d; g.startEncounter('party');
  const es = g.enemyShips[0];
  g.dockShip(es);
  assert.ok(es.friendly, 'a friendly ship');
  assert.equal(g.fightingShips.length, 0, 'nothing to fight');
  const guests = g.mobs.filter((m) => m.guest && m.alive);
  assert.ok(guests.length >= 4 && guests.every((m) => m.team === 'crew'), 'guests, on our side');
  const foods = g.objs.filter((o) => o.kind === 'partyfood');
  assert.ok(foods.length >= 6 && foods.every((o) => PARTY_FOODS[o.sub]));
  assert.ok(g.trader?.party, 'they trade');
  // have some cake
  const c = g.player, o = foods[0];
  c.x = o.x; c.y = o.y; c.hp = 10;
  assert.equal(interactTarget(g, c)?.kind, 'partyfood');
  eatPartyFood(g, c, o);
  assert.ok(c.hp > 10);
  assert.ok(!g.objs.includes(o));
  COMMANDS.leaveParty(g, c, {});
  assert.ok(es.done);
  assert.equal(g.phase, 'descent', 'back to digging');
  assert.ok(!g.mobs.some((m) => m.guest && m.alive));
  assert.ok(!g.trader);
});

test('a ship hails the pilot to team up against a hard fight; say yes and an ally comes alongside', () => {
  let g, tries = 0;
  do { g = start(100 + tries++); g.level = 8; g.startEncounter('ship', { raid: true }); } while (g.storyOpen?.kind !== 'hail' && tries < 200);
  assert.equal(g.storyOpen?.kind, 'hail', 'a hail turns up now and then');
  COMMANDS.storyOk(g, g.player, { choice: 'yes' });
  const ally = g.enemyShips.find((s) => s.friendly);
  assert.ok(ally, 'an ally is on its way');
  assert.ok(!g.fightingShips.includes(ally), "we don't fight it");
});

test('the hot vanity shop: a class rack opens only when every star and secret star is maxed', () => {
  const g = start(3);
  const c = g.player;
  assert.equal(V.allMaxed(c), false);
  maxOut(c);
  assert.equal(V.allMaxed(c), true);
  c.upgrades[0]--; assert.equal(V.allMaxed(c), false);
  // the game notices (once) when it happens through a star
  c.upgrades[0]++; c.secret[SECRET_UPGRADES[c.cls][0].id]--; c.xp = 1e6; g.drainFx();
  COMMANDS.secretUpgrade(g, c, { id: SECRET_UPGRADES[c.cls][0].id });
  assert.ok(g.drainFx().some((e) => e.t === 'vanityUnlock' && e.crew === c.id && e.cls === c.cls));
});

test('vanity: tiers in order, Style, toggles, and the look it puts on you (only for your own class)', () => {
  let a = V.newAccount();
  assert.equal(V.buy(a, 'pilot-hat').error, 'Locked');
  a = V.unlockClass(a, 'pilot');
  assert.ok(a.style >= 80);
  assert.match(V.buy(a, 'pilot-particle').error, /tier 1/);
  a.style = 10000;
  for (const it of V.VANITY.pilot) { const r = V.buy(a, it.id); assert.ok(!r.error, r.error); a = r.a; }
  assert.equal(a.equip.pilot.hat, 'pilot-crown', 'the legendary hat goes on');
  let look = V.lookFor(a, 'pilot');
  assert.ok(look.hat && look.outfit && look.particle && look.trail && look.aura);
  assert.deepEqual(V.lookFor(a, 'engineer'), {}, "the pilot's rack is the pilot's only");
  a = V.equip(a, 'pilot', 'aura', null);
  assert.equal(V.lookFor(a, 'pilot').aura, undefined, 'toggled off');
  a = V.equip(a, 'pilot', 'hat', 'engineer-hat');
  assert.equal(V.lookFor(a, 'pilot').hat, 'pilot-crown', "can't wear another class's things");
  // a look sent to the game is cleaned up
  assert.deepEqual(V.cleanLook({ hat: 'engineer-hat', outfit: 'pilot-outfit', junk: 1 }, 'pilot'), { outfit: 'pilot-outfit' });
  // runs pay Style, once each
  const s = a.style; a = V.addRun(a, 'run1', 30000, true); a = V.addRun(a, 'run1', 30000, true);
  assert.equal(a.style, s + 100 + 40);
});

test('the god tier: own every look in every rack, and gold or rainbow names, halos and rainbow fades open', () => {
  let a = V.newAccount();
  for (const cls of CLASS_ORDER) a = V.unlockClass(a, cls);
  a.style = 1e7;
  assert.equal(V.isGod(a), false);
  assert.equal(V.lookFor(a, 'pilot').god, undefined);
  for (const cls of CLASS_ORDER) for (const it of V.VANITY[cls]) a = V.buy(a, it.id).a;
  assert.equal(V.isGod(a), true);
  assert.equal(V.lookFor(a, 'chef').god, true, 'every class, every run');
  a = V.setGod(a, { name: 'rainbow', halo: false, rainbow: true });
  const L = V.lookFor(a, 'dog');
  assert.equal(L.name, 'rainbow'); assert.equal(L.halo, undefined); assert.equal(L.rainbow, true);
  // two copies of the account merge into everything either one has
  const m = V.merge(V.newAccount(), a);
  assert.equal(V.isGod(m), true);
});

test("online: what you wear comes from your account on the server, never what the browser claims", () => {
  const accounts = { h: V.newAccount() };
  const w = World.create({ name: 'T', hostId: 'h', hostName: 'Host', maxPlayers: 3 }, { rng: () => 0.42, speed: 1, getLook: (pid, cls) => V.lookFor(accounts[pid], cls) });
  w.board('h', 'Host');
  const c = w.crewOf('h');
  assert.deepEqual(c.look, {});
  w.command('h', { t: 'setLook', look: { hat: `${c.cls}-crown`, god: true } });
  assert.deepEqual(c.look, {}, 'the claim is ignored');
  let a = V.unlockClass(accounts.h, c.cls); a.style = 999; a = V.buy(a, `${c.cls}-hat`).a; accounts.h = a;
  w.command('h', { t: 'setLook', look: {} });
  assert.equal(c.look.hat, `${c.cls}-hat`, 'what the account owns');
});
