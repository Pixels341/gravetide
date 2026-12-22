// Turns ART strings into canvases: adds an outline, generates walk frames, flips and tints.
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
const OUTLINE = '#0b0f14';
const SPR = {};
const Atlas = {
  grid(name, frame) {
    let src = name, map = null;
    if (SWAPS[name]) [src, map] = SWAPS[name];
    const art = ART[src]; if (!art) throw new Error('no sprite ' + name);
    let rows = parseArt(art[frame] || art.a, art.m);
    if (art.flipY) rows = rows.slice().reverse();
    if (map) rows = rows.map(r => r.replace(/./g, c => map[c] || c));
    return { rows, art };
  },
  // Walk cycle: lift the bottom `legs` rows of one half by a pixel.
  step(rows, legs, side) {
    const h = rows.length, w = rows[0].length, mid = w >> 1, out = rows.map(r => [...r]);
    const a = side ? mid : 0, b = side ? w : mid;
    for (let y = h - legs; y < h; y++) for (let x = a; x < b; x++) out[y - 1][x] = rows[y][x] === '.' && y === h - legs ? out[y - 1][x] : rows[y][x];
    for (let x = a; x < b; x++) out[h - 1][x] = '.';
    return out.map(r => r.join(''));
  },
  paint(rows, outline) {
    const h = rows.length, w = rows[0].length, c = mkCanvas(w + 2, h + 2), g = c.getContext('2d');
    const on = (x, y) => y >= 0 && y < h && x >= 0 && x < w && rows[y][x] !== '.';
    if (outline) { g.fillStyle = OUTLINE; for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const ch = rows[y][x]; if (ch !== '.') { g.fillStyle = PAL[ch] || '#f0f'; g.fillRect(x + 1, y + 1, 1, 1); } }
    return c;
  },
  tint(c, color, amt) {
    const o = mkCanvas(c.width, c.height), g = o.getContext('2d');
    g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = amt; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
    return o;
  },
  flip(c) { const o = mkCanvas(c.width, c.height), g = o.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0); return o; },
  get(name) {
    if (SPR[name]) return SPR[name];
    const { rows, art } = this.grid(name, 'a');
    let frames = [rows];
    if (art.b) frames = [rows, this.grid(name, 'b').rows];
    else if (art.legs) frames = [rows, this.step(rows, art.legs, 0), rows, this.step(rows, art.legs, 1)];
    const outline = !art.flat && !art.glow;
    const right = frames.map(r => this.paint(r, outline)), left = right.map(c => this.flip(c));
    const s = { name, w: right[0].width, h: Math.max(...right.map(c => c.height)), n: frames.length, legs: !!art.legs, glow: art.glow, base: [left, right], vars: {}, rot: null };
    return SPR[name] = s;
  },
  // variant: '' normal, 'hit' white flash, 'ice' slowed, 'hot' winding up, 'elite' gilded
  frame(s, i, face, v) {
    if (!v) return s.base[face][i];
    const k = v + face + i; if (s.vars[k]) return s.vars[k];
    const [col, a] = { hit: ['#ffffff', .85], ice: ['#7fb8dc', .45], hot: ['#ffb03a', .5], elite: ['#ffc94a', .22], dead: ['#1f4f55', .6] }[v];
    return s.vars[k] = this.tint(s.base[face][i], col, a);
  },
  // 16 pre-rotated copies for projectiles
  rotated(name, ang, scale = 1) {
    const s = this.get(name), q = Math.round(scale * 4) / 4;
    s.rot = s.rot || {}; const set = s.rot[q] = s.rot[q] || [];
    const i = ((Math.round(ang / (Math.PI / 8)) % 16) + 16) % 16;
    if (set[i]) return set[i];
    const src = s.base[1][0], d = Math.ceil(Math.hypot(src.width, src.height) * q) + 2, c = mkCanvas(d, d), g = c.getContext('2d');
    g.imageSmoothingEnabled = false; g.translate(d / 2, d / 2); g.rotate(i * Math.PI / 8); g.scale(q, q); g.drawImage(src, -src.width / 2, -src.height / 2);
    return set[i] = c;
  },
  urls: {},
  url(name) { return this.urls[name] || (this.urls[name] = this.get(name).base[1][0].toDataURL()); },
  logo(text) {
    const L = [...text].map(c => parseArt(LOGO[c])), gap = 1, h = 14, w = L.reduce((a, g) => a + g[0].length + gap, 1);
    const rows = Array.from({ length: h }, () => '.'.repeat(w).split(''));
    let x = 0; for (const g of L) { g.forEach((r, y) => [...r].forEach((c, i) => { if (c === '#') rows[y][x + i] = '#'; })); x += g[0].length + gap; }
    const c = mkCanvas(w + 2, h + 4), k = c.getContext('2d'), on = (a, b) => b >= 0 && b < h && a >= 0 && a < w && rows[b][a] === '#';
    const ramp = ['#fff6df', '#f2ead6', '#f2ead6', '#e6d9bd', '#d9c9a4', '#d9b27a', '#cf8f55', '#c4623f', '#b8433a', '#a8323a', '#93293a', '#7d2234', '#671c2e', '#571828'];
    for (let y = -1; y <= h + 1; y++) for (let a = -1; a <= w; a++) if (!on(a, y)) { let near = 0; for (let i = -1; i < 2; i++) for (let j = -2; j < 2; j++) near |= on(a + i, y + j); if (near) { k.fillStyle = OUTLINE; k.fillRect(a + 1, y + 1, 1, 1); } }
    for (let y = 0; y < h; y++) for (let a = 0; a < w; a++) if (on(a, y)) { k.fillStyle = !on(a, y - 1) && y < 9 ? '#ffffff' : ramp[y]; k.fillRect(a + 1, y + 1, 1, 1); }
    return c;
  }
};
