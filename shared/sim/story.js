// More of Joe: pages torn out of his journal, messages scratched into the tunnel walls, and leads you can
// choose to chase. Every page ends on a hook (there's always more to find, further down).
// `style`: how it looks when it's found ('journal': a torn page in Joe's handwriting; 'wall': scratched into rock).
// `lead`: the page points somewhere: follow it and the next fork has a stop that goes there.
export const JOE_PAGES = [
  { text: "Day 34. Traded my good socks for a map off a mole merchant. Half of it is drawn in gravy. The other half shows a stash we buried on the way down: 'under the crooked drill bit, by the glowing rock'.",
    hook: 'The bottom of the page is a sketch of a crooked drill bit. Arrows. A lot of arrows.', lead: 'cache', style: 'journal', reward: { scrap: 20 }, rewardText: '+20 scrap tucked in the page' },
  { text: 'JOE WAS HERE. THE LIGHT IS LYING. THE LIGHT IS LYING. THE LIGHT IS', hook: 'The scratches go on, deeper, into the rock. Something dragged the rest away.',
    style: 'wall', reward: { money: 30 }, rewardText: '+30 money in a tin nailed under it' },
  { text: "Day 37. Pell stopped humming. Now the WALLS hum. Same tune. We followed it to a cave that sings. I didn't go in. Marna did. She came back smiling and didn't stop.",
    hook: '(Scrawled underneath, shakier: "The singing cave is marked on the map. DON\'T." Then, smaller: "...but there were gems in there. So many.")', lead: 'humming', style: 'journal', reward: { upgrade: 'feeders' }, rewardText: 'Auto-feeders upgraded (Joe\'s tinkering)' },
  { text: "Day 41. Found our old camp from the first trip. Somebody's been sleeping in my bunk. They left the kettle warm.",
    hook: "I left supplies there for whoever comes after. If that's you, Zap, the camp is the third fork after the red seam. Go. Eat. You look thin. (I can't see you. I just know.)", lead: 'camp', style: 'journal', reward: { scrap: 25 }, rewardText: '+25 scrap' },
  { text: 'TURN BACK FOXES. THE DEEP DOES NOT WANT YOU. — signed, nobody who made it', hook: "Under it, in Joe's hand: 'ignore that, I wrote it to scare the moles. Keep going.' Under THAT, someone else: 'he lied'.",
    style: 'wall', reward: { upgrade: 'plating' }, rewardText: 'Hull plating upgraded (scrap plates bolted to the wall)' },
  { text: "Day 45. The radio crackles at night. A voice counting backwards. Sometimes it says my name. Sometimes it says yours.",
    hook: "I've left the radio running in a pocket off the main shaft so it can't keep me up. If you find it, listen. Then turn it off. Please turn it off.", lead: 'radio', style: 'journal', reward: { money: 40 }, rewardText: '+40 money for everyone' },
  { text: "Day 49. Crew vote: keep going. 4 to 1. I was the 1. I'm the captain. We kept going anyway. That's democracy, apparently.",
    hook: "Next page: a list of everyone's names. Some crossed out. Pell isn't crossed out. Pell is circled.", style: 'journal', reward: { upgrade: 'dgun' }, rewardText: 'D-Gun upgraded (Joe\'s sight adjustments)' },
  { text: 'Z — I LEFT YOU A DRILL BIT. IT IS NOT CROOKED. THE CROOKED ONE IS A TRAP. — J', hook: 'An arrow points down. Then another. Then a smiley face, worn almost smooth.',
    style: 'wall', reward: { room: 'storage' }, rewardText: 'A free storage room (Joe\'s spare crates)' },
  { text: "Day 53. The ships down here fly the same flags we do. Some of them used to be people we knew. They don't remember us. They remember the light.",
    hook: "I took a flag off one. It's in my pocket. When I find Pell I'm going to show it to him and ask him what it means. He'll know. He always knows.", style: 'journal', reward: { upgrade: 'bubble' }, rewardText: 'Bubble defense upgraded' },
  { text: "Day ??. I keep a tally on the wall. I've lost count of the tally. If you're counting too, Zap: don't. Just dig.",
    hook: '(Five tallies. Then a hundred. Then the page is just one long line, scratched through to the next page.)', style: 'journal', reward: { upgrade: 'drones' }, rewardText: 'Repair drones upgraded' },
  { text: 'I WENT. I WENT. I WENT. DO I GO? I WENT.', hook: 'Fresh. The rock dust is still settling. Whoever wrote this was here a moment ago.', style: 'wall', reward: { money: 60 }, rewardText: '+60 money for everyone' },
  { text: "Last page in this notebook. If there's a next notebook, I'm still alive. Look for it. I'm terrible at keeping notebooks. I'm good at keeping going.",
    hook: 'The back cover has a drawing: two foxes, one small, one bigger, holding wrenches. "J + Z".', style: 'journal', reward: { upgrade: 'dmissile' }, rewardText: 'D-Missile upgraded' },
];
// On Joe's trail (the brother path): his scrawl gets shakier, and he's always just ahead.
export const BROTHER_PAGES = [
  "the pod's air filter is a sock now. it works. mostly. I can see the bright tunnel from here. I keep hearing you in the walls. if that's really you, KNOCK TWICE.",
  'Z. it is you. I heard the drill. same stupid wobble on the left bit. I taught you that wobble. come on. I left you markers: red rocks, stacked in threes.',
  "they found me. they're slow but they don't sleep. I'm moving the pod every night. if you find an empty clearing with a smashed door, I was there. keep coming. don't stop for me. (stop for me)",
  "I can see your lights. I'm not making it up this time. you're two forks away. maybe one. bring snacks. I've been eating mushrooms that talk back.",
];
/** The leads Joe's pages point at: where they take you, what's there. */
export const LEADS = {
  cache: { name: "Joe's Stash", icon: '✕', desc: 'Under the crooked drill bit, by the glowing rock. Something buried.' },
  humming: { name: 'The Singing Cave', icon: '♫', desc: "The cave Marna came back smiling from. Gems. And something that sings." },
  camp: { name: "Joe's Old Camp", icon: '⛺', desc: 'A warm kettle, a slept-in bunk, supplies left for whoever comes after.' },
  radio: { name: 'The Radio Pocket', icon: '📻', desc: 'A radio counting backwards in a pocket off the main shaft.' },
};
