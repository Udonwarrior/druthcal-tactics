import { key, neighbors, distance } from './hex.js';
import { generateMap, place } from './mapgen.js';

// Pure game rules. State is plain JSON so it can be snapshotted and restored.

export function newMatch(D, seed) {
  const map = generateMap(seed, D.rules, D.terrain);
  const pSpots = place(map.rand, map.deploy.player, D.characters.squad.length, distance);
  const eSpots = place(map.rand, map.deploy.enemy, D.characters.enemies.length, distance);
  let uid = 0;
  const mk = (tpl, side, [c, r]) => ({
    uid: uid++, side, id: tpl.id, name: tpl.name,
    short: tpl.short || tpl.name.slice(0, 2), leader: !!tpl.leader,
    weapon: tpl.weapon, offHand: tpl.offHand || null,
    maxHp: tpl.hp, hp: tpl.hp,
    maxHead: tpl.headArmour, head: tpl.headArmour, maxBody: tpl.bodyArmour, body: tpl.bodyArmour,
    melee: tpl.melee, ranged: tpl.ranged, meleeDef: tpl.meleeDef, rangedDef: tpl.rangedDef,
    initiative: tpl.initiative, maxFatigue: tpl.maxFatigue, fatigue: 0, resolve: tpl.resolve,
    armourFatigue: tpl.armourFatigue || 0, morale: D.rules.morale.start,
    ap: 0, c, r, alive: true, startedRound: 0, waited: false
  });
  const units = [
    ...D.characters.squad.map((t, i) => mk(t, 'player', pSpots[i])),
    ...D.characters.enemies.map((t, i) => mk(t, 'enemy', eSpots[i]))
  ];
  const s = { seed, cols: map.cols, rows: map.rows, tiles: map.tiles, units, round: 0, order: [], turn: 0, elapsed: 0, log: [] };
  startRound(D, s);
  return s;
}

export const unitAt = (s, c, r) => s.units.find(u => u.alive && u.c === c && u.r === r);
export const active = s => s.units[s.order[s.turn]];
export const enemiesOf = (s, u) => s.units.filter(o => o.alive && o.side !== u.side);

function startRound(D, s) {
  s.round++;
  s.order = s.units.filter(u => u.alive)
    .sort((a, b) => b.initiative - a.initiative || (a.side === 'player' ? -1 : 1))
    .map(u => u.uid);
  s.units.forEach(u => { u.waited = false; });
  s.turn = 0;
  beginTurn(D, s);
}

function beginTurn(D, s) {
  const u = active(s);
  if (u.startedRound === s.round) return; // returning after Wait keeps AP
  u.startedRound = s.round;
  u.ap = D.rules.apPerTurn;
  u.fatigue = Math.max(0, u.fatigue - D.rules.fatigueRecoveryPerTurn);
}

export function endTurn(D, s) {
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

export function stepCost(D, s, from, to) {
  const t = s.tiles[key(...to)], f = s.tiles[key(...from)], ter = D.terrain[t.t];
  if (!ter.passable) return null;
  const climb = t.h > f.h ? D.terrain.climbExtraAp : 0;
  return { ap: ter.ap + climb, fat: ter.fatigue + climb };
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
      const cost = stepCost(D, s, [cur.c, cur.r], [nc, nr]);
      if (!cost) continue;
      const ap = cur.ap + cost.ap, fat = cur.fat + cost.fat + u.armourFatigue;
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
