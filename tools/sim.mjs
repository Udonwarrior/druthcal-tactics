// AI-vs-AI balance check: node tools/sim.mjs [matches]. Both sides use the enemy AI.
import { readFileSync } from 'node:fs';
import * as G from '../js/game.js';
import * as B from '../js/bands.js';
const get = n => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));
const D = { rules: get('rules'), terrain: get('terrain'), weapons: get('weapons'), characters: get('characters') };
D.armour = get('armour'); D.traits = get('traits'); D.bands = get('bands');
const N = +process.argv[2] || 300;
// BAND=hobgoblins|sellswords|wolves|beasts rolls a random lineup of that band each match (SIZE, default 6, before the
// band's sizeAdjust); unset = the classic six hobgoblins.
// AI per side: AI_PLAYER / AI_ENEMY = smart (default) or basic (the original AI).
const pick = v => v === 'basic' ? G.aiStepBasic : G.aiStep;
const AI = { player: pick(process.env.AI_PLAYER), enemy: pick(process.env.AI_ENEMY) };
let wins = 0, rounds = [], fled = 0, stalls = 0;
for (let m = 0; m < N; m++) {
  const band = process.env.BAND;
  const s = G.newMatch(D, 1000 + m, band ? { band, enemies: B.rollLineup(D, band, +(process.env.SIZE || 6), B.rng(5000 + m)) } : {});
  let guard = 0;
  while (!s.result && guard++ < 3000) {
    s.pending = [];
    const u = G.active(s);
    if (u.alive) {
      for (let i = 0; i < 6 && u.alive && !s.result; i++) {
        const st = AI[u.side](D, s, u);
        if (!st) break;
        if (st.kind === 'attack') G.useSkill(D, s, u, st.k, st.t);
        else if (st.kind === 'stance') G.useSkill(D, s, u, st.k, u);
        else if (st.kind === 'flee') G.fleeMap(D, s, u);
        else { G.resolveMove(D, s, u, st.path); u.moved = true; }
      }
      delete u.moved;
    }
    if (!s.result) G.endTurn(D, s);
  }
  if (!s.result) { stalls++; continue; }
  if (s.result === 'win' || s.result.winner === 'player' || s.result === 'player') wins++;
  rounds.push(s.round);
  if (s.units.some(u => u.fled)) fled++;
}
rounds.sort((a, b) => a - b);
console.log(`${N} matches: hero win ${(100 * wins / (N - stalls)).toFixed(0)}%, median ${rounds[rounds.length >> 1]} rounds, p90 ${rounds[Math.floor(rounds.length * 0.9)]}, someone fled in ${fled}, stalled ${stalls}`);
