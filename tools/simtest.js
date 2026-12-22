// Headless balance check, spread over CPU cores.
//   node tools/simtest.js [runs=6] [players=1, or a list such as 1,3] [metaLevel, -1 = default] [onlyLevel]
// Runs that are still going when the time budget (50 s) ends are reported as unfinished, never dropped silently.
const fs = require('fs'), path = require('path'), os = require('os'), { Worker, isMainThread, parentPort } = require('worker_threads');
const load = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const { Sim, Bot, LEVELS, HERO_KEYS, META, WEAPON_KEYS } = new Function(load('data.js') + load('sim.js') + ';return {Sim,Bot,LEVELS,HERO_KEYS,META,WEAPON_KEYS}')();

function play({ l, r, np, ml }) {
  const meta = {}; for (const k in META) if (k !== 'revive') meta[k] = Math.min(META[k].max, Math.floor(ml));
  const s = new Sim({ level: l, players: Array.from({ length: np }, (_, i) => ({ id: 'p' + i, name: 'P' + i, hero: HERO_KEYS[(r + i) % 6], meta: { ...meta } })) });
  let peak = 0, steps = 0, bossAt = 0, bl = 0; const t0 = Date.now(), cap = LEVELS[l].time + 240;
  while (s.phase !== 'over' && s.t < cap) {
    Bot.run(s); s.step(1 / 60); steps++; s.fx.length = 0;
    for (const e of s.ev) if (e.e === 'boss') { bossAt = s.t; bl = s.lvl; } s.ev.length = 0; peak = Math.max(peak, s.E.length);
    for (const p of s.players) if (!isFinite(p.x + p.y + p.hp)) throw new Error('NaN player');
  }
  return { l, np, hero: s.players.map(p => p.hero).join('+'), end: s.result ? (s.result.win ? 'WIN' : 'dead') : 'stall', t: Math.round(s.t), bl, bf: bossAt ? Math.round(s.t - bossAt) : 0, lvl: s.lvl, kills: s.kills, peak, gold: s.result ? s.result.players[0].gold : 0, evo: s.players.map(p => p.weapons.filter(w => w.evo).length).join(''), ms: (Date.now() - t0) / steps };
}
if (!isMainThread) parentPort.on('message', j => parentPort.postMessage(play(j)));
else {
  const a = process.argv, runs = +(a[2] || 6), NP = (a[3] || '1').split(',').map(Number), ml = +(a[4] ?? -1), only = a[5] === undefined ? undefined : +a[5], jobs = [], out = [];
  for (let l = LEVELS.length - 1; l >= 0; l--) if (only === undefined || only === l) for (const np of NP) for (let r = 0; r < runs; r++) jobs.push({ l, r, np, ml: ml < 0 ? l * .8 : ml });
  const total = jobs.length, n = Math.min(total, Math.max(1, os.cpus().length - 2)), ws = [];
  const report = why => {
    clearTimeout(timer); ws.forEach(w => w.terminate());
    for (let l = 0; l < LEVELS.length; l++) for (const np of NP) { const R = out.filter(o => o.l === l && o.np === np); if (!R.length) continue;
      console.log(`\n${LEVELS[l].name}  ${np}p  wins ${R.filter(o => o.end === 'WIN').length}/${R.length}  worst avg step ${Math.max(...R.map(o => o.ms)).toFixed(2)}ms`);
      for (const o of R) console.log(`  ${o.end.padEnd(5)} ${o.hero.padEnd(np > 1 ? 34 : 9)} t=${String(o.t).padEnd(4)} boss@lvl${String(o.bl).padEnd(3)} bossFight=${String(o.bf).padEnd(4)} lvl=${String(o.lvl).padEnd(3)} kills=${String(o.kills).padEnd(5)} peak=${String(o.peak).padEnd(4)} gold=${String(o.gold).padEnd(5)} evo=${o.evo}`); }
    console.log(`\n${out.length}/${total} runs finished${why}`); process.exit(0);
  };
  const timer = setTimeout(() => report(' (time budget reached; the rest were NOT measured)'), 50000);
  for (let i = 0; i < n; i++) { const w = new Worker(__filename); ws.push(w); const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); };
    w.on('message', o => { out.push(o); if (out.length === total) report(''); else next(); }); w.on('error', e => { console.error(e); process.exit(1); }); next(); }
}
