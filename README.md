# Town view (prototype)

![Mangubat, day](docs/final-smooth.png)
![Mangubat, pixel-art mode](docs/final-pixel.png)

A stylized 3D view of one burg, for the Artheria map and a future game. Plain ES modules and
three.js r187, no build step. Open `index.html` through any static server:

```sh
npm run serve          # http://localhost:4330
npm test               # node --test: generator, Watabou adapter
```

## Inputs

| URL | What it shows |
|---|---|
| `index.html` | Mangubat sample |
| `index.html?name=…&seed=…&size=…&river=1&coast=1&sea=0&citadel=1&walls=1&plaza=1&temple=1…` | The **same query string FMG builds for "Open town map"** (`createWatabouCityLinks`). Swap the base URL and the burg opens here |
| `?watabou=export.json&name=…` | A Watabou "Export as JSON" file (or drop the file on the page) |
| `?model=town.json` | A saved TownModel |
| `&districts=A\|B\|C` | Ward names (Watabou's, or from the lore) |
| `&trees=spruce:2,broadleaf:1,palm:1` | Tree sprite mix |
| `&pixel=1&px=3` | Pixel-art mode, pixel size |
| `&theme=night` | Night |

## Architecture

```
FMG burg ──(Watabou params)──► generate.js ─┐
Watabou JSON export ─────────► watabou.js ──┼─► TownModel (model.js, plain JSON, metres)
saved .town.json ───────────────────────────┘        │
                                                     ├─► render.js  three.js scene (this viewer)
                                                     ├─► Export model → game loads the JSON
                                                     └─► Export GLB  → Godot / Unity / Blender
```

- **TownModel** is the contract: buildings (footprint, height, kind, district), roads, walls with
  towers and gates, water, rivers, squares, greens, fields, piers, trees, districts, POIs.
  Any engine can rebuild the town from it, so the game never depends on this viewer.
- **generate.js** builds a radial-ring town from the burg flags alone (no network, deterministic
  per seed). Good enough for any burg Watabou never saw; ward names are working names unless given.
- **watabou.js** reads Watabou's real layout when you have it: exact buildings, walls, roads and
  ward names. Heights, colours and POIs are added here, since Watabou exports 2D only.
- **simpleBuildings.js** turns a footprint into a small building: door on the street side, windows,
  stone foot, timber frame, eaves, chimney, and marks per trade (tavern sign, shop awning, smithy
  forge, temple spire, mill wheel). No dependencies; it only appends triangles, so the town stays one
  mesh. ArtheriaCompendium's world map uses the same file as `site/world/simple-buildings.js`: edit
  it here and copy it over. `?detail=0` draws walls and roofs only.
- **uses.js** gives some houses a trade (`use` on a TownModel building).
- **render.js** merges all buildings into one vertex-coloured mesh (district roof
  colours), instances walls, towers, gates, lanterns. Day/night swaps lights, palette, road glow,
  lanterns and lit windows.
- **sprites.js**: pixel-art card trees. Quads that turn only about Y to face the camera
  (cylindrical billboards in the vertex shader), nearest-filtered, alpha-tested, sized in metres
  (spruce 14–22 m, broadleaf 9–14 m, palm 11–16 m), one draw call per kind, with blob shadows.
- **pixel.js**: pixel-art mode. Isometric orthographic camera, scene rendered at 1/`px`
  resolution, posterized, inked outlines from depth breaks, upscaled with nearest filtering.
- **labels.js**: HTML labels and POI icons projected each frame.

## Watabou

Watabou's FAQ allows generated maps in commercial RPG products, asks for attribution, and objects
to selling the maps themselves. The viewer credits Watabou when a layout is imported. The cloud
sandbox could not reach watabou.github.io, so the adapter was tested against a hand-made file in
the documented shape; check Y orientation on a real export (there is a "flip Y" box).

## Assets

- `assets/sprites/spruce.png`: supplied by Mike; its licence allows use here.
- `assets/sprites/broadleaf.png`, `palm.png`: drawn for this project.
- `vendor/`: three.js r187 (MIT, `vendor/THREE-LICENSE`).
