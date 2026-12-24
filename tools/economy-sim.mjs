// Campaign economy on the world map: wages and food against battle pay and contracts.
// An AI company takes the town contract it likes best (bounties it can match, else escorts), travels, fights every
// battle with the battle AI, collects, restocks food, sells loot and hires when it can afford the wages.
// Usage: node tools/economy-sim.mjs [campaigns=30] [days=60]
import { readFileSync } from 'node:fs';
import * as G from '../js/game.js';
import * as K from '../js/campaign.js';
import * as W from '../js/world.js';
import * as C from '../js/contracts.js';
import { partyStrength } from '../js/bands.js';
import { distance } from '../js/hex.js';
const get = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const D = Object.fromEntries(['rules', 'terrain', 'weapons', 'characters', 'armour', 'traits', 'campaign', 'bands', 'recruits', 'world'].map(k => [k, get(k)]));
// WAGES=0 turns off wages and food, JOBS=0 turns off contracts: compare against the economy before this change.
if (process.env.WAGES === '0') Object.assign(D.campaign.upkeep, { heroWage: 0, recruitWageDiv: 1e9, foodPerHero: 0 });
// DEATH=0: a careful player who keeps the roster (no flee order, defeats injure instead of killing), to read the
// economy apart from combat attrition.
if (process.env.DEATH === '0') D.campaign.lostOnDefeat = false;
const N = +process.argv[2] || 30, DAYS = +process.argv[3] || 60, MARKS = [3, 5, 7, 10, 20, 30, 45, 60].filter(d => d <= DAYS);
let seed = 5000;
// The AI company takes on parties up to its own strength.
const fair = (camp, p) => p && partyStrength(D, p) <= K.might(D, camp).field;

function fight(camp, p, at) {
  const o = { ...K.partyBattle(D, camp, p), biome: D.world.biomes[W.biomeAt(D, ...at)] };
  const s = G.newMatch(D, seed++, o);
  s.party = p.id;
  let g = 0;
  while (!s.result && g++ < 3000) {
    s.pending = []; const u = G.active(s);
    if (u.alive) { for (let i = 0; i < 6 && u.alive && !s.result; i++) { const st = G.aiStep(D, s, u); if (!st) break;
      if (st.kind === 'attack') G.useSkill(D, s, u, st.k, st.t); else if (st.kind === 'stance') G.useSkill(D, s, u, st.k, u); else if (st.kind === 'flee') G.fleeMap(D, s, u); else { G.resolveMove(D, s, u, st.path); u.moved = true; } } delete u.moved; }
    if (!s.result) G.endTurn(D, s);
    if (!s.result && !s.retreat && process.env.DEATH !== '0') { const n = side => s.units.filter(x => x.alive && x.side === side).length;
      const down = s.units.filter(x => x.side === 'player' && !x.alive && !x.fled).length;
      if (down >= 2 && n('enemy') > n('player')) G.orderRetreat(D, s, 'player'); }
  }
  if (!s.result) s.result = 'loss';
  const rep = K.settle(D, camp, s);
  W.afterBattle(D, camp.world, p.id, s);
  const note = C.afterBattle(D, camp, s);
  camp.roster.forEach(h => { while (h.pending.length) K.choose(D, camp, h.id, h.pending[0].kind, h.pending[0].ids[0]); });
  return { won: rep.won, note };
}

const T = { early: 0, over: 0, days: 0, battles: 0, wins: 0, done: 0, failed: 0, left: 0, unpaid: 0, hungry: 0, battleGold: 0, jobGold: 0, roster: 0, troubledFights: 0 };
const gold = Object.fromEntries(MARKS.map(d => [d, []]));
for (let n = 0; n < N; n++) {
  const camp = K.startCampaign(D), w = camp.world;
  // Founding veterans start with level-up picks waiting: the AI takes the first of each.
  camp.roster.forEach(h => { while (h.pending.length) K.choose(D, camp, h.id, h.pending[0].kind, h.pending[0].ids[0]); });
  let it = 0, lastDay = 1;
  const tick = () => {
    const up = K.upkeep(D, camp);
    if (up) { T.left += up.left.length; if (up.unpaid) { T.unpaid += up.days; if (W.day(w) <= 11) T.early += up.days; } if (up.hungry) T.hungry += up.days; }
    const before = camp.gold, msg = C.check(D, camp);
    if (msg && /void|Time is up/.test(msg)) T.failed++;
    if (msg && /pays|paid/.test(msg)) T.jobGold += camp.gold - before;
    for (let d = lastDay + 1; d <= W.day(w); d++) if (gold[d]) gold[d].push(camp.gold);
    lastDay = W.day(w);
  };
  const battle = (p, at) => {
    T.battles++; if (K.troubled(camp)) T.troubledFights++;
    const g0 = camp.gold, r = fight(camp, p, at);
    if (r.won) { T.wins++; T.battleGold += camp.gold - g0; }
    if (r.note && /void|lost/.test(r.note)) T.failed++;
  };
  while (W.day(w) <= DAYS && !camp.over && it++ < 5000) {
    const town = W.townAt(D, ...w.pos);
    if (town) {
      tick();
      while (camp.stash.length) K.sell(D, camp, camp.stash[0]);
      K.buyFood(D, camp);
      // Hire while there's room in the squad and three days of wages put by.
      for (;;) { const ok = (camp.market || []).filter(h => camp.gold - h.base.cost >= 3 * (K.wagesPerDay(D, camp) + K.wageOf(D, h))).sort((a, b) => b.base.cost - a.base.cost);
        if (!ok.length || K.squadFull(D, camp) || !K.hire(D, camp, ok[0].id)) break; }
      if (!C.active(camp) && process.env.JOBS !== '0') {
        const list = C.offers(D, camp, town);
        const job = list.filter(j => j.type === 'hunt' && fair(camp, w.parties.find(p => p.id === j.party))).sort((a, b) => b.pay - a.pay)[0] || list.find(j => j.type === 'escort');
        if (job) C.accept(D, camp, town, job.id, 25);
      }
      if (!C.active(camp) && process.env.JOBS !== '0') { W.passTime(D, w, 12, K.might(D, camp)); tick(); continue; }
    }
    const c = C.active(camp);
    let goal;
    // No contracts (JOBS=0): hunt the nearest party smaller than the squad, wherever it is.
    const prey = !c && process.env.JOBS === '0' ? w.parties.filter(p => fair(camp, p)).sort((a, b) => distance(a.c, a.r, ...w.pos) - distance(b.c, b.r, ...w.pos))[0] : null;
    if (prey && W.adjacent(D, prey.c, prey.r, ...w.pos)) { battle(prey, [prey.c, prey.r]); tick(); continue; }
    if (prey) goal = prey;
    else if (!c) goal = D.world.towns.slice().sort((a, b) => distance(a.c, a.r, ...w.pos) - distance(b.c, b.r, ...w.pos))[0];
    else if (c.type === 'hunt' && c.state === 'active') {
      const p = w.parties.find(x => x.id === c.party);
      if (!p) { w.contract = null; continue; }
      if (W.adjacent(D, p.c, p.r, ...w.pos)) { battle(p, [p.c, p.r]); tick(); continue; }
      goal = p;
    } else goal = D.world.towns.find(t => t.id === (c.type === 'hunt' ? c.town : c.dest));
    const path = W.routeTo(W.routes(D, w), goal.c, goal.r);
    if (!path.length) { W.passTime(D, w, 6, K.might(D, camp)); tick(); continue; }
    const [nc, nr] = path[0], blocker = W.partyAt(w, nc, nr);
    if (blocker) { battle(blocker, [nc, nr]); tick(); continue; }
    w.pos = [nc, nr];
    const ev = W.passTime(D, w, W.stepHours(D, nc, nr), K.might(D, camp));
    tick();
    const hit = ev.find(e => e.type === 'contact');
    if (hit) { battle(hit.party, w.pos); tick(); }
  }
  T.days += Math.min(DAYS, W.day(w)); if (camp.over) T.over++;
  T.done += camp.contractsDone || 0; T.roster += K.living(camp).length;
}
const avg = v => (v / N).toFixed(1), med = a => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : '-';
console.log(`${N} campaigns, ${DAYS} days. Over (everyone lost): ${T.over}. Avg days survived ${avg(T.days)}.`);
console.log(`Per campaign: ${avg(T.battles)} battles (${Math.round(100 * T.wins / Math.max(1, T.battles))}% won), ${avg(T.done)} contracts done, ${avg(T.failed)} failed, ${avg(T.left)} recruits deserted, ${avg(T.unpaid)} unpaid days, ${avg(T.hungry)} hungry days, ${avg(T.troubledFights)} fights while troubled, roster at end ${avg(T.roster)}.`);
console.log(`Unpaid days in the first 10: ${avg(T.early)}.`);
console.log(`Income per campaign: battles ${avg(T.battleGold)}g, contracts ${avg(T.jobGold)}g (paid on completion; advances not counted).`);
console.log('Median gold on day ' + MARKS.map(d => `${d}: ${med(gold[d])} (${gold[d].length} alive)`).join(', '));
