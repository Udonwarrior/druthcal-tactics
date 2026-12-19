// Campaign difficulty curve: plays N AI-vs-AI campaigns of 8 battles and prints win rate, level, injuries and stash by battle.
// Usage: node tools/campaign-sim.mjs [campaigns=40]
import { readFileSync } from 'node:fs';
import * as G from '../js/game.js';
import * as K from '../js/campaign.js';
const get = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const D = { rules: get('rules'), terrain: get('terrain'), weapons: get('weapons'), characters: get('characters'), armour: get('armour'), traits: get('traits'), campaign: get('campaign'), bands: get('bands') };
const N = +process.argv[2] || 40, B = 8, wins = Array(B).fill(0), lvls = Array(B).fill(0), inj = Array(B).fill(0), stash = Array(B).fill(0);
let seed = 1000;
for (let c = 0; c < N; c++) {
  const camp = K.newCampaign(D);
  for (let b = 0; b < B; b++) {
    const s = G.newMatch(D, seed++, K.battleOptions(D, camp));
    let g = 0;
    while (!s.result && g++ < 3000) { s.pending = []; const u = G.active(s);
      if (u.alive) { for (let i = 0; i < 6 && u.alive && !s.result; i++) { const st = G.aiStep(D, s, u); if (!st) break;
        if (st.kind === 'attack') G.useSkill(D, s, u, st.k, st.t); else if (st.kind === 'stance') G.useSkill(D, s, u, st.k, u); else if (st.kind === 'flee') G.fleeMap(D, s, u); else { G.resolveMove(D, s, u, st.path); u.moved = true; } } delete u.moved; }
      if (!s.result) G.endTurn(D, s); }
    const rep = K.settle(D, camp, s);
    camp.roster.forEach(h => { while (h.pending.length) K.choose(D, camp, h.id, h.pending[0].kind, h.pending[0].ids[0]); });
    if (rep.won) wins[b]++;
    lvls[b] += camp.roster.reduce((n, h) => n + h.level, 0) / 5;
    inj[b] += camp.roster.filter(h => h.injuries.length).length;
    stash[b] += camp.stash.length;
  }
}
console.log('battle  win%  avgLevel  injuredHeroes  stashSize');
for (let b = 0; b < B; b++) console.log(`${b + 1}       ${Math.round(wins[b] / N * 100)}%   ${(lvls[b] / N).toFixed(2)}      ${(inj[b] / N).toFixed(2)}          ${(stash[b] / N).toFixed(1)}`);
