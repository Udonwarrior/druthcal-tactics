import { key, toPixel, corners, neighbors } from './hex.js';
import * as G from './game.js';

const S = 30;                         // hex radius in SVG units
const NS = 'http://www.w3.org/2000/svg';
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const TERRAIN_FILL = { grass: '#6b8a3e', forest: '#3d6332', swamp: '#56614a', rock: '#8a8378' };
const TEAM = { player: '#c0392b', enemy: '#2f6aa3' };

let D, s, reach = new Map(), preview = null, inspect = null, busy = false, armed = false;

async function load() {
  const get = n => fetch('data/' + n + '.json').then(r => r.json());
  const [rules, terrain, weapons, characters] = await Promise.all(['rules', 'terrain', 'weapons', 'characters'].map(get));
  D = { rules, terrain, weapons, characters };
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ s }));
  const start = d => { s = d?.s || G.newMatch(D, randomSeed()); boot(); };
  hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
const randomSeed = () => 1 + Math.floor(Math.random() * 99999);

function boot() {
  drawBoard();
  $('mapno').textContent = 'Map #' + s.seed;
  if (G.active(s).side === 'enemy') log('The hobgoblins move first.');
  nextTurn();
}

// ---------- drawing ----------
function drawBoard() {
  const svg = $('board');
  const w = S * 1.5 * s.cols + S * 0.5, h = Math.sqrt(3) * S * (s.rows + 0.5);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  let tiles = '';
  for (let c = 0; c < s.cols; c++) for (let r = 0; r < s.rows; r++) {
    const t = s.tiles[key(c, r)], [x, y] = toPixel(c, r, S);
    tiles += `<polygon class="hex" data-k="${c},${r}" points="${corners(x, y, S)}" fill="${TERRAIN_FILL[t.t]}"/>`;
    if (t.h) tiles += `<polygon points="${corners(x, y, S * 0.78)}" fill="#fff" fill-opacity=".13" stroke="#f3e6b8" stroke-opacity=".55" stroke-width="1.5" pointer-events="none"/><path d="M${x - 10} ${y + 8} l6 -9 l4 5 l4 -8 l7 12" fill="none" stroke="#f3e6b8" stroke-opacity=".7" stroke-width="2" pointer-events="none"/>`;
    if (t.t === 'forest') tiles += [[-9, -5], [8, -7], [0, 8]].map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="7" fill="#24461f" pointer-events="none"/>`).join('');
    if (t.t === 'swamp') tiles += [-8, 0, 8].map(dy => `<path d="M${x - 12} ${y + dy} q4 -4 8 0 t8 0 t8 0" fill="none" stroke="#9fb3a0" stroke-opacity=".6" stroke-width="1.6" pointer-events="none"/>`).join('');
    if (t.t === 'rock') tiles += `<polygon points="${x - 13},${y + 9} ${x - 5},${y - 11} ${x + 6},${y - 6} ${x + 14},${y + 9}" fill="#5f5950" pointer-events="none"/>`;
  }
  const toks = s.units.map(u => `<g class="tok" id="u${u.uid}" pointer-events="none">
      <circle r="${S * 0.62}" fill="${TEAM[u.side]}" stroke="#111" stroke-width="2"/>
      <text text-anchor="middle" dy="5" font-size="15" font-weight="700" fill="#fff" font-family="Alegreya Sans, sans-serif">${esc(u.short)}</text>
      <rect x="-15" y="${S * 0.62 + 2}" width="30" height="5" rx="2" fill="#111"/>
      <rect class="hpbar" x="-15" y="${S * 0.62 + 2}" width="30" height="5" rx="2" fill="#8fd16a"/>
    </g>`).join('');
  svg.innerHTML = `<g id="tiles">${tiles}</g><g id="overlay"></g><g id="units">${toks}</g><g id="fx"></g>`;
  s.units.forEach(placeToken);
  svg.onclick = onBoardClick;
}

function placeToken(u) {
  const g = $('u' + u.uid);
  if (!g) return;
  const [x, y] = toPixel(u.c, u.r, S);
  g.style.transform = `translate(${x}px, ${y}px)`;
  g.style.display = u.alive ? '' : 'none';
  g.querySelector('.hpbar').setAttribute('width', 30 * u.hp / u.maxHp);
}

function drawOverlay() {
  const u = G.active(s);
  let o = '';
  const [ax, ay] = toPixel(u.c, u.r, S);
  o += `<circle class="ring" cx="${ax}" cy="${ay}" r="${S * 0.8}"/>`;
  if (u.side === 'player' && !busy) {
    for (const n of reach.values()) {
      const [x, y] = toPixel(n.c, n.r, S);
      o += `<polygon class="reach${G.inZoc(s, u, n.c, n.r) ? ' zoc' : ''}" points="${corners(x, y, S - 2)}"/>`;
    }
    if (preview) {
      const n = reach.get(preview);
      const pts = [[u.c, u.r], ...G.pathTo(reach, n.c, n.r)].map(([c, r]) => toPixel(c, r, S).join(',')).join(' ');
      const [x, y] = toPixel(n.c, n.r, S);
      o += `<polygon class="dest" points="${corners(x, y, S - 2)}" pointer-events="none"/>
        <polyline points="${pts}" fill="none" stroke="#f6d77a" stroke-width="4" stroke-dasharray="6 5" stroke-linecap="round"/>
        <rect x="${x - 22}" y="${y - S - 16}" width="44" height="22" rx="6" fill="#111" fill-opacity=".85"/>
        <text x="${x}" y="${y - S}" text-anchor="middle" font-size="14" font-weight="700" fill="#f6d77a" font-family="Alegreya Sans, sans-serif">${n.ap} AP</text>`;
    }
  }
  $('overlay').innerHTML = o;
  $('overlay').setAttribute('pointer-events', 'none');
}

function drawOrder() {
  $('order').innerHTML = s.order.map((uid, i) => {
    const u = s.units[uid];
    const cls = [u.side, i === s.turn ? 'now' : '', i < s.turn || !u.alive ? 'done' : ''].join(' ');
    return `<li class="${cls}" title="${esc(u.name)}">${esc(u.short)}</li>`;
  }).join('');
  $('round').textContent = 'Round ' + s.round;
}

function bar(label, v, max, color) {
  return `<div class="bar"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, 100 * v / max))}%;background:${color}"></b></i><span>${v} / ${max}</span></div>`;
}

function drawPanel() {
  const a = G.active(s), u = inspect ?? a, W = D.weapons;
  const weapon = W[u.weapon], off = u.offHand ? W[u.offHand] : null;
  const skills = [...weapon.skills, ...(off ? off.skills : [])];
  const myTurn = a.side === 'player' && !busy;
  const tile = s.tiles[key(u.c, u.r)], ter = D.terrain[tile.t];
  $('panel').innerHTML = `
    <h2>${esc(u.name)}</h2>
    <p class="sub">${esc(weapon.name)}${off ? ' + ' + esc(off.name) : ''} · ${u.side === 'player' ? "Dunmarrow's Best" : 'Hobgoblin band'} · ${D.rules.morale.states[u.morale]}</p>
    ${bar('AP', u === a ? u.ap : 0, D.rules.apPerTurn, '#d9a521')}
    ${bar('Fatigue', u.fatigue, u.maxFatigue, '#5b8bd0')}
    ${bar('HP', u.hp, u.maxHp, '#c0392b')}
    ${bar('Head', u.head, u.maxHead, '#9a9a9a')}
    ${bar('Body', u.body, u.maxBody, '#7a7a7a')}
    <p class="hint">Melee ${u.melee} · Ranged ${u.ranged} · Def ${u.meleeDef}/${u.rangedDef} · Init ${u.initiative} · Resolve ${u.resolve}</p>
    <p class="hint">Standing on ${ter.name.toLowerCase()}${tile.h ? ' (hill)' : ''}.</p>
    <ul class="skills">${skills.map(k => `<li><strong>${esc(k.name)}</strong> ${k.ap} AP · ${esc(k.text)}</li>`).join('')}</ul>
    ${inspect && inspect !== a ? '<p class="hint">Tap the board to return to the active character.</p>' : ''}
    <div class="actions">
      <button id="btnWait" type="button" ${myTurn && !a.waited && s.turn < s.order.length - 1 ? '' : 'disabled'}>Wait</button>
      <button id="btnEnd" class="primary" type="button" ${myTurn ? '' : 'disabled'}>End turn</button>
    </div>
    <p class="hint">Skills unlock in stage 2. Orange hexes are next to an enemy: moving in there stops you.</p>`;
  $('btnWait').onclick = () => { if (G.waitTurn(D, s)) { log(a.name + ' waits.'); nextTurn(); } };
  $('btnEnd').onclick = () => { G.endTurn(D, s); nextTurn(); };
}

function render() { drawOrder(); drawOverlay(); drawPanel(); }
function log(t) { $('log').textContent = t; }

// ---------- flow ----------
function nextTurn() {
  preview = null; inspect = null;
  const u = G.active(s);
  reach = u.side === 'player' ? G.reachable(D, s, u) : new Map();
  if (u.side === 'player') log(`${u.name}'s turn. Tap a highlighted hex to plan a path, tap it again to march.`);
  render();
  if (u.side === 'enemy') runAi(u);
}

function animate(u, path, done) {
  busy = true; render();
  let i = 0;
  const step = () => {
    if (i >= path.length) { busy = false; done(); return; }
    [u.c, u.r] = path[i++]; placeToken(u);
    setTimeout(step, 140);
  };
  step();
}

function runAi(u) {
  busy = true; render();
  setTimeout(() => {
    const plan = G.aiMove(D, s, u);
    const finish = () => { G.endTurn(D, s); busy = false; nextTurn(); };
    if (!plan) { log(u.name + ' holds position.'); finish(); return; }
    const dest = plan.dest;
    const from = [u.c, u.r];
    animate(u, plan.path, () => { [u.c, u.r] = from; G.commitMove(s, u, dest); placeToken(u); log(`${u.name} advances ${plan.path.length} hex${plan.path.length > 1 ? 'es' : ''}.`); setTimeout(finish, 200); });
  }, 350);
}

function onBoardClick(e) {
  const hex = e.target.closest('.hex');
  if (!hex || busy) return;
  const [c, r] = hex.dataset.k.split(',').map(Number);
  const k = key(c, r), a = G.active(s), who = G.unitAt(s, c, r);
  if (who && who !== a) { inspect = who; preview = null; render(); return; }
  inspect = null;
  if (a.side !== 'player' || !reach.has(k)) { preview = null; render(); return; }
  if (preview !== k) { preview = k; render(); log(`Move costs ${reach.get(k).ap} AP and ${reach.get(k).fat} fatigue. Tap again to confirm.`); return; }
  const dest = reach.get(k), path = G.pathTo(reach, c, r), from = [a.c, a.r];
  preview = null;
  animate(a, path, () => {
    [a.c, a.r] = from; G.commitMove(s, a, dest); placeToken(a);
    reach = G.reachable(D, s, a);
    log(`${a.name} moves. ${a.ap} AP left.`);
    render();
  });
}

$('newMatch').onclick = () => {
  if (!armed && s && s.round > 1) { armed = true; $('newMatch').textContent = 'Tap again: new map'; setTimeout(() => { armed = false; $('newMatch').textContent = 'New match'; }, 3000); return; }
  armed = false; $('newMatch').textContent = 'New match';
  busy = false;
  s = G.newMatch(D, randomSeed());
  boot();
};

// Match clock: the target is 5 minutes, 7 at most.
setInterval(() => {
  if (!s || document.hidden) return;
  s.elapsed++;
  const m = Math.floor(s.elapsed / 60), sec = String(s.elapsed % 60).padStart(2, '0');
  const el = $('clock');
  el.textContent = `${m}:${sec}`;
  el.className = s.elapsed >= D.rules.matchMaxMinutes * 60 ? 'over' : s.elapsed >= D.rules.matchTargetMinutes * 60 ? 'warn' : '';
}, 1000);

load().catch(err => log('Could not start: ' + err.message));
