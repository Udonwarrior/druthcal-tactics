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
