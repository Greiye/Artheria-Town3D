// Adapter: Watabou Medieval Fantasy City Generator "Export as JSON" (GeoJSON-like) -> TownModel.
//
// The export is a FeatureCollection whose features are geometries tagged by `id`:
//   values (roadWidth, wallThickness, towerRadius), earth, buildings, prisms, roads, walls,
//   rivers, planks, water, squares, greens, fields, trees, districts (with `name`).
// Some versions wrap them as { type: 'Feature', id, geometry, properties }; both are accepted.
// Units are Watabou's world units, close to metres; pass `scale` to adjust.

import { centroid, pointInPolygon, bounds } from './geom.js';
import { emptyModel } from './model.js';
import { makeRng } from './rng.js';

const KNOWN_HOUSE_HEIGHT = [5, 11];

export function fromWatabou(json, { name, seed, scale = 1, flipY = false } = {}) {
  const feats = (json.features || []).map(unwrap);
  const byId = id => feats.filter(f => f.id === id);
  const values = byId('values')[0] || {};
  const pt = c => [c[0] * scale, (flipY ? -c[1] : c[1]) * scale];
  const ring = r => { const q = r.map(pt); if (q.length > 1 && same(q[0], q.at(-1))) q.pop(); return q; };
  const polys = f => polygonsOf(f).map(r => ring(r[0]));

  const m = emptyModel({ source: 'watabou', name: name || values.name || 'Watabou town', seed });
  const rng = makeRng(seed || m.name);

  // Districts first, so buildings can take a district colour.
  const districtPolys = [];
  for (const f of byId('districts')) {
    for (const g of children(f)) {
      for (const poly of polygonsOf(g).map(r => ring(r[0]))) {
        const id = districtPolys.length;
        districtPolys.push(poly);
        m.districts.push({ id, name: g.name || g.properties?.name || `District ${id + 1}`, center: centroid(poly) });
      }
    }
  }
  const districtAt = q => { const k = districtPolys.findIndex(p => pointInPolygon(q, p)); return k < 0 ? -2 : k; };

  for (const f of byId('buildings')) for (const poly of polys(f)) {
    m.buildings.push({ poly, height: rng.range(...KNOWN_HOUSE_HEIGHT), kind: 'house', district: districtAt(centroid(poly)) });
  }
  for (const f of byId('prisms')) for (const poly of polys(f)) {
    m.buildings.push({ poly, height: rng.range(16, 24), kind: 'landmark', district: districtAt(centroid(poly)) });
  }

  const roadWidth = (values.roadWidth || 8) * scale;
  for (const f of byId('roads')) for (const g of children(f)) {
    if (g.type === 'LineString') m.roads.push({ points: g.coordinates.map(pt), width: (g.width || roadWidth) * scale, kind: (g.width || roadWidth) >= roadWidth ? 'road' : 'street' });
  }
  for (const f of byId('rivers')) for (const g of children(f)) {
    if (g.type === 'LineString') m.rivers.push({ points: g.coordinates.map(pt), width: (g.width || 20) * scale });
    else for (const poly of polygonsOf(g)) m.water.push(ring(poly[0]));
  }

  const wallT = (values.wallThickness || 6) * scale;
  for (const f of byId('walls')) for (const g of children(f)) {
    for (const r of polygonsOf(g)) {
      const points = ring(r[0]);
      m.walls.push({ points, closed: true, thickness: (g.width || values.wallThickness || 6) * scale, towers: points, gates: [] });
    }
    if (g.type === 'LineString') { const points = g.coordinates.map(pt); m.walls.push({ points, closed: false, thickness: wallT, towers: points, gates: [] }); }
  }
  // Gates: wall vertices that a road passes through (Watabou does not export them separately).
  for (const w of m.walls) w.gates = w.points.filter(q => m.roads.some(r => r.points.some(rp => near(rp, q, roadWidth))));

  for (const f of byId('water')) m.water.push(...polys(f));
  for (const f of byId('squares')) m.squares.push(...polys(f));
  for (const f of byId('greens')) m.greens.push(...polys(f));
  for (const f of byId('fields')) m.fields.push(...polys(f));
  for (const f of byId('planks')) m.piers.push(...polys(f));
  for (const f of byId('trees')) for (const g of children(f)) {
    if (g.type === 'MultiPoint') m.trees.push(...g.coordinates.map(pt));
    if (g.type === 'Point') m.trees.push(pt(g.coordinates));
  }

  // Points of interest Watabou implies but does not name.
  const biggest = list => list.reduce((b, p) => (!b || polyArea(p) > polyArea(b) ? p : b), null);
  const sq = biggest(m.squares);
  if (sq) m.pois.push({ kind: 'market', pos: centroid(sq), label: 'Market' });
  const lm = biggest(m.buildings.filter(b => b.kind === 'landmark').map(b => b.poly));
  if (lm) m.pois.push({ kind: 'temple', pos: centroid(lm), label: 'Landmark' });
  for (const w of m.walls) for (const g of w.gates) m.pois.push({ kind: 'gate', pos: g, label: 'Gate' });

  const all = m.buildings.flatMap(b => b.poly);
  if (all.length) {
    const b = bounds(all);
    m.radius = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2;
  }
  return m;
}

function unwrap(f) {
  if (f.type === 'Feature') return { ...(f.geometry || {}), ...(f.properties || {}), id: f.id ?? f.properties?.id };
  return f;
}
const children = f => (f.type === 'GeometryCollection' ? f.geometries.map(unwrap) : [f]);
function polygonsOf(g) {
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(polygonsOf);
  return [];
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
function polyArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s / 2); }
