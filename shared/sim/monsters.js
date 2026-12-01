// The monster trainer's team: every captured monster is a record with its own level, experience, skill
// points and advancement tree (health, strength, defense, speed, instinct). The lineup order is the
// summon order. Capture cubes come in better grades, bought at ports.
import { uid } from './util.js';

export const MON_MAX = 30;          // monsters a trainer can keep (the catalog holds them all)
export const MON_STAT_MAX = 10;     // ranks in each branch of the tree
/** The advancement tree: one branch per stat. Each rank adds `per` of it. */
export const MON_STATS = {
  hp:    { name: 'Health',   icon: '❤', per: 0.15, desc: '+15% health a rank' },
  str:   { name: 'Strength', icon: '💪', per: 0.15, desc: '+15% damage a rank' },
  def:   { name: 'Defense',  icon: '🛡', per: 0.05, desc: '5% less damage taken a rank' },
  spd:   { name: 'Speed',    icon: '💨', per: 0.08, desc: '+8% speed a rank' },
  skill: { name: 'Instinct', icon: '✨', per: 1.5,  desc: 'Heals 1.5 health a second a rank' },
};
/** Capture cube grades (the trainer buys better ones at ports): how weak a target has to be, and how fast it flies. */
export const CUBES = [
  { name: 'Capture Cube', thr: 0,    speed: 460, cost: 0,   color: '#ffffff' },
  { name: 'Great Cube',   thr: 0.1,  speed: 520, cost: 120, color: '#60a0ff' },
  { name: 'Ultra Cube',   thr: 0.2,  speed: 580, cost: 260, color: '#f4c542' },
  { name: 'Hyper Cube',   thr: 0.32, speed: 650, cost: 460, color: '#c070ff' },
];

/** Fill in what an old record (or a starter) is missing. */
export function monRec(m) {
  m.id ??= uid();
  m.lvl ??= 1; m.xp ??= 0; m.sp ??= 1;
  m.tree ??= { hp: 0, str: 0, def: 0, spd: 0, skill: 0 };
  return m;
}
/** Experience a monster needs for its next level. */
export const monNeed = (lvl) => 25 + 15 * (lvl - 1);
/** What a skill point costs the trainer in their own XP (training it by hand). */
export const monTrainCost = (m) => 40 + 25 * (m.lvl || 1);

/** A monster earned some experience (its own kills): levels give it skill points for its tree. */
export function monGainXp(g, owner, m, n) {
  monRec(m);
  m.xp += n;
  while (m.xp >= monNeed(m.lvl)) {
    m.xp -= monNeed(m.lvl); m.lvl++; m.sp++;
    if (owner?.human) g.fx({ t: 'text', x: owner.x, y: owner.y - 36, text: `${m.name} reached level ${m.lvl}! (+1 skill point)`, color: '#a0ffa0' });
  }
}

/** Put a monster on the field, with its tree applied. */
export function spawnMonster(g, c, m, p, leg = 1) {
  monRec(m);
  const T = m.tree, lv = 1 + 0.04 * (m.lvl - 1);
  const mob = g.spawnMob(m.type, p.x, p.y, { team: 'crew', isMonster: true, ownerId: c.id,
    hpMul: m.hpMul * leg * lv * (1 + MON_STATS.hp.per * T.hp), dmgMul: m.dmgMul * leg * lv * (1 + MON_STATS.str.per * T.str) });
  if (!mob) return null;
  mob.monId = m.id;
  mob.armor = Math.min(0.75, (mob.armor || 0) + MON_STATS.def.per * T.def);
  mob.speed *= 1 + MON_STATS.spd.per * T.spd;
  mob.regen = MON_STATS.skill.per * T.skill;
  return mob;
}
/** The record behind a monster on the field. */
export function recOf(g, mob) {
  const c = g.crew.find((x) => x.id === mob.ownerId);
  return c?.monsters?.find((x) => (mob.monId != null ? x.id === mob.monId : x.type === mob.type));
}
