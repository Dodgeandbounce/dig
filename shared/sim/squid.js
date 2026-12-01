// The Giant Squid. Deep down (now and then, more often the deeper we are) something enormous wraps itself
// round the ship and starts to eat it. Its body clings to the outside of the hull where nobody can reach
// it; its tentacles come slamming down through the roof into our rooms, again and again, smashing the
// systems and anyone standing near. Kill the tentacles (each one hurts the squid) and have the missile
// technician turn the ship's guns on it. Now and then it flashes gold: invincible for a few seconds.
// It holds the ship back while it's on (the descent drags), and lets go at the next stop if it's still alive.
import { TILE, T } from './data.js';
import { roomPoint, roomCenter } from './grid.js';
import { damage, damageSystem, roomAt, gainXp, addGems, rainPickup } from './combat.js';
import { dist } from './util.js';

export const SQUID = {
  hp: 2400, hpPerTier: 1200,       // the body (the guns, and every tentacle killed, take it down)
  armHp: 170, armHpPerTier: 70,    // each tentacle
  armLife: [9, 14],                // how long a tentacle stays in before it slithers back out
  slamGap: [2.2, 4],               // how often a new tentacle comes down
  swing: 2.3,                      // a tentacle's swing (every hit smashes the room)
  invuln: 4, invulnGap: [14, 22],  // gold, invincible, now and then
  armKill: 0.06,                   // a dead tentacle takes this much of the body's health with it
  drag: 0.5,                       // the descent at half speed while it holds on
};

/** The squid grabs the ship. */
export function startSquid(g) {
  if (g.squid || !g.box) return;
  const B = g.box, left = g.rng.chance(0.5), tier = g.tier;
  const hp = SQUID.hp + SQUID.hpPerTier * tier;
  g.squid = {
    side: left ? 'left' : 'right',
    x: (left ? B.x0 - 5 : B.x1 + 6) * TILE, y: ((B.y0 + B.y1) / 2) * TILE,
    hp, maxHp: hp, invulnT: 0, invulnNext: g.rng.range(...SQUID.invulnGap), slamT: 1.5, t: 0,
  };
  g.log('alert', '🦑 A GIANT SQUID wraps itself round the ship and starts to EAT IT! Kill the tentacles, and missile tech: turn the guns on it!');
  g.fx({ t: 'squid', x: g.squid.x, y: g.squid.y });
  g.autoPower?.();   // (power to the guns, right away)
}

/** The squid's turn: tentacles slam down, it flashes gold now and then, it dies or lets go. */
export function squidTick(g, dt) {
  const S = g.squid; if (!S) return;
  S.t += dt;
  // gold and invincible for a while
  if (S.invulnT > 0) S.invulnT -= dt;
  else if ((S.invulnNext -= dt) <= 0) {
    S.invulnT = SQUID.invuln; S.invulnNext = g.rng.range(...SQUID.invulnGap);
    g.fx({ t: 'squidgold', x: S.x, y: S.y });
    g.log('alert', '🦑 The squid flashes GOLD: it can\'t be hurt for a few seconds!');
  }
  const arms = g.mobs.filter((m) => m.alive && m.squidArm);
  for (const m of arms) m.invuln = S.invulnT > 0;
  // a new tentacle slams down through the roof
  S.slamT -= dt;
  const max = 3 + Math.min(4, g.tier);
  if (S.slamT <= 0 && arms.length < max) {
    S.slamT = g.rng.range(...SQUID.slamGap) * (arms.length >= max - 1 ? 1.5 : 1);
    const rooms = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.sys);
    const r = rooms.length && g.rng.pick(rooms);
    if (r) {
      const p = roomPoint(r, g.rng);
      const ti = g.roster.findIndex((x) => x.event === 'squidarm');
      const m = g.spawnMob(ti, p.x, p.y, { wild: true, markable: false });
      if (m) {
        m.squidArm = true; m.speed = 0;
        m.hp = m.maxHp = SQUID.armHp + SQUID.armHpPerTier * g.tier;
        m.armT = g.rng.range(...SQUID.armLife); m.atkT = 0.6;
        slam(g, m, r, 1.4);   // (coming down through the roof is the biggest hit)
      }
    }
  }
  // its guns-on-it damage is dealt in game.js (squidGuns); here: is it dead?
  if (S.hp <= 0) return squidDies(g);
}

/** A tentacle's swing: it smashes the room it's in (the system, the hull, and whoever is close). */
export function slam(g, m, room, mul = 1) {
  room ||= g.rooms[roomAt(g, m)];
  const tier = g.tier;
  if (room?.sys && room.owner === 'us') damageSystem(g, room, (9 + 5 * tier) * mul);
  if (!g.storyMode) g.ship.hull = Math.max(1, g.ship.hull - (2 + tier) * mul);
  for (const c of g.crew) if (c.alive && dist(c, m) < 78) damage(g, c, (10 + 5 * tier) * mul, { team: 'enemy', kind: 'slam', owner: m });
  g.fx({ t: 'slam', x: m.x, y: m.y, big: mul > 1 });
}

/** A tentacle hits on its own clock, and slithers back out when its time is up. (Called from the mob AI.) */
export function squidArmTick(g, m, dt) {
  m.vx = m.vy = 0; m.kx = m.ky = 0;
  if (!g.squid) { m.alive = false; g.fx({ t: 'poof', x: m.x, y: m.y }); return; }
  m.armT -= dt;
  if (m.armT <= 0) { m.alive = false; g.fx({ t: 'retract', x: m.x, y: m.y }); return; }
  m.atkT -= dt;
  if (m.atkT <= 0) { m.atkT = SQUID.swing * g.rng.range(0.8, 1.2); slam(g, m); }
}

/** Damage to the body (our guns, a dead tentacle). Nothing gets through while it's gold. */
export function hurtSquid(g, amt, by) {
  const S = g.squid; if (!S || S.invulnT > 0) { if (S) g.fx({ t: 'text', x: S.x, y: S.y - 60, text: 'IMMUNE', color: '#ffd84a' }); return 0; }
  S.hp -= amt;
  g.fx({ t: 'squidhit', x: S.x + g.rng.range(-60, 60), y: S.y + g.rng.range(-60, 60), dmg: Math.round(amt) });
  if (by) gainXp(g, by, amt / 40);
  return amt;
}

function squidDies(g) {
  const S = g.squid; g.squid = null;
  for (const m of g.mobs) if (m.alive && m.squidArm) { m.alive = false; g.fx({ t: 'retract', x: m.x, y: m.y }); }
  g.log('loot', '🦑 THE GIANT SQUID lets go and sinks into the dark, beaten! Its insides were full of swallowed gems.');
  g.fx({ t: 'squiddie', x: S.x, y: S.y });
  const n = addGems(g, 14 + g.tier * 6);
  for (const c of g.crew) if (c.alive) gainXp(g, c, 30 + 10 * g.tier);
  const rooms = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  for (let k = 0; k < 8 + g.tier * 2 && rooms.length; k++) { const p = roomPoint(g.rng.pick(rooms), g.rng); rainPickup(g, p.x, p.y, 'gem', 1); }
  g.stats.score += 2000 + 800 * g.tier;
  void n; void roomCenter; void T;
}

/** At a stop the squid gives up (if it's still alive) and slips away. */
export function squidLetsGo(g) {
  if (!g.squid) return;
  g.squid = null;
  for (const m of g.mobs) if (m.alive && m.squidArm) m.alive = false;
  g.log('ship', '🦑 The squid lets go of the ship and slithers off into the dark. It\'ll be back for someone else.');
}
