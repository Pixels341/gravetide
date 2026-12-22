// The whole game world. No DOM access, so it also runs headless in Node (tools/simtest.js).
// Only the host runs this; guests receive snapshots (net.js).
const GRID = 2047, CELL = 32;
class Sim {
  constructor({ level, players, rnd }) {
    this.li = level; this.L = LEVELS[level]; this.rnd = rnd || Math.random;
    this.t = 0; this.clock = 0; this.frame = 0; this.phase = 'play'; this.nid = 1;
    this.E = []; this.S = []; this.P = []; this.Z = []; this.fx = []; this.ev = [];
    this.lvl = 1; this.xp = 0; this.need = 5; this.pending = 0; this.kills = 0; this.gold = 0;
    this.boss = null; this.bossDone = false; this.winT = 0; this.spawnT = .5; this.evi = 0; this.pickT = 0; this.gems = 0;
    this.gh = new Int32Array(GRID + 1).fill(-1); this.gn = new Int32Array(1024);
    this.players = players.map((p, i) => this.mkPlayer(p, i));
    this.n0 = this.players.length; this.need = this.needFor(1);
  }
  needFor(l) { return Math.round(xpNeed(l) * (1 + .3 * (this.n0 - 1))); }
  id() { this.nid = this.nid >= 65535 ? 1 : this.nid + 1; return this.nid; }
  r(a, b) { return a + this.rnd() * (b - a); }
  addFx(k, x, y, a = 0, b = 0) { if (this.fx.length < 500) this.fx.push({ k, x, y, a, b }); }

  // ---------------------------------------------------------------- players
  mkPlayer(o, i) {
    const h = HEROES[o.hero] || HEROES.vesper, a = i / 4 * TAU;
    const p = { id: o.id, slot: o.slot ?? i, name: o.name, hero: o.hero, H: h, meta: o.meta || {}, remote: !!o.remote,
      x: i ? Math.cos(a) * 26 : 0, y: i ? Math.sin(a) * 26 : 0, mx: 0, my: 0, dx: 1, dy: 0, face: 1, moving: false,
      weapons: [], passives: {}, down: false, rev: 0, inv: 1.5, hurtT: 0, dmg: 0, kills: 0, by: {}, q: [],
      offers: null, picked: true, rerolls: 0, revives: 0, aura: 0, auraEvo: false, halo: null };
    p.tx = p.x; p.ty = p.y;
    for (const k in META) { const l = clamp(p.meta[k] | 0, 0, META[k].max); p.meta[k] = l; if (META[k].rerolls) p.rerolls += l; if (META[k].revives) p.revives += l; }
    p.weapons.push({ k: h.weapon, lvl: 1, evo: false, cd: .4, n: 0 });
    this.recalc(p); p.hp = p.maxHp;
    return p;
  }
  recalc(p) {
    const s = { might: 1, area: 1, cd: 1, speed: 1, dur: 1, amount: 0, move: 1, magnet: 1, armor: 0, regen: 0, maxHp: 1, growth: 1, greed: 1, crit: .05 };
    const add = (o, n) => { for (const k in o) s[k] += o[k] * n; };
    add(p.H.mod, 1);
    for (const k in p.meta) if (META[k] && META[k].stat) add(META[k].stat, p.meta[k]);
    for (const k in p.passives) add(PASSIVES[k].stat, p.passives[k]);
    s.cd = Math.max(.35, s.cd); s.movePx = p.H.move * s.move; s.magnetPx = 38 * s.magnet;
    p.st = s; const old = p.maxHp || 0; p.maxHp = Math.round(p.H.hp * s.maxHp); if (old && p.maxHp > old && !p.down) p.hp += p.maxHp - old;
    for (const w of p.weapons) {
      const d = WEAPONS[w.k], b = { amount: 0, pierce: 1, speed: 1, dur: 1, ...d.base }, plus = o => { for (const k in o) b[k] = (b[k] || 0) + o[k]; };
      for (let i = 0; i < w.lvl - 1; i++) plus(d.up[i][0]);
      if (w.evo) plus(d.evo.add);
      w.s = { dmg: b.dmg * s.might, cd: Math.max(.12, b.cd * s.cd), amount: w.k === 'censer' ? 0 : b.amount + s.amount, area: b.area * s.area, pierce: b.pierce, speed: b.speed * s.speed, dur: b.dur * s.dur, kb: b.kb };
    }
  }
  alive() { return this.players.filter(p => !p.down); }
  nearest(x, y) {
    let b = null, bd = 1e12;
    for (const p of this.players) if (!p.down) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; b = p; } }
    return b;
  }
  removePlayer(id) {
    const i = this.players.findIndex(p => p.id === id); if (i < 0) return;
    this.players.splice(i, 1);
    for (const g of this.P) if (g.to && g.to.id === id) g.to = null;
    if (!this.players.length) return;
    if (this.phase === 'levelup') this.checkPicks();
    if (this.phase === 'play' && !this.winT && !this.alive().length) this.finish(false);
  }
  hurt(p, dmg) {
    if (p.inv > 0 || p.down || this.winT || p.god) return;
    dmg = Math.max(1, Math.round(dmg * this.L.dmg - p.st.armor));
    p.hp -= dmg; p.inv = .5; p.hurtT = .18; this.addFx(FX.HURT, p.x, p.y - 8, dmg, p.slot);
    if (p.hp > 0) return;
    if (p.revives > 0) {
      p.revives--; p.hp = Math.round(p.maxHp * .5); p.inv = 2.5; this.addFx(FX.BELL, p.x, p.y, 90);
      for (const e of this.E) { const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < 110 && !e.T.boss) { e.kx += dx / d * 260; e.ky += dy / d * 260; } }
      this.ev.push({ e: 'toast', text: p.name + ' got a second wind' });
      return;
    }
    p.hp = 0; p.down = true; p.rev = 0; p.halo = null; p.aura = 0; p.q.length = 0;
    this.addFx(FX.DIE, p.x, p.y, 0, 1);
    if (!this.alive().length) this.finish(false); else this.ev.push({ e: 'toast', text: p.name + ' is down. Stand by the grave to revive.' });
  }
  heal(p, n, show) { if (p.down) return; const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); if (show && p.hp - b >= 1) this.addFx(FX.HEAL, p.x, p.y - 10, Math.round(p.hp - b)); }

  // ---------------------------------------------------------------- step
  step(dt) {
    this.clock += dt; this.frame++;
    if (this.phase === 'over') return;
    if (this.phase === 'levelup') {
      if (this.players.length > 1) { this.pickT -= dt; if (this.pickT <= 0) for (const p of this.players) if (!p.picked) this.pick(p.id, 0); }
      return;
    }
    this.t += dt;
    if (this.winT > 0) { this.winT -= dt; if (this.winT <= 0) return this.finish(true); }
    for (const p of this.players) this.movePlayer(p, dt);
    if (!this.winT) this.director(dt);
    this.buildGrid();
    for (const p of this.players) if (!p.down) this.fire(p, dt);
    this.stepShots(dt); this.stepEnemies(dt); this.stepZones(dt); this.stepPickups(dt);
    if (this.phase === 'play' && this.pending > 0 && !this.winT) this.startLevelup();
    this.sweep();
  }
  movePlayer(p, dt) {
    p.inv = Math.max(0, p.inv - dt); p.hurtT = Math.max(0, p.hurtT - dt);
    if (p.down) {
      let help = 0; for (const o of this.players) if (!o.down && Math.hypot(o.x - p.x, o.y - p.y) < 28) help++;
      p.rev = clamp(p.rev + (help ? help * dt / 3 : -dt / 6), 0, 1);
      if (p.rev >= 1) { p.down = false; p.rev = 0; p.hp = Math.round(p.maxHp * .5); p.inv = 2; this.addFx(FX.HEAL, p.x, p.y - 10, p.hp); this.addFx(FX.BELL, p.x, p.y, 40); }
      return;
    }
    if (p.st.regen) p.hp = Math.min(p.maxHp, p.hp + p.st.regen * dt);
    if (p.remote) { // guests own their position; glide toward the last report
      const k = 1 - Math.exp(-22 * dt), ox = p.x, oy = p.y;
      if (Math.hypot(p.tx - p.x, p.ty - p.y) > 90) { p.x = p.tx; p.y = p.ty; } else { p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; }
      p.moving = !!(p.mx || p.my) || Math.hypot(p.x - ox, p.y - oy) > .4;
    } else {
      const m = Math.hypot(p.mx, p.my), s = m > 1 ? 1 / m : 1;
      p.x += p.mx * s * p.st.movePx * dt; p.y += p.my * s * p.st.movePx * dt; p.moving = m > .1;
    }
    const m = Math.hypot(p.mx, p.my); if (m > .1) { p.dx = p.mx / m; p.dy = p.my / m; if (Math.abs(p.mx) > .1) p.face = p.mx > 0 ? 1 : 0; }
  }

  // ---------------------------------------------------------------- spatial hash
  buildGrid() {
    const E = this.E, n = E.length, h = this.gh; if (this.gn.length < n) this.gn = new Int32Array(n * 2);
    h.fill(-1);
    for (let i = 0; i < n; i++) { const e = E[i]; e.cx = Math.floor(e.x / CELL); e.cy = Math.floor(e.y / CELL); const c = (Math.imul(e.cx, 73856093) ^ Math.imul(e.cy, 19349663)) & GRID; this.gn[i] = h[c]; h[c] = i; }
  }
  near(x, y, r, fn) {
    const m = r + 20, x0 = Math.floor((x - m) / CELL), x1 = Math.floor((x + m) / CELL), y0 = Math.floor((y - m) / CELL), y1 = Math.floor((y + m) / CELL);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      for (let i = this.gh[(Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & GRID]; i >= 0; i = this.gn[i]) {
        const e = this.E[i]; if (e.cx !== cx || e.cy !== cy || e.dead || e.air) continue;
        const dx = e.x - x, dy = e.y - y, rr = r + e.r; if (dx * dx + dy * dy < rr * rr && fn(e, dx, dy) === true) return;
      }
    }
  }
  hit(e, dmg, p, kb, dx, dy, src) {
    if (e.dead || e.air) return;
    const crit = p && this.rnd() < p.st.crit; dmg = Math.max(1, Math.round(dmg * this.r(.9, 1.1) * (crit ? 2 : 1)));
    if (p) { const d = Math.min(dmg, Math.max(0, e.hp)); p.dmg += d; p.by[src] = (p.by[src] || 0) + d; }
    e.hp -= dmg; if (!e.T.boss || e.flash < -.16) e.flash = .09; // bosses blink instead of staying white
    if (kb && !e.T.boss) { const d = Math.hypot(dx, dy) || 1, k = kb * (e.T.heavy || e.elite ? .3 : 1); e.kx = clamp(e.kx + dx / d * k, -200, 200); e.ky = clamp(e.ky + dy / d * k, -200, 200); }
    this.addFx(FX.DMG, e.x, e.y - e.r - 5, dmg, crit ? 1 : 0);
    if (e.hp <= 0) this.kill(e, p);
  }
  kill(e, p) {
    if (e.dead) return; e.dead = true; this.kills++; if (p) p.kills++;
    this.addFx(FX.DIE, e.x, e.y, e.type, e.elite ? 1 : 0);
    if (e.T.boss) return this.win(e);
    if (this.winT) return;
    if (e.T.split) for (let i = 0; i < 2; i++) { const c = this.spawn(EID[e.T.split], e.x + (i ? 6 : -6), e.y + this.r(-3, 3)); if (c) { c.kx = i ? 90 : -90; c.hp = c.maxHp = c.maxHp * .8; } }
    if (e.elite) { this.drop(PID.chest, e.x, e.y); for (let i = 0; i < 6; i++) this.dropGem(e.x + this.r(-14, 14), e.y + this.r(-14, 14), 3); return; }
    this.dropGem(e.x, e.y, e.T.xp);
    const k = this.rnd();
    if (k < .028) this.drop(PID.coin, e.x + 5, e.y, 2); else if (k < .032) this.drop(PID.sack, e.x + 5, e.y, 12); else if (k < .0385) this.drop(PID.roast, e.x + 5, e.y); else if (k < .0405) this.drop(PID.magnet, e.x + 5, e.y); else if (k < .0418) this.drop(PID.bell, e.x + 5, e.y);
  }
  win(b) {
    this.boss = null; this.bossDone = true; this.winT = 3; this.gold += 15 + 10 * this.li;
    for (const e of this.E) if (!e.dead) { e.dead = true; this.addFx(FX.DIE, e.x, e.y, e.type, 0); }
    for (const s of this.S) if (s.foe) s.dead = true;
    for (const z of this.Z) if (z.k === ZONES.WARN) z.dead = true;
    for (const g of this.P) if (g.k !== PID.chest) g.to = this.nearest(g.x, g.y);
    for (let i = 0; i < 8; i++) this.addFx(FX.BOOM, b.x + this.r(-24, 24), b.y + this.r(-24, 24), 26);
    this.ev.push({ e: 'bossdead' });
  }
  finish(win) {
    if (this.phase === 'over') return;
    this.phase = 'over'; const base = this.gold + Math.floor(this.kills / 25) + (win ? 40 + 35 * this.li : 0);
    this.result = { win, level: this.li, t: Math.round(this.t), kills: this.kills, lvl: this.lvl,
      players: this.players.map(p => ({ id: p.id, slot: p.slot, name: p.name, hero: p.hero, dmg: Math.round(p.dmg), kills: p.kills, gold: Math.round(base * p.st.greed),
        weapons: p.weapons.map(w => ({ k: w.k, lvl: w.lvl, evo: w.evo, dmg: Math.round(p.by[w.k] || 0) })) })) };
    this.ev.push({ e: 'over', result: this.result });
  }

  // ---------------------------------------------------------------- weapons
  fire(p, dt) {
    for (let i = p.q.length - 1; i >= 0; i--) if ((p.q[i].t -= dt) <= 0) { const f = p.q[i].f; p.q.splice(i, 1); f(); }
    for (const w of p.weapons) this['w_' + w.k](p, w, w.s, dt);
  }
  later(p, t, f) { if (t <= 0) f(); else p.q.push({ t, f }); }
  tick(w, s, dt) { if ((w.cd -= dt) > 0) return false; w.cd += s.cd; if (w.cd < 0) w.cd = s.cd; return true; }
  shoot(p, w, k, x, y, vx, vy, o) { const s = { id: this.id(), k: SID[k], x, y, vx, vy, a: Math.atan2(vy, vx), p, src: w.k, dmg: w.s.dmg, kb: w.s.kb, r: 5, life: 1.6, pierce: w.s.pierce, s: 1, hit: new Set(), ...o }; this.S.push(s); return s; }
  w_whip(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    const first = p.face ? 1 : -1;
    for (let i = 0; i < s.amount; i++) this.later(p, i * .13, () => {
      const side = i % 2 ? -first : first, len = 68 * s.area, hh = 13 * s.area, oy = -3 - (i >> 1) * 12 * (i % 4 < 2 ? 1 : -1), cx = p.x + side * len / 2; let healed = 0;
      this.addFx(FX.SLASH, p.x, p.y + oy, len, (side > 0 ? 1 : 0) | (w.evo ? 2 : 0) | p.slot << 2);
      this.near(cx, p.y + oy, len / 2 + 4, e => { if (Math.abs(e.y - p.y - oy) < hh + e.r) { this.hit(e, s.dmg, p, s.kb, side, 0, 'whip'); healed++; } });
      if (w.evo && healed) this.heal(p, Math.min(5, healed) * .8, true);
    });
  }
  w_bolt(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    const c = []; this.near(p.x, p.y, 190, (e, dx, dy) => { c.push([dx * dx + dy * dy, e]); }); if (!c.length) { w.cd = .15; return; }
    c.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < s.amount; i++) { const t = c[i % Math.min(c.length, 5)][1]; this.later(p, i * .07, () => {
      const a = Math.atan2(t.y - p.y, t.x - p.x) + (i >= c.length ? this.r(-.25, .25) : 0); this.shoot(p, w, w.evo ? 's_spirit' : 's_bolt', p.x, p.y - 2, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { r: 5 * s.area, s: s.area, life: 1.3 });
      if (!i) this.addFx(FX.SFX, p.x, p.y, 1); }); }
  }
  w_knife(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    // aim assist: nearest foe in the front half, otherwise straight ahead
    let aim = Math.atan2(p.dy, p.dx), bd = 1e9; this.near(p.x, p.y, 150, (e, dx, dy) => { const d = dx * dx + dy * dy; if (d < bd && dx * p.dx + dy * p.dy > -.1 * Math.sqrt(d)) { bd = d; aim = Math.atan2(dy, dx); } });
    for (let i = 0; i < s.amount; i++) this.later(p, i * .055, () => {
      const a = aim + this.r(-.07, .07), o = ((i % 3) - 1) * 5;
      this.shoot(p, w, w.evo ? 's_razor' : 's_knife', p.x - Math.sin(a) * o, p.y - 1 + Math.cos(a) * o, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { r: 5 * s.area, s: s.area, life: 1.1 }); if (!i) this.addFx(FX.SFX, p.x, p.y, 2);
    });
  }
  w_axe(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    if (w.evo) { const b = this.r(0, TAU); for (let i = 0; i < s.amount + 2; i++) { const a = b + i / (s.amount + 2) * TAU; this.shoot(p, w, 's_scythe', p.x, p.y, 1, 0, { r: 11 * s.area, s: s.area, life: 2.2, sp: { x: p.x, y: p.y, a, d: 8 } }); } this.addFx(FX.SFX, p.x, p.y, 3); return; }
    for (let i = 0; i < s.amount; i++) this.later(p, i * .14, () => { this.shoot(p, w, 's_axe', p.x, p.y - 4, this.r(-55, 55) + (p.moving ? p.dx * 35 : 0), this.r(-245, -205), { r: 9 * s.area, s: s.area, life: 1.7, g: 430, spin: 11 }); if (!i) this.addFx(FX.SFX, p.x, p.y, 3); });
  }
  w_halo(p, w, s, dt) {
    if (w.on === undefined) { w.on = 0; w.a = 0; w.v = 0; w.cd = .3; }
    if (w.evo) w.on = 1; else if (w.on > 0) w.on -= dt; else if ((w.cd -= dt) <= 0) { w.on = s.dur; w.cd = Math.max(.6, s.cd - s.dur); }
    w.v = clamp(w.v + (w.on > 0 ? dt : -dt) * 4, 0, 1); w.a = (w.a + dt * 3.1 * s.speed) % TAU;
    if (w.v <= 0) { p.halo = null; return; }
    const R = 40 * s.area * (.4 + .6 * w.v), n = s.amount; p.halo = { n, r: R, a: w.a, evo: w.evo };
    for (let i = 0; i < n; i++) { const a = w.a + i / n * TAU, x = p.x + Math.cos(a) * R, y = p.y + Math.sin(a) * R; this.near(x, y, 6 * s.area, (e, dx, dy) => { const k = 'h' + p.slot; if ((e[k] || 0) > this.clock) return; e[k] = this.clock + .4; this.hit(e, s.dmg, p, s.kb, e.x - p.x, e.y - p.y, 'halo'); }); }
  }
  w_censer(p, w, s, dt) {
    const R = 32 * s.area; p.aura = R; p.auraEvo = w.evo; if (!this.tick(w, s, dt)) return;
    let n = 0; this.near(p.x, p.y, R, (e, dx, dy) => { n++; e.slow = Math.max(e.slow, .55); this.hit(e, s.dmg, p, s.kb, dx, dy, 'censer'); });
    if (w.evo && n) this.heal(p, Math.min(4, n) * .35);
  }
  w_storm(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    const c = []; this.near(p.x, p.y, 170, e => { c.push(e); }); if (!c.length) { w.cd = .3; return; }
    const R = 17 * s.area, zap = t => { this.addFx(FX.ZAP, t.x, t.y, R, w.evo ? 1 : 0); this.near(t.x, t.y, R, (e, dx, dy) => { this.hit(e, s.dmg, p, 0, dx, dy, 'storm'); }); };
    for (let i = 0; i < s.amount; i++) { const e = c[Math.floor(this.rnd() * c.length)]; this.later(p, i * .09, () => { const t = { x: e.x, y: e.y }; zap(t); if (w.evo) this.later(p, .22, () => zap(t)); }); }
  }
  w_flask(p, w, s, dt) {
    if (!this.tick(w, s, dt)) return;
    const c = []; this.near(p.x, p.y, 120, e => { c.push(e); });
    for (let i = 0; i < s.amount; i++) this.later(p, i * .16, () => {
      let x, y; if (c.length) { const e = c[Math.floor(this.rnd() * c.length)]; x = e.x; y = e.y; } else { const a = this.r(0, TAU); x = p.x + Math.cos(a) * 60; y = p.y + Math.sin(a) * 60; }
      const T = .42; this.shoot(p, w, 's_flask', p.x, p.y - 4, (x - p.x) / T, (y - p.y) / T - 430 * T / 2, { g: 430, life: T, spin: 9, noHit: true, land: () => {
        this.addFx(FX.SMASH, x, y); this.Z.push({ id: this.id(), k: w.evo ? ZONES.HELL : ZONES.FIRE, x, y, r: 23 * s.area, t: 0, T: s.dur, dmg: s.dmg, p, tick: 0 }); } });
    });
  }
  stepShots(dt) {
    for (const s of this.S) {
      if (s.dead) continue; s.life -= dt;
      if (s.sp) { s.sp.d += 62 * dt; s.sp.a += dt * 3.6; s.x = s.sp.x + Math.cos(s.sp.a) * s.sp.d; s.y = s.sp.y + Math.sin(s.sp.a) * s.sp.d; s.a += dt * 14; }
      else { if (s.g) s.vy += s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.spin) s.a += s.spin * dt; }
      if (s.life <= 0) { s.dead = true; if (s.land) s.land(); continue; }
      if (s.foe) { for (const p of this.players) if (!p.down && Math.hypot(p.x - s.x, p.y - s.y) < s.r + 4) { this.hurt(p, s.dmg); s.dead = true; break; } continue; }
      if (s.noHit) continue;
      this.near(s.x, s.y, s.r, (e, dx, dy) => { if (s.hit.has(e.id)) return; s.hit.add(e.id); this.hit(e, s.dmg, s.p, s.kb, s.vx || dx, s.sp ? dy : s.vy, s.src); if (--s.pierce <= 0) { s.dead = true; return true; } });
    }
  }
  foeShot(k, x, y, a, sp, dmg, life = 4.5) { if (this.S.length < 420) this.S.push({ id: this.id(), k: SID[k], foe: true, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, a, dmg, r: 3, life, s: 1 }); }

  // ---------------------------------------------------------------- enemies
  spawn(type, x, y, o) {
    if (this.E.length >= 420) return null;
    const T = ENEMIES[type], n = this.n0; if (x === undefined) { const p = this.randAlive(); if (!p) return null; const a = this.r(0, TAU); x = p.x + Math.cos(a) * 315; y = p.y + Math.sin(a) * 300; }
    const grow = 1 + .9 * Math.min(1, this.t / this.L.time), hp = T.boss ? T.hp * (1 + .8 * (n - 1)) : T.hp * this.L.hp * grow * (1 + .4 * (n - 1));
    const e = { id: this.id(), type, T, x, y, hp, maxHp: hp, dmg: T.dmg, r: T.r, spd: T.spd * this.r(.92, 1.08), kx: 0, ky: 0, flash: 0, slow: 0, wind: 0, face: 1, elite: 0, st: this.r(0, 1), cd: this.r(1, T.every || 1), tp: null, tt: 0, ph: this.r(0, TAU), ...o };
    if (e.elite) { e.hp = e.maxHp = hp * 11; e.r *= 1.55; e.dmg *= 1.25; e.spd *= .92; }
    this.E.push(e); return e;
  }
  randAlive() { const a = this.alive(); return a.length ? a[Math.floor(this.rnd() * a.length)] : null; }
  weighted(mix) { let s = 0; for (const k in mix) s += mix[k]; let v = this.rnd() * s; for (const k in mix) if ((v -= mix[k]) <= 0) return EID[k]; return EID[Object.keys(mix)[0]]; }
  director(dt) {
    const L = this.L, n = this.players.length, f = 1 + .5 * (n - 1); let w = L.waves[0]; for (const q of L.waves) if (q[0] <= this.t) w = q;
    if ((this.spawnT -= dt) <= 0) {
      this.spawnT = w[2] * (this.boss ? 2.4 : 1); const alive = this.E.length; let c = w[3] * f; if (alive < w[4] * f && !this.boss) c = Math.max(c, Math.min(10, w[4] * f - alive));
      if (alive < Math.min(380, (this.boss ? w[5] * .4 : w[5]) * f)) for (let i = 0; i < c; i++) this.spawn(this.weighted(w[1]));
    }
    while (this.evi < L.events.length && L.events[this.evi][0] <= this.t) this.event(L.events[this.evi++], f);
    if (!this.boss && !this.bossDone && this.t >= L.time) {
      const p = this.randAlive(); if (!p) return; this.boss = this.spawn(EID[L.boss], p.x, p.y - 150, { rest: 2, mi: 0, act: null }) || null;
      if (!this.boss) { this.E.shift(); return; }
      this.addFx(FX.SPAWN, p.x, p.y - 150, 40); this.ev.push({ e: 'boss', name: L.bossName });
    }
  }
  event([, kind, who, n], f) {
    const p = this.randAlive(); if (!p) return; const t = EID[who];
    if (kind === 'elite') { for (let i = 0; i < Math.max(1, Math.round(f * .7)); i++) this.spawn(t, undefined, undefined, { elite: 1 }); this.ev.push({ e: 'toast', text: 'An elite draws near' }); return; }
    n = Math.round(n * (1 + (f - 1) * .6));
    if (kind === 'ring') { for (let i = 0; i < n; i++) { const a = i / n * TAU; this.spawn(t, p.x + Math.cos(a) * 215, p.y + Math.sin(a) * 215); } this.ev.push({ e: 'toast', text: 'Surrounded!' }); return; }
    const a = this.r(0, TAU), cx = p.x + Math.cos(a) * 320, cy = p.y + Math.sin(a) * 320;
    for (let i = 0; i < n; i++) this.spawn(t, cx + this.r(-45, 45), cy + this.r(-45, 45), { rush: 9, vx: -Math.cos(a), vy: -Math.sin(a) });
  }
  stepEnemies(dt) {
    const E = this.E, n = E.length;
    for (let i = 0; i < n; i++) {
      const e = E[i]; if (e.dead) continue; const T = e.T;
      if (e.flash > -.3) e.flash -= dt; if (e.slow > 0) e.slow -= dt;
      if (!e.tp || e.tp.down || (e.tt -= dt) <= 0) { e.tp = this.nearest(e.x, e.y); e.tt = .4 + this.rnd() * .3; }
      const p = e.tp; let dx = 0, dy = 0, d = 1, sp = e.spd * (e.slow > 0 ? .55 : 1);
      if (p) { dx = p.x - e.x; dy = p.y - e.y; d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d; }
      let mx = dx, my = dy;
      if (e.rush > 0) { e.rush -= dt; mx = e.vx; my = e.vy; sp *= 1.55; if (d > 420 && e.rush < 6) { e.dead = true; continue; } }
      else if (T.boss) { this.bossAI(e, p, dx, dy, d, dt); sp = e.sp; mx = e.mx; my = e.my; }
      else if (d > 470) { const a = this.r(0, TAU); if (p) { e.x = p.x + Math.cos(a) * 310; e.y = p.y + Math.sin(a) * 300; } continue; }
      else if (T.ai === 'fly') { e.ph += dt * 4; const s = Math.sin(e.ph) * .75; mx = dx - dy * s; my = dy + dx * s; }
      else if (T.ai === 'lunge') {
        e.st -= dt;
        if (e.mode === 2) { mx = e.vx; my = e.vy; sp = e.spd * 3.6; if (e.st <= 0) { e.mode = 0; e.st = this.r(1.6, 2.6); } }
        else if (e.mode === 1) { sp = 0; e.wind = 1; if (e.st <= 0) { e.mode = 2; e.wind = 0; e.st = .5; e.vx = dx; e.vy = dy; } }
        else if (d < 95 && e.st <= 0) { e.mode = 1; e.st = .5; }
      }
      else if (T.ai === 'shoot') {
        if (d < 85) { mx = -dx; my = -dy; sp *= .8; } else if (d < 130) { mx = -dy; my = dx; sp *= .5; }
        e.cd -= dt; e.wind = e.cd < .45 && d < 210 ? 1 : 0; if (e.wind) sp = 0;
        if (e.cd <= 0) { e.cd = T.every * this.r(.85, 1.2); if (d < 220 && p) { const a = Math.atan2(dy, dx), m = e.elite ? 2 : 0; for (let j = -m; j <= m; j++) this.foeShot(T.shot, e.x, e.y - 3, a + j * .22, 88, e.dmg, 3.2); } }
      }
      else if (T.ai === 'burst') {
        if (e.mode === 1) { sp = 0; e.wind = 1; if ((e.st -= dt) <= 0) { this.addFx(FX.BOOM, e.x, e.y, 30); for (const q of this.players) if (Math.hypot(q.x - e.x, q.y - e.y) < 34) this.hurt(q, e.dmg); this.kill(e, null); continue; } }
        else if (d < 26) { e.mode = 1; e.st = .6; this.Z.push({ id: this.id(), k: ZONES.WARN, x: e.x, y: e.y, r: 30, t: 0, T: .6, dmg: 0, tag: e }); }
      }
      e.x += (mx * sp + e.kx) * dt; e.y += (my * sp + e.ky) * dt; const k = Math.exp(-7 * dt); e.kx *= k; e.ky *= k;
      if (Math.abs(mx) > .15) e.face = mx > 0 ? 1 : 0;
      if (!T.boss && T.ai !== 'fly' && !e.rush && ((i + this.frame) & 1)) { // crowd spacing, half the crowd per frame
        let c = 0; this.near(e.x, e.y, e.r * .55, (o, ox, oy) => { if (o === e || o.T.ai === 'fly') return; const q = Math.hypot(ox, oy) || .1, push = Math.min(1.2, (e.r + o.r) * .8 - q); if (push > 0) { const s = o.T.boss || o.elite ? 1.4 : .5; e.x -= ox / q * push * s; e.y -= oy / q * push * s; } return ++c > 5; });
      }
      if (p && d < e.r + 5 && !e.air) this.hurt(p, e.dmg);
    }
  }
  warn(x, y, r, T, dmg, end) { this.Z.push({ id: this.id(), k: ZONES.WARN, x, y, r, t: 0, T, dmg, end }); }
  bossAI(e, p, dx, dy, d, dt) {
    e.mx = dx; e.my = dy; e.sp = e.spd; e.wind = 0; if (!p) { e.sp = 0; return; }
    const rage = e.hp < e.maxHp * .5, shot = e.T.shot, aim = Math.atan2(dy, dx), n = this.players.length;
    if (rage && !e.raged) { e.raged = true; if (e.T.rage) { this.ev.push({ e: 'toast', text: 'The Count drops the pretense' }); this.addFx(FX.SPAWN, e.x, e.y, 50); e.spd *= 1.2; } }
    if (d > 330) { e.sp = 120; }
    if (!e.act) { if ((e.rest -= dt) > 0) return; const k = e.T.moves[e.mi++ % e.T.moves.length]; e.act = { k, t: 0, n: 0 }; }
    const a = e.act; a.t += dt; const done = r => { e.act = null; e.air = 0; e.rest = r * (rage ? .6 : 1); };
    switch (a.k) {
      case 'fan': e.sp *= .3; e.wind = a.t < .5 ? 1 : 0; if (a.t > .5 + a.n * .35) { const m = rage ? 4 : 3; for (let i = -m; i <= m; i++) this.foeShot(shot, e.x, e.y, aim + i * .2, 98, e.dmg * .8); this.addFx(FX.SFX, e.x, e.y, 4); if (++a.n >= (rage ? 3 : 2)) done(2); } break;
      case 'ring': e.sp = 0; e.wind = a.t < .6 ? 1 : 0; if (a.t > .6 + a.n * .5) { const c = rage ? 22 : 16; for (let i = 0; i < c; i++) this.foeShot(shot, e.x, e.y, (i + a.n * .5) / c * TAU, 78, e.dmg * .8); this.addFx(FX.SFX, e.x, e.y, 4); if (++a.n >= (rage ? 3 : 2)) done(2.2); } break;
      case 'spiral': e.sp = 0; if (a.t < .4) { e.wind = 1; break; } while (a.n < (a.t - .4) / .085) { const q = a.n * .42, arms = rage ? 3 : 2; for (let i = 0; i < arms; i++) this.foeShot(shot, e.x, e.y, q + i / arms * TAU, 72, e.dmg * .75); if (a.n % 5 === 0) this.addFx(FX.SFX, e.x, e.y, 4); a.n++; } if (a.t > 2.6) done(2); break;
      case 'summon': e.sp = 0; e.wind = 1; if (a.t > .7) { const c = Math.round((rage ? 10 : 7) * (1 + .4 * (n - 1))); for (let i = 0; i < c; i++) { const q = i / c * TAU; this.spawn(EID[e.T.add], e.x + Math.cos(q) * 42, e.y + Math.sin(q) * 42); } this.addFx(FX.SPAWN, e.x, e.y, 46); done(1.6); } break;
      case 'slam': e.sp = 0; e.wind = 1; if (a.t > a.n * .55) { for (const q of this.players) if (!q.down) this.warn(q.x, q.y, 36, .9, e.dmg); if (++a.n >= (rage ? 5 : 3)) done(2); } break;
      case 'rain': e.sp *= .4; while (a.n < a.t / .11) { const q = this.randAlive(); if (q) this.warn(q.x + this.r(-105, 105), q.y + this.r(-85, 85), 23, 1, e.dmg * .9); a.n++; } if (a.t > (rage ? 2.6 : 1.8)) done(2); break;
      case 'charge': if (a.t < .75) { e.sp = 0; e.wind = 1; a.x = dx; a.y = dy; } else if (a.t < 1.35) { e.mx = a.x; e.my = a.y; e.sp = 265; } else if (rage && !a.n) { a.n = 1; a.t = .25; } else done(1.4); break;
      case 'leap': if (!a.n) { a.n = 1; a.sx = e.x; a.sy = e.y; a.x = p.x; a.y = p.y; this.warn(a.x, a.y, 46, 1, e.dmg * 1.2); } e.sp = 0; if (a.t > .15) { e.air = 1; const q = clamp((a.t - .15) / .85, 0, 1); e.x = a.sx + (a.x - a.sx) * q; e.y = a.sy + (a.y - a.sy) * q; } if (a.t >= 1) { for (let i = 0; i < 12; i++) this.foeShot(shot, e.x, e.y, i / 12 * TAU, 74, e.dmg * .7); done(2); } break;
      case 'blink': e.sp = 0; if (!a.n) { a.n = 1; const q = this.r(0, TAU); a.x = p.x + Math.cos(q) * 62; a.y = p.y + Math.sin(q) * 62; this.addFx(FX.SPAWN, e.x, e.y, 26); this.warn(a.x, a.y, 26, .8, e.dmg); } e.air = 1; if (a.t > .8) { e.x = a.x; e.y = a.y; e.air = 0; const q = Math.atan2(p.y - e.y, p.x - e.x); for (let i = -2; i <= 2; i++) this.foeShot(shot, e.x, e.y, q + i * .26, 92, e.dmg * .8); this.addFx(FX.SPAWN, e.x, e.y, 26); done(1.3); } break;
      default: done(1);
    }
  }
  stepZones(dt) {
    for (const z of this.Z) {
      if (z.dead) continue; z.t += dt;
      if (z.tag && z.tag.dead) { z.dead = true; continue; }
      if (z.k === ZONES.WARN) { if (z.t >= z.T) { z.dead = true; if (z.dmg) { this.addFx(FX.BOOM, z.x, z.y, z.r); for (const p of this.players) if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + 3) this.hurt(p, z.dmg); } } continue; }
      if (z.t >= z.T) { z.dead = true; continue; }
      if (z.k === ZONES.HELL && z.p) { const dx = z.p.x - z.x, dy = z.p.y - z.y, d = Math.hypot(dx, dy) || 1; if (d > 30) { z.x += dx / d * 26 * dt; z.y += dy / d * 26 * dt; } }
      if ((z.tick -= dt) <= 0) { z.tick = .4; this.near(z.x, z.y, z.r, (e, dx, dy) => { this.hit(e, z.dmg, z.p, 0, dx, dy, 'flask'); }); }
    }
  }

  // ---------------------------------------------------------------- pickups
  drop(k, x, y, v = 0) { this.P.push({ id: this.id(), k, x, y, v, to: null, sp: 0 }); }
  dropGem(x, y, v) {
    if (this.gems > 240) { const g = this.P[Math.floor(this.rnd() * this.P.length)]; if (g && g.k <= PID.gem3) { g.v += v; g.k = g.v < 3 ? 0 : g.v < 9 ? 1 : 2; return; } }
    this.gems++; this.drop(v < 3 ? 0 : v < 9 ? 1 : 2, x, y, v);
  }
  stepPickups(dt) {
    for (const g of this.P) {
      if (!g.to || g.to.down) {
        g.to = null; g.sp = 0;
        for (const p of this.players) { if (p.down) continue; const d = Math.hypot(p.x - g.x, p.y - g.y); if (g.k === PID.chest ? d < 14 : d < p.st.magnetPx) { g.to = p; g.sp = -55; break; } }
        if (!g.to) continue;
      }
      const p = g.to, dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy) || 1; g.sp = Math.min(420, g.sp + 620 * dt);
      if (d < 9 || g.sp * dt >= d) { g.dead = true; this.collect(g, p); } else { g.x += dx / d * g.sp * dt; g.y += dy / d * g.sp * dt; }
    }
  }
  collect(g, p) {
    switch (PICKUPS[g.k]) {
      case 'gem1': case 'gem2': case 'gem3': { this.gems--; let gr = 0; for (const q of this.players) gr = Math.max(gr, q.st.growth); this.addFx(FX.GEM, p.x, p.y, g.k, p.slot); this.gainXp(g.v * gr); break; }
      case 'coin': case 'sack': this.gold += g.v; this.addFx(FX.COIN, p.x, p.y - 10, g.v); break;
      case 'roast': this.heal(p, 35, true); break;
      case 'magnet': for (const q of this.P) if (q.k <= PID.sack && !q.to) { q.to = p; q.sp = 0; } this.addFx(FX.BELL, p.x, p.y, 60); break;
      case 'bell': this.addFx(FX.BELL, p.x, p.y, 230); for (const e of this.E) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < 270) { if (e.T.boss || e.elite) this.hit(e, e.maxHp * (e.elite ? .3 : .04), p, 0, 0, 0, 'bell'); else this.kill(e, p); } break;
      case 'chest': this.openChest(); break;
    }
  }
  gainXp(v) { if (this.winT) return; this.xp += v; while (this.xp >= this.need) { this.xp -= this.need; this.lvl++; this.need = this.needFor(this.lvl); this.pending++; } }
  openChest() {
    const rewards = {};
    for (const p of this.players) {
      const out = [], evo = p.weapons.find(w => this.canEvo(p, w));
      if (evo) { this.apply(p, { t: 'evo', k: evo.k }); out.push({ t: 'evo', k: evo.k }); }
      else for (let i = 0, n = this.rnd() < .25 ? 2 : 1; i < n; i++) { const o = this.pool(p).filter(o => o.own); if (!o.length) { if (!out.length) out.push({ t: 'gold' }); break; } const c = o[Math.floor(this.rnd() * o.length)]; this.apply(p, c); out.push({ t: c.t, k: c.k, lvl: c.lvl }); }
      rewards[p.id] = out;
    }
    this.gold += 10; this.ev.push({ e: 'chest', rewards });
  }
  sweep() {
    const keep = a => { let j = 0; for (let i = 0; i < a.length; i++) if (!a[i].dead) a[j++] = a[i]; a.length = j; };
    keep(this.E); keep(this.S); keep(this.P); keep(this.Z);
  }

  // ---------------------------------------------------------------- level-ups
  canEvo(p, w) { return !w.evo && w.lvl >= MAX_LVL && p.passives[WEAPONS[w.k].evo.needs] > 0; }
  pool(p) {
    const o = [];
    for (const k of WEAPON_KEYS) {
      const w = p.weapons.find(w => w.k === k);
      if (w) { if (this.canEvo(p, w)) o.push({ t: 'evo', k, w: 12, own: 1 }); else if (w.lvl < MAX_LVL) o.push({ t: 'w', k, lvl: w.lvl + 1, w: 3, own: 1 }); }
      else if (p.weapons.length < SLOTS) o.push({ t: 'w', k, lvl: 1, w: 1.5 });
    }
    const np = Object.keys(p.passives).length;
    for (const k of PASSIVE_KEYS) {
      const l = p.passives[k] || 0, pair = p.weapons.some(w => WEAPONS[w.k].evo.needs === k);
      if (l ? l < PASSIVES[k].max : np < SLOTS) o.push({ t: 'p', k, lvl: l + 1, w: l ? 1.6 : pair ? 1.8 : 1, own: l ? 1 : 0 });
    }
    return o;
  }
  roll(p) {
    const o = this.pool(p), out = [];
    while (out.length < 3 && o.length) { let s = 0; for (const c of o) s += c.w; let v = this.rnd() * s, i = 0; while (i < o.length - 1 && (v -= o[i].w) > 0) i++; const [c] = o.splice(i, 1); out.push({ t: c.t, k: c.k, lvl: c.lvl || 0 }); }
    if (out.length < 3) out.push({ t: 'heal' }); if (out.length < 3) out.push({ t: 'gold' });
    return out;
  }
  startLevelup() {
    this.phase = 'levelup'; this.pickT = 25;
    for (const p of this.players) { p.offers = this.roll(p); p.picked = false; }
    this.ev.push({ e: 'levelup', lvl: this.lvl });
  }
  reroll(id) { const p = this.players.find(p => p.id === id); if (!p || p.picked || p.rerolls < 1 || this.phase !== 'levelup') return false; p.rerolls--; p.offers = this.roll(p); return true; }
  pick(id, i) {
    const p = this.players.find(p => p.id === id); if (!p || p.picked || this.phase !== 'levelup' || !p.offers[i]) return false;
    this.apply(p, p.offers[i]); p.picked = true; p.offers = null; this.checkPicks(); return true;
  }
  checkPicks() {
    if (this.players.some(p => !p.picked)) return;
    this.pending--; if (this.pending > 0) return this.startLevelup();
    this.phase = 'play'; for (const p of this.players) p.inv = Math.max(p.inv, .7); this.ev.push({ e: 'resume' });
  }
  apply(p, o) {
    if (o.t === 'w') { const w = p.weapons.find(w => w.k === o.k); if (w) w.lvl = Math.min(MAX_LVL, w.lvl + 1); else if (p.weapons.length < SLOTS) p.weapons.push({ k: o.k, lvl: 1, evo: false, cd: .3 }); }
    else if (o.t === 'p') p.passives[o.k] = Math.min(PASSIVES[o.k].max, (p.passives[o.k] || 0) + 1);
    else if (o.t === 'evo') { const w = p.weapons.find(w => w.k === o.k); if (w) { w.evo = true; this.ev.push({ e: 'toast', text: `${p.name}: ${WEAPONS[o.k].name} became ${WEAPONS[o.k].evo.name}` }); } }
    else if (o.t === 'heal') this.heal(p, 40, true); else if (o.t === 'gold') this.gold += 15;
    this.recalc(p); this.ev.push({ e: 'build', id: p.id });
  }
}

// Autopilot: plays behind the start menu and in balance tests.
const Bot = {
  steer(sim, p) {
    if (p.down) return [0, 0];
    let bx = 0, by = 0, best = -1e9;
    let goal = null, gd = 1e9;
    for (const q of sim.players) if (q.down) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < gd) { gd = d; goal = q; } }
    if (!goal) for (const g of sim.P) { const d = Math.hypot(g.x - p.x, g.y - p.y) / (g.k === PID.chest ? 4 : g.k === PID.roast && p.hp < p.maxHp * .6 ? 4 : 1); if (d < gd && d < 260) { gd = d; goal = g; } }
    if (!goal) { let e = null; for (const q of sim.E) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < gd) { gd = d; e = q; } } if (e && gd > 45) goal = e; } // nothing to collect: go looking for a fight
    const kn = p.weapons.find(w => w.k === 'knife'); if (kn && kn.cd < .1 && goal !== null) { let e = null, d0 = 120; sim.near(p.x, p.y, 120, (q, dx, dy) => { const d = Math.hypot(dx, dy); if (d < d0) { d0 = d; e = q; } }); if (e && d0 > 18) return [(e.x - p.x) / d0, (e.y - p.y) / d0]; } // turn to throw
    const foes = []; sim.near(p.x, p.y, 70, e => { foes.push(e); return foes.length > 60; });
    for (let i = 0; i <= 16; i++) {
      const a = i / 16 * TAU, mx = i === 16 ? 0 : Math.cos(a), my = i === 16 ? 0 : Math.sin(a), x = p.x + mx * 26, y = p.y + my * 26; let s = 0;
      for (const e of foes) { const d = Math.hypot(e.x - x, e.y - y) - e.r; s -= (e.T.boss ? 5 : 1) * 700 / (Math.max(3, d) ** 2); }
      for (const b of sim.S) if (b.foe) { const tx = x - b.x, ty = y - b.y; if (tx * tx + ty * ty < 4900) for (let t = 0; t < .7; t += .14) { const d = Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y); if (d < 13) { s -= 60; break; } } }
      for (const z of sim.Z) if (z.k === ZONES.WARN && Math.hypot(z.x - x, z.y - y) < z.r + 10) s -= 110;
      if (goal) s -= Math.hypot(goal.x - x, goal.y - y) * .3;
      if (p.mx || p.my) s += (mx * p.mx + my * p.my) * 2.5;
      if (s > best) { best = s; bx = mx; by = my; }
    }
    return [bx, by];
  },
  choose(p) {
    const v = o => o.t === 'evo' ? 100 : o.t === 'w' ? (p.weapons.some(w => w.k === o.k) ? 10 + o.lvl : 9) : o.t === 'p' ? (p.weapons.some(w => WEAPONS[w.k].evo.needs === o.k) && !p.passives[o.k] ? 12 : 7) : 1;
    let b = 0; p.offers.forEach((o, i) => { if (v(o) > v(p.offers[b])) b = i; }); return b;
  },
  run(sim) {
    if (sim.phase === 'levelup') { for (const p of sim.players.slice()) if (!p.picked) sim.pick(p.id, this.choose(p)); return; }
    if (sim.phase !== "play") return; sim.buildGrid();
    for (const p of sim.players) if ((sim.frame + p.slot) % 4 === 0) [p.mx, p.my] = this.steer(sim, p);
  }
};
