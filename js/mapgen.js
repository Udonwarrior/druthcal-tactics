import { key, neighbors, distance, toPixel } from './hex.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));

// Returns { cols, rows, tiles: {key: {t, h}}, starts: {player: [[c,r]...], enemy: [...]}}, one start hex per fighter.
// biome: overrides for rules.map (blob counts and sizes), so a battle in the forest has more forest, and so on.
export function generateMap(seed, rules, terrain, biome, counts) {
  const m = { ...rules.map, ...(biome || {}) }, cols = m.cols, rows = m.rows;
  for (let attempt = 0; attempt < 50; attempt++) {
    const rand = rng(seed * 7919 + attempt);
    const tiles = {};
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) tiles[key(c, r)] = { t: 'grass', h: 0 };
    const anywhere = () => [Math.floor(rand() * cols), Math.floor(rand() * rows)];
    // Counts in the data are per 80 hexes or so; blobScale stretches them over the whole field (1.5 = half again).
    const amount = range => Math.floor(between(rand, range || [0, 0]) * (m.blobScale ?? 1) + rand());

    const blob = (count, size, paint, anchor = anywhere) => {
      for (let b = amount(count); b > 0; b--) {
        let cells = [anchor()];
        const n = between(rand, size);
        while (cells.length < n) {
          const [c, r] = cells[Math.floor(rand() * cells.length)];
          const nb = neighbors(c, r, cols, rows);
          const pick = nb[Math.floor(rand() * nb.length)];
          if (!cells.some(([a, b2]) => a === pick[0] && b2 === pick[1])) cells.push(pick);
        }
        cells.forEach(([c, r]) => paint(tiles[key(c, r)]));
      }
    };
    // Height: hills are level 1. Hill hexes ringed mostly by hill rise to 2 (a crown), and the middle of a big
    // crown to 3 (a summit), so ground climbs in steps rather than cliffs.
    blob(m.hillBlobs, m.hillBlobSize, t => { t.h = 1; });
    const raise = (lv, minRing) => Object.keys(tiles)
      .filter(k => { const [c, r] = k.split(',').map(Number); return tiles[k].h === lv && neighbors(c, r, cols, rows).filter(([nc, nr]) => tiles[key(nc, nr)].h >= lv).length >= minRing; })
      .forEach(k => { tiles[k].h = lv + 1; });
    if (rand() < (m.peakChance ?? 0)) raise(1, m.crownRing ?? 4);
    if (rand() < (m.summitChance ?? 0)) raise(2, m.summitRing ?? 3);
    // Mountains: impassable crags that block sight, rising from the hills where there are any.
    const hills = Object.keys(tiles).filter(k => tiles[k].h >= 1).map(k => k.split(',').map(Number));
    blob(m.mountainBlobs, m.mountainBlobSize, t => { t.t = 'mountain'; }, () => hills.length ? hills[Math.floor(rand() * hills.length)] : anywhere());
    blob(m.forestBlobs, m.forestBlobSize, t => { if (t.t === 'grass') t.t = 'forest'; });
    blob(m.swampBlobs, m.swampBlobSize, t => { if (!t.h) t.t = 'swamp'; });
    if (m.brushBlobs) blob(m.brushBlobs, m.brushBlobSize, t => { if (t.t === 'grass') t.t = 'brush'; });
    for (let i = amount(m.rocks); i > 0; i--) { const [c, r] = anywhere(); if (tiles[key(c, r)].t !== 'mountain') tiles[key(c, r)].t = 'rock'; }

    const starts = placeSides(rand, openGround(tiles, cols, rows, terrain), m, counts);
    if (starts) return { cols, rows, tiles, starts };
  }
  throw new Error('Could not build a map with room for both sides');
}

// The largest stretch of ground that can be walked end to end, so nobody starts walled off. Swamp is left out as a
// place to start, but still counts as a way through.
function openGround(tiles, cols, rows, terrain) {
  const seen = new Set();
  let best = [];
  for (const k0 of Object.keys(tiles)) {
    if (seen.has(k0) || !terrain[tiles[k0].t].passable) continue;
    const area = [k0.split(',').map(Number)];
    seen.add(k0);
    for (const [c, r] of area) for (const [nc, nr] of neighbors(c, r, cols, rows)) {
      const k = key(nc, nr);
      if (!seen.has(k) && terrain[tiles[k].t].passable) { seen.add(k); area.push([nc, nr]); }
    }
    if (area.length > best.length) best = area;
  }
  return best.filter(([c, r]) => tiles[key(c, r)].t !== 'swamp');
}

// Starting hexes for both sides, from rules.map "start". A line at a random angle splits the field with no man's land
// along it, so a side can start on any edge or corner. Each side then rolls its own formation, and its fighters are
// dealt to the hexes at random. Returns null if this field has no room.
function placeSides(rand, ground, m, { player, enemy }) {
  const S = m.start, at = ([c, r]) => toPixel(c, r, 1 / Math.sqrt(3)); // 1 = the distance between neighbouring hexes
  const [x0, y0] = at([0, 0]), [x1, y1] = at([m.cols - 1, m.rows - 1]);
  for (let tries = 0; tries < 40; tries++) {
    const angle = rand() * 2 * Math.PI, half = (S.gap[0] + rand() * (S.gap[1] - S.gap[0])) / 2, shift = (rand() * 2 - 1) * S.shift;
    const along = h => { const [x, y] = at(h); return (x - (x0 + x1) / 2) * Math.cos(angle) + (y - (y0 + y1) / 2) * Math.sin(angle) + shift; };
    const p = formation(rand, ground.filter(h => along(h) <= -half), player, S);
    const e = formation(rand, ground.filter(h => along(h) >= half), enemy, S);
    // The nearest foes shouldn't be a whole field apart: that's only extra walking.
    if (p && e && Math.min(...p.flatMap(a => e.map(b => distance(...a, ...b)))) <= S.maxGap) return { player: p, enemy: e };
  }
  return null;
}

const shuffle = (rand, list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// One side's hexes. A formation is some number of groups, each kept within "radius" hexes of its own middle (no radius:
// anywhere on this side), with fighters at least "spacing" apart where there's room.
function formation(rand, zone, count, S) {
  if (zone.length < count) return null;
  const all = Object.values(S.formations);
  let roll = rand() * all.reduce((n, f) => n + f.chance, 0);
  const f = all.find(x => (roll -= x.chance) < 0) || all[0];
  const groups = Math.min(f.groups || 1, count), middles = [], spots = [];
  for (let i = 0; i < groups; i++) {
    // Later groups form up well away from the first.
    const order = shuffle(rand, zone), away = h => Math.min(...middles.map(q => distance(...h, ...q)));
    middles.push(order.find(h => away(h) >= (f.apart || 0)) || order.reduce((a, b) => away(b) > away(a) ? b : a));
  }
  for (let i = 0; i < count; i++) {
    const mid = middles[i % groups];
    const free = shuffle(rand, zone.filter(h => !spots.some(q => q[0] === h[0] && q[1] === h[1])));
    const clear = h => spots.every(q => distance(...h, ...q) >= f.spacing), near = h => distance(...h, ...mid);
    spots.push(free.find(h => clear(h) && near(h) <= (f.radius ?? Infinity)) || free.reduce((a, b) => near(b) < near(a) ? b : a));
  }
  return shuffle(rand, spots);
}
