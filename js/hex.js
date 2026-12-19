// Flat-top hexes in an "odd-q" rectangular layout: odd columns sit half a hex lower.
export const key = (c, r) => c + ',' + r;
export const unkey = k => k.split(',').map(Number);

const toCube = (c, r) => { const x = c, z = r - (c - (c & 1)) / 2; return [x, -x - z, z]; };
const fromCube = (x, y, z) => [x, z + (x - (x & 1)) / 2];
const CUBE_DIRS = [[1, -1, 0], [1, 0, -1], [0, 1, -1], [-1, 1, 0], [-1, 0, 1], [0, -1, 1]];

export function neighbors(c, r, cols, rows) {
  const [x, y, z] = toCube(c, r);
  const out = [];
  for (const [dx, dy, dz] of CUBE_DIRS) {
    const [nc, nr] = fromCube(x + dx, y + dy, z + dz);
    if (nc >= 0 && nr >= 0 && nc < cols && nr < rows) out.push([nc, nr]);
  }
  return out;
}

export function distance(c1, r1, c2, r2) {
  const a = toCube(c1, r1), b = toCube(c2, r2);
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

// Hexes on the straight line between two hexes, endpoints excluded. A line that runs exactly along hex edges could
// go either way: nudge = +1e-6 or -1e-6 picks the side (line of sight tries both).
export function line(c1, r1, c2, r2, nudge = 1e-6) {
  const a = toCube(c1, r1), b = toCube(c2, r2);
  const n = distance(c1, r1, c2, r2), out = [];
  for (let i = 1; i < n; i++) {
    const t = i / n, f = j => a[j] + (b[j] - a[j]) * t + nudge * (j === 2 ? -2 : 1);
    let x = Math.round(f(0)), y = Math.round(f(1)), z = Math.round(f(2));
    const dx = Math.abs(x - f(0)), dy = Math.abs(y - f(1)), dz = Math.abs(z - f(2));
    if (dx > dy && dx > dz) x = -y - z; else if (dy > dz) y = -x - z; else z = -x - y;
    out.push(fromCube(x, y, z));
  }
  return out;
}

export function toPixel(c, r, s) {
  return [s * 1.5 * c + s, Math.sqrt(3) * s * (r + 0.5 * (c & 1)) + Math.sqrt(3) * s / 2];
}

export function corners(cx, cy, s) {
  const pts = [];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; pts.push((cx + s * Math.cos(a)).toFixed(1) + ',' + (cy + s * Math.sin(a)).toFixed(1)); }
  return pts.join(' ');
}
