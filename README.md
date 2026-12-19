# Druthcal Tactics

A Battle Brothers-style squad tactics skirmish set in the Druthcal D&D world: five named members of Dunmarrow's Best against a band of hobgoblins on a random hex battlefield.

Rules: [v0.1 rules summary](https://claude.ai/artifact/45MSwVYSaTapeJuDqazFkc)

## Run it

Plain HTML and ES modules, no build step. Serve the folder and open it:

```
python3 -m http.server 8000
```

## Layout

- `data/` all tunable numbers: `characters.json`, `weapons.json` (with skills), `terrain.json`, `rules.json` (AP, fatigue, hit chance, morale, map generation)
- `js/hex.js` hex grid maths (flat-top, odd-q columns)
- `js/mapgen.js` seeded random maps and grouped team placement
- `js/game.js` pure rules: turn order, AP movement, zone of control, AI
- `js/bands.js` enemy bands: picks the band and rolls its lineup from `data/bands.json`
- `js/campaign.js` campaign: roster, XP and levels, injuries, loot, equipping, harder battles (pure functions, saved in localStorage)
- `js/main.js` board drawing, input, match flow and the camp screen

## v0.1 stages

1. Hex map and AP movement (done)
2. Attacks, hit chance, armour, damage, skills, fighting AI, win/lose (done)
3. Morale: checks, kill boosts, fleeing, rallying (done)
4. Polish: how-to-play screen, match log, phone layout (done)

## Art

- `assets/sprites/*.png`: 8-direction figure strips, 48 px cells in the order S, SE, E, NE, N, NW, W, SW (PixelLab "rotations" export). Characters face where they move and strike.
- `assets/tokens/*.png`: square portrait busts, shown when the header toggle is set to Busts.
- `data/characters.json` points each character at its `sprite` and/or `token`. A character with neither shows its initials.
- `cell` is the sprite's canvas size in px (default 48). Bigger canvases stand taller at the same pixel size: 32 halfling, 48 human, 56 dragonborn, 64 goliath.
- PixelLab fills the whole canvas for every character, so canvas size is what sets height. `height` (1.0 = goliath, 0.77 = human) can override it, but then that figure's pixels won't match the others.
- `human-captain.png` and `human-crossbow.png` are the first two of a human enemy band (line fighter and veteran still to make).

Animations (`strike`, `flash`, `dodge`, `fade` in `js/main.js`) use the Web Animations API on each token's `.fig` group: melee lunges, arrows, bolts and light orbs in flight, a flash and shake on a hit, a sidestep on a miss, and a fall or fade on death and flight. They change no game state and are skipped under reduced motion.

## Armour

`data/armour.json` holds armour pieces (name, weight class, head and body points) and the three weight classes. Each character names a piece in `characters.json` (`armour`). Classes change movement: light climbs at no extra AP, medium pays +1 AP per hex in forest and swamp, heavy pays +1 AP on every hex. Each piece's `weight` comes off Max Fatigue and Initiative.

Turn order uses effective Initiative: base − armour weight − current fatigue (`rules.initiativeFatigueLoss` per point).

`data/traits.json` defines traits; characters list theirs in `traits`. Effect keys: `initiative`, `meleeDef`, `resolve` (flat), `damagePct`, `roughAp`, `freeClimb`, `bowRange`, `noOpportunity`, `fatigueRecovery`, `auraResolve`/`auraRadius`, `formationDef`.

`node tools/sim.mjs 300` runs AI-vs-AI matches to check balance after changing numbers. `AI_PLAYER=basic` or `AI_ENEMY=basic` swaps a side to the original simple AI, to measure AI changes.

The enemy AI (`aiStep` in `js/game.js`) scores every reachable hex by the best action from there (strikes counted with follow-ups, or a stance) plus the spot itself: height, brush cover, allies beside, danger, and free hits taken on the way.

## Campaign

The **Camp** button runs a campaign: the same five heroes fight battle after battle. Numbers are in `data/campaign.json`.

- XP per kill, win, loss; `levels` are XP thresholds. Each level-up gives two picks in the camp: a perk (from `perkChoices` random perks) and a stat boost (from `boostChoices` random `boosts`).
- Perks are traits in `data/traits.json` with `"perk": true`. `requires` (light, heavy, melee, ranged, bow, shield) limits which perks are offered for the hero's current gear; a perk that stops fitting after a gear change shows struck through in camp. Perk-only effect keys: `hpPct`, `melee`, `ranged`, `rangedDef`, `maxFatigue`, `lightArmourDef`, `heavyArmourSoak`, `missStack`, `executePct`, `headChance`, `shieldDef`, `noSplit`, `noSurround`.
- A hero who falls survives; with `injuryChance` they carry a random injury from `injuries` for `injuryBattles` battles. No permanent death.
- Wins drop loot: `loot.rollsOnWin` rolls, each with `dropChance`, picked from the weapons, shields and armour of dead enemies. Spare gear goes in the stash; equip it in the camp.
- `scaling`: enemies gain `skillPerBattle` melee and ranged skill per battle (up to `skillCap`), and an extra hobgoblin joins at each battle in `extraEnemyAt`.
- The campaign is saved in localStorage (`dt-campaign-v1`), and so is the match in progress (`dt-match-v1`), so a reload resumes the battle. In a campaign battle the header button becomes Retreat: it counts as a loss, without new injuries.

`node tools/campaign-sim.mjs 100` plays AI campaigns of 8 battles and prints the win rate by battle. Current tuning (AI heroes take the first perk and boost offered and never equip loot): about 65% in battles 1 to 3, 50 to 65% in 4 to 6 (7 enemies), 40 to 55% in 7 and 8 (8 enemies).

## Enemy bands

`data/bands.json` lists the bands (hobgoblins, sellswords), how often each turns up (`chance`), and for each band its `leader` plus a weighted `pool` of fighter types with a `max` per type. Fighter types live in `characters.json` under `enemies`. Quick battles and campaign battles roll a band and a lineup; the campaign's roll is fixed by its seed, so the camp can scout the next fight. `classic` is the original six hobgoblins, used by `tools/sim.mjs` unless `BAND=hobgoblins` or `BAND=sellswords` is set.

Sellswords use stand-in art: the line fighter and veteran borrow `human-captain.png` (`"standIn": true` draws it greyed) until they have their own sprites. Sim: random hobgoblin lineups 65% hero win, sellswords 58%.
