// Pure SVG scenery. Coordinates and the battle seed only affect decoration, never battle state.
import { key, toPixel, corners } from './hex.js';

const PALETTE = {
  grass: ['#7c8c42', '#596c32'], brush: ['#788044', '#566235'],
  forest: ['#52683a', '#354b2d'], swamp: ['#59694b', '#354d42'],
  rock: ['#8a866b', '#666653'], mountain: ['#797869', '#52594f']
};
const n = v => Number(v.toFixed(2));
function random(seed, c, r) {
  let a = ((seed | 0) ^ Math.imul(c + 1, 374761393) ^ Math.imul(r + 1, 668265263)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function definitions() {
  return `<defs>
    ${Object.entries(PALETTE).map(([id, p]) => `<linearGradient id="bf-${id}" x1="0" y1="0" x2=".65" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient>`).join('')}
    <linearGradient id="bf-stone" x2=".7" y2="1"><stop stop-color="#a6a18a"/><stop offset=".55" stop-color="#777b6b"/><stop offset="1" stop-color="#4a5248"/></linearGradient>
    <linearGradient id="bf-cliff" x2="0" y2="1"><stop stop-color="#7c6744"/><stop offset=".25" stop-color="#625238"/><stop offset="1" stop-color="#302d24"/></linearGradient>
    <linearGradient id="bf-water" x2=".6" y2="1"><stop stop-color="#6b8270"/><stop offset="1" stop-color="#304e47"/></linearGradient>
    <radialGradient id="bf-canopy" cx=".3" cy=".2" r=".9"><stop stop-color="#91a454"/><stop offset=".4" stop-color="#617f3f"/><stop offset="1" stop-color="#263f2b"/></radialGradient>
    <radialGradient id="bf-shadow"><stop stop-color="#17251b" stop-opacity=".5"/><stop offset="1" stop-color="#17251b" stop-opacity="0"/></radialGradient>
    <g id="bf-tuft" fill="none" stroke-linecap="square"><path d="M-2 1l-2-4M0 2l1-7M2 1l3-3" stroke="#354e2c" stroke-width="1.5"/><path d="M-2 0l-1-3M0 0l1-5M2 0l2-2" stroke="#bac16c" stroke-width=".7"/></g>
    <g id="bf-boulder"><ellipse cy="4" rx="10" ry="5" fill="url(#bf-shadow)"/><path d="M-8 2l2-8 6-3 7 5 2 7-6 3-9-1Z" fill="url(#bf-stone)" stroke="#394438" stroke-width=".7"/><path d="M-6-6L0-9l-1 9-7 3M-1 0L7-4" fill="none" stroke="#c4bda0" stroke-width="1"/><path d="M-6 4l4-1 4 2" fill="none" stroke="#6e8145" stroke-width="2"/></g>
    <g id="bf-tree"><ellipse cy="12" rx="20" ry="9" fill="url(#bf-shadow)"/><path d="M-3 13l1-19h5l1 19 4 3-6-1-3-1-5 2Z" fill="#5c4b30" stroke="#2f3525" stroke-width=".8"/><path d="M0 12V-4l5-4" fill="none" stroke="#a48b51" stroke-width="1.2"/><path d="M-18-2l-2-7 5-5 1-8 10-3 7-3 9 5 6 1 3 9 3 7-4 6-9 3-7 3-8-4-8 1Z" fill="url(#bf-canopy)" stroke="#273f2a" stroke-width="1"/><path d="M-17-11l5-2 1-6 8-3 6 2 6-2 5 6M-13-4l7-3 6 2 7-5 8 2" fill="none" stroke="#b6bd6d" stroke-opacity=".5" stroke-width="1.4"/><path d="M-12 0l8-3 7 3 10-4" fill="none" stroke="#1d3926" stroke-width="1.4"/><path d="M-9-15h3m5-5h4m6 6h3m-12 8h3m-12-4h3m19 8h3" stroke="#c2c87e" stroke-width="1" opacity=".65"/></g>
    <g id="bf-pine"><ellipse cy="14" rx="13" ry="6" fill="url(#bf-shadow)"/><path d="M-1 5h3v11h-3Z" fill="#6b5738"/><path d="M0-24l8 13-4-1 9 13-5-1 8 11-11-2-5 3-7-3-9 2 8-11-5 1 9-13-4 1Z" fill="#2d5140" stroke="#203c30" stroke-width=".7"/><path d="M0-21l-4 11 5-2-6 13 6-2-8 10M0-12L6-9M1 0l10 5" fill="none" stroke="#7c9b60" stroke-width="1.2"/><path d="M-8 7l8-3 9 4" fill="none" stroke="#173c30" stroke-width="1.5"/></g>
  </defs>`;
}

function ground(t, x, y, size, rand) {
  const stone = t === 'rock' || t === 'mountain';
  let out = '';
  // Sparse, angular strokes read as pixels at normal zoom. Stay inside each hex.
  for (let i = 0; i < 22; i++) {
    const dx = (rand() - .5) * size * 1.45, dy = (rand() - .5) * size * 1.35;
    out += `<path d="M${n(x + dx)} ${n(y + dy)}h${n(.7 + rand() * 2.1)}" stroke="${stone ? (i % 3 ? '#b6b195' : '#424e36') : (i % 3 ? '#c3bf72' : '#2f4929')}" stroke-width="${i % 4 ? '.65' : '1.3'}" opacity="${i % 3 ? '.28' : '.22'}"/>`;
  }
  return out;
}

function features(t, rand) {
  let out = '';
  if (t === 'swamp') {
    out += `<path d="M-21 2Q-17-10-9-8T7-9Q22-10 21 0T10 13Q-4 18-16 11Z" fill="#89945f" opacity=".45"/><path d="M-19 2Q-14-7-6-6T10-6Q22-4 17 5T2 12Q-14 13-19 2Z" fill="url(#bf-water)" stroke="#9caa77" stroke-width=".6"/>`;
    out += `<path d="M-13-1h8M2 4h11M-8 8h8" stroke="#bbcab0" stroke-width=".7" opacity=".65"/>`;
    for (const [x, y] of [[-17, 3], [12, -8], [16, 11]]) out += `<path d="M${x} ${y}v-8m-2 7-2-6m6 7 1-9" stroke="#b0a55d" stroke-width="1" fill="none"/><path d="M${x + 3} ${y - 10}v-3" stroke="#5c432d" stroke-width="1.8"/>`;
  } else if (t === 'rock') {
    out += `<use href="#bf-boulder" transform="translate(-6 2) scale(1.35)"/><use href="#bf-boulder" transform="translate(11 8) scale(.8)"/><use href="#bf-boulder" transform="translate(6 -8) scale(.65)"/>`;
  } else if (t === 'mountain') {
    out += `<ellipse cy="12" rx="25" ry="10" fill="url(#bf-shadow)"/><path d="M-24 14l9-20 7 4 9-19 9 5 14 30Z" fill="url(#bf-stone)" stroke="#404a40" stroke-width="1"/><path d="M1-21l2 16 7 19H-7l7-16-8 5 3-10Z" fill="#525f55"/><path d="M-15-6l-3 10 5-3 5 6-3-10M1-21l-5 12 5-3 4 5 2-6 3 1" fill="#c3c1a6"/><path d="M-20 13l7-4M12 8l5 5M3-2l3 6" stroke="#9c9e83" stroke-width="1"/>`;
  } else if (t === 'forest') {
    // Canopies stay within the tile footprint: line-of-sight blockers remain legible.
    out += `<use href="#bf-tree" transform="translate(-9 0) scale(.7)"/><use href="#bf-pine" transform="translate(10 -1) scale(.85)"/><use href="#bf-tree" transform="translate(1 10) scale(.6)"/>`;
  } else {
    const count = t === 'brush' ? 9 : 3;
    for (let i = 0; i < count; i++) {
      const x = n((rand() - .5) * 36), y = n((rand() - .5) * 30);
      out += `<use href="#bf-tuft" transform="translate(${x} ${y}) scale(${n(.65 + rand() * .55)})"/>`;
      if (t === 'brush' && i % 2 === 0) out += `<path d="M${x - 3} ${y - 3}h1m2-2h1m2 3h1" stroke="${i % 4 ? '#e3ce7a' : '#c4c6a1'}" stroke-width="1.4"/>`;
    }
    if (rand() > .7) out += `<use href="#bf-boulder" transform="translate(13 10) scale(.25)"/>`;
  }
  return out;
}

// Neighbours across edges in corners() order; flat-top odd-q coordinates.
const edgeNeighbours = (c, r) => (c & 1)
  ? [[c+1,r+1],[c,r+1],[c-1,r+1],[c-1,r],[c,r-1],[c+1,r]]
  : [[c+1,r],[c,r+1],[c-1,r],[c-1,r-1],[c,r-1],[c+1,r-1]];

function relief(state, size) {
  let out = '';
  for (let c = 0; c < state.cols; c++) for (let r = 0; r < state.rows; r++) {
    const tile = state.tiles[key(c, r)], h = tile.h + (tile.t === 'mountain' ? 2 : 0);
    if (!h) continue;
    const [x, y] = toPixel(c, r, size);
    edgeNeighbours(c, r).forEach(([nc, nr], i) => {
      const next = state.tiles[key(nc, nr)];
      if (!next) return;
      const d = h - next.h - (next.t === 'mountain' ? 2 : 0);
      if (d <= 0) return;
      const point = j => [x + size * Math.cos(Math.PI / 3 * j), y + size * Math.sin(Math.PI / 3 * j)];
      const [ax, ay] = point(i), [bx, by] = point(i + 1), drop = Math.min(6 * d, 18);
      if (i <= 2) {
        out += `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}v${drop}L${n(ax)} ${n(ay + drop)}Z" fill="url(#bf-cliff)" stroke="#343524" stroke-width=".5"/>`;
        for (let j = 3; j < drop; j += 4) out += `<path d="M${n(ax)} ${n(ay + j)}L${n(bx)} ${n(by + j)}" stroke="#af9463" stroke-opacity=".4" stroke-width=".65"/>`;
        for (const f of [.23, .62, .84]) { const xx = ax + (bx - ax) * f, yy = ay + (by - ay) * f; out += `<path d="M${n(xx)} ${n(yy + 1)}l-1 ${n(drop * .45)} 2 ${n(drop * .4)}" stroke="#302e24" stroke-width=".8" fill="none"/>`; }
        out += `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}" stroke="#b1b96b" stroke-width="1.8"/>`;
      } else out += `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}" stroke="#d0c18a" stroke-opacity=".65" stroke-width="1.3"/>`;
    });
  }
  return out;
}

export function renderBattlefield(state, size) {
  let base = '', detail = '';
  for (let c = 0; c < state.cols; c++) for (let r = 0; r < state.rows; r++) {
    const tile = state.tiles[key(c, r)], [x, y] = toPixel(c, r, size), rand = random(state.seed, c, r);
    base += `<polygon class="hex" data-k="${c},${r}" points="${corners(x, y, size)}" fill="url(#bf-${tile.t})"/>`;
    base += `<g pointer-events="none">${ground(tile.t, x, y, size, rand)}`;
    if (tile.h) base += `<polygon points="${corners(x, y, size - 1)}" fill="#e9d08c" opacity="${n(tile.h * .055)}"/><path d="M${n(x - 11)} ${n(y + 19)}h${tile.h * 5}" stroke="#e7d9a3" stroke-width="1.4" opacity=".7"/>`;
    base += '</g>';
    detail += `<g transform="translate(${n(x)} ${n(y)}) scale(${size / 30})" pointer-events="none">${features(tile.t, rand)}</g>`;
  }
  return definitions() + base + `<g pointer-events="none">${relief(state, size)}</g>` + detail;
}
