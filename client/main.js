import { Net, loadIdentity, saveIdentity } from './net.js';
import { launchSolo, launchOnline } from './game/app.js';
import { sfx, initAudio } from './game/audio.js';
import { CLASSES, CLASS_ORDER } from './shared/sim/data.js';
import { vanity } from './game/vanity-store.js';   // (main.js sits at the site root, next to /shared)

// menus sound like digging: hover a button for a scoop of dirt, click it for a shovel clank
let hovered = null;
document.addEventListener('mouseover', (e) => {
  const b = e.target.closest?.('button, [data-act], .node, .cls, .lb-row, .tab');
  if (b && b !== hovered && !b.disabled) sfx.uiHover();
  hovered = b;
});
document.addEventListener('click', (e) => {
  initAudio();
  const b = e.target.closest?.('button, .lb-row');
  if (b && !b.disabled && !b.closest('.g-card, .g-actions, .g-spawn, .pick')) sfx.ui();   // (those play their own click)
}, true);

const $ = (id) => document.getElementById(id);

// ---------- the splash: the center of the earth, spewing dirt at you. DO I GO? ----------
// Thousands of chunks of earth (clods, rocks, glinting gems, glowing embers) fly out of a molten glow at
// the core, straight at the screen. Dig-ships lurk off in the dark, digging their own way down. The core
// pulses, and now and then the whole thing rumbles and coughs out a burst.
(function splash() {
  let seen = false; try { seen = sessionStorage.getItem('doigo.splashed') === '1'; } catch {}
  const el = $('splash'); if (!el || seen) return;
  el.classList.remove('hidden');
  const cv = $('splash-cv'), c = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, run = true, last = performance.now(), t = 0, shake = 0, rumbleT = 3;
  const fit = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };
  fit(); addEventListener('resize', fit);
  const R = Math.random;
  const pick = (a) => a[(R() * a.length) | 0];
  // the earth's palette: soils, clays, rock, and the odd gem or ember
  const SOILS = ['#5a3a22', '#6e4528', '#7a5030', '#8a5a2e', '#4a2e1a', '#9a6a3a', '#6a3a26', '#a0522d', '#7d4a2a', '#5e4636', '#8b6b4a', '#3e2a1c'];
  const ROCKS = ['#6a6058', '#585048', '#7a7068', '#4a423c'];
  const GEMS_ = ['#a060e0', '#e02040', '#f4c542', '#5ec8e8', '#40d080', '#ff70c0'];
  const EMBERS = ['#ff7a20', '#ffb030', '#ff4a10', '#ffd060'];
  const N = 1600;
  const chunks = [];
  const make = (fresh) => {
    const r = R();
    const kind = r < 0.06 ? 'gem' : r < 0.16 ? 'ember' : r < 0.32 ? 'rock' : 'soil';
    return {
      a: R() * Math.PI * 2,               // which way out from the core
      off: 0.02 + R() * 0.55,             // how far off the center line it travels (spreads them out)
      z: fresh ? 0.05 + R() * 0.95 : 0.9 + R() * 0.1,   // depth: 1 = deep down at the core, 0 = right at the glass
      v: 0.11 + R() * 0.16,               // speed toward us
      s: kind === 'rock' ? 3 + R() * 6 : kind === 'gem' ? 1.6 + R() * 2 : kind === 'ember' ? 0.9 + R() * 1.4 : 1.6 + R() * 5,
      spin: R() * 6, vs: (R() - 0.5) * 6, sides: 5 + ((R() * 4) | 0), wob: R() * 10,
      kind, col: kind === 'gem' ? pick(GEMS_) : kind === 'ember' ? pick(EMBERS) : kind === 'rock' ? pick(ROCKS) : pick(SOILS),
    };
  };
  for (let k = 0; k < N; k++) chunks.push(make(true));
  // the dig-ships off in the dark: silhouettes with a drill, a few lit portholes, a blinking light, a dirt trail
  const ships = Array.from({ length: 5 }, (_, k) => ({ a: (k / 5) * Math.PI * 2 + R() * 0.8, d: 0.25 + R() * 0.35, z: 0.55 + R() * 0.4, sp: (R() < 0.5 ? -1 : 1) * (0.03 + R() * 0.05), bob: R() * 6, size: 0.8 + R() * 0.6, blink: R() * 3 }));

  const proj = (x, y, z) => { const k = 1 / Math.max(0.02, z); return { x: W / 2 + x * W * 0.5 * k * 0.35, y: H * 0.42 + y * H * 0.5 * k * 0.35, k }; };
  const drawChunk = (q, x, y, size, alpha) => {
    c.globalAlpha = alpha;
    if (q.kind === 'ember') {
      const g = c.createRadialGradient(x, y, 0, x, y, size * 2.6); g.addColorStop(0, q.col); g.addColorStop(1, 'rgba(255,90,20,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, size * 2.6, 0, 7); c.fill();
      c.fillStyle = '#fff2c0'; c.beginPath(); c.arc(x, y, size * 0.6, 0, 7); c.fill();
      return;
    }
    c.save(); c.translate(x, y); c.rotate(q.spin);
    c.fillStyle = q.col; c.beginPath();
    for (let k = 0; k < q.sides; k++) { const an = k / q.sides * Math.PI * 2, rr = size * (0.7 + 0.3 * Math.sin(k * 2.7 + q.wob)); c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
    c.closePath(); c.fill();
    if (q.kind === 'gem') { c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(-size * 0.3, -size * 0.5, size * 0.35, size * 0.35); }
    else if (size > 4) { c.fillStyle = 'rgba(255,220,170,.12)'; c.beginPath(); c.arc(-size * 0.3, -size * 0.3, size * 0.35, 0, 7); c.fill(); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(size * 0.25, size * 0.3, size * 0.4, 0, 7); c.fill(); }
    c.restore();
  };
  const drawShip = (sh) => {
    const p = proj(Math.cos(sh.a) * sh.d, Math.sin(sh.a) * sh.d * 0.7 + Math.sin(t * 0.6 + sh.bob) * 0.02, sh.z);
    const s = p.k * 7 * dpr * sh.size, face = sh.sp > 0 ? 1 : -1;
    c.save(); c.translate(p.x, p.y); c.scale(face, 1); c.rotate(Math.sin(t * 0.8 + sh.bob) * 0.05);
    c.globalAlpha = Math.min(1, (1 - sh.z) * 2.2);
    // its dirt trail, streaming off behind it
    for (let k = 0; k < 7; k++) { c.fillStyle = `rgba(110,70,40,${0.25 - k * 0.03})`; c.beginPath(); c.arc(-s * (2.4 + k * 0.7) + Math.sin(t * 9 + k) * s * 0.15, Math.cos(t * 7 + k) * s * 0.25, s * (0.35 + k * 0.08), 0, 7); c.fill(); }
    c.fillStyle = '#120a06'; c.fillRect(-s * 2, -s * 0.7, s * 3.2, s * 1.4);              // hull
    c.fillRect(-s * 1.6, -s * 1.1, s * 1.4, s * 0.5);                                   // bridge
    c.beginPath(); c.moveTo(s * 1.2, -s * 0.7); c.lineTo(s * 2.4, 0); c.lineTo(s * 1.2, s * 0.7); c.fill();   // the drill
    c.strokeStyle = 'rgba(255,140,60,.35)'; c.lineWidth = Math.max(1, s * 0.08);
    for (let k = 0; k < 3; k++) { const xx = s * (1.35 + k * 0.32 + ((t * 2) % 0.32)); c.beginPath(); c.moveTo(xx, -s * (0.6 - k * 0.18)); c.lineTo(xx, s * (0.6 - k * 0.18)); c.stroke(); }
    c.fillStyle = 'rgba(255,190,90,.85)'; for (let k = 0; k < 4; k++) c.fillRect(-s * 1.7 + k * s * 0.7, -s * 0.15, s * 0.22, s * 0.22);   // portholes
    if (Math.sin(t * 3 + sh.blink) > 0.6) { c.fillStyle = '#ff3020'; c.beginPath(); c.arc(-s * 1.95, -s * 0.75, s * 0.14, 0, 7); c.fill(); }
    c.restore(); c.globalAlpha = 1;
  };

  const frame = (now) => {
    if (!run) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    // a rumble now and then: the core coughs out a burst, the screen shakes
    rumbleT -= dt;
    let burst = 1;
    if (rumbleT <= 0) { rumbleT = 5 + R() * 4; shake = 1; }
    if (shake > 0) { burst = 1 + shake * 2.2; shake = Math.max(0, shake - dt * 0.9); }
    c.save();
    if (shake > 0) c.translate((R() - 0.5) * 14 * dpr * shake, (R() - 0.5) * 14 * dpr * shake);
    // the deep: almost black at the edges, a molten core glowing in the middle (pulsing, like a heartbeat)
    const cx = W / 2, cy = H * 0.42, pulse = 0.85 + 0.15 * Math.sin(t * 1.7) + 0.1 * shake;
    c.fillStyle = '#0c0604'; c.fillRect(-20, -20, W + 40, H + 40);
    const core = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.65);
    core.addColorStop(0, `rgba(255,236,170,${pulse})`); core.addColorStop(0.03, `rgba(255,170,60,${pulse})`); core.addColorStop(0.1, `rgba(200,70,20,${0.75 * pulse})`);
    core.addColorStop(0.28, 'rgba(90,30,12,.55)'); core.addColorStop(0.6, 'rgba(30,14,8,.3)'); core.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = core; c.fillRect(0, 0, W, H);
    // the strata: rings of earth rushing past us out of the core
    for (let k = 0; k < 10; k++) {
      const z = ((k / 10) + 1 - ((t * 0.08) % 1)) % 1 + 0.03, rr = Math.min(W, H) * 0.06 / z;
      c.strokeStyle = `rgba(${k % 2 ? '120,60,30' : '160,90,40'},${Math.min(0.22, (1 - z) * 0.25)})`; c.lineWidth = Math.max(1, 2.5 * dpr / z * 0.08);
      c.beginPath(); c.ellipse(cx, cy, rr * 1.35, rr, 0, 0, 7); c.stroke();
    }
    // ships far off, behind the dirt
    ships.sort((a, b) => b.z - a.z);
    for (const sh of ships) { sh.a += sh.sp * dt; sh.z -= dt * 0.006; if (sh.z < 0.35) sh.z = 0.95; drawShip(sh); }
    // the dirt, far to near
    for (const q of chunks) { q.z -= q.v * dt * burst; q.spin += q.vs * dt; }
    chunks.sort((a, b) => b.z - a.z);
    for (let i = 0; i < chunks.length; i++) {
      const q = chunks[i];
      const x0 = Math.cos(q.a) * q.off, y0 = Math.sin(q.a) * q.off;
      const p = proj(x0, y0, q.z);
      if (q.z <= 0.02 || p.x < -80 * dpr || p.x > W + 80 * dpr || p.y < -80 * dpr || p.y > H + 80 * dpr) { chunks[i] = make(false); continue; }
      const size = q.s * dpr * p.k * 0.22;
      const alpha = Math.min(1, (1 - q.z) * 3);
      // motion streaks on the close, fast ones
      if (q.z < 0.3 && q.kind !== 'ember') {
        const b = proj(x0, y0, q.z + q.v * 0.025);
        c.globalAlpha = alpha * 0.25; c.strokeStyle = q.col; c.lineWidth = size * 0.6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(p.x, p.y); c.stroke();
      }
      drawChunk(q, p.x, p.y, size, alpha);
    }
    c.globalAlpha = 1;
    // a vignette: the dark closes in at the edges
    const vg = c.createRadialGradient(cx, cy, Math.min(W, H) * 0.3, cx, cy, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.7)');
    c.fillStyle = vg; c.fillRect(-20, -20, W + 40, H + 40);
    c.restore();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  $('splash-go').addEventListener('click', () => {
    initAudio(); sfx.boom?.(90);
    try { sessionStorage.setItem('doigo.splashed', '1'); } catch {}
    el.classList.add('out');
    setTimeout(() => { run = false; el.remove(); removeEventListener('resize', fit); }, 700);
  });
})();
const net = new Net();
let identity = loadIdentity();
let currentWorldId = sessionStorage.getItem('doigo.world'); // survives reloads / reconnects
let me = null;
let playingSolo = false;
let online = null; // { worldId, ctl } while aboard an online ship

// ---------- screens ----------
function show(name) {
  if (playingSolo && name !== 'game') return; // lobby updates don't yank you out of a solo run
  for (const s of ['name', 'lobby', 'crew', 'game']) $(`screen-${s}`).classList.toggle('hidden', s !== name);
  document.body.classList.toggle('playing', name === 'game');
}
function toast(text) {
  const el = $('toast'); el.textContent = text; el.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), 3200);
}
function setWorld(id) {
  currentWorldId = id;
  if (id) sessionStorage.setItem('doigo.world', id); else sessionStorage.removeItem('doigo.world');
}

// ---------- solo ----------
function startSolo(quick) {
  if (currentWorldId) { net.send({ t: 'leave' }); setWorld(null); }
  stopOnline();
  playingSolo = true;
  show('game');
  launchSolo($('screen-game'), {
    quick: typeof quick === 'string' ? quick : null,
    name: identity.name || $('name-input').value.trim(),
    // a finished solo run goes on the shared leaderboard (when we're connected and have said hello)
    submit: (entry) => { if (me) { net.send({ t: 'score', entry }); setTimeout(loadBoard, 1500); } },
    onExit: () => {
      playingSolo = false;
      $('screen-game').innerHTML = '';
      show(me ? 'lobby' : 'name');
      if (me) net.send({ t: 'hello', ...identity });
      loadBoard();
    },
  });
}
$('btn-solo').onclick = () => startSolo();
$('btn-solo2').onclick = () => startSolo();
// ?solo=<class> jumps straight into a run (handy for testing and for sharing a link)
const quick = new URLSearchParams(location.search).get('solo');
if (quick !== null) startSolo(quick || 'pilot');

// ---------- online ship ----------
function startOnline(worldId) {
  stopOnline();
  show('game');
  const ctl = launchOnline($('screen-game'), {
    net, playerId: me,
    actions: {
      leave: () => { net.send({ t: 'leave' }); setWorld(null); stopOnline(); show('lobby'); },
      restart: () => { if (confirm('End this run and start over from the surface? Everyone aboard starts again.')) net.send({ t: 'restart' }); },
      shelve: () => net.send({ t: 'shelve' }),
      destroy: () => { if (confirm('Destroy this ship forever? Everyone aboard is sent back to the lobby and the save is deleted.')) net.send({ t: 'destroy' }); },
    },
  });
  online = { worldId, ctl };
}
function stopOnline() {
  if (!online) return;
  online.ctl.stop();
  online = null;
  $('screen-game').innerHTML = '';
}

// ---------- a ship's lobby (before launch) and the tutorials ----------
const TUT_KEY = 'doigo.tutorials';
const tutDone = () => { try { return new Set(JSON.parse(localStorage.getItem(TUT_KEY)) || []); } catch { return new Set(); } };
const markTut = (cls) => { const s = tutDone(); s.add(cls); s.add('basics'); localStorage.setItem(TUT_KEY, JSON.stringify([...s])); };
let lobbyWorld = null;      // the last lobby snapshot (kept while a tutorial runs)
let tutorial = null;        // the running tutorial's controller
function myLobby(w) { return w?.lobby?.players.find((p) => p.id === me); }
function renderCrewLobby(w) {
  lobbyWorld = w;
  if (tutorial) return;     // (it's drawn again when the tutorial ends)
  show('crew');
  const mine = myLobby(w);
  const done = tutDone();
  // tell the others which tutorials we've run (once per change)
  const doneList = [...done].sort();
  if (mine && JSON.stringify(doneList) !== JSON.stringify([...(mine.tut || [])].sort())) net.send({ t: 'tutorials', done: doneList });
  $('crew-ship').textContent = w.name;
  const players = w.lobby.players;
  $('crew-players').innerHTML = players.map((p) => {
    const C = CLASSES[p.cls];
    const tutOk = p.tut?.includes(p.cls);
    return `<li class="${p.ready ? 'ready' : ''}"><b>${esc(p.name)}</b>${p.host ? '<span class="pill">host</span>' : ''}
      <span class="cls" style="--c:${C?.color || '#888'}">${C ? esc(C.name) : 'picking…'}</span>
      <span class="tut ${tutOk ? 'ok' : 'no'}" title="${tutOk ? 'Has run the tutorial for this class' : 'Has NOT run the tutorial for this class'}">${tutOk ? '🎓' : '⚠ no tutorial'}</span>
      <span class="rdy">${p.ready ? '✔ ready' : 'not ready'}</span></li>`;
  }).join('');
  // the class picker: anything nobody else has
  const taken = new Map(players.filter((p) => p.id !== me && p.cls).map((p) => [p.cls, p.name]));
  $('crew-classes').innerHTML = CLASS_ORDER.map((k) => {
    const C = CLASSES[k], who = taken.get(k);
    return `<button class="cc ${mine?.cls === k ? 'on' : ''} ${C.troll ? 'troll' : ''}" data-cls="${k}" ${who ? 'disabled' : ''} style="--c:${C.color}" title="${esc(C.blurb)}">
      <b>${esc(C.name)}</b><small>${who ? esc(who) : done.has(k) ? '🎓' : ''}</small></button>`;
  }).join('');
  // the warning: you haven't run the tutorial (for the basics, or for the class you picked)
  const missing = [!done.has('basics') ? 'the basics' : null, mine?.cls && !done.has(mine.cls) ? `the ${CLASSES[mine.cls].name}` : null].filter(Boolean);
  const warn = $('crew-warn');
  warn.classList.toggle('hidden', !missing.length);
  if (missing.length) warn.innerHTML = `⚠ <b>You haven't run the tutorial for ${missing.join(' or ')}.</b> You really should, before the run launches: it only takes a few minutes, and the whole crew is counting on you to know your job. <button id="tut-warn-go">▶ Run it now</button>`;
  $('tut-warn-go')?.addEventListener('click', () => startTutorial(mine?.cls || 'pilot'));
  // tutorials
  const sel = $('tut-class');
  const cur = sel.value || mine?.cls || 'pilot';
  sel.innerHTML = CLASS_ORDER.map((k) => `<option value="${k}">${done.has(k) ? '🎓 ' : ''}${esc(CLASSES[k].name)}</option>`).join('');
  sel.value = mine?.cls && !done.has(mine.cls) ? mine.cls : cur;
  $('tut-done').innerHTML = done.size ? [...done].map((k) => `<li>🎓 ${k === 'basics' ? 'The basics' : esc(CLASSES[k]?.name || k)}</li>`).join('') : '<li class="muted">None yet.</li>';
  // ready / launch
  const isHost = w.hostId === me;
  $('crew-ready').textContent = mine?.ready ? '✖ Not ready' : "✔ I'm ready";
  $('crew-ready').classList.toggle('on', !!mine?.ready);
  $('crew-launch').classList.toggle('hidden', !isHost);
  $('crew-launch').disabled = !w.lobby.canLaunch;
  const waiting = players.filter((p) => !p.ready).map((p) => p.name);
  $('crew-status').textContent = waiting.length ? `Waiting for: ${waiting.join(', ')}` : isHost ? 'Everyone is ready. Launch when you like!' : 'Everyone is ready. Waiting for the host to launch.';
}
$('crew-classes').addEventListener('click', (e) => { const b = e.target.closest('[data-cls]'); if (b && !b.disabled) net.send({ t: 'pick', cls: b.dataset.cls }); });
$('crew-ready').onclick = () => {
  const mine = myLobby(lobbyWorld);
  if (!mine?.ready && mine?.cls && !tutDone().has(mine.cls) && !confirm(`You haven't run the tutorial for the ${CLASSES[mine.cls].name}. You really should! Ready up anyway?`)) return;
  net.send({ t: 'ready', ready: !mine?.ready });
};
$('crew-launch').onclick = () => net.send({ t: 'launch' });
$('crew-leave').onclick = () => { net.send({ t: 'leave' }); setWorld(null); lobbyWorld = null; show('lobby'); };
$('tut-go').onclick = () => startTutorial($('tut-class').value);
function startTutorial(cls) {
  if (tutorial || !CLASSES[cls]) return;
  if (myLobby(lobbyWorld)?.ready) net.send({ t: 'ready', ready: false });   // (you're busy: not ready while you learn)
  show('game');
  tutorial = launchSolo($('screen-game'), {
    tutorial: cls, skipBasics: tutDone().has('basics'), name: identity.name,
    onExit: (res) => {
      tutorial = null;
      $('screen-game').innerHTML = '';
      if (res?.done) { markTut(cls); toast(`🎓 Tutorial done: ${CLASSES[cls].name}`); }
      if (lobbyWorld && currentWorldId) renderCrewLobby(lobbyWorld); else show(me ? 'lobby' : 'name');
    },
  });
}
function endTutorial() { if (!tutorial) return; tutorial.stop(); tutorial = null; $('screen-game').innerHTML = ''; }

// ---------- connection ----------
net.on('open', () => {
  $('conn').textContent = 'online'; $('conn').classList.add('ok');
  if (identity.name) net.send({ t: 'hello', ...identity });
});
net.on('close', () => {
  $('conn').textContent = 'offline (solo still works)'; $('conn').classList.remove('ok');
  if (online) toast('Connection lost. Reconnecting…');
});
net.on('welcome', (m) => {
  identity = { playerId: m.playerId, token: m.token, name: m.name };
  vanity.setSender((msg) => net.send(msg));   // (the account's keeper, now we're connected)
  saveIdentity(identity);
  me = m.playerId;
  $('who').textContent = m.name;
  if (currentWorldId) net.send({ t: 'join', worldId: currentWorldId }); // drop back in
  else show('lobby');
});
net.on('error', (m) => {
  // a ship with a password: ask for it, then try again
  if (m.code === 'password') {
    const id = currentWorldId;
    setWorld(null);
    const pw = prompt(m.message);
    if (pw != null && id) { setWorld(id); net.send({ t: 'join', worldId: id, password: pw }); }
    else show('lobby');
    return;
  }
  toast(m.message);
  if (m.message.includes('no longer exists') || m.message.includes('full') || m.message.includes('password')) { setWorld(null); stopOnline(); show('lobby'); }
});
net.on('vanity', (m) => vanity.fromServer(m.account));
net.on('left', (m) => { setWorld(null); endTutorial(); lobbyWorld = null; stopOnline(); show('lobby'); if (m.reason) toast(m.reason); });

// ---------- name ----------
$('name-form').addEventListener('submit', (e) => {
  e.preventDefault();
  identity.name = $('name-input').value.trim();
  net.send({ t: 'hello', ...identity });
});
if (identity.name) $('name-input').value = identity.name; else show('name');

// ---------- lobby ----------
const PHASE = { briefing: 'briefing', descent: 'drilling', route: 'at a fork', encounter: 'fighting', aftermath: 'after a fight', port: 'at port', discovery: 'exploring', gameover: 'lost', ending: 'at the core' };
net.on('lobby', ({ worlds }) => {
  if (currentWorldId) return;
  show('lobby');
  const list = $('world-list');
  list.innerHTML = '';
  $('world-empty').classList.toggle('hidden', worlds.length > 0);
  $('lobby-count').textContent = `${worlds.length} saved`;
  for (const w of worlds) {
    const li = document.createElement('li');
    const mine = w.hostId === me;
    const pill = w.run.status === 'lobby' ? '<span class="pill live">lobby: join in!</span>'
      : w.run.status === 'won' ? '<span class="pill won">won</span>'
      : w.run.status === 'lost' ? '<span class="pill lost">lost</span>'
      : w.status === 'running' ? '<span class="pill live">live</span>'
      : `<span class="pill">${w.online ? 'waiting for host' : 'saved'}</span>`;
    li.innerHTML = `
      <div class="name"></div>
      <div class="btns"><button class="go">${mine ? 'Resume' : 'Board'}</button>${mine ? '<button class="rm ghost" title="Delete this ship for good">🗑 Remove</button>' : ''}</div>
      <div class="meta"></div>`;
    li.querySelector('.name').textContent = w.name;
    li.querySelector('.name').insertAdjacentHTML('beforeend', pill + (mine ? '<span class="pill">your ship</span>' : ''));
    li.querySelector('.meta').textContent =
      `Host ${w.hostName}${w.hostOnline ? ' (aboard)' : ''} · ${w.online}/${w.maxPlayers} aboard · ` +
      `Run #${w.run.number} · level ${w.run.level || 1}, ${w.run.depthKm.toLocaleString()} km${PHASE[w.run.phase] ? `, ${PHASE[w.run.phase]}` : ''} · hull ${w.run.hull}% · ${ago(w.lastPlayedAt)}` +
      (w.expiresAt && !w.online && w.expiresAt - Date.now() < 7 * 864e5 ? ` · ⏳ deleted in ${Math.max(1, Math.ceil((w.expiresAt - Date.now()) / 864e5))} day(s) unless someone boards` : '');
    const btn = li.querySelector('button.go');
    const rm = li.querySelector('button.rm');
    if (rm) rm.onclick = () => { if (confirm(`Remove ${w.name} from the lobby for good? The save is deleted${w.online ? ' and everyone aboard is sent back to the lobby' : ''}.`)) net.send({ t: 'removeShip', worldId: w.id }); };
    btn.disabled = w.online >= w.maxPlayers;
    if (w.locked && !mine) li.querySelector('.name').insertAdjacentHTML('beforeend', '<span class="pill" title="This ship needs a password">🔒 password</span>');
    // (a locked ship asks for its password: the server says so, unless you're already crew)
    btn.onclick = () => { setWorld(w.id); net.send({ t: 'join', worldId: w.id }); };
    list.append(li);
  }
});

const form = $('create-form');
form.usePassword.addEventListener('change', () => { form.querySelector('.pw').classList.toggle('hidden', !form.usePassword.checked); if (form.usePassword.checked) form.password.focus(); });
form.maxPlayers.addEventListener('input', () => { $('max-label').textContent = form.maxPlayers.value; });
form.playerClass.addEventListener('change', () => $('urchid-warn').classList.toggle('hidden', form.playerClass.value !== 'urchid'));
form.addEventListener('submit', (e) => {
  e.preventDefault();
  net.send({
    t: 'create', name: form.name.value, maxPlayers: Number(form.maxPlayers.value),
    allowPlayWithoutHost: form.allowPlayWithoutHost.checked, playerClass: form.playerClass.value, lobby: true,
    password: form.usePassword.checked ? form.password.value : '',
  });
  form.querySelector('.pw').classList.add('hidden');
  form.reset(); $('max-label').textContent = '4';
});

// ---------- aboard ----------
net.on('world', ({ world: w }) => {
  if (playingSolo) return;
  setWorld(w.id);
  // still in the lobby: pick classes, tutorials, ready up
  if (w.run.status === 'lobby') { stopOnline(); renderCrewLobby(w); return; }
  // launched (maybe while you were in a tutorial: it ends, the real thing starts)
  if (tutorial) { endTutorial(); toast('🚀 The host launched the run!'); }
  lobbyWorld = null;
  if (!online || online.worldId !== w.id) startOnline(w.id);
  online.ctl.meta(w);
});
net.on('g', (m) => { if (online && !playingSolo) online.ctl.frame(m); });

// ---------- leaderboard ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let board = [];
let openRow = null;
async function loadBoard() {
  try { const r = await fetch('api/leaderboard', { cache: 'no-store' }); if (r.ok) { board = await r.json(); drawBoard(); } } catch { /* offline: solo still works */ }
}
function drawBoard() {
  const html = board.length ? board.slice(0, 25).map((e, i) => {
    const who = e.players?.length ? e.players.join(', ') : e.host || '?';
    const mins = Math.round((e.time || 0) / 60);
    const open = openRow === i;
    return `<li class="lb-row ${e.won ? 'won' : ''} ${open ? 'open' : ''}" data-i="${i}">
      <div class="lb-head"><span class="rank">${i + 1}</span><b>${esc(e.ship)}</b><span class="lb-score">${(e.score || 0).toLocaleString()}</span></div>
      <div class="lb-sub">${e.won ? (e.joe === 'saved' ? '💪🤝💪 ' : '☀ ') : ''}${esc(e.result || '')} · ${esc(who)} · ${e.solo ? 'solo' : 'online'} · ${ago(e.at)}</div>
      ${open ? `<div class="lb-more">
        <p>Reached <b>-${e.depthKm}km</b> (stop ${e.level}) in ${mins} min${e.path ? ` · ${e.path === 'brother' ? 'went after Joe' : 'took the main shaft'}` : ''}${e.online && e.run ? ` · run #${e.run}` : ''}</p>
        <p>${e.stats?.kills || 0} kills · ${e.stats?.gems || 0} gem value · ${e.stats?.repairs || 0} repairs · ${e.stats?.meals || 0} meals · ${e.stats?.captures || 0} captures · ${e.stats?.insults || 0} insults</p>
        <p class="muted">Ship: ${e.rooms || '?'} rooms · plating ${e.upgrades?.plating || 0}, bubble ${e.upgrades?.bubble || 0}, D-gun ${e.upgrades?.dgun || 0} · guns: ${(e.guns || []).join(', ') || 'D-gun'}</p>
        <div class="lb-crew">${(e.crew || []).map((c) => `<span style="--c:${CLASSES[c.cls]?.color || '#888'}" title="${esc(CLASSES[c.cls]?.name || c.cls)}">${esc(c.name)}${c.player ? ` <i>(${esc(c.player)})</i>` : ''} <small>★${c.stars || 0}</small></span>`).join('')}</div>
      </div>` : ''}
    </li>`;
  }).join('') : '<li class="muted">No finished runs yet. Be the first!</li>';
  for (const el of document.querySelectorAll('[data-lb]')) el.innerHTML = html;
}
document.addEventListener('click', (e) => {
  const row = e.target.closest?.('.lb-row');
  if (!row) return;
  const i = +row.dataset.i;
  openRow = openRow === i ? null : i;
  drawBoard();
});
loadBoard();
setInterval(() => { if (!document.body.classList.contains('playing')) loadBoard(); }, 30000);

function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

net.connect();
