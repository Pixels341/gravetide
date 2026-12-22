// Menus and HUD. Text always goes in through textContent, so names sent by other players can't inject markup.
const el = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const k in props || {}) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c); return e;
};
const pix = (name, cls = '', alt = '') => el('img', { class: 'px ' + cls, src: Atlas.url(name), alt, draggable: false });
const btn = (label, f, cls = 'btn', p) => el('button', { class: cls, type: 'button', onclick: e => { Snd.init(); Snd.play('ui'); f(e); }, ...p }, label);
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const itemInfo = o => {
  if (o.t === 'w') { const w = WEAPONS[o.k]; return { icon: w.icon, name: w.name, tag: o.lvl === 1 ? 'New weapon' : `Level ${o.lvl}`, text: o.lvl === 1 ? w.desc : w.up[o.lvl - 2][1] }; }
  if (o.t === 'p') { const p = PASSIVES[o.k]; return { icon: p.icon, name: p.name, tag: o.lvl === 1 ? 'New charm' : `Level ${o.lvl}`, text: p.desc }; }
  if (o.t === 'evo') { const w = WEAPONS[o.k]; return { icon: w.icon, name: w.evo.name, tag: `${w.name} evolves`, text: w.evo.desc, evo: true }; }
  if (o.t === 'heal') return { icon: 'i_roast', name: 'Hot supper', tag: 'Right now', text: 'Heal 40 health' };
  return { icon: 'i_coin', name: 'Coin purse', tag: 'Right now', text: '+15 gold' };
};
const UI = {
  root: null, cur: null, hud: null, over: null, toastBox: null,
  init(root) { this.root = root; this.toastBox = el('div', { id: 'toasts', 'aria-live': 'polite' }); root.append(this.toastBox); document.documentElement.style.setProperty('--cursor', `url(${Atlas.url('s_skull')})`);
    addEventListener('keydown', e => this.keys(e));
    // A held Enter or Space must not go on to press whatever button the next screen puts under it.
    addEventListener('keydown', e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ') && e.target.tagName === 'BUTTON') e.preventDefault(); }, true);
    // Redrawing the lobby between press and release would swallow the click, so wait for the release.
    addEventListener('pointerdown', () => { this.press = true; }, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { this.press = false; if (this.late) setTimeout(() => { if (this.late && App.state === 'lobby' && this.cur && this.cur.id === 'lobby') this.lobby(); this.late = false; }, 0); }, true); },
  show(node, focus) { this.swapping = true; if (this.cur) this.cur.remove(); this.swapping = false; this.cur = node; if (node) { this.root.insertBefore(node, this.toastBox); if (focus !== false) { const f = node.querySelector('[data-first]') || node.querySelector('button:not(:disabled)'); if (f) f.focus({ preventScroll: true }); } } },
  overlay(node) { if (this.over) this.over.remove(); this.over = node; if (node) this.root.insertBefore(node, this.toastBox); },
  keys(e) { // arrow keys walk the buttons of whatever is on top
    const top = this.over || this.cur; if (!top || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox')) return;
    const list = [...top.querySelectorAll('button:not(:disabled),input')].filter(b => b.offsetParent !== null); if (!list.length) return; const a = document.activeElement; if (!list.includes(a)) { list[0].focus(); e.preventDefault(); return; }
    const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; let b = null, bd = 1e9;
    for (const o of list) { if (o === a) continue; const q = o.getBoundingClientRect(), x = q.left + q.width / 2 - cx, y = q.top + q.height / 2 - cy, f = x * dx + y * dy; if (f <= 4) continue; const d = f + Math.abs(x * dy + y * dx) * 2.5; if (d < bd) { bd = d; b = o; } }
    if (b) { b.focus(); Snd.play('ui'); } e.preventDefault();
  },
  toast(text, cls = '', ms = 2600) { const t = el('div', { class: 'toast ' + cls }, text); this.toastBox.append(t); while (this.toastBox.children.length > 4) this.toastBox.firstChild.remove(); setTimeout(() => t.remove(), ms); },

  // ------------------------------------------------------------ start menu
  menu(msg) {
    const logo = Atlas.logo('GRAVETIDE'); logo.className = 'px logo'; logo.setAttribute('role', 'img'); logo.setAttribute('aria-label', 'Gravetide');
    this.show(el('div', { class: 'screen', id: 'menu' },
      el('div', { class: 'col' }, logo, el('p', { class: 'tag' }, 'The dead come in like the tide. Hold out until dawn, alone or with three friends.'),
        msg ? el('p', { class: 'note bad', style: 'margin:0 0 20px' }, msg) : null,
        el('nav', { 'aria-label': 'Main menu' },
          btn('Play solo', () => App.solo(), 'item', { 'data-first': '' }), btn('Host co-op', () => App.host(), 'item'), btn('Join with a code', () => this.join(), 'item'),
          btn('Upgrades', () => this.shop(() => this.menu()), 'item'), btn('How to play', () => this.help(), 'item'), btn('Settings', () => this.settings(() => this.menu()), 'item'))),
      el('div', { class: 'foot' }, this.purse(), el('span', {}, `Version ${VERSION}`), el('span', {}, window.GRAVETIDE_LAUNCHER ? 'Kept up to date by the launcher' : 'Open launcher.html for automatic updates'))));
  },
  purse() { return el('span', { class: 'purse' }, pix('coin', '', 'Gold'), String(Save.d.gold)); },
  head(title, back, extra) { return el('div', { class: 'row' }, btn('Back', back), el('h2', { class: 'grow' }, title), extra); },
  sheet(small, ...kids) { return el('div', { class: 'screen sheet' + (small ? ' small' : '') }, el('div', { class: 'in' }, kids)); },
  join(err, code = '') {
    const input = el('input', { type: 'text', class: 'digits', maxLength: 4, inputMode: 'numeric', autocomplete: 'off', value: code, 'aria-label': '4-digit code', 'data-first': '', oninput: () => { input.value = input.value.replace(/\D/g, ''); go.disabled = input.value.length !== 4; }, onkeydown: e => { if (e.key !== 'Enter') return; e.preventDefault(); if (!go.disabled) go.click(); } });
    const go = btn('Join', () => App.join(input.value), 'btn go', { disabled: code.length !== 4 });
    this.show(this.sheet(true, this.head('Join with a code', () => App.leave()), el('p', { class: 'soft' }, 'Ask your host for the 4 digits shown in their lobby.'), el('div', { class: 'row', style: 'gap:24px' }, input, go), err ? el('p', { class: 'note bad' }, err) : null)); input.focus();
  },
  wait(title, text) { this.show(this.sheet(true, this.head(title, () => App.leave()), el('p', { class: 'note' }, text))); },

  // ------------------------------------------------------------ solo setup and co-op lobby
  lobby() {
    if (this.press && this.cur && this.cur.id === 'lobby') { this.late = true; return; } this.late = false;
    const g = App, solo = g.role === 'solo', guest = g.role === 'guest', me = g.roster.find(p => p.slot === g.me), scroll = this.cur && this.cur.id === 'lobby' ? this.cur.scrollTop : 0, keep = this.cur && this.cur.id === 'lobby' && document.activeElement ? document.activeElement.dataset.k : null, typing = keep === 'name' ? document.activeElement.value : null;
    const nameBox = solo ? null : el('input', { type: 'text', maxLength: 12, 'data-k': 'name', 'aria-label': 'Your name', value: typing === null ? (me ? me.name : Save.d.name) : typing, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }, onblur: e => { if (!this.swapping) g.setName(e.target.value); } });
    const heroes = HERO_KEYS.map(k => { const h = HEROES[k], lock = h.unlock && Save.d.cleared < h.unlock; return btn([pix(k, 'por'), el('span', {}, h.name), lock ? el('span', { class: 'soft' }, `Clear level ${h.unlock} to unlock`) : [el('span', { class: 'weap' }, pix(WEAPONS[h.weapon].icon), WEAPONS[h.weapon].name), el('span', { class: 'soft' }, h.perk)]], () => g.setHero(k), 'pick frame' + (me && me.hero === k ? ' on' : ''), { disabled: lock, 'data-k': 'h' + k, 'aria-pressed': me && me.hero === k ? 'true' : 'false' }); });
    const levels = LEVELS.map((l, i) => { const lock = i > g.unlocked, best = Save.d.best[i], sc = el('div', { class: 'scene', style: `background-color:${l.look.base};background-image:url(${this.groundURL(i)})` }, pix(l.boss)); return btn([sc, el('span', {}, `${i + 1}. ${lock ? '???' : l.name}`), el('span', { class: 'soft' }, lock ? `Clear level ${i} first` : best ? `Best: ${best.kills} kills` : `${mmss(l.time)}, then the boss`)], () => g.setLevel(i), 'pick frame' + (g.level === i ? ' on' : ''), { disabled: lock || guest, 'data-k': 'l' + i, 'aria-pressed': g.level === i ? 'true' : 'false' }); });
    const seats = solo ? null : el('div', { class: 'party' }, [0, 1, 2, 3].map(s => { const p = g.roster.find(p => p.slot === s); return p ? el('div', { class: 'seat frame', style: `--c:var(--p${s})` }, pix(p.hero), el('div', { style: 'min-width:0' }, el('div', { class: 'nm' }, p.name), el('div', { class: 'soft' }, s === 0 ? 'Host' : s === g.me ? 'You' : HEROES[p.hero].role))) : el('div', { class: 'seat frame open' }, 'Open seat'); }));
    const code = solo ? null : el('div', { class: 'codebar frame' }, el('div', {}, el('h3', {}, 'Lobby code'), el('div', { class: 'code' }, g.code || '····')), el('p', { class: 'soft grow', style: 'min-width:220px' }, guest ? `You are in ${g.roster[0] ? g.roster[0].name : 'the host'}'s lobby.` : 'Friends choose Join with a code on their start menu and type these digits.'), el('div', {}, el('h3', {}, 'Your name'), nameBox), guest ? null : btn('Copy code', e => { const b = e.currentTarget; navigator.clipboard && navigator.clipboard.writeText(g.code).then(() => { b.textContent = 'Copied'; }).catch(() => {}); }));
    const s = this.sheet(false, this.head(solo ? 'Solo run' : 'Co-op lobby', () => g.leave(), el('div', { class: 'row' }, this.purse(), btn('Upgrades', () => this.shop(() => { this.lobby(); })))), code, seats,
      el('h3', {}, 'Your survivor'), el('div', { class: 'heroes' }, heroes), el('h3', {}, guest ? 'Level (the host chooses)' : 'Level'), el('div', { class: 'levels' }, levels),
      el('div', { class: 'row launch' }, el('p', { class: 'grow soft' }, LEVELS[g.level].tag), guest ? el('p', { class: 'tide' }, 'Waiting for the host to start') : btn(solo ? 'Start' : g.roster.length > 1 ? `Start with ${g.roster.length} players` : 'Start alone', () => g.start(), 'btn go', { 'data-first': '', 'data-k': 'go' })));
    s.id = 'lobby'; this.show(s, keep ? false : undefined); s.scrollTop = scroll; if (keep) { const f = s.querySelector(`[data-k="${keep}"]`); if (f) f.focus({ preventScroll: true }); }
  },
  gurl: {}, groundURL(i) { if (!this.gurl[i]) { const was = R.li; R.setLevel(i); this.gurl[i] = R.ground.toDataURL(); if (was >= 0) R.setLevel(was); } return this.gurl[i]; },

  // ------------------------------------------------------------ upgrades, help, settings
  shop(back) {
    const wares = Object.keys(META).map(k => { const m = META[k], l = Save.d.meta[k] || 0, max = l >= m.max, c = metaCost(k, l), poor = Save.d.gold < c; return btn([pix(m.icon), el('div', {}, el('div', {}, m.name), el('div', { class: 'soft' }, m.desc), el('div', { class: 'pips', 'aria-label': `Rank ${l} of ${m.max}` }, Array.from({ length: m.max }, (_, i) => el('i', { class: i < l ? 'on' : '' })))), el('span', { class: max ? 'tide' : poor ? 'soft' : 'gold' }, max ? 'Full' : String(c))], () => { if (max || poor) return Snd.play('no'); Save.d.gold -= c; Save.d.meta[k] = l + 1; Save.write(); Snd.play('ok'); App.metaChanged(); this.shop(back); const b = document.querySelector(`[data-k="m${k}"]`); if (b) b.focus({ preventScroll: true }); }, 'ware frame', { disabled: max || poor, 'data-k': 'm' + k }); });
    const spent = Object.keys(META).some(k => Save.d.meta[k]), y = this.cur && this.cur.id === 'shop' ? this.cur.scrollTop : 0;
    const s = this.sheet(false, this.head('Upgrades', back, this.purse()), el('p', { class: 'soft' }, 'Permanent. Earn gold by playing levels, win or lose.'), el('div', { class: 'shop' }, wares), spent ? el('div', { class: 'row' }, btn('Refund everything', () => { for (const k in META) { for (let i = 0; i < (Save.d.meta[k] || 0); i++) Save.d.gold += metaCost(k, i); Save.d.meta[k] = 0; } Save.write(); App.metaChanged(); this.shop(back); }), el('span', { class: 'soft' }, 'Returns all the gold you have spent here.')) : null);
    s.id = 'shop'; this.show(s); s.scrollTop = y;
  },
  help() {
    const row = (i, t) => el('div', { class: 'how' }, pix(i), el('p', {}, t));
    this.show(this.sheet(true, this.head('How to play', () => this.menu()), row('vesper', 'Move with WASD, the arrow keys, or by dragging a finger. Your weapons attack on their own.'), row('gem1', 'Fallen enemies leave gems. Collect enough to level up and choose a weapon or charm. You can carry four of each.'), row('i_whip', 'A weapon at level 5 evolves if you also carry the charm that matches it. The pause screen shows each pair.'), row('chest', 'Elites drop chests. A chest upgrades something you own, or evolves a weapon that is ready.'), row('gravelord', 'Survive until the clock runs out, then beat the boss to clear the level and open the next one.'), row('grave', 'In co-op, stand beside a fallen friend for three seconds to bring them back. Everyone shares experience and gold.')));
  },
  settings(back) {
    const d = Save.d, slide = (label, k) => el('div', { class: 'field' }, el('label', { htmlFor: k }, label), el('input', { type: 'range', id: k, min: 0, max: 100, value: d[k] * 100, oninput: e => { d[k] = e.target.value / 100; App.applySettings(); }, onchange: () => { Save.write(); Snd.init(); Snd.play('ok'); } })), check = (label, k) => el('div', { class: 'field' }, el('label', { htmlFor: k }, label), el('input', { type: 'checkbox', id: k, checked: d[k], onchange: e => { d[k] = e.target.checked; App.applySettings(); Save.write(); } }));
    let sure = false; const wipe = btn('Erase progress', () => { if (!sure) { sure = true; wipe.textContent = 'Really erase all gold, upgrades and levels?'; return; } Save.reset(); App.applySettings(); this.menu(); });
    this.show(this.sheet(true, this.head('Settings', back), el('div', { class: 'field' }, el('label', { htmlFor: 'nm' }, 'Your name in co-op'), el('input', { type: 'text', id: 'nm', maxLength: 12, value: d.name, onchange: e => { d.name = cleanName(e.target.value); e.target.value = d.name; Save.write(); } })), slide('Sound effects', 'sfx'), slide('Music', 'music'), check('Screen shake', 'shake'), check('Damage numbers', 'nums'), el('div', { class: 'row' }, document.documentElement.requestFullscreen ? btn('Toggle fullscreen', () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }) : null, wipe)));
  },

  // ------------------------------------------------------------ HUD
  makeHud() {
    const q = this.q = {}; const h = this.hud = el('div', { id: 'hud' }, el('div', { class: 'xp' }, q.xp = el('i'), q.lvl = el('b')), el('div', { class: 'clock' }, q.time = el('b'), q.sub = el('span', { class: 'soft' })),
      el('div', { class: 'left' }, q.w = el('div', { class: 'slots' }), q.p = el('div', { class: 'slots' }), q.mates = el('div', { style: 'display:grid;gap:8px;margin-top:4px' })), el('div', { class: 'right' }, q.kills = el('span'), q.gold = el('span', { class: 'gold' }), btn('Pause', () => App.pause(), 'btn')), q.boss = el('div', { class: 'bossbar', hidden: true }, q.bn = el('span'), el('div', { class: 'bar' }, q.bh = el('i'))));
    q.c = {}; return h;
  },
  set(k, v, f) { if (this.q.c[k] !== v) { this.q.c[k] = v; f(v); } },
  hudTick(s) {
    const q = this.q; this.set('xp', Math.round(s.xpf * 400), v => q.xp.style.width = v / 4 + '%'); this.set('lvl', s.lvl, v => q.lvl.textContent = 'Level ' + v); this.set('k', s.kills, v => q.kills.textContent = v + ' slain'); this.set('g', s.gold, v => q.gold.textContent = v + ' gold');
    const L = LEVELS[App.level]; this.set('t', s.boss || s.bossDone ? '' : mmss(L.time - s.t), v => { q.time.textContent = v; q.sub.textContent = v ? 'until the boss' : ''; });
    this.set('b', !!s.boss, v => { q.boss.hidden = !v; q.bn.textContent = L.bossName; }); if (s.boss) this.set('bh', Math.round(s.boss.f * 500), v => q.bh.style.width = v / 5 + '%');
    const m = s.players.filter(p => p.slot !== App.me); this.set('mk', m.map(p => p.slot).join(), () => { q.mates.replaceChildren(); q.mb = {}; for (const p of m) { const i = el('i'), n = el('span'); q.mates.append(el('div', { class: 'mate', style: `--c:var(--p${p.slot})` }, n, el('div', { class: 'bar' }, i))); q.mb[p.slot] = [n, i]; } });
    for (const p of m) { this.set('mh' + p.slot, p.down ? -1 : Math.round(p.hp / p.maxHp * 50), v => { q.mb[p.slot][1].style.width = Math.max(0, v * 2) + '%'; }); this.set('mn' + p.slot, p.name + (p.down ? ' is down' : ''), v => q.mb[p.slot][0].textContent = v); }
  },
  build(b) { if (!this.q) return; const slot = (icon, l, evo) => el('div', { class: 'slot' + (evo ? ' evo' : '') }, pix(icon), el('em', {}, evo ? '★' : String(l))); this.q.w.replaceChildren(...b.weapons.map(w => slot(WEAPONS[w.k].icon, w.lvl, w.evo))); this.q.p.replaceChildren(...Object.keys(b.passives).map(k => slot(PASSIVES[k].icon, b.passives[k]))); },

  // ------------------------------------------------------------ overlays
  levelup(d) {
    let done = false; const take = i => { if (done || performance.now() - born < 220) return; done = true; [...cards.children].forEach((c, j) => { c.disabled = true; if (i === j) c.classList.add('took'); }); Snd.play(d.offers[i].t === 'evo' ? 'evo' : 'ok'); if (App.party() > 1) msg.textContent = 'Waiting for the others'; rr.hidden = true; App.pick(i); }, born = performance.now();
    const cards = el('div', { class: 'cards' }, d.offers.map((o, i) => { const f = itemInfo(o); return btn([pix(f.icon), el('div', { class: 'nm' }, f.name), el('div', { class: f.evo ? 'gold' : 'tide' }, f.tag), el('div', { class: 'soft' }, f.text), el('div', { class: 'key' }, `Press ${i + 1}`)], () => take(i), 'card frame' + (f.evo ? ' evo' : ''), { 'data-i': i }); }));
    const rr = btn(`Reroll (${d.rerolls} left)`, () => { if (!done) App.reroll(); }, 'btn', { hidden: d.rerolls < 1 }), msg = this.luMsg = el('p', { class: 'soft', style: 'min-height:24px' }, App.party() > 1 ? 'Everyone chooses. The horde waits 25 seconds.' : '');
    const v = el('div', { class: 'screen veil', role: 'dialog', 'aria-label': 'Level up' }, el('div', { class: 'box' }, el('h2', {}, `Level ${d.lvl}`), cards, rr, msg)); v.take = take; v.kind = 'levelup'; this.overlay(v);
  },
  waiting(names) { if (this.over && this.over.kind === 'levelup' && this.luMsg && this.over.querySelector('.took')) this.luMsg.textContent = names.length ? 'Waiting for ' + names.join(', ') : ''; },
  loot(list) { for (const o of list) { const f = itemInfo(o); this.toastBox.append(((t) => { setTimeout(() => t.remove(), 4200); return t; })(el('div', { class: 'toast loot' }, pix(f.icon), el('span', {}, `${f.name}: ${f.evo ? f.tag : f.tag.toLowerCase()}`)))); } Snd.play(list.some(o => o.t === 'evo') ? 'evo' : 'chest'); },
  pauseMenu(b, frozen) {
    const w = b ? b.weapons.map(w => { const d = WEAPONS[w.k], has = b.passives[d.evo.needs]; return el('div', { class: 'how' }, pix(d.icon), el('p', {}, `${w.evo ? d.evo.name : d.name}, ${w.evo ? 'evolved' : 'level ' + w.lvl}`, w.evo ? null : el('span', { class: has ? 'tide' : 'soft', style: 'display:block' }, `Evolves at level 5 with ${PASSIVES[d.evo.needs].name}${has ? ' (carried)' : ''}`))); }) : [];
    const v = el('div', { class: 'screen veil', role: 'dialog', 'aria-label': 'Paused' }, el('div', { class: 'box' }, el('h2', {}, frozen ? 'Paused' : 'Menu'), frozen ? null : el('p', { class: 'soft' }, 'Only the host can stop the clock. You are still in the fight.'), el('div', { class: 'stats frame' }, w), el('div', { class: 'row', style: 'justify-content:center' }, btn('Resume', () => App.unpause(), 'btn go', { 'data-first': '' }), btn(Snd.mute ? 'Unmute' : 'Mute', e => { Snd.mute = !Snd.mute; Snd.volumes(Save.d.sfx, Snd.mute ? 0 : Save.d.music); e.currentTarget.textContent = Snd.mute ? 'Unmute' : 'Mute'; }), btn(App.role === 'solo' ? 'Abandon run' : 'Leave the group', () => App.leave())))); v.kind = 'pause'; this.overlay(v); v.querySelector('[data-first]').focus();
  },
  results(r) {
    const me = r.players.find(p => p.slot === App.me) || r.players[0], L = LEVELS[r.level], top = Math.max(1, ...me.weapons.map(w => w.dmg)), guest = App.role === 'guest', next = r.win && r.level + 1 < LEVELS.length;
    const rows = r.players.length > 1 ? r.players.map(p => el('div', { class: 'line' }, pix(p.hero), el('span', { style: `color:${P_COL[p.slot]}` }, p.name), el('div', { class: 'bar' }, el('i', { style: `width:${p.dmg / Math.max(1, ...r.players.map(q => q.dmg)) * 100}%` })), el('span', {}, `${p.kills} slain`))) : null;
    const v = el('div', { class: 'screen veil', role: 'dialog', 'aria-label': 'Results' }, el('div', { class: 'box' }, el('h2', { class: r.win ? 'gold' : 'hot' }, r.win ? (r.level === LEVELS.length - 1 ? 'Dawn, at last' : `${L.name} is quiet again`) : 'The tide took you'),
      el('p', { class: 'soft' }, r.win ? `${L.bossName} fell after ${mmss(r.t)}. You reached level ${r.lvl} and laid ${r.kills} to rest.` : `You lasted ${mmss(r.t)} in ${L.name}, reached level ${r.lvl} and laid ${r.kills} to rest.`), el('p', { class: 'purse', style: 'font-size:24px' }, pix('i_coin', '', ''), `+${me.gold} gold`),
      r.unlock ? el('p', { class: 'tide' }, r.unlock) : null, rows ? el('div', { class: 'stats frame' }, rows) : null,
      el('div', { class: 'stats frame' }, me.weapons.map(w => el('div', { class: 'line' }, pix(WEAPONS[w.k].icon), el('span', {}, w.evo ? WEAPONS[w.k].evo.name : WEAPONS[w.k].name), el('div', { class: 'bar' }, el('i', { style: `width:${w.dmg / top * 100}%` })), el('span', { class: 'soft' }, w.dmg.toLocaleString() + ' dmg')))),
      guest ? el('p', { class: 'tide' }, 'Waiting for the host') : null, el('div', { class: 'row', style: 'justify-content:center' }, guest ? null : next ? btn('Next level', () => { App.level = r.level + 1; App.start(); }, 'btn go', { 'data-first': '' }) : btn(r.win ? 'Play again' : 'Try again', () => App.start(), 'btn go', { 'data-first': '' }), guest ? null : btn(App.role === 'solo' ? 'Change hero or level' : 'Back to lobby', () => App.toLobby()), btn(App.role === 'solo' ? 'Start menu' : 'Leave the group', () => App.leave()))));
    v.kind = 'results'; this.overlay(v); const f = v.querySelector('[data-first]'); if (f) setTimeout(() => f.focus(), 500);
  }
};
