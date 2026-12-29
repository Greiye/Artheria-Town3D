// TownModel: the one format every source turns into and every renderer reads.
// Plain JSON, engine-agnostic, so a game (Three.js, Godot, Unity) can load the same file.
//
// Units are metres. 2D points are [x, y] with x east and y north; height is up.
//
// {
//   version: 1,
//   source: 'procedural' | 'watabou',
//   name, seed, radius,                       // radius: rough town radius, for the camera
//   water:     [Polygon],                     // sea and lakes
//   rivers:    [{ points: [Point], width }],
//   roads:     [{ points: [Point], width, kind: 'road' | 'street' | 'alley' }],
//   walls:     [{ points: [Point], closed, thickness, towers: [Point], gates: [Point] }],
//   buildings: [{ poly: Polygon, height, kind: 'house' | 'temple' | 'keep' | 'landmark', district, use? }],
//   squares, greens, fields, piers: [Polygon],
//   trees:     [Point],
//   districts: [{ id, name, center: Point, workingName? }],
//   pois:      [{ kind: 'market' | 'temple' | 'castle' | 'port' | 'gate' | 'bridge', pos: Point, label }],
// }
//
// `use` is an optional trade for a house (see uses.js): 'tavern', 'shop', 'smithy', ...
// `district` on a building is the index into districts by id; -1 = citadel, -2 = outside the walls.

export const MODEL_VERSION = 1;

export function emptyModel(meta = {}) {
  return {
    version: MODEL_VERSION,
    source: meta.source || 'procedural',
    name: meta.name || 'Unnamed burg',
    seed: meta.seed ?? null,
    radius: 200,
    water: [], rivers: [], roads: [], walls: [], buildings: [],
    squares: [], greens: [], fields: [], piers: [], trees: [],
    districts: [], pois: [],
  };
}
