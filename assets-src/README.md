# Old game assets

Raw media pulled from the Ludum Dare source zips in `ReleasedOtterGames/oldEntries`.
Only images, sounds, Tiled maps, Aseprite/Paint.NET sources and notes were kept;
`bin/`/`obj/` copies, code and executables were left in the zips. Nothing here is
served as-is: the game copies the files it uses into `client/`.

Each folder is meant to become one encounter **theme**: enemy crew sprites, palette,
decor objects, sounds and a bitmap font.

| Folder | Game | Theme material |
|---|---|---|
| `zilch` | Zilch (LD45) | wolf, grandma with walker, cars, UFO saucer, forest tiles, lamp post, house |
| `ppbbfftt` | PPBBFFTT Mining HA! (LD48) | "EAT"-hat gator boss, ghost, mole boss, wizard miner, bombs, gems, keys, cave doors |
| `puppyups` | Puppyups (LD43) | smog monster, lab-gun scientists, grapple, spinning alarm light, plants |
| `reflux` | Super Reflux Powergrid Defense (LD39) | Tesla towers, generators, angry fridges, scary girl, power cells, explosion |
| `thatscrazy` | That's Crazy What (LD46) | agents in black, crashing UFO, jet, microwave, crates, carts, lab/hangar doors |
| `giraffe` | Giraffe Roller (LD47) | rolling giraffe, power plant, water tower, rockets, concrete blocks, acacia trees; voiced boss lines |
| `kelly` | Kelly's Marvelous Adventure (LD41) | blue cats, cat UFOs, farmhouse, evil tree, old man, wagons, sap bombs; voiced girl/old-man lines |
| `loose` | LOoSE sLOTS (LD44) | slot machines and slot-machine people, top-hat green boss, snipers, red truck, coins |
| `plushie` | Plushie Unicorn (LD42) | unicorn plushies, airdrop and radio plushies, purple orb bullets, gym floor |
| `cake` | All I Want Is This Cake (LD49, LibGDX) | shadow birds, cake-eater, black elephants, polar bears, elevator, cracked-glass tiles; title/win/lose/calm/rain music |
| `furballs` | Holy Furballs (LD50, LibGDX) | blue furball, turret, glass panes, dust and boom strips; menu music |
| `hamster` | Hamster Defense (LD51, LibGDX) | hamster in a wheel, weasels, cannon turrets, "the core", tesla charge, explosion; game + menu music |
| `snowmen` | ...---... SoS: Save Our Snowmen (deployment build) | top-hat snowman walk strips (4 directions), snowman death burst, snow background, pixel font sheet |
| `ursplaticus` | Ursplaticus (deployment build) | yellow and orange splat-creature animation sheets, giant mining dump truck, cave tilemap; drop/laugh/pickup/ploik/splat sounds |
| `herderer` | Animal Herderer | top-hat purple-suit herder animations, fox strip, farm tiles (dirt, grass, fences); kitchen/glass/tin ping sounds, chat sounds |
| `prehistech` | Prehistech (LD36) | gold "Moi" idol creature, cat statue, big rolling rock, bone assault rifle, ball cannon, caveman player; roars, shots, power-ups |
| `catstime` | Cats Time (Flash/FlashPunk) | top-hat Bob, fan boss eye, nixie-tube digits, glowing Start/Done/Reset/Change buttons, cat player strips; hover/press/click sounds (MP3) |
| `spacemonster` | Space Monster, Represent! (LD33) | green space monster strips, redshirt and soldier enemies, cave, flower bushes, jar of life; alien sounds |
| `saneedling` | Saneedling (LD34) | seed-to-plant growth strips, park furniture, garden tiles, phase cards; GardenSong + MenuSong (large WAVs) |
| `storks` | Storks Delivery Service (LD53, LibGDX) | stork player, evil dogs, kittens; menu + game music |
| `prisoner32` | Prisoner 32 (LD54, LibGDX) | wolfman boss, evil dogs, guard with pink poodle, candy and cake pickups, jail cells, many explosion sheets; voiced Mr. M lines, music |
| `firefest` | Fire Festival (LD55, LibGDX) | blonde fire-mage player, wolf, lambs, wizard, safehouse, portals; lots of voiced lines, ambience, music |
| `digdown` | Dig Down Dude (LD57, LibGDX) | drill, cannon, gems (ruby/sapphire/topaz/amethyst), ores, food, exit/store doors, miner; two songs |
| `rastic` | Rastic Rush (LD58, LibGDX) | pink angry enemyThing, students, gems, cafeteria, rocket-ship logo, halo, portal; voiced lines, music, night ambience |
| `loadcd` | Load CD, Save City (LD60, LibGDX) | rainbow CDs, CD player, domed city, cactus, tree, printer head/arm; disk sounds, music, ambience |
| `chalinkamachoo` | Chalinkamachoo (Flash) | armored megaboss, minions, fire/ice arrows, bells, grass blocks; voiced boss taunts ("who rang my bell") |
| `hiyahaystack` | Hiya Haystack (Flash) | haystack hero, grandpa, coloured pedestals, gates, key blocks, hay fire, portals |
| `yogo` | Reactor Tank Defense / YOGO (Flash) | reactor, coloured tanks, cannonballs, upgrade station, wave cards; wave-start voice lines |
| `ld27` | LD27 (Flash) | coloured spiders and bullets, thrones, coloured doors, energy/slime balls, horse sounds |
| `cookiecaper` | Cookie Caper (Flash) | kittens, evil sister, mom boss, cookie jar, oven, flies, flippies, TNT, bubbles; a song |
| `minimallism` | Minimallist (Flash) | Bob the vendor, store bosses (art, books, clothing, donut, doll, jewelers), ninja, rocket launcher, item icons |
| `evolution` | Candevolution (Flash) | candy man, fat guy, red/yellow bosses, dragon, cat, elevator, lollipop, candy cane |
| `agent` | Agent 007253859 (LD52, LibGDX) | agents in black, evil plane, harvesters, trucks, radioactive drums, kittens, the big pistol; Mood + title music |

## Notes

- Music only exists in the LibGDX games: `agent` (Mood, titleMenu), `hamster` (gameMusic,
  menuMusic), `furballs` (menu), `cake` (titleScreen, winScreen, loseScreen, calm, rain).
  The XNA-era games have none; `giraffe/.../CricketAmbience.ogg` is their only long loop.
  Duplicate `.wav` masters of songs that also ship as `.ogg` were dropped (still in the zips).
- Fonts: the LibGDX games have real BMFont `.fnt` + `.png` pairs. The older games have white
  bitmap letter sheets (`WhiteLettersAndNumbers.png`, `WhiteNumbers.png`) to turn into pixel fonts.
- `snowmen` sprites use solid cyan (`#00FFFF`) as the transparent colour, not alpha: key it
  out when importing.
- `ursplaticus/fonts/Ubuntu-M.ttf` is the Ubuntu font, not original art. It may be bundled,
  but only with `ubuntu-font-licence-1.0.txt` kept beside it.
- More music: `loadcd`, `rastic`, `digdown`, `firefest`, `prisoner32`, `storks` and `saneedling`
  each have their own songs. Saneedling's two songs are uncompressed WAV (about 45 MB); convert
  to OGG before shipping (no ffmpeg on this machine yet).
- The libGDX logo images bundled into the JARs were dropped (they're the engine's, not ours).
- `catstime` and the other Flash games were pulled out of their `.swf` files (bitmaps and event sounds only; FlashPunk's own
  debug-console icons were dropped).
- **Left out on purpose:** `BulbyDino_v0000.zip` is a Bubble Bobble fan game. Its sprites are
  credited NES rips and its music is the Bubble Bobble soundtrack, so none of it is extracted
  here. Its original sound effects are the same files as `prehistech`'s.
- Art style: low-res pixel art (16–50 px characters), hard edges, flat saturated colours,
  horizontal frame strips, goofy characters, MS-Paint title cards.
