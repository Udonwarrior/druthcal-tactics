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
    <radialGradient id="bf-light"><stop stop-color="#ffe6a4" stop-opacity=".08"/><stop offset=".63" stop-color="#514129" stop-opacity=".12"/><stop offset="1" stop-color="#141e16" stop-opacity=".48"/></radialGradient>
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
    <g id="bf-bloom">
      <use href="#bf-tuft"/>
      <path d="M-4-3h1.7M0-5h1.7M3-2h1.7M-1-1h1.5" stroke="currentColor" stroke-width="1.7"/>
      <path d="M-4-4h1M0-6h1M3-3h1" stroke="#fff2be"/>
    </g>
    <g id="bf-gravel">
      <use href="#bf-boulder" transform="translate(-1 0) scale(.34)"/>
      <use href="#bf-boulder" transform="translate(3 2) scale(.16)"/>
      <path d="M2-3h2M-4 3h1" stroke="#e2ce99" stroke-width="1.3"/>
    </g>
    <g id="bf-boulder"><ellipse cy="4" rx="10" ry="5" fill="url(#bf-shadow)"/><path d="M-8 2l2-8 6-3 7 5 2 7-6 3-9-1Z" fill="url(#bf-stone)" stroke="#394438" stroke-width=".7"/><path d="M-6-6L0-9l-1 9-7 3M-1 0L7-4" fill="none" stroke="#c4bda0" stroke-width="1"/><path d="M-6 4l4-1 4 2" fill="none" stroke="#6e8145" stroke-width="2"/></g>
  </defs>`;
}

const sprite = (id, x, y, width, height = width) => `<use class="terrain-sprite" href="#bf-art-${id}" x="${x}" y="${y}" width="${width}" height="${height}" style="image-rendering:pixelated"/>`;

// Work in the hex's own 30-unit coordinates, before the desktop sprite
// correction. A random starting edge and winding vary the entire arrangement.
function floorDetails(t, rand) {
  const brush = t === 'brush';
  const count = brush ? 6 : 1 + Number(rand() < .38);
  const start = Math.floor(rand() * 6), step = rand() < .5 ? -1 : 1;
  let out = '';
  for (let i = 0; i < count; i++) {
    const edge = start + step * (brush ? i : i * 2);
    const angle = (edge + .5) * Math.PI / 3;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const inset = 19 + rand() * 1.8, along = (rand() - .5) * 14;
    const x = n(inset * dx - along * dy), y = n(inset * dy + along * dx);
    const pick = rand();
    const art = brush ? (i % 2 ? 'tuft' : 'bloom') :
      (pick < .24 ? 'gravel' : pick < .52 ? 'bloom' : 'tuft');
    // Flat stones can turn freely. Keep stems growing upward.
    const turn = Math.floor(art === 'gravel' ? rand() * 360 : rand() * 71 - 35);
    const scale = n(.76 + rand() * .24), flip = rand() < .5 ? -1 : 1;
    const color = rand() < .6 ? '#ffce48' : '#fff9db';
    out += `<use class="bf-floor" href="#bf-${art}" color="${color}" transform="translate(${x} ${y}) rotate(${turn}) scale(${flip * scale} ${scale})"/>`;
  }
  return out;
}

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
    const tall = n(48 + rand() * 12);
    out += '<ellipse cx="7" cy="8" rx="30" ry="13" fill="url(#bf-shadow)"/>';
    out += sprite(pine ? 'pine' : 'oak', -29, n(10 - tall), tall);
    out += sprite(pine ? 'oak' : 'pine', -1, -19, 34);
  }
  return out;
}

// Neighbours across edges in corners() order; flat-top odd-q coordinates.
const edgeNeighbours = (c, r) => (c & 1)
  ? [[c+1,r+1],[c,r+1],[c-1,r+1],[c-1,r],[c,r-1],[c+1,r]]
  : [[c+1,r],[c,r+1],[c-1,r],[c-1,r-1],[c,r-1],[c+1,r-1]];

// Parallel ruts in world coordinates. A cosmetic track never changes movement costs.
function wagonTrack(state, w, h, size) {
  const rand = random(state.seed, -2, -3);
  const start = .09 + rand() * .18, end = .72 + rand() * .16;
  const bend = .045 + rand() * .05;
  const ruts = [[], []], gravel = [];
  const steps = Math.ceil(h / size * 7);
  for (let i = -12; i <= steps + 8; i++) {
    const t = i / steps, a = 2 * Math.PI * t;
    const x = w * (start + t * (end - start) + bend * Math.sin(a));
    const y = h * (1 - t);
    const slope = w / h * (end - start + 2 * Math.PI * bend * Math.cos(a));
    const normal = 1 / Math.hypot(1, slope);
    for (let j = 0; j < 2; j++) {
      const offset = size * ((j ? .19 : -.19) + (rand() - .5) * .055) * normal;
      const px = n(x + offset), py = n(y + offset * slope);
      ruts[j].push(`${px} ${py}`);
      if (rand() < .55) gravel.push(`M${n(px + rand() * 7 - 3.5)} ${py}h${n(.5 + rand() * 1.6)}`);
    }
  }
  const d = ruts.map(points => 'M' + points.join('L')).join('');
  return `<g class="wagon-track" fill="none" stroke-linejoin="round" opacity=".72">
    <path d="${d}" stroke="#75512c" stroke-width="13" opacity=".32"/>
    <path d="${d}" stroke="#b78b54" stroke-width="9"/>
    <path d="${d}" stroke="#dbb378" stroke-width="6"/>
    <path d="${d}" stroke="#ffe09e" stroke-width="3" stroke-dasharray="3 5 12 3 2 9" opacity=".58"/>
    <path d="${gravel.join('')}" stroke="#704931" stroke-width="1.3"/>
    <path d="${gravel.join('')}" stroke="#fff2bd" transform="translate(-.4 -.8)"/>
  </g>`;
}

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
        const stone = random(state.seed + i, c, r);
        const blocks = [];
        for (let j = 1; j < drop - 1; j += 4) {
          for (let k = 0; k < size;) {
            const len = Math.min(size - k, 3 + stone() * 8);
            const dx = (bx - ax) / size, dy = (by - ay) / size;
            blocks.push(`M${n(ax + dx * k)} ${n(ay + dy * k + j)}l${n(dx * (len - .45))} ${n(dy * (len - .45))}v${n(1 + stone() * 1.6)}l${n(-dx * (len - .45))} ${n(-dy * (len - .45))}Z`);
            k += len;
          }
        }
        out += `<path d="${blocks.join('')}" fill="#cf9763" opacity=".55"/>`;
        for (const f of [.23, .62, .84]) { const xx = ax + (bx - ax) * f, yy = ay + (by - ay) * f; out += `<path d="M${n(xx)} ${n(yy + 1)}l-1 ${n(drop * .45)} 2 ${n(drop * .4)}" stroke="#302e24" stroke-width=".8" fill="none"/>`; }
        out += `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}" stroke="#b1b96b" stroke-width="1.8"/>`;
      } else out += `<path d="M${n(ax)} ${n(ay)}L${n(bx)} ${n(by)}" stroke="#d0c18a" stroke-opacity=".65" stroke-width="1.3"/>`;
    });
  }
  return out;
}

function leafDrift(seed, w, h) {
  const rand = random(seed, -8, -9);
  return Array.from({ length: 12 }, (_, i) => {
    const x = (i % 2 ? w - 32 : -45) + rand() * 64;
    return `<g transform="translate(${n(x)} ${n(rand() * h - 35)})">
      <path class="bf-leaf" d="M0 0l2 -2h3l-2 2Z" fill="${i % 3 ? '#ffd465' : '#a6ba43'}"
        style="animation-duration:${n(7 + rand() * 6)}s;animation-delay:-${n(rand() * 10)}s"/></g>`;
  }).join('');
}

function woodlandEdge(seed, w, h, size) {
  const rand = random(seed, -4, -5);
  let trees = '';
  for (const side of [-1, 1]) {
    for (let y = size; y < h + size; y += size * (1 + rand())) {
      const span = size * (2.4 + rand() * .85);
      const x = (side < 0 ? 0 : w) + side * (span * .47 + size * rand());
      trees += `<ellipse cx="${n(x + 10)}" cy="${n(y + 6)}" rx="44" ry="17" fill="url(#bf-shadow)"/>`;
      trees += sprite(rand() < .55 ? 'oak' : 'pine', n(x - span / 2), n(y - span * .82), n(span));
    }
  }
  return `<g pointer-events="none" clip-path="url(#bf-frame)">${trees}${leafDrift(seed, w, h)}</g>`;
}

// Reuse the painting as an atlas. The first 816 rows are clear of the
// original props. Feather the grassy borders of each foreground cutout.
function roadside(seed, w, h, size) {
  const rand = random(seed, -21, -17);
  const pieces = [
    ['cart', 542, 814, 292, 127],
    ['fence', 824, 829, 432, 112],
    ['log'], ['stones']
  ];
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  // Three separate bays inside the narrowest camera crop. Keep the
  // entire strip below the last hex and out of the hit-test layer.
  const bay = w / 3, height = Math.min(size * 2.16, bay * .52);
  let out = '';
  for (const [i, [kind, sx, sy, sw, sh]] of pieces.slice(0, 3).entries()) {
    const width = bay * (.78 + rand() * .2);
    const x = i * bay + (bay - width) * rand();
    const flip = rand() < .5;
    const art = sw
      ? `<svg width="400" height="140" viewBox="${sx} ${sy} ${sw} ${sh}" preserveAspectRatio="none" overflow="hidden">
          <use href="#bf-paint" mask="url(#bf-fade-${kind})"/></svg>`
      : kind === 'stones' ? sprite('rock', 90, 0, 220, 140)
      : `<g transform="translate(63 20) scale(.84) rotate(-8 160 70)">
          <ellipse cx="175" cy="98" rx="163" ry="32" fill="url(#bf-shadow)"/>
          <path d="M93 58L67 15l15 5 37 38M240 64l42-38 8 5-24 39" stroke="#332818" stroke-width="5" fill="#705032"/>
          <path d="M31 43L291 50l23 14-8 29-27 8-248 6Z" fill="#583b24" stroke="#2b2217" stroke-width="6"/>
          <path d="M32 46l82 1 15 6 67-4 86 5 18 9-85-3-33 7-64-4-81 6Z" fill="#ab7840"/>
          <path d="M55 82l84-8 37 5 73-6M74 97l97-6 27 3 97-10M160 58l60-5" stroke="#332617" stroke-width="6" fill="none"/>
          <ellipse cx="34" cy="75" rx="25" ry="33" fill="#d5a361" stroke="#382917" stroke-width="6"/>
          <ellipse cx="34" cy="75" rx="14" ry="22" fill="#906033" stroke="#b87c42" stroke-width="4"/>
          <path d="M26 68l10 16 17 9" stroke="#56351f" stroke-width="4" fill="none"/>
          <path d="M90 53l11-14 18 4 8-7 27 9 13 13-38-4-20 8ZM211 56l20-12 24 6 9 9-27-3-14 6Z" fill="#687132"/>
          <path d="M98 46l11-6 13 6 13-7 16 5M224 50l11-4 12 3" fill="none" stroke="#acb248" stroke-width="5"/>
        </g>`;
    out += `<svg data-roadside="${kind}" x="${n(x)}" y="${n(h + size * 2.3 - height)}" width="${n(width)}" height="${n(height)}"
      viewBox="0 0 400 140" preserveAspectRatio="none" overflow="hidden">
      <g transform="${flip ? 'translate(400 0) scale(-1 1)' : 'scale(1)'}">${art}</g></svg>`;
  }
  const masks = pieces.filter(p => p[1]).map(([kind, x, y, width, height]) =>
    `<mask id="bf-fade-${kind}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${width}" height="${height}">
      <path d="${kind === 'cart'
        ? 'M563 932L615 891V867L712 838L754 878L770 896L824 883L815 912L780 941H572Z'
        : 'M834 926L838 858H864L869 874L937 878L941 857H965L971 879L1091 889L1100 870H1122L1120 892L1229 908L1220 946H838Z'}"
        fill="white" filter="url(#bf-feather)"/>
    </mask>`).join('');
  return `<defs><filter id="bf-feather"><feGaussianBlur stdDeviation="3"/></filter>${masks}</defs>
    <g pointer-events="none" aria-hidden="true">${out}</g>`;
}

export function renderBattlefield(state, size) {
  const w = size * (1.5 * state.cols + .5), h = Math.sqrt(3) * size * (state.rows + .5);
  const frame = `x="${-w * .18}" y="${-size * 1.25}" width="${w * 1.36}" height="${h + size * 3.55}"`;
  const ground = `<clipPath id="bf-frame"><rect ${frame}/></clipPath><g pointer-events="none"><rect ${frame} fill="#828849"/>
    <defs><image id="bf-paint" width="1672" height="941" href="assets/terrain/dunmarrow.png"/></defs>
    <svg ${frame} viewBox="0 0 1672 816" preserveAspectRatio="none" overflow="hidden"><use href="#bf-paint"/></svg>
    ${roadside(state.seed, w, h, size)}
    <rect ${frame} fill="url(#bf-light)" opacity=".79"/></g>`;
  let base = '', grid = '', obstructions = ''; const details = [];
  for (let c = 0; c < state.cols; c++) for (let r = 0; r < state.rows; r++) {
    const tile = state.tiles[key(c, r)], [x, y] = toPixel(c, r, size), rand = random(state.seed, c, r);
    const points = corners(x, y, size);
    if (tile.t !== 'grass' && tile.t !== 'brush') obstructions += `<polygon points="${points}" fill="black"/>`;
    grid += `<polygon class="hex" data-k="${c},${r}" points="${points}" fill="transparent" style="stroke-width:.72;stroke-opacity:.44"/>`;
    if (tile.t !== 'grass') base += `<polygon points="${points}" fill="url(#bf-${tile.t})" opacity="${tile.t === 'brush' ? '.4' : '.62'}"/>`;
    if (tile.h) base += `<polygon points="${corners(x, y, size - 1)}" fill="#e9d08c" opacity="${n(tile.h * .055)}"/><path d="M${n(x - 11)} ${n(y + 19)}h${tile.h * 5}" stroke="#e7d9a3" stroke-width="1.4" opacity=".7"/>`;
    const art = tile.t === 'grass' || tile.t === 'brush' ? floorDetails(tile.t, rand)
      : `<g style="transform:scaleX(var(--actor-x,1))">${features(tile.t, rand)}</g>`;
    details.push({ y, svg: `<g transform="translate(${n(x)} ${n(y)}) scale(${size / 30})" pointer-events="none">${art}</g>` });
  }
  const road = `<defs>
    <linearGradient id="bf-wear" x2="0" y2="1"><stop/><stop offset=".1" stop-color="white"/>
      <stop offset=".84" stop-color="white"/><stop offset=".96"/></linearGradient>
    <filter id="bf-soft"><feGaussianBlur stdDeviation="4"/></filter>
    <mask id="bf-open" maskUnits="userSpaceOnUse" ${frame}>
      <rect ${frame} fill="url(#bf-wear)"/>
      <g filter="url(#bf-soft)">${obstructions}</g>
    </mask></defs>
    <g mask="url(#bf-open)">${wagonTrack(state, w, h, size)}</g>`;
  return definitions() + ground + `<g pointer-events="none">${road}${base}${relief(state, size)}</g>` +
    woodlandEdge(state.seed, w, h, size) + grid + details.sort((a, b) => a.y - b.y).map(d => d.svg).join('');
}
