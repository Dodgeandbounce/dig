// Friendly ships. Now and then a PARTY SHIP pulls up alongside instead of a fight: a ship just like ours,
// crewed by foxes of every class (no monsters), throwing a party with cake, hot chocolate, soda, rolls and
// candied yams. Walk over, eat, trade with them, dance. And very rarely, when something nasty is coming,
// another ship hails the pilot to team up against it: say yes and it docks beside us, its guns pound the
// enemy and its crew come aboard to help fight.
import { roomPoint } from './grid.js';
import { addBuff, healActor, damageSystem, gainXp } from './combat.js';
import { uid } from './util.js';

export const PARTY_FOODS = {
  cake:  { name: 'Cake',             icon: '🎂', heal: 40, buff: { speed: 0.15 },       text: '+15% speed' },
  cocoa: { name: 'Hot Chocolate',    icon: '☕', heal: 30, buff: { regen: 2 },          text: 'regenerate 2 a second' },
  soda:  { name: 'Soda',             icon: '🥤', heal: 15, buff: { rate: 0.25 },        text: 'shoot 25% faster' },
  rolls: { name: 'Dinner Rolls',     icon: '🥖', heal: 35, buff: { maxhp: 0.1 },        text: '+10% max health' },
  yams:  { name: 'Candied Yams',     icon: '🍠', heal: 45, buff: { armor: 0.12 },       text: 'take 12% less damage' },
};
const PARTY_NAMES = ['The Party Barge', 'The Disco Mole', 'The Happy Hole', 'The Fizzy Drill', 'The Cake Tunnel', 'The Good Time Gopher', 'The Boogie Borer'];
export const BIRTHDAY_LINES = ['HAPPY BIRTHDAY, {name}!', 'Make a wish! Then make another one!', 'Who wants the piece with the most frosting?', 'Speech! Speech! SPEECH!', 'We dug four thousand kilometres for this party!', 'Gold for the birthday crew!'];
export const PARTY_LINES = ['WOOO! Have some cake!', 'Try the yams! My nan made them!', 'Hot chocolate? Hot chocolate.', 'Dance-off! Now!', 'We heard you were having a rough dig!', 'Soda for everyone!', 'This tunnel is SO much more fun with friends!', 'Who brought the rolls? I LOVE whoever brought the rolls.', "Don't mind the confetti, it's biodegradable. Probably."];
const ALLY_NAMES = ['The Good Neighbour', 'The Steady Hand', 'The Second Wind', 'The Loyal Mole', 'The Backup', 'The Brave Little Digger'];

/** A party ship: laid out like ours (bridge, galley, quarters, a party hall and a dance floor, engines). */
export function partyLayout(rng) {
  return { name: rng.pick(PARTY_NAMES), party: true, airlock: 1,
    rooms: [{ type: 'bridge', c: 0, r: 0 }, { type: 'kitchen', name: 'Party Kitchen', c: 1, r: 0 }, { type: 'casino', name: 'Dance Floor', c: 2, r: 0 },
      { type: 'quarters', c: 0, r: 1 }, { type: 'hall', name: 'Party Hall', c: 1, r: 1 }, { type: 'engine', c: 2, r: 1 }],
    hull: 9999, bubble: 0, gunPeriod: 999, gunDmg: 0, missilePeriod: 999, missileDmg: 0, boarders: 0, wave: 0, guns: [] };
}
/** An ally: a ship like a decent enemy's, but on our side. */
export function allyLayout(base, rng) {
  return { ...base, name: rng.pick(ALLY_NAMES), ally: true, boarders: 0, wave: 0, bubble: Math.max(1, base.bubble) };
}

/** A party ship has docked: guests in every room, food everywhere, a trader aboard. */
export function setupParty(g, es, rooms) {
  const guestTypes = g.roster.map((x, i) => [x, i]).filter(([x]) => x.officer && x.officer !== 'urchid');
  for (const r of rooms) {
    for (let k = 0; k < 2; k++) {
      const p = roomPoint(r, g.rng), [, ti] = g.rng.pick(guestTypes);
      const m = g.spawnMob(ti, p.x, p.y, { team: 'crew', markable: false });
      if (m) { m.guest = true; m.home = { x: p.x, y: p.y }; m.esId = es.id; m.hp = m.maxHp = 9999; }
    }
    // (a birthday party: mostly cake, and more of it)
    const foods = es.birthday ? ['cake', 'cake', 'cake', 'cocoa', 'soda'] : Object.keys(PARTY_FOODS);
    for (let k = 0; k < (es.birthday ? 4 : 3); k++) { const p = roomPoint(r, g.rng); g.objs.push({ id: uid(), kind: 'partyfood', sub: g.rng.pick(foods), x: p.x, y: p.y, owner: 'them' }); }
  }
  for (const d of g.doors) if (d.owner === 'them' && (es.rooms.includes(d.a) || es.rooms.includes(d.b))) d.friendly = true;
  g.trader = { t: 999, party: true, guns: [], missilePrice: 30, missileBuy: 24, scrapPrice: 15, scrapBuy: 14 };
  es.partyT = 0;
  g.log('loot', `🎉 ${es.name} is throwing a PARTY! Come aboard: cake, hot chocolate, soda, rolls and candied yams. And they'll trade.`);
  if (es.birthday) {
    // the birthday gift: gold for the ship (nobody raids a birthday), money for everyone
    g.gotGold(null, 4 + g.tier); g.goldRaid = false;
    for (const c of g.crew) c.wallet += 150;
    g.log('loot', '🎂 The birthday crew hands over a present: GOLD BARS for the vault and 150 money for everyone!');
  }
}

/** -4444km: the Birthday. Confetti everywhere, the words across the screen, and a party ship to celebrate. */
export function birthday(g) {
  g.bday = true;
  // whose birthday? one of the players (their real name), or with nobody aboard, one of the crew
  const humans = g.crew.filter((c) => c.human && c.player);
  const who = humans.length ? g.rng.pick(humans) : g.rng.pick(g.crew);
  g.bdayName = (who?.player || who?.name || 'the crew').toUpperCase();
  g.fx({ t: 'birthday', name: g.bdayName, km: g.depthKm });
  g.log('loot', `🎂🎉 -${g.depthKm}km! HAPPY BIRTHDAY ${g.bdayName}! A party ship is coming alongside to celebrate!`);
  g.resume = g.descent;
  g.startEncounter('party');
  const es = g.enemyShips.find((s) => s.kind === 'party' && !s.docked);
  if (es) { es.birthday = true; es.name = 'The Birthday Bash'; }
}

/** The party goes on for a while (the pilot can call it a night early), then they wave us off. */
export function partyTick(g, es, dt) {
  es.partyT = (es.partyT || 0) + dt;
  if (g.rng.chance(dt * (es.birthday ? 0.7 : 0.4))) {
    const guests = g.mobs.filter((m) => m.alive && m.guest && m.esId === es.id);
    const m = guests.length && g.rng.pick(guests);
    if (m) g.fx({ t: 'say', id: m.id, text: g.rng.pick(es.birthday && g.rng.chance(0.7) ? BIRTHDAY_LINES : PARTY_LINES).replace('{name}', g.bdayName) });
  }
  if (es.birthday && g.rng.chance(dt * 1.5)) { const r = g.rooms[g.rng.pick(es.rooms)]; if (r) { const p = roomPoint(r, g.rng); g.fx({ t: 'confetti', x: p.x, y: p.y }); } }
  if (es.partyT > 120 || es.leave) endParty(g, es);
}
export function endParty(g, es) {
  if (es.done) return;
  es.done = true;
  for (const m of g.mobs) if (m.guest && m.esId === es.id) m.alive = false;
  for (const c of g.crew) if (c.alive) healActor(c, 30);
  g.objs = g.objs.filter((o) => o.kind !== 'partyfood');
  if (g.trader?.party) g.trader = null;
  g.log('loot', `🎉 The party winds down. ${es.name} waves us off with a bag of leftovers. (Everyone heals a little.)`);
  g.detachShip(es);
  if (g.resume) { const d = g.resume; g.resume = null; g.cleanupEnemy(); g.descent = d; g.setPhase('descent'); g.fx({ t: 'dig' }); }
  else g.startAftermath(false);
}

/** Party food: E to eat. */
export function eatPartyFood(g, c, o) {
  const F = PARTY_FOODS[o.sub]; if (!F) return;
  g.objs.splice(g.objs.indexOf(o), 1);
  healActor(c, F.heal);
  addBuff(c, F.buff, 60, `party-${o.sub}`);
  gainXp(g, c, 2);
  g.fx({ t: 'meal', x: c.x, y: c.y, crew: c.id, name: F.name, heal: F.heal });
  g.fx({ t: 'text', x: c.x, y: c.y - 26, text: `${F.icon} ${F.name}: ${F.text}`, color: '#ffd0f0' });
}

/** A guest wanders round its room, dancing a little. */
export function guestTick(g, m, dt) {
  m.kx = m.ky = 0;
  m.wT = (m.wT || 0) - dt;
  if (m.wT <= 0 || !m.goal) { m.wT = g.rng.range(1.5, 4); m.goal = { x: m.home.x + g.rng.range(-70, 70), y: m.home.y + g.rng.range(-40, 40) }; }
  const dx = m.goal.x - m.x, dy = m.goal.y - m.y, d = Math.hypot(dx, dy);
  if (d > 6) { m.x += dx / d * 40 * dt; m.y += dy / d * 40 * dt; m.facing = Math.atan2(dy, dx); }
  else m.facing = (m.facing || 0) + dt * 6;   // (spinning on the spot: dancing)
}

// ---- allies
/** Now and then, when a nasty ship (or several) comes for us, another ship hails the pilot to team up. */
export function maybeHail(g, opts) {
  const hard = opts.raid || opts.harder || g.enemyShips.length >= 2 || g.tier >= 2;
  if (!hard || g.storyMode || !g.rng.chance(opts.raid ? 0.18 : 0.07)) return;
  const name = g.rng.pick(ALLY_NAMES);
  g.story({ title: '📡 Incoming hail', kind: 'hail', hailName: name, lines: [`${name} is hailing the pilot: "We've been tracking that lot for a while. They're bad news. Want to team up? We'll dock alongside and bring our guns."`],
    choices: [{ id: 'yes', label: 'Team up!' }, { id: 'no', label: 'We can handle it' }] });
}
// ---- neutral ships: they pull up alongside and watch. Then they pick a side.
export const NEUTRAL_CHANCE = 0.07;
export const NEUTRAL_HELP = 0.55;   // (how often they help; otherwise they turn on us)
export const NEUTRAL_NAMES = ['The Fence-Sitter', 'The Maybe', 'The Coin Toss', 'The Wait-And-See', 'The Grey Mole', 'The Undecided'];
/** Make up your mind: help (they're allies from now on) or betray us (they're enemies, guns and all). */
export function neutralDecides(g, es, help = g.rng.chance(NEUTRAL_HELP)) {
  es.neutral = false;
  if (help) {
    es.sided = 'us';
    allyBoard(g, es);
    g.log('ship', `🤝 ${es.name} has picked a side: OURS! Their guns swing round onto the enemy.`);
    g.fx({ t: 'sided', es: es.id, help: true, name: es.name });
    return;
  }
  es.sided = 'them'; es.friendly = false; es.betrayed = true;
  es.crewLeft = Math.max(2, es.layout.boarders || 0); es.spawnT = 2;
  const core = g.mobs.find((m) => m.alive && m.reactorFor === es.id); if (core) core.dormant = false;
  for (const d of g.doors) if (d.owner === 'them' && (es.rooms.includes(d.a) || es.rooms.includes(d.b))) d.friendly = false;
  g.crewEnemyShip(es, es.rooms.map((i) => g.rooms[i]).filter(Boolean));
  g.log('alert', `☠ ${es.name} BETRAYS US! Their guns swing round onto OUR hull, and their crew is coming aboard!`);
  g.fx({ t: 'sided', es: es.id, help: false, name: es.name });
}
/** The ally alongside: its guns pound the enemy ships, and its crew came aboard to help. */
export function allyShipTick(g, es, dt) {
  if (es.neutral) {
    if (!es.docked) return;
    // the fight's over before they made up their minds: they just dig off
    if (!g.enemyShips.some((s) => !s.friendly && !s.done && !s.gone)) { es.neutral = false; es.done = true; es.detachT = 1; g.log('ship', `❔ ${es.name} never did pick a side. They dig off.`); return; }
    es.decideT -= dt;
    if (es.decideT <= 0) neutralDecides(g, es);
    return;
  }
  // (wait for the ones still on their way in: an ally that docks first used to see nobody to fight and leave)
  const coming = g.enemyShips.filter((s) => !s.friendly && !s.done && !s.gone);
  const enemies = coming.filter((s) => s.docked);
  if (!coming.length) { if (!es.done) { es.done = true; g.ship.scrap += 30 + 15 * g.tier; g.log('loot', `🤝 ${es.name}: "Good hunting, foxes!" They share the salvage (+scrap) and dig off.`); for (const m of g.mobs) if (m.allyOf === es.id) m.alive = false; es.detachT = 1; } return; }
  if (!enemies.length) return;
  es.allyT = (es.allyT || 0) - dt;
  if (es.allyT > 0) return;
  es.allyT = 2.2 + g.rng.range(0, 0.8);
  const tgt = g.rng.pick(enemies);
  const rooms = tgt.rooms.map((i) => g.rooms[i]).filter((r) => r && r.sys && r.sys.hp > 0);
  const r = rooms.length && g.rng.pick(rooms);
  const dmg = 14 + 7 * g.tier;
  // (their guns are made for this: two bubbles a shot, and what gets through hits hard)
  if (tgt.bubble > 0) { tgt.bubble = Math.max(0, tgt.bubble - 2); tgt.bubbleT = 0; tgt.hull -= dmg * 0.3; }
  else { tgt.hull -= dmg; if (r) damageSystem(g, r, dmg * 0.6); }
  g.fx({ t: 'dfire', who: 'them', w: 'gun', gun: 'burst', from: es.id, room: r ? g.rooms.indexOf(r) : null, mi: 0, ally: true });
}
/** The ally's fighters come aboard to help hold the ship. */
export function allyBoard(g, es) {
  const types = g.roster.map((x, i) => [x, i]).filter(([x]) => x.officer && ['commando', 'guard', 'engineer', 'vaelift', 'agent'].includes(x.officer));
  const home = g.rooms[es.dock?.room] || g.rooms.find((r) => r.owner === 'us');
  for (let k = 0; k < 3 + Math.min(3, g.tier); k++) {
    const p = roomPoint(home, g.rng), [, ti] = g.rng.pick(types);
    const m = g.spawnMob(ti, p.x, p.y, { team: 'crew', markable: false, hpMul: 1.5 });
    if (m) { m.allyOf = es.id; }
  }
  g.log('ship', `🤝 ${es.name} docks alongside. Their guns are on the enemy, and their crew is aboard to help!`);
}
