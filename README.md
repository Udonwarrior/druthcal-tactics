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

## Line of sight

Ranged attacks (`isRangedAttack`: a ranged weapon's skill with range over 1) need a clear line (`sightLine` in `js/game.js`). Forest and rock (`blocksSight` in `terrain.json`) count one level above their ground, hills count their height; a hex on the line that stands higher than both the shooter's and the target's hex blocks the shot. Lines that run along hex edges are tried both ways and the clearer one counts. Fighters on the line don't block, they give "Obstructed" (−25). With a skill picked, the board shows each target's hit chance (green 70%+, amber 40%+, red below) and greys out enemies in range but out of sight; tapping one shows the line and what blocks it. Sim after the change: classic 69%, hobgoblins 69%, sellswords 65%.

## Campaign

The **Camp** button runs a campaign: the same five heroes fight battle after battle. Numbers are in `data/campaign.json`.

- XP per kill, win, loss; `levels` are XP thresholds. Each level-up gives two picks in the camp: a perk (from `perkChoices` random perks) and a stat boost (from `boostChoices` random `boosts`).
- Perks are traits in `data/traits.json` with `"perk": true`. `requires` (light, heavy, melee, ranged, bow, shield) limits which perks are offered for the hero's current gear; a perk that stops fitting after a gear change shows struck through in camp. Perk-only effect keys: `hpPct`, `melee`, `ranged`, `rangedDef`, `maxFatigue`, `lightArmourDef`, `heavyArmourSoak`, `missStack`, `executePct`, `headChance`, `shieldDef`, `noSplit`, `noSurround`.
- Hold the field (win) and a hero who fell survives; with `injuryChance` they carry a random injury from `injuries` for `injuryBattles` battles. Flee, or lose with `lostOnDefeat` on (Tim's choice), and whoever fell is left on the field for good (`dead: true` in the roster, listed under Fallen in camp, gear lost). Losing every hero ends the campaign.
- **Gold and recruits** (Tim's choice): `gold` in `data/campaign.json`. A win pays `perWin` + `perEnemy` per enemy fielded; spare stash items sell by `sell` (weapon, off-hand, armour weight class). After every battle the camp rolls `market` recruits from `data/recruits.json` (backgrounds with gear, stat ranges and a price; generic names; one trait that suits the gear). Hiring needs the gold and a free place in the roster (`rosterMax`, 11). Up to `squadMax` (5) fight; the rest sit on the bench (`h.bench`), where injuries heal but nobody earns XP or can die. New hires join the squad if it has room, otherwise the bench; after a battle, empty squad places fill from the bench, most experienced first. Recruits carry their template in the roster (`h.base`), use stand-in art, and level, take perks and die like the named heroes.
- **Flee** (header button in a campaign battle, `orderRetreat` in `js/game.js`): everyone still standing switches to fleeing, can't rally, and runs for the nearest edge while the enemy keeps attacking. The battle ends when nobody is left on the field. No XP for anyone.
- Wins drop loot: `loot.rollsOnWin` rolls, each with `dropChance`, picked from the weapons, shields and armour of dead enemies. Spare gear goes in the stash; equip it in the camp.
- `enemyCount`: the range of enemy numbers for each battle (the last range repeats); the count is rolled with the lineup, so the camp shows it in advance. Quick battles use `quickCount` in `data/bands.json`. `scaling`: enemies gain `skillPerBattle` melee and ranged skill per battle (up to `skillCap`).
- The campaign is saved in localStorage (`dt-campaign-v1`), and so is the match in progress (`dt-match-v1`), so a reload resumes the battle.

`node tools/campaign-sim.mjs 100` plays AI campaigns of up to 8 battles and prints, per battle, how many campaigns were still going, enemy count, win rate and heroes left. The simulated player flees once two heroes are down and the enemy still outnumbers them (`FLEE=0` turns that off). The AI sells all loot and hires the best recruit it can afford (`HIRE=0` turns that off). With hiring, 39% of AI campaigns reach battle 8 (3% without); AI win rate drops from 65% in battle 1 to about 25% in battles 4 to 6.

## Enemy bands

`data/bands.json` lists the bands (hobgoblins, sellswords), how often each turns up (`chance`), and for each band its `leader` plus a weighted `pool` of fighter types with a `max` per type. Fighter types live in `characters.json` under `enemies`. Quick battles and campaign battles roll a band and a lineup; the campaign's roll is fixed by its seed, so the camp can scout the next fight. `classic` is the original six hobgoblins, used by `tools/sim.mjs` unless `BAND=hobgoblins` or `BAND=sellswords` is set.

Sellswords use stand-in art: the line fighter and veteran borrow `human-captain.png` (`"standIn": true` draws it greyed) until they have their own sprites. Sim: random hobgoblin lineups 65% hero win, sellswords 58%.

### Beasts

Two beast bands: **Wolf pack** (dire wolf leader, grey and brown wolves, one extra body via `sizeAdjust: 1`) and **Feral beasts** (no leader: brown bear, black bears, boars, badgers, stags). Beasts fight with natural weapons in `weapons.json` (`fangs`, `direFangs`, `bearClaws`, `tusks`, `badgerClaws`, `antlers`) and wear hides in `armour.json` (class `hide`: no movement cost). Anything marked `"natural": true` never drops as loot and can't be equipped. Beast traits: Swift (`apBonus`: +3 AP a turn; grey wolves, dire wolf, stag), Pack hunter (`packTactics`: +5 to hit per ally next to the target, on top of the surround bonus), Pack leader (aura), Ferocious (+25 resolve), Skittish (−15 resolve). A band without a `leader` rolls its whole lineup from the pool. Sprites are Tim's PixelLab 8-direction strips (`wolf-*`, `bear-*`, `boar`, `badger`, `stag`). Sim at size 6 (`BAND=wolves|beasts node tools/sim.mjs`): hobgoblins 66% hero win, sellswords 68%, wolves 66%, feral beasts 71%.
