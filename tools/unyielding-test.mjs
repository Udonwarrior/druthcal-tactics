// Run with node tools/unyielding-test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rollLineup, lineupSummary } from '../js/bands.js';
import { newMatch, useSkill } from '../js/game.js';

const D = {};
for (const name of ['characters', 'bands', 'rules', 'armour', 'traits', 'terrain', 'weapons']) {
  D[name] = JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
}
const squad = rollLineup(D, 'unyielding', 8, Math.random);
assert.deepEqual(squad.map(t => t.id), ['kargan', 'vesha', 'drogan']);
assert.equal(lineupSummary(D, 'unyielding', squad), 'Kargan Veyr, Vesha Korr, Drogan Ashhand');
assert.equal(D.bands.chance.unyielding, undefined);
for (const side of ['player', 'enemy']) {
  const s = newMatch(D, 314, side === 'player' ? { squad } : { enemies: squad, band: 'unyielding' });
  const trio = s.units.filter(u => u.side === side);
  assert.equal(trio.length, 3);
  assert.deepEqual(trio.filter(u => u.leader).map(u => u.id), ['kargan']);
  const a = s.units.find(u => u.side !== side);
  for (const t of trio) {
    t.hp = 1;
    t.body = t.head = 0;
    const strike = () => useSkill(D, s, a, D.weapons[a.weapon].skills[0], t, () => 0, true);
    assert.ok(strike().some(e => e.text === 'Relentless Endurance'));
    assert.equal(t.hp, 1);
    assert.ok(t.alive);
    assert.ok(strike().some(e => e.type === 'death'));
    assert.equal(t.alive, false);
  }
}
console.log('PASS: fixed trio, both sides, one survival per fighter.');
