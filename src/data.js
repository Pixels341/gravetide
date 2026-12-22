// Game tuning. Everything the simulation reads lives here.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const MAX_PLAYERS = 4, MAX_LVL = 5, SLOTS = 4;

const HEROES = {
  vesper:   { name: 'Vesper',   role: 'Hunter',      weapon: 'whip',   hp: 110, move: 78, mod: { might: .1 },   perk: '+10% damage' },
  isolde:   { name: 'Isolde',   role: 'Witch',       weapon: 'bolt',   hp: 90,  move: 77, mod: { cd: -.1 },     perk: 'Attacks 10% faster' },
  bram:     { name: 'Bram',     role: 'Gravedigger', weapon: 'axe',    hp: 140, move: 71, mod: { armor: 1 },    perk: 'Tough: +1 armor' },
  wren:     { name: 'Wren',     role: 'Poacher',     weapon: 'knife',  hp: 85,  move: 88, mod: { magnet: .4 },  perk: 'Quick, +40% pickup range' },
  aldous:   { name: 'Aldous',   role: 'Priest',      weapon: 'censer', hp: 115, move: 73, mod: { regen: .4 },   perk: 'Slowly heals', unlock: 2 },
  mordecai: { name: 'Mordecai', role: 'Bonecaller',  weapon: 'halo',   hp: 95,  move: 77, mod: { dur: .25 },    perk: 'Effects last 25% longer', unlock: 4 }
};
const HERO_KEYS = Object.keys(HEROES);

// up[] = what each level after the first adds.
const WEAPONS = {
  whip:   { name: 'Thorn Whip', icon: 'i_whip', desc: 'Lashes out in front of you, then behind.',
            base: { dmg: 13, cd: 1.25, amount: 1, area: 1, kb: 60 },
            up: [[{ amount: 1 }, 'Also strikes behind you'], [{ dmg: 6 }, '+6 damage'], [{ area: .25, dmg: 4 }, '+25% reach, +4 damage'], [{ cd: -.25, dmg: 6 }, 'Faster, +6 damage']],
            evo: { name: 'Bloodthorn', needs: 'heart', add: { dmg: 16, amount: 1, area: .25 }, desc: 'Every lash that lands heals you.' } },
  bolt:   { name: 'Spirit Bolt', icon: 'i_bolt', desc: 'Seeks the nearest enemy.',
            base: { dmg: 11, cd: 1.05, amount: 1, area: 1, pierce: 1, speed: 200, kb: 40 },
            up: [[{ amount: 1 }, '+1 bolt'], [{ dmg: 7 }, '+7 damage'], [{ amount: 1, cd: -.1 }, '+1 bolt, faster'], [{ dmg: 7, pierce: 1 }, '+7 damage, pierces one more']],
            evo: { name: 'Spirit Storm', needs: 'hourglass', add: { cd: -.6, dmg: 5, pierce: 1 }, desc: 'Never stops firing.' } },
  knife:  { name: 'Silver Knives', icon: 'i_knife', desc: 'Thrown ahead of you, at whatever is closest.',
            base: { dmg: 8, cd: .85, amount: 2, area: 1, pierce: 1, speed: 270, kb: 25 },
            up: [[{ amount: 1 }, '+1 knife'], [{ dmg: 5, pierce: 1 }, '+5 damage, pierces one more'], [{ amount: 1 }, '+1 knife'], [{ amount: 1, dmg: 4 }, '+1 knife, +4 damage']],
            evo: { name: 'Razor Gale', needs: 'feather', add: { cd: -.45, dmg: 5, pierce: 2 }, desc: 'A constant stream of blades.' } },
  axe:    { name: 'Grave Axe', icon: 'i_axe', desc: 'Lobbed high. Heavy damage, cuts through crowds.',
            base: { dmg: 24, cd: 1.7, amount: 1, area: 1, pierce: 4, speed: 1, kb: 50 },
            up: [[{ amount: 1 }, '+1 axe'], [{ dmg: 14 }, '+14 damage'], [{ area: .25, pierce: 3 }, 'Bigger, pierces more'], [{ amount: 1, dmg: 10 }, '+1 axe, +10 damage']],
            evo: { name: "Reaper's Arc", needs: 'whetstone', add: { dmg: 18, amount: 3, pierce: 99, area: .3 }, desc: 'Scythes spiral outward through everything.' } },
  halo:   { name: 'Bone Halo', icon: 'i_halo', desc: 'Skulls circle you and batter what they touch.',
            base: { dmg: 10, cd: 5.2, amount: 2, area: 1, dur: 3.2, speed: 1, kb: 70 },
            up: [[{ amount: 1 }, '+1 skull'], [{ dmg: 6, dur: .6 }, '+6 damage, lasts longer'], [{ amount: 1, area: .2 }, '+1 skull, wider circle'], [{ dmg: 7, amount: 1 }, '+7 damage, +1 skull']],
            evo: { name: 'Ossuary Ring', needs: 'twin', add: { dmg: 10, amount: 2, area: .2 }, desc: 'The circle never fades.' } },
  censer: { name: 'Holy Censer', icon: 'i_censer', desc: 'Sacred smoke burns and slows nearby enemies.',
            base: { dmg: 4, cd: .5, amount: 0, area: 1, kb: 8 },
            up: [[{ area: .2, dmg: 1.5 }, '+20% area, +1.5 damage'], [{ dmg: 2 }, '+2 damage'], [{ area: .25, dmg: 1.5 }, '+25% area, +1.5 damage'], [{ dmg: 4 }, '+4 damage']],
            evo: { name: 'Sanctum', needs: 'herb', add: { dmg: 7, area: .35 }, desc: 'Vast. Heals you while enemies burn in it.' } },
  storm:  { name: 'Storm Rod', icon: 'i_storm', desc: 'Lightning strikes random enemies.',
            base: { dmg: 19, cd: 2.1, amount: 2, area: 1, kb: 0 },
            up: [[{ amount: 1 }, '+1 strike'], [{ dmg: 11 }, '+11 damage'], [{ amount: 1, area: .25 }, '+1 strike, wider'], [{ dmg: 12, amount: 1 }, '+12 damage, +1 strike']],
            evo: { name: 'Tempest', needs: 'lodestone', add: { dmg: 14, amount: 3, cd: -.7 }, desc: 'Every strike hits twice.' } },
  flask:  { name: 'Witchfire Flask', icon: 'i_flask', desc: 'Shatters into a pool of burning ground.',
            base: { dmg: 7, cd: 3.2, amount: 1, area: 1, dur: 2.6, kb: 0 },
            up: [[{ amount: 1 }, '+1 flask'], [{ dmg: 4, dur: .5 }, '+4 damage, burns longer'], [{ area: .25, amount: 1 }, '+25% area, +1 flask'], [{ dmg: 6, dur: .5 }, '+6 damage, burns longer']],
            evo: { name: 'Hellmouth', needs: 'candle', add: { dmg: 8, area: .35, amount: 1, dur: 1 }, desc: 'Fires creep toward you as they burn.' } }
};
const WEAPON_KEYS = Object.keys(WEAPONS);

const PASSIVES = {
  heart:     { name: 'Iron Heart',   icon: 'i_heart',     max: 5, stat: { maxHp: .15 },          desc: '+15% max health' },
  hourglass: { name: 'Hourglass',    icon: 'i_hourglass', max: 5, stat: { cd: -.07 },            desc: 'Attack 7% more often' },
  feather:   { name: 'Raven Feather',icon: 'i_feather',   max: 5, stat: { speed: .12, dur: .08 },desc: '+12% projectile speed, +8% duration' },
  whetstone: { name: 'Whetstone',    icon: 'i_whetstone', max: 5, stat: { might: .1 },           desc: '+10% damage' },
  twin:      { name: 'Twin Ring',    icon: 'i_twin',      max: 2, stat: { amount: 1 },           desc: '+1 projectile for every weapon' },
  herb:      { name: 'Grave Herb',   icon: 'i_herb',      max: 5, stat: { regen: .35 },          desc: 'Heal 0.35 health per second' },
  lodestone: { name: 'Lodestone',    icon: 'i_lodestone', max: 5, stat: { magnet: .35, crit: .04 }, desc: '+35% pickup range, +4% critical chance' },
  candle:    { name: 'Tallow Candle',icon: 'i_candle',    max: 5, stat: { area: .1 },            desc: '+10% area' },
  boots:     { name: 'Swift Boots',  icon: 'i_boots',     max: 5, stat: { move: .08 },           desc: '+8% move speed' },
  plate:     { name: 'Old Plate',    icon: 'i_plate',     max: 5, stat: { armor: 1 },            desc: 'Take 1 less damage per hit' }
};
const PASSIVE_KEYS = Object.keys(PASSIVES);

// Permanent upgrades bought with gold between runs.
const META = {
  might:  { name: 'Might',       icon: 'i_whetstone', max: 5, cost: 60,  stat: { might: .06 },  desc: '+6% damage' },
  hp:     { name: 'Vitality',    icon: 'i_heart',     max: 5, cost: 50,  stat: { maxHp: .1 },   desc: '+10% max health' },
  haste:  { name: 'Haste',       icon: 'i_hourglass', max: 5, cost: 80,  stat: { cd: -.03 },    desc: 'Attack 3% more often' },
  move:   { name: 'Swiftness',   icon: 'i_boots',     max: 3, cost: 70,  stat: { move: .04 },   desc: '+4% move speed' },
  armor:  { name: 'Armor',       icon: 'i_plate',     max: 3, cost: 120, stat: { armor: 1 },    desc: 'Take 1 less damage per hit' },
  regen:  { name: 'Recovery',    icon: 'i_herb',      max: 3, cost: 90,  stat: { regen: .15 },  desc: 'Heal 0.15 health per second' },
  magnet: { name: 'Magnetism',   icon: 'i_lodestone', max: 3, cost: 40,  stat: { magnet: .2 },  desc: '+20% pickup range' },
  growth: { name: 'Growth',      icon: 'gem2',        max: 3, cost: 90,  stat: { growth: .05 }, desc: '+5% experience' },
  greed:  { name: 'Greed',       icon: 'i_coin',      max: 3, cost: 80,  stat: { greed: .15 },  desc: '+15% gold' },
  reroll: { name: 'Second Look', icon: 'i_twin',      max: 3, cost: 60,  rerolls: 1,            desc: '+1 reroll per run' },
  revive: { name: 'Second Wind', icon: 'i_candle',    max: 1, cost: 500, revives: 1,            desc: 'Stand back up once per run' }
};
const metaCost = (k, lvl) => Math.round(META[k].cost * (1 + lvl * .9));

// Array order is the network id: only ever append.
const ENEMIES = [
  { k: 'bat',         hp: 5,   dmg: 5,  spd: 50, r: 5, xp: 1, ai: 'fly' },
  { k: 'ghoul',       hp: 13,  dmg: 8,  spd: 27, r: 6, xp: 1, ai: 'chase' },
  { k: 'skeleton',    hp: 20,  dmg: 9,  spd: 36, r: 6, xp: 2, ai: 'chase' },
  { k: 'ghost',       hp: 14,  dmg: 8,  spd: 44, r: 6, xp: 2, ai: 'fly', alpha: .75 },
  { k: 'wolf',        hp: 17,  dmg: 9,  spd: 42, r: 7, xp: 2, ai: 'lunge' },
  { k: 'spider',      hp: 9,   dmg: 6,  spd: 46, r: 6, xp: 1, ai: 'chase' },
  { k: 'slime',       hp: 26,  dmg: 8,  spd: 25, r: 7, xp: 2, ai: 'chase', split: 'slimelet', anim: 'squash' },
  { k: 'sapling',     hp: 52,  dmg: 12, spd: 21, r: 7, xp: 4, ai: 'chase', heavy: 1 },
  { k: 'cultist',     hp: 20,  dmg: 8,  spd: 32, r: 6, xp: 3, ai: 'shoot', shot: 'b_fire', every: 3.4 },
  { k: 'imp',         hp: 17,  dmg: 9,  spd: 53, r: 6, xp: 2, ai: 'chase' },
  { k: 'fireskull',   hp: 14,  dmg: 16, spd: 50, r: 5, xp: 2, ai: 'burst' },
  { k: 'knight',      hp: 70,  dmg: 13, spd: 25, r: 7, xp: 5, ai: 'chase', heavy: 1 },
  { k: 'thrall',      hp: 34,  dmg: 11, spd: 50, r: 6, xp: 3, ai: 'chase' },
  { k: 'archer',      hp: 22,  dmg: 9,  spd: 32, r: 6, xp: 3, ai: 'shoot', shot: 'b_ice', every: 3 },
  { k: 'drowned',     hp: 24,  dmg: 9,  spd: 30, r: 6, xp: 2, ai: 'chase' },
  { k: 'wraith',      hp: 24,  dmg: 10, spd: 47, r: 6, xp: 3, ai: 'fly', alpha: .8 },
  { k: 'icewolf',     hp: 28,  dmg: 11, spd: 50, r: 7, xp: 3, ai: 'lunge' },
  { k: 'gargoyle',    hp: 55,  dmg: 12, spd: 40, r: 7, xp: 4, ai: 'lunge', heavy: 1 },
  { k: 'slimelet',    hp: 9,   dmg: 5,  spd: 38, r: 4, xp: 1, ai: 'chase', scale: .65, anim: 'squash' },
  { k: 'dreadknight', hp: 100, dmg: 15, spd: 30, r: 7, xp: 6, ai: 'chase', heavy: 1 },
  { k: 'bloodbat',    hp: 16,  dmg: 8,  spd: 62, r: 5, xp: 2, ai: 'fly' },
  { k: 'gravelord',   hp: 1100,  dmg: 14, spd: 27, r: 13, xp: 0, ai: 'boss', boss: 1, shot: 'b_bone',  moves: ['fan', 'summon', 'ring', 'slam'], add: 'skeleton' },
  { k: 'broodmother', hp: 2100, dmg: 15, spd: 32, r: 14, xp: 0, ai: 'boss', boss: 1, shot: 'b_venom', moves: ['charge', 'summon', 'fan', 'charge', 'ring'], add: 'spider' },
  { k: 'mireking',    hp: 4400, dmg: 17, spd: 24, r: 15, xp: 0, ai: 'boss', boss: 1, shot: 'b_venom', moves: ['slam', 'ring', 'summon', 'leap', 'rain'], add: 'slime' },
  { k: 'tyrant',      hp: 9000, dmg: 19, spd: 31, r: 14, xp: 0, ai: 'boss', boss: 1, shot: 'b_fire',  moves: ['charge', 'rain', 'fan', 'summon', 'spiral'], add: 'imp' },
  { k: 'widow',       hp: 13000, dmg: 19, spd: 33, r: 12, xp: 0, ai: 'boss', boss: 1, shot: 'b_ice',   moves: ['spiral', 'blink', 'ring', 'rain', 'summon'], add: 'wraith' },
  { k: 'count',       hp: 21000, dmg: 21, spd: 38, r: 13, xp: 0, ai: 'boss', boss: 1, shot: 'b_blood', moves: ['blink', 'fan', 'spiral', 'summon', 'charge', 'rain'], add: 'bloodbat', rage: 1 }
];
const EID = {}; ENEMIES.forEach((e, i) => { e.id = i; EID[e.k] = i; });

// Things that fly or sit on the ground. Array order is the network id too.
const SHOTS = ['s_bolt', 's_spirit', 's_knife', 's_razor', 's_axe', 's_scythe', 's_flask', 'b_bone', 'b_fire', 'b_ice', 'b_blood', 'b_venom'];
const SID = {}; SHOTS.forEach((k, i) => SID[k] = i);
const PICKUPS = ['gem1', 'gem2', 'gem3', 'coin', 'sack', 'roast', 'magnet', 'bell', 'chest'];
const PID = {}; PICKUPS.forEach((k, i) => PID[k] = i);
const ZONES = { FIRE: 0, HELL: 1, WARN: 2 };
const FX = { DMG: 1, DIE: 2, SLASH: 3, ZAP: 4, BOOM: 5, GEM: 6, HEAL: 7, HURT: 8, COIN: 9, SFX: 10, BELL: 11, SPAWN: 12, SMASH: 13 };

// wave: [from second, {enemy: weight}, spawn every s, count per spawn, minimum alive, maximum alive]
// event: [at second, kind, enemy, count]
const LEVELS = [
  { name: "Potter's Field", tag: 'The unmarked dead are restless.', boss: 'gravelord', bossName: 'The Sexton King', time: 150, hp: .9, dmg: .85,
    look: { base: '#2f4a3c', tones: ['#2a4336', '#35533f', '#3b5a44', '#284034'], speck: '#4a6b4c', kind: 'grass', dark: '#0a1a24', night: .5, light: '#ffd9a0', decor: ['d_tomb', 'd_tomb', 'd_cross', 'd_deadtree', 'd_bones', 'd_grass', 'd_grass', 'd_grass'] },
    music: { root: 45, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 104 },
    waves: [[0, { bat: 1 }, 1.1, 2, 8, 40], [25, { bat: 2, ghoul: 3 }, 1, 2, 16, 70], [60, { ghoul: 3, skeleton: 1 }, .95, 3, 26, 100], [95, { ghoul: 2, skeleton: 3, bat: 1 }, .9, 3, 36, 130], [125, { skeleton: 3, ghoul: 2, bat: 2 }, .8, 4, 46, 150]],
    events: [[42, 'swarm', 'bat', 16], [70, 'elite', 'ghoul', 1], [90, 'swarm', 'bat', 24], [112, 'ring', 'ghoul', 20], [130, 'elite', 'skeleton', 1]] },
  { name: 'Hollow Wood', tag: 'Something large has been spinning between the trees.', boss: 'broodmother', bossName: 'Mother Vetch', time: 180, hp: 1, dmg: .9,
    look: { base: '#3a4a30', tones: ['#34432b', '#43553a', '#4b5c38', '#2f3d28'], speck: '#7a6a3a', kind: 'grass', dark: '#0c1a14', night: .5, light: '#ffe0a8', decor: ['d_pine', 'd_pine', 'd_pine', 'd_shroom', 'd_stump', 'd_grass', 'd_grass', 'd_deadtree'] },
    music: { root: 43, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 110 },
    waves: [[0, { spider: 2, bat: 1 }, 1.2, 2, 8, 45], [28, { spider: 4, wolf: 1 }, 1.05, 2, 17, 75], [65, { wolf: 1, spider: 3, sapling: 1 }, .95, 3, 26, 105], [105, { wolf: 2, sapling: 2, spider: 3 }, .85, 3, 36, 135], [145, { sapling: 2, wolf: 2, spider: 4 }, .75, 4, 48, 165]],
    events: [[40, 'swarm', 'spider', 18], [65, 'elite', 'wolf', 1], [90, 'ring', 'spider', 26], [118, 'elite', 'sapling', 1], [135, 'swarm', 'wolf', 14], [158, 'ring', 'spider', 34]] },
  { name: 'The Drowned Parish', tag: 'The tide came in one night and never left.', boss: 'mireking', bossName: 'King Mire', time: 210, hp: 1.45, dmg: 1.05,
    look: { base: '#2c4a4a', tones: ['#274242', '#33544f', '#3a5f55', '#233b3f'], speck: '#5f8f78', kind: 'mud', dark: '#061c22', night: .52, light: '#d8f0c0', decor: ['d_reeds', 'd_reeds', 'd_puddle', 'd_puddle', 'd_urn', 'd_cross', 'd_grass', 'd_stump'] },
    music: { root: 41, scale: [0, 1, 3, 5, 7, 8, 10], bpm: 98 },
    waves: [[0, { drowned: 1 }, 1.1, 2, 12, 50], [25, { drowned: 3, slime: 1 }, 1, 3, 22, 90], [65, { slime: 2, drowned: 2, ghost: 1 }, .95, 3, 32, 120], [110, { ghost: 3, slime: 2, drowned: 2 }, .85, 4, 42, 150], [160, { slime: 3, ghost: 3, drowned: 3, cultist: 1 }, .75, 4, 54, 180]],
    events: [[38, 'swarm', 'ghost', 14], [65, 'elite', 'slime', 1], [95, 'ring', 'drowned', 26], [125, 'elite', 'drowned', 1], [145, 'swarm', 'ghost', 26], [175, 'elite', 'slime', 1], [190, 'ring', 'slime', 22]] },
  { name: 'Cinder Keep', tag: 'The garrison burned. It did not stop marching.', boss: 'tyrant', bossName: 'The Cinder Tyrant', time: 240, hp: 1.8, dmg: 1.15,
    look: { base: '#463a3c', tones: ['#3e3336', '#4f4142', '#574847', '#382e32'], speck: '#8a4a34', kind: 'stone', dark: '#1c0c0c', night: .5, light: '#ffb870', decor: ['d_basalt', 'd_basalt', 'd_crack', 'd_crack', 'd_brazier', 'd_bones', 'd_deadtree', 'd_crack'] },
    music: { root: 40, scale: [0, 1, 4, 5, 7, 8, 11], bpm: 122 },
    waves: [[0, { imp: 1 }, 1.1, 2, 12, 60], [25, { imp: 3, fireskull: 1 }, 1, 3, 24, 100], [70, { imp: 3, cultist: 1, fireskull: 1 }, .95, 3, 34, 130], [120, { knight: 2, imp: 3, cultist: 1 }, .85, 4, 44, 160], [180, { knight: 3, fireskull: 2, imp: 4, cultist: 1 }, .72, 4, 58, 190]],
    events: [[38, 'swarm', 'imp', 18], [65, 'elite', 'imp', 1], [100, 'ring', 'fireskull', 18], [125, 'elite', 'knight', 1], [150, 'swarm', 'fireskull', 20], [185, 'elite', 'cultist', 1], [210, 'ring', 'imp', 36]] },
  { name: "Widow's Pass", tag: 'She waits where the road disappears under snow.', boss: 'widow', bossName: 'The Frost Widow', time: 270, hp: 2.2, dmg: 1.25,
    look: { base: '#8fa6b8', tones: ['#879eb2', '#9ab0c0', '#a6bbc8', '#7f96ab'], speck: '#c8d8e0', kind: 'snow', dark: '#101c38', night: .46, light: '#fff0d0', decor: ['d_snowpine', 'd_snowpine', 'd_snowpine', 'd_ice', 'd_drift', 'd_drift', 'd_bones', 'd_ice'] },
    music: { root: 47, scale: [0, 2, 3, 6, 7, 8, 11], bpm: 100 },
    waves: [[0, { icewolf: 1 }, 1.2, 2, 12, 60], [25, { icewolf: 2, wraith: 2 }, 1, 3, 26, 100], [75, { wraith: 3, archer: 1, skeleton: 3 }, .92, 4, 36, 140], [135, { knight: 2, wraith: 2, icewolf: 2, archer: 1 }, .85, 4, 46, 170], [205, { knight: 3, wraith: 4, icewolf: 3, archer: 2 }, .7, 5, 62, 200]],
    events: [[38, 'swarm', 'wraith', 20], [65, 'elite', 'icewolf', 1], [105, 'ring', 'skeleton', 30], [130, 'elite', 'wraith', 1], [165, 'swarm', 'icewolf', 20], [190, 'elite', 'knight', 1], [225, 'ring', 'wraith', 36], [250, 'elite', 'archer', 1]] },
  { name: 'Castle Sanguine', tag: 'He has been expecting you for three hundred years.', boss: 'count', bossName: 'Count Sanguine', time: 300, hp: 2.7, dmg: 1.35,
    look: { base: '#43394a', tones: ['#3b3242', '#4a3f52', '#53475a', '#352d3c'], speck: '#5f5468', kind: 'tile', dark: '#160a18', night: .52, light: '#ffc890', decor: ['d_pillar', 'd_pillar', 'd_brazier', 'd_rug', 'd_coffin', 'd_rug', 'd_bones', 'd_brazier'] },
    music: { root: 38, scale: [0, 2, 3, 5, 7, 8, 11], bpm: 126 },
    waves: [[0, { bloodbat: 2, thrall: 1 }, 1.1, 3, 16, 70], [30, { thrall: 3, bloodbat: 2 }, 1, 3, 28, 110], [85, { thrall: 3, gargoyle: 1, cultist: 1 }, .9, 4, 40, 150], [150, { gargoyle: 2, thrall: 4, dreadknight: 1, bloodbat: 3 }, .8, 4, 50, 180], [230, { dreadknight: 2, gargoyle: 3, thrall: 5, cultist: 1, bloodbat: 3 }, .65, 5, 66, 220]],
    events: [[40, 'swarm', 'bloodbat', 26], [65, 'elite', 'thrall', 1], [100, 'ring', 'thrall', 28], [130, 'elite', 'gargoyle', 1], [160, 'swarm', 'bloodbat', 40], [195, 'elite', 'dreadknight', 1], [225, 'ring', 'gargoyle', 24], [255, 'elite', 'thrall', 1], [275, 'ring', 'bloodbat', 50]] }
];
const xpNeed = l => Math.round(5 + (l - 1) * 6 + Math.max(0, l - 10) * 6 + Math.max(0, l - 20) * 13);
