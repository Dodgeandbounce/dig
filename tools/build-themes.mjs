// Copies what the themed ships use out of assets-src/ (the raw media from the old games) into
// client/assets/themes/, sorts each game's sounds by what they're for, and writes the manifest the
// client loads. Also draws assets-src/_preview/<theme>.png: every enemy's walk frames, to check the cuts.
//
//   node tools/build-themes.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng, keyOut, frameMap } from './png.mjs';
import { THEMES, THEME_MUSIC, EXTRA_MUSIC, themeFile } from '../shared/sim/themes.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src'), OUT = path.join(ROOT, 'client', 'assets', 'themes'), PREV = path.join(SRC, '_preview');
const AUDIO = /\.(ogg|mp3|wav)$/i;
const MAX_SFX = 400 * 1024, MAX_WAV = 250 * 1024, MAX_SONG = 9 * 1024 * 1024;

// what a sound is for, from its file name (first match wins)
const KINDS = [
  ['die', /death|dying|dies|\bdie|dead|noo+|iDontWantToDie|perish|lost/i],
  ['hurt', /hurt|^ow|yelp|grunt|oof|ouch|pain|hit$|hit\d|damage/i],
  ['shoot', /shot|shoot|gun|fire|cannon|blast|beam|zap|laser|bullet|bomb|throw|spit|charge/i],
  ['taunt', /laugh|ha+h|hey|roar|growl|howl|yell|_say|boss|girl|oldman|man[A-Z]|mr[A-Z]|you|get|what|take|who|ring|crush|want|money|help|evil|scary|creepy|monster|alien|hehe|^my|^ok|yeah|kidding|grandma|meow|yip|heyiseeyou|iSaid|cant|believe|moan|aaa|gaahh|wurgely|snarl/i],
];
const kindOf = (name) => { for (const [k, re] of KINDS) if (re.test(name)) return k; return null; };

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(PREV, { recursive: true });
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
const manifest = { pool: [], themes: {} };
const problems = [];
let bytes = 0;
const copy = (from, id, name) => { const to = path.join(OUT, id, name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); bytes += fs.statSync(to).size; return `assets/themes/${id}/${name}`; };

for (const T of THEMES) {
  const dir = path.join(SRC, T.id);
  const entry = { music: null, sfx: { die: [], hurt: [], shoot: [], taunt: [] }, mobs: {} };
  manifest.themes[T.id] = entry;
  // sprites
  const sheets = [];
  for (const mob of T.mobs) {
    const file = path.join(dir, mob.src);
    if (!fs.existsSync(file)) { problems.push(`${T.id}/${mob.id}: missing ${mob.src}`); continue; }
    let img = decodePng(fs.readFileSync(file));
    if (T.key) img = keyOut(img, T.key);
    if (img.w % mob.fw || img.h % mob.fh) problems.push(`${T.id}/${mob.id}: ${img.w}x${img.h} isn't a grid of ${mob.fw}x${mob.fh}`);
    const map = frameMap(img, mob.fw, mob.fh)[mob.row] || [];
    const have = map.slice(0, mob.n).filter(Boolean).length;
    if (have < mob.n) problems.push(`${T.id}/${mob.id}: only ${have} of ${mob.n} frames in row ${mob.row} have anything in them`);
    const url = themeFile(T.id, mob.src);
    const to = path.join(ROOT, 'client', url);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, T.key ? encodePng(img) : fs.readFileSync(file));
    bytes += fs.statSync(to).size;
    // the painted part of the walk frames (sheets pad their frames very differently), so every
    // sprite can be drawn at the size it should be
    let x0 = mob.fw, y0 = mob.fh, x1 = -1, y1 = -1;
    for (let f = 0; f < mob.n; f++) for (let y = 0; y < mob.fh; y++) for (let x = 0; x < mob.fw; x++) {
      const sx = f * mob.fw + x, sy = mob.row * mob.fh + y;
      if (sx < img.w && sy < img.h && img.data[(sy * img.w + sx) * 4 + 3] > 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    if (x1 < 0) { x0 = y0 = 0; x1 = mob.fw - 1; y1 = mob.fh - 1; }
    entry.mobs[mob.id] = { url, fw: mob.fw, fh: mob.fh, row: mob.row, n: mob.n, crop: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], left: !!mob.left };
    sheets.push({ mob, img });
  }
  // preview: every mob's walk frames at 2x on a grey backdrop
  const S = 2, pad = 6;
  const pw = Math.max(80, ...sheets.map(({ mob }) => (mob.fw * S + pad) * mob.n + pad)), ph = sheets.reduce((a, { mob }) => a + mob.fh * S + pad, pad);
  const prev = { w: Math.min(pw, 4000), h: Math.min(ph, 4000), data: Buffer.alloc(Math.min(pw, 4000) * Math.min(ph, 4000) * 4) };
  for (let i = 0; i < prev.data.length; i += 4) { prev.data[i] = 70; prev.data[i + 1] = 70; prev.data[i + 2] = 82; prev.data[i + 3] = 255; }
  let oy = pad;
  for (const { mob, img } of sheets) {
    for (let f = 0; f < mob.n; f++) {
      const ox = pad + f * (mob.fw * S + pad);
      for (let y = 0; y < mob.fh * S; y++) for (let x = 0; x < mob.fw * S; x++) {
        const px = ox + x, py = oy + y; if (px >= prev.w || py >= prev.h) continue;
        const sx = f * mob.fw + ((x / S) | 0), sy = mob.row * mob.fh + ((y / S) | 0);
        const o = (py * prev.w + px) * 4, edge = x === 0 || y === 0 || x === mob.fw * S - 1 || y === mob.fh * S - 1;
        if (sx >= img.w || sy >= img.h) continue;
        const s = (sy * img.w + sx) * 4, a = img.data[s + 3] / 255;
        const bg = edge ? [140, 140, 160] : [((x >> 3) + (y >> 3)) & 1 ? 90 : 100, 90, 100];
        for (let c = 0; c < 3; c++) prev.data[o + c] = Math.round(img.data[s + c] * a + bg[c] * (1 - a));
      }
    }
    oy += mob.fh * S + pad;
  }
  fs.writeFileSync(path.join(PREV, `${T.id}.png`), encodePng(prev));
  // sounds
  const used = new Set();
  const songSrc = THEME_MUSIC[T.id];
  for (const f of walk(dir).filter((f) => AUDIO.test(f))) {
    const rel = path.relative(dir, f).split(path.sep).join('/');
    const size = fs.statSync(f).size;
    if (rel === songSrc) continue;
    if (size > (/\.wav$/i.test(f) ? MAX_WAV : MAX_SFX)) continue;
    const base = path.basename(f).replace(AUDIO, '').replace(/^SFX_/i, '');
    const kind = kindOf(base);
    if (!kind || entry.sfx[kind].length >= (kind === 'taunt' ? 14 : 8)) continue;
    let name = path.basename(f);
    while (used.has(name.toLowerCase())) name = '_' + name;
    used.add(name.toLowerCase());
    entry.sfx[kind].push(copy(f, T.id, name));
  }
  if (songSrc) {
    const f = path.join(dir, songSrc);
    if (!fs.existsSync(f)) problems.push(`${T.id}: missing music ${songSrc}`);
    else if (fs.statSync(f).size > MAX_SONG) problems.push(`${T.id}: music ${songSrc} is too big to ship`);
    else { entry.music = copy(f, T.id, 'music' + path.extname(f).toLowerCase()); manifest.pool.push(entry.music); }
  }
}
for (const [id, src] of EXTRA_MUSIC) {
  const f = path.join(SRC, id, src);
  if (fs.existsSync(f) && fs.statSync(f).size <= MAX_SONG) manifest.pool.push(copy(f, id, 'music-' + path.basename(f).toLowerCase()));
  else problems.push(`extra music ${id}/${src} missing or too big`);
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
// effects that borrow art from the old games: Dig Down Dude's chunks of earth (they swirl past us while we dig)
const FX = path.join(ROOT, 'client', 'assets', 'fx');
fs.mkdirSync(FX, { recursive: true });
fs.copyFileSync(path.join(SRC, 'digdown', 'dirt.png'), path.join(FX, 'dirt.png'));
for (const [id, e] of Object.entries(manifest.themes)) console.log(id.padEnd(15), `mobs ${Object.keys(e.mobs).length}`, Object.entries(e.sfx).map(([k, v]) => `${k} ${v.length}`).join(', '), e.music ? 'music ✓' : 'music: random');
console.log(`\n${manifest.pool.length} songs in the pool, ${(bytes / 1048576).toFixed(1)} MB copied`);
if (problems.length) { console.log('\nProblems:'); for (const p of problems) console.log(' - ' + p); }
