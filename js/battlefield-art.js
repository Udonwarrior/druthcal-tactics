// Seeded scenery with generated pixel-art PNGs and SVG relief. Never changes battle state.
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
    <pattern id="bf-meadow" width="180" height="180" patternUnits="userSpaceOnUse"><image href="assets/terrain/meadow-ground.png" width="180" height="180" preserveAspectRatio="none"/></pattern>
    <symbol id="bf-art-oak" viewBox="0 0 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-pine" viewBox="627 0 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-rock" viewBox="0 627 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-reeds" viewBox="627 627 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    ${Object.entries(PALETTE).map(([id, p]) => `<linearGradient id="bf-${id}" x1="0" y1="0" x2=".65" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient>`).join('')}
    <linearGradient id="bf-stone" x2=".7" y2="1"><stop stop-color="#a6a18a"/><stop offset=".55" stop-color="#777b6b"/><stop offset="1" stop-color="#4a5248"/></linearGradient>
    <linearGradient id="bf-cliff" x2="0" y2="1"><stop stop-color="#7c6744"/><stop offset=".25" stop-color="#625238"/><stop offset="1" stop-color="#302d24"/></linearGradient>
    <linearGradient id="bf-water" x2=".6" y2="1"><stop stop-color="#6b8270"/><stop offset="1" stop-color="#304e47"/></linearGradient>
    <radialGradient id="bf-canopy" cx=".3" cy=".2" r=".9"><stop stop-color="#91a454"/><stop offset=".4" stop-color="#617f3f"/><stop offset="1" stop-color="#263f2b"/></radialGradient>
    <radialGradient id="bf-shadow"><stop stop-color="#17251b" stop-opacity=".5"/><stop offset="1" stop-color="#17251b" stop-opacity="0"/></radialGradient>
    <g id="bf-tuft" fill="none" stroke-linecap="square"><path d="M-2 1l-2-4M0 2l1-7M2 1l3-3" stroke="#354e2c" stroke-width="1.5"/><path d="M-2 0l-1-3M0 0l1-5M2 0l2-2" stroke="#bac16c" stroke-width=".7"/></g>
    <g id="bf-boulder"><ellipse cy="4" rx="10" ry="5" fill="url(#bf-shadow)"/><path d="M-8 2l2-8 6-3 7 5 2 7-6 3-9-1Z" fill="url(#bf-stone)" stroke="#394438" stroke-width=".7"/><path d="M-6-6L0-9l-1 9-7 3M-1 0L7-4" fill="none" stroke="#c4bda0" stroke-width="1"/><path d="M-6 4l4-1 4 2" fill="none" stroke="#6e8145" stroke-width="2"/></g>
  </defs>`;
}

const sprite = (id, x, y, width, height = width) => `<use class="terrain-sprite" href="#bf-art-${id}" x="${x}" y="${y}" width="${width}" height="${height}" style="image-rendering:pixelated"/>`;

function features(t, rand) {
  let out = '';
  if (t === 'swamp') {
    out += `<path d="M-21 2Q-17-10-9-8T7-9Q22-10 21 0T10 13Q-4 18-16 11Z" fill="#89945f" opacity=".45"/><path d="M-19 2Q-14-7-6-6T10-6Q22-4 17 5T2 12Q-14 13-19 2Z" fill="url(#bf-water)" stroke="#9caa77" stroke-width=".6"/>`;
    out += `<path d="M-13-1h8M2 4h11M-8 8h8" stroke="#bbcab0" stroke-width=".7" opacity=".65"/>`;
    out += sprite('reeds', -23, -17, 24) + sprite('reeds', 5, -5, 21);
  } else if (t === 'rock') {
    out += sprite('rock', -25, -23, 50);
  } else if (t === 'mountain') {
    out += '<ellipse cy="12" rx="25" ry="10" fill="url(#bf-shadow)"/><image class="terrain-sprite" href="assets/terrain/limestone-crag.png" x="-30" y="-38" width="60" height="60" style="image-rendering:pixelated"/>';
  } else if (t === 'forest') {
    // Two atlas variations, with their bases inside the forest hex.
    const pine = rand() > .5;
    out += sprite(pine ? 'pine' : 'oak', -28, -43, 54);
    out += sprite(pine ? 'oak' : 'pine', -1, -26, 33);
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
  let base = ''; const details = [];
  for (let c = 0; c < state.cols; c++) for (let r = 0; r < state.rows; r++) {
    const tile = state.tiles[key(c, r)], [x, y] = toPixel(c, r, size), rand = random(state.seed, c, r);
    base += `<polygon class="hex" data-k="${c},${r}" points="${corners(x, y, size)}" fill="url(#bf-${tile.t})" style="stroke-width:.65;stroke-opacity:.55"/>`;
    base += `<g pointer-events="none"><polygon points="${corners(x, y, size)}" fill="url(#bf-meadow)" opacity="${tile.t === 'grass' || tile.t === 'brush' ? '.86' : '.24'}"/>`;
    // Height and terrain retain a colour tint above a shared continuous ground texture.
    if (tile.t !== 'grass' && tile.t !== 'brush') base += `<polygon points="${corners(x, y, size)}" fill="url(#bf-${tile.t})" opacity=".22"/>`;
    if (tile.h) base += `<polygon points="${corners(x, y, size - 1)}" fill="#e9d08c" opacity="${n(tile.h * .055)}"/><path d="M${n(x - 11)} ${n(y + 19)}h${tile.h * 5}" stroke="#e7d9a3" stroke-width="1.4" opacity=".7"/>`;
    base += '</g>';
    details.push({ y, svg: `<g transform="translate(${n(x)} ${n(y)}) scale(${size / 30})" pointer-events="none">${features(tile.t, rand)}</g>` });
  }
  return definitions() + base + `<g pointer-events="none">${relief(state, size)}</g>` + details.sort((a, b) => a.y - b.y).map(d => d.svg).join('');
}
