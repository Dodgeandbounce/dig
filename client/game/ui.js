// DOM overlays: HUD, ability bar, crew list, docking duel, route picker, stories,
// the port, station panels, upgrades, pause and the end screens.
import {
  CLASSES, ABILITIES, WEAPONS, CLASS_UPGRADES, UPGRADE_BASE_COST, SHIP_UPGRADES, BUYABLE_ROOMS, ROOMS, RECIPES, RESEARCH, SHIP_LAB, labCost,
  NODE_TYPES, KM_PER_LEVEL, LEVELS, FOODS, SHIP_UP_MAX, CLASS_UP_MAX, xpCost, POWER_SYS, SHIP_GUNS, roomSize, SHIP_COLS, SHIP_ROWS,
  TILE, SLOT_W, SLOT_H, STARTER_MONSTERS, FURNITURE, FURNITURE_SPOTS, HEALTH_TREE, HEALTH_UP_MAX, HEALTH_VIT, HEALTH_THICK, HEALTH_MEND, WATER, SECRET_UPGRADES, SECRET_MAX, secretCost,
  GUN_RARITY, CHEF_FOODS, KITCHEN_GEAR, recipeGear, goldBarValue, powerMax,
} from '../shared/sim/data.js';
import { interactTarget, DASH_COST, fixKey, healthOpen, REEL_LEN, reelAt, slotMaxBet } from '../shared/sim/classes.js';
import { secretOpen } from '../shared/sim/secrets.js';
import { CUBES, MON_STATS, MON_STAT_MAX, monNeed, monTrainCost } from '../shared/sim/monsters.js';
import { HELP, HELP_TASKS } from '../shared/sim/hazards.js';
import { hoseFlow, hoseRange } from '../shared/sim/water.js';
import { speedFactor } from '../shared/sim/pilot.js';
import { gunPeriod, ROUTE_AFK, sellsWeapons, sealNeed } from '../shared/sim/game.js';
import { drawMob, drawCrew } from './sprites.js';
import { readTime } from '../shared/sim/util.js';
import { removableRooms, fitsAfter, shipFull, CRITICAL_ROOMS } from '../shared/sim/roommaster.js';
import { CLASS_GEAR, gearLevel, dirtyRooms, TELEPORT_COST, TELEPORT_ROOMS } from '../shared/sim/gear.js';
import { tunnelTargets, catapultTargets, catapultAt, TUNNEL_COST, CATAPULT_COST } from '../shared/sim/siege.js';
import { PLANTS, plantOf, seedsFor, cropName, cropPrice } from '../shared/sim/farm.js';
import { RARITIES, ELEMENTS, BASES, MYTHICS, PART_NAMES, INV_MAX, CHEST_MAX, rarityOf, canEquip, canOpen, chestItems, itemMul, itemValue } from '../shared/sim/items.js';
import { sellable, sellPrice, sellRate, isPlainWeapon } from '../shared/sim/stash.js';
import { MAKESHIFT_UP } from '../shared/sim/classes.js';
import { RAM_BREAK } from '../shared/sim/rammer.js';
import { VANITY, canBuy, isGod, lookFor } from '../shared/vanity.js';
import { CLASS_ORDER, CLASS_STAT } from '../shared/sim/data.js';

/** "-1548km below Sea Level" */
export const depthText = (g) => `-${g.depthKm}km below Sea Level`;
const rarColor = (id) => GUN_RARITY[SHIP_GUNS[id]?.rarity]?.color || '#ddd';
/** A gun's name in its rarity's colour, with the rarity beside it (common ones just plain). */
const gunLabel = (id) => { const G = SHIP_GUNS[id]; if (!G) return id; const R = GUN_RARITY[G.rarity]; return `<span style="color:${rarColor(id)}">${G.name}</span>${R && G.rarity !== 'common' ? ` <small class="rar" style="color:${R.color}">${R.name}</small>` : ''}`; };
const SPEC_NAMES = { bubblebust: '🫧 bubble buster', fire: '🔥 fire ship', fortress: '🛡 bubble fortress', rail: '⚡ rail gunner', missile: '🚀 missile boat' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (a, b) => `${Math.max(0, Math.min(100, (a / b) * 100)).toFixed(1)}%`;

export function createUI(root, api) {
  root.innerHTML = `
    <canvas class="g-canvas"></canvas>
    <div class="g-top">
      <div class="g-ship"><b class="g-shipname"></b><span class="g-level"></span></div>
      <div class="g-meters">
        <div class="g-meter hull"><span>HULL</span><div><i></i></div><em></em></div>
        <div class="g-score" title="Score so far"><span>SCORE</span><b></b></div>
        <div class="g-meter fuel"><span>FUEL</span><div><i></i></div><em></em></div>
        <div class="g-meter water" title="Water in the vat (the fire hoses run on it)"><span>WATER</span><div><i></i></div><em></em></div>
        <div class="g-pips" title="Bubble defense"></div>
      </div>
      <div class="g-res"></div>
    </div>
    <div class="g-phase"></div>
    <div class="g-duel g-ours hidden"></div>
    <div class="g-duel g-theirs hidden"></div>
    <div class="g-me"></div>
    <div class="g-crew"></div>
    <div class="g-log"></div>
    <div class="g-prompt hidden"></div>
    <div class="g-banner hidden"></div>
    <div class="g-arrival hidden"></div>
    <div class="g-dest hidden"></div>
    <div class="g-team hidden"></div>
    <button class="g-helpbtn hidden" title="Swamped? Everyone else gets your powers for a while"></button>
    <div class="g-helpbar hidden"></div>
    <div class="g-cleanbar hidden"><label>🧽 Ship cleanliness</label><div class="bar"><i></i></div><span></span></div>
    <div class="g-xpready hidden"><b></b><div class="bar"><i></i></div></div>
    <div class="g-modal hidden"><div class="g-card"></div></div>
    <div class="g-toast hidden"></div>
    <div class="g-hold hidden"></div>
    <div class="g-credits hidden"></div>
    <div class="g-bday hidden"></div><div class="g-mythic hidden"></div>
    <div class="g-actions"><button class="g-ghostoff hidden">👁 Back to my own eyes</button><button class="g-store hidden">⚓ Back to the market</button><button class="g-vote hidden"></button><button class="g-trader hidden"></button><button class="g-party hidden">🎉 Call it a night</button><button class="g-roomask hidden"></button><button class="g-mission hidden"></button><button class="g-undock hidden"></button><button class="g-seal hidden"></button><button class="g-ramaway hidden">🛞 Steer away</button><button class="g-ramhit hidden">💥 Drive into them</button><button class="g-flee hidden"></button><button class="g-burn hidden" title="Redline an engine until it bursts: we tear free right now, guaranteed. Costs the engine (and sets it on fire).">🔥 Burn an engine: escape NOW</button></div>
    <div class="g-spawn hidden"></div>
    <form class="g-chat hidden"><input maxlength="200" placeholder="Say something to the crew… (Enter)"></form>
  `;
  const $ = (s) => root.querySelector(s);
  const canvas = $('.g-canvas');
  const modal = $('.g-modal'), card = $('.g-card');
  let modalKind = null, modalData = null, lastHtml = '';
  let lastG = null, myVote = null;
  let chefCart = {};
  let slotBet = 20;               // the slot machine's bet
  let gtBase = { gt: 0, at: 0 };  // the game's clock, smoothed between frames (the reels scroll on it)
  const gameNow = () => gtBase.gt + Math.min(0.25, (performance.now() - gtBase.at) / 1000);   // the chef's market: what's in the cart (food id -> how many)   // (what I last voted on: the vote window stays shut once you have)
  let logItems = [];
  let briefShownFor = -1;
  let portTab = 'market';
  let roomPick = null; // { type } while choosing where to build
  let typed = '';
  let endSince = 0;            // when (client clock) the run ended: the end screen shows shortly after
  let aftermathSeen = null;    // which aftermath the player already closed ("stay and loot")
  let missionSeen = 0;         // the last secret mission report we showed (013)
  let starterSeen = false;     // the trainer's starter-pet pick
  let creditsSkipped = false;
  let furnPick = null;         // a Deep City bed/jukebox waiting for its room
  let vanityTab = null;        // which class's rack the vanity shop is showing
  let previewOn = false;
  let thievesSeen = 0;        // (the guard's thief alarm: how many we last told them about)
  let tearConfirm = null;     // a room Keen clicked to tear out that the ship leans on: asks once more
  let portLeft = false;       // walked out of the store to roam the ship (the market button brings it back)

  // ---- click handling (delegated)
  // While a button is held down the menu doesn't redraw: swapping the buttons out between press and release
  // swallowed the click (online, the state changes every frame, so it took several tries).
  let holding = false, heldAt = 0;
  card.addEventListener('pointerdown', () => { holding = true; heldAt = performance.now(); });
  const letGo = () => { if (!holding) return; holding = false; setTimeout(() => render(), 0); };
  addEventListener('pointerup', letGo, true); addEventListener('pointercancel', letGo, true); addEventListener('blur', letGo);
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = JSON.parse(b.dataset.act);
    api.sfx?.ui();
    if (act.close) { closeModal(); return; }
    const g0 = api.game();
    if (act.ui === 'stay' || act.t === 'continue') aftermathSeen = g0 ? aftermathKey(g0) : null;
    if (act.ui === 'stay') { closeModal(); return; }
    if (act.tab) { portTab = act.tab; roomPick = null; furnPick = null; render(true); return; }
    if (act.pick) { roomPick = act.pick; render(true); return; }
    if ('pickF' in act) { furnPick = act.pickF; render(true); return; }
    if (act.t === 'buyFurniture') furnPick = null;
    if (act.slotBet != null) { const me = api.me(); slotBet = act.slotBet === 'max' ? Math.max(5, slotMaxBet(me)) : Math.max(5, Math.min(slotMaxBet(me), slotBet + act.slotBet)); render(true); return; }
    if (act.t === 'slotsStop') act.at = gameNow();
    if (act.t === 'slotsPull') act.bet = slotBet;
    if (act.cart) { chefCart[act.cart] = Math.max(0, (chefCart[act.cart] || 0) + act.d); if (!chefCart[act.cart]) delete chefCart[act.cart]; render(true); return; }
    if (act.v) { vanityAct(act); return; }
    if (act.vtab) { vanityTab = act.vtab; render(true); return; }
    if (act.cartClear) { chefCart = {}; render(true); return; }
    if (act.cartFill) {
      const g = api.game(), me = api.me(); if (!g || !me) return;
      const need = {};
      for (const id of me.locked || []) { const r = RECIPES.find((x) => x.id === id); if (r) for (const [k, v] of Object.entries(r.needs)) if (CHEF_FOODS[k]) need[k] = (need[k] || 0) + v; }
      for (const [k, v] of Object.entries(need)) { const miss = v - (g.ship.food[k] || 0) - (chefCart[k] || 0); if (miss > 0) chefCart[k] = (chefCart[k] || 0) + miss; }
      render(true); return;
    }
    if (act.t === 'buyChefFood') setTimeout(() => { chefCart = {}; render(true); }, 60);
    if (act.tearAsk) { const r = api.game()?.ourRooms[act.tearAsk.room]; if (r && CRITICAL_ROOMS[r.type]) { tearConfirm = { cmd: act.tearAsk, type: r.type }; render(true); return; } Object.assign(act, act.tearAsk); delete act.tearAsk; }
    if (act.tearCancel) { tearConfirm = null; render(true); return; }
    if (act.t === 'demolish' || act.t === 'roomSwap') tearConfirm = null;
    if (act.ui) { api.ui(act.ui, act); return; }
    api.cmd(act);
    if (act.t === 'route' || act.t === 'storyOk') myVote = voteKey(api.game?.() || lastG);
    if (['route', 'storyOk', 'continue', 'vent', 'teleport', 'kart', 'switchClass', 'pickStarter', 'disguise', 'roomSwap'].includes(act.t)) closeModal();
    if (act.t === 'helm' && act.on) closeModal();
    if (act.t === 'buyRoom') roomPick = null;
    if (['chestTake', 'chestPut', 'equip', 'dropItem', 'useCrop', 'pickSeed', 'donateCrops', 'sendCrops', 'sellCrop'].includes(act.t)) setTimeout(() => render(true), 120);
    setTimeout(() => render(true), 30);
  });
  $('.g-undock').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'continue' }); });
  $('.g-ghostoff').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'ghostOff' }); });
  $('.g-store').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); portLeft = false; openModal('port'); });
  $('.g-seal').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'seal' }); });
  $('.g-ramaway').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'ramStance', mode: 'evade' }); });
  $('.g-ramhit').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'ramStance', mode: 'ram' }); });
  $('.g-flee').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'flee' }); });
  $('.g-burn').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'burnEngine' }); });
  $('.g-vote').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); const g = lastG; if (g?.storyOpen) openModal('story', g.storyOpen); else if (g?.phase === 'route') openModal('route'); });
  $('.g-trader').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); openModal('trader'); });
  $('.g-roomask').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); openModal('roomask'); });
  $('.g-party').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'leaveParty' }); });
  $('.g-mission').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); openModal('mission'); });
  $('.g-credits').addEventListener('click', (e) => { if (e.target.closest('[data-scores]')) { creditsSkipped = true; openModal('end'); } });
  $('.g-spawn').addEventListener('click', (e) => { const b = e.target.closest('[data-sp]'); if (!b) return; b.blur(); api.sfx?.ui(); api.cmd({ t: 'spawnPick', d: +b.dataset.sp }); });
  card.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form === 'transponder') { api.cmd({ t: 'transponder', code: f.code.value }); f.code.value = ''; setTimeout(() => render(true), 60); }
  });

  const aftermathKey = (g) => `${g.level}:${Math.round(g.time - g.phaseT)}`;
  function openModal(kind, data) { modalKind = kind; modalData = data; lastHtml = ''; modal.classList.remove('hidden'); modal.dataset.kind = kind; render(true); }
  function closeModal() { if (modalKind === 'port' && api.game()?.phase === 'port') portLeft = true; modalKind = null; modalData = null; modal.classList.add('hidden'); api.onClose?.(); }
  const isOpen = () => !!modalKind;

  /** A new crew member comes aboard: a big dramatic card slams onto the screen for a few seconds. */
  const arrivals = [];
  function arrival(e) {
    arrivals.push(e);
    if (arrivals.length === 1) showArrival();
  }
  function showArrival() {
    const e = arrivals[0]; if (!e) return;
    const el = $('.g-arrival'), def = CLASSES[e.cls];
    el.style.setProperty('--c', def.color);
    el.innerHTML = `<div class="card"><div class="kicker">⚠ NEW CREW MEMBER ⚠</div><canvas width="120" height="120"></canvas>
      <div class="name">${esc(e.name)}</div><div class="cls">the ${def.name}</div><p>${esc(def.blurb)}</p></div>`;
    const pc = el.querySelector('canvas').getContext('2d');
    pc.scale(2.2, 2.2);
    drawCrew(pc, { id: -1, cls: e.cls, x: 27, y: 30, r: 16, facing: -Math.PI / 2, alive: true, hurtT: 0, cloaked: false, phased: false, moving: false, swingT: 0, upgrades: [0, 0, 0], hp: 1, maxHp: 1 }, performance.now() / 1000);
    el.classList.remove('hidden', 'out'); void el.offsetWidth; el.classList.add('in');
    api.sfx?.arrival?.();
    setTimeout(() => { el.classList.add('out'); el.classList.remove('in'); }, 3600);
    setTimeout(() => { el.classList.add('hidden'); arrivals.shift(); showArrival(); }, 4200);
  }
/** Can this crew member afford a star right now (class, health or secret)? */
  function xpReady(me) {
    const xp = me.xp || 0;
    const B = me.bless || 0;
    return [0, 1, 2].some((k) => me.upgrades[k] - B < CLASS_UP_MAX && xp >= xpCost(me.upgrades[k] - B)) || [0, 1, 2].some((k) => healthOpen(me, k) && xp >= xpCost(me.tough?.[k] || 0))
      || (secretOpen(me) && (SECRET_UPGRADES[me.cls] || []).some((d) => (me.secret?.[d.id] || 0) < SECRET_MAX && xp >= secretCost(me.secret?.[d.id] || 0)));
  }
  /**
   * XP waiting to be spent: a flashing reminder with a countdown bar comes up, runs out, goes quiet
   * for a while, and comes back for as long as the XP sits there.
   */
  const NAG_ON = 10, NAG_OFF = 25;
  let nagAt = null;
  function xpNag(me) {
    const el = $('.g-xpready');
    const ready = me && me.cls !== 'urchid' && me.human !== false && xpReady(me) && !modalKind;
    if (!ready) { nagAt = null; el.classList.add('hidden'); return; }
    const now = performance.now() / 1000;
    if (nagAt == null) nagAt = now;
    const t = (now - nagAt) % (NAG_ON + NAG_OFF);
    if (t > NAG_ON) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.querySelector('b').textContent = `✦ ${Math.floor(me.xp || 0)} XP to spend! Press Tab for upgrades${secretOpen(me) ? ' (secret menu ✦)' : ''}`;
    el.querySelector('i').style.width = `${Math.max(0, 100 - t / NAG_ON * 100)}%`;
  }
  /** Where the fork took us: a big banner across the screen ("ARRIVING AT PORT", "RAIDING ★★" ...). */
  const DEST = {
    port: ['⚓', 'ARRIVING AT PORT', 'Shop, sell, refuel, recruit.', '#7cc46a'], fuel: ['⛽', 'PULLING INTO THE FUEL DEPOT', 'Cheap fuel, quick patch-up.', '#f4c542'],
    city: ['⌂', 'ARRIVING AT THE DEEP CITY', 'Real beds. Real food. Live music.', '#a0a0ff'], repair: ['⚒', 'DOCKING AT THE REPAIR DOCK', 'Everything gets fixed.', '#d0d0d0'],
    ship: ['☠', 'ENEMY DIG-SHIP AHEAD', 'Battle stations!', '#e0533a'], nest: ['♨', 'INTO THE CREATURE NEST', 'Wild things. Rich gems. Bad idea.', '#c070d0'],
    discovery: ['✦', 'SOMETHING DOWN THERE...', 'Joe was here?', '#5ec8e8'], derelict: ['?', "JOE'S SHIP", 'Dark. Cold. Docking...', '#5ec8e8'],
    rescue: ['♥', "JOE'S POD", 'Get to him before they do!', '#ff8080'], boss: ['☀', 'THE CORE', 'Something enormous is waiting.', '#ffd060'],
  };
  let destT = null;
  function destination(e) {
    const el = $('.g-dest');
    const D = e.node === 'raid' ? ['⚔', `RAIDING! ${'★'.repeat(e.diff || 1)}`, `Star level ${e.diff || 1}: a ship out of our league.`, '#ff8a3a'] : DEST[e.node] || ['➜', String(e.name || e.node).toUpperCase(), '', '#f4c542'];
    el.style.setProperty('--c', D[3]);
    el.innerHTML = `<div class="ic">${D[0]}</div><div class="tt">${esc(D[1])}</div>${D[2] ? `<div class="st">${esc(D[2])}</div>` : ''}`;
    el.classList.remove('hidden', 'go'); void el.offsetWidth; el.classList.add('go');
    clearTimeout(destT); destT = setTimeout(() => el.classList.add('hidden'), Math.max(3400, readTime(`${D[1]} ${D[2] || ''}`) * 1000));
  }
  /** Write HTML into the HUD only when it changed (rewriting it ten times a second cost frames and hover states). */
  function setHtml(el, html) { if (el._html !== html) { el.innerHTML = html; el._html = html; } }
  function toast(text) { const el = $('.g-toast'); el.textContent = text; el.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), readTime(text, 2.6) * 1000); }

  // -------------------------------------------------------------------------
  function update(g, me, view) {
    if (g.time !== gtBase.gt) gtBase = { gt: g.time, at: performance.now() };
    root.classList.toggle('piloting', !!view.pilot);
    // top bar
    const s = g.ship;
    $('.g-shipname').textContent = s.name;
    $('.g-level').textContent = `${depthText(g)}${g.path === 'brother' ? ' · following Joe' : ''}`;
    setMeter('.hull', s.hull, s.hullMax, s.hull < s.hullMax * 0.3 ? 'bad' : '');
    $('.g-score b').textContent = g.finalScore().toLocaleString();
    setMeter('.fuel', s.fuel, s.fuelMax, s.fuel < 25 ? 'bad' : '');
    setMeter('.water', s.water || 0, s.waterMax || 1, (s.water || 0) < (s.waterMax || 1) * 0.2 ? 'bad' : '');
    setHtml($('.g-pips'), Array.from({ length: s.bubbleMax }, (_, k) => `<i class="${k < s.bubble ? 'on' : ''}"></i>`).join('') + '<small>bubble</small>');
    const pu = Object.values(s.power?.alloc || {}).reduce((a, b) => a + b, 0);
    setHtml($('.g-res'), `<span title="Gems in the vault (and what they're worth)">💎 ${s.gems}/${s.gemCap} <small>(${s.gemValue || 0})</small></span><span title="Scrap (repairs, gadgets, missiles)">⚙ ${Math.floor(s.scrap)}</span><span title="D-missiles">🚀 ${s.missiles}/${s.missilesMax}</span><span title="Power cells in use / total">⚡ ${pu}/${s.power?.cells ?? 0}</span>` +
      (g.breaches ? `<span class="bad" title="Hull breaches leak dirt and drain the hull">🕳 ${g.breaches}</span>` : '') +
      (s.goldBars ? `<span class="gold" title="Gold bars (one is worth ${goldBarValue(g.tier)} to a trader). Thieves are after them!">🥇 ${s.goldBars}</span>` : '') +
      (g.blessing?.left > 0 ? `<span class="blessed" title="The spotless ship's blessing: +2 stars on everything. It can only happen again once this runs out.">✨ blessed · ${g.blessing.left} stops</span>` : g.cleanBuff ? '<span class="good" title="Clean ship: +10% speed">✨ clean</span>' : g.messCount > 4 ? `<span title="Messy ship">🧹 ${g.messCount}</span>` : ''));
    // the janitor's bar: how clean the whole ship is
    const cb = $('.g-cleanbar'), jan = me?.cls === 'mrclean' && g.phase !== 'ending';
    cb.classList.toggle('hidden', !jan);
    if (jan) { const p = g.cleanPct ?? 1; cb.querySelector('i').style.width = `${Math.round(p * 100)}%`; cb.querySelector('span').textContent = g.messCount ? `${Math.round(p * 100)}% · ${g.messCount} mess${g.messCount > 1 ? 'es' : ''} to go${g.blessing?.left > 0 ? ` · blessed ${g.blessing.left} stops` : ''}` : g.blessing?.left > 0 ? `✨ SPOTLESS · blessed ${g.blessing.left} stops` : '✨ SPOTLESS'; cb.classList.toggle('full', !g.messCount); }

    // phase line
    const ph = $('.g-phase');
    const P = {
      briefing: 'Briefing', descent: g.descent?.stranded ? '⚠ STRANDED — out of fuel' : `Descending · ${Math.round(g.descent.progress * 100)}% to the next stop`,
      route: 'Choose the route', encounter: encounterLine(g),
      aftermath: 'Aftermath', port: g.port ? `Docked at ${g.port.name}` : 'Port', discovery: 'Discovery', gameover: 'Lost', ending: 'The center of the world',
    }[g.phase] || g.phase;
    ph.textContent = P;
    ph.className = 'g-phase ' + g.phase;

    // duel: us vs every ship that's docked (or on its way)
    // the fight: our ship's guns on the left under the minimap, every enemy ship on the right
    const ours = $('.g-ours'), duel = $('.g-theirs');
    ours.classList.toggle('nomap', !!view.minimapOff);   // (M hid the minimap: slide up into its spot)
    const ships = (g.enemyShips || []).filter((x) => !x.gone && x.kind !== 'derelict' && x.kind !== 'pod' && x.kind !== 'party');
    if (g.phase === 'encounter' && ships.length) {
      ours.classList.remove('hidden');
      duel.classList.remove('hidden');
      const mp = 9 / (1 + 0.1 * s.up.dmissile);
      const tgt = g.rooms[s.missileTarget];
      const guns = (s.guns || []).map((gun) => `<div class="dbar ${gun.on === false ? 'off' : ''}"><label style="color:${rarColor(gun.id)}">${esc(SHIP_GUNS[gun.id].name)}${gun.on === false ? ' (no power)' : ''}</label><div><i style="width:${gun.on === false ? 0 : pct(gun.t || 0, gunPeriod(s, gun.id))}"></i></div></div>`).join('');
      setHtml(ours, `
        <div class="side us"><b>${esc(s.name)}</b>
          ${guns}
          <div class="dbar ${s.missileReady ? 'ready' : ''}"><label>D-Missile ${s.missiles ? '' : '(empty)'}</label><div><i style="width:${s.missileReady ? '100%' : pct(s.missileT, mp)}"></i></div></div>
          ${tgt && !tgt.gone ? `<small>⌖ ${esc(tgt.name)}</small>` : ''}
          ${s.evasiveT > 0 ? '<em class="good">EVASIVE!</em>' : ''}${g.fleeT > 0 ? `<em class="bad">ESCAPING ${Math.ceil(g.fleeT)}s</em>` : ''}
        </div>`);
      setHtml(duel, `
        <div class="ships">${ships.map((es) => es.docked ? `
        <div class="side them ${shipSide(es)} ${es.done ? 'beaten' : ''}"><b>${shipIcon(es)}${esc(es.name)}${es.surrendered ? ' 🏳' : es.destroyed ? ' 💥' : es.fled ? ' (fled)' : ''}</b>${shipNote(es)}${es.spec ? `<small class="spec">${SPEC_NAMES[es.spec] || es.spec}</small>` : ''}
          ${es.plasma > 0 ? `<div class="dbar plasma"><label>⚡ Plasma shield (board & smash it)</label><div><i style="width:${pct(es.plasma, es.plasmaMax || es.plasma)}"></i></div></div>` : ''}
          <div class="dbar hullb"><label>Hull</label><div><i style="width:${pct(es.hull, es.hullMax)}"></i></div></div>
          ${es.done || es.friendly ? '' : `<div class="dbar"><label>Gun</label><div><i style="width:${pct(es.gunT, es.gunPeriod)}"></i></div></div>
          <small>bubble ${'●'.repeat(es.bubble)}${'○'.repeat(Math.max(0, es.bubbleMax - es.bubble))} · ${es.crewLeft} more boarders${es.fleeT > 6 ? ' · <b class="bad">fleeing!</b>' : ''}</small>
          ${es.guns?.length ? `<small>rack: ${es.guns.map((gn) => `<span class="${gn.on ? '' : 'off'}" style="color:${rarColor(gn.id)}">${SHIP_GUNS[gn.id]?.name || gn.id}${gn.on ? '' : ' (dark)'}</span>`).join(', ')}</small>` : ''}
          ${es.crewCls?.length ? `<small class="ecrew">crew: ${es.crewCls.map((cl) => { const up = g.mobs.some((m) => m.alive && m.officer === cl && m.esId === es.id); return `<span class="${up ? '' : 'down'}">${CLASSES[cl].name}${up ? '' : ' ✗'}</span>`; }).join(' · ')}</small>` : ''}`}
        </div>` : es.ramming ? ramHtml(g, es) : `<div class="side them incoming ${shipSide(es)}"><b>${shipIcon(es) || '☠ '}${esc(es.name)}</b>${shipNote(es)}<small>${es.rammer ? 'coming to ram us' : 'docking'} in ${Math.max(0, Math.ceil(es.approachT))}s</small></div>`).join('')}</div>`);
    } else if (g.squid) {
      ours.classList.add('hidden');
      duel.classList.remove('hidden');
      const tech = g.crew.some((c) => c.cls === 'missiletech');
      setHtml(duel, `<div class="side them wide squid"><b>🦑 THE GIANT SQUID${g.squid.invulnT > 0 ? ' <em class="gold">IMMUNE!</em>' : ''}</b><div class="dbar hullb"><label>HP</label><div><i style="width:${pct(g.squid.hp, g.squid.maxHp)}"></i></div></div>
        <small>Kill the tentacles (each one hurts it). ${!tech ? 'The guns are on it.' : s.aimSquid ? '🎯 The guns are on it.' : 'Missile tech: turn the guns on it (weapons bay).'} It drags the ship to half speed.</small></div>`);
    } else if (g.phase === 'encounter' && g.boss && g.boss.alive) {
      ours.classList.add('hidden');
      duel.classList.remove('hidden');
      setHtml(duel, `<div class="side them wide"><b>☀ ${esc(g.boss.name)}</b><div class="dbar hullb"><label>HP</label><div><i style="width:${pct(g.boss.hp, g.boss.maxHp)}"></i></div></div></div>`);
    } else { duel.classList.add('hidden'); ours.classList.add('hidden'); }

    // me
    if (me) renderMe(g, me);
    if (me) { renderTeam(g, me); renderHelp(g, me); }
    // crew list
    renderCrew(g, me);
    // log
    const logEl = $('.g-log');
    if (logItems.length) {
      setHtml(logEl, logItems.slice(-7).map((l) => `<div class="l-${l.kind}" style="opacity:${Math.max(0.25, 1 - (performance.now() - l.at) / (16000 + 2 * readTime(l.text) * 1000)).toFixed(2)}">${esc(l.text)}</div>`).join(''));
    }
    // prompt
    const pr = $('.g-prompt');
    const it = me && me.alive && !view.pilot ? interactTarget(g, me) : null;
    if (it && !isOpen()) { pr.classList.remove('hidden'); setHtml(pr, `<kbd>E</kbd> ${esc(it.label)}`); }
    else if (view.pilot) { pr.classList.remove('hidden'); setHtml(pr, '<kbd>WASD</kbd> steer · <kbd>Shift</kbd> boost · <kbd>E</kbd> leave the helm'); }
    else pr.classList.add('hidden');

    // the guard hears about thieves the moment they're aboard
    if (me?.cls === 'guard') { const n = g.mobs.filter((m) => m.alive && m.thief && m.team === 'enemy').length; if (n > thievesSeen) { toast(`🚨 THIEVES ABOARD (${n})! Golden beams on the minimap.`); api.sfx?.alarm?.(); } thievesSeen = n; }
    // banner (level briefing)
    xpNag(me);
    const banner = $('.g-banner');
    if (g.phase === 'briefing' && !g.storyOpen) {
      banner.classList.remove('hidden');
      if (briefShownFor !== g.level) { briefShownFor = g.level; renderBriefing(g, banner); }
      banner.querySelector('.dig').classList.toggle('show', g.phaseT > 3.6);
      banner.querySelector('.mix').classList.toggle('show', g.phaseT > 1.3);
    } else banner.classList.add('hidden');

    // stranded call
    if (g.phase === 'descent' && g.descent.stranded && modalKind !== 'stranded') openModal('stranded');

    // auto modals by phase
    const over = g.phase === 'gameover' || g.phase === 'ending';
    if (!over) endSince = 0; else if (!endSince) endSince = performance.now();
    lastG = g;
    const voted = iVoted(g, me);
    const vb = $('.g-vote');
    vb.classList.toggle('hidden', !voted || modalKind === 'story' || modalKind === 'route');
    if (voted) { const humans = g.crew.filter((c) => c.human), votes = (g.storyOpen ? g.storyOpen.votes : g.route?.votes) || {}; vb.textContent = `🗳 You voted · waiting on ${humans.filter((c) => votes[c.id] == null).length} more (click to see)`; }
    if (g.storyOpen && modalKind !== 'story' && !over && !voted) openModal('story', g.storyOpen);
    else if ((!g.storyOpen || over) && modalKind === 'story') closeModal();
    // the end screen always comes up (online the server stops the clock, so go by ours). After a win
    // the credits roll first while everyone walks around the island.
    const won = g.phase === 'ending';
    if (over && modalKind !== 'end' && !(won && modalKind) && performance.now() - endSince > (won && !creditsSkipped ? 60000 : 1500)) openModal('end');
    renderCredits(g, won && modalKind !== 'end');
    // the trainer picks a starter pet (grass, fire, water, electric) the first time they play one
    if (me?.cls === 'trainer' && me.starterAuto && !starterSeen && !modalKind && !over && g.phase !== 'briefing') { starterSeen = true; openModal('starter'); }
    // 013: a paper report slides in when there's a new mark
    const ms = $('.g-mission');
    const mission = me?.cls === 'agent' && g.mission && g.mobs.some((m) => m.alive && m.marked) ? g.mission : null;
    if (mission && mission.id !== missionSeen && !modalKind) { missionSeen = mission.id; openModal('mission'); }
    ms.classList.toggle('hidden', !mission || modalKind === 'mission');
    if (mission) ms.textContent = `📄 Secret mission: ${mission.name}`;
    if (modalKind === 'mission' && !mission) closeModal();
    // a trader alongside (random event)
    const tr = $('.g-trader');
    tr.classList.toggle('hidden', !g.trader || modalKind === 'trader');
    if (g.trader) tr.textContent = g.trader.party ? '🎉 Trade with the party' : `🛒 Trader alongside (${Math.ceil(g.trader.t)}s)`;
    // Keen, the room master: somebody's waiting for a room
    const ra = $('.g-roomask'), asking = g.roomAsk && me?.cls === 'guard' && modalKind !== 'roomask';
    ra.classList.toggle('hidden', !asking);
    if (asking) ra.textContent = `🔑 Room master: make room for the ${CLASSES[g.roomAsk.cls]?.name}`;
    const party = (g.enemyShips || []).find((s) => s.kind === 'party' && !s.done && s.docked);
    $('.g-party').classList.toggle('hidden', !party || (g.skipper?.human && g.skipper !== me));
    if (modalKind === 'trader' && !g.trader) closeModal();
    if (!g.storyOpen && !over) {
      if (g.phase === 'route' && modalKind !== 'route' && !voted && modalKind !== 'story') openModal('route');
      if (g.phase !== 'port') portLeft = false;
      if (g.phase === 'port' && !portLeft && modalKind !== 'port' && modalKind !== 'upgrades') openModal('port');
      if (g.phase === 'aftermath' && modalKind !== 'aftermath' && aftermathSeen !== aftermathKey(g) && (!modalKind || modalKind === 'stranded')) {
        const boss = g.skipper;
        if (!boss || boss === me || !boss.human) openModal('aftermath');
        else { aftermathSeen = aftermathKey(g); toast(`🏆 Victory! Loot their ship (E on the crates). ${boss.player || boss.name} calls everyone back aboard.`); }
      }
      if (modalKind === 'route' && g.phase !== 'route') closeModal();
      if (modalKind === 'port' && g.phase !== 'port') closeModal();
      if (modalKind === 'aftermath' && g.phase !== 'aftermath') closeModal();
      if (modalKind === 'stranded' && !(g.phase === 'descent' && g.descent.stranded)) closeModal();
    }
    if (modalKind === 'end' && !over) closeModal(); // host started a new run
    // floating action buttons: undock (aftermath), seal doors and escape (docked)
    const undock = $('.g-undock'), seal = $('.g-seal'), flee = $('.g-flee');
    const pilot = g.crew.find((c) => c.cls === 'pilot');
    const showUndock = g.phase === 'aftermath' && modalKind !== 'aftermath';
    undock.classList.toggle('hidden', !showUndock);
    if (showUndock) undock.textContent = !pilot || me === pilot || !pilot.human ? (g.departWarnT > 0 ? '⏏ Undock anyway (they get yanked back)' : '⏏ Undock & keep digging') : `⏏ Ask ${pilot.name} to undock`;
    // walked out of the port's store: a button back to the market (and the undock countdown)
    const store = $('.g-store');
    const showStore = g.phase === 'port' && modalKind !== 'port' && modalKind !== 'upgrades';
    store.classList.toggle('hidden', !showStore);
    if (showStore) store.textContent = g.port?.departT > 0 ? `⚓ Undocking in ${Math.ceil(g.port.departT)}s · back to the market` : '⚓ Back to the market';
    store.classList.toggle('urgent', !!(showStore && g.port?.departT > 0));
    // the urchid looking through someone else's eyes: a way back
    const gh = $('.g-ghostoff');
    const ghostOn = me?.cls === 'urchid' && me.ghost != null;
    gh.classList.toggle('hidden', !ghostOn);
    if (ghostOn) gh.textContent = `👁 Back to my own eyes (watching ${g.crew.find((c) => c.id === me.ghost)?.name || '?'})`;
    const docked = g.phase === 'encounter' && (g.enemyShips || []).some((es) => !es.gone && es.kind !== 'party');
    // sealing the doors is the pilot's call; anyone else can vote to revoke the lock
    const pilotsCall = !pilot?.alive || me === pilot || !pilot.human;
    const showSeal = docked && (pilotsCall || g.doorsSealed);
    seal.classList.toggle('hidden', !showSeal);
    if (showSeal) seal.textContent = pilotsCall ? (g.doorsSealed ? '🔓 Unseal doors (L)' : '🔒 Seal all doors (L)') : (g.sealVotes || []).includes(me.id) ? `🗳 Voted to revoke the lock (${(g.sealVotes || []).length}/${sealNeed(g)})` : `🗳 Vote to revoke the security lock (L) ${(g.sealVotes || []).length}/${sealNeed(g)}`;
    // a ship ramming us: the pilot steers away or drives into it
    const ramming = (g.enemyShips || []).some((es) => es.ramming && !es.done && !es.gone);
    const steers = ramming && pilotsCall;
    for (const [sel, mode] of [['.g-ramaway', 'evade'], ['.g-ramhit', 'ram']]) { const b = $(sel); b.classList.toggle('hidden', !steers); b.classList.toggle('on', steers && g.ship.ramStance === mode); }
    const canFlee = docked && me === pilot && g.fightingShips?.some((es) => es.kind === 'ship');
    flee.classList.toggle('hidden', !canFlee);
    if (canFlee) flee.textContent = g.fleeT > 0 ? `Escaping in ${Math.ceil(g.fleeT)}s…` : `🏃 Escape: cut the tunnels (${escapeTime(g)}s)`;
    // the last resort: burn out an engine and we're gone, guaranteed
    const burn = $('.g-burn');
    const canBurn = canFlee && s.hull < s.hullMax * 0.35 && g.rooms.some((r) => r.owner === 'us' && r.type === 'engine' && r.sys.hp > 0);
    burn.classList.toggle('hidden', !canBurn);
    // downed: pick where you get back up
    const sp = $('.g-spawn');
    if (me && !me.alive && me.cls !== 'urchid') {
      const opts = g.rooms.map((r, i) => i).filter((i) => { const r = g.rooms[i]; return r.owner === 'us' && (r.type === 'quarters' || r.type === CLASSES[me.cls].room); });
      const cur = opts.includes(me.spawnPick) ? me.spawnPick : opts[0];
      sp.classList.remove('hidden');
      setHtml(sp, `<div>Back up in <b>${Math.ceil(me.downT)}s</b> at:</div><div class="row"><button data-sp="-1">◀</button><b>${esc(g.rooms[cur]?.name || '?')}${g.rooms[cur]?.type === 'quarters' && opts.filter((i) => g.rooms[i].type === 'quarters').length > 1 ? ` #${opts.filter((i) => g.rooms[i].type === 'quarters').indexOf(cur) + 1}` : ''}</b><button data-sp="1">▶</button></div><small>A / D or ← → to choose</small>`);
      view.spawnRoom = cur;
    } else { sp.classList.add('hidden'); view.spawnRoom = null; }
    render(false);
  }
  function escapeTime(g) { const n = g.rooms.filter((r) => r.owner === 'us' && r.type === 'engine' && r.sys.hp > 0).length; return Math.round(14 / (1 + 0.4 * Math.max(0, n - 1)) * (n ? 1 : 1.6)); }

  function encounterLine(g) {
    const hot = (g.enemyShips || []).find((x) => x.coreT != null && !x.gone);
    if (hot) return `☢ ${hot.name.toUpperCase()}'S REACTOR BLOWS IN ${Math.ceil(hot.coreT)}s: GET OFF IT!`;
    const crip = (g.enemyShips || []).find((x) => x.crippled && !x.done && !x.gone);
    if (crip) return `☢ ${crip.name} is crippled: blow its REACTOR CORE`;
    const party = (g.enemyShips || []).find((x) => x.kind === 'party' && !x.gone && !x.done);
    if (party) return `🎉 PARTY ABOARD ${party.name.toUpperCase()}`;
    const ships = (g.enemyShips || []).filter((x) => !x.gone);
    if (g.nest && !ships.length) return 'Creatures burrowing in!';
    if (!ships.length) return 'Encounter';
    let incoming = ships.filter((x) => !x.docked), fighting = ships.filter((x) => x.docked && !x.done);
    if (!fighting.length && !incoming.length) return 'Enemy ships beaten — clear the boarders';
    const parts = [];
    if (fighting.length) parts.push(`DOCKED: ${fighting.map((x) => x.name).join(', ')}`);
    const rams = incoming.filter((x) => x.ramming);
    if (rams.length) parts.push(`💢 RAMMING US: ${rams.map((x) => `${x.name} (hull ${Math.round(x.hull / x.hullMax * 100)}%)`).join(', ')}`);
    incoming = incoming.filter((x) => !x.ramming);
    if (incoming.length) parts.push(`incoming: ${incoming.length} (${Math.ceil(Math.min(...incoming.map((x) => x.approachT)))}s)`);
    return parts.join(' · ');
  }

  function setMeter(sel, v, max, cls) {
    const m = $('.g-meter' + sel);
    m.querySelector('i').style.width = pct(v, max);
    m.querySelector('em').textContent = `${Math.ceil(v)}/${max}`;
    m.classList.toggle('bad', cls === 'bad');
  }

  function renderMe(g, me) {
    const def = CLASSES[me.cls];
    const el = $('.g-me');
    const slots = [];
    const w = me.cls === 'vaelift' ? `Vurfenstaff (${me.form})` : CLASSES[me.cls].weapon;
    slots.push(slot('LMB', me.lightning > 0 ? `⚡ Lightning gun (${me.lightning})` : weaponName(me), me.cd.fire, WEAPONS[def.weapon]?.rate || 1));
    for (const [key, k] of [['rmb', 'RMB'], ['q', 'Q'], ['r', 'R'], ['f', 'F'], ['g', 'G'], ['space', 'SPACE']]) {
      const id = def.abilities[key];
      if (!id) continue;
      const A = ABILITIES[id];
      let label = A.name;
      if (id === 'jarswap') label = `Jar: ${me.jar}`;
      if (id === 'staffform') label = `Staff: ${me.form}`;
      if (id === 'cloak' && me.cloaked) label = 'Uncloak';
      if (id === 'phase' && me.phased) label = `Phased ${me.phaseT.toFixed(1)}s`;
      if (id === 'tank' && (me.missionRank || 0) < 2) label = 'Tank (rank 2)';
      slots.push(slot(k, label, me.cd[key] || 0, A.cd || 1, A.desc));
    }
    if (me.cls === 'chef') slots.push(slot('RMB', 'Fish slap', me.cd.f, 9));
    if (me.cls !== 'urchid' && me.cls !== 'engineer') slots.push(slot(fixKey(me).toUpperCase(), 'Repair (hold)', 0, 1, 'Hold to fix the nearest broken system, wall, door or breach. Puts out fires too.'));
    const sm = me.stamMax || 100;
    if (me.equip) slots.push(`<div class="slot held" title="${esc(me.equip.name)}"><kbd>I</kbd><span>${itemName(me.equip)}</span></div>`);
    if (me.cls === 'mrclean' && gearLevel(me, 'kart')) slots.push(slot('G', me.kart ? 'Hop off the kart' : 'Cleaning Kart', 0, 1, 'Hop on the Speeeeedy Cleaning Kart and pick a dirty room.'));
    slots.push(slot('SHIFT', 'Dash', (me.stam ?? sm) < DASH_COST ? (DASH_COST - (me.stam ?? sm)) / 26 : 0, DASH_COST / 26, 'A quick dash with a puff of smoke. Uses stamina.'));
    const buffs = (me.buffs || []).map((b) => `<span class="buff" title="${esc(JSON.stringify(b))}">${b.tag || 'buff'} ${Math.ceil(b.t)}s</span>`).join('');
    const extra = [];
    if (me.cls === 'engineer') { const n = g.objs.filter((o) => o.kind === 'turret' && o.owner === me.id).length, max = 2 + me.upgrades[1]; extra.push(`<b class="${n >= max ? 'good' : ''}">Turrets ${n}/${max}</b>`); }
    if (me.cls === 'agent') extra.push(`Mission rank ${me.missionRank || 0}${me.disguise != null ? ` · <b class="good">disguised as ${esc(g.roster[me.disguise]?.name || '?')}</b>` : ''}${(me.missionRank || 0) >= 4 ? ' · laser' : ''}`);
    if (me.cls === 'slots' && me.coinWinT > 0) extra.push(`<b class="good">WINNING STREAK ×${me.coinWinMul} (${Math.ceil(me.coinWinT)}s)</b>`);
    if (me.makeshift?.ammo > 0) extra.push(`<b class="good">Makeshift ${MAKESHIFT_UP[me.makeshift.up || 0]?.name || 'gun'}: ${me.makeshift.ammo} shots ${me.makeshift.away ? "(put away: X to draw it)" : "(LMB · X to swap back)"}</b>`);
    if (me.cls === 'urchid') extra.push('Contributes nothing. Cannot die. Living the dream.');
    const ready = xpReady(me);
    el.innerHTML = `
      <div class="who"><canvas class="portrait" width="56" height="56"></canvas>
        <div><b>${esc(me.name)}</b> <span class="muted">${def.name}</span>
          <div class="hp"><i style="width:${pct(me.hp, me.maxHp)}"></i><em>${me.alive ? `${Math.ceil(me.hp)} HP` : `DOWN ${Math.ceil(me.downT)}s`}</em></div>
          ${me.cls !== 'urchid' ? `<div class="stam ${(me.stam ?? sm) < DASH_COST ? 'low' : ''}" title="Stamina ${Math.floor(me.stam ?? sm)}/${sm}"><i style="width:${pct(me.stam ?? sm, sm)}"></i></div>` : ''}
          <div class="wallet">💰 ${Math.floor(me.wallet)} <span class="xp ${ready ? 'ready' : ''}" title="Experience: earned by doing your job. Spend it on stars (Tab).">✦ ${Math.floor(me.xp || 0)} xp${ready ? ' · ★ ready' : ''}</span> <span class="muted">· <kbd>Tab</kbd> upgrades · <kbd>C</kbd> crew · <kbd>Esc</kbd> menu</span></div>
        </div></div>
      <div class="slots">${slots.join('')}</div>
      ${extra.length ? `<div class="extra">${extra.join(' · ')}</div>` : ''}
      ${buffs ? `<div class="buffs">${buffs}</div>` : ''}`;
    const pc = el.querySelector('.portrait').getContext('2d');
    pc.clearRect(0, 0, 56, 56);
    drawCrew(pc, { ...me, x: 28, y: 30, r: 16, facing: -Math.PI / 2, alive: true, hurtT: 0, cloaked: false, phased: false, moving: false, swingT: 0 }, performance.now() / 1000);
  }
  /** The trainer's team on the HUD: how many are out of how many, who's ready, and the recall/catalog buttons. */
  let teamHtml = '';
  function renderTeam(g, me) {
    const el = $('.g-team');
    const on = me.cls === 'trainer';
    el.classList.toggle('hidden', !on);
    if (!on) return;
    const out = g.mobs.filter((m) => m.alive && m.isMonster && m.ownerId === me.id).length, limit = 1 + me.upgrades[0];
    const list = me.monsters || [];
    const row = (m) => `<li class="${m.out ? 'out' : m.reviveT > 0 ? 'ko' : 'ready'}"><i></i><span>${m.starter ? '★' : ''}${esc(m.name)} <small>Lv ${m.lvl || 1}${m.sp ? ` · ${m.sp} pt` : ''}</small></span><em>${m.out ? 'out' : m.reviveT > 0 ? `${Math.ceil(m.reviveT)}s` : 'ready'}</em></li>`;
    const html = `<div class="th"><b>🐾 Team</b><span class="${out >= limit ? 'full' : ''}">out ${out}/${limit}</span></div>
      ${list.length ? `<ul>${list.slice(0, 6).map(row).join('')}</ul>${list.length > 6 ? `<p class="more">+${list.length - 6} more in the catalog</p>` : ''}` : '<p class="more">No monsters yet: weaken one, then Q</p>'}
      <div class="row"><button data-team="recall" ${out ? '' : 'disabled'}>↩ Recall all <kbd>R</kbd></button><button data-team="catalog">📖 Catalog <kbd>K</kbd></button></div>`;
    if (html !== teamHtml) { el.innerHTML = html; teamHtml = html; }
  }
  $('.g-team').addEventListener('click', (e) => {
    const b = e.target.closest('[data-team]'); if (!b || b.disabled) return;
    b.blur(); api.sfx?.ui();
    if (b.dataset.team === 'recall') api.cmd({ t: 'recallAll' });
    else openModal('catalog');
  });
  /** The HELP! button (with its cooldown), and the banner when somebody else has called for help. */
  let helpBarHtml = '';
  function renderHelp(g, me) {
    const btn = $('.g-helpbtn'), bar = $('.g-helpbar');
    const can = me.cls !== 'urchid' && g.phase !== 'ending';
    btn.classList.toggle('hidden', !can);
    if (can) {
      const left = Math.max(0, (me.helpAt ?? -1e9) + HELP.cooldown - g.time);
      const on = g.help?.by === me.id && g.time < g.help.until;
      const label = on ? `🆘 HELP ON · ${Math.ceil(g.help.until - g.time)}s (click to stop)` : left > 0 ? `🆘 Help! ${Math.ceil(left)}s` : '🆘 Help!';
      if (btn.textContent !== label) btn.textContent = label;
      btn.disabled = !on && left > 0;
      btn.classList.toggle('on', on);
    }
    const h = g.help && g.time < g.help.until ? g.help : null;
    const mine = h && h.by === me.id;
    bar.classList.toggle('hidden', !h);
    if (!h) return;
    const who = g.crew.find((c) => c.id === h.by), q = ABILITIES[CLASSES[h.cls].abilities.q];
    const html = mine ? `🆘 Help is on the way! Everyone has your powers for <b>${Math.ceil(h.until - g.time)}s</b>.`
      : `🆘 <b>${esc(who?.player || who?.name || '?')}</b> needs help with <b>${HELP_TASKS[h.cls] || 'their job'}</b>! ${q ? `<kbd>B</kbd> ${esc(q.name)}` : ''}${h.cls === 'engineer' ? ' · you repair like an engineer' : h.cls === 'mrclean' ? ' · you sweep and spray like a janitor' : ''} <small>${Math.ceil(h.until - g.time)}s</small>`;
    if (html !== helpBarHtml) { bar.innerHTML = html; helpBarHtml = html; }
  }
  $('.g-helpbtn').addEventListener('click', (e) => { e.currentTarget.blur(); api.sfx?.ui(); api.cmd({ t: 'help' }); });

  /** The monster catalog: the whole team, the lineup order, and each one's advancement tree. */
  function catalogHtml(g, me) {
    if (me.cls !== 'trainer') return '<h2>📖 Monster catalog</h2><p class="muted">Only the monster trainer has one.</p><div class="row end"><button data-act=\'{"close":1}\'>Close</button></div>';
    const btn = (label, act, ok = true, cls = '') => `<button class="${cls}" ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    const list = me.monsters || [];
    const cube = CUBES[me.cube || 0];
    const card = (m, i) => {
      const T = m.tree || {}, need = monNeed(m.lvl || 1), cost = monTrainCost(m);
      const ty = g.roster[m.type];
      return `<div class="mon ${m.out ? 'out' : m.reviveT > 0 ? 'ko' : ''}">
        <div class="mhead"><span class="ord">${i + 1}</span><canvas data-mon="${m.type}" width="48" height="48"></canvas>
          <div><b>${m.starter ? '★ ' : ''}${esc(m.name)}</b> <small>Lv ${m.lvl || 1} · ${esc(ty?.name || '')}</small>
          <div class="mxp" title="${Math.floor(m.xp || 0)}/${need} xp to the next level"><i style="width:${pct(m.xp || 0, need)}"></i></div>
          <small>${m.out ? '🟢 out fighting' : m.reviveT > 0 ? `💤 reviving ${Math.ceil(m.reviveT)}s` : '⚪ ready'} · ❤ ×${(m.hpMul || 1).toFixed(1)} · 💪 ×${(m.dmgMul || 1).toFixed(1)}</small></div>
          <div class="mord">${btn('▲', { t: 'monsterMove', mid: m.id, d: -1 }, i > 0, 'ghost')}${btn('▼', { t: 'monsterMove', mid: m.id, d: 1 }, i < list.length - 1, 'ghost')}</div></div>
        <div class="tree">${Object.entries(MON_STATS).map(([k, S]) => `<div class="branch" title="${esc(S.desc)}"><span>${S.icon} ${S.name}</span><span class="pips">${Array.from({ length: MON_STAT_MAX }, (_, j) => `<i class="${j < (T[k] || 0) ? 'on' : ''}"></i>`).join('')}</span>${btn('+', { t: 'monsterUp', mid: m.id, stat: k }, (m.sp || 0) > 0 && (T[k] || 0) < MON_STAT_MAX)}</div>`).join('')}</div>
        <div class="row"><small class="sp">${m.sp || 0} skill point${m.sp === 1 ? '' : 's'} (they level up from their own kills)</small>${btn(`Train: +1 point (${cost} of your XP)`, { t: 'monsterTrain', mid: m.id }, (me.xp || 0) >= cost, 'ghost')}${m.out ? '' : btn('Release', { t: 'release', mid: m.id }, true, 'ghost danger')}</div>
      </div>`;
    };
    setTimeout(() => card_draw(g), 0);
    return `<h2>📖 Monster catalog <small class="muted">${list.length} monsters · ${cube.name}s</small></h2>
      <p class="muted">The lineup order is the summon order (F sends out the first one that's ready). Each monster levels up from its own kills; spend its skill points on its tree, or train it with your own XP. Better capture cubes are sold at ports.</p>
      <div class="mons">${list.map(card).join('') || '<p class="muted">Nobody yet. Weaken an enemy and throw a cube (Q).</p>'}</div>
      <div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
  }
  function card_draw(g) {
    card.querySelectorAll('canvas[data-mon]').forEach((cv) => { const ty = g.roster[+cv.dataset.mon]; if (!ty) return; const c = cv.getContext('2d'); c.clearRect(0, 0, 48, 48); drawMob(c, { x: 24, y: 26, r: 14, facing: Math.PI / 2, id: +cv.dataset.mon, hp: 1, maxHp: 1 }, ty, 0); });
  }
  /** The reels, drawn every frame while the casino is open: each one a column of gem symbols dropping past a window. */
  let slotLoop = false;
  function slotAnim() {
    if (slotLoop) return;
    slotLoop = true;
    const step = () => {
      const cv = card.querySelector('canvas[data-reels]');
      const me = api.me();
      if (!cv || modalKind !== 'panel' || !me) { slotLoop = false; return; }
      const c = cv.getContext('2d'), W = cv.width, H = cv.height;
      const S = me.slot, last = me.lastSpin, now = gameNow();
      c.fillStyle = '#1a0c10'; c.fillRect(0, 0, W, H);
      const n = Math.round(W / 90);
      for (let i = 0; i < n; i++) {
        const x = i * 90 + 6, w = 78;
        const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2a1a10'); gr.addColorStop(0.5, '#fff6e0'); gr.addColorStop(1, '#2a1a10');
        c.fillStyle = gr; c.fillRect(x, 6, w, H - 12);
        c.save(); c.beginPath(); c.rect(x, 6, w, H - 12); c.clip();
        c.font = '34px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#5a1a20';
        const reel = S?.reels[i];
        if (reel) {
          // the strip drops past: fractional position for smooth scrolling (stopped: snaps to its symbol)
          const pos = reel.stop != null ? reel.stop : reel.off + Math.max(0, now - S.t0) * reel.speed;
          const base = Math.floor(pos), frac = reel.stop != null ? 0 : pos - base;
          for (let k = -2; k <= 2; k++) {
            const idx = ((base - k) % REEL_LEN + REEL_LEN) % REEL_LEN;
            c.fillText(reel.strip[idx], x + w / 2, H / 2 + (k + frac) * 46);
          }
        } else if (last?.reels?.[i]) c.fillText(last.reels[i], x + w / 2, H / 2);
        else c.fillText('7', x + w / 2, H / 2);
        c.restore();
        // the window: what you get is what's in it when you stop
        c.strokeStyle = reel?.stop != null ? '#7cff9a' : '#f4c542'; c.lineWidth = 3; c.strokeRect(x + 2, H / 2 - 24, w - 4, 48);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function weaponName(me) {
    return { pistol: 'Blaster', wrench: 'Wrench (repairs too)', heckle: 'Heckle', dualpistol: 'Dual pistols', cleaver: 'Cleaver', axe: 'Axe', rocket: 'Rockets', rifle: 'Assault rifle',
      shotgun: 'Shotgun', jar: `Throw ${me.jar} jar`, bite: 'Bite', dagger: 'Dagger (from behind: instant kill)', whip: 'Whip', bubble: 'Blow bubbles', staff: 'Vurfenstaff', ppk: 'Walther PPK', coins: 'Fire coins ($1, they go right through)' }[CLASSES[me.cls].weapon];
  }
  function slot(key, label, cd, max, desc = '') {
    const f = cd > 0 ? Math.min(1, cd / max) : 0;
    return `<div class="slot ${cd > 0 ? 'cd' : ''}" title="${esc(desc)}"><kbd>${key}</kbd><span>${esc(label)}</span>${cd > 0.05 ? `<i style="height:${(f * 100).toFixed(0)}%"></i><em>${cd.toFixed(1)}</em>` : ''}</div>`;
  }

  /** Whose side a ship's on: ours (green), nobody's yet (yellow), or theirs (red). */
  const shipSide = (es) => (es.neutral ? 'neutral' : es.friendly ? 'ally' : '');
  const shipIcon = (es) => (es.neutral ? '❔ ' : es.friendly ? '🤝 ' : es.betrayed ? '🗡 ' : '');
  const shipNote = (es) => (es.neutral ? '<small class="sidenote">neutral: watching to see who wins…</small>' : es.friendly ? '<small class="sidenote">on our side</small>' : es.betrayed ? '<small class="sidenote">betrayed us!</small>' : '');
  /** A ship ramming us: the shoving match (who's pushing whom) and how close each hull is to being broken into. */
  function ramHtml(g, es) {
    const fu = (es.ramLossUs || 0) / g.ship.hullMax, ft = (es.ramLoss || 0) / es.hullMax, push = es.push || 0;
    const st = { ram: '💥 driving into them', evade: '🛞 steering away', hold: '✋ just holding on', none: '⚠ nobody at the helm!' }[es.stance] || '';
    return `<div class="side them incoming ramside"><b>💢 ${esc(es.name)}</b><small>ramming us · ${st}</small>
      <div class="tug" title="Who's winning the shove"><span>us</span><div><i style="left:${(50 + push * 50).toFixed(0)}%"></i></div><span>them</span></div>
      <small>${push > 0.15 ? '<b class="bad">They\'re shoving us about!</b>' : push < -0.15 ? '<b class="good">We\'re pushing them back!</b>' : 'Dead even…'}</small>
      <div class="dbar hullb"><label>Our hull -${Math.round(fu * 100)}%</label><div><i style="width:${Math.min(100, fu / RAM_BREAK * 100).toFixed(0)}%"></i></div></div>
      <div class="dbar"><label>Theirs -${Math.round(ft * 100)}%</label><div><i style="width:${Math.min(100, ft / RAM_BREAK * 100).toFixed(0)}%"></i></div></div>
      <small>First to lose ${Math.round(RAM_BREAK * 100)}% gets broken into.</small></div>`;
  }
  /** The class's headline stat (kills, repairs, messes cleaned...). */
  function statHtml(c) {
    const S = CLASS_STAT[c.cls]; if (!S) return '';
    const v = S[0] === 'kills' ? c.kills || 0 : c.tally?.[S[0]] || 0;
    return `<span class="cst" title="${esc(S[2])}">${S[1]} ${v}</span>`;
  }
  function renderCrew(g, me) {
    const el = $('.g-crew');
    setHtml(el, `<h4>Crew ${g.crew.length}/17</h4>` + g.crew.map((c) => `
      <div class="cm ${c.alive ? '' : 'down'} ${c === me ? 'me' : ''}" style="--c:${CLASSES[c.cls].color}">
        <span class="dot"></span><span class="n">${esc(c.name)}${api.online ? (c.human ? ` <small class="pl">player</small>` : ' <small class="bot">bot</small>') : ''}</span><span class="cl">${CLASSES[c.cls].name}</span>${statHtml(c)}
        <span class="mini"><i style="width:${c.cls === 'urchid' ? 100 : pct(c.hp, c.maxHp)}"></i></span>
      </div>`).join('') + (g.joe.state === 'saved' ? '<div class="cm" style="--c:#f0a030"><span class="dot"></span><span class="n">Joe</span><span class="cl">Brother · NPC</span></div>' : ''));
  }

  function renderBriefing(g, banner) {
    const solo = g.mix.length === 1 && g.mix[0].pct === 100;
    banner.innerHTML = `
      <div class="sea">${depthText(g)}</div>
      <div class="mix ${solo ? 'solo' : ''}">${g.mix.map((m) => `<div class="foe ${m.rare ? 'rare' : ''}"><canvas width="${solo ? 128 : 64}" height="${solo ? 128 : 64}" data-type="${m.type}"></canvas><b>${esc(g.roster[m.type].name)}</b><span>${m.pct}%</span>${m.rare ? '<small>rare!</small>' : ''}</div>`).join('')}</div>
      ${solo ? '<div class="solo-note">Just one. THE MAIN EVENT. It eats ships.</div>' : ''}
      <div class="dig">DIG!</div>`;
    banner.querySelectorAll('canvas').forEach((cv) => {
      const type = g.roster[+cv.dataset.type];
      const c = cv.getContext('2d');
      const S = cv.width / 2;
      const r = Math.min(S * 0.7, (solo ? 26 : 14) * Math.min(type.size, 2.2));
      drawMob(c, { x: S, y: S, r, facing: Math.PI / 2, id: 1 }, type, 0);
    });
  }

  // -------------------------------------------------------------------------
  function render(force) {
    if (!modalKind) return;
    if (!force && holding && performance.now() - heldAt < 1500) return;
    const g = api.game(), me = api.me();
    if (!g) return;
    let html = '';
    switch (modalKind) {
      case 'story': html = storyHtml(g.storyOpen, g, api.me()); break;
      case 'route': html = routeHtml(g, me); break;
      case 'port': html = portHtml(g, me); break;
      case 'aftermath': html = aftermathHtml(g); break;
      case 'panel': html = panelHtml(g, me, modalData); break;
      case 'upgrades': html = upgradesHtml(g, me); break;
      case 'catalog': html = catalogHtml(g, me); break;
      case 'vanity': html = vanityHtml(me, modalData || {}); break;
      case 'crew': html = crewHtml(g, me); break;
      case 'pause': html = pauseHtml(g); break;
      case 'help': html = helpHtml(); break;
      case 'end': html = endHtml(g); break;
      case 'mission': html = missionHtml(g, me); break;
      case 'trader': html = traderHtml(g, me); break;
      case 'roomask': html = roomAskHtml(g, me); break;
      case 'kart': html = kartHtml(g, me); break;
      case 'tunnel': { const ts = tunnelTargets(g);
        html = `<h2>⛏ Dig a tunnel</h2><p class="muted">Straight from our hull into one of their rooms: another way in (and out). ${TUNNEL_COST} scrap each, as many as you like. Scrap: ${g.ship.scrap}.</p><div class="col">${ts.map((x) => `<button ${g.ship.scrap < TUNNEL_COST ? 'disabled' : ''} data-act='${JSON.stringify({ t: 'digTunnel', room: x.room })}'>⛏ ${esc(x.name)}</button>`).join('') || '<p class="muted">No enemy ship docked (or none of its rooms face us).</p>'}</div><div class="row end"><button class="ghost" data-act='{"close":1}'>Close</button></div>`; break; }
      case 'threat': html = g.threatT > 0 && g.phase === 'aftermath' ? `<h2>📡 Ships approaching!</h2><p>A bigger ship heard us. It gets here in <b>${Math.ceil(g.threatT)}s</b>. We should leave.</p><div class="row end"><button data-act='{"t":"continue"}'>🚀 Undock now</button><button class="ghost" data-act='{"close":1}'>Stay and risk it</button></div>` : (setTimeout(() => closeModal(), 0), ''); break;
      case 'inventory': html = inventoryHtml(g, me); break;
      case 'starter': html = starterHtml(g, me); break;
      case 'stranded': html = `<h2>⚠ Stranded</h2><p>Out of fuel in the middle of the dirt. You can call for a fuel drop (60 money). Every ship in the area will hear it — expect company.</p><div class="row"><button data-act='{"t":"callFuel"}'>Call for fuel (60)</button></div>`; break;
    }
    if (tearConfirm && (modalKind === 'port' || modalKind === 'roomask')) {
      const T0 = tearConfirm;
      html = `<div class="tearwarn"><b>⚠ Tear out the ${esc(ROOMS[T0.type].name)}?</b><p>The ship leans on this one: ${esc(CRITICAL_ROOMS[T0.type])}. Lose it and you'll feel it.</p><div class="row"><button class="bad" data-act='${JSON.stringify({ ...T0.cmd, sure: true })}'>Tear it out anyway</button><button class="ghost" data-act='{"tearCancel":1}'>Keep it</button></div></div>` + html;
    }
    if (force || html !== lastHtml) {
      // keep typed input in forms
      const input = card.querySelector('input[name=code]');
      const val = input?.value; const focused = document.activeElement === input;
      card.innerHTML = html; lastHtml = html;
      if (modalKind === 'pause') fillVolumes();
      const ni = card.querySelector('input[name=code]');
      if (ni && val) ni.value = val;
      if (ni && focused) ni.focus();
    }
  }

  /** Have I already voted on what's up for a vote right now (a story beat, or the fork in the tunnel)? */
  function voteKey(g) { return !g ? null : g.storyOpen ? `story:${g.storyOpen.title}:${g.level}` : g.phase === 'route' ? `route:${g.level}` : null; }
  function iVoted(g, me) {
    if (!me || g.crew.filter((c) => c.human).length <= 1) return false;
    const votes = g.storyOpen ? g.storyOpen.votes : g.phase === 'route' ? g.route?.votes : null;
    if (!g.storyOpen && g.phase !== 'route') return false;
    return votes?.[me.id] != null || (myVote != null && myVote === voteKey(g));
  }
  /** The button that closes a story beat: at a port (or a city, a depot, a dock) it takes you in. */
  function storyGo(g) {
    if (g?.phase !== 'port' || !g.port) return 'Keep digging';
    return { city: 'Go into the city', port: 'Go into the port', fuel: 'Go into the fuel depot', repair: 'Go into the repair dock' }[g.port.kind] || 'Go ashore';
  }
  function storyHtml(s, g, me) {
    if (!s) return '';
    const humans = g ? g.crew.filter((c) => c.human) : [];
    const voting = humans.length > 1 && (['distress', 'choice', 'journal', 'lead'].includes(s.kind) || s.joe || s.readAll);
    const votes = s.votes || {};
    const count = (id) => Object.values(votes).filter((v) => v === id).length;
    const mine = me && votes[me.id];
    const left = humans.filter((c) => votes[c.id] == null).length;
    const head = !voting ? '' : (s.joe || s.readAll) && !s.choices ? `<p class="votehint">📜 Everyone aboard reads ${s.readAll ? 'this' : "Joe's notes"} before we go on. ${left} of ${humans.length} still reading.${mine != null ? ' Go defend the ship while you wait.' : ''}</p>`
      : `<p class="votehint">🗳 Everyone aboard votes on this one. ${left} of ${humans.length} still to vote.${mine != null ? ' You voted: go defend the ship while you wait.' : ''}</p>`;
    const btns = s.choices ? head + s.choices.map((c) => `<button class="${mine === c.id ? 'voted' : ''}" ${mine != null ? 'disabled' : ''} data-act='${JSON.stringify({ t: 'storyOk', choice: c.id })}'>${esc(c.label)}${voting && count(c.id) ? ` · ${count(c.id)}` : ''}</button>`).join('')
      : voting ? head + `<button ${mine != null ? 'disabled' : ''} data-act='{"t":"storyOk"}'>${mine != null ? 'Waiting for the others…' : s.kind === 'journal' ? 'Close the journal' : s.joe ? "I've read it" : storyGo(g)}</button>` : `<button data-act='{"t":"storyOk"}'>${s.kind === 'journal' ? 'Close the journal' : storyGo(g)}</button>`;
    const look = s.style || (s.joe ? 'journal' : '');
    // Joe's finds look like what they are: a torn, stained journal page in his scrawl, or words gouged into rock
    if (look === 'journal' || look === 'wall') return `<div class="story ${s.kind} ${look}"><div class="sheet"><h2>${esc(s.title)}</h2>${s.lines.map((l, i) => `<p class="${i === 0 ? 'main' : i === 1 ? 'hook' : 'aside'}">${esc(l)}</p>`).join('')}</div><div class="row">${btns}</div></div>`;
    return `<div class="story ${s.kind}"><h2>${esc(s.title)}</h2>${s.lines.map((l) => `<p>${esc(l)}</p>`).join('')}<div class="row">${btns}</div></div>`;
  }

  function routeHtml(g, me) {
    const nodes = g.route?.nodes || [];
    const pilot = g.crew.find((c) => c.cls === 'pilot');
    const locked = nodes.find((n) => n.locked);
    const humans = g.crew.filter((c) => c.human);
    const voting = humans.length > 1;
    const votes = g.route?.votes || {};
    const tally = {};
    for (const [id, i] of Object.entries(votes)) { const c = g.crew.find((x) => String(x.id) === id); if (c?.human) tally[i] = (tally[i] || 0) + (c === g.skipper ? 3 : 1); }
    const left = g.route?.voteT != null ? Math.max(0, Math.ceil(40 - (g.route.t - g.route.voteT))) : null;
    const line = voting
      ? `🗳 Vote on where we stop (${g.skipper?.cls === 'pilot' ? "the pilot's" : "the captain's"} vote counts 3x).${left != null ? ` Closes in ${left}s.` : ''} ${humans.filter((c) => votes[c.id] == null).length} still to vote.`
      : 'Pick where we stop next. (Only players choose: the bots go where you go.)';
    return `<h2>The tunnel forks</h2>
      <p class="muted">${line}
      Fuel ${Math.ceil(g.ship.fuel)}/${g.ship.fuelMax} · Hull ${Math.ceil(g.ship.hull)}/${g.ship.hullMax}</p>
      <div class="nodes">${nodes.map((n, i) => `<button class="node ${n.locked ? 'locked' : ''} ${votes[me?.id] === i ? 'voted' : ''}" style="--c:${n.color}" ${n.locked ? 'disabled' : ''} data-act='${JSON.stringify({ t: 'route', i })}'>
        <span class="ic">${n.icon}</span><b>${esc(n.name)}</b><span>${esc(n.desc)}</span>${voting ? `<em class="votes">${tally[i] ? `${tally[i]} vote${tally[i] > 1 ? 's' : ''}` : ''}${votes[me?.id] === i ? ' · yours' : ''}</em>` : ''}</button>`).join('')}</div>
      ${locked ? `<form data-form="transponder" class="tp"><label>Targeting computer — transponder ID</label><div class="row"><input name="code" maxlength="6" autocomplete="off" placeholder="####"><button>Lock on</button></div></form>` : ''}`;
  }

  function aftermathHtml(g) {
    const l = g.lastLoot;
    const me = api.me();
    const crates = g.objs.filter((o) => o.kind === 'crate').length;
    const pilot = g.skipper || g.crew.find((c) => c.cls === 'pilot');
    const iAmPilot = !pilot || pilot === me || !pilot.human;
    const bridge = g.rooms.find((r) => r.owner === 'us' && r.type === 'bridge');
    const fires = g.objs.filter((o) => o.kind === 'fire').length;
    return `<h2>${l?.fled ? 'We got away' : 'Victory!'}</h2>
      ${l ? `<p>+${Math.round(l.scrap)} scrap · +${l.gems} gems · +${Math.round(l.money)} money for everyone</p>` : ''}
      ${crates ? `<p class="good">${crates} loot crate${crates > 1 ? 's' : ''} on their ship. Walk over and press E on them. (Whatever's left gets stripped when we undock.)</p>` : ''}
      ${g.breaches ? `<p class="bad">${g.breaches} hull breach${g.breaches > 1 ? 'es' : ''} still open. They leak dirt, drain the hull, and things crawl in through them.</p>` : ''}
      ${fires ? `<p class="bad">🔥 ${fires} fire${fires > 1 ? 's' : ''} still burning. Hold E next to them.</p>` : ''}
      ${bridge && bridge.sys.hp <= 0 ? '<p class="bad">The bridge is wrecked: we can\'t undock until it\'s repaired.</p>' : ''}
      <p class="muted">Take a moment: loot, repair (hold R), put out fires, clean up, cook, research. ${iAmPilot ? `You give the signal to undock once everyone is back aboard${pilot?.cls !== 'pilot' && pilot === me ? ' (the pilot is a bot, so it\'s the captain\'s call: yours)' : ''}.` : `Only ${esc(pilot.player || pilot.name)} (${pilot.cls === 'pilot' ? 'the pilot' : 'the captain'}) can undock.`}${!pilot?.human && pilot ? ` ${esc(pilot.name)} undocks on their own in about a minute.` : ''}</p>
      <div class="row"><button data-act='{"t":"continue"}'>${iAmPilot ? (g.resume ? 'Back to the descent' : 'Undock & keep digging') : `Ask ${esc(pilot.player || pilot.name)} to undock`}</button><button class="ghost" data-act='{"ui":"stay"}'>Stay & loot</button></div>`;
  }

  function portHtml(g, me) {
    const P = g.port; if (!P) return '';
    const s = g.ship;
    const tabs = ['market', 'chef', 'ship', 'rooms', 'crew'].filter((t) => (t === 'rooms' ? P.rooms : t === 'ship' ? P.upgrades : t === 'chef' ? P.shop && me.cls === 'chef' : true));   // (the chef's market is the chef's: nobody else sees it)
    if (portTab === 'chef' && !tabs.includes('chef')) portTab = 'market';
    const tabBtns = tabs.map((t) => `<button class="tab ${portTab === t ? 'on' : ''}" data-act='${JSON.stringify({ tab: t })}'>${{ market: 'Market', chef: "🍳 Chef's market", ship: 'Ship upgrades', rooms: 'Build rooms', crew: 'Crew & class' }[t]}</button>`).join('');
    let body = '';
    const btn = (label, act, ok = true) => `<button ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    if (furnPick && P.kind === 'city') {
      const F = FURNITURE[furnPick];
      const opts = g.rooms.map((r, i) => [r, i]).filter(([r]) => r.owner === 'us' && !r.gone && r.type !== 'corridor');
      const full = (r) => (s.furniture || []).filter((f) => f.sx === r.sx && f.sy === r.sy).length >= FURNITURE_SPOTS.length;
      body = `<p>Which room gets the new <b>${F.icon} ${F.name}</b>? (${F.cost})</p><div class="grid2">${opts.map(([r, i]) => btn(`${esc(r.name)}${full(r) ? ' (full)' : ''}`, { t: 'buyFurniture', type: furnPick, room: i }, !full(r) && me.wallet >= F.cost)).join('')}</div>
        <div class="row"><button class="ghost" data-act='{"pickF":null}'>Cancel</button></div>`;
    } else if (portTab === 'market' || !tabs.includes(portTab)) {
      const fuelNeed = Math.ceil(s.fuelMax - s.fuel), hullNeed = Math.ceil(s.hullMax - s.hull);
      const mine = CLASS_GEAR.filter((G) => G.cls === me.cls);
      const fm = me.cls === 'farmer' ? `<h3>🧺 Farmers' Market <small class="muted">only you can see this stall</small></h3><div class="grid2">${(me.cropBag || []).map((cr, i) => `<div class="item"><b>${plantOf(cr.plant).icon} ${esc(cropName(cr))}</b><span>${cropPrice(g, cr)} each</span>${btn(`Sell (${cropPrice(g, cr) * cr.n})`, { t: 'sellCrop', i })}</div>`).join('') || '<p class="muted">Nothing to sell: grow something!</p>'}</div>${(me.cropBag || []).length > 1 ? btn('Sell everything', { t: 'sellCrop', all: true }) : ''}` : '';
      body = `${fm}${mine.length ? `<h3>✨ Just for the ${esc(CLASSES[me.cls].name)}</h3><div class="grid2">${mine.map((G) => { const lvl = gearLevel(me, G.id), max = G.max || 1, cost = G.cost * (lvl + 1); return `<div class="item gear"><b>${G.icon} ${esc(G.name)}${max > 1 ? ` <small>Lv ${lvl}/${max}</small>` : ''}</b><span>${esc(G.desc)}</span>${lvl >= max ? '<em>OWNED</em>' : btn(`Buy (${cost})`, { t: 'buyGear', id: G.id }, me.wallet >= cost)}</div>`; }).join('')}</div>` : ''}<div class="grid2">
        ${s.goldBars ? `<div class="item gold"><b>🥇 Sell gold bars</b><span>${s.goldBars} bars × ${goldBarValue(g.tier)} (10 gems' worth each) × ${P.gemPrice} = ${Math.round(s.goldBars * goldBarValue(g.tier) * P.gemPrice)}, split between ${g.crew.length} crew</span>${btn('Sell all', { t: 'sellGold' })}</div>` : ''}
        <div class="item"><b>💎 Sell gems</b><span>${s.gems} gems × ${P.gemPrice} = ${s.gems * P.gemPrice}, split between ${g.crew.length} crew</span>${btn('Sell all', { t: 'sell' }, s.gems > 0)}</div>
        ${me.cls === 'trainer' && CUBES[(me.cube || 0) + 1] ? (() => { const k = (me.cube || 0) + 1, C = CUBES[k]; return `<div class="item"><b>🧊 ${C.name}s</b><span>Catch monsters with up to ${Math.round((0.35 + C.thr) * 100)}% health left (better with Better Cubes), thrown faster. Yours: ${CUBES[me.cube || 0].name}.</span>${btn(`Upgrade (${C.cost})`, { t: 'buyCube', grade: k }, me.wallet >= C.cost)}</div>`; })() : ''}
        <div class="item"><b>⛽ Fuel</b><span>${fuelNeed} needed · ${P.fuelPrice}/unit</span>${btn(`Fill up (${Math.ceil(fuelNeed * P.fuelPrice)})`, { t: 'buyFuel' }, fuelNeed > 0 && me.wallet >= 1)}</div>
        ${(() => { const cap = Math.floor(s.waterMax * WATER.ration), need = Math.max(0, cap - Math.floor(s.water || 0)), price = P.waterPrice || WATER.price;
          return `<div class="item"><b>💧 Water</b><span>${Math.floor(s.water || 0)}/${s.waterMax} in the vat · ${price}/unit · the port only rations it up to two-thirds (${cap})</span>${btn(need ? `Top up ${need} (${Math.ceil(need * price)})` : 'Rationed: full enough', { t: 'buyWater' }, need > 0 && me.wallet >= price)}</div>`; })()}
        <div class="item"><b>🛠 Hull patch</b><span>${hullNeed} hull missing · 1 per 2 hull</span>${btn(`Patch (${Math.ceil(hullNeed / 2)})`, { t: 'repairHull' }, hullNeed > 0 && me.wallet >= 1)}</div>
        <div class="item"><b>🔧 Dock crew</b><span>Fix every system, door, wall and breach</span>${btn('Fix all (40)', { t: 'fixAll' }, me.wallet >= 40)}</div>
        ${P.shop ? `<div class="item"><b>🚀 D-missile</b><span>${s.missiles}/${s.missilesMax} in the rack</span>${btn('Buy (25)', { t: 'buyMissile' }, me.wallet >= 25 && s.missiles < s.missilesMax)}</div>
        <div class="item"><b>⚙ Scrap</b><span>25 scrap for repairs & gadgets</span>${btn('Buy (20)', { t: 'buyScrap' }, me.wallet >= 20)}</div>
        <div class="item"><b>🍖 Groceries</b><span>1 grub, shroom, fish, spice</span>${btn('Buy (15)', { t: 'buyFood' }, me.wallet >= 15)}</div>
        ${P.kind === 'city' ? Object.entries(FURNITURE).map(([id, F]) => { const n = (s.furniture || []).filter((f) => f.type === id).length;
          return `<div class="item city"><b>${F.icon} ${F.name} <small>${n}/${F.max}</small></b><span>${F.desc} Only in the Deep Cities.</span>${btn(`Buy (${F.cost}) · pick a room`, { pickF: id }, me.wallet >= F.cost && n < F.max)}</div>`; }).join('') : ''}
        ${s.items.map((it, i) => { const G = SHIP_GUNS[it.id]; const price = Math.max(40, Math.round((G.cost || 80) * 0.5)); return `<div class="item"><b>🔫 Sell <span style="color:${rarColor(it.id)}">${G.name}</span> <small style="color:${rarColor(it.id)}">${G.rarity}</small></b><span>Sitting in storage, not in the rack${sellsWeapons(g, me) ? '' : ' · only the missile tech sells weapons'}</span>${btn(`Sell (${price})`, { t: 'sellGun', item: i }, sellsWeapons(g, me))}</div>`; }).join('')}
        ${s.items.length > 1 && sellsWeapons(g, me) ? `<div class="item"><b>🔫 Sell every stored gun</b><span>${s.items.length} guns</span>${btn(`Sell all (${s.items.reduce((a, it) => a + Math.max(40, Math.round((SHIP_GUNS[it.id].cost || 80) * 0.5)), 0)})`, { t: 'sellGun', all: true })}</div>` : ''}
        ${s.food.crops ? `<div class="item"><b>🌽 Sell crops</b><span>${s.food.crops} crops</span>${btn('Sell', { t: 'sellCrops' })}</div>` : ''}
        ${me.cls === 'agent' ? `<div class="item"><b>🍸 Meet a contact</b><span>Swap "knowledge" for "information": more marked targets</span>${btn('Buy intel (40)', { t: 'buyIntel' }, me.wallet >= 40)}</div>` : ''}` : ''}
      </div>`;
      body += lootSellHtml(g, me, btn);
    } else if (portTab === 'chef') {
      body = chefMarketHtml(g, me, btn);
    } else if (portTab === 'ship') {
      body = `${g.ourRooms.length >= TELEPORT_ROOMS || s.teleports ? `<div class="item tele"><b>🌀 Teleport Network</b><span>Pads at the top, the middle, the far right, the bottom and the far left of the ship: step on one, press E, pick where to go.</span>${s.teleports ? '<em>INSTALLED</em>' : btn(`Install (${TELEPORT_COST})`, { t: 'buyTeleports' }, me.wallet >= TELEPORT_COST)}</div>` : `<p class="muted">🌀 A Teleport Network can go in once the ship has ${TELEPORT_ROOMS} rooms (${g.ourRooms.length} now).</p>`}<div class="grid2">${Object.entries(SHIP_UPGRADES).map(([id, u]) => { const lvl = s.up[id]; const cost = u.cost * (lvl + 1);
        return `<div class="item"><b>${u.name} <small>Lv ${lvl}/${SHIP_UP_MAX}</small></b><span>${u.desc}</span>${lvl >= SHIP_UP_MAX ? '<em>MAX</em>' : btn(`Upgrade (${cost})`, { t: 'buyUpgrade', id }, me.wallet >= cost)}</div>`; }).join('')}</div>
        ${(P.guns || []).length ? `<h3>Gun dealer</h3><p class="muted">Guns go into storage. The missile technician installs them at the weapons bay; each one needs power cells (route them at the lab, or build a Power Core).</p>
        <div class="grid2">${P.guns.map((id) => { const G = SHIP_GUNS[id]; return `<div class="item"><b>${gunLabel(id)} <small>⚡${G.power}</small></b><span>${G.desc} ${G.shots > 1 ? `${G.shots} × ${G.dmg}` : G.dmg} dmg every ${G.period}s.</span>${btn(`Buy (${G.cost})`, { t: 'buyGun', id }, me.wallet >= G.cost)}</div>`; }).join('')}</div>` : ''}`;
    } else if (portTab === 'rooms') {
      if (roomPick) {
        const [w, h] = roomSize(roomPick);
        body = `<p>Where should the new <b>${ROOMS[roomPick].name}</b> go?${w * h > 1 ? ` It takes ${w}×${h} slots: click where its top-left corner goes.` : ' Click a free slot.'}</p>${shipMapHtml(g, roomPick)}<div class="row"><button class="ghost" data-act='{"pick":null}'>Cancel</button></div>`;
      } else {
        const used = g.ourRooms.reduce((a, r) => { const [w, h] = roomSize(r.type); return a + w * h; }, 0);
        const full = shipFull(g), tear = me.cls === 'guard' && full ? removableRooms(g) : [];
        body = `<p class="muted">The ship grows one room at a time. New crew bring their own room. ${used}/${SHIP_COLS * SHIP_ROWS} slots used.</p><div class="grid2">${BUYABLE_ROOMS.map((r) => { const n = g.ourRooms.filter((x) => x.type === r.type).length; const cost = Math.round(r.cost * (1 + 0.5 * n));
          const maxed = r.max && n >= r.max;
          return `<div class="item"><b>${ROOMS[r.type].name} <small>×${n}${r.max ? `/${r.max}` : ''}</small></b><span>${r.desc}</span>${maxed ? '<em>MAX</em>' : btn(`Build (${cost})`, { pick: r.type }, me.wallet >= cost && g.freeSlots(r.type).length > 0)}</div>`; }).join('')}</div>${shipMapHtml(g, null)}
          ${tear.length ? `<h3>🔑 Room master</h3><p class="muted">You're Keen: tear a room out to free its slot (rooms the ship can't run without aren't listed).</p><div class="grid2">${tear.map((i) => { const r = g.ourRooms[i]; return `<div class="item"><b>${esc(ROOMS[r.type].name)}</b><span>slot ${r.sx + 1},${r.sy + 1}</span>${btn(CRITICAL_ROOMS[r.type] ? '⚠ Tear it out' : 'Tear it out', { tearAsk: { t: 'demolish', room: i } })}</div>`; }).join('')}</div>` : me.cls === 'guard' && !full ? `<h3>🔑 Room master</h3><p class="muted">You're Keen: once every slot on the ship is taken, you can tear rooms out here to make space. There's still room to build.</p>` : ''}`;
      }
    } else if (portTab === 'crew') {
      body = `${P.recruits.length ? `<p class="good">New crew signed on here: ${P.recruits.map((c) => CLASSES[c].name).join(', ')}</p>` : ''}${switchListHtml(g, me)}`;
    }
    return `<div class="port"><h2>⚓ ${esc(P.name)}</h2><p class="muted">${esc(P.flavor)}</p>
      <div class="wallet-line">Your money: <b>💰 ${Math.floor(me.wallet)}</b> · Ship gems: 💎 ${s.gems} · Scrap ⚙ ${Math.floor(s.scrap)}</div>
      <div class="tabs">${tabBtns}</div>${body}
      ${P.departT > 0 ? `<p class="bad warnline">⚓ Pilot ${esc(P.departBy || '')} is preparing to UNDOCK in ${Math.ceil(P.departT)}s. Finish purchasing. Get ready to go!</p>` : ''}
      <div class="row end"><button class="ghost" data-act='{"ui":"upgrades"}'>My upgrades</button><button class="ghost" data-act='{"close":1}'>🚶 Leave the store (walk around)</button>${departBtn(g, me, P)}</div></div>`;
  }
  /** The chef's market: galley gear, ingredients (what they boost, which meals use them), recipes to lock, and a cart. */
  function chefMarketHtml(g, me, btn) {
    const s = g.ship, gear = s.gear || { stove: true }, locked = new Set(me.locked || []);
    const ui = (label, act, ok = true) => `<button class="ghost" ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    const total = Object.entries(chefCart).reduce((a, [k, n]) => a + (CHEF_FOODS[k]?.price || 0) * n, 0);
    const uses = (k) => RECIPES.filter((r) => r.needs[k]);
    const gearName = (r) => KITCHEN_GEAR[recipeGear(r)];
    return `<p class="muted">${me.cls === 'chef' ? 'Your market, chef.' : "The chef's market."} Every ingredient says what it can boost and which meals it goes in. 🔒 Lock the recipes you're planning, then <b>Fill the cart</b> adds what's missing for them; check out and cook later.</p>
      <h3>🍳 Galley gear</h3><div class="grid2">${Object.entries(KITCHEN_GEAR).map(([id, G]) => `<div class="item ${gear[id] ? 'done' : ''}"><b>${G.icon} ${G.name}</b><span>${esc(G.desc)}</span>${gear[id] ? '<em>IN THE GALLEY</em>' : btn(`Buy (${G.cost})`, { t: 'buyGear', id }, me.wallet >= G.cost)}</div>`).join('')}</div>
      <h3>🥚 Ingredients</h3><div class="grid2">${Object.entries(CHEF_FOODS).map(([k, F]) => { const n = chefCart[k] || 0;
        return `<div class="item"><b>${F.icon} ${F.name} <small>${F.price} each · in the pantry: ${s.food[k] || 0}</small></b><span>Could boost: <b>${esc(F.boosts)}</b><br><small>Goes in: ${uses(k).map((r) => `${esc(r.name)}${gear[recipeGear(r)] ? '' : ` <i class="bad">(needs ${gearName(r).name})</i>`}`).join(', ')}</small></span><div class="row qty">${ui('−', { cart: k, d: -1 }, n > 0)}<b>${n}</b>${ui('+', { cart: k, d: 1 })}</div></div>`; }).join('')}</div>
      <h3>📖 Recipes</h3><div class="grid2">${RECIPES.map((r) => { const ok = gear[recipeGear(r)], L = locked.has(r.id);
        return `<div class="item ${ok ? '' : 'off'} ${L ? 'locked' : ''}"><b>${L ? '🔒 ' : ''}${esc(r.name)} <small>${gearName(r).icon} ${gearName(r).name}${ok ? '' : ' (buy it first)'}</small></b><span>${Object.entries(r.needs).map(([k, v]) => `${v} ${CHEF_FOODS[k]?.name || k}`).join(', ')} → ${esc(r.text)}</span>${btn(L ? 'Unlock' : '🔒 Lock recipe', { t: 'lockRecipe', id: r.id })}</div>`; }).join('')}</div>
      <div class="cart">🛒 <b>Cart:</b> ${Object.entries(chefCart).map(([k, n]) => `${n} ${CHEF_FOODS[k].icon} ${CHEF_FOODS[k].name}`).join(', ') || 'empty'} · <b>${total}</b>
        <div class="row">${ui('Fill the cart for my 🔒 recipes', { cartFill: 1 }, locked.size > 0)}${ui('Empty it', { cartClear: 1 }, total > 0)}${btn(`Checkout (${total})`, { t: 'buyChefFood', items: chefCart }, total > 0 && me.wallet >= total)}</div></div>`;
  }
  function departBtn(g, me, P) {
    const pilot = g.skipper || g.crew.find((c) => c.cls === 'pilot');
    const mine = !pilot || pilot === me || !pilot.human;
    if (!mine) return `<button class="big" disabled title="Only they can undock">Only ${esc(pilot.player || pilot.name)} (${pilot.cls === 'pilot' ? 'the pilot' : 'the captain'}) can undock</button>`;
    const others = g.crew.some((c) => c.human && c !== me);
    const label = P.departT > 0 ? 'Undock now →' : others ? 'Undock & dig → (15s warning)' : 'Undock & dig →';
    return `<button class="big" data-act='{"t":"depart"}'>${label}</button>`;
  }

  function shipMapHtml(g, pick) {
    const free = pick ? g.freeSlots(pick) : [];
    const cells = [];
    const covered = new Map();   // "sx,sy" -> the room covering that slot
    for (const r of g.ourRooms) { const [w, h] = roomSize(r.type); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) covered.set(`${r.sx + x},${r.sy + y}`, r); }
    for (let sy = 0; sy < SHIP_ROWS; sy++) for (let sx = 0; sx < SHIP_COLS; sx++) {
      const r = covered.get(`${sx},${sy}`);
      const f = free.find((x) => x.sx === sx && x.sy === sy);
      if (r) {
        const [w, h] = roomSize(r.type);
        if (r.sx !== sx || r.sy !== sy) continue;   // a big room is drawn once, spanning its slots
        cells.push(`<div class="cell room" style="--c:${ROOMS[r.type].color};grid-column:${sx + 1} / span ${w};grid-row:${sy + 1} / span ${h}" title="${ROOMS[r.type].name}">${ROOMS[r.type].name.split(' ')[0]}</div>`);
      } else if (f) cells.push(`<button class="cell free" style="grid-column:${sx + 1};grid-row:${sy + 1}" data-act='${JSON.stringify({ t: 'buyRoom', type: pick, sx, sy })}'>+</button>`);
      else cells.push(`<div class="cell" style="grid-column:${sx + 1};grid-row:${sy + 1}"></div>`);
    }
    return `<div class="shipmap">${cells.join('')}</div>`;
  }

  function upgradesHtml(g, me) {
    const def = CLASSES[me.cls];
    const ups = CLASS_UPGRADES[me.cls];
    const abil = Object.entries(def.abilities).map(([k, id]) => `<li><kbd>${k.toUpperCase()}</kbd> <b>${ABILITIES[id].name}</b> — ${esc(ABILITIES[id].desc)}</li>`).join('');
    const xp = Math.floor(me.xp || 0);
    return `<h2>${esc(me.name)} the ${def.name}</h2><p class="muted">${esc(def.blurb)}</p>
      <ul class="abil"><li><kbd>LMB</kbd> <b>${weaponName(me)}</b></li>${abil}<li><kbd>SHIFT</kbd> <b>Dash</b> — a quick burst with a puff of smoke (uses stamina${['engineer', 'chef', 'mrclean', 'dog', 'chameleon', 'trainer', 'vaelift'].includes(me.cls) ? '; melee fighters go further' : ''}).</li></ul>
      <div class="wallet-line"><span class="xp">✦ ${xp} XP</span> <span class="muted">· earned by doing your job: ${esc(xpHint(me.cls))}</span></div>
      ${me.bless ? `<p class="good">✨ The spotless ship's blessing: +${me.bless} stars on everything for ${g.blessing?.left || 0} more stops.</p>` : ''}
      <div class="grid2">${ups.map(([name, desc], k) => { const B = me.bless || 0, lvl = me.upgrades[k] - B; const cost = xpCost(lvl);
        return `<div class="item"><b>${name} <small>${'★'.repeat(lvl)}${'✨'.repeat(B)}${'☆'.repeat(Math.max(0, CLASS_UP_MAX - lvl))}</small></b><span>${desc}</span>${lvl >= CLASS_UP_MAX ? '<em>MAX</em>' : `<button ${xp >= cost ? '' : 'disabled'} data-act='${JSON.stringify({ t: 'classUpgrade', track: k })}'>★ for ${cost} XP</button>`}</div>`; }).join('')}</div>
      ${healthTreeHtml(me, xp)}
      ${secretHtml(me, xp)}
      <div class="row end">${api.vanity?.get().classes.includes(me?.cls) ? `<button class="hotshop" data-act='{"ui":"vanity"}'>🔥 The Hot Vanity Shop</button>` : ''}<button data-act='{"close":1}'>Done</button></div>`;
  }
  // ---- THE HOT VANITY SHOP (account-wide; nothing in the game mentions it until a class's rack opens)
  const SLOT_ICON = { hat: '🎩', outfit: '👕', particle: '✨', trail: '💨', aura: '🌟' };
  const TIER_NAME = ['', 'Tier I · Threads', 'Tier II · Effects', 'Tier III · Legendary'];
  function vanityHtml(me, d) {
    const V = api.vanity; if (!V) return '';
    const a = V.get();
    const steam = '<div class="steam">' + Array.from({ length: 9 }, (_, k) => `<i style="--k:${k}"></i>`).join('') + '</div>';
    if (d.reveal && !d.seen) {
      const C = CLASSES[d.reveal]?.name || d.reveal;
      return `<div class="vanity reveal">${steam}<h2>🔥 THE HOT VANITY SHOP 🔥</h2>
        <p class="big">A door you never noticed hisses open behind you. Steam rolls out. Somebody inside is playing smooth jazz.</p>
        <p>You maxed every star the <b>${esc(C)}</b> has, and every secret star too. Nobody does that. The <b>${esc(C)}</b>'s vanity rack is yours now, <b>on your account, for good</b>: every run you ever play as the ${esc(C)} can wear it.</p>
        <p class="muted">+200 Style to get you started. Finished runs pay more (bigger scores pay more; reaching the core pays extra).</p>
        <div class="row end"><button class="big" data-act='{"v":"enter"}'>Step inside 🔥</button></div></div>`;
    }
    // (only the class you're playing right now: its rack, if you've opened it)
    const open = CLASS_ORDER.filter((c) => a.classes.includes(c) && c === me?.cls);
    if (!open.length) return `<h2>🔒 Sealed</h2><p class="muted">The ${esc(CLASSES[me?.cls]?.name || '')}'s rack is still sealed: max every star (and every secret star) this class has to open it.</p><div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
    vanityTab = open[0];
    const cls = vanityTab, items = VANITY[cls], eq = a.equip[cls] || {};
    const sealed = CLASS_ORDER.length - a.classes.length;
    const tiers = [1, 2, 3].map((tier) => `<h3>${TIER_NAME[tier]}</h3><div class="grid2">${items.filter((it) => it.tier === tier).map((it) => {
      const own = a.owned.includes(it.id), on = eq[it.slot] === it.id, why = own ? null : canBuy(a, it.id);
      const btn = own ? `<button class="${on ? 'on' : 'ghost'}" data-act='${JSON.stringify({ v: 'equip', cls, slot: it.slot, id: on ? null : it.id })}'>${on ? '✔ Wearing (take off)' : 'Wear it'}</button>`
        : `<button ${why ? 'disabled' : ''} data-act='${JSON.stringify({ v: 'buy', id: it.id })}'>${why && why !== `Needs ${it.cost} Style` ? esc(why) : `Buy · ${it.cost} Style`}</button>`;
      return `<div class="item vit t${tier} ${own ? 'owned' : ''} ${it.legendary ? 'legend' : ''}"><b>${SLOT_ICON[it.slot]} ${esc(it.name)}</b><span>${it.slot}${it.color ? ` <i class="sw" style="background:${it.color}"></i>` : ''}</span>${btn}</div>`;
    }).join('')}</div>`).join('');
    const god = isGod(a) ? godHtml(a) : '';
    if (!previewOn) { previewOn = true; requestAnimationFrame(vanityPreview); }
    return `<div class="vanity">${steam}<h2>🔥 The Hot Vanity Shop 🔥</h2>
      <div class="wallet-line"><span class="style">✦ ${a.style} Style</span> <span class="muted">· your account's, on every run · finished runs pay more</span></div>
      <div class="tabs">${open.map((c) => `<button class="tab ${c === cls ? 'on' : ''}" data-act='${JSON.stringify({ vtab: c })}'>${esc(CLASSES[c].name)}</button>`).join('')}${sealed ? `<span class="muted sealed">🔒 ${sealed} more rack${sealed > 1 ? 's' : ''} sealed. Max out another class (every star, every secret star) to open its rack.</span>` : ''}</div>
      <div class="vtop"><canvas class="vprev" data-cls="${cls}" width="150" height="150"></canvas><p class="muted">Everything here is only for the <b>${esc(CLASSES[cls].name)}</b>, and pure looks: buy a tier to open the next. Toggle pieces on and off any time.${me?.cls === cls ? '' : ` <b>You're not the ${esc(CLASSES[cls].name)} right now</b>: you'll wear this when you are.`}</p></div>
      ${tiers}${god}
      <div class="row end"><button data-act='{"close":1}'>Done</button></div></div>`;
  }
  /** Own every piece of every rack: the grand super secret ultimate galaxy secret secret of all secrets. */
  function godHtml(a) {
    const G = a.god || { name: 'gold', halo: true, rainbow: false };
    const b = (label, opts, on) => `<button class="${on ? 'on' : 'ghost'}" data-act='${JSON.stringify({ v: 'god', opts: { ...G, ...opts } })}'>${label}</button>`;
    return `<div class="godtier"><h3>✦ THE GRAND SUPER SECRET ULTIMATE GALAXY SECRET SECRET OF ALL SECRETS ✦</h3>
      <p>You own every look in every rack. You are a legend. Your name goes in the credits: <i>"I did go!"</i></p>
      <div class="row wrap">Your name: ${b('<span class="gname gold">Pure shiny gold</span>', { name: 'gold' }, G.name === 'gold')}${b('<span class="gname rainbow">Rainbow</span>', { name: 'rainbow' }, G.name === 'rainbow')}</div>
      <div class="row wrap">${b(`😇 Golden particle halo: ${G.halo ? 'ON' : 'off'}`, { halo: !G.halo }, G.halo)}${b(`🌈 Rainbow fade: ${G.rainbow ? 'ON' : 'off'}`, { rainbow: !G.rainbow }, G.rainbow)}</div></div>`;
  }
  function vanityAct(act) {
    const V = api.vanity; if (!V) return;
    if (act.v === 'enter') { modalData = { ...(modalData || {}), seen: true }; vanityTab = modalData.reveal || vanityTab; }
    if (act.v === 'buy') { const err = V.buy(act.id); if (err) toast(err); else { api.sfx?.secret?.(); toast('🔥 Looking good.'); } }
    if (act.v === 'equip') V.equip(act.cls, act.slot, act.id);
    if (act.v === 'god') V.god(act.opts);
    render(true);
  }
  /** The fox in the shop's mirror, wearing the rack's current look (animated while the shop is open). */
  function vanityPreview(now) {
    const cv = modalKind === 'vanity' && card.querySelector('canvas.vprev');
    if (!cv) { previewOn = false; return; }
    const c = cv.getContext('2d'), t = now / 1000, cls = cv.dataset.cls;
    c.clearRect(0, 0, cv.width, cv.height);
    drawCrew(c, { cls, x: 75, y: 82, r: 30, facing: -Math.PI / 2 + Math.sin(t * 0.8) * 0.5, alive: true, moving: false, id: 3, upgrades: [0, 0, 0], cd: {}, look: lookFor(api.vanity.get(), cls) }, t);
    requestAnimationFrame(vanityPreview);
  }
  /** The secret menu: it only shows up once every class star is maxed. */
  function secretHtml(me, xp) {
    const defs = SECRET_UPGRADES[me.cls] || [];
    if (!defs.length) return '';
    if (!secretOpen(me)) {
      const left = me.upgrades.reduce((a, u) => a + Math.max(0, CLASS_UP_MAX - u), 0);
      return `<p class="secret-locked muted">🔒 ??? <small>(${left} more class star${left === 1 ? '' : 's'} to go)</small></p>`;
    }
    return `<div class="secret"><h3>✦ Secret upgrades ✦ <small>you maxed out. These are not normal.</small></h3><div class="grid2">${defs.map((d) => {
      const lvl = me.secret?.[d.id] || 0, cost = secretCost(lvl);
      return `<div class="item"><b>${d.icon} ${d.name} <small>${'✦'.repeat(lvl)}${'✧'.repeat(SECRET_MAX - lvl)}</small></b><span>${esc(d.desc)}</span>${lvl >= SECRET_MAX ? '<em>MAX</em>'
        : `<button ${xp >= cost ? '' : 'disabled'} data-act='${JSON.stringify({ t: 'secretUpgrade', id: d.id })}'>✦ for ${cost} XP</button>`}</div>`; }).join('')}</div></div>`;
  }
  /** The health tree: Vitality, then Thick Skin and Second Wind branching off it. */
  function healthTreeHtml(me, xp) {
    const t = me.tough || [0, 0, 0];
    const now = [`❤ ${Math.round(me.maxHp)} max HP`, t[1] ? `🛡 -${Math.round(HEALTH_THICK * t[1] * 100)}% damage` : null, t[2] ? `✚ ${(HEALTH_MEND * t[2] * 100).toFixed(1)}%/s mend` : null].filter(Boolean).join(' · ');
    const node = (k) => {
      const N = HEALTH_TREE[k], lvl = t[k], cost = xpCost(lvl), open = healthOpen(me, k), locked = N.needs && t[N.needs[0]] < N.needs[1];
      return `<div class="item hnode ${locked ? 'locked' : ''}"><b>${N.icon} ${N.name} <small>${'♥'.repeat(lvl)}${'♡'.repeat(HEALTH_UP_MAX - lvl)}</small></b><span>${esc(N.desc)}</span>${
        lvl >= HEALTH_UP_MAX ? '<em>MAX</em>' : locked ? `<em class="muted">needs ${HEALTH_TREE[N.needs[0]].name} ${N.needs[1]}</em>`
        : `<button ${open && xp >= cost ? '' : 'disabled'} data-act='${JSON.stringify({ t: 'healthUpgrade', node: k })}'>${N.icon} for ${cost} XP</button>`}</div>`;
    };
    return `<h3 class="htree-title">Health tree <small class="muted">${now}</small></h3>
      <div class="htree">${node(0)}<div class="hbranch">${node(1)}${node(2)}</div></div>`;
  }
  function xpHint(cls) {
    return { pilot: 'flying the descent, gem veins, rallying', engineer: 'repairing anything', urchid: 'insulting people (barely)', guard: 'repairs, fights, guarding', chef: 'serving meals (more for more mouths)',
      mrclean: 'sweeping, putting out fires', missiletech: 'missile hits, installing guns', commando: 'kills, crafting guns', farmer: 'planting, watering, harvesting',
      scientist: 'research', dog: 'kills', chameleon: 'backstabs, vents', trainer: 'captures', jorbal: 'bubble pops and chains', vaelift: 'kills, repairs',
      agent: 'marked targets', slots: 'spins and wins' }[cls] + '; plus repairs, fires, kills, looting and every layer you survive';
  }

  /** Take over any crew member nobody else is playing. */
  function switchListHtml(g, me) {
    const others = g.crew.filter((c) => c !== me && c.cls !== 'urchid');
    const urchid = g.crew.find((c) => c.cls === 'urchid');
    const canTroll = me.cls !== 'urchid' && (!urchid || !urchid.human);
    return `<p>Switch who you play as, any time. A bot keeps your old job going, so every station stays crewed.</p>
      <div class="classes">${others.map((c) => `<button class="cls" style="--c:${CLASSES[c.cls].color}" ${c.human ? 'disabled' : ''} data-act='${JSON.stringify({ t: 'switchClass', cls: c.cls })}'>
        <b>${esc(c.name)}${c.human ? ' <small>(player)</small>' : ''}</b><span>${CLASSES[c.cls].name} · ${'★'.repeat(c.upgrades.reduce((a, b) => a + b, 0) > 0 ? 1 : 0)}${c.upgrades.reduce((a, b) => a + b, 0)} stars</span><small>${esc(CLASSES[c.cls].blurb)}</small></button>`).join('')}
      ${canTroll ? `<button class="cls troll" style="--c:${CLASSES.urchid.color}" data-act='${JSON.stringify({ t: 'switchClass', cls: 'urchid' })}'><b>Become the Urchid</b><span>⚠ TROLL CLASS</span><small>Contributes nothing. Sits in a lounge chair, sips coconut juice and insults everyone. Can't die. Just along for the ride.</small></button>` : ''}</div>
      ${me.cls === 'urchid' ? '<p class="muted">The Urchid does not get up. (Fine. It gets up if you pick someone above.)</p>' : ''}`;
  }
  function crewHtml(g, me) {
    return `<h2>The crew</h2>${switchListHtml(g, me)}<div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
  }

  /** Volume sliders: their values are filled in after the menu is drawn (so dragging one doesn't redraw it). */
  function soundHtml() {
    const row = (k, label) => `<label class="vol"><span>${label}</span><input type="range" min="0" max="200" step="5" data-vol="${k}"><b data-volv="${k}"></b></label>`;
    const shakeOff = localStorage.getItem('doigo.noshake') === '1';
    const statsOn = localStorage.getItem('doigo.stats') === '1', autoOn = localStorage.getItem('doigo.autodig') === '1';
    return `<button class="ghost" data-act='{"ui":"shake"}'>📳 Screen shake: ${shakeOff ? 'OFF' : 'ON'}</button> <button class="ghost" data-act='{"ui":"stats"}'>📊 FPS & game stats: ${statsOn ? 'ON' : 'OFF'}</button>${api.online ? '' : ` <button class="ghost" data-act='{"ui":"autodig"}' title="Single player: after a fight, the ship undocks and keeps digging on its own">⛏ Auto-dig: ${autoOn ? 'ON' : 'OFF'}</button>`}<div class="vols"><h3>🔊 Sound</h3>${row('master', 'Everything')}${row('sfx', 'Sound effects')}${row('music', 'Music')}${row('amb', 'Ambience (fires, gears, hoses)')}${row('voice', 'Voices')}</div>`;
  }
  function fillVolumes() {
    const v = api.getVolumes?.(); if (!v) return;
    for (const el of card.querySelectorAll('[data-vol]')) { el.value = Math.round(v[el.dataset.vol] * 100); const o = card.querySelector(`[data-volv="${el.dataset.vol}"]`); if (o) o.textContent = `${el.value}%`; }
  }
  card.addEventListener('input', (e) => {
    const el = e.target.closest?.('[data-vol]'); if (!el) return;
    api.setVolume?.(el.dataset.vol, el.value / 100);
    const o = card.querySelector(`[data-volv="${el.dataset.vol}"]`); if (o) o.textContent = `${el.value}%`;
    if (el.dataset.vol !== 'music') api.sfx?.ui();
  });
  function pauseHtml(g) {
    if (api.online) {
      const host = api.isHost();
      const w = world;
      const aboard = w ? w.members.filter((m) => m.online).map((m) => `${esc(m.name)}${m.host ? ' ★' : ''}`).join(', ') : '';
      return `<h2>${esc(g.ship.name)}</h2>
        <p class="muted">Online ship. The game keeps running while this menu is open.${aboard ? ` Aboard: ${aboard}.` : ''}</p>
        <p class="muted">Press <kbd>Enter</kbd> to chat.</p>
        <div class="col">
        <button data-act='{"close":1}'>Back to the game</button>
        <button class="ghost" data-act='{"ui":"crew"}'>Switch crew member (C)</button>
        <button class="ghost" data-act='{"ui":"help"}'>Controls</button>
        <button class="ghost" data-act='{"ui":"mute"}'>Sound on/off</button>
        ${soundHtml()}
        <button class="ghost" data-act='{"ui":"leave"}'>Leave the ship (a bot takes over)</button>
        ${host ? `<h3>Host</h3>
        <button class="ghost" data-act='{"ui":"restart"}'>End run & restart</button>
        <button class="ghost" data-act='{"ui":"shelve"}'>Save & send everyone to the lobby</button>
        <button class="danger" data-act='{"ui":"destroy"}'>Destroy this ship</button>` : ''}</div>`;
    }
    return `<h2>Paused</h2><div class="col">
      <button data-act='{"close":1}'>Resume</button>
      <button class="ghost" data-act='{"ui":"crew"}'>Switch crew member (C)</button>
      <button class="ghost" data-act='{"ui":"help"}'>Controls</button>
      <button class="ghost" data-act='{"ui":"mute"}'>Sound on/off</button>
      ${soundHtml()}
      <button class="danger" data-act='{"ui":"quit"}'>Abandon run & quit to lobby</button></div>`;
  }

  function helpHtml() {
    return `<h2>How to dig</h2><div class="help">
      <p><kbd>WASD</kbd> move · <kbd>Mouse</kbd> aim · <kbd>LMB</kbd> attack · <kbd>RMB</kbd> <kbd>Q</kbd> <kbd>F</kbd> <kbd>Space</kbd> abilities (the engineer's <kbd>R</kbd> is the repair wrench; 013 also has <kbd>R</kbd> and <kbd>G</kbd>) · <kbd>X</kbd> swap to/from a makeshift gun · <kbd>Shift</kbd> dash (uses stamina)</p>
      <p><b>Candy</b> turns up around the ship: green = faster, red = faster trigger, blue = longer range, yellow = double gold per kill, white = a lightning chain gun, rainbow = all of it. Every star you spend also adds health and stamina.</p>
      <p><b>Random events</b> happen on the way down (traders, fires, broken engines, storks, viruses, worms, strawberries...). The deeper you go, the nastier they get.</p>
      <p><kbd>E</kbd> use a station, shut a door or prop it open, unseal doors (clearance), lie down in a bed. <b>Hold <kbd>R</kbd></b> to repair the nearest broken system, wall, door, breach or wreckage, and to spray your fire extinguisher (013 uses <kbd>V</kbd>: his R is a mine). Holding E works too.</p>
      <p><kbd>Esc</kbd> as the Urchid in ghost mode: back to your own eyes.</p>
      <p><kbd>L</kbd> seal / unseal every door during a docking. A walkway runs around the whole ship with 4 blast doors (open until someone shuts them; each one shuts as a whole).</p>
      <p><kbd>Tab</kbd> upgrades (spend XP: you earn it doing your job) · <kbd>C</kbd> switch crew member · <kbd>M</kbd> hide/show the minimap · <kbd>Mouse wheel</kbd> zoom · <kbd>Esc</kbd> menu</p>
      <p><b>Power:</b> the scientist routes the ship's power cells at the lab: engines (speed, dodging), bubbles (recharge), weapons (every gun needs power), systems (feeders, research) and the galley (better meals). Build Power Cores for more.</p>
      <p><b>Guns:</b> found in wrecks or bought at ports, installed by the missile technician at the weapons bay.</p>
      <p><b>The loop:</b> “Sea Level” → enemy mix → <b>DIG!</b> → the pilot steers the descent (rocks hurt, gem veins pay) → pick a stop → fight, shop, or find Joe's notes.</p>
      <p><b>Dockings:</b> you see them coming. Deeper down, up to four ships dock at once and blow holes in the hull. The weapons bay (or the pilot) picks which of their rooms our D-guns and missiles hit; bubbles block guns, not missiles. Wreck their bridge + engine or kill their crew and they surrender: then loot them, and the pilot undocks when everyone's back. Lose our weapons bay and we can't shoot; lose the bridge and we can't escape; lose an engine and the ship catches fire.</p>
      <p><b>Everything breaks, everything can be fixed:</b> breaches leak dirt and creatures crawl through them. Smashed doorways sometimes cave in and block the way. Fires spread unless you put them out (MrClean is fastest). Somebody fix the doors.</p>
      </div><div class="row end"><button data-act='{"close":1}'>Got it</button></div>`;
  }

  /** 013's secret mission: a typed paper report, with the mark's picture and a disguise. */
  function missionHtml(g, me) {
    const M = g.mission; if (!M) return '';
    const disguised = me.disguise != null;
    setTimeout(() => { const cv = card.querySelector('canvas.mark'); if (cv && g.roster[M.type]) { const c = cv.getContext('2d'); c.clearRect(0, 0, 96, 96); drawMob(c, { x: 48, y: 50, r: 26, facing: Math.PI / 2, id: 7, marked: true }, g.roster[M.type], performance.now() / 1000); } }, 0);
    return `<div class="paper"><div class="stamp">TOP SECRET</div><h2>Mission #${M.id}</h2>
      <div class="paper-row"><canvas class="mark" width="96" height="96"></canvas><div><p><b>THE MARK:</b> one of the ${esc(M.name)} (gold ring on the watch).</p><p>${esc(M.text)}</p><p class="muted">${esc(M.brief)}</p></div></div>
      <p>An arrow on your watch points the way. Shooting gives away a disguise.</p>
      <div class="row"><button data-act='${JSON.stringify(disguised ? { t: 'disguise', off: true } : { t: 'disguise' })}'>${disguised ? 'Take the disguise off' : `Put on the ${esc(M.name)} uniform (disguise)`}</button><button class="ghost" data-act='{"close":1}'>Burn after reading</button></div></div>`;
  }
  /** Your own loot stall: what's in your inventory and your own chest (nobody else sees it). */
  function lootSellHtml(g, me, btn) {
    if (!sellRate(g)) return '';
    const { inv, box, all } = sellable(g, me);
    const weapons = all.filter(isPlainWeapon);
    const row = (it, where) => `<div class="item inv sell"><div>${itemName(it)} <small class="muted">· ${rarityOf(it).name}${it.kind === 'part' ? ' · mythic part' : ''} · ${where}</small></div>${btn(`Sell (${sellPrice(g, it)})`, { t: 'sellItem', item: it.id })}</div>`;
    return `<h3>🗡 Sell your loot <small class="muted">only you can see this stall · your inventory and your own chest${g.port?.kind === 'city' ? ' · the Deep City pays 10% more' : g.trader ? ' · the trader pays 90%' : ''}</small></h3>
      ${all.length ? `<div class="invlist">${inv.map((it) => row(it, 'carrying')).join('')}${box.map((it) => row(it, 'in your chest')).join('')}</div>
      ${weapons.length > 1 ? `<div class="row">${btn(`💰 Sell all weapons (${weapons.length} for ${weapons.reduce((a, it) => a + sellPrice(g, it), 0)})`, { t: 'sellItem', all: 'weapons' })}</div>` : ''}` : '<p class="muted">Nothing to sell. (Loot from boarders and their ships\' chests ends up here: your pockets and your own chest.)</p>'}`;
  }
  /** A trader alongside (random event): missiles and scrap both ways, plus guns you can't get anywhere else. */
  function traderHtml(g, me) {
    const T_ = g.trader; if (!T_) return '';
    const s = g.ship;
    const btn = (label, act, ok = true) => `<button ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    return `<h2>🛒 A trader pulls alongside</h2><p class="muted">"Missiles, scrap, money, and things you won't find at any port. Quick, I'm leaving in ${Math.ceil(T_.t)}s."</p>
      <div class="wallet-line">Your money: <b>💰 ${Math.floor(me.wallet)}</b> · 🚀 ${s.missiles}/${s.missilesMax} · ⚙ ${Math.floor(s.scrap)}</div>
      <div class="grid2">
        <div class="item"><b>Sell a D-missile</b><span>They pay ${T_.missileBuy}${sellsWeapons(g, me) ? '' : ' · only the missile tech sells missiles'}</span>${btn(`Sell (+${T_.missileBuy})`, { t: 'trade', what: 'sellMissile' }, s.missiles > 0 && sellsWeapons(g, me))}</div>
        <div class="item"><b>Buy a D-missile</b><span>${T_.missilePrice} each</span>${btn(`Buy (${T_.missilePrice})`, { t: 'trade', what: 'buyMissile' }, me.wallet >= T_.missilePrice && s.missiles < s.missilesMax)}</div>
        <div class="item"><b>Sell 20 scrap</b><span>They pay ${T_.scrapBuy}</span>${btn(`Sell (+${T_.scrapBuy})`, { t: 'trade', what: 'sellScrap' }, s.scrap >= 20)}</div>
        <div class="item"><b>Buy 20 scrap</b><span>${T_.scrapPrice}</span>${btn(`Buy (${T_.scrapPrice})`, { t: 'trade', what: 'buyScrap' }, me.wallet >= T_.scrapPrice)}</div>
        ${s.goldBars ? `<div class="item gold"><b>🥇 Sell gold</b><span>${s.goldBars} bars · they pay ${Math.round(goldBarValue(g.tier) * (T_.gold ? 1.1 : 1))} a bar${T_.gold ? ' (they came for it: a little extra)' : ''}, split between the crew</span><div class="row">${btn('Sell 1', { t: 'trade', what: 'sellGold' })}${btn('Sell all', { t: 'trade', what: 'sellGold', all: true })}</div></div>` : ''}
        ${T_.guns.map((id, i) => { const G = SHIP_GUNS[id]; return `<div class="item"><b>${gunLabel(id)} <small>⚡${G.power}</small>${G.trader ? ' <small class="good">trader only</small>' : ''}</b><span>${G.desc}</span>${btn(`Buy (${G.cost})`, { t: 'trade', what: 'buyGun', i }, me.wallet >= G.cost)}</div>`; }).join('')}
      </div>${lootSellHtml(g, me, btn)}<div class="row end"><button data-act='{"close":1}'>Done</button></div>`;
  }
  /** Keen, the room master: the ship is full and somebody new wants to sign on. Which room comes out? */
  /** An item's name in its rarity's colour (legendary is a rainbow, mythic pulses orange to red). */
  function itemName(it) { const R = rarityOf(it); return `<span class="itn rar-${R.id}" ${R.color.startsWith('#') ? `style="color:${R.color}"` : ''}>${esc(it.name)}</span>`; }
  function itemLine(it, me) {
    if (it.kind === 'part') return `${itemName(it)} <small class="muted">· mythic part for the ${esc(CLASSES[it.cls]?.name || it.cls)}</small>`;
    if (it.kind === 'crop') return `<span class="itn">${esc(it.name)}</span>`;
    const tags = it.mythic ? CLASSES[it.cls]?.name : it.tags.map((t) => CLASSES[t]?.name || t).join(', ');
    return `${itemName(it)} <small class="muted">· ${rarityOf(it).name} · x${itemMul(it).toFixed(2)} damage · ${it.elem === 'all' ? 'every element' : ELEMENTS[it.elem]?.desc || ''} · ${esc(tags)}${me && !canEquip(me, it) ? ' · <b class="bad">not for you</b>' : ''}</small>`;
  }
  /** I: what you're carrying, what you're holding, and how close you are to your class's mythic weapon. */
  function inventoryHtml(g, me) {
    if (!me) return '';
    const btn = (label, act, ok = true) => `<button ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    const inv = me.inv || [];
    const parts = [1, 2, 3, 4, 5, 6].map((n) => inv.some((x) => x.kind === 'part' && x.cls === me.cls && x.n === n));
    return `<h2>🎒 Inventory <small class="muted">${inv.length}/${INV_MAX}</small></h2>
      <p>⚔ Holding: ${me.equip ? `${itemLine(me.equip, me)} ${btn('Put away', { t: 'equip', item: null }, inv.length < INV_MAX)}` : '<span class="muted">your own class weapon</span>'}</p>
      <div class="invlist">${inv.map((it) => `<div class="item inv"><div>${itemLine(it, me)}</div><div class="row">${it.kind === 'crop' ? btn('😋 Eat', { t: 'useCrop', item: it.id, how: 'eat' }) + btn('🍲 To the galley', { t: 'useCrop', item: it.id, how: 'galley' }) : ''}${it.kind === 'weapon' ? btn('Hold it', { t: 'equip', item: it.id }, canEquip(me, it)) : ''}${btn('Drop', { t: 'dropItem', item: it.id })}</div></div>`).join('') || '<p class="muted">Nothing yet. Boarders drop loot, and their ships have chests full of it.</p>'}</div>
      <h3>✦ ${esc(MYTHICS[me.cls] || '')}</h3><p class="muted">Collect all six parts and it assembles itself. ${parts.map((h, k) => `<span class="${h ? 'good' : ''}">${h ? '✔' : '·'} ${PART_NAMES[k]}</span>`).join(' ')}</p>
      <p class="muted">Your personal chest is in your own room (only you can open it). The vault chests are the whole ship's. You drop what you're carrying when you go down. Drop something and you can't pick it back up for 15 seconds. Sell loot at ports, Deep Cities and traders.</p>
      ${weaponChartHtml(me)}
      <div class="row end"><button data-act='{"close":1}'>Done</button></div>`;
  }
  /** Every kind of weapon there is: the rarities (how hard each hits, what it sells for), the elements, and who can hold what. */
  function weaponChartHtml(me) {
    const sw = (c) => (c.startsWith('#') ? `style="color:${c}"` : '');
    return `<details class="wchart" open><summary>📊 Weapon chart</summary><div class="wcols">
      <table><thead><tr><th>Rarity</th><th>Damage</th><th>Sells for</th></tr></thead><tbody>
        ${RARITIES.map((R, i) => `<tr><td><span class="itn rar-${R.id}" ${sw(R.color)}>${R.name}</span></td><td>x${(1 + 0.12 * i).toFixed(2)}</td><td>${Math.round(itemValue({ kind: 'weapon', r: i }))}</td></tr>`).join('')}
        <tr><td><span class="itn rar-mythic">Mythic</span></td><td>x3.00 + ½ damage taken</td><td>${itemValue({ kind: 'weapon', mythic: true })}</td></tr>
        <tr><td><span class="itn rar-mythic">Mythic part</span></td><td>6 make one</td><td>${itemValue({ kind: 'part' })}</td></tr></tbody></table>
      <table><thead><tr><th>Element</th><th>What it does</th></tr></thead><tbody>
        ${Object.values(ELEMENTS).map((E) => `<tr><td style="color:${E.color}">${E.name}</td><td>${esc(E.desc)}</td></tr>`).join('')}</tbody></table>
      <table><thead><tr><th>Weapon</th><th>Who can hold it</th></tr></thead><tbody>
        ${BASES.map((B) => `<tr class="${B.tags.includes(me.cls) ? 'mine' : ''}"><td>${B.name}</td><td>${B.tags.map((t) => esc(CLASSES[t]?.name || t)).join(', ')}</td></tr>`).join('')}</tbody></table>
    </div></details>`;
  }
  function chestHtml(g, me, d) {
    const btn = (label, act, ok = true) => `<button ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    const o = g.objs.find((x) => x.id === d.vent && x.kind === 'chest');
    if (!o || !me) return '<p class="muted">The chest is gone.</p><div class="row end"><button data-act=\'{"close":1}\'>Close</button></div>';
    if (!canOpen(me, o)) return `<h2>🔒 ${esc(o.who || 'Someone')}'s chest</h2><p class="muted">Only they can open it.</p><div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
    const items = chestItems(g, o), inv = me.inv || [];
    const title = o.locker != null ? 'Your chest' : o.owner === 'them' ? 'Their chest' : 'Vault chest (the whole ship\'s)';
    return `<h2>🧰 ${title} <small class="muted">${items.length}/${CHEST_MAX}</small></h2>
      <div class="cols2"><div><h3>In the chest</h3>${items.map((it) => `<div class="item inv"><div>${itemLine(it, me)}</div>${btn('Take', { t: 'chestTake', chest: o.id, item: it.id }, inv.length < INV_MAX)}</div>`).join('') || '<p class="muted">Empty.</p>'}</div>
      <div><h3>Your inventory ${inv.length}/${INV_MAX}</h3>${inv.map((it) => `<div class="item inv"><div>${itemLine(it, me)}</div>${o.owner === 'them' ? '' : btn('Put in', { t: 'chestPut', chest: o.id, item: it.id }, items.length < CHEST_MAX)}</div>`).join('') || '<p class="muted">Nothing.</p>'}</div></div>
      <div class="row end"><button data-act='{"close":1}'>Done</button></div>`;
  }
  /** The Speeeeedy Cleaning Kart: pick a dirty room and it zooms you there. */
  function kartHtml(g, me) {
    const list = dirtyRooms(g);
    return `<h2>🛒 Speeeeedy Cleaning Kart</h2><p class="muted">Pick a room. The kart drives itself (hop off any time with G).</p><div class="col">${list.map((r) => `<button data-act='${JSON.stringify({ t: 'kart', room: r.room })}'>🧽 ${esc(r.name)} · ${r.mess} mess${r.mess > 1 ? 'es' : ''}</button>`).join('') || '<p class="good">✨ The whole ship is spotless.</p>'}</div><div class="row end"><button class="ghost" data-act='{"close":1}'>Walk</button></div>`;
  }
  function roomAskHtml(g, me) {
    const ask = g.roomAsk;
    if (!ask) return '<h2>🔑 Room master</h2><p class="muted">Nobody is waiting for a room right now.</p><div class="row end"><button data-act=\'{"close":1}\'>Close</button></div>';
    const C = CLASSES[ask.cls], type = C.room;
    const opts = removableRooms(g).filter((i) => fitsAfter(g, i, type));
    return `<h2>🔑 Room master</h2><p><b>${esc(C.name)}</b> wants to sign on, but every slot on the ship is taken. Their room is the <b>${esc(ROOMS[type].name)}</b>.</p>
      <p class="muted">${me?.cls === 'guard' ? 'You decide which room gets torn out to make space (rooms the ship can\'t do without aren\'t on the list).' : "Keen (the Guard) decides."}</p>
      <div class="grid2">${opts.map((i) => { const r = g.ourRooms[i]; const n = g.ourRooms.filter((x) => x.type === r.type).length;
        return `<div class="item"><b>${esc(ROOMS[r.type].name)}</b><span>${n > 1 ? `one of ${n}` : 'the only one'} · slot ${r.sx + 1},${r.sy + 1}</span><button ${me?.cls === 'guard' ? '' : 'disabled'} data-act='${JSON.stringify({ tearAsk: { t: 'roomSwap', room: i } })}'>${CRITICAL_ROOMS[r.type] ? '⚠ ' : ''}Tear it out</button></div>`; }).join('') || '<p class="muted">Nothing can come out to fit it.</p>'}</div>
      ${shipMapHtml(g, null)}
      <div class="row end"><button class="ghost" ${me?.cls === 'guard' ? '' : 'disabled'} data-act='{"t":"roomSwap","room":null}'>Turn them away</button><button class="ghost" data-act='{"close":1}'>Later</button></div>`;
  }
  /** The monster trainer's first pet. */
  function starterHtml(g, me) {
    setTimeout(() => card.querySelectorAll('canvas[data-st]').forEach((cv) => { const ty = g.roster.find((x) => x.starter === cv.dataset.st); if (ty) { const c = cv.getContext('2d'); c.clearRect(0, 0, 72, 72); drawMob(c, { x: 36, y: 38, r: 20, facing: Math.PI / 2, id: 3 }, ty, 0); } }), 0);
    return `<h2>Pick your starter monster</h2><p class="muted">A trainer never goes into a fight empty-handed. Pick one; you can catch the rest of your team yourself (Q).</p>
      <div class="classes">${STARTER_MONSTERS.map((s) => `<button class="cls" style="--c:${s.color}" data-act='${JSON.stringify({ t: 'pickStarter', id: s.id, close: 0 })}'><canvas data-st="${s.id}" width="72" height="72"></canvas><b>${s.icon} ${esc(s.name)}</b><small>${esc(s.desc)}</small></button>`).join('')}</div>`;
  }
  /** The credits roll over the island, bottom to top. */
  function renderCredits(g, on) {
    const el = $('.g-credits');
    if (!on) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); return; }
    if (el.classList.contains('hidden')) {
      const crew = g.crew.map((c) => `<p><b>${esc(c.name)}</b> · ${esc(CLASSES[c.cls].name)}${c.player ? ` <i>(${esc(c.player)})</i>` : ''}</p>`).join('');
      el.innerHTML = `<div class="roll">
        <h2>DO I GO?</h2><p class="muted">${esc(g.ship.name)} made it to the center of the world.</p>
        ${(g.endLines || []).map((l) => `<p>${esc(l)}</p>`).join('')}
        <h3>The crew</h3>${crew}${g.joe.state === 'saved' ? '<p><b>Joe</b> · Brother · fixed every door on the island</p>' : ''}
        ${legendsHtml(g)}
        <h3>Featuring</h3><p>${g.stats.kills} enemies who should have stayed home</p><p>${g.stats.repairs} repairs · ${g.stats.meals} meals · ${g.stats.insults} insults</p>
        <h3>Game design</h3><p>commanderstitch (right, yeah, that guy again)</p>
        <h3>Special thanks</h3><p>The Urchid, for contributing nothing</p><p>Every door that held</p>
        <p class="muted">Go on, have a walk around the island.</p></div>
        <button class="scores" data-scores="1">Show the scores</button>`;
      el.classList.remove('hidden');
    }
  }

  /** Whoever owns every look in the hot vanity shop gets their own line in the credits. */
  function legendsHtml(g) {
    const gods = g.crew.filter((c) => c.look?.god);
    if (!gods.length) return '';
    const score = g.finalScore();
    return `<h3>✦ Legends ✦</h3>${gods.map((c) => `<p class="godline ${c.look.name === 'rainbow' ? 'rainbow' : 'gold'}">${esc(c.player || c.name)}, ${esc(CLASSES[c.cls].name)}, ${score.toLocaleString()}, "I did go!"</p>`).join('')}`;
  }

  function endHtml(g) {
    const won = g.phase === 'ending';
    const score = g.finalScore();
    const scores = api.highScores(g, score);
    return `<div class="end ${won ? 'won' : 'lost'}"><h2>${won ? '☀ The center of the world' : '💀 Lost in the dirt'}</h2>
      ${(won ? g.endLines : [g.endMsg || 'The ship is gone.']).map((l) => `<p>${esc(l)}</p>`).join('')}
      <div class="score">${won && g.joe.state === 'saved' ? '<span class="arms" title="Saved your brother">💪🤝💪</span> ' : ''}${esc(g.ship.name)}: <b>${score.toLocaleString()}</b></div>
      <p class="muted">${depthText(g)} · ${g.stats.kills} kills · ${g.stats.gems} gem value · ${g.stats.repairs} repairs · ${g.stats.meals} meals · ${g.stats.insults} insults</p>
      <h3>DIG high scores</h3><ol class="hs">${scores.map((s) => `<li class="${s.mine ? 'mine' : ''}">${s.arms ? '💪🤝💪 ' : ''}${esc(s.ship)} — ${s.score.toLocaleString()} <small>${esc(s.result)}</small></li>`).join('')}</ol>
      ${api.online
        ? `<div class="row">${api.isHost() ? `<button data-act='{"ui":"restart"}'>Dig again (new run)</button>` : '<span class="muted">Waiting for the host to start a new run.</span>'}<button class="ghost" data-act='{"ui":"leave"}'>Back to the lobby</button></div></div>`
        : `<div class="row"><button data-act='{"ui":"again"}'>Dig again</button><button class="ghost" data-act='{"ui":"quit"}'>Back to the lobby</button></div></div>`}`;
  }

  // ---------------- station panels
  function panelHtml(g, me, d) {
    const room = d.room != null ? g.rooms[d.room] : null;
    const s = g.ship;
    const head = (t, sub = '') => `<h2>${t}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}`;
    const sysLine = room?.sys ? `<div class="sysline">System ${Math.ceil(room.sys.hp)}/${room.sys.max} ${room.sys.hp < room.sys.max ? `· hold <kbd>${fixKey(me).toUpperCase()}</kbd> near it to repair` : '· all good'}${room.boost > 0.005 || room.sys.extra > 0.5 ? ` · <b style="color:#ffe060">⚡ overcharged: +${Math.round((room.boost || 0) * 100)}% speed, +${Math.round(room.sys.extra || 0)} HP</b>` : room.type === 'engine' && (me.cls === 'engineer') ? ' · whack it with the wrench when it\'s healthy to overcharge it' : ''}</div>` : '';
    const owner = room ? CLASSES[ROOMS[room.type]?.cls] : null;
    const notMine = owner && me.cls !== ROOMS[room.type]?.cls;
    const close = `<div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
    const btn = (label, act, ok = true) => `<button ${ok ? '' : 'disabled'} data-act='${JSON.stringify(act)}'>${label}</button>`;
    if (d.panel !== 'vents' && notMine && !['helm', 'weapons', 'vault', 'casino', 'lounge', 'lab'].includes(d.panel)) return head(room.name, `This is ${owner.name}'s station.`) + sysLine + `<p class="muted">${esc(owner.blurb)}</p>` + close;
    switch (d.panel) {
      case 'vents': return ventMapHtml(g, me, d);
      case 'chest': return chestHtml(g, me, d);
      case 'catapult': { const cat = g.objs.find((o) => o.id === d.vent), k = cat && catapultAt(g, cat), ts = catapultTargets(g);
        return `<h2>🏹 Crew catapult</h2><p class="muted">Pick a room of theirs. It throws you across, and you land on your feet (mostly).${k?.cd > 0 ? ` <b>Winding up: ${Math.ceil(k.cd)}s.</b>` : ''}</p><div class="col">${ts.map((x) => `<button ${k?.cd > 0 ? 'disabled' : ''} data-act='${JSON.stringify({ t: 'catapult', cat: d.vent, room: x.room })}'>🏹 ${esc(x.name)}</button>`).join('') || '<p class="muted">No enemy ship docked to throw anyone at.</p>'}</div><div class="row end"><button class="ghost" data-act='{"close":1}'>Step down</button></div>`; }
      case 'telepads': { const from = g.objs.find((o) => o.id === d.vent), pads = g.objs.filter((o) => o.kind === 'telepad' && o !== from);
        return `<h2>🌀 Teleport pad</h2><p class="muted">${from ? `You're on: ${esc(from.name)}` : ''}</p><div class="col">${pads.map((p) => `<button data-act='${JSON.stringify({ t: 'teleport', from: d.vent, to: p.id })}'>🌀 ${esc(p.name)}</button>`).join('') || '<p class="muted">No other pads.</p>'}</div><div class="row end"><button class="ghost" data-act='{"close":1}'>Stay here</button></div>`; }
      case 'vat': return head('Water Vat', 'Feeds the fire hose on the wall of every room. Grab one (E), hold the mouse to spray: it knocks fires out fast, washes spilt milk away and shoves boarders back. Mind the kickback.') + sysLine
        + `<p>💧 ${Math.floor(s.water || 0)} / ${s.waterMax} · ${hoseFlow(s)} a second while spraying · reaches ${Math.round(hoseRange(s) / TILE)} tiles</p><p class="muted">Ports sell water, but only fill the vat to two-thirds. Buy a Bigger Water Vat (ship upgrades) to carry more, and a Hose Pump for a harder, longer stream.</p>` + close;
      case 'reactor': { const up = g.rooms.filter((r) => r.owner === 'us' && !r.gone && r.sys && r.type !== 'reactor' && r.sys.hp > 0).length;
        return head('☢ Main Reactor', 'Everything on the ship runs off it: the cables along the walls carry its power to every console (a console that\'s down goes dark). Boarders can only hurt the core once every other console is down. If it\'s wrecked it goes critical: 30 seconds to patch it back above a quarter, or the whole ship goes up.') + sysLine
          + `<p>${s.coreT != null ? `<b style="color:#ff7050">☢ CRITICAL: ${Math.ceil(s.coreT)}s! Hold ${fixKey(me).toUpperCase()} on it!</b>` : up ? `🛡 Protected: ${up} console${up > 1 ? 's' : ''} still running.` : '<b style="color:#ffb060">⚠ EXPOSED: every other console is down!</b>'}</p>` + close; }
      case 'power': return head('Power Core', 'Each running Power Core adds 3 cells to the bank. The scientist routes them at the lab.') + sysLine + `<p>Cells: ${s.power.cells}</p>` + close;
      case 'helm':
        if (g.phase === 'descent' && me.cls === 'pilot') return head('The Helm', 'Steer through the tunnel toward the light. Rocks and creatures hurt; gem veins and fuel pockets pay.') + sysLine + `<div class="row">${btn('Take the helm', { t: 'helm', on: true })}</div>` + close;
      {
        const noTech = !g.crew.some((c) => c.cls === 'missiletech');
        const fighting = g.phase === 'encounter' && g.fightingShips.some((es) => es.kind === 'ship' || es.kind === 'boss');
        const engOk = g.rooms.some((r) => r.owner === 'us' && r.type === 'engine' && r.sys.hp > 0);
        return head('The Helm', g.phase === 'encounter' ? 'Docked. Press <kbd>Q</kbd> here (pilot) for evasive maneuvers: enemy D-fire misses for 4s.' : 'The pilot steers during the descent.') + sysLine
          + `<p>Speed ×${speedFactor(g).toFixed(2)} · Fuel ${Math.ceil(s.fuel)}/${s.fuelMax} · Dodge ${Math.round(g.dodgeChance() * 100)}% (engine power)</p>`
          + (fighting && me.cls === 'pilot' ? `<div class="row">${btn(g.fleeT > 0 ? `Escaping in ${Math.ceil(g.fleeT)}s…` : `🏃 Escape: cut the tunnels and run (${escapeTime(g)}s; more engines = faster)`, { t: 'flee' }, !(g.fleeT > 0) && room?.sys.hp > 0)}
            ${btn('🔥 Burn an engine: escape NOW (guaranteed)', { t: 'burnEngine' }, engOk && !g.weFled)}</div>` : '')
          + (fighting && noTech ? `<p class="muted">No missile technician aboard: you pick what our D-guns and missiles hit.</p>${targetsHtml(g)}` : '') + close;
      }
      case 'engine': {
        const engines = g.rooms.filter((r) => r.owner === 'us' && r.type === 'engine');
        const cat = me.cls === 'engineer' && gearLevel(me, 'catapult') && room && !(s.catapults || []).some((k) => k.sx === room.sx && k.sy === room.sy);
        return head('Engines', 'More engines = faster descent, more fuel, more to fix. Only engineers fix engines properly (hit them with the wrench).') + engines.map((r, k) => `<div class="sysline">Engine ${k + 1}: ${Math.ceil(r.sys.hp)}/${r.sys.max}</div>`).join('') + `<p>Speed ×${speedFactor(g).toFixed(2)}</p>`
          + (cat ? `<div class="row">${btn(`🏹 Build a crew catapult here (${CATAPULT_COST} scrap)`, { t: 'buildCatapult', room: d.room }, s.scrap >= CATAPULT_COST)}</div>` : '') + close;
      }
      case 'weapons': {
        const live = g.phase === 'encounter' && g.fightingShips.length > 0;
        const tech = me.cls === 'missiletech';
        let pw = g.pw('weapons');
        const rack = s.guns.map((gun, i) => { const G = SHIP_GUNS[gun.id]; const on = pw >= G.power; if (on) pw -= G.power;
          return `<div class="item ${on ? '' : 'off'}"><b>${i + 1}. ${gunLabel(gun.id)} <small>⚡${G.power}${on ? '' : ' · NO POWER'}</small></b><span>${G.desc}</span>${tech ? `<div class="row">${i > 0 ? btn('▲', { t: 'gunUp', gun: i }) : ''}${btn('Remove', { t: 'uninstall', gun: i })}</div>` : ''}</div>`; }).join('');
        const store = s.items.map((it, i) => { const G = SHIP_GUNS[it.id]; return `<div class="item"><b>${gunLabel(it.id)} <small>⚡${G.power}</small></b><span>${G.desc}</span>${tech ? btn('Install', { t: 'install', item: i }, s.guns.length < s.gunSlots) : '<em>missile tech installs</em>'}</div>`; }).join('');
        return head('D-Weapons Bay', 'Pick the enemy room our guns and D-missiles hit. Bubbles stop most guns, not missiles. Lose this room and we can\'t fire at all.') + sysLine +
          (g.squid ? `<div class="row">${btn(s.aimSquid ? '🎯 Guns are on the squid (stop)' : '🦑 Turn every gun on the GIANT SQUID', { t: 'aimSquid', on: !s.aimSquid }, tech || !g.crew.some((c) => c.cls === 'missiletech'))}</div>` : '') +
          `<p>Weapons power: ⚡${g.pw('weapons')} (the first guns in the rack get it first) · rack ${s.guns.length}/${s.gunSlots}
          ${tech && s.gunSlots < 10 ? btn(`Extend the rack (+1 slot, ${40 + 25 * (s.rackUp || 0)} scrap)`, { t: 'expandRack' }, s.scrap >= 40 + 25 * (s.rackUp || 0)) : ''}</p>
          <div class="grid2">${rack}</div>
          ${s.items.length ? `<h3>In storage</h3><div class="grid2">${store}</div>` : ''}
          <p>Missiles ${s.missiles}/${s.missilesMax} ${s.buildT > 0 ? `· building (${s.buildT.toFixed(1)}s)` : ''}</p>
          <div class="row">${btn('Build a missile (12 scrap)', { t: 'buildMissile' }, s.scrap >= 12 && s.buildT <= 0 && s.missiles < s.missilesMax)}
          ${live ? btn(s.missileReady ? '🚀 FIRE D-MISSILE' : 'Loading…', { t: 'fireMissile' }, s.missileReady) : ''}</div>
          ${live ? targetsHtml(g) : '<p class="muted">No enemy docked.</p>'}` + close;
      }
      case 'shield': return head('Bubble Generator', 'Bubbles block D-gun shots (not missiles). They recharge while this is online.') + sysLine + `<p>Bubbles ${s.bubble}/${s.bubbleMax}</p>` + close;
      case 'vault': return head('The Vault', 'Gems from the feeders land here. Thieves will come for them. Sell at ports.') + sysLine + `<p>💎 ${s.gems}/${s.gemCap}${s.goldBars ? ` · 🥇 ${s.goldBars} gold bars (thieves and hackers are coming for them)` : ''}</p>${me.cls === 'guard' ? '<p class="muted">Upgrade Vault Mastery (Tab) for more space and bigger payouts. Q lunge, F lockdown.</p>' : ''}` + close;
      case 'kitchen': {
        const pantry = ['grub', 'shroom', 'fish', 'spice', 'crops'].map((k) => `${k} ${s.food[k] || 0}`).join(' · ');
        const targets = ['all', ...new Set(g.crew.filter((c) => c.cls !== 'urchid').map((c) => c.cls))];
        const tsel = modalData.target || 'all';
        const kp = g.pw('kitchen');
        return head('The Galley', 'Cook from feeder food and farm crops, then teleport the meal. Every meal heals (the better the food, the more), and buffs come with small side-effects.') + sysLine +
          `<p>Pantry: ${pantry} · Galley power ⚡${kp} (more power: better gear, bigger heals, faster cooking)</p>${me.cooking ? `<p class="good">Cooking ${RECIPES.find((r) => r.id === me.cooking.recipe).name}… ${me.cooking.t.toFixed(1)}s</p>` : ''}
          <div class="row wrap">Serve to: ${targets.map((t) => `<button class="chip ${tsel === t ? 'on' : ''}" data-act='${JSON.stringify({ ui: 'target', target: t })}'>${t === 'all' ? 'Everyone' : CLASSES[t].name}</button>`).join('')}</div>
          <p class="muted">Gear: ${Object.entries(KITCHEN_GEAR).map(([id, G]) => `${G.icon} ${G.name}${(s.gear || { stove: true })[id] ? ' ✔' : ' ✗'}`).join(' · ')} (ovens and grills at the chef's market in ports)</p>
          <div class="grid2">${[...RECIPES].sort((a, b) => ((me.locked || []).includes(b.id) ? 1 : 0) - ((me.locked || []).includes(a.id) ? 1 : 0)).map((r) => { const ok = Object.entries(r.needs).every(([k, v]) => (s.food[k] || 0) >= v); const geared = (s.gear || { stove: true })[recipeGear(r)]; const powered = kp >= r.power && geared;
            const heal = Math.round(r.heal * (1 + 0.35 * kp) * (1 + 0.1 * me.upgrades[0]));
            return `<div class="item ${powered ? '' : 'off'}"><b>${(me.locked || []).includes(r.id) ? '🔒 ' : ''}${r.name} <small>+${heal} HP${r.power ? ` · ⚡${r.power}` : ''} · ${KITCHEN_GEAR[recipeGear(r)].icon}</small></b><span>${Object.entries(r.needs).map(([k, v]) => `${v} ${CHEF_FOODS[k]?.name || k} (${s.food[k] || 0})`).join(', ')} → ${r.text}</span>${btn(!geared ? `Needs a ${KITCHEN_GEAR[recipeGear(r)].name}` : powered ? 'Cook' : `Needs ⚡${r.power}`, { t: 'cook', recipe: r.id, target: tsel }, ok && !me.cooking && powered)}</div>`; }).join('')}</div>` + close;
      }
      case 'closet': return head('Janitor Closet', 'Hold E on messes to sweep (2 money each). A clean ship is a fast ship.') + sysLine + `<p>Messes aboard: ${g.messCount || 0} ${g.cleanBuff ? '· ✨ clean-ship bonus active' : ''}</p>` + close;
      case 'armory': { const up = s.makeshiftUp || 0, U = MAKESHIFT_UP[up], N = MAKESHIFT_UP[up + 1];
        return head('Armory', `Mash broken parts into a makeshift ${U.name} anyone can use.`) + sysLine + `<div class="row">${btn(`Craft makeshift ${U.name} (15 scrap)`, { t: 'craftGun' }, s.scrap >= 15)}</div>
          <p class="muted">Makeshift guns: ${MAKESHIFT_UP.map((x, i) => `<span class="${i <= up ? 'good' : ''}">${i <= up ? '✔' : '·'} ${x.name}</span>`).join(' → ')}</p>
          ${N ? (me.cls === 'commando' ? `<div class="item"><b>🔧 Next: the makeshift ${N.name}</b><span>${esc(N.desc)}</span>${btn(`Work it out (${N.cost} scrap)`, { t: 'upMakeshift' }, s.scrap >= N.cost)}</div>` : `<p class="muted">Sarge (the commando) can work out how to build a makeshift ${N.name} here.</p>`) : '<p class="good">Sarge builds makeshift TANKS now. There is nothing bigger.</p>'}` + close; }
      case 'farm': {
        const f = s.farm;
        const farmer = me.cls === 'farmer', bag = me.cropBag || [], seeds = seedsFor(gearLevel(me, 'seeds'));
        const needs = RECIPES.filter((r) => (me.locked || []).includes(r.id) && r.needs.crops).length;
        const chef = g.crew.find((c) => c.cls === 'chef');
        const others = g.crew.filter((c) => c !== me && c.cls);
        return head('Dirt Farm', 'Dirt leaks in through breaches and the roof. Scoop it (E), bring it here, then work the plots on the floor by hand: E to plant, water (or hose them: twice as fast), and harvest.') + sysLine +
          `<p>Dirt ${f.dirt} · Galley pantry: ${s.food.crops || 0} crops ${me.carrying ? `· carrying ${me.carrying} (press E at the station to drop)` : ''}</p>` +
          (farmer ? `<h3>🌱 Seed</h3><div class="row wrap">${seeds.map((p) => `<button class="${(me.seed || 'corn') === p.id ? 'on' : 'ghost'}" data-act='${JSON.stringify({ t: 'pickSeed', plant: p.id })}'>${p.icon} ${p.name}</button>`).join('')}</div>${seeds.length < PLANTS.length ? '<p class="muted">Fancier seeds (and rarer crops) with a Seed Catalogue from the port.</p>' : ''}
          <h3>🧺 Your crops</h3>${bag.map((cr, i) => `<div class="item inv"><div><b>${plantOf(cr.plant).icon} ${esc(cropName(cr))}</b> <small class="muted">worth ${cropPrice(g, cr) * cr.n} at a Farmers' Market</small></div><div class="row wrap">${btn('🍲 To the chef', { t: 'donateCrops', i })}${others.map((o) => btn(`📦 ${esc(o.player || o.name)}`, { t: 'sendCrops', i, to: o.id })).join('')}</div></div>`).join('') || '<p class="muted">Nothing harvested yet.</p>'}${bag.length ? btn('🍲 Give it all to the chef', { t: 'donateCrops', all: true }) : ''}
          <h3>👀 Who needs crops</h3><p class="muted">${chef ? `${esc(chef.player || chef.name)} the chef has ${s.food.crops || 0} crops in the pantry${s.food.crops < 6 ? ' (running low!)' : ''}.` : 'No chef aboard.'} ${others.filter((o) => o.human).map((o) => `${esc(o.player || o.name)}: ${(o.inv || []).filter((x) => x.kind === 'crop').reduce((a, x) => a + x.n, 0)} crops in their pack`).join(' · ')}</p>` : '') +
          `<div class="plots">${f.plots.map((p, k) => `<div class="plot s${p.stage} ${p.wet ? 'wet' : ''}"><b>Plot ${k + 1}${p.plant ? ` ${plantOf(p.plant).icon}` : ''}</b><span>${['empty', 'sprout', 'growing', 'ripe!'][p.stage]}${p.wet ? ' 💧' : ''}</span>${p.stage === 0 ? btn('Plant', { t: 'plant', plot: k }, f.dirt > 0) : p.stage >= 3 ? btn('Harvest', { t: 'harvest', plot: k }) : `${p.wet ? '' : btn('Water', { t: 'water', plot: k })}<i style="width:${pct(p.t, 20)}"></i>`}</div>`).join('')}</div>` + close;
      }
      case 'lab': {
        const r = s.researching;
        const sci = me.cls === 'scientist';
        const used = g.powerUsed();
        const cells = Array.from({ length: s.power.cells }, (_, k) => `<i class="${k < used ? 'on' : ''}"></i>`).join('');
        const rows = Object.entries(POWER_SYS).map(([k, P]) => { const n = s.power.alloc[k] || 0, mx = powerMax(s, k), has = g.hasRack ? g.hasRack(k) : true;
          return `<div class="prow ${has ? '' : 'off'}"><b>${P.name}</b><span class="pips">${Array.from({ length: mx }, (_, i) => sci && has ? `<i class="${i < n ? 'on' : ''} click" title="Set to ${i + 1}" data-act='${JSON.stringify({ t: 'power', sys: k, set: n === i + 1 ? i : i + 1 })}'></i>` : `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>${sci && has ? btn('Max', { t: 'power', sys: k, set: mx }, n < mx && used < s.power.cells) : ''}
            ${sci ? `${btn('−', { t: 'power', sys: k, d: -1 }, n > 0)}${btn('+', { t: 'power', sys: k, d: 1 }, used < s.power.cells && n < mx && has)}` : ''}<small>${esc(P.desc)}${has ? '' : ` <i class="bad">(no ${ROOMS[P.room]?.name || P.room} aboard)</i>`}</small></div>`; }).join('');
        return head('Laboratory', 'Research takes time at the lab and costs scrap. The power cells are routed from here.') + sysLine +
          `<h3>⚡ Power routing</h3><div class="cells">${cells}<small>${used}/${s.power.cells} cells in use${sci ? '' : ' · only the scientist can move them (without one, they spread out on their own)'}</small></div>
          <div class="power">${rows}</div>
          <p class="muted">Need more? Build a Power Core at a port (+3 cells), or buy Power Racks (ship upgrades: +1 cell a level, and bigger crew-room racks). Guns that don't get their power shut down.</p>
          <h3>🔬 Research</h3>` +
          (r ? `<p class="good">Researching ${(r.lab ? SHIP_LAB : RESEARCH).find((x) => x.id === r.id).name}${r.lab ? ` level ${(s.lab?.[r.id] || 0) + 1}` : ''}: ${Math.floor(r.progress / r.time * 100)}% (stay in the lab)</p>` : '') +
          `<h3>🛠 The ship itself</h3><div class="grid2">${SHIP_LAB.map((L) => { const lvl = s.lab?.[L.id] || 0, cost = labCost(L, lvl); return `<div class="item ${lvl >= L.max ? 'done' : ''}"><b>${L.name} <small>Lv ${lvl}/${L.max}</small></b><span>${L.desc}${lvl < L.max ? ` · ${cost.scrap} scrap, ${cost.time}s` : ''}</span>${lvl >= L.max ? '<em>MAX</em>' : btn('Research', { t: 'research', lab: L.id }, sci && !r && s.scrap >= cost.scrap)}</div>`; }).join('')}</div><h3>🔬 Discoveries</h3>` +
          `<div class="grid2">${RESEARCH.map((x) => `<div class="item ${s.research.has(x.id) ? 'done' : ''}"><b>${x.name}</b><span>${x.desc} · ${x.scrap} scrap, ${x.time}s</span>${s.research.has(x.id) ? '<em>DONE</em>' : btn('Research', { t: 'research', id: x.id }, sci && !r && s.scrap >= x.scrap)}</div>`).join('')}</div>` + close;
      }
      case 'kennel': return head('Kennel', 'Lie still in the dog bed to heal. Upgrade the bed (Tab) to heal faster.') + sysLine + close;
      case 'pen': return head('Monster Pen', 'Knocked-out monsters revive here (faster while you stand in the pen).') + sysLine +
        `<div class="grid2">${me.monsters.map((m) => `<div class="item"><b>${esc(m.name)}</b><span>HP ×${m.hpMul.toFixed(2)} · DMG ×${m.dmgMul.toFixed(2)} · ${m.out ? 'out fighting' : m.reviveT > 0 ? `reviving ${Math.ceil(m.reviveT)}s` : 'ready'}</span>${btn('Release', { ui: 'release', type: m.type })}</div>`).join('') || '<p class="muted">No monsters yet. Weaken an enemy below 35% and throw a cube (Q).</p>'}</div>` + close;
      case 'den': return head('Vent Den', 'Every room has a vent. Press E at a vent (or point at one and press E) and pick which vent to come out of on the map. Docked enemy ships have vents too.') + sysLine + close;
      case 'bubbler': return head('Bubble Grotto', 'You can see the air currents: one runs all the way round the outer walkway, and a couple wind from room to room. They shift with every docking. Bubbles ride them, and so can you: Space hops onto a bubble.') + sysLine + close;
      case 'office': return head('Field Office', 'Marked targets show a gold ring. Take them out with the PPK.') + sysLine + `<p>Mission rank: ${me.missionRank || 0}. Higher rank = more dangerous marks, bigger pay.</p>` + close;
      case 'casino': {
        const last = me.lastSpin, S = me.slot, maxBet = slotMaxBet(me);
        slotBet = Math.max(5, Math.min(Math.max(5, maxBet), slotBet));
        if (me.cls !== 'slots') return head('Casino Nook', 'The Slot Machine plays itself here.') + sysLine + '<p class="muted">Only the Slot Machine can play.</p>' + close;
        setTimeout(slotAnim, 0);
        const n = S ? S.reels.length : 3 + Math.min(2, me.upgrades[0]);
        return head('Casino Nook', 'Bet your own money and pull the lever. Every reel drops at its own speed: hit STOP when the symbol you want is in the window. Matches pay (pair: your bet back · three: 3× · four: 6× · all: 10×, 💎 20×, 7s 50×). A win of 3× or more doubles the money you pick up for 30s.') + sysLine +
          `<canvas class="slotreels" data-reels width="${n * 90}" height="150"></canvas>
          ${S ? `<div class="row slotstops">${S.reels.map((r, i) => btn(r.stop != null ? '✓' : `STOP ${i + 1}`, { t: 'slotsStop', i }, r.stop == null)).join('')}</div><p class="muted">Bet ${S.bet}. Stop them one by one.</p>`
            : `<div class="row slotbet"><button class="ghost" data-act='{"slotBet":-10}'>−10</button><b>Bet ${slotBet}</b><button class="ghost" data-act='{"slotBet":10}'>+10</button><button class="ghost" data-act='{"slotBet":"max"}'>Max (${maxBet})</button>${btn('🎰 PULL THE LEVER', { t: 'slotsPull' }, me.wallet >= 5 && slotBet <= me.wallet)}</div>`}
          ${last && !S ? `<p class="${last.win > (last.bet || 5) ? 'good' : ''}">${last.reels.join(' ')} · ${last.win ? `won ${last.win}${last.bet ? ` on a bet of ${last.bet}` : ''}!` : 'nothing this time.'}</p>` : ''}` + close;
      }
      case 'guardpost': return head('Guard Post', 'The Vurfenstaff becomes anything: staff, blade, rifle, shotgun (F). Phase out of this dimension (Q). Ice cubes (RMB) block bullets.') + sysLine + close;
      case 'lounge': return head("Urchid's Lounge", 'You sink into the lounge chair. The coconut juice is excellent. You have contributed nothing. Perfect.') + close;
      case 'feeder': return head('Feeder Hall', 'The auto-feeders rain gems, ore and food while we drill. Upgrade them at ports.') + sysLine + `<p>Feeder level ${s.up.feeders}</p>` + close;
      default: return head(room?.name || 'Station') + sysLine + close;
    }
  }

  // -------------------------------------------------------------------------
  function onFx(e, g, me) {
    switch (e.t) {
      case 'log': logItems.push({ kind: e.kind, text: e.text, at: performance.now() }); if (logItems.length > 40) logItems.shift(); break;
      case 'panel': if (me && e.crew === me.id) { if (e.panel === 'helm' && g.phase === 'descent' && me.cls === 'pilot') { api.cmd({ t: 'helm', on: true }); } else openModal('panel', { panel: e.panel, room: e.room, vent: e.vent, sel: 0 }); } break;
      case 'sided': toast(e.help ? `🤝 ${e.name} picked a side: OURS!` : `🗡 ${e.name} BETRAYED US! They're attacking!`); break;
      case 'gunfound': toast(`🔫 Found a ${SHIP_GUNS[e.id]?.name || 'gun'}! The missile tech can install it at the weapons bay.`); break;
      case 'roomask': if (me && e.crew === me.id) openModal('roomask'); break;
      case 'recruit': toast(`🦊 ${e.name} the ${CLASSES[e.cls].name} joined the crew!`); arrival(e); break;
      case 'blessing': toast('✨ HALLELUJAH! The whole ship is spotless: +2 stars on everything for 8 stops!'); break;
      case 'goldraid': toast('🥷 Thieves and hackers are coming for the gold! Their plasma shields stop our guns: board them!'); break;
      case 'motherload': toast(`🎺 ${e.name}! Grab it before it sinks into the dirt!`); break;
      case 'arrive': destination(e); break;
      case 'help': if (e.crew !== me?.id) toast(`🆘 Someone needs help! Press B to use their powers.`); break;
      case 'rammed': toast('💥 WE RAMMED THEM! Board and raid!'); break;
      case 'shipahead': toast('☠ A dig-ship ahead! Ram it to raid it!'); break;
      case 'ramming': toast(me?.cls === 'pilot' ? '💢 A ship is RAMMING us! Steer away, or drive into it!' : '💢 A ship is RAMMING us! Hold on!'); break;
      case 'flag': if (e.crew === me?.id) toast("🏴 ENEMY FLAG'S STOLEN! It hangs in the crew quarters now."); break;
      case 'plasmadown': toast('⚡ Plasma shield down! The guns can hit that ship now.'); break;
      case 'watch': if (me && e.crew === me.id) toast(`⌚ New mark: ${e.target}. ${e.text}`); break;
      case 'event': toast(`${e.good ? '✨' : '⚠'} ${e.name}!`); break;
      case 'mainevent': toast(`☠ THE MAIN EVENT: ${e.name}`); break;
      case 'threat': if (me && e.crew === me.id) openModal('threat'); else toast('📡 Ships approaching! The pilot can undock now.'); break;
      case 'mythic': { const el = $('.g-mythic'); el.innerHTML = `<div class="w1">✦ A MYTHIC WEAPON HAS BEEN FORGED ✦</div><div class="w2">${esc(e.name)}</div><div class="w3">${esc(e.who)} the ${esc(CLASSES[e.cls]?.name || '')}</div>`; el.classList.remove('hidden'); clearTimeout(el.t); el.t = setTimeout(() => el.classList.add('hidden'), 7000); break; }
      case 'birthday': { const el = $('.g-bday'); el.innerHTML = `<div class="cake">🎂</div><div class="w1">HAPPY BIRTHDAY</div><div class="w2">${esc(e.name || '')}</div><div class="km">-${e.km ?? ''}km below Sea Level</div>`; el.classList.remove('hidden', 'go'); void el.offsetWidth; el.classList.add('go'); clearTimeout(el.t); el.t = setTimeout(() => el.classList.add('hidden'), 9000); break; }
      case 'unlock': toast('📡 Signal locked!'); break;
      case 'switch': if (!api.online || (me && (e.to === me.id || e.from === me.id))) toast('You switched class.'); break;
    }
  }

  // ---- the chameleon's vent map: every vent on every ship; click one (or arrows/WASD + Enter/E)
  function ventList(g, d) { return g.objs.filter((o) => o.kind === 'vent' && !o.broken && o.id !== d.vent); }
  function ventMapHtml(g, me, d) {
    const vents = ventList(g, d);
    const from = g.objs.find((o) => o.id === d.vent);
    if (!vents.length || !from) return `<h2>Vent map</h2><p class="muted">No other vents to crawl to.</p><div class="row end"><button data-act='{"close":1}'>Close</button></div>`;
    d.sel = Math.max(0, Math.min(vents.length - 1, d.sel ?? 0));
    const rooms = g.rooms.filter((r) => !r.gone);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rooms) { x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0); x1 = Math.max(x1, r.x0 + (r.w ?? SLOT_W)); y1 = Math.max(y1, r.y0 + (r.h ?? SLOT_H)); }
    const W = 620, sc = W / ((x1 - x0 + 2) * TILE), H = Math.round((y1 - y0 + 2) * TILE * sc);
    const X = (px) => ((px / TILE - x0 + 1) * TILE * sc).toFixed(1), Y = (py) => ((py / TILE - y0 + 1) * TILE * sc).toFixed(1);
    const rects = rooms.map((r) => `<rect x="${X(r.x0 * TILE)}" y="${Y(r.y0 * TILE)}" width="${((r.w ?? SLOT_W) * TILE * sc).toFixed(1)}" height="${((r.h ?? SLOT_H) * TILE * sc).toFixed(1)}" fill="${r.owner === 'them' ? '#4a2622' : ROOMS[r.type]?.color || '#333'}" stroke="${r.owner === 'them' ? '#a04030' : '#6a625a'}" stroke-width="1.5"/>`).join('');
    const dots = vents.map((v, i) => `<g class="vdot ${i === d.sel ? 'sel' : ''}" data-act='${JSON.stringify({ t: 'vent', from: d.vent, to: v.id })}'><circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${i === d.sel ? 11 : 8}" fill="${v.owner === 'them' ? '#ff6a3a' : '#40d090'}" stroke="#fff" stroke-width="${i === d.sel ? 3 : 1}"/></g>`).join('');
    const sel = vents[d.sel];
    const where = g.rooms[g.grid.room[Math.floor(sel.y / TILE) * g.W + Math.floor(sel.x / TILE)]];
    return `<h2>🕳 Vent map</h2><p class="muted">Pick a vent to come out of. Green: ours. Orange: theirs. <kbd>←↑→↓</kbd>/<kbd>WASD</kbd> to choose, <kbd>Enter</kbd> or <kbd>E</kbd> to go, or click.</p>
      <svg class="ventmap" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${rects}<circle cx="${X(from.x)}" cy="${Y(from.y)}" r="9" fill="none" stroke="#f4c542" stroke-width="3" stroke-dasharray="4 3"/>${dots}</svg>
      <p>→ <b>${esc(where?.name || 'somewhere')}</b>${sel.owner === 'them' ? ' <span class="bad">(their ship)</span>' : ''}</p>
      <div class="row end"><button class="ghost" data-act='{"close":1}'>Stay here</button><button data-act='${JSON.stringify({ t: 'vent', from: d.vent, to: sel.id })}'>Crawl there</button></div>`;
  }
  /** Keys while a modal is open. Returns true if the key was used. */
  function keyNav(code) {
    if (modalKind !== 'panel' || modalData?.panel !== 'vents') return false;
    const g = api.game(); if (!g) return false;
    const vents = ventList(g, modalData);
    if (!vents.length) return false;
    const cur = vents[modalData.sel ?? 0] || vents[0];
    const dirs = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
    if (dirs[code]) {
      // the nearest vent in that direction (or just the next one)
      const [dx, dy] = dirs[code];
      let best = -1, bd = Infinity;
      vents.forEach((v, i) => { const ox = v.x - cur.x, oy = v.y - cur.y; const along = ox * dx + oy * dy; if (along <= 4) return; const d = along + Math.abs(ox * dy - oy * dx) * 2; if (d < bd) { bd = d; best = i; } });
      modalData.sel = best >= 0 ? best : ((modalData.sel ?? 0) + (dx + dy > 0 ? 1 : -1) + vents.length) % vents.length;
      api.sfx?.uiHover?.(); render(true); return true;
    }
    if (code === 'Enter' || code === 'KeyE' || code === 'Space') { api.cmd({ t: 'vent', from: modalData.vent, to: cur.id }); closeModal(); return true; }
    return false;
  }

  /** Room picker for our D-weapons, one row per docked enemy ship. */
  function targetsHtml(g) {
    const s = g.ship;
    return g.fightingShips.map((es) => `<h3>${esc(es.name)}</h3><div class="targets">${es.rooms.map((i) => { const r = g.rooms[i];
      return `<button class="${s.missileTarget === i ? 'on' : ''}" ${r.sys.hp > 0 ? '' : 'disabled'} data-act='${JSON.stringify({ t: 'target', room: i })}'>${esc(r.name)}<small>${Math.ceil(r.sys.hp)}/${r.sys.max}</small></button>`; }).join('')}</div>`).join('');
  }

  function panelTarget(t) { if (modalData) modalData.target = t; render(true); }

  // ---- online: ship info from the server, and chat
  let world = null;
  function setWorld(w) {
    const was = world;
    world = w;
    const banner = $('.g-hold');
    const msg = w.pausedReason && w.run.status === 'active' ? `⏸ ${w.pausedReason}` : '';
    banner.textContent = msg; banner.classList.toggle('hidden', !msg);
    if (was && modalKind === 'pause') render();   // (only if something in it changed: a rebuild ate clicks)
  }
  const chat = $('.g-chat');
  function openChat() {
    chat.classList.remove('hidden');
    chat.querySelector('input').focus();
  }
  chat.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = chat.querySelector('input');
    if (input.value.trim()) api.chat?.(input.value);
    input.value = ''; input.blur(); chat.classList.add('hidden');
  });
  chat.querySelector('input').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); chat.classList.add('hidden'); e.stopPropagation(); }
  });

  return { canvas, update, onFx, openModal, closeModal, isOpen, kind: () => modalKind, toast, render, panelTarget, data: () => modalData, setWorld, openChat, keyNav };
}
