// The game screen. Solo: splash → pick your class → dig, with the simulation running right here.
// Online: the server runs the simulation; this draws its snapshots and sends your controls.
// Either way bots play every crew member nobody is controlling.
import { Game } from '../shared/sim/game.js';
import { CLASSES, CLASS_ORDER, STARTER_CLASSES, SPLASH } from '../shared/sim/data.js';
import { decodeState, decodeGrid, applyGridDiff, unpackState } from '../shared/sim/netcode.js';
import { speedFactor } from '../shared/sim/pilot.js';
import { crewSpeed, walksFreely, interactTarget } from '../shared/sim/classes.js';
import { moveActor, roomAt } from '../shared/sim/combat.js';
import { norm, readTime } from '../shared/sim/util.js';
import { createRenderer } from './render.js';
import { createUI } from './ui.js';
import { initAudio, sfx, setIntensity, setJukebox, toggleMute, setListener, at, setThemeMusic, ambient, setVolume, getVolumes } from './audio.js';
import { themeSound, themeMusic } from './themes.js';
import { tutorialSteps } from '../shared/sim/tutorial.js';
import { roomCenter } from '../shared/sim/grid.js';
import { drawCrew } from './sprites.js';
import { speak, warmVoice, hasVoice } from './voice.js';
import { gearLevel } from '../shared/sim/gear.js';
import { vanity } from './vanity-store.js';
import { lookFor } from '../shared/vanity.js';

const STEP = 1 / 30;
const INPUT_MS = 50;

export function launchSolo(host, { name = '', onExit, quick, submit, tutorial, skipBasics } = {}) {
  const wrap = mount(host);
  if (tutorial && CLASSES[tutorial]) { initAudio(); return startTutorial(wrap, tutorial, !!skipBasics, name, onExit); }
  if (quick && CLASSES[quick]) { initAudio(); startSolo(wrap, { playerClass: quick, playerName: name }, onExit, name, submit); return; }
  showSplash(wrap, () => showClassSelect(wrap, name, (opts) => startSolo(wrap, opts, onExit, name, submit), onExit));
}

/**
 * Join the game running on the server for an online ship.
 * @returns {{ frame(msg): void, meta(world): void, stop(): void }}
 */
export function launchOnline(host, { net, playerId, actions }) {
  const wrap = mount(host);
  initAudio();
  const session = onlineSession(net, playerId);
  const ctl = runSession(wrap, session, {
    online: true,
    isHost: () => session.world?.hostId === playerId,
    actions,
  });
  return {
    frame: (msg) => session.receive(msg),
    meta: (world) => { session.world = world; ctl.meta(world); },
    stop: () => ctl.stop(),
  };
}

function mount(host) {
  host.innerHTML = '';
  host.classList.add('dig-host');
  const wrap = document.createElement('div');
  wrap.className = 'dig';
  host.append(wrap);
  return wrap;
}

// ---------------------------------------------------------------------------
function showSplash(wrap, next) {
  wrap.innerHTML = `<div class="splash"><h1>Do I Go<span>?</span></h1><p class="tag">${SPLASH}</p><p class="press">click to start</p></div>`;
  const go = () => { initAudio(); removeEventListener('keydown', go); next(); };
  wrap.querySelector('.splash').addEventListener('click', go, { once: true });
  addEventListener('keydown', go, { once: true });
}

function showClassSelect(wrap, name, start, onExit) {
  let pick = 'pilot';
  wrap.innerHTML = `
    <div class="select">
      <h2>Zap is coming of age. Do I go?</h2>
      <p class="muted">Zap the pilot and Angie the engie buy a used two-person digging ship and head for the center of the earth.
        His brother Joe went first. Joe left notes. As the ship grows, more of the crew's 17 classes sign on, and you can switch to any of them at a port.</p>
      <div class="pick">${STARTER_CLASSES.map((k) => `<button class="pc ${k === pick ? 'on' : ''} ${CLASSES[k].troll ? 'troll' : ''}" data-k="${k}" style="--c:${CLASSES[k].color}">
        <canvas width="72" height="72"></canvas><b>${CLASSES[k].name}</b><span>${CLASSES[k].blurb}</span></button>`).join('')}</div>
      <div class="later">${CLASS_ORDER.filter((k) => !STARTER_CLASSES.includes(k)).map((k) => `<span style="--c:${CLASSES[k].color}" title="${CLASSES[k].blurb}">${CLASSES[k].name}</span>`).join('')}</div>
      <form class="go">
        <label>Your name <input name="name" maxlength="16" placeholder="(class default)" value="${(name || '').replace(/"/g, '')}"></label>
        <label>Name your ship <input name="ship" maxlength="32" placeholder="The D-???"></label>
        <button class="big">DIG!</button>
        <button type="button" class="ghost back">Back</button>
      </form>
      <p class="warn hidden">⚠ The Urchid contributes nothing to any cause whatsoever. Solo, that makes this story mode: you win every fight and see every story beat.</p>
    </div>`;
  const draw = () => wrap.querySelectorAll('.pc').forEach((b) => {
    const c = b.querySelector('canvas').getContext('2d'); c.clearRect(0, 0, 72, 72);
    drawCrew(c, { cls: b.dataset.k, x: 36, y: 38, r: 20, facing: -Math.PI / 2, alive: true, id: 3, upgrades: [0, 0, 0], cd: {} }, performance.now() / 1000);
  });
  draw();
  wrap.querySelectorAll('.pc').forEach((b) => b.addEventListener('click', () => {
    pick = b.dataset.k;
    wrap.querySelectorAll('.pc').forEach((x) => x.classList.toggle('on', x === b));
    wrap.querySelector('.warn').classList.toggle('hidden', pick !== 'urchid');
    sfx.ui();
  }));
  wrap.querySelector('.back').addEventListener('click', () => onExit?.());
  wrap.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    start({ playerClass: pick, playerName: f.name.value, shipName: f.ship.value });
  });
}

function startSolo(wrap, opts, onExit, lobbyName, submit) {
  const ctl = runSession(wrap, soloSession(new Game(opts)), {
    online: false,
    submit,
    actions: {
      quit: () => { ctl.stop(); onExit?.(); },
      again: () => { ctl.stop(); launchSolo(wrap.parentElement, { name: lobbyName, onExit, submit }); },
    },
  });
}

/**
 * A tutorial: the real game on a quiet ship, with a panel that says what to do next. Ends with
 * onExit({ done }) (done = they finished every step). Returns { stop } for when the run launches.
 */
function startTutorial(wrap, cls, skipBasics, name, onExit) {
  const g = new Game({ playerClass: ['pilot', 'engineer', 'urchid'].includes(cls) ? cls : 'pilot', playerName: name, tutorial: cls, tutorialSkipBasics: skipBasics });
  let ended = false;
  const end = (done) => { if (ended) return; ended = true; clearInterval(timer); ctl.stop(); onExit?.({ done }); };
  const ctl = runSession(wrap, soloSession(g), { online: false, actions: { quit: () => end(false), again: () => end(false) } });
  const panel = document.createElement('div');
  panel.className = 'g-tut';
  wrap.append(panel);
  const steps = tutorialSteps(cls, skipBasics);
  let shown = -1;
  const draw = () => {
    const st = g.tutorial;
    if (!st) return;
    if (st.done) {
      if (shown === 'done') return; shown = 'done';
      panel.innerHTML = `<div class="tut-head">🎓 Tutorial complete</div><p>You know how to play the <b>${CLASSES[cls].name}</b>. When the host launches the run, you'll be ready.</p><div class="row end"><button class="big" data-tut="back">Back to the lobby</button></div>`;
      return;
    }
    if (shown === st.step) return; shown = st.step;
    const s = steps[st.step];
    panel.innerHTML = `<div class="tut-head">🎓 ${CLASSES[cls].name} tutorial <small>step ${st.step + 1} / ${steps.length}</small></div>
      <h3>${s.title}</h3><p>${s.text}</p>
      <div class="tut-bar"><i style="width:${Math.round((st.step / steps.length) * 100)}%"></i></div>
      <div class="row end">${s.info ? '<button data-tut="next" class="big">Next ▸</button>' : '<button data-tut="skip" class="ghost">Skip this step</button>'}<button data-tut="exit" class="ghost">Exit tutorial</button></div>`;
  };
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tut]'); if (!b) return;
    const what = b.dataset.tut;
    if (what === 'next') g.command(g.player, { t: 'tutorialNext' });
    else if (what === 'skip') g.command(g.player, { t: 'tutorialSkip' });
    else if (what === 'exit') end(false);
    else if (what === 'back') end(true);
    shown = -1; draw();
  });
  const timer = setInterval(draw, 150);
  draw();
  return { stop: () => { if (ended) return; ended = true; clearInterval(timer); ctl.stop(); } };
}

const runSummary = (g, extra) => g.runSummary(extra);

// ---------------------------------------------------------------------------
// Sessions: where the game comes from. Same shape for solo and online.

function soloSession(g) {
  let acc = 0;
  const net = { simMs: 0 };
  return {
    online: false,
    game: () => g,
    me: () => g.player,
    cmd: (c) => g.command(g.player, c),
    setPaused: (on) => { g.paused = on; },
    step(dt, inp) {
      g.setInput(g.player.id, inp);
      acc += dt;
      let steps = 0;
      const t0 = performance.now();
      while (acc >= STEP && steps < 5) { g.update(STEP); acc -= STEP; steps++; }
      if (steps) net.simMs = net.simMs * 0.9 + (performance.now() - t0) / steps * 0.1;
      if (steps >= 5) acc = 0;
    },
    drainFx: () => g.drainFx(),
    stats: () => ({ 'sim tick': `${net.simMs.toFixed(2)} ms` }),
  };
}

function onlineSession(net, playerId) {
  let g = null, grid = null, seats = {};
  const kept = new Map();
  const NS = { frames: 0, bytes: 0, resyncs: 0, on: false, at: performance.now(), fps: 0, kbs: 0 };   // (for the stats overlay)
  let lastN = null;                   // the last frame's number (each one builds on the one before)
  let waiting = false, waitAt = 0;    // waiting for a full frame after missing one             // last copy of each part of the state (server only resends what changed)
  let fxq = [];
  let recvAt = 0, gap = 100;          // ms between the last two frames (for smoothing)
  // Interpolation buffer: the last few snapshots, stamped with the server's game clock. Everything
  // (except you) is drawn a little in the past, sliding between two real snapshots, so uneven
  // network timing never shows up as stutter.
  const snaps = [];                   // { st, pos: Map(id -> [x, y]) }
  let clockOff = null;                // server game time minus local time (seconds), smoothed
  const DELAY = 0.13;                 // how far in the past we draw (a bit more than one frame)
  let sendT = 0, pendingPress = {};
  // Prediction: your own crew member moves the moment you press a key. Each input message has a
  // sequence number; the server says which one it last got (ack) and how long it has applied it
  // (ackT). On every snapshot we start from the server's position and replay what it hasn't seen.
  let seq = 0;
  let hist = [];                      // { seq, t, mx, my, shift } per frame, oldest first
  let pred = null;                    // predicted position, or null when not predicting
  let predId = null;
  const err = { x: 0, y: 0 };         // leftover correction, faded out so fixes don't jump
  // Doors that would open for you count as open while predicting: the server opens them a moment after it
  // sees you coming, and waiting for that (a round trip late) bounced you off every doorway.
  let passG = null, passFor = null;
  const passable = (d) => !d.broken && ((d.owner === 'us' && d.hold !== 'closed') || d.hold === 'open' || (d.owner === 'them' && d.friendly));
  const walkWorld = (gg) => {
    if (passFor !== gg) { passFor = gg; passG = { grid: gg.grid, doors: gg.doors.map((d) => (passable(d) && d.open < 1 ? { ...d, open: 1 } : d)) }; }
    return passG;
  };
  const walk = (gg, c, p, h, t) => {
    const n = norm(h.mx || 0, h.my || 0);
    if (!n.l || t <= 0) return;
    const sp = crewSpeed(gg, c, h);
    const a = { x: p.x, y: p.y, r: c.r, ghostDoors: c.ghostDoors };
    moveActor(walkWorld(gg), a, n.x * sp * t, n.y * sp * t);
    p.x = a.x; p.y = a.y;
  };
  const canPredict = (gg, c) => c && walksFreely(gg, c) && !gg.storyOpen && gg.phase !== 'gameover' && gg.phase !== 'ending';
  const stopPredicting = () => { pred = null; predId = null; hist = []; err.x = err.y = 0; };
  const sendInput = (out) => { out.seq = ++seq; net.sendVolatile({ t: 'in', i: out }); };
  const S = {
    online: true,
    world: null,
    game: () => g,
    me: () => (g ? g.crew.find((c) => c.id === seats[playerId]) || null : null),
    cmd: (c) => net.send({ t: 'cmd', c }),
    chat: (text) => net.send({ t: 'chat', text }),
    setPaused() {},
    release() {
      const me = S.me();
      const out = { mx: 0, my: 0, ax: me ? me.x + 1 : 0, ay: me ? me.y : 0, fire: false, rmb: false, e: false, shift: false, pressed: {} };
      sendInput(out);
      pendingPress = {};
    },
    receive(msg) {
      if (msg.grid) grid = decodeGrid(msg.grid);
      else if (grid) applyGridDiff(grid, msg);
      if (!grid) return;
      // frames build on the last one: a gap (or a piece we never got) means asking for a full one
      const askFull = () => { if (performance.now() - waitAt > 1500) { waitAt = performance.now(); net.send({ t: 'resync' }); NS.resyncs++; } waiting = true; };
      NS.frames++; if (NS.on) NS.bytes += JSON.stringify(msg).length;
      if (!msg.join && msg.n != null && lastN != null && msg.n !== lastN + 1) { askFull(); lastN = null; return; }
      if (waiting && !msg.join) { askFull(); return; }
      if (msg.join) { waiting = false; waitAt = 0; }
      lastN = msg.n ?? null;
      const next = decodeState(unpackState(msg.s, msg.keep, kept), grid);
      if (kept.stale) { kept.stale = false; askFull(); }
      seats = msg.seats || seats;
      const now = performance.now();
      if (g && !msg.join) gap = Math.max(40, Math.min(250, gap * 0.8 + (now - recvAt) * 0.2));
      recvAt = now;
      // stamp this snapshot with the server's clock and remember where everything was
      const st = next.time || 0;
      const sample = st - now / 1000;
      if (clockOff == null || msg.join || Math.abs(sample - clockOff) > 1) clockOff = sample;
      else clockOff += (sample - clockOff) * (sample > clockOff ? 0.25 : 0.05); // late frames pull slowly, early ones quickly
      if (msg.join || (snaps.length && st < snaps[snaps.length - 1].st)) snaps.length = 0;
      const pos = new Map();
      for (const list of [next.crew, next.mobs, next.projs, next.pickups]) for (const e of list) { pos.set(e.id, [e.x, e.y]); e._tx = e.x; e._ty = e.y; }
      if (!snaps.length || st > snaps[snaps.length - 1].st) snaps.push({ st, pos });
      else snaps[snaps.length - 1].pos = pos;
      while (snaps.length > 6) snaps.shift();
      // The pilot's tunnel: rocks fly toward you between frames; the steering slides like everything else.
      const d = next.descent;
      if (d) {
        d._at = now;
        for (const o of d.obstacles || []) { o._z = o.z; o._x = o.x; o._y = o.y; }
        const was = g?.descent?.steer;
        d._sf = was ? { x: was.x, y: was.y } : { ...d.steer };
        d._st = { ...d.steer };
        d.steer = { ...d._sf };
      }
      // Speech bubbles for monsters (Joe) are client-side only.
      if (g) for (const m of next.mobs) { const old = g.mobs.find((x) => x.id === m.id); if (old?.sayT > 0) { m.say = old.say; m.sayT = old.sayT; } }
      // Your own crew member: server position + the inputs it hasn't applied yet.
      const mine = next.crew.find((c) => c.id === seats[playerId]);
      if (pred && mine && mine.id === predId && canPredict(next, mine)) {
        const sx = mine._tx, sy = mine._ty;           // the server's position (before smoothing)
        hist = hist.filter((h) => h.seq > (mine.ack || 0));
        const p = { x: sx, y: sy };
        let skip = mine.ackT || 0;                     // already applied by the server
        for (const h of hist) {
          let t = h.t;
          if (skip > 0) { const s = Math.min(skip, t); skip -= s; t -= s; }
          walk(next, mine, p, h, t);
        }
        const shownX = pred.x + err.x, shownY = pred.y + err.y;
        if (Math.hypot(shownX - p.x, shownY - p.y) > 128) { err.x = err.y = 0; }  // teleported (vent, respawn): jump
        else { err.x = shownX - p.x; err.y = shownY - p.y; }
        pred = p;
        mine.x = pred.x + err.x; mine.y = pred.y + err.y;
        mine._tx = null;                               // not smoothed like the others
        mine._sx = sx; mine._sy = sy;                  // (for debugging: where the server has us)
      } else if (pred) stopPredicting();
      g = next;
      fxq.push(...(msg.fx || []));
    },
    step(dt, inp) {
      if (!g) return;
      const k = Math.min(1, (performance.now() - recvAt) / gap);
      // draw everything at "server time minus a little", between the two snapshots around that moment
      const rt = performance.now() / 1000 + (clockOff || 0) - DELAY;
      let a = null, b = null;
      for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].st <= rt) { a = snaps[i]; b = snaps[i + 1] || null; break; }
      if (!a) { a = snaps[0]; b = null; }
      const f = a && b ? Math.max(0, Math.min(1, (rt - a.st) / Math.max(0.001, b.st - a.st))) : 1;
      for (const list of [g.crew, g.mobs, g.projs, g.pickups]) for (const e of list) {
        if (e._tx == null) continue;
        const pa = a?.pos.get(e.id), pb = b?.pos.get(e.id);
        if (pa && pb && Math.abs(pa[0] - pb[0]) + Math.abs(pa[1] - pb[1]) < 200) { e.x = pa[0] + (pb[0] - pa[0]) * f; e.y = pa[1] + (pb[1] - pa[1]) * f; }
        else if (pb && f >= 0.5) { e.x = pb[0]; e.y = pb[1]; }
        else if (pa) { e.x = pa[0]; e.y = pa[1]; }
        else { e.x = e._tx; e.y = e._ty; }  // brand new: show where the server has it
      }
      for (const m of g.mobs) if (m.sayT > 0) m.sayT -= dt;
      const d = g.descent;
      if (d?._at && g.phase === 'descent' && !d.stranded && !g.storyOpen) {
        const el = Math.min(0.3, (performance.now() - d._at) / 1000);
        const spd = speedFactor(g) * (d.boost ? 1.6 : 1) * (g.speed || 1);
        for (const o of d.obstacles) { o.z = o._z - el * 0.55 * spd; o.x = o._x + (o.vx || 0) * el; o.y = o._y + (o.vy || 0) * el; }
        d.steer.x = d._sf.x + (d._st.x - d._sf.x) * k; d.steer.y = d._sf.y + (d._st.y - d._sf.y) * k;
      }
      // your own crew member moves right away
      const me = S.me();
      if (canPredict(g, me)) {
        if (!pred || predId !== me.id) { pred = { x: me.x, y: me.y }; predId = me.id; hist = []; err.x = err.y = 0; }
        const h = { seq: seq + 1, t: dt, mx: inp.mx, my: inp.my, shift: inp.shift };  // goes out with the next message
        hist.push(h);
        if (hist.length > 240) hist.shift();
        walk(g, me, pred, h, dt);
        const fade = Math.exp(-dt * 10);
        err.x *= fade; err.y *= fade;
        me.x = pred.x + err.x; me.y = pred.y + err.y;
        me.facing = Math.atan2(inp.ay - me.y, inp.ax - me.x);
        me.moving = !!(inp.mx || inp.my);
        me._tx = null;
      } else if (pred) stopPredicting();
      // controls: ~20×/s (always, so the server's ack keeps up), and right away when an ability key was pressed
      Object.assign(pendingPress, inp.pressed);
      sendT -= dt * 1000;
      if (sendT <= 0 || Object.keys(pendingPress).length > 0) {
        sendInput({ ...inp, pressed: pendingPress });
        sendT = INPUT_MS;
        pendingPress = {};
      }
    },
    drainFx: () => { const q = fxq; fxq = []; return q; },
    stats: () => {
      NS.on = true;
      const now = performance.now(), s = (now - NS.at) / 1000;
      if (s >= 1) { NS.fps = NS.frames / s; NS.kbs = NS.bytes / 1024 / s; NS.frames = 0; NS.bytes = 0; NS.at = now; }
      return { 'server frames': `${NS.fps.toFixed(1)}/s`, 'frame gap': `${Math.round(gap)} ms`, 'download': `${NS.kbs.toFixed(1)} KB/s`, 'resyncs': NS.resyncs, 'snapshots held': snaps.length };
    },
  };
  return S;
}

// ---------------------------------------------------------------------------
function runSession(wrap, session, { online, isHost = () => false, actions = {}, submit }) {
  wrap.innerHTML = '';
  const uiRoot = document.createElement('div');
  uiRoot.className = 'g-root' + (online ? ' online' : '');
  wrap.append(uiRoot);
  const wait = document.createElement('div');
  wait.className = 'g-wait';
  wait.textContent = 'Boarding…';
  if (online) wrap.append(wait);
  let me = null;
  let running = true;
  const flag = (k) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
  const view = { stats: flag('doigo.stats'), autoDig: flag('doigo.autodig'), pilot: false, aim: null, focus: null, noShake: (() => { try { return localStorage.getItem('doigo.noshake') === '1'; } catch { return false; } })() };

  const ui = createUI(uiRoot, {
    game: () => session.game(), me: () => me,
    cmd: (c) => session.cmd(c),
    chat: (text) => session.chat?.(text),
    sfx, getVolumes, setVolume,
    online, isHost, vanity,
    ui: (what, act) => {
      if (what === 'upgrades') ui.openModal('upgrades');
      if (what === 'crew') ui.openModal('crew');
      if (what === 'help') ui.openModal('help');
      if (what === 'vanity') ui.openModal('vanity', {});
      if (what === 'mute') ui.toast(toggleMute() ? 'Sound off' : 'Sound on');
      if (what === 'stats') { view.stats = !view.stats; try { localStorage.setItem('doigo.stats', view.stats ? '1' : '0'); } catch {} statsEl.classList.toggle('hidden', !view.stats); ui.render(true); }
      if (what === 'autodig') { view.autoDig = !view.autoDig; try { localStorage.setItem('doigo.autodig', view.autoDig ? '1' : '0'); } catch {} ui.toast(view.autoDig ? '⛏ Auto-dig on: the ship undocks and keeps digging on its own after a fight' : 'Auto-dig off'); ui.render(true); }
      if (what === 'shake') { view.noShake = !view.noShake; try { localStorage.setItem('doigo.noshake', view.noShake ? '1' : '0'); } catch {} ui.toast(view.noShake ? 'Screen shake off' : 'Screen shake on'); ui.render(true); }
      if (what === 'target') ui.panelTarget(act.target);
      if (what === 'release') { session.cmd({ t: 'release', type: act.type }); setTimeout(() => ui.render(true), 150); }
      if (what === 'quit' || what === 'save') actions.quit?.();
      if (what === 'again') actions.again?.();
      if (['leave', 'restart', 'shelve', 'destroy'].includes(what)) { ui.closeModal(); actions[what]?.(); }
    },
    onClose: () => session.setPaused(false),
    highScores: (game, score) => {
      // solo runs go on the shared leaderboard too (online runs are recorded by the server)
      const key = `${game.seed}|${game.ship.name}`;
      if (!online && submit && submitted !== key) { submitted = key; try { submit(runSummary(game, { solo: true, playerName: game.player?.name })); } catch {} }
      // a finished solo run pays Style into the account (online runs are paid by the server)
      if (!online && !game.tutorial && styled !== key) { styled = key; vanity.run(key, score, game.phase === 'ending'); }
      return saveScore(game, score);
    },
  });
  let submitted = null, styled = null, lookKey = null;
  const renderer = createRenderer(ui.canvas);

  // ---- input
  const keys = new Set();
  const pressed = {};
  const mouse = { x: 0, y: 0, l: false, r: false };
  // a menu that pauses the game (solo: Esc, help, upgrades, crew) blocks the controls: there's nothing to defend
  // against. Any other menu (a station, the port, a vote, the trader...) stays open while you move, shoot and
  // use abilities: click past it onto the game to fight.
  const PAUSING = ['help', 'pause', 'upgrades', 'crew', 'vanity'];
  const blocking = () => ui.isOpen() && !online && PAUSING.includes(ui.kind());
  let clankT = 0;
  /** Trying to fight while a menu is in the way: a clank, and a reminder. */
  const menuClank = () => { sfx.clank?.(); if (performance.now() - clankT > 2500) { clankT = performance.now(); ui.toast('🔧 A menu is open (Esc closes it)'); } };
  const onKey = (e, down) => {
    if (e.target.tagName === 'INPUT') return;
    if (!me) return;
    const k = e.code;
    if (down && !e.repeat && ui.isOpen() && ui.keyNav(k)) { e.preventDefault(); return; }
    // downed: choose where to get back up
    if (down && !e.repeat && !me.alive && !ui.isOpen() && ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(k)) {
      session.cmd({ t: 'spawnPick', d: k === 'KeyA' || k === 'ArrowLeft' ? -1 : 1 }); sfx.uiHover(); e.preventDefault(); return;
    }
    if (down && !e.repeat) {
      if (k === 'Escape') {
        if (view.pilot) { session.cmd({ t: 'helm', on: false }); return; }
        if (ui.isOpen()) { if (['panel', 'upgrades', 'help', 'pause', 'crew', 'port', 'vanity'].includes(ui.kind())) { ui.closeModal(); session.setPaused(false); } }
        else if (me.cls === 'urchid' && me.ghost != null) session.cmd({ t: 'ghostOff' });   // ghost mode: Esc brings the camera home first
        else { ui.openModal('pause'); session.setPaused(true); }
        e.preventDefault(); return;
      }
      if (k === 'Enter' && online && !ui.isOpen()) { e.preventDefault(); ui.openChat(); return; }
      if (k === 'Tab') { e.preventDefault(); if (ui.kind() === 'upgrades') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('upgrades'); return; }
      if (k === 'KeyH' && !ui.isOpen()) { ui.openModal('help'); return; }
      if (k === 'KeyC') { if (ui.kind() === 'crew') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('crew'); return; }
      if (k === 'KeyM') { renderer.cam.minimap = renderer.cam.minimap === false; view.minimapOff = renderer.cam.minimap === false; return; }   // (the minimap: no more whole-ship overview)
      if (k === 'KeyL' && !ui.isOpen()) { session.cmd({ t: 'seal' }); return; }
      if (k === 'KeyE' && view.pilot) { session.cmd({ t: 'helm', on: false }); return; }
      // E with a menu open: it closes, and if you're standing at something else (a console, another chest)
      // that opens instead (the old menu used to hang around in front of the new one)
      if (k === 'KeyE' && ui.kind() === 'panel') {
        const g = session.game(), d = ui.data(), tgt = g && interactTarget(g, me);
        const same = !tgt || tgt.kind === 'none' || (d && ((d.vent != null && tgt.obj?.id === d.vent) || (d.room != null && tgt.obj === g.rooms[d.room])));
        ui.closeModal();
        if (same) return;
      } else if (k === 'KeyE' && ['inventory', 'upgrades', 'crew', 'catalog', 'kart', 'tunnel', 'help', 'vanity'].includes(ui.kind())) { ui.closeModal(); session.setPaused(false); }
      if (['KeyQ', 'KeyF', 'KeyR', 'KeyG', 'Space'].includes(k) && blocking()) { menuClank(); return; }
      if (k === 'KeyT' && me.cls === 'commando' && me.alive) { if (ui.kind() === 'tunnel') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('tunnel'); return; }
      if (k === 'KeyG' && me.cls === 'mrclean' && gearLevel(me, 'kart') && me.alive) { if (me.kart) session.cmd({ t: 'kart', room: null }); else if (ui.kind() === 'kart') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('kart'); return; }
      if (k === 'KeyI') { if (ui.kind() === 'inventory') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('inventory'); return; }
      if (k === 'KeyK' && me.cls === 'trainer') { if (ui.kind() === 'catalog') ui.closeModal(); else if (!ui.isOpen() || ui.kind() === 'panel') ui.openModal('catalog'); return; }
      if (['KeyQ', 'KeyF', 'KeyE', 'KeyR', 'KeyG', 'KeyX', 'KeyB', 'Space'].includes(k)) pressed[{ KeyQ: 'q', KeyF: 'f', KeyE: 'e', KeyR: 'r', KeyG: 'g', KeyX: 'x', KeyB: 'b', Space: 'space' }[k]] = true;
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (down) keys.add(k); else keys.delete(k);
  };
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false);
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const cv = ui.canvas;
  const mm = (e) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
  // (a quick tap that starts and ends between two frames still counts as one shot / one swing)
  let tapL = false, tapR = false;
  // (clicking out in the world closes a menu that's just in the way: the inventory, a console, the upgrades...)
  const CLICK_CLOSES = ['panel', 'inventory', 'upgrades', 'crew', 'catalog', 'kart', 'tunnel', 'help'];
  const md = (e) => { initAudio(); if (e.button === 0 && ui.isOpen() && CLICK_CLOSES.includes(ui.kind())) { ui.closeModal(); session.setPaused(false); return; } if (blocking()) { menuClank(); return; } if (e.button === 0) { mouse.l = true; tapL = true; } if (e.button === 2) { mouse.r = true; tapR = true; pressed.rmb = true; } };
  const mu = (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; };
  cv.addEventListener('mousemove', mm); cv.addEventListener('mousedown', md); addEventListener('mouseup', mu);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('wheel', (e) => { e.preventDefault(); renderer.cam.zoom = Math.max(0.5, Math.min(2.6, renderer.cam.zoom * (e.deltaY > 0 ? 0.9 : 1.1))); }, { passive: false });
  // Switching away stops the frame loop, so tell the server to let go of every key right now.
  const blur = () => { keys.clear(); mouse.l = mouse.r = false; session.release?.(); };
  const hidden = () => { if (document.hidden) blur(); };
  addEventListener('blur', blur);
  document.addEventListener('visibilitychange', hidden);

  function buildInput() {
    const aim = renderer.screenToWorld(mouse.x, mouse.y);
    view.aim = aim;
    if (blocking()) return { mx: 0, my: 0, ax: aim.x, ay: aim.y, pressed: {} };
    const k = (a, b) => keys.has(a) || keys.has(b);
    const inp = {
      mx: (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0),
      my: (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0),
      ax: Math.round(aim.x), ay: Math.round(aim.y),
      fire: (mouse.l || tapL), rmb: (mouse.r || tapR),
      e: keys.has('KeyE') && !view.pilot, r: keys.has('KeyR') && !view.pilot, v: keys.has('KeyV') && !view.pilot, shift: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      pressed: { ...pressed },
    };
    for (const key in pressed) delete pressed[key];
    tapL = tapR = false;
    return inp;
  }

  /** Can you hear someone talk from here? 2: same room (clear), 1: the room next door or close by (muffled), 0: no. */
  function earshot(g, ear, a) {
    const d = Math.hypot(a.x - ear.x, a.y - ear.y);
    const ra = roomAt(g, ear), rb = roomAt(g, a);
    if (ra >= 0 && ra === rb) return d < 900 ? 2 : 1;
    if (ra < 0 && rb < 0) return d < 260 ? 2 : d < 420 ? 1 : 0;   // (out in the tunnels, on the island)
    return d < 230 ? 2 : d < 440 ? 1 : 0;
  }

  // ---- loop
  let lastT = performance.now(), uiT = 0, lastHp = null, lastMeId = null;
  const perf = { n: 0, ms: 0, worst: 0, acc: 0 };
  let autoDigAt = 0;
  const statsEl = document.createElement('div'); statsEl.className = 'g-stats' + (view.stats ? '' : ' hidden'); wrap.appendChild(statsEl);
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const g = session.game();
    me = session.me();
    if (!g || !me) { if (online) wait.classList.remove('hidden'); return; }
    wait.classList.add('hidden');
    if (me.id !== lastMeId) { lastMeId = me.id; lastHp = me.hp; }
    if (!online) g.paused = ['help', 'pause', 'upgrades', 'crew', 'vanity'].includes(ui.kind());
    // wear what the account says (it changes when you switch class, buy, or put something on)
    const lk = `${me.id}|${me.cls}|${vanity.version()}`;
    if (lk !== lookKey) { lookKey = lk; session.cmd({ t: 'setLook', look: lookFor(vanity.get(), me.cls) }); }
    view.pilot = me.cls === 'pilot' && me.atHelm && g.phase === 'descent' && me.alive;
    session.step(dt, buildInput());
    const cur = session.game();
    me = session.me() || me;
    // sounds come from where things happen: left/right and quieter further away
    setListener(me.x, me.y);
    for (const e of session.drainFx()) { at(e.x, e.y); handleFx(e, cur); at(null); }
    if (me.hp < lastHp - 0.5 && me.alive) sfx.hurt();
    lastHp = me.hp;
    ambience(cur, dt);
    for (const c of cur.crew) warmVoice(c.cls);   // (the voices of whoever is aboard, loaded ahead of time)
    if (!online) for (const m of cur.mobs) if (m.sayT > 0) m.sayT -= dt;
    // camera focus: urchid ghost mode, or (while you're down) the room you'll get back up in
    view.focus = me.cls === 'urchid' && me.ghost ? cur.crew.find((c) => c.id === me.ghost) : null;
    if (!me.alive && view.spawnRoom != null && cur.rooms[view.spawnRoom]) view.focus = roomCenter(cur.rooms[view.spawnRoom]);
    const r0 = performance.now();
    renderer.frame(cur, me, dt, view);
    perf.n++; perf.ms += performance.now() - r0; perf.worst = Math.max(perf.worst, dt * 1000); perf.acc += dt;
    if (view.stats && perf.acc >= 0.5) {
      const S = { fps: (perf.n / perf.acc).toFixed(0), 'draw': `${(perf.ms / perf.n).toFixed(1)} ms`, 'worst frame': `${perf.worst.toFixed(0)} ms`, ...(session.stats?.() || {}),
        phase: `${cur.phase} · level ${cur.level} · ${cur.depthKm} km`, crew: cur.crew.length, 'enemies': cur.mobs.filter((m) => m.alive && m.team === 'enemy').length, 'mobs': cur.mobs.length,
        'shots': cur.projs.length, 'pickups': cur.pickups.length, 'objects': cur.objs.length, 'rooms': cur.rooms.length, 'ships': (cur.enemyShips || []).filter((s) => !s.gone).length };
      statsEl.innerHTML = Object.entries(S).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
      perf.n = 0; perf.ms = 0; perf.worst = 0; perf.acc = 0;
    } else if (!view.stats && perf.acc >= 0.5) { perf.n = 0; perf.ms = 0; perf.worst = 0; perf.acc = 0; }
    // auto-dig (solo): once a fight's over, undock and keep digging without being asked
    if (view.autoDig && !online && cur.phase === 'aftermath' && cur.phaseT > 4 && !(autoDigAt > performance.now() - 3000)) { autoDigAt = performance.now(); session.cmd({ t: 'continue' }); }
    uiT -= dt;
    if (uiT <= 0) { uiT = 0.1; ui.update(cur, me, view); }
    setIntensity(cur.phase === 'encounter' || cur.mobs.some((m) => m.alive && m.team === 'enemy') ? 1 : 0, cur.tier);
    // a party ship alongside: its disco music plays through our ship too
    setJukebox((cur.enemyShips || []).some((s) => s.kind === 'party' && s.docked && !s.done) ? 2 : cur.ship?.jukebox || 0);
    themedShipAudio(cur, dt);
    // somebody nearby on the fire hose: the rush of it
    if (cur.crew.some((c) => c.hosing > 0 && Math.hypot(c.x - me.x, c.y - me.y) < 520)) ambient(() => sfx.hose());
  }
  requestAnimationFrame(loop);

  // Themed ships: step aboard one (or into its tunnel) and its game's music takes over; its crew
  // mutter their lines now and then while they're around.
  let tauntT = 4;
  function themedShipAudio(g, dt) {
    const es = me?.alive !== false && (g.enemyShips || []).find((s) => s.theme && s.docked && !s.gone && g.onEnemyShip(s, me));
    // (a docked ship whose music has taken over the whole ship plays everywhere, until it's destroyed or gone)
    const loud = g.musicShip != null && (g.enemyShips || []).find((s) => s.id === g.musicShip && !s.gone && !s.destroyed);
    const ship = es || loud;
    setThemeMusic(ship ? themeMusic(ship.theme, ship.id) : null);
    tauntT -= dt;
    if (tauntT > 0) return;
    tauntT = 5 + Math.random() * 7;
    let best = null, bd = 700 * 700;
    for (const m of g.mobs) if (m.alive && m.theme) { const d = (m.x - me.x) ** 2 + (m.y - me.y) ** 2; if (d < bd) { bd = d; best = m; } }
    if (best) themeSound(best.theme, 'taunt', best.x, best.y, { gap: 3000, vol: 0.8 });
  }

  // Loops that come from the world itself: fires crackle (from wherever they are), repairs whirr like gears.
  let fireT = 0, gearT = 0;
  function ambience(g, dt) {
    fireT -= dt; gearT -= dt;
    if (fireT <= 0) {
      fireT = 0.09 + Math.random() * 0.12;
      let best = null, bd = 700 * 700;
      const fires = g.objs.filter((o) => o.kind === 'fire');
      for (const o of fires) { const d = (o.x - me.x) ** 2 + (o.y - me.y) ** 2; if (d < bd) { bd = d; best = o; } }
      if (best) { const pickOne = fires.length > 1 && Math.random() < 0.4 ? fires[(Math.random() * fires.length) | 0] : best; at(pickOne.x, pickOne.y); ambient(() => sfx.burn(Math.min(1, fires.length / 6))); at(null); }
    }
    if (gearT <= 0) {
      gearT = 0.11;
      for (const c of g.crew) if (c.repairing > 0 && c.alive && Math.hypot(c.x - me.x, c.y - me.y) < 520) { at(c.x, c.y); ambient(() => sfx.gear()); at(null); break; }
    }
  }

  function handleFx(e, g) {
    renderer.onFx(e, g);
    ui.onFx(e, g, me);
    switch (e.t) {
      case 'shot': sfx.shot(e.w); break;
      case 'eshot': if (!(e.th && Math.random() < 0.5 && themeSound(e.th, 'shoot', e.x, e.y, { gap: 180, vol: 0.6 }))) sfx.eshot(e.w); break;
      case 'swing': if (e.cls === 'trainer') sfx.whip(); else sfx.swing(e.cls); break;
      case 'dash': sfx.dash(); break;
      case 'caw': sfx.caw(); break;
      case 'backstab': sfx.stab(); break;
      case 'xp': if (e.crew === me.id) sfx.xp(); break;
      case 'roomclean': sfx.hallelujah(); break;
      case 'shipdie': for (let k = 0; k < 6; k++) setTimeout(() => sfx.boom?.(60 + k * 10), 150 + k * 380); setTimeout(() => sfx.boom?.(160), 2400); break;
      case 'heckle': if (Math.random() < 0.5) sfx.laugh?.(); break;
      case 'squid': sfx.gulp?.(); sfx.mainevent?.(); break;
      case 'slam': sfx.stomp?.(); sfx.crunch?.(); break;
      case 'squidgold': sfx.secret?.(); break;
      case 'squiddie': sfx.creatureDie?.(); sfx.victory?.(); break;
      case 'motherload': sfx.fanfare?.(); break;
      case 'help': sfx.helpcall?.(); break;
      case 'rammed': sfx.boom?.(120); sfx.crunch?.(); break;
      case 'shipahead': sfx.alarm?.(); break;
      case 'dockmarch': sfx.dockMarch?.(); break;
      case 'catapult': sfx.whip?.(); sfx.clang?.(); break;
      case 'ramming': sfx.alarm?.(); break;
      case 'shipram': sfx.shipRam?.(e.stance === 'ram'); break;
      case 'sided': if (e.help) sfx.fanfare?.(); else sfx.alarm?.(); break;
      case 'hazard': if (e.id === 'dirtstorm') sfx.wave?.(); else if (e.id === 'leak') sfx.hiss?.(); else if (e.id === 'rockfall') sfx.stomp?.(); break;
      case 'blessing': sfx.chorus(); break;
      case 'giggle': sfx.giggle(); break;
      case 'splash': sfx.splash(); break;
      case 'plasmahit': sfx.plasma(); break;
      case 'plasmadown': sfx.plasma(); sfx.boom?.(60); break;
      case 'gold': sfx.gold(); break;
      case 'goldraid': sfx.alarm?.(); break;
      case 'flag': sfx.flag(); break;
      case 'rested': if (e.crew === me.id) { sfx.rested(); ui.toast('😴 Fully rested! Back to it.'); } break;
      case 'meal': if (e.crew === me.id) sfx.eat(); break;
      case 'gunfound': sfx.gunfound(); break;
      case 'hit': if (e.team !== 'crew') { sfx.hit(); if (e.th) themeSound(e.th, 'hurt', e.x, e.y, { gap: 260, vol: 0.7 }); } break;
      case 'boom': sfx.boom(e.r); break;
      case 'pickup': sfx.pickup(e.kind); break;
      case 'clink': sfx.clink(); break;
      case 'door': sfx.door(e.blast); break;
      case 'laugh': sfx.laugh(); break;
      case 'docked': sfx.docked(); break;
      case 'fire': sfx.fire(); break;
      case 'spray': sfx.spray(); break;
      case 'seal': sfx.seal(); sfx.alarm(); break;
      case 'alarm': sfx.alarm(); break;
      case 'dig': sfx.dig(); break;
      case 'pop': sfx.pop(); break;
      case 'blow': sfx.blow(); break;
      case 'saw': sfx.saw(); break;
      case 'zap': sfx.zap(); break;
      case 'clang': sfx.clang(); break;
      case 'fixed': sfx.fixed(); break;
      case 'bang': sfx.bang(); break;
      case 'claw': sfx.claw(e.big); if (e.th && Math.random() < 0.3) themeSound(e.th, 'taunt', e.mx ?? e.x, e.my ?? e.y, { gap: 2500, vol: 0.75 }); break;
      case 'flame': sfx.flame(); break;
      case 'vent': sfx.vent(); break;
      case 'capture': sfx.capture(); break;
      case 'respawn': sfx.respawn(); break;
      case 'spark': sfx.spark(); break;
      case 'slots': if (e.crew === me.id) sfx.slots(e.win); break;
      case 'victory': sfx.victory(); break;
      case 'gameover': sfx.defeat(); break;
      case 'dfire': sfx.dfire(e.who, e.w); if (e.blocked) setTimeout(() => sfx.bubbleHit(), 560 + (e.delay || 0) * 1000); break;
      case 'impact': sfx.impact(); break;
      case 'down': if (!hasVoice(e.cls)) sfx.deathYell(e.cls); break;   // (a recorded voice yells its own death line)
      case 'die': if (!(e.th && themeSound(e.th, 'die', e.x, e.y, { gap: 90 }))) sfx.creatureDie(e.voice, e.big); break;
      case 'themedock': themeSound(e.theme, 'taunt', e.x, e.y, { gap: 0, vol: 1 }); break;
      case 'chomp': sfx.chomp(); break;
      case 'gulp': sfx.gulp(); break;
      case 'crunch': sfx.crunch(); break;
      case 'stomp': sfx.stomp(); break;
      case 'burrow': sfx.burrow(); break;
      case 'teleport': sfx.nova?.(); break;
      case 'itemget': if (e.mythic || e.kind === 'part' || (e.r || 0) >= 5) sfx.secret?.(); else if (e.crew === me.id) sfx.candy?.(); break;
      case 'mythic': sfx.fanfare?.(); setTimeout(() => sfx.hallelujah?.(), 700); break;
      case 'lootrun': sfx.alarm?.(); break;
      case 'blastoff': sfx.nuke?.(); break;
      case 'kart': sfx.dash?.(); break;
      case 'squeak': if (Math.hypot(e.x - me.x, e.y - me.y) < 380) sfx.squeak(); break;
      case 'dirtfall': sfx.trickle(); if (e.first) sfx.burrow(); break;
      case 'grind': sfx.grind(e.k || 0); break;
      case 'thump': sfx.thump(e.k || 0); break;
      case 'burstup': sfx.forced(); break;
      case 'panelburst': sfx.tear(); break;
      case 'splat': sfx.splat(); break;
      case 'sploosh': sfx.sploosh(); break;
      case 'shatter': sfx.shatter(); sfx.sploosh(); break;
      case 'hiss': sfx.hiss(); break;
      case 'tipover': sfx.tipover(); break;
      case 'hosegrab': case 'hosedrop': if (e.crew === me.id) sfx.hosegrab(); break;
      case 'wave': sfx.wave(); break;
      case 'nova': sfx.nova(); break;
      case 'nuke': sfx.nuke(); break;
      case 'coconut': sfx.coconut(); break;
      case 'secret': if (e.crew === me.id) sfx.secret(); break;
      case 'virus': sfx.virus(); break;
      case 'candy': if (e.crew === me.id) sfx.candy(); break;
      case 'event': sfx.event(e.good); break;
      case 'mainevent': sfx.mainevent(); break;
      case 'mission': if (e.crew === me.id) sfx.mission(); break;
      case 'fuse': sfx.fuse(); break;
      case 'reactorbreach': sfx.alarm?.(); sfx.nuke?.(); break;
      case 'fling': sfx.boom?.(140); sfx.deathYell?.(g.crew.find((c) => c.id === e.id)?.cls); break;
      case 'crashland': sfx.crunch?.(); sfx.fire?.(); break;
      case 'birthday': sfx.fanfare?.(); setTimeout(() => sfx.birthday?.(), 900); break;
      case 'confetti': if (Math.random() < 0.3) sfx.pop?.(); break;
      case 'boing': if (Math.random() < 0.35) sfx.pop?.(); break;
      case 'chain': sfx.zap(); break;
      case 'elem': sfx.elem(e.elem); break;
      case 'ability': if (e.id === 'pounce' || e.id === 'howl') sfx.bark(); if (e.id === 'insult') sfx.insult(); break;
      case 'say': {
        const a = g.crew.find((c) => c.id === e.id) || g.mobs.find((m) => m.id === e.id);
        if (a && !a.cls) { a.say = e.text; a.sayT = readTime(e.text); }
        // a recorded voice if there is one (crew by class; everyone else by who they are), else the synth chirp
        const vk = a?.cls || (a?.isJoe ? 'joe' : a?.guest ? 'partyguest' : a?.hoarder ? 'shipeater' : a?.thief ? `thief.${a.thief}` : a?.event ? a.event : 'boarder');
        // you only hear people in your room, clearly, or close by in the next room over, muffled through the wall
        const ear = view.focus || me, hear = a ? earshot(g, ear, a) : 0;
        if (!hear) break;
        if (speak(vk, a.id, e.text, a.x, a.y, { muffle: hear === 1 })) break;
        if (a.alive !== false) { at(a.x, a.y); if (a.cls) sfx.chirp(a.cls); else if (!a.isJoe) sfx.grunt(); at(null); }
        break;
      }
      case 'switch': me = session.me() || me; break;
      case 'ending': sfx.victory(); break;
      // every star and every secret star maxed: the hot vanity shop, which nobody ever mentioned, opens
      case 'vanityUnlock': if (e.crew === me.id) { const had = vanity.get().classes.includes(e.cls); vanity.unlock(e.cls); sfx.secret?.(); setTimeout(() => sfx.fanfare?.(), 400); if (!had) ui.openModal('vanity', { reveal: e.cls }); } break;
    }
  }

  function stop() {
    running = false;
    removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('mouseup', mu); removeEventListener('blur', blur);
    document.removeEventListener('visibilitychange', hidden);
  }

  // first run: show controls
  try { if (!localStorage.getItem('doigo.seenHelp')) { localStorage.setItem('doigo.seenHelp', '1'); setTimeout(() => { if (running && !ui.isOpen()) ui.openModal('help'); }, 5600); } } catch {}
  // debug handle
  window.__dig = session;

  return { stop, meta: (w) => ui.setWorld?.(w) };
}

// ---------------------------------------------------------------------------
function saveScore(g, score) {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('doigo.scores') || '[]'); } catch {}
  const key = `${g.ship.name}|${g.seed}`;
  if (!saveScore.saved?.has(key)) {
    (saveScore.saved ||= new Map()).set(key, { ship: g.ship.name, score, result: g.phase === 'ending' ? (g.joe.state === 'saved' ? 'reached the core with Joe' : 'reached the core') : `lost at -${g.depthKm}km`, arms: g.phase === 'ending' && g.joe.state === 'saved', at: Date.now() });
    list.push(saveScore.saved.get(key));
    list.sort((a, b) => b.score - a.score);
    list = list.slice(0, 10);
    try { localStorage.setItem('doigo.scores', JSON.stringify(list)); } catch {}
  }
  const mine = saveScore.saved.get(key);
  return list.map((s) => ({ ...s, mine: s.at === mine.at }));
}
