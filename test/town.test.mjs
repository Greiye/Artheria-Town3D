import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTown, burgParams } from '../src/generate.js';
import { fromWatabou } from '../src/watabou.js';
import { centroid, distToPolyline, pointInPolygon } from '../src/geom.js';

const mangubat = burgParams({ name: 'Mangubat', seed: 'x', size: '45', river: '1', coast: '1', sea: '0', citadel: '1', walls: '1', plaza: '1', temple: '1', farms: '1', greens: '1' });

test('same seed builds the same town', () => {
  assert.deepEqual(generateTown(mangubat), generateTown(mangubat));
});

test('a coastal river town has buildings, walls, docks and a temple, none in the water', () => {
  const m = generateTown(mangubat);
  assert.ok(m.buildings.length > 300, `only ${m.buildings.length} buildings`);
  assert.ok(m.walls.length >= 2, 'town wall and citadel wall');
  assert.ok(m.piers.length > 0);
  assert.ok(m.buildings.some(b => b.kind === 'temple'));
  assert.ok(m.buildings.some(b => b.kind === 'keep'));
  const river = m.rivers[0];
  for (const b of m.buildings) {
    const c = centroid(b.poly);
    assert.ok(distToPolyline(c, river.points) > river.width / 2, 'building in river');
    assert.ok(!m.water.some(w => pointInPolygon(c, w)), 'building in sea');
  }
});

test('flags switch features off', () => {
  const m = generateTown(burgParams({ name: 'Hamlet', seed: 'h', size: '8' }));
  assert.equal(m.walls.length, 0);
  assert.equal(m.water.length, 0);
  assert.equal(m.rivers.length, 0);
  assert.ok(m.buildings.length > 20);
});

test('model is plain JSON', () => {
  const m = generateTown(mangubat);
  assert.deepEqual(JSON.parse(JSON.stringify(m)), m);
});

test('Watabou export: bare geometries and Feature-wrapped both parse', () => {
  const sq = (x, y, s) => [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]];
  const bare = { type: 'FeatureCollection', features: [
    { type: 'Feature', id: 'values', roadWidth: 8, wallThickness: 6 },
    { type: 'MultiPolygon', id: 'buildings', coordinates: [sq(0, 0, 10), sq(20, 0, 10)] },
    { type: 'MultiPolygon', id: 'prisms', coordinates: [sq(40, 0, 20)] },
    { type: 'GeometryCollection', id: 'roads', geometries: [{ type: 'LineString', width: 8, coordinates: [[-100, -5], [100, -5]] }] },
    { type: 'GeometryCollection', id: 'walls', geometries: [{ type: 'Polygon', width: 6, coordinates: [[[-100, -100], [100, -100], [100, 100], [-100, 100], [-100, -100]]] }] },
    { type: 'GeometryCollection', id: 'districts', geometries: [{ type: 'Polygon', name: 'Freegate', coordinates: [[[-90, -90], [90, -90], [90, 90], [-90, 90]]] }] },
    { type: 'MultiPoint', id: 'trees', coordinates: [[150, 150], [160, 150]] },
    { type: 'MultiPolygon', id: 'squares', coordinates: [sq(-50, 20, 30)] },
  ] };
  const m = fromWatabou(bare, { name: 'Test', seed: 's' });
  assert.equal(m.buildings.length, 3);
  assert.equal(m.buildings[0].poly.length, 4, 'closing vertex dropped');
  assert.equal(m.buildings[2].kind, 'landmark');
  assert.equal(m.districts[0].name, 'Freegate');
  assert.equal(m.buildings[0].district, 0);
  assert.equal(m.trees.length, 2);
  assert.equal(m.walls[0].points.length, 4);
  assert.ok(m.pois.some(p => p.kind === 'market'));

  const wrapped = { type: 'FeatureCollection', features: bare.features.map(f => f.id === 'values' ? f : ({ type: 'Feature', id: f.id, geometry: f, properties: {} })) };
  assert.equal(fromWatabou(wrapped, { seed: 's' }).buildings.length, 3);
});
