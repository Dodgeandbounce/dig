# Do I Go? — how the game plays

The design doc is the source of truth. This is how each part of it is built, and where to tune it (almost every number lives in `shared/sim/data.js`).

## The loop

Every level (36 from the surface to the core; a full run is well over an hour):

1. **"-1548km below Sea Level"**, then the **enemy mix** for the level (little portraits with percentages: more kinds the deeper you go, sometimes a **rare** one from further down at 1-3%), then **DIG!** Once a run the mix is a single enemy at **100%**: the Ship-Eater (see Dockings). Sometimes a thieving crew is in the mix too (pirates, thieves, robbers, bandits or hackers).
2. **The descent** (about a minute and a half). The pilot steers from the helm in a first-person tunnel toward the tiny bright light at the core; the tunnel bends now and then and the view banks with it, and its walls get rockier (and, near the core, veined with magma). Outside the ship the dirt streams past diagonally, down and to the right, and swings when the tunnel turns. Chunks of earth swirl past the ship on widening spirals (the way they did in Dig Down Dude) and grit bounces off the front of the hull. Rocks hit the hull; ram a **boulder** and the big chunk comes tumbling out of the dirt a second later and slams into one spot on the front of the hull (a red ring shows where), cracking or holing it and rattling the room behind it, creatures dig in (more often the deeper you are), gem veins and fuel pockets pay out if you fly through them. *Shift* boosts (burns fuel twice as fast). Run out of fuel and you're **stranded**: call a fuel drop for 60, and every ship nearby hears it.
   Meanwhile the **auto-feeders** rain gems, ore and food all over the ship (a bit more in the Feeder Hall), and dirt filters in through the roof. There's a limit to what each layer gives before the seam is mined out.
   Ships can **ambush** you mid-descent; when that's dealt with you go back to piloting.
   **Random events**: on most layers something happens on the way down, and the deeper you go the likelier it's bad. Good: a **trader** pulls alongside for a minute (missiles and scrap both ways, and guns you can't buy at any port, like the **fire gun** that sets their rooms burning so their crew has to stop and put it out), a lucky gem seam, a candy cave, **giant strawberries** rolling in (they squash, but they drop food), or a distress signal that just says **"Do I Go?"** (help, and it's grateful survivors... or bait). Bad: a fire, an **engine shaking itself apart** (this is why you want more engines), an **army of storks** that run really fast and peck hard, a **screaming virus** in the storage hold that splits every few seconds (if they fill a room, the room bursts), **rock monsters** (all health, slow, melee), **tentacle things**, and **burrowing worms** that pop in and out of the hull, eating a fresh hole every time, until somebody kills them.
   **Candy** pops up around the ship every so often: green = faster, red = faster trigger, blue = longer range, yellow = double gold per kill, white = a **lightning chain gun** (bolts jump from enemy to enemy until it runs dry), and the flashing rainbow one is all of it at once.
   Fuel goes faster than it used to, and faster still the deeper you are.
3. **The fork.** The pilot picks the next stop: enemy dig-ships, port, fuel depot, creature nest, deep city, repair dock. A port is always offered if you haven't seen one in two levels. There is no "read a note" stop: **Joe's notes turn up wherever you go** (in a dead boarder's pocket, pinned up at the dock, scratched into a nest wall...).
4. **The stop** — a fight or a shop — then the next level.

Early on, **warnings scratched into the tunnel walls** tell you it only gets worse ("It was easy at first, but we are barely able to hold together. BE YE WARNED!"): build the hull and defenses while it's easy.

The host can pause any time (Esc). Story beats pause the world.

**Votes are for players**, never bots ("Do I go?" is not a bot thing). With several players aboard:
- **The fork**: every player votes (the pilot's counts 3x). It goes when everyone has voted, or 40 seconds after the first vote if somebody's away. If nobody picks for two minutes the ship just drifts into a tunnel.
- **Important story beats** (distress signals, the big "Do I go?" choice, Joe's journal) need **everyone's vote** too: most votes wins, ties go to the pilot, and it closes on its own 45 seconds after the first vote. Plain notes close for everybody as soon as anyone reads on.
- Once you've voted, your vote window **shuts itself** so you can go defend the ship (the world runs again once anyone has voted on a story beat); a pulsing "You voted · waiting on N more" button brings it back.
- **Players show their own usernames** on their crew members, so you can tell your friends apart; the bots keep the crew's own names (and get them back when a player leaves or switches).
- A new crew member signing on gets a big **"NEW CREW MEMBER"** card across the screen.
- XP you could spend sets off a flashing **"XP to spend! Press Tab"** reminder with a countdown bar; it goes quiet, then comes back for as long as the XP sits there.

## Playing together: the lobby and the tutorials

- **Commission a ship** and it opens a **lobby**: friends see it in the ship list ("lobby: join in!") and join. Nothing ticks yet.
- Everyone **picks a starting class**: any of the 17, one player each (a newcomer gets one nobody has). The run starts with every picked class aboard, its room built, and each player in the one they picked; bots play the rest.
- **Tutorials** while you wait: pick any class and run its tutorial. It's the real game on a quiet ship (nothing digs, the rest of the crew stands by), one step at a time: walking, dashing, your weapon on a training dummy, doors, fixing things, sealing up with L, the menus (Tab, C, M, Esc); then every one of that class's ability keys, its post, and a small boarding party to finish. The basics are skipped the second time round. Your browser remembers which ones you've done, and the lobby shows everyone who hasn't run the tutorial for the class they picked (⚠ no tutorial), with a big warning (and a "you really should" check before you ready up) if that's you.
- **Ready up**, and once **everyone aboard is ready** the host **launches** the run. If the host launches while you're mid-tutorial, it ends and you're on the ship.
- Restarting a run takes the ship back to the lobby, so everyone can pick again.

## The ship

- Built from **rooms** on a grid (up to 11×6 slots), one slot = 10×7 tiles. Some rooms are bigger: the **Dirt Farm is 2×2 slots** and **Crew Quarters 2×1**. The **bridge is smaller** (the pilot only needs the helm): a short hallway takes the rest of its slot. Every shared stretch of wall gets a **door** (big rooms get several). Every doorway is a **double door** (two tiles wide: one was just too narrow); both halves open and shut together. Doors open and close **slowly**. Bots go round a door somebody shut if there's a way round (and open it if there isn't). Consoles sit in the back corner of each room, clear of the doors.
- A **walkway runs around the whole ship** (inside the outer hull), and every room on the edge has a door out to it. Four heavy **blast doors** cut the walkway into sections: they're open until someone shuts them, and each one shuts as a whole (all its tiles at once).
- **Doors toggle**: press E to shut a door (boarders have to smash through) or prop it open (anyone can walk through, them too).
- You start with a used two-person digger: Engine Room, D-Weapons Bay, Feeder Hall, Bridge, Bubble Generator, the Urchid's lounge and a **Water Vat**.
- **It keeps growing**: every crew member who joins brings their room (Kennel, Galley, Vault, Lab...), and ports sell more: extra engines, storage, crew quarters, feeder halls, Power Cores. You choose where each one goes.
- Every room has a **system** at its station. Systems take damage and go **offline** at 0 (no helm = drifting, no D-weapons = no ship fire, no bubble generator = no shield, no lab = no research...).
- **Power**: the ship has a bank of **power cells** (5, plus 3 per working Power Core). The scientist routes them at the lab between **engines** (speed, and an 8% chance per cell to dodge enemy fire), the **bubble** (recharge speed), **weapons** (every gun needs its power to fire), **internal systems** (feeders, research) and the **galley** (better meals; the fancy recipes need it). Allocated power never runs out, but anything without cells can't run its extras. Without a scientist (or with a bot one) the cells spread themselves where they're needed.
- **Guns**: the D-gun comes with the ship. Flak batteries, burst cannons, ion lances and rail drivers turn up in wrecks and crates or are sold at ports; they wait in storage until the **missile technician installs them** at the weapons bay (3 rack slots, more with extra weapons bays). The first guns in the rack get power first.
- **Fully destroyable**: doors, interior walls and the hull have HP. Boarders and drillers carve new paths; missiles and rocks blow **breaches** in the hull. Breaches leak dirt (messes, and soil for the farmer), slowly drain the hull, and **bugs crawl in through them** (more often the deeper you go, more during fights). **Bugs attack everyone**, boarders included, and the boarders fight back. A smashed doorway sometimes **caves in** and blocks the way until someone clears the wreckage; other times it's just a gaping hole. A wrecked system can bring wreckage down in front of the room's door. Anything that needs fixing glows softly, even in the dark.
- **Fire**: a burning tile hurts whoever stands in it, damages the room's system, and spreads to the next tile (closed doors stop it). You can hear fires crackling, from where they are. Lose an engine and fires break out all over the ship; enemy missiles hitting an already-broken room usually start one. Everyone carries an extinguisher (hold E next to a fire); MrClean puts fires out about four times faster.
- **Fire hoses**: every room has a red hose reel on the wall, fed by the **Water Vat** room. Press E at a reel to grab the hose, hold the mouse to spray (it takes the place of your weapon): the stream knocks fires out about five times faster than an extinguisher, several at once, washes spilt milk away and shoves boarders back. It **kicks back** hard (it's a firehose), only drags so far from its reel, and stops at walls. E again hangs it back up. Spraying drains the vat (240 to start; the gauge on the tank and the WATER meter up top show how much is left). If the vat room's system is wrecked there's no pressure. Bots fighting a fire grab the nearest hose when there's water. **Ports sell water** (a little dear, cheaper at fuel depots), but **only ever ration it up to two-thirds of the vat**: the dashed line on the tank. Ship upgrades: **Bigger Water Vat** (+120 a level, so more to carry) and **Hose Pump** (a harder stream that reaches further, with more kick).
- **Milkshake monsters** (a random event, from layer 3): giant milkshakes waddle in through the hull, and every few seconds **tip right over** (SPLOOSH), slopping ice cream across the floor in front of them before wobbling back up. Spilt milk **puts out any fire it touches**, but it's freezing, sticky and sour: standing in it **hurts every second** and slows you down. It dries up on its own after 20 seconds or so (or hose it away, or MrClean's Tsunami Mop). Hit or shoot them: they **crack** more and more, then **shatter**, spilling whatever's left.
- **Fully repairable**: hold **E** next to anything broken (scrap makes it faster); it whirrs like a ratchet while you work. Engineers fix best — and they fix engines by **hitting them with the wrench** (hold **right-click**, so the keys stay free to dodge while you work). Patching structure also shores up the hull. Repair docks fix everything. Bots fix the consoles they stand at, and a bot that starts a repair stays on it until it's at full health (when it's quiet, they see to anything that isn't). Nobody gets stuck inside a wall that's rebuilt on top of them.
- **Fully upgradeable**: ship upgrades at ports (plating, bubble layers, D-gun, D-missile, Repair Drones (the hull and damaged systems slowly mend themselves, all the time), feeders, fuel tank, water vat, hose pump), guns, Power Cores, research in the lab, and personal stars (Tab).
- **Air currents** are their own layer, and **only the Jorbal can see them**: every open tile of the ship has a little arrow, and all of it flows, along random winding paths, to **one or two spots** on the ship (picked when the next dig starts; they swirl). The paths shuffle with every docking (and reach into a docked ship). Bubbles drift along with it (and the Jorbal rides the bubbles).

## Dockings

- **You see them coming**: enemy dig-ships drill toward you, above or below, for a few seconds before they latch on, each with a big drill on its nose. They come in **all shapes**: crooked L and T hulls, snakes, blobs, big double holds and long **thin crawlways** between rooms. Then each one blows a hole in your outer hull and runs a tunnel in. Shallow, it's one ship (sometimes two); deeper, two or three at once, and near the core four, five, even **six** if our ship is big enough to give them room, arriving one after another. More ships = more holes = more ways in.
- **Ships out of the old games**: about half the ships that come for us are one of commanderstitch's old games (33 of them: Zilch, PPBBFFTT Mining HA!, Puppyups, Cookie Caper, Chalinkamachoo, Prisoner 32, Fire Festival...), the ones you haven't met yet first. Their boarders (and the hired guns at their stations) are that game's own characters, drawn from its own sprite sheets (a sheet that's all greys gives every enemy off it its own random colour, eyes and teeth left white), and they fight, hurt, taunt and die with its own sounds. Step aboard one (or into its tunnel) and **its music** takes over; a game that never had any music gets one of the others' songs at random. The rest are the usual random diggers.
- **Every enemy ship flies a flag** in its **display room** (a red carpet, a rope barrier and a plaque): a themed ship's flag is its game's colours with one of its crew in the middle, a random digger's is a random banner. Wreck the display and the flag comes down: scrap for us, and their crew loses heart (-10% damage). Our missiles don't waste themselves on it.
- **Sealing is your call**: press **L** to seal every door (boarders have to beat their way through; so does anyone without **clearance**: Pilot, Engineer, Guard, Scientist, Vaelift, Agent), or prop the doors to the fight open so the fighters can get at them. (An all-bot crew seals automatically.)
- **Lots of enemies, from the very first docking**: boarders pour in from each ship's crew quarters (up to ~70 alive at once). Shallow ones are pushovers; deep ones are brutal, and every type rolls its own stats. When nobody is close by, boarders head for the **nearest room and wreck its system**; about a third of them **smash straight through the walls** to get there. **Thieves** go for the vault and run home with your gems; thieving crews (**pirates** going "har har har", thieves, robbers, bandits, and **hackers** who pop our doors open, sealed or not) come for nothing else, and drop the gems when they're killed. They **shout insults** at the foxes (and have special contempt for the Urchid).
- **The Ship-Eater** (the main event): once a run, the enemy mix says **100%** and a single huge, heavily armoured thing comes aboard alone. It chews a tunnel straight through the walls to the nearest room and **swallows it**: the system is gone, the room is wreckage, the hull takes a bite, and it grabs our scrap. It gets bigger and meaner with every meal, and it eats **any** ship: other docked ships too (even its own ride, when there's nothing else). It can't be captured, it doesn't surrender, and nobody goes home until it's dead. It drops everything it ate.
- **Vaults on their ships**: once 013 is aboard, enemy ships start keeping a **vault behind armoured doors**. Nothing opens them but **C4**. The loot inside is heavy: the chameleon can vent in and out, but can't carry it.
- **Ship vs ship** fire goes straight through the dirt, and you can watch it: D-missiles fly like missiles (fins, flame, smoke trail, a rocket scream), and the D-gun fires big brass shells with a glowing laser tip. Each ship sits inside its bubble (a faint dome while it has layers): a shell the bubble stops dissolves in a flash, and the hit ripples out across the bubble like a drop hitting water.
- **Ship vs ship** is the weapons bay's fight (or the pilot's, if there's no Missile Technician aboard): they pick which enemy room our guns and **D-missiles** hit. Bubbles block most guns (not missiles, not the rail driver; flak and ion strip them fast). Lose the weapons bay and we can't fire. Lose the bridge and we can't escape or undock. Lose an engine and the ship catches fire.
- **Escape**: the pilot can cut the tunnels and run (14 seconds with one engine, faster with more). When the hull is nearly gone, the pilot can **burn out an engine** instead: we're gone at once, guaranteed, and the engine is wrecked (and on fire).
- **You can board them.** Their doors don't open for you — smash through. Wreck their systems at their stations.
- **Victory**: destroy their hull (it breaks apart), wreck their bridge + engine or bridge + guns (they surrender), or kill their whole crew. Out of boarders and losing? They flee (not without a bridge).
- **Loot**: a ship that surrenders is yours to strip. Go over and press E on the crates (sometimes there's a gun inside). **Only the pilot undocks**; if anyone's still over there, the pilot gets a warning, and on the second signal laughs and yanks them back aboard. A bot pilot gives everyone about 50 seconds. **Staying is a gamble**: after a while something bigger hears the commotion, and the longer you stay the likelier it shows up (a bigger ship, more of them).
- Fog of war: you only see inside rooms where someone from the crew is.

## The story

- **Joe's notes** turn up wherever you stop (every few levels). Each one gives something (scrap, an upgrade, a free engine room blueprint, money) and they get more chaotic as you go.
- Somewhere between 1/3 and 2/3 of the way down, a message pod hits the hull: the crew is changing, Joe escaped, and here's a **transponder ID** (and a note for the pilot: only you need to write it down). The pilot types it into the targeting computer at the next fork to reveal Joe's derelict ship.
- Joe's ship: skeletons, loot crates, and the journal on the bridge. Read it... and the Changed wake up.
- **Do I go?** Follow Joe (much harder: deeper enemies, more of them, crazier notes) or take the easier main shaft.
- Brother path: near the end there's Joe's pod, with creatures scratching at the door. Reach him and he follows you home; get him aboard and he joins as an NPC who throws bombs and fixes doors like a legend.
- **The core**: the Hive docks with you, and one of two things is waiting in it (random each run): **the Core King**, who stays in its lair throwing fire and spawning its brood, or **the Leviathan**, who climbs out and **walks straight through our walls**, crushing everything to dust and leaving wreckage behind it. Kill it to reach the center of the world.
- **The island**: the dirt opens onto a warm sea, and in the middle of it, an island. The ship beaches itself, the gangplanks drop, and everyone can walk out onto the sand and explore (palm trees, huts, treasure chests) while the credits roll. Then the scores. Save Joe and your score gets the **💪🤝💪**.
- **The leaderboard** (first screen and lobby) lists every finished run, solo and online: click one for who played, how deep they got, kills, gems, the crew and their stars. High scores are also kept in the browser.

## The 17 classes

Every ship starts with Zap (Pilot), Angie (Engineer) and the Urchid, who's always aboard (a bot heckling from its lounge unless somebody plays it). You start as Zap or Angie, or as the Urchid (solo and online; it comes with a big warning that it's a troll class, and anyone can switch to it later from the crew menu). New classes join **two at a time** as the story goes (at ports, or freed prisoners after you beat a ship); the whole crew is aboard a bit past halfway down. **Switch to any crew member nobody else is playing, any time** (C, or the pause menu): a bot keeps your old job going, so every station is always crewed. Everyone talks: each class has its own lines for wandering the ship, fighting, kills, getting hurt, dockings, fires, fixing things and winning.

**The health tree** (Tab, under your class stars): for when you need to be tankier. **Vitality** (+12% max health a star) first; **Thick Skin** (4% less damage a star) opens at Vitality 2 and **Second Wind** (out of the fight for 4s, you mend 0.8% of your max health a second, per star) at Vitality 4. Eight stars each, paid for with XP on their own price ladder, so health never makes your class stars dearer. Bots put about a quarter of their stars into it.

**Experience**: personal upgrades (stars, Tab) cost **XP**, and you earn XP by doing your job: flying, repairing, putting out fires, cooking, sweeping, farming, research, captures, backstabs, kills, looting, and every layer you survive. A blue "+xp" pops up when it counts. **Every star also adds health (+4%) and stamina (+6)**, whatever it went into.

**Going down**: everyone yells in their own voice with a line of disbelief ("This is statistically IMPOSSIBLE!"), flips over and lands belly-up, X-eyed, tongue hanging out. Every enemy species has its own strange death cry. Base repairs for everyone are 10% faster than before. A busy crew member has all but a couple of the 24 stars by the core; people who join later come aboard with some XP to catch up. Bots spend theirs as they go.

**Dash**: Shift is a quick dash with a puff of smoke, using stamina (the little bar under your feet). Melee fighters dash further and faster.

**Makeshift guns** (the Commando builds them at the armory): anyone except the Urchid can pick one up. It replaces your left click with a heavy scrap cannon for a handful of shots, then falls apart into 1 scrap.

Everyone is tougher than before (+40% health), and bullets fly slower (same range), so you can see shots coming. Ship upgrades go to level 10 and class upgrades to level 8, to keep up with the deep enemies.

| Class (default name) | Primary | Abilities | Their game |
|---|---|---|---|
| **Pilot** (Zap) | Blaster | Q evasive maneuvers (at the helm during a docking: enemy D-fire misses for 4s), F rally (everyone in the room moves and shoots twice as fast for 6s) | Steer the descent, pick the route, type the transponder, escape (or burn an engine) |
| **Engineer** (Angie) | Wrench (repairs what it hits) | RMB wrench repair (hold right-click: fix while you dodge with the keys), Q gun turret (scrap; the HUD shows turrets placed / max), F shock trap (scrap) | Keep the engines alive; territory safety |
| **Urchid** (Reeser) | Heckle | Q insult (better ones deeper), F ghost mode (watch through a crewmate's eyes) | Contributes nothing, can't die. Has its own lounge in the middle of the ship: stars go into the lounge chair (unlocked, then ever more ridiculous: cushions, footrest, gold trim, a parasol, massage mode), meaner insults, and a fancier coconut drink. Solo = story mode |
| **Guard** (Keen) | Dual pistols | Q sword lunge, F lockdown (reinforce vault + doors) | Fastest patrol, sees every enemy through walls, protects and grows the vault (bigger payouts) |
| **Chef** (Preeda) | Cleaver (RMB fish slap) | Q knife volley, F frozen fish slap | Cook from pantry food + farm crops, teleport meals: every meal heals (better food heals more, a powered galley more again), plus buffs with small side effects |
| **MrClean** (Buffy) | Axe (bonus vs melee-weak enemies) | Q whirlwind, F deep clean (room spotless, crew speed buff) | Chop things, sweep dirt and gore (E; he sees the grime outlined). A clean ship is a fast ship |
| **Missile Technician** (Bree) | Rockets (RMB chainsaw) | Q rocket barrage | Build D-missiles, pick the target room, fire, install new guns |
| **Commando** (Sargent Stin) | Assault rifle | Q grenade, F TNT | Explosives; mash scrap into makeshift guns for the crew |
| **Farmer** (Dood) | Shotgun (hold RMB: pitchfork jabs that shove everything back) | Q scarecrow (launches crows at anything that comes near; more and harder crows with upgrades), F eat a crop | Zone defense. Scoop dirt that leaks in, plant, water, harvest on the big farm |
| **Scientist** (York) | Jars: poison / acid / explosive / buff | Q swap jar, F power routing (at the lab) | Research, route the power cells, says big words |
| **Dog** (Ruff) | Bite (heals on kills) | Q pounce, F howl (enemies flee) | Incredibly fast, eats food off the floor, dog sense shows footsteps in the dark, heals in its bed |
| **Chameleon** (Needle) | Dagger (from behind: **instant kill**; a shiny knife shows over the back of anything you're behind) | Q cloak (move slowly to stay hidden), F smoke bomb | Vents in every room: press E at one (or point at one) and pick any vent on the map to come out of, ours or theirs |
| **Monster Trainer** (Dyke) | Whip (it cracks) | Q capture cube (weakened enemies, one per type), F summon / recall | Never empty-handed: picks a **starter monster** (grass: roots enemies and heals you; fire: burns, and starts real fires on their ship; water: sprays and washes them back; electric: fast, zaps chain and stun). Captured monsters come out twice as tough and twice as mean; knocked out, they revive in the pen |
| **Jorbal** (Miney) | Blow bubbles | Q big bubble, F burst, Space hop on a bubble and ride the air currents | Trap enemies (they go red and wide-eyed) for a few seconds before they burst out angry. Bump a trapped one yourself to pop it into food (chain the pops); anyone else bumping or hitting a bubble just lets it out, dazed. Only the jorbal sees the air. Wiggle too hard while riding and it all pops |
| **Vaelift** (Bendin) | Vurfenstaff (F: staff / blade / rifle / shotgun) | Q phase into the empty dimension: move much faster, see everything, and **walk through walls** (a countdown floats next to your head; come back inside a wall and you die there with whatever was still in it sticking out), RMB ice cube (blocks bullets) | Premium guard in a khaki undergarment and a black velvet lace-up vest with tails to his feet |
| **Agent** (013) | Walther PPK (a **laser** at mission rank 4) | Q proximity mine, R timed mine, F remote mine (RMB sets them off), G **C4** on a lit fuse (aim at a door to stick it there), Space summon a little **tank** (rank 2) | **Secret missions** slide in as paper reports when ships dock: the mark, a reason, and a **disguise** (their crew's uniform: they don't shoot at you until you shoot). An arrow points the way. When the mark dies, a new report comes in. Meet contacts at ports for more marks |
| **Slot Machine** (Slots) | Fire coins (costs money; they go right through enemies, double damage) | Q roll (crush enemies into coins), F spin (5): wins double your pickups | Literally a slot machine. Wins set off lights and confetti, bigger wins crazier. Jackpot = coin explosion |

## The secret menu (end-game)

Max **every** class star (all three tracks at 8) and the upgrades screen (Tab) shows a gold **Secret upgrades** section: two outrageous powers for your class, three stars each, at 300 / 450 / 600 XP a star. Bots that max out buy them too.

| Class | Secret upgrades |
|---|---|
| Pilot | **Ram Plating** (boulders you ram shatter before they reach the hull: 35/65/100%) · **Top Gun** (1/2/3 extra pistol bullets in a spread) |
| Engineer | **Nanobot Swarm** (every system repairs itself while you're up) · **Turret Overdrive** (+2 turrets and +40% fire rate per star) |
| Urchid | **Golden Throne** (boarders in the lounge are too insulted to stay: they run, and it hurts) · **Coconut Mortar** (lobs coconuts at enemies in sight; technically contributing) |
| Guard | **Fort Knox** (anything hostile in the vault is zapped and stunned) · **Deadeye** (every 5th/4th/3rd shot crits for 5x) |
| Chef | **Five-Star Kitchen** (meals heal 50/100/150% more, buffs last 1.5x/2x/2.5x) · **Flambé** (knives set what they hit burning) |
| MrClean | **Tsunami Mop** (Whirlwind throws a wave: fires, milk and messes nearby are gone, enemies go flying) · **Spotless Aura** (crew near you regenerate; fires near you die down) |
| Missile Tech | **Cluster Warheads** (each D-missile also hits 1/2/3 more of their rooms for half) · **Tactical Nuke** (every 5th/4th/3rd missile: triple damage, the room goes up in flames) |
| Commando | **Air Strike** (grenades and TNT call in 2/4/6 more blasts) · **Rambo** (below half health: much faster fire, less damage taken) |
| Farmer | **Giant Pumpkins** (harvests give extra crops and heal everyone aboard) · **Crow King** (a murder of crows follows you and pecks the nearest enemy) |
| Scientist | **Singularity Jar** (explosive jars suck nearby enemies in first, and hit 50% harder) · **Eureka!** (research 1.5x/2x/3x as fast) |
| Dog | **Cerberus** (every bite hits 1/2/3 extra times) · **Good Boy** (drags downed crew nearby back onto their feet) |
| Chameleon | **Assassinate** (a hit from cloak kills anything under 50/75/100% health; bosses take 4x) · **Venom Tongue** (your hits poison) |
| Monster Trainer | **Legendary Team** (monsters get +60/120/180% health and damage) · **Master Cube** (capture anything under 60/85/100% health) |
| Jorbal | **Mega Pop** (popped bubbles explode) · **Bubble Ward** (crew near you get a bubble that eats the next hit, growing back) |
| Vaelift | **Absolute Zero** (a frost nova every few seconds freezes everything nearby) · **Phase Walker** (phase lasts longer, and coming out inside a wall pops you out instead of killing you) |
| Agent | **Licence to Kill** (marked targets take +100/200/300% damage from everyone) · **Golden Gun** (every 6th/5th/4th PPK shot does 8x) |
| Slot Machine | **Progressive Jackpot** (every win rains gems across the ship) · **High Roller** (coin shots are sometimes free, and hit harder) |

## Gems

Bronze, silver, quartz, gold, amethyst, sapphire and ruby, each worth more than the last (1 to 14 points). Deeper down the rich ones turn up more often. The vault holds a number of gems; ports pay by their total value.

## Enemies

A roster is generated at the start of every run: random names, races, builds and heights, weapons. More types per depth tier, and the weird ones are saved for later: moles, rats, beetles, worms and rival diggers up top; golems, ghouls, crabs and bats next; spiders, slimes and magmites; then squids, crystal things and floating eyeballs; and at the core, the mantle folk and horrors. Builds go from scrawny to **hulking** and **titan**. Weapons: claws, clubs, sacks for stealing, pistols, shotguns, rifles, harpoons, acid spit, lasers, flamers, bombs, drills and mauls. Plus wild creatures (gem mites, tunnel wyrms, shriekers, magmaws, the Changed, gloom spiders, rock lobsters, the Mole Mother), the thieving crews, the things random events bring (storks, rock monsters, tentacle things, burrowing worms, giant strawberries, milkshake monsters, the screaming virus), the Ship-Eater, and the Core King or the Leviathan.

## Sound

Now and then (about a third of the time) a docked ship cranks its music up so loud it **takes over our whole ship**, wherever you are, until it is destroyed or gone. The themed ships bring their own: every one of the old games' sounds (sorted into hurt, death, shooting and taunts by `tools/build-themes.mjs`) and its music. Add another old game: extract it into `assets-src/<id>/`, add it to `shared/sim/themes.js` (its crew's sprite sheets: frame size, row, frame count), and run `node tools/build-themes.mjs` (it copies what's used into `client/assets/themes/` and draws `assets-src/_preview/<id>.png` to check the frame cuts).


Everything is synthesized, aiming for the real thing: guns crack and thump with an echo, explosions roll and rattle, wrenches ring, the whip cracks, repairs whirr like a ratchet, and fires crackle. Voices are synthesized too: every class has its own death yell, and every enemy species its own cry. D-missiles scream away through the dirt, and shells hitting a bubble go bloop. Sounds come from where they happen (left/right, quieter further away). Menus sound like digging: a scoop of dirt when you hover, a shovel clank when you click.

## Tuning cheatsheet

- Pace of the descent: `pilot.js` (`progress += dt * spd / 86`), feeders and the per-layer drop limit in `feeders()` / `dropLimit()`.
- Enemy ships: `enemyLayout()` in `game.js` (shapes, hull, guns, missiles, boarders, waves).
- Our guns and power: `ourWeapons()` in `game.js`; `SHIP_GUNS`, `POWER_SYS` in `data.js`.
- XP: `xpCost`, `XP_JOIN_PER_LEVEL` in `data.js`; `gainXp(...)` calls where the work happens.
- Classes, weapons, abilities, upgrades, recipes, research, gems, story text, lines: `data.js`.
- Bots: `ai.js` (`chooseGoal`, `useCombatAbilities`, `stationWork`); boarders and the big ones: `mobTick`, `shipEaterTick`, `walkerTick`, `burrowerTick`, `strawberryTick`.
- Random events, candy, the trader and the virus: `extrasTick()` / `randomEvent()` in `game.js`; `EVENTS`, `CANDY` in `data.js`.
- The air layer: `buildAir()` / `airAt()` in `combat.js`.
