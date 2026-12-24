# Working on Druthcal Tactics

Rules for every AI agent on this repo (Claude Code, Codex, anyone else). Tim owns the project and merges.

## Main is live

Every push to `main` deploys straight to the public game on Cloudflare, where Tim's playtesters play it.

- Never push to `main`. Work on a branch named `claude/<topic>` or `codex/<topic>` and open a pull request. Tim merges.
- Every pull request gets a Cloudflare preview link from the Workers Builds check. Play it there before asking Tim to merge.
- One feature or fix per pull request. Keep it small enough to test in one sitting.
- Before you start, check the open pull requests. If another one is changing the same file (most often `js/main.js` or `js/game.js`), pick other work or keep your change to that file small and say so in your PR.

## Stack

Plain HTML, ES modules and SVG. No build step, no framework, no npm packages in the game. Don't add any.

- `index.html`, `style.css`: page, dialogs (How to play, camp, inventory, world map, contracts board).
- `js/hex.js` hex maths (flat-top, odd-q). `js/mapgen.js` battle maps. `js/game.js` battle rules and AI (pure).
- `js/bands.js` enemy lineups. `js/campaign.js` roster, XP, injuries, loot, wages, food (pure). `js/contracts.js` town contracts. `js/world.js` world map travel and parties (pure).
- `js/main.js` all drawing, input and screens.
- `data/*.json` every tunable number. Change numbers there, not in code.
- `wrangler.jsonc` is the Cloudflare config (the whole folder is served as static files). `.assetsignore` keeps repo-only files (`.git`, `tools`, Markdown) off the public site: add any new non-game folder to it.
- `data/world.json` is generated. Edit `tools/world-build.py` and rerun it (`--preview out.png` checks the overlay); never hand-edit the JSON.

## Before you open a pull request

1. Serve the folder (`python3 -m http.server 8000`), play the part you changed, and check the browser console has no errors. Check a phone width (about 390 px) too.
2. If you changed combat numbers, AI or maps: `node tools/sim.mjs 300` (hero win rate sits around 65 to 75% per band; `BAND=` picks one).
3. If you changed campaign, wages, food or contracts: `node tools/campaign-sim.mjs 100` and `DEATH=0 node tools/economy-sim.mjs 20 60`.
4. Put the before and after numbers in the PR description.

## Things that break playtesters

- Saves live in localStorage (`dt-campaign-v1`, `dt-match-v1`). A new field on the campaign needs a default in `migrate()` in `js/campaign.js`, or old saves break.
- Tabs stay open across a merge and keep running the old game until the player reloads (`js/update-check.js` offers it). When you replace or rename an image, leave the old file in place for a release or two, or those tabs show a missing picture.
- The How to play dialog (`#help` in `index.html`) is tabbed, with short cards and tables. Update it when a rule changes; don't add paragraphs.

## Canon and art

- Druthcal is Tim's D&D world. Don't invent names for real places or people. Anything you make up (lair names, numbers, item names) is a proposal: list it in the PR.
- Art comes from Tim: battle sprites from PixelLab (`assets/sprites`, 8 directions, 48 px cells), item icons and portraits from ChatGPT (`assets/items`). Don't replace or regenerate art unless Tim asks.

## PR description

What changed, why, how you tested it, sim numbers, and anything invented.
