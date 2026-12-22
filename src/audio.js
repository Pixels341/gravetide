// Everything you hear is synthesised here: no audio files.
const Snd = {
  ctx: null, sfxVol: .7, musVol: .5, lastAt: {}, combo: 0, comboAt: 0, track: null, want: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try { this.ctx = new A(); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor(); comp.connect(c.destination); this.sfx = c.createGain(); this.mus = c.createGain(); this.sfx.connect(comp); this.mus.connect(comp);
    const n = this.nbuf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volumes(this.sfxVol, this.musVol); if (this.want) this.music(...this.want);
  },
  volumes(s, m) { this.sfxVol = s; this.musVol = m; if (!this.ctx) return; this.sfx.gain.value = s * s * .8; this.mus.gain.value = m * m * .5; },
  tone(type, f0, f1, dur, vol, at = 0, out = this.sfx) { const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02); },
  noise(dur, vol, f0, f1, type = 'bandpass', at = 0, q = 1, out = this.sfx) { const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nbuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .5, dur + .05); },
  play(k, v = 1) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.sfxVol || this.mute) return; const t = c.currentTime, gap = { hit: .05, die: .045, gem: .035, bolt: .06, knife: .06, foe: .08, zap: .07, boom: .06 }[k] || .03; if (t - (this.lastAt[k] || 0) < gap) return; this.lastAt[k] = t;
    const T = (...a) => { a[4] *= v; this.tone(...a); }, N = (...a) => { a[1] *= v; this.noise(...a); };
    switch (k) {
      case 'hit': N(.05, .16, 1800, 500); break;
      case 'die': N(.13, .22, 900, 160); T('square', 190, 60, .1, .05); break;
      case 'gem': { this.combo = t - this.comboAt < .5 ? Math.min(14, this.combo + 1) : 0; this.comboAt = t; const f = 620 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33][this.combo] / 12) / 1.2; T('triangle', f, f * 1.01, .09, .13); break; }
      case 'coin': T('square', 988, 988, .06, .06); T('square', 1319, 1319, .16, .06, .06); break;
      case 'whip': N(.14, .3, 700, 3600, 'bandpass', 0, 1.6); break;
      case 'bolt': T('sine', 900, 420, .12, .1); break;
      case 'knife': N(.07, .14, 3200, 6000, 'bandpass', 0, 3); break;
      case 'axe': N(.2, .16, 400, 900, 'bandpass', 0, 2); T('triangle', 140, 240, .15, .1); break;
      case 'zap': N(.18, .3, 5200, 700, 'highpass'); T('sawtooth', 1300, 90, .14, .09); break;
      case 'smash': N(.12, .2, 4200, 2400, 'highpass'); N(.3, .12, 500, 200); break;
      case 'boom': N(.34, .4, 420, 60, 'lowpass'); T('sine', 120, 38, .3, .3); break;
      case 'foe': T('square', 260, 150, .12, .05); break;
      case 'hurt': T('sawtooth', 210, 80, .18, .2); N(.1, .2, 600, 200); break;
      case 'heal': T('triangle', 523, 523, .12, .12); T('triangle', 784, 784, .2, .12, .09); break;
      case 'down': T('triangle', 330, 62, .8, .28); N(.5, .2, 300, 80, 'lowpass'); break;
      case 'summon': T('sawtooth', 70, 150, .4, .16); N(.4, .15, 200, 900); break;
      case 'bell': for (const [f, a] of [[523, .3], [1046, .18], [1571, .12], [2093, .06]]) T('sine', f, f * .995, 1.4, a); break;
      case 'level': [0, 4, 7, 12, 16].forEach((n, i) => T('square', 392 * 2 ** (n / 12), 392 * 2 ** (n / 12), .16, .07, i * .06)); break;
      case 'chest': [0, 5, 9, 12, 17, 21, 24].forEach((n, i) => T('triangle', 330 * 2 ** (n / 12), 330 * 2 ** (n / 12), .22, .14, i * .075)); break;
      case 'evo': [0, 7, 12, 19, 24, 31].forEach((n, i) => { T('sawtooth', 220 * 2 ** (n / 12), 220 * 2 ** (n / 12), .4, .07, i * .07); }); N(.6, .12, 800, 5000, 'bandpass', .1); break;
      case 'boss': T('sawtooth', 55, 41, 1.4, .3); T('sawtooth', 58, 43, 1.4, .22); N(1.2, .25, 180, 60, 'lowpass'); break;
      case 'win': [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, i) => T('square', 294 * 2 ** (n / 12), 294 * 2 ** (n / 12), .3, .08, i * .13)); break;
      case 'lose': [12, 8, 7, 3, 0].forEach((n, i) => T('triangle', 196 * 2 ** (n / 12), 196 * 2 ** (n / 12), .5, .16, i * .24)); break;
      case 'ui': T('square', 440, 520, .045, .045); break;
      case 'ok': T('square', 392, 392, .06, .055); T('square', 587, 587, .1, .055, .055); break;
      case 'no': T('square', 160, 120, .14, .07); break;
    }
  },
  // Small generative sequencer: key, scale and tempo come from the level.
  music(id, boss) {
    this.want = [id, boss]; const key = id + (boss ? 'b' : ''); if (!this.ctx || (this.track && this.track.key === key)) return; this.stop(); if (id === null) return;
    const m = id === 'menu' ? { root: 45, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 84 } : LEVELS[id].music, seed = id === 'menu' ? 77 : id * 13 + 5, S = m.scale, prog = [[0, 5, 3, 4], [0, 3, 5, 4], [0, 6, 5, 4], [0, 1, 0, 4]][seed % 4], out = this.ctx.createGain(); out.connect(this.mus); out.gain.setValueAtTime(.0001, this.ctx.currentTime); out.gain.linearRampToValueAtTime(1, this.ctx.currentTime + .8);
    const lead = Array.from({ length: 32 }, (_, i) => hash(seed, i) < (i % 4 ? .28 : .7) ? Math.floor(hash(seed, i, 2) * 7) : -1), T = this.track = { key, out, n: 0, at: this.ctx.currentTime + .1 };
    const f = (d, o) => 440 * 2 ** ((m.root + S[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + o) - 69) / 12), bpm = m.bpm * (boss ? 1.18 : 1), menu = id === 'menu';
    const tick = () => {
      const now = this.ctx.currentTime; if (T.at < now - .5) T.at = now + .05;
      while (T.at < now + .3) {
        const s = T.n % 16, bar = Math.floor(T.n / 16), ch = prog[bar % 4], a = T.at - now, st = 15 / bpm;
        if (menu ? s % 8 === 0 : [0, 3, 6, 8, 11, 14].includes(s)) this.tone('triangle', f(ch, 0), f(ch, 0), st * (menu ? 7 : 2.4), .34, a, out);
        if (s % 2 === 0) { const d = ch + [0, 2, 4, 7, 4, 2, 9, 4][(s / 2 + bar % 2 * 3) % 8]; this.tone(menu ? 'triangle' : 'square', f(d, 1), f(d, 1), st * 1.8, menu ? .09 : .042, a, out); }
        const l = lead[(T.n >> (menu ? 1 : 0)) % 32]; if (l >= 0 && bar % 8 >= 2 && (!menu || s % 2 === 0)) { this.tone('square', f(ch + l, 2), f(ch + l, 2), st * 2.6, .05, a, out); this.tone('square', f(ch + l, 2) * 1.004, f(ch + l, 2), st * 2.6, .025, a + st * 1.5, out); }
        if (!menu) { if (s % 8 === 0 || (boss && s % 4 === 0)) this.tone('sine', 130, 42, .16, .5, a, out); if (s % 8 === 4) this.noise(.12, .16, 1800, 900, 'bandpass', a, 1, out); if (s % 4 === 2 || boss) this.noise(.03, .06, 8000, 7000, 'highpass', a, 1, out); }
        T.at += st; T.n++;
      }
    };
    tick(); T.iv = setInterval(tick, 90);
  },
  stop() { const t = this.track; if (!t) return; clearInterval(t.iv); this.track = null; const n = this.ctx.currentTime; t.out.gain.cancelScheduledValues(n); t.out.gain.setValueAtTime(t.out.gain.value, n); t.out.gain.linearRampToValueAtTime(0, n + .4); setTimeout(() => t.out.disconnect(), 700); }
};
