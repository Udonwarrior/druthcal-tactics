// World map (data/world.json): Tim's regional map with a hex grid over it. The company travels hex by hex; every
// step costs hours, and while the hours pass the roaming enemy parties move too. Parties are only seen within sight
// range. A party strong enough to fight (js/strength.js) hunts the company when it comes close; a weaker one keeps away. Walking into
// a party, or being caught by one, starts a battle with exactly that party's fighters. Pure functions on plain JSON.
import { key, neighbors, distance } from './hex.js';
import { rollParty, partyStrength } from './bands.js';

const W = D => D.world;
const cache = new WeakMap();
// Road and river hexes as sets, built once per data load.
function sets(D) {
  let c = cache.get(D.world);
  if (!c) {
    c = { road: new Set(W(D).roads.map(([a, b]) => key(a, b))), river: new Set(W(D).river.map(([a, b]) => key(a, b))),
      edges: new Set((W(D).riverEdges || []).flatMap(([a, b, x, y]) => [`${a},${b}|${x},${y}`, `${x},${y}|${a},${b}`])) };
    cache.set(D.world, c);
  }
  return c;
}
// The river is a line between hexes (world.json riverEdges): no stepping across it, except over the bridge at Dunmarrow.
export const crosses = (D, c1, r1, c2, r2) => sets(D).edges.has(`${c1},${r1}|${c2},${r2}`);
// Next to each other with nothing in between: close enough to fight.
export const adjacent = (D, c1, r1, c2, r2) => distance(c1, r1, c2, r2) <= 1 && !crosses(D, c1, r1, c2, r2);
// Neighbouring hexes you can step to from (c, r), river permitting.
const steps = (D, c, r) => neighbors(c, r, W(D).cols, W(D).rows).filter(([nc, nr]) => !crosses(D, c, r, nc, nr));
export const inMap = (D, c, r) => c >= 0 && r >= 0 && c < W(D).cols && r < W(D).rows;
export const code = (D, c, r) => W(D).grid[r][c];
export const isRoad = (D, c, r) => sets(D).road.has(key(c, r));
export const isRiver = (D, c, r) => sets(D).river.has(key(c, r));
export const townAt = (D, c, r) => W(D).towns.find(t => t.c === c && t.r === r) || null;
export const landmarkAt = (D, c, r) => W(D).landmarks.find(t => t.c === c && t.r === r) || null;
export const lairAt = (D, c, r) => W(D).lairs.find(t => t.c === c && t.r === r) || null;
export const passable = (D, c, r) => inMap(D, c, r) && W(D).terrain[code(D, c, r)].hours != null;

// Hours to enter a hex. world.json "hours" holds them per hex (built by tools/world-build.py, with the roads from
// Dunmarrow calibrated to Tim's wagon days); otherwise roads (and bridges) are quick and fords are slow.
export function stepHours(D, c, r) {
  if (!passable(D, c, r)) return null;
  if (W(D).hours) return W(D).hours[r][c];
  if (isRoad(D, c, r)) return W(D).roadHours;
  return W(D).terrain[code(D, c, r)].hours;
}
export function terrainName(D, c, r) {
  const t = W(D).terrain[code(D, c, r)].name;
  return isRiver(D, c, r) ? (isRoad(D, c, r) ? 'Riverside road' : 'Riverbank') : isRoad(D, c, r) && code(D, c, r) !== 'T' ? t + ', road' : t;
}
// "in the forest", "on the road": where the company is, for sentences.
export function placePhrase(D, c, r) {
  if (isRiver(D, c, r) && !isRoad(D, c, r)) return 'on the riverbank';
  if (isRoad(D, c, r) && code(D, c, r) !== 'T') return 'on the road';
  return { '.': 'on the plains', f: 'in the forest', h: 'in the hills', j: 'in the jungle', T: 'just outside town', H: 'by the manor' }[code(D, c, r)] || 'in the wilds';
}
// The battlefield a fight here is drawn on (keys of world.json "biomes", which tune data/rules.json map generation).
export const biomeAt = (D, c, r) => isRiver(D, c, r) && !isRoad(D, c, r) ? 'river' : W(D).terrain[code(D, c, r)].biome || 'plains';

const hourOf = w => w.hour % 24, dayOf = w => 1 + Math.floor(w.hour / 24);
export const clock = w => `Day ${dayOf(w)}, ${String(hourOf(w)).padStart(2, '0')}:00`;
export const day = dayOf;

export function sight(D, w) {
  const [c, r] = w.pos;
  return W(D).sight + (code(D, c, r) === 'h' ? W(D).hillSight : 0);
}
export const sees = (D, w, p) => distance(w.pos[0], w.pos[1], p.c, p.r) <= sight(D, w);
export const visibleParties = (D, w) => w.parties.filter(p => sees(D, w, p));
export const partyAt = (w, c, r) => w.parties.find(p => p.c === c && p.r === r) || null;
export const inTown = (D, w) => !!townAt(D, ...w.pos);

// ---------- parties ----------
// New parties are matched to the company: its strength (full: the best squad it could field) times a ratio, never less
// than a few weak fighters. Ratios are in bands.json "match".
export const targetFor = (D, full, ratio) => Math.max(D.bands.match.floor, full * ratio);
export function spawn(D, w, lair, rand, full, range) {
  const grow = Math.min(W(D).growMax, Math.floor((dayOf(w) - 1) / W(D).growEveryDays));
  const M = D.bands.match, [lo, hi] = range || (rand() < M.dangerChance ? M.danger : M.world);
  const { lineup, level } = rollParty(D, lair.band, targetFor(D, full, lo + rand() * (hi - lo) + (range ? 0 : grow * M.perGrow)), rand);
  const p = { id: w.nextId++, lair: lair.id, band: lair.band, lineup, level, c: lair.c, r: lair.r, budget: 0, rest: 0, target: null };
  w.parties.push(p);
  return p;
}

export function newWorld(D, rand, full) {
  const home = W(D).towns.find(t => t.id === W(D).start);
  const w = { v: 2, hour: W(D).startHour, pos: [home.c, home.r], parties: [], nextId: 1, spawned: {}, restockDay: 1, visited: [home.id] };
  for (const l of W(D).lairs) { spawn(D, w, l, rand, full); w.spawned[l.id] = 1; }
  return w;
}

// Saves from the first map (v 1, a 30 x 12 grid): its hexes mean nothing on the map drawn to scale. The company goes to
// the town it was in or nearest to, every party back to its lair, and a contract gets time for the new distances.
const V1_TOWNS = { dunmarrow: [9, 6], blackbriar: [9, 5], briarglen: [9, 2], willowford: [4, 7], eastmere: [17, 6], alderbridge: [17, 0] };
export function toScaleMap(D, w) {
  if (w.v !== 1) return w;
  const byId = id => W(D).towns.find(t => t.id === id);
  const near = Object.entries(V1_TOWNS).sort((a, b) => distance(...a[1], ...w.pos) - distance(...b[1], ...w.pos))[0][0];
  w.v = 2;
  w.pos = [byId(near).c, byId(near).r];
  for (const p of w.parties) {
    const l = W(D).lairs.find(x => x.id === p.lair) || W(D).lairs[0];
    p.c = l.c; p.r = l.r; p.target = null; p.budget = 0;
  }
  w.offers = {};
  const job = w.contract;
  if (job?.state === 'active') {
    const way = job.type === 'escort' ? routeTo(routes(D, w), byId(job.dest).c, byId(job.dest).r) : [];
    const hours = way.reduce((n, [c, r]) => n + stepHours(D, c, r), 0);
    job.due = Math.max(job.due + 48, w.hour + Math.ceil(hours * D.campaign.contracts.escort.slack + D.campaign.contracts.escort.extraHours));
    // The wagon's raiders wait on the road again, about halfway.
    const raiders = w.parties.find(p => p.id === job.raiders), spot = way.length > 2 && way[Math.floor(way.length / 2)];
    if (raiders && spot && !townAt(D, ...spot)) { [raiders.c, raiders.r] = spot; raiders.target = [...spot]; }
  }
  return w;
}

const randomStep = (D, w, p, rand, ok) => {
  const opts = steps(D, p.c, p.r).filter(([c, r]) => passable(D, c, r) && !townAt(D, c, r) && !landmarkAt(D, c, r) && !partyAt(w, c, r) && ok(c, r));
  return opts.length ? opts[Math.floor(rand() * opts.length)] : null;
};
// One step for a party: toward the company when hunting, away when wary, otherwise toward a spot near its lair.
function nextStep(D, w, p, mode, rand) {
  const [pc, pr] = w.pos, lair = W(D).lairs.find(l => l.id === p.lair);
  const dPlayer = (c, r) => distance(c, r, pc, pr);
  if (mode === 'chase') {
    const best = steps(D, p.c, p.r).filter(([c, r]) => passable(D, c, r) && !townAt(D, c, r) && !landmarkAt(D, c, r) && (!partyAt(w, c, r)))
      .sort((a, b) => dPlayer(...a) - dPlayer(...b) || stepHours(D, ...a) - stepHours(D, ...b))[0];
    return best && dPlayer(...best) < dPlayer(p.c, p.r) ? best : null;
  }
  if (mode === 'flee') return randomStep(D, w, p, rand, (c, r) => dPlayer(c, r) > dPlayer(p.c, p.r));
  if (!p.target || (p.c === p.target[0] && p.r === p.target[1])) {
    if (rand() < 0.35) return null; // linger a while
    const spots = [];
    for (let c = 0; c < W(D).cols; c++) for (let r = 0; r < W(D).rows; r++)
      if (passable(D, c, r) && !townAt(D, c, r) && !landmarkAt(D, c, r) && distance(c, r, lair.c, lair.r) <= lair.radius) spots.push([c, r]);
    p.target = spots[Math.floor(rand() * spots.length)];
  }
  const [tc, tr] = p.target;
  return randomStep(D, w, p, rand, (c, r) => distance(c, r, tc, tr) < distance(p.c, p.r, tc, tr)) || randomStep(D, w, p, rand, () => true);
}

// How a party behaves toward the company: hunt it if they are strong enough to fancy their chances, keep clear if not.
// squad: the strength it fields now (campaign.js might().field). Raiders on a contract always hunt.
// Territorial bands (beasts) only hunt near their lair. Nobody attacks a company inside a town.
export function attitude(D, w, p, squad) {
  if (p.rest > 0) return 'rest';
  const d = distance(p.c, p.r, w.pos[0], w.pos[1]);
  if (d > W(D).chaseRange || inTown(D, w)) return 'wander';
  if (W(D).territorial.includes(p.band)) {
    const lair = W(D).lairs.find(l => l.id === p.lair);
    if (distance(w.pos[0], w.pos[1], lair.c, lair.r) > lair.radius) return 'wander';
  }
  return p.raiders || partyStrength(D, p) >= squad * D.bands.match.huntFrom ? 'chase' : 'flee';
}

// Let hours pass, one hour at a time. Returns events: {type:'contact', party} when a hunting party catches the
// company (the caller starts the battle), {type:'seen', party} when a party comes into view (travel stops).
// might: { field, full } from campaign.js.
export function passTime(D, w, hours, might, rand = Math.random) {
  const ev = [];
  const seenBefore = new Set(visibleParties(D, w).map(p => p.id));
  for (let h = 0; h < hours; h++) {
    w.hour++;
    for (const p of w.parties) {
      if (p.rest > 0) { p.rest--; continue; }
      const mode = attitude(D, w, p, might.field);
      p.budget += W(D).speed[p.band] ?? 1;
      for (let guard = 0; guard < 3; guard++) {
        const step = nextStep(D, w, p, mode, rand);
        if (!step) { p.budget = Math.min(p.budget, W(D).lingerCap ?? 4); break; }
        const cost = stepHours(D, ...step);
        if (p.budget < cost) break;
        p.budget -= cost; p.c = step[0]; p.r = step[1];
      }
      if (mode === 'chase' && adjacent(D, p.c, p.r, w.pos[0], w.pos[1]) && !ev.some(e => e.type === 'contact')) ev.push({ type: 'contact', party: p });
    }
    // New parties gather at lairs over the days.
    for (const l of W(D).lairs) {
      const alive = w.parties.filter(p => p.lair === l.id).length, last = w.spawned[l.id] || 1;
      if (alive < l.max && dayOf(w) - last >= l.respawnDays) { spawn(D, w, l, rand, might.full); w.spawned[l.id] = dayOf(w); }
    }
    if (ev.length) break;
  }
  for (const p of visibleParties(D, w)) if (!seenBefore.has(p.id)) ev.push({ type: 'seen', party: p });
  return ev;
}

// Cheapest routes in hours from the company's hex, or from another hex (Dijkstra). Map key -> {c, r, hours, prev}.
export function routes(D, w, from = w.pos) {
  const start = key(...from), best = new Map([[start, { c: from[0], r: from[1], hours: 0, prev: null }]]), open = [best.get(start)];
  while (open.length) {
    open.sort((a, b) => a.hours - b.hours);
    const cur = open.shift();
    for (const [nc, nr] of steps(D, cur.c, cur.r)) {
      const h = stepHours(D, nc, nr);
      if (h == null || landmarkAt(D, nc, nr)) continue;
      const k = key(nc, nr), total = cur.hours + h, old = best.get(k);
      if (!old || total < old.hours) { const n = { c: nc, r: nr, hours: total, prev: key(cur.c, cur.r) }; best.set(k, n); open.push(n); }
    }
  }
  return best;
}
export function routeTo(rt, c, r) {
  const out = [];
  let n = rt.get(key(c, r));
  while (n && n.prev) { out.unshift([n.c, n.r]); n = rt.get(n.prev); }
  return out;
}

// After a battle: a beaten party is gone; otherwise its survivors stay where they are and rest a while,
// which gives the company time to get away.
export function afterBattle(D, w, partyId, s) {
  const p = w.parties.find(x => x.id === partyId);
  if (!p) return;
  if (s.result === 'win') { w.parties = w.parties.filter(x => x !== p); return; }
  const left = s.units.filter(u => u.side === 'enemy' && (u.alive || u.fled)).map(u => u.id);
  if (!left.length) { w.parties = w.parties.filter(x => x !== p); return; }
  p.lineup = left; p.rest = W(D).restAfterBattle; p.budget = 0;
}
