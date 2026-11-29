import { Net, loadIdentity, saveIdentity } from './net.js';
import { launchSolo, launchOnline } from './game/app.js';
import { sfx, initAudio } from './game/audio.js';
import { CLASSES, CLASS_ORDER } from './shared/sim/data.js';   // (main.js sits at the site root, next to /shared)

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

// ---------- the splash: a ship blows up, dirt flies everywhere, DO I GO? ----------
(function splash() {
  let seen = false; try { seen = sessionStorage.getItem('doigo.splashed') === '1'; } catch {}
  const el = $('splash'); if (!el || seen) return;
  el.classList.remove('hidden');
  const cv = $('splash-cv'), c = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, run = true, boomT = 0.6, last = performance.now();
  const parts = [], chunks = [];
  const fit = () => { dpr = Math.min(2, devicePixelRatio || 1); W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr; };
  fit(); addEventListener('resize', fit);
  const boom = () => {
    const x = W * 0.5, y = H * 0.24;
    for (let k = 0; k < 260; k++) { const a = Math.random() * Math.PI * 2, s = (80 + Math.random() * 900) * dpr; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 220 * dpr, r: (2 + Math.random() * 7) * dpr, life: 1.2 + Math.random() * 1.8, max: 2.6, col: Math.random() < 0.7 ? `hsl(${205 + Math.random() * 20},${40 + Math.random() * 30}%,${18 + Math.random() * 30}%)` : `hsl(200,100%,${60 + Math.random() * 30}%)` }); }
    for (let k = 0; k < 14; k++) { const a = Math.random() * Math.PI * 2, s = (150 + Math.random() * 500) * dpr; chunks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 300 * dpr, a: 0, va: (Math.random() - 0.5) * 12, w: (14 + Math.random() * 34) * dpr, h: (8 + Math.random() * 16) * dpr, life: 2.4 }); }
  };
  const ship = (x, y, s, t) => { // a little blue drill-ship, juddering as it digs
    c.save(); c.translate(x + Math.sin(t * 40) * 2 * dpr, y); c.scale(s, s);
    c.fillStyle = '#1b4f8a'; c.fillRect(-70, -26, 130, 52); c.fillStyle = '#2f7fd0'; c.fillRect(-62, -18, 30, 16); c.fillRect(-24, -18, 30, 16);
    c.fillStyle = '#7cc8ff'; c.beginPath(); c.moveTo(60, -26); c.lineTo(110, 0); c.lineTo(60, 26); c.fill();
    c.strokeStyle = '#0a2a50'; c.lineWidth = 3; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(66 + k * 11, -22 + k * 5 + ((t * 60) % 5)); c.lineTo(66 + k * 11, 22 - k * 5); c.stroke(); }
    c.restore();
  };
  let t = 0;
  const frame = (now) => {
    if (!run) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#020a18'); gr.addColorStop(1, '#06244a');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    // the dirt strata, scrolling up
    for (let k = 0; k < 9; k++) { const y = ((k * H / 8 - t * 40 * dpr) % (H + 80) + H + 80) % (H + 80) - 40; c.fillStyle = `rgba(30,90,160,${0.05 + 0.03 * (k % 3)})`; c.fillRect(0, y, W, 18 * dpr); }
    boomT -= dt;
    if (boomT > 0 && boomT < 3.6) ship(W * 0.5, H * 0.24, dpr * (1.2 + 0.1 * Math.sin(t * 3)), t);
    if (boomT <= 0) { boom(); boomT = 4.2; flash = 1; }
    for (const p of parts) { if (p.life <= 0) continue; p.life -= dt; p.vy += 520 * dpr * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; c.globalAlpha = Math.max(0, Math.min(1, p.life)); c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill(); }
    for (const q of chunks) { if (q.life <= 0) continue; q.life -= dt; q.vy += 600 * dpr * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.va * dt; c.globalAlpha = Math.max(0, Math.min(1, q.life)); c.save(); c.translate(q.x, q.y); c.rotate(q.a); c.fillStyle = '#1b4f8a'; c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); c.fillStyle = '#7cc8ff'; c.fillRect(-q.w / 2, -q.h / 2, q.w, 2 * dpr); c.restore(); }
    c.globalAlpha = 1;
    for (let k = parts.length - 1; k >= 0; k--) if (parts[k].life <= 0) parts.splice(k, 1);
    for (let k = chunks.length - 1; k >= 0; k--) if (chunks[k].life <= 0) chunks.splice(k, 1);
    if (flash > 0) { c.fillStyle = `rgba(150,210,255,${flash * 0.6})`; c.fillRect(0, 0, W, H); flash -= dt * 2.5; }
    requestAnimationFrame(frame);
  };
  let flash = 0;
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
      <button>${mine ? 'Resume' : 'Board'}</button>
      <div class="meta"></div>`;
    li.querySelector('.name').textContent = w.name;
    li.querySelector('.name').insertAdjacentHTML('beforeend', pill + (mine ? '<span class="pill">your ship</span>' : ''));
    li.querySelector('.meta').textContent =
      `Host ${w.hostName}${w.hostOnline ? ' (aboard)' : ''} · ${w.online}/${w.maxPlayers} aboard · ` +
      `Run #${w.run.number} · level ${w.run.level || 1}, ${w.run.depthKm.toLocaleString()} km${PHASE[w.run.phase] ? `, ${PHASE[w.run.phase]}` : ''} · hull ${w.run.hull}% · ${ago(w.lastPlayedAt)}`;
    const btn = li.querySelector('button');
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
