import { rng, pickBand, rollLineup } from './bands.js';

// Campaign: a persistent roster that carries XP, level boosts, injuries and gear between battles.
// Pure functions on plain JSON, so the state can live in localStorage.

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));

export function newCampaign(D) {
  return {
    v: 1, battle: 0, wins: 0, losses: 0, stash: [], seed: 1 + Math.floor(Math.random() * 1e9),
    roster: D.characters.squad.map(t => ({
      id: t.id, xp: 0, level: 1, boosts: {}, perks: [], pending: [], injuries: [], kills: 0, battles: 0,
      gear: { weapon: t.weapon, offHand: t.offHand || null, armour: t.armour }
    })),
    last: null
  };
}

// Older saves: pending picks were bare arrays of boost ids, and heroes had no perks.
export function migrate(camp) {
  camp.seed ||= 1 + Math.floor(Math.random() * 1e9);
  for (const h of camp.roster) {
    h.perks ||= [];
    h.pending = h.pending.map(p => Array.isArray(p) ? { kind: 'boost', ids: p } : p);
  }
  return camp;
}

// Heroes still with the company. A hero left on the field stays in the roster as a memorial (dead: true).
export const living = camp => camp.roster.filter(h => !h.dead);

export const levelFor = (D, xp) => { const L = D.campaign.levels; let n = 1; while (n < L.length && xp >= L[n]) n++; return n; };
export const nextLevelXp = (D, level) => D.campaign.levels[level] ?? null;

// The hero template for battle: base stats + level boosts + injury penalties, wearing campaign gear.
export function heroTemplate(D, camp, h) {
  const base = D.characters.squad.find(t => t.id === h.id);
  const t = { ...base, weapon: h.gear.weapon, offHand: h.gear.offHand, armour: h.gear.armour, traits: [...(base.traits || []), ...h.perks] };
  for (const [stat, v] of Object.entries(h.boosts)) t[stat] = (t[stat] || 0) + v;
  for (const inj of h.injuries) for (const [stat, v] of Object.entries(D.campaign.injuries[inj.id].mods)) t[stat] = (t[stat] || 0) + v;
  return t;
}

export function battleOptions(D, camp) {
  const S = D.campaign.scaling, n = camp.battle;
  const bonus = Math.min(S.skillCap, n * S.skillPerBattle);
  // The foe for battle n is fixed by the campaign seed, so the camp can scout it before the fight.
  const rand = rng(camp.seed + 7919 * (n + 1)), band = pickBand(D, rand);
  // How many: a random count from this battle's range ("enemyCount", the last range repeats).
  const R = D.campaign.enemyCount, size = between(rand, R[Math.min(n, R.length - 1)]);
  const enemies = rollLineup(D, band, size, rand);
  enemies.forEach(e => { e.melee += bonus; e.ranged += bonus; });
  return { mode: 'campaign', band, bonus, squad: living(camp).map(h => heroTemplate(D, camp, h)), enemies };
}

// What a slot can hold, from the stash plus what is worn now.
export function slotOptions(D, camp, h, slot) {
  const base = D.characters.squad.find(t => t.id === h.id);
  const ok = key => {
    if (slot === 'armour') return !!D.armour.pieces[key];
    const w = D.weapons[key];
    if (!w) return false;
    if (slot === 'offHand') return !!w.offHand && D.weapons[h.gear.weapon].hands !== 2;
    return !w.offHand && w.damage && (!w.magic || base.caster);
  };
  const keys = [...new Set([h.gear[slot], ...camp.stash].filter(k => k && ok(k)))];
  return keys;
}

// Swap a slot to an item from the stash. The old item goes back into the stash.
export function equip(D, camp, heroId, slot, key) {
  const h = camp.roster.find(x => x.id === heroId);
  if (!h || h.gear[slot] === key) return;
  if (key) { const i = camp.stash.indexOf(key); if (i < 0) return; camp.stash.splice(i, 1); }
  if (h.gear[slot]) camp.stash.push(h.gear[slot]);
  h.gear[slot] = key || null;
  // A two-handed weapon frees the off hand.
  if (slot === 'weapon' && key && D.weapons[key].hands === 2 && h.gear.offHand) { camp.stash.push(h.gear.offHand); h.gear.offHand = null; }
}

// Does a perk fit the hero's gear right now? ("requires" in traits.json)
export function perkFits(D, h, id) {
  const req = D.traits[id].requires, w = D.weapons[h.gear.weapon], cls = D.armour.pieces[h.gear.armour]?.class;
  if (!req) return true;
  if (req === 'light' || req === 'heavy') return cls === req;
  if (req === 'ranged') return !!w?.ranged;
  if (req === 'melee') return !w?.ranged;
  if (req === 'bow') return h.gear.weapon === 'bow';
  if (req === 'shield') return h.gear.offHand === 'shield';
  return true;
}

// Up to n perks the hero could take now: not owned (as a perk or a starting trait) and fitting their gear.
export function perkChoices(D, h, n, rand = Math.random) {
  const base = D.characters.squad.find(t => t.id === h.id);
  const owned = new Set([...(base.traits || []), ...h.perks]);
  return Object.keys(D.traits).filter(id => D.traits[id].perk && !owned.has(id) && perkFits(D, h, id))
    .sort(() => rand() - 0.5).slice(0, n);
}

// Take one pick from the hero's next pending level-up: a perk or a stat boost.
export function choose(D, camp, heroId, kind, id) {
  const h = camp.roster.find(x => x.id === heroId), p = h?.pending[0];
  if (!p || p.kind !== kind || !p.ids.includes(id)) return;
  if (kind === 'perk') h.perks.push(id);
  else { const b = D.campaign.boosts[id]; h.boosts[b.stat] = (h.boosts[b.stat] || 0) + b.value; }
  h.pending.shift();
}

// After a campaign battle: XP, level-ups, injuries for anyone who fell, loot. Returns a report for the screen.
export function settle(D, camp, s, rand = Math.random) {
  const C = D.campaign, won = s.result === 'win', ran = !won && s.retreat === 'player';
  const rep = { won, ran, heroes: [], loot: [], lost: [], over: false };
  camp.battle++; won ? camp.wins++ : camp.losses++;
  for (const h of living(camp)) {
    const u = s.units.find(x => x.side === 'player' && x.id === h.id);
    if (!u) continue;
    const line = { id: h.id, name: u.name, xp: 0, kills: u.kills || 0, levelUps: 0, fell: false, lost: false, escaped: ran && u.fled, injury: null, healed: [] };
    // Old injuries heal with time.
    h.injuries.forEach(i => { i.battles--; });
    line.healed = h.injuries.filter(i => i.battles <= 0).map(i => C.injuries[i.id].name);
    h.injuries = h.injuries.filter(i => i.battles > 0);
    const fell = !u.alive && !u.fled;
    line.fell = fell;
    // Fleeing the field earns nothing. Otherwise: XP per kill, plus a share for the win or the loss.
    line.xp = ran ? 0 : (u.kills || 0) * C.xp.kill + (u.fled ? C.xp.fled : won ? C.xp.win : C.xp.loss);
    // Whoever falls where the enemy keeps the field is left there for good: after fleeing always,
    // after an outright defeat when lostOnDefeat is on. Their gear goes with them.
    if (fell && !won && (ran || C.lostOnDefeat)) {
      h.dead = true; h.diedIn = camp.battle; h.kills += u.kills || 0; h.battles++;
      line.lost = true; rep.lost.push(u.name); rep.heroes.push(line);
      continue;
    }
    // A fallen hero is carried off the field. Most come back with an injury; the lucky ones only need a night's rest.
    if (fell && rand() < (C.injuryChance ?? 1)) {
      const free = Object.keys(C.injuries).filter(id => !h.injuries.some(i => i.id === id));
      const id = pick(rand, free.length ? free : Object.keys(C.injuries));
      h.injuries.push({ id, battles: C.injuryBattles });
      line.injury = C.injuries[id].name;
    }
    const before = h.level;
    h.xp += line.xp; h.kills += u.kills || 0; h.battles++;
    h.level = levelFor(D, h.xp);
    // Each level: pick one perk and one stat boost.
    for (let n = before; n < h.level; n++) {
      const perks = perkChoices(D, { ...h, perks: [...h.perks, ...h.pending.filter(p => p.kind === 'perk').flatMap(p => p.ids)] }, C.perkChoices ?? 3, rand);
      if (perks.length) h.pending.push({ kind: 'perk', ids: perks });
      h.pending.push({ kind: 'boost', ids: Object.keys(C.boosts).sort(() => rand() - 0.5).slice(0, C.boostChoices) });
    }
    line.levelUps = h.level - before;
    rep.heroes.push(line);
  }
  if (won) {
    // Loot comes off the fallen enemies: their weapons, shields and armour.
    const dead = s.units.filter(u => u.side === 'enemy' && !u.alive && !u.fled);
    const drops = dead.flatMap(u => [u.weapon, u.offHand, u.armour].filter(Boolean));
    for (let n = between(rand, C.loot.rollsOnWin); n > 0 && drops.length; n--) {
      if (rand() > C.loot.dropChance) continue;
      const key = drops.splice(Math.floor(rand() * drops.length), 1)[0];
      camp.stash.push(key); rep.loot.push(key);
    }
  }
  rep.over = camp.over = living(camp).length === 0;
  camp.last = rep;
  return rep;
}

export const itemName = (D, key) => key ? (D.weapons[key]?.name || D.armour.pieces[key]?.name || key) : 'None';
