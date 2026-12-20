// Enemy bands (data/bands.json): which band you face and what it fields, rolled from weighted pools.
import { rng } from './mapgen.js';
export { rng };

const tplOf = (D, id) => D.characters.enemies.find(e => e.id === id);
const weighted = (rand, items, w) => {
  let r = rand() * items.reduce((n, x) => n + w(x), 0);
  for (const x of items) { r -= w(x); if (r < 0) return x; }
  return items[items.length - 1];
};

export const bandOf = (D, id) => D.bands.bands[id] || D.bands.bands.hobgoblins;

export function pickBand(D, rand) {
  const ids = Object.keys(D.bands.chance);
  return weighted(rand, ids, id => D.bands.chance[id]);
}

// How a band reads in a sentence: "a hobgoblin band", "the pack of feral beasts" (bands.json "noun" overrides the name).
export const bandNoun = (D, id) => bandOf(D, id).noun || bandOf(D, id).name.toLowerCase();

// The leader (if the band has one) plus others drawn by weight, each type capped at its max (caps are ignored if the
// pool runs out). "sizeAdjust" shifts the count for bands whose fighters are much weaker or stronger than a hobgoblin.
export function rollLineup(D, bandId, size, rand) {
  const b = bandOf(D, bandId), out = b.leader ? [{ ...tplOf(D, b.leader) }] : [], count = {};
  if (b.fixed) return b.fixed.map(id => ({ ...tplOf(D, id) }));
  size = Math.max(3, size + (b.sizeAdjust || 0));
  while (out.length < size) {
    const open = b.pool.filter(p => (count[p.id] || 0) < p.max);
    const p = weighted(rand, open.length ? open : b.pool, x => x.weight);
    count[p.id] = (count[p.id] || 0) + 1;
    out.push({ ...tplOf(D, p.id) });
  }
  return out;
}

// The original fixed six hobgoblins, used when nothing else is asked for (keeps the balance sim comparable).
export const classicLineup = D => D.bands.bands.hobgoblins.classic.map(id => ({ ...tplOf(D, id) }));

// "captain, 3 spearmen, 2 crossbows": a scout's summary of a lineup, without the band's own name in front.
export function lineupSummary(D, bandId, lineup) {
  if (bandOf(D, bandId).fixed) return lineup.map(e => e.name).join(", ");
  const one = bandOf(D, bandId).one, n = new Map();
  for (const e of lineup) {
    const name = e.name.toLowerCase().startsWith(one + ' ') ? e.name.slice(one.length + 1) : e.name.toLowerCase();
    n.set(name, (n.get(name) || 0) + 1);
  }
  const plural = w => w.endsWith('man') ? w.slice(0, -3) + 'men' : w.endsWith('wolf') ? w.slice(0, -1) + 'ves' : w + 's';
  return [...n].map(([w, k]) => k > 1 ? `${k} ${plural(w)}` : w).join(', ');
}
