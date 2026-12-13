// Every line any character speaks in the game, for recording voices.
//   node tools/voice-lines.mjs   ->  voice/VOICE_LINES.md (the script to read from) + voice/voice-lines.csv (one row per line)
// Each line has a stable id (e.g. pilot.fight.03): name the recording after it (pilot.fight.03.ogg / .mp3 / .wav).
// Ids follow each table's order, so add new lines at the END of a table to keep existing ids (and recordings) valid.
// Then it scans the game's code for anything said out loud that isn't in here, and warns.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSES, CLASS_ORDER, LINES, DEATH_LINES, INSULTS, ENEMY_TAUNTS, URCHID_TAUNTS, THIEVES, JARGON, DOG_BARKS, CHEF_LINES,
  JOE_NOTES, BROTHER_NOTES, TRANSPONDER_NOTE } from '../shared/sim/data.js';
import { URCHID_CLASS_LINES } from '../shared/sim/urchid-lines.js';
import { HECKLES } from '../shared/sim/classes.js';
import { URCHID_UP_LINES, URCHID_DOWN_LINES } from '../shared/sim/ai.js';
import { PARTY_LINES, BIRTHDAY_LINES } from '../shared/sim/party.js';
import { LIZARD_LINES } from '../shared/sim/critters.js';
import { BONES_LINES } from '../shared/sim/reactor.js';
import { MARK_LAUGH } from '../shared/sim/combat.js';
import { JOE_PAGES, BROTHER_PAGES } from '../shared/sim/story.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'voice');
const pad = (n) => String(n).padStart(2, '0');
const who = (cls) => `${CLASSES[cls].def} the ${CLASSES[cls].name}`;
const owner = (ability) => CLASS_ORDER.find((k) => Object.values(CLASSES[k].abilities).includes(ability));

const WHEN = {
  idle: 'Now and then, walking around the ship', fight: 'During a fight', kill: 'Right after a kill', hurt: 'Low on health',
  dock: 'An enemy ship docks', fire: 'The ship is on fire', death: 'Knocked down (flips over, tongue out)',
};

// ---- the lines said straight from the code (not from a table): [voice key, line id, situation, lines]
const ability = (id, lines, when) => [owner(id), id, when || `Uses ${id}`, lines];
const INLINE = [
  ['pilot', 'undock', 'Undock countdown (nobody else called it)', ['Undocking in 12 seconds! Everybody back aboard!', 'Undocking in 15! Finish up!']],
  ['pilot', 'notready', 'Tries to undock with crew still on the other ship', ['Hold on, not everyone is back aboard!']],
  ['pilot', 'ram', 'Rams an enemy ship', ['HAHAHAHA! Hold on to something!']],
  ['pilot', 'escape', 'Escape: cutting the tunnels', ['Cutting the tunnels! Hold them off!']],
  ['pilot', 'burnengine', 'Burns an engine to escape', ['SORRY, ENGINE! PUNCH IT!']],
  ability('rally', ['Hold together, crew! DOUBLE TIME!'], 'Rallies the crew'),
  ability('lockdown', ['Locking it down!'], 'Locks down the vault'),
  ability('deepclean', ['Spotless! ({count} messes)', 'Already spotless.'], 'Deep clean ({count} = how many messes were cleaned)'),
  ability('tnt', ['FIRE IN THE HOLE!'], 'Throws TNT'),
  ability('scarecrow', ['Git em, crows!', 'Scarecrow up!', "Ol' Straw-Pete will watch this door."], 'Plants a scarecrow'),
  ability('feast', ['Mmm. Dirt-fresh.'], 'Eats from the farm'),
  ability('howl', ['AWOOOOOO'], 'Howls'),
  ability('recall', ['Come back!', 'Everybody, come back!'], 'Recalls monsters (one / several)'),
  ability('summon', ['Go, {monster}!'], 'Sends out a monster ({monster} = its name)'),
  ability('c4', ['Fuse is lit.', 'Fuse is lit. Stand back from the door.'], 'Plants C4 (anywhere / on a door)'),
  ability('detonate', ['Boom.'], 'Sets off remote mines'),
  ability('tank', ["Q branch, you've outdone yourselves."], 'Deploys the mini tank'),
  ['mrclean', 'kart', 'Hops on the Speeeeedy Cleaning Kart', ['Speeeeedy!']],
  ['agent', 'disguise', 'Puts on an enemy disguise', ["Nobody look at me. I'm one of you."]],
  [owner('phase'), 'wallstuck', 'Comes out of phase stuck inside a wall', ["The wall! I'm IN the wall!", 'Wrong dimension! WRONG DIMENSION!', 'Oh no. Oh no no no. Wall.']],
];

for (const [key, , when] of INLINE) if (!CLASSES[key]) throw new Error(`No class owns: ${when}`);

/** Every voice and what it says: { key, name, desc, groups: [{ id, when, lines, note }] } */
const voices = [];
const voice = (key, name, desc) => { const v = { key, name, desc, groups: [] }; voices.push(v); return v; };
const group = (v, id, when, lines, note) => { if (lines?.length) v.groups.push({ id: `${v.key}.${id}`, when, lines: [...lines], note }); };

// ---- the crew (one voice per class)
for (const cls of CLASS_ORDER) {
  const v = voice(cls, who(cls), CLASSES[cls].blurb);
  const L = LINES[cls] || {};
  for (const kind of ['idle', 'fight', 'kill', 'hurt', 'dock', 'fire']) group(v, kind, WHEN[kind], L[kind]);
  if (cls === 'scientist') group(v, 'jargon', 'Idle chatter (instead of the usual idle lines)', JARGON);
  if (cls === 'dog') group(v, 'bark', 'Idle, and when pouncing', DOG_BARKS);
  if (cls === 'chef') group(v, 'cook', 'A meal is ready (also idle chatter)', CHEF_LINES);
  group(v, 'death', WHEN.death, DEATH_LINES[cls]);
  group(v, 'bones', 'Flung home by a reactor blast, landing as a pile of burning bones', BONES_LINES);
  for (const [key, id, when, lines] of INLINE) if (key === cls) group(v, id, when, lines);
  if (cls === 'urchid') {
    group(v, 'heckle', 'Left mouse: quick jabs at whoever is nearest', HECKLES);
    INSULTS.forEach((tier, i) => group(v, `insult${i + 1}`, `Q: a full insult (tier ${i + 1} of ${INSULTS.length}: deeper and nastier as the run goes on)`, tier));
    group(v, 'follow', 'Gets out of the chair to follow someone around ({name} = who)', URCHID_UP_LINES, '{name} is the crew member being followed.');
    group(v, 'sitdown', 'Gives up following and goes back to the chair', URCHID_DOWN_LINES);
    for (const t of CLASS_ORDER) if (URCHID_CLASS_LINES[t]) group(v, `roast.${t}`, `Q roast aimed at the ${CLASSES[t].name} ({name} = their name)`, URCHID_CLASS_LINES[t], '{name} is the target\'s name.');
  }
}

// ---- everyone else
const boarders = voice('boarder', 'Enemy boarders', 'The monsters and enemy crews that board the ship. One gruff, rowdy voice for all of them (or a few).');
group(boarders, 'taunt', 'Spotting a fox to fight', ENEMY_TAUNTS);
group(boarders, 'urchid', 'Spotting the Urchid in its lounge chair', URCHID_TAUNTS);
group(boarders, 'mark', "An agent's mark, hit by anyone but the agent", [MARK_LAUGH]);
group(boarders, 'insulted', "Wandering into the Urchid's lounge once it has the Golden Throne", ['How DARE you!', 'I have never been so insulted!', '*sobs*', 'That is SO mean!']);
for (const T of THIEVES) group(voice(`thief.${T.id}`, `${T.name}`, `A thieving crew that comes for the vault (${T.name.toLowerCase()}).`), 'say', 'Chattering while they raid the vault', T.says);
const eater = voice('shipeater', 'The Ship-Eater', 'A huge creature that chews through the ship. Booming, ALL CAPS.');
group(eater, 'hungry', 'Heading for a room to eat', ['HUNGRY.', 'THAT ROOM LOOKS CRUNCHY.', 'NOM. NOM. NOM.', 'MORE SHIP.', 'I EAT SHIPS. YOU ARE A SHIP.']);
group(eater, 'eat', 'Swallows part of the ship', ['*GULP*', 'DELICIOUS SHIP.', 'MORE.', 'BURRRP.']);
group(voice('virus', 'The virus swarm', 'Tiny things that multiply. Shrill.'), 'spawn', 'Multiplying', ['AAAAAAH!', 'EEEEEEE!', 'MORE OF US!', 'AAAH AAAH AAAH!']);
group(voice('lizard', 'Suicide lizards', 'Lizards with dynamite strapped to them. Unhinged, joyful, LOUD.'), 'charge', 'Lights the fuse and charges', LIZARD_LINES);
const joe = voice('joe', 'Joe (Zap\'s big brother)', 'Went down the tunnel first. Found alive near the bottom on the brother path.');
group(joe, 'found', 'The crew reaches his pod', ['ZAP?! You CAME! Get me out of here!']);
group(joe, 'bomb', 'Throwing bombs while he follows you home', ['Eat this!', 'Bomb out!', 'Not my door!']);
group(joe, 'radio', 'His voice on an old radio (the Radio Pocket lead)', ["Zap. If you can hear this, don't come to the bright tunnel. Or come. I don't know. I'm bad at advice. Just bring the good wrench."]);
group(voice('partyguest', 'Party guests', 'Friendly foxes throwing a party on a ship that docks with you. Cheerful.'), 'say', 'Partying', PARTY_LINES);
group(voices.find((v) => v.key === 'partyguest'), 'birthday', 'At the -4444km birthday party', BIRTHDAY_LINES);
group(voice('ally', 'Ally captain', 'Another ship that hails the pilot to team up.'), 'hail', 'Hailing the pilot', ["We've been tracking that lot for a while. They're bad news. Want to team up? We'll dock alongside and bring our guns.", 'Coming alongside! Keep them busy!', 'Good hunting, foxes!']);

// ---- optional: what Joe wrote (read on screen; record it if you want it narrated)
const notes = voice('joenotes', "Joe's notes and journal (optional narration)", 'Written, not spoken: notes, journal pages and wall scratchings. Record only if you want them read aloud.');
group(notes, 'note', 'Notes found at stops (in order)', JOE_NOTES.map((n) => n.text));
group(notes, 'page', 'Journal pages / wall writings (in order)', JOE_PAGES.map((p) => p.text));
group(notes, 'pagehook', 'The line under each of those pages', JOE_PAGES.map((p) => p.hook));
group(notes, 'pod', 'The message pod (with the transponder number)', [TRANSPONDER_NOTE]);
group(notes, 'brother', 'Pages found on the brother path (in order)', [...BROTHER_NOTES, ...BROTHER_PAGES]);

// ---------------------------------------------------------------------------- write it out
const rows = [];
for (const v of voices) for (const gp of v.groups) gp.lines.forEach((line, i) => rows.push({ id: `${gp.id}.${pad(i + 1)}`, voice: v.name, key: v.key, when: gp.when, line }));
const total = rows.length, spoken = rows.filter((r) => r.key !== 'joenotes').length;
const csv = (s) => `"${String(s).replace(/"/g, '""')}"`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'voice-lines.csv'), '﻿' + ['id,voice,situation,line', ...rows.map((r) => [r.id, r.voice, r.when, r.line].map(csv).join(','))].join('\r\n') + '\r\n');
const md = [
  '# Do I Go? — every spoken line', '',
  `${spoken} spoken lines across ${voices.length - 1} voices, plus ${total - spoken} optional narration lines from Joe's notes.`, '',
  '**How to record:** name each recording after its id, e.g. `pilot.fight.03.ogg` (ogg, mp3 or wav). One line per file. Leave a little silence at each end.',
  'Placeholders in `{braces}` are filled in by the game: `{name}` is a crew member\'s name, `{monster}` a monster\'s name, `{count}` a number. Record those lines with a short pause where the word goes (or skip them; the game can show text without a voice).',
  '`*stage directions*` (like *sniffs suspiciously*) are sounds to perform, not words.', '',
  '## Voices', '', ...voices.map((v) => `- [${v.name}](#${v.key.replace(/\./g, '')}) · ${v.groups.reduce((a, g) => a + g.lines.length, 0)} lines`), '',
  ...voices.flatMap((v) => [`## ${v.name}`, `<a id="${v.key.replace(/\./g, '')}"></a>`, '', `*${v.desc}*`, '',
    ...v.groups.flatMap((gp) => [`### ${gp.when}`, gp.note ? `_${gp.note}_\n` : '', ...gp.lines.map((l, i) => `- \`${gp.id}.${pad(i + 1)}\` ${l}`), '']), '']),
].join('\r\n');
fs.writeFileSync(path.join(OUT, 'VOICE_LINES.md'), md);
console.log(`${spoken} spoken lines (${voices.length - 1} voices) + ${total - spoken} narration lines -> voice/VOICE_LINES.md, voice/voice-lines.csv`);

// ---------------------------------------------------------------------------- the recordings
// Recordings live in client/assets/voice/<voice>/<id>.ogg|mp3|wav. The game's manifest says which line each one is.
const REC = path.join(ROOT, 'client/assets/voice');
const byId = new Map(rows.map((r) => [r.id, r]));
const recorded = {}, strays = [];
if (fs.existsSync(REC)) for (const dir of fs.readdirSync(REC, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const f of fs.readdirSync(path.join(REC, dir.name))) {
    const m = f.match(/^(.+)\.(ogg|mp3|wav|m4a)$/i); if (!m) continue;
    const r = byId.get(m[1]);
    if (!r) { strays.push(`${dir.name}/${f}`); continue; }
    recorded[r.id] = { voice: r.key, text: r.line, url: `assets/voice/${dir.name}/${f}` };
  }
}
fs.mkdirSync(REC, { recursive: true });
fs.writeFileSync(path.join(REC, 'manifest.json'), JSON.stringify({ lines: recorded }, null, 1) + '\n');
const perVoice = {};
for (const r of Object.values(recorded)) perVoice[r.voice] = (perVoice[r.voice] || 0) + 1;
console.log(`Recordings: ${Object.keys(recorded).length} (${Object.entries(perVoice).map(([k, n]) => `${k} ${n}/${rows.filter((x) => x.key === k).length}`).join(', ') || 'none yet'}) -> client/assets/voice/manifest.json`);
if (strays.length) { console.warn(`⚠ ${strays.length} recording(s) don't match any line id:`); for (const s of strays) console.warn('  ' + s); }

// ---------------------------------------------------------------------------- did we miss anything?
const known = new Set(rows.map((r) => r.line));
const missing = [];
for (const f of fs.readdirSync(path.join(ROOT, 'shared/sim')).filter((x) => x.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(ROOT, 'shared/sim', f), 'utf8').split(/\r?\n/);
  src.forEach((ln, i) => {
    if (!/\bsay\(g, |t: 'say'|downCrew\(g, c, g\.rng/.test(ln) || /export function say/.test(ln)) return;
    for (const m of ln.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const s = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'");
      if (s.length < 4 || /^[a-z]+$/.test(s) || s.includes('{name}') || /^\$\{/.test(s) || /^\w+: "/.test(s)) continue;   // (log quotes aren't speech)
      const norm = s.replace(/\$\{[^}]*\}/g, '');
      if (![...known].some((k) => k.replace(/\{[a-z]+\}/g, '').includes(norm.replace(/\(\s*messes\)/, '')) || k === s)) missing.push(`${f}:${i + 1}  ${s}`);
    }
  });
}
if (missing.length) { console.warn(`\n⚠ ${missing.length} spoken string(s) in the code aren't in the transcript:`); for (const m of missing) console.warn('  ' + m); process.exitCode = 1; }
else console.log('Every say() in the game code is covered.');
