import { key, toPixel, corners } from './hex.js';
import * as G from './game.js';

const S = 30;                         // hex radius in SVG units
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const TERRAIN_FILL = { grass: '#6b8a3e', brush: '#7d8a3a', forest: '#3d6332', swamp: '#56614a', rock: '#8a8378' };
const TEAM = { player: '#c0392b', enemy: '#2f6aa3' };
const wait = ms => new Promise(r => setTimeout(r, ms));

// UI state (not saved): planned move, chosen skill, previewed target, inspected unit.
let artMode = (() => { try { return localStorage.getItem('dt-art') || 'figures'; } catch { return 'figures'; } })();
const tpl = id => [...D.characters.squad, ...D.characters.enemies].find(t => t.id === id) || {};
let D, s, reach = new Map(), plan = null, skill = null, aim = null, inspect = null, busy = false, armed = false;

async function load() {
  const get = n => fetch('data/' + n + '.json').then(r => r.json());
  const [rules, terrain, weapons, characters, armour, traits] = await Promise.all(['rules', 'terrain', 'weapons', 'characters', 'armour', 'traits'].map(get));
  D = { rules, terrain, weapons, characters, armour, traits };
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ s }));
  const start = d => { s = d?.s?.units?.[0]?.traits ? d.s : G.newMatch(D, randomSeed()); boot(); };
  hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
const randomSeed = () => 1 + Math.floor(Math.random() * 99999);

function boot() {
  $('result').hidden = true;
  drawBoard();
  $('mapno').textContent = 'Map #' + s.seed;
  drawHistory();
  if (s.result) { showResult(); return; }
  if (G.active(s).side === 'enemy') log('The hobgoblins move first.');
  nextTurn();
}

// ---------- drawing ----------
// Weapon icons for name tags, drawn in a 13 x 13 box around 0,0. Wood is tan, metal white.
const WOOD = '#c9a46a';
const ICON = {
  sword: `<g transform="rotate(40)"><path d="M0 -7.2V2" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/><path d="M-2.8 2.4H2.8" stroke="#d9a521" stroke-width="1.6" stroke-linecap="round"/><path d="M0 2.6V5.4" stroke="${WOOD}" stroke-width="1.6"/><circle cy="6.3" r="1.1" fill="#d9a521"/></g>`,
  axe: `<g transform="rotate(30)"><path d="M0 -6V6" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M0 -5.8Q5.8 -5.8 5.8 -0.3L0 -1.5Z" fill="#fff"/></g>`,
  mace: `<g transform="rotate(30)"><path d="M0 -1V6" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M0 -7.2V0.6M-3.9 -3.3H3.9" stroke="#fff" stroke-width="1.3"/><circle cy="-3.3" r="2.7" fill="#fff"/></g>`,
  hammer: `<g transform="rotate(30)"><path d="M0 -3V6.5" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><rect x="-4.6" y="-6.6" width="9.2" height="4.3" rx=".8" fill="#fff"/></g>`,
  spear: `<g transform="rotate(35)"><path d="M0 -2V6.5" stroke="${WOOD}" stroke-width="1.7" stroke-linecap="round"/><path d="M0 -7.2L2.2 -1.6H-2.2Z" fill="#fff"/></g>`,
  polearm: `<g transform="rotate(30)"><path d="M0 -6.5V6.5" stroke="${WOOD}" stroke-width="1.7" stroke-linecap="round"/><path d="M0 -5Q4.8 -5 4.8 0.5L0 -0.5Z" fill="#fff"/></g>`,
  bow: `<path d="M-2 -6Q6.5 0 -2 6" fill="none" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M-2 -6V6" stroke="#fff" stroke-width=".8"/><path d="M-5.5 0H4.5M2.8 -1.7L4.5 0L2.8 1.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  lightMagic: `<path d="M0 -6.8L1.6 -1.6L6.8 0L1.6 1.6L0 6.8L-1.6 1.6L-6.8 0L-1.6 -1.6Z" fill="#f6d77a"/>`,
};
const SHIELD_ICON = `<path d="M0 -5.6L4.6 -4V0Q4.6 4 0 6.2Q-4.6 4 -4.6 0V-4Z" fill="#7f97b3" stroke="#fff" stroke-width="1.1"/>`;
// Name tag: weapon icon, a shield if carried, then the short name. Returns the markup and its width.
function nameTag(u, cx, top) {
  const sh = u.offHand === 'shield', lead = sh ? 27 : 17, w = lead + 16, x0 = cx - w / 2, cy = top + 6.5;
  return { w, svg: `<rect x="${x0}" y="${top}" width="${w}" height="13" rx="4" fill="#111" fill-opacity=".85"/>
    <g transform="translate(${x0 + 8.5} ${cy}) scale(.82)">${ICON[u.weapon] || ''}</g>
    ${sh ? `<g class="shico" transform="translate(${x0 + 19.5} ${cy}) scale(.72)">${SHIELD_ICON}</g>` : ''}
    <text x="${x0 + lead + 7}" y="${top + 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">${esc(u.short)}</text>` };
}
function drawBoard() {
  const svg = $('board');
  const w = S * 1.5 * s.cols + S * 0.5, h = Math.sqrt(3) * S * (s.rows + 0.5);
  // Pad top and bottom so tall figures in the first row and name tags in the last row aren't clipped.
  const pad = artMode === 'figures' ? 28 : 4;
  svg.setAttribute('viewBox', `0 ${-pad} ${w} ${h + pad * 2}`);
  let tiles = '';
  for (let c = 0; c < s.cols; c++) for (let r = 0; r < s.rows; r++) {
    const t = s.tiles[key(c, r)], [x, y] = toPixel(c, r, S);
    tiles += `<polygon class="hex" data-k="${c},${r}" points="${corners(x, y, S)}" fill="${TERRAIN_FILL[t.t]}"/>`;
    if (t.h) tiles += `<polygon points="${corners(x, y, S * 0.78)}" fill="#fff" fill-opacity=".13" stroke="#f3e6b8" stroke-opacity=".55" stroke-width="1.5" pointer-events="none"/><path d="M${x - 10} ${y + 8} l6 -9 l4 5 l4 -8 l7 12" fill="none" stroke="#f3e6b8" stroke-opacity=".7" stroke-width="2" pointer-events="none"/>`;
    if (t.h > 1) tiles += `<polygon points="${corners(x, y, S * 0.56)}" fill="#fff" fill-opacity=".14" stroke="#f3e6b8" stroke-opacity=".7" stroke-width="1.5" pointer-events="none"/>`;
    if (t.t === 'brush') tiles += [[-10, 6], [0, -6], [9, 5]].map(([dx, dy]) => `<path d="M${x + dx - 4} ${y + dy + 3} l2 -7 M${x + dx} ${y + dy + 3} v-8 M${x + dx + 4} ${y + dy + 3} l-2 -7" stroke="#c9c46a" stroke-opacity=".75" stroke-width="1.5" stroke-linecap="round" fill="none" pointer-events="none"/>`).join('');
    if (t.t === 'forest') tiles += [[-9, -5], [8, -7], [0, 8]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="7" fill="#24461f" pointer-events="none"/>`).join('');
    if (t.t === 'swamp') tiles += [-8, 0, 8].map(dy => `<path d="M${x - 12} ${y + dy} q4 -4 8 0 t8 0 t8 0" fill="none" stroke="#9fb3a0" stroke-opacity=".6" stroke-width="1.6" pointer-events="none"/>`).join('');
    if (t.t === 'rock') tiles += `<polygon points="${x - 13},${y + 9} ${x - 5},${y - 11} ${x + 6},${y - 6} ${x + 14},${y + 9}" fill="#5f5950" pointer-events="none"/>`;
  }
  // Token art from data/characters.json: "sprite" is an 8-direction strip (48 px cells, S SE E NE N NW W SW),
  // "token" a square bust. The header toggle picks figures or busts.
  const R = S * 0.7, labels = [];
  const toks = s.units.map(u => {
    const t = tpl(u.id), useSprite = t.sprite && (artMode === 'figures' || !t.token), bust = !useSprite && t.token;
    if (u.face === undefined) u.face = u.side === 'player' ? 2 : 6;
    const tag = useSprite ? nameTag(u, 0, S * 0.62) : nameTag(u, 0, R * 0.42), side = tag.w / 2;
    const common = `
      ${u.leader ? `<text x="${useSprite ? -side - 7 : -S * 0.55}" y="${useSprite ? S * 0.62 + 11 : -11}" text-anchor="middle" font-size="14" fill="#d9a521" stroke="#111" stroke-width="2.5" paint-order="stroke">★</text>` : ''}
      <g class="badge" display="none"><circle cx="${useSprite ? side + 8 : S * 0.5}" cy="${useSprite ? S * 0.62 + 6 : -15}" r="8" fill="#d9a521" stroke="#111"/><text x="${useSprite ? side + 8 : S * 0.5}" y="${useSprite ? S * 0.62 + 10 : -11}" text-anchor="middle" font-size="11" font-weight="700" fill="#111"></text></g>`;
    if (useSprite) {
      // PixelLab fills the canvas whatever the race. A sprite drawn on a bigger canvas (56, 64 px) stands taller at the
      // same pixel size; "height" overrides that (1 = goliath, ~0.77 human, ~0.45 halfling) for sprites that are all 48 px.
      const cell = t.cell || 48, H = S * 2.15 * (t.height ?? (cell / 48) * 0.77);
      labels.push(`<g class="tok" id="l${u.uid}" pointer-events="none">
        ${tag.svg}
        <rect x="-15" y="${S * 0.62 + 14}" width="30" height="4" rx="2" fill="#111"/>
        <rect class="hpbar" x="-15" y="${S * 0.62 + 14}" width="30" height="4" rx="2" fill="#8fd16a"/>
        ${common}
      </g>`);
      return `<g class="tok" id="u${u.uid}" pointer-events="none">
        <ellipse class="mring" cx="0" cy="${S * 0.42}" rx="${S * 0.6}" ry="${S * 0.24}" fill="${TEAM[u.side]}" fill-opacity=".85" stroke="#111" stroke-width="2"/>
        <svg class="spr" x="${-H / 2}" y="${S * 0.5 - H}" width="${H}" height="${H}" viewBox="${u.face * cell} 0 ${cell} ${cell}" data-cell="${cell}"><image href="${esc(t.sprite)}" width="${cell * 8}" height="${cell}"/></svg>
      </g>`;
    }
    return `<g class="tok" id="u${u.uid}" pointer-events="none">
      <clipPath id="clip${u.uid}"><circle r="${R - 1}"/></clipPath>
      <circle r="${R}" fill="${bust ? '#2b2620' : TEAM[u.side]}"/>
      ${bust ? `<image href="${esc(bust)}" x="${-R}" y="${-R * 0.92}" width="${R * 2}" height="${R * 2}" clip-path="url(#clip${u.uid})" preserveAspectRatio="xMidYMid slice"/>`
            : `<text text-anchor="middle" dy="6" font-size="18" font-weight="700" fill="#fff">${esc(u.short)}</text>`}
      <circle class="mring" r="${R}" fill="none" stroke="#111" stroke-width="2"/>
      ${bust ? `<circle r="${R + 3}" fill="none" stroke="${TEAM[u.side]}" stroke-width="4"/>
        ${tag.svg}` : ''}
      <rect x="-15" y="${R + 1}" width="30" height="5" rx="2" fill="#111"/>
      <rect class="hpbar" x="-15" y="${R + 1}" width="30" height="5" rx="2" fill="#8fd16a"/>
      ${common}
    </g>`;
  }).join('');
  svg.innerHTML = `<g id="tiles">${tiles}</g><g id="overlay" pointer-events="none"></g><g id="units">${toks}</g><g id="labels">${labels.join('')}</g><g id="fx" pointer-events="none"></g>`;
  s.units.forEach(u => placeToken(u));
  svg.onclick = onBoardClick;
}

const BADGES = [['blind', 'B'], ['dazed', 'D'], ['riposte', 'R'], ['spearwall', 'W'], ['shieldwall', 'S'], ['wardBy', '+']];
function placeToken(u, c = u.c, r = u.r) {
  const g = $('u' + u.uid);
  if (!g) return;
  const [x, y] = toPixel(c, r, S);
  const lab = $('l' + u.uid) || g;
  for (const el of new Set([g, lab])) {
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.display = u.alive ? '' : 'none';
  }
  g.dataset.at = c + ',' + r;
  lab.querySelector('.hpbar').setAttribute('width', Math.max(0, 30 * u.hp / u.maxHp));
  const ring = g.querySelector('.mring');
  ring.setAttribute('stroke', MORALE_STROKE[u.morale]);
  ring.setAttribute('stroke-width', u.morale === 3 ? 2 : 3.5);
  ring.setAttribute('stroke-dasharray', u.morale === 0 ? '5 4' : 'none');
  lab.querySelector('.shico')?.setAttribute('display', u.fx.shieldBroken ? 'none' : '');
  const b = BADGES.find(([f]) => u.fx[f] !== undefined);
  lab.querySelector('.badge').setAttribute('display', b ? '' : 'none');
  if (b) lab.querySelector('.badge text').textContent = b[1];
}
// Sprites face where they walk or strike: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW.
function face(u, c1, r1, c2, r2) {
  const [x1, y1] = toPixel(c1, r1, S), [x2, y2] = toPixel(c2, r2, S);
  if (x1 === x2 && y1 === y2) return;
  u.face = ((2 - Math.round(Math.atan2(y2 - y1, x2 - x1) / (Math.PI / 4))) % 8 + 8) % 8;
  const spr = $('u' + u.uid)?.querySelector('.spr');
  if (spr) { const c = +spr.dataset.cell; spr.setAttribute('viewBox', `${u.face * c} 0 ${c} ${c}`); }
}
// Lower rows draw over upper ones so tall figures overlap naturally.
function depthSort() {
  const g = $('units');
  [...s.units].sort((a, b) => toPixel(a.c, a.r, S)[1] - toPixel(b.c, b.r, S)[1]).forEach(u => { const el = $('u' + u.uid); if (el) g.appendChild(el); });
}
const placeAll = () => { s.units.forEach(u => placeToken(u)); depthSort(); };
// Token outline shows morale: white dashed fleeing, red breaking, orange wavering, black steady, gold confident.
const MORALE_STROKE = ['#ffffff', '#ff4d3d', '#f0a020', '#111111', '#d9a521'];

function floatText(u, text, color) {
  const [x, y] = toPixel(u.c, u.r, S);
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  Object.entries({ x, y: y - S * 0.7, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700, fill: color, stroke: '#111', 'stroke-width': 3, 'paint-order': 'stroke', class: 'float' }).forEach(([k, v]) => t.setAttribute(k, v));
  t.textContent = text;
  $('fx').appendChild(t);
  setTimeout(() => t.remove(), 1100);
}

function drawOverlay() {
  const u = G.active(s);
  let o = '';
  const [ax, ay] = toPixel(u.c, u.r, S);
  if (!s.result) o += `<circle class="ring" cx="${ax}" cy="${ay}" r="${S * 0.8}"/>`;
  if (u.side === 'player' && !busy && !s.result) {
    if (skill) {
      for (const t of G.targetsFor(D, s, u, skill)) {
        const [x, y] = toPixel(t.c, t.r, S);
        o += `<polygon class="target${aim === t.uid ? ' on' : ''}" points="${corners(x, y, S - 3)}"/>`;
      }
    } else {
      for (const n of reach.values()) {
        const [x, y] = toPixel(n.c, n.r, S);
        o += `<polygon class="reach${G.inZoc(s, u, n.c, n.r) ? ' zoc' : ''}" points="${corners(x, y, S - 2)}"/>`;
      }
      if (plan) {
        const n = reach.get(plan);
        const pts = [[u.c, u.r], ...G.pathTo(reach, n.c, n.r)].map(([c, r]) => toPixel(c, r, S).join(',')).join(' ');
        const [x, y] = toPixel(n.c, n.r, S);
        o += `<polygon class="dest" points="${corners(x, y, S - 2)}"/>
          <polyline points="${pts}" fill="none" stroke="#f6d77a" stroke-width="4" stroke-dasharray="6 5" stroke-linecap="round"/>
          <rect x="${x - 22}" y="${y - S - 16}" width="44" height="22" rx="6" fill="#111" fill-opacity=".85"/>
          <text x="${x}" y="${y - S}" text-anchor="middle" font-size="14" font-weight="700" fill="#f6d77a">${n.ap} AP</text>`;
        for (const t of G.threatsOnPath(D, s, u, G.pathTo(reach, n.c, n.r))) {
          const [tx, ty] = toPixel(t.o.c, t.o.r, S);
          o += `<circle cx="${tx}" cy="${ty}" r="${S * 0.95}" fill="none" stroke="#ff4d3d" stroke-width="4" stroke-dasharray="7 4"/>
            <rect x="${tx - 20}" y="${ty - S - 14}" width="40" height="20" rx="6" fill="#ff4d3d"/>
            <text x="${tx}" y="${ty - S + 1}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${t.chance}%</text>`;
        }
      }
    }
  }
  $('overlay').innerHTML = o;
}

function drawOrder() {
  $('order').innerHTML = s.order.map((uid, i) => {
    const u = s.units[uid];
    if (!u.alive) return '';
    const cls = [u.side, i === s.turn ? 'now' : '', i < s.turn ? 'done' : ''].join(' ');
    return `<li class="${cls}" title="${esc(u.name)}">${esc(u.short)}</li>`;
  }).join('');
  $('round').textContent = 'Round ' + s.round;
}

function traitsHtml(u) {
  if (!u.traits?.length) return '';
  return `<p class="traits">${u.traits.map(id => D.traits[id]).filter(Boolean).map(t => `<span class="trait" title="${esc(t.text)}"><b>${esc(t.name)}</b> <i>${esc(t.text)}</i></span>`).join('')}</p>`;
}
function bar(label, v, max, color) {
  return `<div class="bar"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, 100 * v / max))}%;background:${color}"></b></i><span>${v} / ${max}</span></div>`;
}

const FX_TEXT = { blind: 'Blinded', dazed: 'Dazed next turn', riposte: 'Riposte ready', spearwall: 'Spearwall up', shieldwall: 'Shieldwall up', shieldBroken: 'Shield broken', wardBy: 'Warded' };

function drawPanel() {
  const a = G.active(s), u = inspect ?? a, W = D.weapons;
  const weapon = W[u.weapon], off = u.offHand ? W[u.offHand] : null;
  const myTurn = a.side === 'player' && a.morale > 0 && !busy && !s.result && u === a;
  const tile = s.tiles[key(u.c, u.r)], ter = D.terrain[tile.t];
  const status = Object.keys(u.fx).map(f => FX_TEXT[f]).filter(Boolean);
  let previewHtml = '';
  if (skill && aim !== null) {
    const t = s.units[aim], p = G.preview(D, s, a, t, skill);
    previewHtml = `<div class="preview"><strong>${esc(skill.name)} on ${esc(t.name)}: ${p.chance}% to hit</strong>
      <span>${p.parts.map(([l, v]) => `${esc(l)} ${v > 0 ? '+' : ''}${v}`).join(' · ')}</span>
      ${p.hpMin !== undefined ? `<span>On a body hit: ${p.hpMin}–${p.hpMax} HP, ${p.armMin}–${p.armMax} armour. Head hits do more.</span>` : ''}
      <span>Tap the target again to strike.</span></div>`;
  }
  const st = D.rules.morale.states[u.morale], arm = D.armour.pieces[u.armour], ac = D.armour.classes[u.armourClass];
  $('panel').innerHTML = `
    <div class="who">
      <h2>${u.leader ? '★ ' : ''}${esc(u.name)}</h2>
      <p class="sub">${esc(weapon.name)}${off ? ' + ' + esc(off.name) : ''} · ${esc(arm.name)} · ${u.side === 'player' ? "Dunmarrow's Best" : 'Hobgoblin band'}${u.leader ? ' · leader' : ''}</p>
      <p class="morale m${u.morale}">${st}${u.morale === 2 ? ': −10 to hit and defence' : u.morale === 1 ? ': −20 to hit and defence' : u.morale === 0 ? ': runs for the map edge on its own' : ''}</p>
      ${traitsHtml(u)}
      <p class="mini"><b>AP ${u === a ? u.ap : 0}/${D.rules.apPerTurn}</b> · HP ${u.hp}/${u.maxHp} · <span class="arm a-${u.armourClass}">${ac.name} armour</span> ${u.head}/${u.body} · Fatigue ${u.fatigue}/${u.maxFatigue}</p>
    </div>
    <div class="skills">${G.skillsOf(D, u).map((k, i) => {
      const ok = myTurn && G.canAfford(a, k);
      return `<button type="button" class="skill${skill && skill.id === k.id && u === a ? ' on' : ''}" data-i="${i}" ${ok ? '' : 'disabled'}><strong>${esc(k.name)}</strong> <em>${k.ap} AP · ${k.fatigue} fat</em><span>${esc(k.text)}</span></button>`;
    }).join('')}</div>
    ${previewHtml}
    ${inspect && inspect !== a ? '<p class="hint">Tap an empty hex to return to the active character.</p>' : ''}
    <div class="actions">
      <button id="btnWait" type="button" ${myTurn && !a.waited && s.turn < s.order.length - 1 ? '' : 'disabled'}>Wait</button>
      <button id="btnEnd" class="primary" type="button" ${myTurn ? '' : 'disabled'}>End turn</button>
      <button id="btnRound" type="button" ${myTurn ? '' : 'disabled'} title="Every hero still to act this round stands by">End round</button>
    </div>
    <div class="stats">
      ${bar('AP', u === a ? u.ap : 0, D.rules.apPerTurn, '#d9a521')}
      ${bar('Fatigue', u.fatigue, u.maxFatigue, '#5b8bd0')}
      ${bar('HP', u.hp, u.maxHp, '#c0392b')}
      ${bar('Head', u.head, u.maxHead, '#9a9a9a')}
      ${bar('Body', u.body, u.maxBody, '#7a7a7a')}
      <p class="hint"><b>${ac.name} armour</b> (weight ${u.weight}): ${esc(ac.text)} Weight lowers Max Fatigue and Initiative.</p>
      <p class="hint">Melee ${u.melee} · Ranged ${u.ranged} · Def ${u.meleeDef}/${u.rangedDef} · Resolve ${u.resolve}</p>
      <p class="hint">Initiative <b>${G.initiativeOf(D, u)}</b> = ${u.initiative} − ${u.weight} armour${u.fatigue ? ` − ${u.fatigue} tired` : ''}</p>
      <p class="hint">On ${ter.name.toLowerCase()}${tile.h ? (tile.h > 1 ? ', hilltop' : ', hill') : ''}${status.length ? ' · ' + status.join(' · ') : ''}</p>
    </div>`;
  $('panel').querySelectorAll('.skill').forEach(b => b.onclick = () => chooseSkill(G.skillsOf(D, a)[+b.dataset.i]));
  $('btnWait').onclick = () => { if (G.waitTurn(D, s)) { rec(a.name + ' waits.'); nextTurn(); } };
  $('btnEnd').onclick = () => { G.endTurn(D, s); nextTurn(); };
  $('btnRound').onclick = () => {
    const rest = s.order.slice(s.turn).map(i => s.units[i]).filter(x => x.alive && x.side === 'player' && x.morale > 0);
    s.skipRound = s.round;
    rec(`Round ${s.round} ended: ${rest.map(x => x.name).join(', ')} stand${rest.length === 1 ? 's' : ''} by.`);
    G.endTurn(D, s); nextTurn();
  };
}

function render() { drawOrder(); drawOverlay(); drawPanel(); }
function log(t) { $('log').textContent = t; }
// rec(): show the line and keep it in the match log.
function rec(t) {
  log(t);
  if (!s.history) s.history = [];
  s.history.push({ r: s.round, t });
  if (s.history.length > 300) s.history.shift();
  drawHistory();
}
function drawHistory() {
  const h = s.history || [];
  $('histCount').textContent = h.length ? `(${h.length})` : '';
  let html = '', last = null;
  for (let i = h.length - 1; i >= 0; i--) {
    if (h[i].r !== last) { html += `<li class="rnd">Round ${h[i].r}</li>`; last = h[i].r; }
    html += `<li>${esc(h[i].t)}</li>`;
  }
  $('hist').innerHTML = html || '<li class="rnd">Nothing has happened yet.</li>';
}

// ---------- events from the rules engine ----------
async function play(events) {
  for (const e of events) {
    const u = e.uid !== undefined ? s.units[e.uid] : null;
    if (e.from !== undefined && u) { const a = s.units[e.from]; face(a, a.c, a.r, u.c, u.r); }
    if (e.type === 'step') { const g = $('u' + u.uid), [px, py] = g.dataset.at ? g.dataset.at.split(',').map(Number) : [u.c, u.r]; face(u, px, py, e.c, e.r); placeToken(u, e.c, e.r); await wait(140); }
    else if (e.type === 'miss') { floatText(u, 'Miss', '#e8e2d0'); rec(`${s.units[e.from].name} misses ${u.name} (${e.chance}%).`); await wait(550); }
    else if (e.type === 'hit') {
      floatText(u, e.hp ? '-' + e.hp : (e.text || 'Hit'), '#ff6b5b');
      rec(e.hp !== undefined && e.hp + e.armour > 0
        ? `${s.units[e.from].name} hits ${u.name}${e.head ? ' in the head' : ''}: ${e.hp} HP, ${e.armour} armour.`
        : `${s.units[e.from].name}: ${e.text} lands on ${u.name}.`);
      placeToken(u); await wait(550);
    }
    else if (e.type === 'death') { floatText(u, 'Slain', '#ff6b5b'); rec(`${u.name} falls.`); await wait(400); placeToken(u); }
    else if (e.type === 'moved') { placeToken(u); await wait(200); }
    else if (e.type === 'status' || e.type === 'buff' || e.type === 'stance') { floatText(u, e.text, '#f6d77a'); placeToken(u); await wait(450); }
    else if (e.type === 'note') { rec(e.text); await wait(350); }
    else if (e.type === 'aoo') { floatText(u, 'Opportunity!', '#ff9a8a'); rec(e.text); await wait(500); }
    else if (e.type === 'morale') { floatText(u, D.rules.morale.states[e.state], e.up ? '#f6d77a' : '#f0a020'); rec(e.text); placeToken(u); await wait(500); }
    else if (e.type === 'fled') { floatText(u, 'Fled', '#ffffff'); rec(e.text); await wait(450); placeToken(u); }
  }
  placeAll();
}

// ---------- flow ----------
async function nextTurn() {
  plan = null; skill = null; aim = null; inspect = null;
  if (s.pending?.length) {
    const ev = s.pending; s.pending = [];
    busy = true; render(); await play(ev); busy = false;
  }
  if (s.result) { render(); showResult(); return; }
  const u = G.active(s);
  const auto = u.side === 'enemy' || u.morale === 0;
  if (!auto && s.skipRound === s.round) { G.endTurn(D, s); render(); await wait(150); return nextTurn(); }
  reach = auto ? new Map() : G.reachable(D, s, u);
  if (!auto) log(`${u.name}'s turn. Move by tapping a hex twice, or pick a skill.`);
  else if (u.side === 'player') log(`${u.name} is fleeing and won't take orders.`);
  render();
  if (auto) runAi(u);
}

async function runAi(u) {
  busy = true; render();
  await wait(300);
  u.moved = false;
  for (let i = 0; i < 6 && u.alive && !s.result; i++) {
    const st = G.aiStep(D, s, u);
    if (!st) break;
    if (st.kind === 'attack') { rec(`${u.name} uses ${st.k.name} on ${st.t.name}.`); await wait(250); await play(G.useSkill(D, s, u, st.k, st.t)); }
    else if (st.kind === 'stance') { rec(`${u.name} takes up ${st.k.name}.`); await play(G.useSkill(D, s, u, st.k, u)); }
    else if (st.kind === 'flee') { await play(G.fleeMap(D, s, u)); }
    else { await play(G.resolveMove(D, s, u, st.path)); u.moved = true; }
    render();
  }
  delete u.moved;
  busy = false;
  if (!s.result) G.endTurn(D, s);
  nextTurn();
}

async function act(events) {
  busy = true; render();
  await play(events);
  busy = false;
  plan = null; skill = null; aim = null;
  if (s.result) { render(); showResult(); return; }
  const a = G.active(s);
  if (!a.alive) { G.endTurn(D, s); nextTurn(); return; }
  reach = G.reachable(D, s, a);
  render();
}

function chooseSkill(k) {
  const a = G.active(s);
  inspect = null; plan = null; aim = null;
  if (k.range === 0) { rec(`${a.name} uses ${k.name}.`); act(G.useSkill(D, s, a, k, a)); return; }
  if (skill && skill.id === k.id) { skill = null; render(); return; }
  skill = k;
  const ts = G.targetsFor(D, s, a, k);
  log(ts.length ? `${k.name}: ${k.text}. Tap a highlighted ${k.targets === 'ally' ? 'ally' : 'enemy'} to see the odds.` : `${k.name}: nobody in range from here.`);
  render();
}

function onBoardClick(e) {
  const hex = e.target.closest('.hex');
  if (!hex || busy || s.result) return;
  const [c, r] = hex.dataset.k.split(',').map(Number);
  const k = key(c, r), a = G.active(s), who = G.unitAt(s, c, r);
  if (a.side !== 'player' || a.morale === 0) { inspect = who && who !== a ? who : null; render(); return; }
  if (skill) {
    if (who && G.targetsFor(D, s, a, skill).includes(who)) {
      if (aim === who.uid) { const sk = skill; rec(`${a.name} uses ${sk.name}.`); act(G.useSkill(D, s, a, sk, who)); return; }
      aim = who.uid; inspect = null; render(); return;
    }
    skill = null; aim = null;
  }
  if (who && who !== a) { inspect = who; plan = null; render(); return; }
  inspect = null;
  if (!reach.has(k)) { plan = null; render(); return; }
  if (plan !== k) {
    plan = k; render();
    const th = G.threatsOnPath(D, s, a, G.pathTo(reach, c, r));
    const warn = th.map(x => `${x.o.name} (${x.kind === 'spearwall' ? 'spearwall, ' : ''}${x.chance}% to hit)`).join(', ');
    log(`Move costs ${reach.get(k).ap} AP and ${reach.get(k).fat} fatigue.${th.length ? ` ⚠ ${th.length === 1 ? 'An attack' : th.length + ' attacks'} of opportunity: ${warn}.` : ''} Tap again to march.`);
    return;
  }
  const path = G.pathTo(reach, c, r);
  plan = null;
  act(G.resolveMove(D, s, a, path));
}

function showResult() {
  const m = Math.floor(s.elapsed / 60), sec = String(s.elapsed % 60).padStart(2, '0');
  const lost = s.units.filter(u => u.side === 'player' && !u.alive && !u.fled).map(u => u.name);
  const ran = s.units.filter(u => u.side === 'player' && u.fled).map(u => u.name);
  const foesFled = s.units.filter(u => u.side === 'enemy' && u.fled).length;
  $('resultTitle').textContent = s.result === 'win' ? 'Victory' : 'Defeat';
  $('resultText').textContent = `${s.result === 'win' ? 'The hobgoblin band is broken' : "Dunmarrow's Best are driven off"} in ${s.round} rounds, ${m}:${sec}.` +
    (foesFled ? ` ${foesFled} hobgoblin${foesFled > 1 ? 's' : ''} fled.` : '') +
    (lost.length ? ` Fallen: ${lost.join(', ')}.` : s.result === 'win' ? ' None of yours fell.' : '') +
    (ran.length ? ` Fled: ${ran.join(', ')}.` : '');
  $('result').hidden = false;
}

function newMatch() {
  armed = false; $('newMatch').textContent = 'New match';
  busy = false;
  s = G.newMatch(D, randomSeed());
  boot();
}
$('newMatch').onclick = () => {
  if (!armed && s && s.round > 1 && !s.result) { armed = true; $('newMatch').textContent = 'Tap again: new map'; setTimeout(() => { armed = false; $('newMatch').textContent = 'New match'; }, 3000); return; }
  newMatch();
};
$('again').onclick = newMatch;
const artBtn = () => { $('artMode').textContent = artMode === 'figures' ? 'Figures' : 'Busts'; };
$('artMode').onclick = () => { artMode = artMode === 'figures' ? 'busts' : 'figures'; try { localStorage.setItem('dt-art', artMode); } catch {} artBtn(); drawBoard(); render(); };
artBtn();
if (matchMedia('(min-width: 861px)').matches) $('history').open = true;
const showHelp = on => { $('help').hidden = !on; if (on) { $('help').scrollTop = 0; $('helpClose').focus({ preventScroll: true }); } };
$('helpBtn').onclick = () => showHelp(true);
$('helpClose').onclick = () => { showHelp(false); try { localStorage.setItem('dt-help-seen', '1'); } catch {} };
$('help').onclick = e => { if (e.target.id === 'help') $('helpClose').click(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('help').hidden) $('helpClose').click(); });
try { if (!localStorage.getItem('dt-help-seen')) showHelp(true); } catch { showHelp(true); }

// Match clock: the target is 5 minutes, 7 at most.
setInterval(() => {
  if (!s || document.hidden || s.result) return;
  s.elapsed++;
  const m = Math.floor(s.elapsed / 60), sec = String(s.elapsed % 60).padStart(2, '0');
  const el = $('clock');
  el.textContent = `${m}:${sec}`;
  el.className = s.elapsed >= D.rules.matchMaxMinutes * 60 ? 'over' : s.elapsed >= D.rules.matchTargetMinutes * 60 ? 'warn' : '';
}, 1000);

load().catch(err => log('Could not start: ' + err.message));
