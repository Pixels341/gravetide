// Draws the world to a low-resolution canvas (about 480x270) that CSS scales up in whole pixels.
const P_COL = ['#e0564f', '#6f8fd6', '#74b05a', '#ffd97a'];
const BOOM_COL = [['#f2ead6', '#8d8069'], ['#74b05a', '#274d3a'], ['#74b05a', '#1f4f55'], ['#f2a93b', '#b3303a'], ['#d4f0f7', '#46749f'], ['#e0564f', '#6e1f2e']];
const hash = (a, b, c = 0) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const R = {
  cv: null, g: null, w: 480, h: 270, scale: 3, cam: { x: 0, y: 0, set: false }, shake: 0, parts: [], nums: [], fl: [], li: -1, ground: null, offX: 0, offY: 0, opt: { shake: true, nums: true }, now: 0,
  init(cv) { this.cv = cv; this.g = cv.getContext('2d', { alpha: false }); this.dark = mkCanvas(8, 8); this.resize(); addEventListener('resize', () => this.resize()); },
  resize() {
    const d = Math.min(devicePixelRatio || 1, 4), W = innerWidth * d, H = innerHeight * d; if (!W || !H) return;
    const s = this.scale = Math.max(1, Math.round(Math.sqrt(W * H / (480 * 270))));
    this.w = this.cv.width = Math.ceil(W / s); this.h = this.cv.height = Math.ceil(H / s);
    this.cv.style.width = this.w * s / d + 'px'; this.cv.style.height = this.h * s / d + 'px';
    this.dark.width = this.w; this.dark.height = this.h; this.g.imageSmoothingEnabled = false;
  },
  reset() { this.parts.length = this.nums.length = this.fl.length = 0; this.cam.set = false; this.shake = 0; },

  // ------------------------------------------------------------ ground
  setLevel(li) {
    if (this.li === li) return; this.li = li; const L = this.look = LEVELS[li].look, N = 256, c = this.ground = mkCanvas(N, N), g = c.getContext('2d');
    g.fillStyle = L.base; g.fillRect(0, 0, N, N);
    const noise = (x, y, s, k) => { const n = N / s, fx = x / s, fy = y / s, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0, S = t => t * t * (3 - 2 * t), q = (a, b) => hash(((a % n) + n) % n, ((b % n) + n) % n, li * 7 + k); const a = q(x0, y0) + (q(x0 + 1, y0) - q(x0, y0)) * S(u), b = q(x0, y0 + 1) + (q(x0 + 1, y0 + 1) - q(x0, y0 + 1)) * S(u); return a + (b - a) * S(v); };
    if (L.kind === 'stone' || L.kind === 'tile') {
      const w = 32, h = L.kind === 'tile' ? 32 : 16;
      for (let r = 0; r < N / h; r++) for (let q = 0; q < N / w; q++) {
        const o = L.kind === 'stone' && r % 2 ? 16 : 0, x = (q * w + o) % N, y = r * h, k = L.kind === 'tile' ? (q + r) % 2 * 2 + (hash(q, r, 5) > .82 ? 1 : 0) : Math.floor(hash(q, r, 9) * 4);
        for (const X of [x, x - N]) { g.fillStyle = L.tones[k]; g.fillRect(X, y, w, h); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(X, y + h - 1, w, 1); g.fillRect(X + w - 1, y, 1, h); g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(X, y, w - 1, 1); g.fillRect(X, y, 1, h - 1); }
      }
      for (let i = 0; i < 260; i++) { g.fillStyle = hash(i, 1) > .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.05)'; g.fillRect(hash(i, 2) * N, hash(i, 3) * N, 1 + hash(i, 4) * 3, 1); }
    } else {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = noise(x, y, 64, 1) * .55 + noise(x, y, 32, 2) * .3 + noise(x, y, 8, 3) * .15 + ((x + y) % 2 ? .015 : -.015), k = v < .38 ? 3 : v < .47 ? 0 : v > .62 ? 2 : v > .54 ? 1 : -1; if (k >= 0) { g.fillStyle = L.tones[k]; g.fillRect(x, y, 1, 1); } }
      for (let i = 0; i < 230; i++) {
        const x = Math.floor(hash(i, 12, li) * (N - 6)) + 2, y = Math.floor(hash(i, 13, li) * (N - 6)) + 3, q = hash(i, 14); g.fillStyle = q > .75 ? L.speck : L.tones[q > .4 ? 2 : 3];
        if (L.kind === 'grass') { g.fillRect(x, y - 1, 1, 2); g.fillRect(x + 2, y - 2, 1, 3); if (q > .5) g.fillRect(x - 2, y, 1, 1); } else if (L.kind === 'mud') { g.fillRect(x, y, 3 + q * 5, 1); if (q > .8) g.fillRect(x + 1, y + 1, 3, 1); } else { g.fillStyle = q > .7 ? '#e6f0f4' : L.tones[2]; g.fillRect(x, y, q > .7 ? 1 : 3, 1); }
      }
    }
    this.pat = this.g.createPattern(c, 'repeat');
  },
  decor(cx, cy) { // deterministic scenery, so every player sees the same world
    if (hash(cx, cy, this.li + 1) > .52) return null;
    const x = Math.round((cx + .15 + hash(cx, cy, 21) * .7) * 58), y = Math.round((cy + .15 + hash(cx, cy, 22) * .7) * 58); if (Math.hypot(x, y) < 44) return null;
    const d = this.look.decor, k = d[Math.floor(hash(cx, cy, 23) * d.length)]; return { k, x, y, f: hash(cx, cy, 24) > .5 ? 1 : 0 };
  },

  // ------------------------------------------------------------ text
  gl: {},
  glyph(ch, col) {
    const k = ch + col; if (this.gl[k]) return this.gl[k]; const F = FONT[ch] || FONT['?'], c = mkCanvas(F.length + 2, 10), g = c.getContext('2d');
    const put = (ox, oy) => F.forEach((b, x) => { for (let y = 0; y < 8; y++) if (b >> y & 1) g.fillRect(x + 1 + ox, y + 1 + oy, 1, 1); });
    g.fillStyle = OUTLINE; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) put(a, b); g.fillStyle = col; put(0, 0); return this.gl[k] = c;
  },
  text(s, x, y, col, align = .5) { s = String(s); let w = 0; for (const c of s) w += c === ' ' ? 4 : (FONT[c] || FONT['?']).length + 1; x = Math.round(x - w * align); y = Math.round(y); for (const c of s) { if (c !== ' ') this.g.drawImage(this.glyph(c, col), x - 1, y - 1); x += c === ' ' ? 4 : (FONT[c] || FONT['?']).length + 1; } },

  // ------------------------------------------------------------ effects
  spark(x, y, n, cols, sp, life = .4, up = 0) { if (this.parts.length > 420) n = Math.min(n, 2); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = sp * (.3 + Math.random() * .7); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, t: 0, T: life * (.6 + Math.random() * .7), c: cols[Math.floor(Math.random() * cols.length)], s: Math.random() > .6 ? 2 : 1 }); } },
  bodyCols: {},
  colsOf(type) { const k = ENEMIES[type] ? ENEMIES[type].k : 'ghoul'; if (this.bodyCols[k]) return this.bodyCols[k]; const set = {}; for (const r of Atlas.grid(k, 'a').rows) for (const c of r) if (c !== '.' && c !== 'k') set[c] = (set[c] || 0) + 1; return this.bodyCols[k] = Object.keys(set).sort((a, b) => set[b] - set[a]).slice(0, 4).map(c => PAL[c]); },
  onFx(list, W) {
    const vx = this.cam.x, vy = this.cam.y, mine = W.players.find(p => p.slot === W.me);
    for (const f of list) {
      const far = Math.abs(f.x - vx) > this.w / 2 + 40 || Math.abs(f.y - vy) > this.h / 2 + 40, vol = far ? .25 : 1;
      switch (f.k) {
        case FX.DMG: if (!far) { if (this.opt.nums && this.nums.length < 90) this.nums.push({ x: f.x + Math.random() * 8 - 4, y: f.y, s: f.a, c: f.b ? '#ffd97a' : '#f2ead6', t: 0, T: .55, big: f.b }); Snd.play('hit', .5); } break;
        case FX.DIE: if (f.b && !f.a) { Snd.play('down'); this.spark(f.x, f.y, 20, ['#e0564f', '#6e1f2e'], 90); break; } if (!far) { const T = ENEMIES[f.a]; this.spark(f.x, f.y, T && T.boss ? 60 : f.b ? 26 : 7, this.colsOf(f.a), T && T.boss ? 170 : 75, .45, 20); } Snd.play('die', vol * .7); if (f.b) Snd.play('boom', vol); break;
        case FX.SLASH: this.fl.push({ k: 'slash', x: f.x, y: f.y, len: f.a, side: f.b & 1 ? 1 : -1, evo: f.b & 2, slot: f.b >> 2, t: 0, T: .17 }); Snd.play('whip', vol); break;
        case FX.ZAP: this.fl.push({ k: 'zap', x: f.x, y: f.y, r: f.a, evo: f.b, t: 0, T: .2, seed: Math.random() * 99 }); if (!far) this.spark(f.x, f.y, 5, ['#ffd97a', '#f2ead6'], 80, .3); Snd.play('zap', vol); break;
        case FX.BOOM: this.fl.push({ k: 'boom', x: f.x, y: f.y, r: f.a, t: 0, T: .3 }); this.spark(f.x, f.y, 9, BOOM_COL[this.li], 95, .4); if (!far) this.shake = Math.max(this.shake, 3); Snd.play('boom', vol); break;
        case FX.GEM: if (f.b === W.me) Snd.play('gem'); this.spark(f.x, f.y - 6, 2, [['#6f8fd6', '#74b05a', '#e0564f'][f.a] || '#6f8fd6'], 40, .25); break;
        case FX.HEAL: this.nums.push({ x: f.x, y: f.y, s: '+' + f.a, c: '#74b05a', t: 0, T: .8 }); if (!far && f.a > 9) Snd.play('heal'); break;
        case FX.HURT: if (f.b === W.me) { this.shake = Math.max(this.shake, 4); this.hurtT = .25; Snd.play('hurt'); } this.nums.push({ x: f.x, y: f.y, s: '-' + f.a, c: '#e0564f', t: 0, T: .6 }); this.spark(f.x, f.y + 8, 6, ['#b3303a', '#e0564f'], 70); break;
        case FX.COIN: this.nums.push({ x: f.x, y: f.y, s: '+' + f.a, c: '#f2a93b', t: 0, T: .7 }); Snd.play('coin'); break;
        case FX.SFX: Snd.play(['', 'bolt', 'knife', 'axe', 'foe'][f.a] || 'hit', vol * .8); break;
        case FX.BELL: this.fl.push({ k: 'ring', x: f.x, y: f.y, r: f.a, t: 0, T: .45 }); Snd.play(f.a > 200 ? 'bell' : 'heal'); if (f.a > 200) this.shake = 5; break;
        case FX.SPAWN: this.fl.push({ k: 'ring', x: f.x, y: f.y, r: f.a, t: 0, T: .4, c: '#e0564f' }); this.spark(f.x, f.y, 16, ['#6e1f2e', '#2b2a38', '#b3303a'], 100, .5); Snd.play('summon', vol); break;
        case FX.SMASH: Snd.play('smash', vol); this.spark(f.x, f.y, 7, ['#7fd0bf', '#3f8f86'], 80, .3); break;
      }
    }
  },
  light(r) { const k = 'L' + r; if (this.gl[k]) return this.gl[k]; const c = mkCanvas(r * 2, r * 2), g = c.getContext('2d'); for (let y = 0; y < r * 2; y++) for (let x = 0; x < r * 2; x++) { const d = Math.hypot(x - r + .5, y - r + .5) / r; if (d >= 1) continue; const v = (1 - d) * 5.5 + ((x + y) % 2 ? .25 : -.25), a = clamp(Math.floor(v + .5) / 4, 0, 1); if (a > 0) { g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(x, y, 1, 1); } } return this.gl[k] = c; },
  ring(x, y, r, col, a, w = 1) { const g = this.g; g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(x, y, Math.max(.1, r), Math.max(.1, r), 0, 0, TAU); g.stroke(); g.globalAlpha = 1; },
  disc(x, y, r, col, a) { const g = this.g; g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.ellipse(x, y, Math.max(.1, r), Math.max(.1, r), 0, 0, TAU); g.fill(); g.globalAlpha = 1; },

  // ------------------------------------------------------------ frame
  draw(W, dt) {
    const g = this.g, w = this.w, h = this.h, now = this.now += dt; this.setLevel(W.li); g.imageSmoothingEnabled = false;
    const me = W.players.find(p => p.slot === W.me) || W.players[0]; if (!me) return;
    const c = this.cam, tx = me.x + this.offX, ty = me.y + this.offY; if (!c.set || Math.hypot(tx - c.x, ty - c.y) > 400) { c.x = tx; c.y = ty; c.set = true; } else { const k = 1 - Math.exp(-14 * dt); c.x += (tx - c.x) * k; c.y += (ty - c.y) * k; }
    let sx = 0, sy = 0; if (this.shake > 0) { if (this.opt.shake) { sx = (Math.random() - .5) * this.shake; sy = (Math.random() - .5) * this.shake; } this.shake = Math.max(0, this.shake - dt * 16); }
    const ox = Math.round(w / 2 - c.x + sx), oy = Math.round(h / 2 - c.y + sy), vis = (x, y, m = 24) => x + ox > -m && x + ox < w + m && y + oy > -m && y + oy < h + m;
    // ground
    g.save(); g.translate(ox, oy); g.fillStyle = this.pat; g.fillRect(-ox, -oy, w, h); g.restore();
    const items = [], lights = []; const x0 = Math.floor((-ox - 20) / 58), x1 = Math.floor((w - ox + 20) / 58), y0 = Math.floor((-oy - 20) / 58), y1 = Math.floor((h - oy + 30) / 58);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) { const d = this.decor(cx, cy); if (!d) continue; const s = Atlas.get(d.k), im = s.base[d.f][0]; if (ART[d.k].flat) g.drawImage(im, d.x + ox - (s.w >> 1), d.y + oy - (s.h >> 1)); else { items.push({ y: d.y, im, x: d.x, h: s.h, sh: s.w }); if (s.glow) lights.push([d.x, d.y - 6, 38 + Math.round(Math.sin(now * 9 + cx) * 1.5) * 2]); } }
    // zones
    for (const z of W.Z) {
      const x = Math.round(z.x + ox), y = Math.round(z.y + oy), pr = z.pr === undefined ? clamp(z.t / z.T, 0, 1) : z.pr;
      if (z.k === ZONES.WARN) { this.disc(x, y, z.r, '#b3303a', .18); this.disc(x, y, z.r * pr, '#e0564f', .3); this.ring(x, y, z.r, '#ffd97a', .5 + .4 * Math.sin(now * 22), 1); continue; }
      const hell = z.k === ZONES.HELL, C = hell ? ['#b3303a', '#d9772b', '#ffd97a'] : ['#1f4f55', '#3f8f86', '#7fd0bf'], a = Math.min(1, (1 - pr) * 5, pr * 12 + .3); this.disc(x, y, z.r, C[0], .42 * a); this.disc(x, y, z.r * .72, C[1], .3 * a);
      for (let i = 0; i < z.r * .9; i++) { const q = hash(z.id, i) * TAU, d = Math.sqrt(hash(z.id, i, 3)) * z.r * .92, f = (now * 2.6 + hash(z.id, i, 5)) % 1; g.globalAlpha = a * (1 - f); g.fillStyle = C[f < .35 ? 2 : 1]; g.fillRect(Math.round(x + Math.cos(q) * d), Math.round(y + Math.sin(q) * d - f * 9), f < .5 ? 2 : 1, 3); } g.globalAlpha = 1; lights.push([z.x, z.y, Math.round(z.r * 1.7 / 8) * 8]);
    }
    // auras under everyone
    for (const p of W.players) if (p.aura && !p.down) { const x = Math.round(p.x + ox), y = Math.round(p.y + oy + 2), C = p.auraEvo ? ['#ffd97a', '#f2ead6'] : ['#c9bfa5', '#f2ead6']; this.disc(x, y, p.aura, C[0], .13 + .03 * Math.sin(now * 5)); this.ring(x, y, p.aura - 1, C[1], .35); for (let i = 0; i < 10; i++) { const q = i / 10 * TAU + now * .5, f = (now * .7 + i * .37) % 1; g.globalAlpha = .5 * (1 - f); g.fillStyle = C[1]; g.fillRect(Math.round(x + Math.cos(q) * p.aura * f), Math.round(y + Math.sin(q) * p.aura * f), 2, 2); } g.globalAlpha = 1; }
    // pickups
    for (const o of W.P) { if (!vis(o.x, o.y)) continue; const k = PICKUPS[o.k], s = Atlas.get(k), b = k === 'chest' ? 0 : Math.round(Math.sin(now * 4 + o.id) * 1.2); g.drawImage(s.base[1][0], Math.round(o.x + ox - s.w / 2), Math.round(o.y + oy - s.h / 2 + b)); if (k === 'chest') { this.ring(o.x + ox, o.y + oy, 12 + Math.sin(now * 5) * 2, '#ffd97a', .5); lights.push([o.x, o.y, 40]); } }
    // actors, back to front
    for (const e of W.E) if (vis(e.x, e.y, 60)) items.push({ y: e.y + (e.T.boss ? 12 : 5), e });
    for (const p of W.players) items.push({ y: p.y + 7.1, p });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) { if (it.e) this.enemy(it.e, ox, oy); else if (it.p) this.player(it.p, W, ox, oy, lights); else { g.globalAlpha = .28; g.fillStyle = '#000'; g.beginPath(); g.ellipse(it.x + ox, it.y + oy, it.sh * .42, 3, 0, 0, TAU); g.fill(); g.globalAlpha = 1; g.drawImage(it.im, it.x + ox - (it.im.width >> 1), it.y + oy - it.h + 2); } }
    // shots
    for (const s of W.S) { if (!vis(s.x, s.y)) continue; const k = SHOTS[s.k]; if (!k) continue; const im = Atlas.rotated(k, k === 's_bolt' || k === 's_spirit' || (k[0] === 'b' && k !== 'b_ice') ? (k === 'b_bone' ? now * 12 + s.id : 0) : s.a, s.s || 1); g.drawImage(im, Math.round(s.x + ox - im.width / 2), Math.round(s.y + oy - im.height / 2)); if (ART[k] ? ART[k].glow : SWAPS[k][0] === 's_bolt') lights.push([s.x, s.y, 16]); }
    this.effects(W, dt, ox, oy);
    // night, with light punched out of it
    const d = this.dark.getContext('2d'); d.globalCompositeOperation = 'source-over'; d.clearRect(0, 0, w, h); d.globalAlpha = this.look.night; d.fillStyle = this.look.dark; d.fillRect(0, 0, w, h); d.globalAlpha = 1; d.globalCompositeOperation = 'destination-out';
    for (const [x, y, r] of lights) { const im = this.light(Math.max(8, r)); d.drawImage(im, Math.round(x + ox - im.width / 2), Math.round(y + oy - im.height / 2)); } g.drawImage(this.dark, 0, 0);
    // numbers and markers stay readable above the dark
    for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]; if ((n.t += dt) > n.T) { this.nums.splice(i, 1); continue; } const q = n.t / n.T; g.globalAlpha = q > .7 ? (1 - q) / .3 : 1; this.text(n.s, n.x + ox, n.y + oy - 14 * (1 - (1 - q) ** 2) - (n.big ? 3 : 0), n.c); } g.globalAlpha = 1;
    if (W.players.length > 1) for (const p of W.players) if (vis(p.x, p.y)) this.text(p.name || '', p.x + ox, p.y + oy - 21, P_COL[p.slot]);
    const arrow = (x, y, col, r) => { if (vis(x, y, -8)) return; const a = Math.atan2(y + oy - h / 2, x + ox - w / 2), k = Math.min((w / 2 - 12) / Math.abs(Math.cos(a) || 1e-6), (h / 2 - 22) / Math.abs(Math.sin(a) || 1e-6)), X = w / 2 + Math.cos(a) * k, Y = h / 2 + Math.sin(a) * k; g.fillStyle = OUTLINE; for (const [z, f] of [[r + 2, OUTLINE], [r, col]]) { g.fillStyle = f; g.beginPath(); g.moveTo(X + Math.cos(a) * z, Y + Math.sin(a) * z); g.lineTo(X + Math.cos(a + 2.4) * z, Y + Math.sin(a + 2.4) * z); g.lineTo(X + Math.cos(a - 2.4) * z, Y + Math.sin(a - 2.4) * z); g.fill(); } };
    if (!W.demo) { for (const p of W.players) if (p.slot !== W.me) arrow(p.x, p.y, P_COL[p.slot], 6); for (const o of W.P) if (PICKUPS[o.k] === 'chest') arrow(o.x, o.y, '#ffd97a', 5); if (W.boss) arrow(W.boss.x, W.boss.y, '#b3303a', 8); }
    if (this.hurtT > 0) { this.hurtT -= dt; g.globalAlpha = this.hurtT * 1.3; g.fillStyle = '#b3303a'; const b = 6; g.fillRect(0, 0, w, b); g.fillRect(0, h - b, w, b); g.fillRect(0, 0, b, h); g.fillRect(w - b, 0, b, h); g.globalAlpha = 1; }
  },
  enemy(e, ox, oy) {
    const g = this.g, T = e.T, s = Atlas.get(T.k), now = this.now, sc = (T.scale || 1) * (e.elite ? 1.55 : 1), float = T.ai === 'fly' || T.k === 'fireskull' || T.k === 'widow'; let i = 0;
    if (s.n === 4) i = Math.floor(now * (4 + T.spd * .09) + e.id) & 3; else if (s.n === 2) i = Math.floor(now * 8 + e.id) & 1;
    let lift = float ? 4 + Math.sin(now * 5 + e.id) * 2 : s.n === 4 && (i & 1) ? 1 : 0, sx = sc, sy = sc, alpha = T.alpha || 1;
    if (T.anim === 'squash' || T.k === 'mireking' || T.k === 'broodmother') { const q = Math.sin(now * (T.boss ? 4 : 8) + e.id) * .08; sx *= 1 + q; sy *= 1 - q; }
    if (e.air) { if (T.k === 'mireking') lift = 34; else alpha = .12; }
    const v = e.flash > 0 ? 'hit' : e.wind && Math.floor(now * 14) & 1 ? 'hot' : e.slow > 0 ? 'ice' : e.elite ? 'elite' : '', im = Atlas.frame(s, i, e.face, v), W = Math.round(im.width * sx), H = Math.round(im.height * sy), x = Math.round(e.x + ox), y = Math.round(e.y + oy), foot = y + Math.round(s.h * sc / 2) - 1;
    g.globalAlpha = .3; g.fillStyle = '#000'; g.beginPath(); g.ellipse(x, foot, im.width * sc * .36, 2 + sc, 0, 0, TAU); g.fill(); g.globalAlpha = alpha;
    g.drawImage(im, x - (W >> 1), Math.round(foot + 1 - H - lift), W, H); g.globalAlpha = 1;
  },
  player(p, W, ox, oy, lights) {
    const g = this.g, x = Math.round(p.x + ox), y = Math.round(p.y + oy), now = this.now;
    if (p.down) {
      const s = Atlas.get('grave'); g.drawImage(s.base[1][0], x - (s.w >> 1), y - s.h + 8); lights.push([p.x, p.y, 48]);
      this.ring(x, y, 27, P_COL[p.slot], .5 + .25 * Math.sin(now * 5)); if (p.rev > 0) { g.strokeStyle = '#74b05a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + p.rev * TAU); g.stroke(); } return;
    }
    lights.push([p.x, p.y, p.slot === W.me ? 112 : 88]);
    const s = Atlas.get(p.hero), i = p.moving ? Math.floor(now * 9) & 3 : 0, bob = p.moving && (i & 1) ? 1 : 0;
    g.globalAlpha = .35; g.fillStyle = '#000'; g.beginPath(); g.ellipse(x, y + 8, 6, 2.5, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
    if (W.players.length > 1) { g.strokeStyle = P_COL[p.slot]; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y + 8, 8, 3.5, 0, 0, TAU); g.stroke(); }
    if (p.inv > 0 && p.hurtT <= 0 && Math.floor(now * 16) & 1) g.globalAlpha = .55;
    g.drawImage(Atlas.frame(s, i, p.face, p.hurtT > 0 ? 'hit' : ''), x - (s.w >> 1), y + 9 - s.h - bob); g.globalAlpha = 1;
    if (p.halo) { const k = p.halo.evo ? 's_ossuary' : 's_skull'; for (let n = 0; n < p.halo.n; n++) { const a = p.halo.a + n / p.halo.n * TAU, im = Atlas.get(k).base[Math.cos(a + 1.57) > 0 ? 1 : 0][0]; g.drawImage(im, Math.round(x + Math.cos(a) * p.halo.r - im.width / 2), Math.round(y + Math.sin(a) * p.halo.r - im.height / 2)); } }
    if (!W.demo) { const f = clamp(p.hp / p.maxHp, 0, 1); g.fillStyle = OUTLINE; g.fillRect(x - 9, y + 11, 18, 4); g.fillStyle = '#6e1f2e'; g.fillRect(x - 8, y + 12, 16, 2); g.fillStyle = f > .35 ? '#74b05a' : '#e0564f'; g.fillRect(x - 8, y + 12, Math.max(f > 0 ? 1 : 0, Math.round(16 * f)), 2); }
  },
  effects(W, dt, ox, oy) {
    const g = this.g;
    for (let i = this.fl.length - 1; i >= 0; i--) {
      const f = this.fl[i]; if ((f.t += dt) > f.T) { this.fl.splice(i, 1); continue; } const q = f.t / f.T; let x = Math.round(f.x + ox), y = Math.round(f.y + oy);
      if (f.k === 'slash') { const p = W.players.find(p => p.slot === f.slot); if (p) x = Math.round(p.x + ox); const L = f.len * Math.min(1, .45 + q * 1.6), th = 15 * (1 - q * .8) * f.len / 68; for (const [k, c] of f.evo ? [[1, '#6e1f2e'], [.7, '#b3303a'], [.35, '#ffd97a']] : [[1, '#46749f'], [.7, '#c9bfa5'], [.35, '#ffffff']]) { g.globalAlpha = 1 - q * q; g.fillStyle = c; g.beginPath(); g.moveTo(x, y + 3); g.quadraticCurveTo(x + f.side * L * .55, y - th * k - 5, x + f.side * L, y + 2); g.quadraticCurveTo(x + f.side * L * .55, y + th * k * .35, x, y + 3); g.fill(); } g.globalAlpha = 1; }
      else if (f.k === 'zap') { g.globalAlpha = 1 - q; for (const [lw, c] of [[5, f.evo ? '#a77bc4' : '#f2a93b'], [2, '#fff6df']]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); let X = x + (hash(f.seed, 1) - .5) * 60; g.moveTo(X, y - 190); for (let k = 1; k < 8; k++) g.lineTo(x + (hash(Math.floor(f.seed * 9), k) - .5) * 30 * (1 - k / 8) + (X - x) * (1 - k / 8), y - 190 + 190 * k / 8); g.lineTo(x, y); g.stroke(); } this.disc(x, y, f.r * (.6 + q * .4), '#ffd97a', .5 * (1 - q)); this.ring(x, y, f.r, '#fff6df', 1 - q); g.globalAlpha = 1; }
      else if (f.k === 'boom') { const C = BOOM_COL[this.li]; this.disc(x, y, f.r * (.5 + q * .5), C[0], .7 * (1 - q)); this.ring(x, y, f.r * (.6 + q * .5), C[1], 1 - q, 3); }
      else if (f.k === 'ring') this.ring(x, y, f.r * (1 - (1 - q) ** 2), f.c || '#ffd97a', 1 - q, 3);
    }
    for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; if ((p.t += dt) > p.T) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .93; p.vy = p.vy * .93 + 130 * dt; g.fillStyle = p.c; g.fillRect(Math.round(p.x + ox), Math.round(p.y + oy), p.s, p.s); }
  }
};
