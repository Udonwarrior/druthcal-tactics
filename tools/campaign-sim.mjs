// Campaign difficulty curve: plays N AI-vs-AI campaigns of 8 battles and prints win rate, level, injuries and stash by battle.
// Usage: node tools/campaign-sim.mjs [campaigns=40]
import { readFileSync } from 'node:fs';
import * as G from '../js/game.js';
import * as K from '../js/campaign.js';
const get = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const D = { rules: get('rules'), terrain: get('terrain'), weapons: get('weapons'), characters: get('characters'), armour: get('armour'), traits: get('traits'), campaign: get('campaign'), bands: get('bands'), recruits: get('recruits') };
const N = +process.argv[2] || 40, B = 8, wins = Array(B).fill(0), lvls = Array(B).fill(0), inj = Array(B).fill(0), stash = Array(B).fill(0), alive = Array(B).fill(0), played = Array(B).fill(0), foes = Array(B).fill(0);
let seed = 1000;
for (let c = 0; c < N; c++) {
  const camp = K.startCampaign(D);
  // Founding veterans start with level-up picks waiting: the AI takes the first of each.
  camp.roster.forEach(h => { while (h.pending.length) K.choose(D, camp, h.id, h.pending[0].kind, h.pending[0].ids[0]); });
  for (let b = 0; b < B; b++) {
    if (camp.over) break;
    // The AI player sells all loot (it never equips) and hires the best recruit it can afford while there's room.
    if (process.env.HIRE !== '0') {
      while (camp.stash.length) K.sell(D, camp, camp.stash[0]);
      for (;;) { const ok = (camp.market || []).filter(h => h.base.cost <= camp.gold).sort((a, b) => b.base.cost - a.base.cost);
        if (!ok.length || K.squadFull(D, camp) || !K.hire(D, camp, ok[0].id)) break; }
    }
    const opts = K.battleOptions(D, camp);
    played[b]++; foes[b] += opts.enemies.length;
    const s = G.newMatch(D, seed++, opts);
    let g = 0;
    while (!s.result && g++ < 3000) { s.pending = []; const u = G.active(s);
      if (u.alive) { for (let i = 0; i < 6 && u.alive && !s.result; i++) { const st = G.aiStep(D, s, u); if (!st) break;
        if (st.kind === 'attack') G.useSkill(D, s, u, st.k, st.t); else if (st.kind === 'stance') G.useSkill(D, s, u, st.k, u); else if (st.kind === 'flee') G.fleeMap(D, s, u); else { G.resolveMove(D, s, u, st.path); u.moved = true; } } delete u.moved; }
      if (!s.result) G.endTurn(D, s);
      // A cautious player: flee once two heroes are down and the enemy still has more on the field (FLEE=0 turns this off).
      if (!s.result && !s.retreat && process.env.FLEE !== '0') { const n = side => s.units.filter(x => x.alive && x.side === side).length;
        const down = s.units.filter(x => x.side === 'player' && !x.alive && !x.fled).length;
        if (down >= 2 && n('enemy') > n('player')) G.orderRetreat(D, s, 'player'); } }
    const rep = K.settle(D, camp, s);
    camp.roster.forEach(h => { while (h.pending.length) K.choose(D, camp, h.id, h.pending[0].kind, h.pending[0].ids[0]); });
    if (rep.won) wins[b]++;
    alive[b] += K.active(camp).length;
    lvls[b] += camp.roster.reduce((n, h) => n + h.level, 0) / 5;
    inj[b] += camp.roster.filter(h => h.injuries.length).length;
    stash[b] += camp.stash.length;
  }
}
console.log('battle  played  enemies  win%  heroesLeft  injured');
for (let b = 0; b < B; b++) console.log(`${b + 1}       ${played[b]}      ${(foes[b] / (played[b] || 1)).toFixed(1)}     ${Math.round(wins[b] / (played[b] || 1) * 100)}%   ${(alive[b] / (played[b] || 1)).toFixed(2)}        ${(inj[b] / (played[b] || 1)).toFixed(2)}`);
