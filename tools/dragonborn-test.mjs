// Run with node tools/dragonborn-test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rollLineup } from '../js/bands.js';
import { newMatch, useSkill, skillsOf, damageFor } from '../js/game.js';

const D = {};
for (const name of ['characters', 'bands', 'rules', 'armour', 'traits', 'terrain', 'weapons']) {
  D[name] = JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
}
const squad = rollLineup(D, 'dragonborn', 6, Math.random);
assert.deepEqual(squad.map(t => t.id), ['rankor', 'frekdo']);
assert.equal(D.bands.chance.dragonborn, undefined);
for (const side of ['player', 'enemy']) {
  const s = newMatch(D, 331, side === 'player' ? { squad } : { enemies: squad, band: 'dragonborn' });
  const [r, f] = s.units.filter(t => t.side === side);
  const foe = s.units.find(t => t.side !== side);
  const [punch, kick, ward] = skillsOf(D, f);
  const [rake] = skillsOf(D, r);
  const damage = () => damageFor(D, r, foe, rake, 45, false).hp;
  const normal = damage();
  foe.hp = 1;
  assert.ok(damage() > normal);
  foe.hp = foe.maxHp;
  useSkill(D, s, f, ward, r);
  assert.equal(r.fx.wardBy, f.uid);
  const strike = (k, roll) => useSkill(D, s, f, k, foe, () => roll, true)[0];
  assert.equal(strike(punch, .999).animation, 'punch');
  assert.equal(strike(kick, 0).animation, 'kick');
  assert.ok(foe.fx.dazed);
}
console.log('PASS: both sides, wounded-target bonus, ward, attack clips and daze.');
