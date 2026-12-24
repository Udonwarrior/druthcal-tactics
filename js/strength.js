// Team strength: one hidden number per side, so a fight can be matched before it starts. Never shown to the player.
// A fighter's strength is the square root of (damage dealt a turn x punishment taken) against a common yardstick, so
// it adds up across a team: twice the total wins far more than twice as often, and being outnumbered tells.
// A hobgoblin spearman is 1. "spread" (over 1) widens the gap between weak and strong fighters, because in the sims a
// horde of weak ones does worse than its sum. Numbers that tune it are in data/bands.json "match". Pure functions.
import { trait, maxAp } from './game.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// The yardstick: a plain line fighter's skill, defence and blow.
const REF = { melee: 56, ranged: 45, meleeDef: 8, rangedDef: 8, damage: 38, armourDamage: 1, pierce: 0.45, body: 100, head: 60, hp: 58 };

// Share of a blow that reaches flesh, averaged over wearing the armour down and the blows after it's gone.
const blowsToKill = (hp, armour, dmg, armourDamage, pierce) => {
  const wear = armour / (dmg * armourDamage);
  // While the armour holds, only the piercing part hurts; if that alone kills first, the armour never breaks.
  const through = hp / (dmg * pierce);
  return through <= wear ? through : wear + (hp - wear * dmg * pierce) / dmg;
};

// Strength of one template (characters.json, a recruit or a campaign hero with gear, perks and injuries applied).
export function fighterStrength(D, t) {
  const w = D.weapons[t.weapon], u = { traits: t.traits || [] }, tr = e => trait(D, u, e) || 0;
  const ar = D.armour.pieces[t.armour] || {}, hl = t.helmet ? D.armour.pieces[t.helmet] : null;
  const ranged = !!w.ranged, shield = t.offHand === 'shield' ? D.weapons.shield : null;
  const weight = (ar.weight || 0) + (hl?.weight || 0), hp = t.hp * (1 + tr('hpPct') / 100);

  // Damage a turn: the best attack skill, as often as action points and recovering fatigue allow.
  const skill = ranged ? t.ranged + tr('ranged') : t.melee + tr('melee');
  const fatigue = D.rules.fatigueRecoveryPerTurn + tr('fatigueRecovery') + Math.max(0, t.maxFatigue + tr('maxFatigue') - weight) / 8;
  const dmg = (w.damage[0] + w.damage[1]) / 2 * (1 + tr('damagePct') / 100 + tr('executePct') / 200);
  const perBlow = 1 / blowsToKill(REF.hp, REF.body * 0.75 + REF.head * 0.25, dmg, w.armourDamage, w.pierce);
  const attack = Math.max(...w.skills.filter(k => k.range > 0 && k.targets !== 'ally' && !['knockBack', 'hook', 'splitShield'].includes(k.effect)).map(k => {
    const hit = clamp(skill + (k.hitBonus || 0) + tr('packTactics') * 2 - (ranged ? REF.rangedDef : REF.meleeDef), 5, 95) / 100;
    return Math.min(Math.floor(maxAp(D, u) / k.ap), fatigue / k.fatigue) * hit * (1 + (k.damageBonus || 0) / 100);
  })) * perBlow;

  // Blows survived: health and armour against the yardstick blow, stretched by how often it misses.
  const armour = (ar.body || 0) * 0.75 + (hl ? hl.head : ar.head || 0) * 0.25;
  const soak = ar.class === 'heavy' ? 1 - tr('heavyArmourSoak') / 100 : 1;
  const light = ar.class === 'light' ? tr('lightArmourDef') : 0;
  const def = t.meleeDef + tr('meleeDef') + light + tr('formationDef') / 2 + (shield ? shield.meleeDefence + tr('shieldDef') : 0);
  const hitBy = clamp(REF.melee - def, 5, 95) / 100;
  const resolve = t.resolve + tr('resolve');
  const lasts = blowsToKill(hp, armour, REF.damage, REF.armourDamage * soak, REF.pierce) / hitBy * (tr('survive') ? 1.25 : 1) * (1 + (resolve - 40) / 250);

  const M = D.bands.match;
  return Math.sqrt(attack * lasts) ** M.spread * (ranged ? M.rangedFactor : 1) * (w.natural ? M.beastFactor : 1) * M.scale;
}

export const teamStrength = (D, team) => team.reduce((n, t) => n + fighterStrength(D, t), 0);
