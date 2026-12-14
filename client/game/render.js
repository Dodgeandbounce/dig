// Draws the game: dirt, both ships, doors, breaches, gadgets, foxes, enemies, effects,
// fog of war, and the pilot's tunnel view.
import { T, TILE, MAP_W, MAP_H, ROOMS, SLOT_W, SLOT_H, CLASSES, GEMS, TILE_HP, SHIP_GUNS, GUN_RARITY } from '../shared/sim/data.js';
import { idx, rw, rh, roomCenter } from '../shared/sim/grid.js';
import { isBehind } from '../shared/sim/combat.js';
import { drawCrew, drawMob, drawStation, drawRoomDecor, drawFurniture, shade, roundRect, drawFlames, drawCore, CORE_GLOW } from './sprites.js';
import { furniturePlaces } from '../shared/sim/classes.js';
import { drawDisplayRoom, drawFlag } from './themes.js';
import { ourMounts, theirMounts, mountFor } from '../shared/sim/turrets.js';
import { createDebris } from './debris.js';
import { readTime } from '../shared/sim/util.js';
import { emitLook, drawLookParticle, nameStyle } from './looks.js';
import { gearLevel, fixTargets } from '../shared/sim/gear.js';
import { rarityOf, chestItems } from '../shared/sim/items.js';
import { farmPlots, plantOf } from '../shared/sim/farm.js';
import { createPilotFx, helmShip } from './pilotfx.js';
// (T.SAND is the island's beach)

// the minimap's symbol for each kind of room
const ROOM_SYMBOLS = {
  bridge: '🧭', engine: '⚙', weapons: '🚀', shield: '🛡', hall: '⛏', feeder: '⛏', lounge: '🌴', vault: '💎', kitchen: '🍳',
  closet: '🧹', armory: '🔫', farm: '🌽', lab: '⚗', kennel: '🦴', pen: '🐾', den: '🦎', bubbler: '💨', office: '🕶',
  casino: '🎰', guardpost: '❄', storage: '📦', quarters: '🛏', power: '⚡', core: '☀', pod: '♥', display: '🏴',
};

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const cam = { x: 0, y: 0, zoom: 1.25, shake: 0, overview: false };
  const parts = [];   // particles
  const texts = [];   // floating numbers / words
  const ripples = []; // dog sense
  const tracers = []; // ship-to-ship fire
  let flash = 0, flashColor = '255,60,40';
  const halos = [];   // a room scrubbed spotless: a column of blue light rising, and glints
  let blessGlow = 0;  // the whole ship spotless: it glows bright blue (then a soft glow while the blessing lasts)
  // Lighting: everything is dark except what you can see (line of sight from your fox, like the
  // old top-down shooters), lit up further by muzzle flashes, explosions, fires and consoles.
  const lights = [];                 // short-lived: { x, y, r, a, col, life, max }
  const lightCv = document.createElement('canvas');
  const lctx = lightCv.getContext('2d');
  const recoil = new Map();          // crew id -> seconds of gun kick left (drawn pushed back)
  const kick = { x: 0, y: 0 };       // camera kick when you fire
  let drillSpin = 0;
  let meId = null;
  let t = 0;
  let W = 0, H = 0, dpr = 1;
  const seen = new Map(); // room index -> last time visible (fades fog)
  const dirts = [0, 1, 2, 3, 4].map((tier) => makeDirtPattern(ctx, tier));
  const scroll = { x: 0, y: 0 };
  let heading = Math.PI / 4;   // the dirt streams past diagonally: we're digging down and to the right
  const debris = createDebris();
  let winScroll = 0;
  const pilotFx = createPilotFx();   // (the helm view: dirt flying at you, ships in the dark, like the title screen)   // chunks of earth swirling past, grit bouncing off the hull, boulders coming in

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    W = canvas.width = Math.round(r.width * dpr);
    H = canvas.height = Math.round(r.height * dpr);
    lightCv.width = W; lightCv.height = H;
  }
  const light = (x, y, r, a, col, life) => { if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(r)) lights.push({ x, y, r, a, col, life, max: life }); };
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---------------------------------------------------------------------
  function onFx(e, g) {
    const R = Math.random;
    if ('x' in e && !(Number.isFinite(e.x) && Number.isFinite(e.y))) return;   // (an effect with nowhere to be: skip it, don't poison the lights)
    switch (e.t) {
      case 'hit': for (let k = 0; k < 4; k++) parts.push(p(e.x, e.y, (R() - .5) * 160, (R() - .5) * 160, 0.3, e.team === 'crew' ? '#ff5040' : '#ffd080', 2)); if (e.amt >= 3) texts.push(txt(e.x, e.y - 14, String(e.amt), e.team === 'crew' ? '#ff6050' : '#fff', 0.7, 11)); break;
      case 'boom': { cam.shake = Math.min(14, cam.shake + e.r / 9); light(e.x, e.y, e.r * 2.8 + 40, 1, '255,170,80', 0.4); parts.push({ ring: true, x: e.x, y: e.y, r: 4, R: e.r, life: 0.35, max: 0.35, color: '255,180,80' });
        for (let k = 0; k < 18; k++) { const a = R() * 7, s = R() * e.r * 4; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + R() * 0.4, R() < .5 ? '#ffb040' : '#ff6020', 3 + R() * 3)); }
        for (let k = 0; k < 8; k++) { const a = R() * 7, s = R() * 120; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 1.2, '#3a3028', 2, true)); } break; }
      case 'spark': light(e.x, e.y, 40, 0.5, '255,220,140', 0.06); for (let k = 0; k < 3; k++) parts.push(p(e.x, e.y, (R() - .5) * 200, (R() - .5) * 200, 0.25, e.color || '#ffe080', 1.6)); break;
      case 'die': for (let k = 0; k < 14; k++) { const a = R() * 7, s = 40 + R() * 160; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.6, e.color, 3)); } break;
      case 'text': texts.push(txt(e.x, e.y, e.text, e.color || '#fff', Math.max(1.4, readTime(e.text, 1.4, 6) - 1.2), 12)); break;
      case 'swing': parts.push({ arc: true, x: e.x, y: e.y, a: e.a, r: e.r, life: 0.15, max: 0.15, color: e.cls === 'mrclean' ? '#a0ffb0' : e.cls === 'fish' ? '#a0e0ff' : '#ffffff' }); break;
      case 'shot': {
        const mx = e.x + Math.cos(e.a) * 16, my = e.y + Math.sin(e.a) * 16;
        const big = e.w === 'rocket' || e.w === 'scrap' || e.w === 'ppk';
        // muzzle flash: a bright star and a burst of light
        parts.push({ muzzle: true, x: mx, y: my, a: e.a, life: 0.06, max: 0.06, size: big ? 13 : 9, color: e.w === 'coin' ? '#f4c542' : '#fff6c0' });
        if (e.w !== 'silenced') light(mx, my, big ? 150 : 110, 0.95, e.w === 'coin' ? '255,220,90' : '255,225,160', 0.07);
        // spent brass flies out the side
        if (e.w === 'bullet' || e.w === 'ppk' || e.w === 'silenced' || e.w === 'scrap') {
          const s = Math.random() < 0.5 ? 1 : -1, ca = e.a + s * Math.PI / 2 + (R() - .5) * 0.6, sp = 70 + R() * 60;
          parts.push(p(e.x, e.y, Math.cos(ca) * sp - Math.cos(e.a) * 20, Math.sin(ca) * sp - Math.sin(e.a) * 20, 0.9, e.w === 'scrap' ? '#9a9080' : '#d8a840', 2.5, true));
        }
        // your gun kicks: the view jolts back a touch and your fox flinches
        if (e.crew != null) recoil.set(e.crew, 0.09);
        if (e.crew != null && e.crew === meId) { const k = big ? 5 : 2.2; kick.x -= Math.cos(e.a) * k; kick.y -= Math.sin(e.a) * k; }
        break;
      }
      case 'eshot': light(e.x, e.y, 80, 0.7, '255,130,90', 0.07); parts.push({ muzzle: true, x: e.x, y: e.y, a: R() * 6, life: 0.05, max: 0.05, size: 7, color: '#ffb080' }); break;
      case 'pop': parts.push({ ring: true, x: e.x, y: e.y, r: e.r, R: e.r * 1.8, life: 0.25, max: 0.25, color: '160,230,255' }); break;
      case 'fling': parts.push({ fling: true, x: e.x, y: e.y, x2: e.x2, y2: e.y2, life: 0.5, max: 0.5, color: e.color }); break;
      case 'zap': light(e.x, e.y, 100, 0.9, '120,200,255', 0.15); for (let k = 0; k < 8; k++) parts.push(p(e.x, e.y, (R() - .5) * 220, (R() - .5) * 220, 0.3, '#80e0ff', 2)); break;
      case 'splash': parts.push({ ring: true, x: e.x, y: e.y, r: 8, R: 60, life: 0.4, max: 0.4, color: hexToRgb(e.color) }); break;
      case 'sploosh': {
        cam.shake = Math.min(8, cam.shake + 3);
        for (let k = 0; k < 26; k++) { const a = (e.a || 0) + (R() - .5) * 2, s = 60 + R() * 260; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + R() * 0.4, R() < .6 ? '#fff6ec' : R() < .5 ? '#f4b8c8' : '#f0d8a0', 3 + R() * 4)); }
        parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: 70, life: 0.4, max: 0.4, color: '255,240,235' });
        texts.push(txt(e.x, e.y - 20, 'SPLOOSH!', '#fff0f4', 1.2, 14));
        break;
      }
      case 'shatter': {
        cam.shake = Math.min(10, cam.shake + 4);
        for (let k = 0; k < 24; k++) { const a = R() * 7, s = 80 + R() * 280; parts.push(p(e.x, e.y - e.r * 0.4, Math.cos(a) * s, Math.sin(a) * s, 0.6 + R() * 0.5, R() < .4 ? 'rgba(255,255,255,.95)' : R() < .5 ? 'rgba(255,215,230,.9)' : e.color, 2 + R() * 3.5, true)); }
        for (let k = 0; k < 16; k++) { const a = R() * 7, s = 40 + R() * 160; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.7, '#fff6ec', 4 + R() * 4)); }
        light(e.x, e.y, 160, 0.6, '255,230,240', 0.15);
        texts.push(txt(e.x, e.y - 30, 'CRASH!', '#ffd0e0', 1.3, 16));
        break;
      }
      case 'catapult': cam.shake = Math.min(10, cam.shake + 4); texts.push(txt(e.x, e.y - 34, 'THWANG!', '#ffd090', 1, 16)); for (let k = 0; k < 10; k++) parts.push(p(e.x, e.y, (R() - .5) * 120, -60 - R() * 100, 0.5, R() < .5 ? '#7a5630' : '#c8b080', 2.5, true)); break;
      case 'shipram':
        cam.shake = Math.min(30, cam.shake + (e.stance === 'ram' ? 22 : 14)); flash = 0.4; flashColor = '255,190,130';
        texts.push(txt(e.x, e.y - 34, e.stance === 'ram' ? 'CRUNCH!' : e.stance === 'evade' ? 'SCRAPE!' : 'WHAM!', '#ffc090', 1.2, 22));
        if (e.us) texts.push(txt(e.x + 40, e.y - 10, `-${e.us} hull`, '#ff7060', 1.4, 13));
        if (e.them) texts.push(txt(e.x - 40, e.y - 54, `them -${e.them}`, '#ffd080', 1.4, 13));
        for (let k = 0; k < 36; k++) { const a = R() * 7, s = 100 + R() * 320; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.8, R() < .4 ? '#ffd090' : R() < .7 ? '#8a8a90' : '#5a4030', 3 + R() * 3, true)); }
        parts.push({ ring: true, x: e.x, y: e.y, r: 6, R: 120, life: 0.35, max: 0.35, color: '255,210,160' }); break;
      case 'rammed': cam.shake = 26; flash = 0.7; flashColor = '255,200,140'; texts.push(txt(e.x, e.y - 40, '💥 RAMMED!', '#ffd0a0', 2, 24)); for (let k = 0; k < 40; k++) { const a = R() * 7, s = 80 + R() * 260; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.9, R() < .5 ? '#6a4a30' : '#9a9aa0', 4 + R() * 3, true)); } break;
      case 'motherload': flash = 0.4; flashColor = '255,230,140'; break;
      case 'help': parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: 120, life: 0.8, max: 0.8, color: '255,80,80' }); texts.push(txt(e.x, e.y - 40, '🆘 HELP!', '#ff8080', 1.6, 18)); break;
      case 'squid': cam.shake = 22; flash = 0.5; flashColor = '200,60,140'; texts.push(txt(e.x, e.y - 60, '🦑 GIANT SQUID!', '#ff90c0', 2.2, 26)); break;
      case 'slam': cam.shake = Math.min(18, cam.shake + (e.big ? 9 : 5)); parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: e.big ? 110 : 80, life: 0.5, max: 0.5, color: '220,90,160' }); for (let k = 0; k < (e.big ? 22 : 10); k++) { const a = R() * 7, s = 60 + R() * 200; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.6, R() < .5 ? '#6a5a50' : '#a04a7a', 3 + R() * 3, true)); } if (e.big) texts.push(txt(e.x, e.y - 30, 'SLAM!', '#ffb0d0', 1.1, 16)); break;
      case 'retract': for (let k = 0; k < 8; k++) parts.push(p(e.x, e.y, (R() - .5) * 60, -60 - R() * 80, 0.6, '#8a2a5a', 4)); break;
      case 'squidgold': light(e.x, e.y, 400, 1, '255,216,74', 0.8); texts.push(txt(e.x, e.y - 80, '✨ IMMUNE ✨', '#ffd84a', 1.6, 18)); break;
      case 'squidhit': texts.push(txt(e.x, e.y, `-${e.dmg}`, '#ffb0d0', 0.8, 13)); break;
      case 'squiddie': cam.shake = 30; flash = 0.8; flashColor = '255,180,220'; parts.push({ ring: true, x: e.x, y: e.y, r: 20, R: 400, life: 1, max: 1, color: '255,150,200' }); texts.push(txt(e.x, e.y - 60, '🦑 SQUID DEFEATED!', '#ffe0f0', 2.4, 24)); break;
      case 'roomclean': { const r = g?.rooms?.[e.room]; if (r) halos.push({ x0: r.x0 * TILE, y0: r.y0 * TILE, w: rw(r) * TILE, h: rh(r) * TILE, life: 1.8, max: 1.8 }); light(e.x, e.y, 260, 1, '120,200,255', 0.6); texts.push(txt(e.x, e.y - 20, '✨ SPOTLESS ✨', '#bfe8ff', 1.6, 15)); break; }
      case 'blessing': blessGlow = 1; flash = 0.8; flashColor = '120,190,255'; if (g?.box) { const B = g.box; for (let k = 0; k < 90; k++) parts.push(p((B.x0 + R() * (B.x1 - B.x0)) * TILE, (B.y0 + R() * (B.y1 - B.y0)) * TILE, (R() - .5) * 40, -60 - R() * 120, 1.6 + R(), R() < .5 ? '#bfe8ff' : '#ffffff', 3)); } break;
      case 'splash': for (let k = 0; k < (e.small ? 4 : 12); k++) { const a = -Math.PI / 2 + (R() - .5) * 2.4, s = 50 + R() * (e.small ? 60 : 140); parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.5, R() < .5 ? '#bfe8ff' : '#ffffff', 2.5, true)); } break;
      case 'giggle': texts.push(txt(e.x + (R() - .5) * 20, e.y - 34, R() < .5 ? 'hee hee!' : 'tee hee!', '#ffe0f0', 1, 11)); break;
      case 'plasmadown': light(e.x, e.y, 300, 1, '150,255,190', 0.6); for (let k = 0; k < 40; k++) { const a = R() * 7, s = 60 + R() * 220; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.7, R() < .5 ? '#c080ff' : '#80ffc0', 3)); } texts.push(txt(e.x, e.y - 40, '⚡ SHIELD DOWN ⚡', '#a0ffd0', 1.8, 16)); break;
      case 'gold': for (let k = 0; k < 16; k++) { const a = R() * 7, s = 60 + R() * 120; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s - 60, 0.8, R() < .5 ? '#ffd84a' : '#fff4b0', 3, true)); } light(e.x, e.y, 160, 0.9, '255,216,74', 0.3); break;
      case 'flag': parts.push({ ring: true, x: e.x, y: e.y, r: 6, R: 70, life: 0.6, max: 0.6, color: '255,216,74' }); break;
      case 'hiss': for (let k = 0; k < 6; k++) parts.push(p(e.x + (R() - .5) * 16, e.y, (R() - .5) * 30, -50 - R() * 50, 0.9, 'rgba(235,235,245,.55)', 5 + R() * 3)); break;
      case 'wave': parts.push({ ring: true, x: e.x, y: e.y, r: 12, R: e.r, life: 0.6, max: 0.6, color: '120,200,255' }); for (let k = 0; k < 30; k++) { const a = R() * 7, s = e.r * (1 + R()); parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.5, R() < .5 ? '#a0d8ff' : '#e0f4ff', 4)); } break;
      case 'nova': parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: e.r, life: 0.5, max: 0.5, color: '190,240,255' }); light(e.x, e.y, e.r * 1.5, 0.7, '170,230,255', 0.3); for (let k = 0; k < 24; k++) { const a = R() * 7, s = e.r * 1.6 * R(); parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.6, '#d8f4ff', 2.5)); } break;
      case 'nuke': flash = 0.9; flashColor = '255,240,200'; cam.shake = Math.min(22, cam.shake + 16); light(e.x, e.y, 600, 1, '255,220,140', 0.8); parts.push({ ring: true, x: e.x, y: e.y, r: 20, R: 320, life: 0.9, max: 0.9, color: '255,230,160' }); texts.push(txt(e.x, e.y - 40, '☢ NUKE ☢', '#ffe080', 2, 22)); break;
      case 'singularity': parts.push({ ring: true, x: e.x, y: e.y, r: e.r, R: 4, life: 0.45, max: 0.45, color: '180,120,255' }); light(e.x, e.y, e.r, 0.6, '160,100,255', 0.3); break;
      case 'crow': parts.push(p(e.x, e.y, (e.x2 - e.x) * 3.2, (e.y2 - e.y) * 3.2, 0.3, '#151515', 5)); break;
      case 'coconut': for (let k = 0; k < 8; k++) { const a = R() * 7, s = 60 + R() * 120; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.5, R() < .5 ? '#5a3a20' : '#f4f0e0', 3)); } break;
      case 'secret': parts.push({ ring: true, x: e.x, y: e.y, r: 6, R: 90, life: 0.8, max: 0.8, color: '255,212,90' }); light(e.x, e.y, 220, 0.9, '255,212,90', 0.5); for (let k = 0; k < 20; k++) { const a = R() * 7, s = 80 + R() * 140; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.9, '#ffd45a', 3)); } break;
      case 'flame': light(e.x + Math.cos(e.a) * e.r * 0.6, e.y + Math.sin(e.a) * e.r * 0.6, 150, 0.8, '255,140,40', 0.12); for (let k = 0; k < 3; k++) { const a = e.a + (R() - .5) * 0.5, s = 200 + R() * 120; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, e.r / s, R() < .5 ? '#ff8020' : '#ffd040', 5)); } break;
      case 'saw': if (e.hit) for (let k = 0; k < 2; k++) parts.push(p(e.x + Math.cos(e.a) * 30, e.y + Math.sin(e.a) * 30, (R() - .5) * 200, (R() - .5) * 200, 0.3, '#c02020', 2.5)); break;
      case 'claw': parts.push({ arc: true, x: e.x, y: e.y, a: R() * 6, r: 14, life: 0.12, max: 0.12, color: '#ff5050' }); break;
      case 'bang': parts.push(p(e.x, e.y, 0, 0, 0.1, '#ffffff', 6)); cam.shake = Math.min(6, cam.shake + 1); break;
      case 'capture': parts.push({ ring: true, x: e.x, y: e.y, r: 30, R: 2, life: 0.4, max: 0.4, color: '255,255,255' }); texts.push(txt(e.x, e.y - 20, 'CAUGHT!', '#7cc46a', 1.4, 14)); break;
      case 'poof': for (let k = 0; k < 10; k++) parts.push(p(e.x, e.y, (R() - .5) * 120, (R() - .5) * 120, 0.5, '#dddddd', 4)); break;
      case 'vent': parts.push(p(e.x, e.y, 0, 0, 0.3, '#40a070', 10)); parts.push(p(e.x2, e.y2, 0, 0, 0.3, '#40a070', 10)); break;
      case 'meal': texts.push(txt(e.x, e.y - 22, '🍲', '#fff', 1.2, 16)); parts.push({ ring: true, x: e.x, y: e.y, r: 4, R: 30, life: 0.5, max: 0.5, color: '255,200,120' }); break;
      case 'coins': for (let k = 0; k < 12; k++) { const a = R() * 7; parts.push(p(e.x, e.y, Math.cos(a) * 160, Math.sin(a) * 160, 0.7, '#f4c542', 3)); } break;
      case 'fixed': texts.push(txt(e.x, e.y - 10, 'fixed!', '#7cc46a', 1, 11)); break;
      case 'itemget': { const col = e.mythic ? '#ff7020' : ['#a0a0a0', '#5ac85a', '#4a66c8', '#3a8aff', '#30e0e0', '#a050e0', '#ff70c0', '#f0e040', '#ff9020', '#ffffff'][e.r || 0]; if (e.crew === meId || (e.r || 0) >= 5) texts.push({ ...txt(e.x, e.y - 16, `+ ${e.name}`, col, 2.2, 12 + Math.min(6, e.r || 0)), glow: col }); if ((e.r || 0) >= 5 || e.mythic || e.kind === 'part') { light(e.x, e.y, 160, 1, '255,230,160', 0.4); parts.push({ ring: true, x: e.x, y: e.y, r: 6, R: 60, life: 0.5, max: 0.5, color: '255,230,160' }); } break; }
      case 'mythic': { flash = 0.6; flashColor = '255,120,40'; cam.shake = Math.max(cam.shake, 14); light(e.x, e.y, 520, 1, '255,110,40', 2); for (let k = 0; k < 5; k++) parts.push({ ring: true, x: e.x, y: e.y, r: 10 + k * 12, R: 160 + k * 70, life: 0.9 + k * 0.15, max: 0.9 + k * 0.15, color: k % 2 ? '255,60,20' : '255,180,60' }); for (let k = 0; k < 80; k++) { const a = R() * 7, s = 80 + R() * 380; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.8 + R() * 0.8, R() < .5 ? '#ff9a20' : '#ff2a10', 3 + R() * 3)); } break; }
      case 'mythicEquip': { texts.push({ ...txt(e.x, e.y, e.text, '#ff8030', 2, 14), glow: '#ff3010' }); light(e.x, e.y, 200, 1, '255,110,40', 0.6); break; }
      case 'lootrun': cam.shake = Math.max(cam.shake, 6); break;
      case 'blastoff': { cam.shake = Math.max(cam.shake, 22); flash = 0.4; flashColor = '200,160,110';
        for (let k = 0; k < 160; k++) { const a = R() * 7, s = 120 + R() * 520; parts.push({ ...p(e.x + (R() - .5) * e.w, e.y + (R() - .5) * e.h, Math.cos(a) * s, Math.sin(a) * s, 1 + R() * 1.2, R() < .5 ? '#5a4030' : R() < .5 ? '#7a5a40' : '#3a2a20', 4 + R() * 6), debris: true }); }
        for (let k = 0; k < 30; k++) parts.push({ ...p(e.x + (R() - .5) * e.w, e.y + (R() - .5) * e.h, (R() - .5) * 60, (R() - .5) * 60, 2 + R(), 'rgba(120,100,80,.6)', 26 + R() * 30), smoke: true });
        texts.push(txt(e.x, e.y, 'WHOOOOSH!', '#ffd0a0', 2, 26)); break; }
      case 'teleport': light(e.x, e.y, 120, 1, '140,210,255', 0.3); parts.push({ ring: true, x: e.x, y: e.y, r: e.arrive ? 30 : 4, R: e.arrive ? 4 : 34, life: 0.35, max: 0.35, color: '160,220,255' }); for (let k = 0; k < 14; k++) parts.push(p(e.x + (R() - .5) * 24, e.y + 10, (R() - .5) * 20, -80 - R() * 120, 0.5, R() < .5 ? '#c0f0ff' : '#60b8ff', 2)); break;
      case 'kart': parts.push({ ring: true, x: e.x, y: e.y, r: 4, R: 26, life: 0.3, max: 0.3, color: '120,200,255' }); break;
      case 'squeak': if (R() < 0.6) texts.push(txt(e.x + (R() - .5) * 16, e.y - 12, R() < .5 ? 'squeak' : 'squeak!', '#cfe8ff', 0.6, 9)); for (let k = 0; k < 2; k++) parts.push({ ring: true, x: e.x + (R() - .5) * 12, y: e.y - R() * 8, r: 1, R: 5, life: 0.5, max: 0.5, color: '235,245,255' }); break;
      case 'sweep': parts.push(p(e.x, e.y, (R() - .5) * 60, -40, 0.4, '#b0a080', 3)); break;
      case 'impact': flash = 0.5; flashColor = '255,80,40'; cam.shake = Math.min(16, cam.shake + 8); break;
      case 'dfire': tracers.push({ who: e.who, w: e.w, gun: e.gun, from: e.from, blocked: e.blocked, plasma: e.plasma, mi: e.mi, miss: e.miss, room: e.room, delay: e.delay || 0, life: e.w === 'missile' ? 1.2 : 0.8, max: e.w === 'missile' ? 1.2 : 0.8 }); if (e.who === 'them' && !e.blocked && !e.miss) { flash = 0.25; cam.shake += 4; } break;
      case 'shipdie': { // it starts at the core and ripples outward room by room, shockwaves rolling out, then one huge blast
        cam.shake = 24; flash = 0.6; flashColor = '255,200,120';
        const pts = e.pts?.length ? e.pts : [{ x: e.x, y: e.y }];
        const cx = e.cx ?? e.x, cy = e.cy ?? e.y;
        // the core goes first: a white-hot flash and a ring tearing out through the hull
        light(cx, cy, 500, 1, '255,240,200', 1.2);
        for (let n = 0; n < 3; n++) parts.push({ ring: true, x: cx, y: cy, r: 10 + n * 20, R: 260 + n * 160, life: 0.7 + n * 0.25, max: 0.7 + n * 0.25, color: n ? '255,170,80' : '255,250,220' });
        for (let n = 0; n < 40; n++) { const a = R() * 7, s = 260 + R() * 520; parts.push(p(cx, cy, Math.cos(a) * s, Math.sin(a) * s, 0.5 + R() * 0.6, R() < .5 ? '#fff6d0' : '#ffb040', 2 + R() * 3)); }
        // then everything else, nearest first: each room blows a beat after the one before it
        const order = pts.map((q) => ({ q, d: Math.hypot(q.x - cx, q.y - cy) })).sort((a, b) => a.d - b.d);
        const far = order.length ? order[order.length - 1].d || 1 : 1;
        order.forEach(({ q, d }, k) => {
          const at = 150 + (d / far) * 1900 + R() * 120;
          for (let rep = 0; rep < 2; rep++) setTimeout(() => {
            const x = q.x + (R() - .5) * 200, y = q.y + (R() - .5) * 120;
            onFx({ t: 'boom', x, y, r: 60 + R() * 80 }, g);
            parts.push({ ring: true, x, y, r: 8, R: 110 + R() * 60, life: 0.45, max: 0.45, color: '255,200,140' });
            for (let n = 0; n < 10; n++) { const a = R() * 7, s = 140 + R() * 400; parts.push(p(x, y, Math.cos(a) * s, Math.sin(a) * s, 1 + R(), R() < .4 ? '#3a3632' : R() < .6 ? '#8a5a3a' : '#ffb040', 3 + R() * 5, true)); }
            for (let n = 0; n < 4; n++) parts.push({ ...p(x, y, (R() - .5) * 80, -20 - R() * 50, 1.6 + R(), 'rgba(70,60,55,.6)', 20 + R() * 24), smoke: true });
            cam.shake = Math.min(28, cam.shake + 5);
          }, at + rep * 260);
        });
        setTimeout(() => {
          flash = 1; flashColor = '255,230,170'; cam.shake = 34;
          if (e.w) { parts.push({ ring: true, x: e.x, y: e.y, r: 30, R: Math.max(e.w, e.h) * 0.9, life: 1, max: 1, color: '255,200,120' }); light(e.x, e.y, Math.max(e.w, e.h), 1, '255,190,110', 0.8); }
          for (let n = 0; n < 60; n++) { const a = R() * 7, s = 200 + R() * 600; parts.push(p(e.x + (R() - .5) * e.w * 0.6, e.y + (R() - .5) * e.h * 0.6, Math.cos(a) * s, Math.sin(a) * s, 1.4 + R(), R() < .5 ? '#2a2622' : '#ff9030', 4 + R() * 7, true)); }
          texts.push(txt(e.x, e.y - 40, '💥 DESTROYED!', '#ffd0a0', 2.2, 26));
        }, 2400);
        break;
      }
      case 'bossdie': cam.shake = 30; flash = 1; flashColor = '255,240,180'; break;
      case 'gameover': flash = 1; flashColor = '0,0,0'; break;
      case 'respawn': parts.push({ ring: true, x: e.x, y: e.y, r: 30, R: 4, life: 0.5, max: 0.5, color: '124,196,106' }); break;
      case 'phase': parts.push({ ring: true, x: e.x, y: e.y, r: 4, R: 30, life: 0.3, max: 0.3, color: '160,160,255' }); break;
      case 'down': texts.push(txt(e.x, e.y - 20, 'DOWN', '#ff6050', 1.5, 14)); break;
      case 'spray': for (let k = 0; k < 4; k++) { const f = R(); parts.push(p(e.x + (e.x2 - e.x) * f, e.y + (e.y2 - e.y) * f, (R() - .5) * 60, (R() - .5) * 60, 0.45, R() < .5 ? '#e8f4ff' : '#b0d8f0', 4 + R() * 4)); } break;
      case 'fire': cam.shake = Math.min(10, cam.shake + 3); break;
      case 'chunk': debris.chunk(e, { x: Math.cos(heading), y: Math.sin(heading) }); break;
      case 'docked': cam.shake = Math.min(18, cam.shake + 10); flash = 0.35; flashColor = '255,120,60'; texts.push(txt(e.x, e.y - 30, 'DOCKED!', '#ff6a3a', 1.8, 16)); break;
      // XP: a bright glowing "+3 XP", a blue flash and sparkles rising off you, so you know it counted
      case 'xp': if (e.crew === meId) { texts.push({ ...txt(e.x, e.y, `+${e.n} XP ✦`, '#9fe6ff', 1.6, 13 + Math.min(5, e.n)), glow: '#30a0ff' }); light(e.x, e.y + 20, 90, 0.8, '90,180,255', 0.35); for (let k = 0; k < 6 + Math.min(8, e.n); k++) parts.push(p(e.x + (R() - .5) * 26, e.y + 18 + (R() - .5) * 14, (R() - .5) * 30, -60 - R() * 70, 0.7 + R() * 0.4, R() < .5 ? '#bff0ff' : '#58b4ff', 2)); } break;
      case 'dash': // a puff of smoke where you kicked off, and a trail
        for (let k = 0; k < (e.big ? 12 : 8); k++) { const a = e.a + Math.PI + (R() - .5) * 1.6, s = 30 + R() * 90; parts.push({ ...p(e.x + (R() - .5) * 10, e.y + 6 + (R() - .5) * 8, Math.cos(a) * s, Math.sin(a) * s - 10, 0.5 + R() * 0.3, R() < .5 ? 'rgba(200,190,180,.7)' : 'rgba(150,140,130,.6)', 7 + R() * 6), smoke: true }); }
        break;
      case 'backstab': texts.push(txt(e.x, e.y - 26, 'BACKSTAB!', '#ffffff', 1.2, 14)); for (let k = 0; k < 10; k++) parts.push(p(e.x, e.y, (R() - .5) * 220, (R() - .5) * 220, 0.4, '#c01818', 3)); break;
      case 'caw': for (let k = 0; k < 3; k++) parts.push(p(e.x + (R() - .5) * 10, e.y - 16, (R() - .5) * 60, -30 - R() * 40, 0.5, '#222', 2)); break;
      case 'slots': slotsShow(e); break;
      case 'meal': if (e.heal) texts.push(txt(e.x, e.y - 34, `+${e.heal} HP`, '#7cc46a', 1.3, 12)); break;
      case 'dust': for (let k = 0; k < 8; k++) { const a = R() * 7, s = 30 + R() * 90; parts.push({ ...p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.9 + R() * 0.6, R() < .5 ? 'rgba(150,140,125,.7)' : 'rgba(110,100,90,.6)', 8 + R() * 8), smoke: true }); } for (let k = 0; k < 5; k++) parts.push(p(e.x, e.y, (R() - .5) * 200, (R() - .5) * 200, 0.8, '#6a625a', 4, true)); break;
      case 'crunch': cam.shake = Math.min(12, cam.shake + 3); break;
      case 'stomp': cam.shake = Math.min(14, cam.shake + 5); parts.push({ ring: true, x: e.x, y: e.y, r: 20, R: 90, life: 0.4, max: 0.4, color: '200,180,150' }); break;
      case 'chomp': cam.shake = Math.min(10, cam.shake + 3); for (let k = 0; k < 6; k++) parts.push(p(e.x + (R() - .5) * 40, e.y + (R() - .5) * 30, (R() - .5) * 160, -R() * 140, 0.6, R() < .5 ? '#8a8a90' : '#5a4a3a', 4, true)); texts.push(txt(e.x + (R() - .5) * 30, e.y - 20, R() < .5 ? 'CHOMP' : 'CRUNCH', '#ff9070', 0.7, 13)); break;
      case 'gulp': texts.push(txt(e.x, e.y - 40, '*GULP*', '#ffb080', 1.4, 18)); cam.shake = Math.min(18, cam.shake + 8); break;
      case 'burrow': for (let k = 0; k < 14; k++) { const a = R() * 7, s = 60 + R() * 160; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.7, R() < .5 ? '#5a4030' : '#7a5a40', 4 + R() * 3, true)); } cam.shake = Math.min(10, cam.shake + 4); break;
      case 'splat': for (let k = 0; k < (e.small ? 6 : 16); k++) { const a = R() * 7, s = 40 + R() * 160; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.6, R() < .7 ? '#e02840' : '#f0e8a0', 4)); } break;
      case 'virus': parts.push({ ring: true, x: e.x, y: e.y, r: 6, R: 40, life: 0.3, max: 0.3, color: '150,240,60' }); break;
      // something digging in: dirt out of the ceiling, sparks off a side panel, the deck thumping from below
      case 'dirtfall': { const n = 5 + Math.round(8 * (e.k || 0)), top = e.y - TILE * 0.5;
        for (let k = 0; k < n; k++) parts.push({ ...p(e.x + (R() - .5) * TILE * 1.4, top + R() * 4, (R() - .5) * 14, 10 + R() * 50, 0.7 + R() * 0.5, R() < .5 ? '#6a4a30' : '#8a6a48', 2 + R() * 2.5), grav: 520 });
        parts.push({ ...p(e.x, top + 6, (R() - .5) * 20, 18, 1.1, 'rgba(140,110,80,.45)', 10 + R() * 8), smoke: true });
        if (e.first) texts.push(txt(e.x, e.y - 30, '⚠ something above!', '#e8c080', 1.6, 12)); break; }
      case 'grind': { const k0 = e.k || 0; light(e.wx, e.wy, 70 + 60 * k0, 0.7, '255,190,110', 0.12); cam.shake = Math.min(6, cam.shake + 0.8 + 2 * k0);
        const ax = e.x - e.wx, ay = e.y - e.wy, al = Math.hypot(ax, ay) || 1;
        for (let k = 0; k < 6 + 10 * k0; k++) { const a = Math.atan2(ay / al, ax / al) + (R() - .5) * 1.6, s = 120 + R() * 220; parts.push(p(e.wx + ax / al * 10, e.wy + ay / al * 10, Math.cos(a) * s, Math.sin(a) * s, 0.25 + R() * 0.2, R() < .6 ? '#ffd890' : '#ff9a40', 1.8)); }
        if (e.first) texts.push(txt(e.x, e.y - 30, '⚠ GRINDING ON THE HULL!', '#ffb070', 1.6, 13)); break; }
      case 'thump': { const k0 = e.k || 0; cam.shake = Math.min(7, cam.shake + 1 + 3 * k0); parts.push({ ring: true, x: e.x, y: e.y, r: 4, R: 26 + 26 * k0, life: 0.3, max: 0.3, color: '190,170,140' });
        for (let k = 0; k < 3 + 5 * k0; k++) parts.push(p(e.x + (R() - .5) * TILE, e.y + (R() - .5) * 10, (R() - .5) * 60, -40 - R() * 70, 0.45, 'rgba(150,140,125,.8)', 2.5));
        if (e.first) texts.push(txt(e.x, e.y - 30, '⚠ something under the floor!', '#e8c080', 1.6, 12)); break; }
      case 'burstup': { cam.shake = Math.min(16, cam.shake + 9); light(e.x, e.y, 160, 0.8, '255,200,140', 0.3);
        parts.push({ plate: true, x: e.x, y: e.y, vx: (R() - .5) * 90, vy: -420 - R() * 120, rot: 0, spin: (R() < .5 ? -1 : 1) * (6 + R() * 6), life: 1.4, max: 1.4, size: TILE * 0.95 });
        for (let k = 0; k < 18; k++) { const a = -Math.PI / 2 + (R() - .5) * 1.8, s = 120 + R() * 260; parts.push({ ...p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.8 + R() * 0.4, R() < .5 ? '#5a4030' : '#8a8a90', 3 + R() * 3), grav: 700 }); }
        parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: 70, life: 0.35, max: 0.35, color: '220,200,170' }); texts.push(txt(e.x, e.y - 40, 'KRANG!', '#ffd0a0', 1, 18)); break; }
      case 'panelburst': { cam.shake = Math.min(14, cam.shake + 7);
        const ax = e.x - e.wx, ay = e.y - e.wy, al = Math.hypot(ax, ay) || 1;
        parts.push({ plate: true, x: e.wx, y: e.wy, vx: ax / al * 380, vy: ay / al * 380 - 60, rot: 0, spin: 9, life: 0.9, max: 0.9, size: TILE * 0.9 });
        for (let k = 0; k < 16; k++) { const a = Math.atan2(ay, ax) + (R() - .5) * 1.4, s = 100 + R() * 240; parts.push(p(e.wx, e.wy, Math.cos(a) * s, Math.sin(a) * s, 0.6, R() < .5 ? '#ffd890' : '#7a7a80', 2.5 + R() * 2, true)); }
        texts.push(txt(e.x, e.y - 34, 'SKREEEK!', '#ffb070', 1, 16)); break; }
      // -4444km: the Birthday. Confetti blasting up from the bottom of the screen and raining down everywhere
      case 'reactorbreach': flash = 0.5; flashColor = '255,80,40'; cam.shake = Math.max(cam.shake, 16); texts.push(txt(e.x, e.y - 60, `☢ ${e.ours ? 'OUR ' : ''}REACTOR BREACHED: ${e.t2}s!`, '#ff9070', 3, 20)); light(e.x, e.y, 400, 1, '255,90,50', 1.5);
        // the core bursts: shards and slag thrown out of the pit, a ring of fire, smoke pouring up
        parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: 220, life: 0.6, max: 0.6, color: '255,140,60' });
        for (let k = 0; k < 50; k++) { const a = -Math.PI / 2 + (R() - .5) * 2.6, s = 200 + R() * 500; parts.push({ ...p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.9 + R() * 0.6, R() < .3 ? '#ffffff' : R() < .6 ? '#ffb040' : '#4a4e56', 3 + R() * 5), grav: 600 }); }
        for (let k = 0; k < 14; k++) parts.push({ ...p(e.x + (R() - .5) * 60, e.y, (R() - .5) * 50, -40 - R() * 60, 2 + R() * 1.5, 'rgba(60,50,45,.7)', 24 + R() * 26), smoke: true });
        break;
      case 'crashland': cam.shake = Math.max(cam.shake, 8); for (let k = 0; k < 14; k++) { const a = R() * 7, s = 60 + R() * 160; parts.push(p(e.x, e.y, Math.cos(a) * s, Math.sin(a) * s, 0.6, R() < .5 ? '#ff9030' : '#5a4a40', 3, true)); } break;
      case 'birthday': {
        const z = cam.zoom || 1, hw = (W / dpr) / 2 / z + 60, hh = (H / dpr) / 2 / z + 60;
        const cols = ['#ff4060', '#ffd040', '#40d0ff', '#80ff60', '#ff80ff', '#ffffff', '#ff9020', '#ffd84a'];
        for (let k = 0; k < 420; k++) {
          const fromBottom = k < 260;
          const x = cam.x + (R() * 2 - 1) * hw, y = fromBottom ? cam.y + hh : cam.y - hh + R() * hh * 2;
          parts.push({ confetti: true, x, y, vx: (R() - 0.5) * 260, vy: fromBottom ? -(500 + R() * 600) : -R() * 120, life: 3 + R() * 3, max: 6, color: cols[(R() * cols.length) | 0], size: 4 + R() * 5, rot: R() * 6, spin: (R() - .5) * 18 });
        }
        flash = 0.6; flashColor = '255,230,160'; cam.shake = Math.max(cam.shake, 10);
        break;
      }
      case 'confetti': { const cols = ['#ff4060', '#ffd040', '#40d0ff', '#80ff60', '#ff80ff', '#ffd84a']; for (let k = 0; k < 26; k++) { const a = R() * 7, s = 80 + R() * 220; parts.push({ confetti: true, x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 160, life: 1.6 + R(), max: 2.6, color: cols[(R() * cols.length) | 0], size: 3 + R() * 3, rot: R() * 6, spin: (R() - .5) * 18 }); } break; }
      case 'candy': for (let k = 0; k < 16; k++) { const a = R() * 7; parts.push({ confetti: true, x: e.x, y: e.y - 6, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120 - 80, life: 0.9, max: 0.9, color: `hsl(${(R() * 360) | 0},90%,65%)`, size: 3, rot: R() * 6, spin: (R() - .5) * 18 }); } break;
      case 'chain': { // a jagged bolt of lightning
        const n = 7, pts = [];
        for (let k = 0; k <= n; k++) { const f = k / n; pts.push([e.x + (e.x2 - e.x) * f + (k && k < n ? (R() - .5) * 18 : 0), e.y + (e.y2 - e.y) * f + (k && k < n ? (R() - .5) * 18 : 0)]); }
        parts.push({ bolt: true, pts, life: 0.12, max: 0.12 });
        light(e.x2, e.y2, 110, 0.9, '160,200,255', 0.1);
        break;
      }
      case 'elem': { const col = e.color || { grass: '#60d050', fire: '#ff7020', water: '#40a0ff', electric: '#ffe040', ice: '#8fe0ff', shock: '#ffe860', acid: '#90ff60', void: '#b080ff' }[e.elem] || '#fff'; for (let k = 0; k < 7; k++) parts.push(p(e.x, e.y, (R() - .5) * 140, (R() - .5) * 140, 0.45, col, 3)); break; }
      case 'fuse': parts.push(p(e.x + 9, e.y - 12, (R() - .5) * 60, -R() * 60, 0.3, R() < .5 ? '#ffe060' : '#ff8020', 2)); break;
      case 'mainevent': flash = 0.8; flashColor = '255,60,40'; cam.shake = 20; break;
      case 'shake': cam.shake = Math.min(30, cam.shake + (e.amt || 10)); break;
      case 'event': flash = 0.3; flashColor = e.good ? '120,255,160' : '255,120,60'; break;
    }
  }
  /** The slot machine wins: flashing lights and confetti. The bigger the win, the crazier it gets. */
  function slotsShow(e) {
    const R = Math.random;
    if (!e.win || e.win <= 6) return;
    const big = Math.min(4, e.win / 25);
    const cols = ['#f4c542', '#ff4060', '#40d0ff', '#80ff60', '#ff80ff', '#ffffff', '#ff9020'];
    const n = Math.round(14 + big * 22);
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + (R() - .5) * 2.6, s = 120 + R() * (220 + big * 120);
      parts.push({ confetti: true, x: e.x, y: e.y - 10, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1.4 + R() * (1 + big * 0.4), max: 2.4 + big * 0.4, color: cols[(R() * cols.length) | 0], size: 3 + R() * 3, rot: R() * 6, spin: (R() - .5) * 18 });
    }
    // rings of light going off around the machine
    for (let k = 0; k < 2 + Math.round(big * 2); k++) setTimeout(() => {
      const col = ['255,220,90', '255,80,120', '80,220,255', '140,255,120'][k % 4];
      light(e.x, e.y, 140 + big * 60, 1, col, 0.35);
      parts.push({ ring: true, x: e.x, y: e.y, r: 10, R: 60 + big * 40, life: 0.4, max: 0.4, color: col });
    }, k * 140);
    texts.push(txt(e.x, e.y - 40, e.win >= 150 ? 'JACKPOT!!!' : e.win >= 60 ? 'BIG WIN!' : 'WINNER!', '#f4c542', 1.8 + big * 0.3, 14 + big * 4));
    if (e.win >= 60) { flash = 0.5 + big * 0.1; flashColor = '255,220,120'; cam.shake = Math.min(20, cam.shake + 4 + big * 3); }
  }
  const p = (x, y, vx, vy, life, color, size, debris) => ({ x, y, vx, vy, life, max: life, color, size, debris });
  const txt = (x, y, s, color, life, size) => ({ x, y, s, color, life, max: life, size });

  // ---------------------------------------------------------------------
  function frame(g, me, dt, view) {
    t += dt;
    const ctxs = ctx;
    ctxs.setTransform(1, 0, 0, 1, 0, 0);
    if (view.pilot) { drawPilotView(g, dt); return; }

    // camera
    const target = view.focus || me;
    // up in the observatory (or on the bridge) the view pulls back
    cam.upZ = (cam.upZ ?? 1) + ((raisedRoom(g, target) ? 0.68 : 1) - (cam.upZ ?? 1)) * Math.min(1, dt * 3);
    let zoom = cam.zoom * cam.upZ;
    if (cam.overview) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      if (g.box) { // the ship, plus room for the drill out front
        x0 = g.box.x0; y0 = g.box.y0; x1 = g.box.x1; y1 = g.box.y1;
        const dx = Math.cos(heading), dy = Math.sin(heading);
        if (dx > 0.3) x1 += 7; else if (dx < -0.3) x0 -= 7;
        if (dy > 0.3) y1 += 7; else if (dy < -0.3) y0 -= 7;
      }
      for (const r of g.rooms) { if (r.gone) continue; x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0); x1 = Math.max(x1, r.x0 + rw(r)); y1 = Math.max(y1, r.y0 + rh(r)); }
      for (const es of g.enemyShips || []) if (!es.gone && es.rect) { const R = es.rect; x0 = Math.min(x0, R.x0); y0 = Math.min(y0, R.y0); x1 = Math.max(x1, R.x0 + R.w); y1 = Math.max(y1, R.y0 + R.h); }
      zoom = Math.min(W / dpr / ((x1 - x0 + 2) * TILE), H / dpr / ((y1 - y0 + 2) * TILE));
      cam.x += (((x0 + x1) / 2) * TILE - cam.x) * Math.min(1, dt * 6);
      cam.y += (((y0 + y1) / 2) * TILE - cam.y) * Math.min(1, dt * 6);
    } else if (target) {
      const lead = view.aim ? { x: (view.aim.x - target.x) * 0.18, y: (view.aim.y - target.y) * 0.18 } : { x: 0, y: 0 };
      cam.x += (target.x + lead.x - cam.x) * Math.min(1, dt * 8);
      cam.y += (target.y + lead.y - cam.y) * Math.min(1, dt * 8);
    }
    cam.shake *= Math.pow(0.02, dt);
    meId = me?.id ?? null;
    const kf = Math.pow(0.0005, dt); kick.x *= kf; kick.y *= kf;
    const shk = view.noShake ? 0 : 1;   // (screen shake can be turned off in the menu)
    const sx = ((Math.random() - .5) * cam.shake + kick.x) * shk, sy = ((Math.random() - .5) * cam.shake + kick.y) * shk;
    const z = zoom * dpr;
    cam.effZoom = zoom;
    ctxs.setTransform(z, 0, 0, z, W / 2 - (cam.x + sx) * z, H / 2 - (cam.y + sy) * z);

    // visible world rect
    const vx0 = cam.x - W / 2 / z - TILE, vy0 = cam.y - H / 2 / z - TILE;
    const vx1 = cam.x + W / 2 / z + TILE, vy1 = cam.y + H / 2 / z + TILE;

    // dirt: streams past diagonally (we're heading down and to the right), banking when the tunnel turns
    const moving = g.phase === 'descent' && !g.descent?.stranded;
    const want = Math.PI / 4 + (g.descent?.bank || 0) + (g.descent?.steer?.x || 0) * 0.25;
    heading += (want - heading) * Math.min(1, dt * 1.5);
    const spd = moving ? 300 * (g.descent?.boost ? 1.8 : 1) : 0;
    const dirX = Math.cos(heading), dirY = Math.sin(heading);
    scroll.x += dirX * spd * dt; scroll.y += dirY * spd * dt;
    if (g.island) drawSea(ctxs, vx0, vy0, vx1, vy1);
    else {
      const dirt = dirts[Math.min(4, g.tier || 0)];
      ctxs.save();
      ctxs.fillStyle = dirt.pattern;
      ctxs.translate(-scroll.x, -scroll.y);
      ctxs.fillRect(vx0 + scroll.x, vy0 + scroll.y, vx1 - vx0, vy1 - vy0);
      ctxs.restore();
      const layerTint = ['rgba(0,0,0,0)', 'rgba(120,40,10,.12)', 'rgba(160,30,10,.2)', 'rgba(220,90,10,.22)', 'rgba(255,200,60,.2)'][Math.min(4, g.tier)];
      ctxs.fillStyle = layerTint; ctxs.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    }
    if (moving) { // speed streaks along the direction of travel (the world rushes up and back past us)
      ctxs.strokeStyle = `rgba(255,220,180,${g.descent?.boost ? 0.1 : 0.06})`; ctxs.lineWidth = 2;
      const w = vx1 - vx0 + 600, h = vy1 - vy0 + 600, L = 70 + spd * 0.15;
      for (let k = 0; k < 40; k++) {
        const along = ((t * spd * 3 + k * 397) % (w + h));
        const across = (k * 137.5) % (w + h);
        // spread the streaks over the view, moving against the heading
        const px = vx0 - 300 + ((across * -dirY + (w + h) - along * dirX) % w + w) % w;
        const py = vy0 - 300 + ((across * dirX + (w + h) - along * dirY) % h + h) % h;
        ctxs.beginPath(); ctxs.moveTo(px, py); ctxs.lineTo(px + dirX * L, py + dirY * L); ctxs.stroke();
      }
    }
    // chunks of earth swirling past us (behind the ship), and grit bouncing off the hull
    debris.update(dt, g, { cx: cam.x, cy: cam.y, w: vx1 - vx0, h: vy1 - vy0 }, { x: dirX, y: dirY }, spd, moving && !g.island);
    debris.drawBack(ctxs, g.tier || 0);
    drawApproaching(ctxs, g);
    drawDigIns(ctxs, g);
    if (g.squid) drawSquid(ctxs, g);
    for (const es of g.enemyShips || []) if (es.kind === 'party' && es.docked && !es.gone) for (const ri of es.rooms) {
      const r = g.rooms[ri]; if (!r) continue;
      if (Math.random() < 0.12) { const cols = ['255,80,160', '80,200,255', '255,220,60', '140,255,120']; const q = roomCenter(r); light(q.x + (Math.random() - .5) * 200, q.y + (Math.random() - .5) * 120, 110, 0.7, cols[(Math.random() * 4) | 0], 0.25); }
    }
    // drills: ours on the front of the ship (pointing the way we're digging), theirs pointing at us
    drillSpin += dt * (moving ? (g.descent?.boost ? 14 : 9) : 0.6);
    if (g.box) drawShipDrill(ctxs, g, moving);
    for (const es of g.enemyShips || []) if (es.docked && !es.gone && es.rect) {
      const R = es.rect, dir = es.side === 'top' ? 1 : -1;
      const bx = (R.x0 + R.w * 0.22) * TILE, by = (es.side === 'top' ? R.y0 + R.h : R.y0) * TILE;
      drawDrill(ctxs, bx, by, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 4.2 * TILE, 4.4 * TILE, es.done ? 0 : t * 1.5, true);
      // got our loot and running: engines roaring on the far side, getting bigger as they spool up
      if (es.lootRun && !es.done) {
        const k = Math.min(1, (es.lootT || 0) / 14), fy = es.side === 'top' ? R.y0 * TILE : (R.y0 + R.h) * TILE, fd = es.side === 'top' ? -1 : 1;
        for (let n = 0; n < 4; n++) {
          const fx = (R.x0 + R.w * (0.2 + n * 0.2)) * TILE, L = (30 + 140 * k) * (0.8 + 0.3 * Math.random());
          const gr = ctxs.createLinearGradient(fx, fy, fx, fy + fd * L); gr.addColorStop(0, 'rgba(255,240,180,.95)'); gr.addColorStop(0.4, 'rgba(255,140,40,.8)'); gr.addColorStop(1, 'rgba(255,60,20,0)');
          ctxs.fillStyle = gr; ctxs.beginPath(); ctxs.moveTo(fx - 12, fy); ctxs.lineTo(fx + 12, fy); ctxs.lineTo(fx, fy + fd * L); ctxs.closePath(); ctxs.fill();
          light(fx, fy + fd * 30, 120 + 100 * k, 0.8, '255,150,60', 0.05);
        }
        cam.shake = Math.max(cam.shake, 2 + 6 * k);
        ctxs.font = 'bold 14px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = '#ffb070'; ctxs.fillText(`🚀 ENGINES ${Math.round(k * 100)}%`, (R.x0 + R.w / 2) * TILE, fy - fd * 20); ctxs.textAlign = 'left';
      }
    }

    // visibility
    const vis = visibleRooms(g, me);
    for (const r of vis) seen.set(r, t);

    // tiles
    const tx0 = Math.max(0, Math.floor(vx0 / TILE)), ty0 = Math.max(0, Math.floor(vy0 / TILE));
    const tx1 = Math.min(MAP_W - 1, Math.floor(vx1 / TILE)), ty1 = Math.min(MAP_H - 1, Math.floor(vy1 / TILE));
    const G = g.grid;
    drawTiles(ctxs, g, tx0, ty0, tx1, ty1);
    // fires
    for (const o of g.objs) {
      if (o.kind !== 'fire' || o.x < vx0 || o.x > vx1 || o.y < vy0 || o.y > vy1) continue;
      const f = Math.max(0.15, o.f);
      ctxs.fillStyle = `rgba(255,90,20,${0.25 * f})`; ctxs.fillRect(o.x - 16, o.y - 16, 32, 32);
      for (let k = 0; k < 4; k++) {
        const ph = (t * (2.2 + k * 0.4) + o.id * 0.37 + k * 0.25) % 1;
        const fx = o.x - 10 + k * 7 + Math.sin(t * 9 + k + o.id) * 2, fy = o.y + 10 - ph * 22 * f;
        const r = (1 - ph) * 7 * f + 2;
        ctxs.fillStyle = ph < 0.4 ? '#ffe070' : ph < 0.75 ? '#ff8a20' : 'rgba(120,60,40,.6)';
        ctxs.beginPath(); ctxs.arc(fx, fy, r, 0, 7); ctxs.fill();
      }
      if (Math.random() < 0.08 * f) parts.push(p(o.x + (Math.random() - .5) * 20, o.y - 8, (Math.random() - .5) * 20, -40 - Math.random() * 40, 0.9, 'rgba(60,50,45,.8)', 4));
    }

    // rooms: labels, stations
    ctxs.textAlign = 'left'; ctxs.textBaseline = 'top';
    // (the dirt outside the windows: rushing up while we drill, barely drifting when we're stopped)
    winScroll += dt * (g.phase === 'descent' && !g.descent?.stranded ? 70 * (g.descent?.boost ? 1.8 : 1) * (g.speed || 1) : 3);
    g.rooms.forEach((room, ri) => {
      const x = room.x0 * TILE, y = room.y0 * TILE;
      if (room.gone || x > vx1 || y > vy1 || x + rw(room) * TILE < vx0 || y + rh(room) * TILE < vy0) return;
      ctxs.font = 'bold 9px system-ui';
      ctxs.fillStyle = room.owner === 'them' ? 'rgba(255,160,150,.7)' : 'rgba(255,240,220,.55)';
      if (rw(room) >= 7) ctxs.fillText(room.name.toUpperCase(), x + TILE * 4 + 3, y + TILE + 3);
      else if (rh(room) >= 5 && !room.sys) { ctxs.save(); ctxs.translate(x + TILE * 1.3, y + TILE * 1.2); ctxs.rotate(Math.PI / 2); ctxs.fillText(room.name.toUpperCase(), 0, 0); ctxs.restore(); }
      drawWindows(ctxs, g, room, t, winScroll);
      // the raised rooms (observatory lounge, bridge): a platform up a few steps, stairs at every door
      if (room.owner === 'us' && (room.type === 'lounge' || room.type === 'bridge')) drawRaised(ctxs, g, room, ri);
      // furniture: the engine's turbine, the janitor's closet, bunk beds, the urchid's palms and pool
      if (room.owner === 'us') drawRoomDecor(ctxs, room, t, room.type === 'quarters' ? { colors: g.crew.map((c) => shade(CLASSES[c.cls].color, -25)) } : room.type === 'vat' ? { water: (g.ship.water || 0) / (g.ship.waterMax || 1), amount: g.ship.water || 0 } : room.type === 'shield' ? { bubbles: g.ship.bubble || 0, bubbleMax: g.ship.bubbleMax || 1 } : {});
      // the fire hose reel on the wall
      if (room.owner === 'us' && room.hose && !room.gone) drawHoseReel(ctxs, room.hose, g.crew.some((c) => c.hose === ri), t, me && Math.hypot(me.x - room.hose.x, me.y - room.hose.y) < 40);
      if (room.owner === 'us' && room.type === 'bridge') drawBridgeWindow(ctxs, g, room, t);
      // their flag, in its display room (a themed ship's is its game's colours and crew)
      if (room.type === 'display') drawDisplayRoom(ctxs, room, g.enemyShips?.find((s) => s.id === room.esId), t, TILE);
      // our trophies: the flags we've stolen, hung along the crew quarters' back wall (or the bottom of the farm)
      if (room.owner === 'us' && g.ship.flags?.length && room === trophyRoom(g)) drawTrophies(ctxs, room, g.ship.flags);
      if (room.sys || room.type === 'core' || room.type === 'pod') {
        const active = me && Math.hypot(me.x - room.station.x, me.y - room.station.y) < 46;
        const broken = room.sys && room.sys.hp <= 0;
        const throneLvl = room.type === 'lounge' ? (g.crew.find((c) => c.cls === 'urchid')?.secret?.throne || 0) : 0;
        if (throneLvl) drawThrone(ctxs, room.station, throneLvl);
        else if (room.type === 'reactor' && room.owner === 'us') drawCore(ctxs, ourCore(g, room), t);
        else drawStation(ctxs, room, t, active, room.type === 'lounge' ? g.crew.find((c) => c.cls === 'urchid')?.upgrades : null);
        if (room.sys && room.sys.hp < room.sys.max) bar(ctxs, room.station.x - 22, room.station.y + 15, 44, 4, room.sys.hp / room.sys.max, room.sys.hp <= 0 ? '#ff3a2a' : '#ff8a3a');
        if (broken && Math.sin(t * 8) > -0.3) { ctxs.fillStyle = '#ff6a50'; ctxs.font = 'bold 11px system-ui'; ctxs.textAlign = 'center'; ctxs.fillText(room.owner === 'us' ? '⚠ OFFLINE · REPAIR' : 'OFFLINE', room.station.x, room.station.y + 21); ctxs.textAlign = 'left'; }
        if (room.sys && room.sys.hp > 0 && room.sys.hp < room.sys.max * 0.5 && Math.random() < 0.15) onFx({ t: 'spark', x: room.station.x + (Math.random() - .5) * 30, y: room.station.y }, g);
      }
      if (g.ship.missileTarget === ri && g.phase === 'encounter') { ctxs.strokeStyle = '#ff6a3a'; ctxs.lineWidth = 2; ctxs.setLineDash([6, 4]); ctxs.lineDashOffset = -t * 30; ctxs.strokeRect(x + TILE, y + TILE, (rw(room) - 1) * TILE, (rh(room) - 1) * TILE); ctxs.setLineDash([]);
        ctxs.fillStyle = '#ff6a3a'; ctxs.font = 'bold 10px system-ui'; ctxs.fillText('⌖ TARGET', x + TILE + 3, y + TILE + 14); }
    });

    // farm plots: rows of tilled dirt across the big farm (darker when watered)
    const farm = g.rooms.find((r) => r.owner === 'us' && r.type === 'farm');
    if (farm) {
      const cols = Math.max(3, Math.floor((rw(farm) - 3) / 2.6));
      g.ship.farm.plots.forEach((pl, k) => {
        const px = (farm.x0 + 1.4 + (k % cols) * 2.6) * TILE, py = (farm.y0 + 3 + Math.floor(k / cols) * 1.7) * TILE;
        ctxs.fillStyle = pl.wet ? '#2e2010' : '#4a3418'; ctxs.fillRect(px, py, TILE * 2.1, TILE * 1.1);
        ctxs.fillStyle = 'rgba(0,0,0,.25)'; for (let s = 0; s < 3; s++) ctxs.fillRect(px + 2, py + 6 + s * 10, TILE * 2.1 - 4, 2);
        if (pl.wet) { ctxs.fillStyle = 'rgba(120,180,255,.25)'; ctxs.fillRect(px, py, TILE * 2.1, TILE * 1.1); }
        if (pl.stage > 0) { ctxs.fillStyle = pl.stage >= 3 ? '#e0c040' : '#60b040'; for (let s = 0; s < 4; s++) { ctxs.beginPath(); ctxs.arc(px + 9 + s * 15, py + 17 + Math.sin(t * 2 + s + k) * 1.2, 2 + pl.stage * 2, 0, 7); ctxs.fill(); } if (pl.stage >= 3 && Math.sin(t * 4 + k) > 0.6) { ctxs.fillStyle = '#fff6a0'; ctxs.fillRect(px + 30, py + 4, 3, 3); } }
      });
    }

    // the air currents (only the jorbal sees them)
    drawAir(ctxs, g, me, tx0, ty0, tx1, ty1);

    // furniture from the Deep Cities (beds, the jukebox)
    if (g.ship.furniture?.length) for (const f of furniturePlaces(g)) if (f.x > vx0 - 40 && f.x < vx1 + 40 && f.y > vy0 - 40 && f.y < vy1 + 40) drawFurniture(ctxs, f, t, g.ship.jukebox || 0);
    // power cores: cables from the core along the walls to every room's console, power pulsing along them
    drawCoreWires(ctxs, g, t);
    // something coming down from above: a stream of sand pours out of the ceiling and heaps up on the floor, thicker as they get close
    for (const d of g.digIns || []) if (d.side === 'top' && d.t > 0) {
      const k = 1 - d.t / (d.max || 1), top = d.y - TILE * 0.5, floor = d.y + TILE * 1.4;
      for (let n = 0; n < 1 + Math.round(5 * k); n++) parts.push({ ...p(d.x + (Math.random() - .5) * (4 + 10 * k), top + Math.random() * 3, (Math.random() - .5) * 6, 30 + Math.random() * 30, Math.sqrt(2 * (floor - top) / 700) + 0.05, Math.random() < .5 ? '#b09060' : '#8a6a44', 1.2 + Math.random() * 1.6), grav: 700 });
      ctxs.fillStyle = 'rgba(150,120,80,.85)'; ctxs.beginPath(); ctxs.ellipse(d.x, floor + 4, 5 + 16 * k, 2 + 6 * k, 0, Math.PI, 0); ctxs.fill();
      ctxs.fillStyle = 'rgba(170,140,95,.6)'; ctxs.beginPath(); ctxs.ellipse(d.x, floor + 4, 7 + 20 * k, 2 + 3 * k, 0, 0, 7); ctxs.fill();
      if (Math.random() < 0.05 + 0.2 * k) parts.push({ ...p(d.x, floor, (Math.random() - .5) * 30, -10, 0.8, 'rgba(150,130,100,.35)', 6 + 8 * k), smoke: true });
    }
    // the farm's plots, on the floor
    if (g.ship.farm) for (const q of farmPlots(g)) if (q.x > vx0 - 30 && q.x < vx1 + 30 && q.y > vy0 - 30 && q.y < vy1 + 30) drawPlot(ctxs, q, t);
    // objects
    for (const o of g.objs) {
      if (o.x < vx0 || o.x > vx1 || o.y < vy0 || o.y > vy1) continue;
      drawObj(ctxs, o, g);
    }
    // hoses being dragged around (under everyone's feet)
    for (const c of g.crew) if (c.alive && c.hose != null && g.rooms[c.hose]?.hose) drawHoseLine(ctxs, g.rooms[c.hose].hose, c, t);
    // pickups
    for (const pk of g.pickups) {
      if (pk.x < vx0 || pk.x > vx1 || pk.y < vy0 || pk.y > vy1) continue;
      // a vein's gems: they glint, and blink when they're about to sink back into the dirt
      if (pk.ttl) {
        const left = pk.ttl - (pk.t || 0);
        if (left < 6 && Math.sin(t * 14) < 0) continue;
        ctxs.fillStyle = `rgba(255,240,180,${0.18 + 0.12 * Math.sin(t * 6 + pk.id)})`; ctxs.beginPath(); ctxs.arc(pk.x, pk.y, 13, 0, 7); ctxs.fill();
      }
      drawPickup(ctxs, pk);
    }

    // actors (fog applies to enemies)
    const seeAll = me && (me.cls === 'guard' || g.ship.research.has('sensors') || (g.ship.lab?.cameras || 0) >= 2);
    // deep ships: double- and triple-thick plating bolted round every room of theirs
    for (const es of g.enemyShips || []) if (es.docked && !es.gone && es.armor > 1) for (const ri of es.rooms) {
      const r = g.rooms[ri]; if (!r || r.gone) continue;
      const x = r.x0 * TILE, y = r.y0 * TILE, w = rw(r) * TILE, h = rh(r) * TILE;
      for (let L = 0; L < es.armor; L++) { const p = 3 + L * 5; ctxs.strokeStyle = L % 2 ? '#6a6e78' : '#3a3d44'; ctxs.lineWidth = 4; ctxs.strokeRect(x - p, y - p, w + p * 2, h + p * 2); }
    }
    const actors = [];
    for (const m of g.mobs) if (m.alive) actors.push(m);
    for (const c of g.crew) actors.push(c);
    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) {
      if (a.x < vx0 - 60 || a.x > vx1 + 60 || a.y < vy0 - 60 || a.y > vy1 + 60) continue;
      if (a.team === 'crew' && a.cls && a.disguise != null && a.alive && g.roster[a.disguise]) {
        // 013 in their uniform: looks just like one of them (you see a faint outline round yourself)
        drawMob(ctxs, { ...a, trapped: null, marked: false, team: 'enemy', angryT: 0 }, g.roster[a.disguise], t);
        if (a === me) { ctxs.strokeStyle = 'rgba(220,220,220,.5)'; ctxs.setLineDash([3, 3]); ctxs.beginPath(); ctxs.arc(a.x, a.y, a.r + 7, 0, 7); ctxs.stroke(); ctxs.setLineDash([]); }
        continue;
      }
      if (a.team === 'crew' && a.cls === 'urchid' && a.alive && !a.moving) {
        // lounging: stretched out in the chair, feet up, looking out over everything
        const lr = g.rooms.find((r) => r.type === 'lounge' && r.owner === 'us' && !r.gone);
        if (lr && Math.hypot(a.x - lr.station.x, a.y - lr.station.y) < 20) { const high = a.secret?.throne ? 34 + 6 * a.secret.throne : 0; drawCrew(ctxs, { ...a, x: lr.station.x - 3, y: lr.station.y + 4 - high, facing: 0 }, t, { own: a === me }); continue; }
      }
      // in one of Sarge's makeshift tanks: a riveted scrap hull on treads round them, the barrel where they aim
      if (a.team === 'crew' && a.cls && a.alive && a.makeshift?.up === 3 && a.makeshift.ammo > 0 && !a.makeshift.away) drawMakeshiftTank(ctxs, a, t);
      if (a.team === 'crew' && a.cls && a.resting && a.alive) {
        // asleep in a bed: tucked in, a few z's floating up
        drawCrew(ctxs, { ...a, facing: -Math.PI / 2 }, t, { own: a === me });
        ctxs.fillStyle = '#5a7ab0'; ctxs.fillRect(a.x - 12, a.y - 2, 24, 24);
        ctxs.fillStyle = 'rgba(200,215,255,.9)'; ctxs.font = 'bold 10px system-ui'; ctxs.textAlign = 'center';
        for (let k = 0; k < 3; k++) { const ph = (t * 0.6 + k / 3) % 1; ctxs.globalAlpha = 1 - ph; ctxs.fillText('z', a.x + 8 + ph * 10, a.y - 16 - ph * 18); }
        ctxs.globalAlpha = 1; ctxs.textAlign = 'left';
        continue;
      }
      if (a.team === 'enemy' && a.officer && a.alive) {
        // their crew: foxes like ours, in their class colours, with a red armband and a red ring
        const ri = G.room[idx(Math.floor(a.x / TILE), Math.floor(a.y / TILE))];
        if (ri >= 0 && !vis.has(ri) && !seeAll) continue;
        // their agent in one of our uniforms: just another one of us (a name and all); their chameleon, a shimmer
        if (a.disguised) {
          drawCrew(ctxs, { ...a, cls: a.disguised.cls, cloaked: false }, t);
          ctxs.fillStyle = 'rgba(255,240,220,.75)'; ctxs.font = '9px system-ui'; ctxs.textAlign = 'center'; ctxs.textBaseline = 'bottom'; ctxs.fillText(a.disguised.name, a.x, a.y - a.r - 6); ctxs.textAlign = 'left';
          continue;
        }
        if (a.cloaked) { drawCrew(ctxs, { ...a, cls: a.officer, cloaked: true, jitter: 0.6 }, t); continue; }
        drawCrew(ctxs, { ...a, cls: a.officer, cloaked: false }, t);
        ctxs.strokeStyle = 'rgba(230,60,50,.85)'; ctxs.lineWidth = 2; ctxs.beginPath(); ctxs.arc(a.x, a.y, a.r + 4, 0, 7); ctxs.stroke();
        if (a.marked) { ctxs.strokeStyle = '#f4c542'; ctxs.setLineDash([4, 3]); ctxs.lineDashOffset = -t * 20; ctxs.beginPath(); ctxs.arc(a.x, a.y, a.r + 8, 0, 7); ctxs.stroke(); ctxs.setLineDash([]); }
        if (a.hp < a.maxHp && !a.trapped) bar(ctxs, a.x - a.r, a.y - a.r - 7, a.r * 2, 3, a.hp / a.maxHp, '#e0533a');
        ctxs.fillStyle = a.team === 'crew' ? 'rgba(150,255,170,.95)' : 'rgba(255,170,150,.9)'; ctxs.font = 'bold 8px system-ui'; ctxs.textAlign = 'center'; ctxs.textBaseline = 'alphabetic'; ctxs.fillText(a.guest ? `🎉 ${CLASSES[a.officer]?.name || ''}` : a.allyOf ? `🤝 ${CLASSES[a.officer]?.name || ''}` : CLASSES[a.officer]?.name || '', a.x, a.y - a.r - 10); ctxs.textAlign = 'left';
        continue;
      }
      if (a.team === 'crew' && a.cls && a.fling) {
        const F = a.fling, k = Math.min(1, F.t / F.dur), lift = Math.sin(k * Math.PI) * 160, sc = 1 + lift / 260;
        ctxs.fillStyle = 'rgba(0,0,0,.3)'; ctxs.beginPath(); ctxs.ellipse(a.x, a.y + 6, a.r * 0.9, a.r * 0.45, 0, 0, 7); ctxs.fill();
        ctxs.save(); ctxs.translate(a.x, a.y - lift); ctxs.scale(sc, sc); drawCrew(ctxs, { ...a, x: 0, y: 0 }, t, { own: a === me }); drawFlames(ctxs, a.r, t, a.id); ctxs.restore();
        parts.push({ smoke: true, x: a.x, y: a.y - lift, vx: 0, vy: 0, life: 0.7, max: 0.7, color: 'rgba(60,50,45,.7)', size: 6 });
        continue;
      }
      if (a.team === 'crew' && a.cls) {
        const rk = recoil.get(a.id) || 0;
        if (rk > 0) { // gun kick: pushed back a couple of pixels for a moment
          const ox = Math.cos(a.facing || 0) * rk * 30, oy = Math.sin(a.facing || 0) * rk * 30;
          ctxs.save(); ctxs.translate(-ox, -oy); drawCrew(ctxs, a, t, { own: a === me }); ctxs.restore();
        } else if (a.swimming) { // in the sea: just the top half bobs above the water, ripples round it
          const bob = Math.sin(t * 3 + a.id) * 2;
          ctxs.save(); ctxs.beginPath(); ctxs.rect(a.x - 40, a.y - 60, 80, 60 + 2); ctxs.clip();
          drawCrew(ctxs, { ...a, y: a.y + 6 + bob }, t, { own: a === me }); ctxs.restore();
          for (let k = 0; k < 2; k++) { const rr = ((t * 14 + k * 9 + a.id) % 18) + 10; ctxs.strokeStyle = `rgba(255,255,255,${0.5 - rr / 40})`; ctxs.lineWidth = 1.5; ctxs.beginPath(); ctxs.ellipse(a.x, a.y + 4, rr, rr * 0.4, 0, 0, 7); ctxs.stroke(); }
        } else drawCrew(ctxs, a, t, { own: a === me });
        if (a.burnT > 0 && a.alive) { ctxs.save(); ctxs.translate(a.x, a.y); drawFlames(ctxs, a.r, t, a.id); ctxs.restore(); }
        if (a.scrubT > 0 && a.scrubAt) drawScrub(ctxs, a.scrubAt, t, a.id);
        if (a.kart && a.alive) drawKart(ctxs, a, t);
        // holding a mythic weapon: a pulsing orange-red aura, embers rising off it
        if (a.equip?.mythic && a.alive) { const pu = 0.5 + 0.5 * Math.sin(t * 5); ctxs.strokeStyle = `rgba(255,${Math.round(60 + 90 * pu)},20,${0.5 + 0.4 * pu})`; ctxs.lineWidth = 3; ctxs.beginPath(); ctxs.arc(a.x, a.y, a.r + 7 + 3 * pu, 0, 7); ctxs.stroke(); light(a.x, a.y, 110 + 40 * pu, 0.7, '255,110,40', 0.05); if (Math.random() < 0.4) parts.push(p(a.x + (Math.random() - .5) * 20, a.y + 6, (Math.random() - .5) * 20, -50 - Math.random() * 50, 0.7, Math.random() < .5 ? '#ff9a20' : '#ff3a10', 2)); }
        else if (a.equip && (a.equip.r || 0) >= 9 && a.alive) { ctxs.strokeStyle = `hsla(${(t * 120) % 360},90%,60%,.6)`; ctxs.lineWidth = 2; ctxs.beginPath(); ctxs.arc(a.x, a.y, a.r + 6, 0, 7); ctxs.stroke(); }
        if (a.drillSpin > 0 && a.alive) { ctxs.save(); ctxs.translate(a.x, a.y); ctxs.rotate(t * 30); ctxs.strokeStyle = 'rgba(240,170,60,.85)'; ctxs.lineWidth = 2; for (let k = 0; k < 3; k++) { ctxs.beginPath(); ctxs.arc(0, 0, a.r + 4, k * 2.1, k * 2.1 + 1.2); ctxs.stroke(); } ctxs.restore(); }
        // the monster trainer: how many monsters they've caught, floating over their head for everyone to see
        if (a.cls === 'trainer' && a.alive && a.monsters?.length) { ctxs.font = 'bold 10px system-ui'; ctxs.textAlign = 'center'; const s = `🧊 ${a.monsters.length}`; ctxs.fillStyle = 'rgba(0,0,0,.6)'; ctxs.fillText(s, a.x + 1, a.y - a.r - 21); ctxs.fillStyle = '#9fe6c0'; ctxs.fillText(s, a.x, a.y - a.r - 22); ctxs.textAlign = 'left'; }
        continue;
      }
      const ri = G.room[idx(Math.floor(a.x / TILE), Math.floor(a.y / TILE))];
      const visible = ri < 0 || vis.has(ri) || a.team === 'crew';
      if (!visible && !seeAll) continue;
      if (!visible && seeAll) { ctxs.globalAlpha = 0.55; }
      drawMob(ctxs, a, g.roster[a.type], t);
      ctxs.globalAlpha = 1;
      if (a.hp < a.maxHp && !a.trapped) bar(ctxs, a.x - a.r, a.y - a.r - 7, a.r * 2, 3, a.hp / a.maxHp, a.team === 'crew' ? '#7cc46a' : a.boss ? '#ff8020' : '#e0533a');
      if (a.carry?.length) a.carry.forEach((it, k) => { drawItemIcon(ctxs, a.x + (k - (a.carry.length - 1) / 2) * 20, a.y - a.r - 20, it, t); ctxs.font = 'bold 8px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = rarCol(it, t); if (k === 0) ctxs.fillText(it.name, a.x, a.y - a.r - 32); ctxs.textAlign = 'left'; });
    }

    // projectiles
    for (const q of g.projs) drawProj(ctxs, q, t);
    // fire hoses: the stream
    for (const c of g.crew) if (c.alive && c.hosing > 0 && c.hoseA != null) drawStream(ctxs, c, t);

    // particles (and whatever the hot vanity shop's looks give off)
    for (const c of g.crew) if (c.look && c.x > vx0 - 80 && c.x < vx1 + 80 && c.y > vy0 - 80 && c.y < vy1 + 80) emitLook(parts, c, dt, t);
    updateParticles(ctxs, dt);
    debris.drawFront(ctxs, g.tier || 0);   // (a boulder the pilot hit, on its way into the hull)

    // fog
    g.rooms.forEach((room, ri) => {
      const x = room.x0 * TILE + TILE, y = room.y0 * TILE + TILE;
      if (room.gone || x > vx1 || y > vy1 || x + rw(room) * TILE < vx0 || y + rh(room) * TILE < vy0) return;
      if (vis.has(ri)) return;
      const last = seen.get(ri);
      const a = room.owner === 'them' ? 0.82 : 0.6;
      const fade = last ? Math.min(1, (t - last) / 0.6) : 1;
      ctxs.fillStyle = `rgba(6,4,3,${a * fade})`;
      ctxs.fillRect(x, y, (rw(room) - 1) * TILE, (rh(room) - 1) * TILE);
    });

    for (const [id, v] of recoil) { if (v - dt <= 0) recoil.delete(id); else recoil.set(id, v - dt); }

    // lighting: dark beyond what you can see
    // (phased, you see everything from the empty dimension, walls or no walls)
    if (!cam.overview && me && !g.island && !me.phased) applyLighting(g, view.focus || me, z, W / 2 - (cam.x + sx) * z, H / 2 - (cam.y + sy) * z, dt);
    else lights.length = 0;   // (the island is in broad daylight)

    // things that need fixing glow softly (even in the dark), and the janitor sees the grime
    drawHighlights(ctxs, g, me, tx0, ty0, tx1, ty1);
    // the chameleon sees where a knife in the back would land
    if (me?.cls === 'chameleon' && me.alive) for (const m of g.mobs) {
      if (!m.alive || m.team !== 'enemy' || dist2(m, me) > 170 * 170 || !isBehind(me, m)) continue;
      drawKnife(ctxs, m.x - Math.cos(m.facing || 0) * (m.r + 6), m.y - m.r - 16 + Math.sin(t * 5) * 2, 1 + (dist2(m, me) < 50 * 50 ? 0.4 : 0));
    }
    // your stamina, under your feet
    if (me && me.alive && me.cls !== 'urchid' && (me.stam ?? 100) < 99.5) {
      const f = (me.stam ?? 100) / 100;
      ctxs.fillStyle = 'rgba(0,0,0,.55)'; ctxs.fillRect(me.x - 15, me.y + me.r + 5, 30, 4);
      ctxs.fillStyle = f < 0.34 ? '#e08040' : '#80d0ff'; ctxs.fillRect(me.x - 14, me.y + me.r + 6, 28 * f, 2);
    }

    // dog sense ripples
    if (me && me.cls === 'dog' && me.alive) {
      if (Math.random() < dt * 4) for (const m of g.mobs) if (m.alive && m.team === 'enemy' && !vis.has(G.room[idx(Math.floor(m.x / TILE), Math.floor(m.y / TILE))])) ripples.push({ x: m.x, y: m.y, life: 0.9 });
    }
    for (const r of ripples) { r.life -= dt; ctxs.strokeStyle = `rgba(240,180,80,${Math.max(0, r.life)})`; ctxs.lineWidth = 1.5; ctxs.beginPath(); ctxs.arc(r.x, r.y, (1 - r.life) * 26 + 4, 0, 7); ctxs.stroke(); }
    for (let k = ripples.length - 1; k >= 0; k--) if (ripples[k].life <= 0) ripples.splice(k, 1);

    // names, bubbles, hp
    for (const c of g.crew) {
      if (c.x < vx0 || c.x > vx1 || c.y < vy0 || c.y > vy1) continue;
      if ((c.cloaked || c.phased) && c !== me) continue;
      ctxs.textAlign = 'center'; ctxs.textBaseline = 'bottom';
      ctxs.font = `${c === me ? 'bold ' : ''}9px system-ui`;
      ctxs.fillStyle = c === me ? '#f4a340' : c.human ? '#9fd0ff' : 'rgba(255,240,220,.75)';
      const label = c.alive ? c.name : `${c.name} (${Math.ceil(c.downT)})`;
      // the god tier: a name in pure shiny gold, or a rainbow
      if (c.look?.god) { ctxs.font = 'bold 10px system-ui'; ctxs.fillStyle = nameStyle(ctxs, c, t, c.x, ctxs.measureText(label).width); ctxs.shadowColor = c.look.name === 'rainbow' ? '#ffffff' : '#ffd84a'; ctxs.shadowBlur = 6; }
      ctxs.fillText(label, c.x, c.y - c.r - 6); ctxs.shadowBlur = 0;
      if (c.alive && c.hp < c.maxHp && c.cls !== 'urchid') bar(ctxs, c.x - 12, c.y - c.r - 5, 24, 3, c.hp / c.maxHp, '#7cc46a');
      if (c.repairing > 0) { ctxs.fillStyle = '#7cc46a'; ctxs.fillText('🔧', c.x + c.r + 6, c.y - 4); }
      if (c.carrying) { ctxs.fillStyle = '#c8b040'; ctxs.fillText(`dirt×${c.carrying}`, c.x, c.y + c.r + 14); }
      if (c.sayT > 0 && c.say) speech(ctxs, c.x, c.y - c.r - 18, c.say, c.sayT);
    }
    for (const m of g.mobs) if (m.alive && m.sayT > 0 && m.say) speech(ctxs, m.x, m.y - m.r - 16, m.say, m.sayT, !m.isJoe);
    // the Ship-Eater, and the scrap in its belly
    for (const m of g.mobs) if (m.alive && m.hoarder) {
      ctxs.font = 'bold 12px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = '#ff8060';
      ctxs.fillText(`☠ ${m.name}${m.loot ? ` · ⚙ ${m.loot} of our scrap inside` : ''}`, m.x, m.y - m.r - 18);
      bar(ctxs, m.x - 40, m.y - m.r - 12, 80, 5, m.hp / m.maxHp, '#ff5030');
    }
    // the phase clock over a vaelift's head: be out of the wall before it hits zero
    for (const c of g.crew) if (c === me && c.alive && c.phased) {
      const ctx_ = Math.floor(c.x / TILE), cty = Math.floor(c.y / TILE);
      const left = Math.max(0, c.phaseT), inWall = g.grid.get(ctx_, cty) !== T.DOOR && g.grid.solidAt(ctx_, cty, g.doors);
      ctxs.font = `bold ${left < 1.5 ? 16 : 13}px system-ui`; ctxs.textAlign = 'center';
      ctxs.fillStyle = '#000'; ctxs.fillText(left.toFixed(1), c.x + c.r + 13, c.y - c.r - 3);
      ctxs.fillStyle = inWall && left < 1.5 ? (Math.sin(t * 20) > 0 ? '#ff3030' : '#ffffff') : '#c0c0ff';
      ctxs.fillText(left.toFixed(1), c.x + c.r + 12, c.y - c.r - 4);
      if (inWall) { ctxs.font = 'bold 9px system-ui'; ctxs.fillStyle = '#ffb0b0'; ctxs.fillText('IN A WALL', c.x, c.y + c.r + 16); }
    }
    // the janitor: a little green arrow to the nearest bit of dirt or grime (handy for the ones off-screen)
    if (me?.cls === 'mrclean' && me.alive) {
      let best = null, bd = Infinity;
      for (const o of g.objs) if (o.kind === 'mess') { const d = (o.x - me.x) ** 2 + (o.y - me.y) ** 2; if (d < bd) { bd = d; best = o; } }
      const d = Math.sqrt(bd);
      if (best && d > 46) {
        const a = Math.atan2(best.y - me.y, best.x - me.x), rr = Math.min(58, d - 14);
        ctxs.save(); ctxs.translate(me.x + Math.cos(a) * rr, me.y + Math.sin(a) * rr); ctxs.rotate(a);
        ctxs.fillStyle = `rgba(90,255,130,${0.65 + 0.3 * Math.sin(t * 6)})`; ctxs.strokeStyle = 'rgba(10,60,20,.8)'; ctxs.lineWidth = 1.5;
        ctxs.beginPath(); ctxs.moveTo(11, 0); ctxs.lineTo(-5, -7); ctxs.lineTo(-1, 0); ctxs.lineTo(-5, 7); ctxs.closePath(); ctxs.fill(); ctxs.stroke();
        ctxs.restore();
        ctxs.font = 'bold 8px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = '#8affa8'; ctxs.fillText(`dirt ${Math.round(d / TILE)}m`, me.x + Math.cos(a) * (rr + 16), me.y + Math.sin(a) * (rr + 16));
      }
    }
    // the engineer's Fix-It Finder: little green arrows to the nearest few things that need fixing
    if (me?.cls === 'engineer' && me.alive && gearLevel(me, 'fixfinder')) {
      const list = fixTargets(g).map((f) => ({ ...f, d: Math.hypot(f.x - me.x, f.y - me.y) })).filter((f) => f.d > 40).sort((a, b) => a.d - b.d).slice(0, 3);
      list.forEach((f, k) => {
        const a = Math.atan2(f.y - me.y, f.x - me.x), rr = Math.min(52 + k * 10, f.d - 14);
        ctxs.save(); ctxs.translate(me.x + Math.cos(a) * rr, me.y + Math.sin(a) * rr); ctxs.rotate(a);
        ctxs.fillStyle = `rgba(90,255,130,${(0.75 - k * 0.15) + 0.2 * Math.sin(t * 6)})`; ctxs.strokeStyle = 'rgba(10,60,20,.8)'; ctxs.lineWidth = 1.5;
        ctxs.beginPath(); ctxs.moveTo(10, 0); ctxs.lineTo(-5, -6); ctxs.lineTo(-1, 0); ctxs.lineTo(-5, 6); ctxs.closePath(); ctxs.fill(); ctxs.stroke();
        ctxs.restore();
        if (k === 0) { ctxs.font = 'bold 8px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = '#8affa8'; ctxs.fillText(`${f.what} ${Math.round(f.d / TILE)}m`, me.x + Math.cos(a) * (rr + 16), me.y + Math.sin(a) * (rr + 16)); ctxs.textAlign = 'left'; }
      });
    }
    // 013: an arrow pointing the way to the mark
    if (me?.cls === 'agent' && me.alive) {
      const mark = g.mobs.find((m) => m.alive && m.marked);
      if (mark) {
        const a = Math.atan2(mark.y - me.y, mark.x - me.x), d = Math.hypot(mark.x - me.x, mark.y - me.y);
        const rr = Math.min(70, d - mark.r - 10);
        if (rr > 26) {
          ctxs.save(); ctxs.translate(me.x + Math.cos(a) * rr, me.y + Math.sin(a) * rr); ctxs.rotate(a);
          ctxs.fillStyle = `rgba(244,197,66,${0.6 + 0.3 * Math.sin(t * 6)})`; ctxs.beginPath(); ctxs.moveTo(12, 0); ctxs.lineTo(-6, -8); ctxs.lineTo(-2, 0); ctxs.lineTo(-6, 8); ctxs.closePath(); ctxs.fill();
          ctxs.restore();
          ctxs.font = '9px system-ui'; ctxs.textAlign = 'center'; ctxs.fillStyle = '#f4c542'; ctxs.fillText(`MARK ${Math.round(d / TILE)}m`, me.x + Math.cos(a) * (rr + 18), me.y + Math.sin(a) * (rr + 18));
        }
      }
    }

    // a room scrubbed spotless: light rises up through it, glints sparkle (and the choir sings, in the audio)
    for (const h of halos) {
      h.life -= dt;
      const k = 1 - h.life / h.max, a = Math.max(0, Math.min(1, h.life / h.max * 1.5));
      const yy = h.y0 + h.h * (1 - k * 1.4);
      const gr = ctxs.createLinearGradient(0, yy - 80, 0, yy + 80);
      gr.addColorStop(0, 'rgba(120,200,255,0)'); gr.addColorStop(0.5, `rgba(150,215,255,${0.45 * a})`); gr.addColorStop(1, 'rgba(120,200,255,0)');
      ctxs.fillStyle = gr; ctxs.fillRect(h.x0, Math.max(h.y0, yy - 80), h.w, 160);
      for (let n = 0; n < 6; n++) { // glints: little four-pointed stars
        const gx = h.x0 + ((n * 97 + Math.floor(k * 6) * 31) % h.w), gy = h.y0 + ((n * 61 + Math.floor(k * 6) * 17) % h.h), s = 3 + 5 * Math.abs(Math.sin(t * 9 + n));
        ctxs.strokeStyle = `rgba(255,255,255,${a})`; ctxs.lineWidth = 1.5; ctxs.beginPath(); ctxs.moveTo(gx - s, gy); ctxs.lineTo(gx + s, gy); ctxs.moveTo(gx, gy - s); ctxs.lineTo(gx, gy + s); ctxs.stroke();
      }
    }
    for (let k = halos.length - 1; k >= 0; k--) if (halos[k].life <= 0) halos.splice(k, 1);
    // the blessing: the whole ship glows blue (bright at first, then softly while it lasts)
    if (g.box && (blessGlow > 0 || g.blessing?.left > 0)) {
      // a halo of light hugging the outer hull, pulsing (brighter for a moment when it starts)
      const B = g.box, pulse = 0.5 + 0.5 * Math.sin(t * 2.6), a = Math.min(1, 0.35 + 0.35 * pulse + blessGlow * 0.5);
      const x0 = B.x0 * TILE, y0 = B.y0 * TILE, w = (B.x1 - B.x0 + 1) * TILE, h = (B.y1 - B.y0 + 1) * TILE;
      for (const [pad, lw, al] of [[14, 16, 0.12], [8, 9, 0.28], [3, 3.5, 0.75]]) {
        ctxs.strokeStyle = `rgba(110,190,255,${al * a})`; ctxs.lineWidth = lw;
        ctxs.strokeRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
      }
      blessGlow = Math.max(0, blessGlow - dt * 0.18);
    }

    // floating texts
    ctxs.textAlign = 'center'; ctxs.textBaseline = 'middle';
    for (const tx of texts) { tx.life -= dt; tx.y -= dt * 24; ctxs.globalAlpha = Math.max(0, Math.min(1, tx.life / tx.max * 2)); ctxs.font = `bold ${tx.size}px system-ui`; ctxs.fillStyle = '#000'; ctxs.fillText(tx.s, tx.x + 1, tx.y + 1); if (tx.glow) { ctxs.shadowColor = tx.glow; ctxs.shadowBlur = 10; } ctxs.fillStyle = tx.color; ctxs.fillText(tx.s, tx.x, tx.y); if (tx.glow) ctxs.shadowBlur = 0; }
    ctxs.globalAlpha = 1;
    for (let k = texts.length - 1; k >= 0; k--) if (texts[k].life <= 0) texts.splice(k, 1);

    // ship-to-ship fire
    drawTracers(ctxs, g, dt);

    // aim reticle
    if (me && view.aim && me.alive) {
      ctxs.strokeStyle = 'rgba(255,240,220,.6)'; ctxs.lineWidth = 1.2;
      ctxs.beginPath(); ctxs.arc(view.aim.x, view.aim.y, 7, 0, 7); ctxs.moveTo(view.aim.x - 11, view.aim.y); ctxs.lineTo(view.aim.x - 4, view.aim.y); ctxs.moveTo(view.aim.x + 4, view.aim.y); ctxs.lineTo(view.aim.x + 11, view.aim.y); ctxs.stroke();
    }

    // screen-space
    ctxs.setTransform(1, 0, 0, 1, 0, 0);
    if (flash > 0) { ctxs.fillStyle = `rgba(${flashColor},${flash * 0.35})`; ctxs.fillRect(0, 0, W, H); flash -= dt * 1.6; }
    if (me && me.alive && me.hp < me.maxHp * 0.3 && me.cls !== 'urchid') {
      const gr = ctxs.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
      gr.addColorStop(0, 'rgba(160,0,0,0)'); gr.addColorStop(1, `rgba(160,0,0,${0.35 + Math.sin(t * 6) * 0.1})`);
      ctxs.fillStyle = gr; ctxs.fillRect(0, 0, W, H);
    }
    if (me && !me.alive) { ctxs.fillStyle = 'rgba(0,0,0,.35)'; ctxs.fillRect(0, 0, W, H); }
    if (cam.minimap !== false && !g.island) drawMinimap(ctxs, g, me, vis, seeAll);
  }

  /**
   * The minimap (top left; M hides it): our rooms (red when a system is down), docked ships, the crew,
   * and enemies only where somebody can actually see them. No more seeing the whole map at once.
   */
  function drawMinimap(c, g, me, vis, seeAll) {
    const B = g.box; if (!B) return;
    let x0 = B.x0, y0 = B.y0, x1 = B.x1, y1 = B.y1;
    for (const es of g.enemyShips || []) if (es.docked && !es.gone && es.rect) { x0 = Math.min(x0, es.rect.x0); y0 = Math.min(y0, es.rect.y0); x1 = Math.max(x1, es.rect.x0 + es.rect.w); y1 = Math.max(y1, es.rect.y0 + es.rect.h); }
    const mw = 190 * dpr, mh = 150 * dpr, ox = 12 * dpr, oy = 52 * dpr;
    const s = Math.min(mw / ((x1 - x0 + 2) * TILE), mh / ((y1 - y0 + 2) * TILE));
    const px = (x) => ox + (x - (x0 - 1) * TILE) * s + (mw - (x1 - x0 + 2) * TILE * s) / 2;
    const py = (y) => oy + (y - (y0 - 1) * TILE) * s + (mh - (y1 - y0 + 2) * TILE * s) / 2;
    c.save();
    c.fillStyle = 'rgba(10,7,5,.72)'; c.fillRect(ox - 4, oy - 4, mw + 8, mh + 8);
    c.strokeStyle = 'rgba(255,220,180,.25)'; c.lineWidth = dpr; c.strokeRect(ox - 4, oy - 4, mw + 8, mh + 8);
    const blink = 0.5 + 0.5 * Math.sin(t * 8);
    g.rooms.forEach((r, k) => {
      if (r.gone) return;
      const down = r.sys && r.sys.hp <= 0, hurt = r.sys && r.sys.hp < r.sys.max * 0.6;
      c.fillStyle = r.owner === 'us' ? (down ? `rgba(230,60,40,${0.45 + 0.4 * blink})` : hurt ? 'rgba(220,150,60,.6)' : 'rgba(150,140,120,.45)') : 'rgba(170,60,50,.45)';
      if (r.owner === 'us' && (r.type === 'lounge' || r.type === 'bridge') && !down && !hurt) c.fillStyle = 'rgba(150,170,200,.55)';
      c.fillRect(px(r.x0 * TILE), py(r.y0 * TILE), rw(r) * TILE * s - dpr, rh(r) * TILE * s - dpr);
    });
    // one symbol per room, so you can tell them apart at a glance
    c.textAlign = 'center'; c.textBaseline = 'middle';
    g.rooms.forEach((r) => {
      const sym = ROOM_SYMBOLS[r.type];
      if (r.gone || !sym) return;
      const bw = rw(r) * TILE * s, bh = rh(r) * TILE * s;
      if (bw < 9 * dpr || bh < 7 * dpr) return;
      c.font = `${Math.round(Math.min(16, Math.min(bw, bh) * 0.8 / dpr)) * dpr}px system-ui, "Segoe UI Emoji", sans-serif`;
      c.globalAlpha = r.owner === 'us' ? 0.95 : 0.6;
      c.fillText(sym, px((r.x0 + rw(r) / 2) * TILE), py((r.y0 + rh(r) / 2) * TILE));
    });
    c.globalAlpha = 1; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    // fires and breaches, blinking
    c.fillStyle = `rgba(255,140,40,${0.4 + 0.6 * blink})`;
    for (const o of g.objs) if (o.kind === 'fire') c.fillRect(px(o.x) - 1.5 * dpr, py(o.y) - 1.5 * dpr, 3 * dpr, 3 * dpr);
    const dot = (x, y, col, r = 2) => { c.fillStyle = col; c.beginPath(); c.arc(px(x), py(y), r * dpr, 0, 7); c.fill(); };
    for (const m of g.mobs) {
      if (!m.alive) continue;
      if (m.team === 'crew') { dot(m.x, m.y, '#7cc46a', 1.5); continue; }
      const ri = g.grid.room[idx(Math.floor(m.x / TILE), Math.floor(m.y / TILE))];
      if (vis.has(ri) || seeAll) dot(m.x, m.y, m.hoarder || m.boss ? '#ff8020' : m.officer ? '#f4c542' : '#e0533a', m.hoarder || m.boss ? 3.5 : 1.6);
    }
    for (const cr of g.crew) if (cr.alive && !(cr.phased && cr !== me)) dot(cr.x, cr.y, cr === me ? '#ffffff' : cr.human ? '#80d0ff' : '#6aa86a', cr === me ? 2.6 : 2);
    // the guard sees thieves as bright golden beams, wherever they are
    if (me?.cls === 'guard') for (const m of g.mobs) if (m.alive && m.thief && m.team === 'enemy') {
      const X = px(m.x), Y = py(m.y), h = 26 * dpr;
      const gr = c.createLinearGradient(X, Y - h, X, Y + 4 * dpr); gr.addColorStop(0, 'rgba(255,215,80,0)'); gr.addColorStop(1, `rgba(255,215,80,${0.6 + 0.4 * blink})`);
      c.fillStyle = gr; c.fillRect(X - 2.5 * dpr, Y - h, 5 * dpr, h + 4 * dpr); dot(m.x, m.y, '#fff2a0', 3);
    }
    c.restore();
  }

  // ---------------------------------------------------------------------
  // Line-of-sight lighting. Rays from your eyes stop at walls and closed doors; inside that shape
  // it's lit (brightest near you), outside it's dark. Muzzle flashes, explosions, fires and
  // consoles light up whatever you can see around them. Crewmates carry a dim lamp.
  const lgrad = (c, x, y, r, a, inner = 0, col = '0,0,0') => {
    const gr = c.createRadialGradient(x, y, r * inner, x, y, r);
    gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  function sightPolygon(g, eye, R) {
    const G = g.grid, N = 360, poly = [];
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      let d = 4;
      for (; d < R; d += 4) {
        if (G.blocksShot(Math.floor((eye.x + ca * d) / TILE), Math.floor((eye.y + sa * d) / TILE), g.doors)) { d += sa < -0.6 ? 30 : 14; break; } // light the wall's face too (all of the back wall's: its windows)
      }
      poly.push(eye.x + ca * d, eye.y + sa * d);
    }
    return poly;
  }
  const tracePoly = (c, poly) => { c.beginPath(); c.moveTo(poly[0], poly[1]); for (let k = 2; k < poly.length; k += 2) c.lineTo(poly[k], poly[k + 1]); c.closePath(); };
  function applyLighting(g, eye, z, ox, oy, dt) {
    if (!lightCv.width || !lightCv.height) return;   // (before the first resize)
    for (const l of lights) l.life -= dt;
    for (let k = lights.length - 1; k >= 0; k--) if (lights[k].life <= 0) lights.splice(k, 1);
    if (lights.length > 160) lights.splice(0, lights.length - 160);
    // up in a raised room (the Urchid's observatory, the bridge) you see over the walls, much further
    const up = raisedRoom(g, eye);
    const R = (up ? 26 : 15) * TILE;
    const poly = up ? circlePoly(eye, R) : sightPolygon(g, eye, R);
    const fires = g.objs.filter((o) => o.kind === 'fire');
    const flick = (o) => 0.75 + 0.25 * Math.sin(t * 13 + o.id * 1.7) * Math.sin(t * 7.3 + o.id);
    const L = lctx;
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = 'source-over';
    L.clearRect(0, 0, W, H);
    L.fillStyle = 'rgba(3,2,1,0.8)'; L.fillRect(0, 0, W, H);
    L.setTransform(z, 0, 0, z, ox, oy);
    L.globalCompositeOperation = 'destination-out';
    for (const c of g.crew) if (c.alive && c !== eye) lgrad(L, c.x, c.y, 140, 0.4);
    L.save(); tracePoly(L, poly); L.clip();
    lgrad(L, eye.x, eye.y, R, 1, 0.45);
    for (const r of g.rooms) if (!r.gone && r.sys && r.sys.hp > 0 && Math.abs(r.station.x - eye.x) < R && Math.abs(r.station.y - eye.y) < R) lgrad(L, r.station.x, r.station.y + 6, 90, 0.35);
    for (const o of fires) lgrad(L, o.x, o.y, 110 * Math.max(0.3, o.f), 0.7 * flick(o));
    for (const l of lights) lgrad(L, l.x, l.y, l.r, l.a * Math.max(0, l.life / l.max));
    for (const q of g.projs) if (q.kind === 'rocket' || q.kind === 'fireball') lgrad(L, q.x, q.y, 90, 0.6);
    L.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(lightCv, 0, 0);
    // coloured glow on top (only where you can see)
    ctx.setTransform(z, 0, 0, z, ox, oy);
    ctx.save(); tracePoly(ctx, poly); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (const o of fires) lgrad(ctx, o.x, o.y, 90 * Math.max(0.3, o.f), 0.22 * flick(o), 0, '255,110,30');
    for (const l of lights) lgrad(ctx, l.x, l.y, l.r * 0.8, 0.3 * l.a * Math.max(0, l.life / l.max), 0, l.col);
    for (const q of g.projs) if (q.kind === 'rocket' || q.kind === 'fireball') lgrad(ctx, q.x, q.y, 60, 0.25, 0, '255,140,60');
    ctx.restore();
  }

  // ---------------------------------------------------------------------
  // air currents: their own layer, and only the jorbal can see it. Every open tile gets a little arrow
  // (drifting the way the air pushes), and the spots it all flows to swirl.
  const AIR_V = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function drawAir(c, g, me, tx0, ty0, tx1, ty1) {
    const dir = g.air?.dir;
    if (!dir || me?.cls !== 'jorbal') return;
    c.save();
    c.lineCap = 'round'; c.lineWidth = 1.6;
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const ch = dir.charCodeAt(y * MAP_W + x);
      if (ch === 115) { // a sink: everything ends up here
        const cx = (x + 0.5) * TILE, cy = (y + 0.5) * TILE;
        c.strokeStyle = 'rgba(160,235,255,.55)';
        for (let k = 0; k < 3; k++) { const a0 = t * 3 + k * 2.1; c.beginPath(); c.arc(cx, cy, 6 + k * 4, a0, a0 + 1.6); c.stroke(); }
        continue;
      }
      const k = ch - 97;
      if (k < 0 || k > 7) continue;
      const [dx, dy] = AIR_V[k], L = Math.hypot(dx, dy);
      const ux = dx / L, uy = dy / L;
      // the arrow slides along with the wind and fades in and out
      const ph = (t * 0.9 + (x * 0.37 + y * 0.61)) % 1;
      const cx = (x + 0.5) * TILE + ux * (ph - 0.5) * 14, cy = (y + 0.5) * TILE + uy * (ph - 0.5) * 14;
      c.strokeStyle = `rgba(200,245,255,${0.42 * Math.sin(ph * Math.PI)})`;
      const P = (lx, ly) => [cx + ux * lx - uy * ly, cy + uy * lx + ux * ly];
      c.beginPath(); c.moveTo(...P(-6, 0)); c.lineTo(...P(5, 0)); c.moveTo(...P(1, -3.5)); c.lineTo(...P(5, 0)); c.lineTo(...P(1, 3.5)); c.stroke();
    }
    c.restore();
  }

  // the sea around the island at the center of the world: deep blue, glittering, rolling
  function drawSea(c, x0, y0, x1, y1) {
    const gr = c.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, '#1a6aa0'); gr.addColorStop(1, '#0e4a7a');
    c.fillStyle = gr; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2;
    const step = 46;
    for (let y = Math.floor(y0 / step) * step; y < y1; y += step) for (let x = Math.floor(x0 / step) * step; x < x1; x += step) {
      const ph = Math.sin(t * 1.4 + x * 0.05 + y * 0.03);
      c.beginPath(); c.moveTo(x + ph * 6, y + 10); c.quadraticCurveTo(x + 10 + ph * 6, y + 4, x + 20 + ph * 6, y + 10); c.stroke();
      if ((x * 7 + y * 3) % 5 === 0 && Math.sin(t * 3 + x + y) > 0.85) { c.fillStyle = 'rgba(255,255,230,.8)'; c.fillRect(x + 30, y + 26, 2, 2); }
    }
  }

  // repairs needed: a soft pulsing glow on damaged walls, doors, breaches, wreckage and consoles.
  // the janitor also sees every bit of dirt and grime faintly outlined.
  function drawHighlights(c, g, me, tx0, ty0, tx1, ty1) {
    const G = g.grid, pulse = 0.55 + 0.45 * Math.sin(t * 3);
    c.save();
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
      const i = idx(x, y), tt = G.tiles[i];
      let need = 0;
      if (tt === T.BREACH || tt === T.DEBRIS || (tt === T.RUBBLE && g.orig?.has?.(i))) need = 1;
      else if ((tt === T.WALL || tt === T.HULL) && G.hp[i] < TILE_HP[tt] * 0.98) need = 0.6 * (1 - G.hp[i] / TILE_HP[tt]) + 0.25;
      else if (tt === T.DOOR) { const d = g.doors[G.doorAt[i]]; if (d && d.hp < d.maxHp * 0.98) need = 0.4 + 0.5 * (1 - d.hp / d.maxHp); }
      if (!need) continue;
      const own = G.room[i] >= 0 ? g.rooms[G.room[i]]?.owner === 'us' : (g.box && x >= g.box.x0 && x <= g.box.x1 && y >= g.box.y0 && y <= g.box.y1);
      if (!own) continue;
      // (bright and blinking: broken things should be impossible to miss)
      const blink = need >= 1 ? 0.35 + 0.65 * Math.abs(Math.sin(t * 5)) : pulse;
      c.fillStyle = need >= 1 ? `rgba(255,90,50,${0.32 * blink})` : `rgba(255,200,90,${0.24 * need * pulse})`; c.fillRect(x * TILE, y * TILE, TILE, TILE);
      c.strokeStyle = need >= 1 ? `rgba(255,120,70,${0.85 * blink})` : `rgba(255,210,110,${0.5 * need * pulse})`; c.lineWidth = need >= 1 ? 2 : 1.5; c.strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
    }
    for (const r of g.rooms) if (r.owner === 'us' && !r.gone && r.sys && r.sys.hp < r.sys.max * 0.97) {
      const f = 1 - r.sys.hp / r.sys.max, broken = r.sys.hp <= 0;
      const k = broken ? 0.4 + 0.6 * Math.abs(Math.sin(t * 6)) : pulse;
      const col = broken ? '255,70,45' : f > 0.4 ? '255,150,50' : '255,210,100';
      // a glow you can see through the dark, and a ring that throbs faster the worse it is
      const gr = c.createRadialGradient(r.station.x, r.station.y, 4, r.station.x, r.station.y, broken ? 60 : 44);
      gr.addColorStop(0, `rgba(${col},${(broken ? 0.45 : 0.18 + 0.25 * f) * k})`); gr.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = gr; c.beginPath(); c.arc(r.station.x, r.station.y, broken ? 60 : 44, 0, 7); c.fill();
      c.strokeStyle = `rgba(${col},${(0.45 + 0.5 * f) * k})`; c.lineWidth = broken ? 3.5 : 2.5;
      c.beginPath(); c.arc(r.station.x, r.station.y, 30 + Math.sin(t * (broken ? 9 : 4)) * 3, 0, 7); c.stroke();
      if (broken) { c.fillStyle = `rgba(255,120,90,${k})`; c.font = 'bold 11px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('⚠ BROKEN', r.station.x, r.station.y - 34); }
    }
    if (me?.cls === 'mrclean') for (const o of g.objs) {
      if (o.kind !== 'mess') continue;
      c.strokeStyle = `rgba(140,255,170,${0.18 + 0.1 * pulse})`; c.lineWidth = 1.5; c.setLineDash([3, 4]);
      c.beginPath(); c.arc(o.x, o.y, 12 + o.amt * 1.5, 0, 7); c.stroke(); c.setLineDash([]);
    }
    c.restore();
  }

  function drawKnife(c, x, y, s = 1) {
    c.save(); c.translate(x, y); c.rotate(-0.6 + Math.sin(t * 6) * 0.1); c.scale(s, s);
    c.shadowColor = 'rgba(255,255,255,.8)'; c.shadowBlur = 8;
    const gr = c.createLinearGradient(0, -14, 4, 4); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#c8d0dc'); gr.addColorStop(1, '#8890a0');
    c.fillStyle = gr; c.beginPath(); c.moveTo(0, -16); c.lineTo(4, 2); c.lineTo(-4, 2); c.closePath(); c.fill();
    c.shadowBlur = 0; c.fillStyle = '#5a3a1a'; c.fillRect(-2.5, 2, 5, 8); c.fillStyle = '#c0a040'; c.fillRect(-6, 1, 12, 2.5);
    c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(-0.8, -12, 1.4, 9);
    c.restore();
  }

  // ---------------------------------------------------------------------
  // drills
  function drawDrill(c, x, y, ang, len, w, spin, enemy = false) {
    c.save(); c.translate(x, y); c.rotate(ang);
    // mount collar with bolts
    c.fillStyle = enemy ? '#4a302a' : '#4a4540'; c.fillRect(-14, -w * 0.62, 26, w * 1.24);
    c.fillStyle = enemy ? '#70443a' : '#77706a'; c.fillRect(-14, -w * 0.62, 26, 5);
    c.fillStyle = '#221e1a'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(-1, -w * 0.45 + k * w * 0.3, 3.2, 0, 7); c.fill(); }
    // the cone, shaded like turned metal
    const gr = c.createLinearGradient(0, -w / 2, 0, w / 2);
    if (enemy) { gr.addColorStop(0, '#3a1c16'); gr.addColorStop(0.35, '#a0503a'); gr.addColorStop(0.5, '#d08060'); gr.addColorStop(0.7, '#80402c'); gr.addColorStop(1, '#2a1410'); }
    else { gr.addColorStop(0, '#2a2a30'); gr.addColorStop(0.35, '#8a8c96'); gr.addColorStop(0.5, '#e4e6ee'); gr.addColorStop(0.7, '#70727c'); gr.addColorStop(1, '#202028'); }
    c.fillStyle = gr;
    c.beginPath(); c.moveTo(12, -w / 2); c.lineTo(12 + len, 0); c.lineTo(12, w / 2); c.closePath(); c.fill();
    // spiral flutes that run toward the tip as it turns
    c.save(); c.clip();
    const step = 24, off = ((spin * 26) % step + step) % step;
    c.lineWidth = 6; c.strokeStyle = 'rgba(0,0,0,.38)';
    for (let s = -w; s < len + w; s += step) { const u = 12 + s + off; c.beginPath(); c.moveTo(u, -w / 2); c.lineTo(u - w * 0.55, w / 2); c.stroke(); }
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,.22)';
    for (let s = -w; s < len + w; s += step) { const u = 12 + s + off + 7; c.beginPath(); c.moveTo(u, -w / 2); c.lineTo(u - w * 0.55, w / 2); c.stroke(); }
    c.restore();
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(12, -w / 2); c.lineTo(12 + len, 0); c.lineTo(12, w / 2); c.stroke();
    c.fillStyle = enemy ? '#ffd0b0' : '#ffffff'; c.beginPath(); c.arc(12 + len - 3, 0, 3, 0, 7); c.fill();
    c.restore();
  }
  function drawShipDrill(c, g, moving) {
    const B = g.box, G = g.grid;
    const cx = (B.x0 + B.x1 + 1) / 2 * TILE, cy = (B.y0 + B.y1 + 1) / 2 * TILE;
    const dx = Math.cos(heading), dy = Math.sin(heading);
    // walk out from the middle until we leave the hull: that's the front
    let bx = cx, by = cy;
    for (let d = 0; d < 4000; d += 8) {
      const x = cx + dx * d, y = cy + dy * d, tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (tx < B.x0 || tx > B.x1 || ty < B.y0 || ty > B.y1) break;
      if (G.get(tx, ty) !== T.VOID) { bx = x; by = y; }
    }
    const w = 6 * TILE, len = 7 * TILE;
    // the arm: a bracket bolted to the hull, two struts with hydraulic rams, a joint, then the drill
    const arm = 2.6 * TILE;
    c.save(); c.translate(bx - dx * 6, by - dy * 6); c.rotate(heading);
    c.fillStyle = '#3a3632'; c.fillRect(-10, -w * 0.55, 18, w * 1.1);                      // hull bracket
    c.fillStyle = '#5a554e'; c.fillRect(-10, -w * 0.55, 18, 4); c.fillRect(-10, w * 0.55 - 4, 18, 4);
    c.fillStyle = '#1e1b18'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(-1, -w * 0.44 + k * w * 0.22, 2.6, 0, 7); c.fill(); }
    for (const s of [-1, 1]) {
      const y0 = s * w * 0.3;
      c.fillStyle = '#4e4a44'; c.fillRect(4, y0 - 7, arm, 14);                              // strut
      c.fillStyle = '#6e6860'; c.fillRect(4, y0 - 7, arm, 3);
      const ram = arm * (0.55 + 0.08 * Math.sin(drillSpin * 0.7));                           // ram slides as it bites
      c.fillStyle = '#9aa0a8'; c.fillRect(10, y0 + s * 9 - 2.5, ram, 5);
      c.fillStyle = '#2c2a28'; c.fillRect(8, y0 + s * 9 - 4, 10, 8);
    }
    c.fillStyle = '#5a554e'; c.beginPath(); c.arc(arm + 4, 0, w * 0.28, 0, 7); c.fill();     // the joint
    c.fillStyle = '#2a2724'; c.beginPath(); c.arc(arm + 4, 0, w * 0.12, 0, 7); c.fill();
    c.restore();
    bx += dx * (arm + 8); by += dy * (arm + 8);
    drawDrill(c, bx - dx * 10, by - dy * 10, heading, len, w, drillSpin);
    if (moving && Math.random() < 0.8) { // chewed-up dirt sprays off the cutting edge
      const tip = { x: bx + dx * (len * 0.7), y: by + dy * (len * 0.7) };
      for (let k = 0; k < 2; k++) { const s = Math.random() < 0.5 ? 1 : -1; const a = heading + s * (Math.PI / 2 + 0.6) + (Math.random() - .5) * 0.5, sp = 120 + Math.random() * 160; parts.push(p(tip.x + (Math.random() - .5) * 60, tip.y + (Math.random() - .5) * 60, Math.cos(a) * sp, Math.sin(a) * sp, 0.6, Math.random() < 0.5 ? '#5a4030' : '#7a5a40', 3 + Math.random() * 3, true)); }
    }
  }

  /** A raised room: the floor is a lighter platform with a drop shadow round its edge, and stairs at each door. */
  function drawRaised(c, g, room, ri) {
    const x = (room.x0 + 1) * TILE, y = (room.y0 + 1) * TILE, w = (rw(room) - 1) * TILE, h = (rh(room) - 1) * TILE;
    c.save();
    c.fillStyle = room.type === 'lounge' ? 'rgba(220,170,240,.10)' : 'rgba(170,210,255,.08)'; c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 6; c.strokeRect(x + 3, y + 3, w - 6, h - 6);           // the platform's edge
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.strokeRect(x + 7, y + 7, w - 14, h - 14);
    // stairs out in front of every door: you climb up them into the room (it's raised a little)
    for (const d of g.doors) {
      if (d.broken || (d.a !== ri && d.b !== ri)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (g.grid.room[idx(d.x + dx, d.y + dy)] !== ri) continue;     // (dx,dy) points into the room...
        const sx = d.x - dx, sy = d.y - dy;                               // ...so the stairs go on the other side
        if (g.grid.get(sx, sy) !== T.DOOR && g.grid.solidAt(sx, sy, g.doors)) continue;
        const X = sx * TILE, Y = sy * TILE;
        // a shadow where the stairs meet the floor, four steps getting lighter toward the door, side rails
        c.fillStyle = 'rgba(0,0,0,.35)';
        if (dx) c.fillRect(X + (dx > 0 ? -4 : TILE), Y - 2, 4, TILE + 4); else c.fillRect(X - 2, Y + (dy > 0 ? -4 : TILE), TILE + 4, 4);
        for (let k = 0; k < 4; k++) {
          const lit = 110 + k * 30;
          c.fillStyle = `rgb(${lit},${lit - 8},${lit - 20})`;
          // step k=0 is furthest from the door, k=3 right at it
          if (dx) c.fillRect(X + (dx > 0 ? k * 8 : TILE - (k + 1) * 8), Y + 3, 8, TILE - 6);
          else c.fillRect(X + 3, Y + (dy > 0 ? k * 8 : TILE - (k + 1) * 8), TILE - 6, 8);
          c.fillStyle = 'rgba(255,255,255,.25)';
          if (dx) c.fillRect(X + (dx > 0 ? k * 8 + 6 : TILE - (k + 1) * 8), Y + 3, 2, TILE - 6);
          else c.fillRect(X + 3, Y + (dy > 0 ? k * 8 + 6 : TILE - (k + 1) * 8), TILE - 6, 2);
        }
        c.fillStyle = '#4a4038';
        if (dx) { c.fillRect(X, Y + 1, TILE, 2); c.fillRect(X, Y + TILE - 3, TILE, 2); } else { c.fillRect(X + 1, Y, 2, TILE); c.fillRect(X + TILE - 3, Y, 2, TILE); }
      }
    }
    if (room.type === 'lounge') { c.fillStyle = 'rgba(255,230,255,.5)'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillText('OBSERVATORY', x + w / 2, y + 4); c.textAlign = 'left'; }
    c.restore();
  }

  /**
   * The bridge's viewing window: along the wall facing out of the ship (the one closest to where we're
   * digging), the dirt streaming past outside, and under it the engine panel (a light for every engine).
   */
  function drawBridgeWindow(c, g, room, t) {
    const W = rw(room), H = rh(room);
    const sides = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let best = null, bs = -1e9;
    for (const [dx, dy] of sides) {
      const tiles = [];
      if (dy) { const wy = dy < 0 ? room.y0 : room.y0 + H; for (let x = room.x0 + 1; x < room.x0 + W; x++) tiles.push([x, wy]); }
      else { const wx = dx < 0 ? room.x0 : room.x0 + W; for (let y = room.y0 + 1; y < room.y0 + H; y++) tiles.push([wx, y]); }
      let out = 0;
      for (const [x, y] of tiles) { const ri = G0(g, x + dx, y + dy); if (ri < 0 || g.rooms[ri]?.owner !== 'us') out++; }
      // an outside wall if there is one (the more of it outside the better); else the wall behind the helm (the top one)
      const sc = out / tiles.length + (dy < 0 ? 0.01 : 0);
      if (sc > bs) { bs = sc; best = { dx, dy, tiles }; }
    }
    if (!best) return;
    const { dx, dy, tiles } = best;
    // window segments between the doors
    const segs = []; let cur = [];
    for (const tl of tiles) { if (g.grid.get(tl[0], tl[1]) === T.DOOR) { if (cur.length) segs.push(cur); cur = []; } else cur.push(tl); }
    if (cur.length) segs.push(cur);
    const moving = g.phase === 'descent' && !g.descent?.stranded;
    const D = 17;   // window depth, just inside the wall
    c.save();
    for (const seg of segs) {
      if (seg.length < 2) continue;
      const [ax, ay] = seg[0], [bx, by] = seg[seg.length - 1];
      let x, y, w, h;
      if (dy) { x = ax * TILE + 4; w = (bx - ax + 1) * TILE - 8; y = dy < 0 ? (ay + 1) * TILE + 1 : ay * TILE - D - 1; h = D; }
      else { y = ay * TILE + 4; h = (by - ay + 1) * TILE - 8; x = dx < 0 ? (ax + 1) * TILE + 1 : ax * TILE - D - 1; w = D; }
      c.fillStyle = '#6a7480'; c.fillRect(x - 3, y - 3, w + 6, h + 6);                    // the frame
      c.fillStyle = '#2a3038'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      const gr = c.createLinearGradient(x, y, x + (dy ? 0 : w), y + (dy ? h : 0));
      gr.addColorStop(0, '#2a1a10'); gr.addColorStop(1, '#140c08');
      c.fillStyle = gr; c.fillRect(x, y, w, h);
      // rock and ore streaming past (fast while we dig, barely drifting otherwise)
      const len = dy ? w : h, sp = moving ? 260 : 6;
      for (let k = 0; k < Math.ceil(len / 14); k++) {
        const o = ((k * 37 + t * sp) % (len + 20)) - 10;
        const across = ((k * 53) % 10) / 10 * (dy ? h : w);
        const col = k % 7 === 0 ? '#f4c542' : k % 3 ? '#5a4030' : '#7a5a40';
        c.fillStyle = col;
        const sl = moving ? 9 : 3;
        if (dy) c.fillRect(x + len - o, y + across, sl, 2); else c.fillRect(x + across, y + len - o, 2, sl);
      }
      // glass: a cool tint and a couple of glare stripes
      c.fillStyle = 'rgba(120,190,255,.10)'; c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,.18)';
      for (let k = 0; k < len; k += 46) { if (dy) c.fillRect(x + k + 8, y, 6, h); else c.fillRect(x, y + k + 8, w, 6); }
      c.restore();
      c.strokeStyle = 'rgba(150,200,255,.45)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    // the engine panel under the window: one light per engine, and a throttle bar
    const engines = g.rooms.filter((r) => r.owner === 'us' && r.type === 'engine' && !r.gone);
    const s0 = segs.find((s) => s.length >= 2);
    if (s0) {
      const [ax, ay] = s0[0], [bx2] = s0[s0.length - 1];
      let px, py;
      // (for the top wall: off to the right of the helm console)
      if (dy) { px = Math.max(ax * TILE + 6, (bx2 + 1) * TILE - 8 - (engines.length * 11 + 46)); py = dy < 0 ? (ay + 1) * TILE + D + 5 : ay * TILE - D - 12; }
      else { px = dx < 0 ? (ax + 1) * TILE + D + 5 : ax * TILE - D - 12; py = ay * TILE + 6; }
      engines.forEach((r, k) => {
        const ok = r.sys.hp > 0, hurt = r.sys.hp < r.sys.max * 0.6;
        const on = ok ? (hurt ? `rgba(255,170,40,${0.6 + 0.4 * Math.sin(t * 6)})` : '#60e070') : (Math.sin(t * 9) > 0 ? '#ff3a2a' : '#5a1a14');
        c.fillStyle = '#1a1816'; c.fillRect(px + (dy ? k * 11 : 0) - 1, py + (dy ? 0 : k * 11) - 1, 8, 8);
        c.fillStyle = on; c.fillRect(px + (dy ? k * 11 : 0), py + (dy ? 0 : k * 11), 6, 6);
      });
      const thr = moving ? 0.6 + 0.3 * Math.sin(t * 2.1) : 0.08;
      const n = engines.length;
      c.fillStyle = '#1a1816'; if (dy) c.fillRect(px + n * 11 + 4, py, 40, 6); else c.fillRect(px, py + n * 11 + 4, 6, 40);
      c.fillStyle = '#f4a340'; if (dy) c.fillRect(px + n * 11 + 5, py + 1, 38 * thr, 4); else c.fillRect(px + 1, py + n * 11 + 5, 4, 38 * thr);
    }
    c.restore();
  }
  const G0 = (g, x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H ? -1 : g.grid.room[idx(x, y)]);

  /** The raised rooms (up a few steps): the Urchid's observatory lounge and the bridge. */
  function raisedRoom(g, a) {
    if (!a) return null;
    const ri = g.grid.room[idx(Math.floor(a.x / TILE), Math.floor(a.y / TILE))];
    const r = g.rooms[ri];
    return r && r.owner === 'us' && (r.type === 'lounge' || r.type === 'bridge') ? r : null;
  }
  function circlePoly(e, R) { const out = []; for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2; out.push(e.x + Math.cos(a) * R, e.y + Math.sin(a) * R); } return out; }

  function visibleRooms(g, me) {
    const vis = new Set();
    // the scientist's security cameras: every one of our rooms (and at level 3, theirs too)
    const cam = g.ship.lab?.cameras || 0;
    if (cam) g.rooms.forEach((r, k) => { if (!r.gone && (r.owner === 'us' || cam >= 3)) vis.add(k); });
    // from up there you can see every room within reach
    if (raisedRoom(g, me)) g.rooms.forEach((r, k) => { if (!r.gone && Math.hypot((r.x0 + rw(r) / 2) * TILE - me.x, (r.y0 + rh(r) / 2) * TILE - me.y) < 26 * TILE) vis.add(k); });
    for (const c of g.crew) if (c.alive) { const ri = g.grid.room[idx(Math.floor(c.x / TILE), Math.floor(c.y / TILE))]; if (ri >= 0) vis.add(ri); }
    for (const m of g.mobs) if (m.alive && m.team === 'crew') { const ri = g.grid.room[idx(Math.floor(m.x / TILE), Math.floor(m.y / TILE))]; if (ri >= 0) vis.add(ri); }
    if (me?.cls === 'urchid' && me.ghost) { /* ghost mode sees what they see: already covered */ }
    return vis;
  }

  // the other leaf of a double door (cached per door list)
  let pairCache = null, pairDoors = null;
  function pairOf(g, di) {
    if (pairDoors !== g.doors || !pairCache) {
      pairDoors = g.doors; pairCache = new Map(); const byPair = new Map();
      g.doors.forEach((d, k) => { if (d.pair == null) return; if (byPair.has(d.pair)) { const j = byPair.get(d.pair); pairCache.set(k, g.doors[j]); pairCache.set(j, d); } else byPair.set(d.pair, k); });
    }
    return pairCache.get(di);
  }

  function drawDoor(c, g, di, px, py) {
    const d = g.doors[di];
    c.fillStyle = '#3a3632'; c.fillRect(px, py, TILE, TILE);
    if (!d) return;
    const open = d.open;
    const col = d.sealed ? '#b03a2a' : d.reinforced > 0 ? '#5a6ad0' : d.hold === 'closed' ? '#a08030' : d.hold === 'open' && !d.blast ? '#5a8a5a' : d.blast ? '#6a6458' : '#7a8088';
    c.fillStyle = col;
    if (d.armored) { // a vault door: thick steel, rivets, a wheel. C4 only.
      c.fillStyle = '#4a4e56'; c.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      c.fillStyle = '#7a808a'; for (const [x, y] of [[5, 5], [TILE - 7, 5], [5, TILE - 7], [TILE - 7, TILE - 7]]) c.fillRect(px + x, py + y, 3, 3);
      c.strokeStyle = '#c0c4cc'; c.lineWidth = 2; c.beginPath(); c.arc(px + TILE / 2, py + TILE / 2, 7, 0, 7); c.stroke();
      for (let k = 0; k < 3; k++) { const a = k * 2.1; c.beginPath(); c.moveTo(px + TILE / 2, py + TILE / 2); c.lineTo(px + TILE / 2 + Math.cos(a) * 7, py + TILE / 2 + Math.sin(a) * 7); c.stroke(); }
      return;
    }
    if (d.blast) {
      // heavy blast door: slides into the wall, hazard stripes on the leading edge
      const len = (1 - open) * TILE;
      if (d.orient === 'v') { c.fillRect(px + 6, py, 20, len); if (len > 3) { c.fillStyle = '#e0b020'; for (let k = 0; k < 3; k++) c.fillRect(px + 6 + k * 7, py + Math.max(0, len - 5), 4, 5); } }
      else { c.fillRect(px, py + 6, len, 20); if (len > 3) { c.fillStyle = '#e0b020'; for (let k = 0; k < 3; k++) c.fillRect(px + Math.max(0, len - 5), py + 6 + k * 7, 5, 4); } }
      c.strokeStyle = '#2a2622'; c.lineWidth = 2; c.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
    } else if (d.pair != null && pairOf(g, di)) {
      // one leaf of a double door: it parts from its partner in the middle and slides into the wall
      const o = pairOf(g, di), len = Math.max(0, (1 - open) * TILE);
      if (d.orient === 'v') { const away = o.y > d.y; c.fillRect(px + 8, away ? py : py + TILE - len, 16, len); if (len > 2) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(px + 8, away ? py + len - 2 : py + TILE - len, 16, 2); } }
      else { const away = o.x > d.x; c.fillRect(away ? px : px + TILE - len, py + 8, len, 16); if (len > 2) { c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(away ? px + len - 2 : px + TILE - len, py + 8, 2, 16); } }
    } else {
      const gap = open * (TILE / 2 - 2);
      if (d.orient === 'v') { c.fillRect(px + 8, py, 16, TILE / 2 - gap); c.fillRect(px + 8, py + TILE / 2 + gap, 16, TILE / 2 - gap); }
      else { c.fillRect(px, py + 8, TILE / 2 - gap, 16); c.fillRect(px + TILE / 2 + gap, py + 8, TILE / 2 - gap, 16); }
    }
    if (d.sealed) { c.fillStyle = '#ffd040'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('⛔', px + TILE / 2, py + TILE / 2); }
    if (d.hp < d.maxHp) { dmgCracks(c, px, py, d.hp / d.maxHp); bar(c, px + 2, py - 5, TILE - 4, 3, d.hp / d.maxHp, '#e0533a'); }
  }

  function dmgCracks(c, px, py, f) {
    if (f >= 0.95) return;
    c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1.2;
    const n = Math.ceil((1 - f) * 5);
    c.beginPath();
    for (let k = 0; k < n; k++) { const sx = px + ((k * 11 + px) % 28) + 2, sy = py + ((k * 7 + py) % 28) + 2; c.moveTo(sx, sy); c.lineTo(sx + 6, sy + 4); c.lineTo(sx + 4, sy + 9); }
    c.stroke();
  }

  /** The hose reel on a room's wall: a red drum, coiled (or empty: someone's using it). */
  function drawHoseReel(c, h, out, t, near) {
    c.save(); c.translate(h.x, h.y);
    if (h.side) c.rotate(h.side > 0 ? -Math.PI / 2 : Math.PI / 2);
    c.fillStyle = '#3a3a40'; c.fillRect(-13, -7, 26, 5);                     // the wall bracket
    c.fillStyle = '#b02020'; c.beginPath(); c.arc(0, 4, 11, 0, 7); c.fill();
    c.strokeStyle = '#601010'; c.lineWidth = 1.5; c.stroke();
    if (!out) { c.strokeStyle = '#e04040'; c.lineWidth = 2.5; for (const r of [8, 5]) { c.beginPath(); c.arc(0, 4, r, 0, 7); c.stroke(); }
      c.fillStyle = '#d8b040'; c.fillRect(7, 8, 4, 9); c.fillStyle = '#a08020'; c.fillRect(6, 16, 6, 3); }   // the brass nozzle hanging off it
    else { c.fillStyle = '#501010'; c.beginPath(); c.arc(0, 4, 4, 0, 7); c.fill(); }
    c.fillStyle = '#e8e0d0'; c.beginPath(); c.arc(0, 4, 2, 0, 7); c.fill();
    if (near && !out) { c.strokeStyle = `rgba(128,200,255,${0.5 + 0.4 * Math.sin(t * 6)})`; c.lineWidth = 2; c.beginPath(); c.arc(0, 4, 16, 0, 7); c.stroke(); }
    c.restore();
  }
  /** A hose being dragged from its reel to whoever has it: a sagging red line. */
  function drawHoseLine(c, h, a, t) {
    const hx = a.x + Math.cos(a.facing || 0) * 10, hy = a.y + Math.sin(a.facing || 0) * 10;
    const mx = (h.x + hx) / 2, my = (h.y + hy) / 2 + 24 + Math.sin(t * 3 + a.id) * 3;
    c.save(); c.lineCap = 'round';
    c.strokeStyle = '#4a0c0c'; c.lineWidth = 6; c.beginPath(); c.moveTo(h.x, h.y + 4); c.quadraticCurveTo(mx, my, hx, hy); c.stroke();
    c.strokeStyle = '#c42828'; c.lineWidth = 4; c.stroke();
    c.strokeStyle = 'rgba(255,160,160,.4)'; c.lineWidth = 1; c.stroke();
    c.restore();
  }
  /** The jet of water out of a fire hose, fanning out, with spray where it lands. */
  function drawStream(c, a, t) {
    const ang = a.hoseA, R = a.hoseR || 120;
    const x0 = a.x + Math.cos(ang) * 14, y0 = a.y + Math.sin(ang) * 14;
    const x1 = a.x + Math.cos(ang) * R, y1 = a.y + Math.sin(ang) * R;
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    c.save(); c.lineCap = 'round';
    for (const [w, col] of [[10, 'rgba(150,200,255,.22)'], [6, 'rgba(190,225,255,.5)'], [2.5, 'rgba(240,250,255,.9)']]) {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0);
      for (let k = 1; k <= 6; k++) { const f = k / 6, wob = Math.sin(t * 30 + k * 1.7 + a.id) * f * 4; c.lineTo(x0 + (x1 - x0) * f + nx * wob, y0 + (y1 - y0) * f + ny * wob); }
      c.stroke();
    }
    c.restore();
    if (Math.random() < 0.8) for (let k = 0; k < 2; k++) { const s = (Math.random() - 0.5) * 1.2; parts.push(p(x1, y1, Math.cos(ang + Math.PI + s) * (60 + Math.random() * 120), Math.sin(ang + Math.PI + s) * (60 + Math.random() * 120), 0.35, Math.random() < .5 ? '#d8ecff' : '#a8d0ff', 2.5 + Math.random() * 2)); }
  }

  function drawObj(c, o, g) {
    switch (o.kind) {
      case 'chest': { // our chests (a personal one has its owner's name on it; the vault's are gold), and theirs
        const n = (o.locker != null || o.vault != null) ? chestItems(g, o).length : (o.items?.length || 0);
        c.fillStyle = o.owner === 'them' ? '#4a2a22' : o.vault != null ? '#5a4a1c' : '#3a2c1e'; c.fillRect(o.x - 11, o.y - 7, 22, 14);
        c.fillStyle = o.owner === 'them' ? '#7a3a2a' : o.vault != null ? '#c8a040' : '#7a5a34'; c.fillRect(o.x - 11, o.y - 9, 22, 5);
        c.fillStyle = '#d8c070'; c.fillRect(o.x - 2, o.y - 4, 4, 4);
        if (n) { c.fillStyle = '#ffe080'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.fillText(String(n), o.x + 12, o.y - 8); c.textAlign = 'left'; }
        if (o.locker != null && o.who) { c.fillStyle = 'rgba(230,220,200,.7)'; c.font = '7px system-ui'; c.textAlign = 'center'; c.fillText(o.who, o.x, o.y + 14); c.textAlign = 'left'; }
        break;
      }
      case 'catapult': { // Angie's crew catapult: a timber frame, a throwing arm with a bucket seat, a winch winding it back
        const k = (g.ship.catapults || []).find((q) => q.sx === o.sx && q.sy === o.sy), wind = k?.cd > 0 ? Math.min(1, k.cd / 12) : 0;
        c.fillStyle = '#5a3e24'; c.fillRect(o.x - 18, o.y + 4, 36, 7); c.fillRect(o.x - 14, o.y - 6, 5, 14); c.fillRect(o.x + 9, o.y - 6, 5, 14);
        c.fillStyle = '#3a2814'; c.beginPath(); c.arc(o.x - 13, o.y + 12, 4, 0, 7); c.arc(o.x + 13, o.y + 12, 4, 0, 7); c.fill();
        const a = -0.5 - (1 - wind) * 0.9;   // (cocked right back when it's ready)
        c.save(); c.translate(o.x, o.y - 2); c.rotate(a);
        c.fillStyle = '#7a5630'; c.fillRect(-2, -26, 4, 30);
        c.fillStyle = '#4a3420'; c.beginPath(); c.ellipse(0, -27, 7, 4, 0, 0, 7); c.fill();
        c.restore();
        c.strokeStyle = '#c8b080'; c.lineWidth = 1; c.beginPath(); c.moveTo(o.x - 11, o.y - 4); c.lineTo(o.x + Math.sin(-a) * 10, o.y - 2 - Math.cos(a) * 10); c.stroke();
        if (!wind && Math.sin(t * 3 + o.id) > 0) { c.fillStyle = '#ffe080'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText('READY', o.x, o.y - 30); c.textAlign = 'left'; }
        else if (wind) { c.fillStyle = '#c8a070'; c.font = '10px system-ui'; c.textAlign = 'center'; c.fillText(`${Math.ceil(k.cd)}s`, o.x, o.y - 30); c.textAlign = 'left'; }
        break;
      }
      case 'telepad': { // a teleport pad: a glowing ring on the floor, a swirl spinning in it
        const pulse = 0.6 + 0.4 * Math.sin(t * 3 + o.id);
        c.fillStyle = '#20283a'; c.beginPath(); c.ellipse(o.x, o.y, 15, 10, 0, 0, 7); c.fill();
        c.strokeStyle = `rgba(120,200,255,${0.5 + 0.4 * pulse})`; c.lineWidth = 2.5; c.beginPath(); c.ellipse(o.x, o.y, 15, 10, 0, 0, 7); c.stroke();
        c.strokeStyle = 'rgba(200,240,255,.8)'; c.lineWidth = 1.5; for (let k = 0; k < 3; k++) { const a0 = t * 4 + k * 2.1; c.beginPath(); c.ellipse(o.x, o.y, 9, 6, 0, a0, a0 + 1.2); c.stroke(); }
        light(o.x, o.y, 60, 0.5 * pulse, '120,200,255', 0.05);
        break;
      }
      case 'corewreck': { // a breached reactor, overloading: the faster it flashes, the less time is left
        const es = (g.enemyShips || []).find((s) => s.id === o.esId);
        const left = es?.coreT ?? 0, frac = es?.coreMax ? Math.max(0, left / es.coreMax) : 0;
        const rate = 4 + (1 - frac) * 26, on = Math.sin(t * rate) > 0;
        const R = 54;
        light(o.x, o.y, 220 + (1 - frac) * 260, 0.9, '255,80,40', 0.05);
        c.fillStyle = '#2e3036'; c.beginPath(); c.arc(o.x, o.y, R, 0, 7); c.fill();
        c.strokeStyle = '#16171a'; c.lineWidth = 4; c.stroke();
        for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.3; c.strokeStyle = '#111'; c.lineWidth = 2; c.beginPath(); c.moveTo(o.x + Math.cos(a) * R * 0.3, o.y + Math.sin(a) * R * 0.3); c.lineTo(o.x + Math.cos(a + 0.3) * R, o.y + Math.sin(a + 0.3) * R); c.stroke(); }   // (cracks)
        const cg = c.createRadialGradient(o.x, o.y, 2, o.x, o.y, R * 0.6); cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.35, on ? '#ffd040' : '#ff6020'); cg.addColorStop(1, 'rgba(160,20,10,0)');
        c.fillStyle = cg; c.beginPath(); c.arc(o.x, o.y, R * (0.55 + 0.1 * Math.sin(t * rate)), 0, 7); c.fill();
        if (Math.random() < 0.4) parts.push(p(o.x, o.y, (Math.random() - .5) * 260, (Math.random() - .5) * 260, 0.35, Math.random() < .5 ? '#ffe080' : '#ff6030', 2));
        c.fillStyle = on ? '#fff' : '#ff9070'; c.font = 'bold 22px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`☢ ${Math.ceil(left)}`, o.x, o.y - R - 18); c.textAlign = 'left';
        break;
      }
      case 'chunk': { // a piece of a ship that just blew up, tumbling through the air
        const k = Math.min(1, o.t / o.dur), lift = Math.sin(k * Math.PI) * 90;
        c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(o.x, o.y + 4, o.size * 0.6, o.size * 0.3, 0, 0, 7); c.fill();
        c.save(); c.translate(o.x, o.y - lift); c.rotate(o.spin * o.t); drawChunk(c, o.size, o.id);
        c.restore();
        if (Math.random() < 0.5) parts.push({ smoke: true, x: o.x, y: o.y - lift, vx: 0, vy: -10, life: 0.6, max: 0.6, color: 'rgba(70,60,55,.6)', size: 3 + o.size * 0.15 });
        break;
      }
      case 'milk': { // spilt milkshake: a creamy puddle with a pink swirl, shrinking as it dries
        const k = Math.max(0, 1 - o.t / o.life), r = o.r * (0.35 + 0.65 * k);
        c.save(); c.globalAlpha = 0.5 + 0.4 * k;
        c.fillStyle = '#f6ece4'; c.beginPath();
        const pts = []; for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, v = 0.82 + 0.18 * Math.sin(i * 2.1 + o.seed); pts.push([o.x + Math.cos(a) * r * v, o.y + Math.sin(a) * r * v * 0.85]); }
        const mid = (i) => { const A = pts[i % 9], B = pts[(i + 1) % 9]; return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; };
        c.moveTo(...mid(8)); for (let i = 0; i < 9; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], ...mid(i));
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(244,184,200,.6)'; c.beginPath(); c.ellipse(o.x - r * 0.2, o.y - r * 0.05, r * 0.45, r * 0.26, o.seed, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.ellipse(o.x + r * 0.25, o.y - r * 0.25, r * 0.18, r * 0.09, 0.4, 0, 7); c.fill();
        c.restore(); break;
      }
      case 'mess': { c.fillStyle = o.sub === 'gore' ? 'rgba(110,20,20,.55)' : o.sub === 'ash' ? 'rgba(40,36,34,.7)' : 'rgba(110,80,45,.75)'; for (let k = 0; k < o.amt; k++) { c.beginPath(); c.arc(o.x + Math.sin(k * 2.3 + o.id) * 9, o.y + Math.cos(k * 1.7 + o.id) * 7, 6 + (k % 3), 0, 7); c.fill(); } break; }
      case 'vent': c.fillStyle = o.broken ? '#3a2020' : '#2a3a32'; c.fillRect(o.x - 9, o.y - 7, 18, 14); c.strokeStyle = '#5a7a6a'; c.lineWidth = 1; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(o.x + k * 3.5, o.y - 6); c.lineTo(o.x + k * 3.5, o.y + 6); c.stroke(); } break;
      case 'turret': { // a proper sentry gun: tripod legs, armoured head, twin barrels, ammo box
        c.save(); c.translate(o.x, o.y);
        c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(2, 4, 15, 10, 0, 0, 7); c.fill();
        c.strokeStyle = '#3a342c'; c.lineWidth = 3.5; c.lineCap = 'round';
        for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 14, Math.sin(a) * 14); c.stroke(); c.fillStyle = '#2a2620'; c.beginPath(); c.arc(Math.cos(a) * 14, Math.sin(a) * 14, 2.5, 0, 7); c.fill(); }
        c.rotate(o.a || 0);
        const kick = o.atkT > 0.3 ? 0 : -2;   // the barrels jump back as it fires
        c.fillStyle = '#2a2a2e'; c.fillRect(4 + kick, -5, 15, 3.2); c.fillRect(4 + kick, 1.8, 15, 3.2);
        c.fillStyle = '#ffd070'; if (o.atkT > 0.35) { c.beginPath(); c.arc(20 + kick, 0, 3, 0, 7); c.fill(); }
        c.fillStyle = '#8a6a30'; roundRect(c, -9, -8, 15, 16, 3); c.fill();
        c.fillStyle = '#f0a030'; c.fillRect(-9, -8, 15, 3);
        c.fillStyle = '#5a6a3a'; c.fillRect(-8, 6, 7, 5);   // ammo box
        c.fillStyle = '#ff3020'; c.beginPath(); c.arc(-3, 0, 2, 0, 7); c.fill();   // the eye
        c.restore();
        if (o.hp < o.maxHp) bar(c, o.x - 12, o.y - 18, 24, 3, o.hp / o.maxHp, '#f0a030');
        break;
      }
      case 'scarecrow': { // a straw man on a pole, crows circling over its head
        c.save(); c.translate(o.x, o.y);
        c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(2, 10, 12, 5, 0, 0, 7); c.fill();
        c.strokeStyle = '#6a4a28'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 12); c.lineTo(0, -16); c.moveTo(-14, -6); c.lineTo(14, -6); c.stroke();
        c.fillStyle = '#4a6aa0'; c.fillRect(-7, -9, 14, 14);                         // shirt
        c.fillStyle = '#e0c060'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 14, -8); c.lineTo(s * 19, -4); c.lineTo(s * 14, -3); c.fill(); }   // straw hands
        c.fillStyle = '#e8d8a0'; c.beginPath(); c.arc(0, -15, 6, 0, 7); c.fill();  // sack head
        c.fillStyle = '#c8a040'; c.beginPath(); c.ellipse(0, -19, 10, 3, 0, 0, 7); c.fill(); c.fillRect(-4, -25, 8, 6); // hat
        c.fillStyle = '#222'; c.fillRect(-3, -16, 2, 2); c.fillRect(1, -16, 2, 2);
        for (let k = 0; k < 2 + Math.floor((o.lvl || 0) / 3); k++) { const a = t * 2.2 + k * 2.1; drawCrowShape(c, Math.cos(a) * 16, -30 + Math.sin(a) * 5, a + Math.PI / 2, 0.7); }
        c.restore();
        break;
      }
      case 'trap': c.strokeStyle = o.armT > 0 ? '#666' : '#60d0ff'; c.lineWidth = 2; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * 7; c.lineTo(o.x + Math.cos(a) * 9, o.y + Math.sin(a) * 9); } c.closePath(); c.stroke(); if (o.armT <= 0 && Math.sin(t * 10 + o.id) > .6) { c.fillStyle = '#80e0ff'; c.fillRect(o.x - 1, o.y - 1, 3, 3); } break;
      case 'mine': {
        if (o.sub === 'c4') { // a brick of C4 with a burning fuse and a countdown
          c.fillStyle = '#d8c898'; c.fillRect(o.x - 9, o.y - 6, 18, 12); c.strokeStyle = '#6a5a3a'; c.lineWidth = 1; c.strokeRect(o.x - 9, o.y - 6, 18, 12);
          c.fillStyle = '#202020'; c.fillRect(o.x - 9, o.y - 1, 18, 2);
          const fl = Math.max(0, o.t / 4) * 12;
          c.strokeStyle = '#3a3020'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(o.x + 9, o.y - 4); c.quadraticCurveTo(o.x + 12 + fl * 0.4, o.y - 10, o.x + 9 + fl, o.y - 12); c.stroke();
          c.fillStyle = Math.sin(t * 40) > 0 ? '#ffe060' : '#ff6020'; c.beginPath(); c.arc(o.x + 9 + fl, o.y - 12, 2.5 + Math.random() * 1.5, 0, 7); c.fill();
          c.fillStyle = '#fff'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText(Math.ceil(Math.max(0, o.t)), o.x, o.y - 16);
          break;
        }
        c.fillStyle = o.sub === 'remote' ? '#3a4a3a' : o.sub === 'timed' ? '#4a3a2a' : '#333'; c.beginPath(); c.arc(o.x, o.y, 6.5, 0, 7); c.fill();
        c.strokeStyle = '#111'; c.lineWidth = 1; c.stroke();
        c.fillStyle = Math.sin(t * (o.sub === 'timed' ? 20 : o.sub === 'remote' ? 3 : 8)) > 0 ? (o.sub === 'remote' ? '#40ff60' : '#ff3030') : '#401010'; c.beginPath(); c.arc(o.x, o.y, 2, 0, 7); c.fill();
        if (o.sub === 'timed') { c.fillStyle = '#ffb0a0'; c.font = '9px system-ui'; c.textAlign = 'center'; c.fillText(Math.ceil(Math.max(0, o.t)), o.x, o.y - 10); }
        break;
      }
      case 'tank': { // 013's tiny remote tank: treads, turret, a little antenna
        c.save(); c.translate(o.x, o.y);
        c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(-12, -8, 26, 20);
        c.fillStyle = '#3a4030'; c.fillRect(-13, -11, 26, 6); c.fillRect(-13, 5, 26, 6);
        c.fillStyle = '#5a6a40'; c.fillRect(-11, -6, 22, 12);
        c.rotate(o.a || 0); c.fillStyle = '#4a5a34'; c.beginPath(); c.arc(0, 0, 6, 0, 7); c.fill(); c.fillStyle = '#2a2a24'; c.fillRect(4, -1.5, 13, 3);
        c.restore();
        c.strokeStyle = '#999'; c.lineWidth = 1; c.beginPath(); c.moveTo(o.x - 6, o.y - 6); c.lineTo(o.x - 10, o.y - 18); c.stroke();
        c.fillStyle = Math.sin(t * 8) > 0 ? '#ff4040' : '#601010'; c.beginPath(); c.arc(o.x - 10, o.y - 18, 2, 0, 7); c.fill();
        bar(c, o.x - 12, o.y - 24, 24, 3, o.hp / (120 + 20 * 6), '#90c060');
        break;
      }
      case 'iceslide': { // a kicked ice block skidding along, frost spraying off it
        c.save(); c.translate(o.x, o.y);
        c.fillStyle = '#bfefff'; c.fillRect(-15, -15, 30, 30);
        c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(-11, -11, 10, 5);
        c.strokeStyle = '#7ac8e8'; c.lineWidth = 2; c.strokeRect(-15, -15, 30, 30);
        c.restore();
        if (Math.random() < 0.6) parts.push(p(o.x - Math.sign(o.vx || 0) * 16 + (Math.random() - .5) * 20, o.y - Math.sign(o.vy || 0) * 16 + (Math.random() - .5) * 20, -(o.vx || 0) * 0.2, -(o.vy || 0) * 0.2, 0.4, '#e0f8ff', 2.5));
        break;
      }
      case 'wallbones': { // what's left of a vaelift who came back inside a wall: the bits that stuck out
        c.save(); c.translate(o.x, o.y); c.rotate(o.a || 0);
        c.fillStyle = '#e8e0cc'; c.strokeStyle = '#8a8070'; c.lineWidth = 1;
        const parts = o.parts || [];
        if (parts.includes('head')) { c.beginPath(); c.arc(11, 0, 6, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#222'; c.fillRect(12, -3, 2, 2); c.fillRect(12, 1, 2, 2); c.fillStyle = '#e8e0cc'; }
        if (parts.includes('hands')) for (const s of [-1, 1]) { c.fillRect(-2, s * 10 - 1.5, 9, 3); c.beginPath(); c.arc(8, s * 10, 3, 0, 7); c.fill(); }
        if (parts.includes('feet')) for (const s of [-1, 1]) { c.fillRect(-14, s * 4 - 1.5, 8, 3); c.fillRect(-16, s * 4 - 2, 3, 5); }
        if (parts.includes('body') || !parts.length) { c.fillRect(-6, -1.5, 14, 3); for (let k = 0; k < 3; k++) c.fillRect(-4 + k * 4, -6, 1.5, 12); }
        c.restore();
        // and the vest's tails, flapping out of the wall
        if (parts.includes('feet') || parts.includes('body')) { c.strokeStyle = '#141018'; c.lineWidth = 3; c.beginPath(); c.moveTo(o.x - 10 * Math.cos(o.a), o.y - 10 * Math.sin(o.a)); c.lineTo(o.x - 22 * Math.cos(o.a) + Math.sin(t * 3) * 3, o.y - 22 * Math.sin(o.a)); c.stroke(); }
        break;
      }
      case 'palm': { // a palm tree: trunk, coconuts, fronds swaying
        c.save(); c.translate(o.x, o.y); c.scale(o.s || 1, o.s || 1);
        c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(10, 6, 24, 9, 0.3, 0, 7); c.fill();
        c.fillStyle = '#8a6a40'; for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(-k * 2, -k * 6, 4, 3.5, 0, 0, 7); c.fill(); }
        c.fillStyle = '#5a3a1a'; for (const [x, y] of [[-3, -24], [2, -23], [-1, -27]]) { c.beginPath(); c.arc(x, y, 2.5, 0, 7); c.fill(); }
        c.fillStyle = '#3a9a40';
        for (let k = 0; k < 6; k++) { const a = (o.a || 0) + k * 1.05 + Math.sin(t * 1.3 + k) * 0.06; c.save(); c.translate(-2, -25); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(12, -6, 24, 2); c.quadraticCurveTo(12, 2, 0, 0); c.fill(); c.restore(); }
        c.restore();
        break;
      }
      case 'hut': { // a beach hut with a straw roof (the island makes everything for you)
        c.save(); c.translate(o.x, o.y);
        c.fillStyle = '#a07a4a'; c.fillRect(-18, -10, 36, 22);
        c.fillStyle = '#d8b860'; c.beginPath(); c.moveTo(-24, -8); c.lineTo(0, -26); c.lineTo(24, -8); c.closePath(); c.fill();
        c.fillStyle = '#5a3a1a'; c.fillRect(-5, 0, 10, 12);
        c.restore();
        break;
      }
      case 'tnt': c.fillStyle = '#c02020'; for (let k = -1; k <= 1; k++) c.fillRect(o.x + k * 5 - 2, o.y - 8, 4, 16); c.fillStyle = '#fff'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText(Math.ceil(o.t), o.x, o.y - 14); break;
      case 'cloud': { const col = o.sub === 'poison' ? '160,80,230' : o.sub === 'acid' ? '190,240,60' : o.sub === 'buff' ? '255,210,80' : '180,180,180'; for (let k = 0; k < 5; k++) { c.fillStyle = `rgba(${col},${0.12 * Math.min(1, o.t)})`; c.beginPath(); c.arc(o.x + Math.sin(t + k * 1.3) * 20, o.y + Math.cos(t * 0.8 + k) * 16, o.r * 0.6, 0, 7); c.fill(); } break; }
      case 'crate':
        if (o.gold) { // a chest of gold bars: lid propped open, the bars stacked inside, glinting
          c.fillStyle = '#6a3a1a'; c.fillRect(o.x - 15, o.y - 6, 30, 16);
          c.fillStyle = '#4a2810'; c.fillRect(o.x - 15, o.y - 16, 30, 8);
          for (let k = 0; k < Math.min(6, o.bars || 6); k++) { const bx = o.x - 12 + (k % 3) * 8, by = o.y - 7 - Math.floor(k / 3) * 4; c.fillStyle = '#e8b830'; c.fillRect(bx, by, 7, 4); c.fillStyle = '#fff0a0'; c.fillRect(bx + 1, by, 5, 1); }
          c.fillStyle = '#c8962a'; c.fillRect(o.x - 15, o.y - 1, 30, 2); c.fillRect(o.x - 2, o.y - 3, 4, 5);
          if (Math.sin(t * 4 + o.x) > 0.5) { c.fillStyle = '#ffffff'; c.fillRect(o.x - 4 + Math.sin(t) * 8, o.y - 12, 2, 2); }
          light(o.x, o.y, 70, 0.5, '255,210,80', 0.02);
        } else if (o.island || o.heavy) { // a treasure chest (island) or a heavy strongbox (their vault)
          c.fillStyle = o.island ? '#8a5a2a' : '#5a5a60'; c.fillRect(o.x - 12, o.y - 8, 24, 16);
          c.fillStyle = o.island ? '#a06a30' : '#6a6a72'; c.fillRect(o.x - 12, o.y - 10, 24, 6);
          c.fillStyle = '#e0b030'; c.fillRect(o.x - 12, o.y - 4, 24, 2); c.fillRect(o.x - 2, o.y - 6, 4, 6);
          if (Math.sin(t * 3 + o.x) > 0.6) { c.fillStyle = '#fff6a0'; c.fillRect(o.x + 6, o.y - 12, 2, 2); }
        } else { c.fillStyle = '#9a7a3a'; c.fillRect(o.x - 10, o.y - 8, 20, 16); c.strokeStyle = '#5a4020'; c.lineWidth = 1.5; c.strokeRect(o.x - 10, o.y - 8, 20, 16); c.beginPath(); c.moveTo(o.x - 10, o.y - 8); c.lineTo(o.x + 10, o.y + 8); c.stroke(); }
        if (Math.sin(t * 4) > 0) { c.fillStyle = '#f4c542'; c.font = '9px system-ui'; c.textAlign = 'center'; c.fillText('E', o.x, o.y - 14); }
        break;
      case 'leak': { // a burst pipe: water spraying out in a fan, a puddle spreading, the patch-up progress
        c.fillStyle = 'rgba(80,160,220,.35)'; c.beginPath(); c.ellipse(o.x, o.y + 6, 22 + Math.min(14, (o.t || 0) * 0.6), 10, 0, 0, 7); c.fill();
        c.fillStyle = '#6a7078'; c.fillRect(o.x - 10, o.y - 4, 20, 6);
        for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + Math.sin(t * 9 + k * 1.7) * 0.9, l = 10 + ((t * 60 + k * 9) % 18); c.strokeStyle = `rgba(170,220,255,${0.9 - l / 30})`; c.lineWidth = 2; c.beginPath(); c.moveTo(o.x, o.y - 2); c.lineTo(o.x + Math.cos(a) * l, o.y - 2 + Math.sin(a) * l); c.stroke(); }
        if (o.fix > 0) bar(c, o.x - 14, o.y + 12, 28, 3, o.fix, '#7cc46a');
        if (Math.sin(t * 5) > 0) { c.fillStyle = '#a0e0ff'; c.font = 'bold 9px system-ui'; c.textAlign = 'center'; c.fillText('LEAK · hold E', o.x, o.y - 18); }
        break;
      }
      case 'partyfood': { // a plate of party food
        const F = { cake: '🎂', cocoa: '☕', soda: '🥤', rolls: '🥖', yams: '🍠' }[o.sub] || '🍰';
        c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(o.x, o.y + 7, 13, 5, 0, 0, 7); c.fill();
        c.fillStyle = '#f4f0e8'; c.beginPath(); c.ellipse(o.x, o.y + 4, 13, 6, 0, 0, 7); c.fill();
        c.font = '18px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(F, o.x, o.y - 2 + Math.sin(t * 3 + o.id) * 1.5);
        break;
      }
      case 'scrawl': { // words gouged into the tunnel wall outside the hull
        c.save(); c.translate(o.x, o.y); c.rotate(o.a || 0);
        c.font = 'bold 15px "Segoe Print", "Comic Sans MS", cursive'; c.textAlign = 'center'; c.textBaseline = 'middle';
        const words = o.text.split(' '), lines = []; let ln = '';
        for (const w of words) { if ((ln + ' ' + w).length > 34) { lines.push(ln); ln = w; } else ln = ln ? ln + ' ' + w : w; }
        if (ln) lines.push(ln);
        lines.forEach((l, k) => {
          const y = (k - (lines.length - 1) / 2) * 19;
          c.fillStyle = 'rgba(0,0,0,.55)'; c.fillText(l, 1.5, y + 1.5);                         // the gouge's shadow
          c.fillStyle = 'rgba(232,214,180,.85)'; c.fillText(l, 0, y);                         // the scratched-out rock
          c.strokeStyle = 'rgba(90,60,40,.5)'; c.lineWidth = 0.6; c.strokeText(l, 0, y);
        });
        c.restore();
        break;
      }
      case 'skeleton': c.save(); c.translate(o.x, o.y); c.rotate(o.a); c.fillStyle = '#ddd5c0'; c.beginPath(); c.arc(0, -8, 6, 0, 7); c.fill(); c.fillRect(-1.5, -2, 3, 14); for (let k = 0; k < 3; k++) c.fillRect(-6, 1 + k * 4, 12, 1.5); c.fillStyle = '#222'; c.fillRect(-3, -10, 2, 2); c.fillRect(1, -10, 2, 2); c.restore(); break;
      case 'journal': c.fillStyle = '#7a3a2a'; c.fillRect(o.x - 7, o.y - 9, 14, 18); c.fillStyle = '#f0e0c0'; c.fillRect(o.x - 5, o.y - 7, 10, 2); if (!o.read && Math.sin(t * 4) > 0) { c.strokeStyle = '#f4c542'; c.lineWidth = 2; c.beginPath(); c.arc(o.x, o.y, 16, 0, 7); c.stroke(); } break;
    }
  }

  /** A jagged bit of hull plating: grey, a rusty edge, a couple of rivets. */
  function drawChunk(c, s, seed) {
    c.fillStyle = '#7a7e86'; c.strokeStyle = '#a0583a'; c.lineWidth = 1.5;
    c.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, v = 0.55 + 0.45 * Math.abs(Math.sin(seed * 3.7 + k * 1.9)); c.lineTo(Math.cos(a) * s * v, Math.sin(a) * s * v); } c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#c8ccd4'; for (const [x, y] of [[-0.3, -0.2], [0.25, 0.15]]) { c.beginPath(); c.arc(x * s, y * s, 1.6, 0, 7); c.fill(); }
  }
/** A colour for anything with a rarity (legendary cycles the rainbow, mythic pulses orange-red). */
  const rarCol = (it, tt) => { const R = rarityOf(it); return R.color === 'rainbow' ? `hsl(${(tt * 120) % 360},90%,60%)` : R.color === 'mythic' ? `rgb(255,${Math.round(70 + 70 * Math.sin(tt * 6))},20)` : R.color; };
  /** Loot on the floor: a weapon (or a mythic part) in its rarity's colour, with a beam of light up from it. */
  function drawItemIcon(c, x, y, it, tt) {
    const col = rarCol(it, tt), hi = (it.r || 0) >= 5 || it.mythic || it.kind === 'part';
    c.save(); c.globalAlpha = 0.35 + 0.2 * Math.sin(tt * 3); c.fillStyle = col; c.fillRect(x - 2, y - (hi ? 60 : 30), 4, hi ? 60 : 30); c.restore();
    c.save(); c.translate(x, y); c.rotate(Math.sin(tt * 2) * 0.3);
    if (it.kind === 'part') { c.fillStyle = col; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; c.lineTo(Math.cos(a) * 7, Math.sin(a) * 7); } c.closePath(); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.fillText(it.n, 0, 3); }
    else { c.fillStyle = '#2a2a30'; c.fillRect(-9, -2, 18, 4); c.fillStyle = col; c.fillRect(-9, -2, 12, 4); c.fillRect(3, -4, 3, 8); }
    c.restore();
    light(x, y, hi ? 70 : 40, 0.5, '255,240,200', 0.05);
  }
  function drawPickup(c, pk) {
    const bob = Math.sin(t * 4 + pk.id) * 1.5;
    const y = pk.y - pk.z + bob;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(pk.x, pk.y + 4, 6, 3, 0, 0, 7); c.fill();
    switch (pk.kind) {
      case 'item': drawItemIcon(c, pk.x, y, pk.item, t); break;
      case 'gem': drawGem(c, pk.x, y, GEMS[pk.sub] || GEMS.quartz, pk.id); break;
      case 'chunk': c.save(); c.translate(pk.x, y); c.rotate(pk.id); drawChunk(c, 11, pk.id); c.restore(); break;
      case 'ore': c.fillStyle = '#8a8a90'; c.beginPath(); c.arc(pk.x, y, 6, 0, 7); c.fill(); c.fillStyle = '#c0a060'; c.fillRect(pk.x - 2, y - 2, 3, 3); break;
      case 'food': c.fillStyle = { grub: '#e0c080', shroom: '#c06080', fish: '#80b0e0', spice: '#e04020' }[pk.sub] || '#f07070'; c.beginPath(); c.arc(pk.x, y, 5, 0, 7); c.fill(); break;
      case 'coin': c.fillStyle = '#f4c542'; c.beginPath(); c.arc(pk.x, y, 4.5, 0, 7); c.fill(); c.strokeStyle = '#a07a10'; c.lineWidth = 1; c.stroke(); break;
      case 'crop': c.fillStyle = '#e0c040'; c.beginPath(); c.arc(pk.x, y, 5, 0, 7); c.fill(); break;
      case 'gun': c.strokeStyle = ['#90a050', '#a08050', '#a0a0a0', '#708060'][pk.up || 0]; c.lineWidth = 4 + 2 * (pk.up || 0); c.beginPath(); c.moveTo(pk.x - 8 - 2 * (pk.up || 0), y); c.lineTo(pk.x + 8 + 2 * (pk.up || 0), y); c.stroke();
        if (pk.up) { c.fillStyle = '#e0e8c0'; c.font = 'bold 8px system-ui'; c.textAlign = 'center'; c.fillText(['', 'CANNON', 'MINIGUN', 'TANK'][pk.up], pk.x, y - 9); c.textAlign = 'left'; }
        break;
      case 'candy': { // a wrapped sweet, twisted at both ends (the rainbow one cycles through every colour)
        const col = pk.sub === 'rainbow' ? `hsl(${(t * 240 + pk.id * 40) % 360},90%,60%)` : (CANDY_COL[pk.sub] || '#fff');
        c.save(); c.translate(pk.x, y); c.rotate(Math.sin(t * 2 + pk.id) * 0.3);
        c.fillStyle = col;
        for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 5, 0); c.lineTo(s * 11, -5); c.lineTo(s * 11, 5); c.closePath(); c.fill(); }
        c.beginPath(); c.ellipse(0, 0, 6.5, 5, 0, 0, 7); c.fill();
        c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1; c.stroke();
        c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(-3, -3, 3, 2);
        c.restore();
        if (Math.sin(t * 5 + pk.id) > 0.7) { c.fillStyle = '#ffffff'; c.fillRect(pk.x + 7, y - 9, 2, 2); }
        break;
      }
    }
  }
  function drawMakeshiftTank(c, a, t) {
    c.save(); c.translate(a.x, a.y + 4);
    const mv = a.moving ? t * 30 : 0;
    // treads
    for (const s of [-1, 1]) {
      c.fillStyle = '#2a2622'; c.fillRect(-19, s * 13 - 4, 38, 8);
      c.fillStyle = '#5a5248'; for (let k = 0; k < 7; k++) c.fillRect(-18 + ((k * 6 + mv) % 36), s * 13 - 3, 3, 6);
    }
    // the hull: odd bits of scrap plate bolted together
    c.fillStyle = '#6a6a5a'; c.fillRect(-16, -10, 32, 20);
    c.fillStyle = '#7a5a3a'; c.fillRect(-16, -10, 12, 9); c.fillStyle = '#5a6a6a'; c.fillRect(4, 2, 12, 8);
    c.strokeStyle = '#2a2a24'; c.lineWidth = 2; c.strokeRect(-16, -10, 32, 20);
    c.fillStyle = '#c8c0a8'; for (const [x, y] of [[-13, -7], [13, -7], [-13, 7], [13, 7]]) { c.beginPath(); c.arc(x, y, 1.4, 0, 7); c.fill(); }
    // the barrel
    c.rotate(a.facing || 0); c.fillStyle = '#4a4a40'; c.fillRect(6, -3, 22, 6); c.fillStyle = '#2a2a24'; c.fillRect(26, -4, 4, 8);
    c.restore();
  }
  const CANDY_COL = { green: '#50e060', red: '#ff4040', blue: '#4080ff', white: '#f4f4ff', yellow: '#f4d030' };

  function drawProj(c, q, t) {
    switch (q.kind) {
      case 'ppk': if (q.laser) { // 013's laser: a long red beam
        c.strokeStyle = 'rgba(255,40,40,.35)'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.06, q.y - q.vy * 0.06); c.stroke();
        c.strokeStyle = '#ffd0d0'; c.lineWidth = 2; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.06, q.y - q.vy * 0.06); c.stroke(); c.lineCap = 'butt';
        break;
      } // falls through
      case 'bullet': case 'knife': {
        // glowing tracer: a soft wide streak with a hot core
        const crew = q.team === 'crew', tail = q.kind === 'knife' ? 0.02 : 0.035;
        if (q.kind !== 'knife') {
          c.strokeStyle = crew ? 'rgba(255,220,120,.28)' : 'rgba(255,90,60,.3)'; c.lineWidth = 6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * tail, q.y - q.vy * tail); c.stroke();
        }
        c.strokeStyle = crew ? (q.kind === 'knife' ? '#ddd' : '#fffbe0') : '#ffb090'; c.lineWidth = q.kind === 'ppk' ? 2.5 : 2;
        c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * tail * 0.6, q.y - q.vy * tail * 0.6); c.stroke(); c.lineCap = 'butt';
        break;
      }
      case 'coin': c.fillStyle = '#f4c542'; c.beginPath(); c.ellipse(q.x, q.y, 4, 4 * Math.abs(Math.cos(t * 20 + q.id)) + 1, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,230,120,.35)'; c.lineWidth = 3; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.025, q.y - q.vy * 0.025); c.stroke(); break;
      case 'crow': drawCrowShape(c, q.x, q.y, q.a ?? Math.atan2(q.vy, q.vx), 1); break;
      case 'scrap': c.save(); c.translate(q.x, q.y); c.rotate(t * 20 + q.id); c.fillStyle = '#b0a890'; c.fillRect(-4, -3, 8, 6); c.fillStyle = '#e0c060'; c.fillRect(-2, -1, 4, 2); c.restore(); break;
      case 'rocket': c.fillStyle = '#ddd'; c.beginPath(); c.arc(q.x, q.y, 4, 0, 7); c.fill(); parts.push(p(q.x, q.y, (Math.random() - .5) * 30, (Math.random() - .5) * 30, 0.3, '#aaa', 3)); break;
      case 'fireball': c.fillStyle = '#ff8020'; c.beginPath(); c.arc(q.x, q.y, 7, 0, 7); c.fill(); c.fillStyle = '#ffe060'; c.beginPath(); c.arc(q.x, q.y, 3.5, 0, 7); c.fill(); break;
      case 'grenade': c.fillStyle = '#4a5a2a'; c.beginPath(); c.arc(q.x, q.y, 4.5, 0, 7); c.fill(); break;
      case 'cube': c.fillStyle = '#fff'; c.fillRect(q.x - 4, q.y - 4, 8, 8); break;
      case 'jar': case 'bomb': case 'lob': {
        c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(q.x, q.y + 3, 4, 2, 0, 0, 7); c.fill();
        c.fillStyle = q.sub === 'grenade' ? '#4a5a2a' : q.sub === 'coconut' ? '#6a4a2a' : q.kind === 'bomb' ? '#222' : q.jar === 'acid' ? '#c0f040' : q.jar === 'explosive' ? '#ff6020' : q.jar === 'buff' ? '#f4c542' : '#a050e0';
        c.beginPath(); c.arc(q.x, q.y - (q.z || 0), 5, 0, 7); c.fill(); break;
      }
      case 'bubble':
        c.strokeStyle = q.trapped ? (q.hold < 1.2 && Math.sin(t * 20) > 0 ? '#ff4040' : 'rgba(160,230,255,.95)') : 'rgba(160,230,255,.85)';
        c.fillStyle = q.trapped && q.hold < 1.2 ? 'rgba(255,80,80,.2)' : 'rgba(160,230,255,.15)';
        c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(q.x - q.r * 0.35, q.y - q.r * 0.35, q.r * 0.2, 0, 7); c.fill(); break;
    }
  }

/** A farm plot: a patch of tilled dirt (dark when watered) and whatever's growing in it. */
  function drawPlot(c, q, tt) {
    const p = q.p, P = plantOf(p.plant);
    c.fillStyle = p.wet ? '#2a1c12' : '#4a3422'; c.fillRect(q.x - 14, q.y - 9, 28, 18);
    c.strokeStyle = 'rgba(20,12,6,.6)'; c.lineWidth = 1; for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(q.x - 12, q.y + k * 5); c.lineTo(q.x + 12, q.y + k * 5); c.stroke(); }
    if (p.wet) { c.fillStyle = 'rgba(120,190,255,.25)'; c.fillRect(q.x - 14, q.y - 9, 28, 18); }
    if (!p.stage) return;
    const sway = Math.sin(tt * 2 + q.k) * 1.5;
    c.strokeStyle = '#4aa040'; c.lineWidth = 2;
    for (const dx of [-7, 0, 7]) { const h = p.stage === 1 ? 5 : p.stage === 2 ? 10 : 14; c.beginPath(); c.moveTo(q.x + dx, q.y + 4); c.quadraticCurveTo(q.x + dx + sway, q.y + 4 - h / 2, q.x + dx + sway * 1.5, q.y + 4 - h); c.stroke(); }
    if (p.stage >= 3) { c.fillStyle = P.color; for (const dx of [-7, 0, 7]) { c.beginPath(); c.arc(q.x + dx + sway * 1.5, q.y - 10, 3.5, 0, 7); c.fill(); } if (Math.sin(tt * 4 + q.k) > 0.6) { c.fillStyle = '#fff6c0'; c.fillRect(q.x + 9, q.y - 16, 2, 2); } }
  }
  /** The Speeeeedy Cleaning Kart, under the janitor: a little cart, a mop and a bucket, speed lines behind. */
  function drawKart(c, a, t) {
    const f = a.facing || 0;
    c.save(); c.translate(a.x, a.y + 8);
    c.strokeStyle = 'rgba(200,240,255,.5)'; c.lineWidth = 2;
    for (let k = 0; k < 3; k++) { const o = (k - 1) * 6, L = 14 + ((t * 60 + k * 7) % 10); c.beginPath(); c.moveTo(-Math.cos(f) * 16 - Math.sin(f) * o, -Math.sin(f) * 16 + Math.cos(f) * o); c.lineTo(-Math.cos(f) * (16 + L) - Math.sin(f) * o, -Math.sin(f) * (16 + L) + Math.cos(f) * o); c.stroke(); }
    c.fillStyle = '#3a8ad0'; c.fillRect(-14, -4, 28, 10); c.fillStyle = '#ffd040'; c.fillRect(-14, -4, 28, 3);
    c.fillStyle = '#4ad0ff'; c.fillRect(6, -10, 7, 7);   // the bucket
    c.fillStyle = '#202020'; for (const wx of [-10, 10]) { c.beginPath(); c.arc(wx, 7, 3, 0, 7); c.fill(); }
    c.restore();
  }
  /** Scrubbing a mess: a yellow sponge going round in little circles, suds coming off it. */
  function drawScrub(c, at, t, id) {
    const a = t * 11 + id, x = at.x + Math.cos(a) * 6, y = at.y + Math.sin(a) * 4;
    c.save(); c.translate(x, y); c.rotate(Math.sin(a) * 0.35);
    c.fillStyle = '#f4d040'; c.fillRect(-6, -4, 12, 8); c.fillStyle = '#5ab060'; c.fillRect(-6, -4, 12, 3);
    c.restore();
    c.fillStyle = 'rgba(235,245,255,.85)';
    for (let k = 0; k < 4; k++) { const ph = (t * 1.6 + k / 4) % 1, bx = at.x + Math.cos(k * 2.3 + id) * (6 + ph * 10), by = at.y - 4 - ph * 14; c.globalAlpha = 1 - ph; c.beginPath(); c.arc(bx, by, 1.5 + ph * 2, 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }

  function updateParticles(c, dt) {
    for (const q of parts) {
      q.life -= dt;
      if (q.life <= 0) continue;
      if (q.ring) { const k = 1 - q.life / q.max; c.strokeStyle = `rgba(${q.color},${Math.max(0, q.life / q.max)})`; c.lineWidth = 3; c.beginPath(); c.arc(q.x, q.y, Math.max(0, q.r + (q.R - q.r) * k), 0, 7); c.stroke(); if (q.R > 40) { c.fillStyle = `rgba(${q.color},${0.25 * q.life / q.max})`; c.fill(); } continue; }
      if (q.arc) { c.strokeStyle = q.color; c.globalAlpha = Math.max(0, q.life / q.max); c.lineWidth = 3; c.beginPath(); c.arc(q.x, q.y, q.r, q.a - 0.9, q.a + 0.9); c.stroke(); c.globalAlpha = 1; continue; }
      if (q.muzzle) { // muzzle flash: a four-point star along the barrel
        const k = q.life / q.max, s = q.size * (0.6 + 0.4 * k);
        c.save(); c.translate(q.x, q.y); c.rotate(q.a); c.globalAlpha = Math.min(1, k * 1.5); c.fillStyle = q.color;
        c.beginPath(); c.moveTo(s * 1.6, 0); c.lineTo(s * 0.25, s * 0.3); c.lineTo(0, s * 0.8); c.lineTo(-s * 0.25, s * 0.25); c.lineTo(-s * 0.4, 0); c.lineTo(-s * 0.25, -s * 0.25); c.lineTo(0, -s * 0.8); c.lineTo(s * 0.25, -s * 0.3); c.closePath(); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(0, 0, s * 0.3, 0, 7); c.fill();
        c.restore(); continue;
      }
      if (q.bolt) { c.strokeStyle = `rgba(200,230,255,${q.life / q.max})`; c.lineWidth = 3; c.beginPath(); c.moveTo(...q.pts[0]); for (const pt of q.pts) c.lineTo(...pt); c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.stroke(); continue; }
      if ((q.glyph || q.bub) && drawLookParticle(c, q, dt)) continue;
      if (q.fling) { const k = 1 - q.life / q.max; c.fillStyle = q.color; c.beginPath(); c.arc(q.x + (q.x2 - q.x) * k, q.y + (q.y2 - q.y) * k - Math.sin(k * Math.PI) * 40, 7, 0, 7); c.fill(); continue; }
      if (q.confetti) { // flutters down, spinning
        q.vy += 260 * dt; q.vx *= 0.97; q.vy *= 0.96; q.x += q.vx * dt + Math.sin(q.rot * 2) * 0.6; q.y += q.vy * dt; q.rot += q.spin * dt;
        c.save(); c.globalAlpha = Math.min(1, q.life * 1.5); c.translate(q.x, q.y); c.rotate(q.rot); c.fillStyle = q.color; c.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2 * (0.4 + 0.6 * Math.abs(Math.cos(q.rot * 1.7)))); c.restore(); continue;
      }
      if (q.plate) { // a deck plate or hull panel, torn loose and flying
        q.vy += 900 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.spin * dt;
        c.save(); c.globalAlpha = Math.min(1, q.life * 2); c.translate(q.x, q.y); c.rotate(q.rot);
        const s = q.size, sq = s * (0.35 + 0.65 * Math.abs(Math.cos(q.rot * 0.7)));
        c.fillStyle = '#6c6f78'; c.fillRect(-s / 2, -sq / 2, s, sq); c.strokeStyle = '#2c2e34'; c.lineWidth = 2; c.strokeRect(-s / 2, -sq / 2, s, sq);
        c.fillStyle = '#a0a4ae'; for (const [bx, by] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.fillRect(bx * s * 0.36 - 1.5, by * sq * 0.36 - 1.5, 3, 3);
        c.restore(); continue;
      }
      if (q.grav) { q.vy += q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.98; c.globalAlpha = Math.max(0, Math.min(1, q.life / q.max * 2)); c.fillStyle = q.color; c.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); continue; }
      if (q.smoke) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.9; q.vy *= 0.9; const k = 1 - q.life / q.max; c.globalAlpha = Math.max(0, q.life / q.max) * 0.8; c.fillStyle = q.color; c.beginPath(); c.arc(q.x, q.y, q.size * (0.6 + k), 0, 7); c.fill(); c.globalAlpha = 1; continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.debris) { q.vx *= 0.9; q.vy *= 0.9; } else { q.vx *= 0.92; q.vy *= 0.92; }
      c.globalAlpha = Math.max(0, Math.min(1, q.life / q.max * 1.5));
      c.fillStyle = q.color; c.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    c.globalAlpha = 1;
    for (let k = parts.length - 1; k >= 0; k--) if (parts[k].life <= 0) parts.splice(k, 1);
    if (parts.length > 900) parts.splice(0, parts.length - 900);
  }

  // something digging in: the hull tile they're working on cracks and bulges, worse as they get close
  function drawDigIns(c, g) {
    for (const d of g.digIns || []) {
      if (d.wx == null) continue;
      const k = 1 - Math.max(0, d.t) / (d.max || 1), x = d.wx * TILE, y = d.wy * TILE;
      const j = (Math.random() - .5) * 2.5 * k;
      c.save(); c.translate(x + TILE / 2 + j, y + TILE / 2 + j);
      if (d.side === 'side') { c.fillStyle = `rgba(255,${150 - 80 * k | 0},60,${0.15 + 0.5 * k})`; c.beginPath(); c.arc(0, 0, TILE * (0.25 + 0.3 * k), 0, 7); c.fill(); }
      c.strokeStyle = `rgba(20,14,10,${0.4 + 0.5 * k})`; c.lineWidth = 1.5;
      c.beginPath();
      for (let n = 0; n < 3 + Math.round(4 * k); n++) { const a = n * 2.1 + d.wx, L = TILE * (0.2 + 0.4 * k); c.moveTo(0, 0); c.lineTo(Math.cos(a) * L * 0.6, Math.sin(a) * L * 0.6); c.lineTo(Math.cos(a + 0.3) * L, Math.sin(a + 0.3) * L); }
      c.stroke(); c.restore();
    }
  }

  // ships coming in to dock: you see them dig toward you before they latch on
  function drawApproaching(c, g) {
    for (const es of g.enemyShips || []) {
      if (es.docked || es.gone || !es.rect) continue;
      const k = 1 - Math.max(0, es.approachT) / Math.max(0.1, es.approachMax);
      const R = es.rect, dir = es.side === 'top' ? -1 : 1;
      // a rammer: it backs off and charges, slamming its nose into our hull
      const B = g.box, gap = es.side === 'top' ? B.y0 - (R.y0 + R.h) : R.y0 - B.y1;
      const lunge = es.ramming ? Math.max(0, Math.min(1, es.lunge || 0)) : 0, back = es.ramming ? Math.max(0, (es.ramT || 0) - 3) * 0.6 : 0;
      // (and the shoving match: winning it, they press right up against us; losing it, we drive them back)
      const shoveOff = es.ramming ? -dir * (es.push || 0) * 1.2 * TILE : 0;
      const off = (1 - k) * (1 - k) * 900 * dir - dir * lunge * Math.max(0, gap - 0.4) * TILE + dir * back * TILE + shoveOff;
      const x0 = R.x0 * TILE, y0 = R.y0 * TILE + off, w = R.w * TILE, h = R.h * TILE;
      c.save();
      c.globalAlpha = 0.35 + 0.55 * k;
      // the drill nose pointing at us, chewing dirt
      const nx = x0 + w * 0.22, ny = es.side === 'top' ? y0 + h : y0;
      drawDrill(c, x0 + w * 0.22, ny, es.side === 'top' ? Math.PI / 2 : -Math.PI / 2, 4.2 * TILE, 4.4 * TILE, t * 8, true);
      // the actual shape of it: crooked hulls, big holds, thin crawlways
      const shape = es.shape || es.layout?.rooms || [];
      const rect = (lr, pad) => {
        const thin = lr.thin, rx = x0 + (lr.c * SLOT_W + (thin === 'v' ? 3 : 0)) * TILE, ry = y0 + (lr.r * SLOT_H + (thin === 'h' ? 2 : 0)) * TILE;
        const ww = thin === 'v' ? 3 : SLOT_W * (lr.cw || 1), hh = thin === 'h' ? 3 : SLOT_H * (lr.rh || 1);
        return [rx + pad * TILE, ry + pad * TILE, (ww + 1 - 2 * pad) * TILE, (hh + 1 - 2 * pad) * TILE];
      };
      c.fillStyle = '#3a2a26'; for (const lr of shape) c.fillRect(...rect(lr, 0));
      c.strokeStyle = '#6a4a40'; c.lineWidth = 3; for (const lr of shape) c.strokeRect(...rect(lr, 0.06));
      c.fillStyle = 'rgba(160,40,30,.35)'; for (const lr of shape) c.fillRect(...rect(lr, 1));
      // dirt spraying off it
      if (Math.random() < 0.5) parts.push(p(nx + (Math.random() - .5) * 100, ny - dir * 4 * TILE, (Math.random() - .5) * 200, -dir * 120 * Math.random(), 0.6, '#4a3626', 4, true));
      c.globalAlpha = 1;
      c.fillStyle = es.neutral ? '#ffe060' : es.friendly ? '#7cff8a' : '#ff6a3a'; c.font = 'bold 16px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      if (es.ramming) {
        c.fillText(`💢 ${es.name} — RAMMING US`, x0 + w / 2, y0 + h / 2 - 12);
        // the shoving match: the marker slides toward whoever's losing
        const push = es.push || 0, bx = x0 + w / 2 - 90, by = y0 + h / 2 + 2;
        const gr = c.createLinearGradient(bx, 0, bx + 180, 0); gr.addColorStop(0, '#3aa0ff'); gr.addColorStop(0.5, '#3a3430'); gr.addColorStop(1, '#ff4a2a');
        c.fillStyle = '#0c0907'; c.fillRect(bx - 2, by - 2, 184, 14); c.fillStyle = gr; c.fillRect(bx, by, 180, 10);
        c.fillStyle = '#fff'; c.fillRect(bx + 90 + push * 88 - 2, by - 3, 4, 16);
        c.font = 'bold 10px system-ui'; c.fillStyle = '#cfe4ff'; c.fillText('US', bx - 14, by + 5); c.fillStyle = '#ffc0b0'; c.fillText('THEM', bx + 200, by + 5);
      } else c.fillText(`${es.rammer ? '💢' : es.neutral ? '❔' : es.friendly ? '🤝' : '☠'} ${es.name} — ${es.rammer ? 'coming to ram us' : 'docking'} in ${Math.max(0, Math.ceil(es.approachT))}s`, x0 + w / 2, y0 + h / 2);
      c.restore();
    }
  }

  // Ship-to-ship fire through the dirt. D-missiles look like missiles (fins, a flame, a smoke trail); the
  // D-gun fires a big brass shell with a glowing laser tip. Each ship sits inside its bubble (a faint dome
  // while it has layers): a shell that's stopped by it dissolves in a flash and sends a ripple across the
  // bubble, like a drop hitting water. Missiles go straight through.
  const ripples2 = [];   // { x, y, cx, cy, rx, ry, life, max }
  function domeOf(g, who, es) {
    if (who === 'us') { const B = g.box; if (!B) return null; return { cx: (B.x0 + B.x1 + 1) / 2 * TILE, cy: (B.y0 + B.y1 + 1) / 2 * TILE, rx: (B.x1 - B.x0) / 2 * TILE + 70, ry: (B.y1 - B.y0) / 2 * TILE + 70 }; }
    const R = es?.rect; if (!R) return null;
    return { cx: (R.x0 + R.w / 2) * TILE, cy: (R.y0 + R.h / 2) * TILE, rx: R.w / 2 * TILE + 60, ry: R.h / 2 * TILE + 60 };
  }
  /** Where a straight line from a to b first enters an ellipse. */
  function enterDome(a, b, d) {
    const inside = (x, y) => ((x - d.cx) / d.rx) ** 2 + ((y - d.cy) / d.ry) ** 2 <= 1;
    if (inside(a.x, a.y)) return b;
    for (let s = 0; s <= 1; s += 0.02) { const x = a.x + (b.x - a.x) * s, y = a.y + (b.y - a.y) * s; if (inside(x, y)) return { x, y, s }; }
    return b;
  }
  function drawDomes(c, g) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 2);
    const dome = (d, layers) => {
      if (!d || layers <= 0) return;
      c.save();
      // every layer shows: 10 bubbles = 10 shells round the ship
      for (let k = 0; k < Math.min(layers, 20); k++) {
        const wob = Math.sin(t * 1.6 + k * 0.9) * 2;
        c.strokeStyle = `rgba(140,220,255,${0.1 + 0.05 * pulse})`; c.lineWidth = 2.2;
        c.beginPath(); c.ellipse(d.cx, d.cy, d.rx + k * 9 + wob, d.ry + k * 9 - wob, 0, 0, 7); c.stroke();
        c.strokeStyle = `rgba(220,250,255,${0.05 + 0.03 * pulse})`; c.lineWidth = 1;
        c.beginPath(); c.ellipse(d.cx, d.cy, d.rx + k * 9 + wob, d.ry + k * 9 - wob, 0, Math.PI * 1.1 + k * 0.3, Math.PI * 1.5 + k * 0.3); c.stroke();
      }
      c.restore();
    };
    if (g.phase === 'encounter' || g.phase === 'aftermath' || g.phase === 'descent') {
      dome(domeOf(g, 'us'), g.ship.bubble);
      for (const es of g.enemyShips || []) if (es.docked && !es.gone) dome(domeOf(g, 'them', es), es.bubble);
    }
    // ripples where something hit a bubble
    for (const r of ripples2) {
      r.life -= 1 / 60;
      const k = 1 - r.life / r.max;
      c.save();
      c.beginPath(); c.ellipse(r.cx, r.cy, r.rx + 30, r.ry + 30, 0, 0, 7); c.ellipse(r.cx, r.cy, Math.max(1, r.rx - 30), Math.max(1, r.ry - 30), 0, 0, 7); c.clip('evenodd');
      for (let n = 0; n < 3; n++) {
        const rr = 8 + (k * 110) - n * 24; if (rr <= 0) continue;
        c.strokeStyle = `rgba(170,235,255,${Math.max(0, 0.75 - k) * (1 - n * 0.25)})`; c.lineWidth = 3 - n * 0.6;
        c.beginPath(); c.arc(r.x, r.y, rr, 0, 7); c.stroke();
      }
      // the patch of bubble that took the hit lights up, then that layer fades away
      c.strokeStyle = `rgba(200,245,255,${Math.max(0, 0.6 - k)})`; c.lineWidth = 5;
      const a0 = Math.atan2((r.y - r.cy) / r.ry, (r.x - r.cx) / r.rx);
      c.beginPath(); c.ellipse(r.cx, r.cy, r.rx, r.ry, 0, a0 - 0.35, a0 + 0.35); c.stroke();
      c.restore();
    }
    for (let k = ripples2.length - 1; k >= 0; k--) if (ripples2[k].life <= 0) ripples2.splice(k, 1);
  }
  function drawMissileBody(c, x, y, a, s = 1, enemy = false) {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    c.fillStyle = enemy ? '#8a3a2a' : '#c8ccd4'; c.fillRect(-16, -4.5, 26, 9);           // body
    c.fillStyle = enemy ? '#5a1a10' : '#e04020'; c.beginPath(); c.moveTo(10, -4.5); c.lineTo(20, 0); c.lineTo(10, 4.5); c.closePath(); c.fill();   // nose
    c.fillStyle = enemy ? '#3a1a10' : '#606870';
    for (const sgn of [-1, 1]) { c.beginPath(); c.moveTo(-16, sgn * 4.5); c.lineTo(-22, sgn * 10); c.lineTo(-10, sgn * 4.5); c.fill(); }   // fins
    c.fillStyle = '#202020'; c.fillRect(-4, -4.5, 2, 9);
    const fl = 8 + Math.random() * 8;   // exhaust flame
    c.fillStyle = '#ffb030'; c.beginPath(); c.moveTo(-16, -3); c.lineTo(-16 - fl, 0); c.lineTo(-16, 3); c.fill();
    c.fillStyle = '#fff4c0'; c.beginPath(); c.moveTo(-16, -1.5); c.lineTo(-16 - fl * 0.5, 0); c.lineTo(-16, 1.5); c.fill();
    c.restore();
  }
  function drawShell(c, x, y, a, s = 1) {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    const gr = c.createLinearGradient(0, -5, 0, 5); gr.addColorStop(0, '#f0d080'); gr.addColorStop(0.5, '#c8952a'); gr.addColorStop(1, '#7a5418');
    c.fillStyle = gr; c.fillRect(-12, -5, 16, 10);                                         // brass casing
    c.fillStyle = '#a07a2a'; c.fillRect(-12, -5, 2, 10);
    c.beginPath(); c.moveTo(4, -5); c.quadraticCurveTo(14, -4, 16, 0); c.quadraticCurveTo(14, 4, 4, 5); c.closePath(); c.fill();
    // the laser tip, lit up
    c.fillStyle = `rgba(255,60,60,${0.35 + 0.3 * Math.sin(t * 40)})`; c.beginPath(); c.arc(16, 0, 7, 0, 7); c.fill();
    c.fillStyle = '#ffe0e0'; c.beginPath(); c.arc(16, 0, 2.5, 0, 7); c.fill();
    c.restore();
  }
  function trophyRoom(g) {
    return g.rooms.find((r) => r.owner === 'us' && r.type === 'quarters' && !r.gone) || g.rooms.find((r) => r.owner === 'us' && r.type === 'farm' && !r.gone) || null;
  }
  /** Our stolen flags: hung in a row along the middle of the back wall (over the bunks), spaced out evenly; more flags, more rows. */
  function drawTrophies(c, room, flags) {
    const farm = room.type === 'farm';
    const W = rw(room) * TILE, cx = (room.x0 + rw(room) / 2) * TILE;
    const span = Math.max(120, W - 7 * TILE);              // (clear of the console in the corner)
    const per = Math.max(1, Math.min(flags.length, Math.floor(span / 30)));
    const rows = Math.ceil(flags.length / per);
    const y0 = farm ? (room.y0 + rh(room)) * TILE - 30 - (rows - 1) * 26 : room.y0 * TILE + 18;
    flags.forEach((f, i) => {
      const row = Math.floor(i / per), col = i % per, inRow = Math.min(per, flags.length - row * per);
      const gap = Math.min(54, span / Math.max(1, inRow));
      const x = cx + (col - (inRow - 1) / 2) * gap - 12;
      c.save(); c.translate(x, y0 + row * 26); c.scale(0.38, 0.38);
      drawFlag(c, 0, 0, f, t + i, false);
      c.restore();
    });
    c.fillStyle = 'rgba(255,216,74,.75)'; c.font = 'bold 8px system-ui'; c.textAlign = 'center';
    c.fillText(`🏴 ${flags.length} STOLEN FLAG${flags.length > 1 ? 'S' : ''}`, cx, y0 - 13);
    c.textAlign = 'left';
  }
  // ---- tiles. The still ones (floors, walls, hull, tunnels, ice) are drawn once into cached chunks of
  // 12x12 tiles, and only redrawn when something in (or right next to) a chunk changes; the moving ones
  // (doors, breaches, rubble and wreckage being rebuilt, the sea and the beach) are drawn live on top.
  // Redrawing every tile every frame was thousands of rectangles a frame (the lag).
  const CH = 12;
  const chunks = new Map();
  let chunkFrame = 0;
  const LIVE = new Set([T.DOOR, T.BREACH, T.SEA, T.SAND, T.RUBBLE, T.DEBRIS]);
  function drawTileTo(ctxs, g, x, y) {
    const G = g.grid;
    // a little depth: walls get a darker face where they drop down to the floor, and floors are
    // shadowed under the wall above and to the left
    const tall = (tt) => tt === T.WALL || tt === T.HULL || tt === T.DEBRIS;
    const wallFace = (x, y, px, py, col) => {
      const below = G.get(x, y + 1);
      if (below === T.FLOOR || below === T.RUBBLE || below === T.TUNNEL) {
        ctxs.fillStyle = col; ctxs.fillRect(px, py + TILE - 11, TILE, 11);
        ctxs.fillStyle = 'rgba(255,255,255,.08)'; ctxs.fillRect(px, py + TILE - 11, TILE, 1.5);
      }
    };
    const floorShade = (x, y, px, py) => {
      if (tall(G.get(x, y - 1))) { ctxs.fillStyle = 'rgba(0,0,0,.32)'; ctxs.fillRect(px, py, TILE, 6); ctxs.fillStyle = 'rgba(0,0,0,.14)'; ctxs.fillRect(px, py + 6, TILE, 7); }
      if (tall(G.get(x - 1, y))) { ctxs.fillStyle = 'rgba(0,0,0,.22)'; ctxs.fillRect(px, py, 6, TILE); }
    };

    const i = idx(x, y);
    const tt = G.tiles[i];
    if (tt === T.VOID) return;
    const px = x * TILE, py = y * TILE;
    const ri = G.room[i];
    switch (tt) {
      case T.FLOOR: {
        const room = ri >= 0 ? g.rooms[ri] : null;
        if (!room) { // the walkway around the ship: steel grating
          ctxs.fillStyle = '#2c2a27'; ctxs.fillRect(px, py, TILE, TILE);
          ctxs.fillStyle = '#3a3733';
          for (let k = 2; k < TILE; k += 6) ctxs.fillRect(px + k, py + 2, 3, TILE - 4);
          ctxs.fillStyle = 'rgba(0,0,0,.35)'; ctxs.fillRect(px, py + TILE - 2, TILE, 2);
          floorShade(x, y, px, py);
          break;
        }
        const base = room ? (ROOMS[room.type]?.color || (room.owner === 'them' ? '#3a2a2a' : '#333')) : '#333';
        ctxs.fillStyle = (x + y) & 1 ? base : shade(base, 8);
        ctxs.fillRect(px, py, TILE, TILE);
        if (room?.owner === 'them') { ctxs.fillStyle = 'rgba(120,0,0,.12)'; ctxs.fillRect(px, py, TILE, TILE); }
        floorShade(x, y, px, py);
        break;
      }
      case T.WALL: ctxs.fillStyle = '#5c5650'; ctxs.fillRect(px, py, TILE, TILE); ctxs.fillStyle = '#6e6862'; ctxs.fillRect(px, py, TILE, 5); wallFace(x, y, px, py, '#3d3934'); dmgCracks(ctxs, px, py, G.hp[i] / 90); break;
      case T.HULL: ctxs.fillStyle = '#48443f'; ctxs.fillRect(px, py, TILE, TILE); ctxs.fillStyle = '#5a5650'; ctxs.fillRect(px + 2, py + 2, TILE - 4, TILE - 4); ctxs.fillStyle = '#2e2a26'; ctxs.fillRect(px + 5, py + 5, 3, 3); ctxs.fillRect(px + TILE - 8, py + TILE - 8, 3, 3); wallFace(x, y, px, py, '#33302c'); if (G.hp[i] < 140) dmgCracks(ctxs, px, py, G.hp[i] / 140); break;
      case T.DOOR: drawDoor(ctxs, g, G.doorAt[i], px, py); break;
      case T.TUNNEL: ctxs.fillStyle = '#2f2a26'; ctxs.fillRect(px, py, TILE, TILE); ctxs.fillStyle = '#3a342e'; ctxs.fillRect(px, py + ((y * 7) % 3) * 8, TILE, 3); break;
      case T.BREACH: { ctxs.fillStyle = '#0a0705'; ctxs.fillRect(px, py, TILE, TILE); ctxs.fillStyle = '#6a4a2a';
        for (let k = 0; k < 4; k++) { const ph = (t * 1.5 + k * 0.25 + x * 0.13) % 1; ctxs.fillRect(px + 6 + k * 6, py + ph * TILE, 3, 3); }
        ctxs.strokeStyle = '#ff5030'; ctxs.lineWidth = 1.5; ctxs.setLineDash([4, 3]); ctxs.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2); ctxs.setLineDash([]);
        const prog = g.rebuild?.get(i); if (prog) { ctxs.fillStyle = '#7cc46a'; ctxs.fillRect(px + 2, py + TILE - 5, (TILE - 4) * Math.min(1, prog / 98), 3); } break; }
      case T.RUBBLE: { const room = g.rooms[ri]; ctxs.fillStyle = room ? shade(ROOMS[room.type]?.color || '#333', -10) : '#2a2622'; ctxs.fillRect(px, py, TILE, TILE);
        ctxs.fillStyle = '#6a625a'; for (let k = 0; k < 5; k++) ctxs.fillRect(px + ((k * 13 + x * 7) % 26), py + ((k * 17 + y * 5) % 26), 5, 4);
        const prog = g.rebuild?.get(i); if (prog) { ctxs.fillStyle = '#7cc46a'; ctxs.fillRect(px + 2, py + TILE - 5, (TILE - 4) * Math.min(1, prog / 60), 3); } break; }
      case T.SEA: { // the shallows: lighter, clear water over sand, little waves
        ctxs.fillStyle = 'rgba(70,170,210,.55)'; ctxs.fillRect(px, py, TILE, TILE);
        const ph = Math.sin(t * 1.8 + x * 0.6 + y * 0.4);
        ctxs.strokeStyle = 'rgba(255,255,255,.22)'; ctxs.lineWidth = 1.5; ctxs.beginPath(); ctxs.moveTo(px + 4 + ph * 3, py + 14); ctxs.quadraticCurveTo(px + 14 + ph * 3, py + 9, px + 24 + ph * 3, py + 14); ctxs.stroke();
        break;
      }
      case T.SAND: { // the beach: warm sand, a few shells, foam where it meets the sea
        ctxs.fillStyle = (x * 7 + y * 3) % 5 ? '#e8d09a' : '#e2c88e'; ctxs.fillRect(px, py, TILE, TILE);
        ctxs.fillStyle = 'rgba(190,150,90,.35)'; ctxs.fillRect(px + ((x * 13 + y * 7) % 24) + 2, py + ((x * 5 + y * 11) % 24) + 2, 3, 2);
        if ((x * 31 + y * 17) % 23 === 0) { ctxs.fillStyle = '#fff4e8'; ctxs.beginPath(); ctxs.arc(px + 16, py + 16, 3, 0, Math.PI); ctxs.fill(); }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (G.get(x + dx, y + dy) === T.VOID || G.get(x + dx, y + dy) === T.SEA) {
          const w = 3 + Math.sin(t * 2 + x * 0.7 + y * 0.5) * 2;
          ctxs.fillStyle = 'rgba(255,255,255,.55)';
          if (dx) ctxs.fillRect(dx > 0 ? px + TILE - w : px, py, w, TILE); else ctxs.fillRect(px, dy > 0 ? py + TILE - w : py, TILE, w);
        }
        break;
      }
      case T.ICE: ctxs.fillStyle = '#bfefff'; ctxs.fillRect(px + 1, py + 1, TILE - 2, TILE - 2); ctxs.fillStyle = 'rgba(255,255,255,.7)'; ctxs.fillRect(px + 4, py + 4, 8, 4); break;
      case T.DEBRIS: { // wreckage: twisted plating and beams, blocks the way until cleared
        const room = g.rooms[ri]; ctxs.fillStyle = room ? shade(ROOMS[room.type]?.color || '#333', -14) : '#2a2622'; ctxs.fillRect(px, py, TILE, TILE);
        ctxs.fillStyle = '#5a5248'; ctxs.save(); ctxs.translate(px + 16, py + 16);
        for (let k = 0; k < 4; k++) { ctxs.rotate(0.9 + ((x * 7 + y * 3 + k) % 5) * 0.4); ctxs.fillRect(-13, -3, 26, 6); }
        ctxs.restore();
        ctxs.fillStyle = '#7a7064'; for (let k = 0; k < 4; k++) ctxs.fillRect(px + ((k * 11 + x * 5) % 24) + 2, py + ((k * 13 + y * 7) % 24) + 2, 6, 5);
        ctxs.strokeStyle = 'rgba(255,190,60,.7)'; ctxs.lineWidth = 1.5; ctxs.setLineDash([3, 3]); ctxs.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3); ctxs.setLineDash([]);
        const prog = g.rebuild?.get(i); if (prog) { ctxs.fillStyle = '#7cc46a'; ctxs.fillRect(px + 2, py + TILE - 5, (TILE - 4) * Math.min(1, prog / 42), 3); }
        break; }
    }

  }
  function drawTiles(c, g, tx0, ty0, tx1, ty1) {
    const G = g.grid;
    chunkFrame++;
    const sc = Math.min(2, Math.max(1, Math.round((cam.effZoom || cam.zoom) * dpr * 2) / 2));
    for (let cy = Math.floor(ty0 / CH); cy <= Math.floor(ty1 / CH); cy++) for (let cx = Math.floor(tx0 / CH); cx <= Math.floor(tx1 / CH); cx++) {
      const x0 = cx * CH, y0 = cy * CH, x1 = Math.min(MAP_W - 1, x0 + CH - 1), y1 = Math.min(MAP_H - 1, y0 + CH - 1);
      // what this chunk's picture depends on: its tiles, their health and rooms, and the ring of tiles round it
      let h = (sc * 7919 + g.rooms.length * 131) | 0;
      for (let y = Math.max(0, y0 - 1); y <= Math.min(MAP_H - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(MAP_W - 1, x1 + 1); x++) {
        const i = idx(x, y);
        h = (Math.imul(h, 31) + G.tiles[i] * 977 + Math.round(G.hp[i]) * 13 + (G.room[i] + 1) * 7) | 0;
      }
      const key = cx + cy * 1000;
      let ch = chunks.get(key);
      if (!ch || ch.h !== h) {
        if (!ch) { const cv = document.createElement('canvas'); ch = { cv, ctx: cv.getContext('2d') }; chunks.set(key, ch); }
        const W = CH * TILE * sc;
        if (ch.cv.width !== W) { ch.cv.width = W; ch.cv.height = W; }
        const k = ch.ctx;
        k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, W, W);
        k.setTransform(sc, 0, 0, sc, -x0 * TILE * sc, -y0 * TILE * sc);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const tt = G.tiles[idx(x, y)]; if (tt !== T.VOID && !LIVE.has(tt)) drawTileTo(k, g, x, y); }
        ch.h = h;
      }
      ch.used = chunkFrame;
      c.drawImage(ch.cv, x0 * TILE, y0 * TILE, CH * TILE, CH * TILE);
    }
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (LIVE.has(G.tiles[idx(x, y)])) drawTileTo(c, g, x, y);
    // (keep the cache small: the chunks we haven't drawn for a while go)
    if (chunks.size > 48) for (const [k, ch] of chunks) if (chunkFrame - ch.used > 120) chunks.delete(k);
  }
  /** The Urchid's Golden Throne: a huge, high, gleaming gold throne on a stepped dais, gems in it, gold sparkling off it. */
  function drawThrone(c, st, lvl) {
    const x = st.x - 3, y = st.y + 4, s = 1 + 0.15 * lvl;
    c.save(); c.translate(x, y); c.scale(s, s);
    const gold = (y0, y1) => { const gr = c.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#fff2a0'); gr.addColorStop(0.35, '#ffd040'); gr.addColorStop(0.7, '#c08a10'); gr.addColorStop(1, '#7a5208'); return gr; };
    // the dais: three steps up
    for (let k = 0; k < 3; k++) { c.fillStyle = k % 2 ? '#8a1a2a' : '#a02032'; c.fillRect(-46 + k * 8, 30 - k * 9, 92 - k * 16, 10); c.fillStyle = '#e0b030'; c.fillRect(-46 + k * 8, 30 - k * 9, 92 - k * 16, 2); }
    // the back: tall, arched, spiked crown on top
    c.fillStyle = gold(-90, 10); c.beginPath(); c.moveTo(-26, 8); c.lineTo(-26, -60); c.quadraticCurveTo(0, -92, 26, -60); c.lineTo(26, 8); c.closePath(); c.fill();
    c.strokeStyle = '#7a5208'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#a01828'; c.beginPath(); c.moveTo(-17, 4); c.lineTo(-17, -52); c.quadraticCurveTo(0, -74, 17, -52); c.lineTo(17, 4); c.closePath(); c.fill();   // velvet
    c.fillStyle = gold(-100, -78); for (const k of [-18, -9, 0, 9, 18]) { c.beginPath(); c.moveTo(k - 4, -76 - (k === 0 ? 6 : 0) + Math.abs(k) * 0.5); c.lineTo(k, -94 - (k === 0 ? 8 : 0) + Math.abs(k) * 0.6); c.lineTo(k + 4, -76 - (k === 0 ? 6 : 0) + Math.abs(k) * 0.5); c.fill(); }
    // jewels
    for (const [jx, jy, col] of [[0, -66, '#e02040'], [-14, -40, '#3060e0'], [14, -40, '#40d080'], [0, -84, '#a060e0']]) { c.fillStyle = col; c.beginPath(); c.arc(jx, jy, 3.4, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(jx - 1.5, jy - 2, 1.4, 1.4); }
    // arms and seat
    c.fillStyle = gold(-6, 14); c.fillRect(-34, -6, 12, 20); c.fillRect(22, -6, 12, 20); c.fillRect(-24, 2, 48, 10);
    c.fillStyle = '#c01a30'; c.fillRect(-22, 0, 44, 5);
    // a big glow round it
    const gl = c.createRadialGradient(0, -30, 10, 0, -30, 120); gl.addColorStop(0, `rgba(255,220,100,${0.22 + 0.08 * Math.sin(t * 3)})`); gl.addColorStop(1, 'rgba(255,200,60,0)');
    c.fillStyle = gl; c.beginPath(); c.arc(0, -30, 120, 0, 7); c.fill();
    c.restore();
    // gold sparkles drifting off it (a few, not a flood)
    if (Math.random() < 0.35 + 0.1 * lvl) parts.push(p(x + (Math.random() - .5) * 90 * s, y - Math.random() * 90 * s, (Math.random() - .5) * 30, -30 - Math.random() * 50, 1.2, Math.random() < .5 ? '#ffd84a' : '#fff4b0', 2 + Math.random() * 2));
    if (Math.random() < 0.08) light(x, y - 40, 140, 0.6, '255,210,90', 0.3);
  }
  // ---- the Giant Squid: a huge mantle clinging to the outside of the hull, eyes, arms wrapped round the
  // ship, and it flashes gold while it can't be hurt
  /**
   * THE GIANT SQUID, wrapped round the ship: a long torpedo mantle trailing off behind it (fins at the end,
   * chromatophores shimmering across the skin), a head with two huge glassy eyes, eight tapered arms
   * with rows of suckers coiling over the hull, and two long feeding tentacles with clubs on the ends.
   */
  function drawSquid(c, g) {
    const S = g.squid, B = g.box, dir = S.side === 'left' ? 1 : -1;
    const gold = S.invulnT > 0 && Math.sin(t * 18) > -0.3;
    const body = gold ? '#e8b830' : '#8a2a2e', dark = gold ? '#a07010' : '#3e0e14', lite = gold ? '#fff2a0' : '#d86a5a', under = gold ? '#ffe9a0' : '#e8a898';
    c.save();
    const hx = S.x + dir * 20, hy = S.y;   // the head (where the arms come out)
    // it glows (deep-sea things do), so you can see the whole horrible length of it out in the dark
    const glow = gold ? '255,220,120' : '255,150,140';
    light(hx, hy, 300, 0.9, glow, 0.05); light(S.x - dir * 190, S.y, 360, 0.85, glow, 0.05); light(S.x - dir * 400, S.y, 240, 0.7, glow, 0.05);
    // ---- arms and tentacles: tapered, sinuous, with suckers on the underside
    const arms = [];
    for (let k = 0; k < 10; k++) {
      const top = k % 2 === 0, feeder = k >= 8;
      const lane = (k >> 1) % 4;
      const reach = (feeder ? 0.95 : 0.3 + lane * 0.17) * (B.x1 - B.x0) * TILE;
      const ey = top ? B.y0 * TILE - 10 - lane * 8 : (B.y1 + 1) * TILE + 10 + lane * 8;
      arms.push({ k, top, feeder, reach, ey, base: { x: hx + dir * 30, y: hy + (top ? -1 : 1) * (14 + lane * 9) } });
    }
    for (const A of arms) drawTentacle(c, A, dir, body, dark, under, gold);
    // ---- the mantle: a long torpedo trailing away from the ship, fins at the tip
    const breathe = 1 + Math.sin(t * 1.1) * 0.035;
    const mx = S.x - dir * 190, L = 260 * breathe, Wd = 105 * breathe;
    c.save(); c.translate(mx, S.y); c.scale(dir, 1);
    // fins (a broad diamond at the far end, rippling)
    const fin = Math.sin(t * 2.2) * 10;
    c.fillStyle = dark; c.beginPath(); c.moveTo(-L * 0.62, 0); c.lineTo(-L * 0.95, -Wd * 1.05 - fin); c.lineTo(-L * 1.18, 0); c.lineTo(-L * 0.95, Wd * 1.05 + fin); c.closePath(); c.fill();
    c.fillStyle = body; c.beginPath(); c.moveTo(-L * 0.66, 0); c.lineTo(-L * 0.95, -Wd * 0.9 - fin); c.lineTo(-L * 1.12, 0); c.lineTo(-L * 0.95, Wd * 0.9 + fin); c.closePath(); c.fill();
    // the body
    const mg = c.createLinearGradient(0, -Wd, 0, Wd);
    mg.addColorStop(0, dark); mg.addColorStop(0.35, body); mg.addColorStop(0.75, lite); mg.addColorStop(1, dark);
    c.fillStyle = mg; c.beginPath();
    c.moveTo(L * 0.62, -Wd * 0.55);
    c.bezierCurveTo(L * 0.2, -Wd * 1.05, -L * 0.6, -Wd * 0.8, -L * 1.0, 0);
    c.bezierCurveTo(-L * 0.6, Wd * 0.8, L * 0.2, Wd * 1.05, L * 0.62, Wd * 0.55);
    c.quadraticCurveTo(L * 0.7, 0, L * 0.62, -Wd * 0.55); c.fill();
    // chromatophores: spots of colour opening and closing across the skin
    for (let i = 0; i < 70; i++) {
      const u = ((i * 0.618) % 1) * 1.5 - 0.95, v = ((i * 0.381) % 1) * 1.6 - 0.8;
      const wAt = Math.max(0, 1 - ((u - 0.05) / 1.05) ** 2) * 0.85;
      if (Math.abs(v) > wAt) continue;
      const open = 0.5 + 0.5 * Math.sin(t * (2 + (i % 5) * 0.6) + i * 1.7);
      c.globalAlpha = 0.25 + 0.45 * open; c.fillStyle = gold ? '#fff8c0' : i % 3 ? '#5a1418' : '#c04a2a';
      c.beginPath(); c.arc(u * L, v * Wd, 2 + (i % 4) + open * 2.5, 0, 7); c.fill();
    }
    c.globalAlpha = 0.16; c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(-L * 0.1, -Wd * 0.45, L * 0.55, Wd * 0.14, -0.05, 0, 7); c.fill();   // (a wet sheen)
    c.globalAlpha = 1;
    c.restore();
    // ---- the head, between the mantle and the arms
    const hg = c.createRadialGradient(hx - dir * 10, hy - 20, 10, hx, hy, 95);
    hg.addColorStop(0, lite); hg.addColorStop(0.6, body); hg.addColorStop(1, dark);
    c.fillStyle = hg; c.beginPath(); c.ellipse(hx - dir * 25, hy, 80, 78, 0, 0, 7); c.fill();
    // ---- the eyes: huge, glassy, ringed in silver, and every now and then a slow blink
    const blink = (t % 6.5) > 6.25 ? Math.max(0.08, Math.abs(Math.sin(((t % 6.5) - 6.25) / 0.25 * Math.PI))) : 1;
    for (const s2 of [-1, 1]) {
      const ex = hx - dir * 18, ey = hy + s2 * 44;
      c.save(); c.translate(ex, ey); c.scale(1, blink);
      c.fillStyle = dark; c.beginPath(); c.ellipse(0, 0, 30, 28, 0, 0, 7); c.fill();
      const ig = c.createRadialGradient(-4, -4, 4, 0, 0, 24);
      ig.addColorStop(0, '#1a1414'); ig.addColorStop(0.62, '#060404'); ig.addColorStop(0.8, gold ? '#fff0a0' : '#9ab0c0'); ig.addColorStop(1, gold ? '#a07010' : '#2a3a48');
      c.fillStyle = ig; c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill();
      // the pupil drifts toward the ship, slowly
      c.fillStyle = '#000'; c.beginPath(); c.ellipse(dir * 5 + Math.sin(t * 0.6 + s2) * 3, Math.sin(t * 0.4) * 3, 10, 12, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.ellipse(-7, -9, 6, 4, -0.5, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(8, 8, 3, 0, 7); c.fill();
      c.restore();
    }
    // now and then, a cloud of ink
    if (!gold && Math.random() < 0.02) for (let k = 0; k < 6; k++) parts.push({ smoke: true, x: hx - dir * 60, y: hy + (Math.random() - 0.5) * 60, vx: -dir * (20 + Math.random() * 40), vy: (Math.random() - 0.5) * 20, life: 2.2, max: 2.2, color: 'rgba(15,8,20,.55)', size: 10 + Math.random() * 10 });
    // its health, floating over it
    const w = 260, bx = S.x - dir * 60 - w / 2, by = S.y - 170;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx - 2, by - 2, w + 4, 12);
    c.fillStyle = gold ? '#ffd84a' : '#e04a5a'; c.fillRect(bx, by, w * Math.max(0, S.hp / S.maxHp), 8);
    c.fillStyle = gold ? '#ffd84a' : '#ffc0c0'; c.font = 'bold 14px system-ui'; c.textAlign = 'center';
    c.fillText(gold ? '🦑 THE GIANT SQUID · IMMUNE!' : '🦑 THE GIANT SQUID', bx + w / 2, by - 8); c.textAlign = 'left';
    c.restore();
  }
  /** One arm (or feeding tentacle): a tapered body along a sinuous curve, suckers down the inside edge. */
  function drawTentacle(c, A, dir, body, dark, under, gold) {
    const N = 22, pts = [];
    const sx = A.base.x, sy = A.base.y, ex = A.base.x + dir * A.reach, ey = A.ey;
    const cx = sx + dir * A.reach * 0.35, cy = A.top ? Math.min(sy, ey) - 70 : Math.max(sy, ey) + 70;
    const w0 = A.feeder ? 15 : 26 - ((A.k >> 1) % 4) * 3;
    for (let i = 0; i <= N; i++) {
      const q = i / N, iq = 1 - q;
      let x = iq * iq * sx + 2 * iq * q * cx + q * q * ex, y = iq * iq * sy + 2 * iq * q * cy + q * q * ey;
      // the slow coil and sway, growing toward the tip; the tip curls
      const wave = Math.sin(q * 7 - t * (1.3 + A.k * 0.07) + A.k) * 14 * q + Math.sin(t * 0.8 + A.k) * 10 * q;
      y += (A.top ? -1 : 1) * wave;
      if (q > 0.85) { const curl = (q - 0.85) / 0.15; x += dir * Math.sin(curl * 2.4 + t * 2 + A.k) * 18 * curl; y += (A.top ? 1 : -1) * curl * curl * 22; }
      let w = w0 * Math.pow(1 - q, 0.75) + 2;
      if (A.feeder && q > 0.72 && q < 0.95) w += 9 * Math.sin((q - 0.72) / 0.23 * Math.PI);   // (the club)
      pts.push({ x, y, w });
    }
    const left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const nx = -(b.y - a.y), ny = b.x - a.x, l = Math.hypot(nx, ny) || 1;
      left.push({ x: pts[i].x + nx / l * pts[i].w / 2, y: pts[i].y + ny / l * pts[i].w / 2 });
      right.push({ x: pts[i].x - nx / l * pts[i].w / 2, y: pts[i].y - ny / l * pts[i].w / 2 });
    }
    const g2 = c.createLinearGradient(sx, sy, ex, ey); g2.addColorStop(0, dark); g2.addColorStop(0.4, body); g2.addColorStop(1, gold ? '#fff2a0' : '#b04848');
    c.fillStyle = g2; c.strokeStyle = dark; c.lineWidth = 2;
    c.beginPath(); c.moveTo(left[0].x, left[0].y); for (const p2 of left) c.lineTo(p2.x, p2.y); for (let i = right.length - 1; i >= 0; i--) c.lineTo(right[i].x, right[i].y); c.closePath(); c.fill(); c.stroke();
    // suckers: two rows down the inside edge (on a feeder, only on the club)
    const side = A.top ? right : left;
    for (let i = 2; i < pts.length - 1; i++) {
      const q = i / N; if (A.feeder && (q < 0.72 || q > 0.95)) continue;
      const p2 = pts[i], e2 = side[i], s3 = Math.max(1.4, p2.w * 0.14);
      for (const f of [0.55, 0.85]) { const x = p2.x + (e2.x - p2.x) * f, y = p2.y + (e2.y - p2.y) * f; c.fillStyle = under; c.beginPath(); c.arc(x, y, s3, 0, 7); c.fill(); c.fillStyle = dark; c.beginPath(); c.arc(x, y, s3 * 0.45, 0, 7); c.fill(); }
    }
  }
  // ---- turrets: every gun is bolted to the outside of its hull, swings onto its target, and kicks when it fires
  const turretA = new Map(), tRecoil = new Map();
  const tkey = (who, esId, mi) => (who === 'us' ? 'us' : esId) + ':' + mi;
  function turretAim(g, who, es) {
    if (who === 'us') {
      const r = g.rooms[g.ship.missileTarget];
      if (r && r.station && (g.enemyShips || []).some((s) => s.id === r.esId && s.docked && !s.gone)) return r.station;
      const f = (g.enemyShips || []).find((s) => s.docked && !s.gone && !s.done);
      return f ? domeOf(g, 'them', f) && { x: domeOf(g, 'them', f).cx, y: domeOf(g, 'them', f).cy } : null;
    }
    const r = g.rooms[es.tgt];
    if (r && r.owner === 'us' && r.station) return r.station;
    const d = domeOf(g, 'us'); return d ? { x: d.cx, y: d.cy } : null;
  }
  function drawTurrets(c, g, dt) {
    const fighting = g.phase === 'encounter' || g.phase === 'aftermath';
    const sets = [['us', null, ourMounts(g)]];
    for (const es of g.enemyShips || []) if (es.docked && !es.gone && es.kind !== 'pod' && es.kind !== 'derelict') sets.push(['them', es, theirMounts(g, es)]);
    for (const [who, es, list] of sets) {
      const aim = fighting ? turretAim(g, who, es) : null;
      for (const m of [...list, list.m]) {
        if (!m) continue;
        const key = tkey(who, es?.id, m.i);
        const rest = m.up ? -Math.PI / 2 : Math.PI / 2;
        // a dead turret droops; a live one swings toward whatever it's aiming at
        const want = !m.on ? rest + (m.up ? 0.9 : -0.9) : aim ? Math.atan2(aim.y - m.y, aim.x - m.x) : rest;
        let a = turretA.get(key) ?? rest;
        let da = Math.atan2(Math.sin(want - a), Math.cos(want - a));
        a += da * Math.min(1, dt * (m.on ? 4 : 1.5));
        turretA.set(key, a);
        const rc = tRecoil.get(key) || 0;
        if (rc > 0) tRecoil.set(key, Math.max(0, rc - dt * 4));
        drawTurret(c, m, a, rc, who === 'them', !m.on);
        if (!m.on && Math.random() < dt * 3) parts.push({ ...p(m.x + (Math.random() - .5) * 8, m.y, (Math.random() - .5) * 20, -20 - Math.random() * 20, 1.4, 'rgba(60,60,60,.5)', 6), smoke: true });
        if (!m.on && Math.random() < dt * 0.8) parts.push(p(m.x, m.y, (Math.random() - .5) * 80, (Math.random() - .5) * 80, 0.3, '#ffd060', 2));
      }
    }
  }
  /**
   * One turret, built like a real gun emplacement: an armoured octagonal mount bolted to the hull (hazard
   * stripes round it, a rarity glow on ours), a shaded housing that swings to aim, and round metal barrels
   * (lit across their width, dark bores, muzzle brakes) that look like what each gun is. Energy weapons
   * glow; a dead one is scorched dark and droops.
   */
  function drawTurret(c, m, a, rc, enemy, dead) {
    const G = SHIP_GUNS[m.id] || {}, look = m.launcher ? 'launcher' : G.look || 'cannon';
    const steel = dead ? ['#2a2624', '#3a3532', '#1a1715'] : enemy ? ['#6a3e2c', '#a8684a', '#3a1e14'] : ['#56606a', '#c4ccd4', '#2a3036'];
    const ring = !dead && !enemy && G.rarity && G.rarity !== 'common' ? (GUN_RARITY[G.rarity]?.color || null) : null;
    // a cylinder (a barrel) from x0 to x1 at height y, radius r: lit across its width, dark bore at the end
    const barrel = (x0, x1, y, r, brake = true) => {
      const gr = c.createLinearGradient(0, y - r, 0, y + r);
      gr.addColorStop(0, steel[2]); gr.addColorStop(0.35, steel[1]); gr.addColorStop(0.6, steel[0]); gr.addColorStop(1, steel[2]);
      c.fillStyle = gr; c.fillRect(x0, y - r, x1 - x0, r * 2);
      if (brake) { c.fillStyle = steel[2]; c.fillRect(x1 - 3, y - r - 1.2, 3, r * 2 + 2.4); c.fillStyle = steel[1]; c.fillRect(x1 - 3, y - r - 1.2, 3, 1); }
      c.fillStyle = '#0a0807'; c.beginPath(); c.ellipse(x1, y, 0.9, r * 0.6, 0, 0, 7); c.fill();
    };
    const glow = (x, y, r, col) => { if (dead) return; const g2 = c.createRadialGradient(x, y, 0, x, y, r); g2.addColorStop(0, col); g2.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g2; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    c.save(); c.translate(m.x, m.y); c.scale(1.6, 1.6);
    // ---- the mount: an armoured octagon on the hull, hazard stripes, four bolts
    if (ring) { c.fillStyle = ring; c.globalAlpha = 0.25 + 0.15 * Math.sin(t * 3); c.beginPath(); c.arc(0, 0, 15, 0, 7); c.fill(); c.globalAlpha = 1; }
    c.beginPath(); for (let k = 0; k < 8; k++) { const an = k / 8 * Math.PI * 2 + Math.PI / 8; c.lineTo(Math.cos(an) * 13, Math.sin(an) * 13); } c.closePath();
    c.fillStyle = '#1a1614'; c.fill();
    c.save(); c.clip();
    for (let k = -14; k < 14; k += 5) { c.fillStyle = dead ? '#3a3020' : (k / 5) & 1 ? '#151210' : '#c8a020'; c.beginPath(); c.moveTo(k, -14); c.lineTo(k + 2.5, -14); c.lineTo(k + 2.5 + 14, 14); c.lineTo(k + 14, 14); c.fill(); }
    c.restore();
    const plate = c.createRadialGradient(-3, -3, 1, 0, 0, 10); plate.addColorStop(0, steel[1]); plate.addColorStop(1, steel[2]);
    c.fillStyle = plate; c.beginPath(); c.arc(0, 0, 9.5, 0, 7); c.fill();
    c.fillStyle = '#0c0a09'; for (let k = 0; k < 4; k++) { const an = k * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.arc(Math.cos(an) * 11, Math.sin(an) * 11, 1.1, 0, 7); c.fill(); }
    // ---- the housing and the guns, swung onto the target (kicked back when it fires)
    c.rotate(a); c.translate(-rc * 5, 0);
    const house = c.createLinearGradient(0, -8, 0, 8); house.addColorStop(0, steel[1]); house.addColorStop(0.45, steel[0]); house.addColorStop(1, steel[2]);
    c.fillStyle = house; roundRect(c, -8, -7.5, 15, 15, 3.5); c.fill();
    c.strokeStyle = steel[2]; c.lineWidth = 0.8; roundRect(c, -8, -7.5, 15, 15, 3.5); c.stroke();
    c.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 0; k < 3; k++) c.fillRect(-6 + k * 3, -5.5, 1.4, 4);   // vents
    c.fillStyle = dead ? '#331a14' : enemy ? '#ff5a3a' : '#7ce0ff'; c.fillRect(-1, 3, 4, 2);            // the sight
    switch (look) {
      case 'twin': barrel(5, 22, -3.4, 2); barrel(5, 22, 3.4, 2); break;
      case 'flak': for (const y of [-4.6, -1.5, 1.5, 4.6]) barrel(5, 15, y, 1.3, false); c.fillStyle = steel[2]; c.fillRect(13, -6.5, 3, 13); break;
      case 'needle': barrel(5, 28, 0, 1.3, false); c.fillStyle = steel[1]; c.beginPath(); c.arc(10, 0, 4, 0, 7); c.fill(); glow(29, 0, 5, 'rgba(160,230,255,.9)'); break;
      case 'mortar': { const gr = c.createLinearGradient(0, -7, 0, 7); gr.addColorStop(0, steel[2]); gr.addColorStop(0.4, steel[1]); gr.addColorStop(1, steel[2]); c.fillStyle = gr; c.fillRect(3, -7, 13, 14); c.fillStyle = '#0a0807'; c.beginPath(); c.ellipse(16, 0, 2, 5.5, 0, 0, 7); c.fill(); c.fillStyle = steel[2]; c.fillRect(6, -7.6, 1.6, 15.2); c.fillRect(11, -7.6, 1.6, 15.2); break; }
      case 'triple': for (const y of [-4.4, 0, 4.4]) barrel(5, 21, y, 1.8); break;
      case 'dish': barrel(5, 10, 0, 1.6, false); c.strokeStyle = steel[1]; c.lineWidth = 2.6; c.beginPath(); c.arc(6, 0, 10, -1.15, 1.15); c.stroke(); c.strokeStyle = steel[2]; c.lineWidth = 1; c.beginPath(); c.arc(5, 0, 10, -1.15, 1.15); c.stroke(); glow(15, 0, 6, 'rgba(120,210,255,.9)'); break;
      case 'coil': barrel(5, 18, 0, 2.6, false); c.strokeStyle = dead ? '#554' : '#e0b040'; c.lineWidth = 1.6; c.beginPath(); for (let k = 0; k <= 7; k++) c.lineTo(6 + k * 1.7, k % 2 ? -4.2 : 4.2); c.stroke(); glow(21, 0, 7 + Math.sin(t * 20), 'rgba(170,210,255,.95)'); if (!dead && Math.random() < 0.3) { c.strokeStyle = '#d8ecff'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(21, 0); c.lineTo(24 + Math.random() * 4, (Math.random() - 0.5) * 8); c.stroke(); } break;
      case 'nozzle': barrel(5, 15, 0, 3.6, false); c.fillStyle = steel[2]; c.fillRect(14, -4.8, 5, 9.6); c.fillStyle = '#0a0807'; c.fillRect(18, -2.6, 1.2, 5.2); c.fillStyle = '#7a3a20'; c.fillRect(-2, 7.5, 9, 3); glow(20, 0, 4 + Math.sin(t * 17), 'rgba(255,140,40,.95)'); break;
      case 'rail': barrel(5, 30, -3.8, 1.5, false); barrel(5, 30, 3.8, 1.5, false); if (!dead) { const gr = c.createLinearGradient(6, 0, 30, 0); gr.addColorStop(0, 'rgba(120,200,255,.1)'); gr.addColorStop(1, `rgba(150,220,255,${0.5 + 0.3 * Math.sin(t * 9)})`); c.fillStyle = gr; c.fillRect(7, -1.6, 23, 3.2); } c.fillStyle = steel[2]; for (let k = 0; k < 3; k++) c.fillRect(10 + k * 7, -5.6, 1.5, 11.2); break;
      case 'gatling': { const spin = t * (rc > 0 ? 45 : 2); for (let k = 0; k < 6; k++) { const ph = spin + k * Math.PI / 3, y = Math.sin(ph) * 4.2; if (Math.cos(ph) < 0) barrel(6, 23, y, 1.3, false); } for (let k = 0; k < 6; k++) { const ph = spin + k * Math.PI / 3, y = Math.sin(ph) * 4.2; if (Math.cos(ph) >= 0) barrel(6, 23, y, 1.3, false); } c.fillStyle = steel[2]; c.fillRect(7, -6, 2.4, 12); c.fillRect(19, -6, 2.4, 12); c.fillStyle = '#b08a30'; for (let k = 0; k < 5; k++) c.fillRect(-7 + k * 2.2, 7.5, 1.6, 3.2); break; }
      case 'torpedo': { const gr = c.createLinearGradient(0, -6, 0, 6); gr.addColorStop(0, steel[2]); gr.addColorStop(0.4, steel[1]); gr.addColorStop(1, steel[2]); c.fillStyle = gr; roundRect(c, 3, -6, 17, 12, 2); c.fill(); c.fillStyle = dead ? '#555' : '#c8c8d0'; c.beginPath(); c.moveTo(20, -5.5); c.lineTo(28, 0); c.lineTo(20, 5.5); c.fill(); c.strokeStyle = '#6a6a72'; c.lineWidth = 0.8; for (let k = 0; k < 3; k++) { const x = 21 + k * 2.4 + ((t * 8) % 2.4); c.beginPath(); c.moveTo(x, -4 + k * 1.2); c.lineTo(x, 4 - k * 1.2); c.stroke(); } break; }
      case 'lance': barrel(5, 34, 0, 2.8, false); if (!dead) { c.fillStyle = `rgba(210,130,255,${0.55 + 0.35 * Math.sin(t * 12)})`; c.fillRect(9, -1.1, 25, 2.2); } c.fillStyle = steel[2]; for (let k = 0; k < 4; k++) c.fillRect(9 + k * 6, -3.6, 1.6, 7.2); glow(35, 0, 7, 'rgba(220,140,255,.95)'); break;
      case 'launcher': { c.fillStyle = house; roundRect(c, -3, -9, 20, 18, 2.5); c.fill(); c.strokeStyle = steel[2]; c.lineWidth = 0.8; roundRect(c, -3, -9, 20, 18, 2.5); c.stroke();
        for (const y of [-4.5, 4.5]) { c.fillStyle = '#0a0807'; c.fillRect(15, y - 3, 2.5, 6); if (!dead && m.on) { c.fillStyle = enemy ? '#8a3a2a' : '#d8dde2'; c.fillRect(11, y - 2.2, 6, 4.4); c.fillStyle = enemy ? '#5a1a10' : '#e04020'; c.beginPath(); c.moveTo(17, y - 2.2); c.lineTo(20.5, y); c.lineTo(17, y + 2.2); c.fill(); } } break; }
      default: barrel(5, 23, 0, 3.4); c.fillStyle = steel[2]; c.fillRect(8, -4.2, 2, 8.4);
    }
    c.restore();
    if (dead) { c.fillStyle = `rgba(255,60,40,${0.4 + 0.4 * Math.sin(t * 6 + m.x)})`; c.beginPath(); c.arc(m.x, m.y, 2.4, 0, 7); c.fill(); }
  }
  /** A thieves' ship's plasma shield: a crackling green-violet shell that stops every gun and missile. */
  function plasmaDome(g, es) { const d = domeOf(g, 'them', es); return d && { ...d, rx: d.rx + 34, ry: d.ry + 34 }; }
  function drawPlasma(c, g) {
    for (const es of g.enemyShips || []) {
      if (!es.docked || es.gone || !(es.plasma > 0)) continue;
      const d = plasmaDome(g, es); if (!d) continue;
      c.save();
      for (let k = 0; k < 3; k++) {
        c.strokeStyle = `rgba(${k === 1 ? '190,90,255' : '90,255,170'},${0.25 + 0.15 * Math.sin(t * 5 + k)})`; c.lineWidth = 3 - k * 0.6;
        c.beginPath();
        for (let s = 0; s <= 64; s++) { const an = s / 64 * Math.PI * 2, j = 1 + 0.012 * Math.sin(an * 9 + t * 7 + k * 2); c.lineTo(d.cx + Math.cos(an) * d.rx * j, d.cy + Math.sin(an) * d.ry * j); }
        c.stroke();
      }
      c.fillStyle = 'rgba(120,255,190,.05)'; c.beginPath(); c.ellipse(d.cx, d.cy, d.rx, d.ry, 0, 0, 7); c.fill();
      c.restore();
    }
  }
  function drawTracers(c, g, dt) {
    drawDomes(c, g);
    drawPlasma(c, g);
    drawTurrets(c, g, dt);
    const ourW = g.rooms.find((r) => r.owner === 'us' && r.type === 'weapons');
    for (const tr of tracers) {
      if (tr.delay > 0) { tr.delay -= dt; continue; }
      if (!tr.fired) {   // (the turret kicks back and flashes the moment it fires)
        tr.fired = true;
        if (tr.mi != null) tRecoil.set(tkey(tr.who, tr.who === 'us' ? null : tr.from, tr.mi), 1);
      }
      tr.life -= dt;
      if (tr.squid) { // our guns on the Giant Squid
        const S = g.squid; if (!S) continue;
        const mount = tr.mi == null ? null : mountFor(ourMounts(g), tr.mi);
        if (!mount) continue;
        const k = 1 - tr.life / tr.max, f = Math.min(1, k / 0.72), ang = Math.atan2(S.y - mount.y, S.x - mount.x);
        const x = mount.x + (S.x - mount.x) * f, y = mount.y + (S.y - mount.y) * f;
        if (k < 0.72) { if (tr.w === 'missile') drawMissileBody(c, x, y, ang, 1.2, false); else drawShell(c, x, y, ang, 0.9); }
        else if (!tr.done) { tr.done = true; onFx(S.invulnT > 0 ? { t: 'text', x: S.x, y: S.y - 40, text: 'IMMUNE' } : { t: 'boom', x: S.x + (Math.random() - 0.5) * 80, y: S.y + (Math.random() - 0.5) * 80, r: tr.w === 'missile' ? 60 : 28 }, g); }
        continue;
      }
      const es = tr.who === 'them' ? (g.enemyShips || []).find((s) => s.id === tr.from) : (tr.room != null && g.rooms[tr.room] ? (g.enemyShips || []).find((s) => s.id === g.rooms[tr.room].esId) : g.enemyShip);
      if (!es || es.gone || !es.docked) continue;
      const theirW = es.rooms.map((i) => g.rooms[i]).find((r) => r && r.type === 'weapons') || g.rooms[es.rooms?.[0]];
      if (!ourW || !theirW) continue;
      const k = 1 - tr.life / tr.max;
      const mount = tr.mi == null ? null : mountFor(tr.who === 'us' ? ourMounts(g) : theirMounts(g, es), tr.mi);
      const a = mount ? { x: mount.x, y: mount.y } : tr.who === 'us' ? ourW.station : theirW.station;
      if (mount && !tr.flashed) { tr.flashed = true; light(a.x, a.y, 80, 1, tr.gun === 'plasma' ? '200,120,255' : '255,200,120', 0.12); for (let n = 0; n < 5; n++) parts.push(p(a.x, a.y, (Math.random() - .5) * 90, (Math.random() - .5) * 90, 0.25, '#ffe0a0', 2.5)); }
      let b = tr.who === 'us' ? (tr.room != null && g.rooms[tr.room] ? g.rooms[tr.room].station : theirW.station) : (tr.room != null && g.rooms[tr.room] ? g.rooms[tr.room].station : ourW.station);
      // a shell the bubble stops never gets inside it
      const dome = tr.plasma ? plasmaDome(g, es) : domeOf(g, tr.who === 'us' ? 'them' : 'us', es);
      if (tr.blocked && dome) b = enterDome(a, b, dome);
      if (tr.miss) b = { x: b.x + (tr.who === 'us' ? 0 : 160), y: b.y + 220 * (tr.who === 'us' ? -1 : 1) };
      const f = Math.min(1, k / 0.72), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      if (k < 0.72) {
        if (tr.w === 'missile') {
          drawMissileBody(c, x, y, ang, 1.2, tr.who === 'them');
          if (Math.random() < 0.9) parts.push({ ...p(x - Math.cos(ang) * 22, y - Math.sin(ang) * 22, (Math.random() - .5) * 30, (Math.random() - .5) * 30, 0.7, 'rgba(170,160,150,.55)', 8), smoke: true });
          light(x, y, 90, 0.7, '255,160,60', 0.05);
        } else {
          const look = SHIP_GUNS[tr.gun]?.look;
          if (look === 'coil') { // lightning: a jagged bolt all the way from the coil
            c.strokeStyle = 'rgba(180,210,255,.9)'; c.lineWidth = 2; c.beginPath(); c.moveTo(a.x, a.y);
            for (let s = 1; s <= 8; s++) { const q = s / 8 * f; c.lineTo(a.x + (b.x - a.x) * q + (Math.random() - .5) * 18, a.y + (b.y - a.y) * q + (Math.random() - .5) * 18); }
            c.stroke(); light(x, y, 90, 0.8, '160,200,255', 0.06);
          } else if (look === 'nozzle') { // a blob of burning jelly
            c.fillStyle = '#ff7020'; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); c.fillStyle = '#ffe060'; c.beginPath(); c.arc(x, y, 3.5, 0, 7); c.fill();
            parts.push(p(x, y, (Math.random() - .5) * 40, (Math.random() - .5) * 40, 0.4, '#ff9030', 4)); light(x, y, 80, 0.8, '255,130,40', 0.06);
          } else if (look === 'lance' || look === 'rail') { // a beam
            c.strokeStyle = look === 'lance' ? 'rgba(200,120,255,.85)' : 'rgba(140,210,255,.8)'; c.lineWidth = look === 'lance' ? 6 : 3.5;
            c.beginPath(); c.moveTo(x - Math.cos(ang) * 110, y - Math.sin(ang) * 110); c.lineTo(x, y); c.stroke();
            c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - Math.cos(ang) * 80, y - Math.sin(ang) * 80); c.lineTo(x, y); c.stroke();
            light(x, y, 110, 1, look === 'lance' ? '200,120,255' : '140,210,255', 0.08);
          } else {
            c.strokeStyle = 'rgba(255,90,80,.25)'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - Math.cos(ang) * 50, y - Math.sin(ang) * 50); c.lineTo(x, y); c.stroke();
            drawShell(c, x, y, ang, look === 'gatling' || look === 'twin' ? 0.55 : look === 'flak' ? 0.7 : look === 'torpedo' || look === 'mortar' ? 1.3 : 1);
            light(x, y, 60, 0.6, '255,80,80', 0.05);
          }
        }
      } else if (!tr.done) {
        tr.done = true;
        if (tr.blocked && tr.plasma && dome) {
          // a plasma shield: it fizzles into nothing in a green-violet crackle
          light(b.x, b.y, 140, 1, '150,255,190', 0.3);
          for (let n = 0; n < 18; n++) { const aa = Math.random() * 7, sp = 40 + Math.random() * 160; parts.push(p(b.x, b.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.5, n % 2 ? '#c080ff' : '#80ffc0', 2.5)); }
          texts.push(txt(b.x, b.y - 14, 'PLASMA SHIELD', '#a0ffd0', 1.1, 12));
          onFx({ t: 'plasmahit', x: b.x, y: b.y }, g);
        } else if (tr.blocked && dome) {
          // the shell dissolves in a flash, and the bubble ripples out from where it struck
          ripples2.push({ x: b.x, y: b.y, cx: dome.cx, cy: dome.cy, rx: dome.rx, ry: dome.ry, life: 0.9, max: 0.9 });
          light(b.x, b.y, 120, 1, '160,230,255', 0.25);
          for (let n = 0; n < 16; n++) { const aa = Math.random() * 7, sp = 40 + Math.random() * 140; parts.push(p(b.x, b.y, Math.cos(aa) * sp, Math.sin(aa) * sp, 0.5, n % 2 ? '#e8c060' : '#bff0ff', 2.5)); }
          texts.push(txt(b.x, b.y - 14, 'BLOCKED', '#80e0ff', 1.1, 12));
        } else if (tr.miss) texts.push(txt(b.x, b.y, 'MISS', '#fff', 1.2, 13));
        else onFx({ t: 'boom', x: b.x, y: b.y + 40, r: tr.w === 'missile' ? 60 : 30 }, g);
      }
    }
    for (let k = tracers.length - 1; k >= 0; k--) if (tracers[k].life <= 0) tracers.splice(k, 1);
  }

  // ---------------------------------------------------------------------
  // the pilot's view: brown tunnel, the light at the core, stuff coming at you
  function drawPilotView(g, dt) {
    const c = ctx, d = g.descent;
    const cx = W / 2, cy = H * 0.45;
    const sx = d.steer.x, sy = d.steer.y;
    const tierCol = [['#3a2414', '#7a5030'], ['#3a180c', '#8a3a1a'], ['#401008', '#a8301a'], ['#401a04', '#c06010'], ['#402a04', '#e0a020']][Math.min(4, g.tier)];
    const gr = c.createRadialGradient(cx - sx * 40 * dpr, cy - sy * 40 * dpr, 2, cx, cy, Math.max(W, H) * 0.7);
    gr.addColorStop(0, '#fff8e0'); gr.addColorStop(0.02, '#ffe0a0'); gr.addColorStop(0.08, tierCol[1]); gr.addColorStop(1, tierCol[0]);
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    // the tunnel bends: everything banks with it
    c.save();
    c.translate(cx, cy); c.rotate((d.bank || 0) * 0.35); c.translate(-cx, -cy);
    // rushing rings (rougher, rockier walls deeper down)
    const spd = d.stranded ? 0 : (d.boost ? 2.2 : 1.2);
    d.ringT = ((d.ringT || 0) + dt * spd) % 1;
    const tier = Math.min(4, g.tier);
    for (let k = 0; k < 12; k++) {
      const z = ((k / 12) - d.ringT + 1) % 1 + 0.02;
      const rr = Math.min(W, H) * 0.08 / z;
      const ox = cx - sx * 300 * dpr * (1 - z) + (d.bank || 0) * 260 * dpr * (1 - z) * (1 - z), oy = cy - sy * 220 * dpr * (1 - z);
      c.strokeStyle = `rgba(30,15,5,${Math.min(0.5, (1 - z) * 0.6)})`; c.lineWidth = 3 * dpr / Math.max(0.3, z);
      if (tier === 0) { c.beginPath(); c.ellipse(ox, oy, rr * 1.3, rr, 0, 0, 7); c.stroke(); }
      else {
        // jagged rock ring
        const n = 14 + tier * 4, seed = k * 7.3 + Math.floor(d.ringT + k);
        c.beginPath();
        for (let s = 0; s <= n; s++) { const a = s / n * Math.PI * 2; const j = 1 + Math.sin(seed * 3.1 + s * 2.7) * 0.05 * tier + Math.sin(seed + s * 5.3) * 0.03 * tier; c.lineTo(ox + Math.cos(a) * rr * 1.3 * j, oy + Math.sin(a) * rr * j); }
        c.stroke();
        if (tier >= 3 && k % 3 === 0) { c.strokeStyle = `rgba(255,110,30,${0.25 * (1 - z)})`; c.lineWidth = 1.5 * dpr / Math.max(0.3, z); c.stroke(); }
      }
    }
    // the light at the center never goes away
    c.fillStyle = `rgba(255,250,220,${0.8 + 0.2 * Math.sin(t * 3)})`; c.beginPath(); c.arc(cx - sx * 300 * dpr, cy - sy * 220 * dpr, 3 * dpr + g.level * 0.6 * dpr, 0, 7); c.fill();
    // the core ahead pulses like a heartbeat, and the earth comes at you out of it
    { const lx = cx - sx * 300 * dpr, ly = cy - sy * 220 * dpr, pulse = 0.85 + 0.15 * Math.sin(t * 1.7);
      const cg = c.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.5);
      cg.addColorStop(0, `rgba(255,236,170,${0.5 * pulse})`); cg.addColorStop(0.05, `rgba(255,170,60,${0.35 * pulse})`); cg.addColorStop(0.2, 'rgba(200,70,20,.15)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = cg; c.fillRect(0, 0, W, H);
      const foes = (g.enemyShips || []).filter((s) => !s.docked && !s.gone && s.approachMax).map((s) => 0.3 + 0.65 * Math.max(0, s.approachT) / s.approachMax);
      pilotFx.draw(c, W, H, dpr, t, dt, lx, ly, d.stranded ? 0 : (d.boost ? 2.2 : 1.2) * (g.speed || 1), g.tier || 0, foes); }
    // obstacles far -> near
    const obs = [...d.obstacles].sort((a, b) => b.z - a.z);
    for (const o of obs) {
      if (o.z <= 0) continue;
      const scale = 1 / (o.z * 2.2 + 0.08);
      const ox = cx + (o.x - sx) * W * 0.32 * scale * 0.5, oy = cy + (o.y - sy) * H * 0.42 * scale * 0.5;
      const rr = o.r * Math.min(W, H) * 0.22 * scale * 0.5;
      c.globalAlpha = Math.max(0, Math.min(1, (1.5 - o.z) * 2.2));   // (fades in far out: you see it coming)
      if (o.kind === 'rock' || o.kind === 'boulder') {
        c.fillStyle = o.kind === 'boulder' ? '#4a3626' : '#6a4a30';
        c.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + o.spin; const v = 0.75 + 0.25 * Math.sin(k * 3.1 + o.spin * 5); c.lineTo(ox + Math.cos(a) * rr * v, oy + Math.sin(a) * rr * v); } c.fill();
        c.fillStyle = 'rgba(255,220,180,.15)'; c.beginPath(); c.arc(ox - rr * 0.3, oy - rr * 0.3, rr * 0.3, 0, 7); c.fill();
      } else if (o.kind === 'creature') {
        c.fillStyle = '#a04a5a'; for (let k = 3; k >= 0; k--) { c.beginPath(); c.arc(ox - k * rr * 0.4 * Math.cos(t * 3), oy + k * rr * 0.3 * Math.sin(t * 3 + k), rr * (1 - k * 0.15), 0, 7); c.fill(); }
        c.fillStyle = '#ffe040'; c.beginPath(); c.arc(ox - rr * 0.3, oy - rr * 0.2, rr * 0.15, 0, 7); c.arc(ox + rr * 0.3, oy - rr * 0.2, rr * 0.15, 0, 7); c.fill();
      } else if (o.kind === 'gems') {
        c.fillStyle = '#5ec8e8'; for (let k = 0; k < 5; k++) { const a = k * 1.3 + o.spin; c.beginPath(); c.moveTo(ox + Math.cos(a) * rr * 0.6, oy + Math.sin(a) * rr * 0.6 - rr * 0.3); c.lineTo(ox + Math.cos(a) * rr * 0.6 + rr * 0.2, oy + Math.sin(a) * rr * 0.6); c.lineTo(ox + Math.cos(a) * rr * 0.6, oy + Math.sin(a) * rr * 0.6 + rr * 0.3); c.lineTo(ox + Math.cos(a) * rr * 0.6 - rr * 0.2, oy + Math.sin(a) * rr * 0.6); c.fill(); }
      } else if (o.kind === 'ship') { // a dig-ship crossing the tunnel: hull, lit portholes, its big drill
        const w = rr * 2.2, h = rr * 0.9;
        c.fillStyle = '#3a2a22'; c.fillRect(ox - w / 2, oy - h / 2, w, h);
        c.fillStyle = '#5a4030'; c.fillRect(ox - w / 2, oy - h / 2, w, h * 0.25);
        c.fillStyle = `rgba(255,200,120,${0.6 + 0.3 * Math.sin(t * 4)})`; for (let k = 0; k < 5; k++) c.fillRect(ox - w * 0.4 + k * w * 0.18, oy - h * 0.1, w * 0.06, h * 0.18);
        c.fillStyle = '#8a8a90'; c.beginPath(); c.moveTo(ox + w / 2, oy - h * 0.4); c.lineTo(ox + w / 2 + rr * 0.9, oy); c.lineTo(ox + w / 2, oy + h * 0.4); c.fill();
        c.strokeStyle = '#ff4a3a'; c.lineWidth = 3 * dpr; c.setLineDash([8 * dpr, 6 * dpr]); c.strokeRect(ox - w / 2 - 6 * dpr, oy - h / 2 - 6 * dpr, w + 12 * dpr, h + 12 * dpr); c.setLineDash([]);
        c.fillStyle = '#ffb0a0'; c.font = `bold ${Math.max(10, rr * 0.25)}px system-ui`; c.textAlign = 'center'; c.fillText('RAM IT!', ox, oy - h / 2 - 12 * dpr);
      } else if (o.kind === 'prowler') { // a dig-ship out in the dark: really there (fly into it and you've hit a ship)
        helmShip(c, ox, oy, rr * 0.42, t, o.rammer && o.z < 1.1, o.face || 1, o.blink || 0, c.globalAlpha, o.spin);
        if (o.rammer && o.z < 1.1) { c.fillStyle = Math.sin(t * 10) > 0 ? '#ff6a50' : '#ffd0a0'; c.font = `bold ${Math.max(11, rr * 0.22)}px system-ui`; c.textAlign = 'center'; c.fillText('⚠ RAMMER: DODGE!', ox, oy - rr * 0.7); }
      } else if (o.kind === 'fuel') {
        c.fillStyle = `rgba(255,210,60,${0.6 + 0.4 * Math.sin(t * 8)})`; c.beginPath(); c.arc(ox, oy, rr * 0.7, 0, 7); c.fill(); c.fillStyle = '#402a04'; c.font = `bold ${Math.max(8, rr * 0.6)}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('F', ox, oy);
      }
      c.globalAlpha = 1;
    }
    c.restore();
    // reticle
    c.strokeStyle = 'rgba(120,230,255,.8)'; c.lineWidth = 2 * dpr;
    c.beginPath(); c.arc(cx, cy, 26 * dpr, 0, 7); c.moveTo(cx - 40 * dpr, cy); c.lineTo(cx - 14 * dpr, cy); c.moveTo(cx + 14 * dpr, cy); c.lineTo(cx + 40 * dpr, cy); c.moveTo(cx, cy - 40 * dpr); c.lineTo(cx, cy - 14 * dpr); c.moveTo(cx, cy + 14 * dpr); c.lineTo(cx, cy + 40 * dpr); c.stroke();
    // cockpit frame
    c.fillStyle = '#1a1512';
    c.beginPath(); c.moveTo(0, H); c.lineTo(0, H * 0.78); c.quadraticCurveTo(W / 2, H * 0.68, W, H * 0.78); c.lineTo(W, H); c.fill();
    c.fillStyle = '#2a221c'; c.fillRect(0, 0, W, 10 * dpr); c.fillRect(0, 0, 14 * dpr, H); c.fillRect(W - 14 * dpr, 0, 14 * dpr, H);
    // gauges
    c.font = `bold ${12 * dpr}px system-ui`; c.textAlign = 'left'; c.textBaseline = 'middle';
    const gy = H * 0.86;
    const gauge = (x, label, f, col) => { c.fillStyle = '#9a8a7a'; c.fillText(label, x, gy - 14 * dpr); c.fillStyle = '#0c0907'; c.fillRect(x, gy, 170 * dpr, 12 * dpr); c.fillStyle = col; c.fillRect(x, gy, 170 * dpr * Math.max(0, Math.min(1, f)), 12 * dpr); };
    gauge(W * 0.08, 'TO NEXT STOP', d.progress, '#f4a340');
    gauge(W * 0.08 + 200 * dpr, 'FUEL', g.ship.fuel / g.ship.fuelMax, g.ship.fuel < 25 ? '#e0533a' : '#f4c542');
    gauge(W * 0.08 + 400 * dpr, 'HULL', g.ship.hull / g.ship.hullMax, '#7cc46a');
    c.fillStyle = d.boost ? '#ff8040' : '#9a8a7a';
    c.fillText(d.stranded ? 'STRANDED — OUT OF FUEL' : d.boost ? 'BOOST ▲▲▲' : 'SHIFT: boost   WASD: steer   E: leave helm', W * 0.08, gy + 34 * dpr);
    if (flash > 0) { c.fillStyle = `rgba(${flashColor},${flash * 0.4})`; c.fillRect(0, 0, W, H); flash -= dt * 1.6; }
    cam.shake *= 0.9;
  }

  return { frame, onFx, cam, screenToWorld: (sx, sy) => { const z = (cam.effZoom || cam.zoom); return { x: cam.x + (sx - W / 2 / dpr) / z, y: cam.y + (sy - H / 2 / dpr) / z }; } };
}

function bar(c, x, y, w, h, f, col) {
  c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(x - 1, y - 1, w + 2, h + 2);
  c.fillStyle = col; c.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
}
function speech(c, x, y, text, life, enemy = false) {
  c.save();
  c.globalAlpha = Math.min(1, life * 2);
  c.font = enemy ? 'bold 10px system-ui' : '10px system-ui';
  // wrap long lines (the good insults are long)
  const words = String(text).split(' '), lines = [];
  let cur = '';
  for (const w of words) { const n = cur ? cur + ' ' + w : w; if (c.measureText(n).width > 210 && cur) { lines.push(cur); cur = w; } else cur = n; }
  if (cur) lines.push(cur);
  if (lines.length > 4) { lines.length = 4; lines[3] += '…'; }
  const w = Math.max(...lines.map((l) => c.measureText(l).width)) + 12, h = lines.length * 12 + 4;
  c.fillStyle = enemy ? 'rgba(60,14,10,.92)' : 'rgba(255,250,240,.95)'; roundRect(c, x - w / 2, y - h - 2, w, h, 6); c.fill();
  c.beginPath(); c.moveTo(x - 4, y - 2); c.lineTo(x, y + 4); c.lineTo(x + 4, y - 2); c.fill();
  if (enemy) { c.strokeStyle = '#ff6a50'; c.lineWidth = 1; roundRect(c, x - w / 2, y - h - 2, w, h, 6); c.stroke(); }
  c.fillStyle = enemy ? '#ffd0c0' : '#2a1a10'; c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((l, k) => c.fillText(l, x, y - h + 6 + k * 12));
  c.restore();
}
function dist2(a, b) { return (a.x - b.x) ** 2 + (a.y - b.y) ** 2; }
/** A crow, wings flapping, pointing where it flies. */
function drawCrowShape(c, x, y, a, s = 1) {
  const flap = Math.sin(performance.now() / 60 + x) * 0.7;
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
  c.fillStyle = '#141418';
  for (const side of [-1, 1]) { c.beginPath(); c.moveTo(-2, 0); c.lineTo(-6, side * (8 + flap * 4)); c.lineTo(3, side * 2); c.fill(); }
  c.beginPath(); c.ellipse(0, 0, 6, 3, 0, 0, 7); c.fill();
  c.fillStyle = '#e0a020'; c.beginPath(); c.moveTo(6, -1); c.lineTo(10, 0); c.lineTo(6, 1); c.fill();
  c.restore();
}
/** Gems come in all sorts: nuggets of bronze, silver and gold; cut quartz, amethyst shards, oval sapphires, ruby hearts. */
function drawGem(c, x, y, G, id) {
  const glint = Math.sin(performance.now() / 300 + id) > 0.8;
  c.fillStyle = G.color;
  switch (G.shape) {
    case 'nugget': c.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, r = 5 + ((k * 7 + id) % 3); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8); } c.closePath(); c.fill(); break;
    case 'shard': c.beginPath(); c.moveTo(x - 2, y - 9); c.lineTo(x + 4, y - 2); c.lineTo(x + 1, y + 6); c.lineTo(x - 5, y + 2); c.closePath(); c.fill(); c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.moveTo(x - 2, y - 9); c.lineTo(x + 1, y + 6); c.lineTo(x - 5, y + 2); c.fill(); break;
    case 'oval': c.beginPath(); c.ellipse(x, y, 5, 7, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.beginPath(); c.ellipse(x, y, 2.5, 4, 0, 0, 7); c.stroke(); break;
    case 'heart': c.beginPath(); c.moveTo(x, y + 6); c.bezierCurveTo(x - 9, y - 1, x - 4, y - 8, x, y - 3); c.bezierCurveTo(x + 4, y - 8, x + 9, y - 1, x, y + 6); c.fill(); break;
    default: c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 6, y); c.lineTo(x, y + 6); c.lineTo(x - 6, y); c.fill();
  }
  c.fillStyle = G.hi; c.fillRect(x - 2, y - 3, 2, 2);
  if (glint) { c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(x + 1, y - 6, 1.5, 5); c.fillRect(x - 1, y - 4, 5, 1.5); }
}
function hexToRgb(hex) { const n = parseInt((hex || '#ffffff').slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; }

/**
 * The dirt outside, one look per depth tier. Shallow: soft brown soil with pebbles. Deeper: darker
 * rock, bigger boulders, cracks and strata. The core: black basalt with glowing magma veins.
 */
function makeDirtPattern(ctx, tier = 0) {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const base = ['#3b2a1c', '#35241a', '#2e1f18', '#281a16', '#1e1412'][tier];
  const speck = [['20,12,6', '90,66,44'], ['18,10,6', '96,62,40'], ['14,8,6', '104,70,50'], ['10,6,6', '110,64,46'], ['8,4,4', '120,50,30']][tier];
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  // wrap-around helper so the pattern tiles seamlessly
  const wrap = (fn) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.save(); c.translate(ox, oy); fn(); c.restore(); } };
  // strata: diagonal bands (deeper = more pronounced)
  for (let k = 0; k < 3 + tier * 2; k++) {
    const y = Math.random() * S, th = 6 + Math.random() * (8 + tier * 4);
    c.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '120,90,60'},${0.05 + tier * 0.025})`;
    wrap(() => { c.beginPath(); c.moveTo(0, y); c.lineTo(S, y + S * 0.35); c.lineTo(S, y + S * 0.35 + th); c.lineTo(0, y + th); c.fill(); });
  }
  for (let k = 0; k < 900; k++) { c.fillStyle = `rgba(${Math.random() < .5 ? speck[0] : speck[1]},${Math.random() * 0.5})`; const s = 1 + Math.random() * 4; c.fillRect(Math.random() * S, Math.random() * S, s, s); }
  // rocks: more and bigger, more jagged, the deeper we go
  for (let k = 0; k < 20 + tier * 8; k++) {
    const x = Math.random() * S, y = Math.random() * S, r = 2 + Math.random() * (5 + tier * 4);
    const n = 5 + Math.floor(Math.random() * 4), rough = 0.2 + tier * 0.1;
    const pts = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; const v = r * (1 - rough + Math.random() * rough * 2); return [Math.cos(a) * v, Math.sin(a) * v]; });
    const shade = 80 + Math.random() * 50 - tier * 10;
    wrap(() => {
      c.fillStyle = `rgba(${shade + 30},${shade + 10},${shade - 10},${0.3 + Math.random() * 0.35})`;
      c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(x + px, y + py) : c.moveTo(x + px, y + py))); c.closePath(); c.fill();
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(x + r * 0.25, y + r * 0.3, r * 0.5, 0, 7); c.fill();
    });
  }
  // cracks (from the middle layers down)
  c.lineCap = 'round';
  for (let k = 0; k < tier * 6; k++) {
    let x = Math.random() * S, y = Math.random() * S;
    c.strokeStyle = `rgba(0,0,0,${0.3 + Math.random() * 0.3})`; c.lineWidth = 1 + Math.random() * 1.5;
    const seg = [[x, y]];
    for (let s = 0; s < 6; s++) { x += (Math.random() - 0.3) * 22; y += (Math.random() - 0.3) * 22; seg.push([x, y]); }
    wrap(() => { c.beginPath(); seg.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke(); });
  }
  // magma veins near the core
  if (tier >= 3) for (let k = 0; k < (tier - 2) * 4; k++) {
    let x = Math.random() * S, y = Math.random() * S;
    const seg = [[x, y]];
    for (let s = 0; s < 8; s++) { x += (Math.random() - 0.4) * 26; y += (Math.random() - 0.4) * 26; seg.push([x, y]); }
    wrap(() => {
      c.strokeStyle = 'rgba(255,90,20,.28)'; c.lineWidth = 6; c.beginPath(); seg.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke();
      c.strokeStyle = 'rgba(255,200,80,.55)'; c.lineWidth = 1.6; c.beginPath(); seg.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke();
    });
  }
  // gem glints
  for (let k = 0; k < 6; k++) { c.fillStyle = tier >= 3 ? 'rgba(255,120,200,.5)' : 'rgba(94,200,232,.5)'; c.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  return { pattern: ctx.createPattern(cv, 'repeat') };
}

// ---------------------------------------------------------------------------
// power cores: our own (the Main Reactor room) drawn like theirs, and the cables from a core to every
// console of its ship. They run along the walls: up the side of the core, along under the ceilings, down
// the wall to the console. A console that's down gets no power: its cable goes dark.
const coreCache = new Map();
function ourCore(g, room) {
  const s = g.ship, key = `${room.x0},${room.y0}`;
  let m = coreCache.get(key);
  if (!m) { m = { r: 34 }; coreCache.set(key, m); }
  Object.assign(m, { x: room.station.x, y: room.station.y, coreW: Math.round(Math.min(rw(room), 12) * TILE * 0.34), coreH: Math.round(rh(room) * TILE * 0.62),
    coreKind: s.core?.kind || 'nuke', seed: s.core?.seed || 7, id: s.core?.seed || 7, hp: room.sys.hp, maxHp: room.sys.max, overload: s.coreT != null });
  return m;
}
function wirePath(core, src, r, k) {
  const off = (k % 7) * 3;
  const y0 = core.y0 * TILE + 8 + off;                       // under the core room's ceiling
  const right = r.station.x > src.x;
  const vx = right ? r.x0 * TILE + 7 + off : (r.x0 + rw(r)) * TILE - 7 - off;   // down the target room's near wall
  const ty = r.y0 * TILE + 8 + off;                          // under the target room's ceiling
  // out of the pit's edge, across the floor to the core room's side wall, and up it to the ceiling
  const side = right ? 1 : -1, w = (src.coreW || Math.min(rw(core), 12) * TILE * 0.34) * 1.35;
  const wx = right ? (core.x0 + rw(core)) * TILE - 7 - off : core.x0 * TILE + 7 + off;
  const pts = [[src.x + side * w, src.y + 4 + (k % 4) * 3], [wx, src.y + 4 + (k % 4) * 3], [wx, y0]];
  if (Math.abs(ty - y0) > 2) pts.push([vx, y0], [vx, ty]);
  pts.push([r.station.x, ty], [r.station.x, r.station.y - 12]);
  return pts;
}
function drawCoreWires(c, g, t) {
  const sets = [];
  const ourR = g.rooms.find((r) => r.owner === 'us' && r.type === 'reactor' && !r.gone);
  if (ourR) sets.push({ core: ourR, src: ourR.station, on: ourR.sys.hp > 0, hot: g.ship.coreT != null, rooms: g.rooms.filter((r) => r.owner === 'us' && !r.gone && r !== ourR && r.sys && r.station), glow: CORE_GLOW[g.ship.core?.kind] || '80,255,150' });
  for (const m of g.mobs) if (m.alive && m.reactorFor != null) {
    const es = (g.enemyShips || []).find((s) => s.id === m.reactorFor); if (!es) continue;
    const cr = g.rooms[m.coreRoom] || g.rooms[es.rooms[0]];
    if (!cr) continue;
    sets.push({ core: cr, src: m, on: true, hot: m.overload, rooms: es.rooms.map((i) => g.rooms[i]).filter((r) => r && !r.gone && r.sys && r.station && r !== cr), glow: CORE_GLOW[m.coreKind] || '80,255,150' });
  }
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const S of sets) S.rooms.forEach((r, k) => {
    const pts = wirePath(S.core, S.src, r, k), lit = S.on && r.sys.hp > 0;
    c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.strokeStyle = '#101013'; c.lineWidth = 5; c.stroke();
    c.strokeStyle = !lit ? '#262628' : S.hot ? `rgba(255,${Math.round(80 + 60 * Math.sin(t * 10))},40,.95)` : `rgba(${S.glow},${0.55 + 0.2 * Math.sin(t * 2 + k)})`;
    c.lineWidth = 2; c.stroke();
    if (!lit) return;
    // a pulse of power running along it
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
    let d = ((t * (S.hot ? 420 : 160) + k * 53) % len);
    for (let i = 1; i < pts.length; i++) {
      const L = Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]);
      if (d <= L) { const f = L ? d / L : 0; c.fillStyle = S.hot ? '#ffd0a0' : `rgb(${S.glow})`; c.beginPath(); c.arc(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f, 3, 0, 7); c.fill(); break; }
      d -= L;
    }
  });
  c.lineCap = 'butt'; c.lineJoin = 'miter';
}

// ---------------------------------------------------------------------------
// Windows: every room has a few cut into its back wall (portholes, wide panes, arches, slits, diamonds),
// and through them you see the dirt going past: strata and stones sliding up as we drill down, sparks of
// gems, embers deeper down. Each room's windows are its own (picked from where the room is).
const SOIL_BG = [['#3a2614', '#24160a'], ['#3e1c10', '#260e08'], ['#40140c', '#220806'], ['#46220a', '#281204'], ['#4a3a12', '#2a2008']];
const WIN_KINDS = ['porthole', 'pane', 'arch', 'slits', 'diamond'];
function drawWindows(c, g, room, t, scroll) {
  if (room.thin || rw(room) < 6 || room.type === 'bridge') return;   // (the bridge has its big viewport already)
  const G = g.grid, y = room.y0, wallAt = (x) => { const tt = G.get(x, y); return tt === T.WALL || tt === T.HULL; };
  const h = ((room.x0 * 73856093) ^ (room.y0 * 19349663)) >>> 0, kind = WIN_KINDS[h % WIN_KINDS.length];
  const span = kind === 'pane' ? 3 : kind === 'slits' ? 2 : 1;
  const want = rw(room) >= 9 ? 2 + (h >> 4) % 2 : 1;
  const hoseX = room.hose && !room.hose.side ? room.hose.x / TILE : -99;
  // every stretch of plain wall that fits one (clear of doors and the hose reel), then spread out along it
  const fits = [];
  for (let x = room.x0 + 1; x + span < room.x0 + rw(room); x++) {
    let good = Math.abs(x + span / 2 - hoseX) > 1.6;
    for (let i = -1; good && i <= span; i++) if (!wallAt(x + i)) good = false;
    if (good) fits.push(x);
  }
  const xs = [];
  for (let k = 0; k < want && fits.length; k++) {
    const aim = room.x0 + (rw(room) * (k + 1)) / (want + 1) - span / 2;
    const ok = fits.filter((x) => !xs.some((q) => Math.abs(q - x) < span + 1)).sort((a, b) => Math.abs(a - aim) - Math.abs(b - aim));
    if (ok.length) xs.push(ok[0]);
  }
  const tier = Math.max(0, Math.min(4, g.tier || 0)), bg = SOIL_BG[tier];
  for (const x of xs) {
    const px = x * TILE + 3, py = y * TILE + 11, w = span * TILE - 6, hh = TILE - 9;   // (low on the wall's face, where the light reaches)
    c.save();
    // the frame
    c.beginPath();
    if (kind === 'porthole') c.arc(px + w / 2, py + hh / 2, hh / 2 + 1, 0, 7);
    else if (kind === 'arch') { c.moveTo(px, py + hh); c.lineTo(px, py + hh * 0.45); c.arc(px + w / 2, py + hh * 0.45, w / 2, Math.PI, 0); c.lineTo(px + w, py + hh); c.closePath(); }
    else if (kind === 'diamond') { c.moveTo(px + w / 2, py - 1); c.lineTo(px + w + 1, py + hh / 2); c.lineTo(px + w / 2, py + hh + 1); c.lineTo(px - 1, py + hh / 2); c.closePath(); }
    else if (kind === 'slits') { for (let s = 0; s < 3; s++) c.rect(px, py + s * (hh / 3) + 1, w, hh / 3 - 3); }
    else c.rect(px, py, w, hh);
    c.save(); c.fillStyle = '#8a8e96'; c.lineWidth = 4; c.strokeStyle = '#5a5e66'; c.stroke(); c.restore();
    c.clip();
    // the dirt outside
    const gr = c.createLinearGradient(0, py, 0, py + hh); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]);
    c.fillStyle = gr; c.fillRect(px - 2, py - 2, w + 4, hh + 4);
    const seed = h % 997;
    for (let k = 0; k < 4; k++) {   // strata, sliding up
      const sy = py + hh - (((scroll * 0.6 + k * 37 + seed) % (hh + 20)) - 10);
      c.fillStyle = k % 2 ? 'rgba(0,0,0,.22)' : 'rgba(255,220,170,.08)'; c.fillRect(px - 2, sy, w + 4, 2 + (k % 3));
    }
    for (let k = 0; k < 5 + span * 3; k++) {   // stones and grit, faster (nearer)
      const sx = px + ((k * 53 + seed * 7) % Math.max(1, w)), sy = py + hh - ((scroll * (1 + (k % 3) * 0.5) + k * 29 + seed) % (hh + 10)) + 5;
      const gem = (k + seed) % 11 === 0, ember = tier >= 3 && (k + seed) % 5 === 0;
      c.fillStyle = gem ? (Math.sin(t * 6 + k) > 0 ? '#9ff0ff' : '#5ec8e8') : ember ? '#ff8a30' : k % 2 ? '#6a5040' : '#2a1a10';
      c.fillRect(sx, sy, gem || ember ? 2 : 2 + (k % 3), gem || ember ? 2 : 2 + (k % 2));
    }
    // glass: a sheen and a reflection
    c.fillStyle = 'rgba(160,200,230,.10)'; c.fillRect(px - 2, py - 2, w + 4, hh + 4);
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px + w * 0.2, py + hh); c.lineTo(px + w * 0.55, py); c.stroke();
    c.restore();
    // rivets round the frame
    c.fillStyle = '#9aa0a8';
    if (kind === 'porthole') for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; c.fillRect(px + w / 2 + Math.cos(a) * (hh / 2 + 3) - 1, py + hh / 2 + Math.sin(a) * (hh / 2 + 3) - 1, 2, 2); }
    else { c.fillRect(px - 2, py - 2, 2, 2); c.fillRect(px + w, py - 2, 2, 2); c.fillRect(px - 2, py + hh, 2, 2); c.fillRect(px + w, py + hh, 2, 2); }
  }
}
