# Battlefield terrain art

Generated in ChatGPT for Tim's Druthcal Tactics, December 2026. Earthy fantasy pixel art, upper-left sunlight, three-quarter overhead props. No character art was changed.

- `woodland-atlas.png`: 1254 x 1254 transparent PNG. Four 627 x 627 cells, left to right then top to bottom: oak, pine, mossy boulders, marsh reeds. SVG symbols crop the cells at draw time without separate downloads.
- `meadow-ground.png`: 1254 x 1254 opaque grass texture, sampled in one shared board-coordinate pattern so adjacent hexes share the texture.
- `limestone-crag.png`: 1254 x 1254 transparent impassable mountain prop.

Keep transparent margins and quadrant positions when replacing the atlas, or update the symbol viewBoxes in `js/battlefield-art.js`. Props are decoration only; terrain rules stay in `data/terrain.json`. Forest and rock footprints still come from the map's hexes. PNG sources total about 5.3 MB before HTTP compression/caching; they are loaded as shared images rather than embedded per hex.
