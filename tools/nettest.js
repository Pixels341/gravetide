// Checks that a world survives the trip through a network packet: node tools/nettest.js
const fs = require('fs'), path = require('path'), load = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const { Sim, Bot, encodeSnap, decodeSnap, encodeMove, decodeMove, Mirror } = new Function(load('data.js') + load('sim.js') + load('net.js') + ';return {Sim,Bot,encodeSnap,decodeSnap,encodeMove,decodeMove,Mirror}')();
const ok = (c, m) => { if (!c) { console.error('FAIL ' + m); process.exitCode = 1; } };
const s = new Sim({ level: 5, players: ['vesper', 'mordecai', 'aldous', 'isolde'].map((hero, i) => ({ id: 'p' + i, slot: i, name: 'P' + i, hero, meta: { might: 5, hp: 5 } })) });
let max = 0, sum = 0, n = 0; const mir = new Mirror();
for (let i = 0; i < 60 * 320 && s.phase !== 'over'; i++) {
  Bot.run(s); s.step(1 / 60);
  if (i % 3 === 0) {
    const me = s.players[1], b = encodeSnap(s, me, s.fx, false), d = decodeSnap(b); max = Math.max(max, b.byteLength); sum += b.byteLength; n++;
    ok(d.players.length === s.players.length && d.phase === s.phase && d.lvl === s.lvl, 'header @' + i);
    for (const e of d.E) { const o = s.E.find(q => q.id === e.id); if (!o || o.type !== e.type || Math.abs(o.x - e.x) > .1 || Math.abs(o.y - e.y) > .1) { ok(false, 'enemy @' + i); break; } }
    for (const p of d.players) { const o = s.players.find(q => q.slot === p.slot); ok(Math.abs(o.x - p.x) < .01 && p.down === o.down && !!p.halo === !!o.halo, 'player @' + i); }
    mir.push(d, i / 60 * 1000 + 40); const v = mir.view(i / 60 * 1000 + 40); ok(v && v.players.every(p => isFinite(p.x)) && v.E.every(e => isFinite(e.x)), 'blend @' + i); mir.fx.length = 0; s.fx.length = 0;
  }
  s.ev.length = 0; if (process.exitCode) break;
}
const m = decodeMove(encodeMove({ x: -1234.5, y: 88.25, mx: -.707, my: 1 })); ok(m.x === -1234.5 && m.y === 88.25 && Math.abs(m.mx + .707) < .002, 'move'); ok(decodeMove(new ArrayBuffer(5)) === null, 'bad move ignored');
console.log(process.exitCode ? 'failed' : 'ok', n, 'packets, avg', Math.round(sum / n), 'B, max', max, 'B, at 20/s avg', (sum / n * 20 / 1024).toFixed(1), 'KB/s per guest');
