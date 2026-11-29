// The secret menu: end-game powers that open up once a crew member has every class star. Each class
// has two, three stars deep (SECRET_UPGRADES in data.js). This file holds what they do; the rest of
// the sim calls in here at a handful of hook points (hits, ticks, explosions, meals, missiles...).
import { TILE, CLASS_UP_MAX, SECRET_UPGRADES, SECRET_MAX, secretCost } from './data.js';
import { damage, explode, dropPickup, gemType, roomAt, spawnProj } from './combat.js';
import { dist, dist2, uid } from './util.js';

/** Has this crew member every class star (so the secret menu is open)? */
export function secretOpen(c) { return !!c && !!c.upgrades && c.upgrades.every((u) => u - (c.bless || 0) >= CLASS_UP_MAX); }
/** The star level of one secret upgrade (0 when it isn't bought, or it isn't this class's). */
export function sec(c, id) { return c?.secret?.[id] || 0; }
export function secretDefs(cls) { return SECRET_UPGRADES[cls] || []; }

/** Buy a star in a secret upgrade (returns an error string, or nothing). */
export function buySecret(g, c, id) {
  if (!secretOpen(c)) return 'Max every class star first';
  const def = secretDefs(c.cls).find((d) => d.id === id); if (!def) return 'Not one of yours';
  c.secret ||= {};
  const lvl = c.secret[id] || 0; if (lvl >= SECRET_MAX) return 'Maxed out';
  const cost = secretCost(lvl);
  if ((c.xp || 0) < cost) return 'Not enough XP';
  c.xp -= cost; c.secret[id] = lvl + 1;
  g.fx({ t: 'secret', crew: c.id, x: c.x, y: c.y, id, lvl: lvl + 1 });
  g.fx({ t: 'text', x: c.x, y: c.y - 30, text: `${def.icon} ${def.name} ${'✦'.repeat(lvl + 1)}`, color: '#ffd45a' });
  g.log('crew', `✦ ${c.name} unlocks a secret power: ${def.icon} ${def.name}${lvl ? ` (star ${lvl + 1})` : ''}.`);
}
/** Bots: once they're maxed, they save up and buy secret stars (the cheaper track first). */
export function botSecrets(g, c) {
  if (!secretOpen(c)) return;
  for (let guard = 0; guard < 6; guard++) {
    const defs = secretDefs(c.cls).filter((d) => sec(c, d.id) < SECRET_MAX).sort((a, b) => sec(c, a.id) - sec(c, b.id));
    if (!defs.length || (c.xp || 0) < secretCost(sec(c, defs[0].id))) return;
    buySecret(g, c, defs[0].id);
  }
}

// ---------------------------------------------------------------------------
// hits
const DOT = new Set(['fire', 'milk', 'poison', 'burn']);
/**
 * Called by damage() before the hit lands. Returns the (maybe changed) damage. May also hand out
 * statuses (poison, burning).
 */
export function secretHit(g, t, amt, src) {
  const o = src.owner;
  // ours getting hit
  if (t.team === 'crew' && !t.isMonster) {
    if (t.ward > 0 && !DOT.has(src.kind)) { t.ward = 0; t.wardT = 0; g.fx({ t: 'pop', x: t.x, y: t.y, r: 16 }); g.fx({ t: 'text', x: t.x, y: t.y - 22, text: 'warded!', color: '#a0f0ff' }); return 0; }
    const rambo = sec(t, 'rambo');
    if (rambo && t.hp < t.maxHp * 0.5) amt *= 1 - 0.15 * rambo;
    return amt;
  }
  if (!o || o.team !== 'crew') return amt;
  // the agent's mark: everybody hits it harder
  if (t.marked) { const a = g.crew.find((c) => c.cls === 'agent'); const L = sec(a, 'license'); if (L) amt *= 1 + L; }
  if (o.cls === 'chameleon') {
    const A = sec(o, 'assassin');
    if (A && o.cloaked && !DOT.has(src.kind)) {
      if (t.boss || t.hoarder) amt *= 4;
      else if (t.hp <= t.maxHp * [0, 0.5, 0.75, 1][A] + 0.01) { amt = t.hp + 1; g.fx({ t: 'text', x: t.x, y: t.y - 24, text: 'ASSASSINATED', color: '#c080ff' }); }
    }
    const V = sec(o, 'venom');
    if (V && !DOT.has(src.kind)) { t.poisonT = 5; t.poisonDps = 6 * V; t.poisonBy = o; }
  }
  if (o.cls === 'chef' && src.kind === 'knife') { const F = sec(o, 'flambe'); if (F) { t.poisonT = 4; t.poisonDps = 8 * F; t.poisonBy = o; t.burning = 4; g.fx({ t: 'fire', x: t.x, y: t.y }); } }
  return amt;
}

// ---------------------------------------------------------------------------
// shooting (called from primary(): returns a damage multiplier and may change the cooldown)
export function secretShot(g, c, kind) {
  let mul = 1;
  c.shotN = (c.shotN || 0) + 1;
  if (c.cls === 'guard') { const L = sec(c, 'deadeye'); if (L && c.shotN % (6 - L) === 0) { mul *= 5; g.fx({ t: 'text', x: c.x, y: c.y - 24, text: 'CRIT!', color: '#ffd45a' }); } }
  if (c.cls === 'agent' && kind === 'ppk') { const L = sec(c, 'goldengun'); if (L && c.shotN % (7 - L) === 0) { mul *= 8; c.golden = 0.3; g.fx({ t: 'text', x: c.x, y: c.y - 24, text: 'GOLDEN GUN', color: '#ffd45a' }); } }
  if (c.cls === 'commando') { const L = sec(c, 'rambo'); if (L && c.hp < c.maxHp * 0.5) c.cd.fire /= 1 + 0.4 * L; }
  if (c.cls === 'slots') mul *= 1 + 0.3 * sec(c, 'highroller');
  return mul;
}
/** The slot machine's High Roller: is this coin on the house? */
export function freeCoin(g, c) { const L = sec(c, 'highroller'); return L > 0 && g.rng.chance(L / 3); }
/** The pilot's Top Gun: extra bullets either side of the first. */
export function extraBullets(c) { return c.cls === 'pilot' ? sec(c, 'topgun') : 0; }

// ---------------------------------------------------------------------------
// every tick, per crew member (alive)
export function secretTick(g, c, dt) {
  if (!c.secret) return;
  const L = (id) => c.secret[id] || 0;
  const enemies = () => g.mobs.filter((m) => m.alive && (m.team === 'enemy' || m.wild));
  switch (c.cls) {
    case 'engineer': if (L('nanobots')) for (const r of g.rooms) if (r.owner === 'us' && r.sys && r.sys.hp > 0 && r.sys.hp < r.sys.max) r.sys.hp = Math.min(r.sys.max, r.sys.hp + r.sys.max * 0.006 * L('nanobots') * dt); break;
    case 'urchid': {
      if (L('throne')) {
        const lounge = g.rooms.findIndex((r) => r.owner === 'us' && r.type === 'lounge');
        for (const m of enemies()) if (roomAt(g, m) === lounge) {
          if (!(m.fearT > 0)) { m.fearT = 3; g.fx({ t: 'say', id: m.id, text: g.rng.pick(['How DARE you!', 'I have never been so insulted!', '*sobs*', 'That is SO mean!']) }); }
          damage(g, m, 15 * L('throne') * dt, { owner: c, team: 'crew', kind: 'insult' });
        }
      }
      if (L('coconut')) {
        c.cocoT = (c.cocoT || 0) - dt;
        if (c.cocoT <= 0) {
          let t = null, bd = (7 * TILE) ** 2;
          for (const m of enemies()) { const d = dist2(m, c); if (d < bd && g.grid.los(c.x, c.y, m.x, m.y, g.doors)) { bd = d; t = m; } }
          if (t) { c.cocoT = [0, 2.5, 1.8, 1.2][L('coconut')]; spawnProj(g, { kind: 'lob', sub: 'coconut', sx: c.x, sy: c.y, tx: t.x, ty: t.y, x: c.x, y: c.y, dur: 0.6, dmg: 26, radius: 40, team: 'crew', owner: c, life: 3 }); }
          else c.cocoT = 0.5;
        }
      }
      break;
    }
    case 'guard': if (L('fortknox')) {
      const vault = g.rooms.findIndex((r) => r.owner === 'us' && r.type === 'vault');
      for (const m of enemies()) if (roomAt(g, m) === vault) {
        damage(g, m, 40 * L('fortknox') * dt, { owner: c, team: 'crew', kind: 'zap' });
        m.stunT = Math.max(m.stunT || 0, 0.25);
        if (g.rng.chance(dt * 4)) g.fx({ t: 'chain', x: m.x + g.rng.range(-30, 30), y: m.y - 40, x2: m.x, y2: m.y });
      }
    } break;
    case 'mrclean': if (L('aura')) {
      for (const o of g.crew) if (o.alive && dist2(o, c) < (4 * TILE) ** 2) o.hp = Math.min(o.maxHp, o.hp + 1.5 * L('aura') * dt);
      for (const o of g.objs) if (o.kind === 'fire' && dist2(o, c) < (4 * TILE) ** 2) o.f -= 0.5 * L('aura') * dt;
      const out = g.objs.filter((o) => o.kind === 'fire' && o.f <= 0);
      if (out.length) g.objs = g.objs.filter((o) => !out.includes(o));
    } break;
    case 'farmer': if (L('crowking')) {
      c.crowT = (c.crowT || 0) - dt;
      if (c.crowT <= 0) {
        c.crowT = 0.5;
        let t = null, bd = (5 * TILE) ** 2;
        for (const m of enemies()) { const d = dist2(m, c); if (d < bd) { bd = d; t = m; } }
        if (t) { damage(g, t, 10 * L('crowking') * 0.5, { owner: c, team: 'crew', kind: 'peck' }); g.fx({ t: 'crow', x: c.x, y: c.y - 20, x2: t.x, y2: t.y }); }
      }
    } break;
    case 'dog': if (L('goodboy')) {
      c.goodT = (c.goodT || 0) - dt;
      if (c.goodT <= 0) {
        const down = g.crew.find((o) => !o.alive && o !== c && o.cls !== 'urchid' && dist2(o, c) < (5 * TILE) ** 2);
        if (down) {
          c.goodT = [0, 45, 30, 15][L('goodboy')];
          down.alive = true; down.hp = Math.round(down.maxHp * 0.5); down.downT = 0; down.deadT = null;
          g.fx({ t: 'text', x: down.x, y: down.y - 24, text: 'GOOD BOY!', color: '#f0c060' });
          g.log('crew', `🦴 ${c.name} drags ${down.name} back onto their feet. Good boy!`);
        } else c.goodT = 1;
      }
    } break;
    case 'jorbal': if (L('ward')) for (const o of g.crew) {
      if (!o.alive || o.cls === 'urchid' || dist2(o, c) > (5 * TILE) ** 2 || o.ward > 0) continue;
      o.wardT = (o.wardT || 0) + dt;
      if (o.wardT >= [0, 12, 9, 6][L('ward')]) { o.ward = 1; o.wardT = 0; }
    } break;
    case 'vaelift': if (L('zero')) {
      c.zeroT = (c.zeroT || 0) - dt;
      if (c.zeroT <= 0) {
        const near = enemies().filter((m) => dist2(m, c) < (4 * TILE) ** 2);
        if (near.length) {
          c.zeroT = [0, 10, 8, 6][L('zero')];
          for (const m of near) { m.stunT = Math.max(m.stunT || 0, 1.5); m.frozen = 1.5; damage(g, m, 30, { owner: c, team: 'crew', kind: 'ice' }); }
          g.fx({ t: 'nova', x: c.x, y: c.y, r: 4 * TILE });
        } else c.zeroT = 0.5;
      }
    } break;
  }
}

// ---------------------------------------------------------------------------
// once a tick for the whole game: queued air strikes
export function secretWorldTick(g, dt) {
  if (!g.strikes?.length) return;
  for (const s of g.strikes) {
    s.at -= dt;
    if (s.at > 0) continue;
    s.done = true;
    explode(g, s.x, s.y, s.r, s.dmg, 'crew', g.crew.find((c) => c.id === s.owner), { kind: 'airstrike' });
  }
  g.strikes = g.strikes.filter((s) => !s.done);
}

/** A grenade or TNT went off: the commando's Air Strike calls in more around it. */
export function onExplode(g, x, y, radius, dmg, owner, kind) {
  if (!owner || owner.cls !== 'commando' || (kind !== 'grenade' && kind !== 'tnt')) return;
  const L = sec(owner, 'airstrike'); if (!L) return;
  g.strikes ||= [];
  for (let k = 0; k < 2 * L; k++) {
    const a = g.rng() * Math.PI * 2, d = 50 + g.rng() * 110;
    g.strikes.push({ id: uid(), at: 0.25 + k * 0.12, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: radius * 0.75, dmg: dmg * 0.6, owner: owner.id });
  }
  g.fx({ t: 'text', x, y: y - 40, text: 'AIR STRIKE INBOUND', color: '#ffb040' });
}

/** The scientist's Singularity Jar: everything nearby is dragged into the blast first. Returns the damage multiplier. */
export function singularity(g, p) {
  const L = sec(p.owner, 'singularity'); if (!L) return 1;
  const R = (2 + L) * TILE;
  for (const m of g.mobs) if (m.alive && m.team === 'enemy' && !m.boss && dist2(m, p) < R * R) { m.x += (p.x - m.x) * 0.8; m.y += (p.y - m.y) * 0.8; m.stunT = Math.max(m.stunT || 0, 0.6); }
  g.fx({ t: 'singularity', x: p.x, y: p.y, r: R });
  return 1.5;
}

/** Jorbal's Mega Pop: a popped bubble blows up. */
export function megaPop(g, p, jorbal) {
  const L = sec(jorbal, 'megapop'); if (!L) return;
  explode(g, p.x, p.y, 60 + 10 * L, 30 * L, 'crew', jorbal, { kind: 'pop' });
}

/** The slot machine's Progressive Jackpot: gems rain down all over the ship on a win. */
export function jackpotRain(g, c) {
  const L = sec(c, 'jackpot'); if (!L) return;
  const rooms = g.rooms.filter((r) => r.owner === 'us' && !r.gone);
  for (let k = 0; k < 3 * L; k++) { const r = g.rng.pick(rooms); dropPickup(g, (r.x0 + 1.5 + g.rng() * (r.w - 3)) * TILE, (r.y0 + 1.5 + g.rng() * (r.h - 3)) * TILE, 'gem', 1, gemType(g)); }
  g.fx({ t: 'text', x: c.x, y: c.y - 40, text: 'PROGRESSIVE JACKPOT!', color: '#ffd45a' });
}

/** The missile tech's Cluster Warheads and Tactical Nuke. Returns { mul, nuke, extra: number of extra rooms }. */
export function missileSecrets(g, tech) {
  if (!tech) return { mul: 1, nuke: false, extra: 0 };
  tech.missileN = (tech.missileN || 0) + 1;
  const N = sec(tech, 'nuke');
  const nuke = N > 0 && tech.missileN % (6 - N) === 0;
  return { mul: nuke ? 3 : 1, nuke, extra: sec(tech, 'cluster') };
}
