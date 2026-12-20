import { key, neighbors } from './hex.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));

// Returns { cols, rows, tiles: {key: {t, h}}, deploy: {player: [[c,r]...], enemy: [...]}}
// biome: overrides for rules.map (blob counts and sizes), so a battle in the forest has more forest, and so on.
export function generateMap(seed, rules, terrain, biome) {
  const m = { ...rules.map, ...(biome || {}) }, cols = m.cols, rows = m.rows;
  for (let attempt = 0; attempt < 50; attempt++) {
    const rand = rng(seed * 7919 + attempt);
    const tiles = {};
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) tiles[key(c, r)] = { t: 'grass', h: 0 };
    const inDeploy = c => c < m.deployCols || c >= cols - m.deployCols;
    const middle = () => [m.deployCols + Math.floor(rand() * (cols - 2 * m.deployCols)), Math.floor(rand() * rows)];

    const blob = (count, size, paint, anchor = middle) => {
      for (let b = between(rand, count || [0, 0]); b > 0; b--) {
        let cells = [anchor()];
        const n = between(rand, size);
        while (cells.length < n) {
          const [c, r] = cells[Math.floor(rand() * cells.length)];
          const nb = neighbors(c, r, cols, rows).filter(([nc]) => !inDeploy(nc));
          if (!nb.length) break;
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
    const hills = Object.keys(tiles).filter(k => tiles[k].h >= 1 && !inDeploy(+k.split(',')[0])).map(k => k.split(',').map(Number));
    blob(m.mountainBlobs, m.mountainBlobSize, t => { t.t = 'mountain'; }, () => hills.length ? hills[Math.floor(rand() * hills.length)] : middle());
    blob(m.forestBlobs, m.forestBlobSize, t => { if (t.t === 'grass') t.t = 'forest'; });
    blob(m.swampBlobs, m.swampBlobSize, t => { if (!t.h) t.t = 'swamp'; });
    if (m.brushBlobs) blob(m.brushBlobs, m.brushBlobSize, t => { if (t.t === 'grass') t.t = 'brush'; });
    for (let i = between(rand, m.rocks); i > 0; i--) { const [c, r] = middle(); if (tiles[key(c, r)].t !== 'mountain') tiles[key(c, r)].t = 'rock'; }

    // Deployment hexes: one strip on each edge.
    const player = [], enemy = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      if (c < m.deployCols) player.push([c, r]);
      else if (c >= cols - m.deployCols) enemy.push([c, r]);
    }
    if (connected(tiles, cols, rows, player[0], enemy[0], terrain)) return { cols, rows, tiles, deploy: { player, enemy }, rand };
  }
  throw new Error('Could not build a connected map');
}

function connected(tiles, cols, rows, from, to, terrain) {
  const seen = new Set([key(...from)]), q = [from];
  while (q.length) {
    const [c, r] = q.shift();
    if (c === to[0] && r === to[1]) return true;
    for (const [nc, nr] of neighbors(c, r, cols, rows)) {
      const k = key(nc, nr);
      if (!seen.has(k) && terrain[tiles[k].t].passable) { seen.add(k); q.push([nc, nr]); }
    }
  }
  return false;
}

// Team placement: a random anchor hex in the zone, then the hexes nearest it, so the team starts grouped.
export function place(rand, zone, count, dist) {
  const [ac, ar] = zone[Math.floor(rand() * zone.length)];
  return zone
    .map(h => ({ h, d: dist(ac, ar, h[0], h[1]) + rand() * 0.9 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, count)
    .map(x => x.h);
}
