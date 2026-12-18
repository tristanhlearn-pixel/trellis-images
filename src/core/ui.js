// Small UI kit: DOM helpers, PS glyphs, button hints, controller-driven focus navigation.
export function h(tag, cls, html, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
const GL = { cross: '✕', circle: '○', square: '□', triangle: '△' };
const TXT = { l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3', up: '▲', down: '▼', left: '◀', right: '▶', create: 'CREATE', options: 'OPTIONS', ps: 'PS', touchpad: 'TOUCHPAD', mute: 'MUTE', ls: 'L STICK', rs: 'R STICK', dpad: 'D-PAD' };
export function glyph(n) { return GL[n] ? `<span class="g ${n}">${GL[n]}</span>` : `<span class="g txt">${TXT[n] || n}</span>`; }
export function hints(parent, list) { const d = h('div', 'hints', list.map(([g, t]) => `<span>${glyph(g)}${t}</span>`).join(''), parent); return d; }

// Focus navigation over rows of items. rows: [[{el, select(), left(), right()}]]
export function createNav(rows, opts = {}) {
  let r = opts.row || 0, c = opts.col || 0, rep = 0, lastDir = '';
  const sfx = opts.sfx;
  const cur = () => rows[r] && rows[r][c];
  function paint() {
    for (const row of rows) for (const it of row) it.el.classList.remove('focus');
    const it = cur(); if (!it) return; it.el.classList.add('focus');
    try { it.el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch (e) { it.el.scrollIntoView(false); }
    opts.onFocus && opts.onFocus(it, r, c);
  }
  rows.forEach((row, ri) => row.forEach((it, ci) => {
    it.el.addEventListener('mouseenter', () => { r = ri; c = ci; paint(); });
    it.el.addEventListener('click', () => { r = ri; c = ci; paint(); it.select && it.select(); });
  }));
  function move(dir) {
    const it = cur();
    if (dir === 'left' && it && it.left) { it.left(); sfx && sfx.play('move'); return; }
    if (dir === 'right' && it && it.right) { it.right(); sfx && sfx.play('move'); return; }
    let nr = r, nc = c;
    if (dir === 'up') nr = Math.max(0, r - 1); if (dir === 'down') nr = Math.min(rows.length - 1, r + 1);
    if (dir === 'left') nc = Math.max(0, c - 1); if (dir === 'right') nc = Math.min(rows[r].length - 1, c + 1);
    if (nr !== r) { while (nr >= 0 && nr < rows.length && !rows[nr].length) nr += dir === 'up' ? -1 : 1; if (nr < 0 || nr >= rows.length) return; nc = Math.min(rows[nr].length - 1, opts.keepCol ? c : Math.min(c, rows[nr].length - 1)); }
    if (nr !== r || nc !== c) { r = nr; c = nc; sfx && sfx.play('move'); paint(); }
  }
  paint();
  return {
    get row() { return r; }, get col() { return c; },
    focus(nr, nc) { r = nr; c = nc; paint(); },
    update(pad, dt) {
      for (const d of ['up', 'down', 'left', 'right']) if (pad.pressed(d)) { move(d); rep = 0.45; lastDir = d; }
      let sd = '';
      if (pad.ly < -0.6) sd = 'up'; else if (pad.ly > 0.6) sd = 'down'; else if (pad.lx < -0.6) sd = 'left'; else if (pad.lx > 0.6) sd = 'right';
      const held = sd || (pad.down(lastDir) ? lastDir : '');
      if (held) { rep -= dt; if (sd && sd !== lastDir) { move(sd); lastDir = sd; rep = 0.45; } else if (rep <= 0) { move(held); rep = 0.16; } }
      else lastDir = '';
      if (pad.pressed('cross')) { const it = cur(); if (it && it.select) { sfx && sfx.play('ok'); it.select(); } }
      if (pad.pressed('circle') && opts.back) { sfx && sfx.play('back'); opts.back(); }
    },
  };
}
