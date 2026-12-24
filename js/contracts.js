// Town contracts (campaign.json "contracts"): the work that pays the wages. Two kinds, both built on the world map:
// a bounty on a roaming party from a nearby lair, and escorting a wagon to another town, with raiders waiting on the
// road. One contract at a time. You choose how much is paid up front (0, 25 or 50%): money up front is safe, but the
// total is a little lower. The rest is paid on completion, in the town that gave the job (bounty) or where the wagon
// arrives (escort). Miss the deadline, or lose the wagon, and you keep only the advance, and that town gives you no work
// for a few days. Pure functions on the campaign save.
import { distance } from './hex.js';
import * as W from './world.js';
import { bandNoun } from './bands.js';

const C = D => D.campaign.contracts;
const pickR = (rand, arr) => arr[Math.floor(rand() * arr.length)];
const between = (rand, [lo, hi]) => lo + Math.floor(rand() * (hi - lo + 1));
const townById = (D, id) => D.world.towns.find(t => t.id === id);
const lairById = (D, id) => D.world.lairs.find(l => l.id === id);
export const active = camp => camp.world?.contract || null;

// Total for a choice of advance: 25% up front costs 5% of the total, 50% costs 10%.
export const totalFor = (D, pay, pct) => Math.round(pay * (1 - (pct / 100) * C(D).advanceCut));
export const advanceFor = (D, pay, pct) => Math.round(totalFor(D, pay, pct) * pct / 100);

// A bounty: a party from a lair near the town. Uses a party already out there if one is free, else a fresh one.
function makeHunt(D, camp, town, rand) {
  const w = camp.world, H = C(D).hunt, taken = new Set(Object.values(w.offers || {}).flatMap(o => o.list).filter(o => o.type === 'hunt').map(o => o.party));
  if (w.contract?.party != null) taken.add(w.contract.party);
  const lairs = D.world.lairs.filter(l => distance(l.c, l.r, town.c, town.r) <= H.maxLairDist);
  if (!lairs.length) return null;
  const free = w.parties.filter(p => lairs.some(l => l.id === p.lair) && !taken.has(p.id) && !p.raiders);
  let p = free.length ? pickR(rand, free) : null;
  if (!p) { const l = pickR(rand, lairs); p = W.spawn(D, w, l, rand); }
  const lair = lairById(D, p.lair);
  return { id: `c${w.nextJob = (w.nextJob || 0) + 1}`, type: 'hunt', town: town.id, party: p.id, band: p.band, size: p.lineup.length,
    lair: lair.name, pay: H.base + H.perEnemy * p.lineup.length, hours: H.days * 24 };
}

// An escort: a wagon to another town within reach. Pay grows with the road's length.
function makeEscort(D, camp, town, rand) {
  const w = camp.world, E = C(D).escort, rt = W.routes(D, w, [town.c, town.r]);
  const dests = D.world.towns.filter(t => t.id !== town.id).map(t => ({ t, n: rt.get(`${t.c},${t.r}`) }))
    .filter(x => x.n && x.n.hours >= E.minHours && x.n.hours <= E.maxHours);
  if (!dests.length) return null;
  const { t, n } = pickR(rand, dests);
  return { id: `c${w.nextJob = (w.nextJob || 0) + 1}`, type: 'escort', town: town.id, dest: t.id, roadHours: n.hours,
    pay: Math.round(E.base + E.perHour * n.hours), hours: Math.ceil(n.hours * E.slack + E.extraHours) };
}

// The town's board. New offers every refreshDays; none while the town remembers a failed job.
export function offers(D, camp, town, rand = Math.random) {
  const w = camp.world, today = W.day(w);
  w.offers ||= {}; w.cool ||= {};
  if ((w.cool[town.id] || 0) > today) return [];
  const o = w.offers[town.id];
  if (o && today - o.day < C(D).refreshDays) {
    // A bounty whose party is gone (beaten, or already someone's contract) is taken down.
    o.list = o.list.filter(x => x.type !== 'hunt' || w.parties.some(p => p.id === x.party));
    return o.list;
  }
  const list = [];
  for (let i = 0; i < C(D).perTown; i++) {
    const kind = i === 0 ? 'hunt' : i === 1 ? 'escort' : (rand() < 0.5 ? 'hunt' : 'escort');
    const job = kind === 'hunt' ? makeHunt(D, camp, town, rand) : makeEscort(D, camp, town, rand);
    if (job) list.push(job);
  }
  w.offers[town.id] = { day: today, list };
  return list;
}

// Take a job. The advance is paid now. An escort puts raiders on the road, about halfway, strong enough to hunt you.
export function accept(D, camp, town, jobId, pct, rand = Math.random) {
  const w = camp.world, o = w.offers?.[town.id];
  const i = o ? o.list.findIndex(x => x.id === jobId) : -1;
  if (i < 0 || w.contract || !C(D).advance.includes(pct)) return null;
  const job = o.list.splice(i, 1)[0];
  if (job.type === 'hunt' && !w.parties.some(p => p.id === job.party)) return null;
  const total = totalFor(D, job.pay, pct), advance = advanceFor(D, job.pay, pct);
  const c = { ...job, pct, total, advance, due: w.hour + job.hours, state: 'active' };
  if (job.type === 'escort') c.raiders = placeRaiders(D, camp, c, rand);
  w.contract = c;
  camp.gold = (camp.gold || 0) + advance;
  return c;
}

function placeRaiders(D, camp, c, rand) {
  const w = camp.world, E = C(D).escort, from = townById(D, c.town), to = townById(D, c.dest);
  const rt = W.routes(D, w, [from.c, from.r]), path = W.routeTo(rt, to.c, to.r);
  if (path.length < 3) return null;
  const at = path[Math.min(path.length - 2, Math.max(1, Math.round(path.length * (E.raiderAt[0] + rand() * (E.raiderAt[1] - E.raiderAt[0])))))];
  const spot = [at, ...path].find(([pc, pr]) => !W.townAt(D, pc, pr) && !W.landmarkAt(D, pc, pr) && !W.partyAt(w, pc, pr));
  if (!spot) return null;
  // Raiders come from the nearest lair of a band that robs wagons (raiderBands: people, not animals).
  const lairs = D.world.lairs.filter(l => E.raiderBands.includes(l.band))
    .sort((a, b) => distance(a.c, a.r, spot[0], spot[1]) - distance(b.c, b.r, spot[0], spot[1]));
  if (!lairs.length) return null;
  const p = W.spawn(D, w, lairs[0], rand);
  const squad = camp.roster.filter(h => !h.dead && !h.bench).length || 1;
  // Topped up to the squad's size or a little more, so they hunt the wagon rather than shy away from it.
  const want = squad + between(rand, E.raiderExtra), pool = p.lineup.filter(id => !D.characters.enemies.find(e => e.id === id)?.leader);
  while (p.lineup.length < want && pool.length) p.lineup.push(pickR(rand, pool));
  p.c = spot[0]; p.r = spot[1]; p.raiders = c.id; p.target = [spot[0], spot[1]];
  return p.id;
}

// Give up: the advance goes back (as far as the purse allows) and the town won't offer work for a while.
export function abandon(D, camp) {
  const w = camp.world, c = w.contract;
  if (!c) return null;
  const back = Math.min(camp.gold || 0, c.state === 'active' ? c.advance : 0);
  camp.gold -= back;
  fail(D, camp, null);
  return back;
}
function fail(D, camp, why) {
  const w = camp.world, c = w.contract;
  w.cool ||= {}; w.cool[c.town] = W.day(w) + C(D).failCooldownDays;
  if (c.raiders != null) { const p = w.parties.find(x => x.id === c.raiders); if (p) p.raiders = null; }
  w.contract = null;
  return why;
}
function pay(D, camp) {
  const w = camp.world, c = w.contract, rest = c.total - c.advance;
  if (c.raiders != null) { const p = w.parties.find(x => x.id === c.raiders); if (p) p.raiders = null; }
  camp.gold = (camp.gold || 0) + rest;
  camp.world.contract = null;
  camp.contractsDone = (camp.contractsDone || 0) + 1;
  return rest;
}

// After time passes or the company arrives somewhere: deadlines, deliveries and collecting bounties.
// Returns a sentence for the log, or null.
export function check(D, camp) {
  const w = camp.world, c = w?.contract;
  if (!c) return null;
  const here = W.townAt(D, ...w.pos);
  if (c.type === 'hunt' && c.state === 'done' && here?.id === c.town) {
    const g = pay(D, camp); return `${here.name} pays the bounty: ${g}g.`;
  }
  if (c.state === 'active' && w.hour > c.due) {
    return fail(D, camp, c.type === 'hunt' ? `Time is up on the bounty. ${townById(D, c.town).name} won't hire you for a while.`
      : `The wagon is too late for ${townById(D, c.dest).name}. The contract is void, and ${townById(D, c.town).name} won't hire you for a while.`);
  }
  if (c.type === 'escort' && here?.id === c.dest && c.state === 'active') {
    const g = pay(D, camp); return `The wagon reaches ${here.name} safe. You are paid ${g}g.`;
  }
  return null;
}

// After a world battle: beating the bounty's party completes the deed (collect in town); losing a fight while
// escorting loses the wagon.
export function afterBattle(D, camp, s) {
  const w = camp.world, c = w?.contract;
  if (!c || c.state !== 'active') return null;
  if (c.type === 'hunt' && s.party === c.party && s.result === 'win') { c.state = 'done'; return `Bounty done. Collect ${c.total - c.advance}g in ${townById(D, c.town).name}.`; }
  if (c.type === 'escort' && s.result !== 'win') return fail(D, camp, 'The wagon is lost. The contract is void.');
  return null;
}

// Words for the screens.
export function title(D, c) {
  return c.type === 'hunt' ? `Bounty: ${bandNoun(D, c.band)} (${c.size})` : `Escort a wagon to ${townById(D, c.dest).name}`;
}
export function blurb(D, c) {
  return c.type === 'hunt' ? `A ${bandNoun(D, c.band)} from the ${c.lair} is raiding the roads. Beat them, then come back here for the pay.`
    : `Merchants need a wagon taken to ${townById(D, c.dest).name}, about ${Math.round(c.roadHours / 24 * 10) / 10} days by road. Raiders will be waiting for it.`;
}
export function status(D, camp) {
  const c = active(camp);
  if (!c) return '';
  const left = c.due - camp.world.hour, when = left >= 24 ? `${Math.floor(left / 24)} d ${left % 24} h` : `${Math.max(0, left)} h`;
  if (c.type === 'hunt' && c.state === 'done') return `${title(D, c)}: done. Collect ${c.total - c.advance}g in ${townById(D, c.town).name}.`;
  return `${title(D, c)}: ${when} left. ${c.total}g${c.advance ? ` (${c.advance}g paid)` : ''}.`;
}
