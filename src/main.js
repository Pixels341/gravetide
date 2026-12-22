// Ties everything together: save file, input, the frame loop, and host/guest/solo roles.
const cleanName = s => String(s || '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 12) || 'Survivor';
const Save = {
  key: 'gravetide.save', d: null, fresh: () => ({ name: 'Survivor', hero: 'vesper', gold: 0, cleared: 0, meta: {}, best: {}, sfx: .7, music: .5, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, nums: true }),
  load() { this.d = this.fresh(); try { const s = JSON.parse(localStorage.getItem(this.key)); if (s && typeof s === 'object') Object.assign(this.d, s); } catch {} if (!HEROES[this.d.hero]) this.d.hero = 'vesper'; },
  write() { try { localStorage.setItem(this.key, JSON.stringify(this.d)); } catch {} }, reset() { const { name, sfx, music, shake, nums } = this.d; this.d = Object.assign(this.fresh(), { name, sfx, music, shake, nums }); this.write(); }
};
const Input = {
  keys: new Set(), stick: null, sx: 0, sy: 0,
  map: { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] },
  init(cv) {
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return; if (this.map[e.code] && App.state === 'game' && !UI.over) { this.keys.add(e.code); e.preventDefault(); } else if (this.map[e.code]) this.keys.add(e.code);
      if (e.repeat || App.state !== 'game') return; if (e.code === 'Escape' || e.code === 'KeyP') { UI.over && UI.over.kind === 'pause' ? App.unpause() : App.pause(); }
      const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined && UI.over && UI.over.kind === 'levelup' && UI.over.querySelectorAll('.card')[n]) UI.over.take(n);
    });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.end(); });
    cv.addEventListener('pointerdown', e => { Snd.init(); if (e.pointerType === 'mouse' || App.state !== 'game') return; this.end(); this.id = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch {} this.bx = e.clientX; this.by = e.clientY; this.stick = el('div', { id: 'stick', style: `left:${e.clientX}px;top:${e.clientY}px` }, el('i')); document.body.append(this.stick); });
    cv.addEventListener('pointermove', e => { if (!this.stick || e.pointerId !== this.id) return; let x = e.clientX - this.bx, y = e.clientY - this.by; const d = Math.hypot(x, y), m = 44; if (d > m) { x *= m / d; y *= m / d; } this.sx = d < 8 ? 0 : x / m; this.sy = d < 8 ? 0 : y / m; this.stick.firstChild.style.transform = `translate(${x}px,${y}px)`; });
    for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, e => { if (e.pointerId === this.id) this.end(); });
  },
  end() { if (this.stick) this.stick.remove(); this.stick = null; this.sx = this.sy = 0; },
  read() { let x = this.sx, y = this.sy; for (const k of this.keys) { x += this.map[k][0]; y += this.map[k][1]; } const m = Math.hypot(x, y); return m > 1 ? [x / m, y / m] : [x, y]; }
};
const App = {
  state: 'menu', role: 'solo', roster: [], me: 0, level: 0, unlocked: 0, code: '', sim: null, mir: null, self: null, builds: {}, paused: false, fxq: [], acc: 0, snapT: 0, mvT: 0,
  party() { return this.roster.length; },
  applySettings() { const d = Save.d; Snd.volumes(d.sfx, Snd.mute ? 0 : d.music); R.opt.shake = d.shake; R.opt.nums = d.nums; },
  myself(slot = 0) { return { id: 'me', slot, name: cleanName(Save.d.name), hero: Save.d.hero, meta: { ...Save.d.meta } }; },
  reset() { this.sim = this.mir = this.self = null; this.paused = false; this.fxq = []; this.acc = 0; this.builds = {}; UI.overlay(null); if (UI.hud) UI.hud.remove(); UI.hud = null; Input.end(); R.reset(); },

  // ------------------------------------------------------------ getting into a game
  solo() { this.role = 'solo'; this.me = 0; this.unlocked = Math.min(LEVELS.length - 1, Save.d.cleared); this.level = this.unlocked; this.roster = [this.myself()]; this.state = 'lobby'; UI.lobby(); },
  host() {
    this.role = 'host'; this.me = 0; this.unlocked = Math.min(LEVELS.length - 1, Save.d.cleared); this.level = this.unlocked; this.roster = [this.myself()]; this.state = 'lobby'; this.code = ''; UI.wait('Host co-op', 'Getting a lobby code...');
    Net.host((e, a, b) => {
      if (e === 'code') { this.code = a; if (this.state === 'lobby') UI.lobby(); }
      else if (e === 'knock') return this.state === 'game' ? 'playing' : Net.links.length >= MAX_PLAYERS - 1 ? 'full' : null;
      else if (e === 'msg') this.fromGuest(a, b); else if (e === 'bin') { const p = this.sim && this.sim.players.find(p => p.id === a.other), m = p && decodeMove(b); if (m) { p.tx = m.x; p.ty = m.y; p.mx = clamp(m.mx, -1, 1); p.my = clamp(m.my, -1, 1); } }
      else if (e === 'down') this.dropGuest(a.other); else if (e === 'error') { if (a === 'broker-lost') { if (this.state === 'lobby') UI.toast('Lost the matchmaking servers. New friends can\u2019t join until you host again.', '', 5000); } else this.leave(NET_ERR[a] || NET_ERR.offline); }
    });
  },
  join(code) {
    this.role = 'guest'; this.state = 'joining'; UI.wait('Join with a code', `Looking for lobby ${code}...`); const back = m => { Net.close(); this.reset(); this.state = 'menu'; UI.join(m, code); };
    Net.join(code, (e, a, b) => {
      if (e === 'up') { this.code = code; const m = this.myself(); a.send({ t: 'hello', v: VERSION, name: m.name, hero: m.hero, meta: m.meta }); }
      else if (e === 'msg') { if (b.t === 'reject') { const v = String(b.v || '?').slice(0, 12); back(b.why === 'version' ? `Your game is version ${VERSION} but the host has ${v}. Whoever is behind should close the game and start it again from the launcher.` : NET_ERR[b.why] || 'The host turned you away.'); } else this.fromHost(b); }
      else if (e === 'bin') { if (this.mir) { const s = decodeSnap(b); if (s) this.mir.push(s, performance.now()); } }
      else if (e === 'down') { if (this.state !== 'menu') this.leave('The connection to the host ended.'); } else if (e === 'error') back(NET_ERR[a] || NET_ERR.offline);
    });
  },
  fromGuest(l, m) {
    const p = this.roster.find(p => p.id === l.other), heroOk = h => typeof h === 'string' && Object.hasOwn(HEROES, h), meta = o => { const r = {}; for (const k in META) r[k] = clamp((o && o[k]) | 0, 0, META[k].max); return r; };
    if (m.t === 'hello' && !p) {
      const no = m.v !== VERSION ? 'version' : this.state === 'game' ? 'playing' : this.roster.length >= MAX_PLAYERS ? 'full' : null; if (no) { l.send({ t: 'reject', why: no, v: VERSION }); setTimeout(() => l.drop('rejected'), 800); return; }
      const slot = [1, 2, 3].find(s => !this.roster.some(p => p.slot === s)); this.roster.push({ id: l.other, slot, name: cleanName(m.name), hero: heroOk(m.hero) ? m.hero : 'vesper', meta: meta(m.meta), link: l }); Snd.play('ok'); return this.syncLobby();
    }
    if (!p) return;
    if (m.t === 'hero' && heroOk(m.hero) && this.state === 'lobby') { p.hero = m.hero; this.syncLobby(); } else if (m.t === 'name' && this.state === 'lobby') { p.name = cleanName(m.name); this.syncLobby(); } else if (m.t === 'meta') p.meta = meta(m.meta);
    else if (m.t === 'pick' && this.sim) { this.sim.pick(p.id, m.i | 0); this.tellWaiting(); } else if (m.t === 'reroll' && this.sim && this.sim.reroll(p.id)) this.offer(this.sim.players.find(q => q.id === p.id));
  },
  dropGuest(id) { const p = this.roster.find(p => p.id === id); if (!p) return; this.roster = this.roster.filter(q => q !== p); UI.toast(`${p.name} left`); Net.all({ t: 'toast', text: `${p.name} left` }); if (this.sim) { this.sim.removePlayer(id); this.tellWaiting(); } if (this.state === 'lobby') this.syncLobby(); else this.syncRoster(); },
  pub() { return this.roster.map(p => ({ slot: p.slot, name: p.name, hero: p.hero })); },
  syncRoster() { for (const p of this.roster) if (p.link) p.link.send({ t: 'roster', players: this.pub() }); },
  syncLobby() { for (const p of this.roster) if (p.link) p.link.send({ t: 'lobby', players: this.pub(), level: this.level, unlocked: this.unlocked, you: p.slot }); if (this.state === 'lobby' && !(UI.cur && UI.cur.id === 'shop')) UI.lobby(); },
  setHero(k) { Save.d.hero = k; Save.write(); const p = this.roster.find(p => p.slot === this.me); if (p) p.hero = k; if (this.role === 'guest') { Net.all({ t: 'hero', hero: k }); UI.lobby(); } else this.syncLobby(); },
  setName(n) { n = cleanName(n); if (n === Save.d.name && this.roster.some(p => p.slot === this.me && p.name === n)) return; Save.d.name = n; Save.write(); const p = this.roster.find(p => p.slot === this.me); if (p) p.name = n; if (this.role === 'guest') Net.all({ t: 'name', name: n }); else this.syncLobby(); },
  setLevel(i) { this.level = i; this.syncLobby(); },
  metaChanged() { const p = this.roster.find(p => p.slot === this.me); if (p) p.meta = { ...Save.d.meta }; if (this.role === 'guest') Net.all({ t: 'meta', meta: Save.d.meta }); },
  leave(msg) { Net.close(); this.reset(); this.roster = []; this.role = 'solo'; this.state = 'menu'; Snd.music('menu'); this.demo(); UI.menu(typeof msg === 'string' ? msg : null); },
  toLobby() { this.reset(); this.state = 'lobby'; this.unlocked = Math.min(LEVELS.length - 1, Save.d.cleared); this.demo(); Snd.music('menu'); this.syncLobby(); },

  // ------------------------------------------------------------ playing
  enter() { this.reset(); this.state = 'game'; UI.show(null); UI.toastBox.replaceChildren(); UI.root.insertBefore(UI.makeHud(), UI.toastBox); R.offX = 0; Snd.init(); Snd.music(this.level, false); UI.toast(LEVELS[this.level].name, 'big', 2600); if (document.activeElement) document.activeElement.blur(); },
  start() {
    this.enter(); this.sim = new Sim({ level: this.level, players: this.roster.map(p => ({ id: p.id, slot: p.slot, name: p.name, hero: p.hero, meta: p.meta, remote: !!p.link })) });
    for (const p of this.roster) if (p.link) p.link.send({ t: 'start', level: this.level, players: this.pub(), you: p.slot }); for (const p of this.sim.players) this.sendBuild(p);
  },
  sendBuild(p) { const b = { weapons: p.weapons.map(w => ({ k: w.k, lvl: w.lvl, evo: w.evo })), passives: p.passives, move: p.st.movePx }, r = this.roster.find(r => r.id === p.id); if (r && r.link) r.link.send({ t: 'build', b, x: p.x, y: p.y }); else { this.build = b; UI.build(b); } },
  offer(p) { const d = { t: 'offers', offers: p.offers, rerolls: p.rerolls, lvl: this.sim.lvl }, r = this.roster.find(r => r.id === p.id); if (r && r.link) r.link.send(d); else UI.levelup(d); },
  tellWaiting() { if (!this.sim || this.sim.phase !== 'levelup') return; const n = this.sim.players.filter(p => !p.picked).map(p => p.name); Net.all({ t: 'wait', names: n }); UI.waiting(n); },
  pick(i) { if (this.role === 'guest') return Net.all({ t: 'pick', i }); const p = this.sim.players.find(p => p.slot === this.me); this.sim.pick(p.id, i); this.tellWaiting(); },
  reroll() { if (this.role === 'guest') return Net.all({ t: 'reroll' }); const p = this.sim.players.find(p => p.slot === this.me); if (this.sim.reroll(p.id)) this.offer(p); },
  events() {
    const s = this.sim, ev = s.ev.splice(0);
    for (const e of ev) switch (e.e) {
      case 'levelup': Snd.play('level'); for (const p of s.players) this.offer(p); break;
      case 'resume': Net.all({ t: 'resume' }); if (UI.over && UI.over.kind === 'levelup') UI.overlay(null); break;
      case 'build': { const p = s.players.find(p => p.id === e.id); if (p) this.sendBuild(p); break; }
      case 'chest': for (const r of this.roster) { const list = e.rewards[r.id]; if (!list) continue; if (r.link) r.link.send({ t: 'chest', list }); else UI.loot(list); } break;
      case 'toast': UI.toast(e.text); Net.all({ t: 'toast', text: e.text }); break;
      case 'boss': this.bossIn(); Net.all({ t: 'boss' }); break;
      case 'bossdead': Snd.music(null); Snd.play('win'); Net.all({ t: 'bossdead' }); break;
      case 'over': Net.all({ t: 'over', r: e.result }); this.finish(e.result); break;
    }
  },
  bossIn() { UI.toast(LEVELS[this.level].bossName, 'big', 3200); Snd.play('boss'); Snd.music(this.level, true); R.shake = 7; },
  finish(r) {
    const me = r.players.find(p => p.slot === this.me); this.paused = false; Snd.music(null); if (!r.win) Snd.play('lose');
    if (me) { const d = Save.d; d.gold += me.gold; if (r.win) { if (r.level + 1 > d.cleared) { d.cleared = r.level + 1; const h = HERO_KEYS.find(k => HEROES[k].unlock === d.cleared), n = LEVELS[d.cleared]; r.unlock = [n ? `Level ${d.cleared + 1}, ${n.name}, is open.` : 'You have cleared every level.', h ? `${HEROES[h].name} the ${HEROES[h].role} joins you.` : ''].join(' ').trim(); } const b = d.best[r.level]; if (!b || r.kills > b.kills) d.best[r.level] = { kills: r.kills, t: r.t }; } Save.write(); }
    this.unlocked = Math.min(LEVELS.length - 1, Save.d.cleared); UI.results(r);
  },
  fromHost(m) {
    const L = LEVELS.length - 1, ros = a => Array.isArray(a) ? a.slice(0, 4).map(p => ({ slot: clamp(p.slot | 0, 0, 3), name: cleanName(p.name), hero: Object.hasOwn(HEROES, p.hero) ? p.hero : 'vesper' })) : [];
    switch (m.t) {
      case 'lobby': { if (this.state === 'game') { this.reset(); this.demo(); Snd.music('menu'); } this.state = 'lobby'; this.roster = ros(m.players); this.level = clamp(m.level | 0, 0, L); this.unlocked = clamp(m.unlocked | 0, 0, L); this.me = clamp(m.you | 0, 0, 3); if (!(UI.cur && UI.cur.id === 'shop')) UI.lobby(); break; }
      case 'roster': this.roster = ros(m.players); break;
      case 'start': this.roster = ros(m.players); this.level = clamp(m.level | 0, 0, L); this.me = clamp(m.you | 0, 0, 3); this.enter(); this.mir = new Mirror(); this.self = { x: 0, y: 0, mx: 0, my: 0, face: 1, move: 75, ok: false }; break;
      case 'build': if (m.b && this.self) { this.build = m.b; this.self.move = clamp(+m.b.move || 75, 20, 250); if (!this.self.ok) { this.self.x = +m.x || 0; this.self.y = +m.y || 0; this.self.ok = true; } UI.build(m.b); } break;
      case 'offers': Snd.play('level'); UI.levelup({ offers: m.offers, rerolls: m.rerolls | 0, lvl: m.lvl | 0 }); break;
      case 'wait': UI.waiting(m.names.map(cleanName)); break; case 'resume': if (UI.over && UI.over.kind === 'levelup') UI.overlay(null); break;
      case 'chest': UI.loot(m.list); break; case 'toast': UI.toast(String(m.text).slice(0, 120)); break; case 'boss': this.bossIn(); break; case 'bossdead': Snd.music(null); Snd.play('win'); break; case 'over': this.finish(m.r); break;
    }
  },
  pause() { if (this.state !== 'game' || (UI.over && UI.over.kind !== 'pause')) return; const f = this.role !== 'guest'; if (f) this.paused = true; UI.pauseMenu(this.build, f); if (this.role === 'host') Net.all({ t: 'toast', text: 'The host paused the game' }); },
  unpause() { if (UI.over && UI.over.kind === 'pause') UI.overlay(null); this.paused = false; },
  demo() { // the start menu plays itself in the background
    const hero = HERO_KEYS[Math.floor(Math.random() * 6)], l = Math.floor(Math.random() * Math.min(LEVELS.length, Save.d.cleared + 1)), s = this.dsim = new Sim({ level: l, players: [{ id: 'd', slot: 0, name: '', hero, meta: { might: 2, haste: 3 } }] }), p = s.players[0]; p.god = true; s.t = 35; for (const k of ['bolt', 'halo', 'whip', 'axe']) if (p.weapons.length < 3 && !p.weapons.some(w => w.k === k)) s.apply(p, { t: 'w', k }); for (let i = 0; i < 2; i++) for (const w of p.weapons) s.apply(p, { t: 'w', k: w.k }); for (let i = 0; i < 540; i++) { Bot.run(s); s.step(1 / 60); s.fx.length = 0; } s.ev.length = 0; R.reset();
  },

  // ------------------------------------------------------------ frame loop
  frame(now, draw) {
    let dt = Math.min(.1, (now - (this.lastNow || now)) / 1000); this.lastNow = now; if (dt <= 0) return; let W = null, mute = false;
    if (this.state === 'game' && this.sim) {
      const s = this.sim, me = s.players.find(p => p.slot === this.me); if (me) [me.mx, me.my] = Input.read();
      if (!this.paused) { this.acc += dt; let n = 0; while (this.acc >= 1 / 60 && n++ < 7) { s.step(1 / 60); this.acc -= 1 / 60; } if (n > 7) this.acc = 0; }
      const fx = s.fx.splice(0); W = { li: this.level, players: s.players, E: s.E, S: s.S, P: s.P, Z: s.Z, me: this.me, boss: s.boss }; if (draw) R.onFx(fx, W);
      if (this.role === 'host') { this.fxq.push(...fx); if ((this.snapT -= dt) <= 0) { this.snapT = Net.links.length > 2 ? 1 / 15 : 1 / 20; for (const r of this.roster) if (r.link) { const p = s.players.find(p => p.id === r.id); if (p) r.link.raw(encodeSnap(s, p, this.fxq, this.paused)); } this.fxq.length = 0; } }
      UI.hudTick({ xpf: Math.min(1, s.xp / s.need), lvl: s.lvl, kills: s.kills, gold: s.gold, t: s.t, bossDone: s.bossDone, boss: s.boss && { f: Math.max(0, s.boss.hp / s.boss.maxHp) }, players: s.players }); this.events(); if (this.state !== 'game') return;
    } else if (this.state === 'game' && this.mir) {
      const v = this.mir.view(now), c = this.self, L = this.mir.latest(); if (v && c.ok) {
        const mine = L.players.find(p => p.slot === this.me), go = L.phase === 'play' && !L.paused && mine && !mine.down; [c.mx, c.my] = go ? Input.read() : [0, 0]; c.x += c.mx * c.move * dt; c.y += c.my * c.move * dt; if (Math.abs(c.mx) > .1) c.face = c.mx > 0 ? 1 : 0;
        if ((this.mvT -= dt) <= 0) { this.mvT = 1 / 30; for (const l of Net.links) l.raw(encodeMove(c)); }
        for (const p of v.players) { const r = this.roster.find(r => r.slot === p.slot); p.name = r ? r.name : ''; p.hero = r ? r.hero : 'vesper'; if (p.slot === this.me) { p.x = c.x; p.y = c.y; p.face = c.face; p.moving = !!(c.mx || c.my); } }
        W = { li: this.level, players: v.players, E: v.E, S: v.S, P: v.P, Z: v.Z, me: this.me, boss: v.boss }; if (draw) R.onFx(this.mir.fx, W); this.mir.fx.length = 0; UI.hudTick(L.players === v.players ? v : { ...L, players: v.players });
      }
    } else if (draw && this.dsim) {
      const s = this.dsim; this.acc += dt; let n = 0; while (this.acc >= 1 / 60 && n++ < 4) { Bot.run(s); s.step(1 / 60); this.acc -= 1 / 60; } if (n > 4) this.acc = 0; s.ev.length = 0; if (s.phase === 'over') return this.demo();
      W = { li: s.li, players: s.players, E: s.E, S: s.S, P: s.P, Z: s.Z, me: 0, demo: true }; R.offX = R.w > 420 ? -R.w * .2 : 0; const m = Snd.mute; Snd.mute = true; R.onFx(s.fx.splice(0), W); Snd.mute = m;
    }
    if (draw && W) R.draw(W, dt);
  },
  boot() {
    Save.load(); R.init(document.getElementById('cv')); Input.init(R.cv); UI.init(document.getElementById('ui')); this.applySettings(); document.head.append(el('link', { rel: 'icon', href: Atlas.url('s_skull') }));
    const go = () => { this.demo(); UI.menu(); Snd.music('menu'); }; go(); addEventListener('pointerdown', () => Snd.init(), { once: true }); addEventListener('keydown', () => Snd.init(), { once: true });
    const raf = t => { requestAnimationFrame(raf); try { this.frame(performance.now(), true); } catch (e) { if (!this.err) { this.err = e; console.error(e); } } }; requestAnimationFrame(raf);
    // Hidden or covered windows get few or no animation frames. A worker keeps co-op running so nobody freezes.
    try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); w.onmessage = () => { if (this.state === 'game' && this.role !== 'solo' && performance.now() - (this.lastNow || 0) > 60) this.frame(performance.now(), false); }; } catch {}
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'game' && this.role === 'solo') this.pause(); }); addEventListener('pagehide', () => Net.close());
  }
};
App.boot();
window.GT = { App, Net, R, Save, UI, Input, Bot, Snd };
