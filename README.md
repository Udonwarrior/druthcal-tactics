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
- `js/battlefield-art.js` battlefield scenery; `js/battlefield-camera.js` zoom and pan: the SVG is drawn at the zoom's size and panned with a composited CSS transform, so drags don't repaint the board (`node tools/camera-test.mjs`). On phones the board takes the screen between the log strip and the HUD (`layoutBoard` in `main.js`).

## v0.1 stages

1. Hex map and AP movement (done)
2. Attacks, hit chance, armour, damage, skills, fighting AI, win/lose (done)
3. Morale: checks, kill boosts, fleeing, rallying (done)
4. Polish: how-to-play screen, match log, phone layout (done)

## Art

- `assets/sprites/*.{png,webp}`: 8-direction figure strips, square frames in the order S, SE, E, NE, N, NW, W, SW (PixelLab "rotations" export). Characters face where they move and strike.
- `assets/tokens/*.png`: square portrait busts, shown when the header toggle is set to Busts.
- `data/characters.json` points each character at its `sprite` and/or `token`. A character with neither shows its initials.
- `cell` is the logical frame size (default 48). SVG scales the source to fit. Keep 56 for Zenthrax and 64 for Bertha even with 256 px artwork. The optional `height` overrides this scale.
- `actions` maps move, strike or fall to a horizontal strip of square frames. Side movement mirrors for west. The front strike plays facing south. Missing strips use the standard effects. Sera’s sera.webp is ready for future use and is not in the active roster.
- `human-captain.png` and `human-crossbow.png` are the first two of a human enemy band (line fighter and veteran still to make).

Animations (`strike`, `flash`, `dodge`, `fade` in `js/main.js`) use the Web Animations API on each token's `.fig` group: melee lunges, arrows, bolts and light orbs in flight, a flash and shake on a hit, a sidestep on a miss, and a fall or fade on death and flight. They change no game state and are skipped under reduced motion.

## Armour

`data/armour.json` holds armour pieces and the weight classes. Body armour (`"slot": "body"`) has body points, a weight class and `pair`, the helmet that came with it (used to migrate old saves). Helmets (`"slot": "head"`) have head points; their class only sets the sell price. Beast hides keep both head and body points and no helmet. Each character names `armour` and `helmet` in `characters.json`. `icon` and `tint` pick the inventory icon. The body armour's class changes movement: light climbs at no extra AP, medium pays +1 AP per hex in forest and swamp, heavy pays +1 AP on every hex. Body armour and helmet weight together come off Max Fatigue and Initiative.

Turn order uses effective Initiative: base − armour weight − current fatigue (`rules.initiativeFatigueLoss` per point).

`data/traits.json` defines traits; characters list theirs in `traits`. Effect keys: `initiative`, `meleeDef`, `resolve` (flat), `damagePct`, `roughAp`, `freeClimb`, `bowRange`, `noOpportunity`, `fatigueRecovery`, `auraResolve`/`auraRadius`, `formationDef`.

`node tools/sim.mjs 300` runs AI-vs-AI matches to check balance after changing numbers. `AI_PLAYER=basic` or `AI_ENEMY=basic` swaps a side to the original simple AI, to measure AI changes.

The enemy AI (`aiStep` in `js/game.js`) scores every reachable hex by the best action from there (strikes counted with follow-ups, or a stance) plus the spot itself: height, brush and forest cover, allies beside, danger, and free hits taken on the way.

## World map

The world map is the home screen: the game opens on it (starting a campaign if there is none), and battles start only when the company meets a party on the map. A reload in the middle of a campaign battle resumes that battle; anything else goes back to the map. Arriving in a town (or tapping the company's hex, or Enter town) opens the town screen: notice board (contracts), market (rations, rest a day, sell spare gear) and recruits. Contracts are only taken there. Quick battle is a one-off fight from the map's header; it doesn't touch the campaign.

A campaign plays out on Tim's regional map (`assets/world/region.webp`, 3072 x 2048, painted by ChatGPT to a to-scale layout) with a 42 x 24 hex grid over it. Positions are in map units of 1536 x 1024. `data/world.json` is generated by `tools/world-build.py` (terrain grid, roads and river; `--preview out.png` draws the overlay to check alignment). Towns and landmarks are canon; the five lairs and their bands are my placement. The picture has no lettering: `worldNames` in `js/main.js` draws the names (`label` offsets in world.json) and a bar for one day by road.

The map has one scale: a day by wagon is 165 map units of road everywhere, so a road hex is about 6 hours. Tim's distances are the builder's `LEGS`: from Dunmarrow, Willowford, Briar Glen, Eastmere and Harrowdeep House are 48 h and Blackbriar 6 h; Briar Glen to Alderbridge is 96 h. Hexes can't follow a road exactly, so a leg's hours are spread over its hexes (5 to 7 each). Off the road a hex costs the same wherever it is: plains 7, forest and hills 10, jungle 14. The builder checks that no route beats Tim's times in either direction.

Rules in `js/world.js`: parties move while the hours pass, at their band's speed; the company sees 6 hexes (8 on hills). A party with at least 0.7 of the squad's strength (`match.huntFrom`) hunts within 5 hexes, a weaker one keeps away, beasts only near their lair, nobody inside a town. Contact starts a battle with that party's own lineup, on a battlefield tuned by the hex's biome (`biomes` → `rules.map` overrides in `generateMap`). A beaten party is removed; survivors of a lost or fled battle rest 36 hours. Lairs refill every 6 to 12 days and new parties are matched to the company, 5% stronger every 12 days (max three times). Wait passes 12 hours. Hiring and selling only in towns; resting a day in town heals injuries as one battle would. The map pans and zooms with the battlefield's camera (`js/battlefield-camera.js`). Saves from the first map (`world.v` 1) are moved over by `toScaleMap`: company to its nearest town, parties to their lairs, extra time on a contract.

## New version message

`js/update-check.js` compares the code and data files the page loaded with what the site serves now: soon after loading, on coming back to the tab, and every 5 minutes. If any differ, a bar offers a reload. It only shows on the map, in a town or in camp, never during a battle. There is no version number to bump. Image-only changes don't trigger it.

## Line of sight

Ranged attacks (`isRangedAttack`: a ranged weapon's skill with range over 1) need a clear line (`sightLine` in `js/game.js`). Each hex on the line counts its ground height plus the terrain's `sightHeight` (forest and rock 1, mountain 3; other `blocksSight` terrain 1); a hex on the line that stands higher than both the shooter's and the target's hex blocks the shot. Lines that run along hex edges are tried both ways and the clearer one counts. Fighters on the line don't block, they give "Obstructed" (−25). With a skill picked, the board shows each target's hit chance (green 70%+, amber 40%+, red below) and greys out enemies in range but out of sight; tapping one shows the line and what blocks it. Sim after the change: classic 69%, hobgoblins 69%, sellswords 65%.

## Height, mountains and cover

Battle ground has heights 0 to 3 (`tile.h`). `generateMap` in `js/mapgen.js` paints hill blobs at height 1, raises a crown ring to 2 (`peakChance`, `crownRing`) and sometimes a summit to 3 (`summitChance`, `summitRing`), then anchors mountain blobs (`mountainBlobs`, `mountainBlobSize`) on hill hexes. World biomes override these (hills biome: more height, 1–2 mountain ridges; plains, forest, jungle, river: none). Mountains (`passable: false`, `sightHeight` 3) are walls. Climbing costs `climbExtraAp` per level.

Hit chance (`hitChance`): a shot gets `rangedHeightPerLevel` (10) per level of height difference, capped at `rangedHeightMaxLevels` (3), and loses the same shooting uphill; melee keeps the flat `heightBonus` (±10). Forest gives `rangedDefence` 15 and `meleeDefence` 5 to the fighter inside, and `shootPenalty` 10 to anyone shooting out of it. The board draws height as paler hexes with contour rings and cliff shadows on south-facing drops. The AI's spot value weighs height (8 per level for shooters, 3 for fighters) and cover, and melee fighters measure distance to a foe by walking steps around mountains, so they don't park behind a ridge. Sim after the change (300 AI matches each): classic 70%, sellswords 64%, wolves 73%, beasts 75%; 0–1 stalled matches.

## Campaign

The **Camp** button runs a campaign: the same five heroes fight battle after battle. Numbers are in `data/campaign.json`.

- XP per kill, win, loss; `levels` are XP thresholds. Each level-up gives two picks on the level-up screen (gold "Level up" buttons on the battle result, the map and the company screen open it): a perk (from `perkChoices` random perks) and a stat boost (from `boostChoices` random `boosts`).
- Perks are traits in `data/traits.json` with `"perk": true`. `requires` (light, heavy, melee, ranged, bow, shield) limits which perks are offered for the hero's current gear; a perk that stops fitting after a gear change shows struck through in camp. Perk-only effect keys: `hpPct`, `melee`, `ranged`, `rangedDef`, `maxFatigue`, `lightArmourDef`, `heavyArmourSoak`, `missStack`, `executePct`, `headChance`, `shieldDef`, `noSplit`, `noSurround`.
- Hold the field (win) and a hero who fell survives; with `injuryChance` they carry a random injury from `injuries` for `injuryBattles` battles. Flee, or lose with `lostOnDefeat` on (Tim's choice), and whoever fell is left on the field for good (`dead: true` in the roster, listed under Fallen in camp, gear lost). Losing every hero ends the campaign.
- **Gold and recruits** (Tim's choice): `gold` in `data/campaign.json`. A win pays `perWin` + `perStrength` per point of enemy strength (see Team strength); spare stash items sell by `sell` (weapon, off-hand, armour weight class). After every battle the camp rolls `market` recruits from `data/recruits.json` (backgrounds with gear, stat ranges and a price; generic names; one trait that suits the gear). Hiring needs the gold and a free place in the roster (`rosterMax`, 14). Up to `squadMax` (8) fight; the rest sit on the bench (`h.bench`), where injuries heal but nobody earns XP or can die. New hires join the squad if it has room, otherwise the bench; after a battle, empty squad places fill from the bench, most experienced first. Recruits carry their template in the roster (`h.base`), use stand-in art, and level, take perks and die like the named heroes.
- **Flee** (header button in a campaign battle, `orderRetreat` in `js/game.js`): everyone still standing switches to fleeing, can't rally, and runs for the nearest edge while the enemy keeps attacking. The battle ends when nobody is left on the field. No XP for anyone.
- Wins drop loot: `loot.rollsOnWin` rolls, each with `dropChance`, picked from the weapons, shields, helmets and armour of dead enemies. Spare gear goes in the stash.
- Inventory (Battle Brothers style): each hero card's Inventory button opens a paper doll (helmet, main hand, body armour, off hand), the hero's stats and the stash as an icon grid. Tap a stash item to see its card and how the stats would change, then Equip; tap a slot to see what's worn or take off a helmet or shield. Weapon and body armour can be swapped but not taken off. Selling works there too, in towns. Item icons are PNGs in `assets/items/` (painted in ChatGPT from `art-prompts/chatgpt-item-icons.md`, cut to 128 px), linked by `img` in `weapons.json` and `armour.json`; items without `img` fall back to the drawn SVG icon.
- Enemy parties are matched to the company by Team strength (below). There is no per-battle skill creep any more.
- The campaign is saved in localStorage (`dt-campaign-v1`), and so is the match in progress (`dt-match-v1`), so a reload resumes the battle.

`node tools/campaign-sim.mjs 100` plays AI campaigns of up to 8 battles and prints, per battle, how many campaigns were still going, enemy count, win rate and heroes left. The simulated player flees once two heroes are down and the enemy still outnumbers them (`FLEE=0` turns that off). The AI sells all loot and hires the best recruit it can afford (`HIRE=0` turns that off). With hiring, 39% of AI campaigns reach battle 8 (3% without); AI win rate drops from 65% in battle 1 to about 25% in battles 4 to 6.

## Enemy bands

`data/bands.json` lists the bands (hobgoblins, sellswords), how often each turns up (`chance`), and for each band its `leader` plus a weighted `pool` of fighter types with a `max` per type. Fighter types live in `characters.json` under `enemies`. Quick battles and campaign battles roll a band and a lineup; the campaign's roll is fixed by its seed, so the camp can scout the next fight. `classic` is the original six hobgoblins, used by `tools/sim.mjs` unless `BAND=hobgoblins` or `BAND=sellswords` is set.

Sellswords use stand-in art: the line fighter and veteran borrow `human-captain.png` (`"standIn": true` draws it greyed) until they have their own sprites. Sim: random hobgoblin lineups 65% hero win, sellswords 58%.

### Beasts

Two beast bands: **Wolf pack** (dire wolf leader, grey and brown wolves, one extra body via `sizeAdjust: 1`) and **Feral beasts** (no leader: brown bear, black bears, boars, badgers, stags). Beasts fight with natural weapons in `weapons.json` (`fangs`, `direFangs`, `bearClaws`, `tusks`, `badgerClaws`, `antlers`) and wear hides in `armour.json` (class `hide`: no movement cost). Anything marked `"natural": true` never drops as loot and can't be equipped. Beast traits: Swift (`apBonus`: +3 AP a turn; grey wolves, dire wolf, stag), Pack hunter (`packTactics`: +5 to hit per ally next to the target, on top of the surround bonus), Pack leader (aura), Ferocious (+25 resolve), Skittish (−15 resolve). A band without a `leader` rolls its whole lineup from the pool. Sprites are Tim's PixelLab 8-direction strips (`wolf-*`, `bear-*`, `boar`, `badger`, `stag`). Sim at size 6 (`BAND=wolves|beasts node tools/sim.mjs`): hobgoblins 66% hero win, sellswords 68%, wolves 66%, feral beasts 71%.

## River

The river is a line between hexes, not a row of fords (Tim, 2026-12-20: you can't cross it; going south means going through Dunmarrow). `tools/world-build.py` blocks every step whose centre-to-centre line crosses the traced `RIVER` polyline, except within `BRIDGE_REACH` of a point in `BRIDGES` (the south bridge below Dunmarrow), and writes them to `riverEdges` in world.json. `js/world.js` (`crosses`, `adjacent`) applies them to routes, party moves, chasing and contact, so nobody fights or steps across the water. The builder checks that the south bank is reachable over the bridge and not without it.

## Wages, food and contracts

Numbers in `data/campaign.json` (`upkeep`, `contracts`). Every midnight on the world map (`upkeep` in `js/campaign.js`) each living hero is paid (named heroes 5g; recruits hire cost / 10; +10% of that per level above 1) and eats 1 ration. Short of gold or food: the company is unpaid or hungry, every hero starts the next battle Wavering (`startMorale`), and from the third bad day in a row the best-paid recruit walks out each day. Named heroes never leave. Food is bought in towns (1g a ration, fills to 10 days). A new company starts with 400g and 50 rations (10 days): with no income at all that lasts a 5-hero company (25g wages a day) 14 days, buying food once (it was 100g and 30 rations: 4 days, which playtesting found too tight). Battle pay is 10 + 16 per point of enemy strength.

Contracts (`js/contracts.js`): each town posts a bounty (a party from a lair within 10 hexes, 110 + 65 per point of strength, 6 days) and a wagon escort to another town (40 + 2.2 per road hour + 50 per point of expected raider strength, deadline 1.5 x road time + 24 h; raiders from the nearest sellsword or hobgoblin lair, 0.65 to 0.85 of the company's strength, wait about halfway). One contract at a time. Paid up front 0, 25 or 50% (the total drops 5% or 10%); the rest on completion: bounties in the issuing town after the party is beaten, escorts on arrival. Missing a deadline or losing a fight while escorting voids the contract (the advance is kept) and that town offers nothing for 6 days; giving up returns the advance. Offers refresh every 3 days.

`node tools/economy-sim.mjs [campaigns] [days]` plays AI campaigns on the world map (takes contracts, buys food, hires). `DEATH=0` models a careful player (no flee order, defeats injure rather than kill); `WAGES=0` and `JOBS=0` switch the new systems off for comparison. At ship (60 days, 30 campaigns, DEATH=0): with contracts, ~38 battles, ~13 contracts, gold ~300 by day 10 and ~2,400 by day 60 with a 5-hero squad, 1 unpaid day; without contracts the company is broke by day 10 and unpaid ~40 days. With the AI's flee-at-two-down rule, combat attrition ends nearly every AI campaign by day ~11 with or without wages, which is a combat balance question, not an economy one.

## Team strength and matched parties

`js/strength.js` gives every fighter a hidden strength (a hobgoblin spearman is 1), from skill, weapon, armour, health, traits and perks. A team is the sum. It is never shown to the player. In AI-vs-AI sims it predicts the result for squads of 3 to 8 and parties of 3 to 12: equal strength is close to an even fight, and an enemy at 0.75 loses about 70% of the time.

`rollParty` in `js/bands.js` builds a party for a target strength, with the numbers in `match` in `data/bands.json`: it rolls a group (`few` 3-4, `band` 5-6, `company` 7-8, `horde` 9-12, which is nearly all from the band's `weak` pool), then fighters, then a level (`perLevel` stats). Targets are ratios of the best full squad the company could field: `world` parties 0.5 to 1.0, with a `dangerChance` of 1.1 to 1.35; escort `raiders`, mapless `campaign` battles and `quick` battles have their own. Battles of 13 or more fighters use a wider field (`map.crowd` in `data/rules.json`).
