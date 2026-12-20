// Seeded scenery with generated pixel-art PNGs and SVG relief. Never changes battle state.
import { key, toPixel, corners } from './hex.js';

const n = v => Number(v.toFixed(2));
function random(seed, c, r) {
  let a = ((seed | 0) ^ Math.imul(c + 1, 374761393) ^ Math.imul(r + 1, 668265263)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function definitions() {
  return `<defs>
    <radialGradient id="bf-moss"><stop stop-color="#385834"/><stop offset="1" stop-color="#354f28" stop-opacity="0"/></radialGradient>
    <radialGradient id="bf-earth"><stop stop-color="#b18148"/><stop offset="1" stop-color="#996634" stop-opacity="0"/></radialGradient>
    <radialGradient id="bf-depth"><stop stop-color="#1a3b3c"/><stop offset="1" stop-color="#204843" stop-opacity="0"/></radialGradient>
    <linearGradient id="bf-sun" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#ffd98d" stop-opacity=".17"/><stop offset=".48" stop-color="#faf5a2" stop-opacity=".03"/>
      <stop offset="1" stop-color="#102d35" stop-opacity=".26"/>
    </linearGradient>
    <radialGradient id="bf-light"><stop stop-color="#ffe6a4" stop-opacity=".08"/><stop offset=".63" stop-color="#514129" stop-opacity=".12"/><stop offset="1" stop-color="#141e16" stop-opacity=".48"/></radialGradient>
    <symbol id="bf-art-oak" viewBox="0 0 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-pine" viewBox="627 0 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-rock" viewBox="0 627 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <symbol id="bf-art-reeds" viewBox="627 627 627 627"><image href="assets/terrain/woodland-atlas.png" width="1254" height="1254"/></symbol>
    <linearGradient id="bf-stone" x2=".7" y2="1"><stop stop-color="#a6a18a"/><stop offset=".55" stop-color="#777b6b"/><stop offset="1" stop-color="#4a5248"/></linearGradient>
    <linearGradient id="bf-cliff" x2="0" y2="1"><stop stop-color="#7c6744"/><stop offset=".25" stop-color="#625238"/><stop offset="1" stop-color="#302d24"/></linearGradient>
    <radialGradient id="bf-shadow"><stop stop-color="#17251b" stop-opacity=".5"/><stop offset="1" stop-color="#17251b" stop-opacity="0"/></radialGradient>
    <g id="bf-tuft" fill="none" stroke-linecap="square"><path d="M-2 1l-2-4M0 2l1-7M2 1l3-3" stroke="#354e2c" stroke-width="1.5"/><path d="M-2 0l-1-3M0 0l1-5M2 0l2-2" stroke="#bac16c" stroke-width=".7"/></g>
    <g id="bf-bloom">
      <use href="#bf-tuft"/>
      <path d="M-4-3h1.7M0-5h1.7M3-2h1.7M-1-1h1.5" stroke="currentColor" stroke-width="1.7"/>
      <path d="M-4-4h1M0-6h1M3-3h1" stroke="#fff2be"/>
    </g>
    <g id="bf-caps">
      <ellipse cy="2" rx="8" ry="3" fill="url(#bf-shadow)"/>
      <path d="M-3 2l1-6M3 3v-4" stroke="#604524" stroke-width="3"/>
      <path d="M-3 1l1-5M3 2v-3" stroke="#f3dea5" stroke-width="1.5"/>
      <path d="M-7-3q3-8 9-2l1 2-5 1zM0-1q4-6 7 0l-4 1z" fill="#b54926" stroke="#632e17" stroke-width=".9"/>
      <path d="M-5-5h2M-1-4h1M2-2h2" stroke="#ffcc82" stroke-width="1.5"/>
    </g>
    <g id="bf-branch" fill="none" stroke-linecap="round">
      <path d="M-10 2l8-3 8 2 5-3M-4 0l3-5M4 0l2 4" stroke="#3d301e" stroke-width="2.4"/>
      <path d="M-10 1l8-3 8 2 5-3M-4-1l3-5" stroke="#bb9159" stroke-width="1"/>
      <path d="M-7 3l4-1M5 2h2" stroke="#667a31" stroke-width="2"/>
    </g>
    <g id="bf-fern">
      <path d="M0 3Q-9-6-12-3Q-6-7-2-3L-4-10Q0-8 1-3Q6-10 10-7L5-3 12-4 2 3Z" fill="#354b21"/>
      <path d="M-1 1l-8-5M0 1l-3-9M1 0l6-7M3 1l7-4" stroke="#a1b34f" stroke-width="1.4"/>
      <path d="M-6-3l-2-3M-2-5l2-2M5-4l3-1" stroke="#d6cb72"/>
    </g>
    <g id="bf-lilies">
      <path d="M0 1a5 3 0 1 1 1 1l-4-1zM4 5a3 2 0 1 1 1 0l-2-1z" fill="#8eab4f" stroke="#314e31" stroke-width=".8"/>
      <path d="M-7-1h4M3 3h2" stroke="#d5d681" stroke-width=".9"/>
      <path d="M-4-2l-2-3 3 1 2-3 1 4-2 2z" fill="#f4e7db"/>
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
      (pick < .18 ? 'gravel' : pick < .46 ? 'bloom' : pick < .51 ? 'branch' : pick < .56 ? 'caps' : 'tuft');
    // Flat stones can turn freely. Keep stems growing upward.
    const turn = Math.floor(art === 'gravel' ? rand() * 360 : rand() * 71 - 35);
    const scale = n(.76 + rand() * .24), flip = rand() < .5 ? -1 : 1;
    const color = ['#ffce48', '#fff9db', '#df8863', '#bca4e4'][Math.floor(rand() * 4)];
    const sway = (art === 'tuft' || art === 'bloom') && i === 0 && start < 2;
    if (sway) out += `<g class="bf-grass" style="animation-delay:-${start + 2 * scale}s">`;
    out += `<use class="bf-floor" href="#bf-${art}" color="${color}" transform="translate(${x} ${y}) rotate(${turn}) scale(${flip * scale} ${scale})"/>`;
    if (sway) out += '</g>';
  }
  return out;
}

function features(t, rand) {
  let out = '';
  if (t === 'swamp') {
    const offset = n(rand() * 9 - 4);
    out += `<ellipse rx="17" ry="12" fill="url(#bf-depth)"/><g transform="translate(${offset} 0)">
      <path class="bf-wave" d="M-11-4h6M1 3h9M-7 7h5" stroke="#cddec1" stroke-width=".8" opacity=".65"/></g>`;
    if (rand() < .65) out += `<use href="#bf-lilies" transform="translate(${offset} 0) scale(.78)"/>`;
    out += sprite('reeds', -30, n(-22 + offset), 28) + sprite('reeds', 8, n(-4 - offset), 24);
  } else if (t === 'rock') {
    const width = n(38 + rand() * 16);
    out += '<ellipse cx="9" cy="9" rx="26" ry="10" fill="url(#bf-shadow)"/>';
    out += sprite('rock', -width / 2, n(-width * .45), width);
    out += '<use href="#bf-gravel" transform="translate(-15 14)"/>';
  } else if (t === 'mountain') {
    out += '<ellipse cy="12" rx="25" ry="10" fill="url(#bf-shadow)"/><image class="terrain-sprite" href="assets/terrain/limestone-crag.png" x="-30" y="-38" width="60" height="60" style="image-rendering:pixelated"/>';
  } else if (t === 'forest') {
    const pine = rand() > .46, count = 1 + Math.floor(rand() * 3);
    const positions = count === 1 ? [0] : count === 2 ? [-10, 13] : [-14, 12, -2];
    for (let i = 0; i < count; i++) {
      const x = positions[i] + rand() * 6 - 3, y = 7 + i * 6 + rand() * 3;
      const tall = n((i === 0 ? 52 : 30) + rand() * 16);
      const tree = (i === 0 ? pine : rand() < .55) ? 'pine' : 'oak';
      const flip = rand() < .5 ? -1 : 1;
      out += `<g transform="translate(${n(x)} ${n(y)})">
        <ellipse cx="${n(tall * .23)}" cy="2" rx="${n(tall * .56)}" ry="${n(tall * .2)}" transform="rotate(16)" fill="url(#bf-shadow)"/>
        <g transform="scale(${flip} 1)"><g class="bf-tree" style="animation-delay:-${n(rand() * 5)}s">${sprite(tree, -tall / 2, n(-tall * .87), tall)}</g></g></g>`;
    }
    const item = ['caps', 'branch', 'fern'][Math.floor(rand() * 3)];
    out += `<use href="#bf-${item}" transform="translate(${rand() < .5 ? -17 : 16} 17) scale(.85)"/>`;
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
  const bend = .067 + rand() * .062;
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

// Shared water and soil under the grid. Draw each join once, across the common edge.
function wetlands(state, size) {
  let banks = '', pools = '';
  const { seed, tiles } = state;
  for (const tileKey of Object.keys(tiles)) {
    if (tiles[tileKey].t !== 'swamp') continue;
    const [c, r] = tileKey.split(',').map(Number);
    const [x, y] = toPixel(c, r, size), rand = random(seed + 43, c, r);
    const points = Array.from({ length: 14 }, (_, i) => {
      const a = i * Math.PI / 7, radius = size * (.57 + .26 * rand());
      return [x + radius * Math.cos(a), y + .82 * radius * Math.sin(a)];
    });
    const d = points.map(([a, b], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return `${n((a + u) / 2)} ${n((b + v) / 2)}Q${n(u)} ${n(v)} `;
    }).join('');
    const pool = 'M' + d + d.split('Q')[0] + 'Z';
    banks += `<path d="${pool}" stroke-width="5"/>`;
    pools += `<path d="${pool}"/>`;
    for (const [cx, cy] of edgeNeighbours(c, r).slice(0, 3)) {
      const other = tiles[key(cx, cy)];
      if (other?.t !== 'swamp' || other.h !== tiles[tileKey].h) continue;
      const [ex, ey] = toPixel(cx, cy, size), width = n(size * (.47 + rand() * .46));
      const link = `M${n(x)} ${n(y)}Q${n((x + ex) / 2 + rand() * 14 - 7)} ${n((y + ey) / 2 + rand() * 14 - 7)} ${n(ex)} ${n(ey)}`;
      banks += `<path d="${link}" fill="none" stroke-width="${width + 5}"/>`;
      pools += `<path class="bf-inlet" d="${link}" fill="none" stroke="#41655c" stroke-width="${width}"/>`;
    }
  }
  return pools ? `<g stroke-linejoin="round" stroke-linecap="round">
    <g fill="#817849" stroke="#a59b62" opacity=".78">${banks}</g>
    <g fill="#41655c">${pools}</g></g>` : '';
}

function meadow(seed, w, h) {
  const rand = random(seed, -33, -45);
  let out = '';
  for (let i = 0; i < 34; i++) {
    const x = n(rand() * w), y = n(rand() * h);
    out += `<ellipse cx="${x}" cy="${y}" rx="${n(34 + rand() * 65)}" ry="${n(14 + rand() * 42)}"
      transform="rotate(${n(rand() * 90 - 45)} ${x} ${y})" fill="url(#bf-${i % 3 ? 'moss' : 'earth'})" opacity=".48"/>`;
  }
  return out;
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
        // A broken turf lip and exposed roots follow the height change.
        const edge = f => [ax + (bx - ax) * f, ay + (by - ay) * f];
        let lip = '', strata = '', roots = '';
        for (let j = 0; j <= 10; j++) {
          const [xx, yy] = edge(j / 10), dy = n(stone() * 2.8);
          lip += `${j ? 'L' : 'M'}${n(xx)} ${n(yy + dy)}`;
          strata += `M${n(xx)} ${n(yy + dy + 1)}l${n(stone() * 3 - 1)} ${n((drop - dy) * (.34 + .54 * stone()))}`;
          if (stone() < .25) roots += `M${n(xx)} ${n(yy)}l-1.6 ${n(drop * .4)} 2 ${n(drop * .48)}`;
        }
        out += `<path d="${strata}" stroke="#aa8153" stroke-width="2" opacity=".65"/>
          <path d="${roots}" stroke="#39291b" fill="none" stroke-width="1.2"/>
          <path d="${lip}" stroke="#607637" stroke-width="3" fill="none"/>
          <path d="${lip}" stroke="#bbbf69" transform="translate(0 -1)" stroke-width="1" fill="none"/>`;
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

function butterflies(seed, w, h) {
  const rand = random(seed, -17, -18);
  return Array.from({ length: 3 }, (_, i) =>
    `<g transform="translate(${n(w * (.18 + .25 * i))} ${n(h * (.2 + .5 * rand()))})">
      <g class="bf-flight" style="animation-delay:-${i * 5}s"><path class="bf-wings" d="M0 0q-5-6-4 0l3 2 1-2q5-6 4 0l-3 2Z" fill="${i ? '#ffb747' : '#fcf6ce'}" stroke="#684120" stroke-width=".6"/></g></g>`
  ).join('');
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
  return `<g pointer-events="none" clip-path="url(#bf-frame)">${trees}${leafDrift(seed, w, h)}${butterflies(seed, w, h)}</g>`;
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
      : kind === 'stones' ? sprite('rock', 130, 0, 140)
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
  const frame = `x="${-w * .18}" y="${-size * 2.05}" width="${w * 1.36}" height="${h + size * 4.35}"`;
  const ground = `<clipPath id="bf-frame"><rect ${frame}/></clipPath><g pointer-events="none"><rect ${frame} fill="#828849"/>
    <defs><image id="bf-paint" width="1672" height="941" href="assets/terrain/dunmarrow.png"/></defs>
    <svg ${frame} viewBox="0 0 1672 816" preserveAspectRatio="none" overflow="hidden"><use href="#bf-paint"/></svg>
    ${roadside(state.seed, w, h, size)}
    <rect ${frame} fill="url(#bf-sun)"/><rect ${frame} fill="url(#bf-light)" opacity=".79"/></g>`;
  let base = '', grid = '', obstructions = ''; const details = [];
  for (let c = 0; c < state.cols; c++) for (let r = 0; r < state.rows; r++) {
    const tile = state.tiles[key(c, r)], [x, y] = toPixel(c, r, size), rand = random(state.seed, c, r);
    const points = corners(x, y, size);
    if (tile.t !== 'grass' && tile.t !== 'brush') obstructions += `<polygon points="${points}" fill="black"/>`;
    grid += `<polygon class="hex" data-k="${c},${r}" points="${points}" fill="transparent" style="stroke-width:.64;stroke-opacity:.30"/>`;
    if (tile.t !== 'grass') {
      const soft = ['swamp', 'forest', 'brush'].includes(tile.t);
      base += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${size * 1.52}" ry="${size * 1.32}" fill="url(#bf-${soft ? 'moss' : 'earth'})" opacity="${tile.t === 'brush' ? .55 : .88}"/>`;
    }
    if (tile.h) base += `<polygon points="${corners(x, y, size - 1)}" fill="#e9d08c" opacity="${n(tile.h * .055)}"/><path d="M${n(x - 11)} ${n(y + 19)}h${tile.h * 5}" stroke="#e7d9a3" stroke-width="1.4" opacity=".7"/>`;
    const art = tile.t === 'grass' || tile.t === 'brush' ? floorDetails(tile.t, rand)
      : `<g style="transform:scaleX(var(--actor-x,1))">${features(tile.t, rand)}</g>`;
    const canopy = tile.t === 'forest' || tile.t === 'mountain' ? `data-canopy="${key(c,r-1)}"` : '';
    details.push({ y, svg: `<g ${canopy} transform="translate(${n(x)} ${n(y)}) scale(${size / 30})" pointer-events="none">${art}</g>` });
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
  return definitions() + ground + `<g pointer-events="none">${meadow(state.seed, w, h)}${road}${base}${wetlands(state, size)}${relief(state, size)}</g>` +
    woodlandEdge(state.seed, w, h, size) + grid + details.sort((a, b) => a.y - b.y).map(d => d.svg).join('');
}
