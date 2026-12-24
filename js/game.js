import { key, neighbors, distance, line } from './hex.js';
import { generateMap } from './mapgen.js';
import { classicLineup } from './bands.js';
import { fighterStrength } from './strength.js';

// Pure game rules. State is plain JSON so it can be snapshotted and restored.

// Sum (or OR, for flags) of one trait effect across a unit's traits, from data/traits.json.
export function trait(D, u, eff) {
  let v = 0;
  for (const id of u.traits || []) { const t = D.traits[id]; if (t && t[eff] !== undefined) v = typeof t[eff] === 'boolean' ? (v || t[eff]) : v + t[eff]; }
  return v;
}
// Battle Brothers style: armour weight and fatigue already spent both slow a character down in the turn order.
// AP at the start of a turn: the same for everyone, plus trait bonuses (Swift beasts).
export const maxAp = (D, u) => D.rules.apPerTurn + trait(D, u, 'apBonus');
export const initiativeOf = (D, u) => Math.max(0, u.initiative - u.weight - Math.round(u.fatigue * (D.rules.initiativeFatigueLoss ?? 1)));

// opts.squad / opts.enemies: character templates to field instead of the defaults (the campaign passes its roster).
export function newMatch(D, seed, opts = {}) {
  const squad = opts.squad || D.characters.squad, foes = opts.enemies || classicLineup(D);
  // Big fights get a wider field (rules.map "crowd").
  const crowd = D.rules.map.crowd, big = crowd && squad.length + foes.length >= crowd.from;
  const map = generateMap(seed, D.rules, D.terrain, big ? { ...opts.biome, ...crowd.map } : opts.biome, { player: squad.length, enemy: foes.length });
  let uid = 0;
  // Body armour sets the armour class and body points; the helmet sets head points. Beasts' hides cover both.
  const mk = (tpl, side, [c, r], ar = D.armour.pieces[tpl.armour], hl = tpl.helmet ? D.armour.pieces[tpl.helmet] : null,
    wt = (ar.weight || 0) + (hl?.weight || 0), tr = { traits: tpl.traits || [] }) => ({
    uid: uid++, side, id: tpl.id, name: tpl.name,
    short: tpl.short || tpl.name.slice(0, 2), leader: !!tpl.leader,
    weapon: tpl.weapon, offHand: tpl.offHand || null,
    maxHp: Math.round(tpl.hp * (1 + trait(D, tr, 'hpPct') / 100)), hp: Math.round(tpl.hp * (1 + trait(D, tr, 'hpPct') / 100)),
    armour: tpl.armour, helmet: tpl.helmet || null, armourClass: ar.class,
    maxHead: hl ? hl.head : (ar.head || 0), head: hl ? hl.head : (ar.head || 0), maxBody: ar.body, body: ar.body,
    melee: tpl.melee + trait(D, tr, 'melee'), ranged: tpl.ranged + trait(D, tr, 'ranged'),
    meleeDef: tpl.meleeDef + trait(D, tr, 'meleeDef'), rangedDef: tpl.rangedDef + trait(D, tr, 'rangedDef'),
    traits: tr.traits, weight: wt,
    initiative: tpl.initiative + trait(D, tr, 'initiative'), maxFatigue: tpl.maxFatigue + trait(D, tr, 'maxFatigue') - wt, fatigue: 0,
    resolve: tpl.resolve + trait(D, tr, 'resolve'), morale: tpl.startMorale ?? D.rules.morale.start,
    worth: Math.round(fighterStrength(D, tpl) * 100) / 100, // what beating them pays in XP and gold (1 = a plain hobgoblin spearman)
    ap: 0, c, r, alive: true, startedRound: 0, waited: false, fx: {},
    // Art travels with the unit, so fighters that aren't in characters.json (campaign recruits) can be drawn.
    ...Object.fromEntries(['sprite', 'cell', 'token', 'standIn', 'height'].filter(k => tpl[k] !== undefined).map(k => [k, tpl[k]]))
  });
  const units = [
    ...squad.map((t, i) => mk(t, 'player', map.starts.player[i])),
    ...foes.map((t, i) => mk(t, 'enemy', map.starts.enemy[i]))
  ];
  const s = { seed, mode: opts.mode || 'quick', band: opts.band || 'hobgoblins', where: opts.where || null, level: opts.level || 0, cols: map.cols, rows: map.rows, tiles: map.tiles, units, round: 0, order: [], turn: 0, elapsed: 0, result: null, pending: [] };
  startRound(D, s);
  return s;
}

export const unitAt = (s, c, r) => s.units.find(u => u.alive && u.c === c && u.r === r);
export const active = s => s.units[s.order[s.turn]];
export const enemiesOf = (s, u) => s.units.filter(o => o.alive && o.side !== u.side);

function startRound(D, s) {
  s.round++;
  s.order = s.units.filter(u => u.alive)
    .sort((a, b) => initiativeOf(D, b) - initiativeOf(D, a) || (a.side === 'player' ? -1 : 1))
    .map(u => u.uid);
  s.units.forEach(u => { u.waited = false; });
  s.turn = 0;
  beginTurn(D, s);
}

function beginTurn(D, s) {
  const u = active(s);
  if (u.startedRound === s.round) return; // returning after Wait keeps AP
  u.startedRound = s.round;
  u.ap = maxAp(D, u);
  u.fatigue = Math.max(0, u.fatigue - D.rules.fatigueRecoveryPerTurn - trait(D, u, 'fatigueRecovery'));
  // Stances last until the owner's next turn.
  delete u.fx.riposte; delete u.fx.spearwall; delete u.fx.shieldwall;
  s.units.forEach(o => { if (o.fx.wardBy === u.uid) delete o.fx.wardBy; });
  if (u.fx.dazed) { u.ap = Math.floor(u.ap / 2); delete u.fx.dazed; }
  // A fleeing character tries to rally at the start of each of its turns, unless their side has ordered the retreat.
  if (u.morale === 0 && !u.retreat) {
    if (!s.pending) s.pending = [];
    if (Math.random() * 100 < u.resolve + (D.rules.morale.checkBonus || 0)) {
      u.morale = 1;
      s.pending.push({ type: 'morale', uid: u.uid, state: 1, text: u.name + ' rallies.' });
    }
  }
}

export function endTurn(D, s) {
  const u = active(s);
  if (u.fx.blind) delete u.fx.blind; // blindness lasts until the end of the victim's next turn
  s.turn++;
  while (s.turn < s.order.length && !s.units[s.order[s.turn]].alive) s.turn++;
  if (s.turn >= s.order.length) startRound(D, s); else beginTurn(D, s);
}

export function waitTurn(D, s) {
  const u = active(s);
  if (u.waited || s.turn === s.order.length - 1) return false;
  u.waited = true;
  s.order.splice(s.turn, 1);
  s.order.push(u.uid);
  beginTurn(D, s);
  return true;
}

// True if an enemy of u stands next to hex (c, r): entering such a hex ends movement.
export function inZoc(s, u, c, r) {
  return neighbors(c, r, s.cols, s.rows).some(([nc, nr]) => { const o = unitAt(s, nc, nr); return o && o.side !== u.side; });
}

// AP and fatigue to step one hex. Armour weight adds AP: heavy on every hex, medium in rough terrain; light climbs free.
export function stepCost(D, s, from, to, u) {
  const t = s.tiles[key(...to)], f = s.tiles[key(...from)], ter = D.terrain[t.t];
  if (!ter.passable) return null;
  const ac = u ? D.armour.classes[u.armourClass] : null;
  const climb = t.h > f.h ? D.terrain.climbExtraAp * (t.h - f.h) : 0;
  const freeClimb = ac && (ac.freeClimb || trait(D, u, 'freeClimb'));
  const extra = ac ? ac.moveAp + (ter.rough ? ac.roughAp + trait(D, u, 'roughAp') : 0) : 0;
  return { ap: Math.max(2, ter.ap + (freeClimb ? 0 : climb) + extra), fat: ter.fatigue + climb };
}

// Dijkstra over AP. Returns Map key -> {ap, fat, prev}. Movement stops on entering an enemy's zone of control.
export function reachable(D, s, u) {
  const start = key(u.c, u.r);
  const best = new Map([[start, { ap: 0, fat: 0, prev: null, c: u.c, r: u.r }]]);
  const open = [best.get(start)];
  while (open.length) {
    open.sort((a, b) => a.ap - b.ap);
    const cur = open.shift();
    const k = key(cur.c, cur.r);
    if (k !== start && inZoc(s, u, cur.c, cur.r)) continue;
    for (const [nc, nr] of neighbors(cur.c, cur.r, s.cols, s.rows)) {
      if (unitAt(s, nc, nr)) continue;
      const cost = stepCost(D, s, [cur.c, cur.r], [nc, nr], u);
      if (!cost) continue;
      const ap = cur.ap + cost.ap, fat = cur.fat + cost.fat;
      if (ap > u.ap || u.fatigue + fat > u.maxFatigue) continue;
      const nk = key(nc, nr), old = best.get(nk);
      if (!old || ap < old.ap) { const n = { ap, fat, prev: k, c: nc, r: nr }; best.set(nk, n); open.push(n); }
    }
  }
  best.delete(start);
  return best;
}

export function pathTo(reach, c, r) {
  const path = [];
  let n = reach.get(key(c, r));
  while (n) { path.unshift([n.c, n.r]); n = n.prev ? reach.get(n.prev) : null; }
  return path;
}

// The best route to any open hex, however far: fewest turns first, then least AP. Returns null if there is no way through,
// else { path, go, ap, fat, turns }: the first `go` steps are what the unit can walk now, for `ap` and `fat`.
// `turns` is an estimate past this turn: it assumes nobody moves, full AP each turn and fatigue that recovers in between.
export function routeTo(D, s, u, c, r) {
  const goal = key(c, r), reach = reachable(D, s, u), near = reach.get(goal);
  if (near) { const path = pathTo(reach, c, r); return { path, go: path.length, ap: near.ap, fat: near.fat, turns: 1 }; }
  const start = key(u.c, u.r), full = maxAp(D, u);
  const before = (a, b) => a.turn - b.turn || a.ap - b.ap || a.fat - b.fat;
  const best = new Map([[start, { turn: 1, ap: 0, fat: 0, prev: null, c: u.c, r: u.r }]]);
  const open = [best.get(start)], done = new Set();
  while (open.length) {
    open.sort(before);
    const cur = open.shift(), k = key(cur.c, cur.r);
    if (done.has(k)) continue;
    done.add(k);
    if (k === goal) break;
    const held = k !== start && inZoc(s, u, cur.c, cur.r);   // stepping next to an enemy ends the move
    for (const [nc, nr] of neighbors(cur.c, cur.r, s.cols, s.rows)) {
      if (unitAt(s, nc, nr)) continue;
      const cost = stepCost(D, s, [cur.c, cur.r], [nc, nr], u);
      if (!cost || cost.ap > full) continue;
      const fits = !held && cur.ap + cost.ap <= (cur.turn === 1 ? u.ap : full) && (cur.turn > 1 || u.fatigue + cur.fat + cost.fat <= u.maxFatigue);
      const n = { ...(fits ? { turn: cur.turn, ap: cur.ap + cost.ap, fat: cur.fat + cost.fat } : { turn: cur.turn + 1, ap: cost.ap, fat: cost.fat }), prev: k, c: nc, r: nr };
      const nk = key(nc, nr), old = best.get(nk);
      if (!old || before(n, old) < 0) { best.set(nk, n); open.push(n); }
    }
  }
  const end = best.get(goal);
  if (!end || goal === start) return null;
  const path = pathTo(best, c, r).slice(1);   // drop the hex the unit stands on
  const now = path.map(([pc, pr]) => best.get(key(pc, pr))).filter(n => n.turn === 1), last = now[now.length - 1];
  return { path, go: now.length, ap: last?.ap || 0, fat: last?.fat || 0, turns: end.turn };
}

export function commitMove(s, u, dest) {
  u.ap -= dest.ap;
  u.fatigue += dest.fat;
  u.c = dest.c; u.r = dest.r;
}

// Stage 1 AI: walk toward the nearest enemy. Archers hold at 4-6 hexes.
export function aiMove(D, s, u) {
  const foes = enemiesOf(s, u);
  if (!foes.length) return null;
  const reach = reachable(D, s, u);
  const ranged = D.weapons[u.weapon].ranged;
  const score = (c, r) => {
    const d = Math.min(...foes.map(f => distance(c, r, f.c, f.r)));
    return ranged ? (d >= 4 && d <= 6 ? 0 : Math.abs(d - 5)) : d;
  };
  let best = null, bestScore = score(u.c, u.r);
  for (const n of reach.values()) {
    const sc = score(n.c, n.r) + n.ap * 0.01;
    if (sc < bestScore) { best = n; bestScore = sc; }
  }
  return best ? { dest: best, path: pathTo(reach, best.c, best.r) } : null;
}

// ---------------- Combat ----------------

export const tileOf = (s, u) => s.tiles[key(u.c, u.r)];
export const hasShield = u => u.offHand === 'shield' && !u.fx.shieldBroken;

export function skillsOf(D, u) {
  const w = D.weapons[u.weapon], off = u.offHand ? D.weapons[u.offHand] : null;
  return [...w.skills.map(k => ({ ...k, src: u.weapon })), ...(off ? off.skills.map(k => ({ ...k, src: u.offHand })) : [])];
}

export function canAfford(u, k) {
  return u.ap >= k.ap && u.fatigue + k.fatigue <= u.maxFatigue;
}

const isAttack = k => k.range > 0 && k.targets !== 'ally';
const dealsDamage = k => isAttack(k) && !['knockBack', 'hook', 'splitShield'].includes(k.effect);

// ---------------- Line of sight ----------------
// A shot needs a clear line. Forest and rock stand one level above their ground (sightHeight), mountains three, hills
// are their height; anything on the line that stands higher than both the shooter and the target blocks the shot.
// So high ground sees over trees.
// Fighters on the line don't block, they make the shot harder ("Obstructed"). Of the two ways a line along hex edges
// can run, the clearer one counts.
export const isRangedAttack = (D, u, k) => !!D.weapons[u.weapon].ranged && k.range > 1 && k.targets !== 'ally';
export function sightLine(D, s, a, t) {
  const top = Math.max(tileOf(s, a).h, tileOf(s, t).h);
  const tryLine = nudge => {
    const path = line(a.c, a.r, t.c, t.r, nudge);
    const blockers = path.filter(([c, r]) => { const tl = s.tiles[key(c, r)]; return !tl || tl.h + (D.terrain[tl.t].sightHeight ?? (D.terrain[tl.t].blocksSight ? 1 : 0)) > top; });
    const people = path.filter(([c, r]) => unitAt(s, c, r)).length;
    return { path, blockers, people };
  };
  const p = tryLine(1e-6), q = tryLine(-1e-6);
  const score = x => x.blockers.length * 100 + x.people;
  return score(q) < score(p) ? q : p;
}
export const canSee = (D, s, a, t) => !sightLine(D, s, a, t).blockers.length;

// Valid target units for a skill from the attacker's current hex.
export function targetsFor(D, s, u, k) {
  if (k.range === 0) return [u];
  return s.units.filter(o => {
    if (!o.alive || o === u) return false;
    const ally = o.side === u.side;
    if ((k.targets === 'ally') !== ally) return false;
    const d = distance(u.c, u.r, o.c, o.r);
    const range = k.range + (u.weapon === 'bow' ? trait(D, u, 'bowRange') : 0);
    const max = u.fx.blind ? Math.min(range, D.weapons.blinded.maxTargetRange) : range;
    if (d < (k.minRange || 1) || d > max) return false;
    if (k.effect === 'hook' && d !== 2) return false;
    if (k.effect === 'splitShield' && (!hasShield(o) || trait(D, o, 'noSplit'))) return false;
    if (s.units.some(x => x.alive && x !== u && x !== o && x.c === o.c && x.r === o.r)) return false;
    if (isRangedAttack(D, u, k) && !canSee(D, s, u, o)) return false;
    return true;
  });
}

// Enemies a ranged skill could reach but can't see: shown greyed, with what is in the way.
export function blockedFor(D, s, u, k) {
  if (!isRangedAttack(D, u, k)) return [];
  const range = k.range + (u.weapon === 'bow' ? trait(D, u, 'bowRange') : 0);
  const max = u.fx.blind ? Math.min(range, D.weapons.blinded.maxTargetRange) : range;
  return enemiesOf(s, u).filter(o => { const d = distance(u.c, u.r, o.c, o.r); return d >= (k.minRange || 1) && d <= max && !canSee(D, s, u, o); });
}

const moraleMod = (D, u) => u.morale === 2 ? D.rules.morale.wavering : u.morale === 1 ? D.rules.morale.breaking : 0;

// Returns {chance, parts:[[label, value]...]}
export function hitChance(D, s, a, t, k) {
  const R = D.rules, w = D.weapons[a.weapon], ranged = !!w.ranged;
  const parts = [[ranged ? 'Ranged skill' : 'Melee skill', ranged ? a.ranged : a.melee]];
  if (k.hitBonus) parts.push([k.name, k.hitBonus]);
  parts.push(['Defence', -(ranged ? t.rangedDef : t.meleeDef)]);
  if (hasShield(t)) {
    const sh = D.weapons.shield, v = ranged ? sh.rangedDefence : sh.meleeDefence;
    parts.push([t.fx.shieldwall ? 'Shieldwall' : 'Shield', -(t.fx.shieldwall ? v * 2 : v) - trait(D, t, 'shieldDef')]);
  }
  if (t.armourClass === 'light' && trait(D, t, 'lightArmourDef')) parts.push(['Evasive', -trait(D, t, 'lightArmourDef')]);
  if (t.fx.wardBy !== undefined) parts.push(['Ward', -D.weapons.ward.defenceBonus]);
  const ter = D.terrain[tileOf(s, t).t];
  if (!ranged && ter.meleeDefence) parts.push([ter.name, -ter.meleeDefence]);
  if (ranged && ter.rangedDefence) parts.push([ter.name + ' cover', -ter.rangedDefence]);
  const drill = trait(D, t, 'formationDef');
  if (!ranged && drill && neighbors(t.c, t.r, s.cols, s.rows).some(([c, r]) => { const o = unitAt(s, c, r); return o && o.side === t.side; })) parts.push(['Drilled', -drill]);
  // Height: melee gets a flat bonus for standing higher; a shot gets it for every level of height, up to a cap.
  const dh = tileOf(s, a).h - tileOf(s, t).h;
  if (dh) {
    const v = ranged ? Math.max(-R.rangedHeightMaxLevels, Math.min(R.rangedHeightMaxLevels, dh)) * R.rangedHeightPerLevel : Math.sign(dh) * R.heightBonus;
    parts.push([dh > 0 ? 'High ground' : 'Low ground', v]);
  }
  // Branches get in the way of a shot from inside a wood.
  const from = D.terrain[tileOf(s, a).t];
  if (ranged && from.shootPenalty) parts.push(['Shooting from ' + from.name.toLowerCase(), -from.shootPenalty]);
  if (!ranged) {
    const helpers = neighbors(t.c, t.r, s.cols, s.rows).map(([c, r]) => unitAt(s, c, r)).filter(o => o && o !== a && o.side === a.side).length;
    if (helpers && !trait(D, t, 'noSurround')) {
      parts.push(['Surrounded', helpers * R.surroundBonusPerAlly]);
      // Pack hunters press harder still on a target their packmates already have hold of.
      if (trait(D, a, 'packTactics')) parts.push(['Pack hunter', helpers * trait(D, a, 'packTactics')]);
    }
  } else {
    const d = distance(a.c, a.r, t.c, t.r);
    if (!k.noFalloff && d > 2) parts.push(['Distance', -(d - 2) * R.bowFalloffPerHexBeyond2]);
    if (sightLine(D, s, a, t).people) parts.push(['Obstructed', -R.bowObstructionPenalty]);
  }
  if (a.misses && trait(D, a, 'missStack')) parts.push(['Adaptive', a.misses * trait(D, a, 'missStack')]);
  if (a.fx.blind) parts.push(['Blinded', -D.weapons.blinded.hitPenalty]);
  if (moraleMod(D, a)) parts.push([R.morale.states[a.morale], moraleMod(D, a)]);
  if (moraleMod(D, t)) parts.push(['Target ' + R.morale.states[t.morale].toLowerCase(), -moraleMod(D, t)]);
  const raw = parts.reduce((n, p) => n + p[1], 0);
  return { chance: Math.max(R.hitChanceMin, Math.min(R.hitChanceMax, Math.round(raw))), parts };
}

// Damage from one roll against one hit location. Mutates nothing.
export function damageFor(D, a, t, k, roll, head) {
  const w = D.weapons[a.weapon];
  const execute = t.hp < t.maxHp / 2 ? trait(D, a, 'executePct') : 0;
  let dmg = roll * (1 + (k.damageBonus || 0) + (trait(D, a, 'damagePct') + execute) / 100);
  if (head) dmg *= k.headMultiplier || D.rules.headDamageMultiplier;
  const armour = head ? t.head : t.body;
  if (armour <= 0) return { hp: Math.round(dmg), armour: 0 };
  // Ironclad: heavy armour gives up less of itself to each blow.
  const ad = w.armourDamage * (t.armourClass === 'heavy' ? 1 - trait(D, t, 'heavyArmourSoak') / 100 : 1);
  const armourHit = dmg * ad;
  const armourLoss = Math.min(armour, armourHit);
  const overflow = (armourHit - armourLoss) / ad; // part of the blow left once armour breaks
  const hp = dmg * w.pierce + overflow * (1 - w.pierce);
  return { hp: Math.round(hp), armour: Math.round(armourLoss) };
}

export function preview(D, s, a, t, k) {
  const hc = hitChance(D, s, a, t, k);
  if (!dealsDamage(k)) return { ...hc };
  const [lo, hi] = D.weapons[a.weapon].damage;
  const min = damageFor(D, a, t, k, lo, false), max = damageFor(D, a, t, k, hi, false);
  return { ...hc, hpMin: min.hp, hpMax: max.hp, armMin: min.armour, armMax: max.armour };
}

function emptyPassable(D, s, c, r) {
  return c >= 0 && r >= 0 && c < s.cols && r < s.rows && D.terrain[s.tiles[key(c, r)].t].passable && !unitAt(s, c, r);
}

function checkEnd(s) {
  if (s.result) return;
  const alive = side => s.units.some(u => u.alive && u.side === side);
  if (!alive('enemy')) s.result = 'win';
  else if (!alive('player')) s.result = 'lose';
}

// Resolve one use of a skill. Returns a list of events for the UI.
export function useSkill(D, s, a, k, t, rand = Math.random, free = false) {
  const ev = [];
  if (!free) { a.ap -= k.ap; a.fatigue += k.fatigue; }
  if (k.range === 0) { a.fx[k.effect] = true; ev.push({ type: 'stance', uid: a.uid, text: k.name }); return ev; }
  if (k.effect === 'ward') { t.fx.wardBy = a.uid; ev.push({ type: 'buff', uid: t.uid, text: 'Ward' }); return ev; }

  const { chance } = hitChance(D, s, a, t, k);
  const hit = rand() * 100 < chance;
  if (!hit) a.misses = (a.misses || 0) + 1; else a.misses = 0;
  if (!hit) { ev.push({ type: 'miss', from: a.uid, uid: t.uid, animation: k.animation, chance }); }
  else if (!dealsDamage(k)) {
    ev.push({ type: 'hit', from: a.uid, uid: t.uid, animation: k.animation, chance, hp: 0, armour: 0, text: k.name });
    if (k.effect === 'splitShield' && !trait(D, t, 'noSplit')) t.fx.shieldBroken = true;
    if (k.effect === 'knockBack') push(D, s, a, t, ev);
    if (k.effect === 'hook') {
      const spot = neighbors(a.c, a.r, s.cols, s.rows).filter(([c, r]) => emptyPassable(D, s, c, r))
        .sort((p, q) => distance(p[0], p[1], t.c, t.r) - distance(q[0], q[1], t.c, t.r))[0];
      if (spot && distance(spot[0], spot[1], t.c, t.r) === 1) { [t.c, t.r] = spot; ev.push({ type: 'moved', uid: t.uid }); }
    }
  } else {
    const [lo, hi] = D.weapons[a.weapon].damage;
    const roll = lo + Math.floor(rand() * (hi - lo + 1));
    const head = rand() * 100 < D.rules.headHitChance + trait(D, a, 'headChance');
    const d = damageFor(D, a, t, k, roll, head);
    if (head) t.head = Math.max(0, t.head - d.armour); else t.body = Math.max(0, t.body - d.armour);
    const endure = d.hp >= t.hp && !t.endured && trait(D, t, "survive");
    if (endure) { d.hp = t.hp - 1; t.endured = true; }
    t.hp = Math.max(0, t.hp - d.hp);
    ev.push({ type: 'hit', from: a.uid, uid: t.uid, animation: k.animation, chance, hp: d.hp, armour: d.armour, head });
    if (endure) ev.push({ type: 'status', uid: t.uid, text: 'Relentless Endurance' });
    if (t.hp <= 0) { t.alive = false; ev.push({ type: 'death', uid: t.uid }); ev.push(...onDeath(D, s, t, a, rand)); }
    else {
      if (d.hp >= D.rules.morale.heavyHitThreshold) ev.push(...moraleCheck(D, s, t, 'the blow', rand));
      if (k.effect === 'daze') { t.fx.dazed = true; ev.push({ type: 'status', uid: t.uid, text: 'Dazed' }); }
      if (k.effect === 'blind' && rand() * 100 < k.effectChance) { t.fx.blind = true; ev.push({ type: 'status', uid: t.uid, text: 'Blinded' }); }
      if (k.effect === 'stagger') { t.fatigue = Math.min(t.maxFatigue, t.fatigue + 15); push(D, s, a, t, ev); }
    }
  }
  // Riposte: the defender strikes back at a melee attacker.
  if (!free && t.alive && a.alive && t.fx.riposte && !D.weapons[a.weapon].ranged && distance(a.c, a.r, t.c, t.r) === 1) {
    ev.push({ type: 'note', text: t.name + ' ripostes!' });
    ev.push(...useSkill(D, s, t, basicAttack(D, t), a, rand, true));
  }
  checkEnd(s);
  return ev;
}

// ---------------- Morale ----------------
// States: 0 Fleeing, 1 Breaking, 2 Wavering, 3 Steady, 4 Confident.

export function moraleCheck(D, s, u, reason, rand = Math.random) {
  const M = D.rules.morale;
  if (!u.alive || u.morale === 0) return [];
  const adjacent = enemiesOf(s, u).filter(o => distance(o.c, o.r, u.c, u.r) === 1).length;
  const aura = Math.max(0, ...s.units.filter(o => o.alive && o !== u && o.side === u.side && o.morale > 0 && distance(o.c, o.r, u.c, u.r) <= (D.traits.commander?.auraRadius ?? 3)).map(o => trait(D, o, 'auraResolve')));
  const target = u.resolve + aura + (M.checkBonus || 0) - adjacent * M.adjacentEnemyPenalty;
  if (rand() * 100 < target) return [];
  u.morale--;
  if (u.morale === 0) { delete u.fx.riposte; delete u.fx.spearwall; delete u.fx.shieldwall; }
  return [{ type: 'morale', uid: u.uid, state: u.morale, text: `${u.name} is shaken by ${reason}: ${M.states[u.morale].toLowerCase()}.` }];
}

function raise(D, u, ev) {
  if (!u.alive || u.morale === 0 || u.morale >= 4) return;
  u.morale++;
  ev.push({ type: 'morale', uid: u.uid, state: u.morale, up: true, text: `${u.name} is ${D.rules.morale.states[u.morale].toLowerCase()}.` });
}

function onDeath(D, s, dead, killer, rand) {
  const ev = [], M = D.rules.morale;
  if (killer) { killer.kills = (killer.kills || 0) + 1; killer.killWorth = (killer.killWorth || 0) + (dead.worth ?? 1); }
  // The killer and their neighbours take heart.
  if (killer && killer.alive) {
    raise(D, killer, ev);
    s.units.filter(o => o.alive && o !== killer && o.side === killer.side && distance(o.c, o.r, killer.c, killer.r) === 1).forEach(o => raise(D, o, ev));
  }
  // The dead one's side checks: everyone if the leader fell, otherwise those within the radius.
  const allies = s.units.filter(o => o.alive && o.side === dead.side && (dead.leader || distance(o.c, o.r, dead.c, dead.r) <= M.allyDeathRadius));
  if (dead.leader) ev.push({ type: 'note', text: `${dead.name} has fallen! Their side wavers.` });
  allies.forEach(o => ev.push(...moraleCheck(D, s, o, dead.leader ? 'the loss of their leader' : `${dead.name}'s death`, rand)));
  return ev;
}

// The whole side abandons the field: everyone still standing runs for the nearest edge and won't rally.
// The battle ends once nobody of that side is left on the field; s.retreat records who ran.
export function orderRetreat(D, s, side) {
  s.retreat = side;
  for (const u of s.units) {
    if (!u.alive || u.side !== side) continue;
    u.morale = 0; u.retreat = true;
    delete u.fx.riposte; delete u.fx.spearwall; delete u.fx.shieldwall;
  }
  return [{ type: 'note', text: side === 'player' ? "Dunmarrow's Best break off and run for the edge!" : 'The enemy breaks off and runs.' }];
}

const onEdge = (s, u) => u.c === 0 || u.r === 0 || u.c === s.cols - 1 || u.r === s.rows - 1;
const edgeDist = (s, c, r) => Math.min(c, r, s.cols - 1 - c, s.rows - 1 - r);

export function fleeMap(D, s, u) {
  u.alive = false; u.fled = true;
  const ev = [{ type: 'fled', uid: u.uid, text: `${u.name} flees the field.` }];
  checkEnd(s);
  return ev;
}

function push(D, s, a, t, ev) {
  const away = neighbors(t.c, t.r, s.cols, s.rows)
    .filter(([c, r]) => emptyPassable(D, s, c, r) && distance(c, r, a.c, a.r) > distance(t.c, t.r, a.c, a.r));
  if (away.length) { [t.c, t.r] = away[0]; ev.push({ type: 'moved', uid: t.uid }); }
}

// The plain strike a weapon uses for free attacks.
export function basicAttack(D, u) {
  return D.weapons[u.weapon].skills.find(k => dealsDamage(k));
}

const meleeThreat = (D, o) => !D.weapons[o.weapon].ranged && o.alive;

// Walk a path one hex at a time: leaving an enemy's zone of control draws free attacks,
// and stepping next to a spearwall draws one that stops the move on a hit.
export function resolveMove(D, s, u, path, rand = Math.random) {
  const ev = [];
  for (const [nc, nr] of path) {
    const cost = stepCost(D, s, [u.c, u.r], [nc, nr], u);
    // Free attacks from enemies we are walking away from.
    for (const o of enemiesOf(s, u)) {
      if (!u.alive) break;
      if (!trait(D, u, 'noOpportunity') && meleeThreat(D, o) && distance(o.c, o.r, u.c, u.r) === 1 && distance(o.c, o.r, nc, nr) > 1) {
        ev.push({ type: 'aoo', uid: o.uid, text: `Attack of opportunity: ${o.name} strikes as ${u.name} pulls away!` });
        ev.push(...useSkill(D, s, o, basicAttack(D, o), u, rand, true));
      }
    }
    if (!u.alive) break;
    // Spearwalls next to the hex we are entering.
    let stopped = false;
    for (const o of enemiesOf(s, u)) {
      if (o.fx.spearwall && distance(o.c, o.r, nc, nr) === 1 && distance(o.c, o.r, u.c, u.r) > 1) {
        ev.push({ type: 'aoo', uid: o.uid, text: `${o.name}'s spearwall catches ${u.name}!` });
        const r = useSkill(D, s, o, basicAttack(D, o), u, rand, true);
        ev.push(...r);
        if (r.some(e => e.type === 'hit' || e.type === 'death')) { stopped = true; break; }
      }
    }
    if (stopped || !u.alive) break;
    u.ap -= cost.ap; u.fatigue += cost.fat;
    u.c = nc; u.r = nr;
    ev.push({ type: 'step', uid: u.uid, c: nc, r: nr });
  }
  checkEnd(s);
  return ev;
}

// Who would strike a unit walking this path: attacks of opportunity for leaving
// a melee enemy's reach, and spearwalls next to hexes it steps into.
export function threatsOnPath(D, s, u, path) {
  const out = [];
  let [c, r] = [u.c, u.r];
  for (const [nc, nr] of path) {
    for (const o of enemiesOf(s, u)) {
      if (out.some(x => x.o === o)) continue;
      const leaving = !trait(D, u, 'noOpportunity') && meleeThreat(D, o) && distance(o.c, o.r, c, r) === 1 && distance(o.c, o.r, nc, nr) > 1;
      const wall = o.fx.spearwall && distance(o.c, o.r, nc, nr) === 1 && distance(o.c, o.r, c, r) > 1;
      if (leaving || wall) out.push({ o, kind: wall ? 'spearwall' : 'opportunity', chance: hitChance(D, s, o, u, basicAttack(D, o)).chance });
    }
    [c, r] = [nc, nr];
  }
  return out;
}

// ---------------- Enemy AI ----------------
// Attack the best target in reach; otherwise move to the hex that gives the best attack next, or close in.

function bestAttack(D, s, u) {
  let best = null;
  for (const k of skillsOf(D, u)) {
    if (!dealsDamage(k) || k.effect === 'hook' || !canAfford(u, k)) continue;
    for (const t of targetsFor(D, s, u, k)) {
      const p = preview(D, s, u, t, k);
      const score = p.chance * ((p.hpMin + p.hpMax) / 2 + 2) * (t.hp < 25 ? 1.5 : 1);
      if (!best || score > best.score) best = { k, t, score };
    }
  }
  return best;
}

export function aiStepBasic(D, s, u) {
  if (s.result) return null;
  if (u.morale === 0) return fleeStep(D, s, u);
  const atk = bestAttack(D, s, u);
  if (atk) return { kind: 'attack', ...atk };
  if (u.moved) return null;
  const reach = reachable(D, s, u);
  const foes = enemiesOf(s, u);
  if (!foes.length) return null;
  const ranged = D.weapons[u.weapon].ranged;
  const at = (c, r) => { const o = { ...u, c, r, ap: u.ap - (reach.get(key(c, r))?.ap || 0) }; return o; };
  let bestNode = null, bestScore = -Infinity;
  for (const n of reach.values()) {
    const ghost = at(n.c, n.r);
    const orig = [u.c, u.r];
    u.c = n.c; u.r = n.r; const ap0 = u.ap; u.ap = ghost.ap;
    const a = bestAttack(D, s, u);
    u.c = orig[0]; u.r = orig[1]; u.ap = ap0;
    const near = Math.min(...foes.map(f => distance(n.c, n.r, f.c, f.r)));
    const score = (a ? 1000 + a.score : 0) - near * 10 - (s.tiles[key(n.c, n.r)].t === 'swamp' ? 15 : 0) - (ranged && near < 2 ? 200 : 0);
    if (score > bestScore) { bestScore = score; bestNode = n; }
  }
  const here = Math.min(...foes.map(f => distance(u.c, u.r, f.c, f.r)));
  if (!bestNode || (bestScore < 1000 && -here * 10 >= bestScore)) return null;
  return { kind: 'move', path: pathTo(reach, bestNode.c, bestNode.r) };
}

function fleeStep(D, s, u) {
  // Fleeing: leave the map from an edge, otherwise run for the nearest edge, away from enemies.
  if (onEdge(s, u)) return { kind: 'flee' };
  if (u.moved) return null;
  const foes = enemiesOf(s, u), reach = reachable(D, s, u);
  const sc = (c, r) => edgeDist(s, c, r) * 10 - Math.min(99, ...foes.map(f => distance(c, r, f.c, f.r)));
  let best = null, bestScore = sc(u.c, u.r);
  for (const n of reach.values()) { const v = sc(n.c, n.r); if (v < bestScore) { bestScore = v; best = n; } }
  return best ? { kind: 'move', path: pathTo(reach, best.c, best.r) } : null;
}

// ---------------- Smarter AI ----------------
// Each turn the AI scores every hex it can reach by what it could do from there (best strike or stance)
// plus how good the spot is (height, cover, allies, danger, free hits taken on the way), then moves and acts.

const isRanged = (D, u) => !!D.weapons[u.weapon].ranged;
const avg = (a, b) => (a + b) / 2;

function attackValue(D, s, u, k, t) {
  const p = preview(D, s, u, t, k), ch = p.chance / 100;
  let v;
  if (k.effect === 'splitShield') {
    if (!hasShield(t)) return -1;
    const friends = s.units.filter(o => o.alive && o.side === u.side && !isRanged(D, o) && distance(o.c, o.r, t.c, t.r) <= 3).length;
    v = ch * (6 + 5 * friends);
  } else if (!dealsDamage(k)) return -1;
  else {
    const hp = avg(p.hpMin, p.hpMax), arm = avg(p.armMin, p.armMax);
    v = ch * (hp + 0.35 * arm);
    if (p.hpMax >= t.hp) v += ch * (p.hpMin >= t.hp ? 40 : 20);          // a likely kill
    v *= 1 + 0.6 * (1 - t.hp / t.maxHp);                                // finish the wounded
    if (isRanged(D, t)) v *= 1.2;                                        // archers and casters first
    if (t.leader) v *= 1.15;
    if (k.effect === 'daze' && t.startedRound !== s.round) v += ch * 6;  // they haven't acted yet
    if (k.effect === 'stagger') v += ch * 4;
    if (k.effect === 'blind') v += ch * 3;
  }
  // Striking a riposting enemy in melee invites a counter.
  if (t.fx.riposte && !isRanged(D, u)) v -= hitChance(D, s, t, u, basicAttack(D, t)).chance / 100 * 9;
  return v;
}

function stanceValue(D, s, u, k) {
  const foes = enemiesOf(s, u);
  const adj = foes.filter(f => distance(f.c, f.r, u.c, u.r) === 1).length;
  const closing = foes.filter(f => !isRanged(D, f) && f.morale > 0 && distance(f.c, f.r, u.c, u.r) >= 2 && distance(f.c, f.r, u.c, u.r) <= 4).length;
  const archers = foes.filter(f => isRanged(D, f) && distance(f.c, f.r, u.c, u.r) <= 7).length;
  if (u.fx[k.effect]) return -1;
  // Rough worth in expected damage: blocks or counters a share of the blows coming this round.
  if (k.effect === 'spearwall') return adj === 0 && closing ? 2 + 3 * Math.min(2, closing) : -1;
  if (k.effect === 'shieldwall') return adj + archers ? 3 * adj + 1.5 * archers - 1 : -1;
  if (k.effect === 'riposte') return adj ? 2 + 4 * adj : -1;
  return -1;
}

// How many times a skill can be used with the AP and fatigue left (the second use counts a little less).
const uses = (u, k) => { let n = 0, ap = u.ap, f = u.fatigue; while (ap >= k.ap && f + k.fatigue <= u.maxFatigue && n < 3) { n++; ap -= k.ap; f += k.fatigue; } return n ? 1 + (n - 1) * 0.8 : 0; };

// Best single action from where the unit stands now, with the AP and fatigue it has now.
// "total" also counts follow-up strikes the remaining AP allows, for comparing places to stand.
export function bestAction(D, s, u) {
  let best = null;
  for (const k of skillsOf(D, u)) {
    if (!canAfford(u, k) || k.effect === 'hook' || k.effect === 'knockBack' || k.targets === 'ally') continue;
    if (k.range === 0) { const v = stanceValue(D, s, u, k); if (v > 0 && (!best || v > best.v)) best = { kind: 'stance', k, v, total: v }; continue; }
    for (const t of targetsFor(D, s, u, k)) {
      const v = attackValue(D, s, u, k, t);
      if (v > 0 && (!best || v > best.v)) best = { kind: 'attack', k, t, v, total: v * uses(u, k) };
    }
  }
  return best;
}

function spotValue(D, s, u, c, r, path) {
  const tile = s.tiles[key(c, r)], ter = D.terrain[tile.t], foes = enemiesOf(s, u).filter(f => f.morale > 0);
  const ranged = isRanged(D, u);
  let v = tile.h * (ranged ? 8 : 3);
  if (ter.rangedDefence && foes.some(f => isRanged(D, f))) v += ter.rangedDefence / 5;   // forest, brush
  if (ter.meleeDefence && !ranged) v += ter.meleeDefence / 2;                            // swamp (bad), forest
  if (ranged && ter.shootPenalty) v -= ter.shootPenalty / 2;
  const allies = neighbors(c, r, s.cols, s.rows).filter(([nc, nr]) => { const o = unitAt(s, nc, nr); return o && o !== u && o.side === u.side; }).length;
  v += Math.min(2, allies) * (2 + trait(D, u, 'formationDef') * 0.6);
  const adj = foes.filter(f => !isRanged(D, f) && distance(f.c, f.r, c, r) === 1).length;
  if (ranged) {
    v -= adj * 25;
    v -= foes.filter(f => !isRanged(D, f) && distance(f.c, f.r, c, r) <= 3).length * 5;
  } else if (adj > 1) v -= (adj - 1) * 6;                            // don't get surrounded
  if (path && path.length) for (const th of threatsOnPath(D, s, u, path)) v -= th.chance / 100 * 14;
  return v;
}

// Where to stand when nothing is in reach this turn: close on the best target, archers hold at range.
// Steps on foot from a hex to every other, around mountains and rocks (fighters ignored: they move). Cached for the
// current turn, so a melee fighter judges how close a foe really is, not how close it looks across a mountain.
let walkCache = { at: null, maps: new Map() };
function walkFrom(D, s, f) {
  const at = `${s.seed}:${s.round}:${s.turn}`;
  if (walkCache.at !== at) walkCache = { at, maps: new Map() };
  const id = `${f.c},${f.r}`;
  if (walkCache.maps.has(id)) return walkCache.maps.get(id);
  const dist = new Map([[id, 0]]), q = [[f.c, f.r]];
  while (q.length) {
    const [c, r] = q.shift(), d = dist.get(key(c, r));
    for (const [nc, nr] of neighbors(c, r, s.cols, s.rows)) {
      const k = key(nc, nr);
      if (!dist.has(k) && D.terrain[s.tiles[k].t].passable) { dist.set(k, d + 1); q.push([nc, nr]); }
    }
  }
  walkCache.maps.set(id, dist);
  return dist;
}
function approachValue(D, s, u, c, r) {
  const foes = enemiesOf(s, u).filter(f => f.morale > 0);
  if (!foes.length) return 0;
  const ranged = isRanged(D, u);
  let best = -Infinity;
  for (const f of foes) {
    const d = ranged ? distance(c, r, f.c, f.r) : (walkFrom(D, s, f).get(key(c, r)) ?? 99);
    const engaged = neighbors(f.c, f.r, s.cols, s.rows).filter(([nc, nr]) => { const o = unitAt(s, nc, nr); return o && o !== u && o.side === u.side; }).length;
    const want = (1 + 0.6 * (1 - f.hp / f.maxHp)) * (isRanged(D, f) ? 1.35 : 1) * (f.body + f.head < 120 ? 1.1 : 1) * (1 + 0.2 * Math.min(2, engaged));
    const v = ranged ? -Math.abs(d - 5) * 3 * want : -d * 4 * want;
    if (v > best) best = v;
  }
  return best;
}

export function aiStep(D, s, u) {
  if (s.result) return null;
  if (u.morale === 0) return fleeStep(D, s, u);
  if (!enemiesOf(s, u).length) return null;
  if (!u.moved) {
    const reach = reachable(D, s, u);
    const here = bestAction(D, s, u);
    const stay = (here ? here.total : 0) + spotValue(D, s, u, u.c, u.r, null) + (here && here.kind === 'attack' ? 0 : approachValue(D, s, u, u.c, u.r));
    let best = null, bestScore = stay;
    const orig = { c: u.c, r: u.r, ap: u.ap, fatigue: u.fatigue };
    for (const n of reach.values()) {
      const path = pathTo(reach, n.c, n.r);
      u.c = n.c; u.r = n.r; u.ap = orig.ap - n.ap; u.fatigue = orig.fatigue + n.fat;
      const act = bestAction(D, s, u);
      u.c = orig.c; u.r = orig.r; u.ap = orig.ap; u.fatigue = orig.fatigue;
      const score = (act ? act.total : 0) + spotValue(D, s, u, n.c, n.r, path) + (act && act.kind === 'attack' ? 0 : approachValue(D, s, u, n.c, n.r)) - n.ap * 0.05;
      if (score > bestScore + 1) { bestScore = score; best = { n, path }; }
    }
    if (best) return { kind: 'move', path: best.path };
  }
  const act = bestAction(D, s, u);
  if (!act || act.v < 1) return null;
  return act.kind === 'attack' ? { kind: 'attack', k: act.k, t: act.t } : { kind: 'stance', k: act.k };
}
