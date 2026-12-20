// Run with node tools/terrain-art-test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderBattlefield } from '../js/battlefield-art.js';
const names = ['grass', 'brush', 'forest', 'swamp', 'rock', 'mountain'];
const state = { cols: 6, rows: 1, seed: 12345, tiles: Object.fromEntries(names.map((t, c) => [`${c},0`, { t, h: c % 3 }])) };
const before = JSON.stringify(state), markup = renderBattlefield(state, 30);
assert.equal((markup.match(/dunmarrow\.png/g) || []).length, 1);
assert.ok(markup.indexOf('wagon-track') < markup.indexOf('class="hex"'));
assert.ok(!/NaN|Infinity|undefined/.test(markup));
assert.equal((markup.match(/class="bf-leaf"/g) || []).length, 12);
assert.notEqual(markup, renderBattlefield({ ...state, seed: 12346 }, 30));
assert.equal(markup, renderBattlefield(state, 30), 'Decoration must be repeatable');
assert.equal(JSON.stringify(state), before, 'Drawing must not change the match');
assert.equal((markup.match(/class="hex"/g) || []).length, 6, 'Every hex remains clickable');
for (let c = 0; c < 6; c++) assert.ok(markup.includes(`data-k="${c},0"`));
const arrangements = new Set();
for (let seed = 0; seed < 96; seed++) {
  const svg = renderBattlefield({ ...state, seed }, 30);
  const props = [...svg.matchAll(/data-roadside="(\w+)" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
  const kinds = props.map(p => p[1]);
  assert.equal(props.length, 3);
  assert.equal(new Set(kinds).size, 3);
  arrangements.add(kinds.join(','));
  const bottom = Math.sqrt(3) * 30 * (state.rows + .5);
  let end = 0;
  for (const [, , x, y, width, height] of props) {
    assert.ok(+x >= end && +y > bottom);
    end = +x + +width;
    assert.ok(end <= 285.01 && +y + +height <= bottom + 69.01);
  }
}
assert.ok(arrangements.size >= 16);
console.log('Roadside arrangements over 96 seeds:', arrangements.size);
const normals = Array.from({ length: 6 }, (_, i) => (i + .5) * Math.PI / 3);
const edges = new Set(), turns = new Set();
for (const t of ['grass', 'brush']) {
  for (let seed = 0; seed < 48; seed++) {
    const single = renderBattlefield({ cols: 1, rows: 1, seed, tiles: { '0,0': { t, h: 0 } } }, 30);
    const props = [...single.matchAll(/class="bf-floor"[^>]+translate\(([-.\d]+) ([-.\d]+)\) rotate\((-?\d+)\)/g)];
    assert.ok(t === 'brush' ? props.length === 6 : [1, 2].includes(props.length));
    const used = new Set();
    for (const [, x, y, turn] of props) {
      const distances = normals.map(a => x * Math.cos(a) + y * Math.sin(a));
      const radius = Math.max(...distances), edge = distances.indexOf(radius);
      assert.ok(radius >= 18.98 && radius <= 20.82, 'Floor detail should sit near a hex edge');
      assert.ok(!used.has(edge), 'Avoid piling decorations on one side');
      used.add(edge); edges.add(edge); turns.add(turn);
    }
  }
  assert.equal(edges.size, 6);
  assert.ok(turns.size > 10);
  edges.clear(); turns.clear();
}
const ids = new Set([...markup.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
for (const m of markup.matchAll(/(?:url\(#|href="#)([^)"\s]+)/g)) assert.ok(ids.has(m[1]), `Missing SVG reference ${m[1]}`);
const files = [...new Set([...markup.matchAll(/href="(assets\/[^"]+)"/g)].map(m => m[1]))];
assert.equal(files.length, 3);
for (const f of files) {
  const bytes = readFileSync(new URL('../' + f, import.meta.url));
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  const dims = f.endsWith('dunmarrow.png') ? [1672, 941] : [1254, 1254];
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], dims);
}
console.log('PASS: six terrain types, deterministic art, unchanged state, clickable hexes, valid references and three PNG assets.');

const marsh = { cols: 1, rows: 2, seed: 47, tiles: {
  '0,0': { t: 'swamp', h: 0 }, '0,1': { t: 'swamp', h: 0 }
} };
const joined = renderBattlefield(marsh, 30);
assert.equal((joined.match(/class="bf-inlet"/g) || []).length, 1);
assert.equal((joined.match(/class="hex"/g) || []).length, 2);
marsh.tiles['0,1'].h = 1;
assert.ok(!renderBattlefield(marsh, 30).includes('bf-inlet'));
assert.ok(markup.includes('data-canopy="2,-1"'));
console.log('PASS: shared water stops at cliffs and canopies identify the hex behind them.');
