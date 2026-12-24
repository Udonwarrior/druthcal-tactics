// Enemy bands (data/bands.json): which band you face and what it fields, rolled from weighted pools.
import { rng } from './mapgen.js';
import { teamStrength } from './strength.js';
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

// ---------- matched parties ----------
// A party is { lineup: [ids], level }. Its fighters gain a little of everything per level (bands.json "match.perLevel").
export function levelled(D, t, level = 0) {
  if (!level) return { ...t };
  const out = { ...t };
  for (const [stat, v] of Object.entries(D.bands.match.perLevel)) out[stat] = (t[stat] || 0) + v * level;
  return out;
}
export const fieldParty = (D, p) => p.lineup.map(id => tplOf(D, id)).filter(Boolean).map(t => levelled(D, t, p.level));
export const partyStrength = (D, p) => teamStrength(D, fieldParty(D, p));
// What a scout can say about their level, without a number.
export const rank = level => level >= 5 ? 'battle-hardened' : level >= 2 ? 'seasoned' : '';

// Roll a party of about the target strength. First a group size (bands.json "match.groups": a few hard fighters, a
// band, a company, or a horde of weak ones), then fighters, then the level that brings them closest to the target.
// A small group may fall short of a strong company ("mayFallShort"): those are the easy pickings.
export function rollParty(D, bandId, target, rand) {
  const b = bandOf(D, bandId), M = D.bands.match, groups = Object.values(M.groups);
  let best = null, open = groups;
  while (open.length) {
    const g = weighted(rand, open, x => x.chance), first = open === groups;
    open = open.filter(x => x !== g);
    let mine = null;
    for (let i = 0; i < M.tries; i++) {
      const size = g.size[0] + Math.floor(rand() * (g.size[1] - g.size[0] + 1));
      const p = fitLevel(D, { lineup: rollMix(D, b, size, g.weak[0] + rand() * (g.weak[1] - g.weak[0]), rand), level: 0 }, target, g.maxLevel);
      const off = Math.abs(partyStrength(D, p) / target - 1);
      if (off <= M.tolerance) return p;
      if (!mine || off < mine.off) mine = { p, off };
    }
    if (first && g.mayFallShort && partyStrength(D, mine.p) < target) return mine.p;
    if (!best || mine.off < best.off) best = mine;
  }
  return best.p;
}
// Fighters by weight: a share of them from the band's weak pool, the rest from its main pool.
function rollMix(D, b, size, weakShare, rand) {
  const out = b.leader ? [b.leader] : [], count = {}, weak = Math.round(size * weakShare);
  while (out.length < size) {
    const pool = b.weak && size - out.length <= weak ? b.weak : b.pool;
    const free = pool.filter(p => (count[p.id] || 0) < (p.max ?? Infinity));
    const p = weighted(rand, free.length ? free : pool, x => x.weight);
    count[p.id] = (count[p.id] || 0) + 1;
    out.push(p.id);
  }
  return out;
}
function fitLevel(D, p, target, maxLevel) {
  let best = p, off = Math.abs(partyStrength(D, p) - target);
  for (let level = 1; level <= maxLevel; level++) {
    const q = { ...p, level }, d = Math.abs(partyStrength(D, q) - target);
    if (d >= off) break;
    best = q; off = d;
  }
  return best;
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
  const plural = w => w.endsWith('man') ? w.slice(0, -3) + 'men' : w.endsWith('wolf') ? w.slice(0, -1) + 'ves' : w.endsWith('y') ? w.slice(0, -1) + 'ies' : w + 's';
  return [...n].map(([w, k]) => k > 1 ? `${k} ${plural(w)}` : w).join(', ');
}
