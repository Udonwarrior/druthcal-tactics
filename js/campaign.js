import { rng, pickBand, rollParty, fieldParty } from './bands.js';
import { teamStrength } from './strength.js';
import { newWorld, day, toScaleMap, targetFor } from './world.js';

// Campaign: a persistent roster that carries XP, level boosts, injuries and gear between battles.
// Pure functions on plain JSON, so the state can live in localStorage.

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));

// A fresh roster entry: level 1, no XP, wearing its template's gear. Named heroes have no base (characters.json holds them).
const entry = (t, base) => ({ id: t.id, ...(base ? { base } : {}), xp: 0, level: 1, boosts: {}, perks: [], pending: [], injuries: [], kills: 0, battles: 0,
  gear: { weapon: t.weapon, offHand: t.offHand || null, helmet: t.helmet || null, armour: t.armour } });

// A new campaign starts with the company picked on the new-game screen (a draft from startDraft), or with every named hero.
export function newCampaign(D, draft) {
  return {
    v: 1, battle: 0, wins: 0, losses: 0, stash: [], helmets: true, seed: 1 + Math.floor(Math.random() * 1e9),
    roster: draft ? draft.roster : D.characters.squad.map(t => entry(t)), nextRecruit: draft?.nextRecruit || 0,
    last: null
  };
}

// Recruits waiting in camp for hire. Rolled fresh after every battle.
export function restock(D, camp, rand = Math.random) {
  camp.market = [];
  for (let i = 0; i < (D.campaign.gold.market ?? 3); i++) camp.market.push(makeRecruit(D, camp, rand));
}
// With no draft (the sims), the company is rolled at random, as if the player took the first offer.
export function startCampaign(D, rand = Math.random, draft = startDraft(D, rand)) {
  const camp = newCampaign(D, draft);
  camp.gold = D.campaign.gold.start;
  restock(D, camp, rand);
  if (D.world) { camp.world = newWorld(D, rand, might(D, camp).full); startUpkeep(D, camp); }
  return camp;
}

// ---------- new-game draft ----------
// Every new game offers a random company (recruits.json "start": size, swaps, pool weights). The player can swap a
// few of them for another roll before setting out. A draft looks like a camp (roster, nextRecruit) so the
// recruit rolls share their name and id bookkeeping.
export function startDraft(D, rand = Math.random) {
  const S = D.recruits.start, draft = { roster: [], nextRecruit: 0, swaps: S.swaps ?? 0 };
  for (let i = 0; i < (S.size ?? 3); i++) draft.roster.push(candidate(D, draft, rand));
  return draft;
}
export function swapDraft(D, draft, i, rand = Math.random) {
  if (!(draft.swaps > 0) || !draft.roster[i]) return false;
  const old = draft.roster[i];
  draft.roster[i] = candidate(D, draft, rand, old);
  draft.swaps--;
  return true;
}
// One candidate from the start pool: a named hero not already offered, or a recruit.
function candidate(D, draft, rand, old) {
  const offered = new Set([...draft.roster.map(h => h.id), old?.id]);
  const src = rollSource(D, rand, D.recruits.start.pool, offered);
  if (src.kind === 'hero') return entry(heroTemplates(D).find(t => t.id === src.id));
  // Founding members who aren't named heroes have seen a few fights: they start at start.level, with its
  // perk and stat picks waiting to be made in camp.
  const h = makeRecruit(D, draft, rand, src), lv = D.recruits.start.level || 1;
  if (lv > 1) { h.xp = D.campaign.levels[lv - 1]; h.level = lv; levelUp(D, h, 1, rand); }
  return h;
}
// Pick where a fighter comes from: a weighted kind (hero, background, foe, beast), then one of its kind at random.
function rollSource(D, rand, pool, skip = new Set()) {
  const R = D.recruits, ids = {
    hero: heroTemplates(D).map(t => t.id).filter(id => !skip.has(id)),
    background: Object.keys(R.backgrounds), foe: Object.keys(R.foes || {}), beast: Object.keys(R.beasts || {})
  };
  const kinds = Object.entries(pool || { background: 1 }).filter(([k, w]) => w > 0 && ids[k]?.length);
  let roll = rand() * kinds.reduce((n, [, w]) => n + w, 0);
  const [kind] = kinds.find(([, w]) => (roll -= w) < 0) || kinds[kinds.length - 1];
  return { kind, id: pick(rand, ids[kind]) };
}

// Up to squadMax heroes fight; the rest of the roster (up to rosterMax in all) waits on the bench (h.bench).
export const active = camp => living(camp).filter(h => !h.bench);
export const benched = camp => living(camp).filter(h => h.bench);
export const squadFull = (D, camp) => active(camp).length >= D.campaign.gold.squadMax;
export const rosterFull = (D, camp) => living(camp).length >= (D.campaign.gold.rosterMax ?? D.campaign.gold.squadMax);

export function hire(D, camp, id) {
  const i = (camp.market || []).findIndex(h => h.id === id), h = camp.market?.[i];
  if (!h || camp.gold < h.base.cost || rosterFull(D, camp)) return false;
  camp.gold -= h.base.cost;
  camp.market.splice(i, 1);
  h.bench = squadFull(D, camp);
  camp.roster.push(h);
  return true;
}

// Move a hero between the squad and the bench. Joining the squad needs a free place.
export function setBench(D, camp, id, toBench) {
  const h = living(camp).find(x => x.id === id);
  if (!h || !!h.bench === toBench || (!toBench && squadFull(D, camp))) return false;
  h.bench = toBench;
  return true;
}

// Fill empty squad places from the bench, highest level first (after losses, so the next fight isn't short).
export function fillSquad(D, camp) {
  const moved = [];
  for (const h of benched(camp).sort((a, b) => b.xp - a.xp)) {
    if (squadFull(D, camp)) break;
    h.bench = false; moved.push(h.id);
  }
  return moved;
}

// What a spare item fetches: weapons, shields, helmets and body armour by weight class (campaign.json gold.sell).
export function sellPrice(D, key) {
  const P = D.campaign.gold.sell, w = D.weapons[key], a = D.armour.pieces[key];
  return a ? (a.slot === 'head' ? P.helmet[a.class] : P[a.class]) : w?.offHand ? P.offHand : P.weapon;
}
export function sell(D, camp, key) {
  const i = camp.stash.indexOf(key);
  if (i < 0) return;
  camp.stash.splice(i, 1);
  camp.gold += sellPrice(D, key);
}

// Older saves: pending picks were bare arrays of boost ids, and heroes had no perks.
export function migrate(camp, D) {
  camp.seed ||= 1 + Math.floor(Math.random() * 1e9);
  if (D && camp.gold === undefined) { camp.gold = D.campaign.gold.start; restock(D, camp); }
  // Campaigns from before the world map start on it at Dunmarrow.
  if (D?.world && !camp.world) camp.world = newWorld(D, Math.random, might(D, camp).full);
  // Campaigns from before the map was redrawn to scale (2026-12-24) move onto its hexes.
  if (D?.world) toScaleMap(D, camp.world);
  // Campaigns from before wages and food: a full larder, and pay starts from today.
  if (D?.world && camp.food === undefined) startUpkeep(D, camp);
  // Saves from before helmets were their own slot: armour then covered the head too, so each hero
  // (and each recruit for hire) gets the helmet that came with their armour, and spare armour gets its helmet.
  const pairOf = k => D?.armour.pieces[k]?.pair || null;
  for (const h of [...camp.roster, ...(camp.market || [])]) {
    if (D && h.gear && !('helmet' in h.gear)) h.gear.helmet = pairOf(h.gear.armour);
    if (D && h.base && !('helmet' in h.base)) h.base.helmet = pairOf(h.base.armour);
  }
  if (D && !camp.helmets) { camp.stash.push(...camp.stash.map(pairOf).filter(Boolean)); camp.helmets = true; }
  for (const h of camp.roster) {
    h.perks ||= [];
    h.pending = h.pending.map(p => Array.isArray(p) ? { kind: 'boost', ids: p } : p);
  }
  return camp;
}

// A named hero's template comes from characters.json; a recruit carries its own (h.base).
// Named heroes: the original company plus the named fighters recruits.json "start.heroes" lists from the enemy roster
// (Unyielding, the Dragonborn). They keep no copy of their stats in the save, so data changes reach them.
export const heroTemplates = D => [...D.characters.squad,
  ...(D.recruits?.start?.heroes || []).map(id => D.characters.enemies.find(t => t.id === id)).filter(Boolean)];
export const baseOf = (D, h) => h.base || heroTemplates(D).find(t => t.id === h.id);

// A level 1 recruit. src picks where they come from ({ kind, id }, or a background id); left out, the town market
// pool (recruits.json "marketPool") decides. Backgrounds roll stats from their ranges, get an unused name and one
// trait that suits the gear. Enemy fighters and beasts take their battle template, give or take a few points.
export function makeRecruit(D, camp, rand = Math.random, src) {
  if (typeof src === 'string') src = { kind: 'background', id: src };
  src ||= rollSource(D, rand, D.recruits.marketPool);
  if (src.kind === 'foe' || src.kind === 'beast') return foeRecruit(D, camp, rand, src);
  const R = D.recruits, ids = Object.keys(R.backgrounds), bg = R.backgrounds[src.id || pick(rand, ids)];
  const id = 'r' + (camp.nextRecruit = (camp.nextRecruit || 0) + 1);
  const base = { id, name: freshName(D, camp, rand, R.names), race: 'human', background: bg.name, cost: bg.cost,
    weapon: bg.weapon, offHand: bg.offHand || null, helmet: bg.helmet || null, armour: bg.armour, sprite: bg.sprite, standIn: true, traits: [] };
  for (const [stat, range] of Object.entries(bg.stats)) base[stat] = between(rand, range);
  const h = entry(base, base);
  const tr = perkChoices(D, h, 1, rand)[0];
  if (tr) base.traits = [tr];
  return h;
}
const STATS = ['hp', 'melee', 'ranged', 'meleeDef', 'rangedDef', 'initiative', 'maxFatigue', 'resolve'];
// An enemy fighter or a beast who joins the company: their battle template with its art and traits, but never a
// leader (their death doesn't break your line) and with a name of their own. Beasts keep their natural weapons.
function foeRecruit(D, camp, rand, src) {
  const R = D.recruits, t = D.characters.enemies.find(e => e.id === src.id), beast = src.kind === 'beast';
  const names = beast ? R.beastNames : t.race === 'hobgoblin' ? R.hobgoblinNames : R.names;
  const id = 'r' + (camp.nextRecruit = (camp.nextRecruit || 0) + 1);
  const base = { ...t, id, from: t.id, kind: src.kind, name: freshName(D, camp, rand, names || R.names), background: t.name,
    cost: (beast ? R.beasts : R.foes)[t.id], traits: [...(t.traits || [])] };
  delete base.leader; delete base.short;
  const spread = R.foeSpread || [0, 0];
  for (const stat of STATS) if (t[stat]) base[stat] = t[stat] + between(rand, spread);
  return entry(base, base);
}
// A name nobody in the company (or the line of recruits) already has, if one is left.
function freshName(D, camp, rand, list) {
  const taken = new Set([...camp.roster, ...(camp.market || [])].map(h => baseOf(D, h).name));
  const free = list.filter(n => !taken.has(n));
  return pick(rand, free.length ? free : list);
}

// Heroes still with the company. A hero left on the field stays in the roster as a memorial (dead: true).
export const living = camp => camp.roster.filter(h => !h.dead);

export const levelFor = (D, xp) => { const L = D.campaign.levels; let n = 1; while (n < L.length && xp >= L[n]) n++; return n; };
export const nextLevelXp = (D, level) => D.campaign.levels[level] ?? null;

// The hero template for battle: base stats + level boosts + injury penalties, wearing campaign gear.
export function heroTemplate(D, camp, h) {
  const base = baseOf(D, h);
  const t = { ...base, weapon: h.gear.weapon, offHand: h.gear.offHand, helmet: h.gear.helmet, armour: h.gear.armour, traits: [...(base.traits || []), ...h.perks] };
  for (const [stat, v] of Object.entries(h.boosts)) t[stat] = (t[stat] || 0) + v;
  for (const inj of h.injuries) for (const [stat, v] of Object.entries(D.campaign.injuries[inj.id].mods)) t[stat] = (t[stat] || 0) + v;
  return t;
}

// The company's hidden strength (js/strength.js): the squad as it would fight now (decides who dares to hunt it), and
// the best full squad it could field (decides how strong new enemy parties are, so benching heroes doesn't fool them).
export function might(D, camp) {
  const all = living(camp), of = list => teamStrength(D, list.map(h => heroTemplate(D, camp, h)));
  const best = all.map(h => [h, of([h])]).sort((a, b) => b[1] - a[1]).slice(0, D.campaign.gold.squadMax);
  return { field: of(active(camp)), full: best.reduce((n, [, v]) => n + v, 0) };
}
export function battleOptions(D, camp) {
  const n = camp.battle;
  // The foe for battle n is fixed by the campaign seed, so the camp can scout it before the fight.
  const rand = rng(camp.seed + 7919 * (n + 1)), band = pickBand(D, rand);
  const [lo, hi] = D.bands.match.campaign, party = rollParty(D, band, targetFor(D, might(D, camp).full, lo + rand() * (hi - lo)), rand);
  return { mode: 'campaign', band, level: party.level, squad: active(camp).map(h => heroTemplate(D, camp, h)), enemies: fieldParty(D, party) };
}

// A world-map battle: that party's own fighters, on the ground where you met.
export function partyBattle(D, camp, party) {
  const morale = startMorale(D, camp);
  const squad = active(camp).map(h => ({ ...heroTemplate(D, camp, h), ...(morale !== undefined ? { startMorale: morale } : {}) }));
  return { mode: 'campaign', band: party.band, level: party.level || 0, squad, enemies: fieldParty(D, party), troubled: morale !== undefined };
}

// Resting a day in a town: each injury heals as if a battle had passed.
export function restDay(camp) {
  const healed = [];
  for (const h of living(camp)) {
    h.injuries.forEach(i => { i.battles--; });
    if (h.injuries.some(i => i.battles <= 0)) healed.push(h.id);
    h.injuries = h.injuries.filter(i => i.battles > 0);
  }
  return healed;
}

// ---------- upkeep ----------
// Every day on the road costs wages and food (campaign.json "upkeep"). Named heroes take a flat share; a recruit
// asks a tenth of what they cost to hire. Each level above the first adds 10% of that base. Pay day is midnight.
const U = D => D.campaign.upkeep;
function startUpkeep(D, camp) {
  camp.food = U(D).startFood; camp.unpaid = 0; camp.hungry = 0;
  camp.world.paidDay = day(camp.world);
}
export function wageOf(D, h) {
  const base = h.base ? Math.round(h.base.cost / U(D).recruitWageDiv) : U(D).heroWage;
  return Math.round(base * (1 + (U(D).levelPct / 100) * ((h.level || 1) - 1)));
}
export const wagesPerDay = (D, camp) => living(camp).reduce((n, h) => n + wageOf(D, h), 0);
export const foodPerDay = (D, camp) => living(camp).length * U(D).foodPerHero;
export const foodDays = (D, camp) => Math.floor((camp.food || 0) / Math.max(1, foodPerDay(D, camp)));
// Unpaid or hungry fighters start the next battle a morale step down (Wavering).
export const troubled = camp => (camp.unpaid || 0) > 0 || (camp.hungry || 0) > 0;
export const startMorale = (D, camp) => troubled(camp) ? U(D).troubledMorale : undefined;

// One pay day. Short of gold: pay what you can and the company is unpaid. Out of food: they go hungry. After
// desertAfter unpaid or hungry days in a row, the best-paid recruit walks out each day. Named heroes never leave.
function payDay(D, camp) {
  const r = { wages: wagesPerDay(D, camp), paid: 0, ate: 0, hungry: false, unpaid: false, left: [] };
  r.paid = Math.min(camp.gold || 0, r.wages); camp.gold = (camp.gold || 0) - r.paid;
  r.unpaid = r.paid < r.wages; camp.unpaid = r.unpaid ? (camp.unpaid || 0) + 1 : 0;
  const need = foodPerDay(D, camp);
  r.ate = Math.min(camp.food || 0, need); camp.food = (camp.food || 0) - r.ate;
  r.hungry = r.ate < need; camp.hungry = r.hungry ? (camp.hungry || 0) + 1 : 0;
  if (Math.max(camp.unpaid, camp.hungry) >= U(D).desertAfter) {
    const h = living(camp).filter(x => x.base).sort((a, b) => wageOf(D, b) - wageOf(D, a))[0];
    if (h) { camp.roster.splice(camp.roster.indexOf(h), 1); r.left.push(h.base.name); fillSquad(D, camp); }
  }
  return r;
}
// Charge every midnight that has passed since the last pay day. Returns the days' totals, or null if none passed.
export function upkeep(D, camp) {
  const w = camp.world;
  if (!w || camp.food === undefined) return null;
  let out = null;
  while ((w.paidDay || 1) < day(w)) {
    w.paidDay = (w.paidDay || 1) + 1;
    const r = payDay(D, camp);
    out = out ? { days: out.days + 1, wages: out.wages + r.wages, paid: out.paid + r.paid, ate: out.ate + r.ate,
      hungry: out.hungry || r.hungry, unpaid: out.unpaid || r.unpaid, left: [...out.left, ...r.left] } : { days: 1, ...r };
  }
  return out;
}
// Fill the larder in a town: up to stockDays of food for the whole roster, as far as the gold goes.
export function foodToBuy(D, camp) {
  const want = Math.max(0, U(D).stockDays * foodPerDay(D, camp) - (camp.food || 0));
  return Math.min(want, Math.floor((camp.gold || 0) / U(D).foodPrice));
}
export function buyFood(D, camp) {
  const n = foodToBuy(D, camp);
  camp.food = (camp.food || 0) + n; camp.gold -= n * U(D).foodPrice;
  if (n && camp.hungry) camp.hungry = 0;
  return n;
}

// What a slot can hold, from the stash plus what is worn now.
export function slotOptions(D, camp, h, slot) {
  const base = baseOf(D, h);
  // Beasts fight with what they were born with: nothing to equip or take off.
  if (D.weapons[base.weapon]?.natural) return [];
  const ok = key => {
    const a = D.armour.pieces[key];
    if (slot === 'armour') return !!a && a.slot === 'body';
    if (slot === 'helmet') return !!a && a.slot === 'head';
    const w = D.weapons[key];
    if (!w || w.natural) return false;
    if (slot === 'offHand') return !!w.offHand && D.weapons[h.gear.weapon].hands !== 2;
    return !w.offHand && w.damage && (!w.magic || base.caster);
  };
  const keys = [...new Set([h.gear[slot], ...camp.stash].filter(k => k && ok(k)))];
  return keys;
}

// Swap a slot to an item from the stash. The old item goes back into the stash.
export function equip(D, camp, heroId, slot, key) {
  const h = camp.roster.find(x => x.id === heroId);
  if (!h || h.gear[slot] === key || (slot === 'armour' && !key)) return; // body armour can be swapped, not taken off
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
  const base = baseOf(D, h);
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
    // Benched: rest heals injuries, nothing else changes.
    if (!u) { h.injuries.forEach(i => { i.battles--; }); h.injuries = h.injuries.filter(i => i.battles > 0); continue; }
    const line = { id: h.id, name: u.name, xp: 0, kills: u.kills || 0, levelUps: 0, fell: false, lost: false, escaped: ran && u.fled, injury: null, healed: [] };
    // Old injuries heal with time.
    h.injuries.forEach(i => { i.battles--; });
    line.healed = h.injuries.filter(i => i.battles <= 0).map(i => C.injuries[i.id].name);
    h.injuries = h.injuries.filter(i => i.battles > 0);
    const fell = !u.alive && !u.fled;
    line.fell = fell;
    // Fleeing the field earns nothing. Otherwise: XP per kill, plus a share for the win or the loss.
    line.xp = ran ? 0 : Math.round((u.killWorth ?? u.kills ?? 0) * C.xp.kill) + (u.fled ? C.xp.fled : won ? C.xp.win : C.xp.loss);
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
    levelUp(D, h, before, rand);
    line.levelUps = h.level - before;
    rep.heroes.push(line);
  }
  if (won) {
    // Loot comes off the fallen enemies: their weapons, shields, helmets and armour.
    const dead = s.units.filter(u => u.side === 'enemy' && !u.alive && !u.fled);
    // Natural weapons and hides (beasts) are part of the animal: nothing to take.
    const drops = dead.flatMap(u => [u.weapon, u.offHand, u.helmet, u.armour].filter(k => k && !D.weapons[k]?.natural && !D.armour.pieces[k]?.natural));
    for (let n = between(rand, C.loot.rollsOnWin); n > 0 && drops.length; n--) {
      if (rand() > C.loot.dropChance) continue;
      const key = drops.splice(Math.floor(rand() * drops.length), 1)[0];
      camp.stash.push(key); rep.loot.push(key);
    }
  }
  // Pay: a win earns gold for the fight and for every enemy in it, tougher ones more. Then new recruits turn up at camp.
  rep.gold = 0;
  if (won && D.campaign.gold) {
    rep.gold = D.campaign.gold.perWin + Math.round(D.campaign.gold.perStrength * s.units.filter(u => u.side === 'enemy').reduce((n, u) => n + (u.worth ?? 1), 0));
    camp.gold = (camp.gold || 0) + rep.gold;
  }
  if (D.recruits) restock(D, camp, rand);
  rep.promoted = fillSquad(D, camp).map(id => baseOf(D, camp.roster.find(h => h.id === id)).name);
  rep.over = camp.over = living(camp).length === 0;
  camp.last = rep;
  return rep;
}

// Each level gained since `before`: pick one perk and one stat boost (queued in h.pending).
function levelUp(D, h, before, rand) {
  const C = D.campaign;
  for (let n = before; n < h.level; n++) {
    const perks = perkChoices(D, { ...h, perks: [...h.perks, ...h.pending.filter(p => p.kind === 'perk').flatMap(p => p.ids)] }, C.perkChoices ?? 3, rand);
    if (perks.length) h.pending.push({ kind: 'perk', ids: perks });
    h.pending.push({ kind: 'boost', ids: Object.keys(C.boosts).sort(() => rand() - 0.5).slice(0, C.boostChoices) });
  }
}

export const itemName = (D, key) => key ? (D.weapons[key]?.name || D.armour.pieces[key]?.name || key) : 'None';
