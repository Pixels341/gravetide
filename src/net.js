// Peer-to-peer co-op. A 4-digit code names a topic on three public MQTT relays. Host and guest use it
// only to swap the WebRTC handshake (encrypted, because anyone can listen to a public relay); after that
// the game runs browser to browser. All relays are used at once, so any one being up is enough.
const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const TOPIC = code => 'gravetide/v1/' + code + '/';
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const token = () => [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(36).padStart(2, '0')).join('');
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))), unb64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));

class Relay { // the few pieces of MQTT 3.1.1 we need: connect, subscribe, publish, ping
  constructor(url, onmsg, onstate) { this.url = url; this.onmsg = onmsg; this.onstate = onstate; this.subs = new Set(); this.wait = []; this.tries = 0; this.buf = new Uint8Array(0); this.open(); }
  str(t) { const u = new TextEncoder().encode(t); return [u.length >> 8, u.length & 255, ...u]; }
  pkt(h, body) { const len = []; let n = body.length; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n); if (this.ws && this.ws.readyState === 1) this.ws.send(new Uint8Array([h, ...len, ...body])); }
  open() {
    if (this.dead) return; let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch { return; } ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0);
    ws.onopen = () => this.pkt(0x10, [...this.str('MQTT'), 4, 2, 0, 40, ...this.str('gvt' + token())]);
    ws.onmessage = m => { const u = new Uint8Array(m.data), j = new Uint8Array(this.buf.length + u.length); j.set(this.buf); j.set(u, this.buf.length); this.buf = j; this.parse(); };
    ws.onclose = () => { clearInterval(this.pt); const was = this.up; this.up = false; if (was) this.onstate(); if (!this.dead && ++this.tries < 8) setTimeout(() => this.open(), 1500 * this.tries); };
  }
  parse() {
    for (;;) {
      const b = this.buf; let n = 0, i = 1, m = 1; for (;;) { if (i >= b.length) return; const d = b[i++]; n += (d & 127) * m; m *= 128; if (!(d & 128)) break; if (i > 5) return this.ws.close(); } if (b.length < i + n) return;
      const k = b[0] >> 4, p = b.subarray(i, i + n); this.buf = b.slice(i + n);
      if (k === 2) { if (p[1]) { this.ws.close(); continue; } this.up = true; this.tries = 0; this.pt = setInterval(() => this.pkt(0xc0, []), 25000); for (const t of this.subs) this.sendSub(t); for (const w of this.wait.splice(0)) if (Date.now() - w.at < 9000) this.pub(w.t, w.s); this.onstate(); }
      else if (k === 3) { const l = p[0] << 8 | p[1]; if (n < 9000) this.onmsg(new TextDecoder().decode(p.subarray(2, 2 + l)), new TextDecoder().decode(p.subarray(2 + l))); }
    }
  }
  sendSub(t) { this.pkt(0x82, [0, 1, ...this.str(t), 0]); }
  sub(t) { this.subs.add(t); if (this.up) this.sendSub(t); }
  pub(t, s) { if (this.up) this.pkt(0x30, [...this.str(t), ...new TextEncoder().encode(s)]); else { this.wait.push({ t, s, at: Date.now() }); if (this.wait.length > 40) this.wait.shift(); } }
  close() { this.dead = true; clearInterval(this.pt); try { this.pkt(0xe0, []); this.ws.close(); } catch {} }
}
class Signal { // all relays as one: publish everywhere, deliver each message once
  constructor(on) {
    this.on = on; this.seen = new Set(); this.relays = RELAYS.map(u => new Relay(u, (t, s) => this.got(t, s), () => this.state()));
    this.first = setTimeout(() => { if (!this.ready) this.on('error', 'offline'); }, 10000);
  }
  state() { const up = this.relays.some(r => r.up); clearTimeout(this.lost); if (up && !this.ready) { this.ready = true; clearTimeout(this.first); this.on('open'); } else if (!up && this.ready && !this.dead) this.lost = setTimeout(() => { if (!this.dead) this.on('error', 'broker-lost'); }, 15000); }
  got(t, s) { if (this.dead) return; let m; try { m = JSON.parse(s); } catch { return; } if (!m || typeof m !== 'object' || typeof m.i !== 'string' || this.seen.has(m.i)) return; this.seen.add(m.i); if (this.seen.size > 3000) this.seen.clear(); this.on('msg', m, t); }
  sub(t) { for (const r of this.relays) r.sub(t); }
  pub(t, o) { const i = token(); this.seen.add(i); const s = JSON.stringify({ ...o, i }); for (const r of this.relays) r.pub(t, s); }
  close() { this.dead = true; clearTimeout(this.first); clearTimeout(this.lost); for (const r of this.relays) r.close(); }
}
const Seal = { // ECDH key agreement, then AES-GCM for every handshake message
  pair: () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']), pub: async k => b64(await crypto.subtle.exportKey('raw', k.publicKey)),
  key: async (mine, theirs) => crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', unb64(theirs), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, mine.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  async lock(key, o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o)))); },
  async open(key, t) { const [iv, d] = t.split('.'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(d)))); }
};

class Link { // one WebRTC connection with a reliable channel (events) and a lossy one (world state)
  constructor(id, tell, on, offer) {
    this.other = id; this.tell = tell; this.on = on; this.q = []; this.ping = 0; this.last = performance.now();
    const pc = this.pc = new RTCPeerConnection(ICE);
    pc.onicecandidate = e => { if (e.candidate) tell({ type: 'CANDIDATE', c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.drop('failed'); };
    pc.ondatachannel = e => this.chan(e.channel);
    if (offer) { this.chan(pc.createDataChannel('r')); this.chan(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => tell({ type: 'OFFER', sdp: pc.localDescription.sdp })).catch(() => this.drop('failed')); }
  }
  chan(c) {
    c.binaryType = 'arraybuffer'; this[c.label] = c;
    c.onopen = () => { if (this.r && this.u && this.r.readyState === 'open' && this.u.readyState === 'open' && !this.up) { this.up = true; this.last = performance.now(); this.pt = setInterval(() => this.beat(), 2000); this.on('up', this); } };
    c.onclose = () => this.drop('closed');
    c.onmessage = e => {
      this.last = performance.now();
      if (typeof e.data !== 'string') return this.on('bin', this, e.data);
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') return this.send({ t: 'pong', n: m.n }); if (m.t === 'pong') { this.ping = Math.round(performance.now() - m.n); return; }
      this.on('msg', this, m);
    };
  }
  beat() { if (performance.now() - this.last > 12000) return this.drop('timeout'); this.send({ t: 'ping', n: performance.now() }); }
  async signal(d) {
    try {
      if (d.type === 'CANDIDATE') { if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.c); else this.q.push(d.c); return; }
      await this.pc.setRemoteDescription({ type: d.type === 'OFFER' ? 'offer' : 'answer', sdp: d.sdp });
      for (const c of this.q.splice(0)) await this.pc.addIceCandidate(c);
      if (d.type === 'OFFER') { await this.pc.setLocalDescription(await this.pc.createAnswer()); this.tell({ type: 'ANSWER', sdp: this.pc.localDescription.sdp }); }
    } catch (e) { console.warn('signal', e); }
  }
  send(o) { if (this.r && this.r.readyState === 'open') this.r.send(JSON.stringify(o)); }
  raw(b) { if (this.u && this.u.readyState === 'open' && this.u.bufferedAmount < 60000) this.u.send(b); }
  drop(why) { if (this.gone) return; this.gone = true; clearInterval(this.pt); this.why = why; try { this.pc.close(); } catch {} this.on('down', this, why); }
  close() { this.gone = true; clearInterval(this.pt); try { this.pc.close(); } catch {} }
}

const Net = {
  sig: null, links: [], code: '',
  close() { for (const l of this.links) l.close(); this.links = []; if (this.sig) this.sig.close(); this.sig = null; this.code = ''; clearTimeout(this.to); clearInterval(this.knock); },
  // on(event, ...): code | knock | up | down | msg | bin | error
  async host(on) {
    this.close(); if (!crypto.subtle || !window.RTCPeerConnection) return on('error', 'browser');
    const pair = await Seal.pair(), pub = await Seal.pub(pair), guests = new Map(), me = token(); let code, claim, tries = 0;
    const pickCode = () => { // ask whether anyone already answers to this code before taking it
      if (++tries > 12) return on('error', 'busy'); code = String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000); sig.sub(TOPIC(code) + 'h'); sig.pub(TOPIC(code) + 'h', { k: 'who', me });
      clearTimeout(claim); claim = setTimeout(() => { if (this.sig === sig) { this.code = code; on('code', code); } }, 1300);
    };
    const sig = this.sig = new Signal((k, m, topic) => {
      if (this.sig !== sig) return; if (k === 'open') return pickCode(); if (k === 'error') return on('error', m);
      if (topic !== TOPIC(code) + 'h') return;
      if (m.k === 'who' && this.code === code && m.me !== me) return sig.pub(topic, { k: 'taken', me: m.me }); if (m.k === 'taken' && m.me === me && !this.code) return pickCode();
      if (!this.code || typeof m.g !== 'string' || !/^[a-z0-9]{10,24}$/.test(m.g)) return; const to = TOPIC(code) + m.g; let g = guests.get(m.g);
      if (m.k === 'hi' && typeof m.pk === 'string') {
        if (!g) { const no = on('knock'); if (no) return sig.pub(to, { k: 'no', why: no });
          g = { key: Seal.key(pair, m.pk), out: Promise.resolve(), in: Promise.resolve() }; g.key.catch(() => {}); guests.set(m.g, g);
          const tell = o => { g.out = g.out.then(async () => sig.pub(to, { k: 's', d: await Seal.lock(await g.key, o) })).catch(() => {}); };
          const l = g.link = new Link(m.g, tell, (e, link, x) => { if (e === 'down') this.links = this.links.filter(q => q !== link); on(e, link, x); }); this.links.push(l); setTimeout(() => { if (!l.up) l.drop('failed'); }, 25000); }
        sig.pub(to, { k: 'ok', pk: pub });
      } else if (m.k === 's' && g && typeof m.d === 'string') g.in = g.in.then(async () => g.link.signal(await Seal.open(await g.key, m.d))).catch(() => {});
    });
  },
  async join(code, on) {
    this.close(); if (!crypto.subtle || !window.RTCPeerConnection) return on('error', 'browser');
    const pair = await Seal.pair(), pk = await Seal.pub(pair), g = token(), up = TOPIC(code) + 'h', mine = TOPIC(code) + g; let link, key, answered = false, out = Promise.resolve(), inn = Promise.resolve();
    const fail = w => { if (this.sig !== sig) return; clearInterval(this.knock); this.close(); on('error', w); };
    const sig = this.sig = new Signal((k, m, topic) => {
      if (this.sig !== sig) return; if (k === 'error') { if (!link || !link.up) fail(m); return; }
      if (k === 'open') { sig.sub(mine); const hi = () => { if (!key) sig.pub(up, { k: 'hi', g, pk }); }; hi(); this.knock = setInterval(hi, 1800); this.to = setTimeout(() => fail('nobody'), 7500); return; }
      if (topic !== mine) return; if (m.k === 'no') return fail(m.why);
      if (m.k === 'ok' && !key && typeof m.pk === 'string') {
        key = Seal.key(pair, m.pk); key.catch(() => {}); clearInterval(this.knock); clearTimeout(this.to); this.to = setTimeout(() => fail('blocked'), 20000);
        const tell = o => { out = out.then(async () => sig.pub(up, { k: 's', g, d: await Seal.lock(await key, o) })).catch(() => {}); };
        link = new Link('host', tell, (e, l, x) => { if (e === 'down' && !l.wasUp) return fail('blocked'); if (e === 'up') { l.wasUp = true; clearTimeout(this.to); setTimeout(() => sig.close(), 3000); } on(e, l, x); }, true); this.links = [link];
      } else if (m.k === 's' && link && typeof m.d === 'string') inn = inn.then(async () => link.signal(await Seal.open(await key, m.d))).catch(() => {});
    });
  },
  all(o) { const s = JSON.stringify(o); for (const l of this.links) if (l.up && l.r.readyState === 'open') l.r.send(s); }
};
const NET_ERR = {
  nobody: 'No lobby is using that code. Check the digits with your host.', full: 'That lobby is full (4 players).', playing: 'That group is mid-level. Join when they are back in the lobby.',
  blocked: 'Found the lobby, but a direct connection was blocked. A VPN, firewall or strict router on either side is the usual cause.',
  offline: 'Could not reach any matchmaking server. Check your internet connection.', browser: 'This browser does not allow direct connections from here. Try Chrome, Edge or Firefox.', busy: 'Could not get a free lobby code. Try again.'
};

// ---------------------------------------------------------------- world snapshots (binary)
class Wr {
  constructor(n = 16384) { this.b = new ArrayBuffer(n); this.v = new DataView(this.b); this.o = 0; }
  need(n) { if (this.o + n > this.b.byteLength) { const b = new ArrayBuffer(this.b.byteLength * 2); new Uint8Array(b).set(new Uint8Array(this.b)); this.b = b; this.v = new DataView(b); } }
  u8(x) { this.need(1); this.v.setUint8(this.o, x); this.o += 1; } u16(x) { this.need(2); this.v.setUint16(this.o, clamp(x | 0, 0, 65535)); this.o += 2; }
  i16(x) { this.need(2); this.v.setInt16(this.o, clamp(Math.round(x), -32767, 32767)); this.o += 2; } f32(x) { this.need(4); this.v.setFloat32(this.o, x); this.o += 4; }
  done() { return this.b.slice(0, this.o); }
}
class Rd {
  constructor(b) { this.v = new DataView(b); this.o = 0; }
  u8() { return this.v.getUint8(this.o++); } u16() { const x = this.v.getUint16(this.o); this.o += 2; return x; }
  i16() { const x = this.v.getInt16(this.o); this.o += 2; return x; } f32() { const x = this.v.getFloat32(this.o); this.o += 4; return x; }
}
const Q = 16, ang8 = a => Math.round(((a % TAU) + TAU) % TAU / TAU * 255);
const PHASES = ['play', 'levelup', 'over'];
function encodeSnap(sim, me, fx, paused) { // one packet per guest, trimmed to what they can see
  const w = new Wr(), ox = me.x, oy = me.y, near = (x, y, m = 0) => Math.abs(x - ox) < 370 + m && Math.abs(y - oy) < 330 + m, xy = (x, y) => { w.i16((x - ox) * Q); w.i16((y - oy) * Q); };
  const list = (a, f) => { const n = Math.min(a.length, 600); w.u16(n); for (let i = 0; i < n; i++) f(a[i]); };
  w.u8(1); w.f32(sim.clock); w.f32(sim.t); w.f32(ox); w.f32(oy); w.u8(PHASES.indexOf(sim.phase)); w.u8((paused ? 1 : 0) | (sim.winT > 0 ? 2 : 0) | (sim.bossDone ? 4 : 0));
  w.u8(sim.lvl); w.u16(Math.min(1, sim.xp / sim.need) * 1000); w.u16(sim.kills); w.u16(sim.gold);
  const b = sim.boss; w.u8(b ? 1 : 0); if (b) { w.u16(Math.max(0, b.hp / b.maxHp) * 65535); w.f32(b.x); w.f32(b.y); }
  w.u8(sim.players.length);
  for (const p of sim.players) { w.u8(p.slot); w.f32(p.x); w.f32(p.y); w.u8((p.down ? 1 : 0) | (p.moving ? 2 : 0) | (p.face ? 4 : 0) | (p.inv > 0 ? 8 : 0) | (p.hurtT > 0 ? 16 : 0) | (p.auraEvo ? 32 : 0) | (p.halo ? 64 : 0));
    w.u16(Math.ceil(p.hp)); w.u16(p.maxHp); w.u8(p.rev * 255); w.u8(p.aura); if (p.halo) { w.u8(p.halo.n | (p.halo.evo ? 128 : 0)); w.u8(p.halo.r); w.u8(ang8(p.halo.a)); } }
  list(sim.E.filter(e => near(e.x, e.y, e.T.boss ? 80 : 0)), e => { w.u16(e.id); w.u8(e.type); w.u8((e.flash > 0 ? 1 : 0) | (e.elite ? 2 : 0) | (e.face ? 4 : 0) | (e.slow > 0 ? 8 : 0) | (e.wind ? 16 : 0) | (e.air ? 32 : 0)); xy(e.x, e.y); });
  list(sim.S.filter(s => near(s.x, s.y)), s => { w.u16(s.id); w.u8(s.k); w.u8(ang8(s.a)); w.u8(s.s * 40); xy(s.x, s.y); });
  list(sim.P.filter(g => near(g.x, g.y) || g.k === PID.chest), g => { w.u16(g.id); w.u8(g.k); xy(g.x, g.y); });
  list(sim.Z.filter(z => near(z.x, z.y)), z => { w.u16(z.id); w.u8(z.k); w.u8(z.r); w.u8(clamp(z.t / z.T, 0, 1) * 255); xy(z.x, z.y); });
  list(fx.filter(f => near(f.x, f.y)).slice(-220), f => { w.u8(f.k); xy(f.x, f.y); w.u16(f.a); w.u8(f.b); });
  return w.done();
}
function decodeSnap(buf) {
  const r = new Rd(buf); if (r.u8() !== 1) return null;
  const s = { at: r.f32(), t: r.f32() }, ox = r.f32(), oy = r.f32(), list = f => { const n = r.u16(), a = []; for (let i = 0; i < n; i++) a.push(f()); return a; }, X = () => ox + r.i16() / Q, Y = () => oy + r.i16() / Q;
  s.phase = PHASES[r.u8()]; const g = r.u8(); s.paused = !!(g & 1); s.won = !!(g & 2); s.bossDone = !!(g & 4); s.lvl = r.u8(); s.xpf = r.u16() / 1000; s.kills = r.u16(); s.gold = r.u16();
  s.boss = r.u8() ? { f: r.u16() / 65535, x: r.f32(), y: r.f32() } : null; s.players = [];
  for (let n = r.u8(); n--;) { const p = { slot: r.u8(), x: r.f32(), y: r.f32() }, f = r.u8(); p.down = !!(f & 1); p.moving = !!(f & 2); p.face = f & 4 ? 1 : 0; p.inv = f & 8 ? 1 : 0; p.hurtT = f & 16 ? 1 : 0; p.auraEvo = !!(f & 32); p.hp = r.u16(); p.maxHp = r.u16(); p.rev = r.u8() / 255; p.aura = r.u8();
    p.halo = null; if (f & 64) { const c = r.u8(); p.halo = { n: c & 127, evo: !!(c & 128), r: r.u8(), a: r.u8() / 255 * TAU }; } s.players.push(p); }
  s.E = list(() => { const e = { id: r.u16(), type: r.u8() }, f = r.u8(); e.T = ENEMIES[e.type] || ENEMIES[0]; e.flash = f & 1; e.elite = f & 2 ? 1 : 0; e.face = f & 4 ? 1 : 0; e.slow = f & 8; e.wind = f & 16 ? 1 : 0; e.air = f & 32; e.x = X(); e.y = Y(); return e; });
  s.S = list(() => ({ id: r.u16(), k: r.u8(), a: r.u8() / 255 * TAU, s: r.u8() / 40, x: X(), y: Y() }));
  s.P = list(() => ({ id: r.u16(), k: r.u8(), x: X(), y: Y() }));
  s.Z = list(() => ({ id: r.u16(), k: r.u8(), r: r.u8(), pr: r.u8() / 255, x: X(), y: Y() }));
  s.fx = list(() => ({ k: r.u8(), x: X(), y: Y(), a: r.u16(), b: r.u8() }));
  return s;
}
class Mirror { // a guest's view of the host's world: buffers snapshots and blends between them
  constructor() { this.buf = []; this.off = null; this.fx = []; }
  push(s, now) {
    const last = this.buf[this.buf.length - 1]; if (last && s.at <= last.at && last.at - s.at < 5) { this.fx.push(...s.fx); return; }
    const o = now / 1000 - s.at; this.off = this.off === null || Math.abs(o - this.off) > .6 ? o : o < this.off ? o : this.off + (o - this.off) * .02;
    for (const k of ['E', 'S', 'P', 'Z']) { s['m' + k] = new Map(); for (const e of s[k]) s['m' + k].set(e.id, e); }
    this.buf.push(s); if (this.buf.length > 14) this.buf.shift(); this.fx.push(...s.fx);
  }
  latest() { return this.buf[this.buf.length - 1]; }
  view(now) {
    const b = this.buf; if (!b.length) return null; const t = now / 1000 - this.off - .115; let i = b.length - 1; while (i > 0 && b[i].at > t) i--;
    const A = b[i], B = b[i + 1]; if (!B) return A; const f = clamp((t - A.at) / (B.at - A.at), 0, 1), L = (a, c) => a + (c - a) * f;
    const mix = k => B[k].map(e => { const o = A['m' + k].get(e.id); return !o || Math.abs(o.x - e.x) > 80 || Math.abs(o.y - e.y) > 80 ? e : { ...e, x: L(o.x, e.x), y: L(o.y, e.y), pr: o.pr === undefined ? e.pr : L(o.pr, e.pr) }; });
    return { ...B, t: L(A.t, B.t), E: mix('E'), S: mix('S'), P: mix('P'), Z: mix('Z'), players: B.players.map(p => { const o = A.players.find(q => q.slot === p.slot); if (!o) return p; const q = { ...p, x: L(o.x, p.x), y: L(o.y, p.y) }; if (p.halo && o.halo) { let d = p.halo.a - o.halo.a; if (d < 0) d += TAU; q.halo = { ...p.halo, a: o.halo.a + d * f }; } return q; }) };
  }
}
const encodeMove = p => { const w = new Wr(16); w.u8(2); w.f32(p.x); w.f32(p.y); w.i16(p.mx * 1000); w.i16(p.my * 1000); return w.done(); };
const decodeMove = b => { if (b.byteLength !== 13) return null; const r = new Rd(b); if (r.u8() !== 2) return null; const m = { x: r.f32(), y: r.f32(), mx: r.i16() / 1000, my: r.i16() / 1000 }; return isFinite(m.x + m.y) ? m : null; };
