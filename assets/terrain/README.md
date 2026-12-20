# Battlefield terrain art

Generated in ChatGPT for Tim's Druthcal Tactics, December 2026. Earthy fantasy pixel art, upper-left sunlight, three-quarter overhead props. No character art was changed.

- `woodland-atlas.png`: 1254 x 1254 transparent PNG. Four 627 x 627 cells, left to right then top to bottom: oak, pine, mossy boulders, marsh reeds. SVG symbols crop the cells at draw time without separate downloads.
- `meadow-ground.png` is the previous 1254 x 1254 grass tile, retained for reuse. It is no longer requested in battle.
- `dunmarrow.png` is a 1672 x 941 painted clearing with a cart and fence in its bottom margin. It is a shared backdrop for all battle maps. Keep tactical objects, roads and elevation out of the painting.
- `limestone-crag.png`: 1254 x 1254 transparent impassable mountain prop.

## Road to Dunmarrow handoff

The first pass covers the meadow, seeded wagon tracks and cliff ledges, woodland margins, painted foreground props, foot-anchored sprites and drifting leaves. The three active PNG files total about 6.8 MB. The roadside pass uses rows 0–815 of dunmarrow.png for the meadow. The cart and fence are feathered crops of its lower edge. Keep those coordinates in sync with roadside() if the painting changes. Three slots below the playable grid draw from the cart, fence, SVG log and atlas stones. Their order, spacing, scale and facing depend on the match seed.

Keep atlas margins and quadrant positions or update the symbol viewBoxes in `js/battlefield-art.js`. Match the backdrop margins to the camera bounds in `drawBoard`. Only hexes receive clicks. Movement, cover and sight still come from the map and `data/terrain.json`. The tracks grant no movement bonus.

Run `node tools/terrain-art-test.mjs` and `node tools/camera-test.mjs`. Verify zoom, stacked figures and busts in Quick battle at desktop and phone widths. Check reduced motion before adding new animation.
