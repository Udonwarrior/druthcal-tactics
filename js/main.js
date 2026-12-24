import { key, toPixel, corners } from './hex.js';
import * as G from './game.js';
import * as K from './campaign.js';
import * as B from './bands.js';
import { teamStrength } from './strength.js';
import * as W from './world.js';
import * as J from './contracts.js';
import { distance } from './hex.js';
import { renderBattlefield } from './battlefield-art.js';
import { createBattlefieldCamera } from './battlefield-camera.js';

const S = 30;                         // hex radius in SVG units
const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const TEAM = { player: '#c0392b', enemy: '#2f6aa3' };
const wait = ms => new Promise(r => setTimeout(r, ms));
// Pauses between moves in a battle: shorter when the field is crowded, so eight a side doesn't take twice as long.
const beat = ms => wait(ms * Math.max(0.6, Math.min(1, D.rules.matchFighters / (s?.units.length || 1))));
const boardCamera = createBattlefieldCamera($('board'), $('boardWrap'));
// Size the battlefield view. On a phone it takes exactly the screen left between the log strip and the HUD, so the
// HUD never covers the map; on a wide screen it's as tall as the board, up to what fits above the HUD.
const PHONE = matchMedia('(max-width: 860px)');
let boardH = 0, layoutFrame = 0;
function layoutBoard() {
  layoutFrame = 0;
  const wrap = $('boardWrap'), view = wrap.querySelector('.bf-view');
  if (!view || !wrap.offsetParent) return;
  const h = Math.floor(PHONE.matches
    ? Math.max(200, innerHeight - (wrap.getBoundingClientRect().top + scrollY) - $('hud').getBoundingClientRect().height)
    : Math.min(view.clientWidth * boardCamera.aspect(), Math.max(350, innerHeight - 338)));
  if (h !== boardH) { boardH = h; wrap.style.setProperty('--bf-h', h + 'px'); }
}
const relayout = () => { if (!layoutFrame) layoutFrame = requestAnimationFrame(layoutBoard); };
addEventListener('resize', relayout);
PHONE.addEventListener('change', relayout);
{ const ro = new ResizeObserver(relayout); ['top', 'logbar', 'hud', 'boardWrap'].forEach(i => ro.observe($(i))); }

// UI state (not saved): planned move (the tapped hex and its route), chosen skill, previewed target, inspected unit.
let artMode = (() => { try { return localStorage.getItem('dt-art') || 'figures'; } catch { return 'figures'; } })();
// ", all seasoned" or ", all battle-hardened" after a lineup: how good its fighters are.
const rankNote = level => B.rank(level) ? `, all ${B.rank(level)}` : '';
const tpl = id => [...D.characters.squad, ...D.characters.enemies].find(t => t.id === id) || {};
let D, s, reach = new Map(), plan = null, skill = null, aim = null, inspect = null, busy = false, armed = false, blockedAim = null;
// gen counts matches started: an AI turn or animation from a match that was replaced stops instead of acting on the new one.
let gen = 0, camp = null;
const CAMP_KEY = 'dt-campaign-v1', MATCH_KEY = 'dt-match-v1';
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const saveCamp = () => store.set(CAMP_KEY, camp);
const saveMatch = () => store.set(MATCH_KEY, s);
// A saved match is usable if it has the current unit format and, for a campaign battle, belongs to the saved campaign:
// the battle being fought now, or the one just settled whose result card is still up.
function usable(m) {
  if (!m?.units?.[0]?.traits) return null;
  if (m.mode !== 'campaign') return m;
  if (!camp) return null;
  return m.campBattle === camp.battle || (m.result && m.campBattle === camp.battle - 1) ? m : null;
}

async function load() {
  const get = n => fetch('data/' + n + '.json').then(r => r.json());
  const [rules, terrain, weapons, characters, armour, traits, campaign, bands, recruits, world] = await Promise.all(['rules', 'terrain', 'weapons', 'characters', 'armour', 'traits', 'campaign', 'bands', 'recruits', 'world'].map(get));
  D = { rules, terrain, weapons, characters, armour, traits, campaign, bands, recruits, world };
  camp = store.get(CAMP_KEY);
  camp = camp?.v === 1 ? K.migrate(camp, D) : null;
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ s }));
  // A campaign battle still being fought picks up where it was; everything else starts on the world map.
  const start = d => {
    const m = usable(d?.s) || usable(store.get(MATCH_KEY));
    if (m?.mode === 'campaign' && !m.result) { s = m; boot(); } else home();
  };
  hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
const randomSeed = () => 1 + Math.floor(Math.random() * 99999);

// The home screen is the world map (Tim, 2026-12-20): battles start there, when the company meets a party. With no
// campaign yet one starts at once in Dunmarrow; a campaign that's over shows its fallen in camp, with a fresh start.
function home() {
  if (camp?.over) { headerBtns(); openCamp(); return; }
  if (!camp) { draft ||= K.startDraft(D); headerBtns(); openCamp(); return; }
  headerBtns();
  openWorld();
}

function boot() {
  gen++;
  $('result').hidden = true;
  headerBtns();
  drawBoard();
  $('mapno').textContent = 'Map #' + s.seed;
  drawHistory();
  if (s.result) { log('The battle is over.'); render(); showResult(); return; }
  const band = B.bandOf(D, s.band);
  // A new match opens its log with who you're up against.
  if (!s.history?.length) rec(`You face a ${B.bandNoun(D, s.band)}${s.where ? ' ' + s.where : ''}: ${B.lineupSummary(D, s.band, s.units.filter(u => u.side === 'enemy'))}${rankNote(s.level)}.` + (s.troubled ? ' Your company is unpaid or hungry: everyone starts Wavering.' : ''));
  if (G.active(s).side === 'enemy') log(`The ${band.many} move first.`);
  nextTurn();
}

// ---------- drawing ----------
// Weapon icons for name tags, drawn in a 13 x 13 box around 0,0. Wood is tan, metal white.
const WOOD = '#c9a46a';
const FANGS = `<path d="M-5.5 -5.5H5.5L4 -3.5L2.6 2.5L1.2 -3.5H-1.2L-2.6 2.5L-4 -3.5Z" fill="#f3ead2"/><path d="M-5 6H5L3.6 4.3L2.4 0.5L1.1 4.3H-1.1L-2.4 0.5L-3.6 4.3Z" fill="#f3ead2"/>`;
const CLAWS = [-3.6, 0, 3.6].map(x => `<path d="M${x - 1.4} 6Q${x - 1.6} -2 ${x + 1.4} -6.5Q${x + 0.6} -1 ${x + 1.4} 6Z" fill="#f3ead2"/>`).join('');
const ICON = {
  sword: `<g transform="rotate(40)"><path d="M0 -7.2V2" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/><path d="M-2.8 2.4H2.8" stroke="#d9a521" stroke-width="1.6" stroke-linecap="round"/><path d="M0 2.6V5.4" stroke="${WOOD}" stroke-width="1.6"/><circle cy="6.3" r="1.1" fill="#d9a521"/></g>`,
  axe: `<g transform="rotate(30)"><path d="M0 -6V6" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M0 -5.8Q5.8 -5.8 5.8 -0.3L0 -1.5Z" fill="#fff"/></g>`,
  mace: `<g transform="rotate(30)"><path d="M0 -1V6" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M0 -7.2V0.6M-3.9 -3.3H3.9" stroke="#fff" stroke-width="1.3"/><circle cy="-3.3" r="2.7" fill="#fff"/></g>`,
  hammer: `<g transform="rotate(30)"><path d="M0 -3V6.5" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><rect x="-4.6" y="-6.6" width="9.2" height="4.3" rx=".8" fill="#fff"/></g>`,
  spear: `<g transform="rotate(35)"><path d="M0 -2V6.5" stroke="${WOOD}" stroke-width="1.7" stroke-linecap="round"/><path d="M0 -7.2L2.2 -1.6H-2.2Z" fill="#fff"/></g>`,
  polearm: `<g transform="rotate(30)"><path d="M0 -6.5V6.5" stroke="${WOOD}" stroke-width="1.7" stroke-linecap="round"/><path d="M0 -5Q4.8 -5 4.8 0.5L0 -0.5Z" fill="#fff"/></g>`,
  bow: `<path d="M-2 -6Q6.5 0 -2 6" fill="none" stroke="${WOOD}" stroke-width="1.8" stroke-linecap="round"/><path d="M-2 -6V6" stroke="#fff" stroke-width=".8"/><path d="M-5.5 0H4.5M2.8 -1.7L4.5 0L2.8 1.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  crossbow: `<path d="M0 -3.5V6.5" stroke="${WOOD}" stroke-width="2" stroke-linecap="round"/><path d="M-5.8 -0.6Q0 -6.2 5.8 -0.6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><path d="M-5.8 -0.6L0 1.2L5.8 -0.6" fill="none" stroke="#fff" stroke-width=".7"/><path d="M0 -7.2V-1.5" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>`,
  lightMagic: `<path d="M0 -6.8L1.6 -1.6L6.8 0L1.6 1.6L0 6.8L-1.6 1.6L-6.8 0L-1.6 -1.6Z" fill="#f6d77a"/>`,
  // Beasts' natural weapons.
  fangs: FANGS, direFangs: FANGS, bearClaws: CLAWS, badgerClaws: CLAWS,
  tusks: `<path d="M-5.5 -5Q-6 3 1 5.5Q-2.5 1 -3 -5Z" fill="#f3ead2"/><path d="M5.5 -5Q6 3 -1 5.5Q2.5 1 3 -5Z" fill="#f3ead2"/>`,
  antlers: `<path d="M0 6V-1M0 -1L-4.5 -6.5M0 -1L4.5 -6.5M-2.4 -3.8L-5.8 -2.6M2.4 -3.8L5.8 -2.6M-3.6 -5.4L-2 -7.2M3.6 -5.4L2 -7.2" fill="none" stroke="${WOOD}" stroke-width="1.5" stroke-linecap="round"/>`,
};
const SHIELD_ICON = `<path d="M0 -5.6L4.6 -4V0Q4.6 4 0 6.2Q-4.6 4 -4.6 0V-4Z" fill="#7f97b3" stroke="#fff" stroke-width="1.1"/>`;
// Name tag: weapon icon, a shield if carried, then the short name. Returns the markup and its width.
function nameTag(u, cx, top) {
  const sh = u.offHand === 'shield', lead = sh ? 27 : 17, w = lead + 16, x0 = cx - w / 2, cy = top + 6.5;
  return { w, svg: `<rect x="${x0}" y="${top}" width="${w}" height="13" rx="4" fill="#111" fill-opacity=".85"/>
    <g transform="translate(${x0 + 8.5} ${cy}) scale(.82)">${ICON[D.weapons[u.weapon]?.icon || u.weapon] || ''}</g>
    ${sh ? `<g class="shico" transform="translate(${x0 + 19.5} ${cy}) scale(.72)">${SHIELD_ICON}</g>` : ''}
    <text x="${x0 + lead + 7}" y="${top + 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">${esc(u.short)}</text>` };
}
function drawBoard() {
  const svg = $('board');
  const w = S * 1.5 * s.cols + S * 0.5, h = Math.sqrt(3) * S * (s.rows + 0.5);
  // Keep the clearing and cart in frame in both art modes.
  boardCamera.setBounds({ x: -S, y: -2.05 * S, w: w + 2 * S, h: h + 4.35 * S }, s);
  layoutBoard();
  const tiles = renderBattlefield(s, S);
  // Token art from data/characters.json: "sprite" is an 8-direction strip (48 px cells, S SE E NE N NW W SW),
  // "token" a square bust. The header toggle picks figures or busts.
  const R = S * 0.7, labels = [];
  const toks = s.units.map(u => {
    const hero = D.characters.squad.find(h => h.id === u.id);
    const t = hero || (u.sprite || u.token ? u : tpl(u.id)), useSprite = t.sprite && (artMode === 'figures' || !t.token), bust = !useSprite && t.token;
    if (u.face === undefined) u.face = startFace(u);
    const tag = useSprite ? nameTag(u, 0, S * 0.62) : nameTag(u, 0, R * 0.42), side = tag.w / 2;
    const common = `
      ${u.leader ? `<text x="${useSprite ? -side - 7 : -S * 0.55}" y="${useSprite ? S * 0.62 + 11 : -11}" text-anchor="middle" font-size="14" fill="#d9a521" stroke="#111" stroke-width="2.5" paint-order="stroke">★</text>` : ''}
      <g class="badge" display="none"><circle cx="${useSprite ? side + 8 : S * 0.5}" cy="${useSprite ? S * 0.62 + 6 : -15}" r="8" fill="#d9a521" stroke="#111"/><text x="${useSprite ? side + 8 : S * 0.5}" y="${useSprite ? S * 0.62 + 10 : -11}" text-anchor="middle" font-size="11" font-weight="700" fill="#111"></text></g>`;
    if (useSprite) {
      // Logical cell size sets height independently of the source resolution.
      prepareActions(tpl(u.id));
      const cell = t.cell || 48, H = S * 3.24 * (t.height ?? (cell / 48) * 0.77);
      labels.push(`<g class="tok" id="l${u.uid}" pointer-events="none"><g class="unit-tag">
        <g class="nameplate">${tag.svg}</g>
        <rect x="-15" y="${S * 0.62 + 14}" width="30" height="2.8" rx="1.4" fill="#111"/>
        <rect class="hpbar" x="-15" y="${S * 0.62 + 14}" width="30" height="2.8" rx="1.4" fill="#8fd16a"/>
        ${common}
      </g></g>`);
      return `<g class="tok" id="u${u.uid}" pointer-events="none">
        <ellipse cx="10" cy="16" rx="${H * .37}" ry="8" transform="rotate(12 10 16)" fill="url(#bf-shadow)"/>
        <ellipse cy="14" rx="22" ry="7" fill="url(#bf-shadow)"/>
        <ellipse class="mring" cy="13" rx="18" ry="5.8" fill="none" stroke="#141911"/>
        <ellipse cy="13" rx="18" ry="5.8" fill="none" stroke="${u.side === 'player' ? '#ff7756' : '#68b6fa'}" stroke-width="1.5"/>
        <g class="fig"><g class="stance"><g><svg class="spr${t.standIn ? ' standin' : ''}" x="${-H / 2}" y="${S * 0.5 - H}" width="${H}" height="${H}" viewBox="${u.face * cell} 0 ${cell} ${cell}" data-cell="${cell}"><image href="${esc(t.sprite)}" width="${cell * 8}" height="${cell}"/></svg></g></g></g>
      </g>`;
    }
    return `<g class="tok" id="u${u.uid}" pointer-events="none"><g class="fig">
      <clipPath id="clip${u.uid}"><circle r="${R - 1}"/></clipPath>
      <circle r="${R}" fill="${bust ? '#2b2620' : TEAM[u.side]}"/>
      ${bust ? `<image href="${esc(bust)}" x="${-R}" y="${-R * 0.92}" width="${R * 2}" height="${R * 2}" clip-path="url(#clip${u.uid})" preserveAspectRatio="xMidYMid slice"/>`
            : `<text text-anchor="middle" dy="6" font-size="18" font-weight="700" fill="#fff">${esc(u.short)}</text>`}
      <circle class="mring" r="${R}" fill="none" stroke="#111" stroke-width="2"/>
      ${bust ? `<circle r="${R + 3}" fill="none" stroke="${TEAM[u.side]}" stroke-width="4"/>
        <g class="nameplate">${tag.svg}</g>` : ''}
      <rect x="-15" y="${R + 1}" width="30" height="5" rx="2" fill="#111"/>
      <rect class="hpbar" x="-15" y="${R + 1}" width="30" height="5" rx="2" fill="#8fd16a"/>
      ${common}
    </g></g>`;
  }).join('');
  svg.innerHTML = `<g id="tiles">${tiles}</g><g id="overlay" pointer-events="none"></g><g id="units">${toks}${labels.join('')}</g><g id="aimfx" pointer-events="none"></g><g id="fx" pointer-events="none"></g>`;
  placeAll();
  svg.onclick = onBoardClick;
}

const BADGES = [['blind', 'B'], ['dazed', 'D'], ['riposte', 'R'], ['spearwall', 'W'], ['shieldwall', 'S'], ['wardBy', '+']];
function placeToken(u, c = u.c, r = u.r) {
  const g = $('u' + u.uid);
  if (!g) return;
  const [x, y] = toPixel(c, r, S);
  const lab = $('l' + u.uid) || g;
  for (const el of new Set([g, lab])) {
    el.style.transform = `translate(${x}px, ${y}px) scaleX(var(--actor-x, 1))`;
    el.style.display = u.alive ? '' : 'none';
  }
  g.dataset.at = c + ',' + r;
  depthSort(u);
  lab.querySelector('.hpbar').setAttribute('width', Math.max(0, 30 * u.hp / u.maxHp));
  const ring = g.querySelector('.mring');
  ring.setAttribute('stroke', MORALE_STROKE[u.morale]);
  ring.setAttribute('stroke-width', u.morale === 3 ? 2.8 : 4);
  ring.setAttribute('stroke-dasharray', u.morale === 0 ? '5 4' : 'none');
  lab.querySelector('.shico')?.setAttribute('display', u.fx.shieldBroken ? 'none' : '');
  const b = BADGES.find(([f]) => u.fx[f] !== undefined);
  lab.querySelector('.badge').setAttribute('display', b ? '' : 'none');
  if (b) lab.querySelector('.badge text').textContent = b[1];
}
// Sprites face where they walk or strike: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW.
const facing = (dx, dy) => ((2 - Math.round(Math.atan2(dy, dx) / (Math.PI / 4))) % 8 + 8) % 8;
// Sides can start anywhere on the field, so a fighter first looks towards the middle of the enemy side.
function startFace(u) {
  const foes = s.units.filter(o => o.side !== u.side).map(o => toPixel(o.c, o.r, S)), [x, y] = toPixel(u.c, u.r, S);
  const mid = i => foes.reduce((n, p) => n + p[i], 0) / foes.length;
  return facing(mid(0) - x, mid(1) - y);
}
function face(u, c1, r1, c2, r2) {
  const [x1, y1] = toPixel(c1, r1, S), [x2, y2] = toPixel(c2, r2, S);
  if (x1 === x2 && y1 === y2) return;
  u.face = facing(x2 - x1, y2 - y1);
  const spr = $('u' + u.uid)?.querySelector('.spr');
  if (spr) { const c = +spr.dataset.cell; spr.setAttribute('viewBox', `${u.face * c} 0 ${c} ${c}`); }
}
// Figures further south (lower on screen) draw over those to the north, so a tall figure stands in front of whoever
// is behind it. Each name tag sits right after its own figure in the same layer, so a figure in front also covers the
// tags behind it. Sorted by where each token stands on screen right now (mid-walk too), on every placement. A walking
// token is never moved in the DOM itself (that would cut its slide short): the others are re-slotted around it.
const depthKey = u => { const [c, r] = ($('u' + u.uid)?.dataset.at || `${u.c},${u.r}`).split(',').map(Number), [x, y] = toPixel(c, r, S); return y * 4096 + x; };
const stackOf = u => [$('u' + u.uid), $('l' + u.uid)].filter(Boolean);
function depthSort(keep) {
  const g = $('units'); if (!g) return;
  // A full-height foreground sprite would cover the health bar one row back.
  // Use animated positions so tags also clear the figure while walking.
  const occupied = new Map();
  for (const u of s.units) {
    if (u.alive) occupied.set($('u' + u.uid).dataset.at ?? key(u.c, u.r), u);
  }
  for (const [pos, u] of occupied) {
    const [c, r] = pos.split(',').map(Number);
    const label = $('l' + u.uid);
    if (!label) continue;
    const crowded = occupied.has(key(c, r + 1));
    // Offset the rear tag away from the next fighter's head.
    const offset = c < s.cols / 2 ? -17 : 17;
    label.firstElementChild.setAttribute('transform', crowded ? `translate(${offset} -6) scale(.78)` : 'scale(1)');
    const spr = $('u' + u.uid).querySelector('.spr');
    const height = Number(spr.getAttribute('height'));
    const behind = occupied.has(key(c, r - 1));
    const neighbour = [-1, 1].some(d => occupied.has(key(c + d, r)) || occupied.has(key(c + d, r + (c % 2 ? 1 : -1))));
    const scale = Math.min(1, (behind ? 49 : neighbour ? 80 : 101) / height);
    spr.parentElement.setAttribute('transform', `translate(0 ${S * .5 * (1 - scale)}) scale(${scale})`);
  }
  // The canopy may project into the next row. Clear the fighter's silhouette.
  for (const tree of g.ownerSVGElement.querySelectorAll('[data-canopy]')) {
    tree.classList.toggle('screened', occupied.has(tree.dataset.canopy));
  }
  const want = [...s.units].sort((a, b) => depthKey(a) - depthKey(b)).flatMap(stackOf);
  if (want.every((el, i) => g.children[i] === el)) return;
  const mine = keep ? stackOf(keep) : [];
  if (!mine.length || mine.some((el, i) => i && el.previousElementSibling !== mine[i - 1])) { want.forEach(el => g.appendChild(el)); return; }
  const first = want.indexOf(mine[0]), last = want.indexOf(mine[mine.length - 1]);
  want.slice(0, first).forEach(el => g.insertBefore(el, mine[0]));
  let ref = mine[mine.length - 1];
  for (const el of want.slice(last + 1)) { ref.after(el); ref = el; }
}
const placeAll = () => { s.units.forEach(u => placeToken(u)); depthSort(); };
// Token outline shows morale: white dashed fleeing, red breaking, orange wavering, black steady, gold confident.
const MORALE_STROKE = ['#ffffff', '#ff4d3d', '#f0a020', '#111111', '#d9a521'];

// ---------- animation ----------
// Small Web Animations on each token's .fig group: lunges, projectiles, hit flashes, dodges and falls.
// Nothing here changes game state, and all of it is skipped for people who ask for reduced motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const figOf = u => $('u' + u.uid)?.querySelector('.fig');
// Only warm up action strips for figures present in this fight.
const actionImages = new Map();
function prepareActions(t) {
  if (calm) return;
  for (const src of Object.values(t.actions || {})) {
    if (actionImages.has(src)) continue;
    const img = new Image();
    img.src = src;
    actionImages.set(src, img);
  }
}

// Overlay a strip inside the existing clipped viewport. The original facing stays
// underneath, ready for the next event even if the board is rebuilt mid-action.
function playStrip(u, action, ms, mirror = false, row = 0, rows = 1) {
  const spr = figOf(u)?.querySelector('.spr');
  const src = tpl(u.id).actions?.[action], img = actionImages.get(src);
  if (calm || !spr || !spr.animate || !img?.naturalWidth) return false;
  const base = spr.firstElementChild, strip = base.cloneNode(false);
  const c = +spr.dataset.cell, count = img.naturalWidth * rows / img.naturalHeight;
  strip.style.visibility = '';
  strip.setAttribute('href', src);
  strip.setAttribute('width', c * count);
  strip.setAttribute('height', c * rows);
  strip.setAttribute('y', -row * c);
  const frame = i => ({ transform: `translateX(${(u.face + (mirror ? i + 1 : -i)) * c}px) scaleX(${mirror ? -1 : 1})` });
  spr.append(strip);
  base.style.visibility = 'hidden';
  const motion = strip.animate([frame(0), frame(count)], { duration: ms, easing: `steps(${count}, end)` });
  motion.finished.catch(() => {}).then(() => {
    strip.remove();
    if (spr.childElementCount === 1) base.style.visibility = '';
  });
  return true;
}

const anim = (el, frames, ms, easing = 'ease-out') =>
  !el || calm || !el.animate ? Promise.resolve() : el.animate(frames, { duration: ms, easing }).finished.catch(() => {});
function dir(a, b) {
  const [x1, y1] = toPixel(a.c, a.r, S), [x2, y2] = toPixel(b.c, b.r, S), d = Math.hypot(x2 - x1, y2 - y1) || 1;
  return { ux: (x2 - x1) / d, uy: (y2 - y1) / d, d, x1, y1, x2, y2 };
}
const at = (x, y, extra = '') => ({ transform: `translate(${x}px, ${y}px)${extra}` });
// The attacker's half of a strike. Resolves at the moment of impact; the recovery plays on.
async function strike(a, t, action) {
  if (!a || !t || a === t || calm) return;
  const w = D.weapons[a.weapon], v = dir(a, t);
  if (!w.ranged) {
    // Kicks have eight views. Punches have S through N, mirrored for the west.
    if (action === 'kick') playStrip(a, action, 350, false, a.face, 8);
    else if (action === 'punch') playStrip(a, action, 260, a.face > 4, Math.min(a.face, 8 - a.face), 5);
    else if (a.face === 0) playStrip(a, 'strike', 390);
    const k = S * 0.38;
    anim(figOf(a), [at(0, 0), { ...at(v.ux * k, v.uy * k), offset: 0.4 }, at(0, 0)], 300);
    await wait(120);
    return;
  }
  anim(figOf(a), [at(0, 0), { ...at(-v.ux * 4, -v.uy * 4), offset: 0.3 }, at(0, 0)], 220);
  const fx = $('fx'), g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const lift = S * 0.45, deg = Math.atan2(v.uy, v.ux) * 180 / Math.PI;
  g.innerHTML = w.magic
    ? '<circle r="6" fill="#fff6c8" opacity=".9"/><circle r="10" fill="#f6d77a" opacity=".35"/>'
    : `<path d="M-8 0H6M2.5 -2.6L7 0L2.5 2.6" fill="none" stroke="#f4ead2" stroke-width="${a.weapon === 'crossbow' ? 2.2 : 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`;
  fx.appendChild(g);
  const ms = Math.max(140, Math.min(320, v.d / S * 50));
  await anim(g, [at(v.x1, v.y1 - lift, ` rotate(${deg}deg)`), at(v.x2, v.y2 - lift, ` rotate(${deg}deg)`)], ms, 'linear');
  g.remove();
}
function flash(u) {
  const el = figOf(u);
  anim(el, [{ filter: 'brightness(1)' }, { filter: 'brightness(2.4) saturate(.4)', offset: 0.25 }, { filter: 'brightness(1)' }], 260);
  anim(el, [at(0, 0), at(-3, 0), at(3, 0), at(-2, 0), at(0, 0)], 240, 'linear');
}
function dodge(u, a) {
  if (!a || a === u) return;
  const v = dir(a, u), k = S * 0.2;
  anim(figOf(u), [at(0, 0), { ...at(-v.uy * k, v.ux * k), offset: 0.4 }, at(0, 0)], 300);
}
// Falls (dying) or slips away (fleeing) before the token is hidden.
function fade(u, fall) {
  if (calm) return wait(400);
  const lab = $('l' + u.uid);
  if (lab) anim(lab, [{ opacity: 1 }, { opacity: 0 }], 420);
  const rear = u.face >= 3 && u.face <= 5 && tpl(u.id).actions?.fallBack;
  if (fall && playStrip(u, rear ? 'fallBack' : 'fall', 450, u.face > 4)) {
    return anim(figOf(u), [{ opacity: 1, offset: 0.8 }, { opacity: 0 }], 450);
  }
  return anim(figOf(u), [{ opacity: 1, transform: 'translate(0px, 0px) rotate(0deg)' },
    { opacity: 0, transform: fall ? 'translate(0px, 8px) rotate(-10deg)' : 'translate(0px, -6px) rotate(0deg)' }], 450, 'ease-in');
}

// Every attack, either side's, flashes its hit chance over the target while it plays out.
function showOdds(u, chance) {
  if (chance === undefined) return;
  const [x, y] = toPixel(u.c, u.r, S), g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.innerHTML = oddsBadge(x, y, chance, false);
  $('fx').appendChild(g);
  setTimeout(() => g.remove(), 1000);
}

function floatText(u, text, color) {
  const [x, y] = toPixel(u.c, u.r, S);
  const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  Object.entries({ x, y: y - S * 0.7, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700, fill: color, stroke: '#111', 'stroke-width': 3, 'paint-order': 'stroke', class: 'float' }).forEach(([k, v]) => t.setAttribute(k, v));
  t.textContent = text;
  $('fx').appendChild(t);
  setTimeout(() => t.remove(), 1100);
}

// Hit-chance badges over targets: green from 70%, amber from 40%, red below. The aimed one is drawn larger.
const oddsColour = p => p >= 70 ? '#2e7d32' : p >= 40 ? '#b36b00' : '#b3261e';
const oddsBadge = (x, y, p, big) => badge(x, y, p + '%', oddsColour(p), big);
function badge(x, y, text, fill, big) {
  const pad = artMode === 'figures' ? 28 : 4, h = big ? 30 : 22, w = Math.max(big ? 58 : 44, text.length * (big ? 11 : 8) + 12);
  const cy = Math.max(-pad + h / 2 + 1, y - S - (big ? 20 : 16));
  return `<g class="odds${big ? ' big' : ''}"><rect x="${x - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${big ? '#f6d77a' : '#111'}" stroke-width="${big ? 3 : 1.5}"/>
    <text x="${x}" y="${cy + (big ? 6.5 : 5)}" text-anchor="middle" font-size="${big ? 19 : 14}" font-weight="800" fill="#fff">${esc(text)}</text></g>`;
}

function drawOverlay() {
  const u = G.active(s);
  let o = '', top = '';
  const [ax, ay] = toPixel(u.c, u.r, S);
  if (!s.result) o += $('l' + u.uid)
    ? `<ellipse class="ring" cx="${ax}" cy="${ay + 13}" rx="22" ry="8"/>`
    : `<circle class="ring" cx="${ax}" cy="${ay}" r="${S * 0.8}"/>`;
  if (u.side === 'player' && !busy && !s.result) {
    if (skill) {
      const shot = G.isRangedAttack(D, u, skill), odds = skill.targets !== 'ally';
      // The line a shot would fly: to the aimed target, or to a blocked one the player tapped, with what's in the way.
      const lineTo = (t, cls) => { const [x1, y1] = toPixel(u.c, u.r, S), [x2, y2] = toPixel(t.c, t.r, S); return `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; };
      for (const t of G.targetsFor(D, s, u, skill)) {
        const [x, y] = toPixel(t.c, t.r, S), on = aim === t.uid;
        o += `<polygon class="target${on ? ' on' : ''}" points="${corners(x, y, S - 3)}"/>`;
        if (on && shot) o += lineTo(t, G.sightLine(D, s, u, t).people ? 'shot obstructed' : 'shot');
        if (odds) top += oddsBadge(x, y, G.hitChance(D, s, u, t, skill).chance, on);
      }
      for (const t of G.blockedFor(D, s, u, skill)) {
        const [x, y] = toPixel(t.c, t.r, S);
        o += `<polygon class="nosight" points="${corners(x, y, S - 3)}"/>`;
        top += badge(x, y, 'No sight', '#55524a', false);
        if (blockedAim === t.uid) {
          o += lineTo(t, 'shot blocked');
          for (const [c, r] of G.sightLine(D, s, u, t).blockers) {
            if (!s.tiles[key(c, r)]) continue;
            const [bx, by] = toPixel(c, r, S);
            o += `<path class="blocker" d="M${bx - 11} ${by - 11}L${bx + 11} ${by + 11}M${bx + 11} ${by - 11}L${bx - 11} ${by + 11}"/>`;
          }
        }
      }
    } else {
      for (const n of reach.values()) {
        const [x, y] = toPixel(n.c, n.r, S);
        o += `<polygon class="reach${G.inZoc(s, u, n.c, n.r) ? ' zoc' : ''}" points="${corners(x, y, S - 2)}"/>`;
      }
      if (plan) {
        // Gold is the part walked on the next tap; a hex too far for this turn gets the rest of the way in white.
        const { path, go, ap, turns } = plan, all = [[u.c, u.r], ...path];
        const line = (pts, cls) => pts.length > 1 ? `<polyline class="${cls}" points="${pts.map(([c, r]) => toPixel(c, r, S).join(',')).join(' ')}"/>` : '';
        const tag = ([c, r], text, cls = '') => { const [x, y] = toPixel(c, r, S), w = 12 + text.length * 8; return `<g class="rtag ${cls}"><rect x="${x - w / 2}" y="${y - S - 16}" width="${w}" height="22" rx="6"/><text x="${x}" y="${y - S}">${text}</text></g>`; };
        if (go) o += `<polygon class="dest" points="${corners(...toPixel(...all[go], S), S - 2)}"/>`;
        if (go < path.length) o += `<polygon class="dest far" points="${corners(...toPixel(...path[path.length - 1], S), S - 2)}"/>` + line(all.slice(go), 'route far');
        o += line(all.slice(0, go + 1), 'route');
        if (go) top += tag(all[go], `${ap} AP`);
        if (go < path.length) top += tag(path[path.length - 1], `~${turns} turns`, 'far');
        for (const t of G.threatsOnPath(D, s, u, path.slice(0, go))) {
          const [tx, ty] = toPixel(t.o.c, t.o.r, S);
          o += `<circle cx="${tx}" cy="${ty}" r="${S * 0.95}" fill="none" stroke="#ff4d3d" stroke-width="4" stroke-dasharray="7 4"/>
            <rect x="${tx - 20}" y="${ty - S - 14}" width="40" height="20" rx="6" fill="#ff4d3d"/>
            <text x="${tx}" y="${ty - S + 1}" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">${t.chance}%</text>`;
        }
      }
    }
  }
  $('overlay').innerHTML = o;
  $('aimfx').innerHTML = top;
}

// Head-and-shoulders portrait for the turn strip and the hero panel: the painted bust ("token") when there is one,
// else the top of the sprite's south-facing frame, else initials.
function portrait(u) {
  const t = u.sprite || u.token ? u : tpl(u.id);
  if (t.token) return `<img class="por" src="${esc(t.token)}" alt="">`;
  if (t.sprite) {
    const c = t.cell || 48;
    return `<svg class="por" viewBox="${c * 0.15} ${c * 0.02} ${c * 0.7} ${c * 0.7}" aria-hidden="true"><image href="${esc(t.sprite)}" width="${c * 8}" height="${c}"${t.standIn ? ' class="standin"' : ''}/></svg>`;
  }
  return `<span class="por ini">${esc(u.short)}</span>`;
}

function drawOrder() {
  $('order').innerHTML = s.order.map((uid, i) => {
    const u = s.units[uid];
    if (!u.alive) return '';
    const cls = [u.side, i === s.turn ? 'now' : '', i < s.turn ? 'done' : ''].join(' ');
    return `<li class="${cls}" title="${esc(u.name)}">${portrait(u)}<span class="sr">${esc(u.name)}</span></li>`;
  }).join('');
  const ol = $('order'), now = ol.querySelector('.now');   // keep the acting portrait in view when the strip scrolls
  if (now) ol.scrollLeft = Math.max(0, now.offsetLeft - (ol.clientWidth - now.offsetWidth) / 2);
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

// Skill button art: the weapon's painted icon (Tim's item art), or claw marks for beasts' natural weapons.
function skillIcon(k) {
  const img = D.weapons[k.src]?.img;
  if (img) return `<img src="${esc(img)}" alt="">`;
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 33 L19 7 M19 35 L27 9 M27 34 L33 13" stroke="#e8d3a2" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`;
}
function hbar(label, v, max, cls) {
  return `<div class="hb ${cls}"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, 100 * v / Math.max(1, max)))}%"></b></i><em>${v} / ${max}</em></div>`;
}

// What the player is doing right now: the aimed shot's odds and modifiers, the picked skill's rules, or how to stop
// inspecting. Shown at the top of the side panel on wide screens and above the bottom bar on phones.
function hudNote(a, u) {
  if (skill && aim !== null) {
    const t = s.units[aim], p = G.preview(D, s, a, t, skill);
    return `<strong>${esc(skill.name)} on ${esc(t.name)}: ${p.chance}% to hit</strong>${p.hpMin !== undefined ? `, ${p.hpMin}–${p.hpMax} HP` : ''}. Tap the target again to strike.
      <span>${p.parts.map(([l, v]) => `${esc(l)} ${v > 0 ? '+' : ''}${v}`).join(' · ')}${p.hpMin !== undefined ? ` · body hit ${p.hpMin}–${p.hpMax} HP, ${p.armMin}–${p.armMax} armour` : ''}</span>`;
  }
  if (skill && u === a) return `<strong>${esc(skill.name)}</strong> (${skill.ap} AP, ${skill.fatigue} fatigue): ${esc(skill.text)}`;
  if (inspect && inspect !== a) return 'Tap an empty hex to return to the active character.';
  return '';
}

// Bottom bar, laid out like Tim's mockup: portrait, name and AP, bars, skill buttons, Wait and End turn.
// Shows whoever is inspected, else the character whose turn it is.
function drawHud() {
  const a = G.active(s), u = inspect ?? a;
  const myTurn = a.side === 'player' && a.morale > 0 && !busy && !s.result && u === a;
  // Why Wait is spent for this hero, shown on the button. Ignores busy, so it doesn't flicker while they move.
  const noWait = u !== a || a.side !== 'player' || s.result ? null
    : a.waited ? ['used', 'Already waited this round'] : s.turn === s.order.length - 1 ? ['last up', 'Last to act this round, nobody left to wait for'] : null;
  const note = hudNote(a, u);
  const ap = u === a ? u.ap : 0, max = G.maxAp(D, u);
  $('hud').className = u.side;
  // On a phone the note covers the log strip; wide screens show it in the side panel.
  $('lognote').innerHTML = note; $('lognote').hidden = !note;
  $('hud').innerHTML = `
    <div class="hpor">${portrait(u)}</div>
    <div class="hvit">
      <div class="hname"><h2>${u.leader ? '<span class="lead" title="Leader">★</span> ' : ''}${esc(u.name)}</h2><span class="hap" title="Action points left this turn"><b>${ap}</b> / ${max} AP</span><span class="morale m${u.morale}">${D.rules.morale.states[u.morale]}</span></div>
      ${hbar('Armour', u.head + u.body, u.maxHead + u.maxBody, 'arm')}
      ${hbar('HP', u.hp, u.maxHp, 'hp')}
      ${hbar('Fatigue', u.fatigue, u.maxFatigue, 'fat')}
    </div>
    <div class="hskills">${G.skillsOf(D, u).map((k, i) => {
      const ok = myTurn && G.canAfford(a, k);
      return `<button type="button" class="sk${skill && skill.id === k.id && u === a ? ' on' : ''}" data-i="${i}" ${ok ? '' : 'disabled'} title="${esc(k.name)}: ${k.ap} AP, ${k.fatigue} fatigue. ${esc(k.text)}" aria-label="${esc(k.name)}, ${k.ap} AP"><span class="ski">${skillIcon(k)}<em>${k.ap}</em></span><span class="skn">${esc(k.name)}</span></button>`;
    }).join('')}</div>
    <div class="hacts">
      <button id="btnWait" type="button" ${noWait ? `class="spent" title="${noWait[1]}" aria-label="Wait. ${noWait[1]}"` : 'title="Act later this round, once per round"'} ${myTurn && !noWait ? '' : 'disabled'}>${noWait ? `<s>Wait</s><small>${noWait[0]}</small>` : 'Wait'}</button>
      <button id="btnEnd" class="primary" type="button" ${myTurn ? '' : 'disabled'}>End turn</button>
      <button id="btnRound" class="small" type="button" ${myTurn ? '' : 'disabled'} title="Every hero still to act this round stands by">End round</button>
    </div>`;
  $('hud').querySelectorAll('.sk').forEach(b => b.onclick = () => chooseSkill(G.skillsOf(D, a)[+b.dataset.i]));
  $('btnWait').onclick = () => { if (G.waitTurn(D, s)) { rec(a.name + ' waits.'); nextTurn(); } };
  $('btnEnd').onclick = () => { G.endTurn(D, s); nextTurn(); };
  $('btnRound').onclick = () => {
    const rest = s.order.slice(s.turn).map(i => s.units[i]).filter(x => x.alive && x.side === 'player' && x.morale > 0);
    s.skipRound = s.round;
    rec(`Round ${s.round} ended: ${rest.map(x => x.name).join(', ')} stand${rest.length === 1 ? 's' : ''} by.`);
    G.endTurn(D, s); nextTurn();
  };
}

// Side panel: the full sheet of whoever the bottom bar shows.
const companyName = () => s.quickSide === 'lead' ? B.bandOf(D, s.quickBand || 'unyielding').name : "Dunmarrow's Best";
function drawPanel() {
  const a = G.active(s), u = inspect ?? a, W = D.weapons;
  const weapon = W[u.weapon], off = u.offHand ? W[u.offHand] : null;
  const tile = s.tiles[key(u.c, u.r)], ter = D.terrain[tile.t];
  const status = Object.keys(u.fx).map(f => FX_TEXT[f]).filter(Boolean);
  const st = D.rules.morale.states[u.morale], arm = D.armour.pieces[u.armour], helm = u.helmet ? D.armour.pieces[u.helmet] : null, ac = D.armour.classes[u.armourClass];
  const note = hudNote(a, u);
  $('panel').innerHTML = `
    ${note ? `<p class="pnote">${note}</p>` : ''}
    <div class="who">
      <h2>${u.leader ? '★ ' : ''}${esc(u.name)}</h2>
      <p class="sub">${esc(weapon.name)}${off ? ' + ' + esc(off.name) : ''} · ${helm ? esc(helm.name) + ', ' : ''}${esc(helm ? arm.name.toLowerCase() : arm.name)} · ${u.side === 'player' ? companyName() : esc(B.bandOf(D, s.band).name)}${u.leader ? ' · leader' : ''}</p>
      <p class="morale m${u.morale}">${st}${u.morale === 2 ? ': −10 to hit and defence' : u.morale === 1 ? ': −20 to hit and defence' : u.morale === 0 ? ': runs for the map edge on its own' : ''}</p>
      ${traitsHtml(u)}
    </div>
    <div class="stats">
      ${bar('Head', u.head, u.maxHead, '#9a9a9a')}
      ${bar('Body', u.body, u.maxBody, '#7a7a7a')}
      <p class="hint"><b class="arm a-${u.armourClass}">${ac.name} armour</b> (weight ${u.weight}): ${esc(ac.text)} Weight lowers Max Fatigue and Initiative.</p>
      <p class="hint">Melee ${u.melee} · Ranged ${u.ranged} · Def ${u.meleeDef}/${u.rangedDef} · Resolve ${u.resolve}</p>
      <p class="hint">Initiative <b>${G.initiativeOf(D, u)}</b> = ${u.initiative} − ${u.weight} armour${u.fatigue ? ` − ${u.fatigue} tired` : ''}</p>
      <p class="hint">On ${ter.name.toLowerCase()}${tile.h ? `, height ${tile.h}` : ''}${ter.rangedDefence ? ` (−${ter.rangedDefence} to be shot${ter.meleeDefence > 0 ? `, −${ter.meleeDefence} in melee` : ''}${ter.shootPenalty ? `, −${ter.shootPenalty} to shoot out` : ''})` : ''}${status.length ? ' · ' + status.join(' · ') : ''}</p>
    </div>`;
}

function render() { drawOrder(); drawOverlay(); drawHud(); drawPanel(); }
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
// Small, short-lived footfalls on the ground behind the moving figure.
function footfall(c, r) {
  if (calm) return;
  const tile = s.tiles[key(c, r)];
  if (!tile || tile.t === 'swamp') return;
  const [x, y] = toPixel(c, r, S);
  const dust = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  dust.setAttribute('transform', `translate(${x} ${y + 13})`);
  dust.innerHTML = '<g fill="#e3c48c"><circle cx="-4" r="3"/><circle cy="2" r="4"/><circle cx="6" r="2"/></g>';
  $('overlay').append(dust);
  anim(dust.firstElementChild, [{ opacity: .55 }, { transform: 'translate(5px,-9px) scale(1.8)', opacity: 0 }], 420)
    .then(() => dust.remove());
}

async function play(events) {
  const g = gen;
  for (const e of events) {
    if (g !== gen) return;
    const u = e.uid !== undefined ? s.units[e.uid] : null;
    if (e.from !== undefined && u) { const a = s.units[e.from]; face(a, a.c, a.r, u.c, u.r); }
    if (e.type === 'step') {
      const g = $('u' + u.uid), [px, py] = g.dataset.at ? g.dataset.at.split(',').map(Number) : [u.c, u.r];
      footfall(px, py);
      face(u, px, py, e.c, e.r); placeToken(u, e.c, e.r);
      if (u.face % 4 === 0 || !playStrip(u, 'move', 140, u.face > 4)) {
        anim(figOf(u), [at(0, 0), at(0, -3), at(0, 0)], 140);
      }
      await beat(140);
    }
    else if (e.type === 'miss') { showOdds(u, e.chance); await strike(s.units[e.from], u, e.animation); dodge(u, s.units[e.from]); floatText(u, 'Miss', '#e8e2d0'); rec(`${s.units[e.from].name} misses ${u.name} (${e.chance}%).`); await beat(470); }
    else if (e.type === 'hit') {
      showOdds(u, e.chance);
      await strike(s.units[e.from], u, e.animation);
      if (e.hp || e.armour) flash(u);
      floatText(u, e.hp ? '-' + e.hp : (e.text || 'Hit'), '#ff6b5b');
      rec(e.hp !== undefined && e.hp + e.armour > 0
        ? `${s.units[e.from].name} hits ${u.name}${e.head ? ' in the head' : ''} (${e.chance}%): ${e.hp} HP, ${e.armour} armour.`
        : `${s.units[e.from].name}: ${e.text} lands on ${u.name}.`);
      // A lethal hit has already set alive=false. Keep the figure until its death event.
      if (u.alive) placeToken(u);
      await beat(470);
    }
    else if (e.type === 'death') { floatText(u, 'Slain', '#ff6b5b'); rec(`${u.name} falls.`); await fade(u, true); placeToken(u); }
    else if (e.type === 'moved') { placeToken(u); await beat(200); }
    else if (e.type === 'status' || e.type === 'buff' || e.type === 'stance') { floatText(u, e.text, '#f6d77a'); placeToken(u); await beat(450); }
    else if (e.type === 'note') { rec(e.text); await beat(350); }
    else if (e.type === 'aoo') { floatText(u, 'Opportunity!', '#ff9a8a'); rec(e.text); await beat(500); }
    else if (e.type === 'morale') { floatText(u, D.rules.morale.states[e.state], e.up ? '#f6d77a' : '#f0a020'); rec(e.text); placeToken(u); await beat(500); }
    else if (e.type === 'fled') { floatText(u, 'Fled', '#ffffff'); rec(e.text); await fade(u, false); placeToken(u); }
  }
  if (g === gen) placeAll();
}

// ---------- flow ----------
async function nextTurn() {
  const g = gen;
  plan = null; skill = null; aim = null; inspect = null; blockedAim = null;
  if (s.pending?.length) {
    const ev = s.pending; s.pending = [];
    busy = true; render(); await play(ev); busy = false;
    if (g !== gen) return;
  }
  saveMatch();
  if (s.result) { render(); showResult(); return; }
  const u = G.active(s);
  const auto = u.side === 'enemy' || u.morale === 0;
  if (!auto && s.skipRound === s.round) { G.endTurn(D, s); render(); await wait(150); return nextTurn(); }
  reach = auto ? new Map() : G.reachable(D, s, u);
  if (!auto) log(`${u.name}'s turn. Move by tapping a hex twice, or pick a skill.`);
  else if (u.side === 'player') log(`${u.name} is fleeing and won't take orders.`);
  render();
  boardCamera.reveal(...toPixel(u.c, u.r, S));   // zoomed in, the view follows whoever's turn it is
  if (auto) runAi(u);
}

async function runAi(u) {
  const g = gen;
  busy = true; render();
  await beat(300);
  if (g !== gen) return;
  u.moved = false;
  for (let i = 0; i < 6 && u.alive && !s.result; i++) {
    const st = G.aiStep(D, s, u);
    if (!st) break;
    if (st.kind === 'attack') { rec(`${u.name} uses ${st.k.name} on ${st.t.name}.`); await beat(250); if (g !== gen) return; await play(G.useSkill(D, s, u, st.k, st.t)); }
    else if (st.kind === 'stance') { rec(`${u.name} takes up ${st.k.name}.`); await play(G.useSkill(D, s, u, st.k, u)); }
    else if (st.kind === 'flee') { await play(G.fleeMap(D, s, u)); }
    else { await play(G.resolveMove(D, s, u, st.path)); u.moved = true; }
    if (g !== gen) return;
    render();
  }
  delete u.moved;
  busy = false;
  if (!s.result) G.endTurn(D, s);
  nextTurn();
}

async function act(events) {
  const g = gen;
  busy = true; render();
  await play(events);
  if (g !== gen) return;
  busy = false;
  saveMatch();
  plan = null; skill = null; aim = null; blockedAim = null;
  if (s.result) { render(); showResult(); return; }
  const a = G.active(s);
  if (!a.alive) { G.endTurn(D, s); nextTurn(); return; }
  reach = G.reachable(D, s, a);
  render();
}

function chooseSkill(k) {
  const a = G.active(s);
  inspect = null; plan = null; aim = null; blockedAim = null;
  if (k.range === 0) { rec(`${a.name} uses ${k.name}.`); act(G.useSkill(D, s, a, k, a)); return; }
  if (skill && skill.id === k.id) { skill = null; render(); return; }
  skill = k; blockedAim = null;
  const ts = G.targetsFor(D, s, a, k), hidden = G.blockedFor(D, s, a, k).length;
  const out = hidden ? ` ${hidden} more in range but out of sight.` : '';
  log(ts.length ? `${k.name}: ${k.text}. ${k.targets === 'ally' ? 'Tap a highlighted ally.' : 'Hit chances show over each target. Tap one to aim, again to strike.'}${out}` : `${k.name}: nobody you can reach from here.${out}`);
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
      aim = who.uid; blockedAim = null; inspect = null; render();
      const p = G.preview(D, s, a, who, skill);
      log(`${skill.name} on ${who.name}: ${p.chance}% to hit${p.hpMin !== undefined ? `, ${p.hpMin}–${p.hpMax} HP on a body hit` : ''}. Tap again to strike.`);
      return;
    }
    if (who && G.blockedFor(D, s, a, skill).includes(who)) {
      blockedAim = who.uid; aim = null; render();
      const what = [...new Set(G.sightLine(D, s, a, who).blockers.map(([c, r]) => { const t = s.tiles[key(c, r)]; return !t ? 'the map edge' : t.h && !D.terrain[t.t].blocksSight ? 'higher ground' : D.terrain[t.t].name.toLowerCase(); }))];
      log(`No line of sight to ${who.name}: ${what.join(' and ')} in the way. Find higher ground or another angle.`);
      return;
    }
    skill = null; aim = null; blockedAim = null;
  }
  if (who && who !== a) { inspect = who; plan = null; render(); return; }
  inspect = null;
  // Second tap on the same hex, or on the hex where a longer route stops this turn: go.
  if (plan && (k === plan.k || (plan.go && k === key(...plan.path[plan.go - 1])))) {
    if (!plan.go) return;
    const path = plan.path.slice(0, plan.go);
    plan = null;
    act(G.resolveMove(D, s, a, path));
    return;
  }
  const route = who === a ? null : G.routeTo(D, s, a, c, r);
  plan = route && { k, ...route };
  render();
  if (!plan) { if (who !== a) log('No way through to there.'); return; }
  const { path, go, ap, fat, turns } = plan, far = go < path.length;
  if (!go) { log(`About ${turns - 1} more turn${turns > 2 ? 's' : ''} away. ${a.name} can't take the first step this turn.`); return; }
  const th = G.threatsOnPath(D, s, a, path.slice(0, go));
  const warn = th.map(x => `${x.o.name} (${x.kind === 'spearwall' ? 'spearwall, ' : ''}${x.chance}% to hit)`).join(', ');
  log(`${far ? `About ${turns} turns away. This turn: ${go} hex${go > 1 ? 'es' : ''} for` : 'Move costs'} ${ap} AP and ${fat} fatigue.${th.length ? ` ⚠ ${th.length === 1 ? 'An attack' : th.length + ' attacks'} of opportunity: ${warn}.` : ''} Tap again to march.`);
}

function showResult() {
  const m = Math.floor(s.elapsed / 60), sec = String(s.elapsed % 60).padStart(2, '0');
  const lost = s.units.filter(u => u.side === 'player' && !u.alive && !u.fled).map(u => u.name);
  const ran = s.units.filter(u => u.side === 'player' && u.fled).map(u => u.name);
  const foesFled = s.units.filter(u => u.side === 'enemy' && u.fled).length;
  // A campaign battle settles once: XP, level-ups, injuries and loot go into the saved campaign.
  let rep = null;
  if (s.mode === 'campaign' && camp) {
    if (s.campBattle === camp.battle) {
      K.settle(D, camp, s);
      if (s.party != null && camp.world) { const note = J.afterBattle(D, camp, s); W.afterBattle(D, camp.world, s.party, s); if (note) { camp.last.job = note; wMsg = note; } }
      saveCamp();
    }
    rep = camp.last;
  }
  const fledField = s.result !== 'win' && s.retreat === 'player', rounds = `${s.round} round${s.round === 1 ? '' : 's'}`;
  $('resultTitle').textContent = fledField ? 'Fled' : s.result === 'win' ? 'Victory' : 'Defeat';
  $('resultText').textContent = (fledField ? `You break off after ${rounds}.` :
    `${s.result === 'win' ? `The ${B.bandNoun(D, s.band)} is broken` : `${companyName()} are driven off`} in ${rounds}, ${m}:${sec}.`) +
    (foesFled && !fledField ? ` ${foesFled} ${foesFled > 1 ? B.bandOf(D, s.band).many : B.bandOf(D, s.band).one} fled.` : '') +
    (ran.length ? ` ${fledField ? 'Escaped' : 'Fled'}: ${ran.join(', ')}.` : '') +
    (lost.length ? ` ${rep?.lost.length ? 'Left on the field' : 'Fallen'}: ${lost.join(', ')}.` : s.result === 'win' ? ' None of yours fell.' : '');
  $('resultReport').innerHTML = rep ? reportHtml(rep) : '';
  $('result').classList.toggle('wide', !!rep);
  $('again').textContent = rep ? (onMap() ? 'To the map' : 'To camp') : 'New match';
  $('toMap').hidden = !!rep || !onMap();
  syncLevelBtns();
  headerBtns();
  saveMatch();
  $('result').hidden = false;
  ($('resultLevel').hidden ? $('again') : $('resultLevel')).focus({ preventScroll: true });
}

function reportHtml(rep) {
  const heroes = rep.heroes.map(h => `<li><b>${esc(h.name)}</b>` + (h.lost ? '<span class="inj">Lost for good</span>' : h.escaped ? '<span>Escaped, no XP</span>' : `<span>+${h.xp} XP</span>`) +
    (h.kills ? `<span>${h.kills} kill${h.kills > 1 ? 's' : ''}</span>` : '') +
    (h.levelUps && !h.lost ? `<span class="up">Level up!</span>` : '') +
    (h.injury ? `<span class="inj">${esc(h.injury)}</span>` : h.fell && !h.lost ? '<span>Fell, no lasting injury</span>' : '') +
    (h.healed.length ? `<span class="heal">${esc(h.healed.join(', '))} healed</span>` : '') + '</li>').join('');
  const loot = rep.won ? `<p class="loot">${rep.gold ? `<b>Pay:</b> ${rep.gold} gold. ` : ''}${rep.loot.length ? '<b>Loot:</b> ' + rep.loot.map(k => esc(K.itemName(D, k))).join(', ') : 'No usable gear dropped this time.'}</p>` : '';
  const promo = rep.promoted?.length ? `<p class="loot">From the bench into the squad: ${esc(rep.promoted.join(', '))}.</p>` : '';
  const over = rep.over ? `<p class="loot inj">Dunmarrow's Best are no more. The campaign is over.</p>` : '';
  const job = rep.job ? `<p class="loot"><b>Contract:</b> ${esc(rep.job)}</p>` : '';
  return `<ul class="report">${heroes}</ul>${loot}${job}${promo}${over}`;
}

// ---------- campaign camp ----------
const campBattleLive = () => s?.mode === 'campaign' && !s.result && camp && s.campBattle === camp.battle;
function headerBtns() {
  if (!$('newMatch')) return;
  armed = false;
  $('campBtn').textContent = onMap() ? 'Map' : 'Camp';
  const live = campBattleLive();
  $('newMatch').innerHTML = live ? (s.retreat ? 'Fleeing' : 'Flee') : '<span class="lbl">New match</span><span class="sh">New</span>';
  $('newMatch').disabled = !!(live && s.retreat);
}

function itemLabel(k) {
  const w = D.weapons[k], a = D.armour.pieces[k];
  if (w) return w.damage ? `${w.name} (${w.damage[0]}–${w.damage[1]})` : w.name;
  if (a) return a.slot === 'head' ? `${a.name} (${a.class} helmet, ${a.head})` : `${a.name} (${a.class}, ${a.body})`;
  return k;
}

function heroCard(h, locked) {
  const t = K.heroTemplate(D, camp, h), ar = D.armour.pieces[t.armour], hl = t.helmet ? D.armour.pieces[t.helmet] : null, tr = { traits: t.traits || [] };
  const cell = t.cell || 48, wt = (ar.weight || 0) + (hl?.weight || 0);
  const prev = D.campaign.levels[h.level - 1] ?? 0, next = K.nextLevelXp(D, h.level);
  const pct = next ? Math.round((h.xp - prev) / (next - prev) * 100) : 100;
  const hurt = new Set(h.injuries.flatMap(i => Object.keys(D.campaign.injuries[i.id].mods)));
  const st = (label, v, keys) => `<span${keys.some(k => hurt.has(k)) ? ' class="low"' : ''}>${label} <b>${v}</b></span>`;
  const stats = [
    st('HP', Math.round(t.hp * (1 + G.trait(D, tr, 'hpPct') / 100)), ['hp']), st('Melee', t.melee + G.trait(D, tr, 'melee'), ['melee']), st('Ranged', t.ranged + G.trait(D, tr, 'ranged'), ['ranged']),
    st('Melee def', t.meleeDef + G.trait(D, tr, 'meleeDef'), ['meleeDef']), st('Ranged def', t.rangedDef + G.trait(D, tr, 'rangedDef'), ['rangedDef']),
    st('Initiative', t.initiative + G.trait(D, tr, 'initiative') - wt, ['initiative']), st('Max fatigue', t.maxFatigue + G.trait(D, tr, 'maxFatigue') - wt, ['maxFatigue']),
    st('Resolve', t.resolve + G.trait(D, tr, 'resolve'), ['resolve']), st('Armour', `${hl?.head || 0}/${ar.body}`, [])
  ].join('');
  const inj = h.injuries.map(i => { const x = D.campaign.injuries[i.id]; return `<li class="inj">${esc(x.name)}: ${esc(x.text)}, ${i.battles} more battle${i.battles > 1 ? 's' : ''}</li>`; }).join('');
  const boost = h.pending.length ? `<button type="button" class="lvlBtn" data-level="${h.id}">${LVL_ARROW}Level up ${esc(t.name)}</button>` : '';
  // Starting traits, then perks; a perk that doesn't fit the current gear is shown faded.
  const chips = [...(K.baseOf(D, h).traits || []).map(id => [id, false]), ...h.perks.map(id => [id, true])]
    .map(([id, perk]) => { const d = D.traits[id], off = perk && !K.perkFits(D, h, id); return `<span class="trait${perk ? ' perk' : ''}${off ? ' off' : ''}" title="${esc(d.text)}${off ? ' (not with this gear)' : ''}">${esc(d.name)}</span>`; }).join('');
  return `<article class="hero${h.pending.length ? ' levelling' : ''}">
    <div class="top">${t.sprite ? `<svg class="pt" viewBox="0 0 ${cell} ${cell}" aria-hidden="true"><image href="${esc(t.sprite)}" width="${cell * 8}" height="${cell}"${t.standIn ? ' class="standin"' : ''}/></svg>` : ''}
      <div><h3>${esc(t.name)}</h3><p class="lv">Level ${h.level}${h.base ? ` ${esc(h.base.background.toLowerCase())}` : ''} · ${h.kills} kill${h.kills === 1 ? '' : 's'} · ${h.battles} battle${h.battles === 1 ? '' : 's'}${onMap() ? ` · ${K.wageOf(D, h)}g a day` : ''}</p>
      <div class="xp" title="${h.xp} XP"><i style="width:${pct}%"></i></div><p class="xpn">${next ? `${h.xp} / ${next} XP` : `${h.xp} XP, top level`}</p></div></div>
    ${boost}<p class="cstats">${stats}</p>
    <p class="traits">${chips}</p>
    ${inj ? `<ul class="injs">${inj}</ul>` : ''}
    <button type="button" class="gearBtn" data-inv="${h.id}" aria-label="Inventory for ${esc(t.name)}"><span class="mslots">${SLOTS.map(([slot, label]) => { const k = h.gear[slot]; return `<span class="mslot" title="${label}: ${k ? esc(K.itemName(D, k)) : 'empty'}">${k ? itemIcon(k) : ''}</span>`; }).join('')}</span><span>Inventory</span></button>
    <p class="anote">${hl ? esc(hl.name) + ', ' : ''}${esc(ar.name.toLowerCase())}: weight ${wt}. ${esc(D.armour.classes[ar.class].text)}</p>
    ${h.bench
      ? `<button type="button" class="benchBtn" data-bench="${h.id}" data-to="squad"${locked || K.squadFull(D, camp) ? ' disabled' : ''}>${K.squadFull(D, camp) ? 'Squad is full' : 'Bring into the squad'}</button>`
      : `<button type="button" class="benchBtn" data-bench="${h.id}" data-to="bench"${locked ? ' disabled' : ''}>Move to the bench</button>`}
  </article>`;
}

// ---------- level up: one screen, one pick at a time ----------
// Gold "Level up" buttons on the result, the map and the company screen open it. It walks through every waiting pick.
const LVL_ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5L14.5 8H10.5V14.5H5.5V8H1.5Z" fill="currentColor"/></svg>';
let lvl = null; // { hero, total, at }: total = this hero's picks when their screen opened, at = when the choices were drawn
const levellers = () => camp ? [...K.active(camp), ...K.benched(camp)].filter(h => h.pending.length) : [];
function levelLabel() {
  const l = levellers();
  return !l.length ? '' : l.length === 1 ? `Level up ${K.heroTemplate(D, camp, l[0]).name}` : `Level up ${l.length} heroes`;
}
function syncLevelBtns() {
  const text = levelLabel();
  for (const id of ['wLevel', 'resultLevel']) {
    $(id).hidden = !text || (id === 'resultLevel' && s?.mode !== 'campaign');
    $(id).innerHTML = LVL_ARROW + esc(text);
  }
}
function openLevel(heroId) {
  const h = levellers().find(x => x.id === heroId) || levellers()[0];
  if (!h) return;
  lvl = { hero: h.id, total: h.pending.length };
  drawLevel();
}
function closeLevel() {
  $('level').hidden = true; lvl = null;
  syncLevelBtns();
  if (!$('camp').hidden) { drawCamp(); $('campFight').focus({ preventScroll: true }); }
  else if (!$('result').hidden) $('again').focus({ preventScroll: true });
  else if (!$('world').hidden) $('wCompany').focus({ preventScroll: true });
}
function drawLevel() {
  const h = camp.roster.find(x => x.id === lvl.hero), p = h.pending[0], t = K.heroTemplate(D, camp, h);
  // The same numbers as the hero's card: gear weight counts, a shield's defence doesn't.
  const stat = (x, k) => gearStats(x, { ...x.gear, offHand: null })[k];
  const option = id => {
    if (p.kind === 'perk') return [D.traits[id].name, esc(D.traits[id].text)];
    const b = D.campaign.boosts[id], after = { ...h, boosts: { ...h.boosts, [b.stat]: (h.boosts[b.stat] || 0) + b.value } };
    return [b.name, `${stat(h, b.stat)} → <b>${stat(after, b.stat)}</b>`];
  };
  $('levelWho').innerHTML = `${spriteSvg(t, 'pt')}<div><h2 id="levelTitle">${esc(t.name)} levels up!</h2><p>Level ${h.level}${lvl.total > 1 ? ` · pick ${lvl.total - h.pending.length + 1} of ${lvl.total}` : ''}</p></div>`;
  $('levelAsk').textContent = p.kind === 'perk' ? 'Choose a perk' : 'Choose a stat to raise';
  $('levelPicks').innerHTML = p.ids.map(id => { const [name, text] = option(id); return `<button type="button" data-kind="${p.kind}" data-pick="${id}"><b>${esc(name)}</b><span>${text}</span></button>`; }).join('');
  lvl.at = performance.now();
  $('level').hidden = false; $('level').scrollTop = 0;
  $('levelTitle').tabIndex = -1; $('levelTitle').focus({ preventScroll: true });
}
$('levelPicks').onclick = e => {
  const b = e.target.closest('button[data-pick]');
  // Picks are final, and the next choices land under the same finger: ignore the second half of a double tap.
  if (!b || !lvl || performance.now() - lvl.at < 400) return;
  K.choose(D, camp, lvl.hero, b.dataset.kind, b.dataset.pick);
  saveCamp();
  if (camp.roster.find(x => x.id === lvl.hero).pending.length) drawLevel();
  else if (levellers().length) openLevel();
  else closeLevel();
};
$('levelLater').onclick = closeLevel;
$('wLevel').onclick = $('resultLevel').onclick = () => openLevel();

// ---------- inventory: Battle Brothers style paper doll, stats and stash ----------
// Slots: helmet on top; main hand, body armour and off hand below. Items are drawn as small SVG icons.
const SLOTS = [['helmet', 'Helmet'], ['weapon', 'Main hand'], ['armour', 'Body armour'], ['offHand', 'Off hand']];
const ARM_COLOUR = { light: '#b48a5a', medium: '#9aa4ae', heavy: '#d4d9e0' };
const TUNIC = 'M-2.4 -6.2Q0 -4.8 2.4 -6.2L6.5 -4L5.2 -0.5L3.8 -1.2V6H-3.8V-1.2L-5.2 -0.5L-6.5 -4Z';
const CUIRASS = 'M-4.8 -5.5L-2 -6.2Q0 -4.6 2 -6.2L4.8 -5.5L5.2 -1Q4.6 4 4 6H-4Q-4.6 4 -5.2 -1Z';
const DOME = 'M-5 1Q-5 -6 0 -6Q5 -6 5 1Z';
const HOOD = 'M0 -6.5Q6 -6.5 6 1L5 6.5H2.6Q3 1.2 0 0.8Q-3 1.2 -2.6 6.5H-5L-6 1Q-6 -6.5 0 -6.5Z';
const LN = 'fill="none" stroke="#0007" stroke-width=".7"';
const ARMOUR_ICON = {
  cap: c => `<path d="M-5.5 1Q-5.5 -5.5 0 -5.5Q5.5 -5.5 5.5 1Z" fill="${c}"/><path d="M-6.2 0.8H6.2V2.8H-6.2Z" fill="${c}" stroke="#0007" stroke-width=".6"/>`,
  hood: c => `<path d="${HOOD}" fill="${c}"/><ellipse cx="0" cy="2" rx="2.4" ry="3" fill="#000a"/>`,
  coif: c => `<path d="${HOOD}" fill="${c}"/><ellipse cx="0" cy="2" rx="2.4" ry="3" fill="#000a"/><path d="M-4.4 -3H4.4M-5.4 0H-2.8M2.8 0H5.4M-5.2 3.4H-2.8M2.8 3.4H5.2" ${LN}/>`,
  nasal: c => `<path d="${DOME}" fill="${c}"/><path d="M-5.3 0H5.3V2H-5.3Z" fill="${c}" stroke="#0007" stroke-width=".6"/><path d="M-0.8 1.5H0.8V6H-0.8Z" fill="${c}" stroke="#0007" stroke-width=".5"/>`,
  crested: c => `<path d="M-0.6 -5.6Q1 -9 6.5 -7.2Q3 -6.6 1.6 -4.8Z" fill="#c0392b"/>${ARMOUR_ICON.nasal(c)}`,
  kettle: c => `<path d="M-3.8 0.5Q-3.8 -5.5 0 -5.5Q3.8 -5.5 3.8 0.5Z" fill="${c}"/><path d="M-6.8 0Q0 3 6.8 0L6 2Q0 4.6 -6 2Z" fill="${c}" stroke="#0007" stroke-width=".6"/>`,
  greathelm: c => `<path d="M-5 -4.6Q-5 -6.6 0 -6.6Q5 -6.6 5 -4.6V4.8Q5 6.6 0 6.6Q-5 6.6 -5 4.8Z" fill="${c}"/><path d="M-3.9 -1.4H3.9V0.2H-3.9Z" fill="#111"/><path d="M0 -6.4V-1.4M-1.6 2.2V4.6M0 2.2V4.6M1.6 2.2V4.6" ${LN}/>`,
  robe: c => `<path d="M-2.4 -6.2Q0 -4.8 2.4 -6.2L6.5 -4L5.2 -0.5L3.6 -1.4L5 6.4H-5L-3.6 -1.4L-5.2 -0.5L-6.5 -4Z" fill="${c}"/><path d="M-3.4 0.6H3.4" stroke="#d9a521" stroke-width="1"/>`,
  jerkin: c => `<path d="M-2 -6.2L0 -4.4L2 -6.2L5 -4.8V5.8H-5V-4.8Z" fill="${c}"/><path d="M0 -4.4V5.8" ${LN}/><g fill="#0006"><circle cx="-2.6" cy="-1" r=".55"/><circle cx="2.6" cy="-1" r=".55"/><circle cx="-2.6" cy="2.4" r=".55"/><circle cx="2.6" cy="2.4" r=".55"/></g>`,
  padded: c => `<path d="${TUNIC}" fill="${c}"/><path d="M-3.8 -2.2H3.8M-3.8 0.6H3.8M-3.8 3.4H3.8M0 -4.6V6" ${LN}/>`,
  mail: c => `<path d="${TUNIC}" fill="${c}"/><path d="M-3.4 -3H3.4M-3.6 -0.6H3.6M-3.6 1.8H3.6M-3.6 4.2H3.6" stroke="#0007" stroke-width="1" stroke-dasharray=".8 .8"/>`,
  lamellar: c => `<path d="${TUNIC}" fill="${c}"/><path d="M-3.8 -2.4H3.8M-3.8 0.4H3.8M-3.8 3.2H3.8" ${LN}/><path d="M-2.2 -2.4V6M0 -2.4V6M2.2 -2.4V6" stroke="#0005" stroke-width=".5"/>`,
  plate: c => `<circle cx="-4.6" cy="-4.4" r="2.2" fill="${c}" stroke="#0007" stroke-width=".5"/><circle cx="4.6" cy="-4.4" r="2.2" fill="${c}" stroke="#0007" stroke-width=".5"/><path d="${CUIRASS}" fill="${c}" stroke="#0007" stroke-width=".5"/><path d="M0 -4.8V5.6M-3.4 2.6Q0 3.8 3.4 2.6" ${LN}/>`,
  scale: c => `<path d="${CUIRASS}" fill="${c}"/><path d="M-4 -2.6Q-3 -1.4 -2 -2.6Q-1 -1.4 0 -2.6Q1 -1.4 2 -2.6Q3 -1.4 4 -2.6M-4 0.4Q-3 1.6 -2 0.4Q-1 1.6 0 0.4Q1 1.6 2 0.4Q3 1.6 4 0.4M-3.6 3.4Q-2.6 4.6 -1.6 3.4Q-0.6 4.6 0.4 3.4Q1.4 4.6 2.4 3.4Q3.2 4.4 3.8 3.6" ${LN}/>`
};
// Painted icons (assets/items, "img" in the data) where they exist; the drawn SVG placeholders otherwise.
function itemIcon(k, cls = '') {
  const w = D.weapons[k], a = D.armour.pieces[k], img = (w || a)?.img;
  if (img) return `<img class="ico${cls ? ' ' + cls : ''}" src="${esc(img)}" alt="" draggable="false">`;
  const g = w ? (w.offHand ? `<g transform="scale(1.15)">${SHIELD_ICON}</g>` : ICON[k] || '')
    : a ? (ARMOUR_ICON[a.icon] || ARMOUR_ICON.padded)(a.tint || ARM_COLOUR[a.class] || '#aaa') : '';
  return `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="-8 -8 16 16" aria-hidden="true">${g}</svg>`;
}
const slotOf = k => { const a = D.armour.pieces[k]; return a ? (a.slot === 'head' ? 'helmet' : 'armour') : D.weapons[k]?.offHand ? 'offHand' : 'weapon'; };
// Gear after putting an item in a slot: a two-handed weapon frees the off hand.
const withItem = (h, slot, k) => ({ ...h.gear, [slot]: k, ...(slot === 'weapon' && k && D.weapons[k].hands === 2 ? { offHand: null } : {}) });
function canEquip(h, k) {
  const slot = slotOf(k);
  if (K.slotOptions(D, camp, h, slot).includes(k)) return { ok: true, slot };
  if (D.weapons[K.baseOf(D, h).weapon]?.natural) return { ok: false, slot, why: "Beasts can't use gear" };
  if (D.weapons[k]?.magic && !K.baseOf(D, h).caster) return { ok: false, slot, why: 'Needs a spellcaster' };
  if (slot === 'offHand') return { ok: false, slot, why: 'Main hand is two-handed' };
  return { ok: false, slot, why: "Can't use this" };
}
// The numbers that gear changes, for the stats column and the compare arrows.
function gearStats(h, gear) {
  const t = { ...K.heroTemplate(D, camp, h), ...gear }, tr = { traits: t.traits || [] }, T = k => G.trait(D, tr, k);
  const ar = D.armour.pieces[t.armour], hl = t.helmet ? D.armour.pieces[t.helmet] : null, off = t.offHand ? D.weapons[t.offHand] : null;
  const wt = (ar?.weight || 0) + (hl?.weight || 0);
  return {
    head: hl ? hl.head : 0, body: ar?.body || 0, hp: Math.round(t.hp * (1 + T('hpPct') / 100)),
    maxFatigue: t.maxFatigue + T('maxFatigue') - wt, initiative: t.initiative + T('initiative') - wt,
    melee: t.melee + T('melee'), ranged: t.ranged + T('ranged'),
    meleeDef: t.meleeDef + T('meleeDef') + (off?.meleeDefence || 0), rangedDef: t.rangedDef + T('rangedDef') + (off?.rangedDefence || 0),
    resolve: t.resolve + T('resolve'), weight: wt, cls: ar?.class
  };
}
const STAT_ROWS = [['head', 'Head armour'], ['body', 'Body armour'], ['hp', 'Hit points'], ['maxFatigue', 'Max fatigue'], ['initiative', 'Initiative'],
  ['melee', 'Melee skill'], ['ranged', 'Ranged skill'], ['meleeDef', 'Melee defence'], ['rangedDef', 'Ranged defence'], ['resolve', 'Resolve'], ['weight', 'Weight']];

let inv = null; // { hero, pick: { stash: index } | { slot } | null }
function spriteSvg(t, cls = '') {
  const c = t.cell || 48;
  return `<svg class="${cls}" viewBox="0 0 ${c} ${c}" aria-hidden="true">${t.sprite ? `<image href="${esc(t.sprite)}" width="${c * 8}" height="${c}"${t.standIn ? ' class="standin"' : ''}/>` : ''}</svg>`;
}
function openInv(heroId) {
  if (!camp) return;
  inv = { hero: heroId || K.active(camp)[0]?.id || K.living(camp)[0]?.id, pick: null };
  drawInv();
  $('inv').hidden = false; $('inv').scrollTop = 0;
  $('invClose').focus({ preventScroll: true });
}
function closeInv() { $('inv').hidden = true; inv = null; if (!$('camp').hidden) drawCamp(); }
function itemCard(h, k, pick, live) {
  const w = D.weapons[k], a = D.armour.pieces[k], slot = slotOf(k), worth = K.sellPrice(D, k);
  const kind = a ? `${a.slot === 'head' ? 'Helmet' : 'Body armour'}, ${D.armour.classes[a.class].name.toLowerCase()}`
    : w.offHand ? 'Shield, off hand' : `${w.hands === 2 ? 'Two-handed' : 'One-handed'} ${w.magic ? 'magic' : w.ranged ? 'ranged weapon' : 'weapon'}`;
  const lines = [];
  if (w?.damage) lines.push(`Damage <b>${w.damage[0]}–${w.damage[1]}</b>`, `<b>${Math.round(w.armourDamage * 100)}%</b> against armour`, `<b>${Math.round(w.pierce * 100)}%</b> ignores armour`, w.range > 1 ? `Range <b>${w.range}</b>` : '');
  if (w?.offHand) lines.push(`Melee defence <b>+${w.meleeDefence}</b>`, `Ranged defence <b>+${w.rangedDefence}</b>`);
  if (a) lines.push(a.slot === 'head' ? `Head armour <b>${a.head}</b>` : `Body armour <b>${a.body}</b>`, `Weight <b>${a.weight}</b>${a.weight ? `: −${a.weight} Max fatigue and Initiative` : ''}`);
  if (a?.slot === 'body') lines.push(esc(D.armour.classes[a.class].text));
  const skills = w?.skills?.length ? `<ul class="iskills">${w.skills.map(s => `<li><b>${esc(s.name)}</b> ${s.ap} AP: ${esc(s.text)}</li>`).join('')}</ul>` : '';
  let acts = '';
  if (pick.stash !== undefined) {
    const c = canEquip(h, k), worn = h.gear[slot], frees = slot === 'weapon' && w?.hands === 2 && h.gear.offHand;
    const note = c.ok && (worn || frees) ? `<p class="ihint">${worn ? `Replaces ${esc(K.itemName(D, worn))}` : ''}${worn && frees ? ', and the' : frees ? 'The' : ''}${frees ? ` ${esc(K.itemName(D, h.gear.offHand)).toLowerCase()} goes to the stash` : ''}.</p>` : '';
    acts = `${note}<div class="iacts"><button type="button" class="primary" data-iact="equip"${live || !c.ok ? ' disabled' : ''}>${live ? 'After the battle' : c.ok ? 'Equip' : esc(c.why)}</button>
      <button type="button" data-iact="sell"${live || !canTrade() ? ' disabled' : ''}>${canTrade() ? `Sell ${worth}g` : 'Sell in a town'}</button></div>`;
  } else {
    acts = slot === 'helmet' || slot === 'offHand'
      ? `<div class="iacts"><button type="button" data-iact="off"${live ? ' disabled' : ''}>${live ? 'After the battle' : 'Take off'}</button></div>`
      : `<p class="ihint">Pick ${slot === 'weapon' ? 'a weapon' : 'body armour'} in the stash to swap it.</p>`;
  }
  return `<div class="ihead2">${itemIcon(k, 'big')}<div><h4>${esc(K.itemName(D, k))}</h4><p>${kind} · worth ${worth}g${pick.slot ? ' · worn' : ''}</p></div></div>
    <p class="ilines">${lines.filter(Boolean).map(x => `<span>${x}</span>`).join('')}</p>${skills}${acts}`;
}
function drawInv() {
  const live = campBattleLive(), list = [...K.active(camp), ...K.benched(camp)];
  const h = list.find(x => x.id === inv.hero) || list[0];
  if (!h) { closeInv(); return; }
  inv.hero = h.id;
  const t = K.heroTemplate(D, camp, h), pick = inv.pick;
  const pickKey = pick?.stash !== undefined ? camp.stash[pick.stash] : pick?.slot ? h.gear[pick.slot] : null;
  const pickSlot = pick?.slot || (pickKey ? slotOf(pickKey) : null);
  const preview = pick?.stash !== undefined && pickKey && canEquip(h, pickKey).ok ? withItem(h, pickSlot, pickKey) : null;
  const now = gearStats(h, h.gear), next = preview ? gearStats(h, preview) : null;
  $('invHeroes').innerHTML = list.map(x => {
    const b = K.heroTemplate(D, camp, x);
    return `<button type="button" role="tab" aria-selected="${x === h}" class="ihero${x.bench ? ' bench' : ''}" data-ihero="${x.id}">${spriteSvg(b)}<span>${esc(b.name.split(' ')[0])}</span></button>`;
  }).join('');
  $('invWho').innerHTML = `<h3>${esc(t.name)}</h3><p>Level ${h.level}${h.base ? ' ' + esc(h.base.background.toLowerCase()) : ''} · ${h.bench ? 'on the bench' : 'in the squad'}${live ? ' · gear is locked until the battle ends' : ''}</p>`;
  const slotBtn = ([slot, label]) => {
    const k = h.gear[slot], twoH = slot === 'offHand' && D.weapons[h.gear.weapon]?.hands === 2;
    const cls = `islot s-${slot}${pick?.slot === slot ? ' on' : ''}${preview && pickSlot === slot ? ' target' : ''}`;
    const body = k ? itemIcon(k) : twoH ? `<span class="ghost">${itemIcon(h.gear.weapon)}</span>` : `<span class="empty">${label}</span>`;
    return `<button type="button" class="${cls}" data-islot="${slot}" aria-label="${label}: ${k ? esc(K.itemName(D, k)) : twoH ? 'both hands on the weapon' : 'empty'}">${body}<small>${k ? esc(K.itemName(D, k)) : twoH ? 'Two-handed' : label}</small></button>`;
  };
  $('invDoll').innerHTML = `<div class="ifig">${spriteSvg(t, 'pt')}</div>${SLOTS.map(slotBtn).join('')}
    <div class="iweight"><b>${esc(D.armour.classes[now.cls]?.name || '')} armour</b><span>Weight ${now.weight}${next && next.weight !== now.weight ? ` → ${next.weight}` : ''}</span></div>`;
  $('invStats').innerHTML = STAT_ROWS.map(([k, label]) => {
    const v = now[k], d = next ? next[k] - v : 0, good = k === 'weight' ? d < 0 : d > 0;
    return `<div><dt>${label}</dt><dd>${v}${d ? `<em class="${good ? 'dup' : 'ddown'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</em>` : ''}</dd></div>`;
  }).join('');
  // Stash: weapons, shields, helmets, then body armour. Picking a slot outlines what fits it.
  const order = { weapon: 0, offHand: 1, helmet: 2, armour: 3 };
  const idx = camp.stash.map((k, i) => i).sort((a, b) => order[slotOf(camp.stash[a])] - order[slotOf(camp.stash[b])] || K.itemName(D, camp.stash[a]).localeCompare(K.itemName(D, camp.stash[b])));
  const tiles = idx.map(i => {
    const k = camp.stash[i], c = canEquip(h, k), fit = pick?.slot && c.ok && c.slot === pick.slot;
    return `<button type="button" class="itile${pick?.stash === i ? ' on' : ''}${c.ok ? '' : ' no'}${fit ? ' fit' : ''}" data-istash="${i}" title="${esc(itemLabel(k))}" aria-label="${esc(itemLabel(k))}">${itemIcon(k)}</button>`;
  });
  const blanks = Math.max(0, 18 - tiles.length);
  $('invStash').innerHTML = tiles.join('') + '<span class="itile blank"></span>'.repeat(blanks);
  $('invCount').textContent = `${camp.stash.length} item${camp.stash.length === 1 ? '' : 's'} · ${camp.gold ?? 0} gold`;
  $('invCard').innerHTML = pickKey ? itemCard(h, pickKey, pick, live)
    : pick?.slot ? `<p class="ihint">Nothing worn here. What fits is outlined in green in the stash.</p>`
    : `<p class="ihint">Tap an item in the stash to compare it with what ${esc(t.name.split(' ')[0])} wears, then equip it. Tap a slot to see the item worn there.</p>`;
}
$('inv').addEventListener('click', e => {
  if (e.target.id === 'inv') { closeInv(); return; }
  const hb = e.target.closest('[data-ihero]'), sl = e.target.closest('[data-islot]'), st = e.target.closest('[data-istash]'), act = e.target.closest('[data-iact]');
  if (hb) { inv.hero = hb.dataset.ihero; inv.pick = null; }
  else if (sl) { const k = sl.dataset.islot; inv.pick = inv.pick?.slot === k ? null : { slot: k }; }
  else if (st) { const i = +st.dataset.istash; inv.pick = inv.pick?.stash === i ? null : { stash: i }; }
  else if (act && !campBattleLive()) {
    const h = camp.roster.find(x => x.id === inv.hero), a = act.dataset.iact;
    if (a === 'equip') { const k = camp.stash[inv.pick.stash], slot = slotOf(k); K.equip(D, camp, h.id, slot, k); inv.pick = { slot }; }
    else if (a === 'sell' && canTrade()) { K.sell(D, camp, camp.stash[inv.pick.stash]); inv.pick = null; }
    else if (a === 'off') { K.equip(D, camp, h.id, inv.pick.slot, null); inv.pick = null; }
    saveCamp();
  } else return;
  drawInv();
});
$('invClose').onclick = closeInv;

const campaignIntro = () => `<ul class="intro">
      <li><b>XP, perks and levels.</b> Kills and wins earn XP. Each level you pick a perk, like Evasive or Shield Expert, and a stat boost.</li>
      <li><b>Hold the field or lose them.</b> Win, and a hero who fell survives, half the time with an injury for the next two battles. Flee or lose, and whoever fell is left on the field for good.</li>
      <li><b>Gold and recruits.</b> Wins pay gold, more for bigger fights, and spare loot sells. Hire recruits in camp: up to ${D.campaign.gold.rosterMax} in the roster, and you pick ${D.campaign.gold.squadMax} for each battle. The rest wait on the bench, where injuries heal.</li>
      <li><b>Flee.</b> In battle, Flee sends everyone still standing running for the edge. The enemy keeps attacking, and nobody earns XP.</li>
      <li><b>Loot.</b> Wins drop the weapons, shields and armour of fallen enemies. Equip them here between battles.</li>
      <li><b>World map.</b> Travel the land around Dunmarrow. Hobgoblins, sellswords, wolves and beasts roam from their lairs, and you see a party's size before you meet it. Strong parties hunt you, weak ones keep away, and new ones grow with your company. Walk into a party to attack it. Towns are safe: hire, sell, buy food and rest there. The only way over the river is the bridge at Dunmarrow.</li>
      <li><b>Wages, food and contracts.</b> Every day costs wages and a ration per hero. Battles pay a little; town contracts (bounties and wagon escorts) pay the bills.</li></ul>`;
let draft = null; // the new-game company on offer until the campaign starts

function drawCamp() {
  const live = campBattleLive();
  $('campAbandon').hidden = !camp; $('campClose').hidden = false;
  $('campAbandon').textContent = 'Abandon campaign';
  $('campTitle').textContent = 'Camp';
  if (!camp) { drawDraft(); return; }
  const fallen = camp.roster.filter(h => h.dead).map(h => `<li>${esc(K.heroTemplate(D, camp, h).name)}, level ${h.level}, ${h.kills} kill${h.kills === 1 ? '' : 's'}: left on the field in battle ${h.diedIn}</li>`).join('');
  const memorial = fallen ? `<section class="stash fallen"><h3>Fallen</h3><ul>${fallen}</ul></section>` : '';
  if (camp.over) {
    $('campLead').textContent = `Dunmarrow's Best are no more after ${camp.battle} battle${camp.battle === 1 ? '' : 's'}: ${camp.wins} won, ${camp.losses} lost.`;
    $('campBody').innerHTML = memorial;
    $('campFight').textContent = 'Start a new campaign';
    $('campAbandon').hidden = true;
    $('campClose').hidden = !s; // nothing behind the camp but the last battle
    return;
  }
  const town = onMap() ? W.townAt(D, ...camp.world.pos) : null, trade = canTrade();
  if (onMap()) {
    $('campLead').textContent = `${W.clock(camp.world)}, ${town ? 'in ' + town.name : 'on the road'}. Record ${camp.wins} won, ${camp.losses} lost.` +
      (live ? ' Gear changes wait until the battle ends.' : town ? ' You can hire and sell here.' : ' Hiring and selling need a town.');
  } else {
    const o = K.battleOptions(D, camp);
    $('campLead').textContent = `Battle ${camp.battle + 1} ${live ? 'is under way' : 'is next'}: a ${B.bandNoun(D, o.band)}, ${o.enemies.length} strong (${B.lineupSummary(D, o.band, o.enemies)}${rankNote(o.level)}). Record ${camp.wins} won, ${camp.losses} lost.` + (live ? ' Gear changes wait until it ends.' : '');
  }
  const stash = camp.stash.length
    ? camp.stash.map(k => `<li>${itemIcon(k)}${esc(itemLabel(k))}<button type="button" class="sell" data-sell="${k}"${live || !trade ? ' disabled' : ''}>${trade ? `Sell ${K.sellPrice(D, k)}g` : 'Sell in a town'}</button></li>`).join('')
    : '<li class="none">Nothing yet. Wins drop enemy gear.</li>';
  const G$ = D.campaign.gold, sq = K.active(camp), bn = K.benched(camp);
  const levelText = levelLabel();
  $('campBody').innerHTML = `${levelText ? `<button type="button" class="lvlBtn all" data-level="">${LVL_ARROW}${esc(levelText)}</button>` : ''}<p class="gold">Gold: <b>${camp.gold ?? 0}</b>${onMap() ? ` · Wages <b>${K.wagesPerDay(D, camp)}g</b> a day · Food <b>${camp.food}</b> (${K.foodDays(D, camp)} days)` : ''} · Squad ${sq.length} of ${G$.squadMax} · Bench ${bn.length} of ${G$.rosterMax - G$.squadMax} <button type="button" class="invAll" data-inv="">Inventory</button></p>${onMap() && K.troubled(camp) ? `<p class="warn">${camp.unpaid ? `Unpaid for ${camp.unpaid} day${camp.unpaid > 1 ? 's' : ''}` : ''}${camp.unpaid && camp.hungry ? ' and ' : ''}${camp.hungry ? `${camp.unpaid ? 'h' : 'H'}ungry for ${camp.hungry} day${camp.hungry > 1 ? 's' : ''}` : ''}: everyone starts the next battle Wavering. After ${D.campaign.upkeep.desertAfter} days, recruits start to walk out.</p>` : ''}
    <h3 class="rhead">Squad <span>fights the next battle</span></h3>
    <div class="roster">${sq.map(h => heroCard(h, live)).join('') || '<p class="none">Nobody. Bring someone in from the bench.</p>'}</div>
    ${bn.length ? `<h3 class="rhead">Bench <span>rests: injuries heal, no XP</span></h3><div class="roster bench">${bn.map(h => heroCard(h, live)).join('')}</div>` : ''}
    <section class="stash"><h3>Spare gear</h3><ul>${stash}</ul></section>
    ${marketHtml(live)}${memorial}`;
  $('campFight').textContent = live ? 'Back to battle' : !sq.length ? 'Pick a squad first' : (onMap() ? 'Back to the map' : `Fight battle ${camp.battle + 1}`);
  $('campFight').disabled = !live && !sq.length;
}

// Recruits for hire: rolled after every battle. Hiring needs the gold and a free place in the squad.
function marketHtml(live) {
  const full = K.rosterFull(D, camp), list = camp.market || [];
  if (!list.length) return '';
  const cards = list.map(h => {
    const b = h.base;
    const why = live ? 'After the battle' : !canTrade() ? 'Hire in a town' : full ? `Roster is full (${D.campaign.gold.rosterMax})` : camp.gold < b.cost ? `Need ${b.cost - camp.gold} more gold` : '';
    return fighterCard(h, `<button type="button" class="hire" data-hire="${h.id}"${why ? ' disabled' : ''}>${why || `Hire, ${b.cost}g${onMap() ? ` + ${K.wageOf(D, h)}g a day` : ''}`}</button>`);
  }).join('');
  return `<section class="market"><h3>Recruits for hire</h3><div class="recruits">${cards}</div></section>`;
}
// A short card for someone not (yet) in the company: a recruit for hire, or a candidate on the new-game screen.
function fighterCard(h, button) {
  const t = K.heroTemplate(D, camp, h), ar = D.armour.pieces[t.armour], hl = t.helmet ? D.armour.pieces[t.helmet] : null, w = D.weapons[t.weapon];
  const off = t.offHand ? ' + ' + D.weapons[t.offHand].name : '', cell = t.cell || 48;
  const what = h.base ? h.base.background : `${t.race[0].toUpperCase()}${t.race.slice(1)} hero`;
  const gear = w.natural ? `${w.name}, ${ar.name.toLowerCase()}` : `${w.name}${off}, ${hl ? hl.name.toLowerCase() + ', ' : ''}${ar.name.toLowerCase()}`;
  const tr = (t.traits || []).map(id => `<span class="trait" title="${esc(D.traits[id].text)}">${esc(D.traits[id].name)}</span>`).join('');
  return `<article class="recruit${h.base ? '' : ' named'}">
      <svg class="pt" viewBox="0 0 ${cell} ${cell}" aria-hidden="true"><image href="${esc(t.sprite)}" width="${cell * 8}" height="${cell}"${t.standIn ? ' class="standin"' : ''}/></svg>
      <div><h4>${esc(t.name)} <span>${esc(what)}</span></h4>
        <p class="cstats"><span>HP <b>${t.hp}</b></span><span>Melee <b>${t.melee}</b></span>${t.ranged ? `<span>Ranged <b>${t.ranged}</b></span>` : ''}<span>Def <b>${t.meleeDef}/${t.rangedDef}</b></span><span>Init <b>${t.initiative - (ar.weight || 0) - (hl?.weight || 0)}</b></span><span>Resolve <b>${t.resolve}</b></span></p>
        <p class="rgear">${esc(gear)} ${tr}</p></div>
      ${button}
    </article>`;
}
// The new-game screen: a random company of three (recruits.json "start"), with a few swaps for another roll.
function drawDraft() {
  const n = draft.swaps;
  $('campTitle').textContent = 'Choose your company';
  $('campLead').textContent = `Every company starts small. These ${draft.roster.length} answered your call. Swap any of them for someone else: ${n ? `${n} swap${n > 1 ? 's' : ''} left` : 'no swaps left'}. Hire more in town.`;
  $('campBody').innerHTML = `<div class="recruits draft">${draft.roster.map((h, i) => fighterCard(h,
      `<button type="button" class="hire" data-swap="${i}"${n ? '' : ' disabled'}>${n ? 'Swap for someone else' : 'No swaps left'}</button>`)).join('')}</div>
    <p class="gold">You start with <b>${D.campaign.gold.start}</b> gold and ${D.campaign.upkeep.startFood} rations. Wages: <b>${draft.roster.reduce((g, h) => g + K.wageOf(D, h), 0)}g</b> a day for these ${draft.roster.length}.</p>
    <details class="intro"><summary>How the campaign works</summary>${campaignIntro()}</details>`;
  $('campFight').textContent = 'Set out with this company';
  $('campFight').disabled = false;
  $('campClose').hidden = true; $('campAbandon').hidden = true;
}

function openCamp() {
  $('result').hidden = true;
  drawCamp();
  $('camp').hidden = false; $('camp').scrollTop = 0;
  $('campFight').focus({ preventScroll: true });
}
// With a campaign on the map the camp is opened from the map, so closing it goes back there.
function closeCamp() {
  if (!camp) return; // the new-game screen stays until a company sets out
  $('camp').hidden = true;
  if (onMap()) openWorld();
}
$('campBtn').onclick = () => onMap() ? openWorld() : openCamp();
$('campClose').onclick = closeCamp;
$('camp').onclick = e => { if (e.target.id === 'camp') closeCamp(); };
$('campBody').addEventListener('click', e => {
  const ib = e.target.closest('button[data-inv]'), lb = e.target.closest('button[data-level]');
  if (ib) { openInv(ib.dataset.inv); return; }
  if (lb) { openLevel(lb.dataset.level); return; }
  const swap = e.target.closest('button[data-swap]');
  if (swap && draft) { K.swapDraft(D, draft, +swap.dataset.swap); drawCamp(); return; }
  const sell = e.target.closest('button[data-sell]'), hire = e.target.closest('button[data-hire]');
  if (sell && !campBattleLive() && canTrade()) { K.sell(D, camp, sell.dataset.sell); saveCamp(); drawCamp(); return; }
  if (hire && !campBattleLive() && canTrade()) { K.hire(D, camp, hire.dataset.hire); saveCamp(); drawCamp(); return; }
  const bench = e.target.closest('button[data-bench]');
  if (bench && !campBattleLive()) { K.setBench(D, camp, bench.dataset.bench, bench.dataset.to === 'bench'); saveCamp(); drawCamp(); }
});
$('campFight').onclick = () => {
  if (camp?.over) { camp = null; draft = null; home(); return; }
  if (!camp) {
    camp = K.startCampaign(D, Math.random, draft || K.startDraft(D)); draft = null; saveCamp();
    wMsg = 'Your company is ready in Dunmarrow. Enter the town for contracts, recruits and supplies, or tap a hex to see a route, then tap it again to travel.';
    $('camp').hidden = true; headerBtns(); openWorld(); return;
  }
  if (campBattleLive()) { $('camp').hidden = true; return; }
  if (onMap()) { closeCamp(); openWorld(); return; }
  if (!K.active(camp).length) return;
  $('camp').hidden = true;
  busy = false;
  s = G.newMatch(D, randomSeed(), K.battleOptions(D, camp));
  s.campBattle = camp.battle;
  boot();
};
// Ending the campaign (camp footer "Abandon campaign", map header "New game") takes a second tap within 3 s, then
// deletes the save and opens the new-company draft.
function endCampaign() {
  if (s?.mode === 'campaign') { gen++; s = null; store.set(MATCH_KEY, null); }
  camp = null; draft = null; saveCamp();
  $('camp').hidden = true;
  home();
}
const armTwice = (id, label, armedLabel, go) => {
  let armed = false;
  $(id).onclick = () => {
    if (!armed) { armed = true; $(id).textContent = armedLabel; setTimeout(() => { armed = false; $(id).textContent = label; }, 3000); return; }
    armed = false; $(id).textContent = label; go();
  };
};
armTwice('campAbandon', 'Abandon campaign', 'Tap again to delete this campaign', endCampaign);
armTwice('wNew', 'New game', 'Tap again: start over', endCampaign);

// ---------- world map ----------
// The campaign's home screen: Tim's regional map with a hex grid. Tap a hex for the route and travel time, tap again
// to go. Parties appear within sight; walk into one to attack. A hunting party that catches you starts a battle.
const onMap = () => !!(camp && !camp.over && camp.world && D.world);
const canTrade = () => !onMap() || !!W.inTown(D, camp.world);
const BAND_RING = { hobgoblins: '#3d5a80', sellswords: '#8a8378', wolves: '#2b2b2b', beasts: '#7a4f2a' };
let wOpened = false, wPlan = null, wBusy = false, wMsg = '', wPending = null;
const WS = () => D.world.hex;
const wPix = (c, r) => { const [x, y] = toPixel(c, r, WS()), [ox, oy] = D.world.origin || [0, 0]; return [x + ox, y + oy]; };
const WT = 30;   // size of the figures on the map: bigger than a hex, so they read at phone size
const worldCamera = createBattlefieldCamera($('worldMap'), $('worldWrap'), { name: 'Map view', tags: false, maxScale: 2.2,
  label: 'World map of the land around Dunmarrow.', help: 'Pinch or scroll to zoom · drag to pan · tap a hex to travel' });
const wSay = t => { wMsg = t; $('worldLog').textContent = t; };
const partyName = p => `${B.bandNoun(D, p.band)} (${p.lineup.length})`;
const cap = t => t[0].toUpperCase() + t.slice(1);
const partyMix = p => B.lineupSummary(D, p.band, p.lineup.map(id => tpl(id))) + rankNote(p.level);
const hrs = h => h < 24 ? `${h} hour${h === 1 ? '' : 's'}` : `${Math.floor(h / 24)} day${h >= 48 ? 's' : ''}${h % 24 ? ` ${h % 24} h` : ''}`;
// A figure for the map: the first frame (facing south) of a sprite strip.
function wFigure(spr, cell, x, y, h) {
  return `<svg x="${x - h / 2}" y="${y - h + 10}" width="${h}" height="${h}" viewBox="0 0 ${cell} ${cell}" class="wfig"><image href="${esc(spr)}" width="${cell * 8}" height="${cell}"/></svg>`;
}

function openWorld() {
  if (!onMap()) { openCamp(); return; }
  $('result').hidden = true; $('camp').hidden = true; $('town').hidden = true;
  wPlan = null;
  $('world').hidden = false;
  drawWorld();
  const live = campBattleLive();
  wSay(live ? 'A battle is under way. Finish it, or flee, before moving on.' : wMsg || `${W.clock(camp.world)}. Tap a hex to see the route, then tap it again to travel.`);
  // First time: open close enough to tap a hex, on the company. After that the player's own zoom is kept.
  const at = wPix(...camp.world.pos);
  if (wOpened) { worldCamera.resize(); worldCamera.reveal(...at); return; }
  const view = document.querySelector('#worldWrap .bf-view'), Wd = D.world;
  worldCamera.setBounds({ x: 0, y: 0, w: Wd.width, h: Wd.height }, 'world');
  worldCamera.openAt(...at, Math.max(view.clientWidth / Wd.width, view.clientHeight / Wd.height, 0.9));
  wOpened = true;
}
const closeWorld = () => { $('world').hidden = true; };

function drawWorld() {
  const w = camp.world, Wd = D.world, sz = WS(), live = campBattleLive();
  const town = W.townAt(D, ...w.pos);
  $('worldInfo').innerHTML = `${W.clock(w)} · ${esc(town ? town.name : W.terrainName(D, ...w.pos))} · Gold ${camp.gold ?? 0} · Wages ${K.wagesPerDay(D, camp)}g a day · ` +
    `<span${K.foodDays(D, camp) < 2 ? ' class="low"' : ''}>Food ${K.foodDays(D, camp)} day${K.foodDays(D, camp) === 1 ? '' : 's'}</span> · Squad ${K.active(camp).length}` +
    (K.troubled(camp) ? ` · <span class="low">${camp.unpaid ? 'Unpaid' : 'Hungry'}</span>` : '');
  syncLevelBtns();
  $('wTown').hidden = !town; if (town) $('wTown').textContent = `Enter ${town.name}`;
  $('wBattle').hidden = !(live || (s && !s.result)); // a quick battle can be left on the map and picked up again
  $('wWait').disabled = $('wTown').disabled = $('wQuick').disabled = wBusy || live;
  const job = J.active(camp);
  $('worldJob').hidden = !job; $('worldJob').textContent = job ? J.status(D, camp) : '';
  const sight = W.sight(D, w), tk = WT, rt = !live && !wBusy ? W.routes(D, w) : new Map();
  let hexes = '', fog = `M0 0H${Wd.width}V${Wd.height}H0Z`, marks = '', plan = '';
  const M = $('worldMap'), fresh = !$('wHexes');
  for (let c = 0; c < Wd.cols; c++) for (let r = 0; r < Wd.rows; r++) {
    const [x, y] = wPix(c, r), pts = corners(x, y, sz);
    if (distance(c, r, w.pos[0], w.pos[1]) <= sight) fog += `M${pts.replaceAll(' ', 'L')}Z`;
    if (fresh && (W.passable(D, c, r) || W.landmarkAt(D, c, r))) hexes += `<polygon class="wh" data-k="${c},${r}" points="${pts}"/>`;
  }
  for (const l of Wd.lairs) {
    const [x, y] = wPix(l.c, l.r);
    // Lair marks sit at the hex's lower edge, so a party standing on its lair doesn't hide the name.
    marks += `<g class="lair"><circle cx="${x}" cy="${y + 13}" r="9"/><path d="M${x - 5} ${y + 17}L${x} ${y + 8}L${x + 5} ${y + 17}Z"/><text x="${x}" y="${y + sz + 12}">${esc(l.name)}</text></g>`;
  }
  // The contract's goal: the town to reach (escort, or a bounty to collect) gets a gold ring; the bounty's party is
  // always shown, even out of sight, since the town says where it roams.
  const goalTown = job && (job.type === 'escort' ? job.dest : job.state === 'done' ? job.town : null);
  if (goalTown) { const t = Wd.towns.find(x => x.id === goalTown), [x, y] = wPix(t.c, t.r); marks += `<circle class="wgoal" cx="${x}" cy="${y}" r="${tk * 0.95}"/>`; }
  const bounty = job?.type === 'hunt' && job.state === 'active' ? w.parties.find(p => p.id === job.party) : null;
  const shown = W.visibleParties(D, w);
  if (bounty && !shown.includes(bounty)) shown.push(bounty);
  const { field } = K.might(D, camp);
  for (const p of shown) {
    const [x, y] = wPix(p.c, p.r), lead = tpl(p.lineup[0]), mood = W.attitude(D, w, p, field);
    if (p === bounty) marks += `<circle class="wgoal" cx="${x}" cy="${y}" r="${tk * 0.95}"/><text class="wbounty" x="${x}" y="${y - tk - 8}">Bounty</text>`;
    marks += `<g class="party ${mood}"><circle cx="${x}" cy="${y}" r="${tk * 0.78}" fill="${BAND_RING[p.band] || '#333'}"/>` +
      (lead.sprite ? wFigure(lead.sprite, lead.cell || 48, x, y, tk * 1.5) : '') +
      `<g class="cnt"><circle cx="${x + tk * 0.66}" cy="${y - tk * 0.6}" r="10"/><text x="${x + tk * 0.66}" y="${y - tk * 0.6 + 4.5}">${p.lineup.length}</text></g></g>`;
  }
  const lead = K.active(camp)[0] || K.living(camp)[0], hero = lead ? K.baseOf(D, lead) : {}, [px, py] = wPix(...w.pos);
  marks += `<g class="me"><circle cx="${px}" cy="${py}" r="${tk * 0.8}"/>${hero.sprite ? wFigure(hero.sprite, hero.cell || 48, px, py, tk * 1.6) : ''}</g>`;
  if (wPlan && rt.has(wPlan)) {
    const n = rt.get(wPlan), path = [w.pos, ...W.routeTo(rt, n.c, n.r)], [x, y] = wPix(n.c, n.r);
    plan = `<polyline class="wroute" points="${path.map(([c, r]) => wPix(c, r).join(',')).join(' ')}"/><polygon class="wdest" points="${corners(x, y, sz - 2)}"/>
      <rect x="${x - 46}" y="${y - sz - 32}" width="92" height="28" rx="8" class="wtag"/><text class="wtagt" x="${x}" y="${y - sz - 12}">${esc(hrs(n.hours))}</text>`;
  }
  // The picture, hexes and names never change, so they are drawn once; the rest is redrawn every step.
  if (fresh) M.innerHTML = `<image href="${esc(Wd.image)}" width="${Wd.width}" height="${Wd.height}"/><g id="wHexes">${hexes}</g>
    <path id="wFog" class="wfog" pointer-events="none"/><g pointer-events="none">${worldNames()}</g><g id="wPlanG" pointer-events="none"></g><g id="wMarks" pointer-events="none"></g>`;
  $('wFog').setAttribute('d', fog);   // the whole map with the hexes in sight cut out
  $('wPlanG').innerHTML = plan; $('wMarks').innerHTML = marks;
}

// Town and landmark names (the painted map has none), and a bar showing a day's travel by road.
function worldNames() {
  const Wd = D.world, name = (t, cls) => { const [x, y] = wPix(t.c, t.r), [dx, dy, anchor] = t.label || [0, 40]; return `<text class="wname ${cls}" x="${x + dx}" y="${y + dy}" text-anchor="${anchor || 'middle'}">${esc(t.name)}</text>`; };
  const { x, y, w, text } = Wd.scaleBar;
  return Wd.towns.map(t => name(t, t.id === Wd.start ? 'home' : '')).join('') + Wd.landmarks.map(t => name(t, 'mark')).join('') +
    Wd.regions.map(t => `<text class="wregion" x="${t.x}" y="${t.y}">${esc(t.name)}</text>`).join('') +
    `<g class="wscale"><path d="M${x} ${y - 8}V${y}H${x + w}V${y - 8}"/><text x="${x + w / 2}" y="${y - 12}">${esc(text)}</text></g>`;
}

$('worldMap').addEventListener('click', e => {
  const hx = e.target.closest('.wh');
  if (!hx || wBusy || !onMap()) return;
  if (campBattleLive()) { wSay('A battle is under way. Finish it, or flee, before moving on.'); return; }
  const [c, r] = hx.dataset.k.split(',').map(Number), w = camp.world, k = key(c, r);
  const job = J.active(camp), p = W.partyAt(w, c, r), seen = p && (W.sees(D, w, p) || (job?.type === 'hunt' && job.party === p.id)), town = W.townAt(D, c, r), lair = W.lairAt(D, c, r), mark = W.landmarkAt(D, c, r);
  if (mark) { wPlan = null; drawWorld(); wSay(`${mark.name}: ${mark.text}`); return; }
  if (c === w.pos[0] && r === w.pos[1]) { wPlan = null; drawWorld(); if (town) openTown(); else wSay(`You are ${W.placePhrase(D, c, r)}.`); return; }
  const rt = W.routes(D, w), n = rt.get(k);
  if (!n) { wSay('No way through to there.'); return; }
  if (wPlan === k) { wPlan = null; travel(k, seen ? p.id : null); return; }
  wPlan = k; drawWorld();
  const { field } = K.might(D, camp), mood = seen ? W.attitude(D, w, p, field) : null;
  const about = seen ? `${cap(partyName(p))}: ${partyMix(p)}. ${mood === 'chase' ? 'They are hunting you.' : mood === 'flee' ? 'They are keeping clear of you.' : mood === 'rest' ? 'They are licking their wounds.' : 'They have not noticed you.'} Tap again to attack.`
    : town ? `${town.name}: ${town.text} Tap again to travel.` : lair ? `${lair.name}: ${lair.text} Tap again to travel.` : `${W.terrainName(D, c, r)}. Tap again to travel.`;
  // Warn when the way runs close to a party big enough to hunt the company.
  const path = W.routeTo(rt, c, r);
  const risky = seen ? [] : W.visibleParties(D, w).filter(q => q.rest <= 0 && B.partyStrength(D, q) >= field * D.bands.match.huntFrom && path.some(([pc, pr]) => distance(pc, pr, q.c, q.r) <= D.world.chaseRange));
  wSay(`${hrs(n.hours)} away. ${about}` + (risky.length ? ` Risky: the way passes near ${risky.map(q => 'a ' + partyName(q).toLowerCase()).join(' and ')}.` : ''));
});

// Travel one hex at a time. Time passes with every step; stop when a party comes into view, when a hunting party
// catches the company (ambush), or when the party being chased is reached (attack).
async function travel(destKey, targetId) {
  const w = camp.world;
  let dest = destKey.split(',').map(Number), arrived = false;
  wBusy = true; wNotes = [];
  for (let guard = 0; guard < 80; guard++) {
    if (targetId != null) {
      const t = w.parties.find(x => x.id === targetId);
      const job = J.active(camp), tracked = job?.type === 'hunt' && job.state === 'active' && job.party === targetId;
      if (!t || (!W.sees(D, w, t) && !tracked)) { wSay('You lose their trail.'); break; }
      if (W.adjacent(D, t.c, t.r, w.pos[0], w.pos[1])) { wBusy = false; startWorldBattle(t, 'attack'); return; }
      dest = [t.c, t.r];
    }
    const path = W.routeTo(W.routes(D, w), dest[0], dest[1]);
    if (!path.length) break;
    const [c, r] = path[0];
    const blocker = W.partyAt(w, c, r);
    if (blocker) { wBusy = false; startWorldBattle(blocker, 'attack'); return; }
    w.pos = [c, r];
    const ev = W.passTime(D, w, W.stepHours(D, c, r), K.might(D, camp));
    timePassed();
    drawWorld(); worldCamera.reveal(...wPix(c, r));
    await wait(90 + 14 * W.stepHours(D, c, r));   // slow ground looks slow: about 0.17 s for a road hex, 0.3 s in jungle
    const hit = ev.find(e => e.type === 'contact');
    if (hit) { wBusy = false; ambush(hit.party); return; }
    const seen = ev.filter(e => e.type === 'seen');
    if (seen.length && targetId == null) { wSay(`${seen.map(e => `A ${partyName(e.party).toLowerCase()}`).join(' and ')} come${seen.length > 1 ? '' : 's'} into view. You stop to look.` + notes()); break; }
    if (targetId == null && c === dest[0] && r === dest[1]) { arrived = arrive(); break; }
  }
  wBusy = false; saveCamp(); drawWorld();
  if (arrived) openTown(wMsg);   // arriving in a town opens its screen
}
// Pay days and contract news collected while time passes, added to whatever the log says next.
let wNotes = [];
function timePassed() {
  const up = K.upkeep(D, camp);
  if (up) {
    let t = `Pay day${up.days > 1 ? 's' : ''}: ${up.paid}g in wages${up.unpaid ? ` of ${up.wages}g owed` : ''}, ${up.ate} rations.`;
    if (up.unpaid) t += ' The company is unpaid.';
    if (up.hungry) t += ' The food has run out.';
    if (up.left.length) t += ` ${up.left.join(' and ')} walk${up.left.length > 1 ? '' : 's'} out.`;
    wNotes.push(t);
  }
  const msg = J.check(D, camp);
  if (msg) wNotes.push(msg);
}
const notes = () => { const t = wNotes.length ? ' ' + wNotes.join(' ') : ''; wNotes = []; return t; };

function arrive() {
  const w = camp.world, town = W.townAt(D, ...w.pos);
  if (!town) { wSay(`${W.clock(w)}. You make camp ${W.placePhrase(D, ...w.pos)}.` + notes()); return false; }
  // Fresh recruits wait in a town if a day has passed since the last batch.
  if (W.day(w) > (w.restockDay || 1)) { K.restock(D, camp); w.restockDay = W.day(w); }
  if (!w.visited.includes(town.id)) w.visited.push(town.id);
  const o = J.active(camp) ? [] : J.offers(D, camp, town);
  wSay(`${W.clock(w)}. You reach ${town.name}.` + notes() + (o.length ? ` ${o.length} contract${o.length > 1 ? 's' : ''} on offer.` : '') + (K.foodDays(D, camp) < 4 ? ' Food is low: buy some here.' : ''));
  return true;
}

function passHours(h, label) {
  wNotes = [];
  const ev = W.passTime(D, camp.world, h, K.might(D, camp));
  timePassed();
  const hit = ev.find(e => e.type === 'contact');
  saveCamp(); drawWorld();
  if (hit) { ambush(hit.party); return false; }
  const seen = ev.filter(e => e.type === 'seen');
  wSay(`${label} ${W.clock(camp.world)}.` + (seen.length ? ` ${seen.map(e => `A ${partyName(e.party).toLowerCase()}`).join(' and ')} come${seen.length > 1 ? '' : 's'} into view.` : '') + notes());
  return true;
}
$('wWait').onclick = () => { if (!wBusy && !campBattleLive()) passHours(D.world.waitHours || 6, `You wait ${hrs(D.world.waitHours || 6)}. It is now`); };
$('wCompany').onclick = () => { closeWorld(); openCamp(); };
$('wTown').onclick = () => openTown();
$('wBattle').onclick = closeWorld;
const originalNote = $('squadNote').textContent;
function openSquad(id) {
  if (wBusy || campBattleLive()) return;
  const band = B.bandOf(D, id), dragons = id === 'dragonborn';
  $('trio').dataset.band = id;
  $('trioTitle').textContent = band.name;
  $('trio').querySelector('.oath').hidden = dragons;
  $('leadTrio').textContent = dragons ? 'Lead the dragonborn' : 'Lead Unyielding';
  $('squadNote').textContent = dragons
    ? 'Rankor hits harder against enemies below half health. Frekdo can ward an adjacent ally. Quick battles leave your campaign unchanged.'
    : originalNote;
  $('trioCards').innerHTML = band.fixed.map(id => {
    const t = tpl(id), f = t.sheet;
    const stats = f ? `AC ${f.ac} · HP ${f.hp}` : `HP ${t.hp} · Melee ${t.melee}`;
    return `<article>${spriteSvg(t)}<div><b>${esc(t.name)}</b>
      <small>${esc(f?.role || t.role)}</small>
      <small>${esc(D.weapons[t.weapon].name)} · ${stats}</small></div></article>`;
  }).join('');
  $('trio').showModal();
}
function squadBattle(side) {
  $('trio').close();
  if (wBusy || campBattleLive()) return;
  closeWorld();
  newMatch(side, $('trio').dataset.band);
}
$('leadTrio').onclick = () => squadBattle('lead');
$('faceTrio').onclick = () => squadBattle('face');
$('wQuick').onclick = () => { if (wBusy || campBattleLive()) return; closeWorld(); newMatch('standard'); };
$('wHelp').onclick = () => showHelp(true);

// ---------- town screen ----------
// Arriving in a town (or tapping it while there) opens its screen: the notice board with its contracts, the market
// (food, selling spare gear, a day's rest) and recruits for hire. Contracts are only taken here.
let wbPct = 25;
const inTownNow = () => onMap() && !wBusy && !campBattleLive() && !!W.inTown(D, camp.world);
function openTown(msg = '') {
  if (!inTownNow()) return;
  $('townMsg').textContent = msg;
  drawTown();
  $('town').hidden = false; $('town').scrollTop = 0;
  $('townLeave').focus({ preventScroll: true });
}
function closeTown() { $('town').hidden = true; drawWorld(); }
function townSay(t) { $('townMsg').textContent = t; wSay(t); }
function drawTown() {
  const w = camp.world, town = W.townAt(D, ...w.pos), P = D.campaign.upkeep.foodPrice, more = K.foodToBuy(D, camp);
  $('townTitle').textContent = town.name;
  $('townText').textContent = town.text;
  $('townInfo').innerHTML = `${W.clock(w)} · Gold <b>${camp.gold ?? 0}</b> · Wages ${K.wagesPerDay(D, camp)}g a day · <span${K.foodDays(D, camp) < 2 ? ' class="low"' : ''}>Food ${K.foodDays(D, camp)} days</span>` +
    (K.troubled(camp) ? ` · <span class="low">${camp.unpaid ? 'Unpaid' : 'Hungry'}</span>` : '');
  const stash = camp.stash.length
    ? `<ul class="tstash">${camp.stash.map(k => `<li>${itemIcon(k)}<span>${esc(itemLabel(k))}</span><button type="button" data-sell="${k}">Sell ${K.sellPrice(D, k)}g</button></li>`).join('')}</ul>`
    : '<p class="hint">No spare gear to sell. Wins drop enemy gear.</p>';
  const buy = Math.min(more, Math.floor((camp.gold || 0) / P));
  $('townBody').innerHTML = `
    <section class="tsec board"><h3>Notice board</h3>${boardHtml(town)}</section>
    <section class="tsec"><h3>Market</h3>
      <div class="trow"><div><b>Rations</b><span>${camp.food} carried, ${K.foodDays(D, camp)} days for ${K.living(camp).length}. ${P}g each.</span></div>
        <button type="button" id="tFood"${buy ? '' : ' disabled'}>${more === 0 ? 'Wagons full' : buy ? `Buy ${buy} for ${buy * P}g` : 'Can\'t afford food'}</button></div>
      <div class="trow"><div><b>Rest a day</b><span>Injuries heal as if a battle had passed. Wages and food still run.</span></div><button type="button" id="tRest">Rest</button></div>
      <h4>Sell spare gear</h4>${stash}
    </section>
    <section class="tsec">${marketHtml(false) || '<h3>Recruits</h3><p class="hint">Nobody looking for work today.</p>'}</section>
    <p class="tfoot"><button type="button" id="tCompany">Company: roster and gear</button></p>`;
}
// The notice board: the contract in hand, or this town's offers with the choice of how much to take up front.
function boardHtml(town) {
  const job = J.active(camp), Cn = D.campaign.contracts;
  if (job) {
    return `<p class="wbnow"><b>${esc(J.title(D, job))}</b><br>${esc(J.status(D, camp))}</p>
      <p class="hint">One contract at a time. Giving up returns the advance, and ${esc(D.world.towns.find(t => t.id === job.town).name)} won't hire you for ${Cn.failCooldownDays} days.</p>
      <button type="button" id="wbQuit">Give up this contract${job.state === 'active' && job.advance ? ` (return ${job.advance}g)` : ''}</button>`;
  }
  const list = J.offers(D, camp, town), cool = camp.world.cool?.[town.id];
  if (!list.length) return `<p>${cool && cool > W.day(camp.world) ? `${esc(town.name)} has no work for you until day ${cool}, after the last contract went wrong.` : 'No work on offer. Check back in a few days.'}</p>`;
  const seg = Cn.advance.map(p => `<button type="button" class="seg${p === wbPct ? ' on' : ''}" data-pct="${p}" aria-pressed="${p === wbPct}">${p ? p + '%' : 'None'}</button>`).join('');
  const cards = list.map(o => {
    const total = J.totalFor(D, o.pay, wbPct), adv = J.advanceFor(D, o.pay, wbPct);
    return `<article class="job"><h3>${esc(J.title(D, o))}</h3><p>${esc(J.blurb(D, o))}</p>
      <p class="jterms"><span><b>${total}g</b>${adv ? `, ${adv}g now` : ''}</span><span>${o.hours >= 24 ? Math.round(o.hours / 24 * 10) / 10 + ' days' : o.hours + ' h'} to do it</span></p>
      <button type="button" class="primary" data-job="${o.id}">Take it</button></article>`;
  }).join('');
  return `<div class="adv"><span>Paid up front</span><div class="segs">${seg}</div></div>
    <p class="hint">Money up front is yours even if the job goes wrong, but the total is a little lower.</p>${cards}`;
}
$('townLeave').onclick = closeTown;
$('town').onclick = e => { if (e.target.id === 'town') closeTown(); };
$('townBody').addEventListener('click', e => {
  if (!inTownNow()) return;
  const t = e.target, town = W.townAt(D, ...camp.world.pos), P = D.campaign.upkeep.foodPrice;
  const seg = t.closest('[data-pct]'), take = t.closest('[data-job]'), sell = t.closest('[data-sell]'), hire = t.closest('[data-hire]');
  if (seg) { wbPct = +seg.dataset.pct; drawTown(); return; }
  if (take) {
    const c = J.accept(D, camp, town, take.dataset.job, wbPct);
    saveCamp(); drawTown();
    townSay(c ? `You take the contract: ${J.title(D, c)}.${c.advance ? ` ${c.advance}g up front.` : ''} ${c.type === 'hunt' ? 'Their party is marked on the map.' : 'The town you need is ringed in gold.'}` : 'That job is gone.');
    return;
  }
  if (t.closest('#wbQuit')) { const back = J.abandon(D, camp); saveCamp(); drawTown(); townSay(`You give up the contract${back ? ` and return ${back}g` : ''}.`); return; }
  if (t.closest('#tFood')) {
    const n = K.buyFood(D, camp); saveCamp(); drawTown();
    townSay(n ? `You buy ${n} rations for ${n * P}g. Food for ${K.foodDays(D, camp)} days.` : 'You can\'t buy any food.');
    return;
  }
  if (t.closest('#tRest')) {
    const healed = K.restDay(camp);
    if (W.day(camp.world) + 1 > (camp.world.restockDay || 1)) { K.restock(D, camp); camp.world.restockDay = W.day(camp.world) + 1; }
    passHours(24, `You rest a day${healed.length ? ', and wounds mend' : ''}. It is now`);
    if (!$('worldPrompt').hidden) { $('town').hidden = true; return; }
    drawTown(); $('townMsg').textContent = wMsg; return;
  }
  if (sell) { const k = sell.dataset.sell, g = K.sellPrice(D, k); K.sell(D, camp, k); saveCamp(); drawTown(); townSay(`Sold ${K.itemName(D, k)} for ${g}g.`); return; }
  if (hire) {
    const h = camp.market.find(x => x.id === hire.dataset.hire);
    if (K.hire(D, camp, hire.dataset.hire)) { saveCamp(); drawTown(); townSay(`${h.base.name} the ${h.base.background.toLowerCase()} joins the company${h.bench ? ' on the bench' : ''}.`); }
    return;
  }
  if (t.closest('#tCompany')) { $('town').hidden = true; closeWorld(); openCamp(); }
});

// Caught: no choice but to fight (Flee is still there once the battle starts).
function ambush(p) {
  wPending = p;
  $('wpTitle').textContent = 'Ambush!';
  $('wpText').textContent = `A ${partyName(p).toLowerCase()} catches you ${W.placePhrase(D, ...camp.world.pos)}: ${partyMix(p)}.` +
    (p.raiders ? ' They are after the wagon.' : '') + (K.troubled(camp) ? ' Your company is unpaid or hungry, so everyone starts Wavering.' : '');
  wSay('Ambush! ' + $('wpText').textContent);
  $('worldPrompt').hidden = false;
  $('wpFight').focus({ preventScroll: true });
}
$('wpFight').onclick = () => { const p = wPending; wPending = null; $('worldPrompt').hidden = true; if (p) startWorldBattle(p, 'ambush'); };

function startWorldBattle(p, how) {
  if (!K.active(camp).length) { wSay('Nobody is in the squad. Open Company and bring someone in from the bench.'); return; }
  const at = how === 'attack' ? [p.c, p.r] : camp.world.pos, biome = W.biomeAt(D, ...at);
  const o = { ...K.partyBattle(D, camp, p), biome: D.world.biomes[biome], where: W.placePhrase(D, ...at) };
  saveCamp();
  closeWorld();
  busy = false;
  s = G.newMatch(D, randomSeed(), o);
  s.campBattle = camp.battle; s.party = p.id; s.troubled = !!o.troubled;
  wMsg = '';
  boot();
}

// Rematches retain the chosen side. The map's regular Quick battle stays random.
function newMatch(side = s?.quickSide, selected = s?.quickBand || 'unyielding') {
  busy = false;
  const band = side === 'face' ? selected : B.pickBand(D, Math.random);
  const roster = B.bandOf(D, selected);
  const M = D.bands.match, roll = ([lo, hi]) => lo + Math.random() * (hi - lo);
  let squad, enemies, level = 0;
  if (side === 'lead' || side === 'face') {
    if (side === 'lead') squad = B.rollLineup(D, selected, roster.fixed.length, Math.random);
    enemies = B.rollLineup(D, band, roster.opponentCount, Math.random);
  } else {
    // A random squad of named heroes against a party matched to its strength.
    squad = K.heroTemplates(D).sort(() => Math.random() - 0.5).slice(0, Math.floor(roll([M.quickSquad[0], M.quickSquad[1] + 1])));
    const party = B.rollParty(D, band, teamStrength(D, squad) * roll(M.quick), Math.random);
    enemies = B.fieldParty(D, party); level = party.level;
  }
  s = G.newMatch(D, randomSeed(), { band, squad, enemies, level });
  s.quickSide = side;
  if (side === 'lead' || side === 'face') s.quickBand = selected;
  boot();
}
// In a campaign battle the header button is Flee: everyone still standing runs for the edge under their own control,
// the enemy keeps striking, and the battle ends once nobody is left on the field.
async function flee() {
  if (s.retreat || s.result) return;
  const ev = G.orderRetreat(D, s, 'player');
  headerBtns();
  if (busy) { ev.forEach(e => rec(e.text)); placeAll(); return; } // an enemy turn is playing; ours will run on their own
  const g = gen;
  busy = true; render(); await play(ev); busy = false;
  if (g !== gen) return;
  runAi(G.active(s));
}
$('newMatch').onclick = () => {
  const live = campBattleLive();
  if (!armed && s && (live || (s.round > 1 && !s.result))) {
    armed = true; $('newMatch').textContent = live ? 'Tap again: flee' : 'Tap again: new map';
    setTimeout(() => { if (armed) headerBtns(); }, 3000); return;
  }
  armed = false;
  live ? flee() : newMatch();
};
$('again').onclick = () => s.mode === 'campaign' && camp ? (onMap() ? openWorld() : openCamp()) : newMatch();
$('toMap').onclick = () => openWorld();
const artBtn = () => { $('artMode').textContent = artMode === 'figures' ? 'Figures' : 'Busts'; };
$('artMode').onclick = () => { artMode = artMode === 'figures' ? 'busts' : 'figures'; try { localStorage.setItem('dt-art', artMode); } catch {} artBtn(); drawBoard(); render(); };
artBtn();
if (matchMedia('(min-width: 861px)').matches) $('history').open = true;
const helpTabs = [...document.querySelectorAll('#help [role=tab]')];
function helpTab(t, focus) {
  for (const b of helpTabs) {
    const on = b === t;
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1;
    $(b.getAttribute('aria-controls')).hidden = !on;
  }
  document.querySelector('#help .hbody').scrollTop = 0;
  if (focus) t.focus();
}
helpTabs.forEach((b, i) => {
  b.onclick = () => helpTab(b);
  b.onkeydown = e => {
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: helpTabs.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault(); helpTab(helpTabs[(j + helpTabs.length) % helpTabs.length], true);
  };
});
const showHelp = on => { $('help').hidden = !on; if (on) { document.querySelector('#help .hbody').scrollTop = 0; $('helpClose').focus({ preventScroll: true }); } };
$('helpBtn').onclick = () => showHelp(true);
$('helpClose').onclick = () => { showHelp(false); try { localStorage.setItem('dt-help-seen', '1'); } catch {} };
$('helpX').onclick = () => $('helpClose').click();
$('help').onclick = e => { if (e.target.id === 'help') $('helpClose').click(); };
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('help').hidden) $('helpClose').click();
  else if (!$('level').hidden) closeLevel();
  else if (!$('inv').hidden) closeInv();
  else if (!$('camp').hidden) closeCamp();
  else if (!$('town').hidden) closeTown();
});
try { if (!localStorage.getItem('dt-help-seen')) showHelp(true); } catch { showHelp(true); }

// Match clock: the target is 5 minutes, 7 at most, for a fight of up to rules.json "matchFighters"; bigger ones get more.
setInterval(() => {
  if (!s || document.hidden || s.result) return;
  s.elapsed++;
  const m = Math.floor(s.elapsed / 60), sec = String(s.elapsed % 60).padStart(2, '0');
  const el = $('clock');
  el.textContent = `${m}:${sec}`;
  const scale = 60 * Math.max(1, s.units.length / D.rules.matchFighters);
  el.className = s.elapsed >= D.rules.matchMaxMinutes * scale ? 'over' : s.elapsed >= D.rules.matchTargetMinutes * scale ? 'warn' : '';
}, 1000);

load().catch(err => log('Could not start: ' + err.message));

