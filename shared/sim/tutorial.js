// The tutorial: a quiet run aboard the ship, one step at a time. First how to operate the game
// (moving, dashing, shooting, doors, repairs, sealing up, the menus), then what your class does
// (every ability key, your post), then a small boarding party to put it all together.
// The ship doesn't dig, the rest of the crew stands by, and nothing dies for good.
import { CLASSES, ABILITIES, ROOMS, TILE } from './data.js';
import { isGrunt } from './roster.js';
import { roomPoint } from './grid.js';

const KEY_NAME = { q: 'Q', f: 'F', r: 'R', g: 'G', rmb: 'Right-click', space: 'Space' };
const near = (c, p, d) => Math.hypot(c.x - p.x, c.y - p.y) < d;
const ours = (g, type) => g.rooms.find((r) => r.owner === 'us' && r.type === type);

/** The steps for a class. `skipBasics`: they've done the general part before. */
export function tutorialSteps(cls, skipBasics = false) {
  const def = CLASSES[cls];
  const basics = [
    { id: 'move', title: 'Walking', text: 'Move with W A S D (or the arrow keys). Walk across the room.',
      setup: (g, c, st) => { st.from = { x: c.x, y: c.y }; }, check: (g, c, st) => Math.hypot(c.x - st.from.x, c.y - st.from.y) > TILE * 4 },
    { id: 'dash', title: 'Dashing', text: 'Press Shift to dash: a quick burst with a puff of smoke. It uses stamina (the little bar under your feet). Dash out of the way when things shoot at you.',
      check: (g, c, st) => st.used.includes('dash') },
    { id: 'shoot', title: 'Your weapon', text: `Aim with the mouse and left-click to use your weapon${def.weapon ? '' : ''}. Knock over the training dummy.`,
      setup: (g, c, st) => { st.dummy = spawnTut(g, c, 1, true)[0]; }, check: (g, c, st) => !g.mobs.some((m) => m.alive && m.id === st.dummy) },
    { id: 'door', title: 'Doors', text: 'Walk up to a door and press E to shut it (boarders have to smash through), then E again to prop it open.',
      check: (g, c, st) => st.used.filter((u) => u === 'door').length >= 2 },
    { id: 'repair', title: 'Fixing things', text: cls === 'engineer'
      ? 'The Engine Room console is broken (it glows). Hold right-click with your wrench to whack it back into shape. Right-click keeps your keys free, so you can dodge while you fix.'
      : 'The Engine Room console is broken (it glows). Stand next to it and hold R to fix it. Anything broken glows: consoles, doors, walls, holes in the hull.',
      setup: (g) => { const r = ours(g, 'engine'); if (r?.sys) r.sys.hp = Math.max(1, Math.round(r.sys.max * 0.3)); },
      check: (g) => { const r = ours(g, 'engine'); return !r?.sys || r.sys.hp >= r.sys.max * 0.95; } },
    { id: 'seal', title: 'Sealing up', text: 'When enemy ships dock, press L to seal every door at once. Boarders have to beat their way through (and so do you, without clearance). Press L to seal them, then L again to open up.',
      check: (g, c, st) => st.sealedOn && st.sealedOff },
    { id: 'menus', title: 'The menus', info: true, text: 'Tab: your upgrades (class stars, and the health tree if you want to be tankier: you earn XP by doing your job). C: switch to any crew member nobody else is playing. M: the minimap. Esc: the menu. Mouse wheel: zoom. Press Next when you\'ve had a look.',
      check: (g, c, st) => st.next },
  ];
  const abil = Object.entries(def.abilities).map(([key, id]) => ({
    id: `ab-${key}`, title: ABILITIES[id].name, ability: id,
    text: `${KEY_NAME[key] || key.toUpperCase()}: ${ABILITIES[id].name}. ${ABILITIES[id].desc} Try it now.`,
    check: (g, c, st) => st.used.includes(id) || st.pressed.includes(key),
  }));
  const post = ROOMS[def.room];
  const job = post ? [{ id: 'post', title: 'Your post', text: `Your post is the ${post.name}. Walk to its console and press E. ${def.blurb}`,
    check: (g, c, st) => { const r = ours(g, def.room); return r && near(c, r.station, 72) && st.pressed.includes('e'); } }] : [];
  const fight = [{ id: 'fight', title: 'Boarders!', text: 'A boarding party just broke in. Fight them off with everything you\'ve learned.',
    setup: (g, c, st) => { st.party = spawnTut(g, c, 4, false); }, check: (g, c, st) => !g.mobs.some((m) => m.alive && m.tut) }];
  // (the Urchid can't hurt anything or fix anything: it learns to walk, heckle and lounge)
  if (cls === 'urchid') return [...(skipBasics ? [] : basics.filter((b) => !['shoot', 'repair'].includes(b.id))), ...abil, ...job];
  return [...(skipBasics ? [] : basics), ...abil, ...job, ...fight];
}

/** Training dummies (they stand still) or a weak boarding party, in the room next to the player. */
function spawnTut(g, c, n, dummy) {
  const type = g.roster.findIndex((r) => isGrunt(r) && r.tier === 0 && r.role !== 'thief');
  const room = g.rooms.find((r) => r.owner === 'us' && r.type === 'hall') || g.rooms.find((r) => r.owner === 'us');
  const ids = [];
  for (let k = 0; k < n; k++) {
    const p = dummy ? { x: c.x + 90, y: c.y } : roomPoint(room, g.rng);
    const m = g.spawnMob(type, p.x, p.y, { hpMul: dummy ? 1.2 : 0.55, markable: false });
    m.tut = true;
    if (dummy) { m.dummy = true; m.name = 'Training Dummy'; m.speed = 0; }
    ids.push(m.id);
  }
  return ids;
}

/** Build the tutorial into a fresh game: the class aboard, the crew standing by, step one. */
export function setupTutorial(g, cls, skipBasics = false) {
  if (!g.crew.some((c) => c.cls === cls)) { g.ensureRoomFor(cls); g.addCrew(cls); }
  for (const c of g.crew) { c.human = false; c.tutIdle = true; }
  const me = g.crew.find((c) => c.cls === cls);
  me.human = true; me.tutIdle = false;
  g.player = me;
  g.storyMode = false;
  g.tutorial = { cls, skipBasics: !!skipBasics, step: 0, entered: false, pressed: [], used: [], next: false, done: false, sealedOn: false, sealedOff: false };
  g.logs = [];
  g.setPhase('tutorial');
}

/** What the player did this step (keys pressed, things done). */
export function tutorialNote(g, kind, what) {
  const st = g.tutorial; if (!st || st.done) return;
  const list = kind === 'press' ? st.pressed : st.used;
  if (list.length < 200) list.push(what);
}

export function tutorialTick(g) {
  const st = g.tutorial; if (!st || st.done) return;
  const steps = tutorialSteps(st.cls, st.skipBasics);
  const me = g.player;
  const cur = steps[st.step];
  if (!cur) { finish(g); return; }
  if (!st.entered) {
    st.entered = true; st.pressed = []; st.used = []; st.next = false; st.sealedOn = false; st.sealedOff = false;
    cur.setup?.(g, me, st);
  }
  if (g.doorsSealed) st.sealedOn = true; else if (st.sealedOn) st.sealedOff = true;
  if (cur.check(g, me, st)) advance(g);
}

export function advance(g) {
  const st = g.tutorial; if (!st || st.done) return;
  const steps = tutorialSteps(st.cls, st.skipBasics);
  const cur = steps[st.step];
  if (cur?.id === 'fight' || cur?.id === 'shoot') for (const m of g.mobs) if (m.tut) m.alive = false;   // (skipping the fight clears it)
  g.fx({ t: 'text', x: g.player.x, y: g.player.y - 30, text: '✓ ' + (cur?.title || ''), color: '#7cc46a' });
  st.step++; st.entered = false;
  if (st.step >= steps.length) finish(g);
}

function finish(g) {
  const st = g.tutorial;
  st.done = true;
  g.log('story', `🎓 Tutorial complete: you know how to play the ${CLASSES[st.cls].name}.`);
  g.fx({ t: 'victory' });
}
