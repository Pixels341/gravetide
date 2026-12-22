// Builds a TrueType font from the bitmap glyphs in src/font-data.js (no dependencies).
const PX = 16, EM = 128; // 8 pixels per em, so font-size: 16px gives crisp 2px "pixels"
module.exports = function buildFont(FONT) {
  const chars = Object.keys(FONT).sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
  const u16 = v => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
  const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
  const rects = cols => {
    const W = cols.length, on = (x, y) => x >= 0 && x < W && y >= 0 && y < 8 && (cols[x] >> y) & 1, out = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if (on(x, y) && !on(x - 1, y)) { let e = x; while (on(e, y)) e++; out.push([x, y, e, y + 1]); }
    // vertical runs overlap the rows above so fractional display scaling shows no seams
    for (let x = 0; x < W; x++) for (let y = 0; y < 8; y++) if (on(x, y) && !on(x, y - 1)) { let e = y; while (on(x, e)) e++; if (e - y > 1) out.push([x, y, x + 1, e]); }
    return out;
  };
  const glyph = cols => {
    const rs = rects(cols); if (!rs.length) return { data: Buffer.alloc(0), n: 0, c: 0, box: [0, 0, 0, 0] };
    const pts = []; for (const [x0, y0, x1, y1] of rs) { const t = (7 - y0) * PX, b = (7 - y1) * PX, l = x0 * PX, r = x1 * PX; pts.push([l, b], [l, t], [r, t], [r, b]); }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const flags = [], xb = [], yb = []; let px = 0, py = 0;
    for (const [x, y] of pts) {
      let f = 1; const dx = x - px, dy = y - py; px = x; py = y;
      if (dx === 0) f |= 16; else { f |= 2; if (dx > 0) f |= 16; xb.push(Math.abs(dx)); }
      if (dy === 0) f |= 32; else { f |= 4; if (dy > 0) f |= 32; yb.push(Math.abs(dy)); }
      flags.push(f);
    }
    let d = Buffer.concat([u16(rs.length), ...box.map(u16), ...rs.map((_, i) => u16(i * 4 + 3)), u16(0), Buffer.from(flags), Buffer.from(xb), Buffer.from(yb)]);
    if (d.length % 4) d = Buffer.concat([d, Buffer.alloc(4 - d.length % 4)]);
    return { data: d, n: pts.length, c: rs.length, box };
  };
  const notdef = [0x7f, 0x41, 0x41, 0x7f];
  const gl = [glyph(notdef), ...chars.map(c => glyph(FONT[c]))];
  const adv = [5, ...chars.map(c => c === ' ' ? 4 : FONT[c].length + 1)].map(w => w * PX);
  const N = gl.length;
  const loca = []; let off = 0; for (const g of gl) { loca.push(u32(off)); off += g.data.length; } loca.push(u32(off));
  const bx = [0, 1, 2, 3].map(i => (i < 2 ? Math.min : Math.max)(...gl.map(g => g.box[i])));
  // cmap format 4
  const segs = []; chars.forEach((c, i) => { const cp = c.codePointAt(0), s = segs[segs.length - 1]; if (s && s.e === cp - 1) s.e = cp; else segs.push({ s: cp, e: cp, g: i + 1 }); });
  segs.push({ s: 0xffff, e: 0xffff, g: 0 });
  const sc = segs.length, es = Math.floor(Math.log2(sc)), sr = 2 * 2 ** es;
  const sub = Buffer.concat([u16(4), u16(16 + sc * 8), u16(0), u16(sc * 2), u16(sr), u16(es), u16(sc * 2 - sr), ...segs.map(s => u16(s.e)), u16(0), ...segs.map(s => u16(s.s)), ...segs.map(s => u16(s.s === 0xffff ? 1 : s.g - s.s)), ...segs.map(() => u16(0))]);
  const cmap = Buffer.concat([u16(0), u16(1), u16(3), u16(1), u32(12), sub]);
  const names = [[1, 'Gravetide Pixel'], [2, 'Regular'], [3, 'GravetidePixel1'], [4, 'Gravetide Pixel'], [5, 'Version 1.0'], [6, 'GravetidePixel']];
  let so = 0; const recs = [], strs = [];
  for (const [id, s] of names) { const b = Buffer.from(s, 'utf16le').swap16(); recs.push(u16(3), u16(1), u16(0x409), u16(id), u16(b.length), u16(so)); strs.push(b); so += b.length; }
  const name = Buffer.concat([u16(0), u16(names.length), u16(6 + 12 * names.length), ...recs, ...strs]);
  const head = Buffer.concat([u32(0x10000), u32(0x10000), u32(0), u32(0x5f0f3cf5), u16(3), u16(EM), Buffer.alloc(16), ...bx.map(u16), u16(0), u16(8), u16(2), u16(1), u16(0)]);
  const asc = 7 * PX, desc = -PX;
  const hhea = Buffer.concat([u32(0x10000), u16(asc), u16(desc), u16(0), u16(Math.max(...adv)), u16(0), u16(0), u16(bx[2]), u16(1), u16(0), u16(0), Buffer.alloc(8), u16(0), u16(N)]);
  const maxp = Buffer.concat([u32(0x10000), u16(N), u16(Math.max(...gl.map(g => g.n))), u16(Math.max(...gl.map(g => g.c))), u16(0), u16(0), u16(1), Buffer.alloc(16)]);
  const os2 = Buffer.concat([u16(4), u16(80), u16(400), u16(5), u16(0), ...[80, 80, 0, 16, 80, 80, 0, 48, 8, 48].map(u16), u16(0), Buffer.alloc(10), u32(1), u32(0), u32(0), u32(0), Buffer.from('GRVT'), u16(0x40), u16(32), u16(0xffff), u16(asc), u16(desc), u16(0), u16(asc), u16(PX), u32(1), u32(0), u16(5 * PX), u16(7 * PX), u16(0), u16(32), u16(1)]);
  const post = Buffer.concat([u32(0x30000), u32(0), u16(-PX), u16(PX), u32(0), Buffer.alloc(16)]);
  const T = { 'OS/2': os2, cmap, glyf: Buffer.concat(gl.map(g => g.data)), head, hhea, hmtx: Buffer.concat(gl.flatMap((g, i) => [u16(adv[i]), u16(g.box[0])])), loca: Buffer.concat(loca), maxp, name, post };
  const tags = Object.keys(T).sort((a, b) => a < b ? -1 : 1), nt = tags.length, e2 = Math.floor(Math.log2(nt)), r2 = 16 * 2 ** e2;
  const pad = b => b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]) : b;
  const sum = b => { b = pad(b); let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + b.readUInt32BE(i)) >>> 0; return s; };
  const build = () => { let o = 12 + 16 * nt; const dir = [], body = []; for (const t of tags) { const b = T[t]; dir.push(Buffer.from(t), u32(sum(b)), u32(o), u32(b.length)); const p = pad(b); body.push(p); o += p.length; } return Buffer.concat([u32(0x10000), u16(nt), u16(r2), u16(e2), u16(nt * 16 - r2), ...dir, ...body]); };
  head.writeUInt32BE((0xb1b0afba - sum(build())) >>> 0, 8);
  return build();
};
