// Procedural town from a burg's Watabou parameters (the same query string FMG builds for
// "Open town map"). Gives a TownModel (see model.js) with no network and no Watabou data.
// The layout is a radial-ring town: gates and radial streets, ring streets, wards split into lots.

import { makeRng } from './rng.js';
import {
  add, sub, mul, dot, len, polar, norm, lerp, centroid, area, ccw, pointInPolygon,
  distToPolyline, splitConvex, insetConvex, clipSegment, longestEdge,
} from './geom.js';
import { emptyModel } from './model.js';

const WARD_NAMES = [
  'Old Town', 'Market Ward', 'Gate Ward', 'Craftsmen\'s Ward', 'Temple Ward', 'High Ward',
  'Tanners\' Row', 'Merchant Ward', 'Low Ward', 'Smiths\' Ward', 'Weavers\' Ward', 'Lamplight Ward',
];

const num = (v, d) => (v === undefined || v === null || v === '' || Number.isNaN(+v) ? d : +v);
const flag = v => v === true || v === '1' || v === 1 || v === 'true';

/** Read a burg from URLSearchParams / a plain object with FMG's Watabou keys. */
export function burgParams(src) {
  const get = k => (src instanceof URLSearchParams ? src.get(k) : src[k]);
  const districts = get('districts');
  return {
    name: get('name') || 'Unnamed burg',
    seed: get('seed') || '1',
    population: num(get('population'), 5000),
    size: Math.min(100, Math.max(6, num(get('size'), 30))),
    river: flag(get('river')),
    coast: flag(get('coast')),
    sea: get('sea') == null ? null : num(get('sea'), 0),
    citadel: flag(get('citadel')),
    urbanCastle: flag(get('urban_castle')),
    plaza: flag(get('plaza')),
    temple: flag(get('temple')),
    walls: flag(get('walls')),
    shantytown: flag(get('shantytown')),
    farms: flag(get('farms')),
    hub: flag(get('hub')),
    greens: flag(get('greens')),
    districts: Array.isArray(districts) ? districts : districts ? String(districts).split('|').filter(Boolean) : null,
  };
}

export function generateTown(input) {
  const p = input.size !== undefined && typeof input.river === 'boolean' ? input : burgParams(input);
  const rng = makeRng(`${p.seed}:${p.name}`);
  const m = emptyModel({ source: 'procedural', name: p.name, seed: p.seed });

  const R = 30 * Math.sqrt(p.size);
  m.radius = R;

  // --- Sea: a half-plane on the sea side. FMG: sea 0 = east, 0.5 = north, 1 = west, 1.5 = south.
  const seaDir = p.coast ? polar(1, (p.sea ?? rng.range(0, 2)) * Math.PI) : null;
  const coastD = R * 0.62;
  const inSea = q => seaDir && dot(q, seaDir) > coastD;
  if (seaDir) {
    const t = [-seaDir[1], seaDir[0]], far = R * 8;
    const c = mul(seaDir, coastD);
    // A wobbly shoreline, so the coast is not a ruler line.
    const shore = [];
    for (let i = -10; i <= 10; i++) shore.push(add(add(c, mul(t, (i / 10) * far)), mul(seaDir, i % 2 ? rng.range(-2, 4) : 0)));
    m.water.push([...shore, add(shore.at(-1), mul(seaDir, far)), add(shore[0], mul(seaDir, far))]);
  }

  // --- River: through the middle, flowing out to sea if there is one.
  let river = null;
  if (p.river) {
    const dir = seaDir ? seaDir : polar(1, rng.range(0, Math.PI * 2));
    const side = [-dir[1], dir[0]];
    const off = rng.range(0.05, 0.2) * R * (rng.chance(0.5) ? 1 : -1);
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = -2.4 + (i / 16) * (seaDir ? 3.2 : 4.8);
      pts.push(add(add(mul(dir, t * R), mul(side, off)), mul(side, Math.sin(t * 2.3 + rng.range(0, 6)) * R * 0.12)));
    }
    river = { points: pts, width: Math.max(10, R * 0.07) };
    m.rivers.push(river);
  }
  const inRiver = (q, pad = 0) => river && distToPolyline(q, river.points) < river.width / 2 + pad;
  const blocked = (q, pad = 0) => inSea(q) || inRiver(q, pad);

  // --- Street grid: radial spokes x rings, vertices jittered once and shared.
  const gates = Math.min(6, 3 + Math.floor(p.size / 25) + (p.hub ? 1 : 0));
  const sectors = Math.max(gates * 2, Math.round(p.size / 3) + 4);
  const plazaR = R * 0.13;
  const ringRadii = [plazaR, R * 0.42, R * 0.72, R];
  const angle0 = rng.range(0, Math.PI * 2);
  const angles = Array.from({ length: sectors }, (_, j) => angle0 + (j / sectors) * Math.PI * 2 + rng.range(-0.25, 0.25) * (Math.PI * 2 / sectors));
  const grid = ringRadii.map((r, i) => angles.map(a => polar(r * (i === 0 ? 1 : rng.range(0.93, 1.07)), a)));
  const gateSpokes = new Set(Array.from({ length: gates }, (_, g) => Math.round((g * sectors) / gates) % sectors));

  const pushRoad = (a, b, width, kind) => {
    const seg = seaDir ? clipSegment(a, b, seaDir, coastD) : [a, b];
    if (seg && len(sub(seg[1], seg[0])) > 1) m.roads.push({ points: seg, width, kind });
  };
  for (let j = 0; j < sectors; j++) {
    const main = gateSpokes.has(j);
    for (let i = 0; i + 1 < ringRadii.length; i++) pushRoad(grid[i][j], grid[i + 1][j], main ? 7 : 4, main ? 'road' : 'street');
    if (main) pushRoad(grid.at(-1)[j], polar(R * 2.6, angles[j]), 7, 'road'); // out into the country
  }
  ringRadii.forEach((_, i) => {
    for (let j = 0; j < sectors; j++) pushRoad(grid[i][j], grid[i][(j + 1) % sectors], i === ringRadii.length - 1 ? 6 : 4, i ? 'street' : 'road');
  });

  // --- Plaza and citadel.
  const reserved = [];
  if (p.plaza) {
    const plaza = grid[0].map(q => mul(q, 0.98));
    m.squares.push(plaza);
    reserved.push(plaza);
    m.pois.push({ kind: 'market', pos: [0, 0], label: 'Market' });
  }
  let citadel = null;
  if (p.citadel) {
    // Urban castle: in the inner ring. Otherwise on the wall, on the landward side.
    let a = rng.range(0, Math.PI * 2);
    if (seaDir) a = Math.atan2(-seaDir[1], -seaDir[0]) + rng.range(-0.8, 0.8);
    const c = polar(p.urbanCastle ? R * 0.3 : R * 0.88, a);
    const cr = R * 0.15;
    citadel = Array.from({ length: 5 }, (_, k) => add(c, polar(cr * rng.range(0.85, 1.1), a + (k / 5) * Math.PI * 2)));
    reserved.push(citadel);
    m.walls.push({ points: citadel, closed: true, thickness: 4, towers: citadel.slice(), gates: [] });
    const keep = Array.from({ length: 4 }, (_, k) => add(c, polar(cr * 0.38, a + Math.PI / 4 + (k / 4) * Math.PI * 2)));
    m.buildings.push({ poly: keep, height: 22, kind: 'keep', district: -1 });
    m.pois.push({ kind: 'castle', pos: c, label: 'Citadel' });
  }
  const isReserved = q => reserved.some(poly => pointInPolygon(q, poly));

  // --- Districts: wedges of neighbouring sectors, one per name when names are given.
  const nDistricts = p.districts?.length || Math.max(4, Math.min(9, Math.round(p.size / 6)));
  const districtOf = (band, j) => Math.floor((j * nDistricts) / sectors);
  const districtCenters = new Map();

  // --- Wards and lots.
  const parkWards = new Set();
  if (p.greens) for (let k = 0; k < Math.max(1, Math.round(sectors / 8)); k++) parkWards.add(`1:${rng.int(0, sectors - 1)}`);
  let templeDone = !p.temple;

  for (let band = 0; band + 1 < ringRadii.length; band++) {
    for (let j = 0; j < sectors; j++) {
      const jn = (j + 1) % sectors;
      const ward = ccw([grid[band][j], grid[band][jn], grid[band + 1][jn], grid[band + 1][j]]);
      const district = districtOf(band, j);
      const c = centroid(ward);
      if (!blocked(c)) {
        const d = districtCenters.get(district) || { sum: [0, 0], n: 0 };
        d.sum = add(d.sum, c); d.n++; districtCenters.set(district, d);
      }
      if (parkWards.has(`${band}:${j}`)) {
        const g = insetConvex(ward, 3);
        if (g && !blocked(centroid(g))) {
          m.greens.push(g);
          for (let t = 0; t < 10; t++) {
            const q = lerp(lerp(g[0], g[1], rng()), lerp(g[3], g[2], rng()), rng());
            if (pointInPolygon(q, g)) m.trees.push(q);
          }
          continue;
        }
      }
      const block = insetConvex(ward, 3);
      if (!block) continue;
      if (!templeDone && band === 1 && !blocked(centroid(block)) && !isReserved(centroid(block))) {
        const t = insetConvex(block, Math.min(12, Math.sqrt(area(block)) * 0.25));
        if (t) {
          m.buildings.push({ poly: t, height: 18, kind: 'temple', district });
          m.pois.push({ kind: 'temple', pos: centroid(t), label: 'Temple' });
          templeDone = true;
          continue;
        }
      }
      const lotArea = band === 0 ? 90 : band === 1 ? 120 : 170;
      for (const lot of splitLots(block, lotArea, rng)) {
        const b = insetConvex(lot, 0.6);
        if (!b) continue;
        const bc = centroid(b);
        if (blocked(bc, 2) || b.some(q => blocked(q)) || isReserved(bc)) continue;
        if (band === 2 && rng.chance(0.12)) continue; // yards and gardens on the edge
        const base = band === 0 ? 10 : band === 1 ? 8 : 6;
        m.buildings.push({ poly: b, height: base + rng.range(-1.5, 3), kind: 'house', district });
      }
    }
  }

  // --- Wall along the outer ring, open to the sea. Towers at vertices, gates on main roads.
  if (p.walls) {
    const ring = grid.at(-1);
    let run = [];
    const runs = [];
    for (let j = 0; j <= sectors; j++) {
      const q = ring[j % sectors];
      if (inSea(q)) { if (run.length > 1) runs.push(run); run = []; } else run.push(q);
    }
    if (run.length > 1) runs.push(run);
    const closed = runs.length === 1 && runs[0].length === sectors + 1;
    for (const r of runs) {
      const pts = closed ? r.slice(0, -1) : r;
      m.walls.push({
        points: pts, closed, thickness: 5,
        towers: pts.filter((_, k) => k % 2 === 0),
        gates: pts.filter(q => [...gateSpokes].some(g => len(sub(q, ring[g])) < 1e-6)),
      });
    }
    for (const g of gateSpokes) if (!inSea(ring[g])) m.pois.push({ kind: 'gate', pos: ring[g], label: 'Gate' });
  }

  // --- Outside: farms, suburbs along roads, a shantytown, woods.
  for (const g of gateSpokes) {
    const a = angles[g];
    for (let k = 0; k < 10; k++) {
      const r = R * rng.range(1.08, 1.9), q = polar(r, a + rng.range(-0.07, 0.07));
      const side = norm(polar(1, a + Math.PI / 2));
      const pos = add(q, mul(side, rng.chance(0.5) ? 9 : -9));
      if (blocked(pos, 4)) continue;
      m.buildings.push({ poly: rectAt(pos, a, rng.range(6, 10), rng.range(5, 8)), height: rng.range(4, 6), kind: 'house', district: -2 });
    }
    if (p.farms) {
      for (let k = 0; k < 6; k++) {
        const r = R * rng.range(1.3, 2.3), da = rng.range(0.12, 0.35) * (rng.chance(0.5) ? 1 : -1);
        const pos = polar(r, a + da);
        if (!blocked(pos, 20)) m.fields.push(rectAt(pos, a + da, rng.range(30, 55), rng.range(18, 30)));
      }
    }
  }
  if (p.shantytown) {
    const a = angles[rng.int(0, sectors - 1)];
    for (let k = 0; k < 40; k++) {
      const pos = polar(R * rng.range(1.05, 1.3), a + rng.range(-0.35, 0.35));
      if (!blocked(pos, 3)) m.buildings.push({ poly: rectAt(pos, rng.range(0, 3), rng.range(3, 5), rng.range(3, 5)), height: rng.range(2.5, 3.5), kind: 'house', district: -2 });
    }
  }
  for (let k = 0; k < 420; k++) {
    const q = polar(R * rng.range(1.15, 3), rng.range(0, Math.PI * 2));
    if (blocked(q, 3) || m.fields.some(f => pointInPolygon(q, f))) continue;
    if (m.roads.some(r => r.kind === 'road' && distToPolyline(q, r.points) < 8)) continue;
    m.trees.push(q);
  }

  // --- Docks.
  if (seaDir) {
    const t = [-seaDir[1], seaDir[0]];
    for (let k = -3; k <= 3; k++) {
      const base = add(mul(seaDir, coastD - 2), mul(t, k * R * 0.14));
      if (len(base) > R * 1.05) continue;
      m.piers.push(rectAt(add(base, mul(seaDir, 14)), Math.atan2(seaDir[1], seaDir[0]), 30, 5));
    }
    m.pois.push({ kind: 'port', pos: add(mul(seaDir, coastD + 20), mul(t, R * 0.2)), label: 'Harbour' });
  }

  // --- District labels.
  const names = p.districts?.length ? p.districts : WARD_NAMES;
  const ids = [...districtCenters.keys()].sort((a, b) => a - b);
  m.districts = ids.map((id, k) => {
    const d = districtCenters.get(id);
    return { id, name: names[id % names.length], center: mul(d.sum, 1 / d.n), workingName: !p.districts };
  });
  if (river) m.pois.push({ kind: 'bridge', pos: nearestBridge(river.points), label: 'Bridge' });

  return m;
}

/** Split a convex block into lots of about `target` m², cutting across the longest edge. */
function splitLots(poly, target, rng, depth = 0) {
  const a = area(ccw(poly));
  if (a < target * 1.6 || depth > 9) return [poly];
  const e = longestEdge(poly);
  const p = lerp(e.a, e.b, rng.range(0.35, 0.65));
  const dir = norm(sub(e.b, e.a));
  const [l, r] = splitConvex(poly, p, [-dir[1], dir[0]]);
  if (l.length < 3 || r.length < 3) return [poly];
  return [...splitLots(l, target, rng, depth + 1), ...splitLots(r, target, rng, depth + 1)];
}

function rectAt(c, ang, w, h) {
  const u = polar(w / 2, ang), v = polar(h / 2, ang + Math.PI / 2);
  return [sub(sub(c, u), v), sub(add(c, u), v), add(add(c, u), v), add(sub(c, u), v)];
}

function nearestBridge(points) {
  let best = points[0];
  for (const q of points) if (len(q) < len(best)) best = q;
  return best;
}
